async function send(msg) {
  return await chrome.runtime.sendMessage(msg);
}

function $(id) { return document.getElementById(id); }

async function getActiveTabId() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

async function refreshState() {
  const res = await send({ type: 'cjm:getState' });
  const st = res?.session;
  const txt = st ? `Recording ${st.id}. Events: ${st.events.length}, Net: ${st.network.length}` : 'Idle';
  document.querySelector('#state small').textContent = txt;
  const last = await send({ type: 'cjm:getLastSubmission' });
  const has = last?.issueKey && last?.browseUrl;
  const sec = document.getElementById('qrSection');
  if (sec) sec.style.display = has ? 'block' : 'none';
  if (has) {
    const rid = document.getElementById('runId');
    if (rid) rid.textContent = `Run ID: ${last.runId}`;
  }
}

async function start() {
  const tabId = await getActiveTabId();
  const env = { startedBy: 'user' };
  await send({ type: 'cjm:start', tabId, env });
  await refreshState();
}

async function pause() {
  await send({ type: 'cjm:pause' });
  await refreshState();
}

async function mark(kind) {
  const note = prompt(`${kind.toUpperCase()} note (optional):`) || '';
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url;
  await send({ type: 'cjm:event', event: { type: kind, note, url } });
  if (kind === 'failure') {
    try { await send({ type: 'cjm:screenshot' }); } catch {}
  }
  await refreshState();
}

async function screenshot() {
  await send({ type: 'cjm:screenshot' });
  await refreshState();
}

async function stop() {
  await send({ type: 'cjm:stop' });
  await refreshState();
}

async function jira() {
  const ok = confirm('Submit to Jira now?');
  if (!ok) return;
  const res = await send({ type: 'cjm:jiraSubmit' });
  if (!res?.ok) alert('Jira submit failed: ' + res?.error);
  else alert(`Created parent ${res.result.parent}, failures: ${res.result.failures}`);
  await refreshState();
}

async function showQr() {
  const info = await send({ type: 'cjm:getLastSubmission' });
  if (!info?.issueKey || !info?.browseUrl) {
    alert('No Jira submission found yet. Submit first.');
    return;
  }
  const qr = await send({ type: 'cjm:getQrLink' });
  if (!qr?.ok) { alert('QR is disabled or unavailable in Options'); return; }
  const img = document.getElementById('qrImg');
  if (img) img.src = qr.url;
}

async function copyLink() {
  const info = await send({ type: 'cjm:getLastSubmission' });
  if (!info?.browseUrl) return;
  try {
    await navigator.clipboard.writeText(info.browseUrl);
    alert('Jira link copied');
  } catch { alert('Copy failed'); }
}

document.addEventListener('DOMContentLoaded', () => {
  $('start').onclick = start;
  $('pause').onclick = pause;
  $('mark-success').onclick = () => mark('success');
  $('mark-failure').onclick = () => mark('failure');
  $('screenshot').onclick = screenshot;
  $('stop').onclick = stop;
  $('jira').onclick = jira;
  const show = document.getElementById('show-qr');
  if (show) show.onclick = showQr;
  const copy = document.getElementById('copy-link');
  if (copy) copy.onclick = copyLink;
  $('open-options').onclick = () => chrome.runtime.openOptionsPage();
  refreshState();
});
