import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { dispatch, makeSession, mountSession, uiStart, type CatalogSession } from './helpers.js';

afterEach(() => cleanup());

describe('chart.pie', () => {
  let session: CatalogSession;
  beforeEach(() => {
    session = makeSession();
    mountSession(session);
  });

  it('renders title, slices and legend', () => {
    dispatch(
      session,
      uiStart('p1', 'chart.pie', {
        title: '品类占比',
        slices: [
          { label: 'A', value: 60 },
          { label: 'B', value: 40 },
        ],
      }),
    );
    const el = screen.getByTestId('flux-pie-chart');
    expect(el.textContent).toContain('品类占比');
    expect(screen.getByTestId('pie-legend-A').textContent).toContain('60');
  });

  it('renders empty state', () => {
    dispatch(session, uiStart('p1', 'chart.pie', { title: 'x', slices: [] }));
    expect(screen.getByTestId('pie-empty')).toBeTruthy();
  });

  it('renders loading state', () => {
    dispatch(session, uiStart('p1', 'chart.pie', { title: 'x', slices: [], loading: true }));
    expect(screen.getByTestId('pie-loading')).toBeTruthy();
  });

  it('slice click does not throw without transport', () => {
    dispatch(
      session,
      uiStart('p1', 'chart.pie', {
        slices: [
          { label: 'A', value: 1 },
          { label: 'B', value: 1 },
        ],
      }),
    );
    expect(() => fireEvent.click(screen.getByTestId('pie-slice-A'))).not.toThrow();
  });
});

describe('chart.heatmap', () => {
  let session: CatalogSession;
  beforeEach(() => {
    session = makeSession();
    mountSession(session);
  });

  it('renders row/col headers and cell buttons', () => {
    dispatch(
      session,
      uiStart('h1', 'chart.heatmap', {
        title: 'Heat',
        rows: ['R1'],
        cols: ['C1'],
        cells: [{ row: 'R1', col: 'C1', value: 5 }],
      }),
    );
    expect(screen.getByTestId('flux-heatmap').textContent).toContain('Heat');
    expect(screen.getByTestId('heatmap-cell-R1-C1').textContent).toContain('5');
  });

  it('renders empty state when no rows/cols', () => {
    dispatch(session, uiStart('h1', 'chart.heatmap', { rows: [], cols: [], cells: [] }));
    expect(screen.getByTestId('heatmap-empty')).toBeTruthy();
  });

  it('cell click does not throw', () => {
    dispatch(
      session,
      uiStart('h1', 'chart.heatmap', {
        rows: ['R1'],
        cols: ['C1'],
        cells: [{ row: 'R1', col: 'C1', value: 5 }],
      }),
    );
    expect(() => fireEvent.click(screen.getByTestId('heatmap-cell-R1-C1'))).not.toThrow();
  });
});
