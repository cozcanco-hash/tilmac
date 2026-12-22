import test from "node:test";
import assert from "node:assert/strict";
import { autocompleteTerms, searchDictionary } from "../src/lib/dictionary";
import { getCategoryCatalog, getCategoryDetails, getDailyPick } from "../src/lib/word-of-day";
import { fromTermSlug, toTermSlug } from "../src/lib/turkish";
import { getSqliteLexiconStats, sitemapPages, sitemapTerms, sqliteGetCategoryEntries } from "../src/lib/sqlite-lexicon";
import { readDomainData } from "./domain-data";
import { readProfessionalData } from "./professional-data";

test("the reviewed archive is the serving dictionary", () => {
  const stats = getSqliteLexiconStats();
  assert.equal(stats?.version, "v7-expressions");
  assert.ok(stats.pairsCount >= 250000 && stats.headwordsCount >= 270000);
  assert.equal(getCategoryCatalog().reduce((n,c) => n + c.count, 0), stats.pairsCount);
});

test("exact spellings keep their language, first sense and autocomplete preview", async () => {
  const cases = [
    ["su","water"], ["şu","that"], ["kar","snow"], ["kâr","profit"],
    ["run","koşmak"], ["rün","rune"], ["iş","job"], ["is","olmak"],
    ["sık","often"], ["şık","chic"], ["ev","house"], ["telefon","telephone"],
    ["kitap","book"], ["elma","apple"], ["ekmek","bread"], ["yol","way"],
    ["yardım","help"], ["lütfen","please"], ["çay","tea"], ["gül","rose"],
    ["I","ben"], ["a","bir"], ["o","he"], ["İstanbul","Istanbul"],
    ["machine learning","makine öğrenmesi"], ["makine öğrenmesi","machine learning"],
    ["change of control","kontrol değişikliği"], ["water","su"], ["apple","elma"],
  ];
  for (const [q, target] of cases) {
    assert.equal(fromTermSlug(toTermSlug(q)), q);
    const r = await searchDictionary(q);
    assert.equal(r.dataSource, "open-lexicon-sqlite");
    assert.equal(r.canonicalDisplayTerm, q);
    const direct = [...r.enToTr, ...r.trToEn];
    assert.equal(direct[0].targetTerm, target, q);
    assert.equal(r.primaryLang, direct[0].sourceLang);
    assert.equal(r.diacriticCorrectedFrom, null);
    assert.ok(direct.every(x => x.sourceLang === r.primaryLang));
    if (r.primaryLang === "tr") assert.equal(r.primaryIpa, undefined);
    const [ac] = await autocompleteTerms(q);
    assert.equal(ac.term, q);
    assert.equal(ac.lang, r.primaryLang);
    assert.equal(ac.previewTarget, target, q);
  }
  for (const q of ["şu","kar","şık","sık","su"]) {
    const rows = (await searchDictionary(q)).compoundsTrToEn;
    assert.ok(rows.every(row => row.sourceTerm.toLocaleLowerCase("tr").includes(q)));
  }
  assert.equal((await searchDictionary("kitap")).trToEn[0].targetIpa, "/bʊk/");
  assert.ok((await searchDictionary("su")).alternatives?.some(x => x.term === "şu"));
  assert.equal((await searchDictionary("is","tr")).trToEn[0].targetTerm, "soot");
  assert.equal((await searchDictionary("is","en")).enToTr[0].targetTerm, "olmak");
});

test("inflections, typo suggestions and accents survive exact matching", async () => {
  for (const [q, term] of Object.entries({
    "kitaplarımızdan":"kitap", "kitabı":"kitap", "kitabi":"kitabi", "gidiyor":"gitmek",
    "cagrisim":"çağrışım", "took off":"take off", "went":"go", "ran":"run",
    "accomodation":"accommodation", "dilmac":"tilmaç", "yapay zeka":"yapay zekâ",
    "SU":"su","ŞU":"şu", "RUN":"run",
  })) assert.equal((await searchDictionary(q)).canonicalDisplayTerm, term, q);
  assert.equal((await searchDictionary("definately")).suggestions[0], "definitely");
});

