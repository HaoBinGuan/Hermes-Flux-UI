/**
 * Hermes-Flux CLI · argument parser + command handlers.
 *
 * The CLI intentionally has zero runtime deps (aside from workspace protocol constants).
 * It shells out to `pnpm` for `dev`/`build`, which keeps the surface tiny and testable.
 */
import { PROTOCOL_VERSION } from '@hermes-flux/protocol';

export interface ParsedCommand {
  command:
    | 'init'
    | 'dev'
    | 'build'
    | 'help'
    | 'version'
    | 'card'
    | 'registry'
    | 'dev-override'
    | 'schema'
    | 'studio';
  subcommand?: string;
  positional: string[];
  flags: Record<string, string | boolean>;
}

const KNOWN_COMMANDS = new Set([
  'init',
  'dev',
  'build',
  'help',
  'version',
  'card',
  'registry',
  'dev-override',
  'schema',
  'studio',
]);

const CARD_SUBCOMMANDS = new Set(['validate', 'submit', 'status', 'create']);
const REGISTRY_SUBCOMMANDS = new Set(['search', 'get', 'list']);
const OVERRIDE_SUBCOMMANDS = new Set(['register', 'list', 'remove', 'get']);
const SCHEMA_SUBCOMMANDS = new Set(['save', 'list', 'get', 'remove']);
const STUDIO_SUBCOMMANDS = new Set(['components', 'validate-template', 'preview-template']);

/** Parse `argv` (without node path / script). */
export function parseArgs(argv: readonly string[]): ParsedCommand {
  const [first, ...rest] = argv;
  if (!first || first === '--help' || first === '-h') return { command: 'help', positional: [], flags: {} };
  if (first === '--version' || first === '-v') return { command: 'version', positional: [], flags: {} };
  if (!KNOWN_COMMANDS.has(first)) {
    return { command: 'help', positional: [first], flags: {} };
  }
  let subcommand: string | undefined;
  let head: readonly string[] = rest;
  if (first === 'card' || first === 'registry') {
    const [sub, ...tail] = rest;
    if (sub && !sub.startsWith('--')) {
      const known = first === 'card' ? CARD_SUBCOMMANDS : REGISTRY_SUBCOMMANDS;
      if (known.has(sub)) {
        subcommand = sub;
        head = tail;
      }
    }
  }
  if (first === 'dev-override') {
    const [sub, ...tail] = rest;
    if (sub && !sub.startsWith('--') && OVERRIDE_SUBCOMMANDS.has(sub)) {
      subcommand = sub;
      head = tail;
    }
  }
  if (first === 'schema') {
    const [sub, ...tail] = rest;
    if (sub && !sub.startsWith('--') && SCHEMA_SUBCOMMANDS.has(sub)) {
      subcommand = sub;
      head = tail;
    }
  }
  if (first === 'studio') {
    const [sub, ...tail] = rest;
    if (sub && !sub.startsWith('--') && STUDIO_SUBCOMMANDS.has(sub)) {
      subcommand = sub;
      head = tail;
    }
  }
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < head.length; i++) {
    const t = head[i] ?? '';
    if (t.startsWith('--')) {
      const key = t.slice(2);
      const next = head[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(t);
    }
  }
  const out: ParsedCommand = { command: first as ParsedCommand['command'], positional, flags };
  if (subcommand) out.subcommand = subcommand;
  return out;
}

export function helpText(): string {
  return [
    'hermes-flux · UI streaming toolkit',
    '',
    'Usage:',
    '  hermes-flux init <target>              scaffold a new project',
    '  hermes-flux dev  [--app <name>]        run vite dev for an app',
    '  hermes-flux build [--app <name>]       build an app',
    '  hermes-flux card validate <path>       validate a UI DSL page schema',
    '  hermes-flux card submit  <path>        POST a validated page to gateway /publish',
    '  hermes-flux card status  <id>          GET publish submission by id',
    '  hermes-flux registry list              GET gateway /registry/manifests',
    '  hermes-flux registry search <q>        filter registry by name/permission',
    '  hermes-flux registry get   <name>      GET gateway /registry/resolve',
    '  hermes-flux dev-override register <component> --local <url> [--version <v>]',
    '                                         register/update a local remoteEntry',
    '  hermes-flux dev-override list          list registered overrides',
    '  hermes-flux dev-override remove <id>   remove an override',
    '  hermes-flux schema save <path> [--label] [--source]',
    '                                         POST /schemas (S-14)',
    '  hermes-flux schema list                GET /schemas',
    '  hermes-flux schema get <id>            GET /schemas/:id',
    '  hermes-flux schema remove <id>         DELETE /schemas/:id',
    '  hermes-flux studio components          list registered components (alias for registry list)',
    '  hermes-flux studio validate-template <path>',
    '                                         structural + gateway resolve check for each node',
    '  hermes-flux studio preview-template <path> [--host <base>]',
    '                                         print a Studio preview URL with the schema embedded',
    '  hermes-flux --version                  print version + protocol',
    '  hermes-flux --help                     show this help',
  ].join('\n');
}

