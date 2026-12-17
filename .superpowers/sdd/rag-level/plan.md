# 第 6 关「知识库」实施计划（RAG 玩法）

> 任务来源：Agent lead 转述的用户确认需求（2026-12-14）。
> 约束：只改 `src/`、`tests/`、`shared/api.ts`（LevelId/schema 枚举）；不改 server 逻辑、docs、README、dist、部署脚本、.env；不提交 git。

## Goal

在 level-5 之后新增主线第 6 关「知识库」：玩家选择文档建立确定性向量索引 → 检索 → 看到候选答案的相似度 → 查看答案（进入上下文）→ 打字回答。建索引/检索/查看都消耗 token 与步数。

## Architecture

- **纯函数向量层** `src/engine/vector.ts`：NFKC + 小写；中文按字符 bigram、英文/数字按词；词频 + IDF；cosine；3 位小数、稳定排序。
- **关卡数据**：`LevelDefinition.knowledgeBase?: { chunks: KnowledgeChunk[] }`，level6 提供 4 份文档 chunk（policy-v2 / policy-old / owner-wrong / changelog）。
- **状态**：`GameState.vector: { indexedChunkIds; lastQuery?; candidates; viewedChunkIds }`；`createGame` 默认、`copyState` 深拷贝、`deriveView` 暴露、存档往返；老档缺字段安全默认，不升版本。
- **工具**：新 ToolId `build_index` / `vector_search` / `view_chunk`，只在 level6 暴露；schema 错误不扣费；运行时非法调用（未知来源、未建索引、chunk 不在候选、重复查看）在扣费前拒绝，不推进步数；成功调用计 1 步、扣工具费（view_chunk 另加 chunk token）。
- **UI**：`VectorCandidates` 面板显示排名/标题/来源/preview/相似度数值+分数条/token 成本/查看按钮；GameScreen 在关卡有知识库时渲染；ToolJsonEditor 自动出现新工具页签；时间线新增 vector 事件文案。
- **计数**：LEVEL_ORDER 6 关；LevelSelect `/5`→`/6`、CLEARANCE；TitleScreen 已通关 `/5`→`/6`；shared/api LEVEL_IDS 与客户端镜像同步。

## TDD 任务

1. `tests/engine/vector.test.ts`：中文 bigram / 英文小写词 / 空 / 确定性 / 词频 / cosine / 排序 3 位小数。
2. `tests/engine/vectorTools.test.ts`：build/search/view 的成功与全部拒绝路径、扣费与步数、无正文入上下文、候选状态、deriveView、存档旧档默认。
3. `tests/levels/level6.test.ts`：正确路径通关、答 20% 失败、未建索引/未检索失败、查看错误 chunk 失败、相似度排序、validateLevel、解锁链。
4. UI：`tests/ui/VectorCandidates.test.tsx` + GameScreen 集成；更新 LevelSelect/Title/视图/全关卡/服务端契约测试。
5. 门禁：`npm test`、`npm run typecheck`、`npm run build` 全 0。

## 取舍记录

- 非法调用用现有 `invalid_option` 拒绝码 + 具体 detail，而不是新增拒绝码/运行时失败扣费路径：满足「非法调用不得扣资源/推进步数」且不扩展存档枚举。
- level6 只暴露 3 个 RAG 工具（与 L4 一样是刻意工具集收窄），因此全关卡工具数断言与单调性测试更新为 `[2,4,6,5,8,3]` 并豁免 level-4/level-6。
- 每关必须有 1 个曲线球：level6 用 `stale_tool_data`，在第 3 步后把旧政策 20% 标记归档失效，避免「相似度最高 = 真相」。
- `vector` 字段保持存档版本 2；老 v2 存档缺字段由 `reviveRun` / 撤回快照补默认值。
