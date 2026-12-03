import type { SuggestionMenuProps } from "@blocknote/react";
import { useEffect, useRef } from "react";

export interface WikiSuggestionItem {
  name: string;
  title: string;
  subtext?: string;
  group: string;
  kind: "character" | "note" | "new";
}

export function WikiSuggestionMenu({
  items,
  loadingState,
  selectedIndex,
  onItemClick,
}: SuggestionMenuProps<WikiSuggestionItem>) {
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const selected = list.querySelector<HTMLElement>("[data-selected='true']");
    selected?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex, items.length]);

  useEffect(() => {
    const handleTab = (event: KeyboardEvent) => {
      if (
        event.key === "Tab" &&
        !event.shiftKey &&
        items.length > 0 &&
        onItemClick
      ) {
        event.preventDefault();
        event.stopPropagation();
        onItemClick(items[selectedIndex ?? 0]);
      }
    };
    document.addEventListener("keydown", handleTab, true);
    return () => document.removeEventListener("keydown", handleTab, true);
  }, [items, selectedIndex, onItemClick]);

  if (loadingState === "loading-initial" && items.length === 0) {
    return (
      <div className="wiki-picker wiki-picker-loading" role="status">
        Reading the index…
      </div>
    );
  }

  if (items.length === 0) return null;

  let lastGroup = "";
  return (
    <div
      className="wiki-picker"
      id="bn-suggestion-menu"
      role="listbox"
      aria-label="Insert a wiki link"
      ref={listRef}
    >
      {items.map((item, index) => {
        const showGroup = item.group !== lastGroup;
        lastGroup = item.group;
        const isSelected = index === selectedIndex;
        return (
          <div key={`${item.kind}-${item.name}-${index}`}>
            {showGroup ? <p className="wiki-picker-group">{item.group}</p> : null}
            <button
              type="button"
              id={`bn-suggestion-menu-item-${index}`}
              role="option"
              aria-selected={isSelected}
              data-selected={isSelected}
              className={
                isSelected ? "wiki-picker-item is-selected" : "wiki-picker-item"
              }
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onItemClick?.(item)}
            >
              <span className={`wiki-picker-mark wiki-picker-mark-${item.kind}`}>
                {item.kind === "character" ? "C" : item.kind === "note" ? "N" : "+"}
              </span>
              <span className="wiki-picker-copy">
                <span className="wiki-picker-title">{item.title}</span>
                {item.subtext ? (
                  <span className="wiki-picker-subtext">{item.subtext}</span>
                ) : null}
              </span>
            </button>
          </div>
        );
      })}
      <p className="wiki-picker-hint">Enter or Tab to set the link · Esc to dismiss</p>
    </div>
  );
}
