import { LIGHTHOUSE_AUTHORED } from './lighthouseAuthored';
import {
  ANSWER_MAX_CHARS,
  ANSWER_MAX_TOKENS,
  PROMPT_MAX_CHARS,
  PROMPT_MAX_TOKENS,
  buildSegments,
  charCount,
  pad2,
} from './tokenize';
import type {
  AnimationData,
  AttentionStep,
  AttentionTarget,
  AuthoredScript,
  Caption,
  CompileResult,
  DecodeSubBeats,
  ImageToken,
  LlmAnimationScenario,
  OutputToken,
  Patch,
  QaCard,
  ResolvedScenarioImage,
  SceneData,
  SceneId,
  TemplateToken,
  TextToken,
} from './types';

const META_TITLE = '多模态大模型如何读懂一张图';
const META_SUBTITLE = 'MULTIMODAL INFERENCE · 示意动画';
const META_VERSION = '1.0.0';
const DISCLAIMER_SHORT = '示意演示 · 非真实模型数据';
const DISCLAIMER_LONG = '示意动画 · 层数 / 维度 / patch 数 / 权重均为教学简化';

const SCENE_BASE: ReadonlyArray<{
  number: number;
  id: SceneId;
  title: string;
  short: string;
}> = [
  { number: 1, id: 'input', title: '双模态输入', short: '输入' },
  { number: 2, id: 'tokenize', title: '文本分词', short: '分词' },
  { number: 3, id: 'vision', title: '图像切块与视觉编码', short: '视觉编码' },
  { number: 4, id: 'fuse', title: '嵌入合流', short: '合流' },
  { number: 5, id: 'prefill', title: '预填充', short: '预填充' },
  { number: 6, id: 'decode', title: '自回归解码', short: '解码' },
  { number: 7, id: 'output', title: '输出还原', short: '输出' },
];

const FIXED_DURATIONS: Record<Exclude<SceneId, 'decode'>, number> = {
  input: 10,
  tokenize: 14,
  vision: 16,
  fuse: 12,
  prefill: 18,
  output: 14,
};

const DECODE_START = 1.5;
const DECODE_STEP_SPAN = 1.75;
const DECODE_HOLD = 1.5;
const KV_LAYERS = 6;
const KV_PER_STEP = 6;
const SUB_BEATS: DecodeSubBeats = { a: 0, b: 0.35, c: 0.9, d: 1.35, e: 1.6, end: 1.75 };
const PREFILL_TEMPLATE = {
  layers: KV_LAYERS,
  waveStart: 3,
  layerSpan: 1,
  waveSpan: 6,
  cellWidth: 11,
  cellHeight: 30,
  cellPitchX: 13,
  cellPitchY: 38,
} as const;

const PROMPT_MAX_MERGES = 3;

export const SCENARIO_ERRORS = {
  promptEmpty: '提问不能为空。',
  promptWhitespace: '提问不能包含空白字符（空格或换行）。',
  answerEmpty: '回答不能为空。',
  answerWhitespace: '回答不能包含空白字符（空格或换行）。',
  imageEmpty: '图片来源不能为空。',
} as const;

interface NormalizedScenario {
  errors: string[];
  prompt: string;
  answer: string;
  image: ResolvedScenarioImage;
  imageName: string;
  patchLabels?: string[];
  authored?: AuthoredScript;
}

function trimString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function truncateChars(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max).join('');
}

export function sanitizeImageName(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const base = trimmed.split(/[\\/]/).pop() ?? trimmed;
  const withoutExt = base.replace(/\.[A-Za-z0-9]{1,5}$/u, '').trim();
  const source = withoutExt || base;
  const clipped = truncateChars(source, 12).trim();
  return clipped || fallback;
}

function resolveImage(scenario: LlmAnimationScenario, authored?: AuthoredScript): {
  image: ResolvedScenarioImage;
  imageName: string;
} {
  const raw = scenario.image ?? { kind: 'lighthouse' as const };
  if (raw.kind === 'lighthouse') {
    const explicit = trimString(scenario.imageName);
    const authoredName = trimString(authored?.imageName);
    const imageName = sanitizeImageName(explicit || authoredName || '月夜灯塔', '月夜灯塔');
    return { image: { kind: 'lighthouse' }, imageName };
  }
  const explicit = trimString(scenario.imageName);
  const rawName = trimString(raw.name);
  const fallback = '上传图片';
  const imageName = sanitizeImageName(explicit || rawName || fallback, fallback);
  const alt = trimString(raw.alt) || explicit || rawName || '自定义图片';
  const name = rawName || imageName;
  return { image: { kind: 'src', src: raw.src.trim(), alt, name }, imageName };
}

