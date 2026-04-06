// DevTools page: creates a panel and forwards network entries for richer HAR
chrome.devtools.panels.create('CJM Network', '', 'panel.html', function(panel) {
  // no-op UI for now
});

function toHeaderArray(objOrArr) {
  if (Array.isArray(objOrArr)) return objOrArr;
  if (!objOrArr) return [];
  return Object.entries(objOrArr).map(([name, value]) => ({ name, value: String(value) }));
}

function forwardEntry(r) {
  const req = r.request || {};
  const res = r.response || {};
  const timings = r.timings || {};
  const entry = {
    startedDateTime: new Date(r.startedDateTime || Date.now()).toISOString(),
    time: (timings.receive || 0) + (timings.wait || 0) + (timings.send || 0),
    request: {
      method: req.method,
      url: req.url,
      httpVersion: 'HTTP/1.1',
      headers: toHeaderArray(req.headers),
      queryString: [],
      cookies: [],
      headersSize: -1,
      bodySize: req.bodySize ?? -1
    },
    response: {
      status: res.status,
      statusText: res.statusText,
      httpVersion: 'HTTP/1.1',
      headers: toHeaderArray(res.headers),
      cookies: [],
      content: { size: res.bodySize ?? -1, mimeType: (res.content && res.content.mimeType) || '' },
      redirectURL: res.redirectURL || '',
      headersSize: -1,
      bodySize: res.bodySize ?? -1
    },
    cache: {},
    timings: {
      blocked: timings.blocked ?? -1,
      dns: timings.dns ?? -1,
      connect: timings.connect ?? -1,
      send: timings.send ?? -1,
      wait: timings.wait ?? -1,
      receive: timings.receive ?? -1,
      ssl: timings.ssl ?? -1
    },
    _fromDevTools: true
  };
  chrome.runtime.sendMessage({ type: 'cjm:devtoolsEntry', entry }).catch(() => {});
}

// Notify background DevTools is active; background may prefer these entries
chrome.runtime.sendMessage({ type: 'cjm:devtoolsOpen' }).catch(() => {});
chrome.devtools.network.onRequestFinished.addListener((request) => {
  try { forwardEntry(request); } catch (e) { /* ignore */ }
});

