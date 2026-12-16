# LLM 基础概念短片系列（7 集）+ 按通关进度逐集解锁 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把游戏内「推理动画」升级为 7 集 LLM 基础概念短片系列（每集 30 秒、只讲一个基础概念、包含注意力机制与 Transformer 架构），共享 4 幕概念短片模板；保留既有 7 幕「多模态读图」动画作为系列内独立应用篇；按剧情关通关进度逐集硬解锁，按集记录已看；游戏内自动浮层按进度推荐下一集已解锁未看的概念短片；系列页与浮层支持搜索、锁定状态与既有多模态编辑/上传能力。

**Architecture:** 新增独立模块 `src/features/animation-series/`：共享类型/时间线/概念控制器/1600×900 四幕 Canvas 渲染器/概念播放器/解锁推荐与搜索纯函数；每集数据拆为独立文件 `episodes/<id>.ts`，由 `episodes/index.ts` 固定顺序注册。`LlmAnimationScreen` 改造为系列主页（7 集目录 + 搜索 + 应用篇既有编辑器/上传/预设）；`GameAnimationModal` 改造为系列浮层；`GameScreen`/`App` 按 `unlockedEpisodeCount(save.progress)` 推导解锁数并自动推荐；`src/storage/gameAnimationSeen.ts` 扩展按集已看键，旧键保留为应用篇已看。既有 `src/features/llm-animation/*` 与 standalone 文件不改。

**Tech Stack:** React 18、Vite 6、TypeScript 5.7 strict（`noUncheckedIndexedAccess`/`noUnusedLocals`/`noUnusedParameters`）、原生 CSS、Vitest 4 + jsdom、既有 Canvas mock（`tests/helpers/canvasMock.ts`）。

**Spec:** `docs/superpowers/specs/2026-12-16-animation-series-design.md`（取代旧草稿；各集固定脚本见 §3.2–§3.3，每集文件边界与并行分工见 §3.7）。

## 分工与团队任务映射（并行约定）

| 计划任务 | 团队任务 / 负责人 | 说明 |
|---|---|---|
| Task 1–7 | team **t2**（animation-engineer，共享引擎与基础设施） | 类型/注册表骨架、时间线、进度/搜索、存储+setup、控制器、渲染器、概念播放器。Task 1 先创建 7 个剧集文件的**最小可编译骨架**（元数据固定内容 + 占位脚本字符串），仅用于让注册表与共享测试可运行。 |
| Task 8–14（每集一个任务） | **E01–E07 每集作者**（Captain 在 t2 完成后分配；可与 UI 任务并行） | 一集一文件：只替换自己的 `episodes/<id>.ts` 并新增自己的 `tests/features/animationSeriesEpisodes/<id>.test.ts`；不改共享文件/其它剧集/UI。**不要把 7 集内容塞给同一实现者。** |
| Task 15–17 | team **t3**（integration-engineer，系列 UI 与游戏集成） | 依赖 Task 1–7 的共享 API；可与 E01–E07 并行。测试只依赖共享元数据/id/结构，**不得断言各集最终脚本文案**（占位/最终内容都应通过）。 |
| Task 18 | team **t4**（qa-verifier，验证与文档） | 必须等 **Task 8–17 全部完成**（7 集内容已替换占位骨架）后执行：全量门禁、浏览器 QA、README/standalone README、QA 报告。 |
| Task 19 | team **t5**（reviewer）+ **t6**（integration-engineer 收口） | 独立审查与最终修复/收口报告。 |

**依赖顺序**：Task 1 → 2/3/4/5/6/7（可并行）→ Task 8–14 与 Task 15–17（可并行）→ Task 18 → Task 19。任何剧集任务不得改动共享接口；若发现共享接口不足，回报 Captain/engine 任务而不是私自修改共享文件。

## Global Constraints

- 只允许修改本计划文件清单列出的文件；**不新增依赖/构建步骤**，不改 `package.json`、`package-lock.json`。
- 不修改 `server/`、`shared/`、`tests/server/`、`.env*`、`standalone/llm-process-animation.html`、既有其它 spec/plan；**不修改 `src/features/llm-animation/*`**（既有 7 幕多模态动画/预设/控制器/渲染器/场景编译/组件）。
- 工作树不 commit、不 push；沿用当前未提交工作树；不覆盖或夹带并行队友的改动。
- 不改 `SaveFile`/`prefs` schema、迁移、引擎、LLM 客户端；已看只写独立 localStorage 键；自动浮层不调用引擎、不写存档。
- 严格 TypeScript；新代码不使用 `any`/静默 `catch` 吞业务错误（localStorage 隐私降级除外）；动画系列模块禁止 `Math.random`/`Date.now`/`new Date(`/网络请求；概念短片渲染只用 Canvas 2D 与内置调色板，不加载外部图片/字体。
- 剧集内容固定为 spec §3.2/§3.3 文本；每集作者必须逐字落实并在自己的测试中锁定；脚本文件为纯数据，不写函数/副作用。
- 样式追加到 `src/styles/llm-animation.css`，全部选择器以 `.llm-anim` 开头；禁用 `color-mix(`、`:has(`、`@container`、`oklch(`、`light-dark(`；兼容 Chrome/Edge ≥109、Firefox ≥115。
- 7 集固定顺序：`attention` → `self-attention` → `transformer` → `tokens-embeddings` → `positional-encoding` → `ffn-residual-layernorm` → `kv-cache-generation`；每集 30s、4 幕 `[6,10,8,6]`。
- 验证命令均在仓库根 `D:\LLM模拟器` 用 PowerShell 执行。

## File Structure

```text
src/features/animation-series/
  types.ts                              # Task 1：共享类型与常量
  episodes/
    index.ts                            # Task 1：SERIES_META / APP_EPISODE / SERIES_EPISODES
    attention.ts                        # Task 1 骨架；Task 8（E01）最终内容
    self-attention.ts                   # Task 1 骨架；Task 9（E02）最终内容
    transformer.ts                      # Task 1 骨架；Task 10（E03）最终内容
    tokens-embeddings.ts                # Task 1 骨架；Task 11（E04）最终内容
    positional-encoding.ts              # Task 1 骨架；Task 12（E05）最终内容
    ffn-residual-layernorm.ts           # Task 1 骨架；Task 13（E06）最终内容
    kv-cache-generation.ts              # Task 1 骨架；Task 14（E07）最终内容
  timeline.ts                           # Task 2：buildConceptTimeline
  progress.ts                           # Task 3：解锁/推荐纯函数
  search.ts                             # Task 3：filterSeriesEpisodes
  conceptController.ts                  # Task 5：概念控制器
  conceptRenderer.ts                    # Task 6：1600×900 四幕渲染器
  ConceptEpisodePlayer.tsx              # Task 7：概念播放器组件
src/storage/gameAnimationSeen.ts        # Task 4：按集已看 + 旧键兼容 + clearAllAnimationSeen
tests/setup.ts                          # Task 4：默认把 7 个按集键 + 旧键设为已看
tests/storage/gameAnimationSeen.test.ts # Task 4
tests/features/animationSeriesData.test.ts     # Task 1/2：注册表结构 + 时间线模板（不锁文案）
tests/features/animationSeriesProgress.test.ts # Task 3
tests/features/animationSeriesSearch.test.ts   # Task 3
tests/features/conceptController.test.ts       # Task 5
tests/features/conceptRenderer.test.ts         # Task 6
tests/ui/conceptEpisodePlayer.test.tsx         # Task 7
tests/features/animationSeriesEpisodes/<id>.test.ts  # Task 8–14（每集一个）
src/ui/screens/LlmAnimationScreen.tsx   # Task 15（t3）
src/ui/components/GameAnimationModal.tsx# Task 16（t3）
src/ui/screens/GameScreen.tsx           # Task 17（t3）
src/App.tsx                             # Task 17（t3）
src/styles/llm-animation.css            # Task 15/16（t3）
tests/ui/llmAnimationScreen.test.tsx    # Task 15（t3）
tests/ui/GameAnimationModal.test.tsx    # Task 16（t3）
tests/ui/gameAnimationOverlay.test.tsx  # Task 17（t3）
README.md、standalone/README.md          # Task 18（t4）
.superpowers/sdd/animation-series/       # 全员报告、QA、审查、收口
```

## Review Focus

- **旧已看键与新系列推荐**：只写了旧键 `llm-agent-sim/game-animation-seen='1'` 的存档必须仍被推荐第 1 集注意力短片（旧键只代表应用篇已看，不抑制新推荐、不解锁）；重置存档必须同时清除旧键与 7 个按集键（Task 4、Task 17 测试）。
- **自动推荐边界**：第 1 集已看且第 2 集锁定时再次进入关卡不得自动弹；通关 `level-1` 后下一次进入关卡才自动弹第 2 集；恢复已结算存档不弹不写；`quickMode` 跳过自动且不写，手动仍写（Task 17 测试）。
- **搜索与键盘/播放互不干扰**：搜索输入框聚焦时按 Space/方向键/R 不得控制播放器；搜索不得重置当前选中、播放进度或已看/解锁状态；锁定结果必须仍禁用并显示解锁条件（Task 15、16、17 测试）。
- **浮层关闭与焦点**：打开/切集后焦点在 `.llm-anim__play`；关闭按钮与 Esc 必须把**当前展示**的剧集记为已看并返回其 id；`forcedConcept` 概念卡必须等浮层关闭后再显示；关闭后游戏快捷键恢复、焦点归还手动入口（Task 16、17 测试）。
- **应用篇不回归**：既有 7 幕多模态动画在系列页仍支持预设/编辑/上传/恢复/应用/取消，在浮层仍只支持播放/切幕/速度/预设且无编辑上传；`src/features/llm-animation/*` 零改动；既有 `llmAnimation*.test.*` 原样通过；旧测试仅按新页面结构调整预期，不删除行为覆盖（Task 15、16、17）。
- **reduced 与 rAF 生命周期**：`autoplay && !reduced` 每个播放器只调度 1 个 rAF；切换剧集/预设/卸载取消旧 rAF；reduced 初始无 rAF、按钮「播放动效」、仅显式激活 opt-in、不写偏好；`onEnd` 只在真实播放到终点触发一次（Task 5、6、7、17 测试）。

