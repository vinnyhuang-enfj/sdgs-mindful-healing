import { randomUUID } from 'node:crypto';
import { transaction } from './db.js';
import { hash, encryptIp, fail } from './security.js';
import { normalizeGeo, normalizeDevice, normalizeSource, normalizeIp, maskIp, taipeiParts, UNKNOWN } from './metadata.js';

export async function count(db, environment) {
  const row = (await db.execute({ sql: 'SELECT total_visits,updated_at FROM visitor_statistics WHERE environment=?', args: [environment] })).rows[0];
  return { totalVisits: Number(row?.total_visits || 0), updatedAt: row?.updated_at ? new Date(Number(row.updated_at)).toISOString() : null };
}
export async function enabled(db, c) {
  if (!c.enabled) return false;
  const row = (await db.execute({ sql: 'SELECT collection_enabled FROM visitor_settings WHERE environment=?', args: [c.environment] })).rows[0];
  return Number(row?.collection_enabled) === 1;
}
export async function audit(db, c, actor, action, target, outcome = 'success', now = Date.now()) {
  await db.execute({ sql: 'INSERT INTO visitor_admin_audit(environment,actor_id,action,target_reference,occurred_at,outcome) VALUES(?,?,?,?,?,?)', args: [c.environment, actor, action, target?.slice(0, 300) || null, now, outcome] });
}
export async function limit(tx, c, key, maximum, windowMs, now) {
  const window = Math.floor(now / windowMs) * windowMs;
  await tx.execute({ sql: `INSERT INTO visitor_rate_limits(environment,key_hash,window_start,count,expires_at) VALUES(?,?,?,1,?)
    ON CONFLICT(environment,key_hash,window_start) DO UPDATE SET count=count+1`, args: [c.environment, hash(key, c.hashSecret || c.sessionSecret), window, window + windowMs * 2] });
  const row = (await tx.execute({ sql: 'SELECT count FROM visitor_rate_limits WHERE environment=? AND key_hash=? AND window_start=?', args: [c.environment, hash(key, c.hashSecret || c.sessionSecret), window] })).rows[0];
  return Number(row.count) <= maximum;
}
export async function rateLimit(db, c, key, maximum = 30, windowMs = 60000) {
  const allowed = await transaction(db, tx => limit(tx, c, key, maximum, windowMs, Date.now()));
  if (!allowed) throw fail(429, '請稍後再試');
}

async function bump(tx, table, keys, now) {
  const columns = Object.keys(keys), values = Object.values(keys);
  const hasTime = table === 'visitor_statistics' || table === 'visitor_daily_statistics';
  const fields = [...columns, 'total_visits', ...(hasTime ? ['updated_at'] : [])];
  await tx.execute({ sql: `INSERT INTO ${table}(${fields.join(',')}) VALUES(${fields.map(() => '?').join(',')})
    ON CONFLICT(${columns.join(',')}) DO UPDATE SET total_visits=total_visits+1${hasTime ? ',updated_at=excluded.updated_at' : ''}`,
    args: [...values, 1, ...(hasTime ? [now] : [])] });
}