function normalizeScenario(scenario: LlmAnimationScenario): NormalizedScenario {
  const errors: string[] = [];
  const authored = scenario.authored;
  const prompt = trimString(scenario.prompt);
  const answer = trimString(scenario.answer);

  if (!prompt) {
    errors.push(SCENARIO_ERRORS.promptEmpty);
  } else if (/\s/u.test(prompt)) {
    errors.push(SCENARIO_ERRORS.promptWhitespace);
  } else if (charCount(prompt) > PROMPT_MAX_CHARS) {
    errors.push(`提问过长：最多 ${PROMPT_MAX_CHARS} 个字符（当前 ${charCount(prompt)} 个）。`);
  }

  if (!answer) {
    errors.push(SCENARIO_ERRORS.answerEmpty);
  } else if (/\s/u.test(answer)) {
    errors.push(SCENARIO_ERRORS.answerWhitespace);
  } else if (charCount(answer) > ANSWER_MAX_CHARS) {
    errors.push(`回答过长：最多 ${ANSWER_MAX_CHARS} 个字符（当前 ${charCount(answer)} 个）。`);
  }

  const rawImage = scenario.image ?? { kind: 'lighthouse' as const };
  if (rawImage.kind === 'src' && !trimString(rawImage.src)) {
    errors.push(SCENARIO_ERRORS.imageEmpty);
  }

  const resolved = resolveImage(scenario, authored);
  const labels =
    Array.isArray(scenario.patchLabels) && scenario.patchLabels.length === 16
      ? scenario.patchLabels.map((label) => (typeof label === 'string' ? label.trim() : ''))
      : undefined;
  const patchLabels = labels && labels.every((label) => label.length > 0) ? labels : undefined;

  return {
    errors,
    prompt,
    answer,
    image: resolved.image,
    imageName: resolved.imageName,
    patchLabels,
    authored,
  };
}

/** 校验场景能否编译；返回中文错误数组（空数组表示通过）。 */
export function validateScenario(scenario: LlmAnimationScenario): string[] {
  const normalized = normalizeScenario(scenario);
  if (normalized.errors.length > 0) return [...normalized.errors];
  const result = buildData(normalized);
  return result.ok ? [] : result.errors;
}

/** 编译场景为 7 幕动画数据；失败时给出可展示的中文错误列表。 */
export function compileScenario(scenario: LlmAnimationScenario): CompileResult {
  const normalized = normalizeScenario(scenario);
  if (normalized.errors.length > 0) {
    return { ok: false, errors: [...normalized.errors] };
  }
  const result = buildData(normalized);
  if (result.ok) deepFreeze(result.data);
  return result;
}

/** 编译结果是只读数据：递归冻结，保证 handle.getData() 的宿主/测试无法篡改内部状态。 */
function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function clampWeight(weight: number): number {
  return Math.round(weight * 100) / 100;
}

