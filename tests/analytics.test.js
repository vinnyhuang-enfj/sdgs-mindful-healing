import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { fixture, testConfig, visit } from './helpers.js';
import { track, count, cleanup } from '../lib/analytics/repository.js';
import { report, filters, logs, csv, filterOptions } from '../lib/analytics/reports.js';
import { normalizeGeo, normalizeDevice, normalizeSource, normalizeIp, maskIp, taipeiParts, excludedRequest, counties } from '../lib/analytics/metadata.js';
import { encryptIp, decryptIp, passwordHash, verifyPassword } from '../lib/analytics/security.js';
import { migrate } from '../scripts/migrate.js';
import { collectionReady } from '../lib/analytics/config.js';
import { createClient } from '@libsql/client';
const now = Date.now();

test('sessions: refresh, multiple tabs, 30-minute inactivity, and distinct browsers on one IP', async t => {
  const { db } = await fixture(t), c = testConfig(), input = visit();
  assert.equal((await count(db, c.environment)).totalVisits, 0);
  assert.equal((await track(db, c, input, now)).totalVisits, 1);
  assert.equal((await track(db, c, input, now + 1000)).counted, false);
  assert.equal((await track(db, c, { ...input, requestId: randomUUID() }, now + 29 * 60000)).counted, false);
  assert.equal((await track(db, c, { ...input, requestId: randomUUID() }, now + 58 * 60000)).counted, false);
  assert.equal((await track(db, c, { ...input, requestId: randomUUID() }, now + 88 * 60000)).totalVisits, 2);
  assert.equal((await track(db, c, visit(), now)).totalVisits, 3);
  const before = (await db.execute('SELECT * FROM visitor_sessions ORDER BY visitor_id')).rows;
  await count(db, c.environment); await count(db, c.environment);
  assert.deepEqual((await db.execute('SELECT * FROM visitor_sessions ORDER BY visitor_id')).rows, before);
  await assert.rejects(track(db, c, { ...input, requestId: 'invalid' }), { status: 400 });
});

test('parallel transactions serialize the same browser and keep every aggregate consistent', async t => {
  const { db } = await fixture(t), c = testConfig(), id = randomUUID();
  const clients = Array.from({ length: 6 }, () => db);
  const results = await Promise.all(clients.map(client => track(client, c, visit({ visitorId: id }), now)));
  assert.equal(results.filter(result => result.counted).length, 1);
  await Promise.all(clients.map(client => track(client, c, visit(), now + 1000)));
  for (const table of ['visitor_statistics', 'visitor_daily_statistics', 'visitor_region_statistics', 'visitor_device_statistics', 'visitor_software_statistics', 'visitor_source_statistics', 'visitor_hourly_statistics']) {
    assert.equal(Number((await db.execute(`SELECT SUM(total_visits) AS n FROM ${table}`)).rows[0].n), 7, table);
  }
  assert.equal((await db.execute('SELECT COUNT(*) AS n FROM visitor_logs')).rows[0].n, 7);
});

test('commit-unknown retry reuses request_id; mid-transaction failure rolls back all tables', async t => {
  const { db } = await fixture(t), c = testConfig(), input = visit();
  let once = true;
  const uncertain = { transaction: async mode => {
    const tx = await db.transaction(mode);
    return { execute: query => tx.execute(query), get closed() { return tx.closed; }, close: () => tx.close(), rollback: () => tx.rollback(), commit: async () => {
      await tx.commit(); if (once) { once = false; throw Object.assign(new Error('commit result unknown'), { code: 'TIMEOUT' }); }
    } };
  } };
  assert.equal((await track(uncertain, c, input, now)).totalVisits, 1);
  const broken = { transaction: async mode => {
    const tx = await db.transaction(mode);
    return { execute: query => { if (String(query.sql).includes('INSERT INTO visitor_device_statistics')) throw new Error('injected failure'); return tx.execute(query); }, get closed() { return tx.closed; }, close: () => tx.close(), rollback: () => tx.rollback(), commit: () => tx.commit() };
  } };
  await assert.rejects(track(broken, c, visit(), now), /injected failure/);
  assert.equal((await count(db, c.environment)).totalVisits, 1);
  assert.equal((await db.execute('SELECT COUNT(*) AS n FROM visitor_logs')).rows[0].n, 1);
});

