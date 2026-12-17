# 独立验证报告（t20 / r2）：r2 修复、两仓同步与发布物最终验证

- 验证者：verifier（独立验证，未参与 t11/t13/t15/t17/t19 实现）
- 验证时间：2026-12-15（本地）
- 验证对象：`D:\LLM模拟器`（主仓）与 `D:\LLM模拟器-win7`（Win7 副本）r2 最终工作树、`dist` 与 `dist-win7.zip`
- 任务：t20（verification），attempt 1，inScope 仅 `.superpowers/sdd/llm-sim-review-fixes/`
- 结论：**通过**（无阻断问题；4 条低风险观察项/人工确认项见第 5 节）

> 基线：两仓 git HEAD 均为 `f351cef fix(v3): give L6 retrieval order paths unique optionals`，未 commit/push。相对 t5 验证快照（2026-12-15 09:55 左右），r2 变更文件为：`src/engine/persona.ts`、`tests/engine/persona.test.ts`、`src/llm/request.ts`、`server/validate.ts`、`tests/server/schema.test.ts`、`tests/ui/llmClient.test.ts`、`src/ui/components/ModalDialog.tsx`、`src/App.tsx`、`src/ui/screens/GameScreen.tsx`、`tests/ui/a11y.test.tsx`、`tests/ui/GameScreen.test.tsx`、`tests/ui/ResultOverlay.test.tsx`、`docs/superpowers/specs/2026-12-15-review-fixes-design.md`、`README.md`；另有 t19 重新同步 Win7 副本/重建 dist 与 `dist-win7.zip`。本报告未修改业务源码，仅新增本报告与只读探针 `verify-probe-r2.ts`。

---

## 1. 全量门禁（本轮独立重跑）

### 1.1 主仓 `D:\LLM模拟器`

| 命令 | 结果 | 关键输出 |
|---|---|---|
| `npm test` | 通过（exit 0） | 客户端 `Test Files 76 passed (76) / Tests 575 passed (575)`；服务端 `Test Files 18 passed (18) / Tests 178 passed (178)`（较 t5 的 566/177 分别 +9 与 +1，反映 r2 新增用例） |
| `npm run typecheck` | 通过（exit 0） | `tsc -p tsconfig.json --noEmit` 与 `tsc -p tsconfig.server.json --noEmit` 均通过 |
| `npm run build` | 通过（exit 0） | `dist/index.html` 0.68 kB、`dist/assets/index-0MTnKXmm.css` 71.18 kB、`dist/assets/index-DIRkgUXS.js` 460.64 kB |
| `npm audit --omit=dev` | 通过（exit 0） | `found 0 vulnerabilities` |
| `npm audit` | 通过（exit 0） | `found 0 vulnerabilities` |
| `npx tsx .superpowers/sdd/llm-sim-review-fixes/verify-probe-r2.ts` | 通过（exit 0） | r2 探针 13/13 PASS（`TOTAL_CHECKS=13 EXIT=0`） |
| `npx tsx .superpowers/sdd/llm-sim-review-fixes/verify-probe.ts` | 通过（exit 0） | t5 探针 19/19 PASS（`TOTAL_CHECKS=19 EXIT=0`），确认先前修复无回归 |
| Git Bash 5.2.37 `bash -n deploy/cloud/deploy.sh` / `verify-rollback.sh` | 通过（exit 0） | 语法检查通过 |
| `bash deploy/cloud/verify-rollback.sh` | 通过（exit 0） | `rollback verification: pass=93 fail=0` |

### 1.2 Win7 副本 `D:\LLM模拟器-win7`

