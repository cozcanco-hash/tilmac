"use client";

import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useTransition,
  useSyncExternalStore,
  useMemo,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import { Search, X, ArrowRight, Clock } from "lucide-react";
import type { AutocompleteItem } from "@/lib/dictionary";
import { lookupText, sameSpelling, termPath } from "@/lib/turkish";

const TR_CHARS = ["ç", "ğ", "ı", "ö", "ş", "ü"];
const RECENT_STORAGE_KEY = "tilmac:recent-searches:v1";
const RECENT_UPDATED_EVENT = "tilmac:recent-searches-updated";
const EMPTY_RECENT: string[] = [];

let cachedRawRecent: string | null = null;
let cachedRecentList: string[] = EMPTY_RECENT;

function getRecentSnapshot(): string[] {
  if (typeof window === "undefined") return EMPTY_RECENT;
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (raw === cachedRawRecent) return cachedRecentList;
    cachedRawRecent = raw;
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    cachedRecentList = Array.isArray(parsed)
      ? parsed.filter(
          (x): x is string => typeof x === "string" && x.trim().length > 0
        )
      : EMPTY_RECENT;
    return cachedRecentList;
  } catch {
    return EMPTY_RECENT;
  }
}

function getRecentServerSnapshot(): string[] {
  return EMPTY_RECENT;
}

