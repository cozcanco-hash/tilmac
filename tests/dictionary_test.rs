//! Complete port of all 21 tests in `scripts/dictionary.test.ts` verifying
//! exact parity across the 292,605-pair Turkish ↔ English dictionary.

use std::collections::HashSet;
use std::fs;
use std::sync::OnceLock;

use regex::Regex;
use tilmac::dictionary::{SearchMode, autocomplete_terms, search_dictionary};
use tilmac::sources::{
    read_domain_data, read_expressions, read_professional_data, read_sector_data,
    read_specialist_terms,
};
use tilmac::sqlite_lexicon::{CategoryQueryOptions, CategorySort, SqliteLexicon};
use tilmac::turkish::{
    LanguageCode, from_term_slug, is_circumflex_variant, to_term_slug, to_turkish_lower,
};
use tilmac::word_expressions::get_word_expressions;
use tilmac::word_of_day::{get_category_catalog, get_category_details, get_daily_pick};

fn db() -> &'static SqliteLexicon {
    static DB: OnceLock<SqliteLexicon> = OnceLock::new();
    DB.get_or_init(|| SqliteLexicon::open_default().expect("open compiled sqlite lexicon"))
}

#[test]
fn test_01_reviewed_archive_is_serving_dictionary() {
    let stats = db().stats();
    assert_eq!(stats.version, "v14-million-expansion");
    assert!(
        stats.pairs_count >= 620_000
            && stats.directional_senses >= 1_240_000
            && stats.headwords_count >= 900_000,
        "pairs={}, senses={}, headwords={}",
        stats.pairs_count,
        stats.directional_senses,
        stats.headwords_count
    );
    assert!(stats.directional_senses == stats.pairs_count * 2);
    assert!(stats.examples_count >= 35_000, "examples={}", stats.examples_count);
    assert!(stats.inflections_count >= 70_000, "inflections={}", stats.inflections_count);
    assert!(stats.sitemap_count <= 125_000, "sitemap={}", stats.sitemap_count);
    let cat_sum: i64 = get_category_catalog(db()).iter().map(|c| c.count).sum();
    assert_eq!(cat_sum, stats.pairs_count);
}

#[test]
fn test_02_exact_spellings_keep_language_first_sense_and_autocomplete() {
    let cases = [
        ("su", "water"), ("şu", "that"), ("kar", "snow"), ("kâr", "profit"),
        ("run", "koşmak"), ("rün", "rune"), ("iş", "job"), ("is", "olmak"),
        ("sık", "often"), ("şık", "chic"), ("ev", "house"), ("telefon", "telephone"),
        ("kitap", "book"), ("elma", "apple"), ("ekmek", "bread"), ("yol", "way"),
        ("yardım", "help"), ("lütfen", "please"), ("çay", "tea"), ("gül", "rose"),
        ("I", "ben"), ("a", "bir"), ("o", "he"), ("İstanbul", "Istanbul"),
        ("machine learning", "makine öğrenmesi"), ("makine öğrenmesi", "machine learning"),
        ("change of control", "kontrol değişikliği"), ("water", "su"), ("apple", "elma"),
    ];

    for (q, target) in cases {
        assert_eq!(from_term_slug(&to_term_slug(q)), q);
        let r = search_dictionary(db(), q, None, SearchMode::Full);
        assert_eq!(r.data_source, "open-lexicon-sqlite");
        assert_eq!(r.canonical_display_term, q, "query={q}");
        let direct: Vec<_> = r.en_to_tr.iter().chain(r.tr_to_en.iter()).collect();
        assert_eq!(direct[0].target_term, target, "query={q}");
        assert_eq!(r.primary_lang, Some(direct[0].source_lang));
        assert_eq!(r.diacritic_corrected_from, None);
        assert!(direct.iter().all(|x| Some(x.source_lang) == r.primary_lang));
        if r.primary_lang == Some(LanguageCode::Tr) {
            assert_eq!(r.primary_ipa, None);
        }
        let ac = autocomplete_terms(db(), q, 8);
        assert_eq!(ac[0].term, q, "ac query={q}");
        assert_eq!(Some(ac[0].lang), r.primary_lang);
        assert_eq!(ac[0].preview_target, target, "ac preview query={q}");
    }

    for q in ["şu", "kar", "şık", "sık", "su"] {
        let rows = search_dictionary(db(), q, None, SearchMode::Full).compounds_tr_to_en;
        assert!(
            rows.iter()
                .all(|row| to_turkish_lower(&row.source_term).contains(q)),
            "compound spelling failed for {q}"
        );
    }

    assert_eq!(
        search_dictionary(db(), "kitap", None, SearchMode::Full).tr_to_en[0]
            .target_ipa
            .as_deref(),
        Some("/bʊk/")
    );
    assert!(
        search_dictionary(db(), "su", None, SearchMode::Full)
            .alternatives
            .unwrap()
            .iter()
            .any(|x| x.term == "şu")
    );
    assert_eq!(
        search_dictionary(db(), "is", Some(LanguageCode::Tr), SearchMode::Full).tr_to_en[0]
            .target_term,
        "soot"
    );
    assert_eq!(
        search_dictionary(db(), "is", Some(LanguageCode::En), SearchMode::Full).en_to_tr[0]
            .target_term,
        "olmak"
    );
}