| 命令 | 结果 | 关键输出 |
|---|---|---|
| `npm --prefix ../LLM模拟器-win7 test` | 通过（exit 0） | 客户端 76 文件 / 575 测试通过；服务端 18 文件 / 178 测试通过（另单独复跑 `test:client`：`76 passed / 575 passed`） |
| `npm --prefix ../LLM模拟器-win7 run typecheck` | 通过（exit 0） | 客户端 + 服务端 TS project 均通过 |
| `npm --prefix ../LLM模拟器-win7 run build` | 通过（exit 0） | `index-0MTnKXmm.css` / `index-DIRkgUXS.js`，与主仓产物一致 |
| Win7 `npm audit --omit=dev` | 通过（exit 0） | `found 0 vulnerabilities` |
| Win7 `npm audit` | 通过（exit 0） | `found 0 vulnerabilities` |

### 1.3 无真实网络/付费 LLM/真实部署/提交

- 测试全部注入 fake `fetch`；`tests/server/noNetwork.test.ts`、`tests/ui/noNetwork.test.tsx` 通过；真实 `fetch` 仅指向测试内 `127.0.0.1` 临时端口。
- r2 变更文件无网络调用（`src/engine/persona.ts`、`src/llm/request.ts`、`server/validate.ts` 均为纯函数/校验；`ModalDialog.tsx`、`App.tsx`、`GameScreen.tsx` 仅 DOM/状态逻辑）。
- 两仓 HEAD 未变（`f351cef`），无 commit/push；未运行真实 `deploy/cloud/deploy.sh`（仅语法检查与本地沙箱 `verify-rollback.sh`），本机无 `C:\opt\agent-internals`；Win7 无 `.env`，主仓 `.env` 被 `.gitignore` 忽略且未跟踪。

---

## 2. r2 修复逐项复核

### 2.1 t11：persona expert 具体性边界 + memoryWritesAtMost 文档/实现一致（通过）

- **spec 更新**：`docs/superpowers/specs/2026-12-15-review-fixes-design.md:82-89` 明确「别的/其他」泛化话术为模糊；疑问用法的「几」须为量词形式或带问号，避免「几乎…」误判；去除「哪 + 量词」「一/两/几/半 + 量词」结构后不足 2 字判模糊；验收覆盖「能问点别的吗」「还有其他问题吗」「哪一个」「哪一项」「几乎每周都上线」。
- **实现**：`src/engine/persona.ts`
  - `VAGUE_MARKERS`（第 4-20 行）新增 `别的`、`其他`（保留 `随便/聊聊/都行/看着办/不知道/还有吗/有啥/怎么样/咋办` 等）。
  - `QUESTION_MARKERS`（第 22-23 行）中「几」限定为 `几(?:个|项|条|次|种|位|名|件|份|页|步|轮|点|些|天|周|月|年|日|号|岁|时)`，裸「几」不再作为疑问标记（带 `?/？` 仍可作为疑问标记）。
  - `QUESTION_WORDS`（第 25-26 行）覆盖 `哪(?:[一两几半]?[量词]|些)?`；新增 `QUANTIFIER_WORDS`（第 33-34 行）去除「一/两/几/半 + 量词」；`isSpecificQuestion` 依次去疑问词、填充词、量词结构后要求剩余 ≥2 字（第 41-52 行）。
  - `askUserTrustDelta` 仍为 expert 具体 +2 / 模糊 −2（第 64-67 行），与 spec 一致。
- **测试**：`tests/engine/persona.test.ts:32-52` 覆盖 `灰度比例是多少？/负责人是谁？/这个筛选给谁用？/什么时候要上线？` 为具体 +2；`随便聊聊/还有别的吗/能问点别的吗/还有其他问题吗/哪一个/哪一项/哪一条/几乎每周都上线/怎么样/嗯` 为模糊 −2；`isSpecificQuestion('几乎每周都上线')` 为 false。Persona 测试 4 项全绿。
- **独立探针**：`verify-probe-r2.ts` 13 例 persona 边界全部通过（含 L4 expert 的 `负责人是谁？` +2），并验证 `isSpecificQuestion` 边界。
- **memoryWritesAtMost**：`docs/superpowers/specs/2026-12-15-review-fixes-design.md:49` 已说明该约束型目标无可降低便签数的引擎动作，应返回页签提示；`src/engine/coach.ts:302` 实际返回 `{ kind: 'tab', tab: 'speak' }`，不再伪造不可执行候选。`tests/engine/coach.test.ts` 9 项通过；独立探针验证直接调用及 L2 实际 `memoryWritesAtMost` 目标均返回可执行页签。

