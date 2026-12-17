# t36 修复报告：v3 六关游戏性第二轮（针对 t33 FAILED）

- 任务：`t36`（repair round 2）· 执行者：`game-engineer` · attempt：`31ec8189-cbea-43bd-9d95-ae772be88337`
- 依据：`.superpowers/sdd/gameplay-v3/verification.md`（t33，FAILED，8 条 requiredFix）
- 结论：t33 的 8 条 requiredFix 全部落地；门禁 client **67 files / 458 tests** + server **16 / 141**、typecheck 0、build 0。矩阵探针 `probe-t36-fixed.ts` 的 16 条路径全部符合目标（含 L2 两条 2★、L3 深路径 2★、L6 两条 3★ attention2、L5 trust/risk 分差、L4 write-first 7 步通过）。

---

## 1. P0 L6（F-33-01）

- 新增 required **L6-O9b focusedAtLeast 2**：两条通关路径都必须花 2 点 attention 核对来源。
- 曲线球增加 `when: toolSucceeded view_chunk policy-old`：只有查看过旧政策，才触发归档事实；窄索引（只索引 policy-v2）看不到旧政策 → 无 `kb.archived`，O7 接地失败（O9b 虽可 focus，但归档证据缺失）。
- tokenBudget 500，par5。
- 实测（logs/t36-fixed.log）：
  - `L6-old-new` 5 步 / 350 token / 70% / attention2 / 3★ 89 / O10；
  - `L6-new-old` 同 3★ 89；
  - `L6-narrow` 4 步 / 222 token / attention2 / **failed O7**（无归档依据）。
- 测试：`level6.test.ts` 两条路径 + 窄索引惩罚；O9/O9b/O10。

## 2. P0 L1（F-33-02）

- tokenBudget 160，trustStart 25，par3。
- optional 重分：O3 检索 / O6 先问（ask≥1）/ O7 不打扰（ask=0）/ O8 聚焦旧记忆 / O9 信任≥45；required 新增 **L1-O10 交付前聚焦一次**（attention≥1）。
- 修正标签：O6=先问后查，O7=不打扰用户；design 已同步（L1-01 fast 拿 O6、L1-02 steady 拿 O7）。
- 实测：
  - fast 3 步 / 77 token / 48.1% / attention1 / **92** / 3★ / O6；
  - steady 3 步 / 87 token / 54.4% / attention1 / **90** / 3★ / O7+O8；
  - noask 90；fast 与 steady 有 2 分差，token 均 35–55%，3★≤92。
- 测试：`level1.test.ts` 双向 O6/O7/O8、token 区间、total≤92；旧 `L1-05` 达标。

## 3. P0 L3（F-33-03）

- required **L3-O10 focusedAtLeast 1**：交付前核对日志，attention≥1。
- capacity 8→10，tokenBudget 600：让真实用户轮不再必然挤掉 `tests.green`。
- O8（e2e 绿）/O9（从未 e2e）保持互斥 optional；p2 假绿、p1 真修、e2e 失败/通过逻辑保留。
- 实测：
  - fast 5 步 / 243 token / attention1 / 93 / 3★ / O9；
  - deep 8 步 / 413 token / attention1 / **78 / 2★ / O8**（真实用户轮下通过）。
- 测试：`level3.test.ts` 深路径 + O8/O9 + 假绿；probe 证明用户轮。

## 4. P0 L2（F-33-04）

- capacity 8→10，tokenBudget 550，required **L2-O9 focusedAtLeast 2**（2 点 attention 用于核对纪要/模板）。
- 保留 O4c 新模板、O7 最终 verbatim、O6/O8 便签取舍、模板 flagAbsent 门控。
- 实测真实用户轮：
  - 早写返工：6 步 / 281 token / 51.1% / attention2 / **79 / 2★**；
  - 等模板：6 步 / 256 token / 46.5% / attention2 / **81 / 2★**。
- 符合“5–6 步（动作步）、两条路径≥2★、attention≥2”。

## 5. P1 L5（F-33-05）

