//! Fast, strictly escaped SSR HTML rendering for Tilmaç pages
//! (`/`, `/cevir/{slug}`, `/kaynaklar`).

use crate::dictionary::AlternativeHeadword;
use crate::lexicon_data::TERM_SOURCES;
use crate::turkish::{LanguageCode, MAX_TERM_LENGTH, term_path};
use crate::web::assets::ASSET_VERSION;
use crate::word_expressions::WordExpression;

const VISIBLE_EXPRESSIONS: usize = 8;

pub fn escape_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 8);
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

pub fn escape_json_ld(json: &str) -> String {
    json.replace('<', "\\u003c")
}

// Exact Lucide SVG icons matching the Next.js UI byte-for-byte in vector geometry.
const ICON_MOON: &str = r#"<svg class="moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/></svg>"#;
const ICON_SUN: &str = r#"<svg class="sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>"#;
const ICON_ARROW_HOME: &str = r#"<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></svg>"#;
const ICON_ARROW_SMALL: &str = r#"<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></svg>"#;
const ICON_SEARCH: &str = r#"<svg class="search-icon" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg>"#;
const ICON_X: &str = r#"<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>"#;
const ICON_COPY: &str = r#"<svg class="icon-copy" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>"#;
const ICON_CHECK: &str = r#"<svg class="icon-check" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>"#;
const ICON_CHEVRON_DOWN: &str = r#"<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>"#;

pub struct PageMeta<'a> {
    pub title: String,
    pub description: String,
    pub canonical: Option<String>,
    pub og_type: &'a str,
    pub og_url: String,
    pub robots: Option<&'a str>,
    pub site_url: &'a str,
}

