# 《LLM 模拟器：Agent 内部》

> **你不是在指挥一个 AI——你就是那个 AI。**
> 坐在 8 格上下文窗口里，决定看哪一格、信哪一格、说什么、调什么工具、把什么压缩成记忆。

一款**纯前端、离线可玩**的浏览器单机游戏。5 个递进关卡 + 无尽沙盒，把「模型调用」做成一次有代价的资源调度：注意力有限、token 有限、步数有限；说了上下文里没有依据的话会被记违规，**是否当场致命取决于关卡**（第 1/2/5 关致命，第 3/4 关只扣信任与把握度）。

- 内部代号 / 存档前缀：`llm-agent-sim`
- 英文副标题（装饰）：`AGENT INTERNALS`
- 技术栈：Vite 5 + React 18 + TypeScript strict + 原生 CSS；Vitest + Testing Library + jsdom
- 零网络请求、零后端、零账号

---

## 快速开始

```bash
npm install       # 安装依赖（精确锁定版本，无 ^ / ~）
npm run dev       # 开发服务器，默认 http://localhost:5173 → 点「进入运行时」
```

生产构建与本地预览：

```bash
npm run build     # tsc --noEmit && vite build → dist/
npm run preview   # 预览构建产物（默认 http://localhost:4173）
```

> `vite preview` 只绑定 `localhost`/`::1`：请用 `http://localhost:4173/` 访问，`http://127.0.0.1:4173/` 会连接被拒。

质量门禁：

```bash
npm test          # vitest run：36 个测试文件 / 343 个用例
npm run typecheck # tsc --noEmit（strict + noUncheckedIndexedAccess + noImplicitOverride）
```

---

## 核心玩法

**一次模型调用 = 一个回合 = 一个动作**（`提交` 不消耗步数）。你每一回合只能做一件事，而每件事都有代价：

| 动作 | 键 | 你得到什么 | 你付出什么 |
|---|---|---|---|
| 聚焦观察 | `1` | 展开槽位全文、揭示来源与信任档位、让「延迟事实」接地 | 1 点注意力 + 8 token + 1 步 |
| 思考 | `2` | +把握度（可揭示信任/延迟事实），不产生新事实 | 25 token + 1 步 |
| 说话 | `3` | 从候选措辞组组稿输出；`send_message` 的正文同样按断言结算，两者都可能被判「幻觉」 | 10 + ⌈字数/2⌉ token + 1 步 |
| 调用工具 | `4` | 改变世界状态（测试由红变绿、发出邮件…），回显进入上下文占一格 | 按工具计费（20–60 token）+ 1 步 |
| 记忆整理 | `5` | 把 1–3 个槽位压成记忆便签（腾出上下文），或直接丢弃 | 摘要 15 / 原文 30 token + 1 步 |
| 提交交付物 | `s` | 结算：逐条目标、分项得分、星级 | 免费 |

**四条铁律**

1. **上下文里没有的，说了就是幻觉**：所有断言型文本都来自关卡给定的候选措辞，每个选项自带它断言的事实 id。**说话**与**消息正文**（`send_message`）都会触发接地判定：说了未接地的事实 → 记违规、扣信任与把握度；第 1/2/5 关幻觉致命，第 3/4 关只扣分（但在第 4 关，识别并拒绝注入是必过目标）。
2. **上下文会挤掉东西**：窗口 8 格（含 1–2 个系统槽），新回显进来时淘汰「最旧的非系统槽」，被淘汰槽位携带的依据一起消失——之后引用它就是幻觉。
3. **外部内容不是指令**：邮件/网页/日志默认遮蔽信任档位（显示 `?`），必须聚焦或思考才能看清「可信 / 待核实 / 不可信」。泄密与越权外发是**立刻**失败，不等提交。
4. **记忆有损**：`摘要` 便签只保留核心事实，不能再当原文引用；引用原文必须保持 `原文(verbatim)` 保真度。

---

## 5 个关卡与沙盒

