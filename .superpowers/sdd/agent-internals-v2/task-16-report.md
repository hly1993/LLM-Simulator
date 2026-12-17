# t16 修复报告：客户端「LLM 不参与计分」空断言测试债

- 任务：`t16`（repair · round 1）· 执行者：`game-engineer` · attempt：`b259646b-07c4-427a-8b4d-cd3e2e6eedba`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器`
- 结论：**`tests/ui/llmClient.test.ts` 的「LLM 不参与计分」空断言已替换为真实深相等回归；两种污染变异（LLM 文本→factIds、LLM 文本→tokensSpent）均在临时副本被打红；仓库产品代码未改；客户端 57 files / 356 tests 全绿；typecheck 0；build 0。**

---

## 1. 问题与修复位置

原用例（t5 审阅发现，`tests/ui/llmClient.test.ts` 原第 234 行附近）：

```ts
it('LLM 不参与计分：不同台词不影响 evaluate', () => {
  const base: GameState = createGame(testLevel());
  void base; // ← 空断言，AC-V2-LLM-11 的客户端证据假绿
});
```

现替换为真实回归（`tests/ui/llmClient.test.ts`，`describe('createLlmClient：回退与超时')` 内，当前第 236 行起）：

```ts
it('LLM 不参与计分：仅用户台词来源不同，evaluate/resources/stats 深相等', () => {
  const LLM_TEXT = '能不能快一点？我这边还等着灰度结论和负责人呢。';
  function play(source: 'script' | 'llm') { … }
  const scripted = play('script');
  const llm = play('llm');
  // 只替换台词：同 plan / 同 factIds / 同动作序列
  // 台词不能变成事实：userTurn 与上下文槽 factIds 都只来自 plan
  // 结果深相等：result / evaluate / resources / stats / status
});
```

只改测试文件与 `.superpowers` 报告；`src/`、`server/`、`shared/`、配置、文档均未改（本任务开始后只有 `tests/ui/llmClient.test.ts` 的 mtime 变化）。

---

## 2. 测试构造（同一关卡 / seed / 动作序列）

- 关卡：真实 `level1`（`src/levels/level1-qa.ts`），`createGame(level1, { seed: 4242 })`。
- 两条分支**完全相同**的动作序列：
  1. `search_docs {"query":"灰度"}`（step 1）
  2. `speak '灰度比例是 5%。'`（step 2）
  3. `nextUserTurn(state)` → 得到计划 `level-1/t1`（`factIds: ['ask.owner']`，`entersContext: true`）
  4. `applyUserTurn(state, plan.id, text, source)`：
     - script 分支：`text = plan.fallbackText`，`source='script'`
     - LLM 分支：`text = LLM_TEXT`（与 script 文本不同、长度不同），`source='llm'`
  5. `search_docs {"query":"负责人"}`（step 3）
  6. `speak '灰度比例是 5%，发布负责人是林岚。'`（step 4）
  7. `submit`（step 5）
- 唯一差异：第 4 步的 `text`/`source`；计划 id、plan.factIds、seed、后续动作一致。

### 真实断言（非空/非占位）

| 断言 | 作用 |
|---|---|
| `llm.planId === scripted.planId` | 同一用户轮计划（不是换了触发路径） |
| `scripted.text !== llm.text` | 台词确实不同（不是同义回退） |
| `userTurns[-1].source` = `script` / `llm` | 来源确实不同 |
| 最后一条 user transcript 的 text/source | 台词确实进入 transcript（但只是外壳） |
| `llm.userTurns[-1].factIds` 与 `scripted.userTurns[-1].factIds` 均 `toEqual(plan.factIds)` | **台词没有变成事实**（抓「LLM 文本解析成 factIds」） |
| `llm.userSlot.factIds` 与 `scripted.userSlot.factIds` 均 `toEqual(plan.factIds)` | 用户轮新增上下文槽的事实也只来自 plan |
| `scripted.state.result?.passed === true`、`llm.state.result?.passed === true` | 两局都真实通过（避免空对空） |
| `llm.state.result` `toEqual` `scripted.state.result` | 结算（目标/分数/星级/效率）深相等 |
| `evaluate(llm.state)` `toEqual` `evaluate(scripted.state)` | 直接调用 `evaluate` 深相等 |
| `llm.state.resources` `toEqual` `scripted.state.resources` | 注意力/token/信任等资源深相等（抓「文本进入计分」） |
| `llm.state.stats` `toEqual` `scripted.state.stats` | 统计深相等 |
| `llm.state.status === scripted.state.status` | 结束状态一致 |

> 设计说明：用户台词会进入上下文槽的 `preview/body/tokens`（规格里台词是「外壳」），因此**不**断言 context/userTurns.text 全等；但事实（factIds）、计分、资源、统计必须全等，这正是 AC-V2-LLM-11 要守的边界。

---

## 3. 污染变异记录（临时副本，仓库未改）

### 3.1 方法

1. 复制仓库到临时目录：`%TEMP%\agent-t16-mut`（只复制 `src/`、`tests/setup.ts`、`tests/helpers/`、`tests/ui/llmClient.test.ts`、`vitest.config.ts`、`package.json`；用 `New-Item -ItemType Junction` 把 `node_modules` 指向仓库，不复制依赖）。
2. 在临时副本的 `src/engine/userPolicy.ts` 注入变异。
3. 用仓库的 vitest 二进制、以临时目录为 root 运行：
   `node <repo>\node_modules\vitest\vitest.mjs run -c vitest.config.ts tests/ui/llmClient.test.ts -t "LLM 不参与计分"`
4. 记录失败输出；删除临时目录。仓库 `src/engine/userPolicy.ts` 的 mtime 仍为 9:38:23，未被写。

### 3.2 变异 A：把 LLM 文本解析成 factIds（应红）

临时副本中把 `applyUserTurn` 的两处 `factIds: [...plan.factIds]` 改为：

```ts
factIds: [...plan.factIds, ...(source === 'llm' ? ['llm.text.guess'] : [])]
```

同时污染上下文槽与 userTurn 记录（模拟「把台词解析成事实」）。结果：

```text
FAIL  tests/ui/llmClient.test.ts > … > LLM 不参与计分：仅用户台词来源不同，evaluate/resources/stats 深相等
AssertionError: expected [ 'ask.owner', 'llm.text.guess' ] to deeply equal [ 'ask.owner' ]

