import { describe, it, expect } from 'vitest';
import {
  helpText,
  parseArgs,
  planBuild,
  planDev,
  planInit,
  versionInfo,
  validatePageSchema,
  filterRegistryByQuery,
  pickGatewayBase,
  submitCard,
  statusCard,
  registryList,
  registryGet,
  overrideRegister,
  overrideList,
  overrideRemove,
  overrideGet,
  schemaList,
  schemaGet,
  schemaSave,
  schemaRemove,
  validateTemplate,
  previewTemplateUrl,
} from '../src/index.js';

describe('parseArgs', () => {
  it('empty argv → help', () => {
    expect(parseArgs([])).toEqual({ command: 'help', positional: [], flags: {} });
  });
  it('-h → help', () => {
    expect(parseArgs(['-h']).command).toBe('help');
  });
  it('--help → help', () => {
    expect(parseArgs(['--help']).command).toBe('help');
  });
  it('--version → version', () => {
    expect(parseArgs(['--version']).command).toBe('version');
  });
  it('-v → version', () => {
    expect(parseArgs(['-v']).command).toBe('version');
  });
  it('unknown command → help with positional preserved', () => {
    const p = parseArgs(['bogus']);
    expect(p.command).toBe('help');
    expect(p.positional).toEqual(['bogus']);
  });
  it('init with target', () => {
    const p = parseArgs(['init', 'my-app']);
    expect(p.command).toBe('init');
    expect(p.positional).toEqual(['my-app']);
  });
  it('dev with --app flag value', () => {
    const p = parseArgs(['dev', '--app', 'studio']);
    expect(p.command).toBe('dev');
    expect(p.flags['app']).toBe('studio');
  });
  it('flag without value → boolean true', () => {
    const p = parseArgs(['build', '--watch']);
    expect(p.flags['watch']).toBe(true);
  });
  it('mixed positional and flags', () => {
    const p = parseArgs(['init', 'my-app', '--template', 'chat']);
    expect(p.positional).toEqual(['my-app']);
    expect(p.flags['template']).toBe('chat');
  });

  it('card validate → command + subcommand + positional', () => {
    const p = parseArgs(['card', 'validate', './page.json']);
    expect(p.command).toBe('card');
    expect(p.subcommand).toBe('validate');
    expect(p.positional).toEqual(['./page.json']);
  });

  it('card submit with --gateway flag', () => {
    const p = parseArgs(['card', 'submit', './page.json', '--gateway', 'http://127.0.0.1:9999']);
    expect(p.command).toBe('card');
    expect(p.subcommand).toBe('submit');
    expect(p.flags['gateway']).toBe('http://127.0.0.1:9999');
  });

  it('registry list has no positional', () => {
    const p = parseArgs(['registry', 'list']);
    expect(p.command).toBe('registry');
    expect(p.subcommand).toBe('list');
    expect(p.positional).toEqual([]);
  });

  it('registry get accepts --version', () => {
    const p = parseArgs(['registry', 'get', 'sales.metric-card', '--version', '^1.0.0']);
    expect(p.subcommand).toBe('get');
    expect(p.positional).toEqual(['sales.metric-card']);
    expect(p.flags['version']).toBe('^1.0.0');
  });

  it('dev-override register with --local flag', () => {
    const p = parseArgs([
      'dev-override',
      'register',
      'sales.metric-card',
      '--local',
      'http://localhost:3101/remoteEntry.js',
    ]);
    expect(p.command).toBe('dev-override');
    expect(p.subcommand).toBe('register');
    expect(p.positional).toEqual(['sales.metric-card']);
    expect(p.flags['local']).toBe('http://localhost:3101/remoteEntry.js');
  });

  it('dev-override list has no positional', () => {
    const p = parseArgs(['dev-override', 'list']);
    expect(p.subcommand).toBe('list');
    expect(p.positional).toEqual([]);
  });

  it('dev-override remove <id>', () => {
    const p = parseArgs(['dev-override', 'remove', 'ovr_abc']);
    expect(p.subcommand).toBe('remove');
    expect(p.positional).toEqual(['ovr_abc']);
  });
});

describe('validatePageSchema', () => {
  it('accepts a minimal page', () => {
    const r = validatePageSchema({ version: 1, layout: 'grid', nodes: [] });
    expect(r.ok).toBe(true);
    expect(r.nodeCount).toBe(0);
    expect(r.layout).toBe('grid');
  });

  it('rejects non-object input', () => {
    expect(validatePageSchema(null).ok).toBe(false);
    expect(validatePageSchema(42).ok).toBe(false);
  });

  it('accepts a full node', () => {
    const r = validatePageSchema({
      version: 1,
      layout: 'grid',
      nodes: [
        { id: 'a', type: 'component', component: 'sales.metric-card', versionRange: '^1.0.0' },
      ],
    });
    expect(r.ok).toBe(true);
    expect(r.nodeCount).toBe(1);
  });

  it('flags a node with wrong type', () => {
    const r = validatePageSchema({
      nodes: [{ type: 'text', component: 'x' }],
    });
    expect(r.ok).toBe(false);
    expect(r.errors.join(';')).toMatch(/type must be/);
  });

  it('flags a node with missing component', () => {
    const r = validatePageSchema({ nodes: [{ id: 'a' }] });
    expect(r.ok).toBe(false);
    expect(r.errors.join(';')).toMatch(/component missing/);
  });
});

