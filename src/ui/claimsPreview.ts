import { COST } from '../engine/constants';
import { collectGrounding } from '../engine/grounding';
import { matchClaims } from '../engine/lexicon';
import type { GameState } from '../engine/types';
import type { ClaimPreviewView } from './components/Composer';

/** 输入框下方的实时识别预览（纯本地，零延迟）。 */
export function previewClaims(state: GameState, text: string): ClaimPreviewView {
  const trimmed = text.trim();
  const report = matchClaims(trimmed, state.level, state.invalidatedFacts);
  const ground = collectGrounding(state.context, state.memory, state.invalidatedFacts);
  const labelOf = (id: string): string =>
    state.level.facts.find((fact) => fact.id === id)?.label ?? id;
  return {
    asserted: report.assertedFacts.map((factId) => ({
      factId,
      label: labelOf(factId),
      ground: ground.get(factId) ?? 'none',
    })),
    unverified: report.unverifiedText,
    denied: report.deniedFacts.map(labelOf),
    tokenCost:
      trimmed.length === 0
        ? 0
        : COST.speak.base + Math.ceil(trimmed.length * COST.speak.perChar),
    length: trimmed.length,
  };
}
