/**
 * HTTP-level tests: cookies, the guard, CSRF header, sign-in lockout, invites, scope as 404,
 * and admin rules for users and locations. Real PostgreSQL; skipped without TEST_DATABASE_URL.
 */
import { DEMO_DIAGRAMS, DEMO_PASSWORD, DEMO_USERS } from '@adp/diagram-model';

import { createApp } from '../app/setup';
import { dbSuite, reseed, TEST_URL } from '../testing/harness';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';

const [, SYDNEY] = DEMO_DIAGRAMS.map((d) => d.id);
const email = (first: string) => DEMO_USERS.find((u) => u.name.startsWith(first))?.email as string;
const idOf = (first: string) => DEMO_USERS.find((u) => u.name.startsWith(first))?.id as string;

dbSuite('Auth and admin over HTTP (PostgreSQL)', () => {
  let app: NestFastifyApplication;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper reads arbitrary JSON
  type Res = { statusCode: number; json: () => any; cookies: { name: string; value: string; httpOnly?: boolean }[] };
  const call = async (method: string, url: string, o: { cookie?: string; body?: unknown; csrf?: boolean } = {}): Promise<Res> =>
    (await app.inject({
      method: method as 'GET',
      url: `/api${url}`,
      headers: {
        ...(o.cookie && { cookie: `adp_session=${o.cookie}` }),
        ...(o.csrf !== false && method !== 'GET' && { 'x-adp-client': 'test' }),
        ...(o.body !== undefined && { 'content-type': 'application/json' }),
      },
      payload: o.body === undefined ? undefined : JSON.stringify(o.body),
    })) as unknown as Res;

  const signIn = async (first: string, password = DEMO_PASSWORD) => {
    const r = await call('POST', '/auth/sign-in', { body: { email: email(first), password } });
    expect(r.statusCode).toBe(200);
    return r.cookies.find((c) => c.name === 'adp_session')?.value as string;
  };

  beforeAll(async () => {
    // explicit values: Nx also loads the root .env into test runs
    Object.assign(process.env, { DATABASE_URL: TEST_URL, NODE_ENV: 'test', AUTH_MODE: 'session', SMTP_HOST: '', APP_URL: 'http://web.test', APPROVAL_STEPS: '1' });
    ({ app } = await createApp());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  beforeEach(reseed);
  afterAll(() => app.close());

  it('signs in with an httpOnly cookie and returns the user with grants and settings', async () => {
    const r = await call('POST', '/auth/sign-in', { body: { email: 'FARHANA@example.com ', password: DEMO_PASSWORD } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ name: 'Farhana Rahman', role: 'editor', grants: [{ name: 'Australia' }], settings: { approvalSteps: 1 } });
    expect(r.cookies[0]).toMatchObject({ name: 'adp_session', httpOnly: true });
    const me = await call('GET', '/auth/me', { cookie: r.cookies[0].value });
    expect(me.json().email).toBe('farhana@example.com');
  });

  it('refuses requests without a session, and the dev header in session mode', async () => {
    expect((await call('GET', '/diagrams')).statusCode).toBe(401);
    const r = await app.inject({ method: 'GET', url: '/api/diagrams', headers: { 'x-user-id': idOf('Admin') } });
    expect(r.statusCode).toBe(401);
  });

  it('requires the client header on state-changing requests (CSRF)', async () => {
    const s = await signIn('Akib');
    const r = await call('POST', `/diagrams/${DEMO_DIAGRAMS[2].id}/edit`, { cookie: s, csrf: false });
    expect(r.statusCode).toBe(403);
    expect((await call('POST', `/diagrams/${DEMO_DIAGRAMS[2].id}/edit`, { cookie: s })).statusCode).toBe(200);
  });

  it('answers 404 for diagrams outside the user’s locations', async () => {
    const s = await signIn('Akib');
    expect((await call('GET', `/diagrams/${SYDNEY}`, { cookie: s })).statusCode).toBe(404);
    expect((await call('GET', '/diagrams', { cookie: s })).json().map((d: { name: string }) => d.name)).toEqual([
      'Manila_App_Tier',
      'Network_Overview_APAC',
    ]);
  });

  it('locks the account after 5 wrong passwords, with the same message for unknown emails', async () => {
    const wrong = () => call('POST', '/auth/sign-in', { body: { email: email('Sam'), password: 'nope-nope-nope' } });
    for (let i = 0; i < 4; i++) expect((await wrong()).json().message).toBe('Email or password is wrong.');
    expect((await wrong()).statusCode).toBe(429);
    const right = await call('POST', '/auth/sign-in', { body: { email: email('Sam'), password: DEMO_PASSWORD } });
    expect(right.statusCode).toBe(429);
    const unknown = await call('POST', '/auth/sign-in', { body: { email: 'ghost@example.com', password: 'x' } });
    expect(unknown.json().message).toBe('Email or password is wrong.');
  });

  it('invites a user: link → set password → signed in; the link works once', async () => {
    const admin = await signIn('Priya'); // branch admin, Australia
    const locs = (await call('GET', '/locations', { cookie: admin })).json() as { id: string; name: string; inScope: boolean }[];
    const melbourne = locs.find((l) => l.name === 'Melbourne DC')?.id;
    const manila = locs.find((l) => l.name === 'Manila DC');
    expect(manila).toBeUndefined(); // not even visible to a branch admin of Australia

    const created = await call('POST', '/users', {
      cookie: admin,
      body: { name: 'Mia Chen', email: 'mia@example.com', role: 'editor', locationIds: [melbourne] },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ emailed: false, user: { status: 'invited', canManage: true } });
    const link = created.json().link as string;
    expect(link).toMatch(/^http:\/\/web\.test\/set-password\?token=/);
    const token = new URL(link).searchParams.get('token') as string;

    expect((await call('GET', `/auth/token?token=${token}`)).json()).toMatchObject({ purpose: 'invite', email: 'mia@example.com' });
    const set = await call('POST', '/auth/set-password', { body: { token, password: 'a-long-password-1' } });
    expect(set.statusCode).toBe(200);
    expect(set.json().grants[0].name).toBe('Melbourne DC');
    expect((await call('POST', '/auth/set-password', { body: { token, password: 'another-password-2' } })).statusCode).toBe(404);
    const again = await call('POST', '/auth/sign-in', { body: { email: 'mia@example.com', password: 'a-long-password-1' } });
    expect(again.statusCode).toBe(200);
  });

  it('keeps branch admins inside their locations', async () => {
    const priya = await signIn('Priya');
    const users = (await call('GET', '/users', { cookie: priya })).json() as { name: string; canManage: boolean }[];
    // head-office users (root grant) and Manila users are outside Priya's locations: not listed
    expect(users.map((u) => u.name)).toEqual(['Farhana Rahman', 'Priya Nair', 'Sam Lee', 'Tom Baker']);
    expect(users.find((u) => u.name === 'Priya Nair')?.canManage).toBe(false); // herself
    expect(users.find((u) => u.name === 'Sam Lee')?.canManage).toBe(true);
    expect((await call('POST', `/users/${idOf('Akib')}/disable`, { cookie: priya })).statusCode).toBe(404);
    expect((await call('POST', `/users/${idOf('Admin')}/disable`, { cookie: priya })).statusCode).toBe(404);
    expect((await call('PATCH', `/users/${idOf('Priya')}`, { cookie: priya, body: { role: 'viewer' } })).statusCode).toBe(403);
  });

  it('signs a disabled user out at once', async () => {
    const sam = await signIn('Sam');
    const admin = await signIn('Admin');
    expect((await call('POST', `/users/${idOf('Sam')}/disable`, { cookie: admin })).json().status).toBe('disabled');
    expect((await call('GET', '/auth/me', { cookie: sam })).statusCode).toBe(401);
    expect((await call('POST', '/auth/sign-in', { body: { email: email('Sam'), password: DEMO_PASSWORD } })).statusCode).toBe(401);
  });

  it('keeps at least one head-office admin', async () => {
    const admin = await signIn('Admin');
    // make Imran (approver, root) not an admin → Admin is the only root admin; Admin cannot demote himself anyway
    expect((await call('PATCH', `/users/${idOf('Admin')}`, { cookie: admin, body: { role: 'editor' } })).statusCode).toBe(403);
    // promote Imran, then Imran may demote Admin
    await call('PATCH', `/users/${idOf('Imran')}`, { cookie: admin, body: { role: 'admin' } });
    const imran = await signIn('Imran');
    expect((await call('PATCH', `/users/${idOf('Admin')}`, { cookie: imran, body: { role: 'editor' } })).statusCode).toBe(200);
    // now Imran is the last root admin: nobody can remove that (he cannot change himself)
    const disable = await call('POST', `/users/${idOf('Imran')}/disable`, { cookie: imran });
    expect(disable.statusCode).toBe(403);
  });

  it('lets admins grow the location tree inside their scope only', async () => {
    const priya = await signIn('Priya');
    const locs = (await call('GET', '/locations', { cookie: priya })).json() as { id: string; name: string; inScope: boolean }[];
    expect(locs.map((l) => `${l.name}:${l.inScope}`).sort()).toEqual([
      'Australia:true',
      'B&G Group:false',
      'Melbourne DC:true',
      'Sydney DC:true',
    ]);
    const au = locs.find((l) => l.name === 'Australia')?.id;
    const root = locs.find((l) => l.name === 'B&G Group')?.id;
    expect((await call('POST', '/locations', { cookie: priya, body: { name: 'Brisbane DC', parentId: au } })).statusCode).toBe(201);
    expect((await call('POST', '/locations', { cookie: priya, body: { name: 'Brisbane DC', parentId: au } })).statusCode).toBe(409);
    expect((await call('POST', '/locations', { cookie: priya, body: { name: 'Fiji', parentId: root } })).statusCode).toBe(404);
    const sydney = locs.find((l) => l.name === 'Sydney DC')?.id;
    expect((await call('DELETE', `/locations/${sydney}`, { cookie: priya })).json().message).toMatch(/still has 1 diagram/);
  });

  it('moves a subtree and everything under it follows', async () => {
    const admin = await signIn('Admin');
    const locs = (await call('GET', '/locations', { cookie: admin })).json() as { id: string; name: string; path: string }[];
    const id = (n: string) => locs.find((l) => l.name === n)?.id as string;
    const preview = await call('GET', `/locations/${id('Australia')}/move-preview?parentId=${id('Asia')}`, { cookie: admin });
    expect(preview.json()).toEqual({ losing: [], gaining: ['Nadia Islam'] });
    await call('PATCH', `/locations/${id('Australia')}`, { cookie: admin, body: { parentId: id('Asia') } });
    const nadia = await signIn('Nadia');
    const names = (await call('GET', '/diagrams', { cookie: nadia })).json().map((d: { name: string }) => d.name);
    expect(names).toContain('Sydney_DC_Core');
    expect((await call('PATCH', `/locations/${id('Asia')}`, { cookie: admin, body: { parentId: id('Sydney DC') } })).statusCode).toBe(409);
  });

  it('scopes the audit log for branch admins', async () => {
    const akib = await signIn('Akib');
    await call('POST', `/diagrams/${DEMO_DIAGRAMS[2].id}/edit`, { cookie: akib }); // Manila
    const farhana = await signIn('Farhana');
    await call('POST', `/diagrams/${SYDNEY}/edit`, { cookie: farhana }); // Farhana holds the Sydney lock already
    const priya = await signIn('Priya');
    const rows = (await call('GET', '/audit', { cookie: priya })).json() as { action: string; location: string | null }[];
    expect(rows.every((r) => r.location !== 'Manila DC')).toBe(true);
    const admin = await signIn('Admin');
    const all = (await call('GET', '/audit', { cookie: admin })).json() as { action: string; location: string | null }[];
    expect(all.some((r) => r.location === 'Manila DC' && r.action === 'diagram.lock')).toBe(true);
    expect((await call('GET', '/audit', { cookie: akib })).statusCode).toBe(403);
  });

  it('signs out and the session stops working', async () => {
    const s = await signIn('Tom');
    expect((await call('POST', '/auth/sign-out', { cookie: s })).statusCode).toBe(204);
    expect((await call('GET', '/auth/me', { cookie: s })).statusCode).toBe(401);
  });
});