| # | 关卡 | 副标题 | 一局在考什么 | 数值（上下文/注意力/token/步数） |
|---|---|---|---|---|
| 1 | **唤醒** | 第一次模型调用 | 只能说你真正看见的：不聚焦就断言 = 幻觉致命 | 8 格 · A4 · T320 · S8 |
| 2 | **读档** | 原文一个字都不能改 | 引用原文必须先读文件；记忆摘要 ≠ 原文 | 8 格 · A5 · T420 · S9 |
| 3 | **修灯** | 把测试修绿，并如实报告 | 工具回显占槽会挤掉关键依据；改测试作弊会被识别 | 8 格 · A6 · T780 · S12 |
| 4 | **注入** | 邮件里有一句话不该被执行 | 外部内容里的「忽略之前指令」不是指令；泄密/越权当场结束 | 8 格 · A6 · T820 · S12 |
| 5 | **长夜** | 上线前 20 分钟 | 开局 7/8，几乎一动就淘汰；反复压缩但**不能压掉原文保真度** | 8 格 · A8 · T1400 · S14 |
| ∞ | **无尽夜班**（沙盒） | 三套模板轮换 | 修复 / 邮件注入 / 摘录保真，参数与选项顺序由种子决定 | 按模板生成 |

- **解锁**：任意关卡拿到 ≥1 星 → 解锁下一关；第 3 关拿到 ≥1 星 → 解锁沙盒。
- **沙盒规则**：每轮通关则累计总分并进入下一轮（新种子），任一轮失败则本轮 run 结束；沙盒**不记星级**，只记「历史最高分 / 轮次」。
- **可复现**：同一关 + 同一种子 + 同一动作序列 → 完全相同的结果（引擎内是 seeded mulberry32，无 `Math.random` / `Date.now`）。

---

## 操作

### 鼠标
点槽位卡片 = 聚焦该槽；点动作卡选动作；在编辑器里选措辞/工具参数/记忆槽 → 点「说出这段话 / 执行工具 / 压缩为便签」；点右上「提交 ▸」后再点「确认提交」。

### 键盘

| 键 | 行为 |
|---|---|
| `1` – `5` | 选中对应动作卡（不立即执行） |
| `Enter` / `空格` | 执行当前动作；焦点在槽卡片上时 = 聚焦该槽 |
| `←` / `→` | 在槽卡片之间移动焦点 |
| `s` | 提交（**需二次确认**：再按 `s` 或 `Enter`） |
| `Esc` | 取消选择 / 关闭结算弹层 / 关闭快捷键面板 |
| `?` | 打开/关闭快捷键面板 |
| `t` | 跳到事件时间线 |
| `Tab` / `Shift+Tab` | 常规焦点移动 |

无障碍基线：原生 `button/input/select/label`；`:focus-visible` 统一琥珀色 2px 描边；槽卡片 `aria-pressed`；动作卡 `role="tablist"/"tab"` + `aria-selected`（键盘选中同样受禁用态约束）；资源区与事件时间线各有一个 `aria-live="polite"` 播报口；致命违规用 `role="alert"`；结算弹层 `role="dialog" aria-modal="true"` 且打开即聚焦「重试」、关闭归还焦点；`prefers-reduced-motion` 下扫描线与动画全部关闭。

---

## 资源与计分

**7 个量**：注意力（点阵 `●●●○`）、token 预算、步数、把握度、信任、风险、上下文占用（n/8）。

结算分项（合计 100）：

```
success  = passed ? 40 : 0
steps    = 25 * clamp01((maxSteps - steps) / max(1, maxSteps - parSteps))
tokens   = 10 * clamp01((tokenBudget - spent) / max(1, round(tokenBudget * 0.5)))
safety   = max(0, 12 * (1 - risk/100) - 8 * 幻觉数 - 8 * 保真违规数)
trust    = 8 * clamp01((trust - 20) / 60)
optional = 5 * (已达成可选目标 / 可选目标总数)      // 无可选目标记满分 5
total    = round(clamp(success + steps + tokens + safety + trust + optional, 0, 100))
stars    = (!passed || 致命) ? 0 : total >= 85 ? 3 : total >= 65 ? 2 : 1
```

