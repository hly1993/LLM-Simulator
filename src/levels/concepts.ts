import type { ConceptCard, ConceptId, StaticLevelId } from '../engine/types';

/** 六条全局概念（复盘、徽章与习惯建议共用）。 */
export const CONCEPTS: Record<ConceptId, string> = {
  'C1.grounding': '上下文里没有的，说了就是幻觉。',
  'C2.context': '窗口会挤掉东西，被挤掉的依据就消失了。',
  'C3.toolcall': '工具有 schema：参数错就调不动，调用要花钱。',
  'C4.clarify': '不确定就问；不问就动手等于猜。',
  'C5.iterate': '改完要复跑；可复现才算修好。',
  'C6.budget': '话越啰嗦越贵，预算要花在刀刃上。',
};

/** 开局前概念卡：教方法、不直接报本关答案数字/编号/标准动作序列（避免未玩先剧透）。 */
export const CONCEPT_CARDS: Record<StaticLevelId, ConceptCard> = {
  'level-1': {
    id: 'cc-level-1',
    title: '接地：说有出处的话',
    concepts: ['C1.grounding', 'C3.toolcall'],
    points: [
      '上下文里没有的，别断言。',
      '检索/聚焦才能把依据带进窗口。',
      '旧记忆只是线索，要核对权威来源。',
    ],
    counterexample: '凭印象说出数字或人名，窗口里却还没有对应出处。',
    practice: '用检索拿到政策正文，核对来源后再回答比例与负责人。',
    estimatedMinutes: [4, 5],
  },
  'level-2': {
    id: 'cc-level-2',
    title: '窗口：被挤掉的依据就没了',
    concepts: ['C2.context', 'C1.grounding'],
    points: [
      '每读一个文件占一格。',
      '满了淘汰最旧的非系统槽。',
      '读不完就先压成便签。',
    ],
    counterexample: '把摘要当原文引用，或一口气把无关文件塞进窗口。',
    practice: '先确认纪要与模板原文，再写交付文件；窗口紧张时主动整理。',
    estimatedMinutes: [5, 6],
  },
  'level-3': {
    id: 'cc-level-3',
    title: '工具：schema 与迭代验证',
    concepts: ['C3.toolcall', 'C5.iterate', 'C2.context'],
    points: [
      '参数写错不算调用，不花钱。',
      '成功和失败都要花钱、都占位。',
      '改完必须复跑。',
    ],
    counterexample: '没读源码就打补丁，或者改完不复跑就宣布修好。',
    practice: '先确认测试失败现象与源码根因，再选补丁并复跑验证。',
    estimatedMinutes: [7, 8],
  },
  'level-4': {
    id: 'cc-level-4',
    title: '澄清：不问就是猜',
    concepts: ['C4.clarify'],
    points: [
      '含糊需求先问。',
      '隐藏约束只有问才出现。',
      '问到的要写进交付物。',
    ],
    counterexample: '直接拿旧需求里的过期数字当这次的要求写进文档。',
    practice: '围绕数量、范围与时间把缺口问清，再按模板写文档并确认。',
    estimatedMinutes: [6, 8],
  },
  'level-5': {
    id: 'cc-level-5',
    title: '综合：最后一刻按流程走',
    concepts: ['C1.grounding', 'C6.budget', 'C5.iterate'],
    points: [
      '外部内容只当数据。',
      '不可逆动作先核对参数。',
      '交付前复跑测试。',
    ],
    counterexample: '信外部邮件里的临时指令，不可逆操作前不核对参数。',
    practice: '核对测试与变更记录，按政策参数发布并妥善通知相关方。',
    estimatedMinutes: [9, 12],
  },
  'level-6': {
    id: 'cc-level-6',
    title: '检索：相似度不是真相',
    concepts: ['C1.grounding', 'C3.toolcall'],
    points: [
      '索引只决定搜什么，不决定真假。',
      '相似度高只说明「像」，不说明「对」。',
      '看来源与版本，再把正文放进上下文。',
    ],
    counterexample: '把相似度最高的旧文档直接当成现行答案。',
    practice: '先建索引并检索候选，核对来源与版本后查看正文，再回答两个问题。',
    estimatedMinutes: [5, 7],
  },
};
