import { describe, expect, it } from 'vitest';
import {
  CANVAS_H,
  CANVAS_TEXT_MAX_CODEPOINTS,
  CANVAS_W,
  COLORS,
  FONT_STACK,
  STAGE,
  arc,
  arcControlPoint,
  arcPointAt,
  block,
  cacheGrid,
  clamp,
  clamp01,
  codeLabel,
  drawLabel,
  easeInOutCubic,
  easeOutCubic,
  fadeIn,
  flowArrow,
  histogram,
  layerStack,
  lerp,
  matrixGrid,
  mixHex,
  nodeGraph,
  panel,
  pointOnPolyline,
  progress01,
  pulse,
  pulse01,
  residualLane,
  ring,
  tokenChip,
  toneColor,
  vectorBar,
  vectorStack,
  windowEnvelope,
  withAlpha,
  type LabelRect,
} from '../../src/features/animation-series/mechanism/kit';
import { asCanvasContext, createMockContext, type MockContext2D } from '../helpers/canvasMock';
import { nonTextOpSummary, textPolicyViolations } from '../helpers/mechanismProbe';

/**
 * 每个原语的通用契约：纯函数（同输入两次调用记录深相等）、不抛错、save/restore 平衡、
 * 不改写调用者的 ctx 状态。返回第一次调用的 mock context。
 */
function primeContext(ctx: MockContext2D): void {
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = '#112233';
  ctx.strokeStyle = '#445566';
  ctx.lineWidth = 3;
  ctx.font = '600 20px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
}

function expectCleanCall(fn: (ctx: CanvasRenderingContext2D) => void): MockContext2D {
  const first = createMockContext();
  primeContext(first);
  fn(asCanvasContext(first));
  expect(first.globalAlpha).toBe(0.9);
  expect(first.fillStyle).toBe('#112233');
  expect(first.strokeStyle).toBe('#445566');
  expect(first.lineWidth).toBe(3);
  expect(first.font).toBe('600 20px monospace');
  expect(first.textAlign).toBe('left');
  expect(first.textBaseline).toBe('middle');
  expect(first.shadowBlur).toBe(0);
  expect(first.shadowColor).toBe('transparent');
  const saves = first.__ops.filter((op) => op === 'save').length;
  const restores = first.__ops.filter((op) => op === 'restore').length;
  expect(saves).toBe(restores);

  const second = createMockContext();
  primeContext(second);
  fn(asCanvasContext(second));
  expect(second.__textRecords).toEqual(first.__textRecords);
  expect(second.__nonTextOps).toEqual(first.__nonTextOps);
  expect(second.__ops).toEqual(first.__ops);
  return first;
}