test('Taipei midnight, environment separation, cleanup and migration replay preserve historical totals', async t => {
  const { db } = await fixture(t), c = testConfig(), input = visit();
  const midnight = Date.parse('2026-12-06T16:00:00Z');
  await track(db, c, input, midnight - 1000);
  await track(db, c, { ...input, requestId: randomUUID() }, midnight + 1000);
  await track(db, testConfig({ environment: 'preview' }), input, midnight);
  assert.equal((await count(db, c.environment)).totalVisits, 1);
  assert.equal((await count(db, 'preview')).totalVisits, 1);
  assert.equal((await db.execute("SELECT statistic_date FROM visitor_daily_statistics WHERE environment='test'")).rows[0].statistic_date, '2026-12-06');
  const result = await cleanup(db, c, 'test', midnight + 100 * 86400000);
  assert.equal(result.logs, 1);
  await cleanup(db, c, 'test', midnight + 100 * 86400000);
  await migrate(db);
  assert.equal((await count(db, c.environment)).totalVisits, 1);
  assert.equal((await db.execute("SELECT COUNT(*) AS n FROM visitor_logs WHERE environment='preview'")).rows[0].n, 1);
  assert.equal((await db.execute("SELECT SUM(total_visits) AS n FROM visitor_device_statistics WHERE environment='test'")).rows[0].n, 1);
  assert.deepEqual(taipeiParts(midnight), { date: '2026-12-07', hour: 0 });
});