function subscribeRecent(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(RECENT_UPDATED_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(RECENT_UPDATED_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

interface SearchBarProps {
  initialQuery?: string;
  autoFocus?: boolean;
}

type DropdownOption =
  | { key: string; kind: "sentence"; term: string }
  | { key: string; kind: "autocomplete"; term: string; item: AutocompleteItem }
  | { key: string; kind: "recent"; term: string };

export function SearchBar({
  initialQuery = "",
  autoFocus = false,
}: SearchBarProps) {
  return (
    <SearchBarInner
      key={initialQuery}
      initialQuery={initialQuery}
      autoFocus={autoFocus}
    />
  );
}

function SearchBarInner({
  initialQuery,
  autoFocus,
}: Required<SearchBarProps>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const cacheRef = useRef<Map<string, AutocompleteItem[]>>(new Map());

  const [query, setQuery] = useState(initialQuery);
  const [items, setItems] = useState<AutocompleteItem[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const recentSearches = useSyncExternalStore(
    subscribeRecent,
    getRecentSnapshot,
    getRecentServerSnapshot
  );

  // Global "/" and Cmd/Ctrl+K keyboard shortcut to focus search bar
  useEffect(() => {
    const onGlobalKeyDown = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (!isEditable && e.key === "/") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const saveRecentSearch = useCallback((term: string) => {
    try {
      const raw = localStorage.getItem(RECENT_STORAGE_KEY);
      const prev: string[] = raw ? (JSON.parse(raw) as string[]) : [];
      const next = [
        term,
        ...prev.filter((x) => x.toLowerCase() !== term.toLowerCase()),
      ].slice(0, 8);
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(RECENT_UPDATED_EVENT));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const clearRecentSearches = useCallback(() => {
    try {
      localStorage.removeItem(RECENT_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent(RECENT_UPDATED_EVENT));
    } catch {
      // Ignore
    }
    setActiveIndex(-1);
    inputRef.current?.focus();
  }, []);

  const navigateToTerm = useCallback(
    (term: string, lang?: "en" | "tr") => {
      const clean = lookupText(term);
      if (!clean) return;
      setOpen(false);
      setActiveIndex(-1);
      saveRecentSearch(clean);
      startTransition(() => {
        router.push(termPath(clean, lang));
      });
    },
    [router, saveRecentSearch]
  );

  const updateQuery = useCallback((nextValue: string) => {
    setQuery(nextValue);
    setActiveIndex(-1);
    const trimmed = nextValue.trim();
    if (trimmed.length < 1) {
      setItems([]);
      return;
    }
    setItems(cacheRef.current.get(trimmed) ?? []);
  }, []);

  // Debounced autocomplete fetch for uncached queries
  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 1) return;

    const key = trimmed;
    if (cacheRef.current.has(key)) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/autocomplete?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { items?: AutocompleteItem[] };
        const list = data.items ?? [];
        if (controller.signal.aborted) return;
        cacheRef.current.set(key, list);
        setItems(list);
        setActiveIndex(-1);
      } catch {
        // Aborted or offline
      }
    }, 100);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  const trimmedQuery = query.trim();
  const wordCount = useMemo(
    () => (trimmedQuery ? trimmedQuery.split(/\s+/).filter(Boolean).length : 0),
    [trimmedQuery]
  );
  const isSentenceMode = wordCount >= 3 && !items.some(
    item => sameSpelling(item.matchedForm ?? item.term, lookupText(trimmedQuery), item.lang)
  );

  const dropdownOptions = useMemo<DropdownOption[]>(() => {
    if (trimmedQuery.length === 0) {
      return recentSearches.map((term) => ({
        key: `recent-${term}`,
        kind: "recent",
        term,
      }));
    }
    const opts: DropdownOption[] = [];
    if (isSentenceMode) {
      opts.push({
        key: "sentence-analyze-action",
        kind: "sentence",
        term: trimmedQuery,
      });
    }
    items.forEach((item, idx) => {
      opts.push({
        key: `ac-${item.lang}-${item.term}-${idx}`,
        kind: "autocomplete",
        term: item.term,
        item,
      });
    });
    return opts;
  }, [trimmedQuery, recentSearches, isSentenceMode, items]);

  const showDropdown = open && dropdownOptions.length > 0;
  const isRecentDropdown =
    trimmedQuery.length === 0 && recentSearches.length > 0;

  useEffect(() => {
    if (showDropdown && activeIndex >= 0) {
      document.getElementById(`search-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
    }
  }, [showDropdown, activeIndex]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (showDropdown && activeIndex >= 0 && dropdownOptions[activeIndex]) {
      const selected = dropdownOptions[activeIndex];
      navigateToTerm(selected.term, selected.kind === "autocomplete" ? selected.item.lang : undefined);
    } else {
      navigateToTerm(query);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (!showDropdown || dropdownOptions.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % dropdownOptions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        prev <= 0 ? dropdownOptions.length - 1 : prev - 1
      );
    }
  };

  const insertTrChar = (ch: string) => {
    const el = inputRef.current;
    if (!el) {
      updateQuery(query + ch);
      setOpen(true);
      return;
    }
    const start = el.selectionStart ?? query.length;
    const end = el.selectionEnd ?? query.length;
    const updated = query.slice(0, start) + ch + query.slice(end);
    updateQuery(updated);
    setOpen(true);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + ch.length, start + ch.length);
    });
  };

  return (
    <div className="search-shell" ref={containerRef}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div className="search-field">
        <form
          onSubmit={handleSubmit}
          className={`search-form ${isPending ? "search-form-pending" : ""}`}
          data-pending={isPending ? "true" : undefined}
          role="search"
          aria-label="Türkçe İngilizce Çift Yönlü Sözlük Araması"
          aria-busy={isPending}
        >
          <span className="search-icon-wrap" aria-hidden="true">
            {isPending ? (
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="var(--text-primary)"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="9"
                  stroke="var(--border-strong)"
                  strokeOpacity="0.45"
                />
                <path d="M21 12a9 9 0 0 0-9-9">
                  <animateTransform
                    attributeName="transform"
                    type="rotate"
                    from="0 12 12"
                    to="360 12 12"
                    dur="0.7s"
                    repeatCount="indefinite"
                  />
                </path>
              </svg>
            ) : (
              <Search size={17} strokeWidth={1.8} />
            )}
          </span>

          <input
            id="dictionary-search-input"
            ref={inputRef}
            type="text"
            value={query}
            autoFocus={autoFocus}
            autoComplete="off"
            spellCheck={false}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              updateQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Kelime veya ifade ara"
            className="search-input"
            role="combobox"
            aria-label="Sözlükte ara"
            aria-activedescendant={showDropdown && activeIndex >= 0 ? `search-option-${activeIndex}` : undefined}
            aria-expanded={showDropdown}
            aria-autocomplete="list"
            aria-controls="autocomplete-listbox"
          />

          {query ? (
            <button
              type="button"
              id="dictionary-clear-btn"
              className="search-clear-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                updateQuery("");
                setOpen(true);
                inputRef.current?.focus();
              }}
              aria-label="Aramayı temizle"
            >
              <X size={16} strokeWidth={1.8} />
            </button>
          ) : (
            <kbd className="kbd-hint" aria-hidden="true">
              ⌘K
            </kbd>
          )}

          <button
            type="submit"
            id="dictionary-submit-btn"
            className="search-submit-btn"
            disabled={isPending}
          >
            <span>Ara</span>
            <ArrowRight size={14} strokeWidth={1.9} />
          </button>

          {isPending ? (
            <span className="search-pending-indicator" aria-hidden="true" />
          ) : null}
        </form>

        {showDropdown ? (
          <div
            id="autocomplete-listbox"
            role="listbox"
            className="autocomplete-panel"
          >
            {isRecentDropdown ? (
              <div className="ac-section-header">
                <span>Son Aramalar</span>
                <button
                  type="button"
                  className="ac-clear-btn"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={clearRecentSearches}
                >
                  Temizle
                </button>
              </div>
            ) : null}

            {dropdownOptions.map((option, idx) => {
              const isActive = idx === activeIndex;

              if (option.kind === "sentence") {
                return (
                  <button
                    key={option.key}
                    type="button"
                    id={`search-option-${idx}`}
                    role="option"
                    aria-selected={isActive}
                    className={`ac-sentence-action ${
                      isActive ? "ac-item-active" : ""
                    }`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => navigateToTerm(option.term)}
                  >
                    <span className="ac-left">
                      <span
                        style={{
                          fontFamily: "var(--font-geist-mono), monospace",
                          color: "var(--accent-primary)",
                          fontWeight: 600,
                        }}
                      >
                        ↵
                      </span>
                      <span>Cümle içindeki terim ve deyimleri çözümle</span>
                    </span>
                    <span className="mono-meta">{wordCount} kelime</span>
                  </button>
                );
              }

              if (option.kind === "recent") {
                return (
                  <button
                    key={option.key}
                    type="button"
                    id={`search-option-${idx}`}
                    role="option"
                    aria-selected={isActive}
                    className={`ac-item ${isActive ? "ac-item-active" : ""}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setQuery(option.term);
                      navigateToTerm(option.term);
                    }}
                  >
                    <span className="ac-left">
                      <Clock
                        size={13}
                        strokeWidth={1.75}
                        style={{ color: "var(--text-muted)", flexShrink: 0 }}
                      />
                      <span className="ac-term">{option.term}</span>
                    </span>
                    <span className="mono-meta">↵</span>
                  </button>
                );
              }

              const { item } = option;
              return (
                <button
                  key={option.key}
                  type="button"
                  id={`search-option-${idx}`}
                  role="option"
                  aria-selected={isActive}
                  className={`ac-item ${isActive ? "ac-item-active" : ""}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => navigateToTerm(item.term, item.lang)}
                >
                  <span className="ac-left">
                    <span
                      className={`lang-pill ${
                        item.lang === "en" ? "lang-pill-en" : "lang-pill-tr"
                      }`}
                    >
                      {item.lang}
                    </span>
                    <span className="ac-term">{item.term}</span>
                    <span className="pos-tag">{item.posAbbr}</span>
                  </span>

                  <span className="ac-right">
                    <span>{item.previewTarget}</span>
                    <span className="cat-badge">{item.categoryTr}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="tr-char-bar" aria-label="Türkçe karakter tuşları">
        <span className="tr-char-label">TR</span>
        {TR_CHARS.map((ch) => (
          <button
            key={ch}
            type="button"
            id={`tr-char-${ch}`}
            className="tr-char-key"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertTrChar(ch)}
            aria-label={`Türkçe harf ekle: ${ch}`}
          >
            {ch}
          </button>
        ))}
      </div>
    </div>
  );
}
