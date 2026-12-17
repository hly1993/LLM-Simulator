# t37 复验报告：v3 修复轮 t36（verification round 2）

- 任务：`t37`（verification · round 2）· 执行者：`verifier` · attempt：`af0534eb-1c0a-48e5-9937-6e065d155893`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器`
- 验证对象：**HEAD `28de43c670d80179d7f5cc6a4f389cf318dff2fe`（t36 提交，= origin/main，工作树 clean）**
- 依据：`design.md`（t31 + §11 t36 修复口径）、`implementation-report-t36.md`、`probe-t36-fixed.ts`
- **结论：NEEDS_REVISION（failed）**。门禁全绿、t33 的 8 条 requiredFix 大多有机械落地；但仍有可复现的**严格支配路径**与**不可达 optional**：L2 wait 支配 rework（两者 optional 相同）、L6 `O8` 不可达且两条全量路径完全相同、L5 notify 支配 publish、L1/L3 快路径分数/资源全面优于稳路径。按 acceptance「存在主导策略即 failed」判 needs_revision。

---

## 1. 字节绑定与门禁

| 项 | 值 |
|---|---|
| HEAD | `28de43c670d80179d7f5cc6a4f389cf318dff2fe` = `origin/main`；`git status` clean |
| t36 提交范围 | `3581064..28de43c` **23 文件**（8 src + 15 tests）；**492 insertions / 32 deletions** |
| 产品面 | **213 文件**；清单 `gameplay-v3/verification-t36-product.sha256` |
| **产品聚合哈希** | **`1348407aa95557b42b5d4c9a5509a5a77873242113a023047ca0369d7a90197f`**（清单原始字节 SHA256） |
| 未改范围 | `git diff --name-only 3581064..28de43c -- server shared deploy public package*.json vite.config* vitest*.config* tsconfig* README.md index.html .env.example` → **0** |
| 依赖 | `package.json`/`package-lock.json` 无 diff；无新依赖 |
| `.superpowers` | `git ls-files .superpowers`=0 |

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm test` | **0** | client **67 files / 458 tests**、server **16 files / 141 tests**（t36 报告 458/141，一致） |
| `npm run typecheck` | **0** | client + server 无输出 |
| `npm run build` | **0** | `dist/index-CzyEyxxw.js 393.14 kB`、`css 69.73 kB`；dist 敏感串 0 |
| `npx tsx probe-t36-fixed.ts` | **0** | 15 条路径复跑，与 t36 报告一致（见 §3） |
| `npx tsx probe-t37-dominance.ts` | **0** | 独立支配性判定（见 §4） |

---

## 2. t33 → t36 的 8 条 requiredFix 状态

| requiredFix | 落地 | t37 判定 |
|---|---|---|
| F-33-01 L6 attention/O9/窄索引 | O9b focus≥2；curveball 需 view policy-old；narrow 失败；两条全量 5 步/3★/attention2 | **部分**：O8 不可达、两条全量路径完全相同（§4.3） |
| F-33-02 L1 计分/token/attention/L1-01-02 | fast 92/48.1%/att1；steady 90/54.4%/att1；L1-05≤92；O6/O7 标签修正 | **部分**：fast 严格支配 steady（§4.1） |
| F-33-03 L3 深 e2e 双路径 | fast 5 步/93/3★；deep 8 步/78/2★/att1 | **部分**：fast 严格支配 deep（§4.2） |
| F-33-04 L2 双路径/5–6 步 | rework 6 步/281/79/2★；wait 6 步/256/81/2★；attention2 | **部分**：wait 严格支配 rework 且 optional 相同（§4.4） |
| F-33-05 L5 notify/publish 差异 | notify trust63/risk10/94；publish trust57/risk15/92；同 9 步/442 token | **部分**：notify 严格支配 publish（§4.5） |
| F-33-06 L4 第4问/返工 | fast95、steady96、write-first 7 步/85；attention1 | **PASS**（fast 95 vs steady96：steady 多 1 分但多 1 步/20 token；非严格支配） |
| F-33-07 沙盒 3×3 机械规则 | sandbox tests 逐规则：sb-code p2/e2e/p3、sb-doc 否决、sb-qa 第二次拒绝均 PASS | **PASS** |
| F-33-08 F-01 行级归因 | effect test「F-01：无依据行的 note 来自 autopsy」PASS | **PASS** |

---

## 3. 逐关实测（t36 probe 复跑 + 独立对照）

