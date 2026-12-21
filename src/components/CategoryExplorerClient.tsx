"use client";

import { useState, useMemo, useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { Bookmark, Check, Copy, Search, X } from "lucide-react";
import type { CategoryEntry, CategorySummary } from "@/lib/word-of-day";
import { foldTurkish, termPath } from "@/lib/turkish";
import { PronounceButton } from "./PronounceButton";
import {
  readSavedWords,
  subscribeSavedWords,
  toggleSavedWord,
  type SavedWordItem,
} from "./SiteHeader";

type SortMode = "popularity" | "alpha-en" | "alpha-tr";

interface SiblingCategory {
  slug: string;
  nameTr: string;
  count: number;
}

interface CategoryExplorerClientProps {
  category: CategorySummary;
  entries: CategoryEntry[];
  siblingCategories?: SiblingCategory[];
}

const ALPHABET = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
  "M",
  "N",
  "O",
  "P",
  "Q",
  "R",
  "S",
  "T",
  "U",
  "V",
  "W",
  "X",
  "Y",
  "Z",
] as const;

const PAGE_STEP = 80;

const EMPTY_SAVED_SERVER: SavedWordItem[] = [];
function getSavedServer(): SavedWordItem[] {
  return EMPTY_SAVED_SERVER;
}

function stripClarification(term: string): string {
  return term.replace(/\s*\([^)]*\)\s*/g, "").split("/")[0].trim() || term.trim();
}

function getInitialLetter(term: string): string {
  const folded = foldTurkish(term);
  const first = folded.charAt(0).toUpperCase();
  return first >= "A" && first <= "Z" ? first : "";
}

export function CategoryExplorerClient({
  category,
  entries,
  siblingCategories = [],
}: CategoryExplorerClientProps) {
  return (
    <CategoryExplorerInner
      key={category.slug}
      category={category}
      entries={entries}
      siblingCategories={siblingCategories}
    />
  );
}