## 验证命令速查

- 引擎共享：`npx vitest run tests/storage/gameAnimationSeen.test.ts tests/features/animationSeriesData.test.ts tests/features/animationSeriesProgress.test.ts tests/features/animationSeriesSearch.test.ts tests/features/conceptController.test.ts tests/features/conceptRenderer.test.ts tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot`
- 单集：`npx vitest run tests/features/animationSeriesEpisodes/<id>.test.ts tests/features/animationSeriesData.test.ts --reporter=dot`
- 全部剧集：`npx vitest run tests/features/animationSeriesEpisodes --reporter=dot`
- 类型：`npm run typecheck:client`；全量类型：`npm run typecheck`
- 既有动画回归：`npx vitest run tests/ui/llmAnimation.test.tsx tests/features/llmAnimationController.test.ts tests/features/llmAnimationRenderer.test.ts tests/features/llmAnimationScenario.test.ts --reporter=dot`
- UI：`npx vitest run tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/gameAnimationOverlay.test.tsx --reporter=dot`
- 全量：`npm run test:client -- --reporter=dot`、`npm test`、`npm run typecheck`、`npm run build`、`git diff --check`

---

### Task 1: 共享类型、常量与剧集注册表骨架（t2 / animation-engineer）

**Files:**
- Create: `src/features/animation-series/types.ts`
- Create: `src/features/animation-series/episodes/index.ts`
- Create: `src/features/animation-series/episodes/{attention,self-attention,transformer,tokens-embeddings,positional-encoding,ffn-residual-layernorm,kv-cache-generation}.ts`（**最小骨架**，非最终脚本）
- Test: `tests/features/animationSeriesData.test.ts`

**Interfaces:**
- Produces（`types.ts`）：`SERIES_EPISODE_IDS`、`SeriesEpisodeId`、`APP_EPISODE_ID`、`EpisodeViewId`、`SeriesEpisodeOrder`、`CONCEPT_SCENE_IDS`、`ConceptSceneId`、`CONCEPT_SCENE_DURATIONS`、`CONCEPT_TOTAL_DURATION`、`ConceptTone`、`ConceptStep`、`ConceptEpisodeScript`、`SeriesEpisode`、`ConceptSceneData`、`ConceptTimeline`（定义严格按 spec §3.4）。
- Produces（`episodes/index.ts`）：`SERIES_META`（`{ id:'llm-foundations', title:'LLM 基础概念短片系列', subtitle:'7 集短片，每集只讲透一个基础概念', kicker:'LLM FOUNDATIONS · 基础概念短片' }`）、`APP_EPISODE`（`{ id:'multimodal', label:'应用篇 · 多模态读图', title:'多模态大模型如何读懂一张图', short:'多模态读图' }`）、`SERIES_EPISODES`（定长只读元组，`as const satisfies readonly SeriesEpisode[]`，固定 7 项顺序；使 `noUncheckedIndexedAccess` 下 `SERIES_EPISODES[0]` 有确定类型）。
- 每集文件契约：默认导出 `SeriesEpisode`；骨架必须含固定 `order`/`id`/`title`/`short`/`conceptTag`/`tagline`/`keywords`（按 spec §3.2/§3.3 元数据表）与**占位脚本**（如 `'脚本占位（待对应剧集作者替换）'`，数组长度合法），文件顶部注释标明 `OWNER: E0x（剧集作者替换整个脚本）`。骨架不含最终脚本文案。

- [ ] **Step 1: 写失败测试** `tests/features/animationSeriesData.test.ts`（先写注册表结构部分）：

