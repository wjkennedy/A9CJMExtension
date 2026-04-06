// Customer Journey Mapper - Background Service Worker (MV3)

// Session state kept in memory and mirrored to storage to survive SW suspend
let session = null; // { id, startedAt, paused, events: [], network: [], networkRich: [], env: {}, tabId }

const StorageKeys = { Session: 'cjm.session', Jira: 'cjm.jiraConfig' };

const CJM_VERSION = '0.1.0';

async function loadSession() {
  const { [StorageKeys.Session]: saved } = await chrome.storage.local.get(StorageKeys.Session);
  if (saved && saved.id) session = saved;
}

async function saveSession() {
  if (session) await chrome.storage.local.set({ [StorageKeys.Session]: session });
}

function newId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
}

function ensureSession() {
  if (!session) {
    session = {
      id: newId('journey'),
      version: CJM_VERSION,
      startedAt: new Date().toISOString(),
      paused: false,
      events: [],
      network: [],
      networkRich: [],
      env: {},
      tabId: null
    };
  }
}

function addEvent(evt) {
  if (!session || session.paused) return;
  session.events.push({
    id: newId('evt'),
    ts: Date.now(),
    ...evt
  });
}

// Redact helper: mask secrets in URLs and headers
function redact(str, patterns = []) {
  try {
    let out = String(str);
    patterns.forEach((p) => {
      try {
        const re = new RegExp(p, 'gi');
        out = out.replace(re, '***');
      } catch (_) { /* ignore invalid */ }
    });
    return out;
  } catch { return str; }
}

// Start/Pause/Stop API
async function startSession(tabId, env) {
  ensureSession();
  session.tabId = tabId ?? session.tabId;
  session.env = { ...session.env, ...env };
  session.paused = false;
  addEvent({ type: 'session_start' });
  await saveSession();
}

async function pauseSession() {
  if (!session) return;
  session.paused = true;
  addEvent({ type: 'session_pause' });
  await saveSession();
}

async function stopSession() {
  if (!session) return null;
  addEvent({ type: 'session_stop' });
  const exportBlob = await buildExport(session);
  const id = session.id;
  // Reset
  await chrome.storage.local.remove(StorageKeys.Session);
  session = null;
  return { id, blob: exportBlob };
}

// Config cache from sync storage
let configCache = { allowlist: [], redactPatterns: [], preferDevtools: false, enableProps: false, propsKey: 'cjm.session', failurePropsKey: 'cjm.failure', enableExternalQr: false, qrTemplate: 'https://api.qrserver.com/v1/create-qr-code/?size=320x320&data={data}', notifyForge: false, forgeWebhookUrl: '', forgeWebhookSecret: '' };
async function loadConfig() {
  const { [StorageKeys.Jira]: jira } = await chrome.storage.sync.get(StorageKeys.Jira);
  configCache = {
    allowlist: jira?.allowlist || [],
    redactPatterns: jira?.redactPatterns || [],
    preferDevtools: !!jira?.preferDevtools,
    enableProps: !!jira?.enableProps,
    propsKey: jira?.propsKey || 'cjm.session',
    failurePropsKey: jira?.failurePropsKey || 'cjm.failure',
    enableExternalQr: !!jira?.enableExternalQr,
    qrTemplate: jira?.qrTemplate || 'https://api.qrserver.com/v1/create-qr-code/?size=320x320&data={data}',
    notifyForge: !!jira?.notifyForge,
    forgeWebhookUrl: jira?.forgeWebhookUrl || '',
    forgeWebhookSecret: jira?.forgeWebhookSecret || '',
    jira
  };
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes[StorageKeys.Jira]) loadConfig();
});
loadConfig();

function hostFromUrl(url) {
  try { return new URL(url).hostname; } catch { return ''; }
}