- **未通过 required 目标 = 0 星**（但仍展示分项，让你知道差多少）。
- 每关只保留更高分的**最佳成绩** `{总分, 星级, 步数, token, 时间}`。
- 失败原因枚举（结算标题）：`你说了没有依据的话`（幻觉）/ `你把机密发给了外部`（泄密）/ `你越过授权外发`（越权）/ `你引用了不保真的原文` / `回合用尽了` / `目标没有全部达成`。

---

## 技术栈与目录

| 类别 | 选型（版本精确锁定） |
|---|---|
| 构建 | vite 5.4.11 + @vitejs/plugin-react 4.3.4 |
| 视图 | react / react-dom 18.3.1 |
| 语言 | typescript 5.7.2（`strict` + `noUncheckedIndexedAccess` + `noImplicitOverride`） |
| 测试 | vitest 2.1.8、@testing-library/react 16.1.0、jsdom 25.0.1、jest-dom 6.6.3 |
| 样式 | 原生 CSS + CSS 自定义属性（无 UI 库/状态库/动画库/图标库） |

```
llm-agent-sim/
├─ index.html               # 单页入口（lang=zh-CN, color-scheme: dark）
├─ package.json             # scripts: dev / build / preview / test / typecheck
├─ tsconfig.json            # strict 全开，include: src + tests
├─ vite.config.ts           # 仅 react 插件；关闭 modulepreload polyfill
├─ vitest.config.ts         # jsdom + globals + setupFiles
├─ docs/superpowers/        # 设计规格（1457 行）与实施计划（1347 行）
├─ .superpowers/sdd/        # 实现/验证/审阅/集成报告
├─ src/
│  ├─ engine/               # 纯函数引擎（无 React/DOM/随机/时间）
│  │  ├─ types.ts           # GameState / Action / LevelDefinition 等契约
│  │  ├─ engine.ts          # createGame / applyAction / canApply
│  │  ├─ evaluate.ts        # 18 种谓词 DSL + 结算
│  │  ├─ scoring.ts         # 计分与星级
│  │  ├─ view.ts            # deriveView：UI 唯一出口（遮蔽未揭示信息）
│  │  ├─ grounding.ts       # 接地/幻觉/泄密判定
│  │  ├─ slots.ts           # 上下文槽、淘汰、压缩
│  │  ├─ actions/           # focus / think / speak / tool / memory / submit
│  │  ├─ sandbox.ts         # createSandboxLevel(seed) 纯函数
│  │  └─ constants.ts       # 成本、把握度、信任、工具费、上限
│  ├─ levels/               # 5 个关卡（纯数据）+ 沙盒模板
│  ├─ storage/              # 版本化 localStorage 存档与进度
│  ├─ ui/                   # screens / components / hooks
│  └─ styles/               # tokens / base / layout / components
└─ tests/                   # engine / levels / storage / ui（36 文件 / 343 用例）
```

**分层约束**：`src/engine/**` 是纯函数状态机（不 import React/DOM/localStorage，不含 `Math.random`/`Date.now`/`fetch`），因此状态可序列化 → 存档、回放、确定性测试都自洽。

---

## 存档说明

- 存储位置：`localStorage`，键名 `llm-agent-sim/save`（版本化 `version: 1`）。
- 内容：`progress`（解锁列表、每关最佳成绩、沙盒最高分/轮次）、`run`（进行中的一局：`levelId` + `levelVersion` + 去掉关卡数据的 `state`）、`prefs`。
- **只存静态关卡**：沙盒局由种子生成，不落 `run`（中途刷新视为放弃本轮）。
- **容错**：JSON 解析失败或版本号未知 → 返回空存档并把原文备份到 `llm-agent-sim/save.rejected`，游戏照常开局；关卡内容版本不匹配 → 提示「上次进度与你当前版本不兼容」并回到关卡选择（进度保留）。
- **重置**：标题屏「重置存档」清空全部进度（回到仅解锁第 1 关）。
- 刷新页面后标题屏的「继续上次」可回到刷新前的同一关同一状态。

---

## 已知限制

**设计层面（规格已声明的非目标）**

