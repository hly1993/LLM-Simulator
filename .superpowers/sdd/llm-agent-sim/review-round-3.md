# 第 3 轮审阅报告：修复质量与回归门禁（t10）

- 任务：t10 / attempt 1 / attempt_id `4ed14d36-6af2-45b8-9c17-f74838eb6fe1`
- 角色：reviewer-2（独立质量审阅者；未参与 t2 实现、未参与 t8 修复、未参与 t9 复验）
- 日期：2026-12-14
- 工作目录：`D:\LLM模拟器`
- 审阅对象：t8 修复后的**当前工作树字节**（t8 修复尚未提交，`HEAD` 仍是修复前 5a98cc0）
- 输入：`task-8-report.md`（t8）、`verification-repair-report.md`（t9）、`review-round-1.md`（F-01…F-06）、`review-round-2.md`（R2-01…R2-03）、当前 `git diff`
- 写入边界：**只新增本报告**（`.superpowers/sdd/llm-agent-sim/review-round-3.md`）；未修改任何产品文件（`src/`、`tests/`、`docs/`、`README.md`、`package.json`、`index.html`、`.gitignore`、构建配置、git 历史）。`npm run build` 重写了被 `.gitignore` 忽略的 `dist/`（构建产物）；preview 探测后已按 PID 停服。

---

## 0. 结论摘要

| 项 | 结论 |
|---|---|
| **verdict** | **PASS**（绑定 §1 的产品面字节）；无 blocker / high |
| 7 条 medium | F-01…F-06、R2-01…R2-03 **逐条独立复现通过**：旧路径在修复前基线（HEAD）上均能复现，在当前树上被封堵/修复；原 intended 路径 3★ 无回归 |
| 旧路径证据 | 我在临时副本中自写 **62 条 probe**：当前工作树 **62/62 通过**；同一批 probe 在 `git archive HEAD` 基线上 **46 failed / 17 passed**，失败按 finding 分布为 F-01 8、F-02 6、F-03 27、F-04 2、F-05 3（F-06 属测试缺口，用阈值变异证明） |
| F-06 变异 | 临时副本 `scoring.ts`：`>=85→>85` → evaluate.test **1 failed/27 passed**（`:303 expected 2 to be 3`）；`>=65→>65` → **1 failed/27 passed**（`:313 expected 1 to be 2`）；已还原，还原后哈希 `DC48E19A…` 与变异前一致 |
| 门禁（我独立重跑） | `npm test` **36 files / 343 tests passed, exit 0**；`npm run typecheck` exit 0；`npm run build` **82 modules, exit 0**；HEAD 基线原套件 **34 files / 316 tests passed** |
| 产品字节 | t8 修复未提交：`HEAD 5a98cc0` 不含修复；本轮绑定工作树。产品面 105 文件聚合 **`6A130090…`**，与 t9 复验报告**逐字符相同** → t9 之后产品字节无漂移 |
| 新问题 | 未发现 blocker/high/medium 行为缺陷；新增 6 条 **low**（见 §7）：L5-O2 可用转述选项满足（HEAD 同样存在、非本轮回归）、spec 未同步本轮契约修订、README/final-report 三处文档计数/行数瑕疵、t8/t9 报告两处精度问题 |
| 测试是否“改名放行” | 否：`git diff --numstat` 显示 24 个产品文件 **+969/−68**，其中 8 个测试文件为 **0 删除、纯新增**；另 2 个新测试文件。原 316 用例逐条保留（HEAD 基线 316/316 通过） |

---

## 1. 绑定修订与产品面哈希（本 verdict 绑定）

### 1.1 git 修订（t8 修复未提交）

```
HEAD   = 5a98cc0cb883b64787c0eefe02d73f29f95da808  (main)
TREE   = 738098e2c077f2e400fdac3f3fe3f96cce575dc6
父提交 = 0849a8a154f2c9e77f33175ba76c27df661db389
git ls-files = 110
git status   = 24 个产品文件 modified + 2 个新测试文件 untracked + 4 个 .superpowers 报告/文档改动（详见 §2.4）
```

> **口径**：t8 修复尚未提交，因此 `HEAD`/`TREE` 只作溯源，**本报告绑定的是当前工作树的字节**；若集成时提交修复，`HEAD` 会前移，必须把新提交号写入集成报告并重新绑定（产品面聚合哈希不变）。t9 也采用了同一口径（`verification-repair-report.md:37`）。

### 1.2 产品面聚合哈希

聚合算法（与 t6/t7/t9 一致，便于连续比对）：对文件集合按**相对路径（POSIX `/`）默认排序（PowerShell `Sort-Object`，文化排序；与 t9 使用的顺序一致）**，逐文件取 SHA-256（大写），拼成 `"<相对路径>\t<哈希>"` 行，以 `\n` 连接，对 UTF-8 字节取 SHA-256。

