import type { SeriesEpisode } from '../types';

const episode: SeriesEpisode = {
  order: 2,
  id: 'self-attention',
  title: '自注意力与多头注意力：词与词互相打分',
  short: '自注意力',
  conceptTag: '自注意力与多头注意力 · Self-Attention & Multi-Head',
  tagline: '同一句话里词与词互相关注，多组头并行看不同关系。',
  keywords: ['自注意力', 'Self-Attention', '多头', 'Multi-Head', 'Q K V', '并行的头', '关系'],
  duration: 30,
  script: {
    hook: {
      kicker: '#02 · 自注意力与多头注意力',
      title: '谁在注意谁？',
      question: '同一句话里，词与词之间怎么互相“看见”？',
      tags: ['Self-Attention', 'Multi-Head'],
    },
    breakdown: {
      title: '自注意力 + 多头',
      steps: [
        { label: '同一来源', detail: 'Q、K、V 全来自同一句话的同一批词元。', tone: 'text' },
        { label: '互相关注', detail: '每个词给整句打分，再汇总整句的信息。', tone: 'attention' },
        { label: '多头并行', detail: '多组 Q/K/V 各自算注意力，再拼接投影。', tone: 'value' },
      ],
    },
    contrast: {
      title: '单头 vs 多头',
      badLabel: '只看一种关系',
      badItems: ['所有词只按同一套权重汇总', '关系多了容易顾此失彼'],
      goodLabel: '多头各看一面',
      goodItems: ['不同头关注指代、搭配等关系', '拼接后信息更丰富'],
    },
    takeaway: {
      title: '一句话记住',
      line: '自注意力 = 同一序列里，词与词互相关注。',
      bullets: ['Q/K/V 同源，才有“自”注意力', '每个头是一套独立的投影', '多头 = 并行多组视角再合并'],
      conceptTag: '自注意力与多头注意力 · Self-Attention & Multi-Head',
      callout: 'Transformer 每一层都靠它混合上下文。',
    },
  },
};

export default episode;
