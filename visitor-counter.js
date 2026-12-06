(() => {
  'use strict';
  if (document.getElementById('healing-visitor-counter')) return;
  const host = document.createElement('aside');
  host.id = 'healing-visitor-counter';
  host.setAttribute('aria-label', '療癒同行造訪人次');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>
    :host{position:fixed;right:max(12px,env(safe-area-inset-right));bottom:var(--counter-bottom,12px);z-index:19;pointer-events:none;font-family:'Chiron GoRound TC','Microsoft JhengHei',sans-serif;color:#234d35}
    *{box-sizing:border-box}
    .card{width:190px;padding:12px 14px 4px;border:1.5px solid #c4d599;border-radius:20px;background:rgba(247,247,231,.95);box-shadow:0 5px 20px #183d2530;text-align:center}
    .title{font-size:16px;font-weight:700;line-height:1.4}.count-row{display:flex;align-items:center;justify-content:center}.number{font-size:30px;font-weight:900;line-height:1.2;font-variant-numeric:tabular-nums;color:#18472e}
    .unit,.blessing,.status{font-size:16px;font-weight:300;line-height:1.4;margin:0;color:#56704e}.status:empty{display:none}.blessing{margin-top:3px;font-size:14px;white-space:nowrap}
    :host([data-conflict]){display:none}@media(max-width:767px){.card{width:150px;padding:10px 8px 2px}.number{font-size:28px}.blessing{display:none}}
    @media(max-height:520px) and (orientation:landscape){.card{display:flex;align-items:center;gap:6px;width:220px;padding:2px 8px}.title{font-size:16px}.number{font-size:22px}.unit,.blessing,.status{display:none}}
  </style>
  <section class="card"><div class="title">💚 療癒同行</div><div class="count-row"><span class="number" aria-live="polite">—</span></div><p class="unit">人次</p><p class="blessing">每一次相遇，都是善緣...</p><p class="status"></p></section>`;
  document.body.appendChild(host);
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
    $('.status').textContent = stale ? '顯示最近紀錄' : '';
    if (!stale) storage(cacheKey, JSON.stringify({ totalVisits: data.totalVisits, updatedAt: data.updatedAt }));
  }
  try { showCount(JSON.parse(localStorage.getItem(cacheKey)), true); } catch {}
  async function refresh() {
    if (document.hidden || disposed) return;
    try { showCount(await request('count')); } catch { if ($('.number').textContent !== '—') $('.status').textContent = '顯示最近紀錄'; }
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
  function placement() {
    const dock = document.getElementById('nav-dock')?.getBoundingClientRect(), header = document.getElementById('app-header')?.getBoundingClientRect();
    const width = innerWidth < 768 ? 150 : 190;
    const overlap = dock && dock.right + 12 > innerWidth - width - 12;
    const bottom = overlap ? Math.max(12, innerHeight - dock.top + 12) : 12;
    host.style.setProperty('--counter-bottom', bottom + 'px');
    const conflict = ['side-panel', 'dialogue-box'].some(id => { const el = document.getElementById(id); return el && getComputedStyle(el).display !== 'none'; });
    host.toggleAttribute('data-conflict', conflict || !!header && innerHeight - bottom - 170 < header.bottom && innerHeight > 520);
  }
  const activity = event => { if (event.isTrusted && !document.hidden && Date.now() - lastActivity >= 60000) record(true); };
  window.addEventListener('pointerup', activity, { passive: true });
  window.addEventListener('keydown', activity, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); record(); } });
  window.addEventListener('online', refresh);
  window.addEventListener('resize', placement, { passive: true });
  const observer = new MutationObserver(placement);
  for (const id of ['side-panel', 'dialogue-box', 'nav-dock', 'app-header']) { const el = document.getElementById(id); if (el) observer.observe(el, { attributes: true, attributeFilter: ['class', 'style'] }); }
  new ResizeObserver(placement).observe(document.getElementById('nav-dock'));
  placement(); refresh();
  loadPolicy().then(() => record());
  let polling = setInterval(refresh, 60000);
  window.addEventListener('pagehide', () => { disposed = true; clearInterval(polling); });
  window.addEventListener('pageshow', event => {
    if (event.persisted) { disposed = false; polling = setInterval(refresh, 60000); placement(); refresh(); record(); }
  });
})();
