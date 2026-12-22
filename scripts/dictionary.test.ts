import test from "node:test";
import assert from "node:assert/strict";
import { autocompleteTerms, searchDictionary } from "../src/lib/dictionary";
import { getWordExpressions } from "../src/lib/word-expressions";
import { getCategoryCatalog, getCategoryDetails, getDailyPick } from "../src/lib/word-of-day";
import { fromTermSlug, toTermSlug } from "../src/lib/turkish";
import { getSqliteLexiconStats, sitemapPages, sitemapTerms, sqliteGetCategoryEntries } from "../src/lib/sqlite-lexicon";
import { readDomainData } from "./domain-data";
import { readExpressions, readProfessionalData } from "./professional-data";

test("the reviewed archive is the serving dictionary", () => {
  const stats = getSqliteLexiconStats();
  assert.equal(stats?.version, "v8-everyday-business");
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

test("direct translations agree with the full search API and exclude unrelated phrases", async () => {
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

test("word pages show idioms, phrasal verbs and collocations in the source language", async () => {
  for (const [q, target, phrase, meaning] of [
    ["run", "koşmak", "in the long run", "uzun vadede"],
    ["run", "koşmak", "run out of", "tüketmek"],
    ["break", "kırmak", "break the ice", "buzları eritmek"],
    ["take", "almak", "take off", "havalanmak"],
    ["book", "kitap", "by the book", "kitabına uygun"],
    ["kitap", "book", "kitap kurdu", "bookworm"],
    ["göz", "eye", "göz kulak olmak", "keep an eye on"],
    ["el", "hand", "el ele vermek", "join forces"],
    ["su", "water", "havanda su dövmek", "beat a dead horse"],
    ["iş", "job", "iş görüşmesi", "job interview"],
    ["I", "ben", "I don't know", "bilmiyorum"],
    ["sözleşme", "contract", "sözleşme imzalamak", "sign a contract"],
  ]) {
    const result = await searchDictionary(q, undefined, "translation");
    const direct = [...result.enToTr, ...result.trToEn];
    assert.equal(direct[0].targetTerm, target, q);
    const list = await getWordExpressions(result);
    assert.ok(list.slice(0, 8).some(r => r.term === phrase && r.translations.includes(meaning)), q + " → " + phrase);
    assert.equal(new Set(list.map(r => r.term)).size, list.length);
    assert.ok(list.length <= 40);
    const opened = await searchDictionary(phrase, result.primaryLang, "translation");
    assert.ok([...opened.enToTr, ...opened.trToEn].some(r => r.targetTerm.includes(meaning)), phrase);
  }
  const run = await getWordExpressions(await searchDictionary("ran"));
  assert.deepEqual(run.find(r => r.term === "run into")?.translations, ["tesadüfen karşılaşmak", "sorunla karşılaşmak"]);
  const put = await getWordExpressions(await searchDictionary("put"));
  assert.deepEqual(put.find(r => r.term === "put out")?.translations, ["söndürmek", "yayımlamak"]);
  const hand = await getWordExpressions(await searchDictionary("el"));
  assert.equal(hand.find(r => r.term === "el kaldırmak")?.translations[0], "raise one's hand");
  const smile = await getWordExpressions(await searchDictionary("smile"));
  assert.equal(smile.filter(r => r.term.endsWith("smile from ear to ear")).length, 1);
  assert.ok((await getWordExpressions(await searchDictionary("in"))).some(r => r.term === "in the long run"));
});

test("expression lists respect spelling and skip multiword or unmatched searches", async () => {
  for (const q of ["kar", "kâr", "su", "şu", "iş", "kitap"]) {
    const list = await getWordExpressions(await searchDictionary(q));
    assert.ok(list.length > 0);
    for (const item of list) {
      const words = item.term.toLocaleLowerCase("tr").match(/[\p{L}\p{N}]+/gu)!;
      assert.ok(words.length > 1 && words.includes(q), item.term);
    }
  }
  const plain = await getWordExpressions(await searchDictionary("kitap"));
  assert.deepEqual(await getWordExpressions(await searchDictionary("kitaplarımızdan")), plain);
  for (const q of ["run into", "called it off", "göz kulak olmak", "zzzzabcxyz", "We called it off yesterday"]) {
    assert.deepEqual(await getWordExpressions(await searchDictionary(q, undefined, "translation")), [], q);
  }
  const soot = await getWordExpressions(await searchDictionary("is", "tr"));
  assert.ok(soot.every(item => !item.term.includes("iş")));
});

test("daily and work expressions resolve directly with natural Turkish and preserve autocomplete", async () => {
  for (const { en, tr } of readExpressions()) {
    const result = await searchDictionary(en, undefined, "translation");
    assert.equal(result.enToTr[0]?.targetTerm, tr, en);
    const reverse = await searchDictionary(tr, undefined, "translation");
    assert.ok(reverse.trToEn.some(row => row.targetTerm === en), tr);
    assert.equal((await autocompleteTerms(en))[0]?.term, en);
  }
  for (const [q, expected] of [
    ["It slipped my mind!", "aklımdan çıkmış"],
    ["You’re on mute.", "Mikrofonunuz kapalı"],
    ["Keep me in the loop.", "beni de gelişmelerden haberdar et"],
    ["Could you share your screen?", "Ekranınızı paylaşabilir misiniz"],
    ["LET SOMEONE DOWN", "birini hayal kırıklığına uğratmak"],
    ["pull someone's leg", "birini şaka yollu kandırmak"],
    ["catch the bus", "otobüse yetişmek"],
    ["Thank you for your cooperation", "İş birliğiniz için teşekkür ederim"],
  ]) {
    const result = await searchDictionary(q, undefined, "translation");
    assert.deepEqual(result.enToTr.map(row => row.targetTerm), [expected], q);
  }
});

test("common phrases are reachable from the matching word in either language", async () => {
  for (const [word, term, meaning] of [
    ["bill", "split the bill", "hesabı paylaşmak"],
    ["house", "on the house", "müessesenin ikramı"],
    ["agenda", "set the agenda", "gündemi belirlemek"],
    ["loop", "keep me in the loop", "beni de gelişmelerden haberdar et"],
    ["take", "take notes", "not almak"],
    ["out", "out of the woods", "tehlikeyi atlatmış"],
    ["deadline", "set a deadline", "son tarih belirlemek"],
    ["sick", "call in sick", "hasta olduğu için işe gelemeyeceğini bildirmek"],
    ["gündem", "gündem dışı konular", "any other business"],
    ["kahve", "Hadi bir kahve içelim", "Let's grab a coffee"],
    ["fatura", "fatura göndermek", "send an invoice"],
    ["toplantı", "toplantı ayarlamak", "arrange a meeting"],
  ]) {
    const result = await searchDictionary(word, undefined, "translation");
    const list = await getWordExpressions(result);
    assert.ok(list.some(item => item.term === term && item.translations.includes(meaning)), word + " → " + term);
  }
});
