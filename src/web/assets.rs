//! Embedded static assets: self-hosted Geist variable fonts, stylesheet, minimal vanilla JS,
//! favicon, robots.txt, and web manifest.

use crate::crawlers::BULK_CRAWLERS;

pub const ASSET_VERSION: &str = "r1";

pub const FAVICON_ICO: &[u8] = include_bytes!("../../assets/favicon.ico");
pub const GEIST_LATIN_WOFF2: &[u8] = include_bytes!("../../assets/fonts/geist-latin.woff2");
pub const GEIST_LATIN_EXT_WOFF2: &[u8] = include_bytes!("../../assets/fonts/geist-latin-ext.woff2");

pub const STYLE_CSS: &str = r#"@font-face {
  font-family: "Geist";
  font-style: normal;
  font-weight: 400 700;
  font-display: swap;
  src: url("/assets/fonts/geist-latin-ext.woff2") format("woff2");
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF;
}
@font-face {
  font-family: "Geist";
  font-style: normal;
  font-weight: 400 700;
  font-display: swap;
  src: url("/assets/fonts/geist-latin.woff2") format("woff2");
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

:root {
  color-scheme: light dark;
  --font-geist-sans: "Geist";
  --bg-canvas: light-dark(#faf9f7, #0c0d0f);
  --bg-surface: light-dark(#fff, #131519);
  --bg-subtle: light-dark(#f3f1ed, #20242c);
  --text-primary: light-dark(#111317, #f2f1ee);
  --text-secondary: light-dark(#4b515d, #a3a9b5);
  --text-muted: light-dark(#666d79, #959daa);
  --border-subtle: light-dark(#e6e3dc, #272b33);
  --border-strong: light-dark(#cfcbc1, #404856);
  --emerald-ink: light-dark(#17643d, #72cd9e);
  --shadow: 0 8px 24px -8px rgb(17 19 23 / 8%), 0 1px 3px rgb(17 19 23 / 4%);
  --gutter: clamp(1rem, 4.5vw, 1.5rem);
}

:root[data-theme="light"] { color-scheme: light; }
:root[data-theme="dark"] { color-scheme: dark; }

* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  min-height: 100vh;
  min-height: 100svh;
  display: flex;
  flex-direction: column;
  background: var(--bg-canvas);
  color: var(--text-primary);
  font-family: var(--font-geist-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

a { color: inherit; text-decoration: none; }
button, input { font: inherit; color: inherit; background: transparent; border: 0; }
button, summary { cursor: pointer; }
button:focus-visible, a:focus-visible, summary:focus-visible {
  outline: 2px solid var(--emerald-ink);
  outline-offset: 3px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  white-space: nowrap;
  clip-path: inset(50%);
}

[hidden] { display: none !important; }

.site-header { border-bottom: 1px solid var(--border-subtle); }

.header-inner {
  max-width: 1020px;
  margin: auto;
  padding: 0 var(--gutter);
  min-height: 60px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.brand-link {
  font-size: 1.15rem;
  font-weight: 600;
  letter-spacing: -.035em;
}

.icon-btn, .copy-btn, .clear-btn {
  display: grid;
  place-items: center;
  flex: none;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 7px;
  color: var(--text-secondary);
}

.icon-btn:hover, .copy-btn:hover, .clear-btn:hover { background: var(--bg-subtle); }
.icon-btn .sun, [data-theme="dark"] .moon { display: none; }
[data-theme="dark"] .sun { display: block; }

@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) .moon { display: none; }
  :root:not([data-theme]) .sun { display: block; }
}

.translation-page {
  width: min(100%, 45rem);
  margin: 0 auto;
  padding: clamp(2rem, 8svh, 5rem) var(--gutter) 3rem;
  flex: 1;
}

.home { padding-top: clamp(3rem, 26svh, 19rem); }

.home-title {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: .42em;
  font-size: clamp(1.55rem, 4.5vw, 2.15rem);
  font-weight: 600;
  letter-spacing: -.035em;
  line-height: 1.2;
  margin-bottom: 1.55rem;
}

.home-title svg {
  width: .78em;
  height: .78em;
  color: var(--text-muted);
}

.search-shell { position: relative; }

.search-form {
  display: flex;
  align-items: center;
  padding: 5px;
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-radius: 10px;
  box-shadow: 0 1px 2px rgb(17 19 23 / 4%);
}

.search-form:focus-within {
  border-color: var(--text-primary);
  box-shadow: var(--shadow);
}

.search-icon { margin-left: .7rem; flex: none; color: var(--text-muted); }

.search-input {
  flex: 1;
  min-width: 0;
  padding: .63rem .8rem;
  text-overflow: ellipsis;
  font-size: 1.0625rem;
  outline: none;
}

.search-input::placeholder { color: var(--text-muted); opacity: 1; }
.clear-btn { margin-right: 4px; color: var(--text-muted); }

.search-submit-btn {
  flex: none;
  min-height: 44px;
  padding: 0 1.4rem;
  border-radius: 6px;
  color: var(--bg-surface);
  background: var(--text-primary);
  font-size: .9375rem;
  font-weight: 500;
}

.search-submit-btn:hover { opacity: .89; }
.search-submit-btn:disabled { opacity: .7; cursor: progress; }

.suggestions {
  position: absolute;
  inset: calc(100% + 6px) 0 auto;
  z-index: 1;
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  background: var(--bg-surface);
  box-shadow: var(--shadow);
  overflow: hidden;
}

.suggestions button {
  width: 100%;
  display: flex;
  gap: 1rem;
  justify-content: space-between;
  align-items: baseline;
  padding: .8rem 1rem;
  font-size: .93rem;
  font-weight: 500;
}

.suggestions button + button { border-top: 1px solid var(--border-subtle); }
.suggestions button:is(:hover, [aria-selected="true"]) { background: var(--bg-subtle); }
.suggestions span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.suggestions span:last-child { color: var(--text-secondary); font-weight: 400; }

.result, .empty-result {
  margin: clamp(1.5rem, 5vw, 2.25rem) .2rem 0;
  overflow-wrap: anywhere;
}

.result-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: .25rem 1rem;
  padding-bottom: .85rem;
  border-bottom: 1px solid var(--border-subtle);
}

.result-heading h1, .empty-result h1 {
  font-size: 1.125rem;
  line-height: 1.4;
  font-weight: 500;
  letter-spacing: -.01em;
}

.result-heading span, .other-lang { color: var(--text-muted); font-size: .875rem; }

.translation {
  margin-top: .9rem;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
}

.translation p {
  font-size: clamp(1.5rem, 4vw, 1.875rem);
  font-weight: 600;
  letter-spacing: -.028em;
  line-height: 1.35;
  color: var(--emerald-ink);
}

.copy-btn { position: relative; margin-right: -.5rem; }
.copy-btn .icon-check { display: none; }
.copy-btn[data-copied="true"] .icon-copy { display: none; }
.copy-btn[data-copied="true"] .icon-check { display: block; }
.copy-error {
  position: absolute;
  top: 100%;
  right: 0;
  white-space: nowrap;
  background: var(--bg-surface);
  padding: .35rem .5rem;
  font-size: .85rem;
}

.alternates, .empty-result p {
  color: var(--text-secondary);
  margin-top: .4rem;
  line-height: 1.65;
}

.result details { margin-top: .65rem; }
.result summary {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  gap: .4rem;
  font-size: .875rem;
  color: var(--text-secondary);
}

.result summary::-webkit-details-marker { display: none; }
.result details[open] summary svg { transform: rotate(180deg); }
.result ul { list-style: none; }
.result li { border-bottom: 1px solid var(--border-subtle); }
.result > details li { padding: .5rem 0; }

.spelling-variant {
  display: inline-block;
  margin-top: .5rem;
  padding-block: .7rem;
  color: var(--text-secondary);
  font-size: .95rem;
}
.spelling-variant span:first-child {
  color: var(--emerald-ink);
  text-decoration: underline;
  text-underline-offset: .2em;
}
.word-expressions { margin-top: 2rem; }
.spelling-variant + .word-expressions { margin-top: 1rem; }
.word-expressions h2 {
  font-size: 1.05rem;
  font-weight: 600;
  letter-spacing: -.015em;
  padding-bottom: .7rem;
  border-bottom: 1px solid var(--border-strong);
}
.expressions a {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
  column-gap: 1.5rem;
  padding: .78rem 0;
  font-size: .965rem;
}
.expressions a:hover span:first-child, .expressions a:focus-visible span:first-child {
  text-decoration: underline;
  text-underline-offset: .2em;
}
.expressions span:first-child { font-weight: 500; }
.expressions span:last-child { color: var(--text-secondary); }
.result .word-expressions details { margin-top: .25rem; }

.other-lang {
  display: inline-flex;
  align-items: center;
  gap: .45rem;
  padding-block: .65rem;
  margin-block: -.65rem;
}

.empty-result a, .other-lang:hover, .site-footer a:hover, .result summary:hover {
  text-decoration: underline;
  text-underline-offset: .2em;
}

.empty-result a { color: var(--emerald-ink); }
.loading { color: var(--text-muted); }
.site-footer {
  text-align: center;
  padding: 1rem var(--gutter) 1.5rem;
  color: var(--text-muted);
  font-size: .8rem;
}

.sources-page {
  max-width: 46rem;
  margin: 0 auto;
  padding: clamp(1.5rem, 5vw, 3rem) 1.25rem 4rem;
  color: var(--text-secondary);
  font-size: 1rem;
  line-height: 1.65;
  overflow-wrap: anywhere;
  flex: 1;
}
.sources-page h1, .sources-page h2 {
  color: var(--text-primary);
  letter-spacing: -.025em;
  line-height: 1.22;
  margin-bottom: .65rem;
}
.sources-page h1 { margin-top: 1rem; font-size: clamp(1.7rem, 5vw, 2.25rem); }
.sources-page h2 { font-size: 1.2rem; }
.sources-page section { border-top: 1px solid var(--border-strong); margin-top: 1.5rem; padding-top: 1.5rem; }
.sources-page p + p, .sources-page ul { margin-top: .65rem; }
.sources-page details { margin: .75rem 0; }
.sources-page summary { cursor: pointer; color: var(--text-primary); }
.sources-page ul { padding-left: 1.25rem; }
.sources-page li + li { margin-top: .35rem; }
.sources-page a { color: var(--emerald-ink); text-decoration: underline; text-underline-offset: .18em; }

@media (max-width: 480px) {
  .header-inner { min-height: 54px; }
  .home { padding-top: clamp(2.5rem, 18svh, 10rem); }
  .search-icon { margin-left: .45rem; }
  .search-input { padding-inline: .55rem; font-size: 1rem; }
  .search-submit-btn { padding-inline: 1rem; }
  .clear-btn { width: 2rem; }
  .suggestions button { padding-inline: .8rem; }
  .result-heading span, .other-lang { font-size: .8rem; }
  .expressions a { grid-template-columns: minmax(0, 1fr); gap: .12rem; padding: .65rem 0; }
  .expressions span:last-child { font-size: .925rem; }
}
"#;

pub const THEME_JS: &str = r#"(function(){try{var t=localStorage.getItem("tilmac:theme");if(t==="dark"||t==="light"){document.documentElement.dataset.theme=t;}}catch(_){}})();"#;

pub const APP_JS: &str = r#"(() => {
  const THEME_KEY = "tilmac:theme";

  function syncTheme() {
    try {
      const t = localStorage.getItem(THEME_KEY);
      if (t === "dark" || t === "light") document.documentElement.dataset.theme = t;
      else delete document.documentElement.dataset.theme;
    } catch {}
  }
  syncTheme();
  window.addEventListener("storage", syncTheme);

  const themeBtn = document.getElementById("toggle-theme-btn");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const root = document.documentElement;
      const dark = root.dataset.theme
        ? root.dataset.theme === "dark"
        : window.matchMedia("(prefers-color-scheme: dark)").matches;
      const next = dark ? "light" : "dark";
      root.dataset.theme = next;
      try { localStorage.setItem(THEME_KEY, next); } catch {}
    });
  }

  function lookupText(s) {
    return s.trim().normalize("NFC").replace(/[‘’ʼ]/g, "'").replace(/[‐‑]/g, "-");
  }

  function termPath(term, lang) {
    const slug = encodeURIComponent(term.trim().normalize("NFC").replace(/\s+/g, " "));
    return "/cevir/" + slug + (lang ? "?lang=" + lang : "");
  }

  const shell = document.querySelector(".search-shell");
  if (shell) {
    const form = shell.querySelector("form.search-form");
    const input = shell.querySelector("input.search-input");
    const clearBtn = shell.querySelector("button.clear-btn");
    const submitBtn = shell.querySelector("button.search-submit-btn");
    const list = shell.querySelector(".suggestions");
    const resultSlot = document.getElementById("result-slot");

    const initialQuery = shell.dataset.initialQuery || "";
    const initialLang = shell.dataset.language || "";
    const initialTerm = lookupText(initialQuery);
    const listId = list ? list.id : "suggestions-list";

    let items = [];
    let active = -1;
    let editing = false;
    let pending = false;
    let timer = null;
    let controller = null;

    function syncVisibility() {
      const val = input.value;
      if (clearBtn) clearBtn.hidden = val.length === 0;
      if (resultSlot) resultSlot.hidden = lookupText(val) !== initialTerm;
    }

    function renderSuggestions() {
      const open = editing && items.length > 0;
      input.setAttribute("aria-expanded", String(open));
      if (open) {
        input.setAttribute("aria-controls", listId);
      } else {
        input.removeAttribute("aria-controls");
      }
      if (open && active >= 0) {
        input.setAttribute("aria-activedescendant", listId + "-" + active);
      } else {
        input.removeAttribute("aria-activedescendant");
      }
      list.hidden = !open;
      list.textContent = "";
      if (!open) return;

      items.forEach((item, index) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = listId + "-" + index;
        btn.setAttribute("role", "option");
        btn.tabIndex = -1;
        btn.setAttribute("aria-selected", String(index === active));

        const s1 = document.createElement("span");
        s1.lang = item.lang;
        s1.textContent = item.term;
        const s2 = document.createElement("span");
        s2.lang = item.lang === "en" ? "tr" : "en";
        s2.textContent = item.previewTarget;

        btn.append(s1, s2);
        btn.addEventListener("mousedown", (e) => e.preventDefault());
        btn.addEventListener("click", () => translate(item));
        list.appendChild(btn);
      });
    }

    function close() {
      editing = false;
      active = -1;
      renderSuggestions();
    }

    function scheduleFetch() {
      if (timer) clearTimeout(timer);
      if (controller) controller.abort();
      const term = lookupText(input.value);
      if (!editing || !term) {
        items = [];
        renderSuggestions();
        return;
      }
      controller = new AbortController();
      const sig = controller.signal;
      timer = setTimeout(async () => {
        try {
          const res = await fetch("/api/autocomplete?q=" + encodeURIComponent(term), { signal: sig });
          if (!res.ok) return;
          const data = await res.json();
          if (!sig.aborted && Array.isArray(data.items)) {
            items = data.items.slice(0, 4);
            active = -1;
            renderSuggestions();
          }
        } catch {}
      }, 120);
    }

    function translate(item) {
      if (pending) return;
      const term = lookupText(input.value);
      const text = item ? item.term : term;
      if (!text) {
        input.focus();
        return;
      }
      const lang = item ? item.lang : (text === initialQuery ? initialLang : "");
      close();
      pending = true;
      if (submitBtn) submitBtn.disabled = true;
      form.setAttribute("aria-busy", "true");
      input.value = text;
      input.blur();
      window.location.assign(termPath(text, lang || undefined));
    }

    let lastTerm = lookupText(input.value);
    input.addEventListener("input", () => {
      const nextTerm = lookupText(input.value);
      if (nextTerm !== lastTerm) {
        items = [];
        lastTerm = nextTerm;
      }
      editing = true;
      active = -1;
      syncVisibility();
      renderSuggestions();
      scheduleFetch();
    });

    input.addEventListener("focus", () => {
      if (lookupText(input.value) !== initialTerm) {
        editing = true;
        scheduleFetch();
      }
    });

    input.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      if (e.key === "Escape") {
        close();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const open = editing && items.length > 0;
      if (!open) {
        editing = true;
        scheduleFetch();
        return;
      }
      e.preventDefault();
      active = e.key === "ArrowDown"
        ? (active + 1) % items.length
        : (active <= 0 ? items.length - 1 : active - 1);
      renderSuggestions();
    });

    shell.addEventListener("focusout", (e) => {
      if (!shell.contains(e.relatedTarget)) close();
    });

    if (clearBtn) {
      clearBtn.addEventListener("mousedown", (e) => e.preventDefault());
      clearBtn.addEventListener("click", () => {
        input.value = "";
        lastTerm = "";
        items = [];
        editing = true;
        active = -1;
        syncVisibility();
        renderSuggestions();
        input.focus();
      });
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const open = editing && items.length > 0;
      translate(open && active >= 0 ? items[active] : undefined);
    });

    window.addEventListener("pageshow", () => {
      pending = false;
      if (submitBtn) submitBtn.disabled = false;
      form.setAttribute("aria-busy", "false");
      input.value = initialQuery;
      lastTerm = initialTerm;
      items = [];
      close();
      syncVisibility();
    });

    syncVisibility();
  }

  document.querySelectorAll("button.copy-btn[data-copy-text]").forEach((btn) => {
    const status = btn.querySelector('[role="status"]');
    let resetTimer = null;
    btn.addEventListener("click", async () => {
      if (resetTimer) clearTimeout(resetTimer);
      try {
        await navigator.clipboard.writeText(btn.dataset.copyText || "");
        btn.dataset.copied = "true";
        if (status) {
          status.className = "sr-only";
          status.textContent = "Kopyalandı";
        }
      } catch {
        btn.dataset.copied = "false";
        if (status) {
          status.className = "copy-error";
          status.textContent = "Kopyalanamadı";
        }
      }
      resetTimer = setTimeout(() => {
        btn.dataset.copied = "false";
        if (status) {
          status.className = "sr-only";
          status.textContent = "";
        }
      }, 1800);
    });
  });
})();
"#;

pub fn robots_txt(site_url: &str) -> String {
    let mut out = String::new();
    for bot in BULK_CRAWLERS {
        out.push_str(&format!("User-Agent: {bot}\nDisallow: /\n\n"));
    }
    out.push_str("User-Agent: *\nAllow: /\nAllow: /cevir/\nDisallow: /api/\n\n");
    out.push_str(&format!("Sitemap: {site_url}/sitemap.xml\n"));
    out
}

pub fn web_manifest_json() -> &'static str {
    r##"{"name":"Tilmaç — Türkçe ↔ İngilizce Çeviri","short_name":"Tilmaç","description":"Türkçe ve İngilizce kelimeleri ve ifadeleri iki yönde çevirin.","start_url":"/","display":"standalone","orientation":"portrait-primary","lang":"tr","dir":"ltr","theme_color":"#0C0D0F","background_color":"#FAF9F7","categories":["education","reference","books"],"icons":[{"src":"/favicon.ico","sizes":"any","type":"image/x-icon"}]}"##
}
