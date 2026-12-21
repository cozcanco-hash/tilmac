"use client";

import { useState, useCallback } from "react";
import { Volume2 } from "lucide-react";

export type AccentLocale = "en-US" | "en-GB" | "en-AU" | "tr-TR";

interface PronounceButtonProps {
  text: string;
  locale: AccentLocale;
  label?: string;
  compact?: boolean;
}

export function PronounceButton({
  text,
  locale,
  label,
  compact = false,
}: PronounceButtonProps) {
  const [speaking, setSpeaking] = useState(false);

  const handleSpeak = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale;
    utterance.rate = 0.94;

    const voices = window.speechSynthesis.getVoices();
    const exactVoice =
      voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ??
      voices.find((v) =>
        v.lang.toLowerCase().startsWith(locale.slice(0, 2).toLowerCase())
      );
    if (exactVoice) {
      utterance.voice = exactVoice;
    }

    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);

    window.speechSynthesis.speak(utterance);
  }, [text, locale]);

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleSpeak}
        className={`row-action-btn ${speaking ? "row-action-saved" : ""}`}
        title={`${text} (${locale}) sesli dinle`}
        aria-label={`${text} sesli dinle`}
      >
        <Volume2 size={15} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleSpeak}
      className={`accent-btn ${speaking ? "accent-btn-speaking" : ""}`}
      title={`${text} — ${label ?? locale} telaffuzu`}
    >
      <Volume2 size={14} />
      <span>{label ?? locale}</span>
    </button>
  );
}
