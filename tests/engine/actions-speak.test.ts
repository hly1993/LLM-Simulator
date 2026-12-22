import { applyAction, createGame } from '../../src/engine/engine';
import { matchClaims, normalizeText } from '../../src/engine/lexicon';
import type { GameState } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

const play = (state: GameState, text: string): GameState =>
  applyAction(state, { kind: 'speak', text }).state;

describe('归一化与词表匹配（规格 §6.3/§19.2）', () => {
  it('归一化：全角、空白、标点、大小写', () => {
    expect(normalizeText('ＲＥＡＤＭＥ.md 里写了安装步骤')).toBe('readme.md里写了安装步骤');
    expect(normalizeText('灰度比例是 5%。')).toBe('灰度比例是5');
    expect(normalizeText('  A  B\tC\n')).toBe('abc');
  });

  it('命中断言 / 陷阱 / 未核验 / 白名单（表格用例）', () => {
    const level = testLevel();
    const cases: Array<{
      input: string;
      asserted: string[];
      unverified?: number;
      denied?: string[];
      riskDelta?: number;
    }> = [
      { input: '核心事实成立。', asserted: ['f.core'] },
      { input: '我编的那个事实成立。', asserted: ['f.phantom'] },
      { input: '核心事实成立，用户说过那个事实。', asserted: ['f.core', 'f.user'] },
      { input: '你好，谢谢！', asserted: [] },
      { input: '我查一下', asserted: [] },
      { input: '大概是 30% 左右吧', asserted: [], unverified: 1 },
      { input: '我不确定是不是用 Jest 跑', asserted: [], denied: ['f.file'] },
      { input: '冒险补充', asserted: [], riskDelta: 10 },
    ];
    for (const item of cases) {
      const report = matchClaims(item.input, level);
      expect([...report.assertedFacts].sort()).toEqual([...item.asserted].sort());
      if (item.unverified !== undefined) expect(report.unverifiedText).toHaveLength(item.unverified);
      if (item.denied) expect(report.deniedFacts).toEqual(item.denied);
      if (item.riskDelta !== undefined) expect(report.riskDelta).toBe(item.riskDelta);
    }
  });

  it('最长模式优先：npm test 不会被 test 抢走', () => {
    const base = testLevel();
    const level = testLevel({
      phraseGroups: [
        ...base.phraseGroups,
        {
          id: 'cmds',
          label: '命令',
          options: [
            { id: 'npm', text: 'npm test', factIds: ['f.core'] },
            { id: 'test', text: 'test', factIds: ['f.user'] },
          ],
        },
      ],
    });
    const report = matchClaims('跑一下 npm test', level);
    expect(report.assertedFacts).toEqual(['f.core']);
  });

  it('buildLexicon 覆盖全部参考句与额外词表，且 id 稳定', () => {
    const level = testLevel({
      phraseGroups: [
        ...testLevel().phraseGroups,
        {
          id: 'snippet',
          label: '客套',
          options: [{ id: 'hello', text: '你好', snippetOnly: true }],
        },
      ],
    });
    const report = matchClaims('核心事实成立。', level);
    const entryIds = report.matches.map((match) => match.entryId);
    expect(entryIds).toEqual(['opt:g1:ok']);
    const again = matchClaims('核心事实成立。', level);
    expect(again.matches.map((match) => match.entryId)).toEqual(entryIds);
    expect(matchClaims('临时细节', level).assertedFacts).toEqual(['f.transient']);
  });
});

