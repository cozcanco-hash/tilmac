/**
 * Turkish & English linguistic normalization, diacritic folding,
 * heuristic lemmatization (stemming), and fuzzy similarity utilities.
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

/**
 * Proper Turkish lowercase conversion handling İ -> i and I -> ı.
 */
export function toTurkishLower(input: string): string {
  return input
    .replace(/İ/g, "i")
    .replace(/I/g, "ı")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Folds Turkish and accented characters into canonical ASCII search keys.
 * Example: "Çağrışım İlişkisi" -> "cagrisim iliskisi"
 */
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

/**
 * URL-safe slug preserving readable Turkish words or clean URI encoding.
 */
export function toTermSlug(term: string): string {
  return encodeURIComponent(toTurkishLower(term));
}

export function fromTermSlug(slug: string): string {
  try {
    return decodeURIComponent(slug).replace(/\+/g, " ").trim();
  } catch {
    return slug.trim();
  }
}

const TR_SUFFIXES = [
  "larimizdan",
  "lerimizden",
  "larindan",
  "lerinden",
  "larimiz",
  "lerimiz",
  "larina",
  "lerine",
  "lariyla",
  "leriyle",
  "ebilecek",
  "abilecek",
  "iyordu",
  "uyordu",
  "acakti",
  "ecekti",
  "lardan",
  "lerden",
  "larda",
  "lerde",
  "larin",
  "lerin",
  "likla",
  "likle",
  "sinda",
  "sinde",
  "sina",
  "sine",
  "sindan",
  "sinden",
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
  "dan",
  "den",
  "tan",
  "ten",
  "lar",
  "ler",
  "nin",
  "nun",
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
  "di",
  "du",
  "ti",
  "tu",
  "ya",
  "ye",
  "yi",
  "yu",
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
];

/**
 * Generates candidate folded stems for agglutinative Turkish words and inflected English words.
 */
export function guessFoldedStems(rawQuery: string): string[] {
  const folded = foldTurkish(rawQuery);
  if (folded.length < 4 || folded.includes(" ")) return [];

  const candidates = new Set<string>();

  // Turkish suffix stripping + consonant softening reversal (b->p, c->c, d->t, g->k) + infinitive (-mak/-mek)
  for (const suffix of TR_SUFFIXES) {
    if (folded.endsWith(suffix) && folded.length - suffix.length >= 2) {
      const base = folded.slice(0, -suffix.length);
      candidates.add(base);

      if (base.endsWith("b")) candidates.add(base.slice(0, -1) + "p");
      if (base.endsWith("d")) candidates.add(base.slice(0, -1) + "t");
      if (base.endsWith("g")) candidates.add(base.slice(0, -1) + "k");
      if (base.endsWith("c")) candidates.add(base.slice(0, -1) + "c");

      // Verbal infinitive candidates
      candidates.add(base + "mak");
      candidates.add(base + "mek");
    }
  }

  // English inflection stripping (-ing, -ed, -ies, -es, -s)
  if (folded.endsWith("ies") && folded.length > 4) {
    candidates.add(folded.slice(0, -3) + "y");
  }
  if (folded.endsWith("ing") && folded.length > 5) {
    const base = folded.slice(0, -3);
    candidates.add(base);
    candidates.add(base + "e");
    if (base.length >= 3 && base.at(-1) === base.at(-2)) {
      candidates.add(base.slice(0, -1));
    }
  }
  if (folded.endsWith("ed") && folded.length > 4) {
    const base = folded.slice(0, -2);
    candidates.add(base);
    candidates.add(folded.slice(0, -1));
    if (base.length >= 3 && base.at(-1) === base.at(-2)) {
      candidates.add(base.slice(0, -1));
    }
  }
  if (folded.endsWith("es") && folded.length > 4) {
    candidates.add(folded.slice(0, -2));
  }
  if (folded.endsWith("s") && folded.length > 3) {
    candidates.add(folded.slice(0, -1));
  }

  candidates.delete(folded);
  return Array.from(candidates);
}

/**
 * Normalized Levenshtein similarity (0.0 to 1.0) for "Did you mean?" fuzzy matching.
 */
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
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= lenB; j++) prev[j] = curr[j];
  }

  const maxLen = Math.max(lenA, lenB);
  return 1 - prev[lenB] / maxLen;
}
