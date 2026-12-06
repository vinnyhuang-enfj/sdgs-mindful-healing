import { randomUUID } from 'node:crypto';
import { cookies, cookie, opaque, hash, equal, verifyPassword, passwordHash, fail, ROLE_PERMISSIONS } from './security.js';
import { audit, rateLimit } from './repository.js';

export async function login(db, c, req, res, body) {
  await rateLimit(db, c, `login:${req.headers['x-vercel-forwarded-for'] || 'unknown'}`, 15, 900000);
  const username = typeof body.username === 'string' ? body.username.trim().slice(0, 80) : '';
  const user = (await db.execute({ sql: 'SELECT * FROM visitor_admin_users WHERE environment=? AND username=? AND enabled=1', args: [c.environment, username] })).rows[0];
  const dummy = 'scrypt:unavailable:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  if (!verifyPassword(body.password, user?.password_hash || dummy) || !user) {
    await audit(db, c, 'anonymous', 'login', null, 'denied');
    throw fail(401, '帳號或密碼不正確');
  }
  const token = opaque(), csrf = opaque(), now = Date.now();
  await db.execute({ sql: 'INSERT INTO visitor_admin_sessions VALUES(?,?,?,?,?,?)', args: [hash(token, c.sessionSecret), c.environment, user.id, csrf, now, now + 8 * 3600000] });
  cookie(res, 'healing_admin', token, 8 * 3600);
  await audit(db, c, user.id, 'login', null);
  return { username: user.username, role: user.role, permissions: ROLE_PERMISSIONS[user.role] || [], csrf, environment: c.environment };
}
export async function authorize(db, c, req, permission, mutation = false) {
  if (c.sessionSecret.length < 32) throw fail(503, '管理員驗證尚未設定');
  const token = cookies(req).healing_admin;
  if (!token || token.length > 100) throw fail(401, '請先登入管理後台');
  const row = (await db.execute({ sql: `SELECT u.id,u.username,u.role,s.csrf_token,s.token_hash FROM visitor_admin_sessions s
    JOIN visitor_admin_users u ON u.id=s.user_id AND u.environment=s.environment
    WHERE s.token_hash=? AND s.environment=? AND s.expires_at>? AND u.enabled=1`, args: [hash(token, c.sessionSecret), c.environment, Date.now()] })).rows[0];
  if (!row) throw fail(401, '登入已過期，請重新登入');
  const permissions = ROLE_PERMISSIONS[row.role] || [];
  if (permission && !permissions.includes(permission)) {
    await audit(db, c, row.id, 'permission', permission, 'denied');
    throw fail(403, '此帳號沒有執行權限');
  }
  if (mutation && !equal(req.headers['x-csrf-token'], row.csrf_token)) throw fail(403, '安全驗證失敗，請重新登入');
  return { ...row, permissions };
}
export async function saveUser(db, c, actor, body) {
  if (!/^[A-Za-z0-9_.-]{3,60}$/.test(body.username || '') || !ROLE_PERMISSIONS[body.role]) throw fail(400, '帳號或角色格式錯誤');
  const existing = (await db.execute({ sql: 'SELECT id FROM visitor_admin_users WHERE environment=? AND username=?', args: [c.environment, body.username] })).rows[0];
  if (existing?.id === actor.id) throw fail(400, '不能透過此介面變更自己的權限');
  if (existing) {
    await db.execute({ sql: 'UPDATE visitor_admin_users SET role=?,enabled=? WHERE id=? AND environment=?', args: [body.role, body.enabled === false ? 0 : 1, existing.id, c.environment] });
  } else {
    await db.execute({ sql: 'INSERT INTO visitor_admin_users VALUES(?,?,?,?,?,1,?)', args: [randomUUID(), c.environment, body.username, passwordHash(body.password), body.role, Date.now()] });
  }
  await audit(db, c, actor.id, 'user.update', body.username);
  return { ok: true };
}
