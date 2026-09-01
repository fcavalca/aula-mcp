import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const client = new Client({
  name: 'aula-calendar-regression',
  version: '1.0.0',
});

const transport = new StreamableHTTPClientTransport(
  new URL('http://127.0.0.1:7878/mcp'),
);

async function call(name: string, args: Record<string, unknown>) {
  const started = Date.now();

  try {
    const result = await client.callTool({
      name,
      arguments: args,
    });

    return {
      ok: !result.isError,
      ms: Date.now() - started,
      result,
    };
  } catch (error: any) {
    return {
      ok: false,
      ms: Date.now() - started,
      error: error?.message ?? String(error),
    };
  }
}

async function main() {
  await client.connect(transport);

  const discover = await client.callTool({
    name: 'aula.discover',
    arguments: {},
  });

  const text =
    discover.content?.find((x: any) => x.type === 'text')?.text ?? '{}';

  const manifest = JSON.parse(text);

  const children = manifest.children ?? [];

  const childIds = children
    .map((c: any) => c.id)
    .filter((id: any) => Number.isInteger(id));

  console.log(`Found ${childIds.length} child institution-profile IDs`);

  const cases = [
    { label: 'all-today', ids: childIds, range: 'today' },
    { label: 'all-tomorrow', ids: childIds, range: 'tomorrow' },
    { label: 'all-this-week', ids: childIds, range: 'this_week' },
    { label: 'all-next-week', ids: childIds, range: 'next_week' },

    ...childIds.flatMap((id: number, index: number) => [
      { label: `child-${index + 1}-today`, ids: [id], range: 'today' },
      { label: `child-${index + 1}-next-week`, ids: [id], range: 'next_week' },
    ]),
  ];

  for (let pass = 1; pass <= 3; pass++) {
    console.log(`\n=== PASS ${pass} ===`);

    for (const test of cases) {
      const result = await call('aula.calendar.events', {
        profileIds: test.ids,
        range: test.range,
      });

      let count = '?';

      if (result.ok) {
        try {
          const content = (result as any).result.content ?? [];
          const text = content.find((x: any) => x.type === 'text')?.text;
          const parsed = text ? JSON.parse(text) : [];
          count = Array.isArray(parsed) ? parsed.length : '?';
        } catch {}
      }

      console.log(
        `${test.label.padEnd(22)} ` +
          `${result.ok ? 'OK   ' : 'FAIL '} ` +
          `${String(result.ms).padStart(5)} ms ` +
          `events=${count}` +
          (!result.ok ? ` error=${JSON.stringify(result)}` : ''),
      );
    }
  }

  await transport.terminateSession().catch(() => {});
  await client.close();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await client.close();
  } catch {}
  process.exit(1);
});
