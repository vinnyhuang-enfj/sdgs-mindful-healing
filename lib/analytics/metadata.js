import { isIP } from 'node:net';
import { UAParser } from 'ua-parser-js';
import postal from './tw-postal.json' with { type: 'json' };

export const DETECTION_VERSION = 'ua-parser-js/1.0.42;rules/1;post/10906';
export const UNKNOWN = '__unknown__';
export function clean(value, max = 100) {
  if (typeof value !== 'string') return null;
  const text = value.normalize('NFKC').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);
  return text && !text.startsWith('__') ? text : null;
}
const normalizeName = value => (clean(value) || '').replaceAll('台', '臺').toLowerCase().replace(/[.\s-]/g, '');
const counties = [...new Set(postal.rows.map(row => row.county))];
export { counties };

export function normalizeIp(value) {
  if (!isIP(value || '')) return null;
  return isIP(value) === 6 ? new URL(`http://[${value}]/`).hostname.slice(1, -1) : value;
}
export function maskIp(value) {
  const ip = normalizeIp(value);
  if (!ip) return null;
  if (isIP(ip) === 4) return ip.split('.').slice(0, 3).join('.') + '.*';
  const [left, right = ''] = ip.split('::');
  const a = left ? left.split(':') : [], b = right ? right.split(':') : [];
  const expanded = ip.includes('::') ? [...a, ...Array(8 - a.length - b.length).fill('0'), ...b] : a;
  return expanded.slice(0, 3).join(':') + ':*';
}
export function normalizeGeo(headers, trusted) {
  if (!trusted) return { geo_source: 'unknown', geo_accuracy: 'unknown' };
  const code = /^[A-Z]{2}$/.test(headers['x-vercel-ip-country'] || '') ? headers['x-vercel-ip-country'] : null;
  let city = headers['x-vercel-ip-city'] || '';
  try { city = decodeURIComponent(city); } catch { city = ''; }
  city = clean(city);
  const region = clean(headers['x-vercel-ip-country-region'], 12);
  const zip = clean(headers['x-vercel-ip-postal-code'], 12);
  let county = null, district = null;
  if (code === 'TW') {
    const key = normalizeName(city);
    const countyMatches = counties.filter(name => {
      const row = postal.rows.find(item => item.county === name);
      return [name, row?.english_county, row?.english_county?.replace(/ (City|County)$/i, '')].some(alias => normalizeName(alias) === key);
    });
    if (countyMatches.length === 1) county = countyMatches[0];
    const districtMatches = postal.rows.filter(row =>
      [row.district, row.english_district].some(alias => normalizeName(alias) === key) && (!county || row.county === county));
    const byZip = zip && /^\d{3,6}$/.test(zip) ? postal.rows.filter(row => row.postal === zip.slice(0, 3)) : [];
    const candidates = byZip.length ? byZip.filter(row => (!county || row.county === county) &&
      (!districtMatches.length || districtMatches.some(d => d.county === row.county && d.district === row.district))) : districtMatches;
    if (candidates.length === 1 && (!byZip.length || !county || byZip[0].county === county)) {
      county = candidates[0].county; district = candidates[0].district;
    }
  }
  let name = null;
  try { if (code) name = new Intl.DisplayNames(['zh-TW'], { type: 'region' }).of(code); } catch {}
  return { country_code: code, country_name: name, region_code: region, city_raw: city,
    county_city: county, district, postal_code: zip, timezone: clean(headers['x-vercel-ip-timezone'], 60),
    geo_source: code ? 'vercel_ip' : 'unknown', geo_accuracy: district ? 'district' : county ? 'county_city' : code ? 'country' : 'unknown' };
}

