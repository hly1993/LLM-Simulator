/**
 * T5 审阅探针：两条「变异未被杀死」的补充验证（**只用于临时副本，不在仓库跑**）。
 *
 * 用法：
 *   1. 把仓库复制到临时目录（如 %TEMP%\t5-mut，node_modules 用目录联接）；
 *   2. 把本文件复制成 <临时副本>/tests/server/t5-probe.test.ts；
 *   3. 在临时副本里跑：node node_modules/vitest/vitest.mjs run -c vitest.server.config.ts tests/server/t5-probe.test.ts
 *   4. 预期：原始实现全绿；把 server/validate.ts 的 factIds 白名单或 shared/api.ts 成功响应
 *      的 .strict() 去掉后，本文件的对应用例变红（即变异可被检测）。
 *
 * 记录在 review-task-2.md 的「变异自查」与 findings F-01/F-02。
 */
import { describe, it, expect } from 'vitest';
import { validateSuggestionOutput } from '../../server/validate';
import {
  API_GOLDEN,
  SimulateUserResponseSchema,
  SuggestReplyResponseSchema,
} from '../../shared/api';
import { sampleSuggestReplyRequest } from './fixtures';

describe('T5 reviewer probe：factId 白名单 / 响应 schema 严格性', () => {
  it('混合合法与未提供的 factId：整条丢弃（factIds 必须 ⊆ groundedFacts）', () => {
    const request = sampleSuggestReplyRequest();
    const raw = {
      suggestions: [
        { id: 's1', text: '我按模板整理成发布说明了。', factIds: ['format.template'] },
        {
          id: 's2',
          text: '我按模板整理成发布说明了。',
          factIds: ['format.template', 'not.provided'],
        },
      ],
    };
    const result = validateSuggestionOutput(raw, request);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.suggestions.map((s) => s.id)).toEqual(['s1']);
      for (const suggestion of result.suggestions) {
        expect(suggestion.factIds).not.toContain('not.provided');
      }
    }
  });

  it('simulate-user 成功响应 schema 拒绝多余字段（additionalProperties:false）', () => {
    const withExtra = { ...API_GOLDEN.simulateUserSuccess, extra: 1 };
    expect(SimulateUserResponseSchema.safeParse(withExtra).success).toBe(false);
  });

  it('suggest-reply 成功响应 schema 拒绝多余字段（additionalProperties:false）', () => {
    const withExtra = {
      ...API_GOLDEN.suggestReplySuccess,
      suggestions: [...API_GOLDEN.suggestReplySuccess.suggestions],
      extra: 1,
    };
    expect(SuggestReplyResponseSchema.safeParse(withExtra).success).toBe(false);
  });
});
