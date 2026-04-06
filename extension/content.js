// Customer Journey Mapper - Content script

function now() { return Date.now(); }

function safeText(n) {
  if (!n) return '';
  const t = (n.innerText || n.textContent || '').trim();
  return t.slice(0, 200);
}

function cssPath(el) {
  try {
    if (!(el instanceof Element)) return '';
    const path = [];
    while (el && el.nodeType === Node.ELEMENT_NODE) {
      let selector = el.nodeName.toLowerCase();
      if (el.id) {
        selector += `#${el.id}`;
        path.unshift(selector);
        break;
      } else {
        let sib = el, nth = 1;
        while (sib = sib.previousElementSibling) { if (sib.nodeName.toLowerCase() === selector) nth++; }
        selector += `:nth-of-type(${nth})`;
      }
      path.unshift(selector);
      el = el.parentNode;
    }
    return path.join(' > ');
  } catch { return ''; }
}

function send(type, payload) {
  if (!window.__CJM_ALLOWED__) return;
  chrome.runtime.sendMessage({ type, ...payload }).catch(() => {});
}

function reportEnv() {
  const env = {
    url: location.href,
    referrer: document.referrer,
    title: document.title,
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    language: navigator.language,
    languages: navigator.languages,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    screen: { w: screen.width, h: screen.height, aw: screen.availWidth, ah: screen.availHeight },
    viewport: { w: innerWidth, h: innerHeight },
    connection: (navigator.connection && { downlink: navigator.connection.downlink, rtt: navigator.connection.rtt, effectiveType: navigator.connection.effectiveType }) || null,
    vendor: navigator.vendor
  };
  send('cjm:env', { env });
}

// Clicks
document.addEventListener('click', (e) => {
  const t = e.target;
  send('cjm:event', {
    event: {
      type: 'click',
      url: location.href,
      selector: cssPath(t),
      text: safeText(t)
    }
  });
}, true);

// Form submissions
document.addEventListener('submit', (e) => {
  const form = e.target;
  send('cjm:event', {
    event: {
      type: 'form_submit',
      url: location.href,
      selector: cssPath(form)
    }
  });
}, true);

// JS errors
window.addEventListener('error', (e) => {
  send('cjm:event', {
    event: {
      type: 'js_error',
      message: e.message,
      filename: e.filename,
      lineno: e.lineno,
      colno: e.colno,
      url: location.href
    }
  });
});

window.addEventListener('unhandledrejection', (e) => {
  send('cjm:event', { event: { type: 'unhandledrejection', reason: String(e.reason), url: location.href } });
});

// SPA route changes: patch history
const _push = history.pushState;
const _replace = history.replaceState;
function notifyRoute() { send('cjm:event', { event: { type: 'route', url: location.href, title: document.title } }); }
history.pushState = function(...args) { const r = _push.apply(this, args); notifyRoute(); return r; };
history.replaceState = function(...args) { const r = _replace.apply(this, args); notifyRoute(); return r; };
window.addEventListener('popstate', notifyRoute);

// Allowlist gating: load config and gate sends on host
(async function initAllowlist() {
  try {
    const KEY = 'cjm.jiraConfig';
    const { [KEY]: cfg } = await chrome.storage.sync.get(KEY);
    const allowlist = (cfg && cfg.allowlist) || [];
    if (!allowlist.length) {
      window.__CJM_ALLOWED__ = true;
    } else {
      const host = location.hostname.toLowerCase();
      window.__CJM_ALLOWED__ = allowlist.some(p => matchHost(host, p));
    }
  } catch { window.__CJM_ALLOWED__ = true; }
  reportEnv();
})();

function matchHost(host, pattern) {
  const p = (pattern || '').trim();
  if (!p) return false;
  if (p.startsWith('/') && p.endsWith('/')) {
    try { return new RegExp(p.slice(1, -1)).test(host); } catch { return false; }
  }
  if (p.startsWith('*.')) {
    const suffix = p.slice(2).toLowerCase();
    return host === suffix || host.endsWith('.' + suffix);
  }
  return host === p.toLowerCase();
}