```ts
import { describe, expect, it } from 'vitest';
import { APP_EPISODE, SERIES_EPISODES, SERIES_META } from '../../src/features/animation-series/episodes';
import { APP_EPISODE_ID, SERIES_EPISODE_IDS } from '../../src/features/animation-series/types';

describe('系列注册表：结构与固定顺序', () => {
  it('恰好 7 集，id/order/duration 与 SERIES_EPISODE_IDS 对齐', () => {
    expect(SERIES_EPISODES).toHaveLength(7);
    expect(SERIES_META.title).toBe('LLM 基础概念短片系列');
    expect(SERIES_EPISODES.map((e) => e.id)).toEqual([...SERIES_EPISODE_IDS]);
    SERIES_EPISODES.forEach((ep, i) => {
      expect(ep.order).toBe(i + 1);
      expect(ep.duration).toBe(30);
      expect(ep.title.length).toBeGreaterThan(0);
      expect(ep.short.length).toBeGreaterThan(0);
      expect(ep.conceptTag.length).toBeGreaterThan(0);
      expect(ep.tagline.length).toBeGreaterThan(0);
      expect(ep.keywords.length).toBeGreaterThan(0);
      expect(ep.script.hook.tags).toHaveLength(2);
      expect(ep.script.breakdown.steps).toHaveLength(3);
      expect(ep.script.takeaway.bullets).toHaveLength(3);
      for (const item of [...ep.script.contrast.badItems, ...ep.script.contrast.goodItems]) {
        expect(item.length).toBeGreaterThan(0);
      }
    });
    expect(SERIES_EPISODES.some((e) => e.id === 'attention')).toBe(true);
    expect(SERIES_EPISODES.some((e) => e.id === 'transformer')).toBe(true);
    expect(APP_EPISODE.id).toBe(APP_EPISODE_ID);
    expect(SERIES_EPISODE_IDS).not.toContain(APP_EPISODE_ID);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**：`npx vitest run tests/features/animationSeriesData.test.ts --reporter=dot`；Expected: FAIL（模块不存在）。
- [ ] **Step 3: 实现 `types.ts`、7 个骨架剧集文件与 `episodes/index.ts`**（按 spec §3.4 类型与 §3.2/§3.3 元数据表；骨架脚本字段用非空占位串并保持步骤/要点/条数合法；注册表按固定顺序 default import）。
- [ ] **Step 4: 跑测试与类型检查**：`npx vitest run tests/features/animationSeriesData.test.ts --reporter=dot`、`npm run typecheck:client`；Expected: PASS/通过。
- [ ] **Step 5: 自检**：`git status --short` 确认只新增/修改本任务文件；不 commit。

---

### Task 2: 共享时间线模板 `buildConceptTimeline`（t2 / animation-engineer）

**Files:**
- Create: `src/features/animation-series/timeline.ts`
- Modify: `tests/features/animationSeriesData.test.ts`（追加时间线不变量测试）

**Interfaces:**
- Produces：`buildConceptTimeline(episode: SeriesEpisode): ConceptTimeline`（spec §3.4 模板：4 幕 `hook/breakdown/contrast/takeaway`，时长 `[6,10,8,6]`，字幕区间与文本、隐藏摘要按模板确定性生成；`ConceptTimeline` 带 `episodeId/order/title/short/conceptTag/totalDuration/scenes`）。
- Consumes：Task 1 的类型与 `SERIES_EPISODES`。

- [ ] **Step 1: 追加失败测试**（同一测试文件新增 `describe('共享时间线模板', ...)`）：用夹具剧集或 `SERIES_EPISODES[0]` 断言：
  - `timeline.totalDuration === 30`、`scenes.map(s => s.id) === ['hook','breakdown','contrast','takeaway']`、`scenes.map(s => s.duration) === [6,10,8,6]`、`number` 1..4、`short` 为 `引入/拆解/对比/总结`、4 幕 `title` 等于脚本对应标题；
  - 每幕 `captions[0].from === 0`、最后一条 `to === duration`、相邻 `prev.to === next.from`、每条 `to > from` 且 `text` 非空、`summary` 非空；
  - 模板文本：hook 含 `question`/`conceptTag`/`tags`，breakdown 3 条含 `${i+1}. ${label}：${detail}`，contrast 含 `badLabel`/`badItems`/`goodLabel`/`goodItems`，takeaway 含 `line`/`bullets`/`callout`；
  - 两次调用 `toEqual` 深相等（确定性）；对夹具剧集（任意字段）也成立。
- [ ] **Step 2: 跑测试确认失败**：`npx vitest run tests/features/animationSeriesData.test.ts --reporter=dot`；Expected: FAIL（`timeline.ts` 不存在）。
- [ ] **Step 3: 实现 `timeline.ts`**（按 spec §3.4 模板；纯函数，不依赖时间/随机/网络）。
- [ ] **Step 4: 跑测试与类型检查**：`npx vitest run tests/features/animationSeriesData.test.ts --reporter=dot`、`npm run typecheck:client`；Expected: PASS。

---

### Task 3: 解锁/推荐与搜索纯函数（t2 / animation-engineer）

**Files:**
- Create: `src/features/animation-series/progress.ts`
- Create: `src/features/animation-series/search.ts`
- Test: `tests/features/animationSeriesProgress.test.ts`、`tests/features/animationSeriesSearch.test.ts`

**Interfaces:**
- Produces（`progress.ts`）：`clearedStoryLevelCount(progress: Progress): number`、`unlockedEpisodeCount(progress: Progress): number`、`isEpisodeUnlocked(episode: Pick<SeriesEpisode,'order'>, progress: Progress): boolean`、`unlockHint(episode: Pick<SeriesEpisode,'order'>): string | null`、`nextRecommendedEpisodeId(unlockedCount: number, hasSeen: (id: SeriesEpisodeId) => boolean): SeriesEpisodeId | null`。
- Produces（`search.ts`）：`filterSeriesEpisodes(query: string, episodes: readonly SeriesEpisode[] = SERIES_EPISODES): SeriesEpisode[]`。
- Consumes：`emptyProgress` from `src/storage/save`（如测试需要）、`LEVEL_ORDER` from `src/levels`、`Progress` type。

- [ ] **Step 1: 写失败测试**

`tests/features/animationSeriesProgress.test.ts` 关键断言：

```ts
const stars = (n: number) => ({ total: n * 10, stars: n, steps: 1, tokens: 1, at: '2026-12-16T00:00:00.000Z' });
it('无通关只解锁第 1 集；每通关一个剧情关多解锁一集；0 星/失败不计', () => {
  const empty: Progress = { ...emptyProgress() };
  expect(clearedStoryLevelCount(empty)).toBe(0);
  expect(unlockedEpisodeCount(empty)).toBe(1);
  expect(isEpisodeUnlocked({ order: 1 }, empty)).toBe(true);
  expect(isEpisodeUnlocked({ order: 2 }, empty)).toBe(false);
  expect(unlockHint({ order: 1 })).toBeNull();
  expect(unlockHint({ order: 2 })).toBe('通关第 1 关解锁');
  const one = { ...empty, best: { 'level-1': stars(1) } };
  expect(unlockedEpisodeCount(one)).toBe(2);
  const zero = { ...empty, best: { 'level-1': stars(0) } };
  expect(unlockedEpisodeCount(zero)).toBe(1);
  const all = { ...empty, best: Object.fromEntries(['level-1','level-2','level-3','level-4','level-5','level-6'].map((id) => [id, stars(2)])) };
  expect(clearedStoryLevelCount(all)).toBe(6);
  expect(unlockedEpisodeCount(all)).toBe(7);
  expect(isEpisodeUnlocked({ order: 7 }, all)).toBe(true);
});
it('推荐下一个已解锁且未看的剧集，无则 null；锁定集不参与', () => {
  expect(nextRecommendedEpisodeId(1, () => false)).toBe('attention');
  expect(nextRecommendedEpisodeId(1, (id) => id === 'attention')).toBeNull();
  expect(nextRecommendedEpisodeId(2, (id) => id === 'attention')).toBe('self-attention');
  expect(nextRecommendedEpisodeId(7, (id) => id === 'attention' || id === 'self-attention')).toBe('transformer');
  const calls: string[] = [];
  nextRecommendedEpisodeId(1, (id) => { calls.push(id); return true; });
  expect(calls).toEqual(['attention']);
  expect(nextRecommendedEpisodeId(7, () => true)).toBeNull();
});
```

`tests/features/animationSeriesSearch.test.ts`：用 3 个夹具 `SeriesEpisode`（含中英文标题/短标签/关键词、`order` 1..3）验证：空/空白查询返回传入列表全部（默认不传时 7 集且顺序等于 `SERIES_EPISODE_IDS`）；大小写不敏感（如 `TRANSFORMER`）；多 token 空白 AND；只匹配 `id/order/两位编号/title/short/conceptTag/tagline/keywords`；无命中返回 `[]`；不修改入参、结果与锁定/已看无关、重复调用深相等。

- [ ] **Step 2: 跑测试确认失败**：`npx vitest run tests/features/animationSeriesProgress.test.ts tests/features/animationSeriesSearch.test.ts --reporter=dot`；Expected: FAIL（模块不存在）。
- [ ] **Step 3: 实现 `progress.ts` 与 `search.ts`**（按 spec §4.1/§4.3；`clearedStoryLevelCount` 只数 `LEVEL_ORDER` 中 `stars >= 1`；`unlockHint` 文案固定；搜索用 `trim().toLowerCase().split(/\s+/).filter(Boolean)`）。
- [ ] **Step 4: 跑测试**：`npx vitest run tests/features/animationSeriesProgress.test.ts tests/features/animationSeriesSearch.test.ts --reporter=dot`；Expected: PASS。

---

### Task 4: 已看按集存储、旧键兼容与测试基建（t2 / animation-engineer）

**Files:**
- Modify: `src/storage/gameAnimationSeen.ts`
- Modify: `tests/storage/gameAnimationSeen.test.ts`
- Modify: `tests/setup.ts`

**Interfaces:**
- Produces（保持既有导出并新增）：`GAME_ANIMATION_SEEN_KEY = 'llm-agent-sim/game-animation-seen'`、`SERIES_SEEN_PREFIX = 'llm-agent-sim/animation-series-seen/'`、`hasSeenGameAnimation`、`markGameAnimationSeen`、`clearGameAnimationSeen`、`seriesEpisodeSeenKey(id: SeriesEpisodeId): string`、`hasSeenEpisode(id: SeriesEpisodeId): boolean`、`markEpisodeSeen(id: SeriesEpisodeId): void`、`clearEpisodeSeen(id: SeriesEpisodeId): void`、`clearAllAnimationSeen(): void`（spec §4.2）。
- `tests/setup.ts`：`beforeEach` 设 `INTRO_SEEN_KEY='1'`、`GAME_ANIMATION_SEEN_KEY='1'`、并对 `SERIES_EPISODE_IDS` 每个 id 设 `seriesEpisodeSeenKey(id)='1'`。

- [ ] **Step 1: 扩展失败测试** `tests/storage/gameAnimationSeen.test.ts`：
  - 既有两条保留（旧键 mark/clear/隐私降级）；
  - 清除后 `hasSeenEpisode('attention')===false`；`markEpisodeSeen('attention')` 写 `llm-agent-sim/animation-series-seen/attention='1'`，且不写旧键、不影响 `hasSeenEpisode('transformer')`；
  - 旧键与按集键独立：只写旧键时 7 集均未看；只写按集键时 `hasSeenGameAnimation()===false`；
  - `clearEpisodeSeen` 只移除对应键；`clearGameAnimationSeen` 只移除旧键、保留按集键；`clearAllAnimationSeen` 移除旧键与全部 7 个按集键；
  - 7 个按集键任一 localStorage 操作抛错时新函数均不抛错、`hasSeenEpisode` 返回 `false`；
  - 新增一条断言测试基建默认值：每个 id 的 `hasSeenEpisode(id)` 为 `true` 且 `hasSeenGameAnimation()` 为 `true`。
- [ ] **Step 2: 跑测试确认失败**：`npx vitest run tests/storage/gameAnimationSeen.test.ts --reporter=dot`；Expected: FAIL（新导出不存在）。
- [ ] **Step 3: 实现存储扩展与 `tests/setup.ts` 默认值**（全部访问 try/catch；`clearAllAnimationSeen` 遍历 `SERIES_EPISODE_IDS` 并删旧键）。
- [ ] **Step 4: 跑测试与相关回归**：`npx vitest run tests/storage/gameAnimationSeen.test.ts --reporter=dot`、`npm run typecheck:client`；Expected: PASS。既有游戏/浮层测试此时仍应通过（旧 GameScreen 只检查旧键）。
- [ ] **Step 5: 自检**：不改其它旧测试；不 commit。

---

### Task 5: 概念短片时间控制器 `conceptController.ts`（t2 / animation-engineer）

**Files:**
- Create: `src/features/animation-series/conceptController.ts`
- Test: `tests/features/conceptController.test.ts`

**Interfaces:**
- Produces：`ConceptAnimationState`、`ConceptController`、`ConceptControllerOptions`、`createConceptController(options)`、`conceptCaptionAt(scene: ConceptSceneData, t: number): string`；语义镜像 `src/features/llm-animation/controller.ts`，但使用 `ConceptTimeline`/`ConceptSceneId`（spec §3.6）。
- Consumes：`SERIES_EPISODES[0]` + `buildConceptTimeline` 生成测试时间线；`ANIMATION_SPEEDS`/`AnimationSpeed` 可从 `../llm-animation/types` 与 `../llm-animation/controller` 复用（不修改旧文件）。

- [ ] **Step 1: 写失败测试**（沿用 `tests/features/llmAnimationController.test.ts` 的 rAF 队列 stub 模式）：
  - 初始 `playing:true, reduced:false` 创建即调度 1 个 rAF；首帧只建时间基准，第二帧 `dt=0.1×speed` 推进 `t`；`dt` 被限制在 0.1s；达到幕末自动进入下一幕并触发 `onSceneChange`（hook→breakdown）；跨完 4 幕到终点停止、`playing=false`、`t=duration`、`onEnd` 只触发一次且无残留 rAF；`play()` 在末幕终点从头重播。
  - 初始 `reduced:true`：`t` 为首幕 duration、`playing=false`、无 rAF；`play()/toggle()` 不改变状态；`optIn()` 退出 reduced 并开始播放、触发 `onReducedChange(false)`；`setReduced(true)` 停钟并暂停；`setReduced(false)` 不自动播放；回到首幕/末幕时 `optIn` 的既有规则（终态前进/回第一幕）。
  - 导航与速度：`next/prev` 边界、暂停时切幕落 `t=0`、reduced 下切幕落目标幕 `duration`、`selectScene('contrast')`、`replay()`（reduced 下落首幕终态）、`setSpeed` 合法更新/非法抛 `RangeError`、`goTo` 非法 scene/t 抛 `RangeError`、`destroy()` 停钟且不再回调。
  - `conceptCaptionAt`：区间左闭右开 `[from, to)`；`t>=duration` 取最后一条；区间空缺回退最后一条；仅 `captions` 为空数组时返回空串。
- [ ] **Step 2: 跑测试确认失败**：`npx vitest run tests/features/conceptController.test.ts --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 实现 `conceptController.ts`**（按 spec §3.6；不修改旧 controller）。
- [ ] **Step 4: 跑测试**：`npx vitest run tests/features/conceptController.test.ts --reporter=dot`；Expected: PASS。

