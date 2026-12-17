# t39 复验报告：v3 修复轮 t38（verification round 3）

- 任务：`t39`（verification · round 3）· 执行者：`verifier` · attempt：`d516bc0e-1ffb-4566-9040-5cc077f069af`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器`
- 验证对象：**HEAD `bf565d0f8702c352655122b59356d1896a79a2de`（t38 提交，= origin/main，工作树 clean）**
- 依据：`design.md` §12（t38 更新口径）、`implementation-report-t38.md`、更新后的 `probe-t37-dominance.ts` / `probe-t36-fixed.ts`
- **结论：NEEDS_REVISION（failed）**。t37 的 L2/L5 项已关闭，L1/L3 按 design §12 明确接受更优解；但 **L6 仍有严格支配**：`new-old`（91/O10+O11）与 `old-new`（89/O10）同 5 步/350 token/attention2/3★，`new-old` 多 2 分且多 O11，`old-new` 无任何唯一收益。按 acceptance「存在严格支配即 failed」判 needs_revision。

---

## 1. 字节绑定与门禁

| 项 | 值 |
|---|---|
| HEAD | `bf565d0f8702c352655122b59356d1896a79a2de` = `origin/main`；`git status` clean |
| t38 提交范围 | `28de43c..bf565d0` **9 文件**（3 src + 6 tests）；**96 insertions / 12 deletions** |
| 产品面 | **213 文件**；清单 `gameplay-v3/verification-t38-product.sha256` |
| **产品聚合哈希** | **`299d707536c8b101d268336971bbc9bdb4daa4b08542709d1cb334f95a9c7401`**（清单原始字节 SHA256；逐文件 0 diff） |
| 未改范围 | `git diff --name-only 28de43c..bf565d0 -- server shared deploy public package*.json vite.config* vitest*.config* tsconfig* README.md index.html .env.example` → **0** |
| 依赖 | `package.json`/`package-lock.json` 无 diff；无新依赖 |
| `.superpowers` | `git ls-files .superpowers`=0 |

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm test` | **0** | client **67 files / 459 tests**、server **16 files / 141 tests** |
| `npm run typecheck` | **0** | client + server 无输出 |
| `npm run build` | **0** | `dist/index-DRZQIM2W.js 393.71 kB`、`css 69.73 kB`；dist 敏感串 0 |
| `npx tsx probe-t37-dominance.ts` | **0** | 更新版复跑（L2/L5 非支配；L6 详见 §3） |
| `npx tsx probe-t36-fixed.ts` | **0** | 16 条路径复跑 |

---

## 2. t37 findings 处置

| finding | 状态 | t39 证据 |
|---|---|---|
| F-37-01 L2 wait 严格支配 rework | **关闭** | rework 80 分/281 token/O10+O11+O12；wait 79/256/O10–；均 6 步/2★/attention2；分数 vs token 互换，rework 有 unique optional → 无严格支配 |
| F-37-02 L6 O8 不可达 | **部分** | O8 已删；O10/O11 可达；narrow 仍失败；**new-old 仍严格支配 old-new**（§3） |
| F-37-03 L5 publish 不省步 | **关闭** | notify-first 10 步/522/89/trust63/risk10；publish-first 9 步/442/92/trust57/risk15；publish 实际省 1 步/80 token，代价 trust/risk；无严格支配 |
| F-37-04 L1 fast 支配 steady | **按 design 接受** | design §12 明确 fast 92/77 更优、steady 90/87 是多花 token 买 O7 的次优；测试断言 fast>steady，不再声称等价 |
| F-37-05 L3 fast 支配 deep | **按 design 接受** | design §12 明确 fast 93/243 更优、deep 78/413 是更低分验证路径；测试保留 fast>deep 与 O8/O9 对照 |

---

## 3. 逐关实测与支配性

