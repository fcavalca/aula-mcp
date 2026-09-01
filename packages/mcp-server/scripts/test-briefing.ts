import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const client = new Client({
  name: 'aula-briefing-test',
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
  console.log('Tool error:', text);
} else {
  const parsed = JSON.parse(text);

  console.log({
    language: parsed.language,
    timezone: parsed.timezone,
    range: parsed.range,
    calendarChildren: Array.isArray(parsed.calendar)
      ? parsed.calendar.length
      : 0,
    recentMessages: Array.isArray(parsed.recentMessages)
      ? parsed.recentMessages.length
      : 0,
    recentPosts: Array.isArray(parsed.recentPosts)
      ? parsed.recentPosts.length
      : 0,
    sampleMessageKeys:
      Array.isArray(parsed.recentMessages) &&
      parsed.recentMessages.length > 0
        ? Object.keys(parsed.recentMessages[0])
        : [],
    samplePostKeys:
      Array.isArray(parsed.recentPosts) &&
      parsed.recentPosts.length > 0
        ? Object.keys(parsed.recentPosts[0])
        : [],
  });
}

await transport.terminateSession().catch(() => {});
await client.close();
