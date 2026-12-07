/**
 * Diagram theme.
 *
 * Every colour the engine draws comes from a `--diagram-*` CSS variable. The
 * app sets these variables (see apps/web global.css); the values below are only
 * fallbacks, used when the app sets nothing.
 *
 * Shape colours live in CSS, not in JointJS attrs: CSS beats SVG presentation
 * attributes, and one stylesheet can theme the canvas and the exported file.
 * Base rules use `:where()` (zero specificity), so change marks and the privacy
 * view always win over them.
 */
export const DIAGRAM_TOKENS = {
  '--diagram-font': 'Inter, ui-sans-serif, system-ui, sans-serif',
  '--diagram-font-mono': 'ui-monospace, SFMono-Regular, Menlo, monospace',

  // canvas
  '--diagram-canvas-bg': '#F7F8FA',
  '--diagram-grid': '#C3CAD5',
  '--diagram-export-bg': '#FFFFFF',

  // asset cards
  '--diagram-node-bg': '#FFFFFF',
  '--diagram-node-border': '#C9D0DA',
  '--diagram-node-text': '#141A23',
  '--diagram-node-subtext': '#5B6472',
  '--diagram-node-icon': '#2F6FE4',
  '--diagram-node-icon-bg': '#EEF3FD',
  '--diagram-warning': '#D97706',

  // groups (host, zone)
  '--diagram-group-bg': 'rgb(47 111 228 / 3.5%)',
  '--diagram-group-border': '#8C97A8',
  '--diagram-group-icon': '#5B6472',

  // connectors
  '--diagram-link': '#4B5563',
  '--diagram-link-label': '#5B6472',
  '--diagram-link-label-bg': '#FFFFFF',

  // selection and edit tools
  '--diagram-selection': '#2F6FE4',
  '--diagram-on-selection': '#FFFFFF',

  // change marks
  '--diagram-added': '#15803D',
  '--diagram-added-bg': '#EEF8F0',
  '--diagram-modified': '#D97706',
  '--diagram-modified-line': '#B45309',
  '--diagram-modified-bg': '#FFF8EB',
  '--diagram-removed': '#B42318',
  '--diagram-removed-bg': '#FEF3F2',

  // privacy view
  '--diagram-privacy-none': '#9AA3AF',
  '--diagram-privacy-none-bg': '#FFFFFF',
  '--diagram-dc-personal': '#BE3A7C',
  '--diagram-dc-personal-bg': '#FDF2F7',
  '--diagram-dc-personal-text': '#9D174D',
  '--diagram-dc-financial': '#2F5FD0',
  '--diagram-dc-financial-bg': '#F3F7FE',
  '--diagram-dc-financial-text': '#1E40AF',
  '--diagram-dc-health': '#0F766E',
  '--diagram-dc-health-bg': '#EEFAF7',
  '--diagram-dc-health-text': '#115E59',
  '--diagram-dc-confidential': '#6D3FC0',
  '--diagram-dc-confidential-bg': '#F5F1FD',
  '--diagram-dc-confidential-text': '#5B21B6',
} as const;

export type DiagramToken = keyof typeof DIAGRAM_TOKENS;
/** Gives the value to write for a token: a `var()` for the live page, a plain value for export. */
export type TokenValue = (name: DiagramToken) => string;

/** For the live page: `var(--x, fallback)`, so theme changes apply at once. */
export const liveTokens: TokenValue = (name) => `var(${name}, ${DIAGRAM_TOKENS[name]})`;

/**
 * Reads the current values from the page. Used where a CSS variable can't go:
 * JointJS options (grid colour) and exported files (no page around them).
 */
export function readTokens(el: Element | null): TokenValue {
  const cs = el && typeof getComputedStyle !== 'undefined' ? getComputedStyle(el) : null;
  return (name) => cs?.getPropertyValue(name).trim() || DIAGRAM_TOKENS[name];
}

const DATA_CLASSES = ['personal', 'financial', 'health', 'confidential'] as const;

