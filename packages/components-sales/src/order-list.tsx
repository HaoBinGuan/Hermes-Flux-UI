import type { FluxReactComponent } from '@hermes-flux/sdk-react';

export interface OrderRow {
  id: string;
  customer: string;
  amount: number;
  status: 'paid' | 'pending' | 'refunded' | 'cancelled';
  createdAt: string;
}

export interface OrderListProps extends Record<string, unknown> {
  rows: OrderRow[];
  totalCount?: number;
  loading?: boolean;
}

const STATUS_LABEL: Record<OrderRow['status'], string> = {
  paid: '已支付',
  pending: '待支付',
  refunded: '已退款',
  cancelled: '已取消',
};

export const OrderList: FluxReactComponent<OrderListProps> = ({ props, context }) => {
  const { rows, totalCount, loading } = props;

  if (loading) {
    return (
      <div className="flux-order-list flux-order-list--loading" data-testid="order-list-loading">
        Loading orders…
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="flux-order-list flux-order-list--empty" data-testid="order-list-empty">
        暂无订单
      </div>
    );
  }

  return (
    <div className="flux-order-list" data-testid="order-list">
      <div className="flux-order-list__header">
        <span>订单</span>
        <span>{typeof totalCount === 'number' ? `共 ${totalCount} 条` : `共 ${rows.length} 条`}</span>
      </div>
      <ul className="flux-order-list__body">
        {rows.map((r) => (
          <li
            key={r.id}
            className={`flux-order-row flux-order-row--${r.status}`}
            data-testid={`order-${r.id}`}
            onClick={() => context.emit('order.select', { id: r.id })}
          >
            <span className="flux-order-row__customer">{r.customer}</span>
            <span className="flux-order-row__amount">¥{r.amount.toFixed(2)}</span>
            <span className={`flux-order-row__status flux-order-row__status--${r.status}`}>
              {STATUS_LABEL[r.status]}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

OrderList.displayName = 'OrderList';
