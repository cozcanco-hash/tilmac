"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  CornerDownLeft,
  Cpu,
  X,
} from "lucide-react";
import type { ContextAnalysisResult, ContextTone } from "@/lib/ai-context";
import { foldTurkish, toTermSlug } from "@/lib/turkish";
import { PronounceButton } from "./PronounceButton";

export interface ContextAnalyzerPanelProps {
  initialText?: string;
  compact?: boolean;
  autoRun?: boolean;
}

interface ToneOption {
  value: ContextTone;
  label: string;
}

const TONE_OPTIONS: readonly ToneOption[] = [
  { value: "natural", label: "Doğal" },
  { value: "formal", label: "Resmi / Hukuki" },
  { value: "technical", label: "Teknik" },
];

interface SectorSample {
  id: string;
  sector: string;
  langBadge: "EN → TR" | "TR → EN";
  tone: ContextTone;
  focusHint: string;
  text: string;
}

const SECTOR_SAMPLES: readonly SectorSample[] = [
  {
    id: "law",
    sector: "Hukuk",
    langBadge: "EN → TR",
    tone: "formal",
    focusHint: "stay of execution · issue · eviction notice",
    text: "The court granted a stay of execution and issued an eviction notice to the tenant.",
  },
  {
    id: "maritime",
    sector: "Denizcilik / Gümrük",
    langBadge: "EN → TR",
    tone: "technical",
    focusHint: "port of discharge · draft · bill of lading · clearance",
    text: "Port of discharge and maximum vessel draft must match the bill of lading before customs clearance.",
  },
  {
    id: "cloud",
    sector: "Yazılım / Bulut",
    langBadge: "EN → TR",
    tone: "technical",
    focusHint: "run · cache invalidation · latency · deployment",
    text: "Run the migration script and verify cache invalidation latency before production deployment.",
  },
  {
    id: "finance",
    sector: "Ekonomi / Finans",
    langBadge: "TR → EN",
    tone: "natural",
    focusHint: "kur · cari açık · teminat mektubu · kalem · mutabakat",
    text: "Kurlar, cari açık ve teminat mektubu kalemleri aylık mutabakat kapsamında incelendi.",
  },
];

function stripParenthetical(text: string): string {
  return text.replace(/\s*\([^)]*\)\s*/g, "").trim() || text.trim();
}

export function ContextAnalyzerPanel(props: ContextAnalyzerPanelProps) {
  return (
    <ContextAnalyzerPanelInner
      key={`${props.initialText ?? ""}::${props.compact ? "c" : "f"}::${props.autoRun ? "a" : "m"}`}
      initialText={props.initialText ?? ""}
      compact={props.compact ?? false}
      autoRun={props.autoRun ?? false}
    />
  );
}