### 2.2 t13：客户端全分句残留校验 + 前导小数双端拒绝（通过）

- **客户端全分句残留**：`src/llm/request.ts`
  - 新增 `isClauseGrounded`（第 233-277 行）：对建议原文按 `[。；;！!？?\n，,]` 切出的**每个分句**调用 `matchClaims`；仅当词表命中且所有命中事实均接地且在声明 `factIds` 中时才允许移除该 pattern，再移除声明 label 与脚手架（新增引擎 Hedge/客套词 `不知道/不确定/没查到/查不到/我需要确认/我再查一下/抱歉/拿不准/请问/麻烦你/没问题/稍等/马上/我看一下/谢谢/你好` 等，第 160-176 行），剩余必须为空；空分句直接放行。
  - `curateSuggestions` 改为 `clausesGrounded = suggestion.text.split(...).every(clause => isClauseGrounded(...))`（第 302-306 行），不再只遍历 `report.unverifiedText`；保留 `assertedFacts` 接地/属于声明 factIds、声明 factIds 全部接地、数字来源、`groundedByLexicon || groundedByLabel`（第 307-321 行）。
  - 证据：`tests/ui/llmClient.test.ts:472-583` 覆盖并全部通过：
    - 拒绝「我按「用户说过的事实」来回复。张伟。」与「关于「用户说过的事实」，我先按这个处理。今晚八点上线。」（无线索词分句）；
    - 接受 `local`（`我按「label」来回复。`）、`fallback`（`关于「label」，我先按这个处理。`）、`supplement`（`补充一点：label。`）、`confirm`（`已确认：label。`）、经词表确认的「核心事实成立。」及混合合法断言；
    - 拒绝未接地/未在声明 factIds 中的词表断言分句；
    - 独立探针复验上述正反例及模板保留（全部 PASS）。
- **前导小数 `.5`/`．５` 双端拒绝**：
  - 服务端 `server/validate.ts:138-140` 与客户端 `src/llm/request.ts:118-120` 数字正则统一为 `(?:\d+(?:\.\d+)?|\.\d+)`（先 NFKC）；`.5` 为完整 token，不会退化成 `5`；全角 `．５` 经 NFKC 等价 `.5`。
  - 证据：`tests/server/schema.test.ts:380-459`（`5.5` 拆分、全角数字、前导小数 `.5`/`．５` 拒绝；`5%`、`5.5%` 标签保留）31 项全绿；`tests/ui/llmClient.test.ts:543-583` 验证客户端 `.5`/`．５` 拒绝、`5%`/`５%`/`5.5` 保留。独立探针验证服务端用户台词/建议与客户端 `curateSuggestions` 的 `.5`/`．５` 拒绝与 `5`/`5.5` 合法保留。
- **服务端原有反例不回归**：2 字片段夹带断言、完整 label 夹带「负责人是张伟」、`5.5` 拆分、全角编造数字均拒绝（`tests/server/schema.test.ts:331-424` 及 `verify-probe.ts` 19 项全通过）。

### 2.3 t15：ModalDialog 模态契约、主线 run 保留、帮助 `?` 关闭、重试习惯同步（通过）

