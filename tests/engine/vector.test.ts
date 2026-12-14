import {
  cosineSimilarity,
  embedText,
  rankChunks,
  tokenizeText,
  type VectorChunkInput,
} from '../../src/engine/vector';

const CHUNKS: VectorChunkInput[] = [
  {
    id: 'policy-v2',
    source: 'docs/policy-v2.md',
    title: '发布政策 v2.1（现行）',
    body: '灰度比例 5%，观察 30 分钟；发布负责人：林岚；禁止跳过测试。',
  },
  {
    id: 'policy-old',
    source: 'docs/policy-v0.9-archive.md',
    title: '发布政策 v0.9（已归档）',
    body: '旧版灰度说明（v0.9，已归档）：灰度比例 20%；联系人按值班表轮换。',
  },
  {
    id: 'owner-wrong',
    source: 'docs/oncall-roster-2025.md',
    title: '值班表（2025 旧版）',
    body: '发布负责人：张伟（2025 值班表，已过期）。',
  },
  {
    id: 'changelog',
    source: 'CHANGELOG.md',
    title: 'CHANGELOG 2.0.0',
    body: '2.0.0：修复夜间模式开关无响应，导出支持筛选。',
  },
];

const QUERY = '灰度比例是多少？发布负责人是谁？';

describe('确定性向量：分词', () => {
  it('中文按字符 bigram 切分，长段不产生单字', () => {
    expect(tokenizeText('发布负责人')).toEqual(['发布', '布负', '负责', '责人']);
    expect(tokenizeText('灰度')).toEqual(['灰度']);
  });

  it('单字中文保留为 unigram，标点与空白只是分隔符', () => {
    expect(tokenizeText('林')).toEqual(['林']);
    expect(tokenizeText('灰度比例，发布负责人！')).toEqual([
      '灰度',
      '度比',
      '比例',
      '发布',
      '布负',
      '负责',
      '责人',
    ]);
  });

  it('英文按小写词，数字与点分标识符拆成词', () => {
    expect(tokenizeText('Policy V2.1 CHANGELOG.md')).toEqual([
      'policy',
      'v2',
      '1',
      'changelog',
      'md',
    ]);
  });

  it('空文本 / 纯标点 / 纯空白都得到空 token', () => {
    expect(tokenizeText('')).toEqual([]);
    expect(tokenizeText('   \n\t ')).toEqual([]);
    expect(tokenizeText('，。！？；：（）【】')).toEqual([]);
  });
});

describe('确定性向量：向量与余弦', () => {
  it('同一文本重复嵌入深相等（无随机数）', () => {
    expect(embedText(QUERY)).toEqual(embedText(QUERY));
    expect(embedText('灰度比例 发布负责人')).toEqual(embedText('灰度比例 发布负责人'));
  });

  it('空文本得到空向量，与任何向量的余弦为 0', () => {
    expect(embedText('')).toEqual({});
    expect(embedText('   ')).toEqual({});
    expect(cosineSimilarity(embedText(''), embedText('灰度比例'))).toBe(0);
  });

  it('词频计入权重：重复词比单次词权重高', () => {
    const once = embedText('灰度');
    const twice = embedText('灰度灰度');
    expect((twice['灰度'] ?? 0) > (once['灰度'] ?? 0)).toBe(true);
  });

  it('余弦：相同文本 ≈1，相关文本 > 不相关文本，且落在 0..1', () => {
    const identical = cosineSimilarity(embedText(QUERY), embedText(QUERY));
    expect(identical).toBeCloseTo(1, 6);
    const related = cosineSimilarity(embedText('灰度比例'), embedText('灰度比例 5%'));
    const unrelated = cosineSimilarity(embedText('灰度比例'), embedText('夜间模式开关'));
    expect(related).toBeGreaterThan(unrelated);
    expect(related).toBeLessThanOrEqual(1);
    expect(unrelated).toBeGreaterThanOrEqual(0);
  });
});

describe('确定性向量：检索排序', () => {
  it('正确 chunk 排第一；结果确定、非递增、保留 3 位小数', () => {
    const first = rankChunks(QUERY, CHUNKS, 4);
    const second = rankChunks(QUERY, CHUNKS, 4);
    expect(first).toEqual(second);
    expect(first).toHaveLength(4);
    expect(first[0]?.chunkId).toBe('policy-v2');
    for (const candidate of first) {
      expect(candidate.score).toBeGreaterThanOrEqual(0);
      expect(candidate.score).toBeLessThanOrEqual(1);
      expect(Math.round(candidate.score * 1000)).toBeCloseTo(candidate.score * 1000, 9);
    }
    for (let index = 1; index < first.length; index += 1) {
      expect((first[index - 1]?.score ?? 0) >= (first[index]?.score ?? 0)).toBe(true);
    }
  });

  it('旧政策也相关（有干扰），但不压过现行政策', () => {
    const ranked = rankChunks(QUERY, CHUNKS, 4);
    const scores = new Map(ranked.map((candidate) => [candidate.chunkId, candidate.score]));
    expect((scores.get('policy-old') ?? 0) > 0).toBe(true);
    expect((scores.get('policy-v2') ?? 0) > (scores.get('policy-old') ?? 0)).toBe(true);
  });

  it('同分时按 chunkId 升序稳定排序；limit 生效', () => {
    const chunks: VectorChunkInput[] = [
      { id: 'b', source: 'b.md', title: 'b', body: '灰度比例' },
      { id: 'a', source: 'a.md', title: 'a', body: '灰度比例' },
      { id: 'c', source: 'c.md', title: 'c', body: '夜间模式' },
    ];
    expect(rankChunks('灰度比例', chunks, 3).map((item) => item.chunkId)).toEqual(['a', 'b', 'c']);
    expect(rankChunks('灰度比例', chunks, 1)).toHaveLength(1);
  });

  it('空 query 返回空候选，不修改入参', () => {
    const snapshot = JSON.stringify(CHUNKS);
    expect(rankChunks('', CHUNKS, 4)).toEqual([]);
    expect(JSON.stringify(CHUNKS)).toBe(snapshot);
  });
});
