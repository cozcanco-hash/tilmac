import {
  CATEGORIES,
  SEED_INFLECTIONS,
  SEED_PAIRS,
  type LanguageCode,
} from "@/data/seed-lexicon";
import { searchDictionary } from "./dictionary";
import { analyzeSentence, type SentenceTermHit } from "./sentence-analyzer";
import { foldTurkish, guessFoldedStems, toTurkishLower } from "./turkish";

export type ContextTone = "natural" | "formal" | "technical";

export interface DisambiguatedTerm {
  surface: string;
  lemma: string;
  categoryTr: string;
  contextualMeaning: string;
  why: string;
  lang: "tr" | "en";
  isCompound: boolean;
}

export interface ContextAnalysisResult {
  input: string;
  detectedLang: "tr" | "en";
  targetLang: "tr" | "en";
  tone: ContextTone;
  translation: string;
  domainTr: string;
  registerNote: string;
  terms: DisambiguatedTerm[];
  engine: "gemini-ai" | "tilmac-lexicon";
  cached?: boolean;
}

interface SenseCandidate {
  sourceTerm: string;
  targetTerm: string;
  lang: LanguageCode;
  categorySlug: string;
  categoryTr: string;
  categoryOrder: number;
  sortRank: number;
}

interface SenseIndex {
  pairCount: number;
  enByFold: Map<string, SenseCandidate[]>;
  trByFold: Map<string, SenseCandidate[]>;
  inflectionsByFold: Map<string, { lemma: string; lang: LanguageCode }>;
  categoryBySlug: Map<string, { slug: string; nameTr: string; displayOrder: number }>;
  slugByFoldedNameTr: Map<string, string>;
}

const VALID_TONES = new Set<ContextTone>(["natural", "formal", "technical"]);

const GENERIC_CATEGORIES = new Set(["common", "general", "daily"]);

const TURKISH_CHAR_REGEX = /[çğıöşüÇĞİÖŞÜ]/g;
const WORD_REGEX = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

const TR_FUNCTION_WORDS = new Set([
  "ve",
  "veya",
  "bir",
  "bu",
  "su",
  "o",
  "icin",
  "ile",
  "da",
  "de",
  "ki",
  "mi",
  "mu",
  "olarak",
  "olan",
  "uzere",
  "gore",
  "karsi",
  "tarafindan",
  "kapsaminda",
  "geregi",
  "ancak",
  "fakat",
  "ama",
  "ise",
  "daha",
  "cok",
  "her",
  "tum",
  "butun",
  "kadar",
  "sonra",
  "once",
  "hakkinda",
  "nasil",
  "neden",
  "var",
  "yok",
  "degil",
  "karar",
  "verdi",
  "edildi",
  "edilmistir",
]);

const EN_FUNCTION_WORDS = new Set([
  "the",
  "a",
  "an",
  "of",
  "to",
  "and",
  "in",
  "on",
  "at",
  "for",
  "with",
  "by",
  "from",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "have",
  "has",
  "had",
  "do",
  "does",
  "did",
  "will",
  "would",
  "shall",
  "should",
  "can",
  "could",
  "may",
  "might",
  "must",
  "that",
  "this",
  "these",
  "those",
  "which",
  "who",
  "where",
  "when",
  "while",
  "during",
  "pending",
  "under",
  "pursuant",
  "without",
  "after",
  "before",
  "into",
  "between",
  "against",
  "through",
  "we",
  "they",
  "he",
  "she",
  "it",
  "our",
  "their",
  "its",
  "not",
]);

const TR_SUFFIX_CUES = [
  "leri",
  "lari",
  "sini",
  "sunu",
  "inda",
  "inde",
  "indan",
  "inden",
  "masi",
  "mesi",
  "iyor",
  "uyor",
  "mektedir",
  "maktadir",
  "ecek",
  "acak",
  "dir",
  "tir",
  "dur",
  "tur",
  "sine",
  "sina",
];

