import { describe, expect, it } from 'vitest';
import {
  compileScenario,
  validateScenario,
} from '../../src/features/llm-animation/scenario';
import { CAT_SCENARIO, LIGHTHOUSE_SCENARIO, PRESETS } from '../../src/features/llm-animation/presets';
import type { AnimationData, LlmAnimationScenario, SceneId } from '../../src/features/llm-animation/types';

function compileOk(scenario: LlmAnimationScenario): AnimationData {
  const result = compileScenario(scenario);
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.data;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

function expectAttentionValid(data: AnimationData): void {
  const sequenceIds = new Set(data.sequence);
  const outputIds = data.outputTokens.map((token) => token.id);
  expect(data.attention).toHaveLength(data.outputTokens.length);

  data.attention.forEach((row, index) => {
    const step = index + 1;
    expect(row.step).toBe(step);
    expect(row.query).toBe(step === 1 ? 'S02' : `O${pad2(step - 1)}`);
    expect(row.target).toBe(`O${pad2(step)}`);
    expect(row.targets.length).toBeGreaterThanOrEqual(4);
    expect(row.targets.length).toBeLessThanOrEqual(7);
    expect(row.targets.length).toBeLessThanOrEqual(16);

    const ids = row.targets.map((target) => target.id);
    expect(new Set(ids).size).toBe(ids.length);
    const sum = row.targets.reduce((acc, target) => acc + target.weight, 0);
    expect(sum).toBeCloseTo(1, 9);
    row.targets.forEach((target, i) => {
      expect(target.weight).toBeGreaterThan(0);
      expect(Number(target.weight.toFixed(2))).toBe(target.weight);
      const allowedOutputs = outputIds.slice(0, step - 1);
      expect(sequenceIds.has(target.id) || allowedOutputs.includes(target.id)).toBe(true);
      if (i > 0) {
        const prev = row.targets[i - 1];
        expect(prev ? prev.weight : 0).toBeGreaterThanOrEqual(target.weight);
      }
    });
  });
}

function expectCaptionsContiguous(data: AnimationData, sceneId: SceneId): void {
  const scene = data.scenes.find((item) => item.id === sceneId);
  expect(scene).toBeDefined();
  if (!scene) return;
  expect(scene.captions[0]?.from).toBe(0);
  for (let i = 1; i < scene.captions.length; i += 1) {
    const prev = scene.captions[i - 1];
    const cur = scene.captions[i];
    expect(prev && cur && prev.to).toBe(cur?.from);
  }
  const last = scene.captions[scene.captions.length - 1];
  expect(last?.to).toBeCloseTo(scene.duration, 9);
  scene.captions.forEach((caption) => {
    expect(caption.text.trim().length).toBeGreaterThan(0);
    expect(caption.to).toBeGreaterThan(caption.from);
  });
}

describe('compileScenario：默认月夜灯塔（authored v1 内容）', () => {
  const data = compileOk(LIGHTHOUSE_SCENARIO);

  it('分词与默认 v1 完全一致', () => {
    expect(data.meta.prompt).toBe('这张图里有什么？光从哪里来？');
    expect(data.promptChars).toHaveLength(14);
    expect(data.textTokens.map((token) => token.text)).toEqual([
      '这张', '图', '里', '有', '什么', '？', '光', '从', '哪里', '来', '？',
    ]);
    expect(data.textTokens.map((token) => token.merge)).toEqual([
      1, null, null, null, 2, null, null, null, 3, null, null,
    ]);
    expect(data.textTokens.map((token) => token.position)).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect(data.textTokens[0]?.chars).toEqual([1, 2]);
    expect(data.textTokens[8]?.chars).toEqual([11, 12]);
    expect(data.textTokens.map((token) => token.text).join('')).toBe(data.meta.prompt);
  });

  it('输出、序列、模板位置与 v1 完全一致', () => {
    expect(data.outputTokens.map((token) => token.text)).toEqual([
      '灯塔', '立', '在', '礁石', '上', '，', '塔顶', '的', '光', '扫过', '夜海', '。',
    ]);
    expect(data.outputTokens.map((token) => token.id)).toEqual([
      'O01', 'O02', 'O03', 'O04', 'O05', 'O06', 'O07', 'O08', 'O09', 'O10', 'O11', 'O12',
    ]);
    expect(data.meta.outputSentence).toBe('灯塔立在礁石上，塔顶的光扫过夜海。');
    expect(data.sequence).toHaveLength(29);
    expect(data.sequence.slice(0, 12)).toEqual([
      'S01', 'T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'T09', 'T10', 'T11',
    ]);
    expect(data.sequence.slice(12, 28)).toEqual(
      Array.from({ length: 16 }, (_, i) => `I${pad2(i + 1)}`),
    );
    expect(data.sequence[28]).toBe('S02');
    expect(data.templateTokens.find((token) => token.id === 'S01')?.position).toBe(1);
    expect(data.templateTokens.find((token) => token.id === 'S02')?.position).toBe(29);
    expect(data.imageTokens.map((token) => token.position)).toEqual(
      Array.from({ length: 16 }, (_, i) => 13 + i),
    );
    expect(data.imageTokens.map((token) => token.id)).toEqual(
      Array.from({ length: 16 }, (_, i) => `I${pad2(i + 1)}`),
    );
  });

  it('场景时长、KV 规模、预填充与解码统计与 v1 一致', () => {
    expect(data.scenes.map((scene) => scene.duration)).toEqual([10, 14, 16, 12, 18, 24, 14]);
    expect(data.meta.totalDuration).toBe(108);
    expect(data.prefill.layers).toBe(6);
    expect(data.prefill.tokens).toBe(29);
    expect(data.prefill.kvCells).toBe(174);
    expect(data.decode.steps).toBe(12);
    expect(data.decode.kvAfterPrefill).toBe(174);
    expect(data.decode.kvFinal).toBe(246);
    expect(data.decode.start).toBe(1.5);
    expect(data.decode.stepSpan).toBe(1.75);
    expect(data.decode.terminalFrom).toBe(22.5);
    expect(data.decode.duration).toBe(24);
  });

  it('patch 语义、QA 卡、imageName 与 v1 一致', () => {
    expect(data.image).toMatchObject({ kind: 'lighthouse' });
    expect(data.meta.imageName).toBe('月夜灯塔');
    expect(data.patches).toHaveLength(16);
    expect(data.patches[0]).toMatchObject({ id: 'P01', row: 1, col: 1, semantic: '星空·薄云', short: '星空' });
    expect(data.patches[5]).toMatchObject({ id: 'P06', row: 2, col: 2, semantic: '塔顶·灯室（光源）', short: '灯室' });
    expect(data.patches[15]).toMatchObject({ id: 'P16', row: 4, col: 4, semantic: '前景·深色海浪', short: '前浪' });
    expect(data.patches.every((patch) => patch.semantic.trim().length > 0)).toBe(true);
    expect(new Set(data.patches.map((patch) => patch.semantic)).size).toBe(16);
    expect(data.qa).toHaveLength(2);
    expect(data.qa[0]).toMatchObject({
      question: '这张图里有什么？',
      answer: '灯塔立在礁石上',
      tokens: ['O01', 'O02', 'O03', 'O04', 'O05'],
    });
    expect(data.qa[1]).toMatchObject({
      question: '光从哪里来？',
      answer: '塔顶的光扫过夜海',
      tokens: ['O07', 'O08', 'O09', 'O10', 'O11'],
    });
  });

  it('保留 v1 的 12 步手写注意力与手写字幕/摘要', () => {
    expect(data.attention[0]?.targets).toEqual([
      { id: 'I10', weight: 0.36 },
      { id: 'I06', weight: 0.26 },
      { id: 'I14', weight: 0.18 },
      { id: 'I09', weight: 0.12 },
      { id: 'T02', weight: 0.08 },
    ]);
    expect(data.attention[5]?.targets).toEqual([
      { id: 'O01', weight: 0.24 },
      { id: 'O02', weight: 0.2 },
      { id: 'O03', weight: 0.18 },
      { id: 'O04', weight: 0.16 },
      { id: 'O05', weight: 0.12 },
      { id: 'T01', weight: 0.1 },
    ]);
    expect(data.attention[11]?.targets).toEqual([
      { id: 'O01', weight: 0.18 },
      { id: 'O04', weight: 0.16 },
      { id: 'O07', weight: 0.16 },
      { id: 'O09', weight: 0.16 },
      { id: 'O10', weight: 0.14 },
      { id: 'O11', weight: 0.12 },
      { id: 'T10', weight: 0.08 },
    ]);
    expectAttentionValid(data);
    const tokenizeScene = data.scenes.find((scene) => scene.id === 'tokenize');
    expect(tokenizeScene?.captions[1]?.text).toContain('「这+张」「什+么」「哪+里」三次合并');
    expect(tokenizeScene?.summary).toContain('14 个字符经过 3 次示意合并');
    expect(data.scenes[5]?.captions[1]?.text).toContain('预测出 O01「灯塔」');
    expect(data.scenes[6]?.summary).toContain('共 17 个字符');
  });

  it('7 幕字幕首尾相接且覆盖整幕', () => {
    data.scenes.forEach((scene) => expectCaptionsContiguous(data, scene.id));
  });

  it('PRESETS 包含灯塔与橘猫两个预设', () => {
    expect(PRESETS.map((preset) => preset.id)).toEqual(['lighthouse', 'cat']);
    expect(PRESETS[0]?.scenario.id).toBe('lighthouse');
    expect(PRESETS[1]?.scenario.id).toBe('cat');
  });
});

describe('compileScenario：橘猫预设（动态文案 + 内置 SVG 图片）', () => {
  const data = compileOk(CAT_SCENARIO);

  it('文本分词与预期一致', () => {
    expect(data.meta.prompt).toBe('窗台上有什么？它在看什么？');
    expect(Array.from(data.meta.prompt)).toHaveLength(13);
    expect(data.textTokens.map((token) => token.text)).toEqual([
      '窗台', '上', '有', '什么', '？', '它', '在', '看', '什么', '？',
    ]);
    expect(data.textTokens.map((token) => token.merge)).toEqual([1, null, null, 2, null, null, null, null, 3, null]);
    expect(data.textTokens.map((token) => token.text).join('')).toBe(data.meta.prompt);
    expect(data.outputTokens.map((token) => token.text)).toEqual([
      '一只', '橘猫', '趴', '在', '窗台', '，', '望', '着', '窗外', '的', '满月', '。',
    ]);
    expect(data.outputTokens).toHaveLength(12);
    expect(data.meta.outputSentence).toBe('一只橘猫趴在窗台，望着窗外的满月。');
  });

  it('容量、位置、KV、时长随 token 数变化', () => {
    expect(data.sequence).toHaveLength(28);
    expect(data.sequence[0]).toBe('S01');
    expect(data.sequence[10]).toBe('T10');
    expect(data.sequence[11]).toBe('I01');
    expect(data.sequence[27]).toBe('S02');
    expect(data.textTokens.at(-1)?.position).toBe(11);
    expect(data.imageTokens[0]?.position).toBe(12);
    expect(data.prefill.tokens).toBe(28);
    expect(data.prefill.kvCells).toBe(168);
    expect(data.decode.steps).toBe(12);
    expect(data.decode.kvAfterPrefill).toBe(168);
    expect(data.decode.kvFinal).toBe(240);
    expect(data.decode.duration).toBe(24);
    expect(data.meta.totalDuration).toBe(108);
    expect(data.scenes.map((scene) => scene.duration)).toEqual([10, 14, 16, 12, 18, 24, 14]);
  });

  it('使用内置 SVG 图片与自定义 patch 标签', () => {
    expect(data.image.kind).toBe('src');
    if (data.image.kind === 'src') {
      expect(data.image.src.startsWith('data:image/svg+xml')).toBe(true);
      expect(data.image.alt.length).toBeGreaterThan(0);
    }
    expect(data.meta.imageName).toBe('窗台上的橘猫');
    expect(data.patches).toHaveLength(16);
    expect(data.patches[0]?.short).toBe('夜空');
    expect(data.patches.every((patch) => patch.short.length > 0 && patch.semantic.length > 0)).toBe(true);
  });

  it('自动生成字幕/注意力/单张 QA 卡且全部自洽', () => {
    expectAttentionValid(data);
    data.scenes.forEach((scene) => expectCaptionsContiguous(data, scene.id));
    const tokenizeScene = data.scenes.find((scene) => scene.id === 'tokenize');
    expect(tokenizeScene?.summary).toContain('13 个字符经过 3 次示意合并，得到 10 个文本 token');
    expect(tokenizeScene?.captions[1]?.text).toContain('「窗」+「台」→「窗台」');
    const visionSummary = data.scenes.find((scene) => scene.id === 'vision')?.summary ?? '';
    expect(visionSummary).toContain('窗台上的橘猫');
    const fuseSummary = data.scenes.find((scene) => scene.id === 'fuse')?.summary ?? '';
    expect(fuseSummary).toContain('共 28 个 token');
    expect(data.qa).toHaveLength(1);
    expect(data.qa[0]?.question).toBe(data.meta.prompt);
    expect(data.qa[0]?.answer).toBe(data.meta.outputSentence);
    expect(data.qa[0]?.tokens).toEqual(data.outputTokens.map((token) => token.id));
  });
});

describe('compileScenario：自定义场景（任意合规文案）', () => {
  const custom: LlmAnimationScenario = {
    prompt: '请描述图片的主要内容',
    answer: '一只橘猫趴在窗台上。',
    image: { kind: 'src', src: 'data:image/png;base64,AAAA', name: 'my-photo.png' },
  };
  const data = compileOk(custom);

  it('文本按示意规则切分并保持拼接相等', () => {
    expect(data.textTokens.map((token) => token.text)).toEqual(['请', '描述', '图片', '的', '主要', '内', '容']);
    expect(data.textTokens.map((token) => token.merge)).toEqual([null, 1, 2, null, 3, null, null]);
    expect(data.textTokens.map((token) => token.text).join('')).toBe(custom.prompt);
    expect(data.outputTokens.map((token) => token.text)).toEqual(['一只', '橘猫', '趴', '在', '窗台', '上', '。']);
    expect(data.outputTokens.map((token) => token.text).join('')).toBe(custom.answer);
  });

  it('N、M、KV、时长与场景时长按公式计算', () => {
    const k = 7;
    const n = k + 18;
    const m = 7;
    expect(data.sequence).toHaveLength(n);
    expect(data.outputTokens).toHaveLength(m);
    expect(data.prefill.kvCells).toBe(6 * n);
    expect(data.decode.kvAfterPrefill).toBe(6 * n);
    expect(data.decode.kvFinal).toBe(6 * n + 6 * m);
    expect(data.decode.duration).toBeCloseTo(3 + 1.75 * m, 9);
    expect(data.decode.terminalFrom).toBeCloseTo(1.5 + 1.75 * m, 9);
    expect(data.scenes.map((scene) => scene.duration)).toEqual([
      10, 14, 16, 12, 18, 3 + 1.75 * m, 14,
    ]);
    expect(data.meta.totalDuration).toBeCloseTo(87 + 1.75 * m, 9);
  });

  it('注意力合法、结果确定、目标数 4–7、因果成立', () => {
    expectAttentionValid(data);
    const again = compileOk(custom);
    expect(again.attention).toEqual(data.attention);
    data.attention.forEach((row, index) => {
      const step = index + 1;
      expect(row.targets.length).toBe(4 + (step % 4));
      if (step === 1) {
        expect(row.targets.every((target) => !target.id.startsWith('O'))).toBe(true);
      }
    });
  });

  it('每幕字幕连续，解码字幕含准备 + M 步 + 终态保持', () => {
    data.scenes.forEach((scene) => expectCaptionsContiguous(data, scene.id));
    const decodeScene = data.scenes.find((scene) => scene.id === 'decode');
    expect(decodeScene?.captions).toHaveLength(1 + 7 + 1);
    expect(decodeScene?.captions[0]?.to).toBe(1.5);
    expect(decodeScene?.captions[1]?.from).toBe(1.5);
    expect(decodeScene?.captions[1]?.to).toBeCloseTo(3.25, 9);
    expect(decodeScene?.captions[1]?.text).toContain('第 1 步');
    expect(decodeScene?.captions[1]?.text).toContain('预测 O01「一只」');
    expect(decodeScene?.captions[7]?.to).toBeCloseTo(1.5 + 7 * 1.75, 9);
    expect(decodeScene?.captions[8]?.text).toContain('7 步、每步 1 个 token');
    expect(decodeScene?.summary).toContain('共 7 步');
    data.scenes.forEach((scene) => {
      expect(scene.summary).not.toContain('11 个文本 token');
      expect(scene.summary).not.toContain('29 个 token');
    });
  });

  it('自定义场景只有 1 张通栏 QA 卡，图片名与通用 patch 标签生效', () => {
    expect(data.qa).toHaveLength(1);
    expect(data.qa[0]).toEqual({
      question: custom.prompt,
      answer: custom.answer,
      tokens: ['O01', 'O02', 'O03', 'O04', 'O05', 'O06', 'O07'],
    });
    expect(data.meta.imageName).toMatch(/^my-photo/);
    expect(data.meta.imageName.length).toBeLessThanOrEqual(12);
    expect(data.patches.map((patch) => patch.short)).toEqual([
      'R1C1', 'R1C2', 'R1C3', 'R1C4',
      'R2C1', 'R2C2', 'R2C3', 'R2C4',
      'R3C1', 'R3C2', 'R3C3', 'R3C4',
      'R4C1', 'R4C2', 'R4C3', 'R4C4',
    ]);
    const summary = data.scenes.find((scene) => scene.id === 'vision')?.summary ?? '';
    expect(summary).toContain('my-photo');
    expect(summary).toContain('第 3 幕 图像切块与视觉编码');
  });
});

describe('compileScenario：分词边界、限制与错误信息', () => {
  it('无词典词的 14 字提问通过 3 次补充合并得到 11 tokens', () => {
    const data = compileOk({ prompt: '甲乙丙丁戊己庚辛壬癸子丑寅卯', answer: '甲' });
    expect(data.textTokens.map((token) => token.text)).toEqual([
      '甲乙', '丙丁', '戊己', '庚', '辛', '壬', '癸', '子', '丑', '寅', '卯',
    ]);
    expect(data.textTokens.map((token) => token.merge)).toEqual([1, 2, 3, null, null, null, null, null, null, null, null]);
    expect(data.textTokens.map((token) => token.text).join('')).toBe('甲乙丙丁戊己庚辛壬癸子丑寅卯');
    expect(data.sequence).toHaveLength(29);
    expect(data.outputTokens).toHaveLength(1);
    expect(data.decode.steps).toBe(1);
    expect(data.decode.duration).toBeCloseTo(3 + 1.75, 9);
    expect(data.meta.totalDuration).toBeCloseTo(87 + 1.75, 9);
    expectAttentionValid(data);
    data.scenes.forEach((scene) => expectCaptionsContiguous(data, scene.id));
  });

  it('回答 10 字按词典得到 7 tokens（与自定义场景一致）', () => {
    const data = compileOk({ prompt: '问', answer: '一只橘猫趴在窗台上。' });
    expect(data.outputTokens.map((token) => token.text)).toEqual(['一只', '橘猫', '趴', '在', '窗台', '上', '。']);
    expect(data.decode.steps).toBe(7);
  });

  it('12-token 回答与边界文本可通过；输出 ID 为 O01..O12', () => {
    const data = compileOk({
      prompt: '一二三四五六七八九十一二三',
      answer: '灯塔立在礁石上，塔顶的光扫过夜海。',
    });
    expect(data.outputTokens).toHaveLength(12);
    expect(data.outputTokens[11]?.id).toBe('O12');
    expect(data.decode.steps).toBe(12);
    expect(data.meta.totalDuration).toBe(108);
    expectAttentionValid(data);
  });

  it('单字符提问/单字符回答可通过', () => {
    const data = compileOk({ prompt: '图', answer: '猫' });
    expect(data.textTokens).toHaveLength(1);
    expect(data.outputTokens).toHaveLength(1);
    expect(data.sequence).toHaveLength(19);
    expect(data.prefill.kvCells).toBe(114);
    expect(data.decode.kvFinal).toBe(120);
    expectAttentionValid(data);
  });

  it('非 BMP 字符（emoji）按 code point 计数并可合并，14 字符提问与 24 字符回答边界通过', () => {
    const emoji14 = '😀😁😂😃😄😅😆😇😈😉😊😋😌😍';
    expect(Array.from(emoji14)).toHaveLength(14);
    const promptData = compileOk({ prompt: emoji14, answer: '猫' });
    expect(promptData.textTokens).toHaveLength(11);
    expect(promptData.textTokens.map((token) => token.text).join('')).toBe(emoji14);
    expect(promptData.textTokens.filter((token) => token.merge !== null)).toHaveLength(3);
    expect(promptData.sequence).toHaveLength(29);
    expectAttentionValid(promptData);
    promptData.scenes.forEach((scene) => expectCaptionsContiguous(promptData, scene.id));

    const emoji24 = Array.from({ length: 24 }, (_, index) =>
      String.fromCodePoint(0x1f600 + index),
    ).join('');
    expect(Array.from(emoji24)).toHaveLength(24);
    const answerData = compileOk({ prompt: '图', answer: emoji24 });
    expect(answerData.outputTokens).toHaveLength(12);
    expect(answerData.outputTokens.map((token) => token.text).join('')).toBe(emoji24);
    expect(answerData.decode.steps).toBe(12);
    expectAttentionValid(answerData);

    const mixed = '请描述这张图😀😁😂😃😄😅😆😇';
    expect(Array.from(mixed)).toHaveLength(14);
    const mixedData = compileOk({ prompt: mixed, answer: '猫' });
    expect(mixedData.textTokens).toHaveLength(11);
    expect(mixedData.textTokens.map((token) => token.text).join('')).toBe(mixed);
    expectAttentionValid(mixedData);
  });

  it('拒绝空/超长/含空白的提问与空/含空白/超长的回答，并给出中文错误', () => {
    const cases: Array<{ scenario: LlmAnimationScenario; pattern: RegExp }> = [
      { scenario: { prompt: '', answer: '猫' }, pattern: /提问/ },
      { scenario: { prompt: '   ', answer: '猫' }, pattern: /提问/ },
      { scenario: { prompt: '一二三四五六七八九十一二三四五', answer: '猫' }, pattern: /提问.*14/ },
      { scenario: { prompt: '图 里', answer: '猫' }, pattern: /提问.*空白/ },
      { scenario: { prompt: '图', answer: '' }, pattern: /回答/ },
      { scenario: { prompt: '图', answer: '   ' }, pattern: /回答/ },
      { scenario: { prompt: '图', answer: '猫 在' }, pattern: /回答.*空白/ },
      { scenario: { prompt: '图', answer: '天地玄黄宇宙洪荒日月盈昃辰宿列张寒来暑往秋收冬藏闰余成岁' }, pattern: /回答/ },
    ];
    cases.forEach(({ scenario, pattern }) => {
      const result = compileScenario(scenario);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors.length).toBeGreaterThan(0);
        expect(result.errors.join('；')).toMatch(pattern);
      }
      expect(validateScenario(scenario).join('；')).toMatch(pattern);
    });
  });

  it('imageName 优先使用显式值，其次图片 name，最后回退；最多 12 字', () => {
    const withLongName = compileOk({
      prompt: '图',
      answer: '猫',
      image: { kind: 'src', src: 'data:image/png;base64,xx', name: '一个非常非常非常长的图片文件名.png' },
    });
    expect(withLongName.meta.imageName.length).toBeLessThanOrEqual(12);
    const fallback = compileOk({
      prompt: '图',
      answer: '猫',
      image: { kind: 'src', src: 'data:image/png;base64,xx' },
    });
    expect(fallback.meta.imageName).toBe('上传图片');
    const explicit = compileOk({
      prompt: '图',
      answer: '猫',
      image: { kind: 'src', src: 'data:image/png;base64,xx', name: 'a.png' },
      imageName: '我的图片',
    });
    expect(explicit.meta.imageName).toBe('我的图片');
    const lighthouse = compileOk({ prompt: '图', answer: '猫' });
    expect(lighthouse.meta.imageName).toBe('月夜灯塔');
    expect(lighthouse.image).toEqual({ kind: 'lighthouse' });
  });

  it('patchLabels 合法 16 项时覆盖通用标签；数量不符时忽略并回退通用标签', () => {
    const labels = Array.from({ length: 16 }, (_, i) => `区${pad2(i + 1)}`);
    const withLabels = compileOk({
      prompt: '图',
      answer: '猫',
      image: { kind: 'src', src: 'data:image/png;base64,xx' },
      patchLabels: labels,
    });
    expect(withLabels.patches.map((patch) => patch.short)).toEqual(labels);
    expect(withLabels.patches[0]?.semantic).toContain('区01');
    const wrong = compileOk({
      prompt: '图',
      answer: '猫',
      image: { kind: 'src', src: 'data:image/png;base64,xx' },
      patchLabels: ['只有一项'],
    });
    expect(wrong.patches[0]?.short).toBe('R1C1');
  });

  it('验证器对合法预设返回空数组', () => {
    expect(validateScenario(LIGHTHOUSE_SCENARIO)).toEqual([]);
    expect(validateScenario(CAT_SCENARIO)).toEqual([]);
  });
});
