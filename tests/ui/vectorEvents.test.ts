import { describeEvent } from '../../src/ui/eventText';

describe('知识库事件文案（时间线 / 效果窗）', () => {
  it('索引 / 检索 / 查看候选都有可读文案', () => {
    const indexed = describeEvent({
      id: 'evt-1-0',
      step: 1,
      type: 'vector_indexed',
      chunkIds: ['policy-v2', 'policy-old'],
      sources: ['docs/policy-v2.md'],
    });
    expect(indexed.text).toContain('建立索引');
    expect(indexed.text).toContain('2 个 chunk');

    const searched = describeEvent({
      id: 'evt-2-0',
      step: 2,
      type: 'vector_searched',
      query: '灰度比例',
      candidates: [
        { chunkId: 'policy-v2', score: 0.812 },
        { chunkId: 'policy-old', score: 0.404 },
      ],
    });
    expect(searched.text).toContain('向量检索');
    expect(searched.text).toContain('2 个候选');

    const viewed = describeEvent({
      id: 'evt-3-0',
      step: 3,
      type: 'chunk_viewed',
      chunkId: 'policy-v2',
      score: 0.812,
    });
    expect(viewed.text).toContain('查看候选正文');
    expect(viewed.text).toContain('0.812');
  });
});
