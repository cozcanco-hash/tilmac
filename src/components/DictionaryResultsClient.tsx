"use client";

import { useState, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowUpRight, Bookmark, Check, Copy, SlidersHorizontal } from "lucide-react";
import type { DictionarySearchResult, TranslationRow } from "@/lib/dictionary";
import { foldTurkish, termPath, toTermSlug } from "@/lib/turkish";
import type { RelatedTermItem } from "@/lib/word-of-day";
import { ContextAnalyzerPanel } from "./ContextAnalyzerPanel";
import { PronounceButton } from "./PronounceButton";
import {
  readSavedWords,
  subscribeSavedWords,
  toggleSavedWord,
  type SavedWordItem,
} from "./SiteHeader";

type DirectionFilter = "all" | "en-tr" | "tr-en";

type SentenceBreakdownEntry = {
  matchedText: string;
  canonicalTerm: string;
  lang: "tr" | "en";
  categoryTr: string;
  posAbbr: string;
  topTargets: string[];
  isCompound: boolean;
};

const EMPTY_SAVED_SERVER: SavedWordItem[] = [];
function getSavedServer(): SavedWordItem[] {
  return EMPTY_SAVED_SERVER;
}

interface DictionaryResultsClientProps {
  result: DictionarySearchResult;
  relatedTerms?: RelatedTermItem[];
}

function stripClarification(term: string): string {
  return term.replace(/\s*\([^)]*\)\s*/g, "").split("/")[0].trim();
}

export function DictionaryResultsClient({
  result,
  relatedTerms = [],
}: DictionaryResultsClientProps) {
  return (
    <DictionaryResultsInner
      key={`${result.normalizedFold}::${result.query}::${result.primaryLang}`}
      result={result}
      relatedTerms={relatedTerms}
    />
  );
}