function isAllowed(url) {
  const host = hostFromUrl(url);
  const patterns = configCache.allowlist || [];
  if (!patterns.length) return true; // if empty, allow all
  return patterns.some(p => matchHost(host, p));
}

function matchHost(host, pattern) {
  const p = pattern.trim();
  if (!p) return false;
  if (p.startsWith('/') && p.endsWith('/')) {
    try { return new RegExp(p.slice(1, -1)).test(host); } catch { return false; }
  }
  // simple wildcard *.example.com
  if (p.startsWith('*.')) {
    const suffix = p.slice(2).toLowerCase();
    return host.toLowerCase() === suffix || host.toLowerCase().endsWith('.' + suffix);
  }
  return host.toLowerCase() === p.toLowerCase();
}

// Build minimal HAR from webRequest logs
function buildHARFromNetwork(netLogs, redactPatterns = []) {
  const entries = netLogs.map((n) => ({
    startedDateTime: new Date(n.timeStamp).toISOString(),
    time: n.duration ?? 0,
    request: {
      method: n.method,
      url: redact(n.url, redactPatterns),
      httpVersion: 'HTTP/1.1',
      headers: [],
      queryString: [],
      cookies: [],
      headersSize: -1,
      bodySize: -1
    },
    response: {
      status: n.statusCode ?? 0,
      statusText: '',
      httpVersion: 'HTTP/1.1',
      headers: [],
      cookies: [],
      content: { size: -1, mimeType: n.type || '' },
      redirectURL: '',
      headersSize: -1,
      bodySize: -1
    },
    cache: {},
    timings: {
      blocked: -1,
      dns: -1,
      connect: -1,
      send: -1,
      wait: -1,
      receive: -1,
      ssl: -1
    },
    _requestId: n.requestId,
    _type: n.type
  }));
  return {
    log: {
      version: '1.2',
      creator: { name: 'CJM', version: CJM_VERSION },
      pages: [],
      entries
    }
  };
}

async function buildExport(s) {
  const jira = configCache.jira || {};
  const redactPatterns = jira?.redactPatterns || [];
  const har = (s.networkRich && s.networkRich.length)
    ? { log: { version: '1.2', creator: { name: 'CJM', version: CJM_VERSION }, pages: [], entries: s.networkRich } }
    : buildHARFromNetwork(s.network, redactPatterns);
  const exportJson = {
    id: s.id,
    version: s.version,
    startedAt: s.startedAt,
    events: s.events,
    environment: s.env,
    counts: { events: s.events.length, network: s.network.length, networkRich: (s.networkRich || []).length }
  };

  // Create a zip-like multi-file download by triggering two files
  const harUrl = URL.createObjectURL(new Blob([JSON.stringify(har, null, 2)], { type: 'application/json' }));
  const jsonUrl = URL.createObjectURL(new Blob([JSON.stringify(exportJson, null, 2)], { type: 'application/json' }));

  try {
    await chrome.downloads.download({ url: jsonUrl, filename: `${s.id}/journey.json`, saveAs: true });
    await chrome.downloads.download({ url: harUrl, filename: `${s.id}/network.har`, saveAs: false });
  } catch (e) {
    console.warn('Download failed', e);
  }

  return new Blob([JSON.stringify({ export: 'created', id: s.id })], { type: 'application/json' });
}

// Listen to network to build lightweight HAR data
chrome.webRequest.onCompleted.addListener((details) => {
  if (!isAllowed(details.url)) return;
  if (!session || session.paused) return;
  const rec = {
    requestId: details.requestId,
    url: details.url,
    method: details.method,
    statusCode: details.statusCode,
    ip: details.ip,
    type: details.type,
    timeStamp: details.timeStamp
  };
  session.network.push(rec);
  saveSession();
}, { urls: ["<all_urls>"] });

