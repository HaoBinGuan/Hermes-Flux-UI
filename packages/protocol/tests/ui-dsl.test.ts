import { describe, it, expect } from 'vitest';
import {
  FLUX_UI_TOOLS,
  FLUX_UI_TOOL_RENDER,
  FLUX_UI_TOOL_EMIT,
  JSON_SCHEMAS,
  PageSchemaSchema,
  UINodeSchema,
  safeParsePageSchema,
  safeParseUINode,
  parseUINode,
  parsePageSchema,
} from '../src/ui-dsl.js';

describe('UINodeSchema', () => {
  it('parses a well-formed node with defaults', () => {
    const node = UINodeSchema.parse({
      id: 'c1',
      component: 'sales.metric-card',
      versionRange: '^1.0.0',
      props: { title: 'A' },
    });
    expect(node.type).toBe('component');
    expect(node.actions).toEqual([]);
  });

  it('rejects nodes without an id', () => {
    const r = safeParseUINode({ component: 'sales.metric-card' });
    expect(r.ok).toBe(false);
  });

  it('rejects nodes without a component', () => {
    const r = safeParseUINode({ id: 'c1' });
    expect(r.ok).toBe(false);
  });

  it('supplies a default versionRange', () => {
    const node = parseUINode({ id: 'c1', component: 'sales.metric-card' });
    expect(node.versionRange).toBe('^1.0.0');
  });

  it('rejects unknown action type', () => {
    const r = safeParseUINode({
      id: 'c1',
      component: 'x.y',
      actions: [{ id: 'a', type: 'weird', label: 'go' }],
    });
    expect(r.ok).toBe(false);
  });
});

describe('PageSchemaSchema', () => {
  it('accepts a plain nodes array', () => {
    const page = PageSchemaSchema.parse({ nodes: [{ id: 'c1', component: 'x.y' }] });
    expect(page.version).toBe(1);
    expect(page.layout).toBe('inline');
  });

  it('rejects an invalid layout enum value', () => {
    // nodes may be empty at schema level; layout is enum-validated
    const r = safeParsePageSchema({ nodes: [], layout: 'weird' });
    expect(r.ok).toBe(false);
  });

  it('parsePageSchema throws on bad input', () => {
    expect(() => parsePageSchema({ nodes: 'bad' })).toThrow();
  });
});

describe('FLUX_UI_TOOLS', () => {
  it('has render + emit tools', () => {
    expect(FLUX_UI_TOOLS).toHaveLength(2);
    expect(FLUX_UI_TOOL_RENDER.function.name).toBe('flux_ui.render');
    expect(FLUX_UI_TOOL_EMIT.function.name).toBe('flux_ui.emit');
  });

  it('render tool parameters expose nodes array', () => {
    const params = FLUX_UI_TOOL_RENDER.function.parameters as { properties: { nodes: { type: string } } };
    expect(params.properties.nodes.type).toBe('array');
  });
});

describe('JSON_SCHEMAS', () => {
  it('snapshot: UINode schema mirrors Zod shape', () => {
    expect(JSON_SCHEMAS.UINode).toMatchInlineSnapshot(`
      {
        "additionalProperties": false,
        "properties": {
          "actions": {
            "default": [],
            "items": {
              "additionalProperties": false,
              "properties": {
                "id": {
                  "minLength": 1,
                  "type": "string",
                },
                "label": {
                  "minLength": 1,
                  "type": "string",
                },
                "payload": {
                  "additionalProperties": true,
                  "type": "object",
                },
                "type": {
                  "enum": [
                    "agent.event",
                    "tool.request",
                    "link",
                  ],
                  "type": "string",
                },
              },
              "required": [
                "id",
                "type",
                "label",
              ],
              "type": "object",
            },
            "type": "array",
          },
          "component": {
            "description": "Registered component name (namespace.name). No remoteEntry URLs; the server resolves the actual bundle.",
            "minLength": 1,
            "type": "string",
          },
          "id": {
            "maxLength": 128,
            "minLength": 1,
            "type": "string",
          },
          "layout": {
            "additionalProperties": false,
            "properties": {
              "h": {
                "minimum": 1,
                "type": "integer",
              },
              "order": {
                "minimum": 0,
                "type": "integer",
              },
              "resizable": {
                "type": "boolean",
              },
              "section": {
                "minLength": 1,
                "type": "string",
              },
              "w": {
                "minimum": 1,
                "type": "integer",
              },
              "x": {
                "minimum": 0,
                "type": "integer",
              },
              "y": {
                "minimum": 0,
                "type": "integer",
              },
            },
            "type": "object",
          },
          "props": {
            "additionalProperties": true,
            "type": "object",
          },
          "type": {
            "default": "component",
            "enum": [
              "component",
            ],
            "type": "string",
          },
          "versionRange": {
            "default": "^1.0.0",
            "description": "Semver range; server picks the highest matching version.",
            "minLength": 1,
            "type": "string",
          },
        },
        "required": [
          "id",
          "component",
        ],
        "type": "object",
      }
    `);
  });
});
