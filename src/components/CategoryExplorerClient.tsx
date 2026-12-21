"use client";

import { useState, useMemo, useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { Bookmark, Check, Copy, Search, X } from "lucide-react";
import type { CategoryEntry, CategorySummary } from "@/lib/word-of-day";
import { foldTurkish, toTermSlug } from "@/lib/turkish";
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
  const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [remoteEntries, setRemoteEntries] = useState<CategoryEntry[] | null>(null);

  const isLargeCategory = category.count > entries.length;
  const activeSearchOrLetter = Boolean(searchQuery.trim() || selectedLetter !== "ALL");

  useEffect(() => {
    if (!isLargeCategory || !activeSearchOrLetter) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (searchQuery.trim()) params.set("q", searchQuery.trim());
        if (selectedLetter !== "ALL") params.set("letter", selectedLetter);
        params.set(
          "sort",
          sortBy === "alpha-en" ? "en" : sortBy === "alpha-tr" ? "tr" : "popularity"
        );
        params.set("limit", "160");
        const res = await fetch(
          `/api/category/${encodeURIComponent(category.slug)}?${params.toString()}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { entries?: CategoryEntry[] };
        if (Array.isArray(data.entries)) {
          setRemoteEntries(data.entries);
        }
      } catch {
        // ignore abort
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isLargeCategory, activeSearchOrLetter, searchQuery, selectedLetter, sortBy, category.slug]);

  const activeRemoteEntries =
    isLargeCategory && activeSearchOrLetter ? remoteEntries : null;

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
    const counts = new Map<string, number>();
    for (const entry of entries) {
      const letter = getInitialLetter(entry.en);
      if (letter) {
        counts.set(letter, (counts.get(letter) ?? 0) + 1);
      }
    }
    return counts;
  }, [entries]);

  const sourceList = activeRemoteEntries ?? entries;

  const hasAnyExample = useMemo(
    () => sourceList.some((entry) => Boolean(entry.exampleEn && entry.exampleTr)),
    [sourceList]
  );

  const foldedQuery = useMemo(() => foldTurkish(searchQuery), [searchQuery]);

  const filteredEntries = useMemo(() => {
    if (activeRemoteEntries) {
      return activeRemoteEntries;
    }

    let list = entries;

    if (selectedLetter !== "ALL") {
      list = list.filter(
        (entry) => getInitialLetter(entry.en) === selectedLetter
      );
    }

    if (foldedQuery) {
      list = list.filter(
        (entry) =>
          foldTurkish(entry.en).includes(foldedQuery) ||
          foldTurkish(entry.tr).includes(foldedQuery) ||
          (entry.exampleEn &&
            foldTurkish(entry.exampleEn).includes(foldedQuery)) ||
          (entry.exampleTr &&
            foldTurkish(entry.exampleTr).includes(foldedQuery))
      );
    }

    const sorted = [...list];
    if (sortBy === "alpha-en") {
      sorted.sort((a, b) => a.en.localeCompare(b.en, "en"));
    } else if (sortBy === "alpha-tr") {
      sorted.sort((a, b) => a.tr.localeCompare(b.tr, "tr"));
    } else {
      sorted.sort(
        (a, b) => b.popularity - a.popularity || a.en.localeCompare(b.en, "en")
      );
    }

    return sorted;
  }, [activeRemoteEntries, entries, selectedLetter, foldedQuery, sortBy]);

  const visibleEntries = useMemo(
    () => filteredEntries.slice(0, visibleLimit),
    [filteredEntries, visibleLimit]
  );

  const hasMore = filteredEntries.length > visibleEntries.length;

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setVisibleLimit(PAGE_STEP);
  };

  const handleSelectLetter = (letter: string) => {
    setSelectedLetter((current) =>
      current === letter && letter !== "ALL" ? "ALL" : letter
    );
    setVisibleLimit(PAGE_STEP);
  };

  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedLetter("ALL");
    setRemoteEntries(null);
    setVisibleLimit(PAGE_STEP);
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
                onClick={() => setSortBy("popularity")}
              >
                Popülerlik
              </button>
              <button
                type="button"
                className={`dir-tab ${sortBy === "alpha-en" ? "dir-tab-active" : ""}`}
                onClick={() => setSortBy("alpha-en")}
              >
                A–Z (EN)
              </button>
              <button
                type="button"
                className={`dir-tab ${sortBy === "alpha-tr" ? "dir-tab-active" : ""}`}
                onClick={() => setSortBy("alpha-tr")}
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
      <section className="dict-section" aria-label={`${category.nameTr} maddeleri`}>
        <div className="dict-section-header">
          <h2 className="dict-section-title">
            <span>{category.nameTr}</span>
            {selectedLetter !== "ALL" ? (
              <span className="cat-badge">{selectedLetter}</span>
            ) : null}
          </h2>
          <span className="dict-count tabular-nums">
            {filteredEntries.length === entries.length
              ? `${entries.length} madde`
              : `${filteredEntries.length} / ${entries.length} madde`}
          </span>
        </div>

        {filteredEntries.length === 0 ? (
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
                          {String(index + 1).padStart(2, "0")}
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
                              href={`/cevir/${toTermSlug(entry.en)}`}
                              prefetch={true}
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
                              href={`/cevir/${toTermSlug(trCleanTarget)}`}
                              prefetch={true}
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

            {hasMore ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.55rem",
                  marginTop: "1.15rem",
                }}
              >
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setVisibleLimit((prev) => prev + PAGE_STEP)}
                >
                  Daha fazla göster (
                  {Math.min(PAGE_STEP, filteredEntries.length - visibleEntries.length)}
                  )
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setVisibleLimit(filteredEntries.length)}
                >
                  Tümünü göster ({filteredEntries.length})
                </button>
              </div>
            ) : null}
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
                  prefetch={true}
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
