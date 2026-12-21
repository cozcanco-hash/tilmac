#!/usr/bin/env python3
"""
Tilmaç Open-Source TR <-> EN Lexicon Compiler (v4)

Compiles and harmonizes 6 open-licensed lexical & corpus sources into a compact,
read-only SQLite database (data/tilmac-lexicon.sqlite + .sqlite.gz) engineered for
sub-millisecond queries on Vercel Fluid Compute (Node.js 26 built-in node:sqlite)
and optional bulk sync to Neon Serverless Postgres.

Sources (all 100% open-licensed):
  1. Tilmaç Curated v3 Corpus (Tier 1 — highest editorial priority)
  2. Kaikki.org English Wiktionary (CC BY-SA 4.0) — EN headwords + TR translations + IPA + domains + forms
  3. Kaikki.org Turkish Wiktionary (CC BY-SA 4.0) — TR headwords + EN glosses + domains + forms + examples
  4. Kaikki.org tr.wiktionary.org (CC BY-SA 4.0) — TR->EN explicit translations + EN->TR clean glosses
  5. FreeDict eng-tur & tur-eng TEI (GPL/GFDL) — classic EN<->TR dictionary entries
  6. Tatoeba TR<->EN bilingual sentences (CC BY 2.0) + FrequencyWords EN/TR 50k ranking (MIT/CC)
"""

import bz2
import gzip
import html
import json
import math
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import time
import unicodedata
from collections import defaultdict

WORD_HEAD_RE = re.compile(rb'"word"\s*:\s*"([^"]{2,45})"')


def stream_gzip_bytes(path: str):
    proc = subprocess.Popen(
        ["gzip", "-dc", path],
        stdout=subprocess.PIPE,
        bufsize=1024 * 1024,
    )
    assert proc.stdout is not None
    try:
        for line in proc.stdout:
            yield line
    finally:
        proc.stdout.close()
        proc.wait()


def stream_bz2_text(path: str):
    proc = subprocess.Popen(
        ["bzip2", "-dc", path],
        stdout=subprocess.PIPE,
        bufsize=1024 * 1024,
    )
    assert proc.stdout is not None
    try:
        for line in proc.stdout:
            yield line.decode("utf-8", errors="ignore")
    finally:
        proc.stdout.close()
        proc.wait()

SCRATCH = os.environ.get(
    "TILMAC_SCRATCH",
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5d25d93d-4b4f-4472-825e-5036ace5b49f/scratch/lexicon-raw",
)
OUT_DIR = "/home/antigravity/tilmac/data"
SQLITE_PATH = os.path.join(OUT_DIR, "tilmac-lexicon.sqlite")
SQLITE_GZ_PATH = os.path.join(OUT_DIR, "tilmac-lexicon.sqlite.gz")
CURATED_JSON = os.path.join(SCRATCH, "curated-v3.json")

# ---------------------------------------------------------------------------
# Turkish & English Folding (exact mirror of src/lib/turkish.ts)
# ---------------------------------------------------------------------------
TR_FOLD_TABLE = str.maketrans({
    "İ": "i", "I": "i", "ı": "i",
    "Ş": "s", "ş": "s",
    "Ğ": "g", "ğ": "g",
    "Ü": "u", "ü": "u",
    "Ö": "o", "ö": "o",
    "Ç": "c", "ç": "c",
    "Â": "a", "â": "a",
    "Î": "i", "î": "i",
    "Û": "u", "û": "u",
})

NON_ALNUM_RE = re.compile(r"[^\w\s'-]+", re.UNICODE)
WS_RE = re.compile(r"\s+")
PAREN_RE = re.compile(r"\s*\([^)]*\)\s*")
BRACKET_RE = re.compile(r"\s*\[[^\]]*\]\s*")
CAMEL_SMASH_RE = re.compile(r"[a-z][A-Z]")
DIGIT_HEAVY_RE = re.compile(r"\d{3,}")
BAD_CHAR_RE = re.compile(r"[<>{}|\\^~`@#$%*=+_\[\]]")
LATIN_TR_RE = re.compile(r"^[A-Za-zÇçĞğİıÖöŞşÜüÂâÎîÛûÉéÈèÊêÀàÁáÓóÚúÑñÄäÖöÜüß\s'.,/()\-!?]+$")

STOP_TOKENS = {
    "a", "an", "the", "of", "to", "in", "on", "at", "for", "and", "or", "by",
    "with", "from", "as", "is", "be", "it", "one", "ones", "someone", "something",
    "somebody", "sb", "sth", "bir", "ve", "veya", "ile", "icin", "gibi", "da", "de",
    "ki", "bu", "o", "en", "ne", "ya", "mi", "mu", "olarak", "birini", "birsey",
}

PHRASAL_PARTICLES = {
    "up", "down", "out", "in", "off", "on", "over", "through", "away", "back",
    "around", "round", "into", "onto", "across", "along", "by", "for", "with",
    "about", "after", "apart", "aside", "forth", "forward", "under", "together",
}

# Form-of / non-lexical glosses to skip
INFLECTION_GLOSS_RE = re.compile(
    r"^(?:plural|singular|simple past|past participle|present participle|"
    r"third-person|first-person|second-person|inflection|conjugation|"
    r"declension|alternative spelling|alternative form|archaic form|obsolete form|"
    r"misspelling|eye dialect|clipping|initialism|acronym|abbreviation|"
    r"comparative|superlative|diminutive|augmentative|passive|causative|"
    r"accusative|dative|locative|ablative|genitive|nominative|possessive|"
    r"definite|indefinite|imperative|optative|aorist|gerund|verbal noun|"
    r"female equivalent|masculine|feminine|neuter|dated form)\b",
    re.IGNORECASE,
)

TR_INFLECTION_GLOSS_RE = re.compile(
    r"(?:çoğul|tekil|çekimi|hâli|hali|kipi|zamanı|yazılışı|yazımı|"
    r"biçimi|türevi|kısaltması|eskimiş|bkz\.|bakınız|harfinin)",
    re.IGNORECASE,
)

# ---------------------------------------------------------------------------
# Category & POS Mapping (exact match to CATEGORIES 1..18 and POS_MAP 1..8)
# ---------------------------------------------------------------------------
CAT_SLUG_TO_ID = {
    "common": 1, "general": 2, "idiom": 3, "phrasal": 4, "daily": 5,
    "trade": 6, "law": 7, "comp": 8, "eng": 9, "med": 10,
    "maritime": 11, "logistics": 12, "aviation": 13, "academic": 14,
    "politics": 15, "media": 16, "military": 17, "slang": 18,
}

