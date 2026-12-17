# t15 修复后复验报告（verification-round-3）

- 任务：`t15`（verification · round 3）· 执行者：`verifier` · attempt：`b5782a41-e4df-43e0-8f5e-353e08caf6e2`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器` · headless Edge `Edg/159.0.4402.55`
- 验证对象：t14 修复后的树（`src/engine/autopsy.ts`、`types.ts`、`actions/tool.ts`、`actions/shared.ts`、`storage/save.ts` + 3 个测试文件）
- **结论：全部通过（passed）。F-04、F-05 已修复；F-01/F-02/F-03 无回退；AC-V2-AUT-03 断言已恢复；t12 的严格探针未被再次放宽；全量门禁与独立探针全绿；t15 未修改任何产品代码。**

---

## 0. 本轮新增/执行的独立探针

| 探针 | 结果 |
|---|---|
| `npx tsx verify/engine.ts`（t12 恢复的严格断言，t14 未改） | **244/244，exit 0** |
| `npx tsx verify/t15.ts`（本轮新增：旧存档兼容 + 探针/AC 测试严格性静态审计） | **17/17，exit 0** |
| `node verify/ui.mjs preview`（F-02/F-03 + UI 回归） | **84/84，exit 0** |
| `npx tsx verify/client.ts` | **34/34，exit 0** |
| `node verify/server.mjs` | **47/47，exit 0** |
| `node verify/ui.mjs dev`（mock live LLM） | **12/12，exit 0** |

合计独立探针 438 项 + npm 用例 471 项（client 337 + server 134）全绿。

---

## 1. F-04 复验（never-called 工具事实）

| 场景 | 期望 | 实测（独立 probe） |
|---|---|---|
| L1 未检索直接说「灰度比例是 5%」 | `origin={tool:'search_docs',step:0}`，advice「「检索知识库」能查到它，你一次都没调。」，不得 none/「没有出处」 | ✅ `origin={"kind":"tool","tool":"search_docs","step":0}`，advice 完全匹配；`A3.neverCalled.originTool` / `A3.neverCalled.adviceNamesTool` 绿 |
| L4 未问就写 docs/spec.md | 3 条 assumption 的 origin 均 `{tool:'ask_user',step:0}`，advice 保留「客户从没说过」 | ✅ `L4.writeWithoutAsk.autopsyAdvice`：limit3/internal/deadline 均 `tool ask_user`；`req.internalHard` 因无工具可产出仍 `none`+「没有出处」（正确，非回归） |
| 不可产出工具的事实仍为 none | `origin=none` +「没有出处」 | ✅ `A3.phantom.unchanged`（`policy.canaryOther`） |

代码：`src/engine/autopsy.ts:78-84`（`producibleTool`）、`:104-109`（真实调用 → 可产出 fallback → memory → none 顺序）、`:195-202`（点名工具 advice）。

---

## 2. F-01 不回退

| 场景 | 实测 |
|---|---|
| L2 实读 `docs/template.md` 后曲线球作废 → 引用旧模板行 | ✅ `origin={"tool":"read_file","step":1}`、`evictedAtStep=3`、advice「「模板标题行：## 变…」的旧版数据在第 3 步作废了：重新查一次再引用。」 |
| 同 fact 多工具/多次 → 取实际调用且最新 | ✅ read(1)+search(2) → `search_docs step2`；evicted=3 |
| 初始槽被曲线球作废（invalidatedSlotIds） | ✅ `initial_slot/doc-1`、evicted=3、advice 作废 |
| phantom / initial_slot / secret / 淘汰窗口 | ✅ 与 t4/t12 一致（`A3.phantom.unchanged`、`autopsy.phantomAndSecret`、`autopsy.secretAdvice`、挤出窗口测试） |
| 真实调用优先于 never-called 回退 | ✅ `originOf` 顺序初始槽 → latestProducingCall → producibleTool(step0) → memory → none；L2/L3/L5 实读/实跑场景均取真实 step |

---

## 3. F-05 复验（同工具多规则按 args 精确匹配）

| 场景 | 期望 | 实测 |
|---|---|---|
| L4 只问「什么时候要？」（ask_user 三条规则回显标题都叫「周工回答」）→ 写文档含未问约束 | limit3/internal origin=`ask_user step0`，不得记 step1 | ✅ 独立探针 `A3.sameToolTitle.noFalseCallStep`：`[{limit3, ask_user step0}, {internal, ask_user step0}]` |
| 新记录 provenance | `toolLog.factIds` 精确记录本次回显事实 | ✅ `F-05.newRecordFactIds`：read_file → `["format.template","doc.templateLine"]`；ask deadline → `["req.deadline"]`；`actions/tool.ts:81/132/261` 写入、`copyState` 深复制（`actions/shared.ts:55-59`）、`save.ts:295` 可选校验 |
| 老存档（无 factIds） | 按 `toolLog.args` + `paramEquals/textIncludes` 精确匹配；世界条件无法复原时不归因/不伪造 step | ✅ `F-05.oldSave.*`：strip factIds 后 `migrateSave`/`loadSave`/`reviveRun` 均接受；L2 仍归因 `read_file step1` + evicted 3；L4 只问时间 → limit3/internal `ask_user step0`；L3 run_tests（testsGreen 世界条件）strip 后归因 `run_tests step0`（advice「能查到它，但这次没有成功拿到…」），未伪造 step4 |
| 存档往返 | 新 factIds 随 v2 存档往返；老档缺省合法 | ✅ `F-05.newSave.factIdsPersisted` + `tests/storage/save.test.ts:178`；`F-05.oldSave.loadAccepts` |

---

## 4. 探针严格性 / 测试完整性（不接受再次弱化）

| 检查 | 证据 |
|---|---|
| t12 恢复的 L4 严格断言仍在 | `verify/engine.ts:376-386`：`origin.kind==='tool' && origin.tool==='ask_user' && origin.step===0`，无 `none` 分支；t15 静态审计 `probe.L4strict` 绿 |
| never-called / 同工具多规则 probe 保留 | `A3.neverCalled.originTool/adviceNamesTool`、`A3.sameToolTitle.noFalseCallStep` 均存在且通过；`probe.*` 静态审计绿 |
| t14 未改探针 | `verify/engine.ts` mtime/mtime-hash 与 t12 相同（10:22:38，SHA 前缀 `B4C8654DF887`）；`verify/ui.mjs` 10:20:51（`A17059D1391A`）；t14 报告亦声明未改，独立核对一致 |
| 被 t11 弱化的 AC-V2-AUT-03 已恢复 | `tests/engine/autopsy.test.ts:48` 测试名「origin=tool：事实可由工具提供但从未调用 → 点名工具（AC-V2-AUT-03）」，断言 `{kind:'tool',tool:'read_file',step:0}`；旧标题「从未调用任何可产出工具」已不存在；静态审计 `probe.acTestRestored` 绿 |
| t14 未弱化实现者测试 | 客户端 333→337（+4：F-05 同标题、L4 未问就写、老存档 args、save factIds 往返）；既有断言仅恢复 AC 的 tool 断言；`tests/engine/actions-tool.test.ts:69/72`、`tests/storage/save.test.ts:178-193` 断言 factIds 行为；`probe.*` 静态检查通过 |

---

## 5. 全量门禁与回归

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm test` | **0** | client **55 files / 337 tests**；server **14 files / 134 tests** 全绿 |
| `npm run typecheck` | **0** | client + server 无输出 |
| `npm run build` | **0** | 111 modules；`dist/assets/index-B2muCMUC.js 340.85 kB`；`✓ built` |
| dist 敏感串扫描 | 0 命中 | `api.deepseek.com` / `LLM_API_KEY` / `sk-[A-Za-z0-9]{8,}` |
| 服务端双模式 | **0** | 47/47（server 未改，回归） |
| 客户端 LLM | **0** | 34/34 |
| engine 独立探针 | **0** | 244/244 |
| t15 补充探针 | **0** | 17/17（旧存档/探针静态审计） |
| ui preview | **0** | 84/84：F-02（同局不显示/下局提醒/下局结算）与 F-03（开/关/复开 + 下一回合）全绿；验尸/徽章/存档/键盘/focus/reduced-motion 保持 |
| ui dev + mock LLM | **0** | 12/12（LLM live 路径回归） |

