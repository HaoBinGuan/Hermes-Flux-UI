import { useEffect, useMemo, useState } from 'react';
import { CardTree, EventDispatcher, replayPage } from '@hermes-flux/sdk-runtime';
import {
  FluxUICard,
  FluxUIProvider,
  LocalComponentRegistry,
} from '@hermes-flux/sdk-react';
import { registerSalesComponents } from '@hermes-flux/components-sales';
import { registerCatalogComponents } from '@hermes-flux/components-catalog';
import { PageSchemaSchema, type PageSchema } from '@hermes-flux/protocol';

/**
 * Studio Preview surface. Opened via `?preview=<encoded PageSchema>` (or
 * `#flux-preview=<encoded>` for backward compat with the legacy about:blank
 * previews), rebuilds a live CardTree, and mounts a real FluxUIRenderer so
 * the operator sees exactly what chat-demo would render.
 *
 * This uses the exact same registry (sales + catalog) as Studio so any card
 * previewable in Studio is also previewable here.
 */
export function PreviewApp(): JSX.Element {
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<PageSchema | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Note: `searchParams.get()` already decodes percent-encoding once, so
    // we must NOT call `decodeURIComponent` on its output — that would
    // double-decode any literal `%` value in the payload (e.g. `32.6%`
    // becomes `%2532.6` -> `32.6%` on first pass, then throws URIError on
    // the second pass). For the `#flux-preview=` hash path we do a manual
    // decode since hash content is not pre-decoded.
    const url = new URL(window.location.href);
    let decoded: string | null = url.searchParams.get('preview');
    if (!decoded && window.location.hash.startsWith('#flux-preview=')) {
      const raw = window.location.hash.slice('#flux-preview='.length);
      try {
        decoded = decodeURIComponent(raw);
      } catch (e) {
        setError(`预览负载解析失败：${(e as Error).message}`);
        return;
      }
    }
    if (!decoded) {
      setError('缺少 preview 参数（?preview=<encoded PageSchema>）');
      return;
    }
    try {
      const parsed = JSON.parse(decoded);
      const validated = PageSchemaSchema.safeParse(parsed);
      if (!validated.success) {
        setError(`PageSchema 校验失败：${validated.error.issues[0]?.message ?? 'invalid'}`);
        return;
      }
      setPage(validated.data);
    } catch (e) {
      setError(`预览负载解析失败：${(e as Error).message}`);
    }
  }, []);

  const session = useMemo(() => {
    const tree = new CardTree();
    const dispatcher = new EventDispatcher(tree);
    const components = new LocalComponentRegistry();
    registerSalesComponents(components);
    registerCatalogComponents(components);
    return { tree, dispatcher, components };
  }, []);

  useEffect(() => {
    if (!page) return;
    // Reuse the SDK's replayPage helper so we get identical semantics to
    // the gateway replay pipeline (correct EVENT_KIND, seq monotonic, tree
    // cleared before hydrate).
    replayPage(session.dispatcher, page);
  }, [page, session]);

  const layoutClass =
    page?.layout === 'dashboard'
      ? 'preview-grid preview-grid-dashboard'
      : page?.layout === 'inline'
        ? 'preview-grid preview-grid-inline'
        : 'preview-grid preview-grid-default';

  return (
    <FluxUIProvider
      tree={session.tree}
      components={session.components}
      dispatcher={session.dispatcher}
    >
      <div className="preview-shell" data-testid="preview-shell">
        <header className="preview-topbar">
          <div>
            <strong>FluxUI · Preview</strong>
            <small>
              {page ? `${page.nodes.length} 张卡片 · layout=${page.layout ?? 'default'}` : '加载中…'}
            </small>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            data-testid="preview-back"
            onClick={() => window.close()}
          >
            关闭预览
          </button>
        </header>
        {error ? (
          <div className="preview-error" data-testid="preview-error">
            {error}
          </div>
        ) : (
          <main className={layoutClass} data-testid="preview-canvas">
            {(page?.nodes ?? []).map((node) => (
              <div className="preview-card" key={node.id}>
                <FluxUICard cardId={node.id} />
              </div>
            ))}
          </main>
        )}
      </div>
    </FluxUIProvider>
  );
}
