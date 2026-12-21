"use client";

import {
  useState,
  useMemo,
  useEffect,
  useCallback,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bookmark,
  Check,
  ExternalLink,
  RotateCcw,
  RotateCw,
  Shuffle,
  X,
} from "lucide-react";
import { foldTurkish, toTermSlug } from "@/lib/turkish";
import { PronounceButton } from "./PronounceButton";
import {
  readSavedWords,
  subscribeSavedWords,
  type SavedWordItem,
} from "./SiteHeader";

export interface PracticeCard {
  id: string;
  term: string;
  lang: "tr" | "en";
  ipa?: string;
  posAbbr?: string;
  targetTerm: string;
  categoryTr: string;
  exampleEn?: string;
  exampleTr?: string;
}

export interface PracticeDeck {
  id: string;
  title: string;
  subtitle: string;
  categorySlug?: string;
  cards: PracticeCard[];
}

interface PracticeStudioClientProps {
  presetDecks: PracticeDeck[];
}

type StudioMode = "srs" | "quiz";
type SrsRating = "again" | "hard" | "easy";

const EMPTY_SAVED_SERVER: SavedWordItem[] = [];
function getSavedServer(): SavedWordItem[] {
  return EMPTY_SAVED_SERVER;
}

function cleanLookupTarget(term: string): string {
  return term.replace(/\s*\([^)]*\)\s*/g, "").split("/")[0].trim() || term.trim();
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicShuffle<T>(items: T[], seedKey: string): T[] {
  const arr = [...items];
  let state = hashSeed(seedKey) || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function buildQuizOptions(
  currentCard: PracticeCard,
  deckCards: PracticeCard[],
  fallbackPool: PracticeCard[],
  seedKey: string
): Array<{ id: string; text: string; isCorrect: boolean }> {
  const correctFold = foldTurkish(currentCard.targetTerm);
  const usedFolds = new Set<string>([correctFold]);
  const distractors: Array<{ id: string; text: string; isCorrect: boolean }> =
    [];

  const sameDeckCandidates = deterministicShuffle(
    deckCards.filter((c) => c.id !== currentCard.id && c.lang === currentCard.lang),
    `${seedKey}:deck`
  );
  const globalCandidates = deterministicShuffle(
    fallbackPool.filter((c) => c.id !== currentCard.id),
    `${seedKey}:global`
  );

  const tryCollect = (pool: PracticeCard[], matchLang: boolean) => {
    for (const candidate of pool) {
      if (distractors.length >= 3) break;
      if (matchLang && candidate.lang !== currentCard.lang) continue;
      const text =
        candidate.lang === currentCard.lang
          ? candidate.targetTerm
          : candidate.term;
      const f = foldTurkish(text);
      if (!f || usedFolds.has(f)) continue;
      usedFolds.add(f);
      distractors.push({
        id: `opt-${candidate.id}-${distractors.length}`,
        text,
        isCorrect: false,
      });
    }
  };

  tryCollect(sameDeckCandidates, true);
  tryCollect(globalCandidates, true);
  tryCollect(globalCandidates, false);

  const options = [
    {
      id: `opt-correct-${currentCard.id}`,
      text: currentCard.targetTerm,
      isCorrect: true,
    },
    ...distractors,
  ];

  return deterministicShuffle(options, `${seedKey}:order`);
}

export function PracticeStudioClient({
  presetDecks,
}: PracticeStudioClientProps) {
  const savedWords = useSyncExternalStore(
    subscribeSavedWords,
    readSavedWords,
    getSavedServer
  );

  const defaultDeckId = presetDecks[0]?.id ?? "wordbook";
  const [selectedDeckId, setSelectedDeckId] = useState<string>(defaultDeckId);
  const [mode, setMode] = useState<StudioMode>("srs");
  const [sessionSeed, setSessionSeed] = useState<number>(0);

  const wordbookCards: PracticeCard[] = useMemo(
    () =>
      savedWords.map((w) => ({
        id: `wb-${w.id}`,
        term: w.sourceTerm,
        lang: w.sourceLang,
        targetTerm: w.targetTerm,
        categoryTr: w.categoryTr,
      })),
    [savedWords]
  );

  const allFallbackCards = useMemo(() => {
    const out: PracticeCard[] = [];
    for (const deck of presetDecks) {
      out.push(...deck.cards);
    }
    return out;
  }, [presetDecks]);

  const activeDeck = useMemo(() => {
    if (selectedDeckId === "wordbook") {
      return {
        id: "wordbook",
        title: "Kelime Defterim",
        subtitle: "Sözlükte yer imi ile kaydettiğiniz kişisel terimler",
        cards: wordbookCards,
      };
    }
    return (
      presetDecks.find((d) => d.id === selectedDeckId) ??
      presetDecks[0] ?? {
        id: "wordbook",
        title: "Kelime Defterim",
        subtitle: "Kişisel kayıtlarınız",
        cards: wordbookCards,
      }
    );
  }, [selectedDeckId, presetDecks, wordbookCards]);

  const deckSignature =
    activeDeck.id === "wordbook"
      ? `wordbook:${wordbookCards.map((c) => c.id).join("|")}`
      : activeDeck.id;

  const sessionKey = `${deckSignature}::${mode}::${sessionSeed}`;

  const handleSelectDeck = (deckId: string) => {
    setSelectedDeckId(deckId);
    setSessionSeed(0);
  };

  const handleSelectMode = (nextMode: StudioMode) => {
    setMode(nextMode);
    setSessionSeed(0);
  };

  return (
    <div>
      {/* Mode Switcher & Deck Selector */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.75rem",
          marginBottom: "1rem",
        }}
      >
        <div
          className="direction-tabs"
          role="tablist"
          aria-label="Çalışma modu"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "srs"}
            className={`dir-tab ${mode === "srs" ? "dir-tab-active" : ""}`}
            onClick={() => handleSelectMode("srs")}
          >
            Kart Çevirme (SRS)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "quiz"}
            className={`dir-tab ${mode === "quiz" ? "dir-tab-active" : ""}`}
            onClick={() => handleSelectMode("quiz")}
          >
            Hızlı Quiz
          </button>
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={() => setSessionSeed((prev) => prev + 1)}
          title="Kart sırasını karıştır ve yeni tur başlat"
        >
          <Shuffle size={13} strokeWidth={1.8} />
          <span>Karıştır</span>
        </button>
      </div>

      {/* Deck Selector Chips */}
      <div
        className="studio-decks"
        role="group"
        aria-label="Alıştırma destesi seçimi"
      >
        <button
          type="button"
          className={`cat-chip ${selectedDeckId === "wordbook" ? "cat-chip-active" : ""}`}
          onClick={() => handleSelectDeck("wordbook")}
        >
          <Bookmark size={12} strokeWidth={1.8} />
          <span>Kelime Defterim</span>
          <span className="cat-chip-count">{wordbookCards.length}</span>
        </button>

        {presetDecks.map((deck) => (
          <button
            key={deck.id}
            type="button"
            className={`cat-chip ${selectedDeckId === deck.id ? "cat-chip-active" : ""}`}
            onClick={() => handleSelectDeck(deck.id)}
          >
            <span>{deck.title}</span>
            <span className="cat-chip-count">{deck.cards.length}</span>
          </button>
        ))}
      </div>

      {/* Empty Wordbook Guidance */}
      {activeDeck.cards.length === 0 ? (
        <div className="empty-card">
          <p
            style={{
              fontSize: "0.95rem",
              fontWeight: 550,
              color: "var(--text-primary)",
              marginBottom: "0.45rem",
            }}
          >
            Kelime defterinizde henüz kayıtlı terim yok.
          </p>
          <p
            style={{
              fontSize: "0.85rem",
              color: "var(--text-secondary)",
              maxWidth: "460px",
              margin: "0 auto 1.15rem",
              lineHeight: 1.55,
            }}
          >
            Sözlük sonuçlarında veya kategori sayfalarında yer imi simgesine
            tıklayarak kendi destenizi oluşturabilir ya da 6 hazır uzmanlık
            destesinden biriyle hemen başlayabilirsiniz.
          </p>
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              flexWrap: "wrap",
              gap: "0.5rem",
            }}
          >
            {presetDecks[0] ? (
              <button
                type="button"
                className="icon-btn"
                onClick={() => handleSelectDeck(presetDecks[0].id)}
              >
                <span>{presetDecks[0].title} destesiyle başla</span>
                <ArrowRight size={13} strokeWidth={1.8} />
              </button>
            ) : null}
            <Link href="/kategori" prefetch={true} className="icon-btn">
              Kategorileri incele
            </Link>
          </div>
        </div>
      ) : mode === "srs" ? (
        <SrsSession
          key={sessionKey}
          deck={activeDeck}
          sessionSeed={sessionSeed}
          onRestart={() => setSessionSeed((prev) => prev + 1)}
          onSwitchToQuiz={() => handleSelectMode("quiz")}
        />
      ) : (
        <QuizSession
          key={sessionKey}
          deck={activeDeck}
          fallbackPool={allFallbackCards}
          sessionSeed={sessionSeed}
          onRestart={() => setSessionSeed((prev) => prev + 1)}
          onSwitchToSrs={() => handleSelectMode("srs")}
        />
      )}
    </div>
  );
}