export function buildDiagramCss(t: TokenValue): string {
  const asset = '.adp-paper [data-type="adp.Asset"]';
  const group = '.adp-paper [data-type="adp.Container"]';
  const privacy = DATA_CLASSES.map(
    (dc) => `
.adp-privacy .adp-dc-${dc} [joint-selector="body"] { stroke: ${t(`--diagram-dc-${dc}`)}; stroke-width: 2; stroke-dasharray: none; fill: ${t(`--diagram-dc-${dc}-bg`)}; }
.adp-privacy .adp-dc-${dc} [joint-selector="sublabel"] { fill: ${t(`--diagram-dc-${dc}-text`)}; }`,
  ).join('');

  return `
.adp-paper text { font-family: ${t('--diagram-font')}; }
.adp-paper [joint-selector="sublabel"] { font-family: ${t('--diagram-font-mono')}; }

/* base look (zero specificity) */
:where(${asset} [joint-selector="body"]) { fill: ${t('--diagram-node-bg')}; stroke: ${t('--diagram-node-border')}; }
:where(${asset} [joint-selector="iconBg"]) { fill: ${t('--diagram-node-icon-bg')}; }
:where(${asset} [joint-selector="icon"]) { stroke: ${t('--diagram-node-icon')}; }
:where(.adp-paper [joint-selector="label"]) { fill: ${t('--diagram-node-text')}; }
:where(.adp-paper [joint-selector="sublabel"]) { fill: ${t('--diagram-node-subtext')}; }
:where(.adp-paper [joint-selector="warn"]) { fill: ${t('--diagram-warning')}; }
:where(${group} [joint-selector="body"]) { fill: ${t('--diagram-group-bg')}; stroke: ${t('--diagram-group-border')}; }
:where(${group} [joint-selector="icon"]) { stroke: ${t('--diagram-group-icon')}; }
:where(.adp-paper .joint-link [joint-selector="line"]) { stroke: ${t('--diagram-link')}; }
:where(.adp-paper [joint-selector="labelText"]) { fill: ${t('--diagram-link-label')}; }
:where(.adp-paper [joint-selector="labelBody"]) { fill: ${t('--diagram-link-label-bg')}; }

/* change marks (pending review / compare) */
.adp-mark-added [joint-selector="body"] { stroke: ${t('--diagram-added')}; stroke-width: 2; fill: ${t('--diagram-added-bg')}; }
.adp-mark-added [joint-selector="line"] { stroke: ${t('--diagram-added')}; stroke-width: 2; }
.adp-mark-modified [joint-selector="body"] { stroke: ${t('--diagram-modified')}; stroke-width: 2; stroke-dasharray: 6 4; fill: ${t('--diagram-modified-bg')}; }
.adp-mark-modified [joint-selector="line"] { stroke: ${t('--diagram-modified-line')}; stroke-width: 2; stroke-dasharray: 6 4; }
.adp-mark-removed { opacity: .55; }
.adp-mark-removed [joint-selector="body"] { stroke: ${t('--diagram-removed')}; stroke-width: 2; stroke-dasharray: 4 4; fill: ${t('--diagram-removed-bg')}; }
.adp-mark-removed [joint-selector="line"] { stroke: ${t('--diagram-removed')}; stroke-width: 2; stroke-dasharray: 4 4; }
.adp-mark-removed [joint-selector="label"] { text-decoration: line-through; }

/* privacy view: colour by data class */
.adp-privacy .joint-element [joint-selector="body"] { stroke: ${t('--diagram-privacy-none')}; stroke-dasharray: 4 3; fill: ${t('--diagram-privacy-none-bg')}; }
.adp-privacy [data-type="adp.Container"] [joint-selector="body"] { fill: transparent; }
.adp-privacy .joint-link { opacity: .45; }${privacy}

/* diagram link shapes: dashed card; locked (no access) is muted */
.adp-paper .adp-linkshape [joint-selector="body"] { stroke-dasharray: 6 3; }
.adp-paper .adp-locked { opacity: .6; }

/* unlinked shapes get a small warning dot */
.adp-paper [joint-selector="warn"] { display: none; }
.adp-paper .adp-unlinked [joint-selector="warn"] { display: inline; }
`;
}

/** Stylesheet for the live page. Exported files use `buildDiagramCss(readTokens(...))` instead. */
export const OVERLAY_CSS = buildDiagramCss(liveTokens);
