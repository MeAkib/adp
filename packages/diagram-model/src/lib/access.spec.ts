import {
  DEMO_LOCATIONS,
  DEMO_USERS,
  can,
  coversAll,
  demoLocationByName,
  demoScope,
  hasRootScope,
  inScope,
  pathLabel,
  reviewRights,
  reviewRightsWithCover,
  treeOrder,
  type Principal,
} from '../index';

const p = (name: string): Principal => {
  const u = DEMO_USERS.find((x) => x.name.startsWith(name));
  if (!u) throw new Error(name);
  return { id: u.id, role: u.role, scope: demoScope(u) };
};
const path = (name: string) => {
  const l = demoLocationByName(name);
  if (!l) throw new Error(name);
  return l.path;
};

describe('location scope', () => {
  it('a grant covers the location and everything under it, nothing else', () => {
    const farhana = p('Farhana'); // Australia
    expect(inScope(farhana.scope, path('Australia'))).toBe(true);
    expect(inScope(farhana.scope, path('Sydney DC'))).toBe(true);
    expect(inScope(farhana.scope, path('Melbourne DC'))).toBe(true);
    expect(inScope(farhana.scope, path('Manila DC'))).toBe(false);
    expect(inScope(farhana.scope, path('B&G Group'))).toBe(false); // never upward
  });

  it('head office = a grant on the root', () => {
    const admin = p('Admin');
    expect(hasRootScope(admin.scope)).toBe(true);
    expect(DEMO_LOCATIONS.every((l) => inScope(admin.scope, l.path))).toBe(true);
    expect(hasRootScope(p('Priya').scope)).toBe(false);
  });

  it('a branch admin covers a user only when all their grants are inside', () => {
    const priya = p('Priya'); // admin, Australia
    expect(coversAll(priya.scope, p('Sam').scope)).toBe(true); // Sydney
    expect(coversAll(priya.scope, p('Akib').scope)).toBe(false); // Manila
    expect(coversAll(priya.scope, [path('Sydney DC'), path('Manila DC')])).toBe(false);
  });

  it('orders the tree and labels paths', () => {
    const names = treeOrder(DEMO_LOCATIONS).map((l) => `${'-'.repeat(l.depth)}${l.name}`);
    expect(names).toEqual(['B&G Group', '-Asia', '--Manila DC', '-Australia', '--Melbourne DC', '--Sydney DC']);
    const nameOf = (id: string) => DEMO_LOCATIONS.find((l) => l.id === id)?.name;
    expect(pathLabel(path('Sydney DC'), nameOf)).toBe('Australia › Sydney DC');
  });
});

describe('can()', () => {
  it('combines role and scope', () => {
    const akib = p('Akib'); // editor, Manila
    expect(can(akib, 'edit', path('Manila DC'))).toBe(true);
    expect(can(akib, 'edit', path('Sydney DC'))).toBe(false);
    expect(can(akib, 'review', path('Manila DC'))).toBe(false);
    expect(can(p('Sam'), 'edit', path('Sydney DC'))).toBe(false); // viewer
    expect(can(p('Sam'), 'view', path('Sydney DC'))).toBe(true);
  });
});

describe('review rights', () => {
  const manila = path('Manila DC');
  const pending = { submittedBy: p('Akib').id, stage: 'review' as const };

  it('one-step: any reviewer in scope approves, never their own change', () => {
    expect(reviewRights(p('Nadia'), pending, manila, 1)).toMatchObject({ canApprove: true, final: true });
    expect(reviewRights(p('Tom'), pending, manila, 1).canApprove).toBe(false); // Australia only
    expect(reviewRights(p('Akib'), pending, manila, 1).reason).toMatch(/own change/);
  });

  it('two-step: reviewer does step 1, a different approver does step 2', () => {
    expect(reviewRights(p('Nadia'), pending, manila, 2)).toMatchObject({ canApprove: true, final: false });
    const reviewed = { ...pending, stage: 'approval' as const, reviewedBy: p('Imran').id };
    expect(reviewRights(p('Nadia'), reviewed, manila, 2).canApprove).toBe(false); // reviewer role
    expect(reviewRights(p('Imran'), reviewed, manila, 2).canApprove).toBe(false); // did step 1
    expect(reviewRights(p('Admin'), reviewed, manila, 2)).toMatchObject({ canApprove: true, final: true });
  });

  it('leave cover: uses the absent person’s rights where both have scope', () => {
    const tom = p('Tom'); // reviewer, Australia
    const imran = p('Imran'); // approver, root
    const now = new Date('2026-11-20T10:00:00Z');
    const cover = { from: imran, startsAt: '2026-11-19T00:00:00Z', endsAt: '2026-11-25T00:00:00Z' };
    const sydney = path('Sydney DC');
    const step2 = { submittedBy: p('Farhana').id, stage: 'approval' as const, reviewedBy: tom.id };
    // Tom reviewed it, so even as Imran's cover he cannot approve it
    expect(reviewRightsWithCover(tom, [cover], step2, sydney, 2, now).canApprove).toBe(false);
    const step2b = { ...step2, reviewedBy: p('Admin').id };
    expect(reviewRightsWithCover(tom, [cover], step2b, sydney, 2, now)).toMatchObject({
      canApprove: true,
      onBehalfOf: imran.id,
    });
    // outside Tom's own scope: no
    expect(reviewRightsWithCover(tom, [cover], { ...step2b }, manila, 2, now).canApprove).toBe(false);
    // expired cover: no
    expect(reviewRightsWithCover(tom, [cover], step2b, sydney, 2, new Date('2026-12-01')).canApprove).toBe(false);
  });
});
