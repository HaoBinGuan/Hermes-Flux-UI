// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { PreviewApp } from '../src/PreviewApp.js';

afterEach(() => {
  cleanup();
  window.location.hash = '';
  // reset search
  window.history.replaceState({}, '', '/');
});

function setPreviewQuery(payload: unknown): void {
  const encoded = encodeURIComponent(JSON.stringify(payload));
  window.history.replaceState({}, '', `/?preview=${encoded}`);
}

describe('<PreviewApp />', () => {
  it('renders a schema error when no preview payload is provided', async () => {
    window.history.replaceState({}, '', '/');
    await act(async () => { render(<PreviewApp />); });
    expect(screen.getByTestId('preview-error').textContent).toMatch(/缺少 preview 参数/);
  });

  it('renders a card when a valid PageSchema is supplied', async () => {
    setPreviewQuery({
      nodes: [
        {
          id: 'card_1',
          type: 'component',
          component: 'sales.metric-card',
          versionRange: '^1.0.0',
          props: { title: '销售额', value: '¥ 1.28M' },
        },
      ],
      layout: 'grid',
    });
    await act(async () => { render(<PreviewApp />); });
    expect(screen.getByTestId('preview-shell')).toBeTruthy();
    expect(screen.getByTestId('preview-canvas')).toBeTruthy();
    // FluxUICard renders once the tree is populated. Its exact DOM is
    // component-specific, so we assert on the card container we ourselves
    // emit around it.
    expect(document.querySelectorAll('.preview-card').length).toBe(1);
  });

  it('renders a schema-validation error for malformed payloads', async () => {
    setPreviewQuery({ nodes: [{ id: 'x' /* missing type + component */ }] });
    await act(async () => { render(<PreviewApp />); });
    const err = screen.getByTestId('preview-error');
    expect(err.textContent).toMatch(/PageSchema 校验失败/);
  });
});