export function normalizeDevice(headers, hints = {}, modelEnabled = true) {
  if (!hints || typeof hints !== 'object' || Array.isArray(hints)) hints = {};
  const ua = (headers['user-agent'] || '').slice(0, 2048);
  const parsed = new UAParser(ua).getResult();
  const validPlatform = clean(hints.platform || headers['sec-ch-ua-platform']?.replaceAll('"', ''), 30);
  const platform = validPlatform && /^(Android|Windows|macOS|iOS|Linux|Chrome OS)$/i.test(validPlatform) ? validPlatform : null;
  const candidate = modelEnabled ? clean(hints.model || headers['sec-ch-ua-model']?.replaceAll('"', '') || parsed.device.model, 80) : null;
  const rawModel = /^(iPhone|iPad)$/i.test(candidate || '') ? null : candidate;
  const hasHints = !!platform || hints.mobile === true || hints.mobile === false || !!headers['sec-ch-ua-mobile'];
  let type = parsed.device.type === 'mobile' ? 'mobile' : parsed.device.type === 'tablet' ? 'tablet' :
    ['console', 'smarttv', 'wearable', 'embedded'].includes(parsed.device.type) ? 'other' :
      /Windows|Mac OS|Linux|Chromium OS/.test(parsed.os.name || '') ? 'desktop' : 'unknown';
  if (type === 'unknown' && (hints.mobile === true || headers['sec-ch-ua-mobile'] === '?1')) type = 'mobile';
  if (type === 'unknown' && platform && /Windows|macOS|Linux|Chrome OS/.test(platform)) type = 'desktop';
  const brand = clean(parsed.device.vendor, 40) || (/^Pixel\s+\d/i.test(rawModel || '') ? 'Google' : /^SM-[A-Z0-9]+$/i.test(rawModel || '') ? 'Samsung' : null);
  const family = /iPhone/i.test(ua) ? 'iPhone' : /iPad/i.test(ua) ? 'iPad' : /^Pixel\s+\d/i.test(rawModel || '') ? 'Pixel' : /Galaxy/i.test(rawModel || '') ? 'Galaxy' : null;
  const model = rawModel && /^(?:Pixel \d[\w +.-]*|Galaxy [\w +.-]+)$/i.test(rawModel) ? rawModel : null;
  const context = /\bLine\/[\d.]+/i.test(ua) ? 'line_webview' : /FBAN|FBAV/i.test(ua) ? 'facebook_webview' :
    /; wv\)|\bWebView\b/i.test(ua) ? 'other_webview' : parsed.browser.name ? 'regular' : 'unknown';
  const brands = Array.isArray(hints.fullVersionList) ? hints.fullVersionList.slice(0, 6) : [];
  const browserHint = brands.find(item => /^(Microsoft Edge|Google Chrome|Opera|Chromium)$/.test(item?.brand));
  const browser = browserHint?.brand === 'Microsoft Edge' ? 'Edge' : browserHint?.brand === 'Google Chrome' ? 'Chrome' : browserHint?.brand;
  const hintVersion = clean(hints.platformVersion, 30);
  return { device_type: type, device_brand: brand, device_family: family, device_model: model, device_model_raw: rawModel,
    os_name: clean(parsed.os.name, 40) || platform, os_version: hintVersion && platform === 'Android' ? hintVersion : clean(parsed.os.version, 30),
    browser_name: browser || clean(parsed.browser.name, 40), browser_version: browser ? clean(browserHint.version, 30) : clean(parsed.browser.version, 30),
    browser_context: context, device_source: hasHints ? (ua ? 'combined' : 'ua_ch') : ua ? 'user_agent' : 'unknown',
    device_precision: model ? 'model' : family ? 'family' : brand ? 'brand' : type !== 'unknown' ? 'type' : 'unknown', detection_version: DETECTION_VERSION };
}

export function normalizeSource(source = {}) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) source = {};
  let domain = null;
  try {
    const url = new URL(source.referrer_domain);
    if (/^https?:$/.test(url.protocol) && !isIP(url.hostname.replace(/^\[|\]$/g, ''))) domain = url.hostname.toLowerCase().slice(0, 253);
  } catch {}
  const utm = value => typeof value === 'string' && /^[\p{L}\p{N}_ .-]{1,80}$/u.test(value) && !/(?:\d[ -]?){8,}/.test(value) ? value : null;
  return { referrer_domain: domain, utm_source: utm(source.utm_source), utm_medium: utm(source.utm_medium), utm_campaign: utm(source.utm_campaign) };
}

export function taipeiParts(now) {
  const local = new Date(now + 8 * 3600000).toISOString();
  return { date: local.slice(0, 10), hour: Number(local.slice(11, 13)) };
}

export function excludedRequest(headers) {
  return /bot|crawler|spider|headless|preview|slurp|lighthouse/i.test(headers['user-agent'] || '') ||
    /prefetch|prerender/i.test([headers.purpose, headers['sec-purpose'], headers['x-purpose']].join(' '));
}