describe('canvasMock：变换栈、文本记录与非文本操作', () => {
  it('保留旧语义 __texts/__ops，并记录变换后的文本锚点/字号/宽度/对齐/alpha', () => {
    const ctx = createMockContext();
    ctx.save();
    ctx.translate(10, 20);
    ctx.scale(2, 2);
    ctx.font = '700 20px mono';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = 0.5;
    ctx.fillText('AB', 5, 6);
    ctx.restore();
    expect(ctx.__texts).toEqual(['AB']);
    expect(ctx.__ops).toEqual(['save', 'restore']);
    expect(ctx.__textRecords).toHaveLength(1);
    expect(ctx.__textRecords[0]).toMatchObject({
      text: 'AB',
      x: 20,
      y: 32,
      width: 22,
      fontSize: 20,
      font: '700 20px mono',
      align: 'center',
      baseline: 'middle',
      alpha: 0.5,
    });
    // restore 后状态与变换复位。
    ctx.fillText('C', 1, 1);
    expect(ctx.__textRecords[1]).toMatchObject({ x: 1, y: 1, align: 'start', alpha: 1 });
  });

  it('setTransform/rotate 参与坐标变换；save/restore 恢复 fill/font/lineDash 等状态', () => {
    const ctx = createMockContext();
    ctx.setTransform(2, 0, 0, 2, 100, 50);
    ctx.fillText('x', 10, 10);
    expect(ctx.__textRecords[0]).toMatchObject({ x: 120, y: 70 });
    ctx.beginPath();
    ctx.arc(10, 5, 4, 0, Math.PI);
    ctx.fillText('', 0, 0); // 空文本也记录？不：空串由绘制方跳过；此处只验证 arc 变换
    expect(ctx.__nonTextOps[0]).toBe('arc:120.00,60.00,4.00,0.00,3.14');
    ctx.fillStyle = '#abcdef';
    ctx.save();
    ctx.rotate(Math.PI / 2);
    ctx.lineWidth = 9;
    ctx.setLineDash([4, 2]);
    ctx.restore();
    expect(ctx.fillStyle).toBe('#abcdef');
    expect(ctx.lineWidth).toBe(1);
    expect(ctx.shadowBlur).toBe(0);
  });

  it('__nonTextOps 记录矩形/路径/填充/裁剪/图片/虚线且不记录文本；坐标保留 2 位小数', () => {
    const ctx = createMockContext();
    ctx.translate(10.123, 20.456);
    ctx.fillRect(1, 2, 3, 4);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10, 0);
    ctx.quadraticCurveTo(5, 5, 10, 10);
    ctx.fill();
    ctx.stroke();
    ctx.rect(STAGE.x, STAGE.y, STAGE.w, STAGE.h);
    ctx.clip();
    ctx.setLineDash([8, 6]);
    ctx.drawImage({} as CanvasImageSource, 1, 2, 3, 4);
    ctx.strokeRect(0, 0, 5, 5);
    ctx.fillText('t', 0, 0);
    expect(ctx.__texts).toEqual(['t']);
    expect(ctx.__nonTextOps).toEqual([
      'fillRect:11.12,22.46,14.12,26.46',
      'moveTo:10.12,20.46',
      'lineTo:20.12,20.46',
      'quadraticCurveTo:15.12,25.46,20.12,30.46',
      'fill:#000000',
      'stroke:#000000:1.00',
      'rect:90.12,164.46,1530.12,812.46',
      'clip:10.12,20.46',
      'setLineDash:8.00,6.00',
      'drawImage:11.12,22.46,3.00,4.00',
      'strokeRect:10.12,20.46,15.12,25.46',
    ]);
    expect(ctx.__texts).toEqual(['t']);
  });

  it('textPolicyViolations 检出超长/句级标点/省略号/小字号/越界，正常短标签通过', () => {
    const clean = createMockContext();
    clean.font = '600 22px mono';
    clean.textAlign = 'center';
    clean.textBaseline = 'middle';
    clean.fillText('QKᵀ', 400, 300);
    expect(textPolicyViolations(clean.__textRecords)).toEqual([]);

    const bad = createMockContext();
    bad.font = '600 12px mono';
    bad.fillText('超过二十个码点的长标签内容测试一二三四五六', 800, 300);
    bad.fillText('含句号。', 800, 340);
    bad.fillText('含…省略', 800, 380);
    bad.fillText('越界', 1560, 100);
    bad.textAlign = 'right';
    bad.fillText('越界左', 100, 300);
    const violations = textPolicyViolations(bad.__textRecords);
    expect(violations.some((item) => item.includes('code point'))).toBe(true);
    expect(violations.some((item) => item.includes('句级标点'))).toBe(true);
    expect(violations.some((item) => item.includes('省略号'))).toBe(true);
    expect(violations.some((item) => item.includes('字号'))).toBe(true);
    expect(violations.some((item) => item.includes('锚点'))).toBe(true);
    expect(violations.some((item) => item.includes('整体宽度'))).toBe(true);
    expect(textPolicyViolations(bad.__textRecords, { allowTexts: ['含句号。'] }).length).toBeLessThan(
      violations.length,
    );
  });
});

describe('mechanism/theme：常量、颜色与缓动', () => {
  it('画布/舞台/文本上限/字体栈/调色板符合契约', () => {
    expect(CANVAS_W).toBe(1600);
    expect(CANVAS_H).toBe(900);
    expect(STAGE).toEqual({ x: 80, y: 144, w: 1440, h: 648, right: 1520, bottom: 792 });
    expect(CANVAS_TEXT_MAX_CODEPOINTS).toBe(20);
    expect(FONT_STACK).toContain('monospace');
    expect(COLORS.void).toBe('#060910');
    expect(COLORS.attention).toBe('#f5a43c');
    expect(COLORS.output).toBe('#46d6e4');
    expect(COLORS.image).toBe('#7ce38b');
    expect(COLORS.trust).toBe('#63d6a4');
    expect(COLORS.risk).toBe('#ff5c57');
  });

  it('toneColor 映射 7 种 tone；withAlpha/mixHex 确定性', () => {
    expect(toneColor('neutral')).toBe(COLORS.textDim);
    expect(toneColor('text')).toBe(COLORS.context);
    expect(toneColor('attention')).toBe(COLORS.attention);
    expect(toneColor('output')).toBe(COLORS.output);
    expect(toneColor('value')).toBe(COLORS.trust);
    expect(toneColor('image')).toBe(COLORS.image);
    expect(toneColor('risk')).toBe(COLORS.risk);
    expect(withAlpha('#ff8000', 0.5)).toBe('rgba(255, 128, 0, 0.5000)');
    expect(withAlpha('#ff8000', 9)).toBe('rgba(255, 128, 0, 1.0000)');
    expect(withAlpha('#ff8000', -1)).toBe('rgba(255, 128, 0, 0.0000)');
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff');
  });

  it('clamp/clamp01/lerp/ease/fadeIn/progress01/windowEnvelope/pulse01', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(Number.NaN, 1, 3)).toBe(1);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(-2)).toBe(0);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 9);
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 9);
    expect(fadeIn(0.25, 0, 1)).toBeGreaterThan(0);
    expect(fadeIn(2, 0, 1)).toBe(1);
    expect(fadeIn(0, 1, 1)).toBe(0);
    expect(progress01(1.5, 1, 2)).toBe(0.25);
    expect(progress01(0, 1, 2)).toBe(0);
    expect(progress01(5, 1, 2)).toBe(1);
    expect(windowEnvelope(0, 1, 3)).toBe(0);
    expect(windowEnvelope(1.125, 1, 3)).toBeGreaterThan(0);
    expect(windowEnvelope(2, 1, 3)).toBe(1);
    expect(windowEnvelope(3.3, 1, 3)).toBe(0);
    expect(windowEnvelope(1.5, 1, 3, 0)).toBe(1);
    expect(pulse01(0, 2)).toBeCloseTo(0, 9);
    expect(pulse01(1, 2)).toBeCloseTo(1, 9);
    expect(pulse01(2, 2)).toBeCloseTo(0, 9);
    expect(pulse01(0, 2, Math.PI)).toBeCloseTo(1, 9);
  });
});

