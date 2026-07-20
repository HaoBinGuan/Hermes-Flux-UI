import type { FluxReactComponent } from '@hermes-flux/sdk-react';

export interface ReleaseCardProps extends Record<string, unknown> {
  title: string;
  version: string;
  env?: 'dev' | 'staging' | 'canary' | 'prod';
  progress?: number;
  status?: 'pending' | 'in-progress' | 'success' | 'failed' | 'rolled-back';
  changelog?: string[];
  loading?: boolean;
}

const STATUS_LABEL: Record<Required<ReleaseCardProps>['status'], string> = {
  pending: '待发布',
  'in-progress': '发布中',
  success: '已发布',
  failed: '失败',
  'rolled-back': '已回滚',
};

/**
 * flow.release-card · displays a release with promote / rollback actions.
 * Emits `release.promote` / `release.rollback`.
 */
export const ReleaseCard: FluxReactComponent<ReleaseCardProps> = ({ props, context }) => {
  const {
    title,
    version,
    env = 'canary',
    progress,
    status = 'in-progress',
    changelog = [],
    loading,
  } = props;
  if (loading) {
    return (
      <div className="flux-release-card flux-release-card--loading" data-testid="release-loading">
        Loading…
      </div>
    );
  }
  return (
    <div className="flux-release-card" data-testid="flux-release-card" data-status={status} data-env={env}>
      <header className="flux-release-card__head">
        <div>
          <h4>{title}</h4>
          <div className="flux-release-card__meta">
            <span data-testid="release-version">{version}</span>
            <span data-testid="release-env">{env}</span>
          </div>
        </div>
        <span className={`flux-release-card__status flux-release-card__status--${status}`}>
          {STATUS_LABEL[status]}
        </span>
      </header>
      {typeof progress === 'number' ? (
        <div className="flux-release-card__progress" data-testid="release-progress">
          <div
            className="flux-release-card__progress-bar"
            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          />
          <span>{Math.max(0, Math.min(100, progress))}%</span>
        </div>
      ) : null}
      {changelog.length ? (
        <ul className="flux-release-card__changelog">
          {changelog.slice(0, 4).map((c, i) => (
            <li key={i} data-testid={`release-changelog-${i}`}>
              · {c}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flux-release-card__actions">
        <button
          type="button"
          className="btn btn-primary"
          data-testid="release-promote"
          disabled={status === 'success' || status === 'rolled-back'}
          onClick={() => context.emit('release.promote', { version, env })}
        >
          推进
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          data-testid="release-rollback"
          disabled={status === 'pending' || status === 'rolled-back'}
          onClick={() => context.emit('release.rollback', { version, env })}
        >
          回滚
        </button>
      </div>
    </div>
  );
};

ReleaseCard.displayName = 'ReleaseCard';