export async function track(db, c, input, now = Date.now()) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId || '')) throw fail(400, 'request_id 必須為 UUID v4');
  const ip = input.trusted ? normalizeIp(input.headers['x-vercel-forwarded-for']?.split(',')[0]?.trim()) : null;
  const ipHash = ip ? hash(ip, c.hashSecret) : null;
  const metadata = { ...normalizeGeo(input.headers, input.trusted), ...normalizeDevice(input.headers, input.hints, c.modelEnabled), ...normalizeSource(input.source) };
  const { date, hour } = taipeiParts(now);
  return transaction(db, async tx => {
    const dedup = (await tx.execute({ sql: 'SELECT visit_id FROM visitor_request_dedup WHERE environment=? AND visitor_id=? AND request_id=? AND expires_at>?', args: [c.environment, input.visitorId, input.requestId, now] })).rows[0];
    if (dedup) return { ...(await count(tx, c.environment)), counted: false };
    if (!await limit(tx, c, `visitor:${input.visitorId}`, 30, 60000, now)) return { limited: true };
    if (ipHash && !await limit(tx, c, `network:${ipHash}`, 300, 60000, now)) return { limited: true };
    const session = (await tx.execute({ sql: 'SELECT * FROM visitor_sessions WHERE environment=? AND visitor_id=?', args: [c.environment, input.visitorId] })).rows[0];
    const fresh = !session || now - Number(session.last_activity_at) >= c.sessionMs;
    const visitId = fresh ? randomUUID() : session.current_visit_id;
    if (fresh) {
      const row = { visit_id: visitId, visitor_id: input.visitorId, environment: c.environment,
        ip_address_encrypted: encryptIp(ip, c), ip_hash: ipHash, ip_masked: maskIp(ip), ...metadata,
        visit_date: date, visited_at: now, last_activity_at: now, created_at: now,
        raw_ip_expires_at: c.rawIp && ip ? now + c.rawDays * 86400000 : null };
      await tx.execute({ sql: `INSERT INTO visitor_logs(${Object.keys(row).join(',')}) VALUES(${Object.keys(row).map(() => '?').join(',')})`, args: Object.values(row).map(v => v ?? null) });
      const base = { environment: c.environment, statistic_date: date };
      const unknown = value => value || UNKNOWN;
      await bump(tx, 'visitor_statistics', { environment: c.environment }, now);
      await bump(tx, 'visitor_daily_statistics', base, now);
      await bump(tx, 'visitor_region_statistics', { ...base, country_code: unknown(metadata.country_code), county_city: unknown(metadata.county_city), district: unknown(metadata.district) }, now);
      await bump(tx, 'visitor_device_statistics', { ...base, device_type: metadata.device_type, device_brand: unknown(metadata.device_brand), device_family: unknown(metadata.device_family), device_model_key: metadata.device_model ? `model:${metadata.device_model}` : metadata.device_model_raw ? `code:${metadata.device_model_raw}` : UNKNOWN }, now);
      await bump(tx, 'visitor_software_statistics', { ...base, os_name: unknown(metadata.os_name), os_version: unknown(metadata.os_version), browser_name: unknown(metadata.browser_name), browser_version: unknown(metadata.browser_version), browser_context: unknown(metadata.browser_context) }, now);
      await bump(tx, 'visitor_source_statistics', { ...base, referrer_domain: unknown(metadata.referrer_domain), utm_source: unknown(metadata.utm_source), utm_medium: unknown(metadata.utm_medium), utm_campaign: unknown(metadata.utm_campaign) }, now);
      await bump(tx, 'visitor_hourly_statistics', { ...base, statistic_hour: hour }, now);
    } else {
      await tx.execute({ sql: 'UPDATE visitor_logs SET last_activity_at=? WHERE environment=? AND visit_id=?', args: [now, c.environment, visitId] });
    }
    await tx.execute({ sql: `INSERT INTO visitor_sessions VALUES(?,?,?,?,?,?) ON CONFLICT(environment,visitor_id)
      DO UPDATE SET current_visit_id=excluded.current_visit_id,session_started_at=excluded.session_started_at,last_activity_at=excluded.last_activity_at,updated_at=excluded.updated_at`, args: [c.environment, input.visitorId, visitId, fresh ? now : session.session_started_at, now, now] });
    await tx.execute({ sql: `INSERT INTO visitor_request_dedup VALUES(?,?,?,?,?) ON CONFLICT(environment,visitor_id,request_id)
      DO UPDATE SET visit_id=excluded.visit_id,expires_at=excluded.expires_at`, args: [c.environment, input.visitorId, input.requestId, visitId, now + c.dedupMs] });
    return { ...(await count(tx, c.environment)), counted: fresh };
  }).then(result => { if (result.limited) throw fail(429, '請稍後再試'); return result; });
}

export async function cleanup(db, c, actor = 'cron', now = Date.now()) {
  const result = await transaction(db, async tx => {
    const affected = {};
    const run = async (key, sql, args) => { affected[key] = (await tx.execute({ sql, args })).rowsAffected; };
    await run('rawIp', 'UPDATE visitor_logs SET ip_address_encrypted=NULL,raw_ip_expires_at=NULL WHERE environment=? AND raw_ip_expires_at<=?', [c.environment, now]);
    await run('logs', 'DELETE FROM visitor_logs WHERE id IN (SELECT id FROM visitor_logs WHERE environment=? AND visited_at<? LIMIT 5000)', [c.environment, now - c.logDays * 86400000]);
    await run('sessions', 'DELETE FROM visitor_sessions WHERE environment=? AND last_activity_at<?', [c.environment, now - 86400000]);
    await run('dedup', 'DELETE FROM visitor_request_dedup WHERE environment=? AND expires_at<=?', [c.environment, now]);
    await run('limits', 'DELETE FROM visitor_rate_limits WHERE environment=? AND expires_at<=?', [c.environment, now]);
    await run('adminSessions', 'DELETE FROM visitor_admin_sessions WHERE environment=? AND expires_at<=?', [c.environment, now]);
    await run('audit', 'DELETE FROM visitor_admin_audit WHERE environment=? AND occurred_at<?', [c.environment, now - 365 * 86400000]);
    await audit(tx, c, actor, 'cleanup', JSON.stringify(affected), 'success', now);
    return affected;
  });
  return result;
}