TOPIC_MAP = {
    # Law
    "law": "law", "legal": "law", "jurisprudence": "law", "crime": "law",
    "criminal law": "law", "contract law": "law", "hukuk": "law", "yargı": "law",
    "ceza hukuku": "law", "ticaret hukuku": "law",
    # Trade / Finance / Economics
    "business": "trade", "finance": "trade", "economics": "trade", "commerce": "trade",
    "accounting": "trade", "banking": "trade", "marketing": "trade", "insurance": "trade",
    "taxation": "trade", "stock market": "trade", "cryptocurrency": "trade",
    "ekonomi": "trade", "ticaret": "trade", "finans": "trade", "bankacılık": "trade",
    "muhasebe": "trade", "işletme": "trade", "borsa": "trade", "sigortacılık": "trade",
    # Computing / IT
    "computing": "comp", "computer": "comp", "software": "comp", "internet": "comp",
    "programming": "comp", "databases": "comp", "cybersecurity": "comp", "networking": "comp",
    "telecommunications": "comp", "information technology": "comp", "web": "comp",
    "bilişim": "comp", "bilgisayar": "comp", "yazılım": "comp", "internet": "comp",
    "programlama": "comp", "ağ": "comp",
    # Engineering / Technical / Science-applied
    "engineering": "eng", "mechanics": "eng", "electricity": "eng", "electronics": "eng",
    "architecture": "eng", "construction": "eng", "automotive": "eng", "metallurgy": "eng",
    "manufacturing": "eng", "machinery": "eng", "rail transport": "eng", "mining": "eng",
    "energy": "eng", "optics": "eng", "acoustics": "eng", "robotics": "eng",
    "mühendislik": "eng", "elektrik": "eng", "elektronik": "eng", "mekanik": "eng",
    "mimarlık": "eng", "inşaat": "eng", "otomotiv": "eng", "teknik": "eng", "sanayi": "eng",
    # Medicine / Health / Biology-clinical
    "medicine": "med", "medical": "med", "anatomy": "med", "pathology": "med",
    "pharmacology": "med", "surgery": "med", "psychiatry": "med", "dentistry": "med",
    "immunology": "med", "cardiology": "med", "neurology": "med", "physiology": "med",
    "veterinary medicine": "med", "biochemistry": "med", "genetics": "med", "health": "med",
    "tıp": "med", "anatomi": "med", "sağlık": "med", "eczacılık": "med",
    "cerrahi": "med", "psikiyatri": "med", "hastalık": "med", "biyoloji": "med",
    # Maritime
    "nautical": "maritime", "maritime": "maritime", "sailing": "maritime", "shipping": "maritime",
    "navigation": "maritime", "fishing": "maritime", "denizcilik": "maritime", "gemicilik": "maritime",
    # Logistics / Customs / Transport
    "logistics": "logistics", "transport": "logistics", "customs": "logistics", "freight": "logistics",
    "postal": "logistics", "lojistik": "logistics", "gümrük": "logistics", "taşımacılık": "logistics",
    "ulaşım": "logistics",
    # Aviation / Space
    "aviation": "aviation", "aerospace": "aviation", "aeronautics": "aviation",
    "astronautics": "aviation", "havacılık": "aviation", "uzay": "aviation",
    # Academic / Sciences / Humanities
    "mathematics": "academic", "physics": "academic", "chemistry": "academic", "astronomy": "academic",
    "linguistics": "academic", "grammar": "academic", "philosophy": "academic", "psychology": "academic",
    "sociology": "academic", "history": "academic", "archaeology": "academic", "geography": "academic",
    "geology": "academic", "botany": "academic", "zoology": "academic", "ecology": "academic",
    "logic": "academic", "statistics": "academic", "literature": "academic", "education": "academic",
    "rhetoric": "academic", "theology": "academic", "mythology": "academic", "anthropology": "academic",
    "matematik": "academic", "fizik": "academic", "kimya": "academic", "astronomi": "academic",
    "dil bilimi": "academic", "dilbilim": "academic", "dil bilgisi": "academic", "felsefe": "academic",
    "psikoloji": "academic", "sosyoloji": "academic", "tarih": "academic", "coğrafya": "academic",
    "jeoloji": "academic", "botanik": "academic", "zooloji": "academic", "edebiyat": "academic",
    "eğitim": "academic", "mantık": "academic", "istatistik": "academic", "bilim": "academic",
    # Politics / Diplomacy
    "politics": "politics", "government": "politics", "diplomacy": "politics", "international relations": "politics",
    "elections": "politics", "administration": "politics", "siyaset": "politics", "politika": "politics",
    "diplomasi": "politics", "yönetim": "politics", "devlet": "politics",
    # Media / Arts / Sports / Communication
    "media": "media", "journalism": "media", "film": "media", "television": "media", "music": "media",
    "art": "media", "photography": "media", "publishing": "media", "printing": "media",
    "typography": "media", "theater": "media", "theatre": "media", "cinema": "media", "radio": "media",
    "video games": "media", "broadcasting": "media", "advertising": "media",
    "medya": "media", "sinema": "media", "müzik": "media", "sanat": "media", "tiyatro": "media",
    "gazetecilik": "media", "basın": "media", "fotoğrafçılık": "media", "televizyon": "media",
    # Military
    "military": "military", "war": "military", "weapons": "military", "firearms": "military",
    "army": "military", "navy": "military", "espionage": "military",
    "askerlik": "military", "askeri": "military", "savaş": "military", "silah": "military",
    # Idioms / Proverbs / Daily / Slang
    "idiomatic": "idiom", "idiom": "idiom", "proverb": "idiom", "figurative": "idiom",
    "deyim": "idiom", "atasözü": "idiom", "mecaz": "idiom",
    "colloquial": "daily", "informal": "daily", "conversational": "daily",
    "konuşma dili": "daily", "günlük": "daily", "teklifsiz": "daily",
    "slang": "slang", "vulgar": "slang", "derogatory": "slang", "pejorative": "slang",
    "argo": "slang", "kaba": "slang", "küfür": "slang",
}

POS_STR_MAP = {
    "noun": 1, "name": 1, "propn": 1, "pron": 1, "num": 1, "isim": 1, "ad": 1, "özel ad": 1,
    "verb": 2, "eylem": 2, "fiil": 2,
    "adj": 3, "adjective": 3, "det": 3, "sıfat": 3, "ön ad": 3,
    "adv": 4, "adverb": 4, "zarf": 4, "belirteç": 4,
    "phrase": 7, "prep_phrase": 7, "prep": 7, "conj": 7, "particle": 7, "postp": 7,
    "proverb": 6, "idiom": 6, "deyim": 6, "atasözü": 6,
    "intj": 8, "interj": 8, "ünlem": 8,
}


