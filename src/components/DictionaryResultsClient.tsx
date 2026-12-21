"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Bookmark, Check, Copy } from "lucide-react";
import type { DictionarySearchResult, TranslationRow } from "@/lib/dictionary";
import { toTermSlug } from "@/lib/turkish";
import { PronounceButton } from "./PronounceButton";
import {
  readSavedWords,
  toggleSavedWord,
  WORDBOOK_EVENT,
} from "./SiteHeader";

type DirectionFilter = "all" | "en-tr" | "tr-en";

interface DictionaryResultsClientProps {
  result: DictionarySearchResult;
}

function stripClarification(term: string): string {
  return term.replace(/\s*\([^)]*\)\s*/g, "").split("/")[0].trim();
}

export function DictionaryResultsClient({
  result,
}: DictionaryResultsClientProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [direction, setDirection] = useState<DirectionFilter>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setSelectedCategory("all");
    setDirection("all");
  }, [result.normalizedFold]);

  useEffect(() => {
    const sync = () => {
      setSavedIds(new Set(readSavedWords().map((w) => w.id)));
    };
    sync();
    window.addEventListener(WORDBOOK_EVENT, sync);
    return () => window.removeEventListener(WORDBOOK_EVENT, sync);
  }, []);

  const hasBothDirections =
    (result.enToTr.length > 0 || result.compoundsEnToTr.length > 0) &&
    (result.trToEn.length > 0 || result.compoundsTrToEn.length > 0);

  const filterRows = useMemo(() => {
    return (rows: TranslationRow[]) =>
      selectedCategory === "all"
        ? rows
        : rows.filter((r) => r.categorySlug === selectedCategory);
  }, [selectedCategory]);

  const enToTrFiltered =
    direction === "tr-en" ? [] : filterRows(result.enToTr);
  const trToEnFiltered =
    direction === "en-tr" ? [] : filterRows(result.trToEn);
  const compEnToTrFiltered =
    direction === "tr-en" ? [] : filterRows(result.compoundsEnToTr);
  const compTrToEnFiltered =
    direction === "en-tr" ? [] : filterRows(result.compoundsTrToEn);

  const handleCopy = async (row: TranslationRow) => {
    try {
      await navigator.clipboard.writeText(
        `${row.sourceTerm} — ${row.targetTerm}`
      );
      setCopiedId(row.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleBookmark = (row: TranslationRow) => {
    const next = toggleSavedWord({
      id: row.id,
      sourceTerm: row.sourceTerm,
      sourceLang: row.sourceLang,
      targetTerm: row.targetTerm,
      categoryTr: row.categoryTr,
    });
    setSavedIds(new Set(next.map((w) => w.id)));
  };

  const hasEnglishHeadword =
    result.enToTr.length > 0 || result.compoundsEnToTr.length > 0;
  const hasTurkishHeadword =
    result.trToEn.length > 0 || result.compoundsTrToEn.length > 0;

  return (
    <div>
      {/* Headword Title + IPA + Multi-Accent Pronunciations */}
      <div className="term-header-card">
        <div className="term-headline-group">
          <div className="term-title-row">
            <h1 className="term-h1">{result.canonicalDisplayTerm}</h1>
            {result.primaryIpa ? (
              <span className="ipa-badge">{result.primaryIpa}</span>
            ) : null}
          </div>
          <p className="term-meta-line">
            {result.totalCount > 0
              ? `${result.availableCategories.length} kategoride toplam ${result.totalCount} bağlamsal karşılık ve bileşik kullanım bulundu.`
              : "Tam eşleşen sözlük maddesi bulunamadı."}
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
                label="TR Seslendir"
              />
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Morphological Stem / Diacritic Resolution Banners */}
      {result.resolvedLemma ? (
        <div className="resolution-banner" role="status">
          <span>
            Aradığınız <strong>&ldquo;{result.resolvedLemma.originalQuery}&rdquo;</strong>{" "}
            ifadesi ({result.resolvedLemma.note}) kök sözcük olan{" "}
            <strong>&ldquo;{result.resolvedLemma.lemma}&rdquo;</strong> maddesine
            çözümlendi.
          </span>
        </div>
      ) : null}

      {result.diacriticCorrectedFrom ? (
        <div className="resolution-banner" role="status">
          <span>
            Türkçe karakter eşleştirmesiyle{" "}
            <strong>&ldquo;{result.diacriticCorrectedFrom}&rdquo;</strong> araması için{" "}
            <strong>&ldquo;{result.canonicalDisplayTerm}&rdquo;</strong> sonuçları
            gösteriliyor.
          </span>
        </div>
      ) : null}

      {/* Direction & Domain Category Filters */}
      {result.totalCount > 0 ? (
        <div className="filter-toolbar">
          {hasBothDirections ? (
            <div className="direction-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={direction === "all"}
                className={`dir-tab ${direction === "all" ? "dir-tab-active" : ""}`}
                onClick={() => setDirection("all")}
              >
                Tüm Yönler
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={direction === "en-tr"}
                className={`dir-tab ${direction === "en-tr" ? "dir-tab-active" : ""}`}
                onClick={() => setDirection("en-tr")}
              >
                İngilizce → Türkçe
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={direction === "tr-en"}
                className={`dir-tab ${direction === "tr-en" ? "dir-tab-active" : ""}`}
                onClick={() => setDirection("tr-en")}
              >
                Türkçe → İngilizce
              </button>
            </div>
          ) : null}

          {result.availableCategories.length > 1 ? (
            <div className="category-chips" aria-label="Kategori filtresi">
              <button
                type="button"
                className={`cat-chip ${selectedCategory === "all" ? "cat-chip-active" : ""}`}
                onClick={() => setSelectedCategory("all")}
              >
                Tümü ({result.totalCount})
              </button>
              {result.availableCategories.map((cat) => (
                <button
                  key={cat.slug}
                  type="button"
                  className={`cat-chip ${selectedCategory === cat.slug ? "cat-chip-active" : ""}`}
                  onClick={() => setSelectedCategory(cat.slug)}
                >
                  {cat.nameTr}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Matrix Sections */}
      {enToTrFiltered.length > 0 ? (
        <MatrixSection
          title="İngilizce → Türkçe Karşılıklar"
          badge="EN → TR"
          sourceHeader="İngilizce"
          targetHeader="Türkçe"
          rows={enToTrFiltered}
          copiedId={copiedId}
          savedIds={savedIds}
          onCopy={handleCopy}
          onBookmark={handleBookmark}
        />
      ) : null}

      {trToEnFiltered.length > 0 ? (
        <MatrixSection
          title="Türkçe → İngilizce Karşılıklar"
          badge="TR → EN"
          sourceHeader="Türkçe"
          targetHeader="İngilizce"
          rows={trToEnFiltered}
          copiedId={copiedId}
          savedIds={savedIds}
          onCopy={handleCopy}
          onBookmark={handleBookmark}
        />
      ) : null}

      {compEnToTrFiltered.length > 0 ? (
        <MatrixSection
          title="İçinde Geçen İngilizce Terimler, Deyimler ve Fiil Öbekleri"
          badge="EN ÖBEK"
          sourceHeader="Bileşik Terim / Deyim"
          targetHeader="Türkçe Karşılığı"
          rows={compEnToTrFiltered}
          copiedId={copiedId}
          savedIds={savedIds}
          onCopy={handleCopy}
          onBookmark={handleBookmark}
        />
      ) : null}

      {compTrToEnFiltered.length > 0 ? (
        <MatrixSection
          title="İçinde Geçen Türkçe Terimler ve İfadeler"
          badge="TR ÖBEK"
          sourceHeader="Bileşik İfade"
          targetHeader="İngilizce Karşılığı"
          rows={compTrToEnFiltered}
          copiedId={copiedId}
          savedIds={savedIds}
          onCopy={handleCopy}
          onBookmark={handleBookmark}
        />
      ) : null}

      {/* Empty State + Fuzzy "Did You Mean?" */}
      {result.totalCount === 0 ? (
        <div className="empty-card">
          <h2 style={{ fontSize: "1.15rem", marginBottom: "0.45rem" }}>
            &ldquo;{result.query}&rdquo; için kayıtlı karşılık bulunamadı
          </h2>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.92rem" }}>
            Yazımı kontrol edebilir veya tekil/yalın haliyle tekrar
            arayabilirsiniz.
          </p>

          {result.suggestions.length > 0 ? (
            <div style={{ marginTop: "1.2rem" }}>
              <span className="section-label">Bunu mu demek istediniz?</span>
              <div className="suggestion-pills">
                {result.suggestions.map((sug) => (
                  <Link
                    key={sug}
                    href={`/cevir/${toTermSlug(sug)}`}
                    prefetch={true}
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
    </div>
  );
}

interface MatrixSectionProps {
  title: string;
  badge: string;
  sourceHeader: string;
  targetHeader: string;
  rows: TranslationRow[];
  copiedId: string | null;
  savedIds: Set<string>;
  onCopy: (row: TranslationRow) => void;
  onBookmark: (row: TranslationRow) => void;
}

function MatrixSection({
  title,
  badge,
  sourceHeader,
  targetHeader,
  rows,
  copiedId,
  savedIds,
  onCopy,
  onBookmark,
}: MatrixSectionProps) {
  return (
    <section className="dict-section" aria-label={title}>
      <div className="dict-section-header">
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
        <span className="dict-count">{rows.length} madde</span>
      </div>

      <div className="dict-table-wrap">
        <table className="dict-table">
          <thead>
            <tr>
              <th className="col-rank">#</th>
              <th className="col-cat">Kategori</th>
              <th className="col-term">{sourceHeader}</th>
              <th className="col-term">{targetHeader}</th>
              <th className="col-actions">İşlem</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const isSaved = savedIds.has(row.id);
              const isCopied = copiedId === row.id;
              const englishText =
                row.sourceLang === "en" ? row.sourceTerm : row.targetTerm;

              return (
                <tr key={row.id}>
                  <td className="col-rank">{index + 1}</td>
                  <td className="col-cat">
                    <span className="cat-badge">{row.categoryTr}</span>
                  </td>
                  <td className="col-term">
                    <div>
                      <Link
                        href={`/cevir/${toTermSlug(stripClarification(row.sourceTerm))}`}
                        prefetch={true}
                        className="term-link"
                      >
                        {row.sourceTerm}
                      </Link>{" "}
                      <span className="pos-tag">{row.sourcePosAbbr}</span>
                    </div>
                  </td>
                  <td className="col-term">
                    <div>
                      <Link
                        href={`/cevir/${toTermSlug(stripClarification(row.targetTerm))}`}
                        prefetch={true}
                        className="target-link"
                      >
                        {row.targetTerm}
                      </Link>{" "}
                      <span className="pos-tag">{row.targetPosAbbr}</span>
                    </div>

                    {row.exampleEn && row.exampleTr ? (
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
                    <button
                      type="button"
                      className="row-action-btn"
                      onClick={() => onCopy(row)}
                      title="Çeviriyi kopyala"
                      aria-label="Çeviriyi kopyala"
                    >
                      {isCopied ? <Check size={15} /> : <Copy size={15} />}
                    </button>
                    <button
                      type="button"
                      className={`row-action-btn ${isSaved ? "row-action-saved" : ""}`}
                      onClick={() => onBookmark(row)}
                      title={
                        isSaved
                          ? "Kelime defterinden çıkar"
                          : "Kelime defterine kaydet"
                      }
                      aria-label="Kelime defterine kaydet"
                    >
                      <Bookmark
                        size={15}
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
