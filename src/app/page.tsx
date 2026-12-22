import { ArrowLeftRight } from "lucide-react";
import { SearchBar } from "@/components/SearchBar";

export default function HomePage() {
  return (
    <main className="translation-page home">
      <h1 className="home-title">
        Türkçe
        <ArrowLeftRight aria-hidden="true" strokeWidth={1.7} />
        <span className="sr-only"> ve </span>
        İngilizce
      </h1>
      <SearchBar autoFocus />
    </main>
  );
}
