/**
 * §7.1 · "无新增「空壳按钮」" — static scan across the three P0 surfaces
 * (chat-demo / studio / studio-biz). A button is considered live if any of:
 *
 *   - It carries an `onClick`, `onPointerDown`, or `onMouseDown` prop.
 *   - It's a `type="submit"` button (form submission is the handler).
 *   - It's rendered `disabled` (opts out on purpose).
 *   - It carries `data-noop="1"` (documented placeholder).
 *
 * The scan reads source JSX directly so it runs offline in CI, complementing
 * the browser-level `e2e/no-dead-buttons.spec.ts` check.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';

const REPO = resolve(__dirname, '..', '..', '..');
const TARGETS = [
  resolve(REPO, 'apps', 'chat-demo', 'src'),
  resolve(REPO, 'apps', 'studio', 'src'),
  resolve(REPO, 'apps', 'studio-biz', 'src'),
  resolve(REPO, 'apps', 'flux-ui-web', 'src'),
  resolve(REPO, 'apps', 'flux-ui-admin', 'src'),
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

/**
 * Extract every `<button ...>` opening tag body from a source string, then
 * classify it. Returns any tag that looks like it lacks a handler.
 *
 * We only look at literal `<button ` tags — component-based buttons (`<Btn ` /
 * `<AsChild `) are excluded from this scan because their handlers usually live
 * inside the child component. That's an acceptable trade-off: this suite is
 * meant to catch the copy-paste placeholder buttons the plan warns about.
 */
function findDeadButtons(source: string): string[] {
  const dead: string[] = [];
  const re = /<button\b([\s\S]*?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    const attrs = m[1] ?? '';
    if (/\bonClick\s*=/.test(attrs)) continue;
    if (/\bonPointerDown\s*=/.test(attrs)) continue;
    if (/\bonMouseDown\s*=/.test(attrs)) continue;
    if (/\btype\s*=\s*(["'])submit\1/.test(attrs)) continue;
    if (/\bdisabled\b/.test(attrs)) continue;
    if (/\bdata-noop\s*=\s*(["'])1\1/.test(attrs)) continue;
    // Ignore buttons that render inside a <details>/<summary> or otherwise
    // are structural (rare). This regex keeps a short excerpt for reporting.
    dead.push(`<button${attrs}>`.replace(/\s+/g, ' ').slice(0, 140));
  }
  return dead;
}

describe('no dead buttons (static scan)', () => {
  for (const dir of TARGETS) {
    it(`${dir.split('/').slice(-3).join('/')} · every <button> has a handler / opt-out`, () => {
      const files = walk(dir);
      const violations: Array<{ file: string; snippet: string }> = [];
      for (const file of files) {
        const source = readFileSync(file, 'utf8');
        for (const snippet of findDeadButtons(source)) {
          violations.push({ file: file.replace(REPO + '/', ''), snippet });
        }
      }
      expect(violations, `dead buttons in ${dir}: ${JSON.stringify(violations, null, 2)}`).toEqual(
        [],
      );
    });
  }
});