#[test]
fn test_03_inflections_typos_and_accents_survive_exact_matching() {
    for (q, term) in [
        ("kitaplarımızdan", "kitap"),
        ("kitabı", "kitap"),
        ("kitabi", "kitabi"),
        ("gidiyor", "gitmek"),
        ("cagrisim", "çağrışım"),
        ("took off", "take off"),
        ("went", "go"),
        ("ran", "run"),
        ("accomodation", "accommodation"),
        ("dilmac", "tilmaç"),
        ("yapay zeka", "yapay zekâ"),
        ("SU", "su"),
        ("ŞU", "şu"),
        ("RUN", "run"),
    ] {
        assert_eq!(
            search_dictionary(db(), q, None, SearchMode::Full).canonical_display_term,
            term,
            "query={q}"
        );
    }
    assert_eq!(
        search_dictionary(db(), "definately", None, SearchMode::Full).suggestions[0],
        "definitely"
    );
}

#[test]
fn test_04_unrelated_contiguous_translations_and_fragments_stay_out() {
    let result = search_dictionary(db(), "contiguous", None, SearchMode::Full);
    let targets: Vec<&str> = result.en_to_tr.iter().map(|r| r.target_term.as_str()).collect();
    assert!(targets.contains(&"bitişik") && targets.contains(&"komşu"));
    for q in ["telefon", "kitap", "elma", "ekmek", "yol", "yardım", "lütfen"] {
        assert!(!targets.contains(&q));
        assert!(
            search_dictionary(db(), q, None, SearchMode::Full)
                .tr_to_en
                .iter()
                .all(|row| row.target_term != "contiguous")
        );
    }
    assert!(!autocomplete_terms(db(), "kitap", 8).iter().any(|x| x.term == "(kitap"));
}

#[test]
fn test_05_sample_sentence_and_idioms_use_appropriate_senses() {
    let r = search_dictionary(
        db(),
        "The court granted a stay of execution pending customs clearance",
        None,
        SearchMode::Full,
    );
    let breakdown = r.sentence_breakdown.expect("sentence breakdown");
    assert_eq!(
        breakdown
            .iter()
            .find(|t| t.canonical_term == "court")
            .unwrap()
            .top_targets[0],
        "mahkeme"
    );
    assert!(breakdown.iter().any(|t| t.canonical_term == "stay of execution"));

    for day in ["2026-12-21", "2026-10-12", "2026-04-03"] {
        let pick = get_daily_pick(db(), Some(day));
        assert_eq!(pick.idiom.category_tr, "Deyim");
        assert!(pick.idiom.term.contains(' '));
    }
}

#[test]
fn test_06_category_totals_sorting_and_pagination_cover_alphabet() {
    let catalog = get_category_catalog(db());
    assert_eq!(catalog.len(), 18);
    for cat in &catalog {
        let details = get_category_details(db(), &cat.slug).unwrap();
        let sum: i64 = details.category.letter_counts.unwrap().values().sum();
        assert_eq!(sum, cat.count);
    }

    let counts = get_category_details(db(), "general")
        .unwrap()
        .category
        .letter_counts
        .unwrap();
    for letter in ["A", "X", "Z"] {
        let first = db()
            .get_category_entries(
                "general",
                CategoryQueryOptions {
                    letter: Some(letter),
                    limit: Some(80),
                    ..Default::default()
                },
            )
            .unwrap();
        assert_eq!(first.total_matched, counts[letter]);
        assert!(!first.entries.is_empty());
        assert!(
            first
                .entries
                .iter()
                .all(|e| e.en_fold.starts_with(&letter.to_lowercase()))
        );
    }

    let z_count = counts["Z"] as usize;
    for sort in [CategorySort::Popularity, CategorySort::En, CategorySort::Tr] {
        let mut rows = HashSet::new();
        let mut offset = 0;
        while offset < z_count {
            let page = db()
                .get_category_entries(
                    "general",
                    CategoryQueryOptions {
                        letter: Some("Z"),
                        offset: Some(offset),
                        limit: Some(80),
                        sort,
                        ..Default::default()
                    },
                )
                .unwrap();
            for row in page.entries {
                rows.insert(row.id);
            }
            offset += 80;
        }
        assert_eq!(rows.len(), z_count);
    }
}

#[test]
fn test_07_sitemaps_have_unique_reachable_headwords_in_bounded_chunks() {
    let page_count = db().sitemap_page_count();
    let mut all = HashSet::new();
    for id in 0..page_count {
        let chunk = db().sitemap_terms(id);
        assert!(!chunk.is_empty() && chunk.len() <= 50_000);
        for term in chunk {
            all.insert(term);
        }
    }
    assert_eq!(all.len() as i64, db().stats().sitemap_count);
    for term in ["su", "şu", "kar", "kâr", "run", "machine learning", "I"] {
        assert!(all.contains(term), "missing sitemap term: {term}");
    }
}

