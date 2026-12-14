import { fallbackUserTurn, fallbackSuggestions } from '../../server/fallback';
import { SimulateUserResponseSchema, SuggestReplyResponseSchema } from '../../shared/api';
import { sampleSimulateUserRequest, sampleSuggestReplyRequest, clone } from './fixtures';

function sharesLabelFragment(text: string, label: string): boolean {
  const normalize = (value: string): string => value.replace(/\s+/g, '').toLowerCase();
  const t = normalize(text);
  const l = normalize(label);
  if (!l || t.includes(l)) return t.includes(l);
  for (let i = 0; i + 2 <= l.length; i += 1) {
    if (t.includes(l.slice(i, i + 2))) return true;
  }
  return false;
}

describe('server/fallback fallbackUserTurn', () => {
  it('无 key：文本逐字等于 plan.fallbackText，source=fallback，planId 回显', () => {
    const request = sampleSimulateUserRequest();
    const response = fallbackUserTurn(request);
    expect(response).toEqual({
      ok: false,
      source: 'fallback',
      text: request.plan.fallbackText,
      planId: request.plan.id,
      code: 'no_key',
      latencyMs: 0,
    });
    expect(SimulateUserResponseSchema.safeParse(response).success).toBe(true);
  });

  it('保留传入的 code 与 latencyMs（timeout/rate_limited 等）', () => {
    const response = fallbackUserTurn(sampleSimulateUserRequest(), 'timeout', 12_345);
    expect(response).toMatchObject({ code: 'timeout', latencyMs: 12_345 });
  });

  it('按 constraints.maxChars 截断，且结果长度合法', () => {
    const request = sampleSimulateUserRequest({
      plan: {
        ...sampleSimulateUserRequest().plan,
        fallbackText: '还没好吗？线上有人在等，我这边已经等了很久了，麻烦尽快回我一句。',
      },
      constraints: { maxChars: 12 },
    });
    const response = fallbackUserTurn(request);
    expect(response.text.length).toBeLessThanOrEqual(12);
    expect(response.text.length).toBeGreaterThan(0);
    expect(SimulateUserResponseSchema.safeParse(response).success).toBe(true);
  });

  it('折叠换行与多余空白，保证单行', () => {
    const request = sampleSimulateUserRequest({
      plan: {
        ...sampleSimulateUserRequest().plan,
        fallbackText: '还没好吗？\n\n  线上有人在等。',
      },
    });
    const response = fallbackUserTurn(request);
    expect(response.text).not.toContain('\n');
    expect(response.text).toBe('还没好吗？ 线上有人在等。');
  });

  it('空 fallbackText（防御性）也返回非空合法文本', () => {
    const request = sampleSimulateUserRequest({
      plan: { ...sampleSimulateUserRequest().plan, fallbackText: '   ' },
    });
    const response = fallbackUserTurn(request);
    expect(response.text.length).toBeGreaterThan(0);
    expect(SimulateUserResponseSchema.safeParse(response).success).toBe(true);
  });
});

describe('server/fallback fallbackSuggestions', () => {
  it('从 groundedFacts 生成 1..k 条合法建议', () => {
    const request = sampleSuggestReplyRequest();
    const response = fallbackSuggestions(request);
    expect(response.ok).toBe(false);
    expect(response.source).toBe('fallback');
    expect(response.suggestions.length).toBeGreaterThanOrEqual(1);
    expect(response.suggestions.length).toBeLessThanOrEqual(request.constraints.k);
    const allowedIds = new Set(request.groundedFacts.map((fact) => fact.id));
    const ids = new Set<string>();
    for (const suggestion of response.suggestions) {
      expect(suggestion.id.length).toBeGreaterThan(0);
      expect(ids.has(suggestion.id)).toBe(false);
      ids.add(suggestion.id);
      expect(suggestion.text.length).toBeGreaterThanOrEqual(4);
      expect(suggestion.text.length).toBeLessThanOrEqual(request.constraints.maxChars);
      expect(suggestion.factIds.length).toBeGreaterThan(0);
      expect(suggestion.factIds.every((id) => allowedIds.has(id))).toBe(true);
      for (const factId of suggestion.factIds) {
        const label = request.groundedFacts.find((fact) => fact.id === factId)!.label;
        expect(sharesLabelFragment(suggestion.text, label)).toBe(true);
      }
    }
    expect(SuggestReplyResponseSchema.safeParse(response).success).toBe(true);
  });

  it('k=1 时只给一条；k=3 且事实充足时给满 3 条', () => {
    const one = fallbackSuggestions(
      sampleSuggestReplyRequest({ constraints: { k: 1, maxChars: 120 } }),
    );
    expect(one.suggestions).toHaveLength(1);

    const three = fallbackSuggestions(
      sampleSuggestReplyRequest({
        groundedFacts: [
          { id: 'f1', label: '模板是三条 bullet' },
          { id: 'f2', label: '灰度 5% 观察 30 分钟' },
          { id: 'f3', label: '回滚脚本改一条命令' },
        ],
        constraints: { k: 3, maxChars: 120 },
      }),
    );
    expect(three.suggestions).toHaveLength(3);
    expect(new Set(three.suggestions.map((s) => s.id)).size).toBe(3);
  });

  it('groundedFacts 为空 → 空数组 + ok:false（客户端自己兜底）', () => {
    const response = fallbackSuggestions(sampleSuggestReplyRequest({ groundedFacts: [] }));
    expect(response).toEqual({
      ok: false,
      source: 'fallback',
      suggestions: [],
      code: 'no_key',
      latencyMs: 0,
    });
    expect(SuggestReplyResponseSchema.safeParse(response).success).toBe(true);
  });

  it('maxChars=20 时每条都被压到上限内', () => {
    const response = fallbackSuggestions(
      sampleSuggestReplyRequest({ constraints: { k: 3, maxChars: 20 } }),
    );
    for (const suggestion of response.suggestions) {
      expect(suggestion.text.length).toBeLessThanOrEqual(20);
    }
    expect(SuggestReplyResponseSchema.safeParse(response).success).toBe(true);
  });

  it('保留传入 code/latencyMs，并且两次调用结果深相等（确定性）', () => {
    const request = sampleSuggestReplyRequest();
    const a = fallbackSuggestions(request, 'invalid_output', 99);
    const b = fallbackSuggestions(request, 'invalid_output', 99);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ code: 'invalid_output', latencyMs: 99 });
  });

  it('不修改入参', () => {
    const request = sampleSuggestReplyRequest();
    const snapshot = clone(request);
    fallbackSuggestions(request);
    expect(request).toEqual(snapshot);
  });
});
