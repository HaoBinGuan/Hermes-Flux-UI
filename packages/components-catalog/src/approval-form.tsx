import type { FluxReactComponent } from '@hermes-flux/sdk-react';
import { useState } from 'react';

export interface ApprovalFormField extends Record<string, unknown> {
  key: string;
  label: string;
  value: string;
}

export interface ApprovalFormProps extends Record<string, unknown> {
  title: string;
  applicant?: string;
  amount?: number | string;
  fields?: ApprovalFormField[];
  status?: 'pending' | 'approved' | 'rejected';
  allowComment?: boolean;
  loading?: boolean;
}

const STATUS_LABEL: Record<Required<ApprovalFormProps>['status'], string> = {
  pending: '待审批',
  approved: '已通过',
  rejected: '已驳回',
};

/**
 * flow.approval-form · a real approval card. Approve / reject emit
 * `approval.approve` / `approval.reject` with the current comment payload so
 * the agent can drive the downstream workflow.
 */
export const ApprovalForm: FluxReactComponent<ApprovalFormProps> = ({ props, context }) => {
  const { title, applicant, amount, fields = [], status = 'pending', allowComment = true, loading } = props;
  const [comment, setComment] = useState('');
  if (loading) {
    return (
      <div className="flux-approval-form flux-approval-form--loading" data-testid="approval-loading">
        Loading…
      </div>
    );
  }
  return (
    <div className="flux-approval-form" data-testid="flux-approval-form" data-status={status}>
      <header className="flux-approval-form__head">
        <div>
          <h4 data-testid="approval-title">{title}</h4>
          {applicant ? <div className="flux-approval-form__meta">申请人：{applicant}</div> : null}
        </div>
        <span className={`flux-approval-form__status flux-approval-form__status--${status}`}>
          {STATUS_LABEL[status]}
        </span>
      </header>
      {typeof amount !== 'undefined' ? (
        <div className="flux-approval-form__amount" data-testid="approval-amount">
          <span>金额</span>
          <b>{typeof amount === 'number' ? `¥ ${amount.toLocaleString('zh-CN')}` : amount}</b>
        </div>
      ) : null}
      {fields.length > 0 ? (
        <dl className="flux-approval-form__fields">
          {fields.map((f) => (
            <div key={f.key} className="flux-approval-form__field" data-testid={`approval-field-${f.key}`}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {allowComment ? (
        <label className="flux-approval-form__comment">
          <span>审批意见</span>
          <textarea
            data-testid="approval-comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            placeholder="可选"
          />
        </label>
      ) : null}
      <div className="flux-approval-form__actions">
        <button
          type="button"
          className="btn btn-primary"
          data-testid="approval-approve"
          disabled={status !== 'pending'}
          onClick={() => context.emit('approval.approve', { title, comment })}
        >
          通过
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          data-testid="approval-reject"
          disabled={status !== 'pending'}
          onClick={() => context.emit('approval.reject', { title, comment })}
        >
          驳回
        </button>
      </div>
    </div>
  );
};

ApprovalForm.displayName = 'ApprovalForm';
