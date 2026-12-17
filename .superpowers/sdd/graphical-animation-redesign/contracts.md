# 图形化推理动画重做（机制示意图版）· 跨流契约

- 日期：2026-12-16
- 状态：定稿（t2–t10 按本文件与 `docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md` 执行）
- 规格来源：`docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`
- 上游约束：`2026-12-16-animation-series-design.md`、`2026-12-16-llm-multimodal-animation-design.md`、`2026-12-16-llm-animation-game-integration-design.md`、`2026-12-16-game-animation-auto-overlay-design.md`
- 本文件只写文档；t1 不改产品代码/测试，不 commit/push。

## 0. 已锁定的用户方向与总原则（不得在实现中改变）

1. **范围**：7 集基础概念短片 + 应用篇「多模态读图」一起重做；视觉语言为 **机制示意图**（向量、矩阵、节点连线、层堆栈、数据流、缓存网格等），不是动态文字卡。
2. **概念短片规格**：每集 **5–6 个场景、总时长 45–60 秒**；每场景 4–12 秒。画布主体随 `t` 变化；文字只做短标签、token、数字与符号；句级解释只在播放器字幕条（DOM）与隐藏摘要中。
3. **不把旧四幕文字模板带入新实现**：`hook / breakdown / contrast / takeaway`、`ConceptEpisodeScript`、`ConceptStep`、`ConceptTone`、`CONCEPT_SCENE_IDS`、`CONCEPT_SCENE_DURATIONS`、`CONCEPT_TOTAL_DURATION`、旧 `episodes/*.ts` 中的 `script` 对象与旧 `conceptRenderer.ts` 的卡片绘制全部移除；新文件只允许出现机制分镜模型。不得保留“旧数据仍可渲染”的桥接渲染路径。
4. **播放器语义不回归**：分幕、字幕、播放/暂停、速度循环、重播、上一幕/下一幕、键盘（Space/←/→/R）、ARIA/aria-live/焦点、reduced 显式 opt-in、确定性 Canvas、`data-*` 钩子与现有一致；仅场景数从 4 改为 5–6、场景 id 改为各集机制场景 id。
5. **应用篇**：保留 `PRESETS`（月夜灯塔 / 橘猫窗台）、编辑提问/回答、本地上传、校验、编译后 token/步数/KV 数据变化、7 幕顺序与语义、`LlmProcessAnimation` 控制接口与 `scenario/tokenize/图片加载` 数据管线；只重做 Canvas 画面与文字落位。**默认按规格 §7 保持动态时长**（不压到 45–60 秒；见 §7.4；如需压缩须先由 Captain 取得用户决定）。
6. **无新依赖、不联网、无随机/墙钟**：动画系列模块（`src/features/animation-series/**`）与新增应用渲染层禁止 `Math.random`、`Date.now`、`new Date(`、`performance.now`、`fetch`、`XMLHttpRequest`、`localStorage`/`sessionStorage`、`setTimeout`/`setInterval`；渲染只用 Canvas 2D 与内置调色板/字体栈。仅 `conceptController.ts` 与 `ConceptEpisodePlayer.tsx` 可使用 `requestAnimationFrame`（既有播放语义）。
7. **受保护文件（任何 t2–t10 不得改）**：
   - `docs/superpowers/specs/2026-12-16-graphical-animation-redesign-design.md`（设计规格本身）与所有既有 spec/plan；`docs/superpowers/specs/2026-12-16-animation-series-design.md` 等旧文档。
   - `server/`、`shared/`、`tests/server/`、`.env*`、`package.json`、`package-lock.json`、`index.html`、`vite.config.ts`、`vitest.config.ts`、`vitest.server.config.ts`、`tsconfig*.json`。
   - `standalone/llm-process-animation.html`、`posters/`、`scripts/dev.mjs`、既有 `.superpowers/sdd/*` 其它任务目录。
   - 应用篇数据管线/控制接口：`src/features/llm-animation/{types.ts,scenario.ts,tokenize.ts,presets.ts,lighthouseAuthored.ts,controller.ts,LlmProcessAnimation.tsx}`（t6 不改；如发现接口不足先回报 Captain）。
   - 游戏其它系统：`src/App.tsx`、`src/engine/**`、`src/levels/**`、`src/storage/**`、`src/ui/screens/GameScreen.tsx`、`src/styles/tokens.css` 等（t7 只改 UI 动画页/浮层与总览页所需文件）。
   - 工作树已有未提交改动（`standalone/README.md` 的现有增量、`standalone/all-animations.*`、`scripts/build-all-animations.mjs`、`posters/`）属于既有工作，不得回退/删除；t7 只更新总览源码并重新生成 `standalone/all-animations.html`，t8 在现有 `standalone/README.md` 内容上增量更新。
8. **工作方式**：不 commit、不 push；各任务只写自己归属文件；跨流接口不足先消息 Captain/architect，不顺手改别人文件。报告写入 `.superpowers/sdd/graphical-animation-redesign/`；`.agent-teams/` 只读。

## 1. 文件归属矩阵（并行边界）与并行顺序

### 1.1 归属矩阵

| 任务 | 负责人 | 独占写入范围（新建/修改） | 报告（`.superpowers/sdd/graphical-animation-redesign/`） |
|---|---|---|---|
| t1 | architect | `docs/superpowers/plans/2026-12-16-graphical-animation-redesign.md`、本契约、`task-spec-report.md` | `task-spec-report.md` |
| t2 | graphics-engineer | `src/features/animation-series/types.ts`、`timeline.ts`、`conceptController.ts`、`conceptRenderer.ts`（薄转发）、`ConceptEpisodePlayer.tsx`；新建 `src/features/animation-series/mechanism/{theme.ts,kit.ts,chrome.ts,renderer.ts}`；新建 7 个骨架 `src/features/animation-series/mechanism/episodes/<id>.ts`；把旧 `src/features/animation-series/episodes/<id>.ts` 改为一行转发 shim；`src/features/animation-series/episodes/index.ts`（切换注册表指向 `mechanism/episodes/*`）；共享测试 `tests/features/animationSeriesData.test.ts`、`tests/features/animationSeriesSearch.test.ts`（仅夹具/表述迁移，搜索语义不变）、`tests/features/conceptController.test.ts`、`tests/features/mechanismKit.test.ts`（新建）、`tests/features/mechanismRenderer.test.ts`（新建，替代旧 `conceptRenderer.test.ts`；旧文件可删除/改名）、`tests/ui/conceptEpisodePlayer.test.tsx`；测试基建 `tests/helpers/canvasMock.ts`（增量扩展）、`tests/helpers/mechanismProbe.ts`（新建） | `task-kit-report.md` |
| t3 | episode-author-a | `src/features/animation-series/mechanism/episodes/{attention,self-attention,positional-encoding}.ts`（替换骨架为最终实现）；`tests/features/animationSeriesEpisodes/{attention,self-attention,positional-encoding}.test.ts`（重写为机制断言） | `task-episodes-a-report.md` |
| t4 | episode-author-b | `src/features/animation-series/mechanism/episodes/{transformer,ffn-residual-layernorm}.ts`；`tests/features/animationSeriesEpisodes/{transformer,ffn-residual-layernorm}.test.ts` | `task-episodes-b-report.md` |
| t5 | episode-author-c | `src/features/animation-series/mechanism/episodes/{tokens-embeddings,kv-cache-generation}.ts`；`tests/features/animationSeriesEpisodes/{tokens-embeddings,kv-cache-generation}.test.ts` | `task-episodes-c-report.md` |
| t6 | app-engineer | 新建 `src/features/llm-animation/appGraphRenderer.ts`（严格 TS，复用 `mechanism/kit.ts`）；重写 `src/features/llm-animation/renderer.ts` 为严格 TS 兼容转发层（保留对外导出签名）；可选新建 `src/features/llm-animation/lighthouseArt.ts`；测试 `tests/features/llmAnimationRenderer.test.ts`（重写为新图形断言）与新增 `tests/features/llmAnimationAppGraphics.test.ts`（数据驱动/文本规则/静态扫描）。**不改**应用篇数据管线/控制器/组件文件 | `task-app-report.md` |
| t7 | graphics-engineer | `src/features/animation-series/episodes/index.ts`（最终集成/如需调整）；`src/ui/screens/LlmAnimationScreen.tsx`；`src/ui/components/GameAnimationModal.tsx`（仅当需要）；`src/styles/llm-animation.css`（仅 5–6 分幕所需最小样式）；`standalone/all-animations.src/main.tsx`（及 `gallery.css` 如需）；重新生成 `standalone/all-animations.html`；测试 `tests/ui/llmAnimationScreen.test.tsx`、`tests/ui/GameAnimationModal.test.tsx`、`tests/ui/gameAnimationOverlay.test.tsx`（仅场景 id/时长/文案夹具迁移）、新增 `tests/features/animationSeriesIntegration.test.ts`。不改各集内部绘制、共享框架、应用渲染器、数据管线 | `task-integration-report.md` |
| t8 | qa-verifier | `README.md`、`standalone/README.md`；`.superpowers/sdd/graphical-animation-redesign/qa/**`、`qa-tools/**`、`qa-report.md`、`task-qa-report.md`。不改产品/测试/其它文档 | `qa-report.md`、`task-qa-report.md` |
| t9 | reviewer | 仅 `.superpowers/sdd/graphical-animation-redesign/review.md` | `review.md` |
| t10 | app-engineer | 按 `review.md` finding 所需的产品/测试文件（范围以 finding 为准），以及 `final-report.md`、`task-finalize-report.md`；不改受保护文件 | `final-report.md`、`task-finalize-report.md` |

说明：

- **旧 `episodes/<id>.ts` 与骨架交接**：t2 必须先删除旧四幕脚本内容，将其改为 `export { default } from '../mechanism/episodes/<id>';` 兼容 shim（保留旧 import 路径可用）；同时在 `mechanism/episodes/<id>.ts` 创建**主题正确的骨架**（元数据 + 契约 §5 的 scenes 元数据 + 占位 captions/summary + 极简占位 drawScene）。骨架只用于并行期间编译/结构测试，t3/t4/t5 必须**整文件替换**为本集最终机制实现并移除所有占位文案（`占位`、`待绘制` 等）。t2 不得在骨架里实现各集最终画面。
- t2 完成后，`episodes/index.ts` 已指向新的 `mechanism/episodes/*`；t7 只在最终集成需要时调整（t2 已完成，无并发冲突），并在 `animationSeriesIntegration.test.ts` 中断言全部 7 集无占位标记、场景表与契约一致。
- 若后续任务发现共享接口不足：先消息 Captain/architect；不得私自修改他人独占文件。t2 完成后共享框架若有修订，由 t7 或 t10 按 finding 范围处理并记录在报告。

### 1.2 并行顺序

