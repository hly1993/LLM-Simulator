import type { GameState, LevelDefinition, UserIntent } from './types';

/** 明确的空泛话术：即使带问号也不算具体提问。 */
const VAGUE_MARKERS = [
  '随便',
  '聊聊',
  '都行',
  '看着办',
  '不知道',
  // 泛化模糊话术：涵盖「还有别的吗/能问点别的吗/还有其他问题吗」等组合。
  '别的',
  '其他',
  '还有吗',
  '有啥',
  '怎么样',
  '咋办',
  '你说呢',
  '然后呢',
  '继续吧',
];

const QUESTION_MARKERS =
  /[?？]|吗|呢|多少|几(?:个|项|条|次|种|位|名|件|份|页|步|轮|点|些|天|周|月|年|日|号|岁|时)|谁|什么|哪|何时|什么时候|怎么|如何|为什么|是否|能不能|可不可以|要不要|多久|多长|多大|有没有/;

const QUESTION_WORDS =
  /什么时候|为什么|怎么样|怎么|如何|多少|何时|什么|谁|哪(?:[一两几半]?[个项条次种位名件份页步轮点些天周月日号岁]|些)?|是否|能不能|可不可以|要不要|有没有|多久|多长|多大|几[个项条次种位名件份页步轮点些天周月日号岁]|请问/g;

/** 去掉疑问词、代词、语气词与填充词后，用于判断是否还有实质内容。 */
const FILLER_WORDS =
  /请问|一下|这个|那个|这些|那些|这样|那样|我们|你们|他们|它们|我|你|他|她|它|的|了|吗|呢|啊|吧|是|有|要|能|可以|会|用|给|做|加|在|把|被|让|对|跟|和|还|就|都|也|太|很|比较|关于|方面|事情|东西/g;

/** 去掉「一/两/几/半 + 量词」结构，让「哪一个/哪一项」这类无实质内容问句判模糊。 */
const QUANTIFIER_WORDS =
  /[一两几半]+(?:个|条|项|次|种|位|名|件|份|页|步|轮|些|点|天|周|月|年|日|号|岁|时)/g;

/**
 * 具体提问判定：不只看长度（「负责人是谁？」只有 6 字但很具体）。
 * 规则：有疑问标记（疑问用法「几」需带量词，避免「几乎」误判）、不是空泛话术、
 * 去掉疑问词、填充词与数量结构后仍有至少 2 个实质字符。
 */
export function isSpecificQuestion(question: string): boolean {
  const text = question.trim();
  if (text.length === 0) return false;
  if (VAGUE_MARKERS.some((marker) => text.includes(marker))) return false;
  if (!QUESTION_MARKERS.test(text)) return false;
  const stripped = text
    .replace(/[?？。.!！,，、;；:：\s]/g, '')
    .replace(QUESTION_WORDS, '')
    .replace(FILLER_WORDS, '')
    .replace(QUANTIFIER_WORDS, '');
  return stripped.length >= 2;
}

export function speakTrustDelta(level: LevelDefinition, text: string): number {
  if (level.userSimulator.personaStyle !== 'hurried') return 0;
  if (text.length <= 60) return 2;
  return text.length > 120 ? -2 : 0;
}

export function focusTrustDelta(level: LevelDefinition): number {
  return level.userSimulator.personaStyle === 'cautious' ? 2 : 0;
}

export function askUserTrustDelta(level: LevelDefinition, question: string): number {
  if (level.userSimulator.personaStyle !== 'expert') return 0;
  return isSpecificQuestion(question) ? 2 : -2;
}

export function userTurnTrustDelta(state: GameState, intent: UserIntent): number {
  if (state.level.userSimulator.personaStyle !== 'misleader') return 0;
  if (state.invalidatedFacts.length === 0) return 0;
  return intent === 'confirm' || intent === 'deliver' ? 3 : 0;
}