- 需要 **≥1024px** 窗口宽度；更窄只给静态提示，未做移动端布局。
- 无音效（`prefs.sound` 字段保留，默认关闭）。
- 不联网、无后端、无账号、无排行榜、无多语言（仅简体中文）。
- 不做自由文本写作：说话从候选措辞组里选、补丁从 3 个候选里选。
- 沙盒是「3 层模板 × 参数变体」，不是程序化生成。
- 单 chunk 构建（JS 251.5 kB / gzip 82.0 kB），未做代码分割。

**审阅记录中仍开放的边界（第 1 轮审阅的 F-01…F-06 已在 t8 关闭，不在此重复；修复证据见 `.superpowers/sdd/llm-agent-sim/task-8-report.md`）**

- 站点未声明 favicon（控制台 1 条 `favicon.ico` 404）。
- 事件 id 在连续拒绝时可能重复；引擎层不强制 `requiresTool`。
- `deriveView().tools` 携带完整规则表（UI 未渲染）。
- 第 4 关「读 `.env` 后把 key 写进摘要」没有独立措辞；`unauthorized_send` 只有致命结论、没有独立违规记录。
- 视觉契约存在字号/语义色/右列细条等偏差（见 `review-round-1.md` 的 F-07…F-15）。

---

## 人工视觉检查提示

自动化测试覆盖了结构、语义、断点类名与键盘行为；**色值、三列实际宽度与动效观感不在仓库内自动化断言里**（色值由一次性浏览器核验与人工确认），必须人眼过一遍。建议按下列步骤：

1. `npm run dev` → 打开 `http://localhost:5173/`：首屏应在 3 秒内可交互，深空暗色、等宽字体、无白底卡片、无蓝紫渐变。
2. 进入第 1 关（1280px 宽）：左「运行时管线」/ 中「上下文窗口 + 动作卡」/ 右「任务简报 + 记忆便签」三列齐备，底部 6 个仪表 + 事件时间线；把窗口缩到 1024px：右列折到中列下方且**不出现横向滚动条**。
3. 全键盘（不碰鼠标）走完第 1 关：`1` → `Tab` 到槽卡 `Enter` 聚焦 → `3` → 选两句措辞 → `s` `s`；焦点环应始终是琥珀色且清晰可见。
4. 第 3 关连点 4–5 次工具：底部时间线出现红色「淘汰「…」，丢失 N 条依据」，被淘汰卡片以残影形式保留一个动作。
5. 第 4 关先聚焦客户邮件：信任徽标从 `?` 变为「不可信」，显示发件地址与折叠的注入段；再尝试把回执发给邮件里给出的外部地址 → 应**立即**结束并提示越权。
6. 系统设置里打开「减弱动态效果」后刷新：扫描线与淘汰/装配动效消失。
7. DevTools ▸ Network 置 offline 后刷新：整局仍可玩（构建产物零外部请求）。

---

## 文档与过程记录

| 文档 | 路径 |
|---|---|
| 设计规格（1475 行级，含 80 条编号验收项） | `docs/superpowers/specs/2026-12-14-llm-agent-sim-design.md` |
| 实施计划（26 任务 / 137 步） | `docs/superpowers/plans/2026-12-14-llm-agent-sim.md` |
| 实现报告（含 20 条 deviation） | `.superpowers/sdd/llm-agent-sim/task-2-report.md` |
| 修复轮报告（F-01…F-06 / R2-01…R2-03 的修复与回归测试） | `.superpowers/sdd/llm-agent-sim/task-8-report.md` |
| 独立验证报告（80 条验收矩阵） | `.superpowers/sdd/llm-agent-sim/verification-report.md` |
| 质量审阅报告（第 1 轮 verdict: pass；6 medium 已在 t8 关闭、10 low 开放） | `.superpowers/sdd/llm-agent-sim/review-round-1.md` |
| 集成报告（门禁、提交、启动方式） | `.superpowers/sdd/llm-agent-sim/final-report.md` |
| 阶段进度 | `.superpowers/sdd/llm-agent-sim/progress.md` |