1. t1（本契约 + plan）完成。
2. **t2 先行**（共享类型/时间线/控制器/播放器/kit/chrome/renderer/骨架/共享测试/测试基建）。
3. t2 完成后，**t3、t4、t5、t6 四路并行**（t6 只依赖 t2 的 `mechanism/kit.ts`/`theme.ts`，可与剧集作者同时开工）。
4. t3–t6 全部完成后，t7 集成（UI/总览页/注册表最终核对/旧测试迁移/总览 HTML 重建）。
5. t7 完成后 t8 全量门禁 + 真实浏览器 QA + README；t8 完成后 t9 独立审查；t9 完成后 t10 修复与收口。

## 2. 新机制分镜数据模型（`src/features/animation-series/types.ts`，t2）

```ts
import type { AnimationSpeed, Caption } from '../llm-animation/types';

export const SERIES_EPISODE_IDS = [
  'attention',
  'self-attention',
  'transformer',
  'tokens-embeddings',
  'positional-encoding',
  'ffn-residual-layernorm',
  'kv-cache-generation',
] as const;
export type SeriesEpisodeId = (typeof SERIES_EPISODE_IDS)[number];
export const APP_EPISODE_ID = 'multimodal' as const;
export type EpisodeViewId = SeriesEpisodeId | typeof APP_EPISODE_ID;
export type SeriesEpisodeOrder = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** 机制分镜结构约束（共享校验与测试使用）。 */
export const MECHANISM_SCENE_COUNT_MIN = 5;
export const MECHANISM_SCENE_COUNT_MAX = 6;
export const MECHANISM_TOTAL_DURATION_MIN = 45;
export const MECHANISM_TOTAL_DURATION_MAX = 60;
export const MECHANISM_SCENE_DURATION_MIN = 4;
export const MECHANISM_SCENE_DURATION_MAX = 12;

/** 每集脚本中声明的单镜（不含 number，number 由时间线派生）。 */
export interface MechanismScene {
  /** 本集内唯一、稳定的场景 id（见 §5 每集场景表）。 */
  id: string;
  /** 字幕条/DOM 场景标题（可较长；不直接画到画布）。 */
  title: string;
  /** 分幕 tab 短标签（2–4 字，见 §5 表）。 */
  short: string;
  /** 秒；4–12。 */
  duration: number;
  /** 屏幕阅读隐藏摘要（完整句子；不画到画布）。 */
  summary: string;
  /** 字幕条解释句；必须连续覆盖 [0, duration]，区间左闭右开。 */
  captions: Caption[];
  /** 视觉场景类型（本集绘制函数按它分派；见 §5，每集内唯一）。 */
  visual: string;
}

/** 时间线中的场景：MechanismScene + 1 起始序号。 */
export interface ConceptSceneData extends MechanismScene {
  number: number; // 1..N（N = 5 或 6）
}

/** 兼容旧回调/控制器签名：场景 id 为开放字符串（由时间线校验）。 */
export type ConceptSceneId = string;

export interface MechanismSceneDrawArgs {
  scene: ConceptSceneData;
  sceneIndex: number; // 0..N-1
  sceneCount: number; // 5 或 6
  /** 幕内秒，已钳制到 [0, scene.duration]。 */
  t: number;
  duration: number;
  reduced: boolean;
}

export type MechanismDrawScene = (
  ctx: CanvasRenderingContext2D,
  args: MechanismSceneDrawArgs,
) => void;

export interface SeriesEpisode {
  order: SeriesEpisodeOrder;
  id: SeriesEpisodeId;
  title: string;
  short: string;
  conceptTag: string;
  tagline: string;
  keywords: readonly string[];
  /** 本集总时长（秒），必须等于 scenes 的 duration 之和，且 45–60。 */
  duration: number;
  /** 5–6 个机制分镜（按播放顺序）。 */
  scenes: readonly MechanismScene[];
  /** 本集专属绘制函数：只画主体机制图，不画 chrome/背景/进度条。 */
  drawScene: MechanismDrawScene;
}

/** 规格 §8 的命名别名。 */
export type MechanismEpisode = SeriesEpisode;

export interface ConceptTimeline {
  episodeId: SeriesEpisodeId;
  order: SeriesEpisodeOrder;
  title: string;
  short: string;
  conceptTag: string;
  totalDuration: number; // = sum(scenes.duration) = episode.duration
  scenes: ConceptSceneData[]; // 长度 5–6，number = 1..N
}

export type { AnimationSpeed };
```

移除的旧符号（新代码不得再引用/定义）：`CONCEPT_SCENE_IDS`、旧 `ConceptSceneId` 字面量联合、`CONCEPT_SCENE_DURATIONS`、`CONCEPT_TOTAL_DURATION`、`ConceptTone`、`ConceptStep`、`ConceptEpisodeScript`、`SeriesEpisode.script`、`SeriesEpisode.duration: 30`。

### 2.1 时间线与校验（`timeline.ts`，t2）

```ts
export function buildConceptTimeline(episode: SeriesEpisode): ConceptTimeline;
export function validateMechanismEpisode(episode: SeriesEpisode): string[];
```

- `buildConceptTimeline` 纯函数、确定性、不读随机/墙钟/网络/存储；不修改 `episode`：
  - `scenes = episode.scenes.map((scene, index) => ({ ...scene, number: index + 1, captions: scene.captions.map((c) => ({ ...c })) }))`；
  - `totalDuration = sum(episode.scenes.map(s => s.duration))`；
  - 返回 `episodeId/order/title/short/conceptTag/totalDuration/scenes`。
- `validateMechanismEpisode(episode)` 返回中文错误列表（空数组 = 通过），至少校验：
  - 元数据字段非空（`title/short/conceptTag/tagline/keywords` 非空）；`duration` 有限且 45–60；
  - 场景数 5–6；`scenes.length` 个场景；`number` 派生为 1..N；
  - 每景 `id` 非空且集内唯一、`visual` 非空且集内唯一、`title`/`short` 非空、`summary` 非空；`duration` 为有限数且 4–12；
  - `captions` 非空；首条 `from === 0`；相邻 `prev.to === next.from`；末条 `to === scene.duration`；每条 `to > from` 且 `text.trim()` 非空；
  - totalDuration 与 `episode.duration` 相等；
  - 场景 id / visual 不得是旧四幕模板值（`hook`、`breakdown`、`contrast`、`takeaway`）；
  - `typeof episode.drawScene === 'function'`。
- `conceptCaptionAt(scene, t)` 语义保持不变：`t >= duration` 取最后一条；否则取包含 `t` 的 `[from, to)`；空缺回退最后一条；仅 `captions` 为空返回 `''`。

## 3. 渲染框架、播放器、时间线/控制器适配（t2）

### 3.1 `mechanism/renderer.ts`

```ts
export interface MechanismRenderFrameOptions {
  sceneId: string;
  sceneIndex: number;
  t: number; // 幕内秒
  reduced: boolean;
  showPauseHint?: boolean;
}

export interface MechanismRenderer {
  /** 在已设置为 1600×900 逻辑坐标变换的 ctx 上绘制一帧。 */
  drawFrame(ctx: CanvasRenderingContext2D, options: MechanismRenderFrameOptions): void;
}

export function createMechanismRenderer(
  episode: SeriesEpisode,
  timeline?: ConceptTimeline,
): MechanismRenderer;
```

- 每帧固定流程（状态自清理，播放器每帧已 `setTransform(cw/1600, 0, 0, ch/900, 0, 0)`）：
  1. `ctx.save()`；重置 `globalAlpha=1`、`globalCompositeOperation='source-over'`、`shadowBlur=0`、`shadowColor='transparent'`、`setLineDash([])`；`clearRect(0,0,1600,900)`；`fillStyle=COLORS.void` 并填满全画布。
  2. 绘制背景与 chrome（`mechanism/chrome.ts`）：暗色网格、径向柔光、非 reduced 的确定性扫描线；顶部左侧 `LLM 基础概念 · ${pad2(order)} / 07` 与 `episode.conceptTag`；右上 `${pad2(scene.number)} / ${pad2(sceneCount)} · ${scene.short}`；底部分段进度条（按全局 `totalDuration`，含场景分隔）与 `教学示意 · 非真实模型参数 · 每个短片只讲一个概念`。
  3. 解析场景：优先 `options.sceneId` 匹配，否则按 `options.sceneIndex` 钳制；`t` 钳制到 `[0, scene.duration]`（非法按 0）。
  4. 裁剪到舞台安全区 `STAGE = { x: 80, y: 144, w: 1440, h: 648 }`（即 `x∈[80,1520], y∈[144,792]`），设置内容绘制默认值后调用 `episode.drawScene(ctx, { scene, sceneIndex, sceneCount, t, duration: scene.duration, reduced })`；`drawScene` 只负责主体机制图。
  5. `showPauseHint` 为真时绘制 `已暂停 · 按空格或点播放继续`（样式/位置沿用旧版：`y≈736` 胶囊）；其余情况不绘制。
  6. `ctx.restore()`。
- `conceptRenderer.ts` 改为薄转发（旧四幕绘制代码全部删除）：

```ts
export { createMechanismRenderer as createConceptRenderer } from './mechanism/renderer';
export type {
  MechanismRenderFrameOptions as ConceptRenderFrameOptions,
  MechanismRenderer as ConceptRenderer,
} from './mechanism/renderer';
```

### 3.2 `mechanism/chrome.ts` 布局与固定文案

- 画布逻辑坐标 1600×900；安全区与铬区：
  - 顶部信息带：`y 0–126`（分隔线 y=126）；
  - 机制舞台：`x 80–1520, y 144–792`（1440×648）；渲染器对 `drawScene` 做此矩形 `clip`；
  - 底部进度条：`y=812, h=8`，宽 `1440`；进度按全局 `totalDuration`，场景交界处画分隔；播放位置填充琥珀色；
  - 底部声明：居中 `y=858`，文本 `教学示意 · 非真实模型参数 · 每个短片只讲一个概念`。
- 背景：深空底 + 80px 网格 + 径向柔光；扫描线仅 `reduced === false` 时绘制，且是 `t` 的确定性函数。
- 画布 chrome 固定文本（测试允许清单，非剧集内容）：上述页眉/概念标签/右上场景指示/底部声明/暂停提示。chrome 文本同样需安全区适配（可缩字号；固定 7 集不得触发截断或 `…`）。

### 3.3 `conceptController.ts`（t2）

对外签名/语义与现有一致，仅把场景 id 类型改为 `string`、场景数改为任意（5–6）：

```ts
export interface ConceptControllerOptions {
  timeline: ConceptTimeline;
  initial: ConceptInitialState; // { sceneIndex, t, playing, speed, reduced }
  onRender: () => void;
  onSceneChange?: (sceneId: string) => void;
  onReducedChange?: (reduced: boolean) => void;
  onEnd?: () => void;
}
export interface ConceptAnimationState {
  sceneId: string;
  sceneIndex: number;
  sceneNumber: number;
  sceneTitle: string;
  t: number;
  duration: number;
  playing: boolean;
  speed: AnimationSpeed;
  reduced: boolean;
  sceneCount: number;
  totalDuration: number;
}
export interface ConceptController {
  getState(): ConceptAnimationState;
  getScene(): ConceptSceneData;
  getCaption(): string;
  play(): ConceptAnimationState;
  pause(): ConceptAnimationState;
  toggle(): ConceptAnimationState;
  replay(): ConceptAnimationState;
  next(): ConceptAnimationState;
  prev(): ConceptAnimationState;
  selectScene(scene: string | number): ConceptAnimationState;
  goTo(scene: string | number, t?: number): ConceptAnimationState;
  setSpeed(speed: AnimationSpeed): ConceptAnimationState;
  setReduced(reduced: boolean): ConceptAnimationState;
  optIn(): ConceptAnimationState;
  destroy(): void;
}
```