test("unrelated contiguous translations and fragments stay out of both directions", async () => {
  const result = await searchDictionary("contiguous");
  const targets = result.enToTr.map(row => row.targetTerm);
  assert.ok(targets.includes("bitişik") && targets.includes("komşu"));
  for (const q of ["telefon", "kitap", "elma", "ekmek", "yol", "yardım", "lütfen"]) {
    assert.ok(!targets.includes(q));
    assert.ok((await searchDictionary(q)).trToEn.every(row => row.targetTerm !== "contiguous"));
  }
  assert.ok(!(await autocompleteTerms("kitap")).some(x => x.term === "(kitap"));
});

test("sample sentence and idioms use the appropriate senses", async () => {
  const r = await searchDictionary("The court granted a stay of execution pending customs clearance");
  assert.equal(r.sentenceBreakdown?.find(t => t.canonicalTerm === "court")?.topTargets[0], "mahkeme");
  assert.ok(r.sentenceBreakdown?.some(t => t.canonicalTerm === "stay of execution"));
  for (const day of ["2026-12-21","2026-10-12","2026-04-03"]) {
    const { idiom } = getDailyPick(day);
    assert.equal(idiom.categoryTr, "Deyim");
    assert.ok(idiom.term.includes(" "));
  }
});

test("category totals, sorting and pagination cover the whole alphabet", () => {
  const catalog = getCategoryCatalog();
  assert.equal(catalog.length, 18);
  for (const { slug, count } of catalog) {
    const details = getCategoryDetails(slug)!;
    assert.equal(Object.values(details.category.letterCounts!).reduce((a,b) => a+b, 0), count);
  }
  const counts = getCategoryDetails("general")!.category.letterCounts!;
  for (const letter of ["A","X","Z"]) {
    const first = sqliteGetCategoryEntries("general",{letter,limit:80})!;
    assert.equal(first.totalMatched, counts[letter]);
    assert.ok(first.entries.length > 0);
    assert.ok(first.entries.every(e => e.enFold.startsWith(letter.toLowerCase())));
  }
  for (const sort of ["popularity", "en", "tr"] as const) {
    const rows = new Set<number>();
    for (let offset=0; offset<counts.Z; offset+=80) {
      const page = sqliteGetCategoryEntries("general",{letter:"Z",offset,limit:80,sort})!;
      for (const row of page.entries) rows.add(row.id);
    }
    assert.equal(rows.size, counts.Z);
  }
});

test("sitemaps have unique, reachable headwords in bounded chunks", () => {
  const parts = sitemapPages().map(({id}) => sitemapTerms(id));
  assert.ok(parts.every(chunk => chunk.length > 0 && chunk.length <= 50000));
  const terms = new Set(parts.flat());
  assert.equal(terms.size, getSqliteLexiconStats()?.sitemapCount);
  for (const term of ["su","şu","kar","kâr","run","machine learning","I"]) assert.ok(terms.has(term), term);
});

test("new pairs are searchable in both directions, with the right examples", async () => {
  const { pairs, supplements } = readDomainData();
  const stats = getSqliteLexiconStats()!;
  assert.ok(stats.pairsCount >= 210279 && stats.examplesCount >= 17720 && stats.headwordsCount >= 194417);
  const errors: string[] = [];
  for (const { en, tr, exEn, exTr } of [...pairs, ...supplements, ...readProfessionalData()]) {
    const forward = await searchDictionary(en, "en");
    const reverse = await searchDictionary(tr, "tr");
    // Match the exact sense ID even when a display gloss adds explanatory text.
    const found = forward.enToTr.filter(row => reverse.trToEn.some(back =>
      back.id === row.id.replace("sq-en-", "sq-tr-") &&
      (!exEn || (row.exampleEn === exEn && back.exampleTr === exTr))
    ));
    if (found.length !== 1) errors.push(en + " / " + tr + " (" + found.length + ")");
  }
  assert.deepEqual(errors, []);
});