| 关 | 路径 | 结果（step/token/ratio/attention/stars/total/optional） |
|---|---|---|
| L1 | fast | 3/77/48.1%/1/3★/92：O3/O6/O8 |
| L1 | steady | 3/87/54.4%/1/3★/90：O3/O7/O8 |
| L1 | noask | 与 steady 同（同动作） |
| L2 | rework | 6/281/51.1%/2/2★/79：O6 |
| L2 | wait | 6/256/46.5%/2/2★/81：O6 |
| L3 | fast | 5/243/40.5%/1/3★/93：O2/O9 |
| L3 | deep | 8/413/68.8%/1/2★/78：O2/O8 |
| L4 | fast | 5/158/37.6%/1/3★/95：O9/O10/O13 |
| L4 | steady | 6/178/42.4%/1/3★/96：O9/O10/O11/O13 |
| L4 | write-first | 7/228/54.3%/1/3★/85（trust18，O9 失败） |
| L5 | notify-first | 9/442/52.0%/2/3★/94/trust63/risk10：O10 |
| L5 | publish-first | 9/442/52.0%/2/3★/92/trust57/risk15：O11 |
| L6 | old-new | 5/350/70.0%/2/3★/89：O10（O8 失败） |
| L6 | new-old | 5/350/70.0%/2/3★/89：O10（O8 失败） |
| L6 | narrow | 4/222/44.4%/0★：O7 失败（无归档依据） |

结论：所有路径均含 required focus，t33 旧探针的失败确实是**口径过期**，不是产品退化；门禁/数值目标大体达标。但数值目标之外，仍有支配性/不可达问题。

---

## 4. 独立支配性判定（`probe-t37-dominance.ts`）

判定规则：两条均 passed、a.stars≥b.stars、a.total≥b.total、a.step≤b.step、a.tokens≤b.tokens、a.attention≤b.attention，且至少一项严格更优。

| 对照 | 结果 | 关键数据 |
|---|---|---|
| **L2 wait vs rework** | **wait 严格支配** | 均 6 步/2★/attention2；wait 81 分/256 token vs rework 79 分/281 token；**optional 均为 O6:Y/O8:N**，无任何补偿 |
| **L6 old-new vs new-old** | **完全相同** | 均 5/350/70%/attention2/89/O10；仅查看顺序不同 |
| **L6 one-view** | **失败** | build all→search→view policy-v2→focus2→说：passed=false，O7 无归档依据；`L6-O8` 只在失败路径出现 |
| **L5 notify vs publish** | **notify 严格支配** | 均 9 步/442 token/attention2/3★；notify 94/trust63/risk10 vs publish 92/trust57/risk15；O10/O11 仅标签不同 |
| **L1 fast vs steady** | **fast 严格支配** | 均 3 步/3★/attention1；fast 92/77 token/trust36 vs steady 90/87 token/trust30；O6 vs O7 不能补偿分差 |
| **L3 fast vs deep** | **fast 严格支配** | fast 5/243/93/3★ vs deep 8/413/78/2★；O9 vs O8 是唯一差异，deep 无总分/资源优势 |
| L4 steady vs fast | 非支配 | steady +1 分，但 +1 步/+20 token；可行取舍 |

---

## 5. 具体 finding

### F-37-01（high）：L2 wait 严格支配 rework，签名决策失效
- 证据：`logs/t37-dominance.log`：wait 81/256 vs rework 79/281；均 6 步/2★/attention2；optional 均 O6，无 O8。
- 设计原意：早写返工应省 1 步后付返工成本；实际 rework 与 wait 同为 6 步，且 token/总分更差，早写没有任何“快”的收益。
- requiredFix：给 rework 路径一个真实优势（省 1 步/token、unique optional，或让 wait 付等待成本），并补两条路径的对照断言；否则应改 design 把“早写”标为失败陷阱，而非签名成功路径。

### F-37-02（high）：L6 `L6-O8` 不可达、两条全量路径完全相同、设计矩阵 L6-03 仍写“只看现行+曲线球”
- 证据：old-new/new-old 均 5/350/89/O10；one-view 失败；`tests/levels/level6.test.ts` 把旧 `expect(L6-O8).toBe(true)` 改为 `false`；design §7.2 L6-03 仍要求“只看现行 + 曲线球 → O9 通过”。
- 设计原意：O8（只看 1 份）vs O10（看 2 份）的“看几份 vs 预算”取舍；现在 O8 永不可达，narrow 失败，O9b 强制 focus2 + 看旧政策，实际只剩“全量索引 + 看两份”的单一路径。
- requiredFix：恢复一个合法 O8 快路径（例如曲线球在没有 view old 时也提供归档事实，或给只查看现行的路径另一种归档依据），并保持 O9/O9b；或明确删除 O8、更新 design §4.6/§7.2/§11 与测试，不再声称两条取舍。