保留既有全部行为：初始 `playing && !reduced` 立即启动唯一 rAF；首帧只建立时间基准，`dt=min(dt,0.1)×speed`；跨幕重置 `t=0` 并 `onSceneChange`；末幕终点停表/`playing=false`/`t=duration`/只触发一次 `onEnd`；`play()` 末幕终点从头、非末幕终点进下一幕；`navTo` 暂停落 `t=0`、reduced 落目标幕 `duration`；reduced 下 `play()/toggle()` no-op，仅 `optIn()` 退出并从当前位置播放；`setReduced(true)` 停表暂停，`setReduced(false)` 不自动播放；非法 `speed`/`scene`/`t` 抛 `RangeError`；`destroy()` 停表且不再回调；不写全局/URL/存储。

### 3.4 `ConceptEpisodePlayer.tsx`（t2）

```ts
export interface ConceptEpisodePlayerProps {
  episode: SeriesEpisode;
  autoplay?: boolean;
  speed?: AnimationSpeed;
  reduced?: boolean;
  headingLevel?: 2 | 3;
  className?: string;
  onSceneChange?: (sceneId: string) => void;
  onReducedChange?: (reduced: boolean) => void;
  onEnd?: () => void;
}
export function ConceptEpisodePlayer(props: ConceptEpisodePlayerProps): JSX.Element;
```

- 内部：`timeline = useMemo(() => buildConceptTimeline(episode), [episode])`；渲染器改用 `createMechanismRenderer(episode, timeline)`。
- DOM/ARIA/交互与现有一致，必要变化：
  - 分幕 tab 由 `timeline.scenes.map` 渲染（5–6 个），`data-scene={scene.id}`、`aria-label="跳到第 i 幕：scene.title"`、内容 `编号 + scene.short`；当前项 `aria-current="step"`。
  - 场景计数 `NN / 0M`（`M = timeline.scenes.length`，补零为两位，5→`05`、6→`06`）；场景标题 `NN · title`；canvas `aria-label="第 N 幕 title 示意画面"`；fallback 文本沿用 `第 N 幕 title：summary`。
  - 根节点属性：`data-testid="llm-anim"`、`data-anim-kind="concept"`、`data-episode-id`、`data-scene-id`、`data-scene-index`（1..N）、`data-t`、`data-playing`、`data-speed`、`data-reduced`、`data-pause-hint`；`tabIndex={-1}`。
  - 控制条、速度循环、时间读数、reduced 提示、隐藏摘要、键盘隔离、rAF 生命周期、父组件重渲染保护 aria-live 全部保持。
  - 不在画布/组件内渲染任何旧四幕文案或旧 scene id。

### 3.5 画布文字规则（AC-GFX-03，所有机制页面/应用页共用）

- **只画短标签**：单次 `fillText` 绘制一条文本；画布内容文本（chrome 允许清单之外）扣除首尾空白后 UTF-16 长度 ≤ 20 个 code point（按 `Array.from(text).length` 计）；**不得**包含 `。`、`！`、`？`、`；` 或换行 `\n`；**不得**出现截断省略号 `…`（固定 7 集 + 应用固定预设/自定义数据不得触发截断；超长标签应缩小字号或拆成多个短标签）。
- **字号**：内容文本 ≥ 16 逻辑像素（token/chip/matrix 单元格等均按此下限）；chrome 沿用页眉 24/22、底部声明 20、暂停提示 24 等既有口径。
- **安全区**：内容文本锚点/整体宽度必须在 `x∈[80,1520], y∈[144,792]`（chrome 允许清单按原布局在页眉/页脚/暂停提示位置）。`drawLabel` 在可用宽度不足时先在 `[minSize=16, size]` 内缩字号，最小字号仍超宽才截断加 `…`；实际剧集/应用帧的测试必须断言没有 `…`。
- **句级解释不进画布**：`scene.summary`、`scene.captions[*].text` 不得作为文本绘制到画布（测试断言 canvas text 不等于任何 caption/summary，且不包含完整句子）；长句只在 DOM 字幕条（`aria-live="polite"`）与隐藏摘要（`.llm-anim__sr-only`）中。
- **reduced**：`reduced=true` 时初始为当前幕 `t=duration` 静帧、无 rAF；终态必须完整呈现该幕全部机制图形与必读短标签；`reduced` 不改变终态内容（只可关闭装饰循环/扫描线）。同一输入重复绘制必须逐输出完全确定（文本、位置、非文本绘制操作一致）。

## 4. 机制图形原语 API（`mechanism/theme.ts` + `mechanism/kit.ts`，t2）

约定：

- 文件：`src/features/animation-series/mechanism/theme.ts`（调色板/布局/缓动/`drawLabel`）与 `mechanism/kit.ts`（原语 + 几何辅助，`export * from './theme'`）。各集模块与 t6 只从 `mechanism/kit`（或相对路径的 `kit`）导入。
- 所有坐标/尺寸为 1600×900 逻辑坐标；`x,y` 默认表示矩形/图形左上角，仅 `block`、`tokenChip`、`vectorBar` 支持 `anchor: 'center'`（此时 `(x,y)` 为几何中心）。`matrixGrid` / `cacheGrid` 的 `x,y` 是**单元格网格左上角**（行/列标签画在网格外侧，作者预留空间）。
- 所有绘制函数是纯函数：只依赖入参；不得读取随机/墙钟/网络/存储；`ctx` 只用 Canvas 2D 基础 API；必须 `save()/restore()` 成对并清理自身状态；空输入不抛错；可选时间参数由作者从 `t` 计算后传入。
- `alpha` 与当前 `globalAlpha` 相乘；`dim`（0..1）表示淡化程度，系数 `1 - 0.65 * dim`。
- 文本都经 `drawLabel`（同一安全区/缩字号/最小字号 16 逻辑）；实际帧不得出现 `…`。
- `weight`（0..1）映射线宽 `1.5 + 8.5 * clamp01(weight)`；显式 `lineWidth` 覆盖。
- `bow` 约定：`arcControlPoint(from, to, bow)` 取中点；水平向连线（`|dx| >= |dy|`）加 `(0, bow)`（负值向上拱），垂直向连线加 `(bow, 0)`（正值向右拱）。`arc` 默认 `bow=-60`，`residualLane` 默认 `bow=80`。

