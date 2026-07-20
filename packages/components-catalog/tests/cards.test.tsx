import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { dispatch, makeSession, mountSession, uiStart, type CatalogSession } from './helpers.js';

afterEach(() => cleanup());

describe('flow.task-card', () => {
  let session: CatalogSession;
  beforeEach(() => {
    session = makeSession();
    mountSession(session);
  });

  it('renders progress bar clamped to [0,100]', () => {
    dispatch(
      session,
      uiStart('t1', 'flow.task-card', {
        title: 'Task',
        assignee: 'x',
        priority: 'high',
        status: 'doing',
        progress: 150,
      }),
    );
    expect(screen.getByTestId('task-progress').textContent).toContain('100');
  });

  it('start/complete/open buttons do not throw', () => {
    dispatch(session, uiStart('t1', 'flow.task-card', { title: 'T', status: 'todo' }));
    expect(() => fireEvent.click(screen.getByTestId('task-start'))).not.toThrow();
    expect(() => fireEvent.click(screen.getByTestId('task-complete'))).not.toThrow();
    expect(() => fireEvent.click(screen.getByTestId('task-open'))).not.toThrow();
  });
});

describe('flow.release-card', () => {
  let session: CatalogSession;
  beforeEach(() => {
    session = makeSession();
    mountSession(session);
  });

  it('renders version, env and changelog items', () => {
    dispatch(
      session,
      uiStart('r1', 'flow.release-card', {
        title: 'Rel',
        version: 'v1',
        env: 'canary',
        progress: 25,
        status: 'in-progress',
        changelog: ['a', 'b', 'c'],
      }),
    );
    expect(screen.getByTestId('release-version').textContent).toBe('v1');
    expect(screen.getByTestId('release-env').textContent).toBe('canary');
    expect(screen.getByTestId('release-changelog-0').textContent).toContain('a');
  });

  it('promote/rollback clicks do not throw', () => {
    dispatch(
      session,
      uiStart('r1', 'flow.release-card', { title: 'R', version: 'v', env: 'canary', status: 'in-progress' }),
    );
    expect(() => fireEvent.click(screen.getByTestId('release-promote'))).not.toThrow();
    expect(() => fireEvent.click(screen.getByTestId('release-rollback'))).not.toThrow();
  });
});

describe('crm.customer-card', () => {
  let session: CatalogSession;
  beforeEach(() => {
    session = makeSession();
    mountSession(session);
  });

  it('renders name, region, lifetime, tags', () => {
    dispatch(
      session,
      uiStart('c1', 'crm.customer-card', {
        name: '王五',
        region: '华东',
        tier: 'gold',
        lifetime: 1000,
        lastOrderAt: '2026-01-01',
        tags: ['VIP'],
      }),
    );
    expect(screen.getByTestId('customer-open').textContent).toBe('王五');
    expect(screen.getByTestId('customer-lifetime').textContent).toContain('1,000');
    expect(screen.getByTestId('customer-tag-VIP')).toBeTruthy();
  });

  it('open/contact clicks do not throw', () => {
    dispatch(session, uiStart('c1', 'crm.customer-card', { name: '王五', tier: 'silver' }));
    expect(() => fireEvent.click(screen.getByTestId('customer-open'))).not.toThrow();
    expect(() => fireEvent.click(screen.getByTestId('customer-contact'))).not.toThrow();
  });
});