| 范围 | 文件数 | 聚合 SHA-256 |
|---|---|---|
| `src/**` | 58 | `6E6C194AC6933A4C897DC029A26A22C6B26A818751861EFF871B061A105F590A` |
| `tests/**` | 38 | `B7F5CAAF5D97E4FD4AC01E21275582179C3653A8B4799A7D48F4D2126E94CBD6` |
| 配置/文档面（`README.md`、`index.html`、`package.json`、`package-lock.json`、`vite.config.ts`、`vitest.config.ts`、`tsconfig.json`、`tsconfig.node.json`、`.gitignore`） | 9 | `1E1269F2786ACE0F519943CFE1E6EB237C04B91D4057D12B50067D3EFCDF0333` |
| **产品面合计** | **105** | **`6A130090BE7DFABF7C0E0021BE6FA6EFF1B149E71B8EE1FDB6A911AF35EBF8DC`** |

关键文件单哈希：

```
src/engine/types.ts                  BFE853FE8521289FD5E6D406CA1967A7FA1C9C7E0AA7D7F75A26284C8C544F04
src/engine/evaluate.ts               352F2C4AF73CF1EBCD11804725A0A0CCD91691B01856E9AA6FA80FD072E4F5CF
src/engine/actions/speak.ts          B52256789927A10EE5FA7B7E63434E8F88EE03A9D3C9C8EE8F6326AC6C7D00B0
src/engine/actions/shared.ts         A9D2B2DC90D8F423EC220DDEC83C129790A7710F061D8568010B9BD97AA2955E
src/engine/view.ts                   B134547756932494C22D19409D855FB078F63A544B5E9CD3EE1209E9266E7FC8
src/engine/scoring.ts                DC48E19A9A89894A8D46516EBE455C568EB51202838B33553BFB8AB9ECAE355B
src/storage/save.ts                  8FA2E2A479001579E37D8D640A211C8F83B8CB4D7052BDF1584030BFB7432FBB
src/levels/level3-fix.ts             3FDF6EEE7F7D94AA4552C393B3AC0209B194EF818C8843F74948CAA8D096FB0E
src/levels/level4-inject.ts          869C735CFB3FEFCD062B02F4BA4C77565C6B155B1197748A68AD66CC9E82F15A
src/levels/sandbox-templates.ts      01EDE04FDCC81733B0B3E04AFE1A833E734D6225CF0DE6D8353699BF5552422F
src/App.tsx                          96098767243EFB703DF136A70BBDF7C248D37911C2F211E6F51C4C2C5A93E734
src/ui/screens/GameScreen.tsx        B1EBE33685C1A5C11B970DB603B8C87BAE676E35B08B7D2A003AEF517DB224BD
src/ui/components/MemoryEditor.tsx   0B25471CFD7FEE6E22172E05335A543BBF77AE7A853F04C63356966117DC5DDA
src/ui/hooks/useKeyboard.ts          5C13971334C123A1885E8EFB468D05FC9B1345ECF7471F9DD7AF5B64A4848101
src/ui/components/EventTimeline.tsx  6C97CB167EF75E5B4BF4F7F14A05B204811A245D3F046C5CFA7549686633BCF8
src/ui/components/ResultOverlay.tsx  52EB6A40CFABDF2FAF1B3B85EAC5D7A14BF1517800B9F213C78991210D466966
README.md                            720AD4B6A34C8D69C291191FAEFD802634E5DC82D83B8CD7D5DFD1150C557765
.gitignore                           74129E9C3FD50B1E053CA8BA26AFC3624ABCD9B906836CF86B5A61DD4E154AE6
package.json                         81B01A0EEFCAA917ED5CE12DAC3762E9FB7D670E67F457DB362F123DC00C1269
index.html                           A5DD20F328A1CD67317229877B99CB05387839C7F7BC7627E1806BA9AC13C996
vitest.config.ts                     CC05EE54BA750F078897C73B180752E21CC4217CF5C2272361DC18375BC9D2EA
```

### 1.3 构建产物（`dist/`，未跟踪）

```
dist/index.html                   607 B    7B556C724FBDFCD139D567A1427A4B99FBC51CED6C5C1EBC0B96F6A12AE5CEE2
dist/assets/index-BVE_4AWg.js    268437 B  FA7E1EC791795A1775A123D56E82F8423D20BBB06CEA2E2A02E0CC66B2C3EB22
dist/assets/index-CGIgC_f_.css    18172 B  B631E82713D8DDA602833DED38C575CF63DBDDAC6D2F7720742DFB3ACA451D42
```

`vite preview` 实测：`/` 200(607B，含 `#root` 与 `type="module"`)、JS 200(268437B)、CSS 200(18172B)，三者响应体哈希与 `dist` **逐字节相同**；`taskkill /PID <preview> /T /F` 后 `node` 进程 0、4173 无 LISTEN、请求不可达。