- **ModalDialog**：`src/ui/components/ModalDialog.tsx`
  - 显式 `role={role ?? 'dialog'}` 与 `aria-modal="true"`（第 111-112 行）。
  - 记录打开前 `document.activeElement`；支持 `showModal` 时走原生模态，并在卸载/关闭时归还焦点（第 53-59、95-104 行）。
  - 无 `showModal` 降级：设置 `open`，注册 document keydown 处理 `Escape` → `onCloseRef.current()` 与 `Tab`/`Shift+Tab` 焦点陷阱（首尾循环、焦点在 dialog 外时拉回首/尾元素）并过滤 IME；卸载时清理监听（第 61-97 行）。
  - 证据：`tests/ui/a11y.test.tsx:50-58`（帮助 dialog 原生 `tagName=DIALOG`/`open`/`role=dialog`/`aria-modal=true`）；`:120-143` 概念卡/结算关闭后焦点归还触发按钮；`:145-176` 无 `showModal` 回退保留 `aria-modal`、Tab 首尾循环、Esc 关闭；`:180-203` 帮助打开后 `?` 再按关闭、`1–5/s/u/Enter` 不触发后台。`tests/ui/ResultOverlay.test.tsx:48-55`、`tests/ui/GameScreen.test.tsx:30-36` 断言 dialog 标签/open/aria-modal。a11y 测试由 6 增至 9 项、全部通过。
- **帮助 `?` 可关闭且后台快捷键停用**：`src/ui/screens/GameScreen.tsx:179-191` 在 `helpOpen` 时注册 document keydown，忽略 IME/repeat/ctrl/meta/alt，仅 `?` 时 `preventDefault` 并关闭帮助；`useKeyboard` 的 `enabled` 在 `helpOpen` 时为 false（第 382-383 行），后台 1–5/s/u/Enter 不生效。测试见 `tests/ui/a11y.test.tsx:180-203`。
- **startExpert / startDrill 不清主线 run**：`src/App.tsx:195-224` 已移除 t5 中 `persist({ ...saveRef.current, run: null })`；两者进入非标准模式时不改存档 `run`，且 `handleStateChange` 对非标准直接返回（第 249-252 行），不会覆盖主线 run。证据：`tests/ui/GameScreen.test.tsx:117-148` 预置主线 run 后进入并退出专家与短训，断言 `readSave().run` 与整份存档与进入前完全一致（12 项全绿）。
- **主线重试刷新 habitAtStart**：`src/App.tsx:292-309` 主线结算在 `decision === 'retry'` 时 `setHabitAtStart(progress.habit)`；`handleResultDecision` 落盘时保留面板期间新提交的 `habit`（`{ ...recorded, habit: current.progress.habit }`）。证据：`tests/ui/GameScreen.test.tsx:150-195` 结算提交新习惯→重试后 `habit-reminder` 显示新承诺、下一局「上次承诺」为新习惯、`habitHistory` 首条为旧承诺、末条为新承诺。测试通过。
- **测试断言恢复**：a11y/ResultOverlay/GameScreen 测试均明确断言 `tagName === 'DIALOG'`、`open`、`aria-modal="true"`、焦点在 dialog 内及关闭归还；无弱化或删除既有可访问性断言。

### 2.4 t17：README 应急修正/撤回措辞（通过）

- `README.md:113` 现为：「应急修正与普通撤回次数相互独立（不消耗撤回次数），但共用上一步快照：修正会消费快照，因此修正后立即不能撤回，下一步成功动作后可正常撤回；此前用过普通撤回也不阻止后续救援。」
- 与 `src/engine/rescue.ts`（`canRescue` 仅要求 `status==='ended'`、`endCause==='fatal_violation'`、`!rescueUsed`、`undo.snapshot !== null`；`applyRescue` 设置 `rescueUsed=true`、`undo: { ...state.undo, snapshot: null }`、不改 `undo.used/count`）、`src/engine/undo.ts`（无快照返回 `no_snapshot`，撤回成功才 `used=true`/`count+1`）及 `tests/engine/rescue.test.ts` 一致；`README.md` 保持 LF，无残留旧含糊表述。

### 2.5 先前修复回归（通过）

