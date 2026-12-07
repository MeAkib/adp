/**
 * Integration tests against a real PostgreSQL 18 (the rules live in SQL: row locks,
 * the one-pending-change index, jsonb merge, path prefix scope). Skipped unless TEST_DATABASE_URL is set:
 *
 *   TEST_DATABASE_URL=postgres://adp:adp_dev_password@localhost:5432/adp_test pnpm nx test api
 *
 * The database is wiped and re-seeded before each test. Demo grants: Akib (editor) Manila ·
 * Farhana (editor) Australia · Nadia (reviewer) Asia · Tom (reviewer) Australia ·
 * Imran (approver) root · Sam (viewer) Sydney · Admin (admin) root · Priya (admin) Australia.
 */
import { DEMO_DIAGRAMS, type DiagramRecord } from '@adp/diagram-model';

import { code, createHarness, dbSuite, reseed, type Harness } from '../testing/harness';

const [APAC, SYDNEY, MANILA, WAN] = DEMO_DIAGRAMS.map((d) => d.id);

/** The draft of a record; fails the test if there is none. */
const draftOf = (r: DiagramRecord) => {
  if (!r.draft) throw new Error('expected a draft');
  return r.draft;
};

dbSuite('Diagram workflow (PostgreSQL)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  beforeEach(reseed);
  afterAll(() => h.close());

  it('lists only diagrams in the user’s locations', async () => {
    const names = async (n: string) => (await h.query.list(await h.as(n))).map((d) => d.name);
    expect(await names('Admin')).toEqual(['Australia_WAN', 'Manila_App_Tier', 'Network_Overview_APAC', 'Sydney_DC_Core']);
    expect(await names('Akib')).toEqual(['Manila_App_Tier', 'Network_Overview_APAC']);
    expect(await names('Farhana')).toEqual(['Australia_WAN', 'Sydney_DC_Core']);
    expect(await names('Sam')).toEqual(['Sydney_DC_Core']); // Sydney only, not the parent
    const list = await h.query.list(await h.as('Admin'));
    expect(list[2].change?.status).toBe('pending');
    expect(list[3].lock?.userId).toBe((await h.as('Farhana')).id);
  });

  it('answers 404 (not 403) for a diagram outside the user’s scope', async () => {
    const akib = await h.as('Akib');
    expect(await code(h.query.get(SYDNEY, akib))).toBe('not_found');
    expect(await code(h.diagrams.startEdit(SYDNEY, akib))).toBe('not_found');
    expect(await code(h.query.versionOf(SYDNEY, 1, akib))).toBe('not_found');
  });

  it('gives the lock to exactly one of two editors who click Edit at the same time', async () => {
    const [akib, admin] = [await h.as('Akib'), await h.as('Admin')];
    const results = await Promise.all([code(h.diagrams.startEdit(MANILA, akib)), code(h.diagrams.startEdit(MANILA, admin))]);
    expect(results.sort()).toEqual(['locked', 'ok']);
  });

  it('runs edit → submit → return → resubmit → approve', async () => {
    const [akib, nadia, farhana] = [await h.as('Akib'), await h.as('Nadia'), await h.as('Farhana')];
    let r = await h.diagrams.startEdit(MANILA, akib);
    const doc = { ...draftOf(r).doc, shapes: draftOf(r).doc.shapes.map((s, i) => (i ? s : { ...s, label: 'Edge' })) };
    await h.diagrams.saveDraft(MANILA, { doc, assetEdits: { 'VM-APP-01': { os: 'RHEL 9.4' } } }, akib);

    r = await h.diagrams.submit(MANILA, 'first', akib);
    expect(r.lock).toBeNull();
    expect(r.change).toMatchObject({ status: 'pending', stage: 'review', steps: 1 });
    expect(await code(h.diagrams.startEdit(MANILA, await h.as('Admin')))).toBe('pending_change');
    // Tom reviews Australia only
    expect(await code(h.diagrams.approve(MANILA, await h.as('Tom')))).toBe('not_found');
    expect(await code(h.diagrams.approve(MANILA, farhana))).toBe('not_found');

    r = await h.diagrams.returnChange(MANILA, 'add the IP', nadia);
    expect(r.change).toMatchObject({ status: 'returned', reviewComment: 'add the IP' });
    expect(r.lock?.userId).toBe(akib.id);

    await h.diagrams.submit(MANILA, 'second', akib);
    r = await h.diagrams.approve(MANILA, nadia);
    expect(r.liveVersion).toBe(2);
    expect(r.liveDoc.shapes[0].label).toBe('Edge');
    expect([r.draft, r.change, r.lock]).toEqual([null, null, null]);

    const [asset] = await h.pool.query(`select attrs from assets where id = 'VM-APP-01'`).then((q) => q.rows);
    expect(asset.attrs.os).toBe('RHEL 9.4');
    const audit = await h.pool.query(`select action from audit_log order by id`).then((q) => q.rows.map((x) => x.action));
    expect(audit).toEqual(['diagram.lock', 'change.submit', 'change.return', 'change.submit', 'change.approve']);
    const cr = await h.pool.query(`select approved_by, reviewed_by from change_requests where status = 'approved' and diagram_id = $1`, [MANILA]);
    expect(cr.rows[0]).toEqual({ approved_by: nadia.id, reviewed_by: nadia.id });
  });

  it('rejects submitting an invalid document', async () => {
    const akib = await h.as('Akib');
    const r = await h.diagrams.startEdit(MANILA, akib);
    await h.diagrams.saveDraft(MANILA, { doc: { ...draftOf(r).doc, shapes: [] }, assetEdits: {} }, akib);
    expect(await code(h.diagrams.submit(MANILA, 'broken', akib))).toBe('invalid_doc');
  });

  it('never lets anyone approve their own change, admins included', async () => {
    const admin = await h.as('Admin');
    const r = await h.diagrams.startEdit(MANILA, admin);
    await h.diagrams.saveDraft(MANILA, { doc: { ...draftOf(r).doc, shapes: [], connectors: [] }, assetEdits: {} }, admin);
    await h.diagrams.submit(MANILA, 'admin change', admin);
    expect(await code(h.diagrams.approve(MANILA, admin))).toBe('forbidden');
    expect(await code(h.diagrams.approve(MANILA, await h.as('Nadia')))).toBe('ok');
  });

  it('only lets the lock holder save, submit or discard', async () => {
    const [farhana, priya] = [await h.as('Farhana'), await h.as('Priya')];
    const r = await h.query.get(SYDNEY, farhana);
    const body = { doc: draftOf(r).doc, assetEdits: {} };
    expect(await code(h.diagrams.saveDraft(SYDNEY, body, priya))).toBe('not_lock_holder');
    expect(await code(h.diagrams.submit(SYDNEY, 'x', priya))).toBe('not_lock_holder');
    expect(await code(h.diagrams.discardDraft(SYDNEY, priya))).toBe('not_lock_holder');
    expect(await code(h.diagrams.saveDraft(SYDNEY, body, farhana))).toBe('ok');
  });

  it('lets another editor take over an idle lock, keeping the old draft in the audit log', async () => {
    const priya = await h.as('Priya');
    expect(await code(h.diagrams.startEdit(SYDNEY, priya))).toBe('locked');
    await h.pool.query(`update diagrams set lock_seen_at = now() - interval '9 hours' where id = $1`, [SYDNEY]);
    const r = await h.diagrams.startEdit(SYDNEY, priya);
    expect(r.lock?.userId).toBe(priya.id);
    const a = await h.pool.query(`select details from audit_log where action = 'diagram.lock_taken_over'`);
    expect(a.rows[0].details.previousDraft.doc.shapes.length).toBeGreaterThan(0);
  });

  it('lets the author withdraw a pending change and keep editing', async () => {
    const akib = await h.as('Akib');
    expect(await code(h.diagrams.withdraw(APAC, await h.as('Nadia')))).toBe('forbidden');
    const r = await h.diagrams.withdraw(APAC, akib);
    expect(r.change).toBeNull();
    expect(r.lock?.userId).toBe(akib.id);
    expect(r.draft?.authorId).toBe(akib.id);
  });

  it('restores an old version as a draft without changing live, and reports what it cannot restore', async () => {
    const akib = await h.as('Akib');
    expect(await code(h.diagrams.restore(APAC, 1, akib))).toBe('pending_change');
    const m = await h.diagrams.restore(MANILA, 1, akib);
    expect(m.liveVersion).toBe(1);
    expect(m.draft?.authorId).toBe(akib.id);
    expect(await code(h.diagrams.restore(MANILA, 9, akib))).toBe('not_found');

    await h.pool.query(`update diagram_versions set asset_edits = '{"VM-APP-01":{"os":"RHEL 9.2"}}' where diagram_id = $1 and version = 3`, [APAC]);
    await h.pool.query(`update assets set deleted_at = now() where id = 'DB-MNL-ORD'`);
    const check = await h.query.restoreCheck(APAC, 2, akib);
    expect(check.laterAssetEdits).toEqual([{ version: 3, assetId: 'VM-APP-01', attrs: { os: 'RHEL 9.2' } }]);
    expect(check.missingAssets).toEqual(['DB-MNL-ORD']);
  });

  it('keeps the database rule: one pending change per diagram', async () => {
    await expect(
      h.pool.query(
        `insert into change_requests (diagram_id, status, base_version, doc, submitted_by)
         select diagram_id, 'pending', base_version, doc, submitted_by from change_requests limit 1`,
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('creates diagrams only in locations where the user can edit', async () => {
    const [akib, farhana] = [await h.as('Akib'), await h.as('Farhana')];
    const sydney = (await h.locations.list(farhana)).find((l) => l.name === 'Sydney DC');
    expect(await code(h.diagrams.create({ name: 'X', locationId: sydney?.id }, akib))).toBe('forbidden');
    const r = await h.diagrams.create({ name: 'Sydney edge', locationId: sydney?.id }, farhana);
    expect(r.location).toBe('Sydney DC');
    expect((await h.diagrams.create({ name: 'Default' }, akib)).location).toBe('Manila DC');
  });

  it('blocks asset edits outside the author’s locations', async () => {
    const farhana = await h.as('Farhana');
    const r = await h.diagrams.startEdit(WAN, farhana);
    // RTR-APAC-01 is a Manila asset: Farhana may show it, not change it
    await h.diagrams.saveDraft(WAN, { doc: draftOf(r).doc, assetEdits: { 'RTR-APAC-01': { ip: '1.2.3.4' } } }, farhana);
    expect(await code(h.diagrams.submit(WAN, 'try', farhana))).toBe('forbidden');
  });
});

dbSuite('Two-step approval and leave cover (PostgreSQL)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness({ APPROVAL_STEPS: '2' });
  });
  beforeEach(reseed);
  afterAll(() => h.close());

  it('needs a reviewer, then a different approver', async () => {
    const [nadia, imran, admin, akib] = [await h.as('Nadia'), await h.as('Imran'), await h.as('Admin'), await h.as('Akib')];
    let r = await h.diagrams.approve(APAC, nadia);
    expect(r.change).toMatchObject({ status: 'pending', stage: 'approval', steps: 2, reviewedBy: nadia.id });
    expect(r.liveVersion).toBe(3);
    expect(await code(h.diagrams.approve(APAC, nadia))).toBe('forbidden'); // reviewer role
    expect(await code(h.diagrams.startEdit(APAC, akib))).toBe('pending_change');
    r = await h.diagrams.approve(APAC, imran);
    expect(r.liveVersion).toBe(4);
    expect(r.change).toBeNull();
    // a second round: the approver who did step 1 cannot also do step 2
    await h.diagrams.startEdit(APAC, akib);
    const d = await h.query.get(APAC, akib);
    await h.diagrams.saveDraft(APAC, { doc: { ...draftOf(d).doc, connectors: [] }, assetEdits: {} }, akib);
    await h.diagrams.submit(APAC, 'round 2', akib);
    await h.diagrams.approve(APAC, imran);
    expect(await code(h.diagrams.approve(APAC, imran))).toBe('forbidden');
    expect(await code(h.diagrams.approve(APAC, admin))).toBe('ok');
  });

  it('lets leave cover approve on behalf of the absent approver, inside both scopes', async () => {
    const [farhana, tom, imran, priya] = [await h.as('Farhana'), await h.as('Tom'), await h.as('Imran'), await h.as('Priya')];
    // Farhana submits a Sydney change; Priya (admin, Australia) does the review step
    const d = await h.query.get(SYDNEY, farhana);
    await h.diagrams.saveDraft(SYDNEY, { doc: { ...draftOf(d).doc, connectors: [] }, assetEdits: {} }, farhana);
    await h.diagrams.submit(SYDNEY, 'sydney change', farhana);
    await h.diagrams.approve(SYDNEY, priya);
    // Tom (reviewer) cannot give final approval …
    expect(await code(h.diagrams.approve(SYDNEY, tom))).toBe('forbidden');
    // … until Imran (approver) is on leave and Tom covers him
    await h.delegations.create(
      { toUserId: tom.id, startsAt: new Date(Date.now() - 60_000).toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString(), reason: 'leave' },
      imran,
    );
    const r = await h.diagrams.approve(SYDNEY, await h.as('Tom'));
    expect(r.liveVersion).toBe(2);
    const row = await h.pool.query(`select approved_by, approved_on_behalf_of from change_requests where status = 'approved'`);
    expect(row.rows[0]).toEqual({ approved_by: tom.id, approved_on_behalf_of: imran.id });
    const a = await h.pool.query(`select on_behalf_of from audit_log where action = 'change.approve'`);
    expect(a.rows[0].on_behalf_of).toBe(imran.id);
  });
});

