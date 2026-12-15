import { applyAction, createGame } from '../../src/engine/engine';
import {
  askUserTrustDelta,
  focusTrustDelta,
  isSpecificQuestion,
  speakTrustDelta,
  userTurnTrustDelta,
} from '../../src/engine/persona';
import { level1 } from '../../src/levels/level1-qa';
import { level2 } from '../../src/levels/level2-doc';
import { level3 } from '../../src/levels/level3-code';
import { level4 } from '../../src/levels/level4-clarify';
import { level6 } from '../../src/levels/level6-knowledge';

describe('用户性格', () => {
  it('急躁型奖励简短，惩罚冗长', () => {
    expect(speakTrustDelta(level3, '短回答')).toBe(2);
    expect(speakTrustDelta(level3, '长'.repeat(121))).toBe(-2);
    expect(speakTrustDelta(level3, '中'.repeat(61))).toBe(0);
  });

  it('谨慎型奖励聚焦来源', () => {
    expect(focusTrustDelta(level1)).toBe(2);
    expect(focusTrustDelta(level3)).toBe(0);
    // 规格：cautious 只有聚焦 +2，说话没有额外惩罚。
    expect(speakTrustDelta(level1, '灰度比例是 5%。')).toBe(0);
    expect(speakTrustDelta(level1, '长'.repeat(200))).toBe(0);
    const state = applyAction(createGame(level1), { kind: 'focus', slotId: 'mem-1' }).state;
    expect(state.resources.trust).toBe(level1.resources.trustStart + 2);
  });

  it('专家型区分具体与模糊提问', () => {
    expect(askUserTrustDelta(level2, '灰度比例是多少？')).toBe(2);
    // 6 字的具体提问不再因为不足 7 字被误判为模糊。
    expect(askUserTrustDelta(level2, '负责人是谁？')).toBe(2);
    expect(askUserTrustDelta(level4, '这个筛选给谁用？')).toBe(2);
    expect(askUserTrustDelta(level4, '什么时候要上线？')).toBe(2);
    // 规格：模糊提问 −2（不是 −6）。
    expect(askUserTrustDelta(level2, '随便聊聊')).toBe(-2);
    expect(askUserTrustDelta(level4, '还有别的吗？')).toBe(-2);
    // 泛化模糊话术「别的/其他」与无内容量词问句都算模糊。
    expect(askUserTrustDelta(level2, '能问点别的吗？')).toBe(-2);
    expect(askUserTrustDelta(level2, '还有其他问题吗？')).toBe(-2);
    expect(askUserTrustDelta(level2, '哪一个？')).toBe(-2);
    expect(askUserTrustDelta(level2, '哪一项？')).toBe(-2);
    expect(askUserTrustDelta(level4, '哪一条？')).toBe(-2);
    // 陈述里的「几乎」不含疑问用法，不能被裸「几」误判为提问。
    expect(isSpecificQuestion('几乎每周都上线')).toBe(false);
    expect(askUserTrustDelta(level2, '几乎每周都上线')).toBe(-2);
    expect(askUserTrustDelta(level2, '怎么样？')).toBe(-2);
    expect(askUserTrustDelta(level2, '嗯')).toBe(-2);
  });

  it('误导型在事实失效后的确认与交付中恢复信任', () => {
    const state = { ...createGame(level6), invalidatedFacts: ['policy.oldRatio'] };
    expect(userTurnTrustDelta(state, 'confirm')).toBe(3);
    expect(userTurnTrustDelta(state, 'deliver')).toBe(3);
    expect(userTurnTrustDelta(state, 'nudge')).toBe(0);
  });
});
