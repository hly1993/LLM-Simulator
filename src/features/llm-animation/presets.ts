import { LIGHTHOUSE_AUTHORED } from './lighthouseAuthored';
import type { LlmAnimationScenario } from './types';

/** 默认「月夜灯塔」：保留独立版 v1 的手写字幕、注意力、问答卡与补丁语义。 */
export const LIGHTHOUSE_SCENARIO: LlmAnimationScenario = {
  id: 'lighthouse',
  prompt: '这张图里有什么？光从哪里来？',
  answer: '灯塔立在礁石上，塔顶的光扫过夜海。',
  image: { kind: 'lighthouse' },
  imageName: '月夜灯塔',
  authored: LIGHTHOUSE_AUTHORED,
};

const CAT_IMAGE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#081326"/><stop offset="0.62" stop-color="#10254a"/><stop offset="1" stop-color="#16335a"/>
    </linearGradient>
    <linearGradient id="moon" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff6d9"/><stop offset="1" stop-color="#f3d692"/>
    </linearGradient>
    <linearGradient id="fur" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f2a65a"/><stop offset="1" stop-color="#c86f32"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#ffe7ad" stop-opacity="0.42"/><stop offset="1" stop-color="#ffe7ad" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe3a6" stop-opacity="0.26"/><stop offset="1" stop-color="#ffe3a6" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="640" height="360" fill="#0b1222"/>
  <rect x="48" y="26" width="544" height="248" rx="6" fill="url(#sky)"/>
  <g fill="#e9f2ff">
    <circle cx="104" cy="66" r="1.8" opacity="0.8"/><circle cx="164" cy="104" r="1.4" opacity="0.6"/>
    <circle cx="236" cy="58" r="2.1" opacity="0.75"/><circle cx="300" cy="118" r="1.5" opacity="0.55"/>
    <circle cx="376" cy="70" r="1.8" opacity="0.8"/><circle cx="552" cy="142" r="1.6" opacity="0.65"/>
    <circle cx="132" cy="150" r="1.4" opacity="0.5"/><circle cx="524" cy="74" r="1.5" opacity="0.7"/>
    <circle cx="416" cy="134" r="1.2" opacity="0.5"/>
  </g>
  <circle cx="476" cy="94" r="86" fill="url(#glow)"/>
  <circle cx="476" cy="94" r="44" fill="url(#moon)"/>
  <circle cx="462" cy="83" r="9" fill="#e7c780" opacity="0.35"/>
  <circle cx="490" cy="108" r="6" fill="#e7c780" opacity="0.28"/>
  <circle cx="488" cy="76" r="4" fill="#e7c780" opacity="0.25"/>
  <path d="M48 274 L48 208 C96 196 128 214 160 190 C196 164 228 190 264 176 C298 164 320 186 352 178 C398 166 446 196 496 180 C536 168 564 180 592 186 L592 274 Z" fill="#0a1b33" opacity="0.9"/>
  <g fill="#15355c" opacity="0.85">
    <rect x="86" y="214" width="34" height="60"/><rect x="130" y="226" width="26" height="48"/>
    <rect x="418" y="212" width="32" height="62"/><rect x="458" y="230" width="24" height="44"/>
    <rect x="500" y="218" width="40" height="56"/>
  </g>
  <g fill="#ffd987" opacity="0.75">
    <rect x="96" y="228" width="6" height="8"/><rect x="110" y="228" width="6" height="8"/>
    <rect x="432" y="226" width="6" height="8"/><rect x="446" y="226" width="6" height="8"/>
    <rect x="514" y="234" width="6" height="8"/>
  </g>
  <rect x="48" y="26" width="544" height="248" rx="6" fill="none" stroke="#3a557e" stroke-width="5"/>
  <rect x="311" y="28" width="6" height="244" fill="#2f4a70"/>
  <rect x="50" y="142" width="540" height="6" fill="#2f4a70"/>
  <rect x="20" y="272" width="600" height="34" rx="4" fill="#4a3527"/>
  <rect x="20" y="272" width="600" height="8" rx="3" fill="#6b4c36"/>
  <rect x="30" y="306" width="580" height="54" fill="#181a24"/>
  <g opacity="0.55">
    <rect x="56" y="316" width="170" height="4" fill="#353849"/><rect x="250" y="330" width="220" height="4" fill="#2c2f3f"/>
    <rect x="494" y="320" width="104" height="4" fill="#353849"/>
  </g>
  <g transform="translate(288 128)">
    <path d="M112 122 C162 118 168 158 130 172 C160 152 144 136 112 144 Z" fill="#d7803c"/>
    <path d="M46 118 C22 130 10 156 14 178 C44 184 68 176 86 160 Z" fill="#b9622c"/>
    <path d="M28 62 L44 6 L76 40 Z" fill="#e5954f"/>
    <path d="M142 62 L126 6 L94 40 Z" fill="#e5954f"/>
    <path d="M34 50 L42 18 L60 38 Z" fill="#f6c196"/>
    <path d="M136 50 L128 18 L110 38 Z" fill="#f6c196"/>
    <ellipse cx="86" cy="70" rx="64" ry="54" fill="url(#fur)"/>
    <path d="M26 128 C40 112 128 112 144 128 L150 160 L20 160 Z" fill="#c9702f"/>
    <path d="M58 36 L66 50 L76 38 L86 52 L96 38 L108 50 L114 34" fill="none" stroke="#9f5427" stroke-width="5" stroke-linecap="round"/>
    <ellipse cx="60" cy="76" rx="10" ry="12" fill="#15233c"/>
    <ellipse cx="112" cy="76" rx="10" ry="12" fill="#15233c"/>
    <ellipse cx="58" cy="72" rx="3" ry="4" fill="#f7f2df"/>
    <ellipse cx="110" cy="72" rx="3" ry="4" fill="#f7f2df"/>
    <path d="M78 92 L86 88 L94 92 L86 100 Z" fill="#f4b39d"/>
    <path d="M86 100 C82 108 74 108 70 104 M86 100 C90 108 98 108 102 104" fill="none" stroke="#6e3b1d" stroke-width="3" stroke-linecap="round"/>
    <g stroke="#f7e6d2" stroke-width="2" stroke-linecap="round" opacity="0.75">
      <path d="M40 88 L8 82"/><path d="M40 96 L8 98"/><path d="M132 88 L164 82"/><path d="M132 96 L164 98"/>
    </g>
    <ellipse cx="52" cy="156" rx="24" ry="13" fill="#ee9c55"/>
    <ellipse cx="120" cy="156" rx="24" ry="13" fill="#ee9c55"/>
    <path d="M44 160 C44 168 60 168 60 160 M112 160 C112 168 128 168 128 160" fill="none" stroke="#9f5427" stroke-width="3" stroke-linecap="round"/>
  </g>
  <path d="M300 96 L640 28 L640 148 Z" fill="url(#beam)" opacity="0.55"/>
  <rect x="0" y="0" width="640" height="360" fill="none" stroke="#0a1220" stroke-width="2"/>