function validateAttentionRows(
  attention: AttentionStep[],
  outputTokens: OutputToken[],
  sequence: string[],
  label: string,
): string[] {
  const errors: string[] = [];
  const steps = outputTokens.length;
  const sequenceIds = new Set(sequence);
  const outputIds = outputTokens.map((token) => token.id);
  if (attention.length !== steps) {
    errors.push(`${label}应有 ${steps} 行（当前 ${attention.length} 行）。`);
    return errors;
  }
  for (let index = 0; index < attention.length; index += 1) {
    const row = attention[index];
    const step = index + 1;
    if (!row) {
      errors.push(`${label}第 ${step} 行缺失。`);
      continue;
    }
    const expectedQuery = step === 1 ? 'S02' : `O${pad2(step - 1)}`;
    const expectedTarget = `O${pad2(step)}`;
    if (row.step !== step) errors.push(`${label}第 ${step} 行 step 应为 ${step}。`);
    if (row.query !== expectedQuery) errors.push(`${label}第 ${step} 行 query 应为 ${expectedQuery}。`);
    if (row.target !== expectedTarget) errors.push(`${label}第 ${step} 行 target 应为 ${expectedTarget}。`);
    if (row.targets.length < 4 || row.targets.length > 7) {
      errors.push(`${label}第 ${step} 行目标数应在 4–7 之间。`);
    }
    const ids = row.targets.map((target) => target.id);
    if (new Set(ids).size !== ids.length) errors.push(`${label}第 ${step} 行目标 id 重复。`);
    const allowedOutputs = outputIds.slice(0, step - 1);
    let sum = 0;
    let prevWeight = Number.POSITIVE_INFINITY;
    row.targets.forEach((target) => {
      if (!sequenceIds.has(target.id) && !allowedOutputs.includes(target.id)) {
        errors.push(`${label}第 ${step} 行引用了不存在的因果目标 ${target.id}。`);
      }
      if (!(target.weight > 0)) errors.push(`${label}第 ${step} 行权重必须为正数。`);
      if (Number(target.weight.toFixed(2)) !== target.weight) {
        errors.push(`${label}第 ${step} 行权重必须为两位小数。`);
      }
      if (target.weight > prevWeight) errors.push(`${label}第 ${step} 行权重未按降序排列。`);
      prevWeight = target.weight;
      sum += target.weight;
    });
    if (Math.abs(sum - 1) > 1e-9) errors.push(`${label}第 ${step} 行权重和不为 1.00（当前 ${sum}）。`);
  }
  return errors;
}

const WEIGHT_PATTERNS: Record<number, number[]> = {
  4: [36, 28, 22, 14],
  5: [32, 26, 18, 14, 10],
  6: [28, 22, 18, 14, 10, 8],
  7: [26, 20, 16, 14, 10, 8, 6],
};

function stableHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededShuffle(length: number, seed: number): number[] {
  const items = Array.from({ length }, (_, index) => index);
  let state = (seed || 1) >>> 0;
  for (let i = items.length - 1; i > 0; i -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const a = items[i];
    const b = items[j];
    if (a !== undefined && b !== undefined) {
      items[i] = b;
      items[j] = a;
    }
  }
  return items;
}

function generateAttention(
  prompt: string,
  textTokens: TextToken[],
  imageTokens: ImageToken[],
  outputTokens: OutputToken[],
): AttentionStep[] {
  const k = textTokens.length;
  const steps = outputTokens.length;
  const result: AttentionStep[] = [];
  for (let step = 1; step <= steps; step += 1) {
    const out = outputTokens[step - 1];
    const outText = out?.text ?? '';
    const count = 4 + (step % 4);
    const seed = stableHash(`${prompt}|${outText}|${step}`);
    const maxPrev = Math.max(0, step - 1);
    const prevCount = step > 1 ? Math.min(2, maxPrev, count - 2) : 0;
    const prevIds: string[] = [];
    for (let p = 1; p <= prevCount; p += 1) {
      const prevToken = outputTokens[step - 1 - p];
      if (prevToken) prevIds.push(prevToken.id);
    }
    const remaining = count - prevIds.length;
    const textCount = k > 0 && remaining >= 3 ? 1 : 0;
    const imageCount = remaining - textCount;

    const textOrder = seededShuffle(k, seed ^ 0x9e3779b9);
    const imageOrder = seededShuffle(imageTokens.length, stableHash(`${seed}|image`));
    const textIds = textOrder.slice(0, textCount).map((index) => textTokens[index]?.id).filter((id): id is string => Boolean(id));
    const imageIds = imageOrder.slice(0, imageCount).map((index) => imageTokens[index]?.id).filter((id): id is string => Boolean(id));

    const ids = [...prevIds, ...textIds, ...imageIds];
    const pattern = WEIGHT_PATTERNS[count] ?? WEIGHT_PATTERNS[5] ?? [];
    const weighted: AttentionTarget[] = ids.map((id, index) => ({
      id,
      weight: clampWeight((pattern[index] ?? 0) / 100),
    }));
    weighted.sort((a, b) => b.weight - a.weight);
    result.push({
      step,
      query: step === 1 ? 'S02' : `O${pad2(step - 1)}`,
      target: out?.id ?? `O${pad2(step)}`,
      targets: weighted,
    });
  }
  return result;
}

