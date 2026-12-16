// 第 01 集 · 注意力机制（固定脚本数据，纯字面量；owner: E01）
import type { SeriesEpisode } from '../types';

const episode: SeriesEpisode = {
  order: 1,
  id: 'attention',
  title: '注意力机制：模型如何“看重点”',
  short: '注意力',
  conceptTag: '注意力机制 · Attention',
  tagline: '按相关度打分，再对信息加权求和。',
  keywords: ['注意力', 'Attention', 'Query', 'Key', 'Value', 'softmax', '权重', '加权求和', '看重点'],
  duration: 30,
  script: {
    hook: {
      kicker: '#01 · 注意力机制',
      title: '模型该看哪儿？',
      question: '一句话里，每个词该向谁“取信息”？',
      tags: ['Query / Key / Value', '按相关度加权'],
    },
    breakdown: {
      title: '三步算出注意力',
      steps: [
        { label: '打分', detail: '用 Query 和每个 Key 做点积，得到相关性分数。', tone: 'attention' },
        { label: '归一化', detail: '分数过 softmax，变成和为 1 的注意力权重。', tone: 'text' },
        { label: '汇总', detail: '用权重对 Value 加权求和，得到这一位置的输出。', tone: 'value' },
      ],
    },
    contrast: {
      title: '平均地看 vs 按相关度看',
      badLabel: '平均地看',
      badItems: ['每个词一视同仁', '重点被背景信息冲淡'],
      goodLabel: '按相关度看',
      goodItems: ['相关词获得更高权重', '信息按需汇入当前位置'],
    },
    takeaway: {
      title: '一句话记住',
      line: '注意力 = 按相关度，对信息加权求和。',
      bullets: [
        'Query 找相关，Key 被打分，Value 被汇总',
        'softmax 把分数变成和为 1 的权重',
        '权重高代表更相关，不是绝对正确',
      ],
      conceptTag: '注意力机制 · Attention',
      callout: '模型读长文时，靠它决定“看哪一段”。',
    },
  },
};

export default episode;