export interface VersionInfo {
  cli: string;
  protocol: string;
}

export function versionInfo(): VersionInfo {
  return { cli: '0.1.0', protocol: PROTOCOL_VERSION };
}

export interface InitPlan {
  target: string;
  files: Array<{ path: string; contents: string }>;
}

/** Produce the file list a fresh `hermes-flux init <target>` would write. */
export function planInit(target: string): InitPlan {
  if (!target || target.trim() === '') throw new Error('init: target directory required');
  const files: InitPlan['files'] = [
    {
      path: 'package.json',
      contents: JSON.stringify(
        {
          name: target,
          private: true,
          type: 'module',
          scripts: { dev: 'vite', build: 'vite build' },
          dependencies: {
            '@hermes-flux/sdk-react': '^0.1.0',
            '@hermes-flux/sdk-runtime': '^0.1.0',
            '@hermes-flux/sdk-transport': '^0.1.0',
            'react': '^18.3.1',
            'react-dom': '^18.3.1',
          },
        },
        null,
        2,
      ),
    },
    {
      path: 'index.html',
      contents:
        '<!DOCTYPE html><html><head><meta charset="UTF-8" /><title>' +
        target +
        '</title></head><body><div id="root"></div><script type="module" src="./src/main.tsx"></script></body></html>',
    },
    {
      path: 'src/main.tsx',
      contents:
        "import React from 'react';\n" +
        "import { createRoot } from 'react-dom/client';\n" +
        "import App from './App.js';\n" +
        "createRoot(document.getElementById('root')!).render(<App />);\n",
    },
    {
      path: 'src/App.tsx',
      contents:
        "export default function App() { return <div>Hello from Hermes-Flux (" +
        PROTOCOL_VERSION +
        ')</div>; }\n',
    },
    {
      path: 'README.md',
      contents:
        '# ' +
        target +
        '\n\nScaffolded by `hermes-flux init`. Protocol: `' +
        PROTOCOL_VERSION +
        '`.\n\n```\npnpm install\npnpm dev\n```\n',
    },
  ];
  return { target, files };
}

export interface DevPlan {
  app: string;
  command: string[];
  cwd: string;
}

export function planDev(flags: Record<string, string | boolean>, cwd: string = process.cwd()): DevPlan {
  const app = typeof flags['app'] === 'string' ? flags['app'] : 'chat-demo';
  return { app, cwd, command: ['pnpm', '--filter', `@hermes-flux/${app}`, 'dev'] };
}

export interface BuildPlan {
  app: string;
  command: string[];
  cwd: string;
}

export function planBuild(flags: Record<string, string | boolean>, cwd: string = process.cwd()): BuildPlan {
  const app = typeof flags['app'] === 'string' ? flags['app'] : 'chat-demo';
  return { app, cwd, command: ['pnpm', '--filter', `@hermes-flux/${app}`, 'build'] };
}

export interface RunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

// ---- Card / Registry helpers (§14) ---------------------------------------
// These are pure functions the CLI dispatcher composes. Kept here so
// `packages/cli` stays zero-runtime-deps (uses fetch + JSON only).

export interface CardPageValidation {
  ok: boolean;
  nodeCount: number;
  layout?: string;
  errors: string[];
}

/**
 * Structural validation for a Studio-exported PageSchema. Deliberately does
 * not require the orchestrator package so the CLI stays lightweight; the
 * gateway `/publish` endpoint runs the strict Zod pass on submit.
 */
