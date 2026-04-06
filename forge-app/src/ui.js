import ForgeUI, { render, IssuePanel, Text, Fragment, useState, useProductContext, Table, Head, Row, Cell, Link, SectionMessage } from '@forge/ui';
import api from '@forge/api';

const PROPS_KEY_DEFAULT = 'cjm.session';

const App = () => {
  const context = useProductContext();
  const issueKey = context?.platformContext?.issueKey;
  const [data] = useState(async () => {
    const key = PROPS_KEY_DEFAULT;
    try {
      const res = await api.asApp().requestJira(`/rest/api/3/issue/${issueKey}/properties/${encodeURIComponent(key)}`);
      if (!res.ok) return { error: `No property ${key} found` };
      const json = await res.json();
      return { value: json.value };
    } catch (e) {
      return { error: String(e) };
    }
  });

  if (data?.error) {
    return (
      <IssuePanel>
        <SectionMessage title="Customer Journey" appearance="warning">
          <Text>{data.error}</Text>
        </SectionMessage>
      </IssuePanel>
    );
  }

  const v = data?.value || {};
  return (
    <IssuePanel>
      <Fragment>
        <Text>Run ID: {v.runId || v.sessionId || '-'}</Text>
        <Text>Started: {v.startedAt || '-'}</Text>
        <Text>Events: {v.counts?.events || 0} | Network: {v.counts?.networkRich || v.counts?.network || 0}</Text>
        {v.links?.browse && (
          <Text>
            <Link href={v.links.browse}>Open parent issue</Link>
          </Text>
        )}
        {Array.isArray(v.attachments) && v.attachments.length > 0 && (
          <Table>
            <Head>
              <Cell>Attachment</Cell>
              <Cell>Type</Cell>
              <Cell>Size</Cell>
            </Head>
            {v.attachments.map(a => (
              <Row>
                <Cell>{a.filename}</Cell>
                <Cell>{a.mimeType}</Cell>
                <Cell>{a.size}</Cell>
              </Row>
            ))}
          </Table>
        )}
      </Fragment>
    </IssuePanel>
  );
};

export const run = render(<App />);

