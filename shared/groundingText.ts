/**
 * 服务端输出校验与客户端建议二次校验共用的文本接地工具（无 zod / DOM 依赖）。
 * 统一数值 token 提取、归一化（NFKC + 小写 + 仅保留汉字/字母/数字）与非断言脚手架词表，避免两侧分叉。
 */

export function normalizeGroundingText(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{Script=Han}a-z0-9]/gu, '');
}

/** 数字 token：先 NFKC（全角数字/小数点折叠），再按完整数值提取（5.5 不拆成 5、5）。 */
export function numericTokens(text: string): string[] {
  return text.normalize('NFKC').match(/(?:\d+(?:\.\d+)?|\.\d+)/g) ?? [];
}

/** 允许出现在建议里的非断言脚手架/客套/hedge 短语（两侧共用）。 */
export const SUGGESTION_SCAFFOLD: readonly string[] = [
  '会议决定了',
  '会议定了',
  '我先按这个处理',
  '先按这个处理',
  '按这个处理',
  '我注意到',
  '注意到',
  '先查资料',
  '查资料',
  '再回答',
  '回答',
  '我按',
  '来回复',
  '回复您',
  '回复',
  '关于',
  '补充一点',
  '补充',
  '已确认',
  '确认',
  '好的',
  '收到',
  '明白',
  '定了',
  '告诉您',
  '告诉',
  '说明',
  '整理',
  '写进去',
  '写进',
  '进去',
  '写',
  '条',
  '不知道',
  '不确定',
  '没查到',
  '查不到',
  '我需要确认',
  '我再查一下',
  '抱歉',
  '拿不准',
  '请问',
  '麻烦你',
  '没问题',
  '稍等',
  '马上',
  '我看一下',
  '谢谢',
  '你好',
  '了',
  '的',
  '吧',
  '呢',
  '啊',
  '呀',
  '哦',
  '嗯',
  '我',
  '你',
  '您',
  '请',
  '把',
  '都',
  '就',
  '已经',
  '先',
  '再',
  '将',
  '会',
  '并',
  '并且',
  '然后',
  '这个',
  '这条',
  '此',
  '按',
  '一下',
  '这边',
  '我这边',
];

const NORMALIZED_SCAFFOLD: readonly string[] = [
  ...new Set(
    SUGGESTION_SCAFFOLD.map(normalizeGroundingText).filter((phrase) => phrase.length > 0),
  ),
].sort((left, right) => right.length - left.length);

/** 反复剥离归一化后的非断言脚手架（至多 3 轮，避免嵌套短语残留）。 */
export function stripScaffoldPhrases(value: string): string {
  let current = value;
  for (let pass = 0; pass < 3; pass += 1) {
    const before = current;
    for (const phrase of NORMALIZED_SCAFFOLD) {
      if (current.includes(phrase)) current = current.split(phrase).join('');
    }
    if (current === before) break;
  }
  return current;
}

/** 建议回复的固定模板（提示词与校验共享同一份措辞）。 */
export const SUGGESTION_TEMPLATES = [
  '我按「{label}」来回复。',
  '关于「{label}」，我先按这个处理。',
  '已确认：{label}。',
] as const;
