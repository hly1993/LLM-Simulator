import type { KeyboardEvent, ReactNode } from 'react';

export interface TabDefinition<T extends string> {
  id: T;
  label: ReactNode;
  className?: string;
  testId?: string;
  title?: string;
  disabled?: boolean;
  dataLocked?: boolean;
}

export interface TabListProps<T extends string> {
  idPrefix: string;
  label: string;
  tabs: readonly TabDefinition<T>[];
  selected: T | null;
  onSelect: (id: T) => void;
  className?: string;
  testId?: string;
}

export function TabList<T extends string>({
  idPrefix,
  label,
  tabs,
  selected,
  onSelect,
  className,
  testId,
}: TabListProps<T>): JSX.Element {
  const enabledTabs = tabs.filter((tab) => !tab.disabled);
  const focusableId = selected && enabledTabs.some((tab) => tab.id === selected)
    ? selected
    : enabledTabs[0]?.id;

  const moveFocus = (currentId: T, key: string): void => {
    if (enabledTabs.length === 0) return;
    const currentIndex = enabledTabs.findIndex((tab) => tab.id === currentId);
    let nextIndex = currentIndex < 0 ? 0 : currentIndex;
    if (key === 'Home') nextIndex = 0;
    else if (key === 'End') nextIndex = enabledTabs.length - 1;
    else if (key === 'ArrowRight') nextIndex = (nextIndex + 1) % enabledTabs.length;
    else if (key === 'ArrowLeft') {
      nextIndex = (nextIndex - 1 + enabledTabs.length) % enabledTabs.length;
    } else return;

    const next = enabledTabs[nextIndex];
    if (!next) return;
    onSelect(next.id);
    document.getElementById(`${idPrefix}-${next.id}`)?.focus();
  };

  return (
    <div className={className} role="tablist" aria-label={label} data-testid={testId}>
      {tabs.map((tab) => {
        const id = `${idPrefix}-${tab.id}`;
        return (
          <button
            key={tab.id}
            id={id}
            type="button"
            role="tab"
            aria-selected={selected === tab.id}
            aria-controls={`${idPrefix}-panel`}
            aria-disabled={tab.disabled === true}
            tabIndex={focusableId === tab.id ? 0 : -1}
            className={tab.className}
            title={tab.title}
            data-testid={tab.testId}
            data-locked={tab.dataLocked === undefined ? undefined : String(tab.dataLocked)}
            onClick={() => {
              if (!tab.disabled) onSelect(tab.id);
            }}
            onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              event.stopPropagation();
              moveFocus(tab.id, event.key);
            }}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