function CategoryExplorerInner({
  category,
  entries,
  siblingCategories = [],
}: CategoryExplorerClientProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedLetter, setSelectedLetter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<SortMode>("popularity");
  const [showExamples, setShowExamples] = useState(true);
  const [offset, setOffset] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState<{
    url: string; entries: CategoryEntry[]; totalMatched: number; error?: boolean;
  } | null>(null);

  const params = new URLSearchParams({
    sort: sortBy === "alpha-en" ? "en" : sortBy === "alpha-tr" ? "tr" : "popularity",
    limit: String(PAGE_STEP),
    offset: String(offset),
  });
  if (searchQuery.trim()) params.set("q", searchQuery.trim());
  if (selectedLetter !== "ALL") params.set("letter", selectedLetter);
  const initial = !offset && !searchQuery.trim() && selectedLetter === "ALL" && sortBy === "popularity";
  const url = initial ? "" : `/api/category/${encodeURIComponent(category.slug)}?${params}`;
  const current = page?.url === url ? page : null;
  const loading = !!url && !current;
  const visibleEntries = initial ? entries.slice(0, PAGE_STEP) : current?.entries ?? [];
  const total = initial ? category.count : current?.totalMatched ?? 0;
  const last = Math.max(0, (Math.ceil(total / PAGE_STEP) - 1) * PAGE_STEP);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("Category request failed");
        const data = await response.json();
        if (!controller.signal.aborted) {
          setPage({ url, entries: data.entries, totalMatched: data.totalMatched });
        }
      } catch {
        if (!controller.signal.aborted) setPage({ url, entries: [], totalMatched: 0, error: true });
      }
    }, searchQuery && !offset ? 160 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, searchQuery, offset, retry]);

  const savedList = useSyncExternalStore(
    subscribeSavedWords,
    readSavedWords,
    getSavedServer
  );

  const savedIds = useMemo(
    () => new Set(savedList.map((w) => w.id)),
    [savedList]
  );

  const letterCounts = useMemo(() => {
    if (category.letterCounts) return new Map(Object.entries(category.letterCounts));
    const counts = new Map<string, number>();
    for (const entry of entries) {
      const letter = getInitialLetter(entry.en);
      if (letter) {
        counts.set(letter, (counts.get(letter) ?? 0) + 1);
      }
    }
    return counts;
  }, [entries, category.letterCounts]);

  const hasAnyExample = visibleEntries.some(entry => entry.exampleEn && entry.exampleTr);
  const changeSort = (sort: SortMode) => {
    setSortBy(sort);
    setOffset(0);
  };
  const changePage = (next: number) => {
    setOffset(next);
    document.getElementById("category-results")?.scrollIntoView({ block: "start" });
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setOffset(0);
  };

  const handleSelectLetter = (letter: string) => {
    setSelectedLetter((current) =>
      current === letter && letter !== "ALL" ? "ALL" : letter
    );
    setOffset(0);
  };

  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedLetter("ALL");
    setPage(null);
    setOffset(0);
  };

  const handleCopy = async (entry: CategoryEntry) => {
    try {
      await navigator.clipboard.writeText(`${entry.en} — ${entry.tr}`);
      setCopiedId(entry.id);
      setTimeout(() => {
        setCopiedId((current) => (current === entry.id ? null : current));
      }, 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleBookmark = (entry: CategoryEntry) => {
    toggleSavedWord({
      id: entry.id,
      sourceTerm: entry.en,
      sourceLang: "en",
      targetTerm: entry.tr,
      categoryTr: category.nameTr,
    });
  };

  return (
    <div>
      {/* Filter & Sort Controls */}
      <div className="filter-toolbar">
        <div className="filter-top-row">
          <div
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              flex: "1 1 240px",
              maxWidth: "360px",
            }}
          >
            <Search
              size={14}
              strokeWidth={1.8}
              style={{
                position: "absolute",
                left: "0.62rem",
                color: "var(--text-muted)",
                pointerEvents: "none",
              }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={`${category.nameTr} içinde ara...`}
              aria-label={`${category.nameTr} kategorisinde ara`}
              className="filter-inline-input"
              style={{
                width: "100%",
                paddingLeft: "2rem",
                paddingRight: searchQuery ? "1.9rem" : "0.65rem",
              }}
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                aria-label="Aramayı temizle"
                style={{
                  position: "absolute",
                  right: "0.35rem",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "22px",
                  height: "22px",
                  border: "none",
                  background: "transparent",
                  color: "var(--text-muted)",
                  cursor: "pointer",
                }}
              >
                <X size={13} strokeWidth={1.8} />
              </button>
            ) : null}
          </div>

          <div className="filter-inline-actions">
            <div
              className="direction-tabs"
              role="group"
              aria-label="Sıralama düzeni"
            >
              <button
                type="button"
                className={`dir-tab ${sortBy === "popularity" ? "dir-tab-active" : ""}`}
                onClick={() => changeSort("popularity")}
              >
                Popülerlik
              </button>
              <button
                type="button"
                className={`dir-tab ${sortBy === "alpha-en" ? "dir-tab-active" : ""}`}
                onClick={() => changeSort("alpha-en")}
              >
                A–Z (EN)
              </button>
              <button
                type="button"
                className={`dir-tab ${sortBy === "alpha-tr" ? "dir-tab-active" : ""}`}
                onClick={() => changeSort("alpha-tr")}
              >
                A–Z (TR)
              </button>
            </div>

            {hasAnyExample ? (
              <button
                type="button"
                className={`filter-toggle-btn ${showExamples ? "filter-toggle-btn-active" : ""}`}
                aria-pressed={showExamples}
                onClick={() => setShowExamples((prev) => !prev)}
              >
                Örnekler
              </button>
            ) : null}
          </div>
        </div>

        {/* Initial-Letter Filter Strip (Tümü, A-Z) */}
        <div
          className="atlas-alpha-strip"
          role="group"
          aria-label="Baş harf filtresi"
        >
          <button
            type="button"
            className={`atlas-alpha-btn ${selectedLetter === "ALL" ? "atlas-alpha-btn-active" : ""}`}
            onClick={() => handleSelectLetter("ALL")}
            style={{ padding: "0 0.55rem" }}
          >
            Tümü
          </button>
          {ALPHABET.map((letter) => {
            const count = letterCounts.get(letter) ?? 0;
            const isActive = selectedLetter === letter;
            return (
              <button
                key={letter}
                type="button"
                disabled={count === 0}
                className={`atlas-alpha-btn ${isActive ? "atlas-alpha-btn-active" : ""}`}
                onClick={() => handleSelectLetter(letter)}
                title={
                  count > 0
                    ? `${letter} harfi ile başlayan ${count} madde`
                    : `${letter} harfi ile başlayan madde yok`
                }
                style={
                  count === 0
                    ? { opacity: 0.34, cursor: "not-allowed" }
                    : undefined
                }
              >
                {letter}
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Table */}
      <section className="dict-section" id="category-results" aria-busy={loading} aria-label={`${category.nameTr} maddeleri`}>
        <div className="dict-section-header">
          <h2 className="dict-section-title">
            <span>{category.nameTr}</span>
            {selectedLetter !== "ALL" ? (
              <span className="cat-badge">{selectedLetter}</span>
            ) : null}
          </h2>
          <span className="dict-count tabular-nums" aria-live="polite">
            {loading ? "Yükleniyor…" : current?.error ? "Yüklenemedi" : total
              ? `${offset + 1}–${offset + visibleEntries.length} / ${total.toLocaleString("tr-TR")} madde`
              : "0 madde"}
          </span>
        </div>

        {loading ? <div className="skeleton-row" /> : current?.error ? (
          <div className="empty-card" role="alert">
            Liste yüklenemedi.{" "}
            <button type="button" className="icon-btn" onClick={() => { setPage(null); setRetry(retry + 1); }}>
              Tekrar dene
            </button>
          </div>
        ) : !visibleEntries.length ? (
          <div className="empty-card" style={{ marginTop: "1rem" }}>
            <p
              style={{
                fontSize: "0.92rem",
                color: "var(--text-secondary)",
                marginBottom: "0.85rem",
              }}
            >
              Seçili filtrelerle eşleşen madde bulunamadı.
            </p>
            <button
              type="button"
              className="icon-btn"
              onClick={handleResetFilters}
            >
              Filtreleri temizle
            </button>
          </div>
        ) : (
          <>
            <div className="dict-table-wrap">
              <table className="dict-table">
                <thead>
                  <tr>
                    <th className="col-rank">#</th>
                    <th className="col-term">İngilizce</th>
                    <th>Türkçe Karşılık</th>
                    <th className="col-actions">İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleEntries.map((entry, index) => {
                    const isSaved = savedIds.has(entry.id);
                    const isCopied = copiedId === entry.id;
                    const trCleanTarget = stripClarification(entry.tr);

                    return (
                      <tr key={entry.id}>
                        <td className="col-rank">
                          {String(offset + index + 1).padStart(2, "0")}
                        </td>
                        <td className="col-term">
                          <div
                            style={{
                              display: "flex",
                              alignItems: "baseline",
                              flexWrap: "wrap",
                              gap: "0.42rem",
                            }}
                          >
                            <Link
                              href={termPath(entry.en, "en")}
                              prefetch={false}
                              className="term-link"
                            >
                              {entry.en}
                            </Link>
                            <span className="pos-tag">{entry.enPosAbbr}</span>
                          </div>
                          {entry.enIpa ? (
                            <div
                              className="mono-meta"
                              style={{ marginTop: "0.14rem", fontSize: "0.74rem" }}
                            >
                              {entry.enIpa}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "baseline",
                              flexWrap: "wrap",
                              gap: "0.42rem",
                            }}
                          >
                            <Link
                              href={termPath(trCleanTarget, "tr")}
                              prefetch={false}
                              className="target-link"
                            >
                              {entry.tr}
                            </Link>
                            <span className="pos-tag">{entry.trPosAbbr}</span>
                          </div>

                          {showExamples && entry.exampleEn && entry.exampleTr ? (
                            <div className="example-block">
                              <div className="example-en">{entry.exampleEn}</div>
                              <div className="example-tr">{entry.exampleTr}</div>
                            </div>
                          ) : null}
                        </td>
                        <td className="col-actions">
                          <PronounceButton
                            text={entry.en}
                            locale="en-US"
                            compact
                          />
                          <button
                            type="button"
                            className="row-action-btn"
                            onClick={() => handleCopy(entry)}
                            title="Terimi kopyala"
                            aria-label={`${entry.en} karşılığını kopyala`}
                          >
                            {isCopied ? (
                              <Check
                                size={14}
                                strokeWidth={1.8}
                                style={{ color: "var(--emerald-ink)" }}
                              />
                            ) : (
                              <Copy size={14} strokeWidth={1.8} />
                            )}
                          </button>
                          <button
                            type="button"
                            className={`row-action-btn ${isSaved ? "row-action-saved" : ""}`}
                            onClick={() => handleBookmark(entry)}
                            title={
                              isSaved
                                ? "Kelime defterinden çıkar"
                                : "Kelime defterine kaydet"
                            }
                            aria-label={
                              isSaved
                                ? `${entry.en} kaydını defterden çıkar`
                                : `${entry.en} terimini deftere kaydet`
                            }
                            aria-pressed={isSaved}
                          >
                            <Bookmark
                              size={14}
                              strokeWidth={1.8}
                              fill={isSaved ? "currentColor" : "none"}
                            />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {total > PAGE_STEP && (
              <nav className="category-pages" aria-label="Kategori sayfaları">
                <button className="icon-btn" disabled={!offset} onClick={() => changePage(0)}>İlk</button>
                <button className="icon-btn" disabled={!offset} onClick={() => changePage(offset - PAGE_STEP)}>Önceki</button>
                <span>{offset / PAGE_STEP + 1} / {last / PAGE_STEP + 1}</span>
                <button className="icon-btn" disabled={offset >= last} onClick={() => changePage(offset + PAGE_STEP)}>Sonraki</button>
                <button className="icon-btn" disabled={offset >= last} onClick={() => changePage(last)}>Son</button>
              </nav>
            )}
          </>
        )}
      </section>

      {/* Quiet Sibling Categories Navigation */}
      {siblingCategories.length > 1 ? (
        <nav
          aria-label="Diğer uzmanlık kategorileri"
          style={{
            marginTop: "2.25rem",
            paddingTop: "1.25rem",
            borderTop: "1px solid var(--border-subtle)",
          }}
        >
          <div
            className="section-label"
            style={{ marginBottom: "0.7rem" }}
          >
            Diğer Kategoriler
          </div>
          <div className="category-chips">
            {siblingCategories.map((cat) => {
              const isCurrent = cat.slug === category.slug;
              return (
                <Link
                  key={cat.slug}
                  href={`/kategori/${cat.slug}`}
                  prefetch={false}
                  className={`cat-chip ${isCurrent ? "cat-chip-active" : ""}`}
                  aria-current={isCurrent ? "page" : undefined}
                >
                  <span>{cat.nameTr}</span>
                  <span className="cat-chip-count">{cat.count}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
