import { randomUUID } from 'node:crypto';
import { database } from '../lib/analytics/db.js';
import { config, collectionReady } from '../lib/analytics/config.js';
import { count, enabled, track, cleanup, audit, rateLimit } from '../lib/analytics/repository.js';
import { clean, normalizeIp, excludedRequest } from '../lib/analytics/metadata.js';
import { cookie, cookies, visitor, signedVisitor, visitorCsrf, requireVisitor, sameOrigin, fail, equal, hash, decryptIp } from '../lib/analytics/security.js';
import { login, authorize, saveUser } from '../lib/analytics/admin-auth.js';
import { report, filters, filterOptions, logs, csv } from '../lib/analytics/reports.js';

export const maxDuration = 30;
const json = (res, status, data) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(data)); };
async function bodyOf(req) {
  if (req.body && typeof req.body === 'object') {
    if (JSON.stringify(req.body).length > 8192) throw fail(413, '請求過大');
    return req.body;
  }
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 8192) throw fail(413, '請求過大'); }
  try { return raw ? JSON.parse(raw) : {}; } catch { throw fail(400, 'JSON 格式不正確'); }
}
const ttl = 90 * 86400;
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const c = config();
  const url = new URL(req.url, c.origin);
  const path = (Array.isArray(req.query?.path) ? req.query.path.join('/') : req.query?.path) || url.pathname.replace(/^\/api\//, '');
  try {
    if (req.method === 'POST') sameOrigin(req);
    const body = req.method === 'POST' ? await bodyOf(req) : {};
    if (path === 'visitors/opt-out' && req.method === 'POST') {
      cookie(res, 'healing_visitor', '', 0); cookie(res, 'healing_statistics_preference', 'declined', ttl);
      return json(res, 200, { ok: true });
    }
    if (path === 'visitors/policy' && req.method === 'GET') {
      let active = false;
      if (collectionReady(c)) active = await enabled(database(), c);
      return json(res, 200, { enabled: active, modelEnabled: c.modelEnabled, rawIpEnabled: c.rawIp,
        logRetentionDays: c.logDays, rawIpRetentionDays: c.rawDays, regionNotice: c.regionNotice, privacyEmail: c.privacyEmail, refreshSeconds: 60 });
    }
    const db = database();
    if (path === 'visitors/count' && req.method === 'GET') return json(res, 200, await count(db, c.environment));
    if (['visitors/session', 'visitors/track', 'visitors/activity'].includes(path) && req.method === 'POST') {
      if (!collectionReady(c) || !await enabled(db, c)) throw fail(503, '訪客統計尚未啟用');
      if (body.consent !== true || excludedRequest(req.headers)) throw fail(403, '不符合統計蒐集條件');
      if (path === 'visitors/session') {
        await rateLimit(db, c, `initialize:${process.env.VERCEL === '1' ? req.headers['x-vercel-forwarded-for'] || 'unknown' : 'local'}`, 300);
        const id = visitor(req, c) || randomUUID();
        cookie(res, 'healing_visitor', signedVisitor(id, c), ttl);
        cookie(res, 'healing_statistics_preference', 'allowed', ttl);
        return json(res, 200, { csrf: visitorCsrf(id, c) });
      }
      const id = requireVisitor(req, c);
      if (cookies(req).healing_statistics_preference !== 'allowed') throw fail(403, '尚未允許統計');
      const result = await track(db, c, { visitorId: id, requestId: body.request_id, headers: req.headers,
        hints: body.device_hints || {}, source: body.source || {}, trusted: process.env.VERCEL === '1' });
      return json(res, 200, result);
    }
    if (path === 'admin/login' && req.method === 'POST') {
      if (c.sessionSecret.length < 32) throw fail(503, '管理員驗證尚未設定');
      return json(res, 200, await login(db, c, req, res, body));
    }
    if (path === 'visitors/cleanup' && req.method === 'GET') {
      if (!process.env.CRON_SECRET || !equal(req.headers.authorization, `Bearer ${process.env.CRON_SECRET}`)) throw fail(401, '無效排程授權');
      return json(res, 200, { ok: true, affected: await cleanup(db, c) });
    }
    if (path.startsWith('admin/')) {
      const action = path.replace(/^admin\//, '');
      const name = action.replace(/^visitors\//, '');
      const permission = name === 'logs' ? 'analytics.logs.read' : name === 'export' ? 'analytics.export' :
        name === 'ip-lookup' ? 'analytics.ip.lookup' : name === 'ip-reveal' ? 'analytics.ip.reveal' :
          ['settings', 'audit', 'users', 'cleanup'].includes(name) ? 'analytics.manage' : 'analytics.read';
      const actor = await authorize(db, c, req, permission, req.method === 'POST');
      if (action === 'me' && req.method === 'GET') return json(res, 200, { username: actor.username, role: actor.role, permissions: actor.permissions, csrf: actor.csrf_token, environment: c.environment });
      if (action === 'logout' && req.method === 'POST') {
        await db.execute({ sql: 'DELETE FROM visitor_admin_sessions WHERE token_hash=? AND environment=?', args: [actor.token_hash, c.environment] });
        cookie(res, 'healing_admin', '', 0); return json(res, 200, { ok: true });
      }
      if (name === 'settings') {
        if (req.method === 'POST') {
          if (body.enabled === true && (!collectionReady(c) || /尚待|尚未/.test(c.regionNotice))) throw fail(409, '請先完成金鑰、資料位置及隱私告知設定');
          await db.execute({ sql: `INSERT INTO visitor_settings VALUES(?,?,?,?) ON CONFLICT(environment) DO UPDATE SET collection_enabled=excluded.collection_enabled,updated_at=excluded.updated_at,updated_by=excluded.updated_by`, args: [c.environment, body.enabled === true ? 1 : 0, Date.now(), actor.id] });
          await audit(db, c, actor.id, 'collection.update', body.enabled === true ? 'enabled' : 'disabled');
        } else if (req.method !== 'GET') throw fail(405, '不支援的方法');
        return json(res, 200, { environment: c.environment, enabled: await enabled(db, c), configured: collectionReady(c),
          logRetentionDays: c.logDays, rawIpEnabled: c.rawIp, rawIpRetentionDays: c.rawDays, minAggregateCell: c.minCell, regionNotice: c.regionNotice });
      }
      if (name === 'cleanup' && req.method === 'POST') return json(res, 200, { ok: true, affected: await cleanup(db, c, actor.id) });
      if (name === 'audit' && req.method === 'GET') return json(res, 200, { rows: (await db.execute({ sql: 'SELECT actor_id,action,target_reference,occurred_at,outcome FROM visitor_admin_audit WHERE environment=? ORDER BY id DESC LIMIT 100', args: [c.environment] })).rows });
      if (name === 'users') {
        if (req.method === 'POST') return json(res, 200, await saveUser(db, c, actor, body));
        if (req.method === 'GET') return json(res, 200, { rows: (await db.execute({ sql: 'SELECT username,role,enabled,created_at FROM visitor_admin_users WHERE environment=? ORDER BY username', args: [c.environment] })).rows });
      }
      if (['ip-lookup', 'ip-reveal'].includes(name) && req.method === 'POST') {
        const reason = clean(body.reason, 200);
        if (!reason || reason.length < 8) throw fail(400, '請輸入至少 8 字的使用理由');
        await audit(db, c, actor.id, name, JSON.stringify({ id: Number(body.id) || null, reason }), 'requested');
        if (name === 'ip-lookup') {
          const ip = normalizeIp(body.ip);
          if (!ip) throw fail(400, 'IP 格式不正確');
          const rows = (await db.execute({ sql: 'SELECT id,visited_at,ip_masked,country_name,county_city,device_type FROM visitor_logs WHERE environment=? AND ip_hash=? ORDER BY visited_at DESC LIMIT 100', args: [c.environment, hash(ip, c.hashSecret)] })).rows;
          await audit(db, c, actor.id, name, reason);
          return json(res, 200, { rows });
        }
        if (!c.rawIp) { await audit(db, c, actor.id, name, reason, 'denied'); throw fail(403, '完整 IP 儲存未啟用'); }
        const row = (await db.execute({ sql: 'SELECT ip_address_encrypted,raw_ip_expires_at FROM visitor_logs WHERE environment=? AND id=?', args: [c.environment, Number(body.id) || 0] })).rows[0];
        if (!row?.ip_address_encrypted || Number(row.raw_ip_expires_at) <= Date.now()) throw fail(404, '此 IP 已到期或未保存');
        const ip = decryptIp(row.ip_address_encrypted, c);
        await audit(db, c, actor.id, name, reason);
        return json(res, 200, { ip });
      }
      if (req.method !== 'GET') throw fail(405, '不支援的方法');
      const query = Object.fromEntries(url.searchParams), f = filters(query);
      if (name === 'filters') return json(res, 200, await filterOptions(db, c, f));
      if (name === 'export') {
        const detail = query.kind === 'logs';
        if (detail && !actor.permissions.includes('analytics.logs.read')) throw fail(403, '此帳號沒有明細匯出權限');
        let rows;
        if (detail) {
          rows = [];
          for (let page = 1; page <= 100; page++) {
            const data = await logs(db, c, f, { page, pageSize: 100, sort: 'visited_at', order: 'desc' });
            rows.push(...data.rows);
            if (rows.length >= data.total) break;
          }
        } else rows = (await report(db, c, 'trends', f)).daily;
        await audit(db, c, actor.id, 'export', `${detail ? 'masked-logs' : 'aggregate'}:${f.from}:${f.to}:${rows.length}`);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="visitor-report.csv"');
        return res.end(csv(rows, { '報表時區': 'Asia/Taipei', '日期起': f.from, '日期迄': f.to, '篩選條件': JSON.stringify(f),
          '統計口徑': '已允許統計的有效造訪工作階段，非自然人數或心理健康成效', '保存期限': `明細 ${c.logDays} 天；彙總長期保留`,
          '欄位說明': detail ? 'id=明細編號；visited_at=UTC epoch 毫秒；ip_masked=遮罩IP；country_code/name=國家代碼/名稱；county_city/district=縣市/行政區；device_type/brand/family/model/model_raw=裝置類型/品牌/系列/具體型號/原始代碼；os_name/version=系統/版本；browser_name/version/context=瀏覽器/版本/瀏覽環境；referrer_domain=來源網域；utm_source/medium/campaign=推廣標籤；device_precision/geo_accuracy=辨識精度；detection_version=規則版本；geo_source/device_source=資料來源' : 'statistic_date=台灣時間日期；total=有效造訪工作階段人次',
          '匯出上限': detail ? '10000 筆遮罩明細；不含完整 IP 或瀏覽器識別碼' : '每日彙總' }));
      }
      if (name === 'logs') await audit(db, c, actor.id, 'logs.read', `${f.from}:${f.to}`);
      return json(res, 200, { ...(await report(db, c, name, f, query)), timezone: 'Asia/Taipei', range: { from: f.from, to: f.to }, logRetentionDays: c.logDays, minimumCell: c.minCell });
    }
    throw fail(404, '找不到此 API');
  } catch (error) {
    const status = error.status || 503;
    json(res, status, { error: error.status ? error.message : '統計服務暫時無法使用，森林療癒功能不受影響' });
  }
}
