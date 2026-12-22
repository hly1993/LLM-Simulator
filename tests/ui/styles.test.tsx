/// <reference types="node" />
import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { habitCandidates } from '../../src/levels/habits';
import { HabitCommit } from '../../src/ui/components/HabitCommit';

const readCss = (name: string): string =>
  readFileSync(resolve(process.cwd(), 'src/styles', name), 'utf8');

const baseCss = readCss('base.css');
const componentsCss = readCss('components.css');
const layoutCss = readCss('layout.css');
const allCss = `${baseCss}\n${layoutCss}\n${componentsCss}`;

describe('Win7 目标浏览器（Chrome 109 / Firefox 115）CSS 兼容', () => {
  it('不使用 color-mix，向量候选背景有不透明回退', () => {
    expect(allCss).not.toMatch(/\bcolor-mix\s*\(/);
    expect(componentsCss).toContain('rgba(14, 21, 38, 0.82)');
  });

  it('不使用 :has()，习惯选中态改由 HabitCommit class 表达', () => {
    expect(allCss).not.toMatch(/:has\s*\(/);
    expect(componentsCss).toContain('.habit__option.is-selected');
  });

  it('title 网格遮罩同时提供 -webkit-mask-image 与 mask-image', () => {
    const webkitIndex = layoutCss.indexOf(
      '-webkit-mask-image: radial-gradient(circle at 50% 40%, #000 0%, transparent 72%);',
    );
    const standardIndex = layoutCss.indexOf(
      'mask-image: radial-gradient(circle at 50% 40%, #000 0%, transparent 72%);',
    );
    expect(webkitIndex).toBeGreaterThanOrEqual(0);
    expect(standardIndex).toBeGreaterThan(webkitIndex);
  });

  it('不含容器查询/oklch/light-dark 等目标浏览器不支持的特性', () => {
    expect(allCss).not.toMatch(/@container\b/);
    expect(allCss).not.toMatch(/\boklch\s*\(/);
    expect(allCss).not.toMatch(/\blight-dark\s*\(/);
  });

  it('为 Chrome 109 补齐 ::-webkit-scrollbar 与 -webkit-backdrop-filter 回退', () => {
    // scrollbar-width 在 Chrome 109 未支持：保留 Firefox 写法并提供 Chromium 伪元素回退。
    expect(componentsCss).toContain('scrollbar-width: thin;');
    expect(componentsCss).toContain('.timeline::-webkit-scrollbar');
    expect(componentsCss).toContain('-webkit-backdrop-filter: blur(2px);');
  });

  it('HabitCommit 通过 is-selected class 标记选中项', () => {
    render(
      <HabitCommit
        candidates={habitCandidates([])}
        committedId={null}
        onCommit={() => undefined}
      />,
    );
    const labels = () => Array.from(document.querySelectorAll('.habit__option'));
    expect(labels()[0]?.classList.contains('is-selected')).toBe(true);
    expect(labels()[1]?.classList.contains('is-selected')).toBe(false);
    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[1] as HTMLElement);
    expect(labels()[1]?.classList.contains('is-selected')).toBe(true);
    expect(labels()[0]?.classList.contains('is-selected')).toBe(false);
  });
});

describe('快速模式 / 系统 reduced-motion 的 CSS 停用动效', () => {
  it('base.css 与 components.css 均包含 data-reduce-motion 规则', () => {
    expect(baseCss).toContain("[data-reduce-motion='true']");
    expect(baseCss).toMatch(/\[data-reduce-motion='true'\][^{]*\{[^}]*animation-duration:\s*0\.01ms/);
    expect(componentsCss).toContain("[data-reduce-motion='true']");
    expect(componentsCss).toMatch(/\[data-reduce-motion='true'\][^{]*delta--animate/);
    expect(componentsCss).toContain('[data-reduce-motion=\'true\'] .hud-led');
  });

  it('保留系统 prefers-reduced-motion 媒体查询', () => {
    expect(baseCss).toContain('@media (prefers-reduced-motion: reduce)');
    expect(componentsCss).toContain('@media (prefers-reduced-motion: reduce)');
  });

  it('动作台上方资源仪表标签与数值相邻左对齐，不被拉宽分离', () => {
    expect(componentsCss).toMatch(
      /\.wb-dock-resources \.meter \{[^}]*grid-template-columns:\s*max-content minmax\(0, 1fr\);[^}]*\}/,
    );
    expect(componentsCss).toMatch(
      /\.wb-dock-resources \.meter__value \{[^}]*text-align:\s*left;[^}]*\}/,
    );
  });
});
