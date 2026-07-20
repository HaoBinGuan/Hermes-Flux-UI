import { localComponents, type LocalComponentRegistry } from '@hermes-flux/sdk-react';
import type { FluxReactComponent } from '@hermes-flux/sdk-react';
import { PieChart } from './pie-chart.js';
import { Heatmap } from './heatmap.js';
import { ApprovalForm } from './approval-form.js';
import { ExpenseForm } from './expense-form.js';
import { TaskCard } from './task-card.js';
import { ReleaseCard } from './release-card.js';
import { CustomerCard } from './customer-card.js';

/**
 * Map catalog `name` → component. Kept flat so app bootstrap can call
 * `registerCatalogComponents(registry)` once at startup, mirroring how
 * @hermes-flux/components-sales works.
 */
export const CATALOG_COMPONENTS: Record<string, FluxReactComponent<Record<string, unknown>>> = {
  'chart.pie': PieChart as unknown as FluxReactComponent<Record<string, unknown>>,
  'chart.heatmap': Heatmap as unknown as FluxReactComponent<Record<string, unknown>>,
  'flow.approval-form': ApprovalForm as unknown as FluxReactComponent<Record<string, unknown>>,
  'fin.expense-form': ExpenseForm as unknown as FluxReactComponent<Record<string, unknown>>,
  'flow.task-card': TaskCard as unknown as FluxReactComponent<Record<string, unknown>>,
  'flow.release-card': ReleaseCard as unknown as FluxReactComponent<Record<string, unknown>>,
  'crm.customer-card': CustomerCard as unknown as FluxReactComponent<Record<string, unknown>>,
};

/** Register every catalog component into `target` (defaults to module-global). */
export function registerCatalogComponents(
  target: LocalComponentRegistry = localComponents,
): void {
  for (const [name, impl] of Object.entries(CATALOG_COMPONENTS)) {
    target.register(name, impl);
  }
}