def fold_tr(text: str) -> str:
    if not text:
        return ""
    s = text.translate(TR_FOLD_TABLE)
    s = unicodedata.normalize("NFD", s)
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = s.lower()
    s = NON_ALNUM_RE.sub(" ", s)
    return WS_RE.sub(" ", s).strip()


def clean_text(text: str) -> str:
    if not text:
        return ""
    s = html.unescape(text)
    s = BRACKET_RE.sub(" ", s)
    s = WS_RE.sub(" ", s).strip()
    s = s.strip(" ;,.:-\u2014\u2013\"'«»")
    return s


def strip_parens(text: str) -> str:
    s = PAREN_RE.sub(" ", text)
    return WS_RE.sub(" ", s).strip()


def is_valid_term(text: str, max_len: int = 68, max_words: int = 7) -> bool:
    if not text or (len(text) < 2 and text not in {"I", "a", "o"}) or len(text) > max_len:
        return False
    if BAD_CHAR_RE.search(text) or DIGIT_HEAVY_RE.search(text):
        return False
    if CAMEL_SMASH_RE.search(text):
        return False
    if not LATIN_TR_RE.match(text):
        return False
    words = text.split()
    if len(words) > max_words:
        return False
    # Reject trailing punctuation sentences
    if text.endswith((".", "?", "!")) and len(words) > 4:
        return False
    if any(w.startswith("http") or "www." in w for w in words):
        return False
    return True


def infer_category(topics, tags, pos_code: int, en_text: str, sense_hint: str = "") -> int:
    # Check topics + tags first
    for bag in (topics or (), tags or ()):
        for raw in bag:
            key = str(raw).strip().lower()
            if key in TOPIC_MAP:
                return CAT_SLUG_TO_ID[TOPIC_MAP[key]]
    if sense_hint:
        low = sense_hint.lower()
        for kw, slug in (
            ("law", "law"), ("legal", "law"), ("court", "law"), ("hukuk", "law"),
            ("medic", "med"), ("anatom", "med"), ("disease", "med"), ("tıp", "med"),
            ("comput", "comp"), ("software", "comp"), ("program", "comp"), ("bilişim", "comp"),
            ("financ", "trade"), ("econom", "trade"), ("bank", "trade"), ("ticaret", "trade"),
            ("nautic", "maritime"), ("ship", "maritime"), ("deniz", "maritime"),
            ("aviat", "aviation"), ("aircraft", "aviation"), ("havac", "aviation"),
            ("militar", "military"), ("weapon", "military"), ("asker", "military"),
            ("politic", "politics"), ("govern", "politics"), ("siyaset", "politics"),
            ("slang", "slang"), ("argo", "slang"),
            ("idiom", "idiom"), ("figurative", "idiom"), ("deyim", "idiom"), ("mecaz", "idiom"),
        ):
            if kw in low:
                return CAT_SLUG_TO_ID[slug]
    if pos_code == 6:
        return CAT_SLUG_TO_ID["idiom"]
    # English phrasal verb heuristic
    en_parts = en_text.lower().split()
    if pos_code in (2, 5) and 2 <= len(en_parts) <= 3 and en_parts[-1] in PHRASAL_PARTICLES:
        return CAT_SLUG_TO_ID["phrasal"]
    return CAT_SLUG_TO_ID["general"]


def load_freq_map(path: str) -> dict[str, int]:
    """Maps folded word -> 1..990 popularity score based on log-frequency rank."""
    freq = {}
    if not os.path.exists(path):
        return freq
    with open(path, "r", encoding="utf-8", errors="ignore") as f:
        for idx, line in enumerate(f):
            parts = line.strip().split()
            if not parts:
                continue
            w = fold_tr(parts[0])
            if not w or w in freq:
                continue
            # Smooth log rank curve: rank 1 -> 990, rank 1000 -> 830, rank 10000 -> 670, rank 50000 -> 510
            score = max(450, min(990, int(990 - 45 * math.log10(idx + 1.5) * 2.2)))
            freq[w] = score
    return freq


def compute_popularity(en_fold: str, tr_fold: str, freq_en: dict, freq_tr: dict, tier: int, cat_id: int) -> int:
    fe = freq_en.get(en_fold, 0)
    ft = freq_tr.get(tr_fold, 0)
    if fe == 0 and " " in en_fold:
        toks = [freq_en.get(t, 0) for t in en_fold.split() if t not in STOP_TOKENS]
        if toks:
            fe = int(sum(toks) / len(toks) * 0.88)
    if ft == 0 and " " in tr_fold:
        toks = [freq_tr.get(t, 0) for t in tr_fold.split() if t not in STOP_TOKENS]
        if toks:
            ft = int(sum(toks) / len(toks) * 0.88)
    base = max(fe, ft)
    if base == 0:
        base = 420 if tier == 2 else (360 if tier == 3 else 300)
    if tier == 1:
        base = max(base, 880)
    elif tier == 2:
        base = min(985, base + 25)
    elif tier == 4:
        base = max(240, base - 35)
    if cat_id in (3, 4):
        base = min(980, base + 20)
    return max(100, min(995, base))


def split_gloss_equivalents(gloss: str, lang: str) -> list[str]:
    """
    Extracts concise lexical translations from a dictionary gloss string.
    Skips long encyclopedic definitions.
    """
    if not gloss:
        return []
    g = clean_text(gloss)
    if not g:
        return []
    if lang == "en" and INFLECTION_GLOSS_RE.match(g):
        return []
    if lang == "tr" and TR_INFLECTION_GLOSS_RE.search(g):
        return []

    # Remove leading parenthetical domain tag like "(law) eviction" or "(hukuk) tahliye"
    g_no_lead = re.sub(r"^\([^)]{1,30}\)\s*", "", g).strip()
    if len(g_no_lead) > 95:
        return []

    # Split on ; or , when items look like short synonym lists
    parts = [p.strip() for p in re.split(r"[;]", g_no_lead)]
    results = []
    for part in parts[:3]:
        # Further split comma-separated short equivalents only if all pieces are concise
        subparts = [sp.strip() for sp in part.split(",")]
        if 1 < len(subparts) <= 4 and all(len(sp) <= 36 for sp in subparts):
            candidates = subparts
        else:
            candidates = [part]
        for cand in candidates:
            c = clean_text(cand)
            if lang == "en" and c.lower().startswith("to ") and len(c.split()) <= 4:
                c = c[3:].strip()
            c_base = strip_parens(c)
            if is_valid_term(c_base, max_len=56, max_words=6):
                results.append(c if len(c) <= 68 else c_base)
    return results[:4]


