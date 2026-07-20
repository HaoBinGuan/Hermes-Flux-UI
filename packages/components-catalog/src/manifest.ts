import type { ComponentManifest } from '@hermes-flux/protocol';

/**
 * Cross-domain component catalog (non-sales). These manifests are what the
 * gateway's Registry resolves so Studio can add real cards for chart /
 * approval / release / crm domains — no more "组件未注册" toast.
 */
export const CATALOG_COMPONENT_MANIFESTS: ComponentManifest[] = [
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

/** Names in the order they render in Studio's catalog. */
export const CATALOG_COMPONENT_NAMES = CATALOG_COMPONENT_MANIFESTS.map((m) => m.name);