export function validatePageSchema(json: unknown): CardPageValidation {
  const errors: string[] = [];
  if (!json || typeof json !== 'object') {
    return { ok: false, nodeCount: 0, errors: ['not an object'] };
  }
  const page = json as Record<string, unknown>;
  const nodes = Array.isArray(page['nodes']) ? (page['nodes'] as unknown[]) : null;
  if (!nodes) errors.push('missing `nodes` array');
  const layout = typeof page['layout'] === 'string' ? (page['layout'] as string) : undefined;
  if (nodes) {
    nodes.forEach((n, i) => {
      if (!n || typeof n !== 'object') {
        errors.push(`nodes[${i}] not an object`);
        return;
      }
      const node = n as Record<string, unknown>;
      if (node['type'] && node['type'] !== 'component') {
        errors.push(`nodes[${i}].type must be "component"`);
      }
      if (!node['component'] || typeof node['component'] !== 'string') {
        errors.push(`nodes[${i}].component missing`);
      }
      if (node['versionRange'] !== undefined && typeof node['versionRange'] !== 'string') {
        errors.push(`nodes[${i}].versionRange must be a string`);
      }
      if (node['id'] !== undefined && typeof node['id'] !== 'string') {
        errors.push(`nodes[${i}].id must be a string`);
      }
    });
  }
  const result: CardPageValidation = {
    ok: errors.length === 0,
    nodeCount: nodes?.length ?? 0,
    errors,
  };
  if (layout !== undefined) result.layout = layout;
  return result;
}

/** Resolve the gateway HTTP base URL, honoring `--gateway` flag first. */
export function pickGatewayBase(flags: Record<string, string | boolean>): string {
  const flag = typeof flags['gateway'] === 'string' ? (flags['gateway'] as string) : null;
  const env = typeof process !== 'undefined' ? process.env?.['FLUX_GATEWAY_URL'] : undefined;
  return flag ?? env ?? 'http://127.0.0.1:8787';
}

export interface HttpFetch {
  (
    input: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ): Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
}

/** POST /publish; returns the gateway body verbatim on success. */
export async function submitCard(
  base: string,
  source: 'studio' | 'studio-biz',
  page: unknown,
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetchImpl(`${base}/publish`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source, page }),
  });
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