/* ==========================================================================
   Mode A: Spaced Repetition Flashcard Session (SRS)
   ========================================================================== */

function SrsSession({
  deck,
  sessionSeed,
  onRestart,
  onSwitchToQuiz,
}: {
  deck: PracticeDeck;
  sessionSeed: number;
  onRestart: () => void;
  onSwitchToQuiz: () => void;
}) {
  const initialCards = useMemo(() => {
    if (sessionSeed === 0) return deck.cards;
    return deterministicShuffle(deck.cards, `${deck.id}:srs:${sessionSeed}`);
  }, [deck.cards, deck.id, sessionSeed]);

  const [queue, setQueue] = useState<PracticeCard[]>(initialCards);
  const [flipped, setFlipped] = useState(false);
  const [masteredCount, setMasteredCount] = useState(0);
  const [againCount, setAgainCount] = useState(0);
  const [hardCount, setHardCount] = useState(0);
  const [easyCount, setEasyCount] = useState(0);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);

  const totalCount = initialCards.length;
  const currentCard = queue[0] ?? null;
  const progressPct =
    totalCount > 0 ? Math.min(100, Math.round((masteredCount / totalCount) * 100)) : 0;

  const handleRate = useCallback(
    (rating: SrsRating) => {
      if (!currentCard) return;

      setQueue((prev) => {
        if (prev.length === 0) return prev;
        const [head, ...rest] = prev;
        if (rating === "easy") {
          return rest;
        }
        const insertAt =
          rating === "again"
            ? Math.min(2, rest.length)
            : Math.min(5, rest.length);
        const next = [...rest];
        next.splice(insertAt, 0, head);
        return next;
      });

      if (rating === "again") {
        setAgainCount((c) => c + 1);
        setLastFeedback("Kısa süre sonra tekrar sorulacak.");
      } else if (rating === "hard") {
        setHardCount((c) => c + 1);
        setLastFeedback("Turun ilerleyen adımlarına eklendi.");
      } else {
        setEasyCount((c) => c + 1);
        setMasteredCount((c) => c + 1);
        setLastFeedback(null);
      }

      setFlipped(false);
    },
    [currentCard]
  );

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!currentCard) return;

      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && e.key === "1") {
        e.preventDefault();
        handleRate("again");
      } else if (flipped && e.key === "2") {
        e.preventDefault();
        handleRate("hard");
      } else if (flipped && e.key === "3") {
        e.preventDefault();
        handleRate("easy");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentCard, flipped, handleRate]);

  if (!currentCard) {
    return (
      <div className="studio-card" style={{ gap: "1rem" }}>
        <span className="flashcard-meta">{deck.title} · Tur Tamamlandı</span>
        <p className="flashcard-term">
          {totalCount} kartın tamamı öğrenildi
        </p>
        <div className="quiz-stats" style={{ justifyContent: "center" }}>
          <span>Kolay: {easyCount}</span>
          <span>·</span>
          <span>Zor: {hardCount}</span>
          <span>·</span>
          <span>Tekrar: {againCount}</span>
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "0.55rem",
            marginTop: "0.35rem",
          }}
        >
          <button type="button" className="icon-btn" onClick={onRestart}>
            <RotateCcw size={13} strokeWidth={1.8} />
            <span>Desteyi Tekrarla</span>
          </button>
          <button
            type="button"
            className="context-submit-btn"
            onClick={onSwitchToQuiz}
          >
            <span>Hızlı Quiz&apos;e Geç</span>
            <ArrowRight size={13} strokeWidth={1.8} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Progress Header & Hairline SRS Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.5rem",
          marginBottom: "0.45rem",
        }}
      >
        <div className="quiz-stats">
          <span>
            Öğrenilen: <strong style={{ color: "var(--text-primary)" }}>{masteredCount}</strong> / {totalCount}
          </span>
          <span>·</span>
          <span>Kuyrukta: {queue.length}</span>
        </div>
        <span className="mono-meta tabular-nums">%{progressPct}</span>
      </div>

      <div
        className="srs-bar"
        role="progressbar"
        aria-valuenow={progressPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Alıştırma ilerleme durumu"
        style={{ marginBottom: "1rem" }}
      >
        <div className="srs-bar-fill" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Main Flashcard Surface */}
      <div className="studio-card" style={{ position: "relative" }}>
        {/* Card Top Bar (Category + Pronounce + Term Link — outside flip trigger) */}
        <div
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0.5rem",
            paddingBottom: "0.75rem",
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <div style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
            <span className="cat-badge">{currentCard.categoryTr}</span>
            <span
              className={`lang-pill ${
                currentCard.lang === "en" ? "lang-pill-en" : "lang-pill-tr"
              }`}
            >
              {currentCard.lang === "en" ? "EN → TR" : "TR → EN"}
            </span>
          </div>

          <div style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
            <PronounceButton
              text={currentCard.term}
              locale={currentCard.lang === "tr" ? "tr-TR" : "en-US"}
              label={currentCard.lang === "tr" ? "TR" : "US"}
            />
            <Link
              href={`/cevir/${toTermSlug(cleanLookupTarget(currentCard.term))}`}
              prefetch={true}
              className="row-action-btn"
              title="Sözlük maddesini aç"
              aria-label={`${currentCard.term} maddesine git`}
            >
              <ExternalLink size={13} strokeWidth={1.8} />
            </Link>
          </div>
        </div>

        {/* Clickable Flip Stage */}
        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          aria-expanded={flipped}
          aria-label={
            flipped
              ? "Kartın ön yüzüne dönmek için tıklayın"
              : "Karşılığını görmek için kartı çevirin"
          }
          style={{
            width: "100%",
            flex: 1,
            minHeight: "170px",
            border: "none",
            background: "transparent",
            cursor: "pointer",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "0.6rem",
            padding: "1.15rem 0.5rem 0.65rem",
            textAlign: "center",
          }}
        >
          {flipped ? (
            <>
              <span
                style={{
                  fontSize: "0.86rem",
                  color: "var(--text-muted)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.4rem",
                }}
              >
                <span>{currentCard.term}</span>
                {currentCard.ipa ? (
                  <span className="mono-meta">{currentCard.ipa}</span>
                ) : null}
              </span>

              <span className="flashcard-target">
                {currentCard.targetTerm}
              </span>

              {currentCard.exampleEn && currentCard.exampleTr ? (
                <div
                  className="example-block"
                  style={{
                    textAlign: "left",
                    maxWidth: "520px",
                    marginTop: "0.55rem",
                  }}
                >
                  <div className="example-en">{currentCard.exampleEn}</div>
                  <div className="example-tr">{currentCard.exampleTr}</div>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <span className="flashcard-term">{currentCard.term}</span>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.45rem",
                  flexWrap: "wrap",
                  justifyContent: "center",
                }}
              >
                {currentCard.ipa ? (
                  <span className="ipa-badge">{currentCard.ipa}</span>
                ) : null}
                {currentCard.posAbbr ? (
                  <span className="pos-tag">{currentCard.posAbbr}</span>
                ) : null}
              </div>
            </>
          )}

          <span
            className="flashcard-hint"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.35rem",
              marginTop: "0.55rem",
            }}
          >
            <RotateCw size={12} strokeWidth={1.8} />
            <span>
              {flipped
                ? "Ön yüze dön (Space)"
                : "Karşılığı görmek için tıkla veya Space tuşuna bas"}
            </span>
          </span>
        </button>
      </div>

      {/* 3 Minimalist Self-Rating SRS Controls */}
      {flipped ? (
        <div
          className="srs-actions"
          role="group"
          aria-label="Kart zorluk değerlendirmesi"
        >
          <button
            type="button"
            className="srs-btn srs-btn-again"
            onClick={() => handleRate("again")}
          >
            <kbd className="footer-kbd">1</kbd>
            <span>Tekrar Et</span>
          </button>
          <button
            type="button"
            className="srs-btn srs-btn-hard"
            onClick={() => handleRate("hard")}
          >
            <kbd className="footer-kbd">2</kbd>
            <span>Zor</span>
          </button>
          <button
            type="button"
            className="srs-btn srs-btn-easy"
            onClick={() => handleRate("easy")}
          >
            <kbd className="footer-kbd">3</kbd>
            <span>Kolay</span>
          </button>
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: "0.85rem",
            minHeight: "38px",
          }}
        >
          <span className="mono-meta">
            {lastFeedback ?? "Kartı çevirdikten sonra 1 / 2 / 3 ile değerlendirin."}
          </span>
          <button
            type="button"
            className="flashcard-nav-btn"
            onClick={() => setFlipped(true)}
          >
            <span>Karşılığı Göster</span>
            <kbd className="footer-kbd">Space</kbd>
          </button>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   Mode B: Fast 4-Choice Multiple-Choice Quiz
   ========================================================================== */

