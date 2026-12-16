/**
 * 教学用示意分词器：
 * - 中文按词典优先合并二字词，其次按单字切分；
 * - 未登录的双字相邻对可在需要时补充合并，仅用于把 token 数压进教学动画的容量；
 * - 不做真实 BPE 训练/词表映射，所有规则均为确定性。
 */

/** 二字词词典。保持默认灯塔/橘猫预设计算结果不变；新增词条前请先跑场景测试。 */
export const TOKEN_LEXICON: ReadonlySet<string> = new Set([
  // 默认灯塔示例
  '这张',
  '什么',
  '哪里',
  '灯塔',
  '礁石',
  '塔顶',
  '扫过',
  '夜海',
  // 橘猫预设
  '一只',
  '橘猫',
  '窗台',
  '窗外',
  '满月',
  // 一小组常用词（避免与上述默认文本产生非预期重叠）
  '描述',
  '图片',
  '主要',
  '内容',
  '样子',
  '颜色',
  '天空',
  '大海',
  '太阳',
  '月亮',
  '星星',
  '云朵',
  '小猫',
  '小狗',
  '男孩',
  '女孩',
  '房子',
  '汽车',
  '树木',
  '花朵',
  '苹果',
  '电脑',
  '手机',
  '键盘',
  '屏幕',
  '问题',
  '回答',
  '模型',
  '文字',
  '图像',
  '信息',
  '数据',
]);

export interface TextSegment {
  text: string;
  /** 0 起始的原字符下标 */
  chars: number[];
}

interface BuildSegmentsOptions {
  maxMerges: number;
  maxTokens: number;
}

/**
 * 贪心合并：先词典合并（按从左到右、不重叠、至多 maxMerges 次），
 * 若 token 数仍超过 maxTokens，再从左到右合并相邻单字对（总合并数仍受限）。
 */
export function buildSegments(chars: string[], options: BuildSegmentsOptions): TextSegment[] {
  const segments: TextSegment[] = chars.map((ch, index) => ({ text: ch, chars: [index] }));
  let merges = 0;

  const mergeAt = (index: number): void => {
    const left = segments[index];
    const right = segments[index + 1];
    if (!left || !right) return;
    segments.splice(index, 2, {
      text: left.text + right.text,
      chars: [...left.chars, ...right.chars],
    });
    merges += 1;
  };

  // 词典优先（只合并单字成二字词）。单字按 Unicode code point 判断：
  // 一个 segment 恰含 1 个原字符（`chars` 长度），而非 UTF-16 `.length === 1`，
  // 这样 emoji / 非 BMP 汉字也能与相邻字符合并。
  let i = 0;
  while (i < segments.length - 1 && merges < options.maxMerges) {
    const left = segments[i];
    const right = segments[i + 1];
    if (
      left &&
      right &&
      left.chars.length === 1 &&
      right.chars.length === 1 &&
      TOKEN_LEXICON.has(left.text + right.text)
    ) {
      mergeAt(i);
      i += 1;
    } else {
      i += 1;
    }
  }

  // 仍超容量时，从左到右补充合并相邻单字对。
  i = 0;
  while (i < segments.length - 1 && segments.length > options.maxTokens && merges < options.maxMerges) {
    const left = segments[i];
    const right = segments[i + 1];
    if (left && right && left.chars.length === 1 && right.chars.length === 1) {
      mergeAt(i);
      i += 1;
    } else {
      i += 1;
    }
  }

  return segments;
}

export const PROMPT_MAX_CHARS = 14;
export const PROMPT_MAX_TOKENS = 11;
export const ANSWER_MAX_CHARS = 24;
export const ANSWER_MAX_TOKENS = 12;

export function charCount(text: string): number {
  return Array.from(text).length;
}

export function pad2(num: number): string {
  return String(num).padStart(2, '0');
}
