import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { dispatch, makeSession, mountSession, uiStart, type CatalogSession } from './helpers.js';

afterEach(() => cleanup());

describe('flow.approval-form', () => {
  let session: CatalogSession;
  beforeEach(() => {
    session = makeSession();
    mountSession(session);
  });

  it('renders header, amount, fields', () => {
    dispatch(
      session,
      uiStart('a1', 'flow.approval-form', {
        title: '差旅报销',
        applicant: '张三',
        amount: 100,
        status: 'pending',
        allowComment: true,
        fields: [{ key: 'trip', label: '出差事由', value: 'X' }],
      }),
    );
    expect(screen.getByTestId('approval-title').textContent).toBe('差旅报销');
    expect(screen.getByTestId('approval-amount').textContent).toContain('100');
    expect(screen.getByTestId('approval-field-trip').textContent).toContain('X');
  });

  it('approve/reject clicks do not throw', () => {
    dispatch(
      session,
      uiStart('a1', 'flow.approval-form', { title: 'T', amount: 1, status: 'pending', allowComment: false }),
    );
    expect(() => fireEvent.click(screen.getByTestId('approval-approve'))).not.toThrow();
    expect(() => fireEvent.click(screen.getByTestId('approval-reject'))).not.toThrow();
  });

  it('disables actions when status !== pending', () => {
    dispatch(
      session,
      uiStart('a1', 'flow.approval-form', { title: 'T', amount: 1, status: 'approved', allowComment: false }),
    );
    expect((screen.getByTestId('approval-approve') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('fin.expense-form', () => {
  let session: CatalogSession;
  beforeEach(() => {
    session = makeSession();
    mountSession(session);
  });

  it('renders line total', () => {
    dispatch(
      session,
      uiStart('e1', 'fin.expense-form', {
        lines: [
          { id: 'x', category: '交通', amount: 100 },
          { id: 'y', category: '住宿', amount: 200 },
        ],
      }),
    );
    expect(screen.getByTestId('expense-total').textContent).toContain('300');
  });

  it('editing a line updates total', () => {
    dispatch(
      session,
      uiStart('e1', 'fin.expense-form', {
        lines: [{ id: 'x', category: '交通', amount: 100 }],
      }),
    );
    const input = screen.getByTestId('expense-amount-x') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '500' } });
    expect(screen.getByTestId('expense-total').textContent).toContain('500');
  });

  it('submit click does not throw', () => {
    dispatch(
      session,
      uiStart('e1', 'fin.expense-form', { lines: [{ id: 'x', category: 'a', amount: 1 }] }),
    );
    expect(() => fireEvent.click(screen.getByTestId('expense-submit'))).not.toThrow();
  });

  it('renders empty state', () => {
    dispatch(session, uiStart('e1', 'fin.expense-form', { lines: [] }));
    expect(screen.getByTestId('expense-empty')).toBeTruthy();
  });
});
