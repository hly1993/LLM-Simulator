// 第 06 集 · 前馈网络、残差与层归一化：每层的加工与稳定器
// 固定内容按设计规格 §3.2/§3.3 第 06 集逐字落实；纯数据，无副作用。
import type { SeriesEpisode } from '../types';

const episode: SeriesEpisode = {
  order: 6,
  id: 'ffn-residual-layernorm',
  title: '前馈网络、残差与层归一化：每层的加工与稳定器',
  short: '前馈与残差',
  conceptTag: '前馈网络 · 残差 · LayerNorm',
  tagline: 'FFN 加工每个位置，残差与 LayerNorm 让深层网络稳得住。',
  keywords: ['前馈网络', 'FFN', 'MLP', '残差', 'Residual', '层归一化', 'LayerNorm', '归一化', '稳定训练'],
  duration: 30,
  script: {
    hook: {
      kicker: '#06 · 前馈网络 · 残差 · 层归一化',
      title: '一层里除了注意力还有什么？',
      question: '注意力之后，每个位置还会被怎么处理？',
      tags: ['FFN', 'Residual / LayerNorm'],
    },
    breakdown: {
      title: '加工 + 稳定',
      steps: [
        { label: '前馈加工', detail: '先升维、过激活函数、再降维，逐位置做非线性变换。', tone: 'output' },
        { label: '残差捷径', detail: '把子层输入直接加到输出上：x + 子层(x)。', tone: 'value' },
        { label: '层归一化', detail: '对每个位置的向量做归一化，让数值保持稳定。', tone: 'text' },
      ],
    },
    contrast: {
      title: '没有稳定器 vs 有稳定器',
      badLabel: '硬堆深网络',
      badItems: ['梯度难传，深层易训不动', '激活值越堆越大或越跑越偏'],
      goodLabel: '残差 + LayerNorm',
      goodItems: ['捷径让梯度和信息容易回流', '归一化把数值拉回稳定区间'],
    },
    takeaway: {
      title: '一句话记住',
      line: '注意力混合信息，FFN 加工信息，残差与归一化保驾护航。',
      bullets: [
        'FFN 对每个位置独立做非线性加工',
        '残差：输出 = 输入 + 子层(输入)',
        'LayerNorm：按位置把向量归一化',
      ],
      conceptTag: '前馈网络 · 残差 · LayerNorm',
      callout: '没有它们，深层的 Transformer 很难训起来。',
    },
  },
};

export default episode;
