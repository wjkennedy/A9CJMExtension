import api from '@forge/api';

export const run = async (event) => {
  try {
    const auth = event?.headers?.authorization || '';
    // Optional: set FORGE_WEBHOOK_SECRET env var for simple bearer validation
    const secret = process.env.FORGE_WEBHOOK_SECRET;
    if (secret && auth !== `Bearer ${secret}`) {
      return { statusCode: 401, body: 'unauthorized' };
    }
    const body = typeof event.body === 'string' ? JSON.parse(event.body || '{}') : (event.body || {});
    const { parent, propsKey, runId } = body;
    if (!parent) return { statusCode: 400, body: 'missing parent' };

    // Store/echo a control-plane property with last notification
    const value = {
      receivedAt: new Date().toISOString(),
      runId,
      payload: body
    };
    const res = await api.asApp().requestJira(`/rest/api/3/issue/${parent}/properties/cjm.control`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(value)
    });
    if (!res.ok) {
      const t = await res.text();
      return { statusCode: 500, body: `jira property failed: ${res.status} ${t}` };
    }
    return { statusCode: 200, body: 'ok' };
  } catch (e) {
    return { statusCode: 500, body: String(e) };
  }
};

