import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const client = new Client({
  name: 'aula-helper-test',
  version: '1.0.0',
});

const transport = new StreamableHTTPClientTransport(
  new URL('http://127.0.0.1:7878/mcp'),
);

async function test(name: string, args: Record<string, unknown> = {}) {
  const start = Date.now();

  try {
    const result = await client.callTool({
      name,
      arguments: args,
    });

    const text = result.content?.find((x: any) => x.type === 'text')?.text;
    const parsed = text ? JSON.parse(text) : null;

    let description = 'empty';

    if (Array.isArray(parsed)) {
      description = `array(${parsed.length})`;
    } else if (parsed && typeof parsed === 'object') {
      description = `object(${Object.keys(parsed).join(',')})`;
    }

    console.log(
      `OK   ${name.padEnd(30)} ${Date.now() - start} ms  ${description}`,
    );
  } catch (err: any) {
    console.log(
      `FAIL ${name.padEnd(30)} ${Date.now() - start} ms  ${err?.message ?? err}`,
    );
  }
}

await client.connect(transport);

await test('aula.children.calendar', {
  range: 'next_week',
});

await test('aula.messages.recent', {
  limit: 5,
});

await test('aula.posts.recent', {
  limit: 10,
});

await transport.terminateSession().catch(() => {});
await client.close();