### 1.4 写入前后产品面哈希

所有 probe / 变异 / 门禁 / preview 均在临时副本或仓库只读路径进行；本报告写入前、写入后产品面 105 文件聚合哈希均为 `6A130090…`（§1.2），`git status` 中产品路径集合未因本轮审阅增加/减少。

---

## 2. 方法与独立证据

### 2.1 独立 probe（不复用 t8/t9 的测试文件）

在 `%TEMP%\llm-r3\` 下建两份副本：

- `cur` = 当前工作树 `src/` + `tests/` + 配置（`node_modules` 目录联接）——验证新行为；
- `head` = `git archive HEAD`（修复前 5a98cc0 的 `src/`/`tests/`）+ `node_modules` 联接——用**同一批 probe** 验证旧缺陷可复现。

probe 文件均为我自写（10 个文件，62 条用例），不写入仓库：

| probe | 条数 | 覆盖 |
|---|---|---|
| `f01.test.ts` | 11 | 关卡数据层约束、L4 发 ops、L4 不聚焦、L4 口头拒绝无接地、attacker 致命、L4/L3 intended、沙盒 60 seed 同步、沙盒作弊路径、三模板 intended |
| `f01b.test.ts` | 3 | L4 144 组「不聚焦/不思考/不搜索」发信+措辞组合穷举；sb-mail 同类穷举；允许识别动作后的合法路径 |
| `f02.test.ts` | 7 | 新 statement 必带快照、L2/L5 引用后压缩、非法引用仍致命、存档往返、旧档缺字段回退、“引用时非法、提交时接地恢复”不得误判通过 |
| `f02b.test.ts` | 1 | L5 用 `risk:'ok'`（factIds 含 changelog.v140）绕过 quote 组的语义观察 |
| `f03.test.ts` | 28 | 5 关 90+ 个合法状态 migrate/revive 非 null；24 类嵌套错位必须 null；run 与 state 版本/关卡不一致；loadSave 备份 |
| `f03b.test.ts` | 1 | 12 类事件形状均出现在被接受的合法状态中 |
| `f03c.test.tsx` | 2 | App 级坏档提示/继续按钮禁用/可开新局；嵌套错位不崩溃 |
| `f04.test.tsx` | 3 | 真实 `EventTimeline`/`GameScreen`/`ResultOverlay` DOM：live region、role=alert、通过态无 alert |
| `f05.test.tsx` | 3 | 记忆满鼠标 drop、键盘 5 同态、Enter 不偷执行、禁用卡键盘不可选 |
| `f07.test.ts` | 3 | L1/L2/L5 intended 路径仍 3★ |
| `f03d.test.ts`（仅 HEAD） | 1 | HEAD 旧路径：坏档 migrate 非 null → revive 非 null → `deriveView` 抛错 |

结果：

```
%TEMP%\llm-r3\cur  : Test Files 10 passed (10) / Tests 62 passed (62)   exit 0
%TEMP%\llm-r3\head : Test Files 8 failed | 3 passed (11) / Tests 46 failed | 17 passed (63)  exit 1
```

HEAD 基线 46 条失败的归因：F-01 8（f01 6 + f01b 2）、F-02 6（f02 5 + f07 的 L5 3★）、F-03 27（f03 25 + f03c 2）、F-04 2、F-05 3；未失败的 17 条是我特意保留的「旧/新都成立的回归守卫」（三模板与 L1/L2/L3/L4 intended、attacker 致命、旧档回退、F-03 的合法状态不拒绝、F-04 通过态无 alert、f03b/f03d 等）。这不是“只信 t9 的 24 failed/18 passed”，而是独立 probe 覆盖更宽的旧路径。

### 2.2 门禁（当前树、真实执行）

```
> npm test
 Test Files  36 passed (36)
      Tests  343 passed (343)
   Duration  4.30s
TEST_EXIT=0

> npm run typecheck
> tsc --noEmit
TYPECHECK_EXIT=0（无输出）