关键回归：A1 曲线球逐关/沙盒、A4 徽章、A5 撤回、A6 习惯、5 关通关/失败路径、沙盒 3 模板、JSON 工具 schema/运行时错误、复盘 12 指标、存档 v1/v2/坏档/刷新、无 key 回退与 mock live 均通过；**未发现新缺陷或回退**。

---

## 6. 产品面哈希与 t15 零产品改动

| 项 | 值 |
|---|---|
| t12 结束时（r3 修复前，F-04/F-05 存在） | `6f8b0fa5447277a851442c6358bbf138ed3c33c11f9a7b068f2ebc6a4f385adb`（187 文件） |
| t14 修复后 / t15 开始 | `52a506b8d99d3dd81fbee7abdfed953d54c1342a93ca2a155adf3c2a649bac6b`（187 文件） |
| t15 结束 | `52a506b8d99d3dd81fbee7abdfed953d54c1342a93ca2a155adf3c2a649bac6b`（与开始一致） |
| t15 产品文件 diff | **0 条**（`product-files-r3-start.sha256` vs `product-files-r3-end.sha256`；t15 只新增 `.superpowers/…/verify/t15.ts`） |
| t14 相对 t12 的改动 | 5 个 src（autopsy/types/actions-tool/actions-shared/save）+ 3 个 tests（autopsy/actions-tool/save），共 8 个产品文件；与本轮 hash diff 一致 |