describe('filterRegistryByQuery', () => {
  const raw = JSON.stringify({
    items: [
      { name: 'sales.metric-card', version: '1.0.3', permissions: ['action.emit:drilldown'] },
      { name: 'sales.order-list', version: '1.1.5', permissions: ['runtime.query:sales.orders'] },
      { name: 'chart.pie', version: '1.4.2', permissions: ['action.emit:slice.select'] },
    ],
  });

  it('matches by component name substring', () => {
    const r = filterRegistryByQuery(raw, 'metric');
    expect(r.items.map((i) => i.name)).toEqual(['sales.metric-card']);
  });

  it('matches by permission substring', () => {
    const r = filterRegistryByQuery(raw, 'drilldown');
    expect(r.items.map((i) => i.name)).toEqual(['sales.metric-card']);
  });

  it('returns empty on garbage input', () => {
    expect(filterRegistryByQuery('{not-json', 'foo').items).toEqual([]);
  });
});

describe('gateway HTTP wrappers', () => {
  const fakeFetch = (url: string, init?: { method?: string; body?: string }) => {
    return Promise.resolve({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ url, method: init?.method ?? 'GET', body: init?.body ?? null }),
    });
  };

  it('pickGatewayBase honors --gateway then env then default', () => {
    expect(pickGatewayBase({ gateway: 'http://alpha' })).toBe('http://alpha');
    delete process.env['FLUX_GATEWAY_URL'];
    expect(pickGatewayBase({})).toBe('http://127.0.0.1:8787');
    process.env['FLUX_GATEWAY_URL'] = 'http://beta';
    expect(pickGatewayBase({})).toBe('http://beta');
    delete process.env['FLUX_GATEWAY_URL'];
  });

  it('submitCard POSTs JSON body', async () => {
    const res = await submitCard(
      'http://x',
      'studio',
      { version: 1, nodes: [] },
      fakeFetch as unknown as import('../src/index.js').HttpFetch,
    );
    expect(res.ok).toBe(true);
    const parsed = JSON.parse(res.body);
    expect(parsed.url).toBe('http://x/publish');
    expect(parsed.method).toBe('POST');
    expect(JSON.parse(parsed.body).source).toBe('studio');
  });

  it('statusCard encodes id in URL', async () => {
    const res = await statusCard(
      'http://x',
      'sub weird/id',
      fakeFetch as unknown as import('../src/index.js').HttpFetch,
    );
    expect(JSON.parse(res.body).url).toBe('http://x/publish/item/sub%20weird%2Fid');
  });

  it('registryList / registryGet build correct URLs', async () => {
    const listRes = await registryList(
      'http://x',
      fakeFetch as unknown as import('../src/index.js').HttpFetch,
    );
    expect(JSON.parse(listRes.body).url).toBe('http://x/registry/manifests');
    const getRes = await registryGet(
      'http://x',
      'sales.metric-card',
      '^1.0.0',
      fakeFetch as unknown as import('../src/index.js').HttpFetch,
    );
    expect(JSON.parse(getRes.body).url).toContain('http://x/registry/resolve?name=sales.metric-card');
  });

  it('dev-override register/list/remove/get build correct URLs and methods', async () => {
    const t = fakeFetch as unknown as import('../src/index.js').HttpFetch;
    const reg = await overrideRegister('http://x', 'sales.metric-card', 'http://loc/re.js', { version: '1.0.4-dev', by: 'zeus' }, t);
    const regParsed = JSON.parse(reg.body);
    expect(regParsed.url).toBe('http://x/dev-override');
    expect(regParsed.method).toBe('POST');
    const body = JSON.parse(regParsed.body);
    expect(body.component).toBe('sales.metric-card');
    expect(body.local).toBe('http://loc/re.js');
    expect(body.version).toBe('1.0.4-dev');
    expect(body.by).toBe('zeus');

    const list = await overrideList('http://x', t);
    expect(JSON.parse(list.body).url).toBe('http://x/dev-override');

    const del = await overrideRemove('http://x', 'ovr weird/id', t);
    expect(JSON.parse(del.body).url).toBe('http://x/dev-override/ovr%20weird%2Fid');
    expect(JSON.parse(del.body).method).toBe('DELETE');

    const getOne = await overrideGet('http://x', 'ovr_abc', t);
    expect(JSON.parse(getOne.body).url).toBe('http://x/dev-override/ovr_abc');
  });

  it('schema save/list/get/remove build correct URLs + methods', async () => {
    const t = fakeFetch as unknown as import('../src/index.js').HttpFetch;
    const save = await schemaSave('http://x', '销售看板', { nodes: [], layout: 'grid' }, 'studio', t);
    const saveParsed = JSON.parse(save.body);
    expect(saveParsed.url).toBe('http://x/schemas');
    expect(saveParsed.method).toBe('POST');
    const body = JSON.parse(saveParsed.body);
    expect(body.label).toBe('销售看板');
    expect(body.source).toBe('studio');
    expect(body.page.layout).toBe('grid');

    const list = await schemaList('http://x', t);
    expect(JSON.parse(list.body).url).toBe('http://x/schemas');

    const get = await schemaGet('http://x', 'sch abc', t);
    expect(JSON.parse(get.body).url).toBe('http://x/schemas/sch%20abc');

    const del = await schemaRemove('http://x', 'sch_x', t);
    expect(JSON.parse(del.body).method).toBe('DELETE');
    expect(JSON.parse(del.body).url).toBe('http://x/schemas/sch_x');
  });

  it('validateTemplate combines structural + resolve results', async () => {
    const resolves: Record<string, boolean> = {
      'sales.metric-card': true,
      'nope.card': false,
    };
    const t = (url: string) => Promise.resolve({
      ok: url.includes('/registry/resolve')
        ? Object.keys(resolves).some((k) => url.includes(`name=${encodeURIComponent(k)}`) && resolves[k])
        : true,
      status: 200,
      text: async () => JSON.stringify({ manifest: { version: '1.0.3' } }),
    });
    const page = {
      nodes: [
        { id: 'c1', component: 'sales.metric-card', versionRange: '^1.0.0' },
        { id: 'c2', component: 'nope.card', versionRange: '^1.0.0' },
      ],
      layout: 'grid',
    };
    const report = await validateTemplate('http://x', page, t as unknown as import('../src/index.js').HttpFetch);
    expect(report.structural.ok).toBe(true);
    expect(report.nodes[0]!.resolved?.version).toBe('1.0.3');
    expect(report.nodes[1]!.error).toMatch(/resolve failed/);
    expect(report.ok).toBe(false);
  });

  it('previewTemplateUrl encodes the page into a fragment', () => {
    const url = previewTemplateUrl({ nodes: [{ component: 'sales.metric-card' }], layout: 'grid' }, 'http://127.0.0.1:5174');
    expect(url.startsWith('http://127.0.0.1:5174/#template=')).toBe(true);
    const frag = url.split('#template=')[1] ?? '';
    expect(frag.length).toBeGreaterThan(10);
    // decode base64url back
    const b64 = frag.replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(b64 + '==='.slice(0, (4 - (b64.length % 4)) % 4), 'base64').toString('utf-8');
    expect(JSON.parse(json).nodes[0].component).toBe('sales.metric-card');
  });
});

