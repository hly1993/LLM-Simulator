/**
 * 服务端 / 客户端共用的上限常量与纯函数。**不含任何业务 UI 或关卡内容**。
 * 规格 §12.2 / §12.7 / §15.4：常量集中在这里，服务端实现与测试共用同一份数字。
 */

/** 请求体硬上限（字节）：超出 → 413 payload_too_large（规格 §12.7）。 */
export const MAX_BODY_BYTES = 32768;

/** 拼 prompt 前允许的素材总字符数上限（规格 §12.2 LLM_MAX_INPUT_CHARS 默认值）。 */
export const MAX_INPUT_CHARS = 8000;

/** 生成上限（规格 §12.2 LLM_MAX_OUTPUT_TOKENS 默认值）。 */
export const MAX_OUTPUT_TOKENS = 400;

/** 单次 provider 调用默认超时（规格 §12.2 LLM_TIMEOUT_MS 默认值）。 */
export const DEFAULT_TIMEOUT_MS = 12000;

/** 服务端单次调用失败后的默认重试次数（规格 §12.2 LLM_MAX_RETRIES 默认值）。 */
export const DEFAULT_MAX_RETRIES = 1;

/** 服务端重试间隔（规格 §12.7）。 */
export const PROVIDER_RETRY_DELAY_MS = 250;

/**
 * 服务端默认配置下单次请求的最坏耗时：
 * `LLM_TIMEOUT_MS × (1 + LLM_MAX_RETRIES) + 重试间隔 × LLM_MAX_RETRIES`
 * = 12000 × 2 + 250 = 24250ms。
 * 客户端 `CLIENT_DEFAULT_TIMEOUT_MS`（65000ms）必须覆盖它，以及
 * `.env.example` 的 60000ms × (1 + 0)。
 */
export const SERVER_WORST_CASE_MS =
  DEFAULT_TIMEOUT_MS * (1 + DEFAULT_MAX_RETRIES) +
  PROVIDER_RETRY_DELAY_MS * DEFAULT_MAX_RETRIES;

/** 用户台词 / 建议文本的绝对上限（响应 schema 的 maxLength，规格 §12.4/§12.5）。 */
export const MAX_TEXT_CHARS = 200;

/** 用户模拟请求：transcript / facts / factIds 条数上限（规格 §12.4）。 */
export const MAX_TRANSCRIPT_TURNS = 6;
export const MAX_SIMULATE_FACTS = 8;
export const MAX_PLAN_FACT_IDS = 4;

/** 建议请求：groundedFacts / context / memory / k 上限（规格 §12.5）。 */
export const MAX_GROUNDED_FACTS = 20;
export const MAX_CONTEXT_ITEMS = 8;
export const MAX_MEMORY_ITEMS = 3;
export const MAX_SUGGESTIONS = 3;

/**
 * 单行文本裁剪：折叠空白、去掉首尾空白，再截到 maxChars 个字符。
 * 保证返回值长度 ≤ maxChars，且**绝不抛错**（回退路径依赖这一点）。
 */
export function clampText(text: string, maxChars: number): string {
  const collapsed = String(text ?? '').replace(/\s+/g, ' ').trim();
  const limit = Number.isFinite(maxChars) && maxChars > 0 ? Math.floor(maxChars) : 0;
  if (limit === 0) return '';
  return collapsed.length <= limit ? collapsed : collapsed.slice(0, limit).trimEnd();
}

/** 递归统计任意 JSON 值里所有字符串的总字符数（输入上限校验用，规格 §12.7）。 */
export function totalStringChars(value: unknown): number {
  if (typeof value === 'string') return value.length;
  if (Array.isArray(value)) return value.reduce<number>((sum, item) => sum + totalStringChars(item), 0);
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).reduce<number>(
      (sum, item) => sum + totalStringChars(item),
      0,
    );
  }
  return 0;
}