describe('drawLabel：安全区适配、缩字号、截断与返回几何', () => {
  it('默认样式与返回矩形：左对齐、垂直居中、字号 20、权重 600、alpha 相乘', () => {
    const ctx = createMockContext();
    ctx.globalAlpha = 0.5;
    let rect: LabelRect | null = null;
    rect = drawLabel(asCanvasContext(ctx), 'Q', 100, 200, { alpha: 0.5 });
    expect(rect).not.toBeNull();
    expect(rect?.text).toBe('Q');
    expect(rect?.size).toBe(20);
    expect(rect?.x).toBe(100);
    expect(rect?.y).toBe(200);
    expect(rect?.w).toBeCloseTo(11, 9);
    expect(rect?.h).toBe(20);
    expect(ctx.__textRecords).toHaveLength(1);
    expect(ctx.__textRecords[0]).toMatchObject({
      text: 'Q',
      x: 100,
      y: 200,
      fontSize: 20,
      align: 'left',
      baseline: 'middle',
      alpha: 0.25,
    });
    expect(ctx.globalAlpha).toBe(0.5);
    expect(ctx.__ops.filter((op) => op === 'save')).toHaveLength(
      ctx.__ops.filter((op) => op === 'restore').length,
    );
  });

  it('超宽时在 [minSize, size] 内逐级缩字号；最小字号仍超宽才截断加 …', () => {
    const shrink = expectCleanCall((c) => {
      drawLabel(c, '一二三四五六七八九十', 200, 300, { size: 40, maxWidth: 200 });
    });
    const shrinkRecord = shrink.__textRecords[0];
    expect(shrinkRecord?.text).toBe('一二三四五六七八九十');
    expect(shrinkRecord?.fontSize).toBe(20);
    expect(shrinkRecord?.width).toBeLessThanOrEqual(200);
    expect(shrinkRecord?.text).not.toContain('…');

    const truncate = expectCleanCall((c) => {
      drawLabel(c, '一二三四五六七八九十'.repeat(3), 80, 300, {
        size: 24,
        maxWidth: 200,
      });
    });
    const truncated = truncate.__textRecords[0];
    expect(truncated?.fontSize).toBe(16);
    expect(truncated?.text.endsWith('…')).toBe(true);
    expect(truncated?.width).toBeLessThanOrEqual(200);
    expect(Array.from(truncated?.text ?? '').length).toBeLessThan(30);
    expect(textPolicyViolations(truncate.__textRecords).some((v) => v.includes('省略号'))).toBe(true);
  });

  it('maxWidth 缺省按对齐方式与安全区 [80,1520] 计算；空文本安全且不绘制', () => {
    const centered = expectCleanCall((c) => {
      drawLabel(c, '一二三四五六七八九十'.repeat(20), 800, 400, { align: 'center' });
    });
    const record = centered.__textRecords[0];
    expect(record?.fontSize).toBe(16);
    expect(record?.text.endsWith('…')).toBe(true);
    expect((record?.x ?? 0) - (record?.width ?? 0) / 2).toBeGreaterThanOrEqual(80 - 1e-6);
    expect((record?.x ?? 0) + (record?.width ?? 0) / 2).toBeLessThanOrEqual(1520 + 1e-6);

    const aligned = expectCleanCall((c) => {
      drawLabel(c, '右对齐标签', 1520, 400, { align: 'right' });
    });
    expect(aligned.__textRecords[0]?.x).toBe(1520);
    expect(textPolicyViolations(aligned.__textRecords)).toEqual([]);

    const empty = expectCleanCall((c) => {
      drawLabel(c, '', 300, 300);
    });
    expect(empty.__textRecords).toHaveLength(0);
  });
});