```ts
// ---- mechanism/theme.ts ----
export const CANVAS_W = 1600;
export const CANVAS_H = 900;
export const STAGE = { x: 80, y: 144, w: 1440, h: 648, right: 1520, bottom: 792 } as const;
export const CANVAS_TEXT_MAX_CODEPOINTS = 20;
export const FONT_STACK =
  '"Cascadia Mono", "JetBrains Mono", "IBM Plex Mono", Consolas, ui-monospace, SFMono-Regular, Menlo, "Noto Sans Mono CJK SC", "Microsoft YaHei", monospace';
export const COLORS = {
  void: '#060910',
  bg: '#0a0f1c',
  panel: '#0e1526',
  panel2: '#121b30',
  grid: '#16213a',
  line: '#1e2c4a',
  lineSoft: '#16223a',
  text: '#d7e3f4',
  textDim: '#8598b8',
  textFaint: '#56657f',
  context: '#a98bfa', // 紫：文本/上下文
  attention: '#f5a43c', // 琥珀：注意力/当前操作
  output: '#46d6e4', // 青：输出
  image: '#7ce38b', // 绿：图像
  trust: '#63d6a4', // 值/稳定（V、残差等）
  risk: '#ff5c57',
} as const;
export type Tone = 'neutral' | 'text' | 'attention' | 'output' | 'value' | 'image' | 'risk';
export function toneColor(tone: Tone): string;
export function withAlpha(hex: string, alpha: number): string;
export function mixHex(from: string, to: string, t: number): string;
export function clamp(value: number, min: number, max: number): number;
export function clamp01(value: number): number;
export function lerp(a: number, b: number, t: number): number;
export function easeOutCubic(p: number): number;
export function easeInOutCubic(p: number): number;
/** 自 start 起 duration 秒内 0→1（easeOutCubic，钳制）。 */
export function fadeIn(t: number, start: number, duration: number): number;
/** 线性进度 clamp((t-start)/duration, 0, 1)。 */
export function progress01(t: number, start: number, duration: number): number;
/** [start, end] 内为 1、两端各 fade 秒过渡的窗口包络（默认 fade=0.25）。 */
export function windowEnvelope(t: number, start: number, end: number, fade?: number): number;
/** 确定性周期脉冲 0..1（0.5 - 0.5*cos(2π(t/period)+phase)）；reduced 终态不依赖它。 */
export function pulse01(t: number, period: number, phase?: number): number;

export interface LabelOptions {
  size?: number; // 默认 20
  weight?: number; // 默认 600
  tone?: Tone; // 默认 'text'
  color?: string; // 覆盖 tone
  align?: 'left' | 'center' | 'right'; // 默认 'left'
  baseline?: 'top' | 'middle' | 'alphabetic' | 'bottom'; // 默认 'middle'
  alpha?: number;
  maxWidth?: number; // 可用宽度上限；缺省按 align + 安全区计算
  minSize?: number; // 默认 16
}
export interface LabelRect {
  x: number; // 文本实际左边界
  y: number; // 文本锚点 y
  w: number;
  h: number; // 约等于 size
  size: number;
  text: string;
}
export function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options?: LabelOptions,
): LabelRect;

// ---- mechanism/kit.ts（export * from './theme'）----
export interface Point { x: number; y: number; }
export interface Rect { x: number; y: number; w: number; h: number; }
export function pointOnPolyline(path: readonly Point[], p: number): Point;
export function arcControlPoint(from: Point, to: Point, bow?: number): Point;
export function arcPointAt(from: Point, to: Point, control: Point, p: number): Point;

export interface PanelOptions {
  x: number; y: number; w: number; h: number;
  fill?: string; stroke?: string; lineWidth?: number; radius?: number;
  tone?: Tone; alpha?: number; glow?: number; dashed?: boolean;
}
/** 圆角面板（不画文字）；返回绘制矩形。 */
export function panel(ctx: CanvasRenderingContext2D, options: PanelOptions): Rect;

export interface BlockOptions {
  x: number; y: number; w: number; h: number;
  label?: string; sublabel?: string;
  tone?: Tone; // 默认 'text'
  active?: number; // 0..1 琥珀高亮（注意力/当前层）
  alpha?: number; radius?: number;
  labelSize?: number; sublabelSize?: number;
  anchor?: 'left' | 'center'; // 默认 'left'
  fill?: string; stroke?: string;
}
/** 带短标签的圆角积木块（Transformer Block / FFN / Add & Norm / Linear / softmax 节点等）。 */
export function block(ctx: CanvasRenderingContext2D, options: BlockOptions): Rect;

export interface TokenChipOptions {
  x: number; y: number;
  label: string; // token 文本（短）
  sub?: string; // 小号编号/注记（如 T01）
  w?: number; h?: number; // 默认 96×56
  tone?: Tone; // 默认 'text'
  active?: number; // 0..1 高亮
  dim?: number; // 0..1 淡化
  alpha?: number;
  anchor?: 'left' | 'center'; // 默认 'left'
  radius?: number; labelSize?: number; subSize?: number;
  fill?: string; stroke?: string; textColor?: string;
}
export function tokenChip(ctx: CanvasRenderingContext2D, options: TokenChipOptions): Rect;

export interface VectorBarOptions {
  x: number; y: number;
  values: readonly number[]; // 0..1 归一化强度
  cellW?: number; cellH?: number; gap?: number; // 默认 16 / 40 / 3
  tone?: Tone; // 默认 'text'
  reveal?: number; // 0..1 左→右显现（默认 1）
  highlightIndex?: number | null;
  highlightAlpha?: number; // 默认 1
  alpha?: number; dim?: number; radius?: number;
  anchor?: 'left' | 'center'; // 默认 'left'
}
export function vectorBar(ctx: CanvasRenderingContext2D, options: VectorBarOptions): Rect;

export interface VectorRow {
  values: readonly number[];
  tone?: Tone;
  label?: string;
  reveal?: number;
}
export interface VectorStackOptions {
  x: number; y: number;
  rows: readonly VectorRow[];
  cellW?: number; cellH?: number; gap?: number; rowGap?: number;
  reveal?: number; // 0..1 对未指定 reveal 的行生效
  highlightRow?: number | null;
  highlightCell?: number | null; // 纵向高亮同一列（如“同一个坐标”）
  highlightAlpha?: number;
  alpha?: number;
  labels?: boolean; // 默认 true（有 label 时画在行左侧）
  labelTone?: Tone; labelSize?: number; labelGap?: number;
}
export function vectorStack(ctx: CanvasRenderingContext2D, options: VectorStackOptions): Rect[];

export interface MatrixGridOptions {
  x: number; y: number; // 单元格网格左上角
  values: readonly (readonly number[])[]; // 0..1；允许行长度不齐（缺省按 0）
  cellW?: number; cellH?: number; gap?: number; // 默认 52 / 44 / 6
  tone?: Tone; // 默认 'attention'
  lowColor?: string; highColor?: string;
  rowReveal?: number; // 0..1 行渐显
  colReveal?: number; // 0..1 列渐显
  rowLabels?: readonly string[] | null;
  colLabels?: readonly string[] | null;
  cellLabels?: readonly (readonly string[])[] | null;
  labelTone?: Tone; labelSize?: number;
  showRowLabels?: boolean; // 默认 true（提供 rowLabels 时）
  showColLabels?: boolean; // 默认 true（提供 colLabels 时）
  highlightRow?: number | null;
  highlightCol?: number | null;
  focusCell?: { row: number; col: number; strength?: number } | null;
  alpha?: number; cellRadius?: number;
}
export interface MatrixGridLayout {
  x: number; y: number; cellW: number; cellH: number; gap: number; rows: number; cols: number;
  cellRect(row: number, col: number): Rect;
}
/** 分数/注意力/嵌入表热力矩阵；返回几何查询器（用于外部连线/弧线锚点）。 */
export function matrixGrid(ctx: CanvasRenderingContext2D, options: MatrixGridOptions): MatrixGridLayout;

export interface HistogramMarker {
  value: number; // 0..1（绘图区横向归一化位置）
  label?: string; // 短符号，如 μ、0、1、σ
  tone?: Tone;
}
export interface HistogramOptions {
  x: number; y: number; w: number; h: number;
  bars: readonly number[]; // 0..1 高度
  tone?: Tone; // 默认 'text'
  reveal?: number; // 0..1 自左向右生长
  alpha?: number; barGap?: number;
  highlightRange?: { from: number; to: number } | null; // 0..1 标准范围色带
  markers?: readonly HistogramMarker[]; // 均值/方差/边界指针（垂直虚线+短标签）
}
export function histogram(ctx: CanvasRenderingContext2D, options: HistogramOptions): Rect;

export interface LayerStackOptions {
  x: number; y: number; w: number; h: number; // 层带包围盒（不含外侧标签）
  layers: number;
  gap?: number; // 默认 10
  labels?: readonly string[] | null; // 下标 0 = 最底层（靠近输入）；缺省 L1..Ln
  sublabel?: string; // 每个层带内的小标签（如 Block）
  tone?: Tone; // 默认 'text'
  activeLayer?: number | null; // 下标 0 = 最底层
  activeStrength?: number; // 0..1
  reveal?: number; // 0..1 自底向上显现（默认 1）
  alpha?: number; radius?: number;
  labelSize?: number; labelTone?: Tone;
  labelSide?: 'left' | 'right' | 'inside'; // 默认 'left'（画在 x 左侧外）
  labelWidth?: number; // 外侧标签预留宽度（默认 64；不在包围盒内）
}
export interface LayerStackLayout {
  rect: Rect;
  blocks: Rect[]; // 下标 0 = 最底层
}
export function layerStack(ctx: CanvasRenderingContext2D, options: LayerStackOptions): LayerStackLayout;

export interface ResidualLaneOptions {
  from: Point; to: Point;
  control?: Point; // 缺省由 bow 生成
  bow?: number; // 默认 80
  tone?: Tone; // 默认 'value'
  color?: string;
  weight?: number; // 线宽 px，默认 2.5
  progress?: number; // 0..1 曲线绘制进度（默认 1）
  alpha?: number; dashed?: boolean;
  arrow?: boolean; // 默认 true
  glow?: number;
  plus?: boolean; // 为 true 时在 to 处画 ⊕ 节点，曲线在节点边缘结束
  plusLabel?: string; // 默认 '⊕'
  plusTone?: Tone; // 默认 'value'
  plusRadius?: number; // 默认 22
}
export interface CurveGeometry { start: Point; control: Point; end: Point; }
export function residualLane(ctx: CanvasRenderingContext2D, options: ResidualLaneOptions): CurveGeometry;

export interface CacheGridOptions {
  x: number; y: number; // 单元格网格左上角
  rows: number; // 层
  cols: number; // token 列
  cellW?: number; cellH?: number; gapX?: number; gapY?: number; // 默认 11 / 26 / 2 / 6
  fill?: number; // 0..1：按 fillOrder 顺序连续填充的总进度（1=全满）
  fillOrder?: 'column' | 'row'; // 默认 'column'
  colTones?: readonly Tone[] | null; // 按列着色，不足回退 defaultTone
  defaultTone?: Tone; // 默认 'text'
  newCol?: number | null; // 刚写入列高亮
  newColStrength?: number; // 0..1
  highlightRow?: number | null;
  rowLabels?: readonly string[] | null; // 画在 x 左侧外
  colLabels?: readonly string[] | null; // 画在 y 上方外
  labelEvery?: number; // 列标签抽样步长，默认 1
  labelTone?: Tone; labelSize?: number;
  alpha?: number; cellRadius?: number;
}
export interface CacheGridLayout {
  x: number; y: number; cellW: number; cellH: number; gapX: number; gapY: number;
  rows: number; cols: number; filledCells: number;
  cellRect(row: number, col: number): Rect;
}
export function cacheGrid(ctx: CanvasRenderingContext2D, options: CacheGridOptions): CacheGridLayout;

export interface GraphNode {
  id: string; label: string; x: number; y: number;
  tone?: Tone; active?: number; alpha?: number; r?: number; sub?: string;
}
export interface GraphEdge {
  from: string; to: string; weight?: number; tone?: Tone; progress?: number;
  bow?: number; control?: Point; arrow?: boolean; alpha?: number; label?: string;
}
export interface NodeGraphOptions {
  nodes: readonly GraphNode[];
  edges?: readonly GraphEdge[];
  alpha?: number; labelSize?: number;
}
/** 圆形节点 + 边（先画边再画节点）；返回各节点中心坐标。 */
export function nodeGraph(ctx: CanvasRenderingContext2D, options: NodeGraphOptions): Record<string, Point>;

export interface ArcOptions {
  from: Point; to: Point;
  control?: Point; bow?: number; // 默认 -60
  tone?: Tone; // 默认 'attention'
  color?: string;
  weight?: number; // 0..1（注意力权重→线宽）
  lineWidth?: number;
  alpha?: number;
  progress?: number; // 0..1 绘制进度（默认 1）
  arrow?: boolean; // 默认 true
  arrowSize?: number; // 默认 12
  dashed?: boolean;
  glow?: number;
  label?: string; // 权重/短符号（经 drawLabel）
  labelTone?: Tone; labelSize?: number;
  labelOffset?: number; // 沿曲线法线偏移，默认 14
}
export function arc(ctx: CanvasRenderingContext2D, options: ArcOptions): CurveGeometry;

export interface RingOptions {
  cx: number; cy: number; radius: number;
  weight?: number; lineWidth?: number;
  tone?: Tone; // 默认 'attention'
  color?: string;
  alpha?: number; progress?: number; dashed?: boolean; glow?: number;
  label?: string; labelTone?: Tone; labelSize?: number;
}
/** 自注意力环/权重环（查询=目标时替代退化弧线）。 */
export function ring(ctx: CanvasRenderingContext2D, options: RingOptions): void;

export interface FlowArrowOptions {
  points: readonly Point[]; // 折线路径（至少 2 点；不足则 no-op）
  tone?: Tone; // 默认 'text'
  color?: string;
  width?: number; // 默认 2.5
  alpha?: number;
  progress?: number; // 0..1 沿路径绘制进度（默认 1）
  arrow?: boolean; // 默认 true
  arrowSize?: number; // 默认 12
  dashed?: boolean; glow?: number;
}
export function flowArrow(ctx: CanvasRenderingContext2D, options: FlowArrowOptions): void;

export interface PulseOptions {
  path: readonly Point[];
  p: number; // 0..1 路径位置
  tone?: Tone; // 默认 'attention'
  color?: string;
  radius?: number; // 默认 6
  alpha?: number; glow?: number;
  trail?: number; // 0..1 拖尾长度（默认 0.12；0 关闭）
}
export function pulse(ctx: CanvasRenderingContext2D, options: PulseOptions): Point;

export interface CodeLabelOptions {
  x: number; y: number;
  text: string;
  size?: number; // 默认 24
  weight?: number; // 默认 700
  tone?: Tone; // 默认 'text'
  color?: string;
  align?: 'left' | 'center' | 'right'; // 默认 'center'
  baseline?: 'top' | 'middle' | 'alphabetic' | 'bottom'; // 默认 'middle'
  alpha?: number;
  pill?: boolean; // 默认 false：圆角药丸底
  active?: number; // 0..1 高亮描边/辉光
  maxWidth?: number;
}
export function codeLabel(ctx: CanvasRenderingContext2D, options: CodeLabelOptions): LabelRect;
```

