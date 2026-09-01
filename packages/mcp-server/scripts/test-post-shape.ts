import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const client = new Client({
  name: 'aula-post-shape-test',
  version: '1.0.0',
});

const transport = new StreamableHTTPClientTransport(
  new URL('http://127.0.0.1:7878/mcp'),
);

await client.connect(transport);

const result = await client.callTool({
  name: 'aula.posts.recent',
  arguments: {
    limit: 3,
  },
});

const text =
  result.content?.find((x: any) => x.type === 'text')?.text ?? '';

if (result.isError) {
  console.log('Tool error:', text);
} else {
  try {
    const parsed = JSON.parse(text);
    const posts = Array.isArray(parsed.posts) ? parsed.posts : [];

    console.log(
      posts.slice(0, 2).map((post: any) => ({
        keys: Object.keys(post),
        authorKeys:
          post.author && typeof post.author === 'object'
            ? Object.keys(post.author)
            : [],
      })),
    );
  } catch {
    console.log('Non-JSON response:', text);
  }
}

await transport.terminateSession().catch(() => {});
await client.close();
