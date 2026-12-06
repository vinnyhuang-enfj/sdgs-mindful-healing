(() => {
  'use strict';
  if (document.getElementById('healing-visitor-counter')) return;
  const host = document.createElement('aside');
  host.id = 'healing-visitor-counter';
  host.setAttribute('aria-label', '療癒同行造訪人次與統計設定');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>
    :host{position:fixed;right:max(12px,env(safe-area-inset-right));bottom:var(--counter-bottom,12px);z-index:19;pointer-events:none;font-family:'Chiron GoRound TC','Microsoft JhengHei',sans-serif;color:#234d35}
    *{box-sizing:border-box}button{font:inherit;cursor:pointer;min-height:44px;touch-action:manipulation}button:focus-visible{outline:3px solid #d99e2d;outline-offset:2px}
    .card{width:190px;padding:12px 14px 4px;border:1.5px solid #c4d599;border-radius:20px;background:rgba(247,247,231,.95);box-shadow:0 5px 20px #183d2530;text-align:center}
    .title{font-size:16px;font-weight:700;line-height:1.4}.count-row{display:flex;align-items:center;justify-content:center;gap:8px}.leaf{color:#72974c;font-size:24px}.number{font-size:30px;font-weight:900;line-height:1.2;font-variant-numeric:tabular-nums;color:#18472e}
    .unit,.blessing,.status{font-size:16px;font-weight:300;line-height:1.4;margin:0;color:#56704e}.status:empty{display:none}.settings{pointer-events:auto;background:transparent;color:#315f3c;border:0;text-decoration:underline;font-size:16px;padding:2px 8px}.blessing{margin-top:3px}
    :host([data-open]){z-index:60}.notice{position:fixed;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));width:min(440px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;pointer-events:auto;border:2px solid #c4d599;border-radius:20px;background:#fffdeb;box-shadow:0 10px 40px #153b354d;padding:18px;font-size:16px;line-height:1.65;user-select:text}
    .notice[hidden]{display:none}.notice h2{font-size:20px;margin:0;color:#234d35}.notice p{margin:12px 0}.notice .close{float:right;width:44px;background:transparent;border:0;font-size:24px;color:#56704e}.notice .actions{display:flex;gap:8px;flex-wrap:wrap}.notice .actions button{flex:1;border-radius:12px;padding:8px;border:1px solid #a5b97d;font-size:16px;background:#eff2dd;color:#234d35}.notice .actions .allow{background:#3b6a3c;color:#fff}
    :host([data-conflict]){display:none}@media(max-width:767px){.card{width:150px;padding:10px 8px 2px}.number{font-size:28px}.blessing{display:none}}
    @media(max-height:520px) and (orientation:landscape){.card{display:flex;align-items:center;gap:6px;width:220px;padding:2px 8px}.title{font-size:16px}.number{font-size:22px}.leaf,.unit,.blessing,.status{display:none}.settings{font-size:16px;padding:0 2px}.notice{max-height:calc(100dvh - 24px)}}
  </style>
  <section class="card"><div class="title">💚 療癒同行</div><div class="count-row"><span class="leaf" aria-hidden="true">❧</span><span class="number" aria-live="polite">—</span><span class="leaf" aria-hidden="true">☙</span></div><p class="unit">人次</p><p class="blessing">每一次相遇，都是善緣...</p><p class="status"></p><button class="settings" type="button" aria-expanded="false">統計設定</button></section>
  <section class="notice" role="dialog" aria-label="療癒同行統計告知" hidden><button class="close" aria-label="關閉統計設定">×</button><h2>療癒同行・統計告知</h2>
    <p>為了解本網站的推廣觸及與裝置相容性，您可以自願允許造訪統計。拒絕或撤回都不影響森林、心情溫度計、呼吸及頌缽功能。</p>
    <p>允許後，本站會以獨立的隨機瀏覽器識別碼，記錄有效造訪工作階段、遮罩 IP／受金鑰保護的 IP 摘要、約略國家與地區、裝置／系統／瀏覽器，以及來源網域和經清理的推廣標籤。這些資料並非完全匿名，可能受 VPN 或瀏覽器限制而不完整。</p>
    <p>不蒐集姓名、電話、Email、GPS、完整網址或裝置序號；不讀取、不上傳，也不串接您的心情紀錄。完整 IP 儲存預設關閉。</p>
    <p class="policy">正在讀取資料保存與服務資訊...</p><p>匿名彙總僅用於公益推廣的觸及觀察，不代表獨立受益人數或心理健康改善成效。您可隨時回到此處撤回允許；如有資料權利需求，請來信：<a class="contact">正在讀取聯絡方式...</a>。</p>
    <p class="choice"></p><div class="actions"><button class="decline">拒絕／撤回統計</button><button class="allow">允許造訪統計</button></div><p class="feedback" role="status"></p>
  </section>`;
  document.body.appendChild(host);
  // Keep controls inside this new component from activating the 3D scene behind it.
  for (const type of ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'wheel', 'keydown']) {
    shadow.addEventListener(type, event => event.stopPropagation());
  }
  const $ = selector => shadow.querySelector(selector);
  const prefKey = 'healing_visitor_analytics_preference_v1', cacheKey = 'healing_visitor_count_v1';
  let preference = null, policy = null, csrf = null, busy = false, lastActivity = 0, disposed = false;
  try { preference = localStorage.getItem(prefKey); } catch {}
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
    try {
      policy = await request('policy');
      if (/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(policy.privacyEmail || '')) {
        $('.contact').textContent = policy.privacyEmail; $('.contact').href = 'mailto:' + policy.privacyEmail;
      }
      $('.policy').textContent = `資料由本網站的 Vercel 伺服器處理，使用 Turso 儲存。${policy.regionNotice} 明細保存 ${policy.logRetentionDays} 天，去識別化彙總長期保留。${policy.rawIpEnabled ? `管理者已另行啟用完整 IP 加密保存，最多 ${policy.rawIpRetentionDays} 天。` : '不保存完整 IP。'}`;
      $('.allow').disabled = !policy.enabled;
      $('.feedback').textContent = policy.enabled ? '' : '目前尚未啟用個別造訪蒐集，您仍可查看公開累計人次。';
    } catch { $('.policy').textContent = '統計服務目前無法使用，您可以繼續使用森林療癒。'; $('.allow').disabled = true; }
  }
  function updateChoice() { $('.choice').textContent = preference === 'allowed' ? '您的選擇：已允許，可隨時撤回。' : preference === 'declined' ? '您的選擇：已拒絕，不建立造訪紀錄。' : '您的選擇：尚未允許，不建立造訪紀錄。'; }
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
    if (preference !== 'allowed' || !policy?.enabled || document.hidden || busy || disposed) return;
    busy = true;
    try {
      if (!csrf) {
        const initialize = async () => { csrf = (await request('session', { consent: true })).csrf; };
        if (navigator.locks?.request) await navigator.locks.request('healing-visitor-initialize', initialize); else await initialize();
      }
      if (preference !== 'allowed' || document.hidden) return;
      const device = await hints();
      if (preference !== 'allowed' || document.hidden || disposed) return;
      let id;
      try { id = sessionStorage.getItem('healing_visitor_pending_request'); } catch {}
      id ||= crypto.randomUUID();
      try { sessionStorage.setItem('healing_visitor_pending_request', id); } catch {}
      let result;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (preference !== 'allowed' || document.hidden || disposed) return;
        try { result = await request(activity ? 'activity' : 'track', { consent: true, request_id: id, device_hints: device, source: source() }, { 'X-Visitor-CSRF': csrf }); break; }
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
  $('.settings').addEventListener('click', () => { host.setAttribute('data-open', ''); $('.notice').hidden = false; $('.settings').setAttribute('aria-expanded', 'true'); updateChoice(); loadPolicy(); $('.close').focus(); });
  function close() { $('.notice').hidden = true; host.removeAttribute('data-open'); $('.settings').setAttribute('aria-expanded', 'false'); $('.settings').focus(); }
  $('.close').addEventListener('click', close);
  shadow.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
  $('.decline').addEventListener('click', async () => {
    preference = 'declined'; csrf = null; storage(prefKey, preference); updateChoice();
    try { sessionStorage.removeItem('healing_visitor_pending_request'); await request('opt-out', {}); $('.feedback').textContent = '已停止造訪統計，原有功能不受影響。'; }
    catch { $('.feedback').textContent = '此瀏覽器已停止統計；連線恢復後會再次清除識別 cookie。'; }
  });
  $('.allow').addEventListener('click', async () => { if (!policy?.enabled) return; preference = 'allowed'; storage(prefKey, preference); updateChoice(); await record(); close(); });
  window.addEventListener('storage', event => { if (event.key === prefKey) { preference = event.newValue; csrf = null; updateChoice(); } });
  const activity = event => { if (event.isTrusted && !document.hidden && Date.now() - lastActivity >= 60000) record(true); };
  window.addEventListener('pointerup', activity, { passive: true });
  window.addEventListener('keydown', activity, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.addEventListener('online', () => { refresh(); if (preference === 'declined') request('opt-out', {}).catch(() => {}); });
  window.addEventListener('resize', placement, { passive: true });
  const observer = new MutationObserver(placement);
  for (const id of ['side-panel', 'dialogue-box', 'nav-dock', 'app-header']) { const el = document.getElementById(id); if (el) observer.observe(el, { attributes: true, attributeFilter: ['class', 'style'] }); }
  new ResizeObserver(placement).observe(document.getElementById('nav-dock'));
  placement(); updateChoice(); refresh();
  loadPolicy().then(() => { if (preference === 'allowed') record(); else if (preference === 'declined') request('opt-out', {}).catch(() => {}); });
  let polling = setInterval(refresh, 60000);
  window.addEventListener('pagehide', () => { disposed = true; clearInterval(polling); });
  window.addEventListener('pageshow', event => {
    if (event.persisted) { disposed = false; polling = setInterval(refresh, 60000); placement(); refresh(); record(); }
  });
})();