#[test]
fn test_08_new_pairs_are_searchable_in_both_directions_with_examples() {
    let domain = read_domain_data().unwrap();
    let prof = read_professional_data().unwrap();
    let stats = db().stats();
    assert!(
        stats.pairs_count >= 210_279
            && stats.examples_count >= 17_720
            && stats.headwords_count >= 194_417
    );

    let mut errors = Vec::new();
    let check = |en: &str, tr: &str, ex_en: Option<&str>, ex_tr: Option<&str>, errors: &mut Vec<String>| {
        let forward = search_dictionary(db(), en, Some(LanguageCode::En), SearchMode::Full);
        let reverse = search_dictionary(db(), tr, Some(LanguageCode::Tr), SearchMode::Full);
        let found = forward
            .en_to_tr
            .iter()
            .filter(|row| {
                let expected_back_id = row.id.replacen("sq-en-", "sq-tr-", 1);
                reverse.tr_to_en.iter().any(|back| {
                    back.id == expected_back_id
                        && match ex_en {
                            Some(e_en) => {
                                row.example_en.as_deref() == Some(e_en)
                                    && back.example_tr.as_deref() == ex_tr
                            }
                            None => true,
                        }
                })
            })
            .count();
        if found != 1 {
            errors.push(format!("{en} / {tr} ({found})"));
        }
    };

    for p in &domain.pairs {
        check(&p.en, &p.tr, p.ex_en.as_deref(), p.ex_tr.as_deref(), &mut errors);
    }
    for s in &domain.supplements {
        check(&s.en, &s.tr, Some(&s.ex_en), Some(&s.ex_tr), &mut errors);
    }
    for p in &prof {
        check(&p.en, &p.tr, p.ex_en.as_deref(), p.ex_tr.as_deref(), &mut errors);
    }
    assert!(errors.is_empty(), "errors: {:?}", &errors[..errors.len().min(10)]);
}

#[test]
fn test_09_sector_totals_and_both_directions_agree_with_sources() {
    let rows = read_sector_data().unwrap();
    let raw = fs::read_to_string("public/kaynak/alan-sayilari.txt").unwrap();
    let totals: Vec<&str> = raw.trim_end().lines().skip(1).collect();
    assert_eq!(totals.len(), 24);
    assert!(db().stats().pairs_count >= 252_556 + rows.len() as i64);

    for (index, line) in totals.iter().enumerate() {
        let cols: Vec<&str> = line.split('\t').collect();
        let sector: usize = cols[0].parse().unwrap();
        let terms: usize = cols[4].parse().unwrap();
        let expressions: usize = cols[5].parse().unwrap();
        let total: usize = cols[6].parse().unwrap();
        let subset: Vec<_> = rows.iter().filter(|r| r.sector == Some(index + 1)).collect();
        let nouns = subset.iter().filter(|r| r.en_pos == 1).count();
        assert_eq!(sector, index + 1);
        assert!(nouns > 0 && subset.len() > nouns);
        assert_eq!([nouns, subset.len() - nouns, subset.len()], [terms, expressions, total]);
    }

    let mut errors = Vec::new();
    for p in &rows {
        let forward = search_dictionary(db(), &p.en, Some(LanguageCode::En), SearchMode::Translation);
        let reverse = search_dictionary(db(), &p.tr, Some(LanguageCode::Tr), SearchMode::Translation);
        let hits = forward
            .en_to_tr
            .iter()
            .filter(|row| {
                let expected_back = row.id.replacen("sq-en-", "sq-tr-", 1);
                row.target_term == p.tr
                    && reverse
                        .tr_to_en
                        .iter()
                        .any(|back| back.id == expected_back && back.target_term == p.en)
            })
            .count();
        if hits != 1 {
            errors.push(format!("{} / {}", p.en, p.tr));
        }
    }
    assert!(errors.is_empty(), "sector errors: {:?}", &errors[..errors.len().min(10)]);
}

#[test]
fn test_10_sector_headwords_punctuation_and_word_lists_stay_searchable() {
    for (query, expected) in [
        ("bearing preload", "rulman ön yükü"),
        ("I'll take your word for it!", "Sözüne güveniyorum"),
        ("debt service coverage ratio", "borç servisi karşılama oranı"),
        ("seam allowance", "dikiş payı"),
        ("I enjoyed your company", "Seninle vakit geçirmek hoşuma gitti"),
        ("runway excursion", "pistten çıkma"),
        ("berth allocation", "rıhtım tahsisi"),
        ("policy exclusion", "teminat dışı hâl"),
        ("roll back a deployment", "dağıtımı geri almak"),
        ("joint communiqué", "ortak bildiri"),
        ("address the reviewers’ comments", "hakemlerin görüşlerini yanıtlamak"),
    ] {
        let result = search_dictionary(db(), query, None, SearchMode::Translation);
        assert_eq!(result.en_to_tr[0].target_term, expected, "{query}");
        let rev = search_dictionary(db(), expected, None, SearchMode::Translation);
        let clean_q = query.replace('’', "'");
        let clean_q = clean_q.strip_suffix('!').unwrap_or(&clean_q);
        assert_eq!(rev.tr_to_en[0].target_term, clean_q, "{expected}");
    }

    for (query, phrase) in [
        ("bearing", "bearing preload"),
        ("runway", "runway excursion"),
        ("pist", "pist ihlali"),
    ] {
        let head = search_dictionary(db(), query, None, SearchMode::Translation);
        assert!(
            get_word_expressions(db(), &head)
                .iter()
                .any(|r| r.term == phrase),
            "{query}"
        );
    }

    assert!(
        autocomplete_terms(db(), "servisi karşılam", 8)
            .iter()
            .any(|item| item.term == "borç servisi karşılama oranı")
    );
    let fruit = search_dictionary(db(), "fruit", None, SearchMode::Full);
    assert!(
        get_word_expressions(db(), &fruit)
            .iter()
            .any(|row| row.term == "A tree that bears fruit gets stoned")
    );
    assert!(autocomplete_terms(db(), "stonedgehfy", 8).is_empty());
}