---

### Task 6: 概念短片 Canvas 渲染器 `conceptRenderer.ts`（t2 / animation-engineer）

**Files:**
- Create: `src/features/animation-series/conceptRenderer.ts`
- Test: `tests/features/conceptRenderer.test.ts`

**Interfaces:**
- Produces：`ConceptRenderFrameOptions`、`ConceptRenderer`、`createConceptRenderer(timeline: ConceptTimeline): ConceptRenderer`（spec §3.5）。
- Consumes：`buildConceptTimeline(episode)`、`SERIES_EPISODES`、`tests/helpers/canvasMock.ts` 的 `createMockContext/asCanvasContext/installCanvasMock`。

- [ ] **Step 1: 写失败测试**：
  - 对 `SERIES_EPISODES` 每集用 `buildConceptTimeline` 创建 renderer；每幕在 `[0, duration/2, duration]` 调用 `drawFrame(ctx, { sceneId, sceneIndex, t, reduced:false })` 不抛错；
  - 每幕终态 `t=duration` 的 `ctx.__texts` 包含：顶部 `pad2(order)` 与 `conceptTag`、（可见的）场景标题、hook 的 `question` 与两个 tags、breakdown 的 3 个 `label` 与 `detail`、contrast 的 `badLabel`/`badItems`/`goodLabel`/`goodItems`、takeaway 的 `line`/3 个 `bullets`/`conceptTag`/`callout`；底部含 `教学示意`；
  - `showPauseHint: true` 在 hook `t=0` 绘制 `已暂停` 提示；默认不绘制；`reduced: true` 在终态绘制不抛错且文本一致；
  - 同一输入连续两次绘制 `__texts` 深相等（确定性）；静态扫描新文件不含 `Math.random`/`Date.now`/`new Date(`。
  - 文本安全区/单行适配（spec §3.5）：构造含超长字段（最小字号仍超宽）的中英混合夹具剧集，绘制 4 幕并用记录 `fillText` 文本/字号/`measureText` 宽度/绘制位置/对齐方式的 context 包装，断言所有文本测量范围不越过 `[80, 1520]`、不抛错、不折行，至少一段按规则截断并以 `…` 结尾；固定 7 集完整文本不触发截断（该测试与所需实现由 repair 任务补齐）。
  - 注意：本测试只用注册表数据/时间线生成文本，不锁死最终文案；具体集关键文本的逐字断言属于 Task 8–14。
- [ ] **Step 2: 跑测试确认失败**：`npx vitest run tests/features/conceptRenderer.test.ts --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 实现 `conceptRenderer.ts`**（spec §3.5 公共层/4 幕/节拍/调色板/暂停提示/安全区单行适配；仅 Canvas 2D 与内置调色板；超宽先缩小字号适配 `[80,1520]`、不折行，最小字号仍超宽时按可用宽度截断并加 `…`）。
- [ ] **Step 4: 跑测试**：`npx vitest run tests/features/conceptRenderer.test.ts --reporter=dot`；Expected: PASS。

---

### Task 7: 概念短片播放器 `ConceptEpisodePlayer.tsx`（t2 / animation-engineer）

**Files:**
- Create: `src/features/animation-series/ConceptEpisodePlayer.tsx`
- Test: `tests/ui/conceptEpisodePlayer.test.tsx`

**Interfaces:**
- Produces：`ConceptEpisodePlayerProps`、`ConceptEpisodePlayer`（spec §3.6：props 为 `episode/autoplay/speed/reduced/headingLevel/className/onSceneChange/onReducedChange/onEnd`）。
- Consumes：Task 1 类型、`buildConceptTimeline`、`createConceptController`、`conceptCaptionAt`、`createConceptRenderer`；样式复用 `.llm-anim*`（本任务不改 CSS，除非仅补齐播放器必需的 `.llm-anim--concept` 最小规则；其余样式归 Task 15/16）。

- [ ] **Step 1: 写失败测试** `tests/ui/conceptEpisodePlayer.test.tsx`（复用 `tests/ui/llmAnimation.test.tsx` 的 Canvas mock + rAF 队列 stub + matchMedia 桩模式）：
  - 渲染 `episode=SERIES_EPISODES[0]`、`autoplay`、`headingLevel=3`：根 `data-testid="llm-anim"`、`data-anim-kind="concept"`、`data-episode-id="attention"`、`data-scene-id="hook"`、`data-scene-index="1"`、`data-playing="true"`、`data-reduced="false"`；`frameQueue.size===1`；canvas 有 `role="img"` 与随幕 `aria-label`/`aria-describedby`；场景标题为 `h3`（`03 · ...` 样式：`01 · ${scene.title}`）；字幕 `aria-live="polite"`；summary 隐藏节点含本幕 `summary`；4 个分幕 tab 仅首个 `aria-current="step"`；无编辑/上传/文件输入。
  - 控制：点击播放/暂停切换 `data-playing` 与按钮文案；`下一幕`/tab/`←`/`→` 切幕并更新 `data-scene-id`/`aria-current`/标题/字幕/摘要；`上一幕` 首幕禁用、`下一幕` 末幕禁用；`重播`；速度按钮按 `0.5→1→1.5→2→0.5` 循环并更新 `data-speed`/文案；时间读数随 rAF 更新；rAF 推进跨幕触发 `onSceneChange`、到末幕终点停止并触发 `onEnd` 一次、按钮变 `重播`。
  - reduced：`reduced=true` 初始 `data-reduced="true"`、`data-playing="false"`、`data-t` 为首幕终态 `6.00`、`frameQueue.size===0`、按钮 `播放动效（覆盖减弱动态偏好）`、hint 可见；点击按钮后 `data-reduced="false"`/`data-playing="true"`/rAF 1 个/`onReducedChange(false)`；body Space 在 reduced 下不触发；`reduced` prop 从 true→false 不自动播放、false→true 停钟；不写 localStorage。
  - 键盘：焦点在组件内/body 时 Space/←/→/R 生效；焦点在外部 `<button>` 或 `<input>` 上不拦截；原生播放按钮上 Space 不被拦截（按钮原生 click 走 optIn/播放）；卸载后键盘与 rAF 无残留。
  - 卸载/切换：`unmount()` 后 frameQueue 无该 rAF、`onSceneChange`/`onEnd` 不再调用；`rerender` 新 episode（或用 `key`）后从 `t=0.00` 开始，`data-episode-id` 更新；`speed` prop 变化同步 `data-speed`。
  - 暂停在起点提示：`autoplay=false, reduced=false` 初始 `data-pause-hint="true"`；播放后 false；reduced 下 false。
- [ ] **Step 2: 跑测试确认失败**：`npx vitest run tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 实现 `ConceptEpisodePlayer.tsx`**（按 spec §3.6 全部 DOM/aria/data-*/键盘/reduced/生命周期；参照 `LlmProcessAnimation.tsx` 模式但不修改旧组件；使用 `.llm-anim__*` 类与 `.llm-anim__play`）。
- [ ] **Step 4: 跑测试 + 类型检查**：`npx vitest run tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot`、`npm run typecheck:client`；Expected: PASS。
- [ ] **Step 5: 跑引擎定向回归**：`npx vitest run tests/storage/gameAnimationSeen.test.ts tests/features/animationSeriesData.test.ts tests/features/animationSeriesProgress.test.ts tests/features/animationSeriesSearch.test.ts tests/features/conceptController.test.ts tests/features/conceptRenderer.test.ts tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot`；Expected: PASS。

---

### Task 8: 第 01 集 · 注意力机制（E01，独立并行任务）

**Files:**
- Replace: `src/features/animation-series/episodes/attention.ts`（t2 骨架 → 最终固定内容；逐字按 spec §3.2/§3.3 第 01 集）
- Create: `tests/features/animationSeriesEpisodes/attention.test.ts`

