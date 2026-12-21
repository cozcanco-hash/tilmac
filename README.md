# Tilmaç — Çok Bağlamlı Türkçe ↔ İngilizce Sözlük

> **Tilmaç** (*Eski Türkçe: tılmaç* — Tonyukuk Yazıtı ve *Dîvânu Lugâti't-Türk*'te *"diller arası aktarıcı, çevirmen, tercüman"*).

Tureng benzeri hız ve sektörel derinlik sunan, **Next.js 16.5 (Cache Components + Partial Prefetching)**, **Neon Serverless Postgres (Drizzle ORM)** ve **Upstash Redis** üzerine inşa edilmiş modern çift yönlü sözlük ve terim platformu.

## Öne Çıkan Özellikler

- **Tek Kutudan Çift Yönlü Arama (TR ↔ EN):** Dil seçmeden Türkçe veya İngilizce kelime, deyim ve *phrasal verb* sorgulama.
- **18 Sektörel Kategori Matrisi:** *Yaygın Kullanım, Hukuk, Ticaret / Ekonomi, Bilişim / Yazılım, Denizcilik, Havacılık, Lojistik / Gümrük, Tıp, Mühendislik, Deyim, Fiil Öbeği* vb.
- **Türkçe Karakter & Çekim Eki Çözümleyici:** `tilmac` → `tilmaç`, `dilmac` → `tilmaç`, `cagrisim` → `çağrışım`, `tahliyesine` → `tahliye`, `kitaplarımızdan` → `kitap`, `went` → `go`.
- **İçinde Geçen Terimler & Örnek Cümleler:** Bileşik terimler için ayrı tablo ve çift dilli bağlamsal örnek cümleler.
- **US / UK / AU / TR Sesli Telaffuz & IPA Fonetik**
- **Programatik SEO & Vercel CDN ISR:** `DefinedTerm` ve `SearchAction` JSON-LD yapısal verisi, dinamik `sitemap.xml`, `use cache` ile sıfır veritabanı uyandırmalı CDN önbellekleme.
- **Gözlemlenebilirlik & Koruma:** `@vercel/functions` Custom Metrics (`dictionary.searches`, `dictionary.search_duration_ms`, `autocomplete.queries`, `autocomplete.duration_ms`) ve `@upstash/ratelimit`.

## Vercel Üzerinde Neon Postgres ve Upstash Bağlantısı

1. Vercel Dashboard → **tilmac** projesi → **Storage** sekmesine (`https://vercel.com/sadurtye/tilmac/stores`) gidin.
2. Takımınızda kurulu olan **Neon Postgres** entegrasyonundan yeni bir veritabanı bağlayın (Türkiye gecikmesi için **`fra1` — Frankfurt** bölgesi önerilir). `DATABASE_URL` otomatik tanımlanır.
3. İsteğe bağlı olarak **Upstash Redis** bağlayarak `UPSTASH_REDIS_REST_URL` ve `UPSTASH_REDIS_REST_TOKEN` değişkenlerini otomatik ekleyin.
4. Yerelde `.env.local` dosyanıza değişkenleri çekip şemayı ve tohum sözlüğü yükleyin:

```bash
npm install
npm run db:push
npm run db:seed
npm run dev
```

## Yerel sözlük ve yayın doğrulaması

Node.js 24 ve `npm ci` ile kurulum yapın. `npm run dev`, `npm test` ve `npm run build` öncesinde `npm run lexicon` otomatik çalışır. Neon ve Redis tanımlanmadan da SQLite ile arama yapılabilir.

- `data/tilmac-lexicon.sqlite.gz` özgün arşivdir. `scripts/prepare-lexicon.mjs` bu arşivi geçici dizinde açar. Parantezi bozuk satırları, tek başına çeviri oluşturmayan yönlendirmeleri ve belirlenen yanlış çiftleri ayırır. `src/data/reviewed.ts` içindeki örnekli maddeleri uygular. Başlıkları, harf sayılarını ve site haritalarını yeniden hesaplar.
- Vercel işlevlerine yalnızca üretilen `data/tilmac-reviewed.sqlite.gz` eklenir. Bu dosya Git'e girmez. Geri alınacak veya düzeltilecek maddeler özgün arşivden karşılaştırılabilir. Yeni bir kaynak derlenirse yayından önce aynı hazırlık adımını ve testleri çalıştırın.
- `npm test` tam yazım, dil seçimi, çekim, öneri, örnek cümle, kategori sayfalaması ve site haritası kontrollerini çalıştırır. `npm run lint`, `npm run typecheck` ve `npm run build` uygulamanın diğer kontrolleridir.
- `/api/health` üzerinden sözlük sürümünü ve güncel sayıları kontrol edebilirsiniz. `/api/search?q=is&lang=tr` ve `/api/search?q=is&lang=en` aynı yazımdaki iki dil seçeneğini gösterir. `/sitemap.xml` ana sayfaları ve ilk iki kaynak katmanından seçilen kelime sayfalarını listeler.
