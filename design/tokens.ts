/**
 * Hermes-Flux UI · Design Tokens (single source of truth)
 * Consumed by: apps/studio, apps/studio-biz, apps/chat-demo, apps/docs, components
 * Any hex color hardcoded in source will be flagged by QA Agent.
 */
export const tokens = {
  color: {
    jdRed: '#E1251B',
    jdRedDeep: '#C81623',
    jdRedHover: '#F13C33',
    jdRedSoft: '#FFE9E7',
    jdRedGhost: '#FFF5F4',
    jdOrange: '#FF6A00',
    ink1: '#1F1F1F',
    ink2: '#4A4A4A',
    ink3: '#767676',
    ink4: '#A0A0A0',
    bg1: '#FFFFFF',
    bg2: '#F7F8FA',
    bg3: '#F0F2F5',
    line: '#EAEAEA',
    line2: '#D0D0D0',
    ok: '#22A06B',
    warn: '#F7A825',
    err: '#E1251B',
  },
  radius: { sm: 4, md: 8, lg: 12, xl: 16, pill: 999 },
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
  shadow: {
    sm: '0 1px 3px rgba(0,0,0,0.06)',
    md: '0 4px 12px rgba(0,0,0,0.08)',
    lg: '0 8px 24px rgba(0,0,0,0.10)',
    redGlow: '0 6px 18px rgba(225,37,27,0.30)',
  },
  font: {
    family:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
    mono: "'SF Mono', 'Monaco', 'Menlo', 'JetBrains Mono', Consolas, monospace",
    sizeXs: 11,
    sizeSm: 12,
    sizeMd: 14,
    sizeLg: 16,
    sizeXl: 20,
    sizeXxl: 26,
  },
  motion: {
    fast: '120ms cubic-bezier(0.4, 0, 0.2, 1)',
    normal: '200ms cubic-bezier(0.4, 0, 0.2, 1)',
    slow: '320ms cubic-bezier(0.4, 0, 0.2, 1)',
  },
} as const;

export type DesignTokens = typeof tokens;