**Owner:** 每集作者 E01（Captain 在 t2 完成后分配；与 E02–E07、UI 任务并行）
**Interfaces:**
- Consumes：`SeriesEpisode`（`../types`）、`buildConceptTimeline`（`../timeline`）、`createConceptRenderer`（`../conceptRenderer`）、`filterSeriesEpisodes`（`../search`）、`SERIES_EPISODES`（`../episodes`）、`createMockContext/asCanvasContext`（`tests/helpers/canvasMock`）。
- Produces：默认导出 `SeriesEpisode`，`order: 1`、`id: 'attention'`。

- [ ] **Step 1: 写失败测试** `tests/features/animationSeriesEpisodes/attention.test.ts`：
  - 从本集文件 default import；断言元数据与 spec 逐字一致：`title === '注意力机制：模型如何“看重点”'`、`short === '注意力'`、`conceptTag === '注意力机制 · Attention'`、`tagline === '按相关度打分，再对信息加权求和。'`、`keywords` 深等于 spec 表第 01 行、`duration === 30`、`order === 1`、`id === 'attention'`；`SERIES_EPISODES[0]` 即本对象/Task 1 骨架已被替换；
  - `script` 深等于 spec §3.3 第 01 集全部字段（hook title/question/tags/kicker；breakdown title + 3 个 steps 的 label/detail/tone；contrast title/badLabel/badItems/goodLabel/goodItems；takeaway title/line/bullets/conceptTag/callout），其中 `line === '注意力 = 按相关度，对信息加权求和。'`；
  - `buildConceptTimeline(episode)`：4 幕时长/字幕连续/摘要非空；hook 字幕含 `一句话里，每个词该向谁“取信息”？`，breakdown 字幕含三个 step detail，contrast 字幕含 `每个词一视同仁` 与 `相关词获得更高权重`，takeaway 字幕含 `line`、`callout`；
  - 渲染器 4 幕终态 `__texts` 包含本集 `question`、3 个步骤 `label`/`detail`、bad/good 条目、`line`、3 个 `bullets`、`callout`、`conceptTag`；
  - `filterSeriesEpisodes('注意力').map(e => e.id)` 包含 `'attention'`；`filterSeriesEpisodes('softmax')` 包含 `'attention'`；
  - 文件静态扫描不含 `Math.random`/`Date.now`/`new Date(`/`localStorage`/`fetch(`。
- [ ] **Step 2: 跑测试确认失败**（骨架占位文案与最终不一致）：`npx vitest run tests/features/animationSeriesEpisodes/attention.test.ts --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 用自己的固定内容完整替换 `episodes/attention.ts`**（默认导出 `SeriesEpisode`，仅数据字面量；不得修改 `types.ts`/`episodes/index.ts`/其它剧集/共享文件）。
- [ ] **Step 4: 跑测试**：`npx vitest run tests/features/animationSeriesEpisodes/attention.test.ts tests/features/animationSeriesData.test.ts --reporter=dot`、`npm run typecheck:client`；Expected: PASS。
- [ ] **Step 5: 隔离自检**：`git status --short` 仅本集文件与测试文件变化；不 commit。

---

### Task 9: 第 02 集 · 自注意力与多头注意力（E02，独立并行任务）

**Files:**
- Replace: `src/features/animation-series/episodes/self-attention.ts`
- Create: `tests/features/animationSeriesEpisodes/self-attention.test.ts`

**Owner:** 每集作者 E02（与 E01、E03–E07、UI 任务并行）
**Interfaces:** Consumes 同 Task 8；Produces 默认导出 `SeriesEpisode`，`order: 2`、`id: 'self-attention'`。

- [ ] **Step 1: 写失败测试**（结构同 Task 8）：
  - 元数据逐字锁定：`title === '自注意力与多头注意力：词与词互相打分'`、`short === '自注意力'`、`conceptTag === '自注意力与多头注意力 · Self-Attention & Multi-Head'`、`tagline === '同一句话里词与词互相关注，多组头并行看不同关系。'`、`keywords` 深等于 spec 表第 02 行、`duration === 30`；
  - `script` 深等于 spec §3.3 第 02 集全部字段（`line === '自注意力 = 同一序列里，词与词互相关注。'`、`callout === 'Transformer 每一层都靠它混合上下文。'`）；
  - 时间线/渲染器终态关键文本（问题、3 个步骤 label/detail、对比标签与条目、line、3 bullets、callout、conceptTag）逐项通过；
  - 搜索：`filterSeriesEpisodes('多头')`、`filterSeriesEpisodes('Self-Attention')` 均包含 `'self-attention'`；
  - 文件无随机/墙钟/存储/网络调用。
- [ ] **Step 2: 跑失败**：`npx vitest run tests/features/animationSeriesEpisodes/self-attention.test.ts --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 替换 `episodes/self-attention.ts`**。
- [ ] **Step 4: 跑测试与类型检查**：`npx vitest run tests/features/animationSeriesEpisodes/self-attention.test.ts tests/features/animationSeriesData.test.ts --reporter=dot`、`npm run typecheck:client`；Expected: PASS。
- [ ] **Step 5: 隔离自检**（仅本集文件 + 测试文件）；不 commit。

---

### Task 10: 第 03 集 · Transformer 架构（E03，独立并行任务）

**Files:**
- Replace: `src/features/animation-series/episodes/transformer.ts`
- Create: `tests/features/animationSeriesEpisodes/transformer.test.ts`

**Owner:** 每集作者 E03（与其它剧集任务、UI 任务并行）
**Interfaces:** Consumes 同 Task 8；Produces 默认导出 `SeriesEpisode`，`order: 3`、`id: 'transformer'`。

- [ ] **Step 1: 写失败测试**（结构同 Task 8）：
  - 元数据逐字锁定：`title === 'Transformer 架构：一层层堆起来的积木'`、`short === 'Transformer'`、`conceptTag === 'Transformer 架构 · Architecture'`、`tagline === '嵌入、注意力、前馈、残差与归一化如何堆成 N 层。'`、`keywords` 深等于 spec 表第 03 行、`duration === 30`；
  - `script` 深等于 spec §3.3 第 03 集全部字段（`line === 'Transformer = 堆 N 层的“注意力 + 前馈”。'`、`callout === 'GPT 这类模型就是很多层 Transformer 块堆出来的。'`）；
  - 时间线/渲染器终态关键文本逐项通过；
  - 搜索：`filterSeriesEpisodes('Transformer').map(e => e.id)` 严格等于 `['transformer']`；
  - 文件无随机/墙钟/存储/网络调用。
- [ ] **Step 2: 跑失败**：`npx vitest run tests/features/animationSeriesEpisodes/transformer.test.ts --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 替换 `episodes/transformer.ts`**。
- [ ] **Step 4: 跑测试与类型检查**：`npx vitest run tests/features/animationSeriesEpisodes/transformer.test.ts tests/features/animationSeriesData.test.ts --reporter=dot`、`npm run typecheck:client`；Expected: PASS。
- [ ] **Step 5: 隔离自检**；不 commit。

---

### Task 11: 第 04 集 · 词元与嵌入（E04，独立并行任务）

**Files:**
- Replace: `src/features/animation-series/episodes/tokens-embeddings.ts`
- Create: `tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts`

**Owner:** 每集作者 E04（与其它剧集任务、UI 任务并行）
**Interfaces:** Consumes 同 Task 8；Produces 默认导出 `SeriesEpisode`，`order: 4`、`id: 'tokens-embeddings'`。

- [ ] **Step 1: 写失败测试**：
  - 元数据逐字锁定：`title === '词元与嵌入：文字怎样变成向量'`、`short === '词元与嵌入'`、`conceptTag === '词元与嵌入 · Tokens & Embeddings'`、`tagline === '先切成词元，再查表变成可计算的向量。'`、`keywords` 深等于 spec 表第 04 行（含 `BPE`、`Embedding`）、`duration === 30`；
  - `script` 深等于 spec §3.3 第 04 集全部字段（`line === '词元是单位，嵌入是它的数字坐标。'`、`callout === '“你好”和“您好”是否接近，取决于学到的向量。'`）；
  - 时间线/渲染器终态关键文本（含 `分词元`/`查编号`/`变向量` 步骤、对比条目、3 bullets）逐项通过；
  - 搜索：`filterSeriesEpisodes('词元')`、`filterSeriesEpisodes('BPE')`、`filterSeriesEpisodes('Embedding')` 均包含 `'tokens-embeddings'`；
  - 文件无随机/墙钟/存储/网络调用。
- [ ] **Step 2: 跑失败**：`npx vitest run tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 替换 `episodes/tokens-embeddings.ts`**。
- [ ] **Step 4: 跑测试与类型检查**：`npx vitest run tests/features/animationSeriesEpisodes/tokens-embeddings.test.ts tests/features/animationSeriesData.test.ts --reporter=dot`、`npm run typecheck:client`；Expected: PASS。
- [ ] **Step 5: 隔离自检**；不 commit。

---

### Task 12: 第 05 集 · 位置编码（E05，独立并行任务）

**Files:**
- Replace: `src/features/animation-series/episodes/positional-encoding.ts`
- Create: `tests/features/animationSeriesEpisodes/positional-encoding.test.ts`

**Owner:** 每集作者 E05（与其它剧集任务、UI 任务并行）
**Interfaces:** Consumes 同 Task 8；Produces 默认导出 `SeriesEpisode`，`order: 5`、`id: 'positional-encoding'`。