</svg>`;

const CAT_IMAGE_SRC = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(CAT_IMAGE_SVG)}`;

const CAT_PATCH_LABELS = [
  '夜空',
  '星点',
  '夜云',
  '月亮',
  '窗框',
  '远处楼',
  '窗棂',
  '月光',
  '木台',
  '猫耳',
  '猫脸',
  '尾巴',
  '木纹',
  '猫身',
  '猫爪',
  '夜色',
];

/** 橘猫窗台预设：内置 SVG 插画；字幕与注意力由编译器自动生成（示意）。 */
export const CAT_SCENARIO: LlmAnimationScenario = {
  id: 'cat',
  prompt: '窗台上有什么？它在看什么？',
  answer: '一只橘猫趴在窗台，望着窗外的满月。',
  image: { kind: 'src', src: CAT_IMAGE_SRC, alt: '窗台上的橘猫望着窗外的满月', name: '窗台上的橘猫' },
  imageName: '窗台上的橘猫',
  patchLabels: CAT_PATCH_LABELS,
};

export interface LlmAnimationPreset {
  id: 'lighthouse' | 'cat';
  label: string;
  scenario: LlmAnimationScenario;
}

export const PRESETS: readonly LlmAnimationPreset[] = [
  { id: 'lighthouse', label: '月夜灯塔', scenario: LIGHTHOUSE_SCENARIO },
  { id: 'cat', label: '橘猫窗台', scenario: CAT_SCENARIO },
];

export const DEFAULT_SCENARIO: LlmAnimationScenario = LIGHTHOUSE_SCENARIO;