describe('几何辅助与基础图形原语', () => {
  it('pointOnPolyline 按长度插值；空路径回退 (0,0)；弧线控制点/二次曲线取点', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    expect(pointOnPolyline(path, 0)).toEqual({ x: 0, y: 0 });
    expect(pointOnPolyline(path, 0.25)).toEqual({ x: 5, y: 0 });
    expect(pointOnPolyline(path, 0.5)).toEqual({ x: 10, y: 0 });
    expect(pointOnPolyline(path, 0.75)).toEqual({ x: 10, y: 5 });
    expect(pointOnPolyline(path, 1)).toEqual({ x: 10, y: 10 });
    expect(pointOnPolyline(path, 0.5)).toEqual(pointOnPolyline(path, 0.5));
    expect(pointOnPolyline([], 0.5)).toEqual({ x: 0, y: 0 });
    expect(pointOnPolyline([{ x: 3, y: 4 }], 0.2)).toEqual({ x: 3, y: 4 });

    expect(arcControlPoint({ x: 0, y: 0 }, { x: 100, y: 0 }, -60)).toEqual({ x: 50, y: -60 });
    expect(arcControlPoint({ x: 0, y: 0 }, { x: 0, y: 100 }, -60)).toEqual({ x: -60, y: 50 });
    expect(arcControlPoint({ x: 0, y: 0 }, { x: 100, y: 0 })).toEqual({ x: 50, y: 0 });
    const start = { x: 0, y: 0 };
    const control = { x: 50, y: -60 };
    const end = { x: 100, y: 0 };
    expect(arcPointAt(start, control, end, 0)).toEqual(start);
    expect(arcPointAt(start, control, end, 1)).toEqual(end);
    expect(arcPointAt(start, control, end, 0.5)).toEqual({ x: 50, y: -30 });
  });

  it('panel：圆角面板不画文字，返回矩形；dashed/tone/glow 可选', () => {
    const solid = expectCleanCall((c) => {
      const rect = panel(c, { x: 100, y: 200, w: 300, h: 200, tone: 'attention', glow: 12 });
      expect(rect).toEqual({ x: 100, y: 200, w: 300, h: 200 });
    });
    expect(solid.__textRecords).toHaveLength(0);
    expect(solid.__nonTextOps.length).toBeGreaterThan(0);
    expect(solid.__nonTextOps.some((op) => op.startsWith('fill:'))).toBe(true);
    expect(solid.__nonTextOps.some((op) => op.startsWith('stroke:'))).toBe(true);

    const dashed = expectCleanCall((c) => {
      panel(c, { x: 100, y: 200, w: 300, h: 200, dashed: true, radius: 0, alpha: 0.5 });
    });
    expect(dashed.__nonTextOps.some((op) => op.startsWith('setLineDash:'))).toBe(true);
    expect(() => panel(asCanvasContext(createMockContext()), { x: 0, y: 0, w: 0, h: 0 })).not.toThrow();
  });

  it('block：带主/副短标签与 active 高亮；anchor=center 以中心定位', () => {
    const centered = expectCleanCall((c) => {
      const rect = block(c, {
        x: 800,
        y: 400,
        w: 240,
        h: 96,
        label: 'Attention',
        sublabel: 'Q K V',
        tone: 'attention',
        active: 0.8,
        anchor: 'center',
      });
      expect(rect).toEqual({ x: 680, y: 352, w: 240, h: 96 });
    });
    expect(centered.__texts).toEqual(['Attention', 'Q K V']);
    expect(textPolicyViolations(centered.__textRecords)).toEqual([]);
    const left = expectCleanCall((c) => {
      expect(block(c, { x: 300, y: 300, w: 160, h: 64, label: 'FFN' })).toEqual({
        x: 300,
        y: 300,
        w: 160,
        h: 64,
      });
    });
    expect(left.__texts).toEqual(['FFN']);
    expectCleanCall((c) => {
      block(c, { x: 300, y: 300, w: 160, h: 64 });
    });
  });

  it('tokenChip：token 短标签 + sub 编号；anchor=center、dim/active 生效', () => {
    const chip = expectCleanCall((c) => {
      expect(tokenChip(c, { x: 400, y: 300, label: '猫', sub: 'T01' })).toEqual({
        x: 400,
        y: 300,
        w: 96,
        h: 56,
      });
    });
    expect(chip.__texts).toEqual(['T01', '猫']);
    expect(textPolicyViolations(chip.__textRecords)).toEqual([]);
    const centered = expectCleanCall((c) => {
      expect(
        tokenChip(c, {
          x: 800,
          y: 400,
          label: '追',
          sub: 'T02',
          anchor: 'center',
          active: 1,
          dim: 0.5,
          tone: 'image',
          w: 120,
          h: 64,
        }),
      ).toEqual({ x: 740, y: 368, w: 120, h: 64 });
    });
    expect(centered.__texts).toEqual(['T02', '追']);
    expect(centered.__textRecords[0]?.alpha).toBeCloseTo(0.9 * (1 - 0.65 * 0.5), 9);
    expectCleanCall((c) => {
      tokenChip(c, { x: 400, y: 300, label: 'softmax', sub: 'T03', w: 110 });
    });
  });

  it('vectorBar：按 reveal 左→右显现、按 anchor 定位、空输入安全', () => {
    const full = expectCleanCall((c) => {
      const rect = vectorBar(c, {
        x: 800,
        y: 400,
        values: [0.2, 0.5, 1],
        anchor: 'center',
        highlightIndex: 1,
      });
      expect(rect).toEqual({ x: 800 - 27, y: 380, w: 54, h: 40 });
    });
    const half = expectCleanCall((c) => {
      vectorBar(c, { x: 300, y: 300, values: [0.2, 0.5, 1], reveal: 0.5 });
    });
    expect(half.__nonTextOps.length).toBeLessThan(full.__nonTextOps.length);
    expect(full.__textRecords).toHaveLength(0);
    const empty = expectCleanCall((c) => {
      expect(vectorBar(c, { x: 300, y: 300, values: [] })).toEqual({
        x: 300,
        y: 300,
        w: 0,
        h: 40,
      });
    });
    expect(empty.__nonTextOps).toHaveLength(0);
  });

  it('vectorStack：多行向量、左侧标签、行列高亮与空输入', () => {
    const stacked = expectCleanCall((c) => {
      const rects = vectorStack(c, {
        x: 300,
        y: 300,
        rows: [
          { values: [0.2, 0.6, 1], label: 'Q' },
          { values: [0.1, 0.4, 0.8], label: 'K', tone: 'output' },
        ],
        highlightRow: 0,
        highlightCell: 2,
      });
      expect(rects).toHaveLength(2);
      expect(rects[0]).toMatchObject({ x: 300, y: 300, w: 54, h: 30 });
      expect(rects[1]).toMatchObject({ x: 300, y: 340, w: 54, h: 30 });
    });
    expect(stacked.__texts).toEqual(['Q', 'K']);
    expect(textPolicyViolations(stacked.__textRecords)).toEqual([]);
    const hiddenLabels = expectCleanCall((c) => {
      vectorStack(c, {
        x: 300,
        y: 300,
        rows: [{ values: [0.5], label: 'Q' }],
        labels: false,
      });
    });
    expect(hiddenLabels.__textRecords).toHaveLength(0);
    const empty = expectCleanCall((c) => {
      expect(vectorStack(c, { x: 300, y: 300, rows: [] })).toEqual([]);
    });
    expect(empty.__nonTextOps).toHaveLength(0);
  });

  it('matrixGrid：热力矩阵、行列/单元格标签、揭示进度与几何查询器', () => {
    const grid = expectCleanCall((c) => {
      const layout = matrixGrid(c, {
        x: 400,
        y: 300,
        values: [
          [0.1, 0.4, 0.9],
          [0.2, 0.6],
        ],
        rowLabels: ['猫', '追'],
        colLabels: ['Q', 'K', 'V'],
        focusCell: { row: 0, col: 2, strength: 1 },
        highlightRow: 1,
        highlightCol: 0,
        cellLabels: [['a', 'b', 'c']],
      });
      expect(layout.rows).toBe(2);
      expect(layout.cols).toBe(3);
      expect(layout.cellW).toBe(52);
      expect(layout.cellH).toBe(44);
      expect(layout.gap).toBe(6);
      expect(layout.cellRect(0, 0)).toEqual({ x: 400, y: 300, w: 52, h: 44 });
      expect(layout.cellRect(1, 2)).toEqual({ x: 400 + 2 * 58, y: 300 + 50, w: 52, h: 44 });
    });
    expect(grid.__texts).toEqual(expect.arrayContaining(['猫', '追', 'Q', 'K', 'V', 'a', 'b', 'c']));
    expect(textPolicyViolations(grid.__textRecords)).toEqual([]);

    const partial = expectCleanCall((c) => {
      matrixGrid(c, {
        x: 400,
        y: 300,
        values: [
          [0.1, 0.4, 0.9],
          [0.2, 0.6, 0.3],
          [0.3, 0.7, 0.2],
        ],
        rowReveal: 0.5,
        colReveal: 0.5,
      });
    });
    const full = expectCleanCall((c) => {
      matrixGrid(c, {
        x: 400,
        y: 300,
        values: [
          [0.1, 0.4, 0.9],
          [0.2, 0.6, 0.3],
          [0.3, 0.7, 0.2],
        ],
      });
    });
    expect(partial.__nonTextOps.length).toBeLessThan(full.__nonTextOps.length);

    const empty = expectCleanCall((c) => {
      const layout = matrixGrid(c, { x: 400, y: 300, values: [] });
      expect(layout.rows).toBe(0);
      expect(layout.cols).toBe(0);
      expect(layout.cellRect(0, 0)).toEqual({ x: 400, y: 300, w: 52, h: 44 });
    });
    expect(empty.__nonTextOps).toHaveLength(0);
  });

  it('histogram：柱形随 reveal 生长、标准范围色带与均值/方差指针', () => {
    const bars = [0.2, 0.5, 0.9, 0.4, 0.7, 0.3, 0.6, 0.8];
    const full = expectCleanCall((c) => {
      expect(
        histogram(c, {
          x: 300,
          y: 300,
          w: 600,
          h: 240,
          bars,
          highlightRange: { from: 0.25, to: 0.75 },
          markers: [
            { value: 0.5, label: 'μ' },
            { value: 0.8, label: 'σ', tone: 'output' },
          ],
        }),
      ).toEqual({ x: 300, y: 300, w: 600, h: 240 });
    });
    expect(full.__texts).toEqual(['μ', 'σ']);
    expect(full.__nonTextOps.length).toBeGreaterThan(10);
    expect(textPolicyViolations(full.__textRecords)).toEqual([]);

    const early = expectCleanCall((c) => {
      histogram(c, { x: 300, y: 300, w: 600, h: 240, bars, reveal: 0.25 });
    });
    expect(early.__nonTextOps.length).toBeLessThan(full.__nonTextOps.length);
    expect(early.__texts).toEqual([]);

    const empty = expectCleanCall((c) => {
      histogram(c, { x: 300, y: 300, w: 600, h: 240, bars: [] });
    });
    expect(empty.__nonTextOps.length).toBeGreaterThan(0);
    expectCleanCall((c) => {
      histogram(c, { x: 300, y: 300, w: 600, h: 240, bars: [1, 0], markers: [{ value: 0 }] });
    });
  });

  it('layerStack：自底向上堆叠、L1..Ln 默认标签、activeLayer 与 reveal', () => {
    const stack = expectCleanCall((c) => {
      const layout = layerStack(c, {
        x: 300,
        y: 200,
        w: 220,
        h: 440,
        layers: 4,
        activeLayer: 2,
        activeStrength: 1,
        sublabel: 'Block',
      });
      expect(layout.rect).toEqual({ x: 300, y: 200, w: 220, h: 440 });
      expect(layout.blocks).toHaveLength(4);
      expect(layout.blocks[0]).toMatchObject({ x: 300, w: 220, h: (440 - 30) / 4 });
      expect((layout.blocks[0]?.y ?? 0) + (layout.blocks[0]?.h ?? 0)).toBeCloseTo(640, 9);
      expect(layout.blocks[3]).toMatchObject({ x: 300, y: 200, w: 220, h: (440 - 30) / 4 });
    });
    expect(stack.__texts.filter((text) => /^L\d$/u.test(text))).toEqual(['L1', 'L2', 'L3', 'L4']);
    expect(stack.__texts.filter((text) => text === 'Block')).toHaveLength(4);
    expect(textPolicyViolations(stack.__textRecords)).toEqual([]);

    const partial = expectCleanCall((c) => {
      layerStack(c, { x: 300, y: 200, w: 220, h: 440, layers: 4, reveal: 0.5, labels: ['A', 'B', 'C', 'D'] });
    });
    expect(partial.__nonTextOps.length).toBeLessThan(stack.__nonTextOps.length);

    const right = expectCleanCall((c) => {
      layerStack(c, {
        x: 300,
        y: 200,
        w: 220,
        h: 440,
        layers: 2,
        labels: ['底', '顶'],
        labelSide: 'right',
        labelWidth: 80,
      });
    });
    expect(right.__texts).toEqual(expect.arrayContaining(['底', '顶']));
    expectCleanCall((c) => {
      layerStack(c, { x: 300, y: 200, w: 220, h: 440, layers: 0 });
    });
    expectCleanCall((c) => {
      layerStack(c, {
        x: 300,
        y: 200,
        w: 220,
        h: 440,
        layers: 2,
        labels: ['内1', '内2'],
        labelSide: 'inside',
      });
    });
  });

  it('cacheGrid：列/行填充顺序、filledCells、几何查询器、新列/行高亮与标签', () => {
    const colLayout = expectCleanCall((c) => {
      const layout = cacheGrid(c, {
        x: 500,
        y: 300,
        rows: 3,
        cols: 4,
        fill: 0.5,
        fillOrder: 'column',
        colTones: ['text', 'attention', 'output', 'image'],
        rowLabels: ['L1', 'L2', 'L3'],
        colLabels: ['T01', 'T02', 'T03', 'T04'],
        newCol: 1,
        highlightRow: 0,
      });
      expect(layout.rows).toBe(3);
      expect(layout.cols).toBe(4);
      expect(layout.filledCells).toBe(6);
      expect(layout.cellRect(0, 0)).toEqual({ x: 500, y: 300, w: 11, h: 26 });
      expect(layout.cellRect(1, 2)).toEqual({ x: 500 + 2 * 13, y: 300 + 32, w: 11, h: 26 });
    });
    expect(colLayout.__texts).toEqual(expect.arrayContaining(['L1', 'L2', 'L3', 'T01', 'T02', 'T03', 'T04']));
    expect(textPolicyViolations(colLayout.__textRecords)).toEqual([]);

    const rowLayout = expectCleanCall((c) => {
      const layout = cacheGrid(c, {
        x: 500,
        y: 300,
        rows: 3,
        cols: 4,
        fill: 0.5,
        fillOrder: 'row',
        labelEvery: 2,
        colLabels: ['T01', 'T02', 'T03', 'T04'],
      });
      expect(layout.filledCells).toBe(6);
    });
    expect(rowLayout.__nonTextOps).not.toEqual(colLayout.__nonTextOps);
    expect(rowLayout.__texts).not.toContain('T02');

    const full = expectCleanCall((c) => {
      const layout = cacheGrid(c, { x: 500, y: 300, rows: 3, cols: 4, fill: 1 });
      expect(layout.filledCells).toBe(12);
    });
    const none = expectCleanCall((c) => {
      const layout = cacheGrid(c, { x: 500, y: 300, rows: 3, cols: 4, fill: 0 });
      expect(layout.filledCells).toBe(0);
    });
    expect(none.__nonTextOps).not.toEqual(full.__nonTextOps);
    const empty = expectCleanCall((c) => {
      const layout = cacheGrid(c, { x: 500, y: 300, rows: 0, cols: 0 });
      expect(layout.filledCells).toBe(0);
    });
    expect(empty.__nonTextOps).toHaveLength(0);
  });

  it('residualLane：默认 bow=80、control 可覆盖、plus ⊕ 节点、progress 流动绘制', () => {
    const from = { x: 400, y: 300 };
    const to = { x: 800, y: 300 };
    const lane = expectCleanCall((c) => {
      const geometry = residualLane(c, { from, to });
      expect(geometry.start).toEqual(from);
      expect(geometry.end).toEqual(to);
      expect(geometry.control).toEqual({ x: 600, y: 380 });
    });
    expect(lane.__nonTextOps.some((op) => op.startsWith('quadraticCurveTo:'))).toBe(true);

    const withPlus = expectCleanCall((c) => {
      const geometry = residualLane(c, {
        from,
        to,
        progress: 1,
        plus: true,
        plusLabel: '⊕',
        plusRadius: 22,
        dashed: true,
      });
      expect(geometry.start).toEqual(from);
      // 曲线在 ⊕ 节点边缘结束（距节点中心 ≈ plusRadius）。
      expect(Math.hypot(geometry.end.x - 800, geometry.end.y - 300)).toBeCloseTo(22, 6);
    });
    expect(withPlus.__texts).toEqual(['⊕']);
    expect(withPlus.__nonTextOps.some((op) => op.startsWith('arc:'))).toBe(true);
    expect(withPlus.__nonTextOps.some((op) => op.startsWith('setLineDash:'))).toBe(true);

    const mid = expectCleanCall((c) => {
      residualLane(c, { from, to, progress: 0.5 });
    });
    expect(mid.__nonTextOps.length).toBeLessThan(lane.__nonTextOps.length);
    const zero = expectCleanCall((c) => {
      residualLane(c, { from, to, progress: 0, arrow: false });
    });
    expect(zero.__nonTextOps).toHaveLength(0);
    expectCleanCall((c) => {
      residualLane(c, {
        from,
        to,
        control: { x: 600, y: 500 },
        tone: 'output',
        weight: 4,
        glow: 10,
      });
    });
  });

  it('arc / ring / flowArrow / pulse：进度流动、权重线宽、标签与路径位置', () => {
    const from = { x: 300, y: 400 };
    const to = { x: 700, y: 400 };
    const arcFull = expectCleanCall((c) => {
      const geometry = arc(c, { from, to, weight: 0.8, label: '0.8' });
      expect(geometry.start).toEqual(from);
      expect(geometry.end).toEqual(to);
      expect(geometry.control).toEqual({ x: 500, y: 340 });
    });
    expect(arcFull.__texts).toEqual(['0.8']);
    expect(arcFull.__nonTextOps.some((op) => op.startsWith('stroke:') && op.endsWith(':8.30'))).toBe(true);
    expect(textPolicyViolations(arcFull.__textRecords)).toEqual([]);

    const arcHalf = expectCleanCall((c) => {
      arc(c, { from, to, progress: 0.5, label: '0.8' });
    });
    expect(arcHalf.__nonTextOps.length).toBeLessThan(arcFull.__nonTextOps.length);
    const arcZero = expectCleanCall((c) => {
      arc(c, { from, to, progress: 0 });
    });
    expect(arcZero.__nonTextOps).toHaveLength(0);
    expect(arcZero.__textRecords).toHaveLength(0);
    expectCleanCall((c) => {
      arc(c, { from, to, bow: 40, lineWidth: 3, dashed: true, arrow: false, label: '权重', labelTone: 'output' });
    });

    const ringFull = expectCleanCall((c) => {
      ring(c, { cx: 400, cy: 400, radius: 30, weight: 0.5, label: '0.3' });
    });
    expect(ringFull.__texts).toEqual(['0.3']);
    expect(ringFull.__nonTextOps.some((op) => op.startsWith('arc:'))).toBe(true);
    const ringHalf = expectCleanCall((c) => {
      ring(c, { cx: 400, cy: 400, radius: 30, progress: 0.5 });
    });
    expect(ringHalf.__nonTextOps.some((op) => op.startsWith('arc:'))).toBe(true);
    const ringZero = expectCleanCall((c) => {
      ring(c, { cx: 400, cy: 400, radius: 30, progress: 0 });
    });
    expect(ringZero.__nonTextOps).toHaveLength(0);

    const path = [
      { x: 100, y: 300 },
      { x: 300, y: 300 },
      { x: 300, y: 500 },
    ];
    const flowFull = expectCleanCall((c) => {
      flowArrow(c, { points: path, tone: 'output' });
    });
    expect(flowFull.__nonTextOps.filter((op) => op.startsWith('lineTo:')).length).toBeGreaterThanOrEqual(2);
    expect(flowFull.__nonTextOps.some((op) => op.startsWith('fill:'))).toBe(true);
    const flowHalf = expectCleanCall((c) => {
      flowArrow(c, { points: path, progress: 0.5, dashed: true });
    });
    expect(flowHalf.__nonTextOps.length).toBeLessThan(flowFull.__nonTextOps.length);
    const flowZero = expectCleanCall((c) => {
      flowArrow(c, { points: path, progress: 0 });
    });
    expect(flowZero.__nonTextOps).toHaveLength(0);
    expectCleanCall((c) => {
      flowArrow(c, { points: [{ x: 1, y: 1 }] });
    });

    const pulsePath = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    let position = { x: -1, y: -1 };
    const pulseCtx = expectCleanCall((c) => {
      position = pulse(c, { path: pulsePath, p: 0.5, trail: 0, radius: 6 });
    });
    expect(position).toEqual({ x: 50, y: 0 });
    expect(pulseCtx.__nonTextOps.filter((op) => op.startsWith('arc:'))).toHaveLength(2);
    const trailCtx = expectCleanCall((c) => {
      pulse(c, { path: pulsePath, p: 0.8, trail: 0.3 });
    });
    expect(trailCtx.__nonTextOps.length).toBeGreaterThan(pulseCtx.__nonTextOps.length);
    expectCleanCall((c) => {
      expect(pulse(c, { path: [], p: 0.5 })).toEqual({ x: 0, y: 0 });
    });
  });

  it('nodeGraph：先边后节点、返回节点中心、缺失端点安全跳过、空输入安全', () => {
    const graph = expectCleanCall((c) => {
      const centers = nodeGraph(c, {
        nodes: [
          { id: 'q', label: 'Q', x: 400, y: 400, tone: 'attention', active: 0.6 },
          { id: 'k', label: 'K', x: 700, y: 400, tone: 'output' },
          { id: 'v', label: 'V', x: 1000, y: 400, tone: 'value' },
        ],
        edges: [
          { from: 'q', to: 'k', weight: 0.9, label: '0.7', bow: -40, progress: 1 },
          { from: 'q', to: 'v', weight: 0.2, progress: 0.5 },
          { from: 'q', to: 'missing' },
        ],
      });
      expect(centers).toEqual({
        q: { x: 400, y: 400 },
        k: { x: 700, y: 400 },
        v: { x: 1000, y: 400 },
      });
    });
    expect(graph.__texts).toEqual(expect.arrayContaining(['Q', 'K', 'V', '0.7']));
    expect(textPolicyViolations(graph.__textRecords)).toEqual([]);
    const firstEdgeIndex = graph.__nonTextOps.findIndex((op) => op.startsWith('quadraticCurveTo:'));
    const firstNodeIndex = graph.__nonTextOps.findIndex((op) => op.startsWith('arc:'));
    expect(firstEdgeIndex).toBeGreaterThanOrEqual(0);
    expect(firstNodeIndex).toBeGreaterThan(firstEdgeIndex);

    const empty = expectCleanCall((c) => {
      expect(nodeGraph(c, { nodes: [] })).toEqual({});
    });
    expect(empty.__nonTextOps).toHaveLength(0);
    expectCleanCall((c) => {
      nodeGraph(c, {
        nodes: [{ id: 'a', label: 'A', x: 400, y: 400, sub: 'x' }],
        edges: [{ from: 'a', to: 'a' }],
      });
    });
  });

  it('codeLabel：药丸底/高亮/对齐/截断，文本只绘制一次', () => {
    const pill = expectCleanCall((c) => {
      const rect = codeLabel(c, {
        x: 800,
        y: 400,
        text: 'softmax',
        pill: true,
        active: 0.6,
      });
      expect(rect.text).toBe('softmax');
      expect(rect.size).toBe(24);
      expect(rect.x).toBeCloseTo(800 - rect.w / 2, 9);
    });
    expect(pill.__texts).toEqual(['softmax']);
    expect(pill.__nonTextOps.some((op) => op.startsWith('fill:'))).toBe(true);
    expect(pill.__nonTextOps.some((op) => op.startsWith('stroke:'))).toBe(true);
    expect(textPolicyViolations(pill.__textRecords)).toEqual([]);

    const plain = expectCleanCall((c) => {
      const rect = codeLabel(c, { x: 100, y: 300, text: 'QKᵀ', align: 'left', size: 32 });
      expect(rect.text).toBe('QKᵀ');
    });
    expect(plain.__texts).toEqual(['QKᵀ']);
    expect(plain.__nonTextOps).toHaveLength(0);

    const truncated = expectCleanCall((c) => {
      const rect = codeLabel(c, {
        x: 800,
        y: 300,
        text: '这是一个非常非常非常非常长的代码标签文本',
        maxWidth: 160,
        size: 24,
      });
      expect(rect.size).toBe(16);
      expect(rect.text.endsWith('…')).toBe(true);
      expect(rect.w).toBeLessThanOrEqual(160);
    });
    expect(truncated.__textRecords).toHaveLength(1);
    expectCleanCall((c) => {
      codeLabel(c, { x: 1520, y: 300, text: '右', align: 'right', baseline: 'top', active: 1 });
    });
  });

  it('nonTextOpSummary 分类统计；所有原语标签保持短标签/安全区', () => {
    const ctx = createMockContext();
    ctx.fillRect(0, 0, 10, 10);
    ctx.beginPath();
    ctx.moveTo(1, 1);
    ctx.lineTo(2, 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(5, 5, 2, 0, 1);
    ctx.fill();
    const summary = nonTextOpSummary(ctx.__nonTextOps);
    expect(summary.count).toBe(6);
    expect(summary.kinds).toEqual(['fillRect', 'moveTo', 'lineTo', 'stroke', 'arc', 'fill']);
    expect(nonTextOpSummary([])).toEqual({ count: 0, kinds: [] });
  });
});