- [ ] **Step 1: 写失败测试**：
  - 元数据逐字锁定：`title === '位置编码：词序从哪里来'`、`short === '位置编码'`、`conceptTag === '位置编码 · Positional Encoding'`、`tagline === '注意力不分先后，位置编码把“第几个”写进向量。'`、`keywords` 深等于 spec 表第 05 行（含 `RoPE`）、`duration === 30`；
  - `script` 深等于 spec §3.3 第 05 集全部字段（`line === '位置编码 = 给每个词元加上“第几个”的信息。'`、`bullets[2] === '正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法'`、`callout === '删掉位置编码，“我打你”和“你打我”就难分了。'`）；
  - 时间线/渲染器终态关键文本逐项通过；
  - 搜索：`filterSeriesEpisodes('位置')`、`filterSeriesEpisodes('RoPE')` 均包含 `'positional-encoding'`；
  - 文件无随机/墙钟/存储/网络调用。
- [ ] **Step 2: 跑失败**：`npx vitest run tests/features/animationSeriesEpisodes/positional-encoding.test.ts --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 替换 `episodes/positional-encoding.ts`**。
- [ ] **Step 4: 跑测试与类型检查**：`npx vitest run tests/features/animationSeriesEpisodes/positional-encoding.test.ts tests/features/animationSeriesData.test.ts --reporter=dot`、`npm run typecheck:client`；Expected: PASS。
- [ ] **Step 5: 隔离自检**；不 commit。

---

### Task 13: 第 06 集 · 前馈网络、残差与层归一化（E06，独立并行任务）

**Files:**
- Replace: `src/features/animation-series/episodes/ffn-residual-layernorm.ts`
- Create: `tests/features/animationSeriesEpisodes/ffn-residual-layernorm.test.ts`

**Owner:** 每集作者 E06（与其它剧集任务、UI 任务并行）
**Interfaces:** Consumes 同 Task 8；Produces 默认导出 `SeriesEpisode`，`order: 6`、`id: 'ffn-residual-layernorm'`。

- [ ] **Step 1: 写失败测试**：
  - 元数据逐字锁定：`title === '前馈网络、残差与层归一化：每层的加工与稳定器'`、`short === '前馈与残差'`、`conceptTag === '前馈网络 · 残差 · LayerNorm'`、`tagline === 'FFN 加工每个位置，残差与 LayerNorm 让深层网络稳得住。'`、`keywords` 深等于 spec 表第 06 行（含 `FFN`、`Residual`、`LayerNorm`）、`duration === 30`；
  - `script` 深等于 spec §3.3 第 06 集全部字段（`line === '注意力混合信息，FFN 加工信息，残差与归一化保驾护航。'`、`callout === '没有它们，深层的 Transformer 很难训起来。'`）；
  - 时间线/渲染器终态关键文本逐项通过；
  - 搜索：`filterSeriesEpisodes('残差')`、`filterSeriesEpisodes('LayerNorm')` 均包含 `'ffn-residual-layernorm'`；
  - 文件无随机/墙钟/存储/网络调用。
- [ ] **Step 2: 跑失败**：`npx vitest run tests/features/animationSeriesEpisodes/ffn-residual-layernorm.test.ts --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 替换 `episodes/ffn-residual-layernorm.ts`**。
- [ ] **Step 4: 跑测试与类型检查**：`npx vitest run tests/features/animationSeriesEpisodes/ffn-residual-layernorm.test.ts tests/features/animationSeriesData.test.ts --reporter=dot`、`npm run typecheck:client`；Expected: PASS。
- [ ] **Step 5: 隔离自检**；不 commit。

---

### Task 14: 第 07 集 · KV Cache 与自回归生成（E07，独立并行任务）

**Files:**
- Replace: `src/features/animation-series/episodes/kv-cache-generation.ts`
- Create: `tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts`

**Owner:** 每集作者 E07（与其它剧集任务、UI 任务并行）
**Interfaces:** Consumes 同 Task 8；Produces 默认导出 `SeriesEpisode`，`order: 7`、`id: 'kv-cache-generation'`。

- [ ] **Step 1: 写失败测试**：
  - 元数据逐字锁定：`title === 'KV Cache 与自回归生成：一个词一个词往外蹦'`、`short === 'KV Cache'`、`conceptTag === 'KV Cache 与自回归生成'`、`tagline === '每次只预测下一个词元，缓存历史 Key/Value 避免重算。'`、`keywords` 深等于 spec 表第 07 行（含 `KV Cache`、`自回归`）、`duration === 30`；
  - `script` 深等于 spec §3.3 第 07 集全部字段（`line === '自回归逐词生成，KV Cache 让历史不再重算。'`、`callout === '对话越长、缓存越大，这也是显存的压力来源。'`）；
  - 时间线/渲染器终态关键文本逐项通过；
  - 搜索：`filterSeriesEpisodes('KV Cache')`、`filterSeriesEpisodes('自回归')` 均包含 `'kv-cache-generation'`；
  - 文件无随机/墙钟/存储/网络调用。
- [ ] **Step 2: 跑失败**：`npx vitest run tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 替换 `episodes/kv-cache-generation.ts`**。
- [ ] **Step 4: 跑测试与类型检查**：`npx vitest run tests/features/animationSeriesEpisodes/kv-cache-generation.test.ts tests/features/animationSeriesData.test.ts --reporter=dot`、`npm run typecheck:client`；Expected: PASS。
- [ ] **Step 5: 隔离自检**；不 commit。

---

### Task 15: 系列主页 `LlmAnimationScreen`（t3 / integration-engineer）

**Files:**
- Modify: `src/ui/screens/LlmAnimationScreen.tsx`
- Modify: `src/styles/llm-animation.css`（追加 `.llm-anim-series*` 等系列页样式）
- Modify: `tests/ui/llmAnimationScreen.test.tsx`

**Interfaces:**
- Produces：`LlmAnimationScreenProps { onBack: () => void; backLabel?: string; reduced?: boolean; progress?: Progress; }`（`progress` 缺省按 `emptyProgress()`）。
- Consumes：`SERIES_META/SERIES_EPISODES/APP_EPISODE`、`ConceptEpisodePlayer`、`nextRecommendedEpisodeId`、`unlockedEpisodeCount`、`isEpisodeUnlocked`、`unlockHint`、`filterSeriesEpisodes`、`hasSeenEpisode`/`markEpisodeSeen`、`hasSeenGameAnimation`/`markGameAnimationSeen`、既有 `LlmProcessAnimation`/`PRESETS`/`LIGHTHOUSE_SCENARIO`/`compileScenario`/`sanitizeImageName`。
- 测试钩子按 spec §5.1：`series-progress`、`series-search`、`series-search-clear`、`series-search-status`、`series-search-empty`、`series-episode-{id}`（`data-state`/`aria-current`/`disabled`）、`series-app-entry`、`llm-anim-back`，应用篇既有 `llm-anim-preset-*`/`llm-anim-edit-toggle`/`llm-anim-editor` 等 testid 保留。

- [ ] **Step 1: 更新/新增失败测试** `tests/ui/llmAnimationScreen.test.tsx`：
  - 测试 helper 调整：保留既有预设/编辑/上传/应用/取消/恢复用例，但在 helper 中先点击 `series-app-entry` 进入应用篇再断言（不得删除既有覆盖）；标题层级改为：唯一 `h1` = `SERIES_META.title`，应用篇详情 `h2` 含 `应用篇：多模态大模型如何读懂一张图`，场景标题 `h3`（`01 · 双模态输入`）。
  - 新增系列页用例（测试中不得硬编码最终脚本文案；使用 `SERIES_EPISODES`/id/testid）：
    1. 默认态（`progress` 省略）：h1 系列标题、7 个 `series-episode-*` 按钮、进度 `已解锁 1 / 7 · 已看 0 / 7`（用 `clearAllAnimationSeen()` 清默认已看后）；仅第 1 集可点、其余 `disabled` 且含 `通关第 N 关解锁`；默认选中 `attention`（`aria-current="true"`）并渲染 `data-anim-kind="concept"`/`data-episode-id="attention"` 播放器，`data-playing="true"`；无 `llm-anim-editor`/文件输入/预设按钮；加载不写任何已看键。
    2. 解锁/已看/推荐：传入带 `best` 星级的 `progress` 与按集已看（markEpisodeSeen）；验证解锁数量/进度、`aria-current` 默认选中下一集未看（如 ep1 已看且解锁 2 集→`self-attention`），全已看时回退 `attention`；锁定按钮点击不改变播放器。
    3. 选择与已看：点击一个已解锁剧集（如 `unlockedCount=3` 时点 `self-attention`）→ 选中切换、播放器 `data-episode-id` 更新、`data-t="0.00"`、写该集已看、进度 `已看` 数 +1（默认已看清空后的场景）；用 rAF 推进使概念播放器到达终点 → `onEnd` 写当前集已看（可用 reduced 或直接对播放器停止测试，遵循组件行为）。
    4. 搜索：输入 `注意力`（按固定数据命中第 1/2/3/5 集：`attention`、`self-attention`、`transformer`、`positional-encoding`，因为第 05 集 tagline 含「注意力」）后选择列表只显示这些匹配 id、状态文本 `找到 4 集`；未解锁的命中集仍 `disabled` 且显示解锁条件；再验证 `位置`（命中第 5/6 集）与 `残差`（命中第 3/6 集）；输入不存在词显示空态 `series-search-empty` 与 `没有匹配「…」的剧集`；点击 `series-search-clear` 恢复 7 集；搜索期间当前选中/播放器 `data-episode-id`/`data-t`/已看键不变。
    5. 应用篇：点击 `series-app-entry` → 旧键 `GAME_ANIMATION_SEEN_KEY` 写入 `'1'`、h2 应用篇标题、出现 `LlmProcessAnimation`（无 `data-anim-kind`）、预设/编辑/上传全流程仍通过；应用篇不计入 `已看 M/7`；切换回概念集时编辑器关闭、概念播放器挂载；从 `progress` 只有第 1 集解锁时应用篇仍可点。
    6. App 集成：渲染 `<App />`（种子存档），标题页/关卡选择 `open-llm-animation` 入口进入系列主页，`progress` 来自存档（种入 `best` 星级解锁 2 集，验证解锁状态）；返回来源屏；打开/返回不修改存档（`readSave()` 字符串不变）；reduced 偏好传给概念播放器（`data-reduced="true"`、无 rAF、`播放动效`按钮）不写回存档。
  - 既有 CSS 约束测试保留（禁用特性/作用域）并确保新样式通过。
- [ ] **Step 2: 跑测试确认失败**：`npx vitest run tests/ui/llmAnimationScreen.test.tsx --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 实现 `LlmAnimationScreen.tsx` 与系列页 CSS**（按 spec §5.1；保留既有应用篇编辑器/上传逻辑；默认选中计算一次；已看写入时机按 spec §4.2；搜索不改选中/播放；`aria-*`/heading 层级；页脚文案）。
- [ ] **Step 4: 跑测试 + 类型检查**：`npx vitest run tests/ui/llmAnimationScreen.test.tsx tests/ui/llmAnimation.test.tsx --reporter=dot`、`npm run typecheck:client`；Expected: PASS。
- [ ] **Step 5: 自检**：未改 `src/features/llm-animation/*`；只改本任务文件；不 commit。