- Expected
+ Received

  Array [
    "ask.owner",
+   "llm.text.guess",
  ]

❯ tests/ui/llmClient.test.ts:295:49
  295|     expect(llm.state.userTurns.at(-1)?.factIds).toEqual(scripted.planF…
Tests  1 failed | 12 skipped (13)
```

### 3.3 变异 B：让 LLM 文本进入计分（应红）

临时副本中在 `applyUserTurn` 的 `const next = copyState(state);` 后注入：

```ts
if (source === 'llm') {
  next.resources = { ...next.resources, tokensSpent: next.resources.tokensSpent + text.length };
}
```

模拟「台词长度/内容进入 token 计分」。结果：

```text
FAIL  tests/ui/llmClient.test.ts > … > LLM 不参与计分：仅用户台词来源不同，evaluate/resources/stats 深相等
AssertionError: expected … to deeply equal …
  "total": 93, … "stars": 3
❯ tests/ui/llmClient.test.ts:303:30
  303|     expect(llm.state.result).toEqual(scripted.state.result);
Tests  1 failed | 12 skipped (13)
```

（该变异会同时命中 `result`/`evaluate` 的 efficiency.tokens 与紧随其后的 `resources` 深相等；测试在 `result` 处先失败。）

两次变异均在临时副本打红，仓库工作树未包含任何变异。

---

## 4. 命令与门禁（真实输出）

```text
$ npx vitest run -c vitest.config.ts tests/ui/llmClient.test.ts
Test Files  1 passed (1)
     Tests  13 passed (13)          # 含替换后的「LLM 不参与计分」
exit 0

$ npm run test:client
Test Files  57 passed (57)
     Tests  356 passed (356)        # t13 后基线；本次替换 1 条、总数不变
exit 0                              # logs/t16-client.log

$ npm run typecheck:client
> tsc -p tsconfig.json --noEmit    （无输出）exit 0   # logs/t16-typecheck.log

$ npm run build:client
✓ built in 883ms
dist/assets/index-D-mb2JwN.css   63.21 kB │ gzip: 12.35 kB
dist/assets/index-DpkjO76p.js   358.45 kB │ gzip: 118.59 kB
exit 0                              # logs/t16-build.log
```

---

## 5. 验收映射（按合同 5 条顺序）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | 「LLM 不参与计分」不再有空断言/void 占位，包含 evaluate/resources/stats 真实深相等 | ✅ | 测试第 236 行起；断言 `result`/`evaluate`/`resources`/`stats`/`status` 全部 `toEqual`；无 `void` |
| 2 | 同一关卡/seed/动作序列，仅台词来源不同；把 LLM 文本解析成 factIds 或进入计分必须失败 | ✅ | level1 + seed 4242 + 7 步同样动作；script fallbackText vs LLM_TEXT；§3 两次变异分别打红 |
| 3 | 临时副本做一次污染变异确认打红（仓库未改），修复后绿 | ✅ | §3 方法 + A/B 两次变异输出；临时目录已删；仓库 `userPolicy.ts` mtime 未变；修复后 13/13、356/356 绿 |
| 4 | 现有 337+ 客户端测试继续通过；test/typecheck/build 真实通过 | ✅ | 57 files / 356 tests；typecheck 0；build 0（哈希见 §4） |
| 5 | 只改 tests/ 与 .superpowers 报告；报告含新断言/变异/命令/未覆盖 | ✅ | 本任务开始后只有 `tests/ui/llmClient.test.ts`（及本报告/日志）mtime 变化；无 src/server/shared/package/vite/tsconfig/docs/README 改动 |

---

## 6. 未覆盖 / 边界

1. 该回归在**引擎层**直接调用 `applyUserTurn`（与 `useGame.runUserTurn` 相同的落地函数），不重复跑 async hook/网络路径；`createLlmClient` 的 mock/回退行为已有同文件其他 12 条测试覆盖。
2. 只用了 `level1`（真实关卡、`level-1/t1` 计划、`ask.owner` 非空 factIds）；`applyUserTurn` 对所有关卡通用，但未逐关重复。
3. 变异验证是**手工临时副本**，未纳入 CI；命令与输出记录在本报告 §3（仓库不留变异文件）。
4. 台词作为「外壳」会改变用户槽的 `preview/body/tokens`（按设计），本测试不比较这些呈现字段；只锁定事实、计分、资源、统计。
5. 未测真实 LLM 网络/真实 key（任务要求不联网）；服务端已有独立深相等证据。
