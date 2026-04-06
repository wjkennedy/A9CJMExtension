const KEY = 'cjm.jiraConfig';

function $(id) { return document.getElementById(id); }

async function load() {
  const { [KEY]: cfg } = await chrome.storage.sync.get(KEY);
  if (!cfg) return;
  $('baseUrl').value = cfg.baseUrl || '';
  $('projectKey').value = cfg.projectKey || '';
  $('issueTypeName').value = cfg.issueTypeName || 'customer journey map';
  $('subtaskTypeName').value = cfg.subtaskTypeName || 'Bug';
  $('email').value = cfg.email || '';
  $('apiToken').value = cfg.apiToken || '';
  $('redactPatterns').value = (cfg.redactPatterns || []).join('\n');
  $('allowlist').value = (cfg.allowlist || []).join('\n');
  $('preferDevtools').checked = !!cfg.preferDevtools;
  $('enableProps').checked = !!cfg.enableProps;
  $('propsKey').value = cfg.propsKey || 'cjm.session';
  $('failurePropsKey').value = cfg.failurePropsKey || 'cjm.failure';
  $('enableExternalQr').checked = !!cfg.enableExternalQr;
  $('qrTemplate').value = cfg.qrTemplate || 'https://api.qrserver.com/v1/create-qr-code/?size=320x320&data={data}';
  $('notifyForge').checked = !!cfg.notifyForge;
  $('forgeWebhookUrl').value = cfg.forgeWebhookUrl || '';
  $('forgeWebhookSecret').value = cfg.forgeWebhookSecret || '';
}

async function save() {
  const cfg = {
    baseUrl: $('baseUrl').value.trim().replace(/\/$/, ''),
    projectKey: $('projectKey').value.trim(),
    issueTypeName: $('issueTypeName').value.trim() || 'customer journey map',
    subtaskTypeName: $('subtaskTypeName').value.trim() || 'Bug',
    email: $('email').value.trim(),
    apiToken: $('apiToken').value,
    redactPatterns: $('redactPatterns').value.split('\n').map(s => s.trim()).filter(Boolean),
    allowlist: $('allowlist').value.split('\n').map(s => s.trim()).filter(Boolean),
    preferDevtools: $('preferDevtools').checked,
    enableProps: $('enableProps').checked,
    propsKey: $('propsKey').value.trim() || 'cjm.session',
    failurePropsKey: $('failurePropsKey').value.trim() || 'cjm.failure',
    enableExternalQr: $('enableExternalQr').checked,
    qrTemplate: $('qrTemplate').value.trim() || 'https://api.qrserver.com/v1/create-qr-code/?size=320x320&data={data}'
    ,notifyForge: $('notifyForge').checked
    ,forgeWebhookUrl: $('forgeWebhookUrl').value.trim()
    ,forgeWebhookSecret: $('forgeWebhookSecret').value
  };
  await chrome.storage.sync.set({ [KEY]: cfg });
  $('status').textContent = 'Saved';
  setTimeout(() => $('status').textContent = '', 1500);
}

document.addEventListener('DOMContentLoaded', () => {
  $('save').onclick = save;
  load();
});
