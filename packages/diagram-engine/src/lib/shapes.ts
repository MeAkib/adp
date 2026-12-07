import { dia, elementTools, shapes, util } from '@joint/core';

/**
 * Colours are not set here: they come from CSS (see theme.ts), so the app can theme them.
 */

/**
 * Asset card: fixed size (168×60). Icon on the left, name and asset id on the right.
 * Display text is set by the engine from the asset inventory; the model keeps
 * only shapeType / assetId / docLabel as custom props.
 */
export class AssetShape extends dia.Element {
  override defaults() {
    return {
      ...super.defaults,
      type: 'adp.Asset',
      size: { width: 168, height: 60 },
      attrs: {
        body: {
          width: 'calc(w)',
          height: 'calc(h)',
          rx: 8,
          ry: 8,
          strokeWidth: 1.5,
        },
        iconBg: { x: 10, y: 'calc(h/2-16)', width: 32, height: 32, rx: 6, ry: 6 },
        icon: {
          transform: 'translate(14, 18)',
          fill: 'none',
          strokeWidth: 1.75,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
        label: {
          x: 52,
          y: 'calc(h/2-8)',
          fontSize: 13,
          fontWeight: 600,
          textVerticalAnchor: 'middle',
          textWrap: { width: 'calc(w-62)', maxLineCount: 1, ellipsis: true },
        },
        sublabel: {
          x: 52,
          y: 'calc(h/2+10)',
          fontSize: 11,
          textVerticalAnchor: 'middle',
          textWrap: { width: 'calc(w-62)', maxLineCount: 1, ellipsis: true },
        },
        warn: { cx: 'calc(w-8)', cy: 8, r: 4 },
      },
    };
  }

  override preinitialize() {
    this.markup = util.svg /* xml */ `
      <rect @selector="body"/>
      <rect @selector="iconBg"/>
      <path @selector="icon"/>
      <text @selector="label"/>
      <text @selector="sublabel"/>
      <circle @selector="warn"/>
    `;
  }
}

/** Group shape (host, zone). Other shapes can be dropped inside it. */
export class ContainerShape extends dia.Element {
  override defaults() {
    return {
      ...super.defaults,
      type: 'adp.Container',
      size: { width: 420, height: 260 },
      attrs: {
        body: {
          width: 'calc(w)',
          height: 'calc(h)',
          rx: 12,
          ry: 12,
          strokeWidth: 1.5,
          strokeDasharray: '7 5',
        },
        icon: {
          transform: 'translate(14, 12) scale(0.75)',
          fill: 'none',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
        label: {
          x: 38,
          y: 21,
          fontSize: 13,
          fontWeight: 600,
          textVerticalAnchor: 'middle',
          textWrap: { width: 'calc(w-180)', maxLineCount: 1, ellipsis: true },
        },
        sublabel: {
          x: 'calc(w-14)',
          y: 21,
          fontSize: 11,
          textAnchor: 'end',
          textVerticalAnchor: 'middle',
        },
        warn: { cx: 'calc(w-8)', cy: 8, r: 4 },
      },
    };
  }

  override preinitialize() {
    this.markup = util.svg /* xml */ `
      <rect @selector="body"/>
      <path @selector="icon"/>
      <text @selector="label"/>
      <text @selector="sublabel"/>
      <circle @selector="warn"/>
    `;
  }
}

export function createLink(id: string): dia.Link {
  return new shapes.standard.Link({
    id,
    z: 3,
    docLabel: '',
    connStyle: 'solid',
    attrs: {
      line: {
        strokeWidth: 1.5,
        targetMarker: { type: 'path', d: 'M 8 -4 0 0 8 4 z' },
      },
    },
  });
}

export function linkLabel(text: string): dia.Link.Label {
  return {
    position: 0.5,
    markup: util.svg /* xml */ `<rect @selector="labelBody"/><text @selector="labelText"/>`,
    attrs: {
      labelText: {
        text,
        fontSize: 11,
        textAnchor: 'middle',
        textVerticalAnchor: 'middle',
      },
      labelBody: {
        ref: 'labelText',
        x: 'calc(x-4)',
        y: 'calc(y-2)',
        width: 'calc(w+8)',
        height: 'calc(h+4)',
        rx: 3,
        ry: 3,
      },
    },
  };
}

/** Bottom-right handle to resize a group. JointJS+ has FreeTransform; core has Control, which is enough here. */
export class ResizeTool extends elementTools.Control {
  protected override getPosition(view: dia.ElementView) {
    const { width, height } = view.model.size();
    return { x: width, y: height };
  }

  protected override setPosition(view: dia.ElementView, coords: { x: number; y: number }) {
    const model = view.model;
    // never smaller than the children inside it
    const children = model.getEmbeddedCells().filter((c): c is dia.Element => c.isElement());
    let minW = 160;
    let minH = 100;
    const { x, y } = model.position();
    for (const c of children) {
      const bb = c.getBBox();
      minW = Math.max(minW, bb.x + bb.width - x + 16);
      minH = Math.max(minH, bb.y + bb.height - y + 16);
    }
    model.resize(Math.max(minW, Math.round(coords.x / 8) * 8), Math.max(minH, Math.round(coords.y / 8) * 8));
  }
}

export const cellNamespace = {
  ...shapes,
  adp: { Asset: AssetShape, Container: ContainerShape },
};