共享原语的最低实现要求（t2 测试覆盖）：

- 每个原语：相同入参两次调用 → `__textRecords` 与 `__nonTextOps` 完全一致；不抛错；`save/restore` 平衡（或至少不改写 `globalAlpha`/`fillStyle`/`strokeStyle`/`font`/`lineDash` 给调用者）。
- `matrixGrid`/`cacheGrid`/`layerStack`/`vectorBar`/`tokenChip` 返回几何可用于连线（`cellRect`、blocks 等）。
- `cacheGrid` 的 `fillOrder:'row'` 与 `'column'` 填充计数由 `filledCells` 体现；`fill=1` 全满。
- `histogram` 支持 `markers`（均值/方差指针）与 `highlightRange`（标准范围）；柱形高度可随 `reveal` 生长，终态完整。
- `arc`/`residualLane`/`flowArrow` 的 `progress` 支持流动绘制（数据脉冲的路径基础）；`pulse` 返回当前位置。
- `drawLabel` 超宽缩字号至 `minSize` 后截断加 `…`（单元测试用超长夹具）；正常剧集/应用帧不触发截断。

## 5. 每集分镜契约表（t3/t4/t5 + t7 集成断言）

元数据（`order/id/title/short/conceptTag/tagline/keywords`）沿用现行 `episodes/<id>.ts` 现值，**不得改动**（含 `title` 中中文引号等标点）；仅 `duration` 改为下表目标值，`script` 替换为 `scenes` + `drawScene`。

### 5.1 场景表（id / title / short / duration / visual 为锁定值，作者不得改动）

#### E01 `attention` — 6 镜 · 53s（t3）

| # | id（= visual） | title | short | duration |
|---|---|---|---|---|
| 1 | `tokens-qkv` | `词元与 Q/K/V` | `词元` | 10 |
| 2 | `qk-scores` | `Q 与 K 打分` | `打分` | 9 |
| 3 | `softmax-weights` | `softmax 权重` | `权重` | 10 |
| 4 | `weighted-sum` | `V 的加权汇合` | `汇合` | 9 |
| 5 | `uniform-vs-attention` | `平均 vs 重点` | `对比` | 8 |
| 6 | `attention-formula` | `动作公式` | `公式` | 7 |

必需机制（对照 spec §5 E01，画布只留短标签/数字/符号）：

1. `tokens-qkv`：`[猫][追][狗]` 三个 token 块成一行；每个向上伸出 Q/K/V 三组不同色向量条并逐格点亮。
2. `qk-scores`：「追」的 Q 向量依次扫过三个 K 向量；Q·K 点积分数落入三格分数带；对应注意力弧线首次出现。
3. `softmax-weights`：3×3 分数矩阵（热力色）；选中「追」行，经 softmax 归一成权重且合计显示 `1.00`；其余行依次短暂点亮。
4. `weighted-sum`：以权重为粗细的弧线从「追」指向三个来源；三条 V 向量沿弧线流入混合节点；新「追」向量逐维生成，旧向量淡出。
5. `uniform-vs-attention`：两个并排小面板：均匀权重→模糊灰向量，注意力权重→清晰彩色向量；下方只留短标签（`均匀` / `注意力`）。
6. `attention-formula`：`QKᵀ → softmax → ×V` 三个图形积木依次点亮；数据脉冲 Q/K → 权重 → V 输出；图形收束。

画布关键短标签/符号（至少出现在对应场景终态）：`Q`、`K`、`V`、`softmax`、`QKᵀ`、`1.00`；token 文本 `猫`/`追`/`狗`。

#### E02 `self-attention` — 6 镜 · 53s（t3）

| # | id（= visual） | title | short | duration |
|---|---|---|---|---|
| 1 | `full-connect` | `全连接` | `全连接` | 9 |
| 2 | `score-matrix` | `矩阵` | `矩阵` | 9 |
| 3 | `multi-head-split` | `拆分多头` | `分头` | 10 |
| 4 | `head-outputs` | `每头的输出` | `合并` | 9 |
| 5 | `parallel-relations` | `并行看关系` | `并行` | 9 |
| 6 | `summary` | `小结` | `小结` | 7 |

必需机制：

1. `full-connect`：5 个词元块（`猫/追/狗/在/跑`）排一行；每个词元向其他词元发出弧线，整张自注意力网络同时出现。
2. `score-matrix`：5×5 注意力矩阵逐行点亮；某行高亮时对应词元发出的弧线同步加粗（矩阵行↔弧线联动）。
3. `multi-head-split`：矩阵分裂成 3 条平行 head 通道；每个 head 画不同模式弧线（相邻/主谓/重复词等）；三色区分 `head 1/2/3`。
4. `head-outputs`：三组输出向量条并排生长；经 `concat` 节点拼成更长向量；再经投影条收束回原维度。
5. `parallel-relations`：同一句原文上方同时出现三色弧线网络；镜头逐个高亮 head；词元块更新为带上下文的彩色块。
6. `summary`：词元序列 + 多组并行小弧线 + 合并箭头收束。

画布关键短标签/符号：`猫/追/狗/在/跑`、`head 1/2/3`（或等价短标签）、`concat`、`5×5`（矩阵维度可选）。

#### E03 `transformer` — 6 镜 · 53s（t4）

| # | id（= visual） | title | short | duration |
|---|---|---|---|---|
| 1 | `input-layer` | `输入层` | `输入` | 9 |
| 2 | `transformer-block` | `一个 Block` | `块内部` | 10 |
| 3 | `layer-stack` | `堆叠` | `堆叠` | 9 |
| 4 | `output-head` | `输出头` | `输出头` | 9 |
| 5 | `overview` | `全景` | `全景` | 9 |
| 6 | `wrap-up` | `收束` | `收束` | 7 |

必需机制：

1. `input-layer`：词元块自底部进入→嵌入向量条；位置编码以细波纹叠加；序列排成一行准备向上。
2. `transformer-block`：推近单层：Attention 图形块 → Add & Norm → FFN → Add & Norm；两条残差旁路并联；数据包沿主路与旁路流动。
3. `layer-stack`：多个相同 Block 叠成 6 层示意塔；同一组向量逐层上升并在每层被变换；层间有上升箭头。
4. `output-head`：顶层向量进入 Linear 投影块→一排 logits 柱→概率分布柱中一根最高→下一 token 块点亮。
5. `overview`：缩小成完整结构图：输入词元→位置叠加→`N×` Block→Linear→概率；脉冲沿全链路走一遍；括号标出重复堆叠。
6. `wrap-up`：层塔与主路径图标化收束，旁边出现下一个词元。

画布关键短标签/符号：`Attention`（或 `Attn`）、`Add & Norm`（或 `+ Norm` 短式）、`FFN`、`Linear`、`N×`、`6 层`、`L1…L6`（至少一组）。

#### E04 `tokens-embeddings` — 5 镜 · 47s（t5）

| # | id（= visual） | title | short | duration |
|---|---|---|---|---|
| 1 | `text-to-tokens` | `从文字到词元` | `分词` | 10 |
| 2 | `embedding-lookup` | `查嵌入表` | `查表` | 10 |
| 3 | `vector-space` | `向量空间` | `向量空间` | 10 |
| 4 | `sequence-matrix` | `序列矩阵` | `序列矩阵` | 9 |
| 5 | `wrap-up` | `收束` | `收束` | 8 |

必需机制：

1. `text-to-tokens`：短句字符块从左到右出现；相邻字符块按示意规则合并成更大 token 块（块融合、编号闪现）。
2. `embedding-lookup`：大嵌入表网格；索引高亮某行→该行抽出并展开成彩色向量条；重复 2–3 个 token。
3. `vector-space`：多个 token 向量落在二维/三维空间；「你好」与「您好」逐渐靠近并连线；「猫」与「狗」另成簇；距离线表示相似度。
4. `sequence-matrix`：每个 token 的向量条按列排成矩阵；横向维度、纵向 token 位置；高亮同一列维度说明“同一个坐标”。
5. `wrap-up`：文字块→编号块→向量条→序列矩阵的图形链路收束。

画布关键短标签/符号：token 文本（如 `你`/`好`/`您`/`猫`/`狗` 或作者选定的短句）、`T01` 等编号、`d`/`d_model`（维度短标）。

#### E05 `positional-encoding` — 5 镜 · 46s（t3）

| # | id（= visual） | title | short | duration |
|---|---|---|---|---|
| 1 | `order-lost` | `顺序丢失` | `失序` | 9 |
| 2 | `position-waves` | `位置波` | `位置波` | 10 |
| 3 | `add-position` | `加到词元上` | `相加` | 10 |
| 4 | `order-restored` | `顺序恢复` | `恢复` | 10 |
| 5 | `wrap-up` | `收束` | `收束` | 7 |

必需机制：

1. `order-lost`：左 `[猫][追][狗]`、右 `[狗][追][猫]`；两侧注意力弧线与权重完全相同；两个句子被装进同一个“无序词袋”示意容器。
2. `position-waves`：位置 0/1/2/3 对应不同频率正弦波；右侧相位圆盘随 `t` 旋转；波形沿维度展开成位置向量条。
3. `add-position`：位置向量条与词元嵌入向量条逐格相加（`+` 节点）；相加后向量条由灰变彩；相同词在不同位置得到不同向量。
4. `order-restored`：回到两个句子，弧线因位置叠加出现差异；`猫` 在前/后对应不同弧线宽度；两个句子的输出向量分叉。
5. `wrap-up`：单个词元 + 位置波 → 有序向量；两个位置块前后对比；RoPE 等做法只在字幕短提，不堆画布文字。

画布关键短标签/符号：`0 1 2 3`（位置）、`sin`/`cos` 或波形短标、`+`、`猫`/`追`/`狗`。

#### E06 `ffn-residual-layernorm` — 6 镜 · 52s（t4）

| # | id（= visual） | title | short | duration |
|---|---|---|---|---|
| 1 | `enter-sublayer` | `进入子层` | `进入` | 8 |
| 2 | `layernorm-dist` | `LayerNorm` | `归一化` | 10 |
| 3 | `ffn-expand` | `FFN 展宽收缩` | `FFN` | 9 |
| 4 | `residual-merge` | `残差汇合` | `残差汇合` | 9 |
| 5 | `stability-compare` | `有无稳定器` | `对比` | 9 |
| 6 | `wrap-up` | `收束` | `收束` | 7 |

必需机制：