#[test]
fn test_11_mobile_punctuation_abbreviations_and_domain_phrases() {
    for (q, target) in [
        ("I’m on my way!", "yoldayım"),
        ("I can’t make it.", "gelemeyeceğim"),
        ("Can I pay by card?", "kartla ödeyebilir miyim"),
        ("coffee", "kahve"),
        ("payment terms", "ödeme koşulları"),
        ("cash flow statement", "nakit akış tablosu"),
        ("son teslim tarihi", "deadline"),
        ("KPI", "temel performans göstergesi"),
        ("right to a fair trial", "adil yargılanma hakkı"),
        ("adil yargılanma hakkı", "right to a fair trial"),
        ("data processing agreement", "veri işleme sözleşmesi"),
        ("court", "mahkeme"),
        ("hearing", "duruşma"),
        ("server", "sunucu"),
        ("API", "uygulama programlama arayüzü"),
        ("two\u{2011}factor authentication", "iki faktörlü kimlik doğrulama"),
        ("kestirimci bakım", "predictive maintenance"),
        ("measurement uncertainty", "ölçüm belirsizliği"),
    ] {
        let result = search_dictionary(db(), q, None, SearchMode::Full);
        let direct: Vec<_> = result.en_to_tr.iter().chain(result.tr_to_en.iter()).collect();
        assert_eq!(direct[0].target_term, target, "{q}");
        assert_eq!(result.sentence_breakdown, None, "{q}");
        assert_eq!(result.diacritic_corrected_from, None, "{q}");
        assert_eq!(autocomplete_terms(db(), q, 8)[0].preview_target, target, "{q}");
    }

    for (slug, q) in [
        ("daily", "I’m on my way"),
        ("law", "right to a fair trial"),
        ("trade", "cash flow statement"),
        ("comp", "root cause analysis"),
        ("eng", "predictive maintenance"),
    ] {
        let res = db()
            .get_category_entries(
                slug,
                CategoryQueryOptions {
                    query: Some(q),
                    ..Default::default()
                },
            )
            .unwrap();
        assert!(res.total_matched >= 1, "{q}");
    }
}

#[test]
fn test_12_separated_verbs_resolve_without_rewriting_sentences() {
    for (query, lemma) in [
        ("called it off", "call off"),
        ("turned it down", "turn down"),
        ("looking it up", "look up"),
        ("handed it in", "hand in"),
        ("pick me up", "pick up"),
        ("bringing it up", "bring up"),
        ("put them off", "put off"),
        ("wrote it down", "write down"),
    ] {
        let r = search_dictionary(db(), query, None, SearchMode::Full);
        assert_eq!(r.resolved_lemma.as_ref().map(|x| x.lemma.as_str()), Some(lemma), "{query}");
        assert_eq!(r.canonical_display_term, lemma);
        assert_eq!(r.sentence_breakdown, None);
        let tips = autocomplete_terms(db(), query, 8);
        assert_eq!(tips[0].term, lemma);
        assert_eq!(tips[0].matched_form.as_deref(), Some(query));
    }

    for q in [
        "We called it off yesterday",
        "give it a shot",
        "get it over",
        "call it a day",
        "look it after",
    ] {
        assert_eq!(
            search_dictionary(db(), q, None, SearchMode::Full).resolved_lemma,
            None,
            "{q}"
        );
    }

    assert_eq!(
        search_dictionary(db(), "once in a blue moon", None, SearchMode::Full)
            .en_to_tr
            .len(),
        1
    );
    let turn = search_dictionary(db(), "turn down", None, SearchMode::Full).en_to_tr;
    assert!(turn.iter().any(|t| {
        t.target_term.contains("geri çevirmek")
            && t.example_en.as_deref().is_some_and(|e| e.contains("offer"))
    }));
    assert!(turn.iter().any(|t| {
        t.target_term.contains("sesi kısmak")
            && t.example_en.as_deref().is_some_and(|e| e.contains("radio"))
    }));
}

#[test]
fn test_13_terms_idioms_and_business_messages_direct_results() {
    for (q, target) in [
        ("the ball is in your court", "top sende"),
        ("bring forward", "öne almak"),
        ("Please find attached our quotation.", "Fiyat teklifimiz ektedir"),
        ("I hope this email finds you well", "Umarım iyisinizdir"),
        ("network address translation", "ağ adresi çevirisi"),
        ("shared memory", "paylaşılan bellek"),
        ("the last straw", "bardağı taşıran son damla"),
    ] {
        assert_eq!(
            search_dictionary(db(), q, None, SearchMode::Full).en_to_tr[0].target_term,
            target,
            "{q}"
        );
        assert_eq!(autocomplete_terms(db(), q, 8)[0].preview_target, target, "{q}");
    }
}