function ContextAnalyzerPanelInner({
  initialText,
  compact,
  autoRun,
}: {
  initialText: string;
  compact: boolean;
  autoRun: boolean;
}) {
  const trimmedInitial = initialText.trim();
  const shouldAutoRun = Boolean(autoRun && trimmedInitial.length >= 2);

  const [text, setText] = useState<string>(initialText);
  const [tone, setTone] = useState<ContextTone>("natural");
  const [loading, setLoading] = useState<boolean>(shouldAutoRun);
  const [result, setResult] = useState<ContextAnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runAnalysis = useCallback(
    async (nextText: string, nextTone: ContextTone) => {
      const normalized = nextText.trim().replace(/\s+/g, " ");
      if (normalized.length < 2) {
        setError("Analiz için en az 2 karakterlik bir ifade veya cümle yazın.");
        return;
      }
      if (normalized.length > 500) {
        setError("Metin en fazla 500 karakter olabilir.");
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);

      try {
        const res = await fetch("/api/context", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: normalized, tone: nextTone }),
          signal: controller.signal,
        });

        const payload = (await res.json()) as ContextAnalysisResult & {
          error?: string;
        };

        if (!res.ok) {
          setError(
            payload.error ||
              "Bağlam analizi şu anda tamamlanamadı. Lütfen tekrar deneyin."
          );
          setLoading(false);
          return;
        }

        setResult(payload);
        setLoading(false);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError("Ağ bağlantısı sırasında hata oluştu. Lütfen tekrar deneyin.");
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!shouldAutoRun) return;
    const controller = new AbortController();
    abortRef.current = controller;

    fetch("/api/context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: trimmedInitial, tone: "natural" }),
      signal: controller.signal,
    })
      .then(async (res) => {
        const payload = (await res.json()) as ContextAnalysisResult & {
          error?: string;
        };
        if (!res.ok) {
          setError(payload.error || "Bağlam analizi tamamlanamadı.");
        } else {
          setResult(payload);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("Ağ bağlantısı sırasında hata oluştu.");
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [shouldAutoRun, trimmedInitial]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleToneChange = (nextTone: ContextTone) => {
    setTone(nextTone);
    const normalized = text.trim().replace(/\s+/g, " ");
    if (result && normalized.length >= 2) {
      void runAnalysis(normalized, nextTone);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void runAnalysis(text, tone);
    }
  };

  const handleSampleClick = (sample: SectorSample) => {
    setText(sample.text);
    setTone(sample.tone);
    void runAnalysis(sample.text, sample.tone);
  };

  const handleCopyTranslation = async () => {
    if (!result?.translation) return;
    try {
      await navigator.clipboard.writeText(result.translation);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  const trimmedLength = text.trim().length;
  const canSubmit = trimmedLength >= 2 && trimmedLength <= 500 && !loading;

  const speechText = result
    ? result.engine === "tilmac-lexicon" && result.terms.length > 0
      ? result.terms
          .map((t) => stripParenthetical(t.contextualMeaning))
          .join(", ")
      : result.translation
    : "";

  return (
    <div>
      <section
        className={`context-panel ${compact ? "context-panel-compact" : ""}`}
        aria-label="Bağlamsal cümle çözümleme paneli"
      >
        <div className="context-panel-head">
          <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
            <span className="section-label">
              {compact ? "Bağlam Stüdyosu" : "Metin & Üslup"}
            </span>
            {compact ? (
              <Link
                href="/baglam"
                className="mono-meta"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.2rem",
                  textDecoration: "underline",
                  textUnderlineOffset: "3px",
                }}
              >
                <span>Tam sayfa</span>
                <ArrowUpRight size={11} strokeWidth={1.8} />
              </Link>
            ) : null}
          </div>

          <div
            className="tone-pills"
            role="tablist"
            aria-label="Çeviri tonu seçimi"
          >
            {TONE_OPTIONS.map((opt) => {
              const active = tone === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleToneChange(opt.value)}
                  className={`tone-pill ${active ? "tone-pill-active" : ""}`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <textarea
          className="context-textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          maxLength={500}
          rows={compact ? 2 : 3}
          placeholder="Türkçe veya İngilizce bir cümle yazın — örn. The court granted a stay of execution pending customs clearance."
          aria-label="Çözümlenecek Türkçe veya İngilizce cümle"
        />

        <div className="context-toolbar">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.55rem",
              flexWrap: "wrap",
            }}
          >
            <span className="mono-meta tabular-nums">{trimmedLength}/500</span>
            <span className="mono-meta" style={{ opacity: 0.78 }}>
              ⌘+Enter ile çözümle
            </span>
            {text.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  setText("");
                  setResult(null);
                  setError(null);
                  setLoading(false);
                }}
                className="ac-clear-btn"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.2rem",
                }}
              >
                <X size={12} strokeWidth={1.8} />
                <span>Temizle</span>
              </button>
            ) : null}
          </div>

          <button
            type="button"
            className="context-submit-btn"
            disabled={!canSubmit}
            onClick={() => void runAnalysis(text, tone)}
          >
            <span>{loading ? "Çözümleniyor..." : "Bağlamı Çözümle"}</span>
            <CornerDownLeft size={13} strokeWidth={1.8} />
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            style={{
              padding: "0.65rem 0.85rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--accent-primary)",
              background: "var(--accent-soft)",
              color: "var(--accent-primary)",
              fontSize: "0.84rem",
              lineHeight: 1.45,
            }}
          >
            {error}
          </div>
        ) : null}

        {loading ? (
          <div
            className="context-output"
            aria-busy="true"
            aria-label="Bağlam analizi hazırlanıyor"
          >
            <div className="skeleton-block">
              <div className="skeleton-line" style={{ width: "36%" }} />
              <div className="skeleton-line" style={{ width: "92%" }} />
              <div className="skeleton-line" style={{ width: "74%" }} />
            </div>
          </div>
        ) : null}

        {!loading && result ? (
          <div className="context-output">
            <div className="context-translation-box">
              <div className="context-meta-row">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "0.42rem",
                  }}
                >
                  <span
                    className={`lang-pill ${
                      result.detectedLang === "en"
                        ? "lang-pill-en"
                        : "lang-pill-tr"
                    }`}
                  >
                    {result.detectedLang.toUpperCase()} →{" "}
                    {result.targetLang.toUpperCase()}
                  </span>
                  <span className="cat-badge">{result.domainTr}</span>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "0.35rem",
                  }}
                >
                  <span className="context-engine-badge">
                    {result.engine === "gemini-ai" ? (
                      <>
                        <Cpu size={11} strokeWidth={1.8} />
                        <span>AI Bağlam</span>
                      </>
                    ) : (
                      <>
                        <BookOpen size={11} strokeWidth={1.8} />
                        <span>Tilmaç Derlem Çözümleme</span>
                      </>
                    )}
                  </span>
                  {result.cached ? (
                    <span className="mono-meta" title="24 saatlik Redis önbelleğinden sunuldu">
                      · önbellek
                    </span>
                  ) : null}
                </div>
              </div>

              <p className="context-translation-text">{result.translation}</p>

              <div
                className="context-meta-row"
                style={{
                  paddingTop: "0.45rem",
                  borderTop: "1px solid var(--border-subtle)",
                }}
              >
                <span
                  style={{
                    color: "var(--text-secondary)",
                    fontSize: "0.8rem",
                    lineHeight: 1.45,
                    flex: "1 1 260px",
                  }}
                >
                  {result.registerNote}
                </span>

                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.35rem",
                    flexShrink: 0,
                  }}
                >
                  {speechText ? (
                    <PronounceButton
                      text={speechText}
                      locale={result.targetLang === "tr" ? "tr-TR" : "en-US"}
                      label={result.targetLang === "tr" ? "TR" : "US"}
                    />
                  ) : null}

                  <button
                    type="button"
                    onClick={() => void handleCopyTranslation()}
                    className="accent-btn"
                    title="Çeviriyi panoya kopyala"
                    aria-label="Çeviriyi panoya kopyala"
                  >
                    {copied ? (
                      <>
                        <Check size={13} strokeWidth={2} />
                        <span>Kopyalandı</span>
                      </>
                    ) : (
                      <>
                        <Copy size={13} strokeWidth={1.8} />
                        <span>Kopyala</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {result.terms.length > 0 ? (
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    justifyContent: "space-between",
                    marginBottom: "0.45rem",
                  }}
                >
                  <span className="section-label">
                    Bağlamsal Terim &amp; Deyim Ayrımı
                  </span>
                  <span className="mono-meta tabular-nums">
                    {result.terms.length} terim
                  </span>
                </div>

                <div className="context-terms-list">
                  {result.terms.map((term, idx) => {
                    const slugHref = `/cevir/${toTermSlug(term.lemma)}`;
                    const showsRootCue =
                      foldTurkish(term.surface) !== foldTurkish(term.lemma);
                    return (
                      <div
                        key={`${term.lang}-${term.lemma}-${idx}`}
                        className="context-term-row"
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: "0.45rem",
                          }}
                        >
                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "baseline",
                              flexWrap: "wrap",
                              gap: "0.42rem",
                              minWidth: 0,
                            }}
                          >
                            <Link
                              href={slugHref}
                              className="term-link"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "0.22rem",
                                fontSize: "0.91rem",
                              }}
                            >
                              <span>{term.surface}</span>
                              <ArrowUpRight
                                size={12}
                                strokeWidth={1.8}
                                style={{ color: "var(--text-muted)" }}
                              />
                            </Link>

                            {showsRootCue ? (
                              <span className="mono-meta">
                                ({term.lemma})
                              </span>
                            ) : null}

                            <span
                              aria-hidden="true"
                              style={{ color: "var(--text-muted)" }}
                            >
                              →
                            </span>

                            <Link
                              href={slugHref}
                              className="target-link"
                              style={{ fontSize: "0.9rem" }}
                            >
                              {term.contextualMeaning}
                            </Link>
                          </div>

                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "0.32rem",
                              flexShrink: 0,
                            }}
                          >
                            {term.isCompound ? (
                              <span className="mono-meta">bileşik</span>
                            ) : null}
                            <span className="cat-badge">{term.categoryTr}</span>
                          </div>
                        </div>

                        <p className="context-term-why">{term.why}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {!compact ? (
        <section
          aria-label="Sektörel örnek cümleler"
          style={{
            marginTop: "1.85rem",
            paddingTop: "1.35rem",
            borderTop: "1px solid var(--border-subtle)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: "0.75rem",
              marginBottom: "0.75rem",
            }}
          >
            <span className="section-label">
              Tek Tıkla Sektörel Örnekler
            </span>
            <span className="mono-meta">4 alan · çok anlamlılık testi</span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
              gap: "0.55rem",
            }}
          >
            {SECTOR_SAMPLES.map((sample) => {
              const isCurrent = text.trim() === sample.text;
              return (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => handleSampleClick(sample)}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-start",
                    gap: "0.38rem",
                    padding: "0.85rem 0.95rem",
                    borderRadius: "var(--radius-sm)",
                    border: `1px solid ${
                      isCurrent ? "var(--border-strong)" : "var(--border-subtle)"
                    }`,
                    background: isCurrent
                      ? "var(--bg-subtle)"
                      : "var(--bg-surface)",
                    textAlign: "left",
                    cursor: "pointer",
                    transition:
                      "border-color 0.14s ease, background-color 0.14s ease",
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.5rem",
                    }}
                  >
                    <span
                      style={{
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        color: "var(--text-primary)",
                      }}
                    >
                      {sample.sector}
                    </span>
                    <span className="mono-meta">{sample.langBadge}</span>
                  </div>

                  <p
                    style={{
                      fontSize: "0.84rem",
                      lineHeight: 1.48,
                      color: "var(--text-secondary)",
                    }}
                  >
                    &ldquo;{sample.text}&rdquo;
                  </p>

                  <span
                    className="mono-meta"
                    style={{ fontSize: "0.7rem", marginTop: "0.08rem" }}
                  >
                    {sample.focusHint}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