function resolvePatches(
  image: ResolvedScenarioImage,
  normalized: NormalizedScenario,
  authored?: AuthoredScript,
): Patch[] {
  const rows = [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4];
  const cols = [1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4];
  const authoredPatches =
    authored?.patches && authored.patches.length === 16
      ? authored.patches.map(({ semantic, short }) => ({
          semantic: semantic.trim(),
          short: short.trim(),
        }))
      : null;
  const validAuthored =
    authoredPatches && authoredPatches.every((patch) => patch.semantic && patch.short)
      ? authoredPatches
      : null;
  const labeled =
    normalized.patchLabels && normalized.patchLabels.length === 16
      ? normalized.patchLabels.map((label) => ({ semantic: label, short: label }))
      : null;
  const lighthouseDefaults =
    image.kind === 'lighthouse' && LIGHTHOUSE_AUTHORED.patches?.length === 16
      ? LIGHTHOUSE_AUTHORED.patches
      : null;

  return rows.map((row, index) => {
    const col = cols[index] ?? 1;
    const meta =
      validAuthored?.[index] ??
      labeled?.[index] ??
      (image.kind === 'lighthouse' ? lighthouseDefaults?.[index] : null) ?? {
        semantic: `第 ${row} 行 · 第 ${col} 列`,
        short: `R${row}C${col}`,
      };
    return {
      id: `P${pad2(index + 1)}`,
      row,
      col,
      semantic: meta.semantic,
      short: meta.short,
    };
  });
}

function isContiguousCaptions(captions: Caption[], duration: number): boolean {
  if (!Array.isArray(captions) || captions.length === 0) return false;
  if (Math.abs((captions[0]?.from ?? -1) - 0) > 1e-9) return false;
  for (let i = 0; i < captions.length; i += 1) {
    const caption = captions[i];
    if (!caption) return false;
    if (!(caption.to > caption.from)) return false;
    if (!caption.text || !caption.text.trim()) return false;
    if (i > 0) {
      const prev = captions[i - 1];
      if (!prev || Math.abs(prev.to - caption.from) > 1e-9) return false;
    }
  }
  const last = captions[captions.length - 1];
  return Boolean(last && Math.abs(last.to - duration) <= 1e-9);
}

function cloneCaptions(captions: Caption[]): Caption[] {
  return captions.map((caption) =>
    caption.hot === undefined
      ? { from: caption.from, to: caption.to, text: caption.text }
      : { from: caption.from, to: caption.to, text: caption.text, hot: caption.hot },
  );
}

function cloneAttention(attention: AttentionStep[]): AttentionStep[] {
  return attention.map((row) => ({
    step: row.step,
    query: row.query,
    target: row.target,
    targets: row.targets.map((target) => ({ id: target.id, weight: target.weight })),
  }));
}

function stripTrailingPunctuation(text: string): string {
  return text.replace(/[。！？!?，,；;：:]+$/u, '');
}

function formatDurationLabel(seconds: number): string {
  return Number.isInteger(seconds) ? String(seconds) : String(Math.round(seconds * 100) / 100);
}

interface BuildContext {
  normalized: NormalizedScenario;
  promptChars: string[];
  textTokens: TextToken[];
  imageTokens: ImageToken[];
  outputTokens: OutputToken[];
  templateTokens: TemplateToken[];
  sequence: string[];
  attention: AttentionStep[];
  qa: QaCard[];
  patches: Patch[];
  image: ResolvedScenarioImage;
  imageName: string;
  totalDuration: number;
  durations: Record<SceneId, number>;
}