// Lightweight bilingual domain cues (folded ASCII) for accurate zero-API disambiguation
const DOMAIN_CUES: Record<string, readonly string[]> = {
  law: [
    "court",
    "judge",
    "plaintiff",
    "defendant",
    "lawsuit",
    "contract",
    "clause",
    "statute",
    "attorney",
    "bailiff",
    "tribunal",
    "jurisdiction",
    "eviction",
    "execution",
    "enforcement",
    "verdict",
    "appeal",
    "liability",
    "indemnity",
    "termination",
    "counsel",
    "litigation",
    "mahkeme",
    "hakim",
    "savci",
    "davaci",
    "davali",
    "sanik",
    "sozlesme",
    "icra",
    "fesih",
    "vekaletname",
    "kanun",
    "hukum",
    "temyiz",
    "yargitay",
    "tazminat",
    "ihtarname",
    "tebligat",
    "dava",
    "kiraci",
    "hukuk",
    "tahliye",
  ],
  maritime: [
    "vessel",
    "ship",
    "berth",
    "cargo",
    "maritime",
    "port",
    "lading",
    "hull",
    "charter",
    "demurrage",
    "captain",
    "anchor",
    "voyage",
    "harbor",
    "harbour",
    "tonnage",
    "discharge",
    "draft",
    "gemi",
    "liman",
    "rihtim",
    "konsimento",
    "navlun",
    "yuk",
    "deniz",
    "denizcilik",
    "kaptan",
    "demuraj",
    "armator",
    "guverte",
  ],
  logistics: [
    "customs",
    "clearance",
    "shipment",
    "warehouse",
    "freight",
    "container",
    "supply",
    "tariff",
    "dispatch",
    "consignment",
    "transit",
    "gumruk",
    "gumrukleme",
    "sevkiyat",
    "depo",
    "lojistik",
    "antrepo",
    "konteyner",
    "tedarik",
    "ihracat",
    "ithalat",
    "beyanname",
  ],
  comp: [
    "server",
    "database",
    "api",
    "cache",
    "latency",
    "deploy",
    "deployment",
    "cloud",
    "function",
    "query",
    "script",
    "bug",
    "code",
    "runtime",
    "endpoint",
    "cluster",
    "kubernetes",
    "edge",
    "git",
    "memory",
    "cpu",
    "throughput",
    "concurrency",
    "pipeline",
    "production",
    "vulnerability",
    "patch",
    "sunucu",
    "veritabani",
    "onbellek",
    "gecikme",
    "dagitim",
    "bulut",
    "kod",
    "yazilim",
    "sorgu",
    "yama",
    "guvenlik",
    "sistem",
    "uygulama",
    "bilisim",
  ],
  trade: [
    "market",
    "bond",
    "yield",
    "equity",
    "interest",
    "inflation",
    "invoice",
    "budget",
    "tax",
    "bank",
    "credit",
    "collateral",
    "margin",
    "currency",
    "exchange",
    "rate",
    "revenue",
    "profit",
    "deficit",
    "liquidity",
    "tender",
    "audit",
    "broker",
    "settlement",
    "piyasa",
    "tahvil",
    "getiri",
    "faiz",
    "enflasyon",
    "fatura",
    "butce",
    "vergi",
    "banka",
    "kredi",
    "teminat",
    "kur",
    "doviz",
    "gelir",
    "kar",
    "cari",
    "likidite",
    "ihale",
    "mutabakat",
    "muhasebe",
    "bilanco",
    "sermaye",
    "yatirim",
    "ekonomi",
    "finans",
    "ticaret",
    "maliyet",
  ],
  med: [
    "patient",
    "hospital",
    "clinic",
    "doctor",
    "acute",
    "diagnosis",
    "therapy",
    "symptom",
    "surgery",
    "prescription",
    "clinical",
    "respiratory",
    "hasta",
    "hastane",
    "klinik",
    "doktor",
    "hekim",
    "tani",
    "teshis",
    "tedavi",
    "ameliyat",
    "recete",
    "taburcu",
    "semptom",
    "saglik",
    "tip",
  ],
  aviation: [
    "pilot",
    "flight",
    "runway",
    "tower",
    "aircraft",
    "takeoff",
    "altitude",
    "airspace",
    "cockpit",
    "ucus",
    "pist",
    "kule",
    "ucak",
    "havacilik",
    "irtifa",
  ],
  eng: [
    "pump",
    "voltage",
    "circuit",
    "alloy",
    "turbine",
    "torque",
    "structural",
    "concrete",
    "tolerance",
    "manufacturing",
    "pompa",
    "voltaj",
    "devre",
    "turbin",
    "tork",
    "beton",
    "muhendislik",
    "makine",
    "tesis",
    "santral",
    "uretim",
  ],
  politics: [
    "parliament",
    "ministry",
    "treaty",
    "envoy",
    "diplomat",
    "election",
    "policy",
    "sanction",
    "ambassador",
    "meclis",
    "bakanlik",
    "antlasma",
    "elci",
    "secim",
    "politika",
    "yaptirim",
    "buyukelci",
    "diplomasi",
  ],
  academic: [
    "hypothesis",
    "thesis",
    "paper",
    "citation",
    "methodology",
    "empirical",
    "journal",
    "paradigm",
    "tez",
    "makale",
    "hipotez",
    "akademik",
    "arastirma",
    "atif",
    "yontem",
    "kuram",
  ],
  military: [
    "classified",
    "radar",
    "battalion",
    "garrison",
    "missile",
    "tactical",
    "ordu",
    "askeri",
    "tabur",
    "garnizon",
    "taktik",
    "istihbarat",
    "harekat",
  ],
  media: [
    "broadcast",
    "headline",
    "press",
    "editorial",
    "audience",
    "journalism",
    "basin",
    "yayin",
    "manset",
    "medya",
    "haber",
    "bulten",
  ],
};

const TONE_LABELS_TR: Record<ContextTone, string> = {
  natural: "Doğal ve akıcı üslup",
  formal: "Resmi / Hukuki üslup",
  technical: "Teknik terminoloji odağı",
};

let _senseIndex: SenseIndex | null = null;

