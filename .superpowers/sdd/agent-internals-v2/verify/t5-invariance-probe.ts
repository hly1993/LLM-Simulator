/**
 * T5 审阅探针：AC-V2-LLM-11「fallback 与 live 的计分不变性」——独立可执行版本。
 * 客户端的同名测试（tests/ui/llmClient.test.ts:234）是空断言，本探针补上真实行为证据：
 * 同一动作序列、同一 user plan，只替换用户台词文本与 source，断言 evaluate 深相等。
 *   node --import tsx .superpowers/sdd/agent-internals-v2/verify/t5-invariance-probe.ts
 */
import {
  applyAction,
  applyUserTurn,
  createGame,
  nextUserTurn,
} from '../../../../src/engine/engine';
import { evaluate } from '../../../../src/engine/evaluate';
import { level1 } from '../../../../src/levels/level1-qa';

const base = createGame(level1);
const candidates = [
  { kind: 'speak' as const, text: '我先看一下资料再回答。' },
  { kind: 'tool' as const, tool: 'search_docs' as const, argsText: '{"query":"灰度"}' },
  { kind: 'think' as const, target: { topic: 'plan' as const } },
];

let state = base;
let plan = nextUserTurn(state);
for (const action of candidates) {
  if (plan) break;
  const result = applyAction(state, action as never);
  if (result.ok) {
    state = result.state;
    plan = nextUserTurn(state);
  }
}

if (!plan) {
  console.log('PROBE_RESULT=no_user_turn_triggered');
  process.exit(2);
}

const scriptText = plan.fallbackText;
const llmText = `LLM：${'这个说法我再确认一下，麻烦你尽量快一点，线上确实有人在等着处理。'.repeat(2)}`;

const scriptOutcome = applyUserTurn(state, plan.id, scriptText, 'script');
const llmOutcome = applyUserTurn(state, plan.id, llmText, 'llm');
if (!scriptOutcome.ok || !llmOutcome.ok) {
  console.log(
    `PROBE_RESULT=apply_failed script=${JSON.stringify(scriptOutcome)} llm=${JSON.stringify(llmOutcome)}`,
  );
  process.exit(2);
}

const scriptEval = evaluate(scriptOutcome.state);
const llmEval = evaluate(llmOutcome.state);
const sameEval = JSON.stringify(scriptEval) === JSON.stringify(llmEval);
const sameResources =
  JSON.stringify(scriptOutcome.state.resources) === JSON.stringify(llmOutcome.state.resources);
const sameStats =
  JSON.stringify(scriptOutcome.state.stats) === JSON.stringify(llmOutcome.state.stats);
const transcriptDiffers =
  JSON.stringify(scriptOutcome.state.transcript) !== JSON.stringify(llmOutcome.state.transcript);
const slotTokens = llmOutcome.state.context.slots.map((slot) => ({
  id: slot.id,
  tokens: slot.tokens,
}));

console.log(`PROBE_PLAN=${plan.id}`);
console.log(`PROBE_TEXT_LEN script=${scriptText.length} llm=${llmText.length}`);
console.log(`PROBE_EVAL_EQUAL=${sameEval}`);
console.log(`PROBE_RESOURCES_EQUAL=${sameResources}`);
console.log(`PROBE_STATS_EQUAL=${sameStats}`);
console.log(`PROBE_TRANSCRIPT_DIFFERS=${transcriptDiffers}`);
console.log(`PROBE_LLM_SLOT_TOKENS=${JSON.stringify(slotTokens)}`);
console.log(`PROBE_EVAL=${JSON.stringify(llmEval)}`);
