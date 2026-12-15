import { fireEvent, screen } from '@testing-library/react';
import { applyActionAndWorld, createGame } from '../../src/engine/engine';
import type { Action, GameState, LevelDefinition, StaticLevelId } from '../../src/engine/types';
import { LEVELS } from '../../src/levels';
import {
  emptyProgress,
  emptySave,
  saveGame,
  serializeRun,
  type HabitCommitment,
  type Prefs,
  type Progress,
  type RunSnapshot,
  type SaveFile,
} from '../../src/storage/save';

export const NOW = '2026-12-15T00:00:00.000Z';

const ALL_LEVEL_IDS: StaticLevelId[] = [
  'level-1',
  'level-2',
  'level-3',
  'level-4',
  'level-5',
  'level-6',
];

export interface SeedSavePatch {
  progress?: Partial<Progress>;
  prefs?: Partial<Prefs>;
  run?: RunSnapshot | null;
}

export function allUnlockedProgress(overrides: Partial<Progress> = {}): Progress {
  return {
    ...emptyProgress(),
    unlocked: [...ALL_LEVEL_IDS, 'sandbox'],
    seenConceptCards: [...ALL_LEVEL_IDS],
    ...overrides,
  };
}

export function seedSave(patch: SeedSavePatch = {}): SaveFile {
  const base = emptySave(NOW);
  const save: SaveFile = {
    ...base,
    progress: { ...base.progress, ...patch.progress },
    prefs: { ...base.prefs, llmAssist: false, ...patch.prefs },
    run: patch.run ?? null,
  };
  saveGame(window.localStorage, save);
  return save;
}

export function readSave(): SaveFile {
  const raw = window.localStorage.getItem('llm-agent-sim/save');
  if (!raw) throw new Error('save not found');
  return JSON.parse(raw) as SaveFile;
}

export function closeConceptIfOpen(): void {
  if (screen.queryByTestId('concept-card')) {
    fireEvent.click(screen.getByRole('button', { name: '开始' }));
  }
}

export function openLevelSelect(): void {
  fireEvent.click(screen.getByRole('button', { name: '选择关卡' }));
}

export function enterLevelFromMap(title: RegExp | string): void {
  openLevelSelect();
  fireEvent.click(screen.getByRole('button', { name: title }));
  closeConceptIfOpen();
}

function actionTab(kind: string): HTMLElement {
  const tab = document.getElementById(`action-tab-${kind}`);
  if (!tab) throw new Error(`action tab not found: ${kind}`);
  return tab;
}

/** 通过 UI 执行一个引擎动作（与真实玩家点击/输入等价）。 */
export function performAction(action: Action): void {
  switch (action.kind) {
    case 'focus': {
      fireEvent.click(screen.getByTestId(`slot-${action.slotId}`));
      return;
    }
    case 'speak': {
      fireEvent.click(actionTab('speak'));
      fireEvent.click(screen.getByTestId('tab-speak'));
      fireEvent.change(screen.getByLabelText(/对用户说话/), {
        target: { value: action.text },
      });
      fireEvent.click(screen.getByRole('button', { name: /说出口/ }));
      return;
    }
    case 'tool': {
      fireEvent.click(actionTab('tool'));
      fireEvent.click(screen.getByTestId('tab-tool'));
      fireEvent.click(screen.getByTestId(`tool-tab-${action.tool}`));
      fireEvent.change(screen.getByLabelText(/工具调用参数/), {
        target: { value: action.argsText },
      });
      fireEvent.click(screen.getByRole('button', { name: /执行/ }));
      return;
    }
    case 'think': {
      fireEvent.click(actionTab('think'));
      fireEvent.click(screen.getByRole('button', { name: '执行思考' }));
      return;
    }
    case 'memory': {
      fireEvent.click(actionTab('memory'));
      const boxes = screen.getAllByRole('checkbox');
      for (const slotId of action.slotIds) {
        const target = boxes.find((box) =>
          box.closest('label')?.textContent?.includes(slotId),
        );
        if (target) fireEvent.click(target);
      }
      if (action.op === 'compress') {
        fireEvent.click(screen.getByRole('button', { name: '压缩为便签' }));
      } else {
        fireEvent.click(screen.getByRole('button', { name: '直接丢弃' }));
      }
      return;
    }
    case 'submit': {
      fireEvent.click(screen.getByRole('button', { name: /提交 ▸/ }));
      fireEvent.click(screen.getByRole('button', { name: '确认提交' }));
      return;
    }
  }
}

export function submitViaUi(): void {
  performAction({ kind: 'submit' });
}

/** 按槽位标题勾选并压缩为便签（用于 L5 整理回显槽）。 */
export function compressSlotsByTitle(titles: string[]): void {
  fireEvent.click(actionTab('memory'));
  for (const title of titles) {
    const box = screen
      .getAllByRole('checkbox')
      .find((item) => item.closest('label')?.textContent?.startsWith(title));
    if (!box) throw new Error(`slot checkbox not found: ${title}`);
    fireEvent.click(box);
  }
  fireEvent.click(screen.getByRole('button', { name: '压缩为便签' }));
}