export async function statusCard(
  base: string,
  id: string,
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetchImpl(`${base}/publish/item/${encodeURIComponent(id)}`);
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

export async function registryList(
  base: string,
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetchImpl(`${base}/registry/manifests`);
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

export async function registryGet(
  base: string,
  name: string,
  versionRange = '*',
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<{ ok: boolean; status: number; body: string }> {
  const url = `${base}/registry/resolve?name=${encodeURIComponent(name)}&versionRange=${encodeURIComponent(versionRange)}`;
  const res = await fetchImpl(url);
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

// ---- Dev-Override wrappers (E-06) --------------------------------------
export async function overrideRegister(
  base: string,
  component: string,
  local: string,
  opts: { version?: string; by?: string } = {},
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<{ ok: boolean; status: number; body: string }> {
  const body = JSON.stringify({ component, local, ...opts });
  const res = await fetchImpl(`${base}/dev-override`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, body: text };
}

export async function overrideList(
  base: string,
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetchImpl(`${base}/dev-override`);
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

export async function overrideRemove(
  base: string,
  id: string,
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetchImpl(`${base}/dev-override/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

export async function overrideGet(
  base: string,
  id: string,
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetchImpl(`${base}/dev-override/${encodeURIComponent(id)}`);
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

// ---- Schema (S-14) wrappers ---------------------------------------------
export async function schemaList(
  base: string,
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetchImpl(`${base}/schemas`);
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

export async function schemaGet(
  base: string,
  id: string,
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetchImpl(`${base}/schemas/${encodeURIComponent(id)}`);
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

export async function schemaSave(
  base: string,
  label: string,
  page: unknown,
  source: 'studio' | 'studio-biz' | 'cli' | 'other' = 'cli',
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetchImpl(`${base}/schemas`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ label, source, page }),
  });
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

export async function schemaRemove(
  base: string,
  id: string,
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetchImpl(`${base}/schemas/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

// ---- Studio helpers (E-05) ----------------------------------------------
/**
 * Combine local structural validation with a gateway resolve pass for each
 * declared component. Returns a per-node report describing any missing
 * `component` name / unresolvable versionRange that prevents the template
 * from being submitted as-is.
 */
export interface TemplateValidationReport {
  ok: boolean;
  structural: CardPageValidation;
  nodes: Array<{
    id?: string;
    component: string;
    versionRange?: string;
    resolved?: { version?: string } | null;
    error?: string;
  }>;
  gatewayBase: string;
}

export async function validateTemplate(
  base: string,
  page: unknown,
  fetchImpl: HttpFetch = (globalThis.fetch as unknown as HttpFetch),
): Promise<TemplateValidationReport> {
  const structural = validatePageSchema(page);
  const nodes: TemplateValidationReport['nodes'] = [];
  const list = Array.isArray((page as { nodes?: unknown[] })?.nodes)
    ? ((page as { nodes: unknown[] }).nodes)
    : [];
  for (const raw of list) {
    const n = raw as { id?: string; component?: string; versionRange?: string };
    if (!n.component) {
      nodes.push({ component: '<missing>', error: 'component required' });
      continue;
    }
    try {
      const r = await registryGet(base, n.component, n.versionRange ?? '*', fetchImpl);
      if (!r.ok) {
        const entry: TemplateValidationReport['nodes'][number] = { component: n.component, error: `resolve failed (${r.status})` };
        if (n.id !== undefined) entry.id = n.id;
        if (n.versionRange !== undefined) entry.versionRange = n.versionRange;
        nodes.push(entry);
        continue;
      }
      let resolved: { version?: string } | null = null;
      try {
        const body = JSON.parse(r.body) as { manifest?: { version?: string } };
        if (body.manifest) {
          resolved = body.manifest.version !== undefined ? { version: body.manifest.version } : {};
        } else {
          resolved = null;
        }
      } catch {
        /* keep resolved null */
      }
      const entry: TemplateValidationReport['nodes'][number] = { component: n.component, resolved };
      if (n.id !== undefined) entry.id = n.id;
      if (n.versionRange !== undefined) entry.versionRange = n.versionRange;
      nodes.push(entry);
    } catch (e) {
      const entry: TemplateValidationReport['nodes'][number] = {
        component: n.component,
        error: `resolve threw: ${(e as Error).message}`,
      };
      if (n.id !== undefined) entry.id = n.id;
      if (n.versionRange !== undefined) entry.versionRange = n.versionRange;
      nodes.push(entry);
    }
  }
  const ok = structural.ok && nodes.every((n) => !n.error);
  return { ok, structural, nodes, gatewayBase: base };
}

/**
 * Compose a preview URL that opens `apps/studio` (or any host you point at
 * with `--target`) with the page schema encoded into the URL fragment. The
 * studio app reads `location.hash` for a `template=<base64url>` marker on
 * boot and rehydrates the canvas.
 */
export function previewTemplateUrl(page: unknown, host = 'http://127.0.0.1:5174'): string {
  const json = JSON.stringify(page);
  // Node 20 has btoa on globalThis via Web APIs.
  const b64 =
    typeof btoa === 'function'
      ? btoa(unescape(encodeURIComponent(json)))
      : Buffer.from(json, 'utf-8').toString('base64');
  const fragment = b64.replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${host.replace(/\/$/, '')}/#template=${fragment}`;
}

export interface RegistrySearchResult {
  items: Array<{ name: string; version: string; permissions?: string[] }>;
  raw: string;
}
export function filterRegistryByQuery(rawJson: string, query: string): RegistrySearchResult {
  try {
    const parsed = JSON.parse(rawJson) as {
      items?: Array<{ name?: string; version?: string; permissions?: string[] }>;
    };
    const q = query.toLowerCase();
    const filtered = (parsed.items ?? [])
      .filter((it) => {
        const nameHit = String(it.name ?? '').toLowerCase().includes(q);
        const permHit = (it.permissions ?? []).some((p) => p.toLowerCase().includes(q));
        return nameHit || permHit;
      })
      .map((it) => {
        const entry: RegistrySearchResult['items'][number] = {
          name: String(it.name ?? ''),
          version: String(it.version ?? ''),
        };
        if (it.permissions) entry.permissions = it.permissions;
        return entry;
      });
    return { items: filtered, raw: rawJson };
  } catch {
    return { items: [], raw: rawJson };
  }
}