function getSenseIndex(): SenseIndex {
  if (_senseIndex && _senseIndex.pairCount === SEED_PAIRS.length) {
    return _senseIndex;
  }

  const categoryBySlug = new Map(
    CATEGORIES.map((c) => [
      c.slug,
      { slug: c.slug, nameTr: c.nameTr, displayOrder: c.displayOrder },
    ])
  );
  const slugByFoldedNameTr = new Map(
    CATEGORIES.map((c) => [foldTurkish(c.nameTr), c.slug])
  );

  const enByFold = new Map<string, SenseCandidate[]>();
  const trByFold = new Map<string, SenseCandidate[]>();

  SEED_PAIRS.forEach((pair, idx) => {
    const cat = categoryBySlug.get(pair.cat) ?? {
      slug: "general",
      nameTr: "Genel",
      displayOrder: 2,
    };
    const rank = pair.rank ?? idx + 1;
    const enFold = foldTurkish(pair.en);
    const trFold = foldTurkish(pair.tr);

    if (enFold) {
      const list = enByFold.get(enFold) ?? [];
      list.push({
        sourceTerm: pair.en,
        targetTerm: pair.tr,
        lang: "en",
        categorySlug: cat.slug,
        categoryTr: cat.nameTr,
        categoryOrder: cat.displayOrder,
        sortRank: rank,
      });
      enByFold.set(enFold, list);
    }

    const cleanTr = pair.tr.replace(/\s*\([^)]*\)\s*/g, "").trim();
    const trBaseFold = foldTurkish(cleanTr);

    if (trFold) {
      const list = trByFold.get(trFold) ?? [];
      list.push({
        sourceTerm: pair.tr,
        targetTerm: pair.en,
        lang: "tr",
        categorySlug: cat.slug,
        categoryTr: cat.nameTr,
        categoryOrder: cat.displayOrder,
        sortRank: rank,
      });
      trByFold.set(trFold, list);
    }

    if (trBaseFold && trBaseFold !== trFold) {
      const baseList = trByFold.get(trBaseFold) ?? [];
      baseList.push({
        sourceTerm: cleanTr,
        targetTerm: pair.en,
        lang: "tr",
        categorySlug: cat.slug,
        categoryTr: cat.nameTr,
        categoryOrder: cat.displayOrder,
        sortRank: rank,
      });
      trByFold.set(trBaseFold, baseList);
    }
  });

  const sortSenses = (list: SenseCandidate[]) =>
    list.sort(
      (a, b) => a.categoryOrder - b.categoryOrder || a.sortRank - b.sortRank
    );

  for (const list of enByFold.values()) sortSenses(list);
  for (const list of trByFold.values()) sortSenses(list);

  const inflectionsByFold = new Map<
    string,
    { lemma: string; lang: LanguageCode }
  >();
  for (const infl of SEED_INFLECTIONS) {
    inflectionsByFold.set(foldTurkish(infl.form), {
      lemma: infl.lemma,
      lang: infl.lang,
    });
  }

  _senseIndex = {
    pairCount: SEED_PAIRS.length,
    enByFold,
    trByFold,
    inflectionsByFold,
    categoryBySlug,
    slugByFoldedNameTr,
  };
  return _senseIndex;
}

function normalizeTone(tone?: string): ContextTone {
  if (tone && VALID_TONES.has(tone as ContextTone)) {
    return tone as ContextTone;
  }
  return "natural";
}

function cleanClarification(text: string): string {
  return text.replace(/\s*\([^)]*\)\s*/g, "").trim() || text.trim();
}

function detectInputLanguage(
  rawText: string,
  localHits: SentenceTermHit[]
): LanguageCode {
  const trCharMatches = rawText.match(TURKISH_CHAR_REGEX);
  let trScore = Math.min((trCharMatches?.length ?? 0) * 3, 12);
  let enScore = 0;

  const words = rawText.match(WORD_REGEX) ?? [];
  for (const rawWord of words) {
    const folded = foldTurkish(rawWord);
    if (!folded) continue;
    if (TR_FUNCTION_WORDS.has(folded)) {
      trScore += 2.2;
    } else if (EN_FUNCTION_WORDS.has(folded)) {
      enScore += 2.2;
    } else if (folded.length >= 5) {
      if (TR_SUFFIX_CUES.some((suf) => folded.endsWith(suf))) {
        trScore += 1.2;
      }
    }
  }

  for (const hit of localHits) {
    if (hit.lang === "tr") trScore += 1.5;
    else enScore += 1.5;
  }

  return trScore > enScore ? "tr" : "en";
}

interface EnrichedHit {
  hit: SentenceTermHit;
  senses: SenseCandidate[];
}