---

### Task 16: 游戏内系列浮层 `GameAnimationModal`（t3 / integration-engineer）

**Files:**
- Modify: `src/ui/components/GameAnimationModal.tsx`
- Modify: `src/styles/llm-animation.css`（追加 `.llm-anim-game__episodes`/搜索/应用篇等样式）
- Modify: `tests/ui/GameAnimationModal.test.tsx`

**Interfaces:**
- Produces：`GameAnimationModalProps { unlockedCount: number; initialEpisodeId: EpisodeViewId; reduced: boolean; onClose: (viewedEpisodeId: EpisodeViewId) => void; }`（spec §5.2）。
- Consumes：`SERIES_META/SERIES_EPISODES/APP_EPISODE`、`ConceptEpisodePlayer`、`LlmProcessAnimation`、`LIGHTHOUSE_SCENARIO/CAT_SCENARIO`、`filterSeriesEpisodes`、`hasSeenEpisode`、`unlockHint`（按 `order <= unlockedCount` 判断解锁）、`ModalDialog`。

- [ ] **Step 1: 更新/新增失败测试** `tests/ui/GameAnimationModal.test.tsx`：
  - 默认渲染 `unlockedCount=1, initialEpisodeId='attention', reduced=false`：dialog 可访问名 `/LLM 基础概念短片系列/`、`h2` 标题、`game-animation-current` 含 `第 1 / 7 集`；概念播放器 `data-anim-kind="concept"`/`data-episode-id="attention"`/`data-playing="true"`；焦点在 `暂停播放（空格）` 按钮；7 个 `game-animation-episode-*` chips 中 2..7 `disabled` 且含 `通关第 N 关解锁`；`game-animation-app` 存在；无 `llm-anim-editor`/`input[type=file]`。
  - 切换：`unlockedCount=3` 时点击 `game-animation-episode-self-attention` → 播放器切换、`data-t="0.00"`、`aria-current` 更新、焦点回到播放按钮；点击锁定 `game-animation-episode-transformer` 无效；关闭按钮调用 `onClose('self-attention')`；切换后 `Esc` 也返回当前选中 id。
  - 搜索：在 `game-animation-search` 输入 `位置`（按固定数据命中第 5/6 集 `positional-encoding`、`ffn-residual-layernorm`）→ 列表只剩匹配项（未解锁的匹配项仍 disabled 且带解锁条件）、状态文本 `找到 2 集`/空态、清除恢复；另验证 `注意力` 命中第 1/2/3/5 集（`找到 4 集`）；搜索不改变当前选中/播放器 `data-t`；搜索框聚焦时按 Space/ArrowRight/R 不控制播放器（播放器状态/场景不变）。
  - 应用篇：点击 `game-animation-app` → 出现旧 `LlmProcessAnimation`（`llm-anim-summary` 含 `月夜灯塔`）、预设按钮 `game-animation-preset-lighthouse/cat` 出现；点击 `cat` 后 `aria-pressed` 正确、播放器从头 `data-t="0.00"`；应用篇内无编辑/上传；关闭返回 `onClose('multimodal')`；切回概念集后预设按钮消失。
  - reduced：`reduced=true` 初始概念播放器静帧/无 rAF/`播放动效`；点击后 opt-in 播放；关闭按钮仍返回当前 id。
  - 既有键盘用例保留：浮层内动画 Space/←/→/R 可用（焦点在播放器时）；`Esc` 关闭。