function buildData(normalized: NormalizedScenario): CompileResult {
  const { prompt, answer, image, imageName, authored } = normalized;
  const errors: string[] = [];
  const promptChars = Array.from(prompt);
  const answerChars = Array.from(answer);

  const promptSegments = buildSegments(promptChars, {
    maxMerges: PROMPT_MAX_MERGES,
    maxTokens: PROMPT_MAX_TOKENS,
  });
  if (promptSegments.length > PROMPT_MAX_TOKENS) {
    errors.push(`提问过长：最多 ${PROMPT_MAX_TOKENS} 个文本 token（当前 ${promptSegments.length} 个），请精简提问。`);
  }
  const answerSegments = buildSegments(answerChars, {
    maxMerges: answerChars.length,
    maxTokens: ANSWER_MAX_TOKENS,
  });
  if (answerSegments.length > ANSWER_MAX_TOKENS) {
    errors.push(`回答过长：最多 ${ANSWER_MAX_TOKENS} 个 token（当前 ${answerSegments.length} 个），请精简回答。`);
  }
  if (errors.length > 0) return { ok: false, errors };

  let mergeCounter = 0;
  const textTokens: TextToken[] = promptSegments.map((segment, index) => {
    let merge: number | null = null;
    if (segment.chars.length > 1) {
      mergeCounter += 1;
      merge = mergeCounter;
    }
    return {
      id: `T${pad2(index + 1)}`,
      text: segment.text,
      position: index + 2,
      chars: segment.chars.map((charIndex) => charIndex + 1),
      merge,
    };
  });
  const k = textTokens.length;
  const n = k + 18;

  const outputTokens: OutputToken[] = answerSegments.map((segment, index) => ({
    id: `O${pad2(index + 1)}`,
    step: index + 1,
    text: segment.text,
  }));
  const m = outputTokens.length;

  const imageTokens: ImageToken[] = Array.from({ length: 16 }, (_, index) => ({
    id: `I${pad2(index + 1)}`,
    patch: `P${pad2(index + 1)}`,
    position: k + 2 + index,
  }));
  const templateTokens: TemplateToken[] = [
    {
      id: 'S01',
      text: '<|user|>',
      label: 'USER',
      position: 1,
      role: '用户回合起始',
    },
    {
      id: 'S02',
      text: '<|assistant|>',
      label: 'ASSIST',
      position: n,
      role: '助手回合起始（解码起点）',
    },
  ];
  const sequence = [
    'S01',
    ...textTokens.map((token) => token.id),
    ...imageTokens.map((token) => token.id),
    'S02',
  ];

  const patches = resolvePatches(image, normalized, authored);
  const authoredAttention = authored?.attention ? cloneAttention(authored.attention) : null;
  if (authoredAttention) {
    const attentionErrors = validateAttentionRows(authoredAttention, outputTokens, sequence, '手写注意力');
    if (attentionErrors.length > 0) return { ok: false, errors: attentionErrors };
  }
  const attention = authoredAttention ?? generateAttention(prompt, textTokens, imageTokens, outputTokens);

  let qa: QaCard[];
  if (authored?.qa && authored.qa.length > 0) {
    const outputIds = new Set(outputTokens.map((token) => token.id));
    const qaErrors: string[] = [];
    authored.qa.forEach((card, index) => {
      if (!card.question.trim() || !card.answer.trim()) qaErrors.push(`手写问答卡第 ${index + 1} 张为空。`);
      if (card.tokens.length === 0) qaErrors.push(`手写问答卡第 ${index + 1} 张缺少 token。`);
      card.tokens.forEach((id) => {
        if (!outputIds.has(id)) qaErrors.push(`手写问答卡第 ${index + 1} 张引用了不存在的输出 token ${id}。`);
      });
    });
    if (qaErrors.length > 0) return { ok: false, errors: qaErrors };
    qa = authored.qa.map((card) => ({
      question: card.question,
      answer: card.answer,
      tokens: [...card.tokens],
    }));
  } else {
    qa = [
      {
        question: prompt,
        answer,
        tokens: outputTokens.map((token) => token.id),
      },
    ];
  }

  const kvAfterPrefill = n * KV_LAYERS;
  const kvFinal = kvAfterPrefill + m * KV_PER_STEP;
  const terminalFrom = DECODE_START + m * DECODE_STEP_SPAN;
  const decodeDuration = terminalFrom + DECODE_HOLD;
  const durations: Record<SceneId, number> = {
    ...FIXED_DURATIONS,
    decode: decodeDuration,
  };
  const totalDuration = Object.values(durations).reduce((sum, value) => sum + value, 0);

  const context: BuildContext = {
    normalized,
    promptChars,
    textTokens,
    imageTokens,
    outputTokens,
    templateTokens,
    sequence,
    attention,
    qa,
    patches,
    image,
    imageName,
    totalDuration,
    durations,
  };
  const generatedScenes = buildScenes(context);
  let scenes = generatedScenes;

  if (authored?.captions) {
    const captionErrors: string[] = [];
    scenes = generatedScenes.map((scene) => {
      const override = authored.captions?.[scene.id];
      if (!override) return scene;
      if (!isContiguousCaptions(override, scene.duration)) {
        captionErrors.push(`手写字幕时间线无效（${scene.id}）：必须从 0 开始、首尾相接并覆盖整幕 ${scene.duration}s。`);
        return scene;
      }
      return { ...scene, captions: cloneCaptions(override) };
    });
    if (captionErrors.length > 0) return { ok: false, errors: captionErrors };
  }
  if (authored?.summaries) {
    scenes = scenes.map((scene) => {
      const override = authored.summaries?.[scene.id];
      return override && override.trim() ? { ...scene, summary: override } : scene;
    });
  }

  const data: AnimationData = {
    meta: {
      title: META_TITLE,
      subtitle: META_SUBTITLE,
      version: META_VERSION,
      disclaimerShort: DISCLAIMER_SHORT,
      disclaimerLong: DISCLAIMER_LONG,
      prompt,
      imageName,
      outputSentence: answer,
      totalDuration,
    },
    image,
    promptChars,
    templateTokens,
    textTokens,
    patches,
    imageTokens,
    sequence,
    outputTokens,
    attention,
    prefill: {
      ...PREFILL_TEMPLATE,
      tokens: n,
      kvCells: kvAfterPrefill,
    },
    decode: {
      steps: m,
      start: DECODE_START,
      stepSpan: DECODE_STEP_SPAN,
      kvPerStep: KV_PER_STEP,
      kvAfterPrefill,
      kvFinal,
      subBeats: { ...SUB_BEATS },
      terminalFrom,
      duration: decodeDuration,
    },
    qa,
    scenes,
  };
  return { ok: true, data };
}

