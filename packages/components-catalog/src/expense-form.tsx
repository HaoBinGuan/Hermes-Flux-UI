import type { FluxReactComponent } from '@hermes-flux/sdk-react';
import { useMemo, useState } from 'react';

export interface ExpenseLine extends Record<string, unknown> {
  id: string;
  category: string;
  amount: number;
  note?: string;
}

export interface ExpenseFormProps extends Record<string, unknown> {
  title?: string;
  currency?: string;
  lines: ExpenseLine[];
  submitLabel?: string;
  loading?: boolean;
}

/**
 * fin.expense-form · a real editable expense form. Users can edit line
 * amounts inline; submit emits `expense.submit` with the tallied total.
 */
export const ExpenseForm: FluxReactComponent<ExpenseFormProps> = ({ props, context }) => {
  const { title = '差旅报销', currency = '¥', lines = [], submitLabel = '提交报销', loading } = props;
  const [draft, setDraft] = useState<ExpenseLine[]>(lines);
  const total = useMemo(() => draft.reduce((s, l) => s + (Number(l.amount) || 0), 0), [draft]);
  if (loading) {
    return (
      <div className="flux-expense-form flux-expense-form--loading" data-testid="expense-loading">
        Loading…
      </div>
    );
  }
  return (
    <div className="flux-expense-form" data-testid="flux-expense-form">
      <header className="flux-expense-form__head">
        <h4>{title}</h4>
        <div className="flux-expense-form__total" data-testid="expense-total">
          合计 {currency}
          {total.toFixed(2)}
        </div>
      </header>
      <ul className="flux-expense-form__list">
        {draft.map((line, idx) => (
          <li key={line.id} className="flux-expense-form__line" data-testid={`expense-line-${line.id}`}>
            <span className="flux-expense-form__cat">{line.category}</span>
            <input
              type="number"
              inputMode="decimal"
              className="flux-expense-form__amount"
              data-testid={`expense-amount-${line.id}`}
              value={String(line.amount)}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                setDraft((d) => d.map((l, i) => (i === idx ? { ...l, amount: v } : l)));
              }}
            />
            {line.note ? <small className="flux-expense-form__note">{line.note}</small> : null}
          </li>
        ))}
        {draft.length === 0 ? (
          <li className="flux-expense-form__empty" data-testid="expense-empty">
            暂无报销明细
          </li>
        ) : null}
      </ul>
      <div className="flux-expense-form__actions">
        <button
          type="button"
          className="btn btn-primary"
          data-testid="expense-submit"
          disabled={draft.length === 0}
          onClick={() => context.emit('expense.submit', { total, lines: draft })}
        >
          {submitLabel}
        </button>
      </div>
    </div>
  );
};

ExpenseForm.displayName = 'ExpenseForm';