### F-37-03（medium）：L5 publish-first 被 notify-first 严格支配，顺序选择的“快”身份丢失
- 证据：两者均 9 步/442 token/attention2/3★；notify 94/trust63/risk10 vs publish 92/trust57/risk15。设计 §4.5 原意：先发布省 1 步但 trust−3；现在发布不省步，只多扣信任/风险。
- requiredFix：给 publish-first 实际的步数/token 优势，或让 notify-first 付出等待成本；补“省步”断言，避免只是给 notify 加 buff。

### F-37-04（low）：L1 fast 严格支配 steady
- fast 92/77/trust36 vs steady 90/87/trust30；均 3★/attention1；O6 vs O7 是唯一差异，O7 没有分数补偿。设计 §11 已记录 fast92/steady90，但若“分数/资源”是主目标，steady 仍是无理由选择。
- requiredFix：把 O7 的分数/信任收益调到足以补偿，或给 steady 更低 token；否则明确设计接受“fast 是更优解”。

### F-37-05（low）：L3 fast 严格支配 deep
- fast 93/243/5 步 vs deep 78/413/8 步；deep 唯一收益 O8（可选），但总分/资源/星级都更低。设计接受 deep ≥2★，但“验证深度”仍无正反馈。
- requiredFix：让 O8 带来可量化分数/信任收益，或降低 deep 的 token/步数成本；否则 deep 只是“更差但能过”的路径。

### 覆盖缺口
- L6 O8 旧正向断言被改成 false，design §7.2 L6-03 未同步；`O8` 现在没有可达成功断言。
- 未覆盖真实浏览器 B-01..B-10；本轮为引擎/组件测试。

---

## 6. 测试完整性/范围/依赖

- 测试：client 458（+8）、server 141；全绿；矩阵定向 **109/109**（含 F-01、沙盒逐规则、L4 write-first、L5 顺序代价）。
- `git diff 3581064..28de43c -- tests` 删除 **16 行**，均为 v3 新 required 的替换（L1 focus 插入/O6/O7 调整、L6 改为必看旧政策、UI 信任基线 55→25）；无静默删除覆盖点，但 **L6-O8 正向覆盖被改成负向**，对应 F-37-02。
- 范围：23 文件全在 `src/`/`tests/`；无 server/shared/deploy/public/package/vite/tsconfig/README/index 改动；无新依赖。
- 产品哈希：213 文件 `1348407a…`（清单原始字节），逐文件 0 diff；HEAD 28de43c clean。
- t33 旧探针 `probe-t33-contrast.ts`/`probe-t33-extra.ts` **OUTDATED**（缺 required focus），不作为回归信号；本报告使用 t36 probe + 独立 dominance probe。

---

## 7. Verdict 与 requiredFix

**verdict = NEEDS_REVISION（failed）**：8 条 t33 requiredFix 的机械目标大多达成，但存在严格支配/不可达路径，未满足“每关有真实选择与代价、无主导策略”的 acceptance。

| # | 严重度 | 要求 |
|---|---|---|
| F-37-01 | high | L2 rework 获得真实优势或 wait 付成本；补双路径对照；否则改 design 标为陷阱 |
| F-37-02 | high | 恢复 L6 O8 快路径并保留 O9/O9b，或删除 O8/同步 design §4.6/§7.2/§11+测试；两条路径必须可区分 |
| F-37-03 | medium | L5 publish-first 获得真实省步/省 token，或 notify-first 付等待成本；补“省步”断言 |
| F-37-04 | low | L1 O7 给足补偿或降低 steady token，否则明确 fast 为更优解 |
| F-37-05 | low | L3 O8/deep 获得分数/信任正反馈或降低 deep 成本 |

修复后需重新跑：`probe-t36-fixed.ts`（更新矩阵）、`probe-t37-dominance.ts`、L2/L5/L6 测试与全量门禁；t38 复审。

---

## 8. 证据文件

| 文件 | 内容 |
|---|---|
| `logs/t37-gate-test.log` / typecheck / build | 458+141、typecheck、build |
| `logs/t37-t36-probe-rerun.log` | t36 矩阵复跑（15 路径） |
| `logs/t37-dominance.log` | 独立支配性/one-view 判定 |
| `logs/t37-matrix-tests.log` | 109/109 定向测试（F-01、沙盒、L4/L5 等） |
| `probe-t37-dominance.ts` | 独立对照探针 |
| `verification-t36-product.sha256` | 213 文件产品清单 |
