import type { FluxReactComponent } from '@hermes-flux/sdk-react';

export interface CustomerCardProps extends Record<string, unknown> {
  name: string;
  avatar?: string;
  tier?: 'silver' | 'gold' | 'platinum' | 'vip';
  lifetime?: number;
  lastOrderAt?: string;
  tags?: string[];
  region?: string;
  loading?: boolean;
}

const TIER_LABEL: Record<Required<CustomerCardProps>['tier'], string> = {
  silver: 'S',
  gold: 'G',
  platinum: 'P',
  vip: 'VIP',
};

/**
 * crm.customer-card · a rich customer summary with drill / contact actions.
 * Emits `customer.open` / `customer.contact`.
 */
export const CustomerCard: FluxReactComponent<CustomerCardProps> = ({ props, context }) => {
  const { name, avatar, tier = 'silver', lifetime, lastOrderAt, tags = [], region, loading } = props;
  if (loading) {
    return (
      <div className="flux-customer-card flux-customer-card--loading" data-testid="customer-loading">
        Loading…
      </div>
    );
  }
  const initial = name?.charAt(0) ?? '?';
  return (
    <div className="flux-customer-card" data-testid="flux-customer-card" data-tier={tier}>
      <header className="flux-customer-card__head">
        <div className="flux-customer-card__avatar" data-testid="customer-avatar" aria-hidden>
          {avatar ? <img src={avatar} alt="" /> : <span>{initial}</span>}
        </div>
        <div className="flux-customer-card__meta">
          <button
            type="button"
            className="flux-customer-card__name"
            data-testid="customer-open"
            onClick={() => context.emit('customer.open', { name })}
          >
            {name}
          </button>
          {region ? <div className="flux-customer-card__region">{region}</div> : null}
        </div>
        <span className={`flux-customer-card__tier flux-customer-card__tier--${tier}`}>
          {TIER_LABEL[tier]}
        </span>
      </header>
      <div className="flux-customer-card__stats">
        {typeof lifetime === 'number' ? (
          <div data-testid="customer-lifetime">
            <span>累计消费</span>
            <b>¥ {lifetime.toLocaleString('zh-CN')}</b>
          </div>
        ) : null}
        {lastOrderAt ? (
          <div data-testid="customer-last-order">
            <span>最近下单</span>
            <b>{lastOrderAt}</b>
          </div>
        ) : null}
      </div>
      {tags.length ? (
        <ul className="flux-customer-card__tags">
          {tags.slice(0, 6).map((t) => (
            <li key={t} data-testid={`customer-tag-${t}`}>
              {t}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flux-customer-card__actions">
        <button
          type="button"
          className="btn btn-primary"
          data-testid="customer-contact"
          onClick={() => context.emit('customer.contact', { name })}
        >
          联系
        </button>
      </div>
    </div>
  );
};

CustomerCard.displayName = 'CustomerCard';
