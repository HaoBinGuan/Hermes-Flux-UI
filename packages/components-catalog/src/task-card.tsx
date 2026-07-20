import type { FluxReactComponent } from '@hermes-flux/sdk-react';

export interface TaskCardProps extends Record<string, unknown> {
  title: string;
  assignee?: string;
  dueDate?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  status?: 'todo' | 'doing' | 'done' | 'blocked';
  progress?: number;
  loading?: boolean;
}

const PRIORITY_LABEL: Record<Required<TaskCardProps>['priority'], string> = {
  low: '低',
  medium: '中',
  high: '高',
  urgent: '紧急',
};
const STATUS_LABEL: Record<Required<TaskCardProps>['status'], string> = {
  todo: '待处理',
  doing: '进行中',
  done: '已完成',
  blocked: '阻塞',
};

/**
 * flow.task-card · displays a task with quick actions. Emits
 * `task.start` / `task.complete` / `task.open` for the agent to sync.
 */
export const TaskCard: FluxReactComponent<TaskCardProps> = ({ props, context }) => {
  const {
    title,
    assignee,
    dueDate,
    priority = 'medium',
    status = 'todo',
    progress,
    loading,
  } = props;
  if (loading) {
    return (
      <div className="flux-task-card flux-task-card--loading" data-testid="task-loading">
        Loading…
      </div>
    );
  }
  return (
    <div
      className="flux-task-card"
      data-testid="flux-task-card"
      data-status={status}
      data-priority={priority}
    >
      <header className="flux-task-card__head">
        <button
          type="button"
          className="flux-task-card__title"
          data-testid="task-open"
          onClick={() => context.emit('task.open', { title })}
        >
          {title}
        </button>
        <span className={`flux-task-card__priority flux-task-card__priority--${priority}`}>
          {PRIORITY_LABEL[priority]}
        </span>
      </header>
      <div className="flux-task-card__meta">
        {assignee ? (
          <span data-testid="task-assignee">
            👤 {assignee}
          </span>
        ) : null}
        {dueDate ? (
          <span data-testid="task-due">
            📅 {dueDate}
          </span>
        ) : null}
        <span className={`flux-task-card__status flux-task-card__status--${status}`}>
          {STATUS_LABEL[status]}
        </span>
      </div>
      {typeof progress === 'number' ? (
        <div className="flux-task-card__progress" data-testid="task-progress">
          <div
            className="flux-task-card__progress-bar"
            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          />
          <span>{Math.max(0, Math.min(100, progress))}%</span>
        </div>
      ) : null}
      <div className="flux-task-card__actions">
        <button
          type="button"
          className="btn btn-primary"
          data-testid="task-start"
          disabled={status !== 'todo'}
          onClick={() => context.emit('task.start', { title })}
        >
          开始
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          data-testid="task-complete"
          disabled={status === 'done'}
          onClick={() => context.emit('task.complete', { title })}
        >
          完成
        </button>
      </div>
    </div>
  );
};

TaskCard.displayName = 'TaskCard';
