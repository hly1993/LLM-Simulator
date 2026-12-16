import type { SeriesEpisode } from '../types';

/** 第 04 集 · 词元与嵌入（tokens-embeddings）：固定元数据与脚本（规格 §3.2/§3.3）。 */
const episode: SeriesEpisode = {
  order: 4,
  id: 'tokens-embeddings',
  title: '词元与嵌入：文字怎样变成向量',
  short: '词元与嵌入',
  conceptTag: '词元与嵌入 · Tokens & Embeddings',
  tagline: '先切成词元，再查表变成可计算的向量。',
  keywords: ['词元', 'Token', '分词', 'BPE', '嵌入', 'Embedding', '向量', '词表', 'ID'],
  duration: 30,
  script: {
    hook: {
      kicker: '#04 · 词元与嵌入',
      title: '文字怎么进模型？',
      question: '模型不认识汉字和字母，它先看到了什么？',
      tags: ['Token', 'Embedding'],
    },
    breakdown: {
      title: '两步：切、查',
      steps: [
        { label: '分词元', detail: '文本被切成词元，常见词或子词各算一个。', tone: 'text' },
        { label: '查编号', detail: '每个词元在词表里对应一个整数 ID。', tone: 'neutral' },
        { label: '变向量', detail: '用 ID 查嵌入表，得到一串小数组成的向量。', tone: 'value' },
      ],
    },
    contrast: {
      title: '只认字面 vs 用向量',
      badLabel: '只认字面',
      badItems: ['比较字符串无法算“相似”', '每个词都要单独写规则'],
      goodLabel: '用向量表示',
      goodItems: ['语义相近的词向量也靠近', '所有运算都能在数字上进行'],
    },
    takeaway: {
      title: '一句话记住',
      line: '词元是单位，嵌入是它的数字坐标。',
      bullets: ['分词器决定怎样切词元', '词表把词元映射成 ID', '嵌入表把 ID 变成向量'],
      conceptTag: '词元与嵌入 · Tokens & Embeddings',
      callout: '“你好”和“您好”是否接近，取决于学到的向量。',
    },
  },
};

export default episode;
