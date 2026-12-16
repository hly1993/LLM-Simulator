// 第 05 集 · 位置编码：固定元数据与脚本（纯数据字面量，无副作用）。
import type { SeriesEpisode } from '../types';

const episode: SeriesEpisode = {
  order: 5,
  id: 'positional-encoding',
  title: '位置编码：词序从哪里来',
  short: '位置编码',
  conceptTag: '位置编码 · Positional Encoding',
  tagline: '注意力不分先后，位置编码把“第几个”写进向量。',
  keywords: ['位置编码', 'Positional Encoding', '位置', '顺序', '词序', 'RoPE', '旋转位置编码', '正弦'],
  duration: 30,
  script: {
    hook: {
      kicker: '#05 · 位置编码',
      title: '顺序去哪儿了？',
      question: '把词打乱，注意力看到的有什么不同？',
      tags: ['位置信息', '词序'],
    },
    breakdown: {
      title: '把顺序写进向量',
      steps: [
        { label: '天生的盲区', detail: '注意力只看相关度，本身不含先后顺序。', tone: 'attention' },
        { label: '生成位置向量', detail: '按位置序号生成（或学习出）一个同维度的向量。', tone: 'text' },
        { label: '加起来', detail: '把位置向量加到词元嵌入上，顺序就进入表示。', tone: 'value' },
      ],
    },
    contrast: {
      title: '不加位置 vs 加位置',
      badLabel: '一袋词',
      badItems: ['“猫追狗”和“狗追猫”看起来一样', '顺序信息完全丢失'],
      goodLabel: '有序的序列',
      goodItems: ['每个位置有独特的位置向量', '相同词在不同位置表示不同'],
    },
    takeaway: {
      title: '一句话记住',
      line: '位置编码 = 给每个词元加上“第几个”的信息。',
      bullets: [
        '注意力对顺序不敏感',
        '位置向量与词元嵌入逐维相加',
        '正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法',
      ],
      conceptTag: '位置编码 · Positional Encoding',
      callout: '删掉位置编码，“我打你”和“你打我”就难分了。',
    },
  },
};

export default episode;
