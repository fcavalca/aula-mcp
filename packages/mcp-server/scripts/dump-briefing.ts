import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { writeFile } from 'node:fs/promises';

const client = new Client({
  name: 'aula-briefing-dump',
  version: '1.0.0',
});

const transport = new StreamableHTTPClientTransport(
  new URL('http://127.0.0.1:7878/mcp'),
);

await client.connect(transport);

const result = await client.callTool({
  name: 'aula.briefing.context',
  arguments: {
    range: 'tomorrow',
    messageLimit: 10,
    postLimit: 10,
  },
});

const text =
  result.content?.find((x: any) => x.type === 'text')?.text ?? '{}';

if (result.isError) {
  throw new Error(text);
}

await writeFile(
  '/home/filippo/aula-briefing-tomorrow.json',
  text,
  'utf8',
);

console.log('Saved /home/filippo/aula-briefing-tomorrow.json');

await transport.terminateSession().catch(() => {});
await client.close();