function enrichHitsWithSenses(
  hits: SentenceTermHit[],
  index: SenseIndex
): EnrichedHit[] {
  return hits.map((hit) => {
    const fold = foldTurkish(hit.canonicalTerm);
    const map = hit.lang === "tr" ? index.trByFold : index.enByFold;
    const fromCorpus = map.get(fold) ?? [];

    const dedup = new Map<string, SenseCandidate>();
    for (const s of fromCorpus) {
      const key = `${s.categorySlug}|${foldTurkish(s.targetTerm)}`;
      if (!dedup.has(key)) dedup.set(key, s);
    }

    const fallbackSlug =
      index.slugByFoldedNameTr.get(foldTurkish(hit.categoryTr)) ?? "general";
    const fallbackCat = index.categoryBySlug.get(fallbackSlug);

    hit.topTargets.forEach((tgt, idx) => {
      const tgtFold = foldTurkish(tgt);
      const alreadyPresent = Array.from(dedup.values()).some(
        (existing) => foldTurkish(existing.targetTerm) === tgtFold
      );
      if (!alreadyPresent) {
        const key = `${fallbackSlug}|${tgtFold}`;
        dedup.set(key, {
          sourceTerm: hit.canonicalTerm,
          targetTerm: tgt,
          lang: hit.lang,
          categorySlug: fallbackSlug,
          categoryTr: hit.categoryTr,
          categoryOrder: fallbackCat?.displayOrder ?? 2,
          sortRank: 50 + idx,
        });
      }
    });

    const senses = Array.from(dedup.values()).sort(
      (a, b) => a.categoryOrder - b.categoryOrder || a.sortRank - b.sortRank
    );

    return { hit, senses };
  });
}

async function collectGroundedHits(
  trimmed: string,
  index: SenseIndex
): Promise<SentenceTermHit[]> {
  const analysis = await analyzeSentence(trimmed);
  if (analysis.sentenceBreakdown.length > 0) {
    return analysis.sentenceBreakdown;
  }

  // Support single-word or 1-term expressions seamlessly via dictionary lookup
  const dictRes = await searchDictionary(trimmed);
  const directRows =
    dictRes.trToEn.length > 0 || dictRes.enToTr.length > 0
      ? dictRes.trToEn.length >= dictRes.enToTr.length
        ? dictRes.trToEn
        : dictRes.enToTr
      : [];

  if (directRows.length > 0) {
    const primary = directRows[0];
    const cleanCanonical = cleanClarification(primary.sourceTerm);
    const topTargets: string[] = [];
    for (const r of directRows) {
      if (!topTargets.includes(r.targetTerm)) {
        topTargets.push(r.targetTerm);
        if (topTargets.length >= 3) break;
      }
    }
    return [
      {
        matchedText: trimmed,
        canonicalTerm: cleanCanonical,
        lang: primary.sourceLang,
        categoryTr: primary.categoryTr,
        posAbbr: primary.sourcePosAbbr,
        topTargets,
        isCompound:
          cleanCanonical.includes(" ") || cleanCanonical.includes("-"),
      },
    ];
  }

  // Last-resort stem lookup on embedded sense index
  const qFold = foldTurkish(trimmed);
  const stems = [qFold, ...guessFoldedStems(trimmed)];
  const infl = index.inflectionsByFold.get(qFold);
  if (infl) stems.unshift(foldTurkish(infl.lemma));

  for (const cand of stems) {
    const trSenses = index.trByFold.get(cand);
    const enSenses = index.enByFold.get(cand);
    const chosen = trSenses?.length ? trSenses : enSenses;
    if (chosen && chosen.length > 0) {
      const first = chosen[0];
      return [
        {
          matchedText: trimmed,
          canonicalTerm: cleanClarification(first.sourceTerm),
          lang: first.lang,
          categoryTr: first.categoryTr,
          posAbbr: "",
          topTargets: chosen.slice(0, 3).map((s) => s.targetTerm),
          isCompound:
            first.sourceTerm.includes(" ") || first.sourceTerm.includes("-"),
        },
      ];
    }
  }

  return [];
}

interface DomainInference {
  domainTr: string;
  rankedSlugs: string[];
  scoreBySlug: Map<string, number>;
}