function mergeDescription(promptChars: string[], textTokens: TextToken[]): string {
  const merged = textTokens.filter((token) => token.merge !== null);
  return merged
    .map((token) => {
      const firstIndex = token.chars[0];
      const secondIndex = token.chars[1];
      const first = firstIndex ? promptChars[firstIndex - 1] ?? '' : '';
      const second = secondIndex ? promptChars[secondIndex - 1] ?? '' : '';
      return `「${first}」+「${second}」→「${token.text}」`;
    })
    .join('、');
}

function tokenDisplayForCaption(id: string, context: BuildContext): string {
  if (id === 'S01' || id === 'S02') return id;
  const output = context.outputTokens.find((token) => token.id === id);
  if (output) return `O·${pad2(output.step)}「${output.text}」`;
  const text = context.textTokens.find((token) => token.id === id);
  if (text) return `${id}「${text.text}」`;
  const image = context.imageTokens.find((token) => token.id === id);
  if (image) {
    const patch = context.patches.find((item) => item.id === image.patch);
    return `${id}「${patch?.short ?? ''}」`;
  }
  return id;
}

function labelForCaptionTargets(
  targets: AttentionTarget[],
  context: BuildContext,
  topCount = 2,
): string {
  return targets
    .slice(0, topCount)
    .map((target) => tokenDisplayForCaption(target.id, context))
    .join('、');
}

