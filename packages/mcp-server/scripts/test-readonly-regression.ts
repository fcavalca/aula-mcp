import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

type Obj = Record<string, any>;

const client = new Client({
  name: 'aula-readonly-regression',
  version: '1.0.0',
});

const transport = new StreamableHTTPClientTransport(
  new URL('http://127.0.0.1:7878/mcp'),
);

const results: Obj[] = [];

function parseResult(result: any): any {
  const item = result?.content?.find((x: any) => x.type === 'text');

  if (!item?.text) return null;

  try {
    return JSON.parse(item.text);
  } catch {
    return item.text;
  }
}

function hasApplicationError(value: any): boolean {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof value.error === 'string'
  );
}

function summary(value: any): string {
  if (value == null) return 'empty';

  if (Array.isArray(value)) {
    return `array(${value.length})`;
  }

  if (typeof value === 'object') {
    const keys = Object.keys(value).slice(0, 6);
    return `object(${keys.join(',')})`;
  }

  return typeof value;
}

async function callTool(name: string, args: Obj = {}) {
  const started = Date.now();

  try {
    const response = await client.callTool({
      name,
      arguments: args,
    });

    const value = parseResult(response);

    const failed =
      Boolean(response.isError) ||
      hasApplicationError(value);

    results.push({
      tool: name,
      status: failed ? 'ERROR' : 'OK',
      ms: Date.now() - started,
      summary: summary(value),
      error: hasApplicationError(value)
        ? String(value.error)
        : undefined,
    });

    return {
      ok: !failed,
      value,
    };
  } catch (err: any) {
    results.push({
      tool: name,
      status: 'EXCEPTION',
      ms: Date.now() - started,
      error: err?.message ?? String(err),
    });

    return {
      ok: false,
      value: null,
    };
  }
}

async function main() {
  await client.connect(transport);

  const listed = await client.listTools();

  console.log(`Discovered ${listed.tools.length} MCP tools`);

  // ---------------------------------------------------------
  // Discover
  // ---------------------------------------------------------

  const discover = await callTool('aula.discover');

  if (!discover.ok) {
    throw new Error('aula.discover failed');
  }

  const children = Array.isArray(discover.value?.children)
    ? discover.value.children
    : [];

  const childIds = children
    .map((c: any) => c.id)
    .filter(
      (id: any) =>
        typeof id === 'number' &&
        Number.isInteger(id) &&
        id > 0,
    );

  // ---------------------------------------------------------
  // Profiles
  // ---------------------------------------------------------

  await callTool('aula.profiles.list');

  // ---------------------------------------------------------
  // Presence
  // ---------------------------------------------------------

  if (childIds.length > 0) {
    await callTool('aula.presence.today', {
      childIds,
    });

    await callTool('aula.presence.templates', {
      childIds,
    });
  }

  // ---------------------------------------------------------
  // Calendar
  //
  // Important:
  // profileIds here are Aula institution-profile IDs,
  // i.e. aula.discover children[].id.
  // ---------------------------------------------------------

  if (childIds.length > 0) {
    await callTool('aula.calendar.events', {
      profileIds: childIds,
      range: 'this_week',
    });
  }

  // ---------------------------------------------------------
  // Notifications
  // ---------------------------------------------------------

  await callTool('aula.notifications.list');

  // ---------------------------------------------------------
  // Posts
  // ---------------------------------------------------------

  await callTool('aula.posts.list', {
    limit: 5,
  });

  // ---------------------------------------------------------
  // Message threads
  // ---------------------------------------------------------

  const threadsResult = await callTool(
    'aula.messages.list_threads',
    {
      page: 0,
      pageSize: 20,
    },
  );

  const threads = Array.isArray(threadsResult.value)
    ? threadsResult.value
    : [];

  const threadIds = threads
    .map((thread: any) => thread.id)
    .filter(
      (id: any) =>
        typeof id === 'number' &&
        Number.isInteger(id) &&
        id > 0,
    );

  // ---------------------------------------------------------
  // Read recent threads and look for a genuinely downloadable
  // attachment: attachment.file.url must exist.
  // ---------------------------------------------------------

  let attachmentThreadId: number | null = null;
  let attachmentIndex: number | null = null;

  for (const threadId of threadIds.slice(0, 20)) {
    const threadResult = await callTool(
      'aula.messages.get_thread',
      {
        threadId,
        page: 0,
      },
    );

    if (!threadResult.ok) continue;

    const messages = Array.isArray(threadResult.value?.messages)
      ? threadResult.value.messages
      : [];

    let flattenedIndex = 0;
    let found = false;

    for (const message of messages) {
      const attachments = Array.isArray(message?.attachments)
        ? message.attachments
        : [];

      for (const attachment of attachments) {
        const url = attachment?.file?.url;

        if (
          typeof url === 'string' &&
          url.length > 0
        ) {
          attachmentThreadId = threadId;
          attachmentIndex = flattenedIndex;
          found = true;
          break;
        }

        flattenedIndex++;
      }

      if (found) break;
    }

    if (found) break;
  }

  // ---------------------------------------------------------
  // Download one real attachment.
  // ---------------------------------------------------------

  if (
    attachmentThreadId !== null &&
    attachmentIndex !== null
  ) {
    await callTool(
      'aula.messages.get_attachment',
      {
        threadId: attachmentThreadId,
        attachmentIndex,
      },
    );
  } else {
    results.push({
      tool: 'aula.messages.get_attachment',
      status: 'SKIP',
      reason:
        'No downloadable attachment found in the 20 most recent threads',
    });
  }

  // ---------------------------------------------------------
  // Report
  // ---------------------------------------------------------

  console.log(
    '\n=== Aula read-only MCP regression ===',
  );

  for (const r of results) {
    console.log(
      `${String(r.status).padEnd(10)} ` +
        `${String(r.tool).padEnd(36)} ` +
        `${r.ms !== undefined ? `${r.ms} ms` : ''}` +
        `${r.summary ? `  ${r.summary}` : ''}` +
        `${r.reason ? `  ${r.reason}` : ''}` +
        `${r.error ? `  error=${r.error}` : ''}`,
    );
  }

  const ok = results.filter(
    (r) => r.status === 'OK',
  ).length;

  const failed = results.filter(
    (r) =>
      r.status === 'ERROR' ||
      r.status === 'EXCEPTION',
  ).length;

  const skipped = results.filter(
    (r) => r.status === 'SKIP',
  ).length;

  console.log(
    `\nSummary: ${ok} OK, ${failed} failed, ${skipped} skipped`,
  );

  await transport
    .terminateSession()
    .catch(() => {});

  await client.close();

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch(async (err) => {
  console.error(
    err?.stack ?? String(err),
  );

  try {
    await client.close();
  } catch {}

  process.exit(1);
});