function inferDomains(
  rawText: string,
  enrichedHits: EnrichedHit[],
  tone: ContextTone,
  index: SenseIndex
): DomainInference {
  const scoreBySlug = new Map<string, number>();
  const addScore = (slug: string, pts: number) => {
    if (!slug || GENERIC_CATEGORIES.has(slug)) return;
    scoreBySlug.set(slug, (scoreBySlug.get(slug) ?? 0) + pts);
  };

  // 1) Token-level domain cues across sentence text
  const foldedTokens = new Set(
    (rawText.match(WORD_REGEX) ?? [])
      .map((tok) => foldTurkish(tok))
      .filter(Boolean)
  );
  // Also include stemmed forms of Turkish/English tokens for cues (e.g. "mahkemesi" -> "mahkeme")
  const expandedTokens = new Set(foldedTokens);
  for (const tok of foldedTokens) {
    if (tok.length >= 4) {
      for (const stem of guessFoldedStems(tok).slice(0, 5)) {
        expandedTokens.add(stem);
      }
    }
  }

  for (const [slug, cues] of Object.entries(DOMAIN_CUES)) {
    for (const cue of cues) {
      if (expandedTokens.has(cue)) {
        addScore(slug, 2.5);
      }
    }
  }

  // 2) Lexicon hit domain evidence
  for (const { hit, senses } of enrichedHits) {
    const hasGenericSense = senses.some((s) =>
      GENERIC_CATEGORIES.has(s.categorySlug)
    );
    const specializedSlugs = Array.from(
      new Set(
        senses
          .map((s) => s.categorySlug)
          .filter((slug) => !GENERIC_CATEGORIES.has(slug))
      )
    );

    if (hit.isCompound && specializedSlugs.length > 0) {
      addScore(specializedSlugs[0], 4.5);
    } else if (!hasGenericSense && specializedSlugs.length === 1) {
      addScore(specializedSlugs[0], 3.5);
    } else {
      for (const slug of specializedSlugs) {
        addScore(slug, hasGenericSense ? 0.75 : 1.0);
      }
    }
  }

  // 3) Gentle tone tie-breaker nudge (never overrides explicit domain evidence)
  if (tone === "formal") {
    for (const slug of ["law", "politics", "academic"]) {
      if (scoreBySlug.has(slug)) addScore(slug, 0.6);
    }
  } else if (tone === "technical") {
    for (const slug of ["comp", "eng", "maritime", "logistics", "med", "aviation"]) {
      if (scoreBySlug.has(slug)) addScore(slug, 0.6);
    }
  }

  const ranked = Array.from(scoreBySlug.entries())
    .filter(([, score]) => score >= 2.0)
    .sort((a, b) => b[1] - a[1]);

  const rankedSlugs = ranked.map(([slug]) => slug);

  if (ranked.length === 0) {
    const firstNonGeneric = enrichedHits
      .flatMap((e) => e.senses)
      .find((s) => !GENERIC_CATEGORIES.has(s.categorySlug));
    return {
      domainTr: firstNonGeneric ? firstNonGeneric.categoryTr : "Genel / Çoklu Alan",
      rankedSlugs: firstNonGeneric ? [firstNonGeneric.categorySlug] : [],
      scoreBySlug,
    };
  }

  const [topSlug, topScore] = ranked[0];
  const topName = index.categoryBySlug.get(topSlug)?.nameTr ?? "Genel";

  if (ranked.length >= 2) {
    const [secondSlug, secondScore] = ranked[1];
    const secondName = index.categoryBySlug.get(secondSlug)?.nameTr;
    if (secondName && secondScore >= 3.0 && secondScore >= topScore * 0.55) {
      return {
        domainTr: `${topName} · ${secondName}`,
        rankedSlugs,
        scoreBySlug,
      };
    }
  }

  return {
    domainTr: topName,
    rankedSlugs,
    scoreBySlug,
  };
}