| 关 | 证据 |
|---|---|
| L1 | fast 3/77/48.1%/att1/3★/92；steady 3/87/54.4%/att1/3★/90；O6 vs O7；design §12 明确接受 fast 更优，测试一致 |
| L2 | rework 6/281/51.1%/att2/2★/80，O10+O11+O12；wait 6/256/46.5%/att2/2★/79，无 O10/O11/O12；两者分数/token 互换，无严格支配 |
| L3 | fast 5/243/40.5%/att1/3★/93；deep 8/413/68.8%/att1/2★/78，O8；design §12 明确接受 fast 更优；测试一致 |
| L4 | fast 5/158/95；steady 6/178/96；write-first 7/228/85（O9 失败）；无严格支配 |
| L5 | notify 10/522/61.4%/att2/3★/89/trust63/risk10；publish 9/442/52%/att2/3★/92/trust57/risk15；publish 省 1 步但分/信任低，无严格支配 |
| **L6** | **old-new 5/350/70%/att2/3★/89，O10、O11=false**；**new-old 5/350/70%/att2/3★/91，O10、O11=true**；narrow 4/222/0★（O7 失败） |
| L6 判定 | new-old 与 old-new 的 step/token/attention/stars 完全相同；new-old 总分 +2 且多 O11；old-new 无 unique optional → **new-old 严格支配 old-new**，`L6 old==new=false` 只证明“不完全相同”，不证明“无支配” |
| 沙盒 | t36/t38 逐规则机械测试通过（p2 假绿/e2e required/p3、doc 额外否决、qa 第二次拒绝）；SB 通过 |

---

## 4. 测试完整性、范围与依赖

- 测试：client 459（+1）、server 141；全绿；t38 新增 L2 O10/O11/O12 差异断言、L5 `notifyFirst.step === publishFirst.step + 1`、L6 O11 路径断言。
- 删除行：`git diff 28de43c..bf565d0 -- tests` 仅 4 行删除（L6-O8 已按 design 删除；L5 旧两条路径改为带第二次 deploy 的 notify 路径；L6 O8 断言删除），均为 t38 口径替换，无静默弱化；**但 L6 old-new/new-old 的 O11 差异测试只证明可区分，未断言 old-new 不被支配**。
- 范围：9 文件全在 `src/`/`tests/`；无 server/shared/deploy/public/package/vite/tsconfig/README/index 改动；无新依赖。
- 产品哈希：213 文件 `299d7075…`，逐文件 0 diff；HEAD bf565d0 clean。
- 旧 t33 探针 OUTDATED（缺 required focus）；本轮使用更新的 t36/t37 probe。

---

## 5. Verdict 与 requiredFix

**verdict = NEEDS_REVISION（failed）**：仅剩 L6 一处严格支配；其余 t37 findings 已关闭或按 design §12 明确接受。

| # | 严重度 | 问题 | requiredFix |
|---|---|---|---|
| F-39-01 | **high** | L6 new-old（91/O10+O11）严格支配 old-new（89/O10）：同 step/token/attention/stars，new-old 多 2 分且多 O11，old-new 无唯一收益 | 给 old-new 一个 unique optional/分数/资源收益，或给 new-old 增加成本（多一步/token/少一个 optional）；或按 L1/L3 方式在 design §12 明确声明接受 new-old 更优并补 old-new 的唯一价值，否则需删除旧路径并改 acceptance。 |

修复后建议复跑：更新版 `probe-t37-dominance.ts`（增加 new-old>old-old 判定）、L6 双路径测试、全量 459+141/typecheck/build；t40 复审。

---

## 6. 证据文件

| 文件 | 内容 |
|---|---|
| `logs/t39-gate-test.log` / typecheck / build | 459+141、typecheck、build |
| `logs/t39-dominance-rerun.log` | 更新版 dominance：L2/L5 非支配；L6 new-old 89/91、O11 差异 |
| `logs/t39-fixed-rerun.log` | t36 矩阵 16 路径复跑 |
| `verification-t38-product.sha256` | 213 文件产品清单 |
| `probe-t37-dominance.ts` | 更新版独立对照探针（t38 修订） |
