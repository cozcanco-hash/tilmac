"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

export function CopyTranslation({ text }: { text: string }) {
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(""), 1800);
    return () => clearTimeout(timer);
  }, [status]);

  return (
    <button
      type="button"
      className="copy-btn"
      title="Çeviriyi kopyala"
      aria-label="Çeviriyi kopyala"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus("Kopyalandı");
        } catch {
          setStatus("Kopyalanamadı");
        }
      }}
    >
      {status === "Kopyalandı" ? <Check size={17} /> : <Copy size={17} strokeWidth={1.7} />}
      <span role="status" className={status === "Kopyalanamadı" ? "copy-error" : "sr-only"}>
        {status}
      </span>
    </button>
  );
}
