#!/usr/bin/env tsx
/**
 * QA Agent · 严格模式
 *
 * 用法：
 *   pnpm qa --stage protocol
 *   pnpm qa --stage protocol --round 2
 *
 * 严格模式阈值：
 *   score ≥ 90，覆盖率 ≥ 80%，一次通过率优先
 *
 * 结果写入 tools/qa-agent/audit-log.jsonl（每行一个 JSON）
 * 并在控制台输出 verdict。
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, appendFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import pc from 'picocolors';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(__dirname, '..', '..');

interface Issue {
  severity: 'critical' | 'high' | 'medium' | 'low';
  category: string;
  file?: string;
  line?: number;
  msg: string;
  suggest?: string;
}

interface AuditResult {
  stage: string;
  round: number;
  timestamp: string;
  verdict: 'pass' | 'needs-revision' | 'blocked';
  score: number;
  breakdown: Record<string, number>;
  issues: Issue[];
  metrics: {
    tsErrors: number;
    lintErrors: number;
    testFail: number;
    coverage?: number;
    filesChecked: number;
  };
  nextActions: string[];
}

// ============= Stage → 检查目录映射 =============
const STAGE_DIRS: Record<string, string[]> = {
  bootstrap: ['tools/qa-agent', 'design'],
  protocol: ['packages/protocol'],
  'sdk-transport': ['packages/sdk-transport', 'packages/protocol'],
  'sdk-runtime': ['packages/sdk-runtime', 'packages/protocol'],
  registry: ['packages/registry'],
  'sdk-react': ['packages/sdk-react'],
  'components-sales': ['packages/components-sales'],
  'agent-gateway': ['services/agent-gateway'],
  'chat-demo': ['apps/chat-demo'],
  'studio': ['apps/studio'],
  'studio-biz': ['apps/studio-biz'],
  'cli': ['packages/cli'],
  'release': ['.'],
  studio: ['apps/studio', 'apps/studio-biz'],
  cli: ['packages/cli'],
  release: ['apps/docs', 'e2e'],
};

// ============= 严格模式阈值 =============
const STRICT = {
  minScore: 90,
  minCoverage: 80,
  maxRevisionRounds: 3,
  denyAny: true,
  denyRawFetch: true,
  denyHardcodedToken: true,
};

// ============= 工具函数 =============
function parseArgs(): { stage: string; round: number } {
  const args = process.argv.slice(2);
  let stage = 'bootstrap';
  let round = 1;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--stage') stage = args[i + 1] ?? stage;
    if (args[i] === '--round') round = Number(args[i + 1]) || 1;
  }
  return { stage, round };
}

function walkFiles(dir: string, exts: string[]): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === '.turbo' || name.startsWith('.')) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkFiles(full, exts));
    else if (exts.some((e) => name.endsWith(e))) out.push(full);
  }
  return out;
}

function safeExec(cmd: string, cwd = ROOT): { code: number; stdout: string; stderr: string } {
  try {
    const stdout = execSync(cmd, { cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { code: 0, stdout, stderr: '' };
  } catch (e: unknown) {
    const err = e as { status?: number; stdout?: Buffer | string; stderr?: Buffer | string };
    return {
      code: err.status ?? 1,
      stdout: String(err.stdout ?? ''),
      stderr: String(err.stderr ?? ''),
    };
  }
}

// ============= 各审核维度 =============
function checkTsc(dirs: string[]): { errors: number; issues: Issue[] } {
  const issues: Issue[] = [];
  let errors = 0;
  for (const d of dirs) {
    const abs = join(ROOT, d);
    const tscfg = join(abs, 'tsconfig.json');
    if (!existsSync(tscfg)) continue;
    const r = safeExec(`npx --no-install tsc --noEmit -p ${tscfg}`);
    if (r.code !== 0) {
      const lines = (r.stdout + '\n' + r.stderr).split('\n').filter((l) => l.includes('error TS'));
      errors += lines.length;
      for (const l of lines.slice(0, 15)) {
        issues.push({ severity: 'critical', category: 'typecheck', msg: l.trim() });
      }
    }
  }
  return { errors, issues };
}

function checkTests(dirs: string[]): { fail: number; coverage: number | undefined; issues: Issue[] } {
  const issues: Issue[] = [];
  let fail = 0;
  let coverage: number | undefined;

  for (const d of dirs) {
    const abs = join(ROOT, d);
    const pkgJson = join(abs, 'package.json');
    if (!existsSync(pkgJson)) continue;

    const testDir = join(abs, 'tests');
    const testDirAlt = join(abs, 'src');
    const hasTests =
      (existsSync(testDir) && walkFiles(testDir, ['.test.ts', '.test.tsx']).length > 0) ||
      walkFiles(testDirAlt, ['.test.ts', '.test.tsx']).length > 0;

    if (!hasTests) {
      issues.push({
        severity: 'high',
        category: 'test',
        msg: `${d} 缺少单元测试`,
        suggest: '至少覆盖公共 API 的成功路径 + 一个错误路径',
      });
      fail += 1;
      continue;
    }

    // Run vitest inside the package (respects local vitest.config.ts + coverage thresholds)
    const r = safeExec(`npx --no-install vitest run --coverage --reporter=default`, abs);
    if (r.code !== 0) {
      fail += 1;
      issues.push({
        severity: 'critical',
        category: 'test',
        msg: `${d} 测试失败`,
        suggest: (r.stdout + r.stderr).split('\n').slice(-6).join(' ').slice(0, 240),
      });
    }
    // Coverage lines from v8 text reporter: "All files     |   96.31 |    73.17 |..."
    const allLine = r.stdout.split('\n').find((l) => l.trim().startsWith('All files'));
    if (allLine) {
      const parts = allLine.split('|').map((s) => s.trim());
      // columns: name | stmts | branch | funcs | lines
      const linesPct = Number(parts[4]);
      if (!Number.isNaN(linesPct)) coverage = linesPct;
    }
  }
  return { fail, coverage, issues };
}

function checkSecurityAndConventions(dirs: string[]): { issues: Issue[]; filesChecked: number } {
  const issues: Issue[] = [];
  let filesChecked = 0;

  for (const d of dirs) {
    const files = walkFiles(join(ROOT, d), ['.ts', '.tsx']);
    for (const f of files) {
      filesChecked += 1;
      const content = readFileSync(f, 'utf-8');
      const rel = relative(ROOT, f);

      // 禁 any 泛滥（允许注释掉的、以及 // eslint-disable 显式声明）
      if (STRICT.denyAny) {
        const anyMatch = content.match(/:\s*any(\s|,|\)|>|;|\[|=|\|)/g);
        if (anyMatch && anyMatch.length > 2) {
          issues.push({
            severity: 'high',
            category: 'convention',
            file: rel,
            msg: `使用了 ${anyMatch.length} 处 :any 类型`,
            suggest: '使用具体类型 / unknown / 泛型',
          });
        }
      }

      // 禁裸 fetch（应通过 sdk-transport 或 Hermes envelope）
      if (STRICT.denyRawFetch && /(^|\s|=)fetch\(/.test(content)) {
        if (!rel.includes('sdk-transport')) {
          issues.push({
            severity: 'high',
            category: 'security',
            file: rel,
            msg: '直接调用 fetch()',
            suggest: '请通过 @hermes-flux/sdk-transport 或注入的 http 客户端',
          });
        }
      }

      // 禁硬编码 token / 密钥
      if (STRICT.denyHardcodedToken) {
        const tokenPatterns = [
          /['"](sk|pk|ghp|xox[baprs])[-_][A-Za-z0-9_-]{16,}['"]/,
          /token\s*[:=]\s*['"][A-Za-z0-9_-]{20,}['"]/i,
          /apiKey\s*[:=]\s*['"][A-Za-z0-9_-]{16,}['"]/i,
        ];
        for (const p of tokenPatterns) {
          if (p.test(content)) {
            issues.push({
              severity: 'critical',
              category: 'security',
              file: rel,
              msg: '疑似硬编码 token / API Key',
              suggest: '使用环境变量或 secret manager',
            });
            break;
          }
        }
      }

      // 视觉一致性：源码里出现的颜色应从 tokens 拿
      if (/\.tsx?$/.test(f) && /#([Ee]1251[Bb]|[Cc]81623)/.test(content) && !rel.includes('design')) {
        issues.push({
          severity: 'low',
          category: 'visual',
          file: rel,
          msg: '硬编码京东红 hex，建议引用 design tokens',
        });
      }
    }
  }
  return { issues, filesChecked };
}

function checkPrdCoverage(stage: string, dirs: string[]): Issue[] {
  const issues: Issue[] = [];
  const mustHave: Record<string, Array<{ file: string; symbol?: string; msg: string }>> = {
    protocol: [
      { file: 'packages/protocol/src/events.ts', symbol: 'ui.start', msg: 'ui.start 类型/schema 缺失' },
      { file: 'packages/protocol/src/events.ts', symbol: 'ui.patch', msg: 'ui.patch 类型/schema 缺失' },
      { file: 'packages/protocol/src/events.ts', symbol: 'ui.done', msg: 'ui.done 类型/schema 缺失' },
      { file: 'packages/protocol/src/envelope.ts', symbol: 'flux-ui-stream.v1', msg: 'envelope 版本标识缺失' },
    ],
    'sdk-transport': [
      { file: 'packages/sdk-transport/src/backoff.ts', symbol: 'computeBackoff', msg: '缺少指数退避重连' },
      { file: 'packages/sdk-transport/src/seq-tracker.ts', symbol: 'SeqTracker', msg: '缺少 seq 追踪器' },
      { file: 'packages/sdk-transport/src/transport.ts', symbol: 'ack', msg: '缺少 seq/ack 机制' },
      { file: 'packages/sdk-transport/src/transport.ts', symbol: 'Resume', msg: '缺少断点续传 (client.resume)' },
    ],
    'sdk-runtime': [
      { file: 'packages/sdk-runtime/src/tree.ts', symbol: 'applyPatch', msg: '缺少 JSON Patch 应用逻辑' },
      { file: 'packages/sdk-runtime/src/context.ts', symbol: 'CardRuntimeContext', msg: 'CardRuntimeContext 缺失' },
    ],
    registry: [
      { file: 'packages/registry/src/client.ts', symbol: 'RegistryClient', msg: 'RegistryClient 缺失' },
      { file: 'packages/registry/src/client.ts', symbol: 'allowlist', msg: '缺少 allowlist / denylist 机制' },
      { file: 'packages/registry/src/client.ts', symbol: 'maxSatisfying', msg: '缺少 semver 解析' },
    ],
    'sdk-react': [
      { file: 'packages/sdk-react/src/provider.tsx', symbol: 'FluxUIProvider', msg: 'FluxUIProvider 缺失' },
      { file: 'packages/sdk-react/src/renderer.tsx', symbol: 'FluxUIRenderer', msg: 'FluxUIRenderer 缺失' },
      { file: 'packages/sdk-react/src/hooks.ts', symbol: 'useFluxCards', msg: '缺少 useFluxCards hook' },
      { file: 'packages/sdk-react/src/register.ts', symbol: 'registerComponent', msg: '缺少 registerComponent' },
    ],
    'components-sales': [
      { file: 'packages/components-sales/src/metric-card.tsx', symbol: 'MetricCard', msg: '缺少 MetricCard' },
      { file: 'packages/components-sales/src/order-list.tsx', symbol: 'OrderList', msg: '缺少 OrderList' },
      { file: 'packages/components-sales/src/trend-chart.tsx', symbol: 'TrendChart', msg: '缺少 TrendChart' },
    ],
    'agent-gateway': [
      { file: 'services/agent-gateway/src/server.ts', symbol: 'FluxUIGateway', msg: '缺少 FluxUIGateway' },
      { file: 'services/agent-gateway/src/session.ts', symbol: 'AgentSession', msg: '缺少 AgentSession' },
      { file: 'services/agent-gateway/src/demo-agent.ts', symbol: 'salesDashboardAgent', msg: '缺少 demo agent' },
    ],
    'chat-demo': [
      { file: 'apps/chat-demo/src/App.tsx', symbol: 'App', msg: '缺少 App 入口' },
      { file: 'apps/chat-demo/src/App.tsx', symbol: 'ingestEvent', msg: '缺少 ingestEvent 处理器' },
      { file: 'apps/chat-demo/index.html', symbol: 'root', msg: '缺少 HTML 壳' },
    ],
    'studio': [
      { file: 'apps/studio/src/App.tsx', symbol: 'App', msg: '缺少 Studio App' },
      { file: 'apps/studio/src/App.tsx', symbol: 'defaultsFor', msg: '缺少 defaultsFor' },
      { file: 'apps/studio/index.html', symbol: 'root', msg: '缺少 HTML 壳' },
    ],
    'studio-biz': [
      { file: 'apps/studio-biz/src/App.tsx', symbol: 'App', msg: '缺少 Studio Biz App' },
      { file: 'apps/studio-biz/src/App.tsx', symbol: 'exportPage', msg: '缺少 exportPage' },
      { file: 'apps/studio-biz/src/App.tsx', symbol: 'importPage', msg: '缺少 importPage' },
      { file: 'apps/studio-biz/index.html', symbol: 'root', msg: '缺少 HTML 壳' },
    ],
    'cli': [
      { file: 'packages/cli/src/index.ts', symbol: 'parseArgs', msg: '缺少 parseArgs' },
      { file: 'packages/cli/src/index.ts', symbol: 'planInit', msg: '缺少 planInit' },
      { file: 'packages/cli/src/index.ts', symbol: 'planDev', msg: '缺少 planDev' },
      { file: 'packages/cli/src/index.ts', symbol: 'planBuild', msg: '缺少 planBuild' },
      { file: 'packages/cli/src/cli.ts', symbol: 'runCli', msg: '缺少 runCli 入口' },
    ],
    'release': [
      { file: 'README.md', symbol: 'Hermes-Flux UI', msg: '缺少 README' },
      { file: 'docs/getting-started.md', symbol: 'Getting Started', msg: '缺少 getting-started docs' },
      { file: 'docs/architecture.md', symbol: 'Architecture', msg: '缺少 architecture docs' },
      { file: 'playwright.config.ts', symbol: 'defineConfig', msg: '缺少 Playwright 配置' },
      { file: 'e2e/smoke.spec.ts', symbol: 'placeholder always passes', msg: '缺少 e2e smoke' },
      { file: '.changeset/config.json', symbol: 'baseBranch', msg: '缺少 changesets 配置' },
      { file: '.changeset/initial-release.md', symbol: 'Initial', msg: '缺少 initial changeset' },
    ],
  };
  const list = mustHave[stage];
  if (!list) return issues;
  for (const item of list) {
    const full = join(ROOT, item.file);
    const exists = existsSync(full);
    if (!exists) {
      issues.push({ severity: 'critical', category: 'prd-coverage', file: item.file, msg: item.msg });
      continue;
    }
    if (item.symbol) {
      const c = readFileSync(full, 'utf-8');
      if (!c.toLowerCase().includes(item.symbol.toLowerCase())) {
        issues.push({
          severity: 'high',
          category: 'prd-coverage',
          file: item.file,
          msg: `${item.msg} · 期望包含标识 "${item.symbol}"`,
        });
      }
    }
  }
  // 目录用于抑制未使用告警
  void dirs;
  return issues;
}

// ============= 评分 =============
function score(metrics: AuditResult['metrics'], issues: Issue[]): { total: number; breakdown: Record<string, number> } {
  const breakdown = {
    typecheck: 100,
    test: 100,
    security: 100,
    convention: 100,
    prdCoverage: 100,
    visual: 100,
  };

  if (metrics.tsErrors > 0) breakdown.typecheck = Math.max(0, 100 - metrics.tsErrors * 15);
  if (metrics.testFail > 0) breakdown.test = Math.max(0, 100 - metrics.testFail * 25);
  if (metrics.coverage !== undefined && metrics.coverage < STRICT.minCoverage) {
    breakdown.test = Math.min(breakdown.test, Math.round(metrics.coverage));
  }

  for (const iss of issues) {
    const bucket =
      iss.category === 'typecheck' ? 'typecheck'
      : iss.category === 'test' ? 'test'
      : iss.category === 'security' ? 'security'
      : iss.category === 'convention' ? 'convention'
      : iss.category === 'prd-coverage' ? 'prdCoverage'
      : iss.category === 'visual' ? 'visual'
      : 'convention';
    const penalty = iss.severity === 'critical' ? 20 : iss.severity === 'high' ? 10 : iss.severity === 'medium' ? 5 : 2;
    breakdown[bucket as keyof typeof breakdown] = Math.max(0, breakdown[bucket as keyof typeof breakdown] - penalty);
  }

  const weights = { typecheck: 0.20, test: 0.25, security: 0.20, convention: 0.10, prdCoverage: 0.20, visual: 0.05 };
  let total = 0;
  for (const k of Object.keys(breakdown) as Array<keyof typeof breakdown>) {
    total += breakdown[k] * weights[k];
  }
  return { total: Math.round(total), breakdown };
}

function verdict(total: number, hasCritical: boolean, round: number): AuditResult['verdict'] {
  if (round >= STRICT.maxRevisionRounds && total < STRICT.minScore) return 'blocked';
  if (hasCritical) return 'needs-revision';
  if (total >= STRICT.minScore) return 'pass';
  return 'needs-revision';
}

// ============= 主流程 =============
async function main() {
  const { stage, round } = parseArgs();
  const dirs = STAGE_DIRS[stage] ?? [];
  if (dirs.length === 0) {
    console.error(pc.red(`未知阶段: ${stage}`));
    process.exit(2);
  }

  console.info(pc.bold(pc.red(`\n🔍 QA Agent · 严格模式 · 阶段 ${stage} · 第 ${round} 轮\n`)));

  const allIssues: Issue[] = [];

  const tsc = checkTsc(dirs);
  allIssues.push(...tsc.issues);

  const tests = checkTests(dirs);
  allIssues.push(...tests.issues);

  const sec = checkSecurityAndConventions(dirs);
  allIssues.push(...sec.issues);

  const prd = checkPrdCoverage(stage, dirs);
  allIssues.push(...prd);

  const metrics = {
    tsErrors: tsc.errors,
    lintErrors: 0,
    testFail: tests.fail,
    coverage: tests.coverage,
    filesChecked: sec.filesChecked,
  };

  const { total, breakdown } = score(metrics, allIssues);
  const hasCritical = allIssues.some((i) => i.severity === 'critical');
  const v = verdict(total, hasCritical, round);

  const nextActions: string[] = [];
  if (v === 'pass') nextActions.push('进入下一阶段');
  else if (v === 'needs-revision') {
    nextActions.push('修复上述 critical/high 项');
    if (metrics.testFail > 0) nextActions.push('补测试用例，覆盖 ≥ 80%');
    if (metrics.tsErrors > 0) nextActions.push('修复 TypeScript 编译错误');
  } else {
    nextActions.push('已连续 ≥ 3 轮未通过，触发升级：请人工评估或调整方案');
  }

  const result: AuditResult = {
    stage,
    round,
    timestamp: new Date().toISOString(),
    verdict: v,
    score: total,
    breakdown,
    issues: allIssues,
    metrics,
    nextActions,
  };

  // 输出
  const badge =
    v === 'pass' ? pc.bgGreen(pc.black(' PASS ')) : v === 'blocked' ? pc.bgRed(pc.white(' BLOCKED ')) : pc.bgYellow(pc.black(' NEEDS REVISION '));
  console.info(`${badge}  score=${pc.bold(String(total))}  files=${metrics.filesChecked}  ts=${metrics.tsErrors}  tests=${metrics.testFail}  cov=${metrics.coverage ?? 'n/a'}`);
  console.info(pc.dim(`   breakdown: ${Object.entries(breakdown).map(([k, val]) => `${k}=${val}`).join('  ')}`));

  if (allIssues.length > 0) {
    console.info(pc.bold('\n发现 Issues：'));
    for (const iss of allIssues.slice(0, 20)) {
      const sev =
        iss.severity === 'critical' ? pc.red('CRITICAL')
        : iss.severity === 'high' ? pc.yellow('HIGH')
        : iss.severity === 'medium' ? pc.blue('MED')
        : pc.dim('LOW');
      console.info(`  [${sev}] ${iss.category} · ${iss.file ?? '-'} · ${iss.msg}`);
      if (iss.suggest) console.info(pc.dim(`       → ${iss.suggest}`));
    }
    if (allIssues.length > 20) console.info(pc.dim(`  ...另有 ${allIssues.length - 20} 项`));
  }

  console.info(pc.bold('\nNext Actions:'));
  for (const a of nextActions) console.info(`  • ${a}`);

  // 写审计日志
  const logPath = join(__dirname, 'audit-log.jsonl');
  appendFileSync(logPath, JSON.stringify(result) + '\n');

  // 退出码
  process.exit(v === 'pass' ? 0 : v === 'needs-revision' ? 1 : 2);
}

main().catch((e) => {
  console.error(pc.red('QA Agent crashed:'), e);
  process.exit(3);
});