test("mobile punctuation, abbreviations, and domain phrases resolve directly", async () => {
  for (const [q, target] of [
    ["I’m on my way!", "yoldayım"], ["I can’t make it.", "gelemeyeceğim"],
    ["Can I pay by card?", "kartla ödeyebilir miyim"], ["coffee", "kahve"],
    ["payment terms", "ödeme koşulları"], ["cash flow statement", "nakit akış tablosu"],
    ["son teslim tarihi", "deadline"], ["KPI", "temel performans göstergesi"],
    ["right to a fair trial", "adil yargılanma hakkı"], ["adil yargılanma hakkı", "right to a fair trial"],
    ["data processing agreement", "veri işleme sözleşmesi"], ["court", "mahkeme"],
    ["hearing", "duruşma"], ["server", "sunucu"], ["API", "uygulama programlama arayüzü"],
    ["two‑factor authentication", "iki faktörlü kimlik doğrulama"],
    ["kestirimci bakım", "predictive maintenance"], ["measurement uncertainty", "ölçüm belirsizliği"],
  ]) {
    const result = await searchDictionary(q);
    const direct = [...result.enToTr, ...result.trToEn];
    assert.equal(direct[0]?.targetTerm, target, q);
    assert.equal(result.sentenceBreakdown, undefined, q);
    assert.equal(result.diacriticCorrectedFrom, null, q);
    assert.equal((await autocompleteTerms(q))[0]?.previewTarget, target, q);
  }
  for (const [slug, q] of [["daily","I’m on my way"], ["law","right to a fair trial"],
    ["trade","cash flow statement"], ["comp","root cause analysis"], ["eng","predictive maintenance"]]) {
    assert.ok(sqliteGetCategoryEntries(slug, {query:q})!.totalMatched >= 1, q);
  }
});
test("separated verbs resolve in search and suggestions without rewriting whole sentences", async () => {
  for (const [query, lemma] of [
    ["called it off", "call off"], ["turned it down", "turn down"],
    ["looking it up", "look up"], ["handed it in", "hand in"],
    ["pick me up", "pick up"], ["bringing it up", "bring up"],
    ["put them off", "put off"], ["wrote it down", "write down"],
  ]) {
    const r = await searchDictionary(query);
    assert.equal(r.resolvedLemma?.lemma, lemma, query);
    assert.equal(r.canonicalDisplayTerm, lemma);
    assert.equal(r.sentenceBreakdown, undefined);
    const [tip] = await autocompleteTerms(query);
    assert.equal(tip.term, lemma);
    assert.equal(tip.matchedForm, query);
  }
  for (const q of ["We called it off yesterday", "give it a shot", "get it over", "call it a day", "look it after"]) {
    assert.equal((await searchDictionary(q)).resolvedLemma, null, q);
  }
  assert.equal((await searchDictionary("once in a blue moon")).enToTr.length, 1);
  const turn = (await searchDictionary("turn down")).enToTr;
  assert.ok(turn.some(t => t.targetTerm.includes("geri çevirmek") && t.exampleEn?.includes("offer")));
  assert.ok(turn.some(t => t.targetTerm.includes("sesi kısmak") && t.exampleEn?.includes("radio")));
});

test("terms, idioms and business messages have direct mobile search results", async () => {
  for (const [q, target] of [
    ["the ball is in your court", "top sende"],
    ["bring forward", "öne almak"],
    ["Please find attached our quotation.", "Fiyat teklifimiz ektedir"],
    ["I hope this email finds you well", "Umarım iyisinizdir"],
    ["network address translation", "ağ adresi çevirisi"],
    ["shared memory", "paylaşılan bellek"],
    ["the last straw", "bardağı taşıran son damla"],
  ]) {
    assert.equal((await searchDictionary(q)).enToTr[0].targetTerm, target, q);
    assert.equal((await autocompleteTerms(q))[0].previewTarget, target, q);
  }
});

test("the translation page returns only direct senses, without breaking the full search API", async () => {
  for (const q of ["kitap", "su", "şu", "run", "kitaplarımızdan", "called it off", "the last straw", "I’m on my way!"]) {
    const full = await searchDictionary(q);
    const direct = await searchDictionary(q, undefined, "translation");
    assert.deepEqual(direct.enToTr, full.enToTr, q);
    assert.deepEqual(direct.trToEn, full.trToEn, q);
    assert.equal(direct.totalCount, full.enToTr.length + full.trToEn.length, q);
    assert.equal(direct.sentenceBreakdown, undefined, q);
  }
  const missing = await searchDictionary("The court granted a stay of execution pending customs clearance", undefined, "translation");
  assert.equal(missing.totalCount, 0);
  assert.equal(missing.sentenceBreakdown, undefined);
  assert.deepEqual(missing.suggestions, []);
  assert.equal((await searchDictionary("definately", undefined, "translation")).suggestions[0], "definitely");
  assert.equal((await searchDictionary("is", "tr", "translation")).trToEn[0].targetTerm, "soot");
});
