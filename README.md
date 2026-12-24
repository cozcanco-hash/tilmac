# Tilmaç — Türkçe ↔ İngilizce Çeviri (Rust)

Tek kutuya Türkçe veya İngilizce bir kelime, terim, deyim ya da kalıp yazın. Tilmaç dili belirler ve sözlükteki karşılıkları gösterir. Yazarken önerilerden birini seçerek iki dilde de kullanılan sözcükleri ayırt edebilirsiniz.

Uygulama bütünüyle **Rust** (`axum`, `tokio`, `rusqlite`) ile yazılmıştır; tarayıcıya sıfır framework yüküyle sunucu tarafında üretilen HTML (SSR), gömülü CSS/font ve minimal saf JavaScript sunar.

- `/cevir/{slug}` önce doğrudan çevirileri, tek kelimelik aramalarda da kelimenin geçtiği deyim ve kalıpları gösterir. İlk sekiz ifade açıktır. Listede en fazla 40 ifade yer alır. Çekimli kelimeler için sözlükteki madde başı kullanılır. İfade bağlantıları yalnızca seçildiğinde yüklenir.
- `/kaynaklar` sözlük verilerinin atıflarını ve lisanslarını içerir.
- Eski kategori, bağlam ve alıştırma bağlantıları (`/tr-en/{slug}`, `/en-tr/{slug}`, `/baglam`, `/alistirma`, `/kategori/...`) kalıcı yönlendirme (`308`) ile yeni adreslere aktarılır. Tilmaç son aramaları yerel depolamaya yazmaz. Açık veya koyu tema tercihi korunur.

## Yerel kurulum, sözlük derleme ve test

Rust 1.85+ (Edition 2024) ile ek bir sistem bağımlılığı olmadan derlenir (`rusqlite` SQLite motorunu statik olarak gömer).

```bash
# 1. Yerel sözlük veritabanını derle (data/tilmac-reviewed.sqlite)
cargo run --release --bin prepare-lexicon

# 2. Tüm sözlük, güvenlik ve HTTP entegrasyon testlerini çalıştır
cargo test --release

# 3. Performans ve kapsam kıyaslamasını çalıştır
cargo run --release --bin benchmark

# 4. Web sunucusunu yerelde başlat
PORT=3000 cargo run --release --bin tilmac
```

- `data/tilmac-lexicon.sqlite.gz` özgün arşivdir. `src/bin/prepare_lexicon.rs` bu arşivi açar; parantezi bozuk satırları, tek başına çeviri oluşturmayan yönlendirmeleri ve belirlenen yanlış çiftleri ayırır; `src/lexicon_data.rs` içindeki gözden geçirilmiş maddeleri, alan sözlüklerini, mesleki terimleri ve 24 alan seçkisini işler; başlıkları, harf sayılarını ve site haritalarını yeniden hesaplar.
- Üretilen `data/tilmac-reviewed.sqlite` dosyası Git’e girmez. Sunucu bu dosyayı `immutable=1` ve `mmap` (256 MB) ile salt okunur bağlantı havuzu üzerinden açar; soğuk açılışta açma/sıkıştırma maliyeti yoktur (< 1 ms). İsteğe bağlı olarak `--pack` parametresiyle Zstandard sıkıştırmalı arşiv de üretilebilir.
- `/api/health` üzerinden sözlük sürümünü ve güncel sayıları kontrol edebilirsiniz. `/api/search?q=is&lang=tr` ve `/api/search?q=is&lang=en` aynı yazımdaki iki dil seçeneğini gösterir. `/sitemap.xml` ana sayfaları ve ilk iki kaynak katmanından seçilen kelime sayfalarını listeler.

## Vercel Container Runtime ile yayınlama

Tilmaç, Vercel üzerinde **Container Runtime** (`Dockerfile.vercel` + `vercel.json`) ile çalışır:

- `Dockerfile.vercel` çok aşamalı (`rust:1-bookworm` → `gcr.io/distroless/cc-debian12`) derleme yapar. Derleme aşamasında `prepare-lexicon` çalıştırılıp önceden dizinlenmiş `data/tilmac-reviewed.sqlite` imaj içine gömülür; çalışma zamanında yalnızca tek bir derlenmiş Rust ikilisi, veritabanı ve `public/kaynak/` dosyaları bulunur.
- Sunucu varsayılan olarak `0.0.0.0:80` (veya `PORT` ortam değişkeni) üzerinde dinler ve ölçek küçültme sırasında `SIGTERM` sinyaliyle bekleyen istekleri temiz biçimde sonlandırır.
- Daha önce Next.js olarak yapılandırılmış mevcut bir Vercel projesini Container Runtime’a geçirmek için bir kez şu komutu çalıştırın (veya Vercel Dashboard → Project Settings → Build and Deployment → Framework Preset üzerinden **Container** seçin):

```bash
vercel project update --framework container --yes
```

Yerel Docker doğrulaması:

```bash
docker build -f Dockerfile.vercel -t tilmac .
docker run --rm -p 8080:80 tilmac
```

## İstek sınırları ve yayın güvenliği

- `/api/search`, `/api/autocomplete` ve `/api/health` salt okunur (`GET`). Aramalar en fazla 200 karakter kabul eder. Kullanılmayan analiz, bağlam, kategori ve günlük seçim API’leri kaldırıldı.
- Her çalışan sunucu kendi belleğinde son 10 saniyeyi sayar (`src/request_limits.rs`). Bir IP adresine otomatik tamamlama için 60, arama API’si ve çeviri sayfası için ayrı ayrı 30, durum kontrolü için 15 istek tanınır. Adresler kalıcı depoya yazılmaz. CDN önbelleğinden sunulan yanıtlar sunucuyu çalıştırmaz.
- API sınırı aşılırsa yanıt `429`, `Retry-After` ve `private, no-store` içerir. Çeviri ekranında kısa bir bekleme mesajı gösterilir. İsteğe bağlı Upstash Redis bağlantısı (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) arama ve öneri API’lerinde ikinci bir ortak kontrol sağlar; yerel sınırlar Redis olmadan da çalışır.
- `vercel.json` içindeki WAF kuralları kullanılmayan yolları, yazma isteklerini, siteler arası API isteklerini ve kendini toplu veri toplayıcısı olarak tanıtan tarayıcıları (`CCBot`, `GPTBot`, `ClaudeBot`, `Bytespider`) kenarda engeller. `src/web/mod.rs` sıkı güvenlik başlıklarını (`'unsafe-inline'` içermeyen CSP dahil) ve eski çeviri yönlendirmelerini yönetir.
- `cargo test --release` sözlükle birlikte güvenlik kurallarını ve HTTP uç noktalarını sınar.

## Alan sözlükleri (v6-domains)

`src/sources.rs` günlük kullanım (`common`, `daily`), iş İngilizcesi (`trade`), hukuk (`law`), bilişim (`comp`) ve mühendislik (`eng`) için `data/domains/` altındaki TSV dosyalarını okur. Her satırda İngilizce terim, Türkçe karşılık, sözcük türü kodu ve kaynak kodu bulunur. Örnek varsa İngilizce ve Türkçe cümleleri son iki sütuna birlikte ekleyin. Derleme sırasında veriler yerel SQLite arşivine işlenir. Arama sırasında kaynak sitelere istek gönderilmez.