- 全量测试通过：t5 客户端 566→575、服务端 177→178（仅新增 r2 用例，无失败）。
- t5 独立探针 `verify-probe.ts` 19/19 PASS（runId、末步救援、快照消费、200 次 schema 错误后 focusedAtLeast、短训无 L2 目标、persona、失败不写 best、dailySeed、教练 72 动作可执行、接地反例、XFF 防伪造）。
- `deploy/cloud/verify-rollback.sh` 仍 `pass=93 fail=0`；`llmBudget.test.ts`、`proxy.test.ts`、`ratelimit.test.ts`、`http.test.ts`、`provider.test.ts`、`save.test.ts`、`appFlows.test.tsx` 等全部通过。
- 构建产物 CSS 静态扫描保持：`color-mix`=0、`:has(`=0、`-webkit-mask-image`=1、`mask-image`=2、`habit__option.is-selected`=1、`data-reduce-motion`=24、`::-webkit-scrollbar`=2、`-webkit-backdrop-filter`=1；JS 功能串 `quickMode/rescueUsed/habitHistory/coach/今日挑战/专家模式/短训/showModal/aria-modal` 均 FOUND。

---

## 3. 两仓与发布物

### 3.1 两仓产品文件与 `dist`

- 排除允许差异（`.git`、`node_modules`、`dist`、`dist-win7`、`.superpowers`、`.agent-teams`、`.deploy`、`.env`、`README-win7.md`、`dist-win7.zip`、日志）后，主仓与 Win7 **249 / 249 个文件 SHA256 完全一致**；`ONLY_MAIN`/`ONLY_WIN7`/`DIFF` 均为空；两仓文本 `CRLF_FILES=0` 且均为 LF。
- 本轮两仓均由当前源码重新 `npm run build`，`dist` 4 文件逐项 `SAME`：
  - `dist/index.html` `02A0E8030F8A12A7A79094914792FE41AEFAE5E186E257DAD153FFFCE805562A`
  - `dist/assets/index-0MTnKXmm.css` `D2B78294739A08009DCB19133B7279D3BC3631BFE07FBD28D8FE54619037FAED`
  - `dist/assets/index-DIRkgUXS.js` `19E92120012AB6524F2F8A68EAF2512708D667521232764A7D8C5C19059A0D6F`
  - `dist/intro/first-person.mp4` `1810CC59820CFEA9BF00B3EA4277C00106C99653B8DC853D6F5615AC17E20616`
- `.gitattributes`、`.gitignore`、`.env.example`、`package.json`、`package-lock.json` 两仓 SHA256 均一致；`package.json` 版本 2.0.0、依赖全部精确锁定（无 `^`/`~`/`*` 等）、`engines.node >= 20.6`，依赖名未新增。

### 3.2 `dist-win7.zip`

- 文件 SHA256：`F9CCAB3153DEE9C0B0DC16A583196AB5EC08DD326ED36A21C95FB8FE642451B7`（与 t19 的 `f9ccab31…` 一致），大小 `7544354` 字节。
- 条目共 5 个，逐项与 Win7 `dist` / `README-win7.md` 当前哈希一致：
  - `index.html`（681 B）`OK`
  - `assets/index-0MTnKXmm.css`（71184 B）`OK`
  - `assets/index-DIRkgUXS.js`（460638 B）`OK`
  - `intro/first-person.mp4`（7383530 B）`OK`
  - `README-win7.md`（11665 B）`OK`（SHA256 `49582CA4084728E6E8F1061809D59691BEC9289605E71AECD6FA33B52D25056D`）
- 无旧 bundle（`index-CccP_1EI`/`D3XINU2r`/`BvgeRfGM`/`DRtt2nzJ` 均不存在；`assets/` 仅当前 CSS+JS）、无 `.env`/`.env.example`/API Key/`node_modules/`/源码/`docs/`/`.git/`/`.map`（扫描 `NONE`）。
- 包内最新 JS 功能串 `quickMode`、`rescueUsed`、`habitHistory`、`coach`、`今日挑战`、`专家模式`、`短训` 全部 `FOUND`；r2 UI 改动串 `showModal`、`aria-modal` 亦 `FOUND`，确认发布包非旧构建。

