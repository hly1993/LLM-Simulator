# 第 6 关「知识库」最终报告（RAG 玩法）

> 日期：2026-12-14 · 执行者：rag-dev · 未提交 git。

## 结果

在 level-5 之后新增第 6 个主线关卡「知识库」（`level-6`），实现：

- 玩家用 `build_index` 选择文档来源建立**确定性向量索引**；
- 用 `vector_search` 对已索引 chunk 做 cosine 检索，候选面板显示**相似度数值 + 分数条**；
- 用 `view_chunk` / 候选面板「查看答案」把正文与事实放进上下文（扣工具费 + chunk token + 1 步）；
- 玩家打字回答「灰度比例 5% / 发布负责人林岚」，答 20% 或看错旧文档会失败；
- 主线数量、解锁链、关卡选择/标题页计数与共享 LevelId 枚举同步 5→6。

## 改动文件

### 新增（src / tests）

- `src/engine/vector.ts`：确定性分词 / 词频 / cosine / rankChunks / 状态默认与规范化。
- `src/engine/vectorTools.ts`：三个知识库工具的前置校验与运行时状态变换。
- `src/levels/level6-knowledge.ts`：第 6 关全部内容（4 个 chunk、目标、曲线球、用户模拟、工具）。
- `src/ui/components/VectorCandidates.tsx`：候选答案面板。
- `tests/engine/vector.test.ts`（12 个测试）
- `tests/engine/vectorTools.test.ts`（14 个测试）
- `tests/levels/level6.test.ts`（10 个测试）
- `tests/ui/VectorCandidates.test.tsx`（5 个测试，含 GameScreen 集成）
- `tests/ui/title.test.tsx`（1 个测试）
- `tests/ui/vectorEvents.test.ts`（1 个测试）

### 修改

- 引擎：`types.ts`、`constants.ts`、`engine.ts`、`actions/tool.ts`、`actions/shared.ts`、`view.ts`、`levelValidation.ts`、`undo.ts`、`badges.ts`（先查后说把 `view_chunk` 也算“查”）、`autopsy.ts`（知识库 chunk 的失败归因指向 `view_chunk`）。
- 关卡：`levels/index.ts`、`levels/concepts.ts`、`levels/level5-delivery.ts`（`unlock: 'level-6'`）。
- 存档/契约：`storage/save.ts`、`shared/api.ts`（`LEVEL_IDS` 与 schema 枚举）、`src/llm/contract.ts`（客户端镜像）、`src/ui/eventText.ts`（新事件文案）。
- UI：`screens/GameScreen.tsx`、`screens/LevelSelectScreen.tsx`（`/5`→`/6`、标题改「六个真实任务」）、`screens/TitleScreen.tsx`（`/6`）、`styles/components.css`（候选面板样式）。
- 测试更新：`tests/engine/view.test.ts`（工具目录 8→11）、`tests/levels/allLevels.test.ts`（6 关、工具数 `[2,4,6,5,8,3]`）、`tests/storage/save.test.ts`（vector 存档/旧档）、`tests/storage/progress.test.ts`（L5→L6）、`tests/ui/LevelSelect.test.tsx`、`tests/ui/hud.test.tsx`、`tests/ui/toolJsonEditor.test.tsx`、`tests/server/contract.test.ts`、`tests/server/schema.test.ts`（非法枚举改用 `level-7`，server 逻辑未改）。

未改：`server/` 运行逻辑、package/vite/tsconfig、docs、README、.env、部署脚本；`dist/` 未被手工修改（`npm run build` 写入了被 `.gitignore` 忽略的构建产物）。

## 新关卡 / 新工具

- 关卡 ID：`level-6`；标题「知识库」；subtitle「检索 · 相似度不是真相」；`estimatedMinutes: [5, 7]`；`parSteps: 4`；`maxSteps: 9`；`tokenBudget: 460`。
- 解锁：`level5.unlock = 'level-6'`，`level6.unlock = null`；沙盒解锁逻辑保持 `level-3` ≥1 星。
- 工具（只在 level-6 的 `tools` 里声明）：
  - `build_index`：40 token + 1 步；`sources` 逗号分隔，校验非空/已知/未重复索引。
  - `vector_search`：20 token + 1 步；未建索引直接拒绝（不扣费、不计步）。
  - `view_chunk`：10 token + chunk token + 1 步；chunk 必须在当前候选内，重复查看拒绝。