def main():
    t_start = time.time()
    os.makedirs(OUT_DIR, exist_ok=True)

    print("1. Loading frequency lists & Tilmaç Curated v3 corpus...")
    freq_en = load_freq_map(os.path.join(SCRATCH, "freq-en-50k.txt"))
    freq_tr = load_freq_map(os.path.join(SCRATCH, "freq-tr-50k.txt"))
    print(f"   Loaded {len(freq_en):,} EN freq ranks, {len(freq_tr):,} TR freq ranks.")

    with open(CURATED_JSON, "r", encoding="utf-8") as f:
        curated = json.load(f)

    # Master deduplicated store:
    # key = (en_fold, tr_fold) -> dict
    pairs: dict[tuple[str, str], dict] = {}
    ipa_by_en_fold: dict[str, str] = {}
    inflections: dict[tuple[str, str], tuple[str, str, str]] = {}  # (lang, inf_fold) -> (lemma_fold, lemma_term, note)

    def add_pair(
        en: str, tr: str, en_pos: int, tr_pos: int, cat_id: int,
        tier: int, en_ipa: str | None = None, rank: int = 50,
        popularity: int | None = None, ex_en: str | None = None, ex_tr: str | None = None
    ):
        en_c = clean_text(en)
        tr_c = clean_text(tr)
        tr_clean = strip_parens(tr_c)
        if not tr_clean:
            tr_clean = tr_c
        if not is_valid_term(en_c, max_len=75, max_words=8) or not is_valid_term(tr_clean, max_len=75, max_words=8):
            return
        en_f = fold_tr(en_c)
        tr_f = fold_tr(tr_clean)
        if not en_f or not tr_f or (len(en_f) < 2 and en_c not in {"I", "a"}) or (len(tr_f) < 2 and tr_c != "o"):
            return
        # Skip trivial identical proper-noun copies unless curated
        if tier >= 3 and en_f == tr_f and len(en_f) > 3 and en_c[0].isupper():
            return

        if en_ipa and en_f not in ipa_by_en_fold:
            ipa_clean = en_ipa.strip()
            if 2 <= len(ipa_clean) <= 80:
                ipa_by_en_fold[en_f] = ipa_clean

        pop = popularity if popularity is not None else compute_popularity(en_f, tr_f, freq_en, freq_tr, tier, cat_id)
        # Promote high-frequency general senses to Yaygın Kullanım (cat 1)
        if cat_id == 2 and pop >= 860 and tier <= 3:
            cat_id = 1

        # Fix phrasal verb pos code
        if cat_id == 4 and en_pos == 2:
            en_pos = 5

        key = (en_c.lower(), tr_clean.replace("I", "ı").replace("İ", "i").lower())
        existing = pairs.get(key)
        if existing is None:
            pairs[key] = {
                "en": en_c,
                "en_fold": en_f,
                "en_pos": en_pos,
                "en_ipa": en_ipa,
                "tr": tr_c[:120],
                "tr_clean": tr_clean[:100],
                "tr_fold": tr_f,
                "tr_pos": tr_pos,
                "cat_id": cat_id,
                "rank": rank,
                "pop": pop,
                "tier": tier,
                "ex_en": ex_en,
                "ex_tr": ex_tr,
            }
        else:
            # Keep higher-priority tier, but enrich missing IPA, domain category, or example!
            if tier < existing["tier"]:
                existing["en"] = en_c
                existing["tr"] = tr_c[:120]
                existing["tr_clean"] = tr_clean[:100]
                existing["en_pos"] = en_pos
                existing["tr_pos"] = tr_pos
                existing["tier"] = tier
                existing["rank"] = min(existing["rank"], rank)
            if not existing["en_ipa"] and en_ipa:
                existing["en_ipa"] = en_ipa
            if existing["cat_id"] == 2 and cat_id != 2:
                existing["cat_id"] = cat_id
            if pop > existing["pop"]:
                existing["pop"] = pop
            if not existing["ex_en"] and ex_en and ex_tr:
                existing["ex_en"] = ex_en
                existing["ex_tr"] = ex_tr

    # --- SOURCE 1: Tilmaç Curated v3 Corpus (Tier 1) ---
    for idx, p in enumerate(curated["pairs"]):
        cat_id = CAT_SLUG_TO_ID.get(p["cat"], 2)
        add_pair(
            en=p["en"], tr=p["tr"], en_pos=p["enPos"], tr_pos=p["trPos"],
            cat_id=cat_id, tier=1, en_ipa=p.get("enIpa"),
            rank=p.get("rank", idx + 1), popularity=p.get("popularity", 900),
            ex_en=p.get("exEn"), ex_tr=p.get("exTr"),
        )
    for inf in curated["inflections"]:
        inf_f = fold_tr(inf["form"])
        lem_f = fold_tr(inf["lemma"])
        if inf_f and lem_f and inf_f != lem_f:
            inflections[(inf["lang"], inf_f)] = (lem_f, inf["lemma"], inf["note"])
    print(f"   [Tier 1] Curated v3 loaded: {len(pairs):,} pairs, {len(inflections):,} inflections.")

    # --- SOURCE 2: Kaikki English Wiktionary (Tier 2) ---
    t2 = time.time()
    k_en_added = 0
    en_forms_raw = []
    freq_en_bytes = {w.encode("ascii", errors="ignore") for w in freq_en if w.isascii()}
    for raw_line in stream_gzip_bytes(os.path.join(SCRATCH, "kaikki-en.jsonl.gz")):
        has_tr_trans = (b'"code": "tr"' in raw_line) or (b'"code":"tr"' in raw_line) or (b'"lang_code": "tr"' in raw_line)
        if not has_tr_trans:
            # Only parse non-TR lines if they are in the top 50k English frequency words (for IPA & irregular forms)
            m = WORD_HEAD_RE.search(raw_line[:300])
            if not m or m.group(1).lower() not in freq_en_bytes:
                continue
        try:
            d = json.loads(raw_line)
        except Exception:
            continue
        word = d.get("word")
        if not word or not isinstance(word, str):
            continue
        word_c = clean_text(word)
        if not is_valid_term(word_c, max_len=72, max_words=7):
            continue
        word_f = fold_tr(word_c)
        pos_raw = str(d.get("pos", "noun")).lower()
        pos_code = POS_STR_MAP.get(pos_raw, 1)

        # Grab IPA
        ipa = None
        for snd in d.get("sounds", ()):
            if isinstance(snd, dict) and snd.get("ipa"):
                ipa = snd["ipa"]
                break
        if ipa and word_f not in ipa_by_en_fold and len(ipa) <= 80:
            ipa_by_en_fold[word_f] = ipa

        # Collect sense-level topics + examples
        senses = d.get("senses") or []
        entry_topics = []
        entry_tags = []
        for s in senses:
            entry_topics.extend(s.get("topics") or ())
            entry_tags.extend(s.get("tags") or ())

        # Extract top-level AND sense-level Turkish translations
        tr_items = []
        if has_tr_trans:
            for t in d.get("translations") or ():
                if isinstance(t, dict) and (t.get("code") == "tr" or t.get("lang_code") == "tr") and t.get("word"):
                    tr_items.append((t, entry_topics, entry_tags))
            for s in senses:
                s_topics = (s.get("topics") or []) + entry_topics
                s_tags = (s.get("tags") or []) + entry_tags
                for t in s.get("translations") or ():
                    if isinstance(t, dict) and (t.get("code") == "tr" or t.get("lang_code") == "tr") and t.get("word"):
                        tr_items.append((t, s_topics, s_tags))

        if tr_items:
            for rank_i, (t, topics, tags) in enumerate(tr_items[:20], start=1):
                tr_word = t.get("word", "")
                sense_hint = t.get("sense") or ""
                cat_id = infer_category(topics, tags, pos_code, word_c, sense_hint)
                tr_pos = 2 if pos_code in (2, 5) else pos_code
                before = len(pairs)
                add_pair(
                    en=word_c, tr=tr_word, en_pos=pos_code, tr_pos=tr_pos,
                    cat_id=cat_id, tier=2, en_ipa=ipa, rank=rank_i,
                )
                if len(pairs) > before:
                    k_en_added += 1

        # Capture English irregular/inflected forms for words in frequency list or with Turkish translations
        if (tr_items or word_f in freq_en) and " " not in word_f:
            for frm in (d.get("forms") or ())[:10]:
                if not isinstance(frm, dict):
                    continue
                fw = frm.get("form")
                ftags = frm.get("tags") or []
                if not fw or " " in fw or any(x in ftags for x in ("canonical", "table-tags", "inflection-template", "romanization")):
                    continue
                fw_f = fold_tr(fw)
                if fw_f and fw_f != word_f and len(fw_f) >= 2 and is_valid_term(fw, 40, 1):
                    if not fw_f.startswith(word_f) or word_f in freq_en:
                        note = ", ".join(ftags[:2]) if ftags else "inflected form"
                        en_forms_raw.append((fw_f, word_f, word_c, note[:60]))

    print(f"   [Tier 2] Kaikki EN processed in {time.time()-t2:.1f}s -> +{k_en_added:,} pairs (total {len(pairs):,}), {len(en_forms_raw):,} EN form candidates.", flush=True)

    # --- SOURCE 3: Kaikki Turkish Wiktionary (Tier 3) ---
    t3 = time.time()
    k_tr_added = 0
    tr_forms_raw = []
    with gzip.open(os.path.join(SCRATCH, "kaikki-tr.jsonl.gz"), "rt", encoding="utf-8") as f:
        for line in f:
            try:
                d = json.loads(line)
            except Exception:
                continue
            word = d.get("word")
            if not word or not isinstance(word, str):
                continue
            word_c = clean_text(word)
            if not is_valid_term(word_c, max_len=72, max_words=7):
                continue
            word_f = fold_tr(word_c)
            pos_raw = str(d.get("pos", "noun")).lower()
            pos_code = POS_STR_MAP.get(pos_raw, 1)

            senses = d.get("senses") or []
            added_for_word = False
            for s_idx, s in enumerate(senses[:8], start=1):
                s_topics = s.get("topics") or []
                s_tags = s.get("tags") or []
                # Skip form-of senses
                if s.get("form_of") or "form-of" in s_tags:
                    continue
                # Extract bilingual example if present
                ex_en, ex_tr = None, None
                for ex in s.get("examples") or ():
                    if isinstance(ex, dict) and ex.get("text") and ex.get("english"):
                        et = clean_text(ex["text"])
                        ee = clean_text(ex["english"])
                        if 12 <= len(et) <= 135 and 12 <= len(ee) <= 135:
                            ex_tr, ex_en = et, ee
                            break

                for gloss in (s.get("glosses") or ())[:2]:
                    eqs = split_gloss_equivalents(gloss, "en")
                    for eq in eqs:
                        cat_id = infer_category(s_topics, s_tags, pos_code, eq, gloss)
                        before = len(pairs)
                        add_pair(
                            en=eq, tr=word_c, en_pos=pos_code, tr_pos=pos_code,
                            cat_id=cat_id, tier=3, en_ipa=ipa_by_en_fold.get(fold_tr(eq)),
                            rank=s_idx, ex_en=ex_en, ex_tr=ex_tr,
                        )
                        if len(pairs) > before:
                            k_tr_added += 1
                            added_for_word = True

            # Capture irregular/stem-changing Turkish forms (vowel drop, consonant softening, aorist)
            if added_for_word and " " not in word_f and (word_f in freq_tr or len(word_f) <= 10):
                seen_fw = set()
                for frm in (d.get("forms") or ())[:30]:
                    if not isinstance(frm, dict):
                        continue
                    fw = frm.get("form")
                    ftags = frm.get("tags") or []
                    if not fw or " " in fw or any(x in ftags for x in ("canonical", "table-tags", "inflection-template", "class")):
                        continue
                    fw_f = fold_tr(fw)
                    if not fw_f or fw_f == word_f or fw_f in seen_fw or len(fw_f) < 3 or not is_valid_term(fw, 40, 1):
                        continue
                    # Only store forms that undergo stem mutation (cannot be trivially prefix-matched) OR top-15k core words!
                    stem_mutated = not fw_f.startswith(word_f)
                    if stem_mutated and len(seen_fw) < 6:
                        seen_fw.add(fw_f)
                        note = ", ".join(ftags[:2]) if ftags else "çekimli biçim"
                        tr_forms_raw.append((fw_f, word_f, word_c, note[:60]))

    print(f"   [Tier 3a] Kaikki TR processed in {time.time()-t3:.1f}s -> +{k_tr_added:,} pairs (total {len(pairs):,}), {len(tr_forms_raw):,} mutated TR forms.")

    # --- SOURCE 4: Turkish Wiktionary (trwiktionary.jsonl.gz — Tier 3) ---
    t4 = time.time()
    trw_added = 0
    with gzip.open(os.path.join(SCRATCH, "trwiktionary.jsonl.gz"), "rt", encoding="utf-8") as f:
        for line in f:
            try:
                d = json.loads(line)
            except Exception:
                continue
            lc = d.get("lang_code")
            word = d.get("word")
            if not word or lc not in ("tr", "en"):
                continue
            word_c = clean_text(word)
            if not is_valid_term(word_c, max_len=72, max_words=7):
                continue
            pos_raw = str(d.get("pos", "noun")).lower()
            pos_code = POS_STR_MAP.get(pos_raw, 1)
            senses = d.get("senses") or []

            if lc == "tr":
                # Explicit TR -> EN translations on Turkish Wiktionary!
                en_trans = []
                for t in d.get("translations") or ():
                    if isinstance(t, dict) and (t.get("lang_code") == "en" or t.get("code") == "en") and t.get("word"):
                        en_trans.append(t)
                for s in senses:
                    for t in s.get("translations") or ():
                        if isinstance(t, dict) and (t.get("lang_code") == "en" or t.get("code") == "en") and t.get("word"):
                            en_trans.append(t)
                entry_topics = [tp for s in senses for tp in (s.get("topics") or ())]
                entry_tags = [tg for s in senses for tg in (s.get("tags") or ())]
                for rank_i, t in enumerate(en_trans[:16], start=1):
                    en_w = t.get("word", "")
                    sense_h = t.get("sense") or ""
                    cat_id = infer_category(entry_topics, entry_tags, pos_code, en_w, sense_h)
                    before = len(pairs)
                    add_pair(
                        en=en_w, tr=word_c, en_pos=pos_code, tr_pos=pos_code,
                        cat_id=cat_id, tier=3, en_ipa=ipa_by_en_fold.get(fold_tr(en_w)), rank=rank_i,
                    )
                    if len(pairs) > before:
                        trw_added += 1
            elif lc == "en":
                # Clean Turkish glosses for English headwords on Turkish Wiktionary!
                en_f = fold_tr(word_c)
                for s_idx, s in enumerate(senses[:5], start=1):
                    s_topics = s.get("topics") or []
                    s_tags = s.get("tags") or []
                    if s.get("form_of") or "form-of" in s_tags:
                        continue
                    for gloss in (s.get("glosses") or ())[:2]:
                        eqs = split_gloss_equivalents(gloss, "tr")
                        for eq in eqs:
                            cat_id = infer_category(s_topics, s_tags, pos_code, word_c, gloss)
                            before = len(pairs)
                            add_pair(
                                en=word_c, tr=eq, en_pos=pos_code, tr_pos=pos_code,
                                cat_id=cat_id, tier=3, en_ipa=ipa_by_en_fold.get(en_f), rank=s_idx,
                            )
                            if len(pairs) > before:
                                trw_added += 1

    print(f"   [Tier 3b] trwiktionary processed in {time.time()-t4:.1f}s -> +{trw_added:,} pairs (total {len(pairs):,}).")

    # --- SOURCE 5: FreeDict EN-TR & TR-EN (Tier 4) ---
    t5 = time.time()
    fd_added = 0

    def parse_freedict(path: str, direction: str):
        nonlocal fd_added
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            content = f.read()
        for entry_m in re.finditer(r"<entry>(.*?)</entry>", content, re.S):
            block = entry_m.group(1)
            orth_m = re.search(r"<orth>(.*?)</orth>", block, re.S)
            if not orth_m:
                continue
            head = clean_text(re.sub(r"<[^>]+>", "", orth_m.group(1)))
            if not is_valid_term(head, max_len=65, max_words=6):
                continue
            pos_m = re.search(r"<pos>(.*?)</pos>", block, re.S)
            pos_code = POS_STR_MAP.get(pos_m.group(1).strip().lower(), 1) if pos_m else 1
            quotes = re.findall(r"<quote>(.*?)</quote>", block, re.S)
            for q_idx, raw_q in enumerate(quotes[:12], start=1):
                q_txt = clean_text(re.sub(r"<[^>]+>", "", raw_q))
                if not is_valid_term(q_txt, max_len=60, max_words=6):
                    continue
                if direction == "en-tr":
                    if TR_INFLECTION_GLOSS_RE.search(q_txt):
                        continue
                    en_w, tr_w = head, q_txt
                else:
                    if INFLECTION_GLOSS_RE.match(q_txt):
                        continue
                    en_w, tr_w = q_txt, head
                cat_id = infer_category(None, None, pos_code, en_w)
                before = len(pairs)
                add_pair(
                    en=en_w, tr=tr_w, en_pos=pos_code, tr_pos=pos_code,
                    cat_id=cat_id, tier=4, en_ipa=ipa_by_en_fold.get(fold_tr(en_w)), rank=q_idx,
                )
                if len(pairs) > before:
                    fd_added += 1

    parse_freedict(os.path.join(SCRATCH, "freedict-eng-tur.tei"), "en-tr")
    parse_freedict(os.path.join(SCRATCH, "freedict-tur-eng.tei"), "tr-en")
    print(f"   [Tier 4] FreeDict processed in {time.time()-t5:.1f}s -> +{fd_added:,} pairs (total {len(pairs):,}).")

    # Backfill missing IPA across all pairs
    for p in pairs.values():
        if not p["en_ipa"]:
            p["en_ipa"] = ipa_by_en_fold.get(p["en_fold"])

    # Prune excessive per-headword noise (keep top 36 translations per EN headword & per TR headword)
    by_en = defaultdict(list)
    for k, p in pairs.items():
        by_en[p["en_fold"]].append((k, p))
    kept_keys = set()
    for items in by_en.values():
        items.sort(key=lambda x: (x[1]["tier"], x[1]["rank"], -x[1]["pop"]))
        for k, _ in items[:36]:
            kept_keys.add(k)
    by_tr = defaultdict(list)
    for k in kept_keys:
        p = pairs[k]
        by_tr[p["tr_fold"]].append((k, p))
    final_keys = set()
    for items in by_tr.values():
        items.sort(key=lambda x: (x[1]["tier"], x[1]["rank"], -x[1]["pop"]))
        for k, _ in items[:36]:
            final_keys.add(k)

    # Always guarantee 100% of Tier 1 curated pairs are retained
    for k, p in pairs.items():
        if p["tier"] == 1:
            final_keys.add(k)

    final_pairs = [pairs[k] for k in final_keys]
    final_pairs.sort(key=lambda p: (p["tier"], -p["pop"], p["en_fold"]))
    print(f"   Post-pruning clean unique pairs: {len(final_pairs):,} ({len(final_pairs)*2:,} directional senses).")

    # --- SOURCE 6: Tatoeba Verified Bilingual Examples ---
    t6 = time.time()
    print("2. Matching Tatoeba verified TR <-> EN example sentences...")
    # Collect headwords that need an example (prioritize top-popularity single/short headwords)
    need_ex_en = defaultdict(list)
    need_ex_tr = defaultdict(list)
    for idx, p in enumerate(final_pairs):
        if p["ex_en"] or p["pop"] < 550:
            continue
        if len(need_ex_en[p["en_fold"]]) < 2:
            need_ex_en[p["en_fold"]].append(idx)
        if len(need_ex_tr[p["tr_fold"]]) < 2:
            need_ex_tr[p["tr_fold"]].append(idx)

    tur_sents: dict[int, str] = {}
    for line in stream_bz2_text(os.path.join(SCRATCH, "tatoeba-tur.tsv.bz2")):
        parts = line.rstrip("\n").split("\t")
        if len(parts) >= 3:
            txt = parts[2].strip()
            if 20 <= len(txt) <= 115:
                tur_sents[int(parts[0])] = txt

    eng_sents: dict[int, str] = {}
    for line in stream_bz2_text(os.path.join(SCRATCH, "tatoeba-eng.tsv.bz2")):
        parts = line.rstrip("\n").split("\t")
        if len(parts) >= 3:
            txt = parts[2].strip()
            if 20 <= len(txt) <= 115:
                eng_sents[int(parts[0])] = txt

    tatoeba_matched = 0
    proc_links = subprocess.Popen(
        ["tar", "-xOjf", os.path.join(SCRATCH, "tatoeba-links.tar.bz2")],
        stdout=subprocess.PIPE,
        bufsize=1024 * 1024,
    )
    assert proc_links.stdout is not None
    try:
        for raw_line in proc_links.stdout:
            parts = raw_line.decode("ascii", errors="ignore").strip().split("\t")
            if len(parts) != 2:
                continue
            a, b = int(parts[0]), int(parts[1])
            if a in eng_sents and b in tur_sents:
                se, st = eng_sents[a], tur_sents[b]
            elif a in tur_sents and b in eng_sents:
                st, se = tur_sents[a], eng_sents[b]
            else:
                continue
            en_toks = set(fold_tr(se).split())
            tr_toks = set(fold_tr(st).split())
            for tok in en_toks:
                if tok in need_ex_en:
                    for p_idx in need_ex_en[tok]:
                        p = final_pairs[p_idx]
                        if not p["ex_en"] and (p["tr_fold"] in tr_toks or (len(p["tr_fold"]) >= 5 and any(t.startswith(p["tr_fold"][:5]) for t in tr_toks))):
                            p["ex_en"] = se
                            p["ex_tr"] = st
                            tatoeba_matched += 1
                    need_ex_en[tok] = [i for i in need_ex_en[tok] if not final_pairs[i]["ex_en"]]
                    if not need_ex_en[tok]:
                        del need_ex_en[tok]
            if tatoeba_matched >= 18000:
                break
    finally:
        proc_links.terminate()
        proc_links.wait()
    del tur_sents, eng_sents
    print(f"   Tatoeba matched {tatoeba_matched:,} verified bilingual examples in {time.time()-t6:.1f}s.", flush=True)

    # Filter collected inflections so lemma actually exists in final_pairs
    valid_en_folds = {p["en_fold"] for p in final_pairs}
    valid_tr_folds = {p["tr_fold"] for p in final_pairs}
    for fw_f, lem_f, lem_w, note in en_forms_raw:
        if lem_f in valid_en_folds and fw_f not in valid_en_folds and ("en", fw_f) not in inflections:
            inflections[("en", fw_f)] = (lem_f, lem_w, note)
    for fw_f, lem_f, lem_w, note in tr_forms_raw:
        if lem_f in valid_tr_folds and fw_f not in valid_tr_folds and ("tr", fw_f) not in inflections:
            inflections[("tr", fw_f)] = (lem_f, lem_w, note)
    print(f"   Final clean inflections table: {len(inflections):,} entries.")

    # --- BUILD SQLITE DATABASE ---
    t_db = time.time()
    print(f"3. Writing indexed SQLite database -> {SQLITE_PATH} ...")
    if os.path.exists(SQLITE_PATH):
        os.remove(SQLITE_PATH)

    conn = sqlite3.connect(SQLITE_PATH)
    conn.execute("PRAGMA page_size = 4096;")
    conn.execute("PRAGMA journal_mode = OFF;")
    conn.execute("PRAGMA synchronous = OFF;")
    conn.execute("PRAGMA temp_store = MEMORY;")

    conn.executescript("""
    CREATE TABLE meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    ) WITHOUT ROWID;

    CREATE TABLE categories (
      id INTEGER PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name_tr TEXT NOT NULL,
      name_en TEXT NOT NULL,
      display_order INTEGER NOT NULL,
      entry_count INTEGER NOT NULL DEFAULT 0,
      sample_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE pairs (
      id INTEGER PRIMARY KEY,
      en TEXT NOT NULL,
      en_fold TEXT NOT NULL,
      en_pos INTEGER NOT NULL,
      en_ipa TEXT,
      tr TEXT NOT NULL,
      tr_clean TEXT NOT NULL,
      tr_fold TEXT NOT NULL,
      tr_pos INTEGER NOT NULL,
      cat_id INTEGER NOT NULL,
      sort_rank INTEGER NOT NULL,
      popularity INTEGER NOT NULL,
      tier INTEGER NOT NULL,
      ex_en TEXT,
      ex_tr TEXT
    );

    CREATE TABLE headwords (
      id INTEGER PRIMARY KEY,
      lang TEXT NOT NULL,
      term TEXT NOT NULL,
      term_fold TEXT NOT NULL,
      pos INTEGER NOT NULL,
      preview_target TEXT NOT NULL,
      category_tr TEXT NOT NULL,
      popularity INTEGER NOT NULL,
      is_compound INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE compound_tokens (
      token_fold TEXT NOT NULL,
      lang TEXT NOT NULL,
      pair_id INTEGER NOT NULL,
      popularity INTEGER NOT NULL
    );

    CREATE TABLE inflections (
      inflected_fold TEXT NOT NULL,
      lang TEXT NOT NULL,
      lemma_fold TEXT NOT NULL,
      lemma_term TEXT NOT NULL,
      note TEXT NOT NULL
    );
    """)

    cat_id_to_tr = {c["id"]: c["nameTr"] for c in curated["categories"]}

    # Insert pairs
    pair_rows = []
    headword_map: dict[tuple[str, str], tuple] = {}
    compound_rows = []
    cat_counts = defaultdict(int)
    cat_samples = defaultdict(list)
    examples_total = 0
    compounds_total = 0

    for pid, p in enumerate(final_pairs, start=1):
        pair_rows.append((
            pid, p["en"], p["en_fold"], p["en_pos"], p["en_ipa"],
            p["tr"], p["tr_clean"], p["tr_fold"], p["tr_pos"],
            p["cat_id"], p["rank"], p["pop"], p["tier"], p["ex_en"], p["ex_tr"]
        ))
        cat_counts[p["cat_id"]] += 1
        if len(cat_samples[p["cat_id"]]) < 4 and p["en"] not in cat_samples[p["cat_id"]]:
            cat_samples[p["cat_id"]].append(p["en"])
        if p["ex_en"] and p["ex_tr"]:
            examples_total += 1

        en_is_comp = 1 if (" " in p["en_fold"] or "-" in p["en_fold"]) else 0
        tr_is_comp = 1 if (" " in p["tr_fold"] or "-" in p["tr_fold"]) else 0
        if en_is_comp or tr_is_comp:
            compounds_total += 1

        cat_tr = cat_id_to_tr.get(p["cat_id"], "Genel")
        ek = ("en", p["en"].lower())
        if ek not in headword_map or p["pop"] > headword_map[ek][6]:
            headword_map[ek] = ("en", p["en"], p["en_fold"], p["en_pos"], p["tr_clean"], cat_tr, p["pop"], en_is_comp)

        tk = ("tr", p["tr_clean"].replace("I", "ı").replace("İ", "i").lower())
        if tk not in headword_map or p["pop"] > headword_map[tk][6]:
            headword_map[tk] = ("tr", p["tr_clean"], p["tr_fold"], p["tr_pos"], p["en"], cat_tr, p["pop"], tr_is_comp)

        # Populate compound token inverted index for multi-word idioms / phrasals / compounds
        if en_is_comp:
            toks = {t for t in re.split(r"[\s-]+", p["en_fold"]) if len(t) >= 2 and t not in STOP_TOKENS}
            for t in toks:
                compound_rows.append((t, "en", pid, p["pop"]))
        if tr_is_comp:
            toks = {t for t in re.split(r"[\s-]+", p["tr_fold"]) if len(t) >= 2 and t not in STOP_TOKENS}
            for t in toks:
                compound_rows.append((t, "tr", pid, p["pop"]))

    conn.executemany(
        "INSERT INTO pairs VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        pair_rows,
    )

    # Insert categories with precomputed counts & samples
    for c in curated["categories"]:
        cid = c["id"]
        conn.execute(
            "INSERT INTO categories VALUES (?,?,?,?,?,?,?)",
            (cid, c["slug"], c["nameTr"], c["nameEn"], c["displayOrder"], cat_counts[cid], json.dumps(cat_samples[cid], ensure_ascii=False)),
        )

    # Insert headwords
    hw_list = list(headword_map.values())
    conn.executemany(
        "INSERT INTO headwords (lang, term, term_fold, pos, preview_target, category_tr, popularity, is_compound) VALUES (?,?,?,?,?,?,?,?)",
        hw_list,
    )

    # Cap compound_tokens per (token_fold, lang) to top 32 by popularity so index stays lean & fast
    ct_grouped = defaultdict(list)
    for t, lang, pid, pop in compound_rows:
        ct_grouped[(t, lang)].append((pop, pid))
    pruned_ct = []
    for (t, lang), items in ct_grouped.items():
        items.sort(reverse=True)
        for pop, pid in items[:32]:
            pruned_ct.append((t, lang, pid, pop))
    conn.executemany(
        "INSERT INTO compound_tokens VALUES (?,?,?,?)",
        pruned_ct,
    )

    # Insert inflections
    inf_rows = [(inf_f, lang, lem_f, lem_w, note) for (lang, inf_f), (lem_f, lem_w, note) in inflections.items()]
    conn.executemany(
        "INSERT INTO inflections VALUES (?,?,?,?,?)",
        inf_rows,
    )

    # Metadata stats
    meta_rows = [
        ("version", "v4-open-lexicon"),
        ("pairs_count", str(len(final_pairs))),
        ("directional_senses", str(len(final_pairs) * 2)),
        ("headwords_count", str(len(hw_list))),
        ("compounds_count", str(compounds_total)),
        ("examples_count", str(examples_total)),
        ("inflections_count", str(len(inf_rows))),
        ("sources", "Tilmac Curated + Kaikki EN/TR Wiktionary (CC BY-SA 4.0) + tr.wiktionary.org + FreeDict + Tatoeba (CC BY 2.0)"),
    ]
    conn.executemany("INSERT INTO meta VALUES (?,?)", meta_rows)

    print("4. Creating B-Tree indexes & VACUUMing...")
    conn.executescript("""
    CREATE INDEX idx_pairs_en_fold ON pairs(en_fold, tier, cat_id, sort_rank);
    CREATE INDEX idx_pairs_tr_fold ON pairs(tr_fold, tier, cat_id, sort_rank);
    CREATE INDEX idx_pairs_cat_pop ON pairs(cat_id, tier, popularity DESC);
    CREATE INDEX idx_headwords_fold ON headwords(term_fold, popularity DESC);
    CREATE INDEX idx_headwords_p1_pop ON headwords(substr(term_fold, 1, 1), popularity DESC);
    CREATE INDEX idx_headwords_p2_pop ON headwords(substr(term_fold, 1, 2), popularity DESC);
    CREATE INDEX idx_headwords_p3_pop ON headwords(substr(term_fold, 1, 3), popularity DESC);
    CREATE INDEX idx_headwords_pop ON headwords(popularity DESC);
    CREATE INDEX idx_compound_tokens ON compound_tokens(token_fold, lang, popularity DESC);
    CREATE INDEX idx_inflections_fold ON inflections(inflected_fold, lang);
    ANALYZE;
    VACUUM;
    """)
    conn.commit()
    conn.close()

    # Compress to .sqlite.gz for compact git & Vercel tracing
    print(f"5. Gzipping -> {SQLITE_GZ_PATH} ...")
    with open(SQLITE_PATH, "rb") as f_in, gzip.open(SQLITE_GZ_PATH, "wb", compresslevel=9) as f_out:
        shutil.copyfileobj(f_in, f_out)

    raw_mb = os.path.getsize(SQLITE_PATH) / (1024 * 1024)
    gz_mb = os.path.getsize(SQLITE_GZ_PATH) / (1024 * 1024)
    print("\n=== TILMAÇ v4 OPEN-SOURCE LEXICON BUILD COMPLETE ===")
    print(f"Unique Bilingual Pairs:   {len(final_pairs):,} ({len(final_pairs)*2:,} directional senses)")
    print(f"Unique Headwords:         {len(hw_list):,}")
    print(f"Compounds/Idioms/Phrasal: {compounds_total:,}")
    print(f"Compound Token Index:     {len(pruned_ct):,} rows")
    print(f"Bilingual Examples:       {examples_total:,}")
    print(f"Inflection Mappings:      {len(inf_rows):,}")
    print(f"SQLite Size (raw):        {raw_mb:.2f} MB")
    print(f"SQLite Size (.gz):        {gz_mb:.2f} MB")
    print(f"Total Build Time:         {time.time() - t_start:.1f}s")
    print("Category Distribution:")
    for c in curated["categories"]:
        print(f"  {c['slug']:12s} ({c['nameTr']:22s}): {cat_counts[c['id']]:,}")


if __name__ == "__main__":
    main()
