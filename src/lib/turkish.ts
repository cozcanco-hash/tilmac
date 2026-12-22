/**
 * Tilmaç v2 Linguistic Engine:
 * - Turkish locale case & ASCII diacritic folding
 * - Deep Turkish agglutinative suffix stripping (consonant softening reversal + -yor vowel narrowing + verbal negation)
 * - English irregular verb & multi-word phrasal verb lemmatization
 * - Fast bounded Levenshtein similarity
 */

const TR_FOLD_MAP: Record<string, string> = {
  İ: "i",
  I: "i",
  ı: "i",
  Ş: "s",
  ş: "s",
  Ğ: "g",
  ğ: "g",
  Ü: "u",
  ü: "u",
  Ö: "o",
  ö: "o",
  Ç: "c",
  ç: "c",
  Â: "a",
  â: "a",
  Î: "i",
  î: "i",
  Û: "u",
  û: "u",
};

const TR_FOLD_REGEX = /[İIıŞşĞğÜüÖöÇçÂâÎîÛû]/g;

export function toTurkishLower(input: string): string {
  return input
    .replace(/İ/g, "i")
    .replace(/I/g, "ı")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

export const MAX_TERM_LENGTH = 200;

export function validTerm(text: string): boolean {
  return text.length <= MAX_TERM_LENGTH && text.trim().length > 0 && !/\p{Cc}/u.test(text);
}

// Phone keyboards often insert curly apostrophes and non-breaking hyphens.
export function lookupText(input: string): string {
  return input.trim().normalize("NFC").replace(/[‘’ʼ]/g, "'").replace(/[‐‑]/g, "-");
}

export function foldTurkish(input: string): string {
  if (!input) return "";
  return input
    .replace(TR_FOLD_REGEX, (ch) => TR_FOLD_MAP[ch] ?? ch)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function spelling(term: string, lang: "tr" | "en"): string {
  const clean = term.trim().normalize("NFC").replace(/\s+/g, " ");
  return lang === "tr" ? toTurkishLower(clean) : clean.toLowerCase();
}

export function sameSpelling(a: string, b: string, lang: "tr" | "en"): boolean {
  const phrase = (s: string) => s.includes(" ") ? s.replace(/[?!.…]+$/, "") : s;
  return spelling(phrase(a), lang) === spelling(phrase(b), lang);
}

// Narrower than foldTurkish: aşık/âşık are alternatives, asık is unrelated.
export function isCircumflexVariant(a: string, b: string): boolean {
  const left = spelling(a, "tr");
  const right = spelling(b, "tr");
  return left !== right && left.replaceAll("â", "a") === right.replaceAll("â", "a");
}

// Prefer the actual spelling, then an undotted keyboard I (HAKIM), then
// a circumflex variant. Do not treat other diacritics as interchangeable.
export function spellingPriority(input: string, term: string, lang: "tr" | "en"): number {
  if (sameSpelling(input, term, lang)) return 3;
  if (lang !== "tr" || !/[aâ]/i.test(input)) return 0;
  if (input.includes("I")) {
    const latin = input.replaceAll("I", "i");
    if (sameSpelling(latin, term, "tr")) return 2;
    if (isCircumflexVariant(latin, term)) return 1;
  }
  if (!isCircumflexVariant(input, term)) return 0;
  // A partially marked word (hâla or halâ) is closer to hâlâ than to hala.
  return /â/i.test(input) && /â/i.test(term) ? 2 : 1;
}

export function termPath(term: string, lang?: "tr" | "en") {
  return `/cevir/${toTermSlug(term)}${lang ? `?lang=${lang}` : ""}`;
}

export function toTermSlug(term: string): string {
  // Preserve case for English I, acronyms and dotted/dotless Turkish letters.
  return encodeURIComponent(term.trim().normalize("NFC").replace(/\s+/g, " "));
}

export function fromTermSlug(slug: string): string {
  try {
    return decodeURIComponent(slug.replace(/\+/g, " ")).trim();
  } catch {
    return slug.trim();
  }
}

// Ordered longest-first so compound Turkish agglutinative chains strip cleanly
const TR_NOMINAL_AND_VERBAL_SUFFIXES = [
  "larimizdan",
  "lerimizden",
  "larimizda",
  "lerimizde",
  "larimizin",
  "lerimizin",
  "larindan",
  "lerinden",
  "larinda",
  "lerinde",
  "larini",
  "lerini",
  "lariyla",
  "leriyle",
  "ebileceklerdi",
  "abileceklerdi",
  "ebilecek",
  "abilecek",
  "miyordu",
  "muyordu",
  "mayacak",
  "meyecek",
  "larimiz",
  "lerimiz",
  "larina",
  "lerine",
  "lardan",
  "lerden",
  "sindan",
  "sinden",
  "dugumuz",
  "digimiz",
  "tugumuz",
  "tigimiz",
  "ecegim",
  "acagim",
  "ecegiz",
  "acagiz",
  "iyordu",
  "uyordu",
  "acakti",
  "ecekti",
  "muyor",
  "miyor",
  "madi",
  "medi",
  "larda",
  "lerde",
  "larin",
  "lerin",
  "sinda",
  "sinde",
  "sini",
  "sunu",
  "sina",
  "sine",
  "imiz",
  "umuz",
  "iyor",
  "uyor",
  "acak",
  "ecek",
  "meli",
  "mali",
  "lari",
  "leri",
  "ndan",
  "nden",
  "nin",
  "nun",
  "dan",
  "den",
  "tan",
  "ten",
  "lar",
  "ler",
  "lik",
  "luk",
  "siz",
  "suz",
  "dir",
  "dur",
  "tir",
  "tur",
  "mis",
  "mus",
  "yor",
  "di",
  "du",
  "ti",
  "tu",
  "ya",
  "ye",
  "yi",
  "yu",
  "si",
  "su",
  "ni",
  "nu",
  "na",
  "ne",
  "da",
  "de",
  "ta",
  "te",
  "im",
  "um",
  "in",
  "un",
  "i",
  "u",
  "a",
  "e",
];

const EN_IRREGULAR_VERBS: Record<string, string> = {
  went: "go",
  gone: "go",
  goes: "go",
  going: "go",
  ran: "run",
  running: "run",
  took: "take",
  taken: "take",
  taking: "take",
  broke: "break",
  broken: "break",
  breaking: "break",
  came: "come",
  coming: "come",
  made: "make",
  making: "make",
  held: "hold",
  holding: "hold",
  kept: "keep",
  keeping: "keep",
  brought: "bring",
  bought: "buy",
  paid: "pay",
  built: "build",
  sent: "send",
  spent: "spend",
  fell: "fall",
  fallen: "fall",
  rose: "rise",
  risen: "rise",
  drove: "drive",
  driven: "drive",
  wrote: "write",
  written: "write",
  chose: "choose",
  chosen: "choose",
  spoke: "speak",
  spoken: "speak",
  led: "lead",
  met: "meet",
  lost: "lose",
  won: "win",
  sold: "sell",
  told: "tell",
  found: "find",
  gave: "give",
  given: "give",
  knew: "know",
  known: "know",
  drew: "draw",
  drawn: "draw",
  grew: "grow",
  grown: "grow",
  threw: "throw",
  thrown: "throw",
  struck: "strike",
  bound: "bind",
  set: "set",
  setting: "set",
  put: "put",
  putting: "put",
  cut: "cut",
  cutting: "cut",
};

function expandSoftenedTurkishStems(base: string, out: Set<string>, isVerbalSuffix: boolean) {
  if (base.length < 2) return;
  out.add(base);

  const softenedVariants = [base];
  if (base.endsWith("b")) softenedVariants.push(base.slice(0, -1) + "p");
  if (base.endsWith("d")) softenedVariants.push(base.slice(0, -1) + "t");
  if (base.endsWith("g")) softenedVariants.push(base.slice(0, -1) + "k");
  if (base.endsWith("c")) softenedVariants.push(base.slice(0, -1) + "c");

  for (const variant of softenedVariants) {
    out.add(variant);
    out.add(variant + "mak");
    out.add(variant + "mek");

    // Vowel narrowing restoration before -yor (e.g., bekliyor -> bekl -> bekle+mek, başlıyor -> basl -> basla+mak)
    if (isVerbalSuffix) {
      out.add(variant + "amak");
      out.add(variant + "emek");
    }
  }
}

function stemSingleEnglishWord(word: string): string[] {
  const out = new Set<string>();
  const irreg = EN_IRREGULAR_VERBS[word];
  if (irreg) out.add(irreg);

  if (word.endsWith("ies") && word.length > 4) {
    out.add(word.slice(0, -3) + "y");
  }
  if (word.endsWith("ing") && word.length > 4) {
    const base = word.slice(0, -3);
    out.add(base);
    out.add(base + "e");
    if (base.length >= 3 && base.at(-1) === base.at(-2)) {
      out.add(base.slice(0, -1));
    }
  }
  if (word.endsWith("ed") && word.length > 3) {
    const base = word.slice(0, -2);
    out.add(base);
    out.add(word.slice(0, -1)); // e.g. executed -> execute
    if (base.length >= 3 && base.at(-1) === base.at(-2)) {
      out.add(base.slice(0, -1)); // e.g. dropped -> drop
    }
  }
  if (word.endsWith("es") && word.length > 3) {
    out.add(word.slice(0, -2));
    out.add(word.slice(0, -1));
  }
  if (word.endsWith("s") && word.length > 3) {
    out.add(word.slice(0, -1));
  }

  out.delete(word);
  return Array.from(out);
}

/**
 * Generates candidate folded lemmas for single words AND multi-word phrasal verbs.
 */
export function guessFoldedStems(rawQuery: string): string[] {
  const folded = foldTurkish(rawQuery);
  if (folded.length < 3) return [];

  const candidates = new Set<string>();

  // Multi-word phrasal verb lemmatization: "took off" -> "take off", "ran out of" -> "run out of", "breaking down" -> "break down"
  if (folded.includes(" ")) {
    const parts = folded.split(" ");
    if (parts.length >= 2 && parts.length <= 4) {
      const firstStems = stemSingleEnglishWord(parts[0]);
      const rest = parts.slice(1).join(" ");
      for (const s of firstStems) {
        candidates.add(`${s} ${rest}`);
      }
      // 3-word phrasal verb fallback: "get along with" -> "get along"
      if (
        parts.length === 3 &&
        (parts[2] === "with" || parts[2] === "to" || parts[2] === "of" || parts[2] === "for")
      ) {
        candidates.add(`${parts[0]} ${parts[1]}`);
        for (const s of firstStems) {
          candidates.add(`${s} ${parts[1]}`);
        }
      }
      // Also support Turkish compound verb inflections: "kur yapiyor" -> "kur yapmak"
      const last = parts[parts.length - 1];
      const prefix = parts.slice(0, -1).join(" ");
      const lastCandidates = new Set<string>();
      for (const suffix of TR_NOMINAL_AND_VERBAL_SUFFIXES) {
        if (last.endsWith(suffix) && last.length - suffix.length >= 2) {
          const base = last.slice(0, -suffix.length);
          const isVerbal =
            suffix.includes("yor") ||
            suffix.includes("ecek") ||
            suffix.includes("acak") ||
            suffix.includes("di") ||
            suffix.includes("du");
          expandSoftenedTurkishStems(base, lastCandidates, isVerbal);
        }
      }
      for (const lc of lastCandidates) {
        if (lc.endsWith("mak") || lc.endsWith("mek")) {
          candidates.add(`${prefix} ${lc}`);
        }
      }
    }
    candidates.delete(folded);
    return Array.from(candidates);
  }

  // Single-word English irregular & inflection stems
  for (const enStem of stemSingleEnglishWord(folded)) {
    candidates.add(enStem);
  }

  // Single-word Turkish morphological stripping
  for (const suffix of TR_NOMINAL_AND_VERBAL_SUFFIXES) {
    if (folded.endsWith(suffix) && folded.length - suffix.length >= 2) {
      const base = folded.slice(0, -suffix.length);
      const isVerbal =
        suffix.includes("yor") ||
        suffix.includes("ecek") ||
        suffix.includes("acak") ||
        suffix.includes("ebil") ||
        suffix.includes("abil") ||
        suffix === "madi" ||
        suffix === "medi";
      expandSoftenedTurkishStems(base, candidates, isVerbal);
    }
  }

  // Historic t/d shift in Turkish (dilmac -> tilmac)
  if (folded.startsWith("dilma")) {
    candidates.add("t" + folded.slice(1));
  }

  candidates.delete(folded);
  return Array.from(candidates);
}

export function stringSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const lenA = a.length;
  const lenB = b.length;
  if (lenA === 0 || lenB === 0) return 0;
  if (Math.abs(lenA - lenB) > 4) return 0;

  const prev = new Array<number>(lenB + 1);
  const curr = new Array<number>(lenB + 1);

  for (let j = 0; j <= lenB; j++) prev[j] = j;

  for (let i = 1; i <= lenA; i++) {
    curr[0] = i;
    for (let j = 1; j <= lenB; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= lenB; j++) prev[j] = curr[j];
  }

  return 1 - prev[lenB] / Math.max(lenA, lenB);
}