1. `enter-sublayer`：一个 token 向量条进入 Attention 图形块；输出向量与旁路原始向量一起等待相加。
2. `layernorm-dist`：向量数值以直方图/柱状分布表示；均值指针归零、方差指针归一；柱形逐渐聚拢到标准范围；向量条重新着色。
3. `ffn-expand`：向量条横向展开成多条隐藏维度柱；部分柱被激活压低/点亮；再收束回原宽度。
4. `residual-merge`：旁路原始向量沿弧线绕过 FFN，与 FFN 输出在 `⊕` 节点相加；随后再次 LayerNorm；输出向量向上流出。
5. `stability-compare`：小面板对比：无残差信号沿层变暗/变细；无 LayerNorm 数值尺度漂出边界；有残差+LN 信号稳定、柱形居中；只留短标签。
6. `wrap-up`：`x → Attn → ⊕ → LN → FFN → ⊕ → LN` 图形链路；残差弧线持续保留。

画布关键短标签/符号：`Attn`/`Attention`、`LN`/`LayerNorm`、`FFN`、`⊕`、`μ`/`σ`（或短符号）、`x`。

#### E07 `kv-cache-generation` — 6 镜 · 54s（t5）

| # | id（= visual） | title | short | duration |
|---|---|---|---|---|
| 1 | `prefill` | `预填充` | `预填充` | 9 |
| 2 | `first-token` | `生成第一个新 token` | `首词元` | 10 |
| 3 | `cache-reuse` | `循环与缓存复用` | `复用` | 10 |
| 4 | `recompute-vs-cache` | `重算 vs 缓存` | `对比` | 10 |
| 5 | `cache-growth` | `缓存增长` | `增长` | 9 |
| 6 | `wrap-up` | `收束` | `收束` | 6 |

必需机制：

1. `prefill`：prompt token 一行排开同时进入并行通道；右侧 KV 网格（层×token）逐列填充；预填充箭头并行。
2. `first-token`：新查询从序列末端出发，注意力弧线连向已缓存各列；输出 token 块弹出；KV 网格新增一列。
3. `cache-reuse`：上一步输出成为下一步输入；旧 token 变灰固定；只有新列被写入；新 token 注意力弧线复读缓存；输出行增长。
4. `recompute-vs-cache`：左右面板：左无缓存每步重新点亮整段历史、计算块成倍增加；右有缓存只追加一列、计算块保持小；下方对比计算量条长度。
5. `cache-growth`：KV 网格逐列填满；输出 token 串与注意力弧线形成循环回环；数字只留列数与步数。
6. `wrap-up`：生成循环箭头环绕 KV 网格，图形收束。

画布关键短标签/符号：`KV`、`L1…L6`（层）、token/输出短标签（如 `O01` 等）、列/步数字读数、`×`。

### 5.2 字幕、摘要与内容断言（每集）

- 每景 `captions` 2–4 条，连续覆盖 `[0, duration)`；解释句为完整中文句子，含该景关键术语并与画面节拍同步（字幕 `from/to` 切换点对齐画面关键状态变化，误差建议 ≤0.1s）。
- 每景 `summary` 为 1–3 句完整说明（屏幕阅读用，不画到画布）。
- 全片字幕/摘要必须覆盖该集核心机制（AC-GFX-02）：E01 Q/K/V、点积打分、softmax、加权求和、均匀对比；E02 自注意力全连接、分数矩阵、多头拆分/拼接投影、并行关系；E03 输入嵌入+位置、单 Block 四件套+残差、层堆叠、输出头 logits/概率、全景 N×；E04 分词/BPE、嵌入表查表、向量空间相似度、序列矩阵维度；E05 顺序丢失、位置波/相位、相加、顺序恢复、RoPE 短提；E06 子层进入、LayerNorm 均值/方差、FFN 展宽收缩、残差旁路相加、稳定性对比；E07 预填充并行与 KV 写入、首 token 生成、缓存复用/只写新列、重算 vs 缓存、缓存增长循环。
- 画布文本禁止把字幕/摘要整句搬上去；测试需断言 `scene.summary` 不出现在该景画布文本中，且任一 `caption.text` 不等于任一画布文本。

## 6. 单集模块与测试契约（t3/t4/t5）

### 6.1 模块（`src/features/animation-series/mechanism/episodes/<id>.ts`）

```ts
import type { SeriesEpisode } from '../../types';
import {
  /* theme/kit 导出，如 COLORS、STAGE、tokenChip、vectorBar、matrixGrid、arc、fadeIn、... */
} from '../kit';

const episode: SeriesEpisode = {
  order: 1,
  id: 'attention',
  // title/short/conceptTag/tagline/keywords：沿用旧 episodes/<id>.ts 现值
  duration: 53,
  scenes: [ /* 契约 §5 的 5–6 个场景；captions/summary 为最终中文解释 */ ],
  drawScene(ctx, { scene, sceneIndex, sceneCount, t, duration, reduced }) {
    switch (scene.visual) {
      case 'tokens-qkv':
        drawTokensQkv(ctx, t, duration, reduced);
        break;
      // ... 其余场景，穷尽本集 visual
      default:
        break;
    }
  },
};

export default episode;
```

- 只允许 import：`../../types`（类型）与 `../kit`（或 `../theme`）；不得 import 其它剧集、共享测试、UI、存储、网络、llm-animation 应用模块；不得有副作用/全局变量/定时器/随机/墙钟。
- 场景 `id/title/short/duration/visual` 必须逐项等于 §5 表；`order/id/title/short/conceptTag/tagline/keywords` 不得改。
- `drawScene` 只画主体机制图，坐标落在安全区（由渲染器 clip 兜底），不画背景/chrome/进度条/暂停提示；必须正确处理 `t=0`、中间态、`t=duration` 终态；`reduced` 只可关闭装饰循环，终态内容一致。
- 画面必须有**一个主机制图 + 随时间变化的状态**（生长/流动/加粗/归一化/合并/排队/淘汰等），不得以淡入文字卡充数；每景终态至少 20 个非文本绘制操作、至少 3 类非文本图元（矩形/路径/弧线/圆形/曲线等）。
- 文件不含 `占位`、`待绘制`、`TODO` 等占位标记；最终以 git diff 自检只改本任务文件。

### 6.2 测试（`tests/features/animationSeriesEpisodes/<id>.test.ts`）

每集测试必须覆盖：

1. **元数据锁定**：`order/id/title/short/conceptTag/tagline/keywords` 与旧值逐项相等；`duration` 等于 §5 目标；`episode` 是 `SERIES_EPISODES[order - 1]`；源文件不含占位标记。
2. **场景表锁定**：`episode.scenes.map(s => [s.id, s.title, s.short, s.duration, s.visual])` 等于 §5 表；`validateMechanismEpisode(episode)` 返回 `[]`；`buildConceptTimeline(episode).totalDuration === duration`；两次构建深相等。
3. **字幕/摘要内容**：每景字幕连续覆盖、每景摘要非空；全集字幕+摘要合起来包含 §5.2 要求的关键术语（大小写不敏感/中英等价可接受）；摘要/字幕不整句出现在画布文本（用 probe 断言）。
4. **机制画面（逐景）**：用 `probeSceneDraw`（见 §6.4）在 `t = 0.25*duration`、`t = 0.65*duration`、`t = duration`、以及 `reduced=true` 的 `t=duration` 绘制：
   - 不抛错；终态非文本操作 ≥ 20 且 ≥ 3 类图元；
   - 非文本操作摘要 `nonTextDigest` 在三处时间采样（`0.25*duration`、`0.65*duration`、`t=duration`）中至少存在相邻不同，且 `0.25*duration` 与 `t=duration` 不同（推荐三处两两不同），证明存在随时间变化的状态（不是静态图/纯淡入文字）；
   - 画布文本满足 §3.5 文本规则（`textPolicyViolations` 为空）、无 `…`、全部在安全区、没有出现字幕/摘要整句；
   - 终态出现该景/本集关键短标签（按 §5 表；至少检查本集要求的集合，大小写不敏感；允许同义短标需在报告中说明）；
   - 同输入二次绘制确定性（`__texts`/`__textRecords`/`__nonTextOps` 深相等）；`reduced` 终态包含全部必读短标签。
5. **静态扫描**：本集模块源码不含 `Math.random`、`Date.now`、`new Date(`、`performance.now`、`fetch`、`XMLHttpRequest`、`localStorage`、`sessionStorage`、`setTimeout`、`setInterval`、`requestAnimationFrame`；不含旧四幕模板标记（`hook`/`breakdown`/`contrast`/`takeaway`/`ConceptEpisodeScript`/`script:`）；不 import 其它剧集。
6. **搜索兼容**：`filterSeriesEpisodes(<本集既有关键词>)` 包含本集 id（保持元数据不改即可）；不写文件系统/不联网。

### 6.3 骨架交接（t2 → t3/t4/t5）

- t2 创建的 `mechanism/episodes/<id>.ts` 骨架包含：现行元数据、§5 表的场景元数据（id/title/short/duration/visual）、合法但占位的 captions/summary（含 `占位` 字样）、极简占位 `drawScene`（只画基础占位图形，禁止实现各集最终机制；可让 t2 共享结构测试通过）。骨架的 `duration` 必须已是目标值（53/53/53/47/46/52/54），场景表必须已锁定。
- 作者任务必须整文件替换，不保留骨架占位文本/占位 draw。
- t7 新增的集成测试必须扫描 `mechanism/episodes/*.ts` 不含 `占位`/`待绘制`/`TODO`，并逐集断言 §5 场景表与目标时长。

### 6.4 测试基建契约（t2 提供，后续只读复用）

**`tests/helpers/canvasMock.ts` 增量扩展**（保留既有 `MockContext2D` 字段与 `__texts`/`__ops` 行为；旧测试不回归）：

```ts
export interface MockTextRecord {
  text: string;
  x: number; // 经 save/translate/scale/rotate/setTransform 变换后的逻辑坐标（锚点）
  y: number;
  width: number; // ctx.measureText(text).width（按当前 font）
  fontSize: number; // 解析自 ctx.font
  font: string;
  align: CanvasTextAlign;
  baseline: CanvasTextBaseline;
  alpha: number; // 绘制时 globalAlpha
}
// MockContext2D 新增：
// __textRecords: MockTextRecord[];
// __nonTextOps: string[]; // 每次绘制/路径/图片操作一条，含经当前变换后的坐标，数值保留 2 位小数
```

- 需要实现真实变换栈：`save/restore` 保存/恢复当前变换、alpha、font、fill/stroke、lineDash；`translate/scale/rotate/setTransform` 更新矩阵；`fillText/strokeText` 记录变换后锚点与宽度；`fillRect/strokeRect/rect/arc/ellipse/moveTo/lineTo/quadraticCurveTo/bezierCurveTo/fill/stroke/clip/drawImage/setLineDash` 记入 `__nonTextOps`（`fillText`/`strokeText` 不算非文本）。
- `__ops` 保留现有 save/restore 记录语义（仅有 save/restore）；旧的 renderer/测试不受影响。

**`tests/helpers/mechanismProbe.ts`（t2 新建）**：