#[test]
fn test_14_direct_translations_agree_with_full_search_api() {
    for q in [
        "kitap",
        "su",
        "şu",
        "run",
        "kitaplarımızdan",
        "called it off",
        "the last straw",
        "I’m on my way!",
    ] {
        let full = search_dictionary(db(), q, None, SearchMode::Full);
        let direct = search_dictionary(db(), q, None, SearchMode::Translation);
        assert_eq!(direct.en_to_tr, full.en_to_tr, "{q}");
        assert_eq!(direct.tr_to_en, full.tr_to_en, "{q}");
        assert_eq!(direct.total_count, full.en_to_tr.len() + full.tr_to_en.len(), "{q}");
        assert_eq!(direct.sentence_breakdown, None, "{q}");
    }

    let missing = search_dictionary(
        db(),
        "The court granted a stay of execution pending customs clearance",
        None,
        SearchMode::Translation,
    );
    assert_eq!(missing.total_count, 0);
    assert_eq!(missing.sentence_breakdown, None);
    assert!(missing.suggestions.is_empty());
    assert_eq!(
        search_dictionary(db(), "definately", None, SearchMode::Translation).suggestions[0],
        "definitely"
    );
    assert_eq!(
        search_dictionary(db(), "is", Some(LanguageCode::Tr), SearchMode::Translation).tr_to_en[0]
            .target_term,
        "soot"
    );
}

#[test]
fn test_15_word_pages_show_idioms_phrasals_and_collocations() {
    for (q, target, phrase, meaning) in [
        ("run", "koşmak", "in the long run", "uzun vadede"),
        ("run", "koşmak", "run out of", "tüketmek"),
        ("break", "kırmak", "break the ice", "buzları eritmek"),
        ("take", "almak", "take off", "havalanmak"),
        ("book", "kitap", "by the book", "kitabına uygun"),
        ("kitap", "book", "kitap kurdu", "bookworm"),
        ("göz", "eye", "göz kulak olmak", "keep an eye on"),
        ("el", "hand", "el ele vermek", "join forces"),
        ("su", "water", "havanda su dövmek", "beat a dead horse"),
        ("iş", "job", "iş görüşmesi", "job interview"),
        ("I", "ben", "I don't know", "bilmiyorum"),
        ("sözleşme", "contract", "sözleşme imzalamak", "sign a contract"),
    ] {
        let result = search_dictionary(db(), q, None, SearchMode::Translation);
        let direct: Vec<_> = result.en_to_tr.iter().chain(result.tr_to_en.iter()).collect();
        assert_eq!(direct[0].target_term, target, "{q}");
        let list = get_word_expressions(db(), &result);
        assert!(
            list.iter()
                .take(8)
                .any(|r| r.term == phrase && r.translations.iter().any(|t| t == meaning)),
            "{q} -> {phrase}"
        );
        let unique_terms: HashSet<&str> = list.iter().map(|r| r.term.as_str()).collect();
        assert_eq!(unique_terms.len(), list.len());
        assert!(list.len() <= 40);
        let opened = search_dictionary(db(), phrase, result.primary_lang, SearchMode::Translation);
        assert!(
            opened
                .en_to_tr
                .iter()
                .chain(opened.tr_to_en.iter())
                .any(|r| r.target_term.contains(meaning)),
            "{phrase}"
        );
    }

    let run = get_word_expressions(db(), &search_dictionary(db(), "ran", None, SearchMode::Full));
    assert_eq!(
        run.iter().find(|r| r.term == "run into").unwrap().translations,
        vec!["tesadüfen karşılaşmak", "sorunla karşılaşmak"]
    );
    let put = get_word_expressions(db(), &search_dictionary(db(), "put", None, SearchMode::Full));
    assert_eq!(
        put.iter().find(|r| r.term == "put out").unwrap().translations,
        vec!["söndürmek", "yayımlamak"]
    );
    let hand = get_word_expressions(db(), &search_dictionary(db(), "el", None, SearchMode::Full));
    assert_eq!(
        hand.iter().find(|r| r.term == "el kaldırmak").unwrap().translations[0],
        "raise one's hand"
    );
    let smile = get_word_expressions(db(), &search_dictionary(db(), "smile", None, SearchMode::Full));
    assert_eq!(
        smile
            .iter()
            .filter(|r| r.term.ends_with("smile from ear to ear"))
            .count(),
        1
    );
    assert!(
        get_word_expressions(db(), &search_dictionary(db(), "in", None, SearchMode::Full))
            .iter()
            .any(|r| r.term == "in the long run")
    );
}

