import { createHmac, timingSafeEqual, randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';
import { config } from './config.js';

export const fail = (status, message) => Object.assign(new Error(message), { status });
export const hash = (value, secret) => createHmac('sha256', secret).update(value).digest('hex');
export function equal(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && timingSafeEqual(x, y);
}
export const opaque = () => randomBytes(32).toString('base64url');
export function passwordHash(password) {
  if (typeof password !== 'string' || password.length < 16 || password.length > 200) throw fail(400, '密碼須為 16–200 個字元');
  const salt = randomBytes(16).toString('base64url');
  return `scrypt:${salt}:${scryptSync(password, salt, 32).toString('base64url')}`;
}
export function verifyPassword(password, encoded) {
  const [algorithm, salt, digest] = String(encoded || '').split(':');
  if (algorithm !== 'scrypt' || !salt || !digest || typeof password !== 'string' || password.length > 200) return false;
  return equal(scryptSync(password, salt, 32).toString('base64url'), digest);
}
export function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(part => {
    const i = part.indexOf('='); return i > 0 ? [part.slice(0, i).trim(), part.slice(i + 1)] : ['', ''];
  }));
}
export function cookie(res, name, value, maxAge) {
  const secure = process.env.NODE_ENV === 'production' || process.env.VERCEL ? '; Secure' : '';
  const item = `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
  const previous = res.getHeader('Set-Cookie') || [];
  res.setHeader('Set-Cookie', [...(Array.isArray(previous) ? previous : [previous]), item]);
}
export function signedVisitor(id, c) { return `${id}.${hash(`${c.environment}:${id}`, c.sessionSecret)}`; }
export function visitor(req, c) {
  const [id, signature] = (cookies(req).healing_visitor || '').split('.');
  return /^[0-9a-f-]{36}$/i.test(id || '') && equal(signature, hash(`${c.environment}:${id}`, c.sessionSecret)) ? id : null;
}
export const visitorCsrf = (id, c) => hash(`csrf:${c.environment}:${id}`, c.sessionSecret);
export function sameOrigin(req) {
  const c = config();
  const allowed = new Set([c.origin]);
  if (process.env.VERCEL_URL) allowed.add(`https://${process.env.VERCEL_URL}`);
  if (!allowed.has(req.headers.origin)) throw fail(403, '請由本站發送請求');
  if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) throw fail(403, '跨站請求已拒絕');
}
export function requireVisitor(req, c) {
  const id = visitor(req, c);
  if (!id || !equal(req.headers['x-visitor-csrf'], visitorCsrf(id, c))) throw fail(403, '統計工作階段無效');
  return id;
}
export function encryptIp(ip, c) {
  if (!c.rawIp || !ip) return null;
  const key = Buffer.from(c.ipKey, 'base64');
  if (key.length !== 32) throw fail(503, 'IP 加密尚未設定');
  const nonce = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, nonce);
  const ciphertext = Buffer.concat([cipher.update(ip, 'utf8'), cipher.final()]);
  return JSON.stringify({ version: c.ipKeyVersion, nonce: nonce.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') });
}
export function decryptIp(value, c) {
  const packet = JSON.parse(value);
  if (packet.version !== c.ipKeyVersion) throw fail(409, '此資料的金鑰版本目前不可用');
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(c.ipKey, 'base64'), Buffer.from(packet.nonce, 'base64'));
  decipher.setAuthTag(Buffer.from(packet.tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(packet.ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

export const ROLE_PERMISSIONS = {
  analyst: ['analytics.read'],
  reviewer: ['analytics.read', 'analytics.logs.read'],
  exporter: ['analytics.read', 'analytics.logs.read', 'analytics.export'],
  admin: ['analytics.read', 'analytics.logs.read', 'analytics.export', 'analytics.ip.lookup', 'analytics.ip.reveal', 'analytics.manage']
};