test('IP normalization, trusted geography, ambiguity, device precision and sensitive source stripping', () => {
  assert.equal(normalizeIp('not an IP'), null); assert.equal(normalizeIp('2001:0db8::1'), '2001:db8::1');
  assert.equal(maskIp('203.0.113.12'), '203.0.113.*'); assert.equal(maskIp('2001:db8::1'), '2001:db8:0:*');
  assert.equal(counties.length, 22);
  const geo = city => normalizeGeo({ 'x-vercel-ip-country': 'TW', 'x-vercel-ip-city': city }, true);
  assert.equal(geo('Taipei').county_city, '臺北市'); assert.equal(geo('Taipei').district, null);
  assert.equal(geo('中正區').district, null);
  const exact = normalizeGeo({ 'x-vercel-ip-country': 'TW', 'x-vercel-ip-city': '中正區', 'x-vercel-ip-postal-code': '100' }, true);
  assert.equal(exact.district, '中正區'); assert.equal(exact.county_city, '臺北市');
  assert.equal(normalizeGeo({ 'x-vercel-ip-country': 'TW' }, false).geo_source, 'unknown');
  const iphone = normalizeDevice({ 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1 Line/14.17.0' });
  assert.equal(iphone.device_family, 'iPhone'); assert.equal(iphone.device_model, null); assert.equal(iphone.device_model_raw, null); assert.equal(iphone.browser_context, 'line_webview');
  const android = normalizeDevice({ 'user-agent': 'Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36' });
  assert.equal(android.device_brand, 'Samsung'); assert.equal(android.device_model, null); assert.equal(android.device_model_raw, 'SM-S918B');
  const pixel = normalizeDevice({}, { model: 'Pixel 9 Pro', platform: 'Android', mobile: true });
  assert.equal(pixel.device_model, 'Pixel 9 Pro'); assert.equal(pixel.device_type, 'mobile');
  assert.equal(normalizeDevice({}, { model: 'Pixel 9 Pro' }, false).device_model_raw, null);
  assert.equal(normalizeDevice({}).device_type, 'unknown');
  assert.equal(normalizeDevice({}, null).device_type, 'unknown');
  assert.equal(normalizeSource(null).referrer_domain, null);
  assert.equal(normalizeSource({ referrer_domain: 'https://example.com/private?email=x@example.com', utm_source: 'LINE', utm_medium: '0912-345-678', utm_campaign: 'x@example.com' }).referrer_domain, 'example.com');
  assert.equal(normalizeSource({ utm_medium: '0912-345-678' }).utm_medium, null);
  assert.equal(excludedRequest({ purpose: 'prefetch' }), true);
});

test('IP encryption is opt-in, authenticated, versioned, and passwords use salted hashes', () => {
  const c = testConfig({ rawIp: true, ipKey: randomBytes(32).toString('base64'), ipKeyVersion: 'v1' });
  const encrypted = encryptIp('203.0.113.12', c);
  assert.equal(encrypted.includes('203.0.113.12'), false); assert.equal(decryptIp(encrypted, c), '203.0.113.12');
  assert.equal(encryptIp('203.0.113.12', { ...c, rawIp: false }), null);
  const modified = JSON.parse(encrypted); modified.tag = randomBytes(16).toString('base64');
  assert.throws(() => decryptIp(JSON.stringify(modified), c));
  assert.throws(() => decryptIp(encrypted, { ...c, ipKeyVersion: 'v2' }), { status: 409 });
  const hash = passwordHash('test-only-long-password'); assert.equal(verifyPassword('test-only-long-password', hash), true); assert.equal(verifyPassword('wrong', hash), false);
});

test('expired encrypted IP is purged before logs; privacy configuration fails closed', async t => {
  const { db } = await fixture(t), c = testConfig({ rawIp: true, ipKey: randomBytes(32).toString('base64') });
  await track(db, c, visit(), now - 31 * 86400000);
  assert.ok((await db.execute('SELECT ip_address_encrypted FROM visitor_logs')).rows[0].ip_address_encrypted);
  assert.equal((await cleanup(db, c, 'test', now)).rawIp, 1);
  assert.equal((await db.execute('SELECT ip_address_encrypted FROM visitor_logs')).rows[0].ip_address_encrypted, null);
  assert.equal((await count(db, c.environment)).totalVisits, 1);
  assert.equal(collectionReady(testConfig()), false);
  assert.equal(collectionReady(testConfig({ regionNotice: '本機隔離測試' })), true);
  assert.equal(collectionReady(testConfig({ regionNotice: '本機隔離測試', hashSecret: '' })), false);
});

test('incompatible legacy tables stop migration without modifying their data', async t => {
  const db = createClient({ url: 'file::memory:' }); t.after(() => db.close());
  await db.execute('CREATE TABLE visitor_logs(id INTEGER PRIMARY KEY,old_value TEXT)');
  await db.execute("INSERT INTO visitor_logs VALUES(1,'original')");
  await assert.rejects(migrate(db), /Legacy visitor schema/);
  assert.equal((await db.execute('SELECT old_value FROM visitor_logs')).rows[0].old_value, 'original');
});

test('reports, linked filters, unknowns, CSV injection guard and protected log projections', async t => {
  const { db } = await fixture(t), c = testConfig({ minCell: 2 });
  for (let i = 0; i < 3; i++) await track(db, c, visit(), now + i);
  await track(db, c, visit({ headers: {} }), now);
  const f = filters({});
  const overview = await report(db, c, 'overview', f); assert.equal(overview.rangeVisits, 4); assert.equal(overview.unknownCountry, 4);
  const devices = await report(db, c, 'devices', f); assert.equal(devices.total, 4); assert.equal(devices.modelRecognitionRate, 0); assert.equal(devices.unknownModelRate, 1);
  for (const name of ['countries', 'cities', 'districts', 'software', 'sources']) assert.equal((await report(db, c, name, f)).rows.reduce((n, r) => n + r.total, 0), 4);
  assert.equal((await report(db, c, 'trends', f)).daily[0].total, 4);
  const rows = await logs(db, c, f, { pageSize: 2, sort: 'visited_at; DROP TABLE visitor_logs;' }); assert.equal(rows.rows.length, 2); assert.equal(rows.total, 4);
  for (const row of rows.rows) for (const field of ['visitor_id', 'visit_id', 'ip_hash', 'ip_address_encrypted', 'user_agent']) assert.equal(field in row, false);
  const injection = filters({ device_brand: "x' OR 1=1--" }); assert.equal((await logs(db, c, injection)).total, 0);
  assert.ok((await filterOptions(db, c, f)).options.device_type.includes('desktop'));
  assert.throws(() => filters({ from: '2026-02-30' }), { status: 400 });
  const output = csv([{ field: '=HYPERLINK("x")', another: ' +cmd', total: 4 }], { 時區: 'Asia/Taipei' });
  assert.ok(output.startsWith('\ufeff')); assert.ok(output.includes("'=HYPERLINK")); assert.ok(output.includes("' +cmd"));
  const historical = filters({ from: '2025-01-01', to: '2025-01-31', device_type: 'desktop' });
  await assert.rejects(report(db, c, 'trends', historical), { status: 422 });
});

test('legacy schema, core scene and existing interactions remain unchanged by analytics and responsive navigation', async t => {
  const { db } = await fixture(t);
  await db.execute('CREATE TABLE original_content(id INTEGER)'); await migrate(db);
  assert.equal((await db.execute("SELECT name FROM sqlite_master WHERE name='original_content'")).rows.length, 1);
  const current = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const original = execFileSync('git', ['show', 'd6c04e14fed115f1a317322d360fa2f41df1b279:index.html'], { encoding: 'utf8', maxBuffer: 4e6 });
  const loader = /\s*<script>\s*window\.addEventListener\('load',\s*function\s*\(\)\s*\{[\s\S]*?visitorCounterScript[\s\S]*?<\/script>/;
  const protectedContent = html => {
    html = html.replace(loader, '').replaceAll('\r\n', '\n').trim();
    const scene = html.indexOf('  <!-- Character Dialogue');
    const camera = html.indexOf('    function getCameraView');
    const panels = html.indexOf('    function openPanel');
    assert.ok(scene > 0 && camera > scene && panels > camera);
    return [html.slice(0, html.indexOf('  <style>')), html.slice(scene, camera), html.slice(panels)];
  };
  assert.deepEqual(protectedContent(current), protectedContent(original));
  const entries = await readdir(new URL('../public/', import.meta.url));
  for (const forbidden of ['lib', 'migrations', '.env', 'api', 'package.json', 'node_modules']) assert.equal(entries.includes(forbidden), false);
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  let listener, network = 0;
  runInNewContext(sw, { self: { location: { origin: 'https://test.example' }, addEventListener: (name, fn) => { if (name === 'fetch') listener = fn; } }, URL, fetch: async () => { network++; return 'network'; } });
  for (const path of ['/api/visitors/count', '/admin/visitors']) {
    let response;
    listener({ request: { method: 'GET', url: 'https://test.example' + path, mode: 'navigate' }, respondWith: promise => { response = promise; } });
    assert.equal(await response, 'network');
  }
  assert.equal(network, 2);
});
