// 第 03 集 · Transformer 架构（固定元数据与脚本，逐字对应规格 §3.2/§3.3）。
// 仅数据字面量：不读取随机数、墙钟、网络或存储。
import type { SeriesEpisode } from '../types';

const episode: SeriesEpisode = {
  order: 3,
  id: 'transformer',
  title: 'Transformer 架构：一层层堆起来的积木',
  short: 'Transformer',
  conceptTag: 'Transformer 架构 · Architecture',
  tagline: '嵌入、注意力、前馈、残差与归一化如何堆成 N 层。',
  keywords: [
    'Transformer',
    '架构',
    '编码器',
    '解码器',
    '注意力',
    'Attention',
    '前馈网络',
    '残差',
    '层归一化',
    '堆叠',
  ],
  duration: 30,
  script: {
    hook: {
      kicker: '#03 · Transformer 架构',
      title: '模型长什么样？',
      question: '把注意力、词元、位置拼起来，会得到什么？',
      tags: ['Transformer Block', 'N 层堆叠'],
    },
    breakdown: {
      title: '一张架构地图',
      steps: [
        { label: '输入', detail: '文本切成词元，查表成嵌入，再加上位置信息。', tone: 'text' },
        { label: '积木块', detail: '每层 = 注意力子层 + 前馈子层，都带残差与归一化。', tone: 'attention' },
        { label: '输出', detail: 'N 层之后接输出头，在每个位置给词表打分。', tone: 'output' },
      ],
    },
    contrast: {
      title: '循环网络 vs Transformer',
      badLabel: '逐词串行',
      badItems: ['必须等上一个词算完', '长距离信息要一步步传'],
      goodLabel: '整句并行',
      goodItems: ['一次前向同时处理整句', '任意两词可直接建立联系'],
    },
    takeaway: {
      title: '一句话记住',
      line: 'Transformer = 堆 N 层的“注意力 + 前馈”。',
      bullets: ['输入：词元嵌入 + 位置编码', '每层：注意力混合信息，前馈加工信息', '输出头把向量变成下一个词的概率'],
      conceptTag: 'Transformer 架构 · Architecture',
      callout: 'GPT 这类模型就是很多层 Transformer 块堆出来的。',
    },
  },
};

export default episode;
