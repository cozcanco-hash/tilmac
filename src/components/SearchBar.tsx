"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import type { AutocompleteItem } from "@/lib/dictionary";
import { lookupText, MAX_TERM_LENGTH, termPath } from "@/lib/turkish";

interface SearchBarProps {
  initialQuery?: string;
  language?: "en" | "tr";
  autoFocus?: boolean;
  children?: React.ReactNode;
}

export function SearchBar({
  initialQuery = "",
  language,
  autoFocus = false,
  children,
}: SearchBarProps) {
  const router = useRouter();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(initialQuery);
  const [editing, setEditing] = useState(false);
  const [items, setItems] = useState<AutocompleteItem[]>([]);
  const [active, setActive] = useState(-1);
  const term = lookupText(query);
  const open = editing && items.length > 0;

  // Next keeps recent pages mounted. Restore each page's query when it
  // becomes hidden, so Back never shows the next search over old results.
  useLayoutEffect(() => {
    return () => {
      setQuery(initialQuery);
      setEditing(false);
      setActive(-1);
      setItems([]);
    };
  }, [initialQuery]);

  useEffect(() => {
    if (!editing || !term) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/autocomplete?q=${encodeURIComponent(term)}`, {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const { items } = await response.json();
        if (!controller.signal.aborted) setItems(items.slice(0, 4));
      } catch {
        // Translation is still available without suggestions.
      }
    }, 120);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, editing]);

  function close() {
    setEditing(false);
    setActive(-1);
  }

  function update(value: string) {
    if (lookupText(value) !== term) setItems([]);
    setQuery(value);
    setEditing(true);
    setActive(-1);
  }

  function translate(item?: AutocompleteItem) {
    const text = item?.term ?? term;
    if (pending) return;
    if (!text) {
      input.current?.focus();
      return;
    }
    const lang = item?.lang ?? (text === initialQuery ? language : undefined);
    close();
    setQuery(text);
    input.current?.blur();
    startTransition(() => router.push(termPath(text, lang)));
  }

  return (
    <>
      <div
        className="search-shell"
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) close();
        }}
      >
        <form
          className="search-form"
          role="search"
          aria-label="Türkçe ve İngilizce çeviri"
          aria-busy={pending}
          onSubmit={event => {
            event.preventDefault();
            translate(open ? items[active] : undefined);
          }}
        >
          <Search className="search-icon" size={19} strokeWidth={1.8} aria-hidden="true" />
          <input
            className="search-input"
            ref={input}
            maxLength={MAX_TERM_LENGTH}
            autoFocus={autoFocus}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder="Kelime veya ifade"
            aria-label="Çevrilecek kelime veya ifade"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-activedescendant={open && active >= 0 ? `${listId}-active}` : undefined}
            value={query}
            onFocus={() => {
              if (term !== lookupText(initialQuery)) setEditing(true);
            }}
            onChange={event => update(event.target.value)}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape") close();
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              if (!open) {
                setEditing(true);
                return;
              }
              event.preventDefault();
              setActive(index => event.key === "ArrowDown"
                ? (index + 1) % items.length
                : index <= 0 ? items.length - 1 : index - 1);
            }}
          />
          {query && (
            <button
              type="button"
              className="clear-btn"
              aria-label="Temizle"
              onMouseDown={event => event.preventDefault()}
              onClick={() => {
                update("");
                input.current?.focus();
              }}
            >
              <X size={17} />
            </button>
          )}
          <button
            className="search-submit-btn"
            type="submit"
            disabled={pending}
          >
            Çevir
          </button>
        </form>
        {open && (
          <div id={listId} role="listbox" aria-label="Çeviri önerileri" className="suggestions">
            {items.map((item, index) => (
              <button
                key={`${item.lang}-${item.term}`}
                type="button"
                id={`${listId}-index}`}
                role="option"
                tabIndex={-1}
                aria-selected={index === active}
                onMouseDown={event => event.preventDefault()}
                onClick={() => translate(item)}
              >
                <span lang={item.lang}>{item.term}</span>
                <span lang={item.lang === "en" ? "tr" : "en"}>{item.previewTarget}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {term === lookupText(initialQuery) && children}
    </>
  );
}