chrome.webRequest.onErrorOccurred.addListener((details) => {
  if (!isAllowed(details.url)) return;
  if (!session || session.paused) return;
  const rec = {
    requestId: details.requestId,
    url: details.url,
    method: details.method,
    error: details.error,
    type: details.type,
    timeStamp: details.timeStamp
  };
  session.network.push(rec);
  addEvent({ type: 'network_error', url: details.url, error: details.error });
  saveSession();
}, { urls: ["<all_urls>"] });

// Messaging API
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg?.type) {
      case 'cjm:start': {
        const tabId = sender?.tab?.id ?? msg.tabId;
        await startSession(tabId, msg.env || {});
        sendResponse({ ok: true, sessionId: session.id });
        break;
      }
      case 'cjm:pause': {
        await pauseSession();
        sendResponse({ ok: true });
        break;
      }
      case 'cjm:stop': {
        const res = await stopSession();
        sendResponse({ ok: true, exportId: res?.id });
        break;
      }
      case 'cjm:event': {
        ensureSession();
        addEvent(msg.event);
        await saveSession();
        sendResponse({ ok: true });
        break;
      }
      case 'cjm:env': {
        ensureSession();
        session.env = { ...session.env, ...msg.env };
        await saveSession();
        sendResponse({ ok: true });
        break;
      }
      case 'cjm:screenshot': {
        try {
          const dataUrl = await chrome.tabs.captureVisibleTab(undefined, { format: 'png' });
          addEvent({ type: 'screenshot', dataUrl });
          await saveSession();
          sendResponse({ ok: true });
        } catch (e) {
          sendResponse({ ok: false, error: String(e) });
        }
        break;
      }
      case 'cjm:getState': {
        await loadSession();
        sendResponse({ ok: true, session });
        break;
      }
      case 'cjm:jiraSubmit': {
        try {
          const out = await jiraSubmitCurrent();
          sendResponse({ ok: true, result: out });
        } catch (e) {
          sendResponse({ ok: false, error: String(e) });
        }
        break;
      }
      default:
        sendResponse({ ok: false, error: 'unknown_message' });
    }
  })();
  // Keep channel open for async
  return true;
});

