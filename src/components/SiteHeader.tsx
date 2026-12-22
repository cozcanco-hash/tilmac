"use client";

import Link from "next/link";
import { Moon, Sun } from "lucide-react";
import { useEffect } from "react";

const THEME_KEY = "tilmac:theme";

export function SiteHeader() {
  useEffect(() => {
    function syncTheme() {
      try {
        const theme = localStorage.getItem(THEME_KEY);
        if (theme === "dark" || theme === "light") {
          document.documentElement.dataset.theme = theme;
        } else {
          delete document.documentElement.dataset.theme;
        }
      } catch {
        // The system preference still works when storage is disabled.
      }
    }
    syncTheme();
    window.addEventListener("storage", syncTheme);
    return () => window.removeEventListener("storage", syncTheme);
  }, []);

  function toggleTheme() {
    const root = document.documentElement;
    const dark = root.dataset.theme
      ? root.dataset.theme === "dark"
      : window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = dark ? "light" : "dark";
    root.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Keep the choice for this session.
    }
  }

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand-link" aria-label="Tilmaç ana sayfa">
          Tilmaç
        </Link>
        <button
          className="icon-btn"
          id="toggle-theme-btn"
          type="button"
          onClick={toggleTheme}
          aria-label="Tema değiştir"
        >
          <Moon className="moon" size={17} strokeWidth={1.8} />
          <Sun className="sun" size={17} strokeWidth={1.8} />
        </button>
      </div>
    </header>
  );
}