function pickBestSenseForContext(
  enriched: EnrichedHit,
  domain: DomainInference,
  tone: ContextTone
): { chosen: SenseCandidate; competing?: SenseCandidate } {
  const { hit, senses } = enriched;
  if (senses.length === 0) {
    return {
      chosen: {
        sourceTerm: hit.canonicalTerm,
        targetTerm: hit.topTargets[0] ?? hit.canonicalTerm,
        lang: hit.lang,
        categorySlug: "general",
        categoryTr: hit.categoryTr,
        categoryOrder: 2,
        sortRank: 1,
      },
    };
  }

  if (senses.length === 1) {
    return { chosen: senses[0] };
  }

  const primarySlug = domain.rankedSlugs[0];
  const secondarySlug = domain.rankedSlugs[1];
  const activeDomainSet = new Set(domain.rankedSlugs);

  const scored = senses.map((sense, idx) => {
    let score = 0;
    const domainWeight = domain.scoreBySlug.get(sense.categorySlug) ?? 0;
    const isSentenceDomain = activeDomainSet.has(sense.categorySlug);

    if (sense.categorySlug === primarySlug) {
      score += 12 + domainWeight;
    } else if (sense.categorySlug === secondarySlug) {
      score += 8 + domainWeight;
    } else if (isSentenceDomain && !GENERIC_CATEGORIES.has(sense.categorySlug)) {
      score += 4 + domainWeight;
    } else if (GENERIC_CATEGORIES.has(sense.categorySlug)) {
      score += 3.5;
    }

    if (hit.isCompound && !GENERIC_CATEGORIES.has(sense.categorySlug)) {
      score += 2.5;
    }

    if (tone === "formal") {
      if (
        isSentenceDomain &&
        ["law", "politics", "academic", "trade"].includes(sense.categorySlug)
      ) {
        score += 1.5;
      } else if (["slang", "daily"].includes(sense.categorySlug)) {
        score -= 2;
      }
    } else if (tone === "technical") {
      if (
        isSentenceDomain &&
        ["comp", "eng", "maritime", "logistics", "med", "aviation"].includes(
          sense.categorySlug
        )
      ) {
        score += 1.5;
      } else if (["slang", "daily"].includes(sense.categorySlug)) {
        score -= 1.5;
      }
    }

    // Small preference for higher lexicon rank on ties
    score += Math.max(0, 1.2 - idx * 0.15);
    return { sense, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const chosen = scored[0].sense;
  const competing = senses.find(
    (s) =>
      s.categorySlug !== chosen.categorySlug &&
      foldTurkish(s.targetTerm) !== foldTurkish(chosen.targetTerm)
  );

  return { chosen, competing };
}

function buildLocalWhy(
  hit: SentenceTermHit,
  chosen: SenseCandidate,
  competing: SenseCandidate | undefined,
  totalSenses: number,
  domain: DomainInference
): string {
  const surfaceFold = foldTurkish(hit.matchedText);
  const lemmaFold = foldTurkish(hit.canonicalTerm);
  const wasInflected = surfaceFold !== lemmaFold;
  const isCorroboratedDomain = domain.rankedSlugs.includes(chosen.categorySlug);

  if (competing && isCorroboratedDomain && !GENERIC_CATEGORIES.has(chosen.categorySlug)) {
    const altLabel = cleanClarification(competing.targetTerm);
    return `Cümledeki ${chosen.categoryTr} bağlamı nedeniyle "${altLabel}" (${competing.categoryTr}) yerine bu sektörel karşılık seçildi.`;
  }

  if (hit.isCompound) {
    return `Çok kelimeli ${chosen.categoryTr} terimi/kalıbı olarak bütün halinde çözümlendi${
      totalSenses > 1 ? ` (${totalSenses} kayıtlı anlam arasından)` : ""
    }.`;
  }

  if (wasInflected) {
    return `"${hit.matchedText}" çekimli biçimi "${hit.canonicalTerm}" kök maddesine bağlanarak ${chosen.categoryTr} alanında eşleştirildi.`;
  }

  if (competing) {
    return `${totalSenses} farklı sözlük anlamı arasından cümle akışına en uygun ${chosen.categoryTr} karşılığı öne çıkarıldı.`;
  }

  return `Tilmaç sözlüğünde ${chosen.categoryTr} kategorisindeki birincil karşılık ile eşleşti.`;
}

function buildLocalContextResult(
  trimmed: string,
  tone: ContextTone,
  detectedLang: LanguageCode,
  enrichedHits: EnrichedHit[],
  domain: DomainInference
): ContextAnalysisResult {
  const targetLang: LanguageCode = detectedLang === "tr" ? "en" : "tr";

  // Prefer hits matching the detected source language when mixed; keep all if needed
  const alignedHits = enrichedHits.filter((e) => e.hit.lang === detectedLang);
  const selectedHits = (alignedHits.length > 0 ? alignedHits : enrichedHits).slice(
    0,
    10
  );

  const terms: DisambiguatedTerm[] = [];
  const seenLemmas = new Set<string>();

  for (const enriched of selectedHits) {
    const dedupKey = `${enriched.hit.lang}:${foldTurkish(enriched.hit.canonicalTerm)}`;
    if (seenLemmas.has(dedupKey)) continue;
    seenLemmas.add(dedupKey);

    const { chosen, competing } = pickBestSenseForContext(
      enriched,
      domain,
      tone
    );

    terms.push({
      surface: enriched.hit.matchedText,
      lemma: enriched.hit.canonicalTerm,
      categoryTr: chosen.categoryTr,
      contextualMeaning: chosen.targetTerm,
      why: buildLocalWhy(
        enriched.hit,
        chosen,
        competing,
        enriched.senses.length,
        domain
      ),
      lang: enriched.hit.lang,
      isCompound: enriched.hit.isCompound,
    });
  }

  let translation: string;
  if (
    terms.length === 1 &&
    foldTurkish(trimmed) === foldTurkish(terms[0].surface)
  ) {
    translation = terms[0].contextualMeaning;
  } else if (terms.length > 0) {
    translation = terms
      .map((t) => `${t.surface} → ${t.contextualMeaning}`)
      .join(" · ");
  } else {
    translation =
      "Bu ifadede Tilmaç yerel derlemiyle doğrudan eşleşen kayıtlı terim bulunamadı. Kelimeleri tekil sözlük kökleriyle arayabilir veya AI bağlam anahtarı yapılandırıldığında tam cümle çevirisi alabilirsiniz.";
  }

  const toneLabel = TONE_LABELS_TR[tone];
  const registerNote =
    terms.length > 0
      ? `${toneLabel} · Tilmaç derlem çözümleme motoru bu metinde ${terms.length} terim/ifade yakaladı ve ${domain.domainTr} bağlamına göre anlam ayrımı yaptı.`
      : `${toneLabel} · Tilmaç yerel derleminde doğrudan terim eşleşmesi bulunamadı; kök sözcük araması önerilir.`;

  return {
    input: trimmed,
    detectedLang,
    targetLang,
    tone,
    translation,
    domainTr: domain.domainTr,
    registerNote,
    terms,
    engine: "tilmac-lexicon",
  };
}

function buildAiPrompts(
  trimmed: string,
  tone: ContextTone,
  detectedLang: LanguageCode,
  enrichedHits: EnrichedHit[],
  localDomainTr: string
): { systemPrompt: string; userPrompt: string } {
  const targetLang: LanguageCode = detectedLang === "tr" ? "en" : "tr";
  const categoryList = CATEGORIES.map((c) => c.nameTr).join(", ");

  const toneDirective =
    tone === "formal"
      ? "Resmi, hukuki ve kurumsal terminolojiye sadık, ağırbaşlı bir üslup kullan."
      : tone === "technical"
        ? "Alan içi yerleşik teknik terminolojiyi birebir koruyan net, eksiksiz bir teknik çeviri üret."
        : "Doğal, akıcı ve gündelik profesyonel kullanım standartlarına uygun bir çeviri üret.";

  const candidateLines = enrichedHits.slice(0, 12).map(({ hit, senses }, i) => {
    const senseDesc = senses
      .slice(0, 6)
      .map((s) => `[${s.categoryTr}: ${s.targetTerm}]`)
      .join(" | ");
    return `${i + 1}. "${hit.matchedText}" (kök: "${hit.canonicalTerm}", dil: ${hit.lang}, bileşik: ${hit.isCompound}) -> ${senseDesc || hit.topTargets.join(", ")}`;
  });

  const systemPrompt = [
    "Sen Tilmaç Türkçe ↔ İngilizce Çok Bağlamlı Sözlük için uzman bir terminolog ve çevirmensin.",
    "Görevin: verilen cümleyi istenen tonda hedef dile kusursuz çevirmek ve cümledeki çok anlamlı kelimelerin, deyimlerin, fiil öbeklerinin ve bileşik terimlerin BU BAĞLAMDA hangi sektörel kategorideki anlamının seçildiğini kısa ve net Türkçe gerekçelerle açıklamaktır.",
    `Kategorilerde öncelikle şu Tilmaç kategori adlarını kullan: ${categoryList}.`,
    "SADECE geçerli bir JSON nesnesi döndür; başka açıklama veya markdown ekleme.",
    "Şema: { detectedLang: 'tr'|'en', translation: string, domainTr: string, registerNote: string, terms: [{ surface, lemma, categoryTr, contextualMeaning, why, lang: 'tr'|'en', isCompound: boolean }] }",
    "Kurallar:",
    "- domainTr, registerNote ve terms[].why ile terms[].categoryTr alanları DAİMA akıcı Türkçe olmalıdır.",
    "- terms[].lemma sözlükte aranabilecek yalın kök/kalıp biçimi olmalıdır (örn. 'stay of execution', 'clearance', 'tahliye', 'kur').",
    "- terms dizisinde cümledeki en önemli 2 ila 8 terimi sırasıyla ver; Tilmaç sözlük adaylarını özellikle çok anlamlı kelimelerde kaynak olarak kullan ve diğer rakip anlamlar yerine neden bu kategorinin seçildiğini why alanında açıkça belirt.",
  ].join("\n");

  const userPrompt = [
    `Metin: "${trimmed}"`,
    `Ön algılanan yön: ${detectedLang.toUpperCase()} -> ${targetLang.toUpperCase()}`,
    `İstenen ton: ${tone} (${toneDirective})`,
    `Ön bağlam tahmini: ${localDomainTr}`,
    candidateLines.length > 0
      ? `Tilmaç sözlük adayları (çok anlamlılık referansı):\n${candidateLines.join("\n")}`
      : "Tilmaç yerel derleminde doğrudan aday bulunmadı; cümledeki kritik terimleri ve deyimleri kendin çözümle.",
  ].join("\n\n");

  return { systemPrompt, userPrompt };
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

function parseAiResponsePayload(
  rawText: string,
  fallback: ContextAnalysisResult,
  tone: ContextTone
): ContextAnalysisResult | null {
  try {
    const cleaned = stripJsonFences(rawText);
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;

    const translation =
      typeof parsed.translation === "string" ? parsed.translation.trim() : "";
    if (!translation) return null;

    const detectedLang: LanguageCode =
      parsed.detectedLang === "tr" || parsed.detectedLang === "en"
        ? parsed.detectedLang
        : fallback.detectedLang;
    const targetLang: LanguageCode = detectedLang === "tr" ? "en" : "tr";

    const domainTr =
      typeof parsed.domainTr === "string" && parsed.domainTr.trim()
        ? parsed.domainTr.trim().slice(0, 80)
        : fallback.domainTr;

    const registerNote =
      typeof parsed.registerNote === "string" && parsed.registerNote.trim()
        ? parsed.registerNote.trim().slice(0, 280)
        : fallback.registerNote;

    const rawTerms = Array.isArray(parsed.terms) ? parsed.terms : [];
    const seen = new Set<string>();
    const sanitizedTerms: DisambiguatedTerm[] = [];

    for (const item of rawTerms) {
      if (!item || typeof item !== "object") continue;
      const t = item as Record<string, unknown>;
      const surface =
        typeof t.surface === "string" ? t.surface.trim().slice(0, 100) : "";
      const lemma =
        typeof t.lemma === "string" && t.lemma.trim()
          ? t.lemma.trim().slice(0, 100)
          : surface;
      const categoryTr =
        typeof t.categoryTr === "string" && t.categoryTr.trim()
          ? t.categoryTr.trim().slice(0, 50)
          : "Genel";
      const contextualMeaning =
        typeof t.contextualMeaning === "string"
          ? t.contextualMeaning.trim().slice(0, 140)
          : "";
      const why =
        typeof t.why === "string" && t.why.trim()
          ? t.why.trim().slice(0, 260)
          : `Cümledeki ${categoryTr} bağlamına göre seçilen karşılık.`;
      const lang: LanguageCode =
        t.lang === "tr" || t.lang === "en" ? t.lang : detectedLang;
      const isCompound =
        typeof t.isCompound === "boolean"
          ? t.isCompound
          : lemma.includes(" ") || lemma.includes("-");

      if (!surface || !contextualMeaning) continue;

      const dedupKey = `${lang}:${toTurkishLower(lemma)}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      sanitizedTerms.push({
        surface,
        lemma,
        categoryTr,
        contextualMeaning,
        why,
        lang,
        isCompound,
      });

      if (sanitizedTerms.length >= 10) break;
    }

    return {
      input: fallback.input,
      detectedLang,
      targetLang,
      tone,
      translation: translation.slice(0, 1200),
      domainTr,
      registerNote,
      terms: sanitizedTerms.length > 0 ? sanitizedTerms : fallback.terms,
      engine: "gemini-ai",
    };
  } catch {
    return null;
  }
}

async function requestGeminiAnalysis(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string | null> {
  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    signal: AbortSignal.timeout(9000),
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            detectedLang: { type: "STRING", enum: ["tr", "en"] },
            translation: { type: "STRING" },
            domainTr: { type: "STRING" },
            registerNote: { type: "STRING" },
            terms: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  surface: { type: "STRING" },
                  lemma: { type: "STRING" },
                  categoryTr: { type: "STRING" },
                  contextualMeaning: { type: "STRING" },
                  why: { type: "STRING" },
                  lang: { type: "STRING", enum: ["tr", "en"] },
                  isCompound: { type: "BOOLEAN" },
                },
                required: [
                  "surface",
                  "lemma",
                  "categoryTr",
                  "contextualMeaning",
                  "why",
                  "lang",
                  "isCompound",
                ],
              },
            },
          },
          required: [
            "detectedLang",
            "translation",
            "domainTr",
            "registerNote",
            "terms",
          ],
        },
      },
    }),
  });

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };

  const text = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("")
    .trim();

  return text || null;
}

async function requestAiGatewayAnalysis(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string | null> {
  const endpoint = "https://ai-gateway.vercel.sh/v1/chat/completions";

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(9000),
    body: JSON.stringify({
      model: "google/gemini-2.5-flash",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as {
    choices?: Array<{
      message?: {
        content?: string;
      };
    }>;
  };

  const content = data.choices?.[0]?.message?.content?.trim();
  return content || null;
}

/**
 * Analyzes a Turkish or English sentence in context:
 * 1) Grounds idioms, phrasal verbs, compounds & polysemous candidates via Tilmaç's lexicon.
 * 2) When GEMINI_API_KEY or AI_GATEWAY_API_KEY is available, produces structured contextual translation + sense disambiguation.
 * 3) Gracefully falls back to Tilmaç's zero-dependency domain-coherent lexicon analyzer without ever throwing.
 */
export async function analyzeSentenceInContext(
  input: string,
  tone: ContextTone = "natural"
): Promise<ContextAnalysisResult> {
  const safeTone = normalizeTone(tone);
  const trimmed = (input ?? "").trim().replace(/\s+/g, " ").slice(0, 500);

  if (!trimmed) {
    return {
      input: "",
      detectedLang: "tr",
      targetLang: "en",
      tone: safeTone,
      translation: "",
      domainTr: "Genel",
      registerNote: "Analiz için en az bir kelime veya cümle girin.",
      terms: [],
      engine: "tilmac-lexicon",
    };
  }

  const index = getSenseIndex();

  let localHits: SentenceTermHit[] = [];
  try {
    localHits = await collectGroundedHits(trimmed, index);
  } catch {
    localHits = [];
  }

  const detectedLang = detectInputLanguage(trimmed, localHits);
  const enrichedHits = enrichHitsWithSenses(localHits, index);
  const domain = inferDomains(trimmed, enrichedHits, safeTone, index);
  const localFallback = buildLocalContextResult(
    trimmed,
    safeTone,
    detectedLang,
    enrichedHits,
    domain
  );

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const gatewayKey = process.env.AI_GATEWAY_API_KEY?.trim();

  if (!geminiKey && !gatewayKey) {
    return localFallback;
  }

  const { systemPrompt, userPrompt } = buildAiPrompts(
    trimmed,
    safeTone,
    detectedLang,
    enrichedHits,
    domain.domainTr
  );

  if (geminiKey) {
    try {
      const rawJson = await requestGeminiAnalysis(
        geminiKey,
        systemPrompt,
        userPrompt
      );
      if (rawJson) {
        const parsed = parseAiResponsePayload(rawJson, localFallback, safeTone);
        if (parsed) return parsed;
      }
    } catch {
      // Fall through silently to AI Gateway or local lexicon engine
    }
  }

  if (gatewayKey) {
    try {
      const rawJson = await requestAiGatewayAnalysis(
        gatewayKey,
        systemPrompt,
        userPrompt
      );
      if (rawJson) {
        const parsed = parseAiResponsePayload(rawJson, localFallback, safeTone);
        if (parsed) return parsed;
      }
    } catch {
      // Fall through silently to local lexicon engine
    }
  }

  return localFallback;
}