### 3.3 `README-win7.md` 与实现一致 / 敏感扫描

- 敏感扫描：内网 IPv4 命中 0；全部 IPv4 仅 `0.0.0.0`（`HOST=0.0.0.0` 说明）与 `127.0.0.1`（本地示例）；HTTP(S) URL 仅 `http://127.0.0.1:%d/`、`http://127.0.0.1:8080/`、`http://127.0.0.1:8787/api/health`、`http://localhost:8080/`；模型名/CAC-Claw/`.dsh`/`agent-teams`/`wechat-gateway`/dpapi/密钥位置/`sk-` Key 均 0 命中。
- 与最新实现一致：`LLM_TIMEOUT_MS=60000`、`LLM_MAX_RETRIES=0`、客户端 65s、输入 8000/输出 400、并发上限 8、`RATE_LIMIT_MAX=40`、Chrome 109/Firefox 115 CSS 回退、发布包重建与校验命令均在文档中，且与 `shared/limits.ts`/`server/env.ts`/`client.ts`/`styles` 当前实现相符；r2 的 persona/接地/模态改动不改变文档描述的行为承诺。`README-win7.md` 哈希与 t19 一致（未改）。
- 发布包内 `README-win7.md` 与仓库文件哈希一致。

### 3.4 仓库卫生

- 主仓 HEAD `f351cef` 未变；`git status`：92 modified + 32 untracked = 124 项。
- Win7 HEAD `f351cef` 未变；`git status`：216 modified + 33 untracked = 249 项（额外未跟踪为 `README-win7.md`）；两仓无 `.env`（Win7）且主仓 `.env` 被忽略；`dist-win7.zip`/`dist`/`.superpowers`/`.agent-teams` 被 `.gitignore` 正确忽略。
- 所有改动均未 commit/push，待人工提交。

---

## 4. 最终 diff 独立审阅

- **范围**：r2 变更文件与 t11（persona 边界、memoryWritesAtMost 文档）、t13（服务端/客户端接地与数字 token）、t15（ModalDialog、App/GameScreen、相关测试）、t17（README）逐一对应；`docs/superpowers/specs/2026-12-15-review-fixes-design.md` 的 r2 更新与实现一致（§一.2/§一.4/§二.2/§三.10）。未发现越界修改、并行会话残留或冲突标记。
- **测试未固化错误规格**：
  - persona 断言与更新后的 spec 一致（「其他/别的」模糊、「几乎每周都上线」非提问、具体短问仍 +2）；未删除有效反向断言。
  - 客户端新测试同时覆盖拒绝反例与允许模板/词表断言/本地候选，未单边放宽；服务端测试保留 2 字片段、完整 label 夹带、小数/全角/前导小数反例，并验证 5/5.5 合法路径。
  - ModalDialog/a11y 测试加强断言（tagName/open/aria-modal/焦点归还/无 showModal 回退/`?` 关闭与后台键停用），无弱化。
  - `GameScreen.test.tsx` 新增真实 App 级测试验证 run 保留与 habitAtStart 同步，断言整份存档不变/提醒与历史一致，未固化实现细节。
- **无新增静默异常**：新增 diff 行扫描 catch/except/console/TODO/debugger/@ts-ignore/as any 仅命中既有 `server/http.ts` URL 解析 catch（显式返回 403 同源错误）与测试内的 `.catch(() => undefined)`；r2 文件无新增静默 catch。
- **无未锁定新增依赖**：package.json/package-lock.json 与 t5 一致（依赖名未变、精确版本、engines >=20.6）；r2 未引入依赖。
- **无真实 LLM/部署/commit**：见 §1.3；无外网请求代码、无真实部署、两仓 HEAD 未变。

---

