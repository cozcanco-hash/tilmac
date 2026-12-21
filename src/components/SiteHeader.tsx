"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Bookmark, Moon, Sun, Trash2, X } from "lucide-react";
import { toTermSlug } from "@/lib/turkish";

export interface SavedWordItem {
  id: string;
  sourceTerm: string;
  sourceLang: "tr" | "en";
  targetTerm: string;
  categoryTr: string;
}

export const WORDBOOK_STORAGE_KEY = "tilmac:wordbook:v1";
export const WORDBOOK_EVENT = "tilmac:wordbook-updated";

export function readSavedWords(): SavedWordItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(WORDBOOK_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedWordItem[]) : [];
  } catch {
    return [];
  }
}

export function toggleSavedWord(item: SavedWordItem): SavedWordItem[] {
  const current = readSavedWords();
  const exists = current.some((w) => w.id === item.id);
  const next = exists
    ? current.filter((w) => w.id !== item.id)
    : [item, ...current];
  try {
    localStorage.setItem(WORDBOOK_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(WORDBOOK_EVENT));
  } catch {
    // Ignore quota issues
  }
  return next;
}

export function SiteHeader() {
  const [saved, setSaved] = useState<SavedWordItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");

  const syncWords = useCallback(() => {
    setSaved(readSavedWords());
  }, []);

  useEffect(() => {
    syncWords();
    window.addEventListener(WORDBOOK_EVENT, syncWords);
    window.addEventListener("storage", syncWords);

    const storedTheme = localStorage.getItem("tilmac:theme");
    if (storedTheme === "dark" || storedTheme === "light") {
      setTheme(storedTheme);
      document.documentElement.setAttribute("data-theme", storedTheme);
    } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      setTheme("dark");
    }

    return () => {
      window.removeEventListener(WORDBOOK_EVENT, syncWords);
      window.removeEventListener("storage", syncWords);
    };
  }, [syncWords]);

  const handleToggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("tilmac:theme", next);
    } catch {
      // Ignore
    }
  };

  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <Link href="/" className="brand-link" id="header-brand-link">
            <span className="brand-mark">T·M</span>
            <span>Tilmaç</span>
            <span className="brand-sub">Çok Bağlamlı Sözlük</span>
          </Link>

          <div className="header-actions">
            <button
              type="button"
              id="open-wordbook-btn"
              className="icon-btn"
              onClick={() => setDrawerOpen(true)}
            >
              <Bookmark size={15} />
              <span>Kelime Defterim</span>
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
              {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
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
          <div
            className="drawer-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="drawer-header">
              <strong>Kelime Defterim ({saved.length})</strong>
              <button
                type="button"
                className="row-action-btn"
                onClick={() => setDrawerOpen(false)}
                aria-label="Kapat"
              >
                <X size={18} />
              </button>
            </div>

            <div className="drawer-body">
              {saved.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: "0.88rem" }}>
                  Henüz kaydedilmiş bir terim yok. Sonuç tablolarındaki yer imi
                  simgesine tıklayarak önemli sektörel karşılıkları buraya
                  ekleyebilirsiniz.
                </p>
              ) : (
                saved.map((item) => (
                  <div key={item.id} className="saved-item-card">
                    <div>
                      <div style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                        <Link
                          href={`/cevir/${toTermSlug(item.sourceTerm)}`}
                          className="term-link"
                          onClick={() => setDrawerOpen(false)}
                        >
                          {item.sourceTerm}
                        </Link>
                        <span style={{ color: "var(--text-muted)" }}>→</span>
                        <Link
                          href={`/cevir/${toTermSlug(cleanLookupTarget(item.targetTerm))}`}
                          className="target-link"
                          onClick={() => setDrawerOpen(false)}
                        >
                          {item.targetTerm}
                        </Link>
                      </div>
                      <span
                        className="cat-badge"
                        style={{ marginTop: "0.35rem" }}
                      >
                        {item.categoryTr}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="row-action-btn"
                      onClick={() => setSaved(toggleSavedWord(item))}
                      title="Defterden kaldır"
                      aria-label="Defterden kaldır"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))
              )}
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
