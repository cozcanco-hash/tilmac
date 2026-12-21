"use client";

import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import { Search, X, ArrowRight } from "lucide-react";
import type { AutocompleteItem } from "@/lib/dictionary";
import { toTermSlug } from "@/lib/turkish";

const TR_CHARS = ["ç", "ğ", "ı", "i", "ö", "ş", "ü"];
const RECENT_STORAGE_KEY = "tilmac:recent-searches:v1";

interface SearchBarProps {
  initialQuery?: string;
  autoFocus?: boolean;
}

export function SearchBar({
  initialQuery = "",
  autoFocus = false,
}: SearchBarProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState(initialQuery);
  const [items, setItems] = useState<AutocompleteItem[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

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
      const prev: string[] = raw ? JSON.parse(raw) : [];
      const next = [
        term,
        ...prev.filter((x) => x.toLowerCase() !== term.toLowerCase()),
      ].slice(0, 8);
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const navigateToTerm = useCallback(
    (term: string) => {
      const clean = term.trim();
      if (!clean) return;
      setOpen(false);
      saveRecentSearch(clean);
      router.push(`/cevir/${toTermSlug(clean)}`);
    },
    [router, saveRecentSearch]
  );

  // Debounced autocomplete fetch with client-side memory cache
  const cacheRef = useRef<Map<string, AutocompleteItem[]>>(new Map());

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 1) {
      setItems([]);
      setActiveIndex(-1);
      return;
    }

    const key = trimmed.toLowerCase();
    const cached = cacheRef.current.get(key);
    if (cached) {
      setItems(cached);
      setActiveIndex(-1);
      return;
    }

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
        cacheRef.current.set(key, list);
        setItems(list);
        setActiveIndex(-1);
      } catch {
        // Aborted or offline
      }
    }, 110);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (activeIndex >= 0 && items[activeIndex]) {
      navigateToTerm(items[activeIndex].term);
    } else {
      navigateToTerm(query);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open || items.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
    } else if (e.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  const insertTrChar = (ch: string) => {
    const el = inputRef.current;
    if (!el) {
      setQuery((prev) => prev + ch);
      return;
    }
    const start = el.selectionStart ?? query.length;
    const end = el.selectionEnd ?? query.length;
    const updated = query.slice(0, start) + ch + query.slice(end);
    setQuery(updated);
    setOpen(true);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + ch.length, start + ch.length);
    });
  };

  return (
    <div className="search-shell" ref={containerRef}>
      <form
        onSubmit={handleSubmit}
        className="search-form"
        role="search"
        aria-label="Türkçe İngilizce Çift Yönlü Sözlük Araması"
      >
        <span className="search-icon-wrap" aria-hidden="true">
          <Search size={19} />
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
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Türkçe veya İngilizce kelime, deyim, terim yazın... (ör. tahliye, run, clearance)"
          className="search-input"
          aria-autocomplete="list"
          aria-controls="autocomplete-listbox"
        />

        {query ? (
          <button
            type="button"
            id="dictionary-clear-btn"
            className="search-clear-btn"
            onClick={() => {
              setQuery("");
              setItems([]);
              inputRef.current?.focus();
            }}
            aria-label="Aramayı temizle"
          >
            <X size={17} />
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
        >
          <span>Çevir</span>
          <ArrowRight size={16} />
        </button>
      </form>

      <div className="tr-char-bar" aria-label="Türkçe karakter tuşları">
        <span className="tr-char-label">Türkçe harfler:</span>
        {TR_CHARS.map((ch) => (
          <button
            key={ch}
            type="button"
            id={`tr-char-${ch}`}
            className="tr-char-key"
            onClick={() => insertTrChar(ch)}
          >
            {ch}
          </button>
        ))}
      </div>

      {open && items.length > 0 ? (
        <div
          id="autocomplete-listbox"
          role="listbox"
          className="autocomplete-panel"
        >
          {items.map((item, idx) => (
            <button
              key={`${item.lang}-${item.term}-${idx}`}
              type="button"
              role="option"
              aria-selected={idx === activeIndex}
              className={`ac-item ${idx === activeIndex ? "ac-item-active" : ""}`}
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => navigateToTerm(item.term)}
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
          ))}
        </div>
      ) : null}
    </div>
  );
}