function DictionaryResultsInner({
  result,
  relatedTerms = [],
}: DictionaryResultsClientProps) {
  const [expanded, setExpanded] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [direction, setDirection] = useState<DirectionFilter>("all");
  const [senseQuery, setSenseQuery] = useState<string>("");
  const [showExamples, setShowExamples] = useState<boolean>(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const savedList = useSyncExternalStore(
    subscribeSavedWords,
    readSavedWords,
    getSavedServer
  );

  const savedIds = useMemo(
    () => new Set(savedList.map((w) => w.id)),
    [savedList]
  );

  const sentenceBreakdown =
    (
      result as DictionarySearchResult & {
        sentenceBreakdown?: Array<SentenceBreakdownEntry>;
      }
    ).sentenceBreakdown ?? [];
  const hasSentenceBreakdown = sentenceBreakdown.length > 0;

  const hasBothDirections =
    (result.enToTr.length > 0 || result.compoundsEnToTr.length > 0) &&
    (result.trToEn.length > 0 || result.compoundsTrToEn.length > 0);

  const directionRows = useMemo(() => {
    const list: TranslationRow[] = [];
    if (direction !== "tr-en") {
      list.push(...result.enToTr, ...result.compoundsEnToTr);
    }
    if (direction !== "en-tr") {
      list.push(...result.trToEn, ...result.compoundsTrToEn);
    }
    return list;
  }, [direction, result]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of directionRows) {
      counts.set(row.categorySlug, (counts.get(row.categorySlug) ?? 0) + 1);
    }
    return counts;
  }, [directionRows]);

  const visibleCategories = useMemo(
    () =>
      result.availableCategories.filter(
        (cat) => (categoryCounts.get(cat.slug) ?? 0) > 0
      ),
    [result.availableCategories, categoryCounts]
  );

  const effectiveCategory =
    selectedCategory !== "all" && !categoryCounts.has(selectedCategory)
      ? "all"
      : selectedCategory;

  const foldedSenseQuery = useMemo(
    () => foldTurkish(senseQuery),
    [senseQuery]
  );

  const filterRows = useMemo(() => {
    return (rows: TranslationRow[]) => {
      let next =
        effectiveCategory === "all"
          ? rows
          : rows.filter((r) => r.categorySlug === effectiveCategory);

      if (foldedSenseQuery) {
        next = next.filter(
          (r) =>
            foldTurkish(r.sourceTerm).includes(foldedSenseQuery) ||
            foldTurkish(r.targetTerm).includes(foldedSenseQuery) ||
            foldTurkish(r.categoryTr).includes(foldedSenseQuery) ||
            (r.exampleEn &&
              foldTurkish(r.exampleEn).includes(foldedSenseQuery)) ||
            (r.exampleTr && foldTurkish(r.exampleTr).includes(foldedSenseQuery))
        );
      }
      return next;
    };
  }, [effectiveCategory, foldedSenseQuery]);

  const enToTrFiltered =
    direction === "tr-en" ? [] : filterRows(result.enToTr);
  const trToEnFiltered =
    direction === "en-tr" ? [] : filterRows(result.trToEn);
  const compEnToTrFiltered =
    direction === "tr-en" ? [] : filterRows(result.compoundsEnToTr);
  const compTrToEnFiltered =
    direction === "en-tr" ? [] : filterRows(result.compoundsTrToEn);

  const visibleFilteredCount =
    enToTrFiltered.length +
    trToEnFiltered.length +
    compEnToTrFiltered.length +
    compTrToEnFiltered.length;

  const hasAnyExample = useMemo(
    () => directionRows.some((r) => Boolean(r.exampleEn && r.exampleTr)),
    [directionRows]
  );

  const handleCopy = async (row: TranslationRow) => {
    try {
      await navigator.clipboard.writeText(
        `${row.sourceTerm} — ${row.targetTerm}`
      );
      setCopiedId(row.id);
      setTimeout(() => {
        setCopiedId((current) => (current === row.id ? null : current));
      }, 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleBookmark = (row: TranslationRow) => {
    toggleSavedWord({
      id: row.id,
      sourceTerm: row.sourceTerm,
      sourceLang: row.sourceLang,
      targetTerm: row.targetTerm,
      categoryTr: row.categoryTr,
    });
  };

  const hasEnglishHeadword = result.primaryLang === "en";
  const hasTurkishHeadword = result.primaryLang === "tr";
  const direct = hasTurkishHeadword ? trToEnFiltered : enToTrFiltered;
  const preview = direct.slice(0, 3);
  const remaining = visibleFilteredCount - preview.length;
  const filtering = effectiveCategory !== "all" || !!foldedSenseQuery || direction !== "all";
  const showRest = expanded || filtering || !preview.length;
  const rowActions = { showExamples, copiedId, savedIds, onCopy: handleCopy, onBookmark: handleBookmark };

  return (
    <div className="dictionary-results">
      {/* Headword Title + IPA + Multi-Accent Pronunciations */}
      <div className="term-header-card">
        <div className="term-headline-group">
          {result.primaryLang && (
            <span className="translation-direction">
              {hasEnglishHeadword ? "İngilizce → Türkçe" : "Türkçe → İngilizce"}
            </span>
          )}
          <div className="term-title-row">
            <h1 className="term-h1">
              {result.canonicalDisplayTerm || result.query}
            </h1>
            {result.primaryIpa ? (
              <span className="ipa-badge">{result.primaryIpa}</span>
            ) : null}
          </div>
          <p className="term-meta-line">
            {result.totalCount > 0
              ? `${result.availableCategories.length} kategoride ${result.totalCount} karşılık ve bileşik kullanım`
              : hasSentenceBreakdown
                ? `Cümle içinde ${sentenceBreakdown.length} terim ve deyim çözümlendi`
                : "Tam eşleşen sözlük maddesi bulunamadı"}
          </p>
        </div>

        {result.totalCount > 0 ? (
          <div className="accent-group" aria-label="Sesli telaffuz seçenekleri">
            {hasEnglishHeadword ? (
              <>
                <PronounceButton
                  text={result.canonicalDisplayTerm}
                  locale="en-US"
                  label="US"
                />
                <PronounceButton
                  text={result.canonicalDisplayTerm}
                  locale="en-GB"
                  label="UK"
                />
                <PronounceButton
                  text={result.canonicalDisplayTerm}
                  locale="en-AU"
                  label="AU"
                />
              </>
            ) : null}
            {hasTurkishHeadword ? (
              <PronounceButton
                text={result.canonicalDisplayTerm}
                locale="tr-TR"
                label="TR"
              />
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Morphological Stem / Diacritic Resolution Notices */}
      {result.resolvedLemma ? (
        <div className="resolution-banner" role="status">
          <span>
            <strong>&ldquo;{result.resolvedLemma.originalQuery}&rdquo;</strong>{" "}
            araması için ({result.resolvedLemma.note}){" "}
            <strong>&ldquo;{result.resolvedLemma.lemma}&rdquo;</strong> gösteriliyor.
          </span>
        </div>
      ) : null}

      {result.diacriticCorrectedFrom ? (
        <div className="resolution-banner" role="status">
          <span>
            <strong>&ldquo;{result.diacriticCorrectedFrom}&rdquo;</strong>{" "}
            araması için Türkçe karakter eşleştirmesiyle{" "}
            <strong>&ldquo;{result.canonicalDisplayTerm}&rdquo;</strong>{" "}
            gösteriliyor.
          </span>
        </div>
      ) : null}

      {/* Sentence Term & Idiom Breakdown Panel */}
      {hasSentenceBreakdown ? (
        <section
          className="sentence-panel"
          aria-label="Cümle İçi Terim ve Deyim Çözümlemesi"
        >
          <div className="sentence-panel-header">
            <h2 className="sentence-panel-title">
              Cümle İçi Terim &amp; Deyim Çözümlemesi
            </h2>
            <span className="sentence-panel-count">
              {sentenceBreakdown.length} ifade
            </span>
          </div>

          <div className="sentence-list">
            {sentenceBreakdown.map((item, idx) => {
              const showMatchedDiff =
                foldTurkish(item.matchedText) !==
                  foldTurkish(item.canonicalTerm) ||
                item.matchedText.toLowerCase() !==
                  item.canonicalTerm.toLowerCase();

              return (
                <Link
                  key={`${item.canonicalTerm}-${item.matchedText}-${idx}`}
                  href={termPath(stripClarification(item.canonicalTerm), item.lang)}
                  prefetch={false}
                  className="sentence-row"
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "baseline",
                      flexWrap: "wrap",
                      gap: "0.5rem",
                      minWidth: 0,
                    }}
                  >
                    <span className="mono-meta">
                      {String(idx + 1).padStart(2, "0")}
                    </span>

                    <span className="sentence-chip-term">
                      {item.canonicalTerm}
                    </span>

                    {showMatchedDiff ? (
                      <span
                        style={{
                          fontSize: "0.76rem",
                          color: "var(--text-muted)",
                        }}
                      >
                        (&ldquo;{item.matchedText}&rdquo;)
                      </span>
                    ) : null}

                    <span
                      className={`lang-pill ${
                        item.lang === "en" ? "lang-pill-en" : "lang-pill-tr"
                      }`}
                    >
                      {item.lang}
                    </span>

                    <span className="pos-tag">{item.posAbbr}</span>

                    {item.isCompound ? (
                      <span className="cat-badge">Deyim / Öbek</span>
                    ) : null}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.65rem",
                      marginLeft: "auto",
                    }}
                  >
                    <span className="sentence-chip-targets">
                      {item.topTargets.join(" · ")}
                    </span>
                    <span className="sentence-chip-meta">
                      {item.categoryTr}
                    </span>
                    <ArrowUpRight
                      size={14}
                      strokeWidth={1.75}
                      style={{ color: "var(--text-muted)", flexShrink: 0 }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Keep the first meanings above secondary controls. */}
      {result.totalCount > 0 ? (
        <>
          {preview.length > 0 && (
            <MatrixSection title="İlk anlamlar" badge="" rows={preview} lead {...rowActions} />
          )}
          <div className="sense-controls">
            {remaining > 0 && preview.length > 0 && !filtering && (
              <button type="button" className="more-senses" aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}>
                {expanded ? "Daha az göster" : `Diğer anlamlar (${remaining})`}
              </button>
            )}
            {(result.totalCount > 1 || hasAnyExample) && (
              <button type="button" className="sense-filters" aria-expanded={filtersOpen}
                aria-controls="sense-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
                <SlidersHorizontal size={15} aria-hidden="true" />
                Filtreler{filtering ? " •" : ""}
              </button>
            )}
          </div>
          <div id="sense-filter-panel" hidden={!filtersOpen}>
          <div className="filter-bar">
          {(hasBothDirections || result.totalCount > 1 || hasAnyExample) ? (
            <div className="filter-top-row">
              {hasBothDirections ? (
                <div className="direction-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={direction === "all"}
                    className={`dir-tab ${direction === "all" ? "dir-tab-active" : ""}`}
                    onClick={() => setDirection("all")}
                  >
                    Tümü
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={direction === "en-tr"}
                    className={`dir-tab ${direction === "en-tr" ? "dir-tab-active" : ""}`}
                    onClick={() => setDirection("en-tr")}
                  >
                    EN → TR
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={direction === "tr-en"}
                    className={`dir-tab ${direction === "tr-en" ? "dir-tab-active" : ""}`}
                    onClick={() => setDirection("tr-en")}
                  >
                    TR → EN
                  </button>
                </div>
              ) : null}

              {result.totalCount > 1 || hasAnyExample ? (
                <div className="filter-inline-actions">
                  <input
                    type="search"
                    value={senseQuery}
                    onChange={(e) => setSenseQuery(e.target.value)}
                    placeholder="Anlamlarda filtrele..."
                    aria-label="Anlamlarda filtrele"
                    className="filter-inline-input"
                  />

                  <button
                    type="button"
                    onClick={() => setShowExamples((prev) => !prev)}
                    aria-pressed={showExamples}
                    disabled={!hasAnyExample}
                    className={`filter-toggle-btn ${
                      showExamples && hasAnyExample
                        ? "filter-toggle-btn-active"
                        : ""
                    }`}
                    title="Örnek cümle görünürlüğünü aç/kapat"
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: "6px",
                        height: "6px",
                        borderRadius: "99px",
                        background:
                          showExamples && hasAnyExample
                            ? "var(--accent-primary)"
                            : "var(--border-strong)",
                      }}
                    />
                    <span>Örnekler</span>
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {visibleCategories.length > 1 ? (
            <div className="category-chips" aria-label="Kategori filtresi">
              <button
                type="button"
                className={`cat-chip ${effectiveCategory === "all" ? "cat-chip-active" : ""}`}
                onClick={() => setSelectedCategory("all")}
              >
                <span>Tümü</span>
                <span className="cat-chip-count">{directionRows.length}</span>
              </button>

              {visibleCategories.map((cat) => {
                const count = categoryCounts.get(cat.slug) ?? 0;
                const isActive = effectiveCategory === cat.slug;
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    className={`cat-chip ${isActive ? "cat-chip-active" : ""}`}
                    onClick={() => setSelectedCategory(cat.slug)}
                  >
                    <span>{cat.nameTr}</span>
                    <span className="cat-chip-count">{count}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
          </div>
          </div>
        </>
      ) : null}

      {showRest && (
        <>
          {direct.length > 3 && (
            <MatrixSection title="Diğer anlamlar" badge={hasEnglishHeadword ? "EN → TR" : "TR → EN"}
              rows={direct.slice(3)} start={3} {...rowActions} />
          )}
          {compEnToTrFiltered.length > 0 && (
            <MatrixSection title="İngilizce deyim ve birleşik ifadeler" badge="EN"
              rows={compEnToTrFiltered} {...rowActions} />
          )}
          {compTrToEnFiltered.length > 0 && (
            <MatrixSection title="Türkçe deyim ve birleşik ifadeler" badge="TR"
              rows={compTrToEnFiltered} {...rowActions} />
          )}
        </>
      )}

      {result.alternatives && result.alternatives.length > 0 && (
        <nav className="spelling-options" aria-label="Diğer yazımlar ve diller">
          <span>Diğer seçenekler</span>
          {result.alternatives.map(({ term, lang, target }) => (
            <Link key={lang + term} prefetch={false} href={termPath(term, lang)}>
              <strong>{term}</strong> <small>{lang.toUpperCase()}</small> · {target}
            </Link>
          ))}
        </nav>
      )}

      {/* Filtered-to-zero inline notice when sense filter hides all rows */}
      {result.totalCount > 0 && visibleFilteredCount === 0 ? (
        <div
          style={{
            padding: "1.35rem 0",
            borderTop: "1px solid var(--border-subtle)",
            fontSize: "0.86rem",
            color: "var(--text-secondary)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
          }}
        >
          <span>Seçili filtreyle eşleşen anlam satırı bulunamadı.</span>
          <button
            type="button"
            className="filter-toggle-btn"
            onClick={() => {
              setSenseQuery("");
              setSelectedCategory("all");
              setDirection("all");
            }}
          >
            Filtreleri sıfırla
          </button>
        </div>
      ) : null}

      {/* Empty State + Fuzzy "Did You Mean?" */}
      {result.totalCount === 0 && !hasSentenceBreakdown ? (
        <div className="empty-card">
          <h2
            style={{
              fontSize: "1.05rem",
              fontWeight: 600,
              marginBottom: "0.35rem",
            }}
          >
            &ldquo;{result.query}&rdquo; için kayıtlı karşılık bulunamadı
          </h2>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.88rem" }}>
            Yazımı kontrol edebilir veya kelimenin yalın haliyle tekrar
            arayabilirsiniz.
          </p>

          {result.suggestions.length > 0 ? (
            <div style={{ marginTop: "1.15rem" }}>
              <span className="section-label">Bunu mu demek istediniz?</span>
              <div className="suggestion-pills">
                {result.suggestions.map((sug) => (
                  <Link
                    key={sug}
                    href={`/cevir/${toTermSlug(sug)}`}
                    prefetch={false}
                    className="suggestion-pill"
                  >
                    {sug}
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Inline AI / Context Disambiguation Panel for multi-word sentences or 0-result queries */}
      {result.totalCount === 0 ||
      result.query.trim().split(/\s+/).filter(Boolean).length >= 2 ? (
        <ContextAnalyzerPanel initialText={result.query} compact />
      ) : null}

      {/* Hairline Related Terms Discovery Strip */}
      {relatedTerms.length > 0 && !showRest ? (
        <section className="related-terms" aria-label="İçinde geçen ifadeler">
          <div className="related-terms-header">
            <h2 className="section-label">İçinde geçen ifadeler</h2>
            <span className="mono-meta tabular-nums">
              {relatedTerms.length} öneri
            </span>
          </div>

          <div className="related-terms-grid">
            {relatedTerms.map((item) => {
              const href = termPath(item.term, item.lang);
              return (
                <Link
                  key={`${item.lang}-${item.term}`}
                  href={href}
                  prefetch={false}
                  className="related-term-chip"
                >
                  <div className="related-term-top">
                    <span className="related-term-word">{item.term}</span>
                    <span className="related-term-cat">{item.categoryTr}</span>
                  </div>
                  <span className="related-term-target">
                    {item.previewTarget}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}

interface MatrixSectionProps {
  title: string;
  badge: string;
  lead?: boolean;
  start?: number;
  rows: TranslationRow[];
  showExamples: boolean;
  copiedId: string | null;
  savedIds: Set<string>;
  onCopy: (row: TranslationRow) => void;
  onBookmark: (row: TranslationRow) => void;
}

function MatrixSection({
  title,
  badge,
  lead = false,
  start = 0,
  rows,
  showExamples,
  copiedId,
  savedIds,
  onCopy,
  onBookmark,
}: MatrixSectionProps) {
  return (
    <section className={lead ? "dict-section lead-senses" : "dict-section"} aria-label={title}>
      {!lead && <div className="dict-section-header">
        <h2 className="dict-section-title">
          <span
            className={`lang-pill ${
              badge.startsWith("EN") ? "lang-pill-en" : "lang-pill-tr"
            }`}
          >
            {badge}
          </span>
          <span>{title}</span>
        </h2>
        <span className="dict-count">
          {String(rows.length).padStart(2, "0")} madde
        </span>
      </div>}

      <div className="dict-table-wrap">
        <table className="dict-table">
          <tbody>
            {rows.map((row, index) => {
              const isSaved = savedIds.has(row.id);
              const isCopied = copiedId === row.id;
              const englishText =
                row.sourceLang === "en" ? row.sourceTerm : row.targetTerm;

              return (
                <tr key={row.id}>
                  <td className="col-rank">
                    {String(start + index + 1).padStart(2, "0")}
                  </td>

                  <td className="col-cat">
                    <span
                      style={{
                        fontSize: "0.78rem",
                        color: "var(--text-muted)",
                      }}
                    >
                      {row.categoryTr}
                    </span>
                  </td>

                  {!lead && <td className="col-term col-source">
                    <Link
                      href={termPath(stripClarification(row.sourceTerm), row.sourceLang)}
                      prefetch={false}
                      className="term-link"
                    >
                      {row.sourceTerm}
                    </Link>{" "}
                    <span className="pos-tag">{row.sourcePosAbbr}</span>
                  </td>}

                  <td className="col-term col-target">
                    <div>
                      <Link
                        href={termPath(stripClarification(row.targetTerm), row.targetLang)}
                        prefetch={false}
                        className="target-link"
                      >
                        {row.targetTerm}
                      </Link>{" "}
                      <span className="pos-tag">{row.targetPosAbbr}</span>
                      {row.targetIpa && <span className="target-ipa">{row.targetIpa}</span>}
                    </div>

                    {showExamples && row.exampleEn && row.exampleTr ? (
                      <div className="example-block">
                        <div className="example-en">{row.exampleEn}</div>
                        <div className="example-tr">{row.exampleTr}</div>
                      </div>
                    ) : null}
                  </td>

                  <td className="col-actions">
                    <PronounceButton
                      text={stripClarification(englishText)}
                      locale="en-US"
                      compact
                    />

                    {isCopied ? (
                      <span className="copied-badge" role="status">
                        <Check
                          size={11}
                          strokeWidth={2.2}
                          style={{ marginRight: "3px" }}
                        />
                        Kopyalandı
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="row-action-btn"
                        onClick={() => onCopy(row)}
                        title="Çeviriyi kopyala"
                        aria-label="Çeviriyi kopyala"
                      >
                        <Copy size={14} strokeWidth={1.8} />
                      </button>
                    )}

                    <button
                      type="button"
                      className={`row-action-btn ${isSaved ? "row-action-saved" : ""}`}
                      onClick={() => onBookmark(row)}
                      title={
                        isSaved
                          ? "Kelime defterinden çıkar"
                          : "Kelime defterine kaydet"
                      }
                      aria-pressed={isSaved}
                      aria-label={isSaved ? "Kelime defterinden çıkar" : "Kelime defterine kaydet"}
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
    </section>
  );
}
