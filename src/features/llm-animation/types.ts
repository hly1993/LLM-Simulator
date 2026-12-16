/** 多模态推理动画：场景、编译结果与公开组件接口的类型。 */

export type SceneId = 'input' | 'tokenize' | 'vision' | 'fuse' | 'prefill' | 'decode' | 'output';

export const SCENE_IDS: readonly SceneId[] = [
  'input',
  'tokenize',
  'vision',
  'fuse',
  'prefill',
  'decode',
  'output',
];

export type AnimationSpeed = 0.5 | 1 | 1.5 | 2;

/** 宿主提供的图片描述（编译前）。省略 image 时使用内置程序绘制的月夜灯塔。 */
export type ScenarioImage =
  | { kind: 'lighthouse' }
  | { kind: 'src'; src: string; alt?: string; name?: string };

/** 编译后的图片描述。 */
export type ResolvedScenarioImage =
  | { kind: 'lighthouse' }
  | { kind: 'src'; src: string; alt: string; name: string };

export interface TemplateToken {
  id: 'S01' | 'S02';
  text: string;
  label: string;
  position: number;
  role: string;
}

export interface TextToken {
  id: string;
  text: string;
  position: number;
  chars: number[];
  merge: number | null;
}

export interface Patch {
  id: string;
  row: number;
  col: number;
  semantic: string;
  short: string;
}

export interface ImageToken {
  id: string;
  patch: string;
  position: number;
}

export interface OutputToken {
  id: string;
  step: number;
  text: string;
}

export interface AttentionTarget {
  id: string;
  weight: number;
}

export interface AttentionStep {
  step: number;
  query: string;
  target: string;
  targets: AttentionTarget[];
}

export interface PrefillData {
  layers: number;
  tokens: number;
  kvCells: number;
  waveStart: number;
  layerSpan: number;
  waveSpan: number;
  cellWidth: number;
  cellHeight: number;
  cellPitchX: number;
  cellPitchY: number;
}

export interface DecodeSubBeats {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  end: number;
}

export interface DecodeData {
  steps: number;
  start: number;
  stepSpan: number;
  kvPerStep: number;
  kvAfterPrefill: number;
  kvFinal: number;
  subBeats: DecodeSubBeats;
  /** 最后一步结束、进入终态保持的时刻（幕内秒）。 */
  terminalFrom: number;
  /** 解码幕总时长（含 1.5s 终态保持）。 */
  duration: number;
}

export interface QaCard {
  question: string;
  answer: string;
  tokens: string[];
}

export interface Caption {
  from: number;
  to: number;
  text: string;
  hot?: boolean;
}

export interface SceneData {
  number: number;
  id: SceneId;
  title: string;
  short: string;
  duration: number;
  summary: string;
  captions: Caption[];
}

export interface AnimationMeta {
  title: string;
  subtitle: string;
  version: string;
  disclaimerShort: string;
  disclaimerLong: string;
  prompt: string;
  imageName: string;
  outputSentence: string;
  totalDuration: number;
}

/** 默认「月夜灯塔」保留 v1 手写内容（字幕/摘要/注意力/QA/补丁标签）的可选覆盖。 */
export interface AuthoredScript {
  imageName?: string;
  patches?: Array<{ semantic: string; short: string }>;
  summaries?: Partial<Record<SceneId, string>>;
  captions?: Partial<Record<SceneId, Caption[]>>;
  attention?: AttentionStep[];
  qa?: QaCard[];
}

/**
 * 场景输入。`prompt` / `answer` 为必填；`image` 省略时为程序绘制的月夜灯塔。
 * `authored` 仅供内置预设保留 v1 手写内容，自定义文案/图片不应传入。
 */
export interface LlmAnimationScenario {
  id?: string;
  prompt: string;
  answer: string;
  image?: ScenarioImage;
  imageName?: string;
  patchLabels?: string[];
  authored?: AuthoredScript;
}

export interface AnimationData {
  meta: AnimationMeta;
  image: ResolvedScenarioImage;
  promptChars: string[];
  templateTokens: TemplateToken[];
  textTokens: TextToken[];
  patches: Patch[];
  imageTokens: ImageToken[];
  sequence: string[];
  outputTokens: OutputToken[];
  attention: AttentionStep[];
  prefill: PrefillData;
  decode: DecodeData;
  qa: QaCard[];
  scenes: SceneData[];
}

export type CompileResult =
  | { ok: true; data: AnimationData }
  | { ok: false; errors: string[] };

/** 控制器/组件对外暴露的动画状态快照（冻结、与内部状态解耦）。 */
export interface AnimationState {
  sceneId: SceneId;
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

export interface LlmProcessAnimationHandle {
  getState(): AnimationState;
  getData(): AnimationData;
  goTo(scene: SceneId | number, t?: number): AnimationState;
  play(): AnimationState;
  pause(): AnimationState;
  replay(): AnimationState;
  next(): AnimationState;
  prev(): AnimationState;
  selectScene(scene: SceneId | number): AnimationState;
  setSpeed(speed: AnimationSpeed): AnimationState;
  optIn(): AnimationState;
}

export interface LlmProcessAnimationProps {
  /** 缺省使用内置「月夜灯塔」预设。 */
  scenario?: LlmAnimationScenario;
  /** 是否自动从头播放（reduced 模式下仍为静帧，需用户显式 opt-in）。默认 false。 */
  autoplay?: boolean;
  speed?: AnimationSpeed;
  startScene?: SceneId;
  startTime?: number;
  /** 缺省跟随系统 prefers-reduced-motion；传入布尔值时由宿主决定初始减弱动态状态。 */
  reduced?: boolean;
  /** 是否渲染内置字幕条/分幕/控制按钮；false 时只保留舞台与读屏摘要，不绑定快捷键。默认 true。 */
  showChrome?: boolean;
  /** 是否渲染内置顶栏品牌区。默认 true。 */
  showHeader?: boolean;
  /** 场景标题的标题级别，默认 2（嵌入带页面 h1 的宿主时使用）。 */
  headingLevel?: 2 | 3;
  className?: string;
  onSceneChange?: (sceneId: SceneId) => void;
  onReducedChange?: (reduced: boolean) => void;
  onEnd?: () => void;
}