function buildScenes(context: BuildContext): SceneData[] {
  const { normalized, promptChars, textTokens, outputTokens, imageName, durations } = context;
  const prompt = normalized.prompt;
  const answer = normalized.answer;
  const k = textTokens.length;
  const n = k + 18;
  const m = outputTokens.length;
  const charTotal = charCount(prompt);
  const answerChars = charCount(answer);
  const mergedTokens = textTokens.filter((token) => token.merge !== null);
  const mergeCount = mergedTokens.length;
  const mergeDesc = mergeDescription(promptChars, textTokens);
  const outputText = outputTokens.map((token) => token.text).join('');
  const kvAfter = n * KV_LAYERS;
  const kvFinal = kvAfter + m * KV_PER_STEP;
  const terminalFrom = DECODE_START + m * DECODE_STEP_SPAN;
  const decodeDuration = durations.decode;

  const captions: Record<SceneId, Caption[]> = {
    input: [
      { from: 0, to: 3, text: '一次图文问答，模型同时收到两样东西：一段文字，一张图片。' },
      {
        from: 3,
        to: 7,
        text: `文字是「${prompt}」，图片是「${imageName}」——后面所有 token 都从它们来。`,
      },
      {
        from: 7,
        to: 10,
        text: '模型不会直接读字或看图：接下来先把它俩拆成基本单元——文本 token 和图像 patch。',
      },
    ],
    tokenize: [
      { from: 0, to: 2, text: '第一步是分词：模型按词表里的编号认识文字，而不是按整句话。' },
      {
        from: 2,
        to: 8,
        text:
          mergeCount > 0
            ? `分词器（BPE 示意）把相邻字符合并：${mergeDesc}，共 ${mergeCount} 次，${charTotal} 个字符得到 ${k} 个文本 token。`
            : `这段文本无需合并：${charTotal} 个字符逐个成为 ${k} 个文本 token（分词规则为示意）。`,
      },
      {
        from: 8,
        to: 11,
        text: `每个 token 拿到一个稳定编号 T01–T${pad2(k)}，顺序就是原句顺序；真实分词器词表约十万级，这里只是示意。`,
      },
      {
        from: 11,
        to: 14,
        text: `记住这 ${k} 个编号——它们马上要变成向量，和 16 个图像 token 一起排队。`,
      },
    ],
    vision: [
      {
        from: 0,
        to: 2.5,
        text: `图片不能逐字读。模型先把「${imageName}」切成同样大小的小块，每一块叫一个 patch。`,
      },
      {
        from: 2.5,
        to: 7,
        text: '4×4 网格把画面分成 16 个 patch，按从左到右、从上到下编号 P01–P16；真实模型每块只有 14 或 16 像素见方，会有成百上千块，这里是示意。',
      },
      {
        from: 7,
        to: 13,
        text: '每个 patch 经过视觉编码器（ViT 示意）和投影层，变成和文本同维度的向量——也就是 16 个图像 token I01–I16。',
      },
      {
        from: 13,
        to: 16,
        text: `现在图有 16 个图像 token、文字有 ${k} 个文本 token；还差 2 个模板 token，它们就能排进同一条序列。`,
      },
    ],
    fuse: [
      {
        from: 0,
        to: 2,
        text: '现在把两种模态排进同一条序列。先加 2 个模板 token：S01 标记「用户输入开始」，S02 标记「轮到助手回答」。',
      },
      {
        from: 2,
        to: 7,
        text: `排队顺序是：S01 → ${k} 个文本 token（T01–T${pad2(k)}）→ 16 个图像 token（I01–I16）→ S02。`,
      },
      {
        from: 7,
        to: 10,
        text: '每个 token 都查表转成嵌入向量（维度为示意）。在模型眼里，文字和图像现在是同一种东西：一串向量。',
      },
      {
        from: 10,
        to: 12,
        text: `数一数：2 + ${k} + 16 = ${n} 个 token。接下来进入预填充。`,
      },
    ],
    prefill: [
      {
        from: 0,
        to: 2.5,
        text: `进入预填充：${n} 个 token 已经就位，模型要一次把它们都「读进去」。`,
      },
      {
        from: 2.5,
        to: 9,
        text: `关键在并行：${n} 个 token 同时进入第 1 层，一起穿过 6 层示意网络——只做 1 次前向，而不是 ${n} 次。`,
      },
      {
        from: 9,
        to: 12,
        text: `每过一层，这一层为 ${n} 个 token 各存一份 Key 和 Value：6 层 × ${n} = ${kvAfter} 格 KV Cache 全部填满。`,
      },
      {
        from: 12,
        to: 15.5,
        text: `对比一下：预填充是 ${n} 个 token 并行，1 次前向；下一幕的解码是每个新 token 单独 1 次前向，只能串行。`,
      },
      {
        from: 15.5,
        to: 18,
        text: `最后一个位置（第 ${n} 个 token，S02）的输出，将用来预测回答的第 1 个 token。`,
      },
    ],
    decode: [],
    output: [
      {
        from: 0,
        to: 2,
        text: `最后一步：把 ${m} 个输出 token 按顺序拼回去，还原成一句人能读懂的答案。`,
      },
      {
        from: 2,
        to: 5,
        text: `「${answer}」——${m} 个 token、${answerChars} 个字。`,
      },
      {
        from: 5,
        to: 7.5,
        text: `回看问题：「${prompt}」；回答：${outputText}`,
      },
      {
        from: 7.5,
        to: 12,
        text: `复盘一次问答：输入 ${n} 个 token；预填充 1 次并行前向填满 ${kvAfter} 格 KV；解码 ${m} 步，每步 1 个 token、只读缓存、只新增 6 格 KV，共 ${kvFinal} 格。`,
      },
      {
        from: 12,
        to: 14,
        text: '这是示意动画，不是真实模型参数；记住的是流程：分词—切块—合流—预填充—解码—还原。',
      },
    ],
  };

  const decodeCaptions: Caption[] = [
    {
      from: 0,
      to: DECODE_START,
      text: '解码开始：模型每步只新增 1 个 token。上一步生成的 token，就是下一步的输入。',
    },
  ];
  for (let step = 1; step <= m; step += 1) {
    const from = DECODE_START + (step - 1) * DECODE_STEP_SPAN;
    const to = from + DECODE_STEP_SPAN;
    const row = context.attention[step - 1];
    const out = outputTokens[step - 1];
    const queryLabel =
      step === 1
        ? 'S02'
        : `O·${pad2(step - 1)}「${outputTokens[step - 2]?.text ?? ''}」`;
    const topTarget = row && row.targets.length > 0 ? labelForCaptionTargets(row.targets, context, 1) : '已缓存上下文';
    decodeCaptions.push({
      from,
      to,
      text: `第 ${step} 步：输入 ${queryLabel}；注意力聚焦 ${topTarget} 等 ${row?.targets.length ?? 0} 个位置，预测 O${pad2(step)}「${out?.text ?? ''}」。`,
    });
  }
  decodeCaptions.push({
    from: terminalFrom,
    to: decodeDuration,
    text: `${m} 步、每步 1 个 token：KV Cache 从 ${kvAfter} 格涨到 ${kvFinal} 格（每步 +6 格），历史从不重算。`,
  });
  captions.decode = decodeCaptions;

  const summaries: Record<SceneId, string> = {
    input: `第 1 幕 双模态输入：文字输入为「${prompt}」，图像输入为「${imageName}」。两者将进入同一个模型。`,
    tokenize: `第 2 幕 文本分词：${charTotal} 个字符经过 ${mergeCount} 次示意合并，得到 ${k} 个文本 token，编号 T01 至 T${pad2(k)}，依次为 ${textTokens.map((token) => token.text).join('、')}。`,
    vision: `第 3 幕 图像切块与视觉编码：${imageName}被切成 4×4 共 16 个 patch，编号 P01 至 P16，经 ViT 与投影层示意后得到 16 个图像 token，编号 I01 至 I16。`,
    fuse: `第 4 幕 嵌入合流：2 个模板 token、${k} 个文本 token、16 个图像 token 共 ${n} 个 token 按顺序排成一条序列：S01、T01 至 T${pad2(k)}、I01 至 I16、S02，每个 token 对应一个嵌入向量。`,
    prefill: `第 5 幕 预填充：${n} 个 token 一次并行通过 6 层示意网络，KV Cache 逐层填满，6 层 × ${n} = ${kvAfter} 格；随后将用最后一个位置预测第一个回答 token。`,
    decode: `第 6 幕 自回归解码：共 ${m} 步，每步输入上一步的 token，注意已缓存的输入与先前输出，生成 1 个新 token 并写入 6 格 KV；输出依次为 ${outputTokens.map((token) => token.text).join('、')}，KV 由 ${kvAfter} 格增至 ${kvFinal} 格。`,
    output: `第 7 幕 输出还原：${m} 个输出 token 还原为句子「${answer}」，共 ${answerChars} 个字符。复盘：输入 ${n} 个 token，预填充 1 次前向 6 层 ${kvAfter} 格 KV，解码 ${m} 步新增 ${kvFinal - kvAfter} 格 KV 共 ${kvFinal} 格。本动画为示意。`,
  };

  return SCENE_BASE.map((base) => ({
    number: base.number,
    id: base.id,
    title: base.title,
    short: base.short,
    duration: durations[base.id],
    summary: summaries[base.id],
    captions: captions[base.id],
  }));
}

/** 供调试/测试使用的稳定展示文本（如 `O·01`）。 */
export function displayOutputId(id: string): string {
  return /^O\d{2}$/u.test(id) ? `O·${id.slice(1)}` : id;
}

/** 供宿主展示的推荐顶级标题/时长标签（不参与编译）。 */
export function scenarioSummaryLabel(totalDuration: number): string {
  return `7 幕 · ${formatDurationLabel(totalDuration)} 秒`;
}

/** 生成不带尾部标点的短标签（预留供宿主自定义使用）。 */
export function shortQuestionLabel(prompt: string): string {
  return stripTrailingPunctuation(prompt);
}
