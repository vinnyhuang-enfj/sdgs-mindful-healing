import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { fixture } from './helpers.js';
import { passwordHash } from '../lib/analytics/security.js';
import { database } from '../lib/analytics/db.js';

test('HTTP API: automatic visits, CSRF, origin, RBAC, CSV, retention settings and public privacy', async t => {
  t.after(() => database().close());
  const { db, url } = await fixture(t);
  Object.assign(process.env, { TURSO_DATABASE_URL: url, VISITOR_ENVIRONMENT: 'test', VISITOR_ANALYTICS_ENABLED: 'true', VISITOR_SESSION_SECRET: 's'.repeat(40), VISITOR_IP_HASH_SECRET: 'h'.repeat(40), VISITOR_DATA_REGION_NOTICE: '本機隔離測試資料庫', VISITOR_STORE_RAW_IP: 'false' });
  delete process.env.VERCEL; delete process.env.VERCEL_ENV;
  const { default: handler } = await import('../api/analytics.js');
  const server = createServer(handler); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`; process.env.VISITOR_PUBLIC_ORIGIN = origin;
  await db.execute({ sql: 'INSERT INTO visitor_settings VALUES(?,1,?,?)', args: ['test', Date.now(), 'fixture'] });
  for (const role of ['analyst', 'reviewer', 'exporter', 'admin']) await db.execute({ sql: 'INSERT INTO visitor_admin_users VALUES(?,?,?,?,?,1,?)', args: [role, 'test', role, passwordHash('test-only-password-1234'), role, Date.now()] });
  const jar = () => ({ values: {}, csrf: '', adminCsrf: '' });
  const client = async (path, body, state = jar(), extras = {}) => {
    const response = await fetch(origin + '/api/' + path, { method: body ? 'POST' : 'GET', headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: Object.entries(state.values).map(([k,v])=>k+'='+v).join('; '), 'X-Visitor-CSRF': state.csrf, 'X-CSRF-Token': state.adminCsrf, ...extras }, body: body ? JSON.stringify(body) : undefined });
    for (const item of response.headers.getSetCookie()) { const [key, value] = item.split(';')[0].split('='); state.values[key] = value; }
    const text = await response.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: response.status, data, response };
  };
  const anonymous = jar();
  assert.equal((await client('visitors/count')).data.totalVisits, 0);
  assert.equal((await client('visitors/policy')).data.enabled, true);
  assert.equal(Object.keys(anonymous.values).length, 0);
  assert.equal((await client('visitors/policy')).data.collectionMode, 'automatic');
  anonymous.values.healing_statistics_preference = 'declined';
  assert.equal((await client('visitors/session', {}, anonymous, { purpose: 'prefetch' })).status, 403);
  assert.equal((await client('visitors/session', {}, anonymous, { Origin: 'https://evil.example' })).status, 403);
  const init = await client('visitors/session', {}, anonymous); anonymous.csrf = init.data.csrf;
  assert.equal(anonymous.values.healing_statistics_preference, '');
  assert.ok(anonymous.values.healing_visitor); assert.match(init.response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  const requestId = randomUUID();
  assert.equal((await client('visitors/track', { request_id: requestId }, anonymous, { 'X-Visitor-CSRF': '' })).status, 403);
  const tracked = await client('visitors/track', { request_id: requestId, ip: '1.1.1.1', country: 'TW' }, anonymous);
  assert.equal(tracked.data.totalVisits, 1); assert.equal(tracked.data.counted, true);
  assert.deepEqual(Object.keys(tracked.data).sort(), ['counted', 'totalVisits', 'updatedAt']);
  assert.equal((await client('visitors/track', { request_id: requestId }, anonymous)).data.counted, false);
  const stored = (await db.execute('SELECT * FROM visitor_logs')).rows[0]; assert.equal(stored.ip_hash, null); assert.equal(stored.country_code, null); assert.equal(stored.ip_address_encrypted, null);
  assert.deepEqual(Object.keys((await client('visitors/count')).data).sort(), ['totalVisits', 'updatedAt']);
  assert.equal((await client('visitors/track', { request_id: randomUUID() }, anonymous)).data.counted, false);
  const secondBrowser = jar();
  secondBrowser.csrf = (await client('visitors/session', {}, secondBrowser)).data.csrf;
  assert.equal((await client('visitors/track', { request_id: randomUUID() }, secondBrowser)).data.totalVisits, 2);
  assert.equal((await client('admin/visitors/overview')).status, 401);
  for (const role of ['analyst', 'reviewer', 'exporter', 'admin']) {
    const state = jar(), login = await client('admin/login', { username: role, password: 'test-only-password-1234' }, state); assert.equal(login.status, 200); state.adminCsrf = login.data.csrf;
    assert.equal((await client('admin/visitors/overview', null, state)).status, 200);
    assert.equal((await client('admin/visitors/logs', null, state)).status, role === 'analyst' ? 403 : 200);
    const exported = await client('admin/visitors/export', null, state); assert.equal(exported.status, ['exporter', 'admin'].includes(role) ? 200 : 403);
    if (exported.status === 200) { assert.match(exported.response.headers.get('content-type'), /text\/csv/); assert.match(exported.data, /Asia\/Taipei/); }
    assert.equal((await client('admin/visitors/settings', null, state)).status, role === 'admin' ? 200 : 403);
    assert.equal((await client('admin/visitors/ip-reveal', { id: 1, reason: '隔離環境權限驗證測試' }, state)).status, 403);
    if (role === 'admin') {
      assert.equal((await client('admin/visitors/settings', { enabled: false }, state, { 'X-CSRF-Token': '' })).status, 403);
      assert.equal((await client('admin/visitors/settings', { enabled: false }, state)).status, 200);
      assert.equal((await client('visitors/policy')).data.enabled, false);
      assert.equal((await client('visitors/session', {}, jar())).status, 503);
      assert.equal((await client('admin/visitors/settings', { enabled: true }, state)).status, 200);
      for (const report of ['trends','countries','cities','districts','devices','software','sources','filters','audit','users']) assert.equal((await client('admin/visitors/'+report, null, state)).status, 200, report);
    }
    await client('admin/logout', {}, state); assert.equal((await client('admin/me', null, state)).status, 401);
  }
  assert.equal((await client('visitors/cleanup')).status, 401);
  assert.ok((await db.execute("SELECT COUNT(*) AS n FROM visitor_admin_audit WHERE outcome='denied'")).rows[0].n >= 4);
  const expiring = jar(), signedIn = await client('admin/login', { username: 'admin', password: 'test-only-password-1234' }, expiring);
  assert.equal(signedIn.status, 200);
  await db.execute('UPDATE visitor_admin_sessions SET expires_at=0');
  assert.equal((await client('admin/me', null, expiring)).status, 401);
  database().close();
  const outage = await client('visitors/count'); assert.equal(outage.status, 503); assert.match(outage.data.error, /統計服務暫時/);
});
