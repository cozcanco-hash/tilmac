"use client";

import {
  Suspense,
  useState,
  useEffect,
  useMemo,
  useSyncExternalStore,
  useCallback,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Moon,
  RotateCw,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { foldTurkish, termPath } from "@/lib/turkish";

export interface SavedWordItem {
  id: string;
  sourceTerm: string;
  sourceLang: "tr" | "en";
  targetTerm: string;
  categoryTr: string;
}

const PRIMARY_NAV_ITEMS = [
  {
    href: "/",
    label: "Sözlük",
    isActive: (pathname: string) =>
      pathname === "/" || pathname.startsWith("/cevir"),
  },
  {
    href: "/kategori",
    label: "Kategoriler",
    isActive: (pathname: string) => pathname.startsWith("/kategori"),
  },
  {
    href: "/baglam",
    label: "Bağlam",
    isActive: (pathname: string) => pathname.startsWith("/baglam"),
  },
  {
    href: "/alistirma",
    label: "Alıştırma",
    isActive: (pathname: string) => pathname.startsWith("/alistirma"),
  },
] as const;

function HeaderNav() {
  const pathname = usePathname() ?? "/";

  return (
    <nav className="header-nav" aria-label="Ana gezinme">
      {PRIMARY_NAV_ITEMS.map((item) => {
        const active = item.isActive(pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`nav-link ${active ? "nav-link-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function HeaderNavFallback() {
  return (
    <nav className="header-nav" aria-label="Ana gezinme">
      {PRIMARY_NAV_ITEMS.map((item) => (
        <Link key={item.href} href={item.href} className="nav-link">
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export const WORDBOOK_STORAGE_KEY = "tilmac:wordbook:v1";
export const WORDBOOK_EVENT = "tilmac:wordbook-updated";
const THEME_STORAGE_KEY = "tilmac:theme";
const THEME_EVENT = "tilmac:theme-updated";

const EMPTY_SAVED: SavedWordItem[] = [];
let cachedRawSaved: string | null = null;
let cachedSavedList: SavedWordItem[] = EMPTY_SAVED;

export function readSavedWords(): SavedWordItem[] {
  if (typeof window === "undefined") return EMPTY_SAVED;
  try {
    const raw = localStorage.getItem(WORDBOOK_STORAGE_KEY);
    if (raw === cachedRawSaved) return cachedSavedList;
    cachedRawSaved = raw;
    cachedSavedList = raw ? (JSON.parse(raw) as SavedWordItem[]) : EMPTY_SAVED;
    return cachedSavedList;
  } catch {
    return EMPTY_SAVED;
  }
}

function getSavedServerSnapshot(): SavedWordItem[] {
  return EMPTY_SAVED;
}

export function subscribeSavedWords(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(WORDBOOK_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(WORDBOOK_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function toggleSavedWord(item: SavedWordItem): SavedWordItem[] {
  const current = readSavedWords();
  const exists = current.some((w) => w.id === item.id);
  const next = exists
    ? current.filter((w) => w.id !== item.id)
    : [item, ...current];
  try {
    const serialized = JSON.stringify(next);
    localStorage.setItem(WORDBOOK_STORAGE_KEY, serialized);
    cachedRawSaved = serialized;
    cachedSavedList = next;
    window.dispatchEvent(new CustomEvent(WORDBOOK_EVENT));
  } catch {
    // Ignore quota issues
  }
  return next;
}

function getThemeSnapshot(): "light" | "dark" {
  if (typeof window === "undefined") return "light";
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "dark" || stored === "light") return stored;
  } catch {
    // Ignore
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function getThemeServerSnapshot(): "light" | "dark" {
  return "light";
}

function subscribeTheme(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  window.addEventListener(THEME_EVENT, callback);
  window.addEventListener("storage", callback);
  mq.addEventListener("change", callback);
  return () => {
    window.removeEventListener(THEME_EVENT, callback);
    window.removeEventListener("storage", callback);
    mq.removeEventListener("change", callback);
  };
}

type DrawerTab = "list" | "flashcard";

export function SiteHeader() {
  const saved = useSyncExternalStore(
    subscribeSavedWords,
    readSavedWords,
    getSavedServerSnapshot
  );
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getThemeServerSnapshot
  );

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DrawerTab>("list");
  const [searchFilter, setSearchFilter] = useState("");
  const [copiedFormat, setCopiedFormat] = useState<"md" | "csv" | null>(null);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "dark" || stored === "light") {
        document.documentElement.setAttribute("data-theme", stored);
      }
    } catch {
      // Ignore
    }
  }, [theme]);

  const handleToggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
      window.dispatchEvent(new CustomEvent(THEME_EVENT));
    } catch {
      // Ignore
    }
  };

  const safeCardIndex =
    saved.length > 0 ? Math.min(cardIndex, saved.length - 1) : 0;
  const currentCard = saved[safeCardIndex] ?? null;

  const goPrevCard = useCallback(() => {
    if (saved.length <= 1) return;
    setFlipped(false);
    setCardIndex((prev) => {
      const clamped = Math.min(prev, saved.length - 1);
      return (clamped - 1 + saved.length) % saved.length;
    });
  }, [saved.length]);

  const goNextCard = useCallback(() => {
    if (saved.length <= 1) return;
    setFlipped(false);
    setCardIndex((prev) => {
      const clamped = Math.min(prev, saved.length - 1);
      return (clamped + 1) % saved.length;
    });
  }, [saved.length]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA") return;
      if (activeTab === "flashcard" && saved.length > 0) {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          goNextCard();
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          goPrevCard();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, activeTab, saved.length, goNextCard, goPrevCard]);

  const filteredSaved = useMemo(() => {
    const q = foldTurkish(searchFilter);
    if (!q) return saved;
    return saved.filter(
      (item) =>
        foldTurkish(item.sourceTerm).includes(q) ||
        foldTurkish(item.targetTerm).includes(q) ||
        foldTurkish(item.categoryTr).includes(q)
    );
  }, [saved, searchFilter]);

  const copyExport = async (format: "md" | "csv") => {
    if (filteredSaved.length === 0) return;
    let payload = "";
    if (format === "md") {
      const lines = [
        "| Terim | Karşılık | Kategori |",
        "| --- | --- | --- |",
        ...filteredSaved.map(
          (w) =>
            `| ${escapeMdCell(w.sourceTerm)} | ${escapeMdCell(w.targetTerm)} | ${escapeMdCell(w.categoryTr)} |`
        ),
      ];
      payload = lines.join("\n");
    } else {
      const lines = [
        '"Terim","Dil","Karşılık","Kategori"',
        ...filteredSaved.map(
          (w) =>
            `${escapeCsvCell(w.sourceTerm)},${escapeCsvCell(w.sourceLang.toUpperCase())},${escapeCsvCell(w.targetTerm)},${escapeCsvCell(w.categoryTr)}`
        ),
      ];
      payload = lines.join("\n");
    }

    try {
      await navigator.clipboard.writeText(payload);
      setCopiedFormat(format);
      setTimeout(() => setCopiedFormat(null), 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <Link href="/" className="brand-link" id="header-brand-link">
            <span className="brand-wordmark">Tilmaç</span>
            <span className="brand-pair">TR ↔ EN</span>
          </Link>

          <Suspense fallback={<HeaderNavFallback />}>
            <HeaderNav />
          </Suspense>

          <div className="header-actions">
            <button
              type="button"
              id="open-wordbook-btn"
              className="icon-btn"
              onClick={() => setDrawerOpen(true)}
            >
              <Bookmark size={14} strokeWidth={1.8} />
              <span>Defter</span>
              {saved.length > 0 ? (
                <span className="saved-count-badge">{saved.length}</span>
              ) : null}
            </button>

            <button
              type="button"
              id="toggle-theme-btn"
              className="icon-btn"
              onClick={handleToggleTheme}
              aria-label="Tema değiştir"
              title="Açık / Koyu Tema"
            >
              {theme === "dark" ? (
                <Sun size={14} strokeWidth={1.8} />
              ) : (
                <Moon size={14} strokeWidth={1.8} />
              )}
            </button>
          </div>
        </div>
      </header>

      {drawerOpen ? (
        <div
          className="drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Kelime Defterim"
        >
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  gap: "0.45rem",
                }}
              >
                <strong>Kelime Defterim</strong>
                <span className="mono-meta">{saved.length}</span>
              </div>
              <button
                type="button"
                className="row-action-btn"
                onClick={() => setDrawerOpen(false)}
                aria-label="Kapat"
              >
                <X size={17} strokeWidth={1.8} />
              </button>
            </div>

            {/* Segmented Mode Tabs: Liste vs Öz-Test (Flashcard) */}
            <div
              className="drawer-tabs"
              role="tablist"
              aria-label="Kelime defteri görünümü"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "list"}
                className={`drawer-tab ${
                  activeTab === "list" ? "drawer-tab-active" : ""
                }`}
                onClick={() => setActiveTab("list")}
              >
                Liste
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "flashcard"}
                className={`drawer-tab ${
                  activeTab === "flashcard" ? "drawer-tab-active" : ""
                }`}
                onClick={() => {
                  setActiveTab("flashcard");
                  setFlipped(false);
                }}
              >
                Öz-Test (Flashcard)
              </button>
            </div>

            {saved.length > 0 && activeTab === "list" ? (
              <div className="drawer-toolbar">
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Defterde ara..."
                  aria-label="Kelime defterinde ara"
                  className="drawer-search-input"
                />

                <button
                  type="button"
                  className="drawer-export-btn"
                  onClick={() => copyExport("md")}
                  disabled={filteredSaved.length === 0}
                  title="Markdown tablosu olarak panoya kopyala"
                >
                  {copiedFormat === "md" ? (
                    <Check size={12} />
                  ) : (
                    <Copy size={12} />
                  )}
                  <span>{copiedFormat === "md" ? "MD ✓" : "MD"}</span>
                </button>

                <button
                  type="button"
                  className="drawer-export-btn"
                  onClick={() => copyExport("csv")}
                  disabled={filteredSaved.length === 0}
                  title="CSV olarak panoya kopyala"
                >
                  {copiedFormat === "csv" ? (
                    <Check size={12} />
                  ) : (
                    <Copy size={12} />
                  )}
                  <span>{copiedFormat === "csv" ? "CSV ✓" : "CSV"}</span>
                </button>
              </div>
            ) : null}

            <div className="drawer-body">
              {saved.length === 0 ? (
                <div
                  style={{
                    padding: "2rem 0.5rem",
                    textAlign: "center",
                    color: "var(--text-muted)",
                    fontSize: "0.85rem",
                    lineHeight: 1.6,
                  }}
                >
                  Henüz kaydedilmiş bir terim yok. Sonuç satırlarındaki yer imi
                  düğmesiyle terimleri defterinize ekleyip listeleyebilir veya
                  kart çevirerek çalışabilirsiniz.
                </div>
              ) : activeTab === "list" ? (
                filteredSaved.length === 0 ? (
                  <p
                    style={{
                      padding: "1rem 0",
                      fontSize: "0.83rem",
                      color: "var(--text-muted)",
                    }}
                  >
                    Aramanızla eşleşen kayıt bulunamadı.
                  </p>
                ) : (
                  filteredSaved.map((item) => (
                    <div key={item.id} className="saved-item-card">
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: "0.4rem",
                            alignItems: "baseline",
                            fontSize: "0.88rem",
                          }}
                        >
                          <Link
                            href={termPath(cleanLookupTarget(item.sourceTerm), item.sourceLang)}
                            className="term-link"
                            onClick={() => setDrawerOpen(false)}
                          >
                            {item.sourceTerm}
                          </Link>
                          <span style={{ color: "var(--text-muted)" }}>→</span>
                          <Link
                            href={termPath(cleanLookupTarget(item.targetTerm), item.sourceLang === "tr" ? "en" : "tr")}
                            className="target-link"
                            onClick={() => setDrawerOpen(false)}
                          >
                            {item.targetTerm}
                          </Link>
                        </div>
                        <div
                          style={{
                            marginTop: "0.28rem",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.35rem",
                          }}
                        >
                          <span className="cat-badge">{item.categoryTr}</span>
                          <span className="mono-meta">
                            {item.sourceLang.toUpperCase()}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="row-action-btn"
                        onClick={() => toggleSavedWord(item)}
                        title="Defterden kaldır"
                        aria-label={`${item.sourceTerm} kaydını kaldır`}
                      >
                        <Trash2 size={14} strokeWidth={1.8} />
                      </button>
                    </div>
                  ))
                )
              ) : currentCard ? (
                /* Flashcard Self-Testing View */
                <div className="flashcard-stage">
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span className="flashcard-counter">
                      Kart {String(safeCardIndex + 1).padStart(2, "0")} /{" "}
                      {String(saved.length).padStart(2, "0")}
                    </span>
                    <span className="flashcard-meta">
                      {flipped ? "Karşılık" : "Kaynak Terim"}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="flashcard"
                    onClick={() => setFlipped((f) => !f)}
                    aria-label={
                      flipped
                        ? "Ön yüze dönmek için tıklayın"
                        : "Karşılığını görmek için kartı çevirin"
                    }
                  >
                    <span className="flashcard-meta">
                      {currentCard.categoryTr} ·{" "}
                      {flipped
                        ? currentCard.sourceLang === "en"
                          ? "TR"
                          : "EN"
                        : currentCard.sourceLang.toUpperCase()}
                    </span>

                    {flipped ? (
                      <>
                        <span
                          style={{
                            fontSize: "0.82rem",
                            color: "var(--text-muted)",
                          }}
                        >
                          {currentCard.sourceTerm}
                        </span>
                        <span className="flashcard-target">
                          {currentCard.targetTerm}
                        </span>
                      </>
                    ) : (
                      <span className="flashcard-term">
                        {currentCard.sourceTerm}
                      </span>
                    )}

                    <span
                      className="flashcard-hint"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.3rem",
                      }}
                    >
                      <RotateCw size={12} strokeWidth={1.8} />
                      <span>
                        {flipped
                          ? "Kaynak terime dön"
                          : "Karşılığı görmek için çevir"}
                      </span>
                    </span>
                  </button>

                  <div className="flashcard-controls">
                    <button
                      type="button"
                      className="flashcard-nav-btn"
                      onClick={goPrevCard}
                      disabled={saved.length <= 1}
                    >
                      <ChevronLeft size={14} />
                      <span>Önceki</span>
                    </button>

                    <Link
                      href={termPath(cleanLookupTarget(currentCard.sourceTerm), currentCard.sourceLang)}
                      onClick={() => setDrawerOpen(false)}
                      className="mono-meta"
                      style={{
                        textDecoration: "underline",
                        textUnderlineOffset: "3px",
                      }}
                    >
                      Maddeye git ↗
                    </Link>

                    <button
                      type="button"
                      className="flashcard-nav-btn"
                      onClick={goNextCard}
                      disabled={saved.length <= 1}
                    >
                      <span>Sonraki</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function cleanLookupTarget(term: string): string {
  return term.replace(/\s*\([^)]*\)\s*/g, "").split("/")[0].trim();
}

function escapeMdCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function escapeCsvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}