function QuizSession({
  deck,
  fallbackPool,
  sessionSeed,
  onRestart,
  onSwitchToSrs,
}: {
  deck: PracticeDeck;
  fallbackPool: PracticeCard[];
  sessionSeed: number;
  onRestart: () => void;
  onSwitchToSrs: () => void;
}) {
  const questions = useMemo(() => {
    const ordered = deterministicShuffle(
      deck.cards,
      `${deck.id}:quiz:${sessionSeed}`
    );
    return ordered.slice(0, Math.min(12, ordered.length));
  }, [deck.cards, deck.id, sessionSeed]);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);

  const isFinished = currentIdx >= questions.length;
  const currentQuestion = isFinished ? null : questions[currentIdx];

  const options = useMemo(() => {
    if (!currentQuestion) return [];
    return buildQuizOptions(
      currentQuestion,
      deck.cards,
      fallbackPool,
      `${deck.id}:q:${sessionSeed}:${currentIdx}`
    );
  }, [currentQuestion, deck.cards, deck.id, fallbackPool, sessionSeed, currentIdx]);

  const accuracyPct =
    answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
  const progressPct =
    questions.length > 0
      ? Math.round(
          ((isFinished ? questions.length : currentIdx + (selectedOptionId ? 1 : 0)) /
            questions.length) *
            100
        )
      : 0;

  const handleChoose = useCallback(
    (option: { id: string; text: string; isCorrect: boolean }) => {
      if (selectedOptionId !== null) return;
      setSelectedOptionId(option.id);
      setAnsweredCount((c) => c + 1);

      if (option.isCorrect) {
        setCorrectCount((c) => c + 1);
        setStreak((s) => {
          const next = s + 1;
          setBestStreak((best) => Math.max(best, next));
          return next;
        });
      } else {
        setStreak(0);
      }
    },
    [selectedOptionId]
  );

  const handleNext = useCallback(() => {
    setSelectedOptionId(null);
    setCurrentIdx((idx) => idx + 1);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (isFinished) return;

      if (selectedOptionId === null) {
        const keyNum = Number(e.key);
        if (keyNum >= 1 && keyNum <= options.length) {
          e.preventDefault();
          handleChoose(options[keyNum - 1]);
        }
      } else if (e.key === "Enter" || e.code === "Space" || e.key === " ") {
        e.preventDefault();
        handleNext();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFinished, selectedOptionId, options, handleChoose, handleNext]);

  if (isFinished || !currentQuestion) {
    return (
      <div className="studio-card" style={{ gap: "1rem" }}>
        <span className="flashcard-meta">{deck.title} · Quiz Özeti</span>
        <p className="flashcard-term tabular-nums">
          {correctCount} / {questions.length} Doğru (%{accuracyPct})
        </p>
        <div className="quiz-stats" style={{ justifyContent: "center" }}>
          <span>En Yüksek Seri: {bestStreak}</span>
          <span>·</span>
          <span>Doğruluk: %{accuracyPct}</span>
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "0.55rem",
            marginTop: "0.35rem",
          }}
        >
          <button
            type="button"
            className="context-submit-btn"
            onClick={onRestart}
          >
            <RotateCcw size={13} strokeWidth={1.8} />
            <span>Yeni Quiz Başlat</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onSwitchToSrs}
          >
            <span>Kart Çevirmeye Dön</span>
          </button>
        </div>
      </div>
    );
  }

  const isAnswered = selectedOptionId !== null;
  const selectedIsCorrect =
    options.find((o) => o.id === selectedOptionId)?.isCorrect ?? false;

  return (
    <div>
      {/* Live Quiz Telemetry Strip */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.5rem",
          marginBottom: "0.45rem",
        }}
      >
        <div className="quiz-stats">
          <span>
            Soru{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              {String(currentIdx + 1).padStart(2, "0")}
            </strong>{" "}
            / {String(questions.length).padStart(2, "0")}
          </span>
          <span>·</span>
          <span>
            Seri:{" "}
            <strong
              style={{
                color: streak >= 3 ? "var(--emerald-ink)" : "var(--text-primary)",
              }}
            >
              {streak}
            </strong>
          </span>
          <span>·</span>
          <span>
            Doğruluk:{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              %{accuracyPct}
            </strong>
          </span>
        </div>
        <span className="mono-meta">Tuşlar: 1–4</span>
      </div>

      <div
        className="srs-bar"
        role="progressbar"
        aria-valuenow={progressPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Quiz ilerleme durumu"
        style={{ marginBottom: "1rem" }}
      >
        <div className="srs-bar-fill" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Question Prompt Card */}
      <div className="studio-card" style={{ minHeight: "190px", padding: "1.5rem 1.4rem" }}>
        <div
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0.5rem",
          }}
        >
          <div style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
            <span className="cat-badge">{currentQuestion.categoryTr}</span>
            {currentQuestion.posAbbr ? (
              <span className="pos-tag">{currentQuestion.posAbbr}</span>
            ) : null}
          </div>

          <PronounceButton
            text={currentQuestion.term}
            locale={currentQuestion.lang === "tr" ? "tr-TR" : "en-US"}
            label={currentQuestion.lang === "tr" ? "TR" : "US"}
          />
        </div>

        <div style={{ padding: "0.65rem 0 0.35rem" }}>
          <div className="flashcard-term">{currentQuestion.term}</div>
          {currentQuestion.ipa ? (
            <div style={{ marginTop: "0.35rem" }}>
              <span className="ipa-badge">{currentQuestion.ipa}</span>
            </div>
          ) : null}
        </div>
      </div>

      {/* 4 Multiple-Choice Options */}
      <div className="quiz-options" role="group" aria-label="Cevap seçenekleri">
        {options.map((opt, idx) => {
          let stateClass = "";
          if (isAnswered) {
            if (opt.isCorrect) {
              stateClass = "quiz-option-correct";
            } else if (opt.id === selectedOptionId) {
              stateClass = "quiz-option-wrong";
            }
          }

          return (
            <button
              key={opt.id}
              type="button"
              disabled={isAnswered}
              className={`quiz-option ${stateClass}`}
              onClick={() => handleChoose(opt)}
            >
              <span
                className="mono-meta"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "22px",
                  height: "22px",
                  flexShrink: 0,
                  borderRadius: "4px",
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-canvas)",
                  color: "inherit",
                }}
              >
                {idx + 1}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>{opt.text}</span>
              {isAnswered && opt.isCorrect ? (
                <Check size={15} strokeWidth={2} style={{ flexShrink: 0 }} />
              ) : null}
              {isAnswered && !opt.isCorrect && opt.id === selectedOptionId ? (
                <X size={15} strokeWidth={2} style={{ flexShrink: 0 }} />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Immediate Answer Feedback + Next Button */}
      {isAnswered ? (
        <div
          style={{
            marginTop: "0.9rem",
            padding: "0.85rem 1rem",
            borderRadius: "var(--radius-sm)",
            border: "1px solid var(--border-subtle)",
            background: "var(--bg-surface)",
            display: "flex",
            flexDirection: "column",
            gap: "0.65rem",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "0.5rem",
            }}
          >
            <span
              style={{
                fontSize: "0.86rem",
                fontWeight: 550,
                color: selectedIsCorrect
                  ? "var(--emerald-ink)"
                  : "var(--accent-primary)",
              }}
            >
              {selectedIsCorrect
                ? "Doğru yanıt."
                : `Doğru karşılık: ${currentQuestion.targetTerm}`}
            </span>

            <div style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem" }}>
              <Link
                href={`/cevir/${toTermSlug(cleanLookupTarget(currentQuestion.term))}`}
                prefetch={true}
                className="mono-meta"
                style={{
                  textDecoration: "underline",
                  textUnderlineOffset: "3px",
                }}
              >
                Maddeyi aç ↗
              </Link>
              <button
                type="button"
                className="context-submit-btn"
                onClick={handleNext}
              >
                <span>
                  {currentIdx + 1 >= questions.length
                    ? "Özeti Gör"
                    : "Sonraki Soru"}
                </span>
                <ArrowRight size={13} strokeWidth={1.8} />
              </button>
            </div>
          </div>

          {currentQuestion.exampleEn && currentQuestion.exampleTr ? (
            <div className="example-block" style={{ marginTop: 0 }}>
              <div className="example-en">{currentQuestion.exampleEn}</div>
              <div className="example-tr">{currentQuestion.exampleTr}</div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