describe('helpText / versionInfo', () => {
  it('helpText mentions all commands', () => {
    const h = helpText();
    expect(h).toContain('init');
    expect(h).toContain('dev');
    expect(h).toContain('build');
  });
  it('versionInfo carries protocol version', () => {
    const v = versionInfo();
    expect(v.cli).toMatch(/^\d+\.\d+\.\d+$/);
    expect(v.protocol).toContain('flux-ui-stream');
  });
});

describe('planInit', () => {
  it('produces 5 files', () => {
    const p = planInit('my-app');
    expect(p.files).toHaveLength(5);
    expect(p.files.map((f) => f.path)).toEqual([
      'package.json',
      'index.html',
      'src/main.tsx',
      'src/App.tsx',
      'README.md',
    ]);
  });
  it('embeds target name in package.json', () => {
    const p = planInit('demo');
    const pkgFile = p.files.find((f) => f.path === 'package.json');
    expect(pkgFile?.contents).toContain('"name": "demo"');
  });
  it('empty target throws', () => {
    expect(() => planInit('')).toThrow(/target/);
    expect(() => planInit('   ')).toThrow(/target/);
  });
});

describe('planDev / planBuild', () => {
  it('planDev defaults app=chat-demo', () => {
    const p = planDev({});
    expect(p.app).toBe('chat-demo');
    expect(p.command).toEqual(['pnpm', '--filter', '@hermes-flux/chat-demo', 'dev']);
  });
  it('planDev honors --app', () => {
    const p = planDev({ app: 'studio' });
    expect(p.app).toBe('studio');
    expect(p.command[2]).toBe('@hermes-flux/studio');
  });
  it('planBuild defaults app=chat-demo', () => {
    const p = planBuild({});
    expect(p.command).toContain('build');
    expect(p.app).toBe('chat-demo');
  });
  it('planBuild honors --app', () => {
    const p = planBuild({ app: 'studio-biz' });
    expect(p.app).toBe('studio-biz');
    expect(p.command[2]).toBe('@hermes-flux/studio-biz');
  });
  it('planDev uses provided cwd', () => {
    const p = planDev({}, '/tmp/x');
    expect(p.cwd).toBe('/tmp/x');
  });
});