```ts
import type { SeriesEpisode, ConceptSceneData } from '../../src/features/animation-series/types';
import type { MockTextRecord } from './canvasMock';

export interface MechanismFrameProbe {
  texts: string[];
  textRecords: MockTextRecord[];
  nonTextOps: string[];
  nonTextDigest: string;
}

/**
 * 直接调用 episode.drawScene（不带 chrome/背景），用于逐景内容/文字规则/时间变化检查。
 * `scene` 取自 buildConceptTimeline(episode).scenes[i]（含 number）；sceneIndex 缺省按该 scene 在 episode.scenes 的下标。
 */
export function probeSceneDraw(
  episode: SeriesEpisode,
  scene: ConceptSceneData,
  t: number,
  options?: { reduced?: boolean; sceneIndex?: number },
): MechanismFrameProbe;

/** 通过 createMechanismRenderer 绘制整帧（含 chrome），用于 chrome/整帧/暂停提示检查。 */
export function probeMechanismFrame(
  episode: SeriesEpisode,
  sceneIndex: number,
  t: number,
  options?: { reduced?: boolean; showPauseHint?: boolean },
): MechanismFrameProbe;

export function nonTextDigest(ops: readonly string[]): string;

/** 返回违规描述列表（空数组=通过）：单行、≤20 code point、不含 。！？；\n、无 …、字号≥16、锚点与整体宽度在安全区。 */
export function textPolicyViolations(records: readonly MockTextRecord[]): string[];

/** 返回源码中禁止 API 的命中列表；mode='episode' 禁止 rAF。 */
export function forbiddenApiViolations(source: string, options?: { allowRaf?: boolean }): string[];

/** 非文本操作分类计数（至少 3 类）与最小 20 条断言辅助。 */
export function nonTextOpSummary(ops: readonly string[]): { count: number; kinds: string[] };
```

## 7. 应用篇「多模态读图」图形化契约（t6）

### 7.1 范围与保留项

- **保留不改**：`src/features/llm-animation/{types.ts,scenario.ts,tokenize.ts,presets.ts,lighthouseAuthored.ts,controller.ts,LlmProcessAnimation.tsx}`；`PRESETS` 两预设；编辑提问/回答、本地上传、校验、`compileScenario` 的 token/patch/序列/KV/注意力/QA 数据与动态时长；`LlmProcessAnimation` 控制接口/handle、字幕 DOM、分幕 tab、键盘/reduced/ARIA/`data-*` 行为；`scenarioSummaryLabel` 等导出。
- **重做**：Canvas 画面以机制图形为主体，说明句全部留在既有字幕条（`scene.captions`，由 `scenario.ts` 生成/手写）与隐藏摘要（`scene.summary`）；画布仅短标签/数字/符号/token/patch 编号，文字规则同 §3.5（单行 ≤20 code point，无 `。！？；`，无 `…`，内容字号 ≥16，位于其安全区）。应用篇 chrome 固定文案（眉题/标题/徽标/底栏声明/暂停提示）可作为测试允许清单，保持原视觉语义。
- **7 幕顺序与语义不变**：`input → tokenize → vision → fuse → prefill → decode → output`；各幕时长与 `decode` 动态公式不变（不压缩到 45–60s）。

### 7.2 新渲染文件与接口

```ts
// src/features/llm-animation/appGraphRenderer.ts（新建，t6；严格 TS，无 @ts-nocheck）
import type { AnimationData, SceneId } from './types';

export interface AppRenderFrameOptions {
  sceneId: SceneId;
  sceneIndex: number;
  t: number;
  reduced: boolean;
  artCanvas: CanvasImageSource | null;
  showPauseHint?: boolean;
}

export interface AppGraphRenderer {
  /** 在已设置为 1600×900 逻辑坐标变换的 ctx 上绘制一帧。 */
  drawFrame(ctx: CanvasRenderingContext2D, options: AppRenderFrameOptions): void;
  /** 生成 640×360 的程序化月夜灯塔插画（供 01 幕图片与 03 幕切片使用）；不可用时返回 null。 */
  makeLighthouseArtCanvas(): HTMLCanvasElement | null;
}

export function createAppGraphRenderer(data: AnimationData): AppGraphRenderer;

// src/features/llm-animation/renderer.ts（重写为兼容转发层；严格 TS）
export type {
  AppRenderFrameOptions as RenderFrameOptions,
  AppGraphRenderer as AnimationRenderer,
} from './appGraphRenderer';
export { createAppGraphRenderer as createAnimationRenderer } from './appGraphRenderer';
```

- `LlmProcessAnimation.tsx` 现有调用 `createAnimationRenderer(data)` → `renderer.drawFrame(ctx, {sceneId, sceneIndex, t, reduced, artCanvas, showPauseHint})`、`renderer.makeLighthouseArtCanvas()` 必须继续工作；不改组件。
- 视觉统一：import `COLORS/STAGE/drawLabel/...` 与 primitives from `../animation-series/mechanism/kit`（只读复用；不得 import 剧集/播放器/系列类型）；不新增外部资源；无随机/墙钟/网络；`reduced` 下不画循环装饰、终态完整；`t` 钳制 `[0, duration]`；同输入确定性。
- 可新建 `lighthouseArt.ts` 抽出灯塔程序绘制；`makeLighthouseArtCanvas` 必须保留（`input`/`vision` 使用；`artCanvas=null` 时安全降级占位，不抛错）。
- 旧 `renderer.ts` 中依赖大段画布文字/旧文字卡的绘制逻辑不得保留；`@ts-nocheck` 不得出现在新的 app 渲染文件中。

### 7.3 7 幕图形要求（数据驱动、动态长度）

所有图示由 `AnimationData` 驱动：`textTokens`（chars/merge/text）、`patches`/`imageTokens`、`sequence`/`templateTokens`、`prefill`（layers/tokens/kvCells/wave*）、`decode`（steps/start/stepSpan/kvPerStep/kvAfterPrefill/kvFinal/subBeats/terminalFrom/duration）、`attention`（每步 query/target/targets 权重）、`qa`、`outputTokens`。短标签可沿用/缩写既有 ID 规范（`T01`/`I01`/`S01`/`O01`/`P01`、`O·01` 等）；必须保留动态读数（例如 `KV` 已填/总格数、token/步数/字符数）并随数据变化，不得出现旧数据残留。

1. **input（10s）**：左侧文本输入区（提问用字符/短 token 块或短标签呈现，不堆问答句）；右侧图片框（`artCanvas`，无图时占位）叠加 4×4 patch 网格；两条连线汇入中央胶囊（短标签，如 `TEXT + IMAGE`）；图片名/角标可保留短式。
2. **tokenize（14s）**：字符格 → 相邻字符合并（按 `textTokens.chars/merge`）→ token 块（`T01…`）；可保留右上短步骤标签（每步 ≤20 code point）；底部统计用短数字块（字符数/合并数/token 数）。
3. **vision（16s）**：4×4 patch 网格（从 `artCanvas` 切片，保持既有行优先/编号）；`ViT`/投影层图形块 → 16 个图像 token 向量/格（`I01…`）；patch 高亮与 token 逐一对应；动态 patch 语义只作短标签（数据中的 `short`，≤20 code point，超长缩字号或省略不截断）。
4. **fuse（12s）**：模板 token（`S01`/`S02`）+ 文本 token + 16 图像 token 依次飞入同一条序列行（颜色区分：模板灰/文本紫/图像绿）；序列下方嵌入向量条；用短数字标签显示 `2 + k + 16 = n` 的计数（可拆成多标签，单条 ≤20）。
5. **prefill（18s）**：输入序列条 → 6 层并行通道（按 `prefill.waveStart/layerSpan/waveSpan` 节拍波前扫过层）→ 右侧 KV 网格（`cacheGrid`，6 行 × n 列）逐层/逐列填满；读数 `KV filled / kvCells`、`n tokens`；可保留并行/串行对比短标签；不使用大段说明文字。
6. **decode（动态：`decode.duration = 1.5 + m*1.75 + 1.5`）**：已缓存输入序列条（n tokens）+ 输出行（逐步增长，`O01…`）；查询/预测短块（`O·0k「字」` 或等价短标签 ≤20）；每步注意力弧线（`attention` 的 targets/weights；目标含查询自身时用 `ring`）与权重短数字；KV 网格（`cacheGrid`，6 行 × (n+m) 列）每步新增 1 列（`newCol` 高亮）；步读数 `步 k / m`、KV 读数 `kvAfterPrefill + k*kvPerStep / kvFinal`；尊重 `subBeats`/`terminalFrom` 既有节拍。
7. **output（14s）**：输出 token 块按序组成回答行；Q/A 改为图形化问答流（`qa` 每张卡：`问` 短标签 + 提问 token/短块，`答` 短标签 + `qa.tokens` 对应输出 token 块；不能把完整问句/答句作为长文本画上画布）；保留动态复盘短读数（输入 n tokens、预填充 1 次、解码 m 步、KV 终值）；用短标签/流程块替代旧长复盘句。

### 7.4 应用篇时长决策（默认保留动态时长）

- 按规格 §7 与用户已确认方向（应用篇保留动态编辑/上传与 7 幕流程），**本期应用篇不压到 45–60 秒**：预填充等固定幕时长与 `decode` 的 `1.5 + m×1.75 + 1.5` 公式、`meta.totalDuration` 均保持不变（月夜灯塔 108s、橘猫窗台 108s 级别、自定义短回答约 99.25s 等，仍随回答 token 数变化）。字幕/摘要/动态数据断言保持。
- 若用户后续要求应用篇也严格 45–60s：必须回报 Captain 由用户决定，成本包括：重排 `scenario.ts` 的 `FIXED_DURATIONS`/`DECODE_STEP_SPAN`/节拍与全部生成字幕时间区间、`lighthouseAuthored.ts` 手写字幕时间区间、`scenarioSummaryLabel`/UI 时长标签、`llmAnimationScenario/controller/renderer/ui` 多个测试对时长/字幕的精确断言与浏览器 QA 脚本；并可能压缩/合并 7 幕节奏。**t6 不得擅自改动。**
- 规格 §10 的“待用户确认”项中，本次已由用户/任务确认方向：7 集+应用篇一起重做、机制示意图、7 集 45–60s；应用篇按当前理解保留动态容量。若用户在实现期间提出新视觉方向，先回报 Captain，不自行改 §5 场景表。

### 7.5 应用篇测试（t6）

- 重写 `tests/features/llmAnimationRenderer.test.ts`：验证 7 幕在关键时间点不抛错；短标签/token/数字读数（如 token 数、patch 编号、KV 大小、输出 token、问答流短标签）随自定义/橘猫/边界数据变化且无旧数字残留；画布文本满足新文字规则（不再断言旧文字卡长句）；`reduced` 终态完整；`showPauseHint` 文本 `已暂停在起点 · 按空格或点击「播放」开始` 仅在要求时出现（保护既有 `tests/ui/llmAnimation.test.tsx`）；`artCanvas=null` 不抛错；确定性。
- 新增 `tests/features/llmAnimationAppGraphics.test.ts`（如需要）：动态数据驱动（不同 prompt/answer 长度、预设）与文本规则/静态扫描（新 app 渲染文件无随机/墙钟/网络/旧长句）。
- 保持 `tests/features/llmAnimationScenario.test.ts`、`llmAnimationController.test.ts`、`tests/ui/llmAnimation.test.tsx` 原样通过（数据管线/控制器/组件行为未变）。

