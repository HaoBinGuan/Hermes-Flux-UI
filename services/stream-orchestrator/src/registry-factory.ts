import type { ComponentManifest } from '@hermes-flux/protocol';
import { InMemoryManifestProvider, RegistryClient } from '@hermes-flux/registry';

/**
 * Bundle the built-in `sales.*` component manifests so the gateway can boot
 * without any external registry service. Downstream code depends on a
 * RegistryClient interface, so we can swap this for a real provider later
 * without touching validate.ts / emit.ts.
 */
const SALES_MANIFESTS: ComponentManifest[] = [
  {
    name: 'sales.metric-card',
    version: '1.0.3',
    remoteEntry: 'local://sales.metric-card',
    exposed: './Component',
    shared: {},
    propsSchema: undefined,
    permissions: ['runtime.query:sales.summary', 'action.emit:drilldown'],
  },
  {
    name: 'sales.order-list',
    version: '1.1.5',
    remoteEntry: 'local://sales.order-list',
    exposed: './Component',
    shared: {},
    propsSchema: undefined,
    permissions: ['runtime.query:sales.orders', 'action.emit:order.select'],
  },
  {
    name: 'sales.trend-chart',
    version: '2.1.0',
    remoteEntry: 'local://sales.trend-chart',
    exposed: './Component',
    shared: {},
    propsSchema: undefined,
    permissions: ['runtime.query:sales.trend'],
  },
];

/**
 * Non-sales catalog manifests (chart / flow / fin / crm). These match live
 * components in `@hermes-flux/components-catalog`. Manifests are inlined so
 * this file stays Node-only (no JSX/React in the orchestrator).
 */
const CATALOG_MANIFESTS: ComponentManifest[] = [
  {
    name: 'chart.pie',
    version: '1.4.2',
    remoteEntry: 'local://chart.pie',
    exposed: './Component',
    shared: {},
    permissions: ['runtime.query:analytics.share', 'action.emit:slice.select'],
  },
  {
    name: 'chart.heatmap',
    version: '0.9.1',
    remoteEntry: 'local://chart.heatmap',
    exposed: './Component',
    shared: {},
    permissions: ['runtime.query:analytics.density', 'action.emit:cell.select'],
  },
  {
    name: 'flow.approval-form',
    version: '1.2.1',
    remoteEntry: 'local://flow.approval-form',
    exposed: './Component',
    shared: {},
    permissions: [
      'runtime.query:flow.approvals',
      'action.emit:approval.approve',
      'action.emit:approval.reject',
    ],
  },
  {
    name: 'fin.expense-form',
    version: '1.0.0',
    remoteEntry: 'local://fin.expense-form',
    exposed: './Component',
    shared: {},
    permissions: ['runtime.query:fin.expense', 'action.emit:expense.submit'],
  },
  {
    name: 'flow.task-card',
    version: '1.0.2',
    remoteEntry: 'local://flow.task-card',
    exposed: './Component',
    shared: {},
    permissions: [
      'runtime.query:flow.tasks',
      'action.emit:task.start',
      'action.emit:task.complete',
      'action.emit:task.open',
    ],
  },
  {
    name: 'flow.release-card',
    version: '0.8.0',
    remoteEntry: 'local://flow.release-card',
    exposed: './Component',
    shared: {},
    permissions: [
      'runtime.query:release.status',
      'action.emit:release.promote',
      'action.emit:release.rollback',
    ],
  },
  {
    name: 'crm.customer-card',
    version: '1.0.0',
    remoteEntry: 'local://crm.customer-card',
    exposed: './Component',
    shared: {},
    permissions: [
      'runtime.query:crm.customer',
      'action.emit:customer.open',
      'action.emit:customer.contact',
    ],
  },
];

/**
 * Build a registry seeded with every locally-known component. Kept as a
 * single factory so gateway code doesn't need to know how the catalog is
 * split between sales and cross-domain manifests.
 */
export function createSalesRegistry(): RegistryClient {
  const provider = new InMemoryManifestProvider();
  provider.registerAll([...SALES_MANIFESTS, ...CATALOG_MANIFESTS]);
  return new RegistryClient({ provider });
}

export { SALES_MANIFESTS, CATALOG_MANIFESTS };