fn render_layout(meta: &PageMeta<'_>, body: &str) -> String {
    let website_json_ld = serde_json::json!({
        "@context": "https://schema.org",
        "@type": "WebSite",
        "name": "Tilmaç",
        "url": meta.site_url,
        "potentialAction": {
            "@type": "SearchAction",
            "target": format!("{}/cevir/{{search_term_string}}", meta.site_url),
            "query-input": "required name=search_term_string",
        }
    })
    .to_string();

    let robots_tag = meta
        .robots
        .map(|r| format!(r#"<meta name="robots" content="{}">"#, escape_html(r)))
        .unwrap_or_default();
    let canonical_tag = meta
        .canonical
        .as_deref()
        .map(|c| format!(r#"<link rel="canonical" href="{}">"#, escape_html(c)))
        .unwrap_or_default();

    format!(
        r#"<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
{robots_tag}{canonical_tag}<meta property="og:type" content="{og_type}">
<meta property="og:locale" content="tr_TR">
<meta property="og:site_name" content="Tilmaç">
<meta property="og:url" content="{og_url}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="preload" href="/assets/fonts/geist-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/geist-latin-ext.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/style.css?v={v}">
<script src="/assets/theme.js?v={v}"></script>
</head>
<body>
<script type="application/ld+json">{json_ld}</script>
<header class="site-header">
  <div class="header-inner">
    <a href="/" class="brand-link" aria-label="Tilmaç ana sayfa">Tilmaç</a>
    <button class="icon-btn" id="toggle-theme-btn" type="button" aria-label="Tema değiştir">{moon}{sun}</button>
  </div>
</header>
{body}
<footer class="site-footer">
  <a href="/kaynaklar">Kaynaklar ve lisanslar</a>
</footer>
<script defer src="/assets/app.js?v={v}"></script>
</body>
</html>"#,
        title = escape_html(&meta.title),
        desc = escape_html(&meta.description),
        robots_tag = robots_tag,
        canonical_tag = canonical_tag,
        og_type = escape_html(meta.og_type),
        og_url = escape_html(&meta.og_url),
        v = ASSET_VERSION,
        json_ld = escape_json_ld(&website_json_ld),
        moon = ICON_MOON,
        sun = ICON_SUN,
        body = body,
    )
}

fn render_search_bar(
    initial_query: &str,
    language: Option<LanguageCode>,
    auto_focus: bool,
    children_html: &str,
) -> String {
    let lang_attr = language.map(LanguageCode::as_str).unwrap_or("");
    let autofocus_attr = if auto_focus { " autofocus" } else { "" };
    let clear_hidden = if initial_query.is_empty() { " hidden" } else { "" };
    let result_slot = if children_html.is_empty() {
        String::new()
    } else {
        format!(r#"<div id="result-slot">{children_html}</div>"#)
    };

    format!(
        r#"<div class="search-shell" data-initial-query="{q}" data-language="{lang}">
  <form class="search-form" action="/cevir" method="get" role="search" aria-label="Türkçe ve İngilizce çeviri" aria-busy="false">
    {search_icon}
    <input class="search-input" name="q" maxlength="{max_len}"{autofocus_attr} autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" placeholder="Kelime veya ifade" aria-label="Çevrilecek kelime veya ifade" role="combobox" aria-autocomplete="list" aria-expanded="false" value="{q}">
    <button type="button" class="clear-btn" aria-label="Temizle"{clear_hidden}>{x_icon}</button>
    <button class="search-submit-btn" type="submit">Çevir</button>
  </form>
  <div id="suggestions-list" role="listbox" aria-label="Çeviri önerileri" class="suggestions" hidden></div>
</div>
{result_slot}"#,
        q = escape_html(initial_query),
        lang = lang_attr,
        search_icon = ICON_SEARCH,
        max_len = MAX_TERM_LENGTH,
        autofocus_attr = autofocus_attr,
        clear_hidden = clear_hidden,
        x_icon = ICON_X,
        result_slot = result_slot,
    )
}

pub fn render_home_page(site_url: &str) -> String {
    let meta = PageMeta {
        title: "Tilmaç — Türkçe ↔ İngilizce Çeviri".to_string(),
        description: "Türkçe ve İngilizce kelimeleri, deyimleri ve ifadeleri iki yönde çevirin."
            .to_string(),
        canonical: Some(site_url.to_string()),
        og_type: "website",
        og_url: site_url.to_string(),
        robots: None,
        site_url,
    };
    let search = render_search_bar("", None, true, "");
    let body = format!(
        r#"<main class="translation-page home">
  <h1 class="home-title">Türkçe{arrow}<span class="sr-only"> ve </span>İngilizce</h1>
  {search}
</main>"#,
        arrow = ICON_ARROW_HOME,
        search = search,
    );
    render_layout(&meta, &body)
}

pub fn render_term_message_page(site_url: &str, message: &str) -> String {
    let meta = PageMeta {
        title: "Tilmaç — Türkçe ↔ İngilizce Çeviri".to_string(),
        description: "Türkçe ve İngilizce kelimeleri, deyimleri ve ifadeleri iki yönde çevirin."
            .to_string(),
        canonical: None,
        og_type: "website",
        og_url: site_url.to_string(),
        robots: Some("noindex, nofollow"),
        site_url,
    };
    let inner = format!(
        r#"<section class="empty-result" role="status"><p>{}</p></section>"#,
        escape_html(message)
    );
    let body = format!(
        r#"<main class="translation-page">{}</main>"#,
        render_search_bar("", None, false, &inner)
    );
    render_layout(&meta, &body)
}

pub struct TermPageData<'a> {
    pub query: &'a str,
    pub term: &'a str,
    pub language: Option<LanguageCode>,
    pub translations: &'a [String],
    pub source: Option<LanguageCode>,
    pub other: Option<&'a AlternativeHeadword>,
    pub variant: Option<&'a AlternativeHeadword>,
    pub suggestion: Option<&'a str>,
    pub expressions: &'a [WordExpression],
    pub canonical_url: String,
    pub site_url: &'a str,
}

fn render_expression_list(items: &[WordExpression], source: LanguageCode) -> String {
    let target = if source == LanguageCode::En { "tr" } else { "en" };
    let src = source.as_str();
    let mut out = String::from(r#"<ul class="expressions">"#);
    for item in items {
        let href = term_path(&item.term, Some(source));
        let joined = item.translations.join(", ");
        out.push_str(&format!(
            r#"<li><a href="{href}"><span lang="{src}">{term}</span><span lang="{target}">{tr}</span></a></li>"#,
            href = escape_html(&href),
            src = src,
            term = escape_html(&item.term),
            target = target,
            tr = escape_html(&joined),
        ));
    }
    out.push_str("</ul>");
    out
}

pub fn render_term_page(data: &TermPageData<'_>) -> String {
    let Some(first) = data.translations.first() else {
        let meta = PageMeta {
            title: "Çeviri bulunamadı | Tilmaç".to_string(),
            description: "Türkçe ve İngilizce kelimeleri, deyimleri ve ifadeleri iki yönde çevirin."
                .to_string(),
            canonical: None,
            og_type: "website",
            og_url: data.site_url.to_string(),
            robots: Some("noindex, follow"),
            site_url: data.site_url,
        };
        let sug_html = data
            .suggestion
            .map(|s| {
                format!(
                    r#"<p>Bunu mu demek istediniz? <a href="{}">{}</a></p>"#,
                    escape_html(&term_path(s, None)),
                    escape_html(s)
                )
            })
            .unwrap_or_default();
        let inner = format!(r#"<section class="empty-result"><h1>Çeviri bulunamadı.</h1>{sug_html}</section>"#);
        let body = format!(
            r#"<main class="translation-page">{}</main>"#,
            render_search_bar(data.query, data.language, false, &inner)
        );
        return render_layout(&meta, &body);
    };

    let source = data.source.unwrap_or(LanguageCode::En);
    let target = if source == LanguageCode::En {
        LanguageCode::Tr
    } else {
        LanguageCode::En
    };

    let page_title = format!(
        "{} — {} çevirisi",
        data.term,
        if source == LanguageCode::En {
            "Türkçe"
        } else {
            "İngilizce"
        }
    );
    let full_title = format!("{page_title} | Tilmaç");
    let description = format!(
        "{} — {}",
        data.term,
        data.translations
            .iter()
            .take(4)
            .cloned()
            .collect::<Vec<_>>()
            .join(", ")
    );

    let meta = PageMeta {
        title: full_title,
        description,
        canonical: Some(data.canonical_url.clone()),
        og_type: "article",
        og_url: data.canonical_url.clone(),
        robots: None,
        site_url: data.site_url,
    };

    let direction = if source == LanguageCode::En {
        "İngilizce → Türkçe"
    } else {
        "Türkçe → İngilizce"
    };
    let switch_label = if source == LanguageCode::En {
        "Türkçeden İngilizceye çevir"
    } else {
        "İngilizceden Türkçeye çevir"
    };

    let defined_term_json = serde_json::json!({
        "@context": "https://schema.org",
        "@type": "DefinedTerm",
        "name": data.term,
        "description": data.translations.iter().take(5).cloned().collect::<Vec<_>>().join(", "),
        "inDefinedTermSet": format!("{}/", data.site_url),
    })
    .to_string();

    let heading_right = match data.other {
        Some(other) => format!(
            r#"<a href="{href}" title="{label}" aria-label="{label}" class="other-lang">{dir}{icon}</a>"#,
            href = escape_html(&term_path(&other.term, Some(other.lang))),
            label = escape_html(switch_label),
            dir = direction,
            icon = ICON_ARROW_SMALL,
        ),
        None => format!(r#"<span>{direction}</span>"#),
    };

    let rest = &data.translations[1..];
    let alternates_html = if !rest.is_empty() {
        let top3 = rest
            .iter()
            .take(3)
            .cloned()
            .collect::<Vec<_>>()
            .join(", ");
        format!(
            r#"<p class="alternates" lang="{}">{}</p>"#,
            target.as_str(),
            escape_html(&top3)
        )
    } else {
        String::new()
    };

    let more_translations_html = if rest.len() > 3 {
        let mut lis = String::new();
        for t in &rest[3..] {
            lis.push_str(&format!("<li>{}</li>", escape_html(t)));
        }
        format!(
            r#"<details><summary>Diğer karşılıklar {icon}</summary><ul lang="{lang}">{lis}</ul></details>"#,
            icon = ICON_CHEVRON_DOWN,
            lang = target.as_str(),
            lis = lis,
        )
    } else {
        String::new()
    };

    let variant_html = match data.variant {
        Some(v) => format!(
            r#"<a class="spelling-variant" href="{href}"><span>{term}</span> → <span lang="en">{target}</span></a>"#,
            href = escape_html(&term_path(&v.term, Some(LanguageCode::Tr))),
            term = escape_html(&v.term),
            target = escape_html(&v.target),
        ),
        None => String::new(),
    };

    let expressions_html = if !data.expressions.is_empty() {
        let visible = &data.expressions[..data.expressions.len().min(VISIBLE_EXPRESSIONS)];
        let visible_list = render_expression_list(visible, source);
        let more = if data.expressions.len() > VISIBLE_EXPRESSIONS {
            format!(
                r#"<details><summary>Diğer ifadeler {icon}</summary>{list}</details>"#,
                icon = ICON_CHEVRON_DOWN,
                list = render_expression_list(&data.expressions[VISIBLE_EXPRESSIONS..], source),
            )
        } else {
            String::new()
        };
        format!(
            r#"<section class="word-expressions" aria-label="Deyimler ve kalıplar"><h2>Deyimler ve kalıplar</h2>{visible_list}{more}</section>"#
        )
    } else {
        String::new()
    };

    let inner = format!(
        r#"<script type="application/ld+json">{json_ld}</script>
<section class="result" aria-label="Çeviri">
  <div class="result-heading">
    <h1 lang="{src}">{term}</h1>
    {heading_right}
  </div>
  <div class="translation">
    <p lang="{tgt}">{first}</p>
    <button type="button" class="copy-btn" title="Çeviriyi kopyala" aria-label="Çeviriyi kopyala" data-copy-text="{first}" data-copied="false">{copy}{check}<span role="status" class="sr-only"></span></button>
  </div>
  {alternates_html}{more_translations_html}{variant_html}{expressions_html}
</section>"#,
        json_ld = escape_json_ld(&defined_term_json),
        src = source.as_str(),
        term = escape_html(data.term),
        heading_right = heading_right,
        tgt = target.as_str(),
        first = escape_html(first),
        copy = ICON_COPY,
        check = ICON_CHECK,
        alternates_html = alternates_html,
        more_translations_html = more_translations_html,
        variant_html = variant_html,
        expressions_html = expressions_html,
    );

    let body = format!(
        r#"<main class="translation-page">{}</main>"#,
        render_search_bar(data.query, data.language, false, &inner)
    );
    render_layout(&meta, &body)
}

pub fn render_sources_page(site_url: &str) -> String {
    let canonical = format!("{site_url}/kaynaklar");
    let meta = PageMeta {
        title: "Kaynaklar ve lisanslar | Tilmaç".to_string(),
        description: "Tilmaç’taki kelimelerin, alan terimlerinin ve örnek cümlelerin kaynakları ile kullanım lisansları."
            .to_string(),
        canonical: Some(canonical.clone()),
        og_type: "website",
        og_url: canonical,
        robots: None,
        site_url,
    };

    let mut term_source_items = String::new();
    for src in TERM_SOURCES {
        term_source_items.push_str(&format!(
            r#"<li><code>{}</code> · <a href="{}">{}</a></li>"#,
            escape_html(src.code),
            escape_html(src.url),
            escape_html(src.title),
        ));
    }

    let body = format!(
        r#"<main class="sources-page">
  <a href="/">← Çeviriye dön</a>
  <h1>Kaynaklar ve lisanslar</h1>
  <p>Tilmaç, açık sözlükleri ve çift dilli örnekleri kendi hazırladığı çevirilerle bir araya getirir. Alan terimlerini seçerken aşağıdaki kurumların yayınlarından da yararlanıyoruz.</p>

  <section>
    <h2>Milyon ölçeği genişleme paketleri (Dalga 1–4)</h2>
    <p>Tilmaç’ın kelime, deyim, sektörel terim, bilimsel kavram, kolokasyon ve örnek cümle kapsamı tümüyle açık lisanslı kaynakların birleştirilmesi ve otomatik kalite/anlam filtrelerinden geçirilmesiyle genişletilmiştir. Her katman kendi lisans ve kaynak izlenebilirliğini korur:</p>
    <ul>
      <li><strong>Sözcük ağları ve temel söz varlığı:</strong> <a href="https://en-word.net/">Open English WordNet 2024</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>) ile <a href="https://github.com/StarlangSoftware/TurkishWordNet">Türkçe WordNet KeNet</a> (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>) eşanlam kümesi (synset) eşleştirmeleri; <a href="https://github.com/hermitdave/FrequencyWords">FrequencyWords</a> (MIT/CC) sıklık sıralaması.</li>
      <li><strong>Sektörel ve teknik terminoloji:</strong> <a href="https://www.fao.org/agrovoc/">FAO AGROVOC</a> tarım, gıda ve çevre kavramları (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), <a href="https://huggingface.co/datasets/musapeker/dergipark-tr-en-abstracts">DergiPark</a> (yalnızca CC BY ve CC BY-SA etiketli makale anahtar sözcükleri ayrı paketlerde), <a href="https://github.com/odoo/odoo">Odoo Community 19.0</a> (<a href="/kaynak/odoo-lisans.txt">LGPL v3</a>), <a href="https://opus.nlpl.eu/">OPUS</a> açık yazılım ve kamu derlemleri (KDE4, translatewiki, PHP, tldr-pages, infopankki, EUbookshop, Bianet).</li>
      <li><strong>Bilimsel ve ansiklopedik kavramlar:</strong> <a href="https://dumps.wikimedia.org/trwiki/">Türkçe Vikipedi</a> dil bağlantıları ve yönlendirmeleri (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>), <a href="https://www.wikidata.org/">Vikiveri</a> Q-kimlikleri (<a href="https://www.wikidata.org/wiki/Wikidata:Licensing">CC0</a>) ve OPUS LinguaTools-WikiTitles (CC BY-SA).</li>
      <li><strong>Kolokasyonlar, örnek cümleler ve çok dilli köprü:</strong> <a href="https://opus.nlpl.eu/">OPUS</a> açık paralel derlemleri — MaCoCu v2 (<a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0</a>), WikiMatrix, wikimedia, SETIMES, Wikipedia (CC BY-SA) ve Tatoeba v2026 (<a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>); çok dilli <a href="https://kaikki.org/">Kaikki / Wiktionary</a> üçgenlemesi (DE, FR, ES, RU, AZ; CC BY-SA 4.0) ve <a href="https://huggingface.co/datasets/cointegrated/panlex-meanings">PanLex</a> (<a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0</a>).</li>
    </ul>
  </section>

  <section>
    <h2>24 alanda terimler ve kalıplar</h2>
    <p><a href="/kaynak/alanlar.txt">Tilmaç için hazırladığımız çevirileri</a> ve <a href="/kaynak/alan-sayilari.txt">alanlara göre yeni kayıt sayılarını</a> inceleyebilirsiniz. Listelerdeki kodlar konu alanlarını gösterir. Bir terim birden çok sektörde kullanılabilir. Kaynaklardan seçilen çiftleri yazım ve anlam yakınlığı açısından otomatik olarak taradık. Her çeviri alan uzmanı incelemesinden geçmedi.</p>
    <details>
      <summary>Yeni kayıtların kaynakları ve lisansları</summary>
      <p>Makale yazarlarının Türkçe ve İngilizce terimlerini Musa Peker’in <a href="https://huggingface.co/datasets/musapeker/dergipark-tr-en-abstracts">DergiPark derleminden</a> seçtik. Dergi lisansı CC BY veya CC BY-SA olan kayıtları ayrı tuttuk. Anahtar sözcükleri ve birden fazla makalede geçen kısa ifadeleri eşleştirdik. Yazımı ve büyük harfleri düzenledik. Makale metinlerinin hakları yazarlarına ve dergilerine aittir.</p>
      <ul>
        <li><a href="/kaynak/dergipark-teknik.txt">Teknik terimler</a>, <a href="/kaynak/dergipark-meslek.txt">mesleki terimler</a> ve <a href="/kaynak/dergipark-egitim-saglik.txt">eğitim ve sağlık</a> seçkileri <a href="https://creativecommons.org/licenses/by/4.0/deed.tr">CC BY</a> kapsamındadır.</li>
        <li><a href="/kaynak/dergipark-sa.txt">Aynı lisansla paylaşılan terimler</a> için <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.tr">CC BY-SA</a> geçerlidir.</li>
      </ul>
      <p>Son sütunda her kaynak için dergi kodu ve makale numarası yer alır. Yazar ve yayın bilgilerine ulaşmak için <a href="https://dergipark.org.tr/en/pub/sagakaderg/article/1000065">bu örnek bağlantıdaki</a> dergi kodunu ve makale numarasını değiştirin. İki kaynak varsa aralarında virgül bulunur.</p>
      <p><a href="/kaynak/tatoeba-konusma.txt">Konuşma örnekleri</a> ve <a href="/kaynak/tatoeba-is-seyahat.txt">iş, seyahat ve diğer alanlardaki ifadeler</a> aşağıda açıklanan Tatoeba arşivinden gelir. Sondaki noktalama işaretini kaldırdık, bazı yazımları düzelttik. Dosyalarda iki dilde de cümle numaraları ve katkıcılar yer alır. Lisans <a href="https://creativecommons.org/licenses/by/2.0/fr/">CC BY 2.0 Fransa</a>.</p>
      <p><a href="/kaynak/odoo.txt">Odoo Community seçkisi</a> için <a href="/kaynak/odoo-lisans.txt">LGPL v3 ve telif bildirimi</a> geçerlidir. Odoo S.A. ve katkıcıların çevirilerinden seçtiğimiz terimlerin yazımını düzenleyip alan kodu ekledik. Özgün çevirmen bilgileri için <a href="https://github.com/odoo/odoo/tree/f45e40046f1e9e43fb5b0f47f48d4941cf7408b9/addons">modül dizininde</a> son sütunda belirtilen modülün <code>i18n/tr.po</code> dosyasına bakın.</p>
      <p><a href="/kaynak/microsoft-alan.txt">Microsoft terimleri</a> için <a href="/kaynak/ms-pl.txt">Microsoft Public License</a>, <a href="/kaynak/vikiveri-alan.txt">Vikiveri başlıkları</a> için <a href="https://www.wikidata.org/wiki/Wikidata:Licensing">CC0</a> geçerlidir. Terim kimlikleri son sütundadır.</p>
    </details>
  </section>

  <section>
    <h2>Günlük İngilizce ve iş yazışmaları</h2>
    <p><a href="/kaynak/ifadeler.txt">Günlük ve iş İngilizcesi kalıpları</a> için Türkçe karşılıkları Tilmaç’ta hazırladık. İngilizce kullanımları kontrol ederken ABD Dışişleri Bakanlığının <a href="https://americanenglish.state.gov/resources/loop" lang="en">In the Loop</a> kılavuzundan, <a href="https://dictionary.cambridge.org/dictionary/english/" lang="en">Cambridge Dictionary</a> ve <a href="https://tatoeba.org/">Tatoeba</a> örneklerinden yararlandık.</p>
    <p>Listede <code>loop</code> kılavuzu, <code>cambridge</code> sözlük maddesini, <code>tatoeba</code> İngilizce örneğin numarasını ve yazarını gösterir. <code>topic</code> işaretli kalıpları ise British Council’ın <a href="https://learnenglish.britishcouncil.org/free-resources/speaking">konuşma</a> ve <a href="https://www.teachingenglish.org.uk/teaching-resources/teaching-adults/english-business/meetings-3-managing-meeting">toplantı yönetimi</a> gibi derslerindeki konulardan yola çıkarak hazırladık.</p>
    <p>Konuşma kalıpları ve örnek cümleler arasında <a href="https://tatoeba.org/">Tatoeba</a> katkıcılarının metinleri yer alıyor. Yeni seçkiyi <a href="https://www.manythings.org/anki/">ManyThings</a> üzerinden aldık. İfadeleri madde başına dönüştürürken sondaki noktalama işaretlerini kaldırdık.</p>
    <p><a href="https://creativecommons.org/licenses/by/2.0/fr/">CC BY 2.0 Fransa</a> lisanslı bu seçkide her iki dildeki katkıcıyı ve özgün cümleyi aşağıdaki listelerde bulabilirsiniz.</p>
    <ul>
      <li><a href="/kaynak/tatoeba-talk.txt">Konuşma kalıpları ve katkıcılar</a></li>
      <li><a href="/kaynak/tatoeba-examples.txt">Örnek cümleler ve katkıcılar</a></li>
      <li><a href="/kaynak/tatoeba-daily.txt">Günlük ifadeler ve katkıcılar</a></li>
      <li><a href="/kaynak/tatoeba-trade.txt">İş hayatında kullanılan ifadeler ve katkıcılar</a></li>
    </ul>
    <p>Son iki listede özgün cümlelerin numaraları ve yazarları yer alıyor. Bir cümleyi açmak için <a href="https://tatoeba.org/en/sentences/show/505870">bu örnek bağlantının</a> sonundaki sayıyı ilgili dilin cümle numarasıyla değiştirin.</p>
    <p>Tilmaç için ayrıca öbek fiiller, deyimler, e-posta kalıpları ve çift dilli kullanım örnekleri hazırladık. Öbek fiillerdeki kelime sıralaması için British Council’ın <a href="https://learnenglish.britishcouncil.org/free-resources/grammar/c1/word-order-phrasal-verbs" lang="en">Word order in phrasal verbs</a> dersinden yararlandık.</p>
  </section>

  <section>
    <h2>Mesleki terimler</h2>
    <p><a href="/kaynak/terimler.txt">Hukuk ve teknik İngilizce seçkisinde</a> her satırın son iki sütununda kaynak kodunu ve metinde geçen biçimi bulabilirsiniz. “=” işareti, büyük harf ve noktalama farkları dışında aynı sözcüklerin geçtiğini gösterir. Türkçe karşılıkları Tilmaç için hazırladık.</p>
    <details>
      <summary>Seçkinin kaynakları</summary>
      <ul>{term_source_items}</ul>
    </details>
    <p>Bilişim ve iş süreçleriyle ilgili terimleri <a href="https://learn.microsoft.com/en-us/globalization/reference/microsoft-terminology">Microsoft Terminology Collection</a> içinden seçtik. Bir terimin farklı sektörlerde başka karşılıkları olabilir. <a href="https://github.com/cozcanco-hash/tilmac/blob/main/data/professional/microsoft.tsv">Terim listesi</a> özgün kayıt numaralarını içerir. Bu seçki için <a href="/kaynak/ms-pl.txt" lang="en">Microsoft Public License</a> geçerlidir.</p>
    <p>Bilim, mühendislik, hukuk ve diğer alanlarda aynı <a href="https://www.wikidata.org/">Vikiveri</a> kavramına bağlı Türkçe ve İngilizce başlıkları <a href="https://dumps.wikimedia.org/trwiki/">Wikimedia verilerinden</a> eşleştirdik. <a href="https://github.com/cozcanco-hash/tilmac/blob/main/data/professional/wikidata.tsv">Kavram listesi</a> her kaydın <a href="https://www.wikidata.org/wiki/Wikidata:Licensing">CC0</a> kapsamındaki Vikiveri kimliğini içerir.</p>
    <p>Eşleştirmeleri yazım ve anlam yakınlığına göre otomatik olarak süzdük. Her terim uzman incelemesinden geçmedi. Hukuki ve tıbbi kullanımlarda ilgili kurumun güncel metnini kontrol edin.</p>
  </section>

  <section>
    <h2>İş İngilizcesi ve finans</h2>
    <p>Finans terimlerinde <a href="https://tcmb.gov.tr/wps/wcm/connect/TR/TCMB%2BTR/Main%2BMenu/Banka%2BHakkinda/Egitim-Akademik/Terimler%2BSozlugu/">TCMB Terimler Sözlüğü</a>, yazışma ve toplantı kalıplarında British Council’ın <a href="https://learnenglish.britishcouncil.org/free-resources/business/english-emails" lang="en">English for emails</a> dersleri başvuru kaynaklarımız arasındadır.</p>
  </section>

  <section>
    <h2>Hukuk</h2>
    <p>Hukuki kavramların kapsamı ülkeye ve yargı sistemine göre değişebilir. Örnek cümleler dil öğrenimi içindir.</p>
    <ul>
      <li><a href="https://sozluk.adalet.gov.tr/Harf/%C3%82">Adalet Bakanlığı Hukuk Sözlüğü</a> · âkit</li>
      <li>Avrupa İnsan Hakları Sözleşmesi · <a href="https://www.echr.coe.int/documents/d/echr/convention_tur">Türkçe</a> ve <a href="https://www.echr.coe.int/documents/d/echr/convention_eng">İngilizce</a></li>
      <li>6698 sayılı Kişisel Verilerin Korunması Kanunu · <a href="https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6698.pdf">Türkçe</a> ve <a href="https://www.kvkk.gov.tr/Icerik/6649/Personal-Data-Protection-Law">İngilizce</a></li>
      <li><a href="https://www.justice.gov/usao/justice-101/glossary">ABD Adalet Bakanlığı hukuk terimleri sözlüğü</a></li>
    </ul>
  </section>

  <section>
    <h2>Bilişim, mühendislik ve ölçü birimleri</h2>
    <p>Teknik kavramlar için Microsoft Learn’ün <a href="https://learn.microsoft.com/tr-tr/dotnet/standard/glossary">.NET sözlüğü</a> ve <a href="https://learn.microsoft.com/tr-tr/azure/architecture/patterns/">Azure mimari desenleri</a> ile <a href="https://jcgm.bipm.org/vim/en/2.26.html">Uluslararası Metroloji Sözlüğü</a> başvuru kaynaklarımız arasındadır.</p>
    <p>Seçili nesne adlarını ve ölçü birimlerini <a href="https://github.com/unicode-org/cldr-json/tree/48.0.0">Unicode CLDR 48</a> verisindeki ortak tanımlayıcılarla eşleştirdik. <a href="/kaynak/unicode.txt">Unicode lisansı ve telif bildirimi</a></p>
  </section>

  <section>
    <h2>Temel sözlük</h2>
    <p>Türkçe yazımda <a href="https://tdk.gov.tr/icerik/yazim-kurallari/duzeltme-isareti/">TDK’nın düzeltme işareti kurallarını</a> esas aldık. “Hala” ve “hâlâ” gibi anlamı değişen sözcükler ayrı sonuçlarda gösterilir.</p>
    <p><a href="https://kaikki.org/">Kaikki</a> üzerinden derlenen <a href="https://en.wiktionary.org/">Wiktionary</a> ve <a href="https://tr.wiktionary.org/">Vikisözlük</a> verileri <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.tr">CC BY-SA 4.0</a> kapsamındadır. Maddelere yazım, sınıflandırma ve sıralama düzenlemeleri uyguladık. Diğer kaynaklar arasında <a href="https://freedict.org/">FreeDict</a> ve Tatoeba yer alır.</p>
  </section>
</main>"#
    );

    render_layout(&meta, &body)
}
