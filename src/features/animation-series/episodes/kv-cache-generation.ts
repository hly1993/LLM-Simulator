// 第 07 集 · KV Cache 与自回归生成：固定剧集数据（纯字面量，无副作用）。
import type { SeriesEpisode } from '../types';

const episode: SeriesEpisode = {
  order: 7,
  id: 'kv-cache-generation',
  title: 'KV Cache 与自回归生成：一个词一个词往外蹦',
  short: 'KV Cache',
  conceptTag: 'KV Cache 与自回归生成',
  tagline: '每次只预测下一个词元，缓存历史 Key/Value 避免重算。',
  keywords: [
    'KV Cache',
    '缓存',
    '自回归',
    'Autoregressive',
    '预填充',
    '解码',
    '生成',
    'Key',
    'Value',
    '逐词',
  ],
  duration: 30,
  script: {
    hook: {
      kicker: '#07 · KV Cache 与自回归生成',
      title: '回答为什么一个词一个词出来？',
      question: '每生成一个词，模型都要重算整句话吗？',
      tags: ['自回归', 'KV Cache'],
    },
    breakdown: {
      title: '生成循环 + 缓存',
      steps: [
        {
          label: '预测下一个',
          detail: '用当前位置的输出给词表打分，选出一个新词元。',
          tone: 'output',
        },
        {
          label: '接到末尾',
          detail: '把新词元拼回输入，再预测下一个，循环往复。',
          tone: 'text',
        },
        {
          label: '只算新的',
          detail: '历史 Key/Value 存入缓存；每步只为新词元算 K/V。',
          tone: 'value',
        },
      ],
    },
    contrast: {
      title: '每步重算 vs KV Cache',
      badLabel: '每步重算整句',
      badItems: ['历史 token 的 K/V 反复计算', '越长越慢，浪费算力'],
      goodLabel: '缓存历史 K/V',
      goodItems: ['预填充算一次，缓存复用', '解码每步只算新词元的 Q/K/V'],
    },
    takeaway: {
      title: '一句话记住',
      line: '自回归逐词生成，KV Cache 让历史不再重算。',
      bullets: ['每步只预测 1 个新词元', '预填充并行，解码串行', '缓存 Key/Value，不缓存结果'],
      conceptTag: 'KV Cache 与自回归生成',
      callout: '对话越长、缓存越大，这也是显存的压力来源。',
    },
  },
};

export default episode;