- [ ] **Step 2: 跑测试确认失败**：`npx vitest run tests/ui/GameAnimationModal.test.tsx --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 实现 `GameAnimationModal.tsx` 与浮层 CSS**（按 spec §5.2：state `selected: EpisodeViewId`、`presetId`、`query`；头部/选择 chips/搜索/应用篇/播放器切换/焦点 effect 依赖 `[selected, presetId]`/`onClose(selected)`；`ModalDialog` 配置保持 `labelledBy="game-animation-title"`、`data-testid="game-animation-modal"`）。
- [ ] **Step 4: 跑测试 + 类型检查**：`npx vitest run tests/ui/GameAnimationModal.test.tsx --reporter=dot`、`npm run typecheck:client`；Expected: PASS。

---

### Task 17: GameScreen 自动推荐/解锁/已看集成与 App（t3 / integration-engineer）

**Files:**
- Modify: `src/ui/screens/GameScreen.tsx`
- Modify: `src/App.tsx`
- Modify: `tests/ui/gameAnimationOverlay.test.tsx`

**Interfaces:**
- Produces：`GameScreenProps.seriesUnlockedCount?: number`（默认 1，归一化 1..7）；`GameScreen` 挂载自动推荐、手动入口初始集、`closeGameAnimation(viewedId)` 写已看与 `pendingConcept` 队列；App 传 `progress={save.progress}`、`seriesUnlockedCount={unlockedEpisodeCount(save.progress)}`，`resetSave` 调 `clearAllAnimationSeen()`。
- Consumes：`nextRecommendedEpisodeId`、`unlockedEpisodeCount`、`SERIES_EPISODES`、`APP_EPISODE_ID`、`hasSeenEpisode`/`markEpisodeSeen`、`markGameAnimationSeen`、`GameAnimationModal`。
- 注意：Task 4 已把 `tests/setup.ts` 默认设为全部按集已看 + 旧键已看；本任务把 `gameAnimationOverlay.test.tsx` 的 `clearAnimationSeen()` 改为调用 `clearAllAnimationSeen()` 复现首次。

- [ ] **Step 1: 更新/新增失败测试** `tests/ui/gameAnimationOverlay.test.tsx`：
  - helper `clearAnimationSeen()` 改为 `clearAllAnimationSeen()`；导入按集键 API；`runFrame` 机制保留。
  - 首次自动：清全部键后 `renderGame({ forcedConcept: true })`（默认 `seriesUnlockedCount` 1）→ 自动打开浮层且展示概念第 1 集（`data-anim-kind="concept"`/`data-episode-id="attention"`）、不与概念卡叠加；打开期间不写任何已看键；关闭按钮 → 写 `hasSeenEpisode('attention')===true`、旧键仍为 null、概念卡出现；卸载后重新渲染 → 无浮层（ep1 已看、ep2 锁定）、直接概念卡。
  - 逐集解锁推荐：用带 `best` 星级的 `progress` 经 App 进入关卡（或 `renderGame({ seriesUnlockedCount: 2 })`）并预置 ep1 已看、ep2 未看 → 自动浮层展示 `self-attention`；关闭写 ep2 已看；`seriesUnlockedCount=2` 且两集已看 → 不自动弹。Esc 关闭同样写当前集已看并显示待展示概念卡。
  - 旧键兼容：只设旧键 `'1'`、清空 7 个按集键 → `renderGame()`（unlockedCount 1）仍自动弹 `attention`；关闭后旧键保持 `'1'`、写按集键；旧键不使任何按集键已看。
  - 已结算存档：构造已结算 `initialState` 且清全部键 → `renderGame({ initialState })` 不弹浮层、不写任何键、直接显示结算层。
  - quickMode：清全部键，`renderGame({ quickMode: true })` 不自动弹、不写键；卸载后用 `quickMode:false` 再渲染 → 自动弹 `attention`；`quickMode` 下手动打开并关闭写当前集已看；之后关闭 quickMode 不自动弹（ep1 已看、ep2 锁定）。
  - 手动入口：浮层打开/关闭、初始为推荐或第 1 集（全已看时 `attention`）、切换已解锁集/应用篇、关闭写当前展示（应用篇写旧键、概念集写按集键）、输入草稿保留、`onExit`/`onResult` 未调用、焦点归还 `open-game-animation`、可重开；无编辑/上传。
  - 键盘隔离：浮层打开时 `1`/`s`/`?` 不触发游戏动作；关闭后恢复；动画快捷键可用。
  - 非持久化模式（今日挑战）与存档不变：清全部键 + `seedSave({ progress: allUnlockedProgress({ best: ... }) })`（或默认 1 集）经 App 进入今日挑战自动弹浮层 → 关闭 → 输入草稿 → 手动打开/关闭后草稿保留、`readSave()` 未被浮层改写（已看只写 localStorage）。
  - 重置存档：种子存档 + 写全部已看键 → App 点击「重置存档」 → 旧键与 7 个按集键全部为 null；点击「进入运行时」→ 自动弹 `attention`；`readSave().progress` 回空。
  - reduced opt-in 不写回：清全部键 + 种子 `prefs.reduceMotion:true` → App 进入关卡自动浮层为静帧（`data-reduced="true"`、无 rAF）；点击 `播放动效` 后 `readSave().prefs.reduceMotion === true`。
- [ ] **Step 2: 跑测试确认失败**：`npx vitest run tests/ui/gameAnimationOverlay.test.tsx --reporter=dot`；Expected: FAIL。
- [ ] **Step 3: 实现 `GameScreen.tsx` 与 `App.tsx` 集成**（按 spec §5.3：惰性初始化 `initialAutoEpisode`；`seriesUnlockedCount` 归一；`openGameAnimation` 选推荐/回退第 1 集；`closeGameAnimation(viewedId)` 写已看 + `pendingConcept`；`useKeyboard` enabled 保持；`GameAnimationModal` 新 props；App 传 `progress`/`seriesUnlockedCount`；`resetSave` 用 `clearAllAnimationSeen()`）。
- [ ] **Step 4: 跑 UI 定向测试 + 相关回归**：`npx vitest run tests/ui/gameAnimationOverlay.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/llmAnimationScreen.test.tsx tests/ui/GameScreen.test.tsx tests/ui/appFlows.test.tsx --reporter=dot`、`npm run typecheck:client`；Expected: PASS。
- [ ] **Step 5: 自检范围**：未改受保护文件；不 commit。

---

### Task 18: 全量验证、真实浏览器 QA 与文档更新（t4 / qa-verifier；依赖 Task 8–17 全部完成）

**Files:**
- Modify: `README.md`（「多模态推理动画（游戏内）」章节更新为 LLM 基础概念短片系列 + 应用篇 + 解锁/已看/搜索 + 游戏内系列浮层；键盘与无障碍/已知限制/文档链接同步）
- Modify: `standalone/README.md`（路线 B 状态补充基础概念短片系列、应用篇保留、解锁/已看规则与本系列 spec/plan/SDD 链接；不改 standalone HTML 行为）
- Create: `.superpowers/sdd/animation-series/qa/`（截图、`qa-results.json`、`dynamic-results.json` 等）、`.superpowers/sdd/animation-series/qa-report.md`、`.superpowers/sdd/animation-series/task-qa-report.md`
- 可选 QA 脚本放 `.superpowers/sdd/animation-series/qa-tools/`（不进入产品源码）

- [ ] **Step 1: 确认前置**：7 集均为最终内容（无占位脚本字符串）；`tests/features/animationSeriesEpisodes` 7 个测试存在；UI 三任务完成；无并行任务正在改同一文件。
- [ ] **Step 2: 全量门禁**：运行 `npm run test:client -- --reporter=dot`、`npm test`、`npm run typecheck`、`npm run build`、`git diff --check`；记录实际测试数/结果与退出码；任一失败如实写报告，不掩盖。
- [ ] **Step 3: 真实浏览器 QA（Edge headless + CDP）**：启动 `npm run dev:client -- --host 127.0.0.1 --port 5173`（QA 结束停止），覆盖：
  - 系列主页（1600×1000、1024×768）：清空存档/已看后标题页「推理动画」进入；7 集目录、锁定/未看/已看、进度、默认选中 `attention` 自动播放；点击锁定无效；通关/种入 `best` 星级后逐集解锁；点击某集写已看并切播放器；搜索按固定数据验证——「注意力」命中第 1/2/3/5 集（4 集）、「位置」命中第 5/6 集（2 集）、「残差」命中第 3/6 集（2 集）、「KV Cache」命中第 7 集、「不存在」空态，检查过滤/锁定/空态/清除，聚焦搜索框按 Space/方向键不控制播放器；reduced 初始静帧 + 播放动效；概念短片 4 幕截图（每集至少 1 幕或关键画面，重点 01 注意力、03 Transformer）。
  - 应用篇：选中 `series-app-entry`，预设灯塔/橘猫、编辑文案、本地上传图片、恢复、应用、取消；截图；确认不计入 7 集进度；不写存档。
  - 游戏内自动推荐：清全部已看后从标题页「进入运行时」→ 自动浮层展示 `attention`，关闭后（待展示概念卡按需）继续；再次进入关卡不自动弹；种入 `level-1` 1 星通关且 ep1 已看、ep2 未看 → 进入关卡自动弹 `self-attention`；全部已看/无推荐不弹；恢复已结算存档不弹。
  - 浮层能力：剧集 chips 锁定禁用 + 解锁条件；切换已解锁集；应用篇 + 预设切换；搜索过滤且不重置播放/锁定；关闭按钮/Esc 标记当前集已看；焦点在播放按钮；关闭后焦点归还；动画快捷键与游戏快捷键隔离；quickMode 跳过自动不写、手写已看；重置存档清除全部已看并回到仅第 1 集解锁；今日挑战/沙盒等非持久化局内状态保持。
  - 全程统计 console error/未捕获异常/远程请求=0；SaveFile schema 未被浮层/系列页改写（已看只在独立 localStorage 键）；`git diff` 不含受保护文件。
- [ ] **Step 4: 文档更新**：`README.md`、`standalone/README.md` 按 spec §5.4/§7 AC-SER-14；新增链接到本 spec/plan/QA 证据；无未决标记（TBD/待定/占位）。
- [ ] **Step 5: 写报告**：`qa-report.md`（场景/命令/结果/截图清单/限制）与 `task-qa-report.md`（摘要、证据路径、任何失败）；不 commit。

---

### Task 19: 独立审查、修复与收口（t5 reviewer → t6 integration-engineer）

**Files:**
- Create: `.superpowers/sdd/animation-series/review.md`（仅 reviewer）
- Create/Modify: `.superpowers/sdd/animation-series/final-report.md`、`task-finalize-report.md`（t6；必要时修复代码/测试，须 TDD 并复跑门禁）

- [ ] **Step 1: 独立审查（t5）**：未参与实现的 reviewer 按 spec §7 AC 清单逐条核对：7 集内容逐字/每集一个概念/科学清晰（重点 AC-EP-01..07、AC-EP-ISO）、共享模板/播放器/reduced/键盘/焦点、解锁/已看/旧键/搜索/锁定、系列页/浮层/自动推荐/重置/quickMode、既有应用篇与自动浮层不回归、无受保护文件/新依赖/占位文案/假通过测试、文档与 QA 证据；将 findings（blocker/major/minor，含文件/行号/证据/requiredFix）与明确 PASS/NEEDS REVISION 写入 `review.md`；不改产品/测试/QA。
- [ ] **Step 2: 修复与复审（t6）**：对 blocker/major 先写失败测试再修复，复跑定向 + 全量门禁（`npm test`、`npm run typecheck`、`npm run build`、`git diff --check`）；如涉及 QA 结论更新 `qa-report.md`；必要时由 reviewer 复审。
- [ ] **Step 3: 收口报告**：写 `final-report.md`（改动清单、最终门禁命令/结果、AC 逐条通过情况（含 AC-EP-01..07 与 AC-EP-ISO）、审查 findings 处置、已知限制、文件哈希、未 commit 声明）与 `task-finalize-report.md`；确认所有报告无未决标记、工作树仅含任务范围、dev server/浏览器进程已停止；不 commit/push。

---

## 风险与回滚

- **旧测试受影响**：`tests/setup.ts` 默认已看会让新系列自动推荐默认不弹；旧 UI 测试需按 Task 15–17 更新预期，但不得删除既有行为覆盖。若某既有测试因新行为失败，先在测试中显式设置所需进度/已看状态，而不是放宽实现。
- **共享骨架与并行冲突**：Task 1 骨架只供编译；E01–E07 各自只写自己的剧集文件与测试文件；UI 任务不锁定脚本文案；出现共享接口需求变更时回到 engine 任务统一修改，避免多人同时改 `types.ts`/`episodes/index.ts`。
- **页面/浮层交互复杂**：`LlmAnimationScreen` 同时承载 7 集系列与既有编辑器，优先保持既有 `llm-animation` 组件与逻辑不动，只在外层增加系列选择/搜索与条件渲染；如布局在 1024×768 溢出，通过滚动与紧凑样式解决，不裁切控件。
- **回滚边界**：不修改旧 `src/features/llm-animation/*`、不修改存档 schema；新增模块独立，可在需要时移除系列接入并恢复旧入口/浮层逻辑（旧 `GameAnimationModal` 行为基线可从 git 工作树前状态恢复，但本次不 commit）。