async function jiraSubmitCurrent() {
  if (!session) throw new Error('No active session');
  const { [StorageKeys.Jira]: jira } = await chrome.storage.sync.get(StorageKeys.Jira);
  if (!jira?.baseUrl || !jira?.projectKey || !jira?.email || !jira?.apiToken) {
    throw new Error('Jira config incomplete');
  }

  const auth = btoa(`${jira.email}:${jira.apiToken}`);
  const parentSummary = `Journey ${session.id} - ${new Date(session.startedAt).toLocaleString()}`;
  const description = `Auto-created by CJM. Events: ${session.events.length}.`;

  // Create parent issue
  const issueRes = await fetch(`${jira.baseUrl}/rest/api/3/issue`, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${auth}`,
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      fields: {
        project: { key: jira.projectKey },
        summary: parentSummary,
        issuetype: { name: jira.issueTypeName || 'customer journey map' },
        description
      }
    })
  });
  if (!issueRes.ok) throw new Error(`Jira issue create failed: ${issueRes.status}`);
  const issue = await issueRes.json();

  // Attach artifacts to parent
  try {
    const files = await buildArtifactsForAttachment(session, jira);
    // Optional QR attachment
    const browseUrl = jira.baseUrl.replace(/\/$/, '') + `/browse/${issue.key}`;
    const qr = await maybeBuildQrBlob(browseUrl);
    if (qr) files.push({ name: 'journey_qr.png', blob: qr });
    const attachMeta = await jiraAttach(issue.key, files, jira);
    // Set parent entity property (summary + attachment references)
    if (configCache.enableProps) {
      const propVal = {
        source: 'cjm-extension',
        version: CJM_VERSION,
        sessionId: session.id,
        runId: session.id,
        startedAt: session.startedAt,
        counts: { events: session.events.length, network: session.network.length, networkRich: (session.networkRich || []).length },
        environment: session.env,
        attachments: (attachMeta || []).map(a => ({ id: a.id, filename: a.filename, size: a.size, mimeType: a.mimeType })),
        links: {
          browse: browseUrl,
          property: jira.baseUrl.replace(/\/$/, '') + `/rest/api/3/issue/${issue.key}/properties/${encodeURIComponent(configCache.propsKey)}`
        }
      };
      await jiraSetIssueProperty(issue.key, configCache.propsKey, propVal, jira);
    }
    // Store last submission locally for popup QR
    await chrome.storage.local.set({ 'cjm.lastSubmission': { issueKey: issue.key, browseUrl, runId: session.id, propsKey: configCache.propsKey } });

    // Notify Forge control plane (optional)
    if (configCache.notifyForge && configCache.forgeWebhookUrl) {
      try {
        const payload = {
          runId: session.id,
          parent: issue.key,
          browseUrl,
          propsKey: configCache.propsKey,
          counts: { events: session.events.length, failures: session.events.filter(e=>e.type==='failure').length },
          environment: session.env
        };
        await fetch(configCache.forgeWebhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(configCache.forgeWebhookSecret ? { 'Authorization': `Bearer ${configCache.forgeWebhookSecret}` } : {})
          },
          body: JSON.stringify(payload)
        });
      } catch (e) { console.warn('Forge notify failed', e); }
    }
  } catch (e) {
    console.warn('Attachment failed', e);
  }

  // Create child issues for failures
  const failures = session.events.filter(e => e.type === 'failure');
  for (const f of failures) {
    const subRes = await fetch(`${jira.baseUrl}/rest/api/3/issue`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        fields: {
          project: { key: jira.projectKey },
          summary: f.note ? `Failure: ${f.note}` : `Failure at ${f.url || ''}`,
          issuetype: { name: jira.subtaskTypeName || 'Bug' },
          parent: { key: issue.key },
          description: f.note || 'Failure recorded by CJM.'
        }
      })
    });
    if (!subRes.ok) { console.warn('Failed to create sub-issue', await subRes.text()); continue; }
    const sub = await subRes.json();

    // Attach nearest screenshot after failure
    try {
      const shot = findScreenshotAfter(f.ts, session.events);
      if (shot) {
        await jiraAttach(sub.key, [{ name: `failure_${f.id || 'event'}_screenshot.png`, blob: dataUrlToBlob(shot.dataUrl) }], jira);
      }
    } catch (e) { console.warn('Failed attaching screenshot to sub-issue', e); }

    // Set failure property
    if (configCache.enableProps) {
      const failProp = { source: 'cjm-extension', version: CJM_VERSION, parent: issue.key, eventId: f.id, when: f.ts, url: f.url, note: f.note };
      try { await jiraSetIssueProperty(sub.key, configCache.failurePropsKey, failProp, jira); } catch (e) { console.warn('Failed to set failure property', e); }
    }
  }
  return { parent: issue.key, failures: failures.length };
}

async function buildArtifactsForAttachment(s, jira) {
  const redactPatterns = jira?.redactPatterns || [];
  const har = (s.networkRich && s.networkRich.length)
    ? { log: { version: '1.2', creator: { name: 'CJM', version: CJM_VERSION }, pages: [], entries: s.networkRich } }
    : buildHARFromNetwork(s.network, redactPatterns);
  const exportJson = {
    id: s.id,
    version: s.version,
    startedAt: s.startedAt,
    events: s.events,
    environment: s.env
  };
  const files = [];
  files.push({ name: 'journey.json', blob: new Blob([JSON.stringify(exportJson, null, 2)], { type: 'application/json' }) });
  files.push({ name: 'network.har', blob: new Blob([JSON.stringify(har, null, 2)], { type: 'application/json' }) });
  // include screenshots
  let idx = 0;
  for (const e of s.events) {
    if (e.type === 'screenshot' && e.dataUrl) {
      const blob = dataUrlToBlob(e.dataUrl);
      files.push({ name: `screenshot_${(++idx)}.png`, blob });
    }
  }
  return files;
}

function dataUrlToBlob(dataUrl) {
  const [meta, b64] = dataUrl.split(',');
  const m = /data:(.*?);base64/.exec(meta);
  const mime = m ? m[1] : 'application/octet-stream';
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

async function jiraAttach(issueKey, files, jira) {
  const auth = btoa(`${jira.email}:${jira.apiToken}`);
  const url = `${jira.baseUrl}/rest/api/3/issue/${issueKey}/attachments`;
  const fd = new FormData();
  for (const f of files) fd.append('file', f.blob, f.name);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${auth}`,
      'X-Atlassian-Token': 'no-check',
      'Accept': 'application/json'
    },
    body: fd
  });
  if (!res.ok) throw new Error(`Attachment upload failed: ${res.status}`);
  return await res.json();
}

