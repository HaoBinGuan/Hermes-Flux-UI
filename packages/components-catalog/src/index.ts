/**
 * @hermes-flux/components-catalog · Cross-domain live components.
 *
 * These are the "real" implementations behind the non-sales entries in
 * Studio's catalog (chart / flow / fin / crm). Every card wires
 * `context.emit()` so the agent can react to user interaction.
 */
export * from './pie-chart.js';
export * from './heatmap.js';
export * from './approval-form.js';
export * from './expense-form.js';
export * from './task-card.js';
export * from './release-card.js';
export * from './customer-card.js';
export * from './manifest.js';
export * from './register-all.js';
