/**
 * jsdom 没有 Canvas 2D 实现；组件/渲染器测试用一个记录文本的轻量 mock context。
 * 只覆盖 renderer.ts 实际使用的 2D API；数值布局仅作冒烟，不用于像素断言（真实视觉由浏览器 QA 验证）。
 */

export interface MockGradient {
  addColorStop: (offset: number, color: string) => void;
}

export interface MockContext2D {
  canvas: unknown;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  globalAlpha: number;
  globalCompositeOperation: string;
  shadowBlur: number;
  shadowColor: string;
  font: string;
  textAlign: string;
  textBaseline: string;
  __texts: string[];
  __ops: string[];
  save: () => void;
  restore: () => void;
  translate: (x: number, y: number) => void;
  scale: (x: number, y: number) => void;
  rotate: (angle: number) => void;
  setTransform: (...args: number[]) => void;
  clearRect: (...args: number[]) => void;
  beginPath: () => void;
  closePath: () => void;
  moveTo: (x: number, y: number) => void;
  lineTo: (x: number, y: number) => void;
  arc: (...args: number[]) => void;
  ellipse: (...args: number[]) => void;
  rect: (...args: number[]) => void;
  quadraticCurveTo: (...args: number[]) => void;
  bezierCurveTo: (...args: number[]) => void;
  fill: () => void;
  stroke: () => void;
  clip: () => void;
  fillRect: (...args: number[]) => void;
  strokeRect: (...args: number[]) => void;
  fillText: (text: string, x?: number, y?: number) => void;
  strokeText: (text: string, x?: number, y?: number) => void;
  measureText: (text: string) => { width: number };
  createLinearGradient: (...args: number[]) => MockGradient;
  createRadialGradient: (...args: number[]) => MockGradient;
  drawImage: (...args: unknown[]) => void;
  setLineDash: (segments: number[]) => void;
}

function parseFontSize(font: string): number {
  const match = /(\d+(?:\.\d+)?)px/u.exec(font);
  return match && match[1] ? Number(match[1]) : 16;
}

export function createMockContext(): MockContext2D {
  const state = {
    texts: [] as string[],
    ops: [] as string[],
    props: {
      fillStyle: '#000000',
      strokeStyle: '#000000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      shadowBlur: 0,
      shadowColor: 'transparent',
      font: '16px sans-serif',
      textAlign: 'start',
      textBaseline: 'alphabetic',
    },
  };
  const noop = (): void => undefined;
  const gradient = (): MockGradient => ({ addColorStop: noop });
  const ctx: MockContext2D = {
    canvas: null,
    get fillStyle() { return state.props.fillStyle; },
    set fillStyle(value: string) { state.props.fillStyle = value; },
    get strokeStyle() { return state.props.strokeStyle; },
    set strokeStyle(value: string) { state.props.strokeStyle = value; },
    get lineWidth() { return state.props.lineWidth; },
    set lineWidth(value: number) { state.props.lineWidth = value; },
    get lineCap() { return state.props.lineCap; },
    set lineCap(value: string) { state.props.lineCap = value; },
    get lineJoin() { return state.props.lineJoin; },
    set lineJoin(value: string) { state.props.lineJoin = value; },
    get globalAlpha() { return state.props.globalAlpha; },
    set globalAlpha(value: number) { state.props.globalAlpha = value; },
    get globalCompositeOperation() { return state.props.globalCompositeOperation; },
    set globalCompositeOperation(value: string) { state.props.globalCompositeOperation = value; },
    get shadowBlur() { return state.props.shadowBlur; },
    set shadowBlur(value: number) { state.props.shadowBlur = value; },
    get shadowColor() { return state.props.shadowColor; },
    set shadowColor(value: string) { state.props.shadowColor = value; },
    get font() { return state.props.font; },
    set font(value: string) { state.props.font = value; },
    get textAlign() { return state.props.textAlign; },
    set textAlign(value: string) { state.props.textAlign = value; },
    get textBaseline() { return state.props.textBaseline; },
    set textBaseline(value: string) { state.props.textBaseline = value; },
    get __texts() { return state.texts; },
    get __ops() { return state.ops; },
    save: () => { state.ops.push('save'); },
    restore: () => { state.ops.push('restore'); },
    translate: noop,
    scale: noop,
    rotate: noop,
    setTransform: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: (text: string) => {
      state.texts.push(String(text));
    },
    strokeText: (text: string) => {
      state.texts.push(String(text));
    },
    measureText: (text: string) => {
      const size = parseFontSize(state.props.font);
      // 粗略估算：CJK 约 1×字号，ASCII 约 0.55×字号；只用于冒烟与布局不再溢出。
      let width = 0;
      for (const ch of Array.from(String(text))) {
        width += ch.charCodeAt(0) > 0x2e80 ? size : size * 0.55;
      }
      return { width };
    },
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    drawImage: noop,
    setLineDash: noop,
  };
  return ctx;
}

export interface CanvasMockHandle {
  restore: () => void;
  getContextFor: (canvas: HTMLCanvasElement) => MockContext2D;
}

interface CanvasWithMock extends HTMLCanvasElement {
  __mockContext?: MockContext2D;
}

/** 安装 HTMLCanvasElement.prototype.getContext mock；每个 canvas 复用同一个 context 便于检查文本记录。 */
export function installCanvasMock(): CanvasMockHandle {
  const original = HTMLCanvasElement.prototype.getContext;
  const contexts = new WeakMap<HTMLCanvasElement, MockContext2D>();
  HTMLCanvasElement.prototype.getContext = function getContextMock(
    this: HTMLCanvasElement,
    contextId: string,
  ): unknown {
    if (contextId !== '2d') return null;
    const canvas = this as CanvasWithMock;
    let ctx = contexts.get(canvas);
    if (!ctx) {
      ctx = createMockContext();
      (ctx as { canvas: unknown }).canvas = canvas;
      canvas.__mockContext = ctx;
      contexts.set(canvas, ctx);
    }
    return ctx;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;

  return {
    restore: () => {
      HTMLCanvasElement.prototype.getContext = original;
    },
    getContextFor: (canvas: HTMLCanvasElement) => {
      const existing = contexts.get(canvas);
      if (existing) return existing;
      const fresh = (canvas.getContext('2d') as unknown as MockContext2D) ?? createMockContext();
      return fresh;
    },
  };
}

/** 供渲染器测试直接传入：把 MockContext2D 当作 CanvasRenderingContext2D 使用。 */
export function asCanvasContext(mock: MockContext2D): CanvasRenderingContext2D {
  return mock as unknown as CanvasRenderingContext2D;
}