`git status` 中产品路径仍是 t1–t3+t11+t14 的未提交改动；t15 未新增产品改动。4173 的 `::1` PID 41204 preview 为 02:24 预存在进程，非本任务，未处置；本任务 127.0.0.1 端口/Edge/node 无残留。

---

## 7. 残余/已知边界（不阻塞）

1. **老存档世界条件规则**：若老档记录涉及 `testsGreen/flag` 规则，无法从 args 复原，按设计不归因真实 step，回退 `tool step0` +「这次没有成功拿到」建议；本报告已实测 `F-05.worldCondition.stepZero`（step0，不伪造）。
2. **习惯承诺 retry 边缘（low，t11 已披露）**：提交承诺后直接点「重试」重开同一关（不经过 `startLevel`）时，下一结算不显示新承诺为「上次承诺」；正常回大厅再进路径已实测通过。未在本轮修复范围。
3. 4173 `::1` preview（PID 41204）为 02:24 预存在进程，非本任务。

---

## 8. 未覆盖项

1. 真实 DeepSeek key 的 live 验收（本机无 key；mock live 覆盖契约）。
2. 人工视觉 / 0.5s 可读性盲测 / 视觉语义 / 全键盘完整通关 / L2–L5 逐鼠标 UI / 沙盒 seed 穷举（同 t4 报告 §13）。
3. `/api/debrief` 501 按规格保留。

---

## 9. 证据资产

| 文件 | 说明 |
|---|---|
| `logs/t15-gate-test.log` / `t15-gate-typecheck.log` / `t15-gate-build.log` | 三闸原始输出（337+134、typecheck、build） |
| `logs/t15-engine.log` | 244/244；F-04/F-01/F-05 probe 证据 |
| `logs/t15-extra.log` | t15 旧存档/探针严格性审计 17/17 |
| `logs/t15-ui-preview.log` | 84/84；F-02/F-03/验尸/徽章/存档 |
| `logs/t15-client.log` / `t15-server.log` / `t15-ui-dev.log` | 34/34、47/47、12/12 回归 |
| `logs/preview-*.png` | 最新 UI 截图（t14/t15 探针生成） |
| `product-files-r3-start.sha256` / `product-files-r3-end.sha256` | t15 前后一致 |
| `verify/t15.ts` | 本轮新增独立探针（旧存档兼容 + 探针/AC 静态审计） |

---

## 10. 结论

- **F-04 修复有效**：never-called 工具事实恢复 `origin=tool step0` + 点名工具 advice；L1/L4 独立复现通过；不可产出事实仍 `none`。
- **F-05 修复有效**：新记录 `factIds` 精确 provenance；老存档 args 精确匹配；世界条件不伪造 step；同工具多规则不再误记 step1。
- **F-01 无回退**：read_file step1 + evicted 3 + 作废建议；多工具取最新；初始槽/phantom/secret 不变。
- **F-02/F-03 无回退**：UI 84/84。
- **探针严格性完好**：t12 的严格断言与 AC-V2-AUT-03 测试均已恢复/保留；t14 未改 `verify/engine.ts`、`verify/ui.mjs`（mtime/hash 对照）；本轮 t15 未放宽任何断言，只新增独立探针。
- 全量门禁 337+134、typecheck、build 全绿；产品哈希 t14 修复后与 t15 前后一致，t15 未改产品代码。
- **建议：T15 通过，可进入 T6/T7 集成。**