- 4 个 chunk：`policy-v2`（5% + 林岚，正确）、`policy-old`（20%，已归档）、`owner-wrong`（张伟，旧值班表）、`changelog`（噪音）。

## 相似度算法

`src/engine/vector.ts`（纯函数，无 `Math.random`/`Date.now`/`fetch`/DOM/新依赖）：

1. NFKC 归一化 + 转小写；
2. 中文按**字符 bigram**（单字保留 unigram）：`发布负责人 → 发布/布负/负责/责人`；
3. 英文/数字按小写词：`Policy V2.1 → policy/v2/1`；
4. 稀疏词频向量 × IDF（`ln(1 + N/(1+df))`）；
5. cosine 相似度；分数 `round(score*1000)/1000`；
6. 排序：分数降序，同分按 `chunkId` 升序（稳定、可复现）。

实际排序（问题「灰度比例是多少？发布负责人是谁？」）：

```json
[
  { "chunkId": "policy-v2",  "score": 0.231 },
  { "chunkId": "owner-wrong", "score": 0.141 },
  { "chunkId": "policy-old", "score": 0.101 },
  { "chunkId": "changelog",  "score": 0 }
]
```

短 query「灰度比例 发布负责人」时 `policy-v2 = 0.444`（旧政策 0.194，owner-wrong 0.271）；只搜「灰度比例」时旧归档文档与现行政策同分（0.248，按 chunkId 排序旧文档在前），这是刻意保留的干扰：面板同时显示来源与「已归档」标题，教学点正是「相似度高 ≠ 现行答案」。

## 验收 / 测试证据

命令与输出（完整日志在 `.superpowers/sdd/rag-level/gate-*.log`）：

```
npm test
  Test Files  65 passed (65)
       Tests  419 passed (419)     ← 客户端
  Test Files  14 passed (14)
       Tests  134 passed (134)     ← 服务端

npm run typecheck
  tsc -p tsconfig.json --noEmit        → 0
  tsc -p tsconfig.server.json --noEmit → 0

npm run build
  tsc --noEmit && vite build → ✓ built in 554ms
  dist/assets/index-CGW4cbPZ.js 378.86 kB
```

基线：改动前 `npm test` = 369 客户端 + 134 服务端全绿；改动后既有测试全部保留/按新主线数量更新断言，无回归。

## 取舍 / 偏差

- 非法知识库调用在扣费/计步前用现有拒绝码 `invalid_option` + 具体 detail 拒绝，而不是走「运行时失败计步扣费」的 `ToolErrorRule`。这样严格满足“非法调用不得扣资源/推进步数”，也没有新增存档枚举。
- level-6 刻意只暴露 3 个 RAG 工具（类似 L4 收窄工具集），因此 `allLevels` 工具数断言改为 `[2,4,6,5,8,3]`，单调性检查豁免 L4/L6。
- `vector` 保持存档版本 2；旧 v2 档缺字段在 `reviveRun` / 撤销快照处补默认，没有升级版本或破坏旧档。
- 每关必须有 1 个曲线球：L6 用 `stale_tool_data`，第 3 步后把旧政策 20% 标记归档失效（不保护 required 事实，符合公平性校验）。
- 为让新关卡的徽章/验尸不退化，`look-before-speak` 把成功 `view_chunk` 视为“查过资料”，`autopsy` 把知识库 fact 的可产出工具归因为 `view_chunk`。

## 已知限制 / 未覆盖项

- **未做真实浏览器视觉走查**：候选面板只通过 jsdom 渲染测试与 build 验证；CSS 布局（右列 26% 宽度下的换行）需人工在 1280/1024 视口确认。
- **未做人工通关体验**：par=4 路径由自动化测试覆盖，但“首次游玩是否觉得 5–7 分钟”未人工计时。
- **短 query 的检索排序不完全符合直觉**：只搜单个概念时旧归档文档可能并列/靠前（见上），依赖来源/标题辨识；这属于设计保留的干扰，不是随机性。
- **只覆盖 4 个 chunk / top 4**：检索上限写死 `VECTOR_TOP_K = 4`，没有分页/阈值过滤。
- **候选 preview 由关卡作者提供**：可能提前透露部分答案，属于内容设计选择。
- **未改真实 LLM 提示词**：LLM 仍只影响用户措辞/建议，不参与计分；新关卡在无 key 下完整可玩。
- **未做移动端**：沿用项目 ≥1024px 约束。
- 不提交 git；`.superpowers/sdd/rag-level/` 为本次计划/日志/报告。