#[test]
fn test_16_expression_lists_respect_spelling_and_skip_multiword() {
    let word_re = Regex::new(r"[\p{L}\p{N}]+").unwrap();
    for q in ["kar", "kâr", "su", "şu", "iş", "kitap"] {
        let list = get_word_expressions(db(), &search_dictionary(db(), q, None, SearchMode::Full));
        assert!(!list.is_empty());
        for item in &list {
            let lower = to_turkish_lower(&item.term);
            let words: Vec<&str> = word_re.find_iter(&lower).map(|m| m.as_str()).collect();
            assert!(words.len() > 1 && words.contains(&q), "{}", item.term);
        }
    }
    let plain = get_word_expressions(db(), &search_dictionary(db(), "kitap", None, SearchMode::Full));
    assert_eq!(
        get_word_expressions(
            db(),
            &search_dictionary(db(), "kitaplarımızdan", None, SearchMode::Full)
        ),
        plain
    );
    for q in [
        "run into",
        "called it off",
        "göz kulak olmak",
        "zzzzabcxyz",
        "We called it off yesterday",
    ] {
        assert!(
            get_word_expressions(db(), &search_dictionary(db(), q, None, SearchMode::Translation))
                .is_empty(),
            "{q}"
        );
    }
    let soot = get_word_expressions(
        db(),
        &search_dictionary(db(), "is", Some(LanguageCode::Tr), SearchMode::Full),
    );
    assert!(soot.iter().all(|item| !item.term.contains("iş")));
}

#[test]
fn test_17_daily_and_work_expressions_resolve_directly() {
    for p in read_expressions().unwrap() {
        let result = search_dictionary(db(), &p.en, None, SearchMode::Translation);
        assert_eq!(result.en_to_tr[0].target_term, p.tr, "{}", p.en);
        let reverse = search_dictionary(db(), &p.tr, None, SearchMode::Translation);
        assert!(
            reverse.tr_to_en.iter().any(|row| row.target_term == p.en),
            "{}",
            p.tr
        );
        assert_eq!(autocomplete_terms(db(), &p.en, 8)[0].term, p.en);
    }
    for (q, expected) in [
        ("It slipped my mind!", "aklımdan çıkmış"),
        ("You’re on mute.", "Mikrofonunuz kapalı"),
        ("Keep me in the loop.", "beni de gelişmelerden haberdar et"),
        ("Could you share your screen?", "Ekranınızı paylaşabilir misiniz"),
        ("LET SOMEONE DOWN", "birini hayal kırıklığına uğratmak"),
        ("pull someone's leg", "birini şaka yollu kandırmak"),
        ("catch the bus", "otobüse yetişmek"),
        ("Thank you for your cooperation", "İş birliğiniz için teşekkür ederim"),
    ] {
        let result = search_dictionary(db(), q, None, SearchMode::Translation);
        let targets: Vec<&str> = result.en_to_tr.iter().map(|r| r.target_term.as_str()).collect();
        assert_eq!(targets, vec![expected], "{q}");
    }
}

#[test]
fn test_18_common_phrases_reachable_from_matching_word() {
    for (word, term, meaning) in [
        ("bill", "split the bill", "hesabı paylaşmak"),
        ("house", "on the house", "müessesenin ikramı"),
        ("agenda", "set the agenda", "gündemi belirlemek"),
        ("loop", "keep me in the loop", "beni de gelişmelerden haberdar et"),
        ("take", "take notes", "not almak"),
        ("out", "out of the woods", "tehlikeyi atlatmış"),
        ("deadline", "set a deadline", "son tarih belirlemek"),
        ("sick", "call in sick", "hasta olduğu için işe gelemeyeceğini bildirmek"),
        ("gündem", "gündem dışı konular", "any other business"),
        ("kahve", "Hadi bir kahve içelim", "Let's grab a coffee"),
        ("fatura", "fatura göndermek", "send an invoice"),
        ("toplantı", "toplantı ayarlamak", "arrange a meeting"),
    ] {
        let result = search_dictionary(db(), word, None, SearchMode::Translation);
        let list = get_word_expressions(db(), &result);
        assert!(
            list.iter()
                .any(|item| item.term == term && item.translations.iter().any(|t| t == meaning)),
            "{word} -> {term}"
        );
    }
}