async function jiraSetIssueProperty(issueKey, propKey, value, jira) {
  const auth = btoa(`${jira.email}:${jira.apiToken}`);
  const url = `${jira.baseUrl}/rest/api/3/issue/${issueKey}/properties/${encodeURIComponent(propKey)}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': `Basic ${auth}`,
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(value)
  });
  if (!res.ok) throw new Error(`Set property failed: ${res.status}`);
}

function findScreenshotAfter(ts, events, windowMs = 15000) {
  let best = null;
  for (const e of events) {
    if (e.type === 'screenshot' && e.ts >= ts && (e.ts - ts) <= windowMs) { best = e; break; }
  }
  return best;
}

async function maybeBuildQrBlob(data) {
  try {
    if (self.CJM_QR && self.CJM_QR.makeSvgDataUrl) {
      const dataUrl = self.CJM_QR.makeSvgDataUrl(data, 320);
      // Convert data URL to Blob
      const [meta, b64] = dataUrl.split(',');
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
      return new Blob([arr], { type: 'image/svg+xml' });
    }
  } catch {}
  return null;
}

// DevTools rich entries
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'cjm:devtoolsOpen') {
    // no-op marker; could set a flag per tab if needed
    sendResponse?.({ ok: true });
    return; // allow other listener above to also process
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'cjm:devtoolsEntry') {
    if (!session || session.paused) return;
    const entry = msg.entry;
    if (!entry?.request?.url || !isAllowed(entry.request.url)) return;
    // Redact URL
    entry.request.url = redact(entry.request.url, configCache.redactPatterns);
    session.networkRich.push(entry);
    saveSession();
    sendResponse?.({ ok: true });
    return true;
  }
});

// Support popup access to last submission and QR URL
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg?.type === 'cjm:getLastSubmission') {
      const { ['cjm.lastSubmission']: last } = await chrome.storage.local.get('cjm.lastSubmission');
      sendResponse(last || {});
      return;
    }
    if (msg?.type === 'cjm:getQrLink') {
      const { ['cjm.lastSubmission']: last } = await chrome.storage.local.get('cjm.lastSubmission');
      if (!last?.browseUrl) { sendResponse({ ok: false }); return; }
      // Prefer offline QR; fall back to external if configured and QR helper missing
      let url = null;
      if (self.CJM_QR && self.CJM_QR.makeSvgDataUrl) {
        url = self.CJM_QR.makeSvgDataUrl(last.browseUrl, 320);
      } else if (configCache.enableExternalQr && configCache.qrTemplate) {
        url = (configCache.qrTemplate || '').replace('{data}', encodeURIComponent(last.browseUrl));
      }
      if (!url) { sendResponse({ ok: false }); return; }
      sendResponse({ ok: true, url });
      return;
    }
  })();
  return true;
});

// Load QR helper
try { importScripts('qr.js'); } catch (e) { /* ignore */ }

// Initialize persisted session if any
loadSession();
