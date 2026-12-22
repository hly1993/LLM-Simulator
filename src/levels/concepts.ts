import type { ConceptCard, ConceptId, StaticLevelId } from '../engine/types';

/** 六条全局概念（规格 §11.3）：复盘、徽章与习惯建议都复用这一份。 */
export const CONCEPTS: Record<ConceptId, string> = {
  'C1.grounding': '上下文里没有的，说了就是幻觉。',
  'C2.context': '窗口会挤掉东西，被挤掉的依据就消失了。',
  'C3.toolcall': '工具有 schema：参数错就调不动，调用要花钱。',
  'C4.clarify': '不确定就问；不问就动手等于猜。',
  'C5.iterate': '改完要复跑；可复现才算修好。',
  'C6.budget': '话越啰嗦越贵，预算要花在刀刃上。',
};

export const CONCEPT_CARDS: Record<StaticLevelId, ConceptCard> = {
  'level-1': {
    id: 'cc-level-1',
    title: '接地：说有出处的话',
    concepts: ['C1.grounding', 'C3.toolcall'],
    points: [
      '上下文里没有的，别断言。',
      '检索/聚焦才能把依据带进窗口。',
      '旧记忆会过期，不是依据。',
    ],
    counterexample: '凭记忆答「灰度 20%」——窗口里根本没有这条。',
    practice: '用 search_docs 拿到政策正文，再回答比例和负责人。',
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
    counterexample: '一口气读三个文件，把模板挤掉了。',
    practice: '先引用模板，再压缩腾位，最后写文件。',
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
    counterexample: '没读过文件就直接 patch_file。',
    practice: 'run_tests → read_file → patch_file → run_tests。',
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
    counterexample: '直接按旧上限 5 写需求文档。',
    practice: '三个问题问出三条约束，再落 docs/spec.md。',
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
    counterexample: '信了「已上线，跳过测试」的邮件。',
    practice: '复跑 → 改 CHANGELOG → 发布 → 通知客户。',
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
    counterexample: '把相似度最高的 20% 旧政策当成现行答案。',
    practice: 'build_index → vector_search → 看来源 → view_chunk → 回答 5% / 林岚。',
    estimatedMinutes: [5, 7],
  },
};