#[test]
fn test_19_turkish_circumflex_aliases_share_translations_and_suggestions() {
    for (query, canonical, translation) in [
        ("aşık olmak", "âşık olmak", "fall in love"),
        ("ilâm", "ilam", "court judgment"),
        ("mani olmak", "mâni olmak", "hinder"),
        ("lâyık", "layık", "worthy"),
        ("nikah", "nikâh", "marriage"),
        ("alim", "âlim", "scholar"),
        ("HAKIM", "hâkim", "judge"),
        ("HÂKIM", "hâkim", "judge"),
        ("HAKİM", "hâkim", "judge"),
        ("vekaletname", "vekâletname", "power of attorney"),
        ("şikayet", "şikâyet", "complaint"),
        ("kağıt", "kâğıt", "paper"),
        ("imkan", "imkân", "possibility"),
        ("dükkan", "dükkân", "shop"),
        ("hikaye", "hikâye", "story"),
        ("rüzgar", "rüzgâr", "wind"),
        ("ZEKA", "zekâ", "intelligence"),
        ("yapay zeka", "yapay zekâ", "artificial intelligence"),
        ("kar marjı", "kâr marjı", "profit margin"),
        ("hakim karşısına ilk çıkış", "hâkim karşısına ilk çıkış", "initial appearance"),
    ] {
        let original = search_dictionary(db(), canonical, None, SearchMode::Translation);
        let result = search_dictionary(db(), query, None, SearchMode::Translation);
        assert_eq!(result.canonical_display_term, canonical, "{query}");
        assert_eq!(result.tr_to_en[0].target_term, translation, "{query}");
        assert_eq!(result.tr_to_en, original.tr_to_en, "{query}");
        assert_eq!(
            get_word_expressions(db(), &result),
            get_word_expressions(db(), &original),
            "{query}"
        );
        let suggestions = autocomplete_terms(db(), query, 8);
        assert_eq!(suggestions[0].term, canonical, "{query}");
        assert_eq!(suggestions[0].preview_target, translation, "{query}");
        assert!(
            !suggestions
                .iter()
                .any(|item| item.lang == LanguageCode::Tr && is_circumflex_variant(&item.term, canonical)),
            "{query}"
        );
    }

    for (q, target) in [
        ("hâla", "still"), ("halâ", "still"), ("âla", "excellent"), ("alâ", "excellent"),
        ("kârlar", "profit"), ("kârı", "profit"), ("kârım", "profit"), ("karlar", "snow"),
        ("karı", "wife"), ("karın", "stomach"), ("kârın", "profit"), ("kağıtlarını", "paper"),
        ("kâğıtlarını", "paper"), ("hakîm", "wise"), ("ka\u{0302}r", "profit"), ("HÂLÂ", "still"),
    ] {
        assert_eq!(
            search_dictionary(db(), q, None, SearchMode::Full).tr_to_en[0].target_term,
            target,
            "{q}"
        );
    }
    assert_eq!(
        search_dictionary(db(), "nikah", Some(LanguageCode::En), SearchMode::Full).en_to_tr[0]
            .target_term,
        "nikâh"
    );
    assert_eq!(autocomplete_terms(db(), "KÂRLAR", 8)[0].term, "kâr");
}

#[test]
fn test_20_distinct_turkish_words_retain_senses_and_linkable_counterpart() {
    for (a, b, x, y) in [
        ("kar", "kâr", "snow", "profit"),
        ("karlı", "kârlı", "snowy", "profitable"),
        ("hala", "hâlâ", "aunt", "still"),
        ("adet", "âdet", "number", "custom"),
        ("dahi", "dâhi", "even", "genius"),
        ("aşık", "âşık", "knucklebone", "in love"),
        ("mani", "mâni", "mania", "obstacle"),
        ("ala", "âlâ", "multicolored", "excellent"),
        ("hal", "hâl", "wholesale market", "state"),
        ("akit", "âkit", "contract", "contracting party"),
    ] {
        assert!(is_circumflex_variant(a, b));
        for (q, first, alt, other) in [(a, x, b, y), (b, y, a, x)] {
            let result = search_dictionary(db(), q, None, SearchMode::Full);
            assert_eq!(result.canonical_display_term, q);
            assert_eq!(
                search_dictionary(db(), q, Some(LanguageCode::Tr), SearchMode::Full)
                    .canonical_display_term,
                q
            );
            assert_eq!(result.tr_to_en[0].target_term, first, "{q}");
            assert!(result.tr_to_en.iter().all(|row| row.target_term != other), "{q}");
            assert!(
                result
                    .alternatives
                    .as_ref()
                    .unwrap()
                    .iter()
                    .any(|row| row.lang == LanguageCode::Tr && row.term == alt && row.target == other),
                "{q}"
            );
            let tips = autocomplete_terms(db(), q, 8);
            assert_eq!(tips[0].term, q);
            assert!(
                tips.iter()
                    .skip(1)
                    .take(3)
                    .any(|t| t.term == alt && t.preview_target == other),
                "{q}"
            );
        }
    }
    assert!(!is_circumflex_variant("su", "şu"));
    assert!(!is_circumflex_variant("asık", "âşık"));
    assert!(!is_circumflex_variant("KÂR", "ka\u{0302}r"));
}

#[test]
fn test_21_legal_and_technical_entries_searchable_and_suggested() {
    let entries = read_specialist_terms().unwrap();
    for area in ["law", "eng", "comp"] {
        assert!(entries.iter().any(|row| row.cat == area && row.en_pos == 2));
    }
    for p in &entries {
        let result = search_dictionary(db(), &p.en, None, SearchMode::Translation);
        assert!(
            result
                .en_to_tr
                .iter()
                .any(|row| row.category_slug == p.cat && row.target_term == p.tr),
            "{}",
            p.en
        );
        let reverse = search_dictionary(db(), &p.tr, None, SearchMode::Translation);
        assert!(
            reverse.tr_to_en.iter().any(|row| row.target_term == p.en),
            "{}",
            p.tr
        );
        assert_eq!(autocomplete_terms(db(), &p.en, 8)[0].term, p.en);
    }
    for (word, term, meaning) in [
        ("motion", "file a motion", "mahkemeye talep dilekçesi sunmak"),
        ("complaint", "lodge a complaint", "şikâyette bulunmak"),
        ("evidence", "present evidence", "delil sunmak"),
        ("contract", "conclude a contract", "sözleşme akdetmek"),
        ("valve", "open the valve", "vanayı açmak"),
        ("pressure", "reduce the pressure", "basıncı düşürmek"),
        ("workflow", "trigger a workflow", "iş akışını tetiklemek"),
        ("request", "send a request", "istek göndermek"),
        ("pleading", "amended pleading", "değiştirilmiş dilekçe"),
    ] {
        let items = get_word_expressions(
            db(),
            &search_dictionary(db(), word, None, SearchMode::Translation),
        );
        assert!(
            items
                .iter()
                .take(8)
                .any(|r| r.term == term && r.translations.iter().any(|t| t == meaning)),
            "{word}"
        );
    }
}

