import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const MCP_URL = 'http://127.0.0.1:7878/mcp';

type AnyObject = Record<string, any>;

const client = new Client({
  name: 'aula-mcp-direct-test',
  version: '1.0.0',
});

const transport = new StreamableHTTPClientTransport(new URL(MCP_URL));

const aliases = new Map<string, string>();
let aliasCounter = 1;

function alias(prefix: string, value: unknown): string {
  const key = `${prefix}:${String(value)}`;
  if (!aliases.has(key)) {
    aliases.set(key, `${prefix}_${aliasCounter++}`);
  }
  return aliases.get(key)!;
}

function redact(value: any, key = ''): any {
  if (value === null || value === undefined) return value;

  if (Array.isArray(value)) {
    return value.map((v) => redact(v, key));
  }

  if (typeof value === 'object') {
    const out: AnyObject = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = redact(v, k);
    }
    return out;
  }

  const lower = key.toLowerCase();

  if (
    lower.includes('token') ||
    lower.includes('secret') ||
    lower.includes('password') ||
    lower.includes('cookie') ||
    lower.includes('authorization')
  ) {
    return '[REDACTED]';
  }

  if (
    lower === 'name' ||
    lower.includes('username') ||
    lower.includes('identityname')
  ) {
    return alias('PERSON', value);
  }

  if (
    lower === 'userid' ||
    lower === 'profileid' ||
    lower === 'profileids' ||
    lower.includes('institutionprofileid') ||
    lower === 'id'
  ) {
    if (Array.isArray(value)) {
      return value.map((v) => alias('ID', v));
    }
    return alias('ID', value);
  }

  if (typeof value === 'string') {
    // JWT-like values
    if (value.split('.').length === 3 && value.length > 80) {
      return '[REDACTED_TOKEN]';
    }

    // Emails
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) {
      return '[REDACTED_EMAIL]';
    }
  }

  return value;
}

function textFromResult(result: any): any {
  const content = result?.content ?? [];
  return content.map((item: any) => {
    if (item?.type === 'text') {
      try {
        return JSON.parse(item.text);
      } catch {
        return item.text;
      }
    }
    return item;
  });
}

async function call(name: string, args: AnyObject = {}) {
  const started = Date.now();

  try {
    const result = await client.callTool({
      name,
      arguments: args,
    });

    return {
      status: result.isError ? 'ERROR' : 'OK',
      ms: Date.now() - started,
      result: redact(textFromResult(result)),
    };
  } catch (err: any) {
    return {
      status: 'EXCEPTION',
      ms: Date.now() - started,
      error: redact(err?.message ?? String(err)),
    };
  }
}

async function main() {
  await client.connect(transport);

  const listed = await client.listTools();

  const report: AnyObject = {
    server: redact(client.getServerVersion()),
    toolCount: listed.tools.length,
    tools: listed.tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
    })),
    tests: {},
    skippedWrites: [],
  };

  // Bootstrap context first
  const discover = await call('aula.discover');
  report.tests['aula.discover'] = discover;

  // Extract raw discover result locally for subsequent calls.
  const rawDiscoverResult = await client.callTool({
    name: 'aula.discover',
    arguments: {},
  });

  const discoverText =
    rawDiscoverResult.content?.find((x: any) => x.type === 'text')?.text ?? '{}';

  const manifest = JSON.parse(discoverText);
  const children = manifest.children ?? [];

  const childIds = children
    .map((c: any) => c.id)
    .filter((x: any) => Number.isInteger(x));

  

  const knownSafeCalls: Record<string, AnyObject> = {
    'aula.profiles.list': {},

    'aula.presence.today':
      childIds.length > 0 ? { childIds } : {},

    'aula.presence.templates':
      childIds.length > 0 ? { childIds } : {},

    'aula.calendar.events':
      childIds.length > 0
        ? { profileIds: childIds, range: 'today' }
        : {},

    // Add other read-only Aula tools here as their schemas require.
  };

  const dangerousPatterns = [
    '.set_',
    '.write',
    '.delete',
    '.create',
    '.update',
    '.report_sick',
    '.send',
  ];

  for (const tool of listed.tools) {
    const name = tool.name;

    if (name === 'aula.discover') continue;

    if (dangerousPatterns.some((p) => name.includes(p))) {
      report.skippedWrites.push({
        name,
        reason: 'Potential write/destructive operation — not executed automatically',
      });
      continue;
    }

    if (knownSafeCalls[name]) {
      report.tests[name] = await call(name, knownSafeCalls[name]);
    } else {
      report.tests[name] = {
        status: 'NOT_AUTO_TESTED',
        reason:
          'Tool discovered, but automatic arguments have not yet been defined safely',
        inputSchema: tool.inputSchema,
      };
    }
  }

  console.log(JSON.stringify(redact(report), null, 2));

  await transport.terminateSession().catch(() => {});
  await client.close();
}

main().catch(async (err) => {
  console.error(redact(err?.stack ?? String(err)));
  try {
    await client.close();
  } catch {}
  process.exit(1);
});
