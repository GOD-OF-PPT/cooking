import type { Application } from 'pixi.js';

export const DESIGN_WIDTH = 750;
export const DESIGN_HEIGHT = 1334;

export interface ViewportMetrics {
  cssWidth: number;
  cssHeight: number;
  scale: number;
  dpr: number;
  isPortraitPhone: boolean;
}

/**
 * Fits the canonical 750×1334 (@2x) portrait stage cleanly into any viewport:
 * - On portrait mobile screens: fills cleanly while preserving 9:16 aspect without clipping.
 * - On landscape tablets/desktops: centers the 9:16 stage on the dark walnut tabletop surround.
 */
export class ViewportScaler {
  private readonly app: Application;
  private readonly host: HTMLElement;
  private readonly listeners = new Set<(m: ViewportMetrics) => void>();
  private resizeObserver: ResizeObserver | null = null;
  private metrics: ViewportMetrics = {
    cssWidth: 375,
    cssHeight: 667,
    scale: 0.5,
    dpr: 2,
    isPortraitPhone: true,
  };

  constructor(app: Application, host: HTMLElement) {
    this.app = app;
    this.host = host;
  }

  public start(): void {
    this.update();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.update());
      this.resizeObserver.observe(this.host);
    }
    window.addEventListener('resize', this.handleWindowResize);
  }

  public destroy(): void {
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.handleWindowResize);
  }

  public getMetrics(): ViewportMetrics {
    return this.metrics;
  }

  public onResize(cb: (m: ViewportMetrics) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private readonly handleWindowResize = (): void => {
    this.update();
  };

  public update(): void {
    const availW = Math.max(240, this.host.clientWidth || window.innerWidth);
    const availH = Math.max(360, this.host.clientHeight || window.innerHeight);
    const isPortraitPhone = availH > availW && availW <= 540;

    // Leave gentle breathing frame on wide desktops; full bleed on portrait phones
    const maxW = isPortraitPhone ? availW : Math.min(availW - 24, 520);
    const maxH = isPortraitPhone ? availH : availH - 24;

    const scale = Math.min(maxW / DESIGN_WIDTH, maxH / DESIGN_HEIGHT);
    const cssWidth = Math.round(DESIGN_WIDTH * scale);
    const cssHeight = Math.round(DESIGN_HEIGHT * scale);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const canvas = this.app.canvas;
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;
    canvas.style.borderRadius = isPortraitPhone ? '0px' : '18px';

    this.metrics = { cssWidth, cssHeight, scale, dpr, isPortraitPhone };
    for (const cb of this.listeners) {
      cb(this.metrics);
    }
  }
}