dbSuite('Diagram links (PostgreSQL)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  beforeEach(reseed);
  afterAll(() => h.close());

  it('shows out-of-scope link targets as locked cards', async () => {
    const farhana = await h.as('Farhana');
    const refs = await h.query.refs([SYDNEY, MANILA, '019a8f00-0000-7000-9000-000000000099'], farhana);
    expect(refs).toEqual([
      { id: SYDNEY, name: 'Sydney_DC_Core', location: 'Sydney DC', accessible: true },
      { id: MANILA, name: 'Manila_App_Tier', location: 'Manila DC', accessible: false },
      { id: '019a8f00-0000-7000-9000-000000000099', name: null, location: null, accessible: false },
    ]);
    const links = await h.query.links(MANILA, await h.as('Akib'));
    expect(links.incoming).toEqual([{ id: WAN, name: 'Australia_WAN', location: 'Australia', accessible: false }]);
  });

  it('blocks deleting a diagram that others link to, unless forced', async () => {
    const admin = await h.as('Admin');
    expect(await code(h.diagrams.remove(MANILA, admin, false))).toBe('conflict');
    expect(await code(h.diagrams.remove(MANILA, await h.as('Akib'), true))).toBe('forbidden');
    expect(await code(h.diagrams.remove(MANILA, admin, true))).toBe('ok');
    expect((await h.query.list(admin)).map((d) => d.id)).not.toContain(MANILA);
    // the WAN diagram now points to a missing diagram: its next submit is blocked until fixed
    const farhana = await h.as('Farhana');
    const r = await h.diagrams.startEdit(WAN, farhana);
    await h.diagrams.saveDraft(WAN, { doc: { ...draftOf(r).doc, connectors: [] }, assetEdits: {} }, farhana);
    expect(await code(h.diagrams.submit(WAN, 'x', farhana))).toBe('invalid_doc');
  });

  it('rewrites the link index on approval', async () => {
    const [farhana, priya] = [await h.as('Farhana'), await h.as('Priya')];
    const r = await h.diagrams.startEdit(WAN, farhana);
    const doc = { ...draftOf(r).doc, shapes: draftOf(r).doc.shapes.filter((s) => s.id !== 's-to-manila'), connectors: [] };
    await h.diagrams.saveDraft(WAN, { doc, assetEdits: {} }, farhana);
    await h.diagrams.submit(WAN, 'drop Manila link', farhana);
    await h.diagrams.approve(WAN, priya);
    const rows = await h.pool.query(`select to_diagram_id from diagram_links where from_diagram_id = $1`, [WAN]);
    expect(rows.rows.map((x) => x.to_diagram_id)).toEqual([SYDNEY]);
  });

  it('lets an admin force-unlock and move a diagram inside their scope', async () => {
    const [priya, admin] = [await h.as('Priya'), await h.as('Admin')];
    const r = await h.diagrams.forceUnlock(SYDNEY, priya);
    expect(r.lock).toBeNull();
    expect(r.draft?.authorId).toBe((await h.as('Farhana')).id); // draft kept
    const locs = await h.locations.list(admin);
    const id = (n: string) => locs.find((l) => l.name === n)?.id as string;
    expect(await code(h.diagrams.move(SYDNEY, id('Manila DC'), priya))).toBe('not_found'); // Manila is outside Priya's scope
    expect((await h.diagrams.move(SYDNEY, id('Melbourne DC'), priya)).location).toBe('Melbourne DC');
  });
});
