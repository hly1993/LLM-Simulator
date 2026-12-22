import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState } from '../../engine/types';
import type { LlmClient } from '../../llm/client';
import { localSuggestions } from '../../llm/client';
import type { Suggestion } from '../../llm/contract';
import { buildSuggestRequest, curateSuggestions } from '../../llm/request';

export interface UseSuggestionsOptions {
  client: LlmClient | null;
  state: GameState;
  enabled: boolean;
  draft: string;
}

export interface UseSuggestions {
  status: 'idle' | 'loading' | 'ready';
  suggestions: Suggestion[];
  rejected: Suggestion[];
  source: 'llm' | 'script' | null;
  reload(): void;
  dismiss(id: string): void;
}

/**
 * 建议回复（规格 §6.6/§12.5）：
 * - 无 key / 关掉辅助 → 立刻用确定性本地候选，不发请求；
 * - 有 key → 异步请求，loading 期间不阻塞输入；
 * - 采纳前跑 `matchClaims` 二次校验：没有命中已接地事实的建议默认不展示。
 */
export function useSuggestions(options: UseSuggestionsOptions): UseSuggestions {
  const { client, state, enabled, draft } = options;
  const [status, setStatus] = useState<UseSuggestions['status']>('idle');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [rejected, setRejected] = useState<Suggestion[]>([]);
  const [source, setSource] = useState<UseSuggestions['source']>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [reloadState, setReloadState] = useState({ key: '', page: 0 });
  const seq = useRef(0);

  // 回合键：步数/用户轮 + 撤回计数 + 上下文/记忆/失效事实版本。
  // 撤回不推进 step，但会恢复这些结构，必须触发一次建议刷新（F-04）。
  const contextKey = state.context.slots
    .map(
      (slot) =>
        `${slot.id}:${slot.createdStep}:${slot.stale ? 's' : ''}:${slot.focused ? 'f' : ''}:${slot.trustRevealed ? 't' : ''}`,
    )
    .join('|');
  const memoryKey = state.memory.notes
    .map((note) => `${note.id}:${note.fidelity}:${note.factIds.length}`)
    .join('|');
  const requestKey = `${state.step}:${state.userTurns.length}:${state.undo.count}:${contextKey}:${memoryKey}:${state.invalidatedFacts.join(',')}`;
  const localPage = reloadState.key === requestKey ? reloadState.page : 0;

  // 新回合/撤回后清空「已忽略」：建议 id 会复用，不能永久隐藏下一回合的新内容（F-03）。
  useEffect(() => {
    setDismissed([]);
  }, [requestKey]);

  useEffect(() => {
    seq.current += 1;
    const currentSeq = seq.current;
    const request = buildSuggestRequest(state, draft);

    const local = (): void => {
      const curated = curateSuggestions(localSuggestions(request, localPage), state);
      if (currentSeq !== seq.current) return;
      setSuggestions(curated.accepted);
      setRejected(curated.rejected);
      setSource('script');
      setStatus('ready');
    };

    if (!enabled || !client) {
      local();
      return;
    }

    setStatus('loading');
    client
      .suggestReply(request)
      .then((result) => {
        if (currentSeq !== seq.current) return;
        if (result.source === 'script') {
          local();
          return;
        }
        const curated = curateSuggestions(result.suggestions, state);
        if (curated.accepted.length === 0) {
          const fallback = curateSuggestions(localSuggestions(request, localPage), state);
          setSuggestions(fallback.accepted);
          setRejected([...curated.rejected, ...fallback.rejected]);
          setSource('script');
        } else {
          setSuggestions(curated.accepted);
          setRejected(curated.rejected);
          setSource(result.source);
        }
        setStatus('ready');
      })
      .catch(() => {
        if (currentSeq !== seq.current) return;
        local();
      });
    // 只在「回合/用户轮」变化时刷新；草稿逐字变化不触发请求。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, enabled, requestKey, reloadState]);

  const dismiss = useCallback((id: string): void => {
    setDismissed((current) => (current.includes(id) ? current : [...current, id]));
  }, []);

  const reload = useCallback((): void => {
    setDismissed([]);
    setReloadState((current) => ({
      key: requestKey,
      page: (current.key === requestKey ? current.page : 0) + 1,
    }));
  }, [requestKey]);

  return {
    status,
    suggestions: suggestions.filter((item) => !dismissed.includes(item.id)),
    rejected,
    source,
    reload,
    dismiss,
  };
}