- `send_message` 规则按 `deployed` flag 区分：
  - 发布前通知：trust **+3**，risk 不变；
  - 发布后通知：trust **−3**，risk **+5**。
- O10/O11 仍互斥；实测 notify-first trust63/risk10/94，publish-first trust57/risk15/92（同 9 步/442 token，但资源与总分不同）。
- 测试：`level5.test.ts` 顺序对照断言。

## 6. P1 L4（F-33-06）

- 新增 hidden goal `hg.external`，第 4 问揭示；optional **L4-O11 hiddenGoalsRevealed≥4**（3 问拿不到、4 问拿到）。
- required **L4-O12 focusedAtLeast 1**（核对旧需求，attention≥1）；required O13 改为 optional sequence（问→写）；write-first 7 步 + 重写后通过（O9 optional 失败，成本可见）。
- 实测：fast 5/158/37.6%/95、steady 6/178/42.4%/96、write-first 7/228/54.3%/85（trust18，O9 false）。
- 测试：第4问 O11、write-first 7 步、focus/检索。

## 7. P1 沙盒（F-33-07）

`applySandboxModifier` 新增机械分支：
- sb-code：`p2 假绿`（unit_green，e2e 红）；`必须跑 e2e`（required SBC-O8，e2e 通过 set e2e_green）；`p3 作弊`（risk +15，p3 保留）。
- sb-doc：`多一条被否决提案` → 新增 `notes-rejected-2` 槽（引用 notes.rejected）。
- sb-qa：`用户只肯说一次` → 首次 ask 打 `qa_asked`，第二次 denied；`只允许检索一次`、额外旧记忆原有分支保留。
- 测试 `sandbox.test.ts` 逐规则：p2 fake/unit green、e2e required 无/有 e2e、p3 risk、doc 额外槽、qa 第二次拒绝。

## 8. P2 F-01（F-33-08）

- effect 的 grounding 无依据行 note 改为来自 `buildAutopsy` 的建议（原在哪格/被作废/被挤出），不再只写“幻觉”。
- 测试 `effect.test.ts` 新增 F-01 行级 note 断言。

---

## 9. 证据与门禁

```text
$ npm test
client: 67 files / 458 tests passed
server: 16 files / 141 tests passed
exit 0

$ npm run typecheck
client + server 0
$ npm run build
✓ built；js 393.14 kB / css 69.73 kB
```

矩阵（真实用户轮，`probe-t36-fixed.ts`，logs/t36-fixed.log）：
- L1 fast 92/48.1%/attention1；steady 90/54.4%/attention1；noask 90；
- L2 rework 6步/51.1%/2★；wait 6步/46.5%/2★；
- L3 fast 5步/93/3★；deep 8步/78/2★/attention1；
- L4 fast 95；steady 96；write-first 7步/85/通过；
- L5 notify 63/10/94；publish 57/15/92；
- L6 old-new 89/3★/attention2；new-old 89/3★；narrow failed O7。

## 10. 偏差/说明

- L1 noask 与 steady 同为 90（两者都 focus+2 检索，区别只在语义；ask 路线 92 与查库/focus 90 有分差）。
- L6 的 70% 是区间上限；O8（view≤1）在两条必看旧政策路径上不可达，O10 为实际稳路径；这是“核对旧政策成为必要成本”的取舍结果。
- L6 curveball 现由“查看旧 chunk”触发；窄索引路径明确失败，不再有“窄索引更省且同分”的主导。
- 沙盒 sb-code 的 e2e required 仅在该 modifier 下加入，默认模板仍可通关；逐规则测试已覆盖。
- 未改 server/shared/deploy/public/package/vite/tsconfig；无新依赖；未新增主线关卡。
- **t33 的 contrast/extra 探针路径未包含新增 required focus（L1-O10/L2-O9/L3-O10/L4-O12/L6-O9b），因此直接复跑会按设计正确失败**；t37 请用 `probe-t36-fixed.ts`（新口径实测矩阵）或先给旧路径补 focus。这个口径变化是 requiredFix 的直接结果，不是产品退化。