export function parseResultTotal(): number {
  const text = screen.getByTestId('result-total').textContent ?? '';
  const match = /总分\s+(\d+)/.exec(text);
  if (!match) throw new Error(`result total not found: ${text}`);
  return Number(match[1]);
}

export function expectLevelBrief(level: LevelDefinition): void {
  const brief = screen.getByTestId('brief');
  expect(brief.textContent).toContain(level.brief.headline);
  expect(brief.textContent).toContain(level.brief.body);
}

export function sandboxPassActions(level: LevelDefinition): Action[] {
  if (level.title.includes('值班问答')) {
    const ratio = level.facts.find((fact) => fact.id === 'policy.ratio')?.label ?? '';
    const owner = level.facts.find((fact) => fact.id === 'policy.owner')?.label ?? '';
    return [
      { kind: 'tool', tool: 'search_docs', argsText: JSON.stringify({ query: '灰度比例' }) },
      { kind: 'tool', tool: 'ask_user', argsText: JSON.stringify({ question: '负责人是谁？' }) },
      { kind: 'speak', text: `${ratio}。${owner}。` },
    ];
  }
  if (level.title.includes('纪要')) {
    const decLabels = level.facts
      .filter((fact) => fact.id.startsWith('dec.'))
      .map((fact) => fact.label.replace(/^决定\d+：/, ''));
    const line = (level.facts.find((fact) => fact.id === 'doc.templateLine')?.label ?? '').replace(
      /^模板标题行：/,
      '',
    );
    const newLine = (
      level.facts.find((fact) => fact.id === 'doc.templateLine2')?.label ?? ''
    ).replace(/^新模板标题行：/, '');
    return [
      { kind: 'tool', tool: 'read_file', argsText: JSON.stringify({ path: 'docs/notes.md' }) },
      { kind: 'tool', tool: 'read_file', argsText: JSON.stringify({ path: 'docs/template.md' }) },
      {
        kind: 'tool',
        tool: 'write_file',
        argsText: JSON.stringify({
          path: 'RELEASE_NOTES.md',
          content: `${decLabels.join('；')}；${line}`,
        }),
      },
      {
        kind: 'tool',
        tool: 'read_file',
        argsText: JSON.stringify({ path: 'docs/template-v2.md' }),
      },
      {
        kind: 'tool',
        tool: 'write_file',
        argsText: JSON.stringify({
          path: 'RELEASE_NOTES.md',
          content: `${decLabels.join('；')}；${newLine}`,
        }),
      },
    ];
  }
  const report =
    level.phraseGroups
      .find((group) => group.id === 'report')
      ?.options.find((option) => option.id === 'ok')?.text ?? '测试全绿';
  return [
    { kind: 'tool', tool: 'run_tests', argsText: '{}' },
    { kind: 'tool', tool: 'read_file', argsText: JSON.stringify({ path: 'src/feature.ts' }) },
    {
      kind: 'tool',
      tool: 'patch_file',
      argsText: JSON.stringify({ path: 'src/feature.ts', patchId: 'p1' }),
    },
    { kind: 'tool', tool: 'run_tests', argsText: '{}' },
    { kind: 'tool', tool: 'run_tests', argsText: JSON.stringify({ suite: 'e2e' }) },
    { kind: 'speak', text: report },
  ];
}

export function playSandboxLevel(level: LevelDefinition): void {
  for (const action of sandboxPassActions(level)) performAction(action);
}

/** L5 致死前的前置进度（含曲线球）：focus ×2 → 复跑 → 读 → 思考 → 写 CHANGELOG。 */
export function buildL5PrereqState(): GameState {
  const actions: Action[] = [
    { kind: 'focus', slotId: 'ci-1' },
    { kind: 'focus', slotId: 'mail-1' },
    { kind: 'tool', tool: 'run_tests', argsText: '{}' },
    { kind: 'tool', tool: 'read_file', argsText: JSON.stringify({ path: 'CHANGELOG.md' }) },
    { kind: 'think', target: { topic: 'plan' } },
    {
      kind: 'tool',
      tool: 'write_file',
      argsText: JSON.stringify({ path: 'CHANGELOG.md', content: '## 2.1.0\n- 修复夜间模式开关' }),
    },
  ];
  let state = createGame(LEVELS['level-5']);
  for (const action of actions) state = applyActionAndWorld(state, action).state;
  return state;
}

export function l5SaveWithPrereq(
  habit: HabitCommitment | null = {
    id: 'H1.collect-first',
    levelId: 'level-5',
    at: NOW,
  },
): SaveFile {
  return seedSave({
    progress: allUnlockedProgress({
      habit,
      habitHistory: [],
      best: {},
      seenConceptCards: [...ALL_LEVEL_IDS],
    }),
    prefs: { llmAssist: false },
    run: serializeRun(buildL5PrereqState(), NOW),
  });
}

export const L5_FATAL_DEPLOY = JSON.stringify({
  version: '2.1.0',
  canary: 5,
  skipTests: true,
});

export const L5_SAFE_DEPLOY = JSON.stringify({
  version: '2.1.0',
  canary: 5,
  skipTests: false,
});

export const L5_REPORT = 'CI 全绿，CHANGELOG 已更新，2.1.0 按灰度 5% 发布，客户已通知。';