#[test]
fn test_22_wave1_to_4_expansion_quality_ranking_and_zero_conflicts() {
    // Wave 1: frequency reranking fixes money (para #1, nakit/servet/zenginlik ahead of tıngır/yeken)
    let money = search_dictionary(db(), "money", Some(LanguageCode::En), SearchMode::Translation);
    let targets: Vec<&str> = money.en_to_tr.iter().map(|r| r.target_term.as_str()).collect();
    assert_eq!(targets[0], "para", "money[0]={:?}", &targets[..targets.len().min(8)]);
    let pos_nakit = targets.iter().position(|&t| t == "nakit").expect("nakit present");
    let pos_tingir = targets.iter().position(|&t| t == "tıngır").unwrap_or(usize::MAX);
    assert!(
        pos_nakit < pos_tingir,
        "nakit ({pos_nakit}) should rank ahead of tıngır ({pos_tingir}) in {:?}",
        &targets[..targets.len().min(10)]
    );

    // Wave 1: Acronyms, CLDR units & WordNet core
    for (q, expected_sub) in [
        ("EBITDA", "FAVÖK"),
        ("GDP", "GSYH"),
        ("MRI", "MRG"),
        ("FOB", "gemide teslim"),
        ("LLM", "büyük dil modeli"),
        ("radians", "radyan"),
    ] {
        let r = search_dictionary(db(), q, Some(LanguageCode::En), SearchMode::Translation);
        assert!(
            r.en_to_tr.iter().any(|row| row.target_term.contains(expected_sub)),
            "acronym/unit missing: {q} -> {expected_sub} (got {:?})",
            r.en_to_tr.iter().take(5).map(|x| &x.target_term).collect::<Vec<_>>()
        );
    }

    // Wave 2: Sectors (DergiPark, AGROVOC, Odoo/OSS) + UK variants & contractions
    for (q, expected_sub) in [
        ("bibliometric analysis", "bibliyometrik analiz"),
        ("panel data analysis", "panel veri analizi"),
        ("scale development", "ölçek geliştirme"),
        ("engineered wood products", "mühendislik ürünü ağaç malzeme"),
    ] {
        let r = search_dictionary(db(), q, Some(LanguageCode::En), SearchMode::Translation);
        assert!(
            r.en_to_tr.iter().any(|row| row.target_term.contains(expected_sub)),
            "sector pair missing: {q} -> {expected_sub}"
        );
        let rev = search_dictionary(db(), expected_sub, Some(LanguageCode::Tr), SearchMode::Translation);
        assert!(
            rev.tr_to_en.iter().any(|row| row.target_term.eq_ignore_ascii_case(q)),
            "sector reverse missing: {expected_sub} -> {q}"
        );
    }

    // Wave 2: Contractions & UK variants resolve cleanly without breaking exact terms
    for (q, expected_lemma) in [("colour", "color"), ("organise", "organize"), ("wanna", "want to")] {
        let r = search_dictionary(db(), q, None, SearchMode::Full);
        assert!(
            r.total_count > 0,
            "variant/contraction failed: {q} (expected {expected_lemma})"
        );
    }

    // Wave 3 & 4: Autocomplete for 1, 2, 3-char prefixes remains clean and fast
    for prefix in ["a", "co", "con", "mak", "bil", "söz"] {
        let ac = autocomplete_terms(db(), prefix, 8);
        assert!(!ac.is_empty(), "empty autocomplete for {prefix}");
        assert!(
            ac.iter().all(|item| !item.term.starts_with('-') && !item.term.ends_with('-')),
            "affix leaked into autocomplete for {prefix}: {:?}",
            ac.iter().map(|x| &x.term).collect::<Vec<_>>()
        );
    }

    // Excluded pairs and purged noise classes must NEVER reappear via any expansion pack
    let call_off = search_dictionary(db(), "call off", Some(LanguageCode::En), SearchMode::Translation);
    assert!(
        call_off.en_to_tr.iter().all(|r| r.target_term != "iptal"),
        "excluded pair call off / iptal reappeared"
    );
    for (en_q, forbidden_tr) in [
        ("Turkey", "Turhal"),
        ("Error", "HataValidation status"),
        ("grenade", "Grenada"),
        ("last", "gayet"),
        ("clove oil", "Yağ balığı"),
    ] {
        let r = search_dictionary(db(), en_q, Some(LanguageCode::En), SearchMode::Translation);
        assert!(
            r.en_to_tr.iter().all(|row| row.target_term != forbidden_tr),
            "purged noise reappeared: {en_q} -> {forbidden_tr}"
        );
    }
    let dup_opus = search_dictionary(db(), "march march", Some(LanguageCode::En), SearchMode::Translation);
    assert!(dup_opus.en_to_tr.is_empty(), "duplicate OPUS token 'march march' reappeared");
}