## 8. 集成、UI、总览页与文档契约（t7 / t8）

### 8.1 UI（t7）

- `LlmAnimationScreen.tsx`：
  - 剧集目录按钮时长改为 `episode.duration`（如 `53 秒`），不再硬编码 `30 秒`；详情 meta 同样使用 `episode.duration`；如需要可显示场景数（`N 幕`）但不破坏既有 testid/布局。
  - 应用篇入口/详情既有 `7 幕 · 108 秒` 静态文案可保留（默认月夜灯塔动态编译总时长 108s）；若改为动态显示须与现有测试同步。
  - 其余串联/搜索/解锁/已看/编辑器/上传行为不变。
- `GameAnimationModal.tsx`：保持现有结构与行为；仅当新场景数/标签需要时做最小调整；不改搜索/解锁/已看/焦点语义。
- `all-animations.src/main.tsx`：
  - 头部与分区文案去掉 `7 集 × 30 秒`、`每集 30 秒 · 4 幕`：改为由数据推导，如 `每集 45–60 秒 · 5–6 镜`；每张概念卡显示 `episode.duration 秒` 与 `episode.scenes.length 幕`（数据来自 `episode`，不写死）。
  - 应用篇卡保持 `compileScenario` 动态时长/场景数；9 个播放器（7 概念 + 2 应用预设）保持不变；键盘隔离/全部播放/暂停逻辑不变。
  - 使用 `node scripts/build-all-animations.mjs` 重新生成 `standalone/all-animations.html`（file:// 可运行、无外链、无网络、0 控制台错误）；不修改 `standalone/llm-process-animation.html`。
- `src/styles/llm-animation.css`：仅当 5–6 个场景 tab 或总览卡在 1600×1000/1024×768 需要时追加最小样式；选择器必须 `.llm-anim*` 开头，不使用 `color-mix(`、`:has(`、`@container`、`oklch(`、`light-dark(`；既有样式测试不回归。
- 集成测试 `tests/features/animationSeriesIntegration.test.ts`（t7）：7 集场景表/时长/元数据/无占位标记/无旧四幕标记与旧类型引用；总览页 9 卡数据（7+2 预设）动态统计；静态扫描全 `animation-series` 模块无随机/墙钟/网络/存储。

### 8.2 测试迁移（t7，不得削弱行为覆盖）

- 更新 `tests/ui/llmAnimationScreen.test.tsx`：`30 秒`→各集实际时长；场景 id `hook/takeaway`→新集首/末景 id（如 attention 首景 `tokens-qkv`）；分幕数量/标题/字幕断言按新数据重写；保留解锁/已看/搜索/编辑器/上传/键盘/reduced/焦点/不写存档等全部既有行为断言。
- 更新 `tests/ui/GameAnimationModal.test.tsx`、`tests/ui/gameAnimationOverlay.test.tsx`：旧 `data-scene-id="hook"`/`'breakdown'` 等断言改为新场景 id（首景按推荐集：E01 `tokens-qkv`、E02 `full-connect` 等）；其余行为断言保留。
- `tests/features/animationSeriesSearch.test.ts` 夹具迁移由 t2 完成（搜索语义不变，不再有 `script` 字段）。
- 旧四幕断言必须替换为机制图形断言（画布文字/非文本操作/场景表），不得保留“旧 script 仍存在”的空壳/假通过测试。
- 回归测试必须保留：`tests/ui/llmAnimation.test.tsx`、`tests/features/llmAnimationScenario.test.ts`、`tests/features/llmAnimationController.test.ts`、`tests/features/animationSeriesProgress.test.ts`、`tests/storage/gameAnimationSeen.test.ts`。

### 8.3 文档（t8）

- `README.md` 的「LLM 基础概念短片系列（推理动画）」章节更新：7 集为 5–6 镜、45–60 秒机制示意图动画（列出各集场景数/总时长：53/53/53/47/46/52/54s）；画布只短标签、句级解释在字幕/摘要；机制原语/每集独立模块路径；播放器 5–6 分幕；应用篇保留动态编辑/上传/预设/7 幕与动态时长；总览页 9 播放器说明与重建命令；新增本 spec/plan/SDD 证据引用。
- `standalone/README.md` 顶部「全部动画总览页」与系列更新段更新为 45–60s/5–6 镜机制动画、总览页说明；保留既有历史段落与未提交增量，不删除旧记录；`standalone/llm-process-animation.html` 未改动声明保留。
- 文档无未决标记；不修改既有 spec/plan 内容。

## 9. 验证命令与门禁

以下均在仓库根 `D:\LLM模拟器` 用 PowerShell 执行（不 commit/push）。

```powershell
# t2 共享层
npx vitest run tests/features/animationSeriesData.test.ts tests/features/animationSeriesSearch.test.ts tests/features/mechanismKit.test.ts tests/features/mechanismRenderer.test.ts tests/features/conceptController.test.ts tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot
npm run typecheck:client

# t3 / t4 / t5 单集与全部剧集
npx vitest run tests/features/animationSeriesEpisodes/attention.test.ts tests/features/animationSeriesEpisodes/self-attention.test.ts tests/features/animationSeriesEpisodes/positional-encoding.test.ts tests/features/animationSeriesData.test.ts --reporter=dot
npx vitest run tests/features/animationSeriesEpisodes --reporter=dot
npm run typecheck:client

# t6 应用篇
npx vitest run tests/features/llmAnimationRenderer.test.ts tests/features/llmAnimationAppGraphics.test.ts tests/features/llmAnimationScenario.test.ts tests/features/llmAnimationController.test.ts tests/ui/llmAnimation.test.tsx --reporter=dot
npm run typecheck:client

# t7 集成（客户端测试 + 类型 + 总览重建）
npx vitest run tests/features/animationSeriesIntegration.test.ts tests/features/animationSeriesData.test.ts tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx tests/ui/gameAnimationOverlay.test.tsx tests/ui/conceptEpisodePlayer.test.tsx --reporter=dot
npm run test:client -- --reporter=dot
npm run typecheck
node scripts/build-all-animations.mjs

# t8 最终门禁（含构建 TEMP 重定向）
$tmp = Join-Path (Get-Location) '.tmp-build'; New-Item -ItemType Directory -Force -Path $tmp | Out-Null; $env:TEMP = $tmp; $env:TMP = $tmp; npm run build
npm test
npm run typecheck
git diff --check
git status --short
```

- 预期：各命令退出码 0；`animationSeriesEpisodes` 全部通过；最终 `npm test`（client+server）全绿；`build` 成功；`git diff --check` 无输出；`git status --short` 只包含本任务文件与既有未提交工作树文件。
- 静态/源码扫描可额外用 vitest 测试覆盖：`src/features/animation-series/**` 无随机/墙钟/网络/存储；`mechanism/episodes/*.ts` 无旧四幕标记/占位；`src/features/llm-animation/{appGraphRenderer,renderer}.ts` 无随机/墙钟/网络与旧长句。
- 浏览器 QA（t8）：用 Edge headless + CDP（沿用既有 QA 工具模式，脚本放 `.superpowers/sdd/graphical-animation-redesign/qa-tools/`）：
  - 打开 `file:///.../standalone/all-animations.html` 与游戏内系列页/浮层（dev server）。
  - 1600×1000 与 1024×768 截图：7 集每集首/中/终态关键帧、应用篇 7 幕、系列页/浮层/总览页；逐节目检机制图形为主体、无大段文字主体、字幕条显示解释句。
  - 断言：每集 DOM `data-scene-index`/tab 数=5–6，`data-scene-id` 为契约 §5 场景 id，时长读数/总时长 45–60s；总览页 9 播放器全部可播放/暂停；键盘/速度/重播/分幕/reduced/opt-in 正常；应用篇编辑、上传、预设与动态时长/token/KV 数据正常；file:// 无外链、无网络请求、0 console error/异常。
  - QA 结果/截图写入 `.superpowers/sdd/graphical-animation-redesign/qa/`，报告写 `qa-report.md`、`task-qa-report.md`。

## 10. AC-GFX 映射与完成定义

| AC | 保障任务/证据 |
|---|---|
| AC-GFX-01（7 集 45–60s、5–6 景、每景非文字机制图形与随时间变化、无旧模板） | t2 数据模型/校验/骨架；t3–t5 单集测试（场景表、文本规则、非文本操作/时间变化）；t7 集成测试；t8 截图 QA；t9 审查 |
| AC-GFX-02（机制内容正确完整、字幕与图形同步） | §5 每集必需机制表；t3–t5 单集测试（关键术语/标签 + 逐景节拍/字幕覆盖）；t8 目检；t9 内容核对 |
| AC-GFX-03（画布短标签/数字/符号；长句只在字幕/摘要；安全区/无溢出；无随机墙钟网络；确定性与 reduced 终态） | §3.5 文本规则 + `mechanismProbe`；t2 kit/renderer 测试；t3–t5 单集测试；t6 app 测试；t7 静态扫描；t8 QA |
| AC-GFX-04（播放器控制/分幕/速度/重播/键盘/ARIA/焦点；5–6 景；字幕连续） | t2 控制器/播放器测试（原语义全保留 + 5–6 景）；t7 UI 测试；t8 浏览器 QA |
| AC-GFX-05（应用篇编辑/上传/预设、动态数据、7 幕顺序语义、图形优先） | t6 渲染器与测试（数据管线不动）；t7 UI 集成测试；t8 应用篇 QA（编辑/上传/预设/动态） |
| AC-GFX-06（系列页/浮层/总览页更新、9 播放器可播停、无外链/网络/file://） | t7 UI/总览改造 + 重建 + 集成测试；t8 浏览器 QA |
| AC-GFX-07（回归、测试/typecheck/build、自动浮层/无障碍/reduced/重置、新测试与浏览器 QA、独立审查/用户视觉确认） | t8 全量门禁 + QA；t9 独立审查；t10 修复收口 + `final-report.md`；用户最终视觉确认 |

完成定义：t2–t10 全部报告齐全且无未决标记；`npm test`、`npm run typecheck`、`npm run build`（TEMP 重定向）、`git diff --check` 全通过；`standalone/all-animations.html` 已重建且离线可用；7 集+应用篇均为机制示意图且无旧四幕文字卡残留；无越界改动/无新依赖；不 commit/push。

## 11. 待决/升级事项

- 应用篇是否也要压到 45–60 秒：未在本次已确认范围内改变（默认保持动态时长）。若用户提出，回报 Captain 后按 §7.4 成本另行决定，不在 t6 自行实现。
- 剧集标题/简介/关键词本身不要求改（除时长/场景/画面/说明外）；若 UI 需要新增文案（如“5–6 镜机制示意图”），t7/t8 在各自范围内处理。
- 任何必须用户决定的视觉方向（例如某集机制示意要换题材）先回报 Captain，不擅自变更 §5 锁定场景表。
