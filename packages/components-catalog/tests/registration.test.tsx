import { describe, expect, it, afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { LocalComponentRegistry } from '@hermes-flux/sdk-react';
import {
  registerCatalogComponents,
  CATALOG_COMPONENTS,
  CATALOG_COMPONENT_MANIFESTS,
} from '../src/index.js';

afterEach(() => cleanup());

describe('registerCatalogComponents', () => {
  it('registers all catalog components into an empty registry', () => {
    const target = new LocalComponentRegistry();
    registerCatalogComponents(target);
    for (const name of Object.keys(CATALOG_COMPONENTS)) {
      expect(target.has(name)).toBe(true);
    }
    expect(target.size()).toBe(7);
  });

  it('impl set matches manifest set exactly', () => {
    const manifestNames = new Set(CATALOG_COMPONENT_MANIFESTS.map((m) => m.name));
    const implNames = new Set(Object.keys(CATALOG_COMPONENTS));
    expect(manifestNames).toEqual(implNames);
  });

  it('manifest names cover every catalog domain we announce', () => {
    const expected = new Set([
      'chart.pie',
      'chart.heatmap',
      'flow.approval-form',
      'fin.expense-form',
      'flow.task-card',
      'flow.release-card',
      'crm.customer-card',
    ]);
    expect(new Set(Object.keys(CATALOG_COMPONENTS))).toEqual(expected);
  });
});