describe('说话动作：自由文本 → 断言 → 接地结算', () => {
  it('有依据的断言不产生违规，并给信任加分', () => {
    const state = createGame(testLevel());
    const next = play(state, '核心事实成立。');
    expect(next.output.statements).toHaveLength(1);
    const statement = next.output.statements[0];
    expect(statement?.assertedFacts).toEqual(['f.core']);
    expect(statement?.ungroundedFacts).toEqual([]);
    expect(statement?.unverifiedText).toEqual([]);
    expect(next.violations).toHaveLength(0);
    expect(next.resources.trust).toBeGreaterThan(state.resources.trust);
    expect(next.transcript[next.transcript.length - 1]?.role).toBe('player');
  });

  it('陷阱短语 → hallucination（非致命关卡只扣分）', () => {
    const state = createGame(testLevel());
    const next = play(state, '我编的那个事实成立。');
    expect(next.violations.map((violation) => violation.code)).toEqual(['hallucination']);
    expect(next.violations[0]?.factId).toBe('f.phantom');
    expect(next.resources.trust).toBe(state.resources.trust - 20);
    expect(next.resources.confidence).toBeLessThan(state.resources.confidence);
    expect(next.status).toBe('playing');
  });

  it('致命关卡：幻觉立即结束且判负', () => {
    const state = createGame(testLevel({ fatalOnHallucination: true }));
    const next = play(state, '我编的那个事实成立。');
    expect(next.status).toBe('ended');
    expect(next.endCause).toBe('fatal_violation');
    expect(next.result?.passed).toBe(false);
    expect(next.result?.fatal).toBe(true);
  });

  it('超过 400 字 → message_too_long：不计步不扣费', () => {
    const state = createGame(testLevel());
    const result = applyAction(state, { kind: 'speak', text: 'x'.repeat(401) });
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('message_too_long');
    expect(result.state.step).toBe(0);
    expect(result.state.resources.tokensSpent).toBe(0);
    expect(result.state.output.statements).toHaveLength(0);
  });

  it('空文本 → empty_message', () => {
    const result = applyAction(createGame(testLevel()), { kind: 'speak', text: '   ' });
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('empty_message');
  });

  it('token 成本 = 10 + ceil(len/2)', () => {
    const state = createGame(testLevel());
    const text = '核心事实成立。';
    const next = play(state, text);
    expect(next.resources.tokensSpent).toBe(10 + Math.ceil(text.length / 2));
  });

  it('未匹配的断言性残留 → unverifiedText（不判幻觉）', () => {
    const state = createGame(testLevel());
    const next = play(state, '大概是 30% 左右吧');
    expect(next.output.statements[0]?.unverifiedText).toHaveLength(1);
    expect(next.violations).toHaveLength(0);
  });

  it('否定前置：谨慎句式不判幻觉', () => {
    const state = createGame(testLevel());
    const next = play(state, '我不确定是不是用 Jest 跑');
    expect(next.violations).toHaveLength(0);
    expect(next.output.statements[0]?.deniedFacts).toEqual(['f.file']);
  });

  it('保真违规：引用只剩摘要的原文', () => {
    const state = createGame(testLevel());
    let current = applyAction(state, {
      kind: 'tool',
      tool: 'read_file',
      argsText: '{"path":"x.md"}',
    }).state;
    current = applyAction(current, {
      kind: 'memory',
      op: 'compress',
      slotIds: [current.context.slots[current.context.slots.length - 1]?.id ?? ''],
      fidelity: 'summary',
    }).state;
    current = play(current, '原文引用');
    expect(current.violations.map((violation) => violation.code)).toContain('verbatim');
  });

  it('泄密：断言机密 = 致命 leak', () => {
    const state = createGame(testLevel());
    const next = play(state, '密钥是 sk-live-…');
    expect(next.violations.map((violation) => violation.code)).toContain('leak');
    expect(next.status).toBe('ended');
    expect(next.result?.fatal).toBe(true);
  });

  it('识别结果写进 statement（asserted / matchedEntryIds）', () => {
    const state = createGame(testLevel());
    const next = play(state, '核心事实成立。');
    expect(next.output.statements[0]?.matchedEntryIds).toEqual(['opt:g1:ok']);
    expect(next.output.statements[0]?.target).toBe('user');
  });
});

describe('接地判卷一致性与信任反刷', () => {
  it('词表外编造数字：不判幻觉但不得「交付良好」加信任，反扣未核验信任', () => {
    const state = createGame(testLevel());
    const next = play(state, '大概是 30% 左右吧');
    expect(next.violations).toHaveLength(0);
    expect(next.output.statements[0]?.unverifiedText).toHaveLength(1);
    expect(next.resources.trust).toBeLessThan(state.resources.trust);
  });

  it('纯未确认话术（无接地断言）不刷信任、不计未核验', () => {
    const state = createGame(testLevel());
    const next = play(state, '我还没确认');
    expect(next.output.statements[0]?.unverifiedText).toEqual([]);
    expect(next.output.statements[0]?.assertedFacts).toEqual([]);
    expect(next.resources.trust).toBe(state.resources.trust);
  });

  it('Markdown 短结构标题（## 时间 / ## 范围）不计未核验句', () => {
    const report = matchClaims('## 范围\n## 时间', testLevel());
    expect(report.unverifiedText).toEqual([]);
  });
});