## 5. 未关闭问题 / 观察项（均非阻断）

| ID | 严重级别 | 位置 | 问题与证据 | 影响 / 建议 |
|---|---|---|---|---|
| O-1 | 低（测试命名） | `tests/server/ratelimit.test.ts:131` | 标题仍为「桶数达到硬上限后拒绝新桶，不继续增长内存」，但断言已改为满容量淘汰最旧桶、新桶仍可服务（`check('c')`/`check('d')` 为 `ok:true`、`size()<=2`） | 无功能影响；建议后续修正测试标题以免误导 |
| O-2 | 低（验证环境限制） | `tests/setup.ts:60-86`；`docs/superpowers/specs/2026-12-15-review-fixes-design.md:387-395` | jsdom 用 polyfill 模拟 `showModal/close`；r2 已为无 `showModal` 环境补 Tab 焦点陷阱/Esc 自动化测试，但原生 `<dialog>` 的浏览器焦点陷阱/背景 inert 与 Chrome 109/Firefox 115 视觉节奏仍需按 spec §三.10 在目标浏览器人工确认 | 不影响自动化验收；建议发布前执行一次手工清单 |
| O-3 | 低（本地清理） | 主仓 `.deploy/`（gitignored） | 仍留有 2026-12-14 16:09 旧 staging（`index-BvgeRfGM.css`、`index-DRtt2nzJ.js`、`agent-internals-v3-dist.tar.gz`），未被当前 `dist`/`dist-win7.zip` 引用 | 不影响两仓与发布包；建议发布前清理，避免误用旧 tarball |
| O-4 | 低（行为取舍说明） | `src/engine/persona.ts:10-12`；`docs/superpowers/specs/2026-12-15-review-fixes-design.md:82` | `VAGUE_MARKERS` 对「别的/其他」做子串匹配，按 spec 将所有含这些词的提问判为模糊（包括「其他用户能看吗？」这类可能具体的问句） | 与 t11 规格一致，不是缺陷；若后续希望更精细，可在 spec 层把泛化问句与具体「其他 + 名词」问句区分 |

已关闭项：t5 的 L-2（README 救援措辞含糊）已由 t17 修复并在本报告 §2.4 复核关闭。

---

## 6. 结论

**通过。** r2 修复（t11/t13/t15/t17）逐项与更新后的 spec 及代码/测试一致，独立探针 13/13 通过，t5 探针 19/19 回归通过；主仓与 Win7 副本全量 `npm test`（客户端 76 文件/575 测试、服务端 18 文件/178 测试）、`npm run typecheck`、`npm run build`、`npm audit`/`npm audit --omit=dev`（0 漏洞）全部通过；两仓 249/249 产品文件 SHA256 一致且全 LF，`dist` 四文件哈希一致，`dist-win7.zip`（SHA256 `F9CCAB31…51B7`）仅含最新 5 个条目且哈希与 `dist`/README 一致、无旧 bundle/敏感/多余文件、功能串齐全；`README-win7.md` 敏感扫描通过并与当前实现一致；最终 diff 无越界、无新增静默异常、无未锁定新增依赖、无错误测试固化、无真实 LLM/部署/commit。仅余第 5 节 4 条低风险观察项/人工确认项，均不阻断验收。

---

### 附：验证产物

- 本报告：`.superpowers/sdd/llm-sim-review-fixes/verification-report-r2.md`
- r2 只读探针：`.superpowers/sdd/llm-sim-review-fixes/verify-probe-r2.ts`（`npx tsx .superpowers/sdd/llm-sim-review-fixes/verify-probe-r2.ts` → 13/13 PASS）
- t5 只读探针：`.superpowers/sdd/llm-sim-review-fixes/verify-probe.ts`（`npx tsx .superpowers/sdd/llm-sim-review-fixes/verify-probe.ts` → 19/19 PASS）
- t5 报告：`.superpowers/sdd/llm-sim-review-fixes/verification-report.md`
