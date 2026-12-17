/**
 * jsdom 没有 Canvas 2D 实现；组件/渲染器测试用一个记录文本与绘制操作的轻量 mock context。
 * 覆盖机制原语与渲染器实际使用的 2D API；数值布局仅作冒烟，不用于像素断言（真实视觉由浏览器 QA 验证）。
 */

export interface MockGradient {
  addColorStop: (offset: number, color: string) => void;
}

export interface MockTextRecord {
  text: string;
  /** 经 save/translate/scale/rotate/setTransform/restore 当前变换后的逻辑坐标（锚点）。 */
  x: number;
  y: number;
  /** ctx.measureText(text).width（按当前 font）。 */
  width: number;
  /** 解析自 ctx.font 的字号。 */
  fontSize: number;
  font: string;
  align: CanvasTextAlign;
  baseline: CanvasTextBaseline;
  /** 绘制时 globalAlpha。 */
  alpha: number;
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
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  /** 旧语义：每次 fillText/strokeText 的文本（仅文本）。 */
  __texts: string[];
  /** 旧语义：仅有 save/restore 记录。 */
  __ops: string[];
  /** 新语义：每次文本绘制的完整记录（变换后的锚点/宽度/字号/对齐/alpha）。 */
  __textRecords: MockTextRecord[];
  /** 新语义：每次绘制/路径/图片操作一条，含经当前变换后的坐标，数值保留 2 位小数。 */
  __nonTextOps: string[];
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
  arc: (
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise?: boolean,
  ) => void;
  ellipse: (
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation?: number,
    startAngle?: number,
    endAngle?: number,
    counterclockwise?: boolean,
  ) => void;
  rect: (...args: number[]) => void;
  quadraticCurveTo: (cpx: number, cpy: number, x: number, y: number) => void;
  bezierCurveTo: (
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number,
  ) => void;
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

type Matrix = [number, number, number, number, number, number];

interface MockStateProps {
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  globalAlpha: number;
  globalCompositeOperation: string;
  shadowBlur: number;
  shadowColor: string;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
}

interface MockSnapshot {
  transform: Matrix;
  props: MockStateProps;
  lineDash: number[];
}

function parseFontSize(font: string): number {
  const match = /(\d+(?:\.\d+)?)px/u.exec(font);
  return match && match[1] ? Number(match[1]) : 16;
}

function identityMatrix(): Matrix {
  return [1, 0, 0, 1, 0, 0];
}

/** 矩阵乘法：先应用 n，再应用 m（与 Canvas 2D 变换复合顺序一致）。 */
function multiplyMatrix(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function transformPoint(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function fmt(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const rounded = Math.round(safe * 100) / 100;
  return (Object.is(rounded, -0) ? 0 : rounded).toFixed(2);
}

function pointText(m: Matrix, x: number, y: number): string {
  const [px, py] = transformPoint(m, x, y);
  return `${fmt(px)},${fmt(py)}`;
}

function paintText(paint: unknown): string {
  return typeof paint === 'string' ? paint : 'gradient';
}

export function createMockContext(): MockContext2D {
  const state = {
    texts: [] as string[],
    ops: [] as string[],
    textRecords: [] as MockTextRecord[],
    nonTextOps: [] as string[],
    transform: identityMatrix(),
    lineDash: [] as number[],
    stack: [] as MockSnapshot[],
    pathStart: null as string | null,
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
    } as MockStateProps,
  };
  const noop = (): void => undefined;
  const gradient = (): MockGradient => ({ addColorStop: noop });

  function recordNonText(op: string): void {
    state.nonTextOps.push(op);
  }

  function recordPathPoint(x: number, y: number): string {
    const point = pointText(state.transform, x, y);
    if (state.pathStart === null) state.pathStart = point;
    return point;
  }

  function recordRect(kind: string, args: number[]): void {
    const x = args[0] ?? 0;
    const y = args[1] ?? 0;
    const w = args[2] ?? 0;
    const h = args[3] ?? 0;
    const [x0, y0] = transformPoint(state.transform, x, y);
    const [x1, y1] = transformPoint(state.transform, x + w, y + h);
    recordNonText(`${kind}:${fmt(x0)},${fmt(y0)},${fmt(x1)},${fmt(y1)}`);
  }

  function recordText(text: string, x: number | undefined, y: number | undefined): void {
    const drawX = x ?? 0;
    const drawY = y ?? 0;
    const [tx, ty] = transformPoint(state.transform, drawX, drawY);
    const font = state.props.font;
    let width = 0;
    for (const ch of Array.from(String(text))) {
      width += ch.charCodeAt(0) > 0x2e80 ? parseFontSize(font) : parseFontSize(font) * 0.55;
    }
    state.texts.push(String(text));
    state.textRecords.push({
      text: String(text),
      x: tx,
      y: ty,
      width,
      fontSize: parseFontSize(font),
      font,
      align: state.props.textAlign,
      baseline: state.props.textBaseline,
      alpha: state.props.globalAlpha,
    });
  }

  const ctx: MockContext2D = {
    canvas: null,
    get fillStyle() { return state.props.fillStyle as string; },
    set fillStyle(value: string) { state.props.fillStyle = value; },
    get strokeStyle() { return state.props.strokeStyle as string; },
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
    set textAlign(value: CanvasTextAlign) { state.props.textAlign = value; },
    get textBaseline() { return state.props.textBaseline; },
    set textBaseline(value: CanvasTextBaseline) { state.props.textBaseline = value; },
    get __texts() { return state.texts; },
    get __ops() { return state.ops; },
    get __textRecords() { return state.textRecords; },
    get __nonTextOps() { return state.nonTextOps; },
    save: () => {
      state.stack.push({
        transform: [...state.transform] as Matrix,
        props: { ...state.props },
        lineDash: [...state.lineDash],
      });
      state.ops.push('save');
    },
    restore: () => {
      const snapshot = state.stack.pop();
      if (snapshot) {
        state.transform = snapshot.transform;
        state.props = snapshot.props;
        state.lineDash = snapshot.lineDash;
      }
      state.ops.push('restore');
    },
    translate: (x: number, y: number) => {
      state.transform = multiplyMatrix(state.transform, [1, 0, 0, 1, x, y]);
    },
    scale: (x: number, y: number) => {
      state.transform = multiplyMatrix(state.transform, [x, 0, 0, y, 0, 0]);
    },
    rotate: (angle: number) => {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      state.transform = multiplyMatrix(state.transform, [cos, sin, -sin, cos, 0, 0]);
    },
    setTransform: (...args: number[]) => {
      if (args.length >= 6) {
        state.transform = [
          args[0] ?? 1,
          args[1] ?? 0,
          args[2] ?? 0,
          args[3] ?? 1,
          args[4] ?? 0,
          args[5] ?? 0,
        ];
      } else {
        state.transform = identityMatrix();
      }
    },
    clearRect: noop,
    beginPath: () => {
      state.pathStart = null;
    },
    closePath: noop,
    moveTo: (x: number, y: number) => {
      recordNonText(`moveTo:${recordPathPoint(x, y)}`);
    },
    lineTo: (x: number, y: number) => {
      recordNonText(`lineTo:${recordPathPoint(x, y)}`);
    },
    arc: (x, y, radius, startAngle, endAngle, counterclockwise) => {
      const [cx, cy] = transformPoint(state.transform, x, y);
      const point = `${fmt(cx)},${fmt(cy)}`;
      if (state.pathStart === null) state.pathStart = point;
      const ccw = counterclockwise ? ',ccw' : '';
      recordNonText(`arc:${point},${fmt(radius)},${fmt(startAngle)},${fmt(endAngle)}${ccw}`);
    },
    ellipse: (x, y, radiusX, radiusY, rotation, startAngle, endAngle, counterclockwise) => {
      const [cx, cy] = transformPoint(state.transform, x, y);
      const point = `${fmt(cx)},${fmt(cy)}`;
      if (state.pathStart === null) state.pathStart = point;
      const ccw = counterclockwise ? ',ccw' : '';
      recordNonText(
        `ellipse:${point},${fmt(radiusX)},${fmt(radiusY)},${fmt(rotation ?? 0)},${fmt(startAngle ?? 0)},${fmt(endAngle ?? Math.PI * 2)}${ccw}`,
      );
    },
    rect: (...args: number[]) => {
      recordRect('rect', args);
      const x = args[0] ?? 0;
      const y = args[1] ?? 0;
      if (state.pathStart === null) state.pathStart = pointText(state.transform, x, y);
    },
    quadraticCurveTo: (cpx, cpy, x, y) => {
      const [tx, ty] = transformPoint(state.transform, cpx, cpy);
      const end = recordPathPoint(x, y);
      recordNonText(`quadraticCurveTo:${fmt(tx)},${fmt(ty)},${end}`);
    },
    bezierCurveTo: (cp1x, cp1y, cp2x, cp2y, x, y) => {
      const [t1x, t1y] = transformPoint(state.transform, cp1x, cp1y);
      const [t2x, t2y] = transformPoint(state.transform, cp2x, cp2y);
      const end = recordPathPoint(x, y);
      recordNonText(`bezierCurveTo:${fmt(t1x)},${fmt(t1y)},${fmt(t2x)},${fmt(t2y)},${end}`);
    },
    fill: () => {
      recordNonText(`fill:${paintText(state.props.fillStyle)}`);
    },
    stroke: () => {
      recordNonText(`stroke:${paintText(state.props.strokeStyle)}:${fmt(state.props.lineWidth)}`);
    },
    clip: () => {
      recordNonText(`clip:${state.pathStart ?? '-'}`);
    },
    fillRect: (...args: number[]) => {
      recordRect('fillRect', args);
      state.pathStart = null;
    },
    strokeRect: (...args: number[]) => {
      recordRect('strokeRect', args);
    },
    fillText: (text: string, x?: number, y?: number) => {
      recordText(text, x, y);
    },
    strokeText: (text: string, x?: number, y?: number) => {
      recordText(text, x, y);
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
    drawImage: (...args: unknown[]) => {
      const rest = args.slice(1);
      let x = 0;
      let y = 0;
      let w = 0;
      let h = 0;
      if (rest.length >= 7) {
        x = Number(rest[5]) || 0;
        y = Number(rest[6]) || 0;
        w = Number(rest[7]) || 0;
        h = Number(rest[8]) || 0;
      } else if (rest.length >= 2) {
        x = Number(rest[0]) || 0;
        y = Number(rest[1]) || 0;
        w = Number(rest[2]) || 0;
        h = Number(rest[3]) || 0;
      }
      const [tx, ty] = transformPoint(state.transform, x, y);
      recordNonText(`drawImage:${fmt(tx)},${fmt(ty)},${fmt(w)},${fmt(h)}`);
    },
    setLineDash: (segments: number[]) => {
      state.lineDash = [...segments];
      recordNonText(`setLineDash:${state.lineDash.map(fmt).join(',')}`);
    },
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
