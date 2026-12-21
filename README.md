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
- Vercel işlevlerine yalnızca üretilen `data/tilmac-reviewed.sqlite.pack` eklenir. Bu dosya Git'e girmez. Geri alınacak veya düzeltilecek maddeler özgün arşivden karşılaştırılabilir. Yeni bir kaynak derlenirse yayından önce aynı hazırlık adımını ve testleri çalıştırın.
- `npm test` tam yazım, dil seçimi, çekim, öneri, örnek cümle, kategori sayfalaması ve site haritası kontrollerini çalıştırır. `npm run lint`, `npm run typecheck` ve `npm run build` uygulamanın diğer kontrolleridir.
- `/api/health` üzerinden sözlük sürümünü ve güncel sayıları kontrol edebilirsiniz. `/api/search?q=is&lang=tr` ve `/api/search?q=is&lang=en` aynı yazımdaki iki dil seçeneğini gösterir. `/sitemap.xml` ana sayfaları ve ilk iki kaynak katmanından seçilen kelime sayfalarını listeler.

## Alan sözlükleri (v6-domains)

`scripts/domain-data.ts` günlük kullanım (`common`, `daily`), iş İngilizcesi (`trade`), hukuk (`law`), bilişim (`comp`) ve mühendislik (`eng`) için `data/domains/` altındaki TSV dosyalarını okur. Her satırda İngilizce terim, Türkçe karşılık, sözcük türü kodu ve kaynak kodu bulunur. Örnek varsa İngilizce ve Türkçe cümleleri son iki sütuna birlikte ekleyin. Derleme sırasında veriler yerel SQLite arşivine işlenir. Arama sırasında kaynak sitelere istek gönderilmez.

- `cldr-` ile başlayan kodlar Unicode CLDR JSON 48.0.0 içindeki ölçü birimi tanımlayıcılarını veya nesne adlarının Unicode kod noktalarını belirtir. İngilizce ve Türkçe adlar aynı kimlik üzerinden eşleştirilir. Lisans `public/kaynak/unicode.txt` dosyasındadır.
- `tcmb`, `echr`, `kvkk`, `justice`, `platform` ve `metrology` ilgili kurumun terim veya bağlam için başvuru kaynağı olduğunu gösterir. `spoken`, `office`, `legal`, `software`, `engineering` ve `abbreviation` editoryal katkılardır. Kaynak bağlantıları ve kullanım notları `/kaynaklar` sayfasındadır.
- `public/kaynak/tatoeba-talk.txt` son noktalama işaretleri kaldırılan 299 konuşma kalıbını, `public/kaynak/tatoeba-examples.txt` ise anlamla eşleştirilen 89 özgün cümle çiftini içerir. Her iki dil için yazar ve cümle bağlantılarını koruyun. Kaynak [ManyThings](https://www.manythings.org/anki/) üzerinden alınan 13 Şubat 2026 tarihli `tur-eng.zip` arşividir (SHA-256 `ba3f28044f920aa8cd8239f7cced0d5eb7c326071185ad1343cb3be15d05306b`).

Yeni kayıt ekledikten sonra `npm test` ile arşivi yeniden oluşturup her kaydın iki yönde de bulunabildiğini ve örneklerin doğru karşılığa bağlı olduğunu denetleyin.

## Mesleki terimler ve kalıplar (v7-expressions)

`scripts/professional-data.ts` sürüme sabitlenen seçkileri okur. `npm test` her satıra ait anlamın aynı kayıt numarasıyla her iki yönde bulunduğunu denetler. Sütunları sekmeyle ayırın. Yalnızca iki dildeki karşılığı birlikte bulunan örnekleri ekleyin.

- `data/professional/editorial.tsv` öbek fiil, deyim ve ticari yazışma kalıplarını içerir. Satırlarda İngilizce, Türkçe, kategori ve varsa iki örnek bulunur. Var olan bir anlama örnek eklenirken özgün kayıt numarası ve öncelikli karşılık korunur.
- `data/professional/microsoft.tsv`, [Microsoft Terminology Collection](https://learn.microsoft.com/en-us/globalization/reference/microsoft-terminology) içindeki 6 Kasım 2024 tarihli `TURKISH.tbx` dosyasından seçilen terim çiftlerini içerir. SHA-256 özeti `953389e4ef83087413850c42dc8c7264326910938e2f981bec88a8a9fea46efc`. İngilizce ve Türkçe terimler aynı `termEntry` kaydından alınmıştır. Tanımlar aktarılmadı. Terim listesinin kaynağı Microsoft Corporation'dır. [Microsoft veri kartı](https://huggingface.co/datasets/microsoft/ms_terms) ve [Microsoft Public License](public/kaynak/ms-pl.txt) ile birlikte kayıt kimliklerini koruyun.
- `data/professional/wikidata.tsv` [Vikiveri](https://www.wikidata.org/wiki/Wikidata:Licensing) kimlikleriyle eşleştirilmiş başlıkları içerir. [1 Aralık 2026 tarihli Wikimedia dökümünde](https://dumps.wikimedia.org/trwiki/20261201/) Türkçe başlıkların İngilizce dil bağlantıları ve konu kategorileri birlikte incelendi. Metinler veya tanımlar kopyalanmadı. Başlıklarda büyük harf düzenlemeleri yapıldı. Son sütun CC0 kapsamındaki kavramın Q kimliğidir.
- `public/kaynak/tatoeba-daily.txt` ve `public/kaynak/tatoeba-trade.txt`, yukarıda belirtilen ManyThings arşivindeki seçili konuşma ve iş kalıplarını içerir. Sondaki noktalama işareti kaldırılmıştır. Her iki dilde cümle numarası ve katkıcı adı CC BY 2.0 Fransa atfı için dosyada tutulur. Özgün cümle bağlantısı `https://tatoeba.org/en/sentences/show/{id}` biçimindedir.

Seçki hazırlanırken yazım, biçim ve tekrar denetimlerine ek olarak çok dilli MiniLM ve LaBSE ile anlam yakınlığı kontrol edildi. Bunlar otomatik ön eleme araçlarıdır. Her kayıt bir alan uzmanı tarafından doğrulanmadı. Model dosyaları ve kaynak derlemleri web uygulamasına eklenmez. Kaynak sitelere arama isteği gönderilmez.

Üretilen SQLite arşivi Node.js 24'te Zstandard ile sıkıştırılır. Eski arşivlerin gzip biçimi de okunabilir. Bir ve iki harfli ön eklerde en popüler 16 öneri derleme sırasında hesaplanır. Yeni doğrudan eşleşmeler sözlüğe eklenir, çekimli ve araya zamir giren biçimler aramada çözümlenir. Bu biçimler çeviri sayısını artırmaz.
