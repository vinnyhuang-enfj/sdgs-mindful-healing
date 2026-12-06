(() => {
  'use strict';
  if (document.getElementById('healing-visitor-counter')) return;
  const host = document.createElement('aside');
  host.id = 'healing-visitor-counter';
  host.className = 'glass-panel text-stone-700 text-xs sm:text-sm font-normal px-3 py-2 rounded-xl flex items-center gap-1';
  host.setAttribute('aria-label', '造訪人次');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>
    :host{display:inline-flex;align-items:center;flex-shrink:0;min-height:44px;white-space:nowrap;font-family:inherit;font-weight:400;line-height:1.6}
    *{box-sizing:border-box}
    .card{display:inline-flex;align-items:center}.number{font-variant-numeric:tabular-nums}.unit{margin-left:.25em}
  </style>
  <span class="card"><span aria-hidden="true">💚</span><span class="number" aria-live="polite">—</span><span class="unit">人次</span></span>`;
  document.getElementById('quick-controls').appendChild(host);
  const $ = selector => shadow.querySelector(selector);
  const cacheKey = 'healing_visitor_count_v1';
  let policy = null, csrf = null, busy = false, lastActivity = 0, disposed = false;
  const storage = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  async function request(path, body, headers = {}) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch('/api/visitors/' + path, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        headers: body ? { 'Content-Type': 'application/json', ...headers } : {}, body: body ? JSON.stringify(body) : undefined });
      if (!response.ok) throw new Error('統計服務暫時無法使用');
      return await response.json();
    } finally { clearTimeout(timer); }
  }
  function showCount(data, stale = false) {
    if (!Number.isSafeInteger(data?.totalVisits) || data.totalVisits < 0) return;
    $('.number').textContent = data.totalVisits.toLocaleString('zh-TW');
    host.title = stale ? '顯示最近取得的造訪人次' : '造訪人次';
    if (!stale) storage(cacheKey, JSON.stringify({ totalVisits: data.totalVisits, updatedAt: data.updatedAt }));
  }
  try { showCount(JSON.parse(localStorage.getItem(cacheKey)), true); } catch {}
  async function refresh() {
    if (document.hidden || disposed) return;
    try { showCount(await request('count')); } catch { if ($('.number').textContent !== '—') host.title = '顯示最近取得的造訪人次'; }
  }
  async function loadPolicy() {
    try { policy = await request('policy'); } catch { policy = null; }
  }
  function source() {
    let domain = '';
    try { domain = new URL(document.referrer).origin; } catch {}
    const query = new URLSearchParams(location.search), result = { referrer_domain: domain };
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign']) {
      const value = query.get(key);
      if (value && /^[\p{L}\p{N}_ .-]{1,80}$/u.test(value) && !/(?:\d[ -]?){8,}/.test(value)) result[key] = value;
    }
    return result;
  }
  async function hints() {
    if (!navigator.userAgentData || !policy?.modelEnabled) return {};
    try {
      const data = await Promise.race([navigator.userAgentData.getHighEntropyValues(['model', 'platformVersion', 'fullVersionList']), new Promise(resolve => setTimeout(() => resolve({}), 400))]);
      return { model: typeof data.model === 'string' ? data.model.slice(0, 80) : '', platform: navigator.userAgentData.platform, mobile: navigator.userAgentData.mobile,
        platformVersion: typeof data.platformVersion === 'string' ? data.platformVersion.slice(0, 30) : '', fullVersionList: data.fullVersionList?.slice(0, 6) };
    } catch { return {}; }
  }
  async function record(activity = false) {
    if (!policy?.enabled || document.hidden || busy || disposed) return;
    busy = true;
    try {
      if (!csrf) {
        const initialize = async () => { csrf = (await request('session', {})).csrf; };
        if (navigator.locks?.request) await navigator.locks.request('healing-visitor-initialize', initialize); else await initialize();
      }
      if (document.hidden || disposed) return;
      const device = await hints();
      if (document.hidden || disposed) return;
      let id;
      try { id = sessionStorage.getItem('healing_visitor_pending_request'); } catch {}
      id ||= crypto.randomUUID();
      try { sessionStorage.setItem('healing_visitor_pending_request', id); } catch {}
      let result;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (document.hidden || disposed) return;
        try { result = await request(activity ? 'activity' : 'track', { request_id: id, device_hints: device, source: source() }, { 'X-Visitor-CSRF': csrf }); break; }
        catch (error) { if (attempt) throw error; }
      }
      try { sessionStorage.removeItem('healing_visitor_pending_request'); } catch {}
      showCount(result); lastActivity = Date.now();
    } catch { csrf = null; } finally { busy = false; }
  }
  const activity = event => { if (event.isTrusted && !document.hidden && Date.now() - lastActivity >= 60000) record(true); };
  window.addEventListener('pointerup', activity, { passive: true });
  window.addEventListener('keydown', activity, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); record(); } });
  window.addEventListener('online', refresh);
  refresh();
  loadPolicy().then(() => record());
  let polling = setInterval(refresh, 60000);
  window.addEventListener('pagehide', () => { disposed = true; clearInterval(polling); });
  window.addEventListener('pageshow', event => {
    if (event.persisted) { disposed = false; polling = setInterval(refresh, 60000); refresh(); record(); }
  });
})();
