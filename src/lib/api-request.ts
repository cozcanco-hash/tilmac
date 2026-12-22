import { NextResponse } from "next/server";
import { clientAddress, retryAfter } from "./request-limits";
import { sharedRetryAfter } from "./redis";
import { validTerm } from "./turkish";

export async function limitApi(request: Request, scope: "search" | "autocomplete" | "health") {
  const address = clientAddress(request.headers);
  let seconds = retryAfter(scope, address);
  if (!seconds && scope !== "health") {
    seconds = await sharedRetryAfter(`${scope}:${address}`);
  }
  if (!seconds) return null;

  return NextResponse.json(
    { error: "İstek sınırına ulaşıldı. Lütfen biraz bekleyin." },
    { status: 429, headers: { "Retry-After": String(seconds), "Cache-Control": "private, no-store" } }
  );
}

export function readQuery(params: URLSearchParams) {
  const terms = params.getAll("q");
  if (terms.length !== 1 || !validTerm(terms[0])) {
    return NextResponse.json(
      { error: "Geçerli bir kelime veya ifade girin." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  return terms[0].trim();
}
