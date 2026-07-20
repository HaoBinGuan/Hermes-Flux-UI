#!/usr/bin/env node
/**
 * Thin bin entry: parse argv, delegate to command runner.
 * Wrapped so tests can import runCli() without process.exit side effects.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import {
  filterRegistryByQuery,
  helpText,
  parseArgs,
  pickGatewayBase,
  planBuild,
  planDev,
  planInit,
  registryGet,
  registryList,
  statusCard,
  submitCard,
  validatePageSchema,
  versionInfo,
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
} from './index.js';

export async function runCli(argv: readonly string[], out: (line: string) => void = console.log): Promise<number> {
  const parsed = parseArgs(argv);
  switch (parsed.command) {
    case 'help':
      out(helpText());
      return 0;
    case 'version': {
      const v = versionInfo();
      out(`hermes-flux ${v.cli} (protocol ${v.protocol})`);
      return 0;
    }
    case 'init': {
      const target = parsed.positional[0] ?? '';
      const plan = planInit(target);
      for (const f of plan.files) {
        const abs = join(process.cwd(), plan.target, f.path);
        mkdirSync(dirname(abs), { recursive: true });
        writeFileSync(abs, f.contents, 'utf8');
      }
      out(`✔ scaffolded ${plan.files.length} files into ${plan.target}/`);
      return 0;
    }
    case 'dev': {
      const plan = planDev(parsed.flags);
      out(`→ ${plan.command.join(' ')}`);
      return await spawnSync(plan.command, plan.cwd);
    }
    case 'build': {
      const plan = planBuild(parsed.flags);
      out(`→ ${plan.command.join(' ')}`);
      return await spawnSync(plan.command, plan.cwd);
    }
    case 'card': {
      const sub = parsed.subcommand;
      const base = pickGatewayBase(parsed.flags);
      const first = parsed.positional[0];
      if (sub === 'validate') {
        if (!first) {
          out('card validate: missing path to Page JSON');
          return 2;
        }
        let json: unknown;
        try {
          json = JSON.parse(readFileSync(first, 'utf-8'));
        } catch (e) {
          out(`card validate: cannot read ${first}: ${(e as Error).message}`);
          return 2;
        }
        const v = validatePageSchema(json);
        out(JSON.stringify(v, null, 2));
        return v.ok ? 0 : 1;
      }
      if (sub === 'submit') {
        if (!first) {
          out('card submit: missing path to Page JSON');
          return 2;
        }
        let json: unknown;
        try {
          json = JSON.parse(readFileSync(first, 'utf-8'));
        } catch (e) {
          out(`card submit: cannot read ${first}: ${(e as Error).message}`);
          return 2;
        }
        const v = validatePageSchema(json);
        if (!v.ok) {
          out(`card submit: page failed validation`);
          out(JSON.stringify(v, null, 2));
          return 1;
        }
        const source =
          typeof parsed.flags['source'] === 'string' &&
          (parsed.flags['source'] === 'studio' || parsed.flags['source'] === 'studio-biz')
            ? (parsed.flags['source'] as 'studio' | 'studio-biz')
            : 'studio';
        const res = await submitCard(base, source, json);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      if (sub === 'status') {
        if (!first) {
          out('card status: missing submission id');
          return 2;
        }
        const res = await statusCard(base, first);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      if (sub === 'create') {
        // A very small stub — writes an empty PageSchema.
        const name = first ?? 'my-card';
        const dst = join(process.cwd(), `${name}.page.json`);
        const template = {
          version: 1,
          layout: 'grid',
          nodes: [],
        };
        writeFileSync(dst, JSON.stringify(template, null, 2), 'utf-8');
        out(`✔ wrote ${dst}`);
        return 0;
      }
      out(helpText());
      return 2;
    }
    case 'registry': {
      const sub = parsed.subcommand;
      const base = pickGatewayBase(parsed.flags);
      if (sub === 'list') {
        const res = await registryList(base);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      if (sub === 'get') {
        const name = parsed.positional[0];
        if (!name) {
          out('registry get: missing component name');
          return 2;
        }
        const versionRange =
          typeof parsed.flags['version'] === 'string' ? (parsed.flags['version'] as string) : '*';
        const res = await registryGet(base, name, versionRange);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      if (sub === 'search') {
        const q = parsed.positional[0];
        if (!q) {
          out('registry search: missing query');
          return 2;
        }
        const res = await registryList(base);
        if (!res.ok) {
          out(res.body);
          return 1;
        }
        const filtered = filterRegistryByQuery(res.body, q);
        out(JSON.stringify(filtered.items, null, 2));
        return 0;
      }
      out(helpText());
      return 2;
    }
    case 'dev-override': {
      const sub = parsed.subcommand;
      const base = pickGatewayBase(parsed.flags);
      if (sub === 'register') {
        const component = parsed.positional[0];
        const local = typeof parsed.flags['local'] === 'string' ? (parsed.flags['local'] as string) : null;
        if (!component) {
          out('dev-override register: missing component name');
          return 2;
        }
        if (!local) {
          out('dev-override register: --local <remoteEntry-url> required');
          return 2;
        }
        const opts: { version?: string; by?: string } = {};
        if (typeof parsed.flags['version'] === 'string') opts.version = parsed.flags['version'] as string;
        if (typeof parsed.flags['by'] === 'string') opts.by = parsed.flags['by'] as string;
        const res = await overrideRegister(base, component, local, opts);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      if (sub === 'list') {
        const res = await overrideList(base);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      if (sub === 'remove') {
        const id = parsed.positional[0];
        if (!id) {
          out('dev-override remove: missing id');
          return 2;
        }
        const res = await overrideRemove(base, id);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      if (sub === 'get') {
        const id = parsed.positional[0];
        if (!id) {
          out('dev-override get: missing id');
          return 2;
        }
        const res = await overrideGet(base, id);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      out(helpText());
      return 2;
    }
    case 'schema': {
      const sub = parsed.subcommand;
      const base = pickGatewayBase(parsed.flags);
      if (sub === 'save') {
        const path = parsed.positional[0];
        if (!path) { out('schema save: missing path'); return 2; }
        let json: unknown;
        try { json = JSON.parse(readFileSync(path, 'utf-8')); } catch (e) {
          out(`schema save: cannot read ${path}: ${(e as Error).message}`);
          return 2;
        }
        const label = typeof parsed.flags['label'] === 'string' ? (parsed.flags['label'] as string) : 'CLI schema';
        const rawSource = typeof parsed.flags['source'] === 'string' ? (parsed.flags['source'] as string) : 'cli';
        const source: 'studio' | 'studio-biz' | 'cli' | 'other' =
          rawSource === 'studio' || rawSource === 'studio-biz' || rawSource === 'cli' || rawSource === 'other'
            ? rawSource
            : 'cli';
        const res = await schemaSave(base, label, json, source);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      if (sub === 'list') {
        const res = await schemaList(base);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      if (sub === 'get') {
        const id = parsed.positional[0];
        if (!id) { out('schema get: missing id'); return 2; }
        const res = await schemaGet(base, id);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      if (sub === 'remove') {
        const id = parsed.positional[0];
        if (!id) { out('schema remove: missing id'); return 2; }
        const res = await schemaRemove(base, id);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      out(helpText());
      return 2;
    }
    case 'studio': {
      const sub = parsed.subcommand;
      const base = pickGatewayBase(parsed.flags);
      if (sub === 'components') {
        const res = await registryList(base);
        out(res.body);
        return res.ok ? 0 : 1;
      }
      if (sub === 'validate-template') {
        const path = parsed.positional[0];
        if (!path) { out('studio validate-template: missing path'); return 2; }
        let json: unknown;
        try { json = JSON.parse(readFileSync(path, 'utf-8')); } catch (e) {
          out(`studio validate-template: cannot read ${path}: ${(e as Error).message}`);
          return 2;
        }
        const report = await validateTemplate(base, json);
        out(JSON.stringify(report, null, 2));
        return report.ok ? 0 : 1;
      }
      if (sub === 'preview-template') {
        const path = parsed.positional[0];
        if (!path) { out('studio preview-template: missing path'); return 2; }
        let json: unknown;
        try { json = JSON.parse(readFileSync(path, 'utf-8')); } catch (e) {
          out(`studio preview-template: cannot read ${path}: ${(e as Error).message}`);
          return 2;
        }
        const host = typeof parsed.flags['host'] === 'string' ? (parsed.flags['host'] as string) : 'http://127.0.0.1:5174';
        out(previewTemplateUrl(json, host));
        return 0;
      }
      out(helpText());
      return 2;
    }
  }
}

function spawnSync(command: readonly string[], cwd: string): Promise<number> {
  return new Promise<number>((resolve) => {
    const [bin, ...args] = command;
    if (!bin) return resolve(1);
    const proc = spawn(bin, args, { cwd, stdio: 'inherit' });
    proc.on('close', (code) => resolve(code ?? 1));
    proc.on('error', () => resolve(127));
  });
}

// Detect direct invocation (not import) → run CLI.
const isMain = (() => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const argv1 = process.argv[1];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return typeof argv1 === 'string' && (import.meta as any).url?.endsWith(argv1.split('/').pop() ?? '');
  } catch {
    return false;
  }
})();

if (isMain) {
  runCli(process.argv.slice(2)).then((code) => process.exit(code));
}
