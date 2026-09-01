import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const client = new Client({
  name: 'calendar-helper-raw-test',
  version: '1.0.0',
});

const transport = new StreamableHTTPClientTransport(
  new URL('http://127.0.0.1:7878/mcp'),
);

await client.connect(transport);

const result = await client.callTool({
  name: 'aula.children.calendar',
  arguments: {
    range: 'next_week',
  },
});

console.log(JSON.stringify(result, null, 2));

await transport.terminateSession().catch(() => {});
await client.close();