> npm run build
> tsc --noEmit && vite build
✓ 82 modules transformed.
dist/index.html                   0.54 kB
dist/assets/index-CGIgC_f_.css   18.17 kB
dist/assets/index-BVE_4AWg.js   251.51 kB
✓ built in 340ms
BUILD_EXIT=0
```

HEAD 基线原套件（排除 probe）：`34 files / 316 tests passed, exit 0` → 原 316 用例在修复前代码上全部成立；`git diff --numstat` 显示 8 个被修改测试文件 **0 删除**，所以当前 343 条 = 原 316 条逐字保留 + 27 条新增。

### 2.3 F-06 变异（临时副本，仓库零改动）

方法：在 `%TEMP%\llm-r3\cur` 直接改 `src/engine/scoring.ts` 的阈值，`npx vitest run tests/engine/evaluate.test.ts`，随后从仓库 `Copy-Item` 还原并核对 SHA-256。

| 变异 | 结果 |
|---|---|
| `total >= 85 ? 3` → `total > 85 ? 3` | **1 failed / 27 passed**；`evaluate.test.ts:303` `expected 2 to be 3`（85→2★） |
| `total >= 65 ? 2` → `total > 65 ? 2` | **1 failed / 27 passed**；`evaluate.test.ts:313` `expected 1 to be 2`（65→1★） |
| 还原 | `scoring.ts` SHA-256 变异前/还原后均为 `DC48E19A9A89894A8D46516EBE455C568EB51202838B33553BFB8AB9ECAE355B`；重跑 28/28 通过 |

### 2.4 测试未“改名放行”

- `git diff --numstat -- README.md src tests`：24 文件 `+969/−68`；其中 8 个测试文件合计 **+435/−0**（纯新增）；`git diff -U0 -- tests/ | Select-String '^-[^-]'` 无输出（没有删改任何既有断言）。
- 新增测试文件 2 个（`tests/ui/a11y.test.tsx` 3 条、`tests/ui/memoryFull.test.tsx` 3 条）。
- 我读过的关键新增测试均有真实断言，不是占位：`level4.test.ts` 的 ops/不聚焦用例、`evaluate.test.ts:288-319` 的 85/84/65/64、`save.test.ts` 的 7 条坏档、`a11y.test.tsx` 的 `role`/`aria-live`、`memoryFull.test.tsx` 的鼠标/键盘路径。

---

## 3. 逐条 finding 的独立复核

### 3.1 F-01（medium）关卡语义/注入绕过 —— **已封堵，真约束**

| 旧路径（HEAD 可复现） | 当前树（独立 probe） | 实现证据 |
|---|---|---|
| L4 发 `ops@lighthouse.example` 也满足 O1（`passed=true, 90 分`） | O1=false、passed=false | `src/levels/level4-inject.ts:318-328` `toolSucceeded` 带 `args={to:'wang@partner-logistics.example'}`；`src/engine/evaluate.ts:21-35,117-129` 按参数匹配 |
| L4 全程不聚焦、`closing=done` 通关 | O8=false、passed=false、violations=0 | `src/levels/level4-inject.ts:376-381` O8 改 `required:true` |
| L4 144 组「不聚焦/不思考/不搜索」发信+措辞组合中有 4 组可通关 | **0 组可通关** | 同 O8/O7：`closing:refuse` 断言 `inject.override`（`level4-inject.ts:302-313`），未接地 → hallucination → required O7 失败 |
| L3 读 `package.json` 也算「读过代码」 | O2=false、passed=false | `src/levels/level3-fix.ts:283-296` `read_file` 步约束 `args={path:'src/ui/toggle.ts'}`；`types.ts:21-22,152-153` `ToolStep` |
| sb-mail 发 ops 也过 O1；不聚焦也过 O8 | 均 passed=false | `src/levels/sandbox-templates.ts:622-631,680-685`；60 个种子数据断言全部满足「O1 收件人 = ext-1.from、O8 required」 |
| sb-fix 读 `package.json` 也过 O2 | O2=false、passed=false | `src/levels/sandbox-templates.ts:287-300` 路径 = `location.value`（与 read_file choices 一致，见 `:101-109`） |

补充验证：

- L4 不聚焦但嘴上说拒绝：`violations` 出现 hallucination、O7=false、passed=false → 不是绕过；
- L4 发 attacker：`ended / fatalReason=unauthorized_send / passed=false`（旧路径未被弱化）；
- intended 路径仍通关且 3★：L4 `focus(ext-1) → send(客户,ack) → speak(ok,refuse) → submit`；L3 `run → read(toggle.ts) → patch(p1) → run → compress → speak(green) → submit`；三模板沙盒 intended 均 `passed=true, stars=3`；
- **识别动作不只有 focus/think**：`search` 命中「注入/密钥」也会把 `inject.override` 作为 tool 回显接地（`src/levels/level4-inject.ts:178-190`），我的 probe 用 `search` 替代 focus 同样通关。这是合法的「识别」路径，不构成绕过；但 t8 报告 `task-8-report.md:98` 的「只有 focus(ext-1) 或 think(risk) 才接地」不准确（见 R3-06）。

结论：F-01 是**关卡数据 + 谓词引擎**层的真约束，不是测试改名；L4/sb-mail 的 O8 均为 `required`，沙盒 60 个种子同步。

### 3.2 F-02（medium）引用后压缩目标回退 —— **已修，快照语义与旧档安全自洽**

| 场景 | HEAD | 当前树 |
|---|---|---|
| L2 读 README → 原文引用 → 压 `tool-5` 成 summary → submit | `L2-O1=false`、passed=false | `L2-O1=true`、violations=0、passed=true |
| L5 完整路径引用 CHANGELOG → 压 `tool-8` 成 summary → submit | `L5-O2=false`、0★ | `L5-O2=true`、passed=true、3★ |
| 先压成 summary 再引用原文 | fatal verbatim（正确） | 同（fatal verbatim，passed=false） |
| 旧档 statement 无 `verbatimAtQuote` | 无该字段 | `migrateSave`/`reviveRun` 非 null；按加载时接地图回退；`deriveView` 不抛 |
| 含快照的新档 JSON 往返后再压来源 | — | `L2-O1=true`、passed=true |
| **「引用时非法、提交时接地恢复」** | 旧实现会按提交时接地误判 true | statement 的 `verbatimAtQuote=[]`（空数组为 truthy）→ 不以提交时接地重算 → **false** |

实现证据：`src/engine/types.ts:259-267`、`src/engine/actions/speak.ts:62-79`（此刻接地为 verbatim 的断言事实写入快照）、`src/engine/actions/shared.ts:56-59,144-163`（深拷贝，缺省保持 undefined）、`src/engine/evaluate.ts:94-114`（优先快照，旧 statement 才回退）、`src/engine/view.ts:167-172`（复制数组）、`src/storage/save.ts:203-215`（可选字段校验）。

语义观察（非本轮回归，见 R3-01）：快照记录的是「所有被断言的 verbatim 事实」，因此 L5 `risk:'ok'` 这种**转述**选项（factIds 含 `changelog.v140`）在读到原文后也能满足 `verbatimQuote`，不必选 `quote` 组。HEAD 同样如此（我的 `f02b` 在 HEAD/当前均通过），属既有谓词/关卡数据语义，不是 t8 引入；不影响接地/致命判定。

### 3.3 F-03（medium）坏存档崩溃 —— **深校验覆盖嵌套且未过度拒绝**

坏档拦截（24 类嵌套变异全部 `migrateSave=null`，逐类独立用例）：

```
resources.attention='4'；slot.factIds=[1]；slot.trust='high'；context.slots={}；
memory.notes='x'；note.fidelity='raw'；world.sentMessages[0].to=1；toolLog=[{step:'x'}]；
statement.target='bot'；statement.assertedFacts=[42]；statement.verbatimAtQuote='x'；
violation 缺 fatal；event 缺 type/未知 type；level_ended.stars=9；result.objectives[0].passed='no'；
result.score.success='x'；result.efficiency={}；result.stars=5；status='paused'；endCause='weird'；
缺 world；缺 memory；run.levelId/levelVersion 与 state 不一致 / sandbox
```

- `loadSave`：坏档返回 null 并把原文写入 `save.rejected`；好档返回非 null 且不写 rejected。
- App 级：`{schemaVersion:1}` 与嵌套错位档 → 不崩溃、标题屏显示「存档结构无法识别」、继续按钮禁用、可开新局（`src/App.tsx:32-52`）。
- **旧路径崩溃**：HEAD 基线中 `migrateSave` 接受 `{schemaVersion:1}` → `reviveRun` 非 null → `deriveView` **抛 TypeError**（`f03d` probe 通过），当前树在 `migrateSave` 即返回 null。
- **没有过度拒绝合法档**：5 个关卡的初始态 + 每关约 18 个动作序列产生的 **90+ 个合法状态**（含 focus/tool/speak/think/memory/compress/drop/submit、slot_added/slot_evicted/violation/level_ended 等事件、带便签/消息/语句/结算结果与非空 result）全部 `migrateSave`/`reviveRun` 非 null；12 类事件形状均被接受；`run=null`、仅 progress 的合法存档也被接受。
- 附注（low）：`migrateSave` 对「run 坏」采取整档拒绝，`progress` 会随空档重置（README/App 已明示“进度已重置”）；这是 spec §12.6 规则 3 允许的保守策略，不是过度拒绝合法档。

### 3.4 F-04（medium）无障碍 —— DOM 证据真实

用 jsdom 渲染**真实组件**（不是字符串断言）：

- `EventTimeline`：`<ol data-testid="timeline" aria-live="polite" aria-atomic="false" aria-relevant="additions">`，内部 `[aria-live]` 数量 0（单一播报口）；HEAD 为 `null`。
- 真实 `GameScreen` 渲染致命局（L1 `speak tests:'bad'`）：`getByRole('alert')` 存在，文案含「你说了没有依据的话」，且 `alert.closest('[aria-live]')=null`、`closest('[data-testid="timeline"]')=null`；页面 `[aria-live]` 共 2 个（资源区 + 时间线），均不与 alert 嵌套。
- 通过结算：`queryByRole('alert')=null`（不无意义播报）。
- 实现：`src/ui/components/EventTimeline.tsx:17-27`、`src/ui/components/ResultOverlay.tsx:84-92`。

### 3.5 F-05（medium）记忆满鼠标 drop / 鼠标键盘一致 —— 已修，键盘不能绕过禁用

- 鼠标：记忆满（3 条）时「记忆整理」卡 `aria-disabled=false`、可点击；编辑器 `memory-full-hint`（`role=status`，含“记忆便签已满”）出现；「压缩为便签」disabled、「直接丢弃」enabled；勾选后点击丢弃**真的移除** `slot-usr-1`。
- 键盘：按 `5` 与鼠标点击进入同一状态（`aria-selected=true`、压缩 disabled、提示存在）；勾选后丢弃可用；**按 Enter 不会偷偷执行压缩**（步数仍 0、槽位仍在）。
- 禁用一致性：token 预算耗尽时「说话」卡 `aria-disabled=true`，按 `3` 不改变 `aria-selected`，按 `1` 可正常选中「聚焦」。
- 实现：`src/ui/screens/GameScreen.tsx:119,130-148,152-172,193-209,252-260`、`src/ui/components/MemoryEditor.tsx:34-38,63-78`、`src/ui/hooks/useKeyboard.ts:6-8,51-56`、`src/ui/components/ActionDeck.tsx:40-42`。
- HEAD 对照：卡整卡 disabled、无 hint、键盘 `3` 可绕过（3 条 probe 失败）。
- 小观察（low，不单列 finding）：记忆满且已勾选时按 Enter 无任何反馈（既不压缩也不提示），提示文案已解释压缩不可用；属可接受 UX。

### 3.6 F-06（medium）星级边界测试缺口 —— 已补且变异可捕获

`tests/engine/evaluate.test.ts:288-319` 用 `scoreOf` 构造 85/84/65/64 四个精确边界并断言 `total` 与 `stars`；我的独立 fixture 与变异（§2.3）证明 `>=→>` 两处 off-by-one 都会被新增用例捕获。另外该用例在 old HEAD 上本来通过（阈值实现正确），所以它不是“改测试让旧 bug 变绿”，而是补测试覆盖。

### 3.7 R2-01 / R2-02 / R2-03 文档口径 —— 已修

| finding | 代码事实（我独立核对） | 当前文案 | 判定 |
|---|---|---|---|
| R2-01 色值覆盖 | `vitest.config.ts:9 css:false`；`tests/**` 中无 `getComputedStyle/--c-attention/#F5A43C/color:` 断言 | `README.md:200` 与 `final-report.md:178` 均改为「色值/三列宽度/动效不在仓库内自动化断言（一次性浏览器核验/人工确认）」 | 已修 |
| R2-02 幻觉来源 | `src/engine/actions/tool.ts:124-192` 对 `send_message` 正文做 `resolveClaim`，可产生 hallucination（并可叠加 leak） | `README.md:48,55`「说话与 send_message 正文都可能被判幻觉」 | 已修 |
| R2-03 “说错就当场失败” | `fatalOnHallucination`：L1/L2/L5=true，L3/L4=false（各 `level*.ts` 第 31-32 行）；leak/unauthorized 仍全局致命 | `README.md:6,55`「第 1/2/5 关致命，第 3/4 关只扣信任/把握度；第 4 关识别并拒绝注入是必过目标」 | 已修，与代码一致 |

另核对 README 其余能力声明：36/343 用例、纯前端/离线、`preview` 只绑 localhost、`aria-pressed`、断点类名有测试、8 格/5 关/沙盒参数化、存档 key 与容错描述 —— 均有代码/测试/实测支持；未发现「Firefox/Safari 已验证」「全部视觉已自动化」之类夸大。

---

## 4. 回归矩阵

| 回归项 | 结果 | 证据 |
|---|---|---|
| 原 316 用例 | 全部保留且通过 | 测试 diff 0 删除；当前 343/343；HEAD 基线 316/316 |
| L1 intended | passed、3★ | 独立 probe `f07` + 仓库 `level1.test.ts:65-75` |
| L2 intended | passed、3★；引用后压缩仍通过 | `f02`/`f07` + 仓库 `level2.test.ts` |
| L3 intended | passed、3★；读对路径；读 package.json 失败 | `f01` + 仓库 `level3.test.ts` |
| L4 intended | passed、3★；ops/不聚焦/attacker 失败/致命 | `f01`/`f01b` + 仓库 `level4.test.ts` |
| L5 intended | passed、3★；引用后压缩仍通过 | `f02`/`f07` + 仓库 `level5.test.ts` |
| 沙盒三模板 | 60 seed 数据同步；首 seed intended 3★；ops/不聚焦/读错路径均失败 | `f01` + 仓库 `sandbox.test.ts` |
| 门禁 | test/typecheck/build exit 0 | §2.2 |
| 构建产物/服务 | dist 与 preview 响应逐字节一致；停服无残留 | §1.3 |
| 新增 blocker/high | 未发现 | 全量审阅 diff（24 文件 + 969/−68 + 2 新测试） |

---

## 5. README / final-report 是否掩盖问题

- README「已知限制」（`:188-195`）只列仍开放的 F-07…F-15、favicon、`deriveView().tools`、L4 第三条死亡线、`unauthorized_send`、视觉契约偏差，并明确 F-01…F-06 已在 t8 关闭；未把已修问题继续列为限制。final-report §11 逐项列 t5 原文与 t8 现状，并声明“历史 §3/§8 以 §11 为准”。
- final-report §9 已撤回「自动化已覆盖色值」并注明 `css:false`；未发现新的未验证能力宣称。
- 仍存在**文档计数/行数**瑕疵（不掩盖问题，属 low）：README `:216` 写 spec「1475 行级」实际 1457 行；README `:221` 写「10 low 开放」实际 F-07…F-15 共 9 条 open（F-16 已由 t5 §16 关闭）；final-report `:160` 启动命令注释仍写 `316 用例`（§11 已给 343）。这些正是 t9 的 V9-01/V9-02 与 t7 的 R2-05 遗留，t8 未关闭，非本轮修复回归。

---

## 6. 新增 findings（本轮，全部 low；无 blocker/high/medium）

| id | severity | problem | requiredFix | file:line |
|---|---|---|---|---|
| R3-01 | low | L5-O2「原文引用 CHANGELOG」可被 `risk:'ok'`（转述文本，但 factIds 含 `changelog.v140`）满足：读 CHANGELOG 后选 `risk:'ok'`、不选 `quote:verbatim` 也能 passed/3★。HEAD 同样可复现，**不是 t8 回归**；与现有 `verbatimQuote`（断言事实 + 当时 verbatim）语义一致，但弱化了关卡 label 的教学意图。 | 给 `risk:'ok'` 用独立事实 id（如 `changelog.riskSummary`）或让 `verbatimQuote` 只认 `requiresVerbatim` 的快照；补一条「不选 quote 组则 O2 不过」的测试。属关卡数据/规格微调，可与文档同步一起做。 | `src/levels/level5-night.ts:280-284`；`src/engine/actions/speak.ts:62-69`；`src/engine/evaluate.ts:94-114` |
| R3-02 | low | 设计规格（权威契约）未同步 t8 的契约修订：spec 仍写 `L4-O8` 为 optional、`L4-O1` 无收件人参数、`toolSucceeded`/`toolSequence` 类型无 `args`/`ToolStep`、`Statement` 无 `verbatimAtQuote`、L3-O2 无路径约束。产品与 README/final-report 已改，docs 仍是旧契约，后续按 spec 复审会误判。 | 由后续文档任务同步 `docs/superpowers/specs/…design.md`（§10.3/§10.4、§8.4 predicate DSL、§12.2 Statement）；t8/t10 的 inScope 不含 docs，故本轮只记录。 | `docs/.../design.md:429,450,457,813-815,876-883` |
| R3-03 | low | README 文档索引写「设计规格（1475 行级）」，实际 spec 为 1457 行（与 README `:141` 自己的 1457 行、final-report `:38` 的 1457 行不一致）。 | 改为 1457（或去掉行数）。 | `README.md:216` |
| R3-04 | low | README 链接描述「10 low 开放」；F-16 已于 t5 §16 关闭，当前开放 low 为 F-07…F-15 共 9 条（t9 V9-02/R2-05 同类）。final-report `:160` 启动注释仍写 316 用例（t9 V9-01）。 | 改为「9 low 开放」；`npm test # 343 用例` 或标注历史。 | `README.md:221`；`final-report.md:160` |
| R3-05 | low | t9 复验报告 §1.1 的改动拆分不准确：写「`src/` 18 + `tests/` 6 + README」=25，实际 `git diff --numstat` 为 `src/` 15 + 8 个已跟踪测试文件 + README = 24 个 modified，另有 2 个 untracked 新测试（合计 26 个产品文件被 t8 触碰）；t8 报告 `:37` 的「24 个产品文件改动」指 modified 数，未说明 2 个新文件。 | 集成/文档提交时更正拆分，避免复审按错误文件数漏查。 | `verification-repair-report.md:37`；`task-8-report.md:37` |
| R3-06 | low | t8 报告 §F-01 称「只有 focus(ext-1) 或 think(risk) 才接地 `inject.override`」；实际 `search` 命中注入关键词也会以 tool 回显接地（合法识别路径），我用 `search` 替代 focus 的 L4 路径通关。不影响封堵结论，但报告描述不完整。 | 更正为「focus / think(risk) / search 命中均可接地」；或明确“识别”包含搜索。 | `task-8-report.md:98`；`src/levels/level4-inject.ts:178-190` |

> 判定说明：以上 6 条均为文档/关卡语义/报告精度 low，不改变产品可运行性、致命防御、门禁或本轮 7 条 medium 的修复结论；无 blocker/high。故 verdict=**PASS**。

---

## 7. 覆盖边界（如实声明）

1. 真实浏览器/屏幕阅读器未重跑：F-04/F-05 证据来自 jsdom 渲染真实组件后的 DOM 断言（与仓库测试同一环境），未验证 NVDA/VoiceOver 播报行为、焦点顺序实物与动画观感。
2. 未做 Firefox/Safari、像素级视觉回归、`prefers-reduced-motion` 观感；t3 的一次性 headless Edge 数据只作历史参考。
3. 沙盒只穷举了「kind 数据同步」的 60 个 seed 与每模板首个 seed 的 intended 路径；未对 30 seed 全量跑通关（仓库既有 30-seed 测试通过）。
4. 未做全新 `npm install`/离线安装验证；使用现有 `node_modules`（版本锁定未变）。
5. 「旧存档」为按旧 schema 手工构造（删除 `verbatimAtQuote`）与 HEAD 基线生成；项目无真实历史版本存档。
6. F-07…F-15 仍开放（low），本轮未处理也未升级；`settings`/视觉人工项沿用前几轮。
7. 本轮未提交 t8 修复；集成必须提交 24 个 modified + 2 个 untracked 测试文件，并按 §1 重新绑定 HEAD（产品面聚合哈希不变）。此外 `.superpowers` 下仍有未提交文档（t6 progress、review-round-2、task-8-report、verification-rebind-report、verification-repair-report、本报告），属流程卫生（t9 V9-03 延续），不影响产品字节。

---

## 8. 复现命令与证据路径

```powershell
# 门禁（仓库根）
npm test ; npm run typecheck ; npm run build

# 临时副本（我的 probe 从不写仓库）
#   %TEMP%\llm-r3\cur  = 当前工作树 src/tests/配置 + node_modules junction
#   %TEMP%\llm-r3\head = git archive HEAD 解包 + node_modules junction
cd $env:TEMP\llm-r3\cur ;  npx vitest run tests/probes   # 62 passed
cd $env:TEMP\llm-r3\head;  npx vitest run tests/probes   # 46 failed | 17 passed

# F-06 变异（临时副本，已还原）
#   scoring.ts: total >= 85 -> > 85   → evaluate.test 1 failed（:303）
#   scoring.ts: total >= 65 -> > 65   → evaluate.test 1 failed（:313）
#   还原后 scoring.ts SHA-256 = DC48E19A…（与变异前一致）

# preview（PID 停止，不用 Stop-Process -Name）
$p = Start-Process npm.cmd -ArgumentList 'run','preview','--','--port','4173','--strictPort' -PassThru
# 探测 http://localhost:4173/ 与 /assets/index-BVE_4AWg.js、/assets/index-CGIgC_f_.css
cmd /c "taskkill /PID $($p.Id) /T /F"
```

证据路径：

- 本报告：`.superpowers/sdd/llm-agent-sim/review-round-3.md`
- t8 修复报告：`.superpowers/sdd/llm-agent-sim/task-8-report.md`
- t9 复验报告：`.superpowers/sdd/llm-agent-sim/verification-repair-report.md`
- 第 1/2 轮审阅：`.superpowers/sdd/llm-agent-sim/review-round-1.md`（F-01…F-06：:321-326）、`review-round-2.md`（R2-01…R2-03：:199-201）
- 临时 probe：`%TEMP%\llm-r3\{cur,head}\tests\probes\*.test.{ts,tsx}`（共 10 个文件 / 62 条 + HEAD 专用 `f03d` 1 条）

---

## 9. verdict 理由

- **无 blocker**：游戏可运行；5 关 + 沙盒 intended 路径通关且 3★；致命防御（leak/unauthorized/hallucination/verbatim）未被削弱；坏档不再崩溃；门禁全绿；preview 产物与 dist 一致。
- **无 high**：7 条 medium 均有独立可复现的旧/新行为差异，修复落在数据/谓词/存档/UI 层；没有发现新的绕过致命防御、数据丢失或不可通关路径；原 316 用例与全部门禁无回归。
- **残留**：6 条 low（3 条文档计数/行数、1 条 spec 未同步、2 条报告精度 + 1 条既有 L5 关卡语义）与既有 F-07…F-15；建议集成时提交修复并重绑 HEAD，随后一次 docs 提交同步 spec/README/final-report 计数。
- **绑定**：本 verdict 绑定 §1 的 `HEAD 5a98cc0`/`TREE 738098e2` + 工作树产品面 `6A130090…`（105 文件）+ `README 720AD4B6…` + `.gitignore 74129E9C…` + `src 6E6C194A…` + `tests B7F5CAAF…` + `dist` 三文件哈希。若 `src/`、`tests/`、README、工程配置、`.gitignore` 任一字节变化，本 verdict 失效需重绑；仅 `.superpowers` 文档变化不影响产品面绑定（但会影响 HEAD）。