- `cldr-` ile başlayan kodlar Unicode CLDR JSON 48.0.0 içindeki ölçü birimi tanımlayıcılarını veya nesne adlarının Unicode kod noktalarını belirtir. İngilizce ve Türkçe adlar aynı kimlik üzerinden eşleştirilir. Lisans `public/kaynak/unicode.txt` dosyasındadır.
- `tcmb`, `echr`, `kvkk`, `justice`, `platform` ve `metrology` ilgili kurumun terim veya bağlam için başvuru kaynağı olduğunu gösterir. `spoken`, `office`, `legal`, `software`, `engineering` ve `abbreviation` editoryal katkılardır. Kaynak bağlantıları ve kullanım notları `/kaynaklar` sayfasındadır.
- `public/kaynak/tatoeba-talk.txt` son noktalama işaretleri kaldırılan 299 konuşma kalıbını, `public/kaynak/tatoeba-examples.txt` ise anlamla eşleştirilen 89 özgün cümle çiftini içerir. Her iki dil için yazar ve cümle bağlantılarını koruyun. Kaynak [ManyThings](https://www.manythings.org/anki/) üzerinden alınan 13 Şubat 2026 tarihli `tur-eng.zip` arşividir (SHA-256 `ba3f28044f920aa8cd8239f7cced0d5eb7c326071185ad1343cb3be15d05306b`).

Yeni kayıt ekledikten sonra `cargo run --release --bin prepare-lexicon && cargo test --release` ile arşivi yeniden oluşturup her kaydın iki yönde de bulunabildiğini ve örneklerin doğru karşılığa bağlı olduğunu denetleyin.

## Mesleki terimler ve kalıplar (v7-expressions)

`src/sources.rs` sürüme sabitlenen seçkileri okur. `cargo test --release` her satıra ait anlamın aynı kayıt numarasıyla her iki yönde bulunduğunu denetler. Sütunları sekmeyle ayırın. Yalnızca iki dildeki karşılığı birlikte bulunan örnekleri ekleyin.

- `data/professional/editorial.tsv` öbek fiil, deyim ve ticari yazışma kalıplarını içerir. Satırlarda İngilizce, Türkçe, kategori ve varsa iki örnek bulunur. Var olan bir anlama örnek eklenirken özgün kayıt numarası ve öncelikli karşılık korunur.
- `data/professional/microsoft.tsv`, [Microsoft Terminology Collection](https://learn.microsoft.com/en-us/globalization/reference/microsoft-terminology) içindeki 6 Kasım 2024 tarihli `TURKISH.tbx` dosyasından seçilen terim çiftlerini içerir. SHA-256 özeti `953389e4ef83087413850c42dc8c7264326910938e2f981bec88a8a9fea46efc`. İngilizce ve Türkçe terimler aynı `termEntry` kaydından alınmıştır. Tanımlar aktarılmadı. Terim listesinin kaynağı Microsoft Corporation’dır. [Microsoft veri kartı](https://huggingface.co/datasets/microsoft/ms_terms) ve [Microsoft Public License](public/kaynak/ms-pl.txt) ile birlikte kayıt kimliklerini koruyun.
- `data/professional/wikidata.tsv` [Vikiveri](https://www.wikidata.org/wiki/Wikidata:Licensing) kimlikleriyle eşleştirilmiş başlıkları içerir. [1 Aralık 2026 tarihli Wikimedia dökümünde](https://dumps.wikimedia.org/trwiki/20261201/) Türkçe başlıkların İngilizce dil bağlantıları ve konu kategorileri birlikte incelendi. Metinler veya tanımlar kopyalanmadı. Başlıklarda büyük harf düzenlemeleri yapıldı. Son sütun CC0 kapsamındaki kavramın Q kimliğidir.
- `public/kaynak/tatoeba-daily.txt` ve `public/kaynak/tatoeba-trade.txt`, yukarıda belirtilen ManyThings arşivindeki seçili konuşma ve iş kalıplarını içerir. Sondaki noktalama işareti kaldırılmıştır. Her iki dilde cümle numarası ve katkıcı adı CC BY 2.0 Fransa atfı için dosyada tutulur. Özgün cümle bağlantısı `https://tatoeba.org/en/sentences/show/{id}` biçimindedir.

Seçki hazırlanırken yazım, biçim ve tekrar denetimlerine ek olarak çok dilli MiniLM ve LaBSE ile anlam yakınlığı kontrol edildi. Bunlar otomatik ön eleme araçlarıdır. Her kayıt bir alan uzmanı tarafından doğrulanmadı. Model dosyaları ve kaynak derlemleri web uygulamasına eklenmez. Kaynak sitelere arama isteği gönderilmez.

Bir ve iki harfli ön eklerde en popüler 16 öneri derleme sırasında hesaplanır. Yeni doğrudan eşleşmeler sözlüğe eklenir, çekimli ve araya zamir giren biçimler aramada çözümlenir. Bu biçimler çeviri sayısını artırmaz.

## Günlük konuşma ve iş İngilizcesi (v8-everyday-business)

[İfade listesi](public/kaynak/ifadeler.txt) sekmeyle ayrılmış beş sütun içerir. İngilizce maddeyi, Türkçe karşılığı, kategoriyi, kullanım alanını ve başvuru kaynağını birlikte kaydedin. Kullanım alanı `daily` veya `work` olabilir. Deyimler `idiom`, öbek fiiller `phrasal`, diğer kalıplar ise alana göre `daily` veya `trade` kategorisindedir. Türkçe çevirileri Tilmaç için hazırladık.

- `loop` kaydı, [In the Loop](https://americanenglish.state.gov/resources/loop) kılavuzundaki bir deyime veya kullanım örneğine gönderme yapar.
- `cambridge` sonrasındaki kod, [Cambridge Dictionary](https://dictionary.cambridge.org/dictionary/english/) adresine eklenecek madde yoludur. Örneğin [take the minutes](https://dictionary.cambridge.org/dictionary/english/take-the-minutes). Bir kalıbın çekimli biçimi veya kullanıldığı cümle de maddeye örnek olabilir.
- `tatoeba` sonrasındaki iki alan İngilizce örneğin numarası ve katkıcısıdır. [Örnek bağlantısındaki](https://tatoeba.org/en/sentences/show/4502262) sayıyı bu numarayla değiştirin. İngilizce kalıbın cümledeki kişi ve zaman çekimi değişebilir. Kaynak arşiv ve atıf bilgileri v6 bölümündedir.
- `topic` ile başlayanlar, aşağıdaki konuşma ve iş durumları için hazırladığımız özgün kalıplardır. Bağlantılar konuyu ve iletişim amacını gösterir. Derslerden cümle veya sözlük tanımı aktarılmadı.

| Konu kodları | Başvuru kaynakları |
|---|---|
| social, plans, requests | [Haberlere karşılık verme](https://learnenglish.britishcouncil.org/free-resources/speaking/b1/responding-news), [plan değişikliği](https://learnenglish.britishcouncil.org/free-resources/listening/a2/changing-plans), [ricada bulunma](https://learnenglish.britishcouncil.org/free-resources/speaking/b1/asking-favour) |
| food, shopping, travel, routine | [Kafede sipariş](https://learnenglish.britishcouncil.org/free-resources/listening/a1/ordering-cafe), [alışveriş](https://learnenglish.britishcouncil.org/free-resources/listening/a1/shopping-clothes), [ulaşım](https://learnenglish.britishcouncil.org/free-resources/listening/a2/transport-announcements), [günlük işler](https://learnenglish.britishcouncil.org/free-resources/vocabulary/a1-a2/daily-routine-vocabulary-a1-beginner-english-vocabulary-lesson) |
| meeting, agreement, project | [Toplantı yönetimi](https://www.teachingenglish.org.uk/teaching-resources/teaching-adults/english-business/meetings-3-managing-meeting), [görüş bildirme](https://learnenglish.britishcouncil.org/free-resources/speaking/b1/agreeing-disagreeing), [proje toplantısı](https://learnenglish.britishcouncil.org/free-resources/listening/c1/project-management-meeting) |
| calls, video | [Telefonda mesaj bırakma](https://learnenglish.britishcouncil.org/free-resources/listening/a2/leaving-message), [mikrofon](https://support.microsoft.com/en-us/teams/meetings/mute-and-unmute-your-mic-in-microsoft-teams) ve [ekran paylaşımı](https://support.microsoft.com/en-gb/teams/chat/share-your-screen-in-a-chat-in-microsoft-teams) |
| mail, arrangements | [İş yazışmaları](https://learnenglish.britishcouncil.org/free-resources/business/english-emails), [randevu ayarlama](https://learnenglish.britishcouncil.org/free-resources/business/english-emails/unit-5-making-arrangements) |
| negotiate, payment, jobs | [Pazarlık](https://www.teachingenglish.org.uk/teaching-resources/teaching-adults/english-business/negotiations-4-bargaining), [ödeme koşulları](https://www.business.gov.uk/export-from-uk/learn/categories/funding-financing-and-getting-paid/get-paid/decide-when-get-paid-export-orders/), [iş görüşmeleri](https://learnenglish.britishcouncil.org/free-resources/business/youre-hired), [fazla mesai](https://www.acas.org.uk/pay-for-working-extra-hours) |

`cargo test --release` her yeni ifadenin doğrudan çevirisini, ters yöndeki eşleşmesini ve otomatik tamamlama sonucunu kontrol eder. Öneri sırası editoryal tercihtir. Kaynakların tüm İngilizce konuşurlar için bir kullanım sıklığı sıralaması verdiği varsayılmaz.

## Hukuk ve teknik İngilizce (v9-law-tech)

[Seçkideki](public/kaynak/terimler.txt) 1.336 çeviri çiftinin 582’si hukuk, 504’ü mühendislik, 250’si bilişim alanındadır. 1.333 İngilizce madde yenidir. "Breach of contract", "give notice" ve "pressure drop" için birer Türkçe karşılık ekledik. Özgün Türkçe karşılıklar birer çeviri önerisidir. Yargı sistemi ve teknik bağlam çeviriyi etkileyebilir.

- İngilizce adayları [31 başvuru metninde](src/lexicon_data.rs) geçen sözcük dizileriyle karşılaştırdık. "Acceptance of an offer" gibi aynı dizilerde büyük harf, boşluk ve noktalama farklarını göz ardı ettik. "Concluding a contract" gibi çekimli örnekleri sözlükte "conclude a contract" biçiminde gösteriyoruz. Günlük mesleki kullanıma öncelik verdik. Liste istatistiksel bir sıklık sıralaması sunmaz.
- Dosya sekmeyle ayrılmıştır. İlk dört sütun İngilizce, Türkçe, kategori ve sözcük türü kodudur. Son iki sütunda başvuru kaynağının kodu ve kaynakta görülen İngilizce biçim yer alır. Aynı sözcük dizisi için `=` kullanılır. Kaynak bağlantıları `/kaynaklar` sayfasındadır.
- `cargo run --release --bin prepare-lexicon` listeyi yerel sözlüğe ve kelime dizinine ekler. Yeni bir satır eklerken örneği kaynağında kontrol edin. `cargo test --release` kaynak kodu ile alanın uyumunu, çevirinin her iki yönde bulunmasını ve otomatik tamamlama sonucunu kontrol eder.

### Türkçede düzeltme işareti

[TDK’nın açıklamasını](https://tdk.gov.tr/icerik/yazim-kurallari/duzeltme-isareti/) ve [Adalet Bakanlığının âkit maddesini](https://sozluk.adalet.gov.tr/Harf/%C3%82) göz önünde bulundurduk. Yalnızca aynı anlamdaki yazımları [tercih edilen biçimler](data/domains/yazim.txt) listesine ekleyin. Derleme sırasında `src/spelling_normalize.rs` bu sözcüklerin â ve a ile yazılan biçimlerini birleştirir ve kaynak arşivindeki bazı çevirileri doğru anlama taşır. Özgün arşiv korunur.

Arama, öneriler ve ifade listeleri farklı anlamları ayrı tutar. "Vekaletname" ve "vekâletname" tek başlığa ulaşır. "Kar" ve "kâr" aramalarında önce yazılan sözcük gelir, diğerinin çevirisi ayrı bir bağlantıda görünür. Çekimli biçimlerde de belirgin bir düzeltme işareti varsa kökü seçerken korunur.

## 24 alanda terimler ve kalıplar (v10-sectors)

Sözlük 252.556 çeviri çiftinden 292.605 çifte çıktı. [Alan tablosunda](public/kaynak/alan-sayilari.txt) 100.000 çiftlik planın hedefleri ve alınan kayıtlar ayrı sütunlardadır. Bu yayında 28.055 terim, 11.994 kalıp ve kısa cümle olmak üzere 40.049 yeni çift var. Bir madde iki yönde aranabilse de bir kez sayılır. Alan kodları yaklaşık konu etiketleridir. Yayınların alan dağılımı, özellikle eğitim ve sağlıkta, ilk plandaki oranlardan farklıdır.

`src/sources.rs` UTF-8 dosyalarını derleme sırasında okur. İlk üç sütunda İngilizce, Türkçe ve alan numarası bulunur. Sekme ile ayrılmış kaynak dosyaları `/kaynaklar` sayfasından (`src/web/templates.rs`) indirilebilir.

- [Tilmaç seçkisinde](public/kaynak/alanlar.txt) 1.858 çeviri bulunur. Son sütunda 1 terim, 2 fiil veya fiil grubu, 7 ise iletişim kalıbı anlamına gelir. Mesleki işlerden yola çıkarak bir nesneyle kullanılan farklı eylemler için de Türkçe karşılıklar hazırladık. Örneğin `review the lease agreement` ve `terminate the lease agreement` farklı işlemlerdir. Başvuru örnekleri arasında [SKF](https://www.skf.com/binaries/pub12/Images/0901d1968065f1f4-Bearing-preload_tcm_12-299896.pdf), [Kubernetes](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/), [NAIC](https://content.naic.org/glossary-insurance-terms), [IMO](https://www.imo.org/en/ourwork/safety/pages/cargosecuring-default.aspx) ve [FAA](https://www.faa.gov/airports/runway_safety/excursion) yayınları var. Türkçe çevirileri bu kurumlar onaylamadı.
- [DergiPark derleminden](https://huggingface.co/datasets/musapeker/dergipark-tr-en-abstracts/tree/99db31b5de3f6230f1131dc4ff0afdf7b3dc32b7) 19.236 makaleye dayanan 27.223 kısa terim seçildi. Derlem kartındaki yönlendirmeyle yalnızca CC BY (24.856 çift) ve CC BY-SA (2.367 çift) etiketli satırlar kullanıldı. CC BY-SA seçkisi `dergipark-sa.txt` içinde ayrı tutulur. Son sütundaki her `dergi/numara` ikilisi `https://dergipark.org.tr/en/pub/{dergi}/article/{numara}` adresine karşılık gelir. İki makalede birlikte görülen sözcük öbekleri iki kimlik taşır. Büyük harf ve yazım düzenlemeleri yapıldı.
- [Konuşma](public/kaynak/tatoeba-konusma.txt) ve [diğer alanlar](public/kaynak/tatoeba-is-seyahat.txt) için v6 bölümündeki Tatoeba arşivinden 10.814 cümle çifti seçildi. Sondaki noktalama işaretleri kaldırıldı ve bazı Türkçe yazımlar düzeltildi. Her iki cümle numarasını ve katkıcı adını koruyun. Bu cümleler doğrudan aranabilir. Tek kelimenin altında bunlar yerine kısa editoryal kalıplar ve alan terimleri gösterilir.
- [Odoo Community 19.0](https://github.com/odoo/odoo/tree/f45e40046f1e9e43fb5b0f47f48d4941cf7408b9) için [79 çevirinin düzenlenebilir kaynağını](public/kaynak/odoo.txt) ve [lisansını](public/kaynak/odoo-lisans.txt) birlikte saklayın. Çevirmen bilgileri her modülün `addons/{source}/i18n/tr.po` dosyasındadır. [Microsoft](public/kaynak/microsoft-alan.txt) için 31, [Vikiveri](public/kaynak/vikiveri-alan.txt) için 44 madde v7 ile aynı kaynaklardan geldi. Son sütunda özgün kimlikler bulunur.

Çeviri adaylarının seçiminde çok dilli MiniLM ve LaBSE ile anlam yakınlığını, yazım ve tekrar kontrollerini ve örnek incelemelerini kullandık. Bu kontroller alan uzmanı incelemesinin yerini tutmaz. `cargo test --release` alan sayılarını ve her çiftin aynı kayıt numarasıyla iki yönde bulunduğunu sınar. Çeviri ekranında yeni bir alan seçici veya harici veri isteği yoktur. Önerilerde bir ifadenin ikinci veya sonraki sözcüklerinden başlayan aramalar için `inner_prefixes` dizini boşluktan sonraki ilk üç karakterle adayları daraltır, ardından tam ön ek denetlenir.

## 4 Dalgalı Milyon Ölçekli Açık Lisanslı Genişleme (v14-million-expansion)

Sözlük, yalnızca açık lisanslı (CC0, CC BY, CC BY-SA, LGPL v3, Unicode-3.0, MIT) kaynaklardan derlenen ve çapraz sözlük + dilbilimsel doğrulama filtresinden geçirilen 4 genişleme dalgasıyla (`data/packs/*.tsv.zst`, toplam ~8,6 MB Zstandard sıkıştırmalı) **292.605** çiftten **646.673** çifte (**1.293.346 yönlü anlam**, **930.353 benzersiz madde başı**, **509.460 birleşik terim/kalıp**, **36.719 çift dilli örnek**, **71.547 çekim/varyant**) ulaştı.

- **Dalga 1 — Çekirdek ve Sıralama (`w1_*`):** FrequencyWords (MIT/CC) sıklık sıralamasıyla taban arşivdeki 15.379 genel anlam yeniden sıralandı (`money → para, nakit, servet, zenginlik`); Open English WordNet 2024 (CC BY 4.0) ↔ KeNet (CC BY-SA 4.0) ve Kaikki çekirdek kavramları (`+17.057`), Kaikki deyim/öbek fiil + Tatoeba v2026 konuşma ifadeleri (`+60.132`) ve CLDR 48 ölçü birimleri + standart kısaltmalar (`+1.075`) eklendi.
- **Dalga 2 — Sektör, Akademi, Örnekler ve Varyantlar (`w2_*`):** DergiPark açık lisanslı makalelerden katı çift dilli kelime-hizalama ve yazım doğrulamalı CC BY (`+21.559`) ve ayrı tutulan CC BY-SA (`+1.838`) akademik terimler, FAO AGROVOC tarım/çevre/gıda terminolojisi (`+19.398`, CC BY 4.0), Odoo Community 19.0 (LGPL v3) + temizlenmiş OPUS bilişim/yerelleştirme paketleri (`+95.491`), Tatoeba 2026 + SETIMES + MaCoCu CC0 çift dilli örnek cümleleri (`+18.803`) ve kompakt Birleşik Krallık/ABD yazım varyantları + kısaltmalar (`+34.508`) eklendi.
- **Dalga 3 — Kavramlar ve Ansiklopedik Çiftler (`w3_*`):** 2026 Türkçe Vikipedi ↔ İngilizce Vikipedi tam dil bağlantıları (`langlinks`), Vikiveri Q kimlikleri (`CC0`) ve kategori-tabanlı doğrulamayla kavramlar (`+45.730`) ile seçilmiş coğrafya/kurum özel adları (`+8.882`, Katman 5) eklendi.
- **Dalga 4 — İstatistiksel Kolokasyon ve Çok Dilli Pivot (`w4_*`):** Yalnızca açık lisanslı 12 OPUS derlemindeki 4,51 milyon cümleden iki yönlü sözlük-hizalı ve Türkçe çekim/kesme-eki kırıntılarından arındırılmış kolokasyonlar (`+61.358`) ile anlam-hizalı (`sa ≥ 1`) yerli DE/FR/ES/TR Wiktionary pivot + çok kaynaklı / bileşimsel doğrulamalı PanLex CC0 çevirileri (`+21.548`) eklendi.
- **Sıfır çakışma ve sıfır ek Vercel maliyeti:** `src/bin/prepare_lexicon.rs`, mevcut v10 madde başlarını, TDK düzeltme işareti (`yazim.txt`) normalizasyonunu, dışlama listesini (`EXCLUDE`) ve temel `inflections` kök çözümleme tablosunu koruyarak tüm paketleri tek salt-okunur SQLite veritabanına (~285 MB) ~44 saniyede derler. Harici ücretli veritabanı (Neon/Redis/Blob) gerektirmez; `sitemap_terms` üst sınırı (≤ 125.000), 1–3 harfli `short_prefixes` dizini ve `mmap` + sınırlı bağlantı havuzu (≤ 8) sayesinde mevcut Vercel Pro Standart (2 GB RAM / 1 vCPU) konteynerinde < 50 MB RSS bellek ile milisaniye altı yanıt verir.

