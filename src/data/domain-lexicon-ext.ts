import type { SeedPair } from "./seed-lexicon";

/**
 * Multi-domain polysemous TR <-> EN lexicon (N–W polysemous headwords + specialized domain clusters
 * across Medical, Maritime, Logistics, Aviation, Engineering, Academic, Politics, Media, Military,
 * Law, Trade, Computing, Spoken, Idioms, Phrasal Verbs, and Slang).
 */
export const DOMAIN_SEED_PAIRS: SeedPair[] = [
  // ============================================================================
  // 1. POLYSEMOUS ENGLISH HEADWORDS (N–W: NOTE THROUGH WRITE)
  // ============================================================================
  { en: "note", enPos: 1, enIpa: "/nəʊt/", tr: "not", trPos: 1, cat: "common", rank: 1, popularity: 985 },
  { en: "note", enPos: 1, enIpa: "/nəʊt/", tr: "tahvil (borç senedi / bono)", trPos: 1, cat: "trade", rank: 2, popularity: 940 },
  { en: "note", enPos: 1, enIpa: "/nəʊt/", tr: "diplomatik nota", trPos: 1, cat: "politics", rank: 3, popularity: 920, exEn: "The ministry delivered a formal diplomatic note.", exTr: "Bakanlık resmi bir diplomatik nota verdi." },
  { en: "note", enPos: 1, enIpa: "/nəʊt/", tr: "müzik notası", trPos: 1, cat: "media", rank: 4, popularity: 930 },
  { en: "note", enPos: 2, enIpa: "/nəʊt/", tr: "dikkat çekmek (kayda geçirmek)", trPos: 2, cat: "academic", rank: 5, popularity: 950 },

  { en: "notice", enPos: 1, enIpa: "/ˈnəʊtɪs/", tr: "bildirim (ihbar / ihtar)", trPos: 1, cat: "law", rank: 1, popularity: 970, exEn: "Thirty days' written notice is required for termination.", exTr: "Fesih için otuz gün önceden yazılı bildirim gereklidir." },
  { en: "notice", enPos: 1, enIpa: "/ˈnəʊtɪs/", tr: "ihbar süresi", trPos: 1, cat: "trade", rank: 2, popularity: 945 },
  { en: "notice", enPos: 1, enIpa: "/ˈnəʊtɪs/", tr: "duyuru (ilan)", trPos: 1, cat: "common", rank: 3, popularity: 965 },
  { en: "notice", enPos: 2, enIpa: "/ˈnəʊtɪs/", tr: "fark etmek", trPos: 2, cat: "common", rank: 4, popularity: 980 },

  { en: "object", enPos: 1, enIpa: "/ˈɒbdʒɪkt/", tr: "nesne", trPos: 1, cat: "comp", rank: 1, popularity: 980 },
  { en: "object", enPos: 1, enIpa: "/ˈɒbdʒɪkt/", tr: "amaç (sözleşme konusu)", trPos: 1, cat: "law", rank: 2, popularity: 930 },
  { en: "object", enPos: 2, enIpa: "/əbˈdʒekt/", tr: "itiraz etmek", trPos: 2, cat: "law", rank: 3, popularity: 960, exEn: "Defense counsel objected to the leading question.", exTr: "Savunma avukatı yönlendirici soruya itiraz etti." },

  { en: "output", enPos: 1, enIpa: "/ˈaʊtpʊt/", tr: "çıktı", trPos: 1, cat: "comp", rank: 1, popularity: 975 },
  { en: "output", enPos: 1, enIpa: "/ˈaʊtpʊt/", tr: "üretim çıktısı (hasıla)", trPos: 1, cat: "trade", rank: 2, popularity: 955 },
  { en: "output", enPos: 1, enIpa: "/ˈaʊtpʊt/", tr: "çıkış gücü", trPos: 1, cat: "eng", rank: 3, popularity: 930 },

  { en: "pass", enPos: 2, enIpa: "/pɑːs/", tr: "geçmek", trPos: 2, cat: "common", rank: 1, popularity: 990, exEn: "All unit and integration tests passed.", exTr: "Tüm birim ve entegrasyon testleri geçti." },
  { en: "pass", enPos: 2, enIpa: "/pɑːs/", tr: "yasalaşmak (meclisten geçmek)", trPos: 2, cat: "politics", rank: 2, popularity: 950 },
  { en: "pass", enPos: 1, enIpa: "/pɑːs/", tr: "giriş kartı (biniş kartı / geçiş izni)", trPos: 1, cat: "aviation", rank: 3, popularity: 955 },
  { en: "pass", enPos: 1, enIpa: "/pɑːs/", tr: "derleyici geçişi", trPos: 1, cat: "comp", rank: 4, popularity: 905 },

  { en: "party", enPos: 1, enIpa: "/ˈpɑːti/", tr: "taraf (sözleşme / dava tarafı)", trPos: 1, cat: "law", rank: 1, popularity: 980, exEn: "Neither party may assign its rights without consent.", exTr: "Hiçbir taraf muvafakat olmaksızın haklarını devredemez." },
  { en: "party", enPos: 1, enIpa: "/ˈpɑːti/", tr: "siyasi parti", trPos: 1, cat: "politics", rank: 2, popularity: 975 },
  { en: "party", enPos: 1, enIpa: "/ˈpɑːti/", tr: "davet (kutlama / parti)", trPos: 1, cat: "daily", rank: 3, popularity: 970 },
  { en: "third party", enPos: 1, enIpa: "/ˌθɜːd ˈpɑːti/", tr: "üçüncü taraf (üçüncü şahıs)", trPos: 1, cat: "law", rank: 1, popularity: 960 },

  { en: "pay", enPos: 2, enIpa: "/peɪ/", tr: "ödemek", trPos: 2, cat: "common", rank: 1, popularity: 992, exEn: "Customers can pay in either lira or dollars.", exTr: "Müşteriler lira veya dolar cinsinden ödeyebilir." },
  { en: "pay", enPos: 1, enIpa: "/peɪ/", tr: "ücret (maaş)", trPos: 1, cat: "trade", rank: 2, popularity: 965 },

  { en: "perform", enPos: 2, enIpa: "/pəˈfɔːm/", tr: "gerçekleştirmek (ifa etmek)", trPos: 2, cat: "law", rank: 1, popularity: 965 },
  { en: "perform", enPos: 2, enIpa: "/pəˈfɔːm/", tr: "performans göstermek", trPos: 2, cat: "comp", rank: 2, popularity: 960 },
  { en: "perform", enPos: 2, enIpa: "/pəˈfɔːm/", tr: "sahnelemek (icra etmek)", trPos: 2, cat: "media", rank: 3, popularity: 945 },

  { en: "place", enPos: 1, enIpa: "/pleɪs/", tr: "yer (mekân)", trPos: 1, cat: "common", rank: 1, popularity: 990 },
  { en: "place", enPos: 2, enIpa: "/pleɪs/", tr: "yerleştirmek (koymak)", trPos: 2, cat: "general", rank: 2, popularity: 970 },
  { en: "place", enPos: 2, enIpa: "/pleɪs/", tr: "vermek (sipariş / borsa emri iletmek)", trPos: 2, cat: "trade", rank: 3, popularity: 955, exEn: "The broker placed a limit order at market open.", exTr: "Aracı kurum piyasa açılışında limitli emir verdi." },

  { en: "plant", enPos: 1, enIpa: "/plɑːnt/", tr: "tesis (üretim fabrikası)", trPos: 1, cat: "eng", rank: 1, popularity: 970 },
  { en: "plant", enPos: 1, enIpa: "/plɑːnt/", tr: "enerji santrali", trPos: 1, cat: "eng", rank: 2, popularity: 955 },
  { en: "plant", enPos: 1, enIpa: "/plɑːnt/", tr: "bitki", trPos: 1, cat: "common", rank: 3, popularity: 980 },
  { en: "plant", enPos: 2, enIpa: "/plɑːnt/", tr: "dikmek (ekmek)", trPos: 2, cat: "general", rank: 4, popularity: 945 },

  { en: "pool", enPos: 1, enIpa: "/puːl/", tr: "bağlantı / kaynak havuzu", trPos: 1, cat: "comp", rank: 1, popularity: 965 },
  { en: "pool", enPos: 1, enIpa: "/puːl/", tr: "likidite / fon havuzu", trPos: 1, cat: "trade", rank: 2, popularity: 950 },
  { en: "pool", enPos: 1, enIpa: "/puːl/", tr: "havuz", trPos: 1, cat: "common", rank: 3, popularity: 975 },
  { en: "pool", enPos: 2, enIpa: "/puːl/", tr: "havuzda birleştirmek (ortak kullanmak)", trPos: 2, cat: "trade", rank: 4, popularity: 920 },

  { en: "port", enPos: 1, enIpa: "/pɔːt/", tr: "liman", trPos: 1, cat: "maritime", rank: 1, popularity: 980 },
  { en: "port", enPos: 1, enIpa: "/pɔːt/", tr: "ağ bağlantı noktası (port)", trPos: 1, cat: "comp", rank: 2, popularity: 970, exEn: "The local server listens on port three thousand.", exTr: "Yerel sunucu üç bin numaralı port üzerinden dinleme yapar." },
  { en: "port", enPos: 1, enIpa: "/pɔːt/", tr: "iskele tarafı (geminin sol yanı)", trPos: 1, cat: "maritime", rank: 3, popularity: 915 },
  { en: "port", enPos: 2, enIpa: "/pɔːt/", tr: "uyarlamak (farklı platforma taşımak)", trPos: 2, cat: "comp", rank: 4, popularity: 920 },

  { en: "post", enPos: 1, enIpa: "/pəʊst/", tr: "gönderi (paylaşım)", trPos: 1, cat: "media", rank: 1, popularity: 980 },
  { en: "post", enPos: 1, enIpa: "/pəʊst/", tr: "nöbet yeri (görev makamı)", trPos: 1, cat: "military", rank: 2, popularity: 935 },
  { en: "post", enPos: 2, enIpa: "/pəʊst/", tr: "deftere işlemek (kaydetmek)", trPos: 2, cat: "trade", rank: 3, popularity: 925 },
  { en: "post", enPos: 2, enIpa: "/pəʊst/", tr: "göndermek (yayınlamak)", trPos: 2, cat: "comp", rank: 4, popularity: 970 },

  { en: "power", enPos: 1, enIpa: "/ˈpaʊə(r)/", tr: "güç (elektrik / mekanik enerji)", trPos: 1, cat: "eng", rank: 1, popularity: 985 },
  { en: "power", enPos: 1, enIpa: "/ˈpaʊə(r)/", tr: "iktidar (siyasi erk)", trPos: 1, cat: "politics", rank: 2, popularity: 975 },
  { en: "power", enPos: 1, enIpa: "/ˈpaʊə(r)/", tr: "yetki (hukuki salahiyet)", trPos: 1, cat: "law", rank: 3, popularity: 955 },
  { en: "power of attorney", enPos: 1, enIpa: "/ˈpaʊər əv əˈtɜːni/", tr: "vekaletname", trPos: 1, cat: "law", rank: 1, popularity: 960 },

  { en: "practice", enPos: 1, enIpa: "/ˈpræktɪs/", tr: "uygulama (pratik)", trPos: 1, cat: "common", rank: 1, popularity: 980 },
  { en: "practice", enPos: 1, enIpa: "/ˈpræktɪs/", tr: "mesleki faaliyet (muayenehane / hukuk pratiği)", trPos: 1, cat: "med", rank: 2, popularity: 940 },
  { en: "best practice", enPos: 1, enIpa: "/best ˈpræktɪs/", tr: "en iyi uygulama standardı", trPos: 1, cat: "comp", rank: 1, popularity: 960 },

  { en: "press", enPos: 1, enIpa: "/pres/", tr: "basın", trPos: 1, cat: "media", rank: 1, popularity: 980 },
  { en: "press", enPos: 1, enIpa: "/pres/", tr: "pres tezgâhı (baskı makinesi)", trPos: 1, cat: "eng", rank: 2, popularity: 925 },
  { en: "press", enPos: 2, enIpa: "/pres/", tr: "basmak (baskı uygulamak)", trPos: 2, cat: "common", rank: 3, popularity: 975 },
  { en: "press release", enPos: 1, enIpa: "/ˈpres rɪliːs/", tr: "basın bülteni", trPos: 1, cat: "media", rank: 1, popularity: 955 },

  { en: "pull", enPos: 2, enIpa: "/pʊl/", tr: "çekmek", trPos: 2, cat: "common", rank: 1, popularity: 985 },
  { en: "pull", enPos: 2, enIpa: "/pʊl/", tr: "uzak depodan değişiklikleri çekmek", trPos: 2, cat: "comp", rank: 2, popularity: 965 },
  { en: "pull", enPos: 1, enIpa: "/pʊl/", tr: "torpil (nüfuz / arka)", trPos: 1, cat: "slang", rank: 3, popularity: 900 },

  { en: "push", enPos: 2, enIpa: "/pʊʃ/", tr: "itmek", trPos: 2, cat: "common", rank: 1, popularity: 985 },
  { en: "push", enPos: 2, enIpa: "/pʊʃ/", tr: "kodu uzak depoya göndermek", trPos: 2, cat: "comp", rank: 2, popularity: 965 },
  { en: "push", enPos: 1, enIpa: "/pʊʃ/", tr: "anlık bildirim (satış hamlesi)", trPos: 1, cat: "media", rank: 3, popularity: 930 },

  { en: "put", enPos: 2, enIpa: "/pʊt/", tr: "koymak", trPos: 2, cat: "common", rank: 1, popularity: 990 },
  { en: "put", enPos: 1, enIpa: "/pʊt/", tr: "satım opsiyonu", trPos: 1, cat: "trade", rank: 2, popularity: 915 },

  { en: "raise", enPos: 2, enIpa: "/reɪz/", tr: "artırmak (yükseltmek)", trPos: 2, cat: "common", rank: 1, popularity: 980 },
  { en: "raise", enPos: 2, enIpa: "/reɪz/", tr: "sermaye toplamak (yatırım almak)", trPos: 2, cat: "trade", rank: 2, popularity: 960, exEn: "The startup raised four million dollars in seed funding.", exTr: "Girişim dört milyon dolar tohum yatırım topladı." },
  { en: "raise", enPos: 1, enIpa: "/reɪz/", tr: "maaş zammı", trPos: 1, cat: "trade", rank: 3, popularity: 950 },
  { en: "raise", enPos: 2, enIpa: "/reɪz/", tr: "ileri sürmek (itiraz / soru gündeme getirmek)", trPos: 2, cat: "law", rank: 4, popularity: 940 },

  { en: "range", enPos: 1, enIpa: "/reɪndʒ/", tr: "aralık (değer aralığı)", trPos: 1, cat: "comp", rank: 1, popularity: 975 },
  { en: "range", enPos: 1, enIpa: "/reɪndʒ/", tr: "menzil (atış / uçuş erimi)", trPos: 1, cat: "military", rank: 2, popularity: 955 },
  { en: "range", enPos: 1, enIpa: "/reɪndʒ/", tr: "ürün yelpazesi", trPos: 1, cat: "trade", rank: 3, popularity: 950 },

  { en: "reach", enPos: 2, enIpa: "/riːtʃ/", tr: "ulaşmak (erişmek)", trPos: 2, cat: "common", rank: 1, popularity: 985 },
  { en: "reach", enPos: 1, enIpa: "/riːtʃ/", tr: "erişim kitlesi", trPos: 1, cat: "media", rank: 2, popularity: 945 },

  { en: "record", enPos: 1, enIpa: "/ˈrekɔːd/", tr: "kayıt", trPos: 1, cat: "comp", rank: 1, popularity: 985, exEn: "Each database record carries an immutable timestamp.", exTr: "Her veritabanı kaydı değişmez bir zaman damgası taşır." },
  { en: "record", enPos: 1, enIpa: "/ˈrekɔːd/", tr: "sicil (adli / resmi tutanak)", trPos: 1, cat: "law", rank: 2, popularity: 960 },
  { en: "record", enPos: 1, enIpa: "/ˈrekɔːd/", tr: "rekor", trPos: 1, cat: "general", rank: 3, popularity: 970 },
  { en: "record", enPos: 2, enIpa: "/rɪˈkɔːd/", tr: "kaydetmek", trPos: 2, cat: "media", rank: 4, popularity: 975 },

  { en: "reference", enPos: 1, enIpa: "/ˈrefrəns/", tr: "atıf (kaynakça referansı)", trPos: 1, cat: "academic", rank: 1, popularity: 970 },
  { en: "reference", enPos: 1, enIpa: "/ˈrefrəns/", tr: "bellek başvurusu (işaretçi)", trPos: 1, cat: "comp", rank: 2, popularity: 955 },
  { en: "reference", enPos: 1, enIpa: "/ˈrefrəns/", tr: "referans mektubu", trPos: 1, cat: "trade", rank: 3, popularity: 950 },

  { en: "register", enPos: 2, enIpa: "/ˈredʒɪstə(r)/", tr: "kayıt olmak (tescil ettirmek)", trPos: 2, cat: "common", rank: 1, popularity: 980 },
  { en: "register", enPos: 1, enIpa: "/ˈredʒɪstə(r)/", tr: "resmi sicil (kütük)", trPos: 1, cat: "law", rank: 2, popularity: 945 },
  { en: "register", enPos: 1, enIpa: "/ˈredʒɪstə(r)/", tr: "işlemci yazmacı", trPos: 1, cat: "comp", rank: 3, popularity: 925 },
  { en: "register", enPos: 1, enIpa: "/ˈredʒɪstə(r)/", tr: "dil düzeyi (üslup katmanı)", trPos: 1, cat: "academic", rank: 4, popularity: 915 },

  { en: "relief", enPos: 1, enIpa: "/rɪˈliːf/", tr: "rahatlama", trPos: 1, cat: "common", rank: 1, popularity: 970 },
  { en: "relief", enPos: 1, enIpa: "/rɪˈliːf/", tr: "hukuki çare (yargısal tedbir)", trPos: 1, cat: "law", rank: 2, popularity: 935, exEn: "The claimant sought injunctive relief from the court.", exTr: "Davacı mahkemeden ihtiyati tedbir yoluyla hukuki çare talep etti." },
  { en: "relief", enPos: 1, enIpa: "/rɪˈliːf/", tr: "vergi indirimi (muafiyet)", trPos: 1, cat: "trade", rank: 3, popularity: 925 },
  { en: "relief", enPos: 1, enIpa: "/rɪˈliːf/", tr: "insani yardım", trPos: 1, cat: "politics", rank: 4, popularity: 940 },

  { en: "reserve", enPos: 1, enIpa: "/rɪˈzɜːv/", tr: "ihtiyat akçesi (rezerv)", trPos: 1, cat: "trade", rank: 1, popularity: 965 },
  { en: "reserve", enPos: 1, enIpa: "/rɪˈzɜːv/", tr: "yedek birlik (ihtiyat kuvveti)", trPos: 1, cat: "military", rank: 2, popularity: 930 },
  { en: "reserve", enPos: 2, enIpa: "/rɪˈzɜːv/", tr: "saklı tutmak (ayırmak)", trPos: 2, cat: "law", rank: 3, popularity: 955 },

  { en: "resource", enPos: 1, enIpa: "/rɪˈzɔːs/", tr: "kaynak", trPos: 1, cat: "common", rank: 1, popularity: 985 },
  { en: "resource", enPos: 1, enIpa: "/rɪˈzɔːs/", tr: "sistem kaynağı (bellek / işlemci)", trPos: 1, cat: "comp", rank: 2, popularity: 970 },

  { en: "return", enPos: 2, enIpa: "/rɪˈtɜːn/", tr: "dönmek (iade etmek)", trPos: 2, cat: "common", rank: 1, popularity: 990 },
  { en: "return", enPos: 1, enIpa: "/rɪˈtɜːn/", tr: "yatırım getirisi", trPos: 1, cat: "trade", rank: 2, popularity: 965 },
  { en: "return", enPos: 1, enIpa: "/rɪˈtɜːn/", tr: "vergi beyannamesi", trPos: 1, cat: "trade", rank: 3, popularity: 940 },
  { en: "return", enPos: 1, enIpa: "/rɪˈtɜːn/", tr: "dönüş değeri", trPos: 1, cat: "comp", rank: 4, popularity: 960 },

  { en: "review", enPos: 1, enIpa: "/rɪˈvjuː/", tr: "inceleme (değerlendirme)", trPos: 1, cat: "common", rank: 1, popularity: 980 },
  { en: "review", enPos: 1, enIpa: "/rɪˈvjuː/", tr: "kod incelemesi", trPos: 1, cat: "comp", rank: 2, popularity: 965 },
  { en: "review", enPos: 1, enIpa: "/rɪˈvjuː/", tr: "yargısal denetim", trPos: 1, cat: "law", rank: 3, popularity: 935 },
  { en: "review", enPos: 1, enIpa: "/rɪˈvjuː/", tr: "eleştiri yazısı", trPos: 1, cat: "media", rank: 4, popularity: 930 },

  { en: "right", enPos: 1, enIpa: "/raɪt/", tr: "hak", trPos: 1, cat: "law", rank: 1, popularity: 990, exEn: "Freedom of expression is a constitutional right.", exTr: "İfade özgürlüğü anayasal bir haktır." },
  { en: "right", enPos: 3, enIpa: "/raɪt/", tr: "doğru (haklı)", trPos: 3, cat: "common", rank: 2, popularity: 990 },
  { en: "right", enPos: 1, enIpa: "/raɪt/", tr: "rüçhan hakkı", trPos: 1, cat: "trade", rank: 3, popularity: 910 },

  { en: "rise", enPos: 2, enIpa: "/raɪz/", tr: "yükselmek (artmak)", trPos: 2, cat: "common", rank: 1, popularity: 985 },
  { en: "rise", enPos: 1, enIpa: "/raɪz/", tr: "artış (yükseliş)", trPos: 1, cat: "trade", rank: 2, popularity: 965 },

  { en: "roll", enPos: 1, enIpa: "/rəʊl/", tr: "yalpa (enine eksende yatma)", trPos: 1, cat: "maritime", rank: 1, popularity: 915 },
  { en: "roll", enPos: 1, enIpa: "/rəʊl/", tr: "kanat yatışı (yuvarlanma hareketi)", trPos: 1, cat: "aviation", rank: 2, popularity: 910 },
  { en: "roll", enPos: 1, enIpa: "/rəʊl/", tr: "yoklama / kütük listesi", trPos: 1, cat: "law", rank: 3, popularity: 895 },
  { en: "roll", enPos: 2, enIpa: "/rəʊl/", tr: "yuvarlanmak", trPos: 2, cat: "common", rank: 4, popularity: 960 },

  { en: "root", enPos: 1, enIpa: "/ruːt/", tr: "kök (kelime / bitki kökü)", trPos: 1, cat: "academic", rank: 1, popularity: 975 },
  { en: "root", enPos: 1, enIpa: "/ruːt/", tr: "kök dizin (tam yetkili kullanıcı)", trPos: 1, cat: "comp", rank: 2, popularity: 965 },

  { en: "rule", enPos: 1, enIpa: "/ruːl/", tr: "kural", trPos: 1, cat: "common", rank: 1, popularity: 985 },
  { en: "rule", enPos: 2, enIpa: "/ruːl/", tr: "hükmetmek (karara bağlamak)", trPos: 2, cat: "law", rank: 2, popularity: 955, exEn: "The tribunal ruled in favor of the exporter.", exTr: "Hakem heyeti ihracatçı lehine hükmetti." },
  { en: "rule of law", enPos: 1, enIpa: "/ruːl əv lɔː/", tr: "hukukun üstünlüğü", trPos: 1, cat: "law", rank: 1, popularity: 960 },

  { en: "schedule", enPos: 1, enIpa: "/ˈʃedjuːl/", tr: "takvim (zaman çizelgesi)", trPos: 1, cat: "common", rank: 1, popularity: 980 },
  { en: "schedule", enPos: 1, enIpa: "/ˈʃedjuːl/", tr: "ek cetvel (sözleşme eki)", trPos: 1, cat: "law", rank: 2, popularity: 930 },
  { en: "schedule", enPos: 2, enIpa: "/ˈʃedjuːl/", tr: "zamanlamak (planlamak)", trPos: 2, cat: "comp", rank: 3, popularity: 960 },

  { en: "screen", enPos: 1, enIpa: "/skriːn/", tr: "ekran", trPos: 1, cat: "comp", rank: 1, popularity: 985 },
  { en: "screen", enPos: 2, enIpa: "/skriːn/", tr: "taramak (ön elemeden geçirmek)", trPos: 2, cat: "med", rank: 2, popularity: 940 },
  { en: "screen", enPos: 1, enIpa: "/skriːn/", tr: "elek (süzgeç)", trPos: 1, cat: "eng", rank: 3, popularity: 905 },

  { en: "seal", enPos: 1, enIpa: "/siːl/", tr: "resmi mühür", trPos: 1, cat: "law", rank: 1, popularity: 945 },
  { en: "seal", enPos: 1, enIpa: "/siːl/", tr: "sızdırmazlık contası (keçe)", trPos: 1, cat: "eng", rank: 2, popularity: 935 },
  { en: "seal", enPos: 1, enIpa: "/siːl/", tr: "gümrük kurşun mührü", trPos: 1, cat: "logistics", rank: 3, popularity: 920 },

  { en: "section", enPos: 1, enIpa: "/ˈsekʃn/", tr: "bölüm (kısım)", trPos: 1, cat: "common", rank: 1, popularity: 980 },
  { en: "section", enPos: 1, enIpa: "/ˈsekʃn/", tr: "kanun maddesi (fıkra)", trPos: 1, cat: "law", rank: 2, popularity: 945 },
  { en: "section", enPos: 1, enIpa: "/ˈsekʃn/", tr: "kesit", trPos: 1, cat: "eng", rank: 3, popularity: 930 },

  { en: "sense", enPos: 1, enIpa: "/sens/", tr: "anlam (sözcük anlamı)", trPos: 1, cat: "academic", rank: 1, popularity: 975 },
  { en: "sense", enPos: 1, enIpa: "/sens/", tr: "duyu (his)", trPos: 1, cat: "common", rank: 2, popularity: 980 },
  { en: "sense", enPos: 2, enIpa: "/sens/", tr: "algılamak (sezmek)", trPos: 2, cat: "eng", rank: 3, popularity: 935 },

  { en: "serve", enPos: 2, enIpa: "/sɜːv/", tr: "hizmet vermek", trPos: 2, cat: "common", rank: 1, popularity: 985 },
  { en: "serve", enPos: 2, enIpa: "/sɜːv/", tr: "tebliğ etmek (resmi evrak ulaştırmak)", trPos: 2, cat: "law", rank: 2, popularity: 940 },
  { en: "serve", enPos: 2, enIpa: "/sɜːv/", tr: "sunmak (içerik / yanıt döndürmek)", trPos: 2, cat: "comp", rank: 3, popularity: 960 },
  { en: "serve", enPos: 2, enIpa: "/sɜːv/", tr: "askerlik görevini yapmak", trPos: 2, cat: "military", rank: 4, popularity: 925 },

  { en: "service", enPos: 1, enIpa: "/ˈsɜːvɪs/", tr: "hizmet", trPos: 1, cat: "common", rank: 1, popularity: 990 },
  { en: "service", enPos: 1, enIpa: "/ˈsɜːvɪs/", tr: "arka plan servisi (mikroservis)", trPos: 1, cat: "comp", rank: 2, popularity: 970 },
  { en: "service", enPos: 1, enIpa: "/ˈsɜːvɪs/", tr: "tebligat", trPos: 1, cat: "law", rank: 3, popularity: 935 },
  { en: "service", enPos: 1, enIpa: "/ˈsɜːvɪs/", tr: "periyodik bakım", trPos: 1, cat: "eng", rank: 4, popularity: 950 },

  { en: "share", enPos: 2, enIpa: "/ʃeə(r)/", tr: "paylaşmak", trPos: 2, cat: "common", rank: 1, popularity: 990 },
  { en: "share", enPos: 1, enIpa: "/ʃeə(r)/", tr: "hisse senedi (pay)", trPos: 1, cat: "trade", rank: 2, popularity: 975 },
  { en: "market share", enPos: 1, enIpa: "/ˈmɑːkɪt ʃeə(r)/", tr: "pazar payı", trPos: 1, cat: "trade", rank: 1, popularity: 960 },

  { en: "shift", enPos: 1, enIpa: "/ʃɪft/", tr: "vardiya", trPos: 1, cat: "eng", rank: 1, popularity: 970 },
  { en: "shift", enPos: 1, enIpa: "/ʃɪft/", tr: "kayma (yön değişimi)", trPos: 1, cat: "general", rank: 2, popularity: 965 },
  { en: "shift", enPos: 1, enIpa: "/ʃɪft/", tr: "bit kaydırma işlemi", trPos: 1, cat: "comp", rank: 3, popularity: 920 },

  { en: "show", enPos: 2, enIpa: "/ʃəʊ/", tr: "göstermek", trPos: 2, cat: "common", rank: 1, popularity: 990 },
  { en: "show", enPos: 1, enIpa: "/ʃəʊ/", tr: "program (gösteri / dizi)", trPos: 1, cat: "media", rank: 2, popularity: 975 },
  { en: "show", enPos: 1, enIpa: "/ʃəʊ/", tr: "ticaret fuarı", trPos: 1, cat: "trade", rank: 3, popularity: 930 },

  { en: "side", enPos: 1, enIpa: "/saɪd/", tr: "taraf (yan)", trPos: 1, cat: "common", rank: 1, popularity: 985 },
  { en: "side effect", enPos: 1, enIpa: "/ˈsaɪd ɪfekt/", tr: "yan etki", trPos: 1, cat: "med", rank: 1, popularity: 965, exEn: "Drowsiness is a common side effect of antihistamines.", exTr: "Uyku hali antihistaminiklerin yaygın bir yan etkisidir." },
  { en: "side effect", enPos: 1, enIpa: "/ˈsaɪd ɪfekt/", tr: "yan etki (durum değiştiren fonksiyon etkisi)", trPos: 1, cat: "comp", rank: 2, popularity: 940 },

  { en: "sign", enPos: 2, enIpa: "/saɪn/", tr: "imzalamak", trPos: 2, cat: "law", rank: 1, popularity: 985 },
  { en: "sign", enPos: 1, enIpa: "/saɪn/", tr: "tabela (işaret)", trPos: 1, cat: "common", rank: 2, popularity: 980 },
  { en: "sign", enPos: 1, enIpa: "/saɪn/", tr: "klinik bulgu (belirti)", trPos: 1, cat: "med", rank: 3, popularity: 940 },

  { en: "slip", enPos: 2, enIpa: "/slɪp/", tr: "kaymak", trPos: 2, cat: "common", rank: 1, popularity: 965 },
  { en: "slip", enPos: 1, enIpa: "/slɪp/", tr: "fiş (makbuz / dekont)", trPos: 1, cat: "trade", rank: 2, popularity: 940 },
  { en: "slip", enPos: 1, enIpa: "/slɪp/", tr: "çekek yeri (gemi kızağı)", trPos: 1, cat: "maritime", rank: 3, popularity: 880 },

  { en: "source", enPos: 1, enIpa: "/sɔːs/", tr: "kaynak", trPos: 1, cat: "common", rank: 1, popularity: 985 },
  { en: "source", enPos: 1, enIpa: "/sɔːs/", tr: "kaynak kodu", trPos: 1, cat: "comp", rank: 2, popularity: 975 },
  { en: "source", enPos: 1, enIpa: "/sɔːs/", tr: "haber kaynağı", trPos: 1, cat: "media", rank: 3, popularity: 955 },
  { en: "source", enPos: 2, enIpa: "/sɔːs/", tr: "tedarik etmek", trPos: 2, cat: "logistics", rank: 4, popularity: 940 },

  { en: "space", enPos: 1, enIpa: "/speɪs/", tr: "alan (boşluk)", trPos: 1, cat: "common", rank: 1, popularity: 985 },
  { en: "space", enPos: 1, enIpa: "/speɪs/", tr: "uzay", trPos: 1, cat: "aviation", rank: 2, popularity: 975 },
  { en: "space", enPos: 1, enIpa: "/speɪs/", tr: "disk / bellek alanı", trPos: 1, cat: "comp", rank: 3, popularity: 960 },

  { en: "split", enPos: 2, enIpa: "/splɪt/", tr: "bölmek (ayırmak)", trPos: 2, cat: "common", rank: 1, popularity: 975 },
  { en: "split", enPos: 1, enIpa: "/splɪt/", tr: "hisse bölünmesi", trPos: 1, cat: "trade", rank: 2, popularity: 925 },

  { en: "spot", enPos: 1, enIpa: "/spɒt/", tr: "nokta (yer)", trPos: 1, cat: "common", rank: 1, popularity: 975 },
  { en: "spot", enPos: 3, enIpa: "/spɒt/", tr: "spot (peşin ve anlık teslimli)", trPos: 3, cat: "trade", rank: 2, popularity: 950 },
  { en: "spot", enPos: 1, enIpa: "/spɒt/", tr: "reklam spotu", trPos: 1, cat: "media", rank: 3, popularity: 925 },
  { en: "spot", enPos: 2, enIpa: "/spɒt/", tr: "fark etmek (saptamak)", trPos: 2, cat: "general", rank: 4, popularity: 950 },

  { en: "spread", enPos: 2, enIpa: "/spred/", tr: "yayılmak", trPos: 2, cat: "common", rank: 1, popularity: 975 },
  { en: "spread", enPos: 1, enIpa: "/spred/", tr: "alım-satım makası (kur farkı aralığı)", trPos: 1, cat: "trade", rank: 2, popularity: 950, exEn: "High liquidity keeps the bid-ask spread narrow.", exTr: "Yüksek likidite alış-satış makasını dar tutar." },
  { en: "spread", enPos: 1, enIpa: "/spred/", tr: "karşılıklı çift sayfa tasarımı", trPos: 1, cat: "media", rank: 3, popularity: 895 },

  { en: "stack", enPos: 1, enIpa: "/stæk/", tr: "yığın (veri yapısı / teknoloji yığını)", trPos: 1, cat: "comp", rank: 1, popularity: 970 },
  { en: "stack", enPos: 1, enIpa: "/stæk/", tr: "gemi bacası", trPos: 1, cat: "maritime", rank: 2, popularity: 885 },
  { en: "stack", enPos: 2, enIpa: "/stæk/", tr: "istiflemek", trPos: 2, cat: "logistics", rank: 3, popularity: 935 },

  { en: "stage", enPos: 1, enIpa: "/steɪdʒ/", tr: "aşama (evre)", trPos: 1, cat: "common", rank: 1, popularity: 980 },
  { en: "stage", enPos: 1, enIpa: "/steɪdʒ/", tr: "sahne", trPos: 1, cat: "media", rank: 2, popularity: 970 },
  { en: "stage", enPos: 1, enIpa: "/steɪdʒ/", tr: "roket / türbin kademesi", trPos: 1, cat: "aviation", rank: 3, popularity: 920 },

  { en: "stand", enPos: 2, enIpa: "/stænd/", tr: "ayakta durmak", trPos: 2, cat: "common", rank: 1, popularity: 985 },
  { en: "stand", enPos: 1, enIpa: "/stænd/", tr: "tutum (siyasi duruş)", trPos: 1, cat: "politics", rank: 2, popularity: 945 },
  { en: "stand", enPos: 1, enIpa: "/stænd/", tr: "tanık kürsüsü", trPos: 1, cat: "law", rank: 3, popularity: 925 },
  { en: "stand", enPos: 1, enIpa: "/stænd/", tr: "fuar standı", trPos: 1, cat: "trade", rank: 4, popularity: 940 },

  { en: "state", enPos: 1, enIpa: "/steɪt/", tr: "durum (uygulama durumu)", trPos: 1, cat: "comp", rank: 1, popularity: 980 },
  { en: "state", enPos: 1, enIpa: "/steɪt/", tr: "devlet (eyalet)", trPos: 1, cat: "politics", rank: 2, popularity: 985 },
  { en: "state", enPos: 2, enIpa: "/steɪt/", tr: "belirtmek (ifade etmek)", trPos: 2, cat: "law", rank: 3, popularity: 965 },

  { en: "statement", enPos: 1, enIpa: "/ˈsteɪtmənt/", tr: "açıklama (resmi beyan)", trPos: 1, cat: "politics", rank: 1, popularity: 980 },
  { en: "statement", enPos: 1, enIpa: "/ˈsteɪtmənt/", tr: "hesap özeti (ekstre)", trPos: 1, cat: "trade", rank: 2, popularity: 965 },
  { en: "statement", enPos: 1, enIpa: "/ˈsteɪtmənt/", tr: "programlama deyimi (komut)", trPos: 1, cat: "comp", rank: 3, popularity: 945 },

  { en: "stock", enPos: 1, enIpa: "/stɒk/", tr: "stok (envanter)", trPos: 1, cat: "logistics", rank: 1, popularity: 980 },
  { en: "stock", enPos: 1, enIpa: "/stɒk/", tr: "hisse senedi", trPos: 1, cat: "trade", rank: 2, popularity: 980 },
  { en: "out of stock", enPos: 7, enIpa: "/aʊt əv stɒk/", tr: "stokta tükenmiş", trPos: 3, cat: "trade", rank: 1, popularity: 955 },

  { en: "store", enPos: 1, enIpa: "/stɔː(r)/", tr: "mağaza", trPos: 1, cat: "trade", rank: 1, popularity: 985 },
  { en: "store", enPos: 1, enIpa: "/stɔː(r)/", tr: "veri deposu", trPos: 1, cat: "comp", rank: 2, popularity: 965 },
  { en: "store", enPos: 2, enIpa: "/stɔː(r)/", tr: "saklamak (depolamak)", trPos: 2, cat: "logistics", rank: 3, popularity: 970 },

  { en: "strike", enPos: 1, enIpa: "/straɪk/", tr: "grev", trPos: 1, cat: "politics", rank: 1, popularity: 965 },
  { en: "strike", enPos: 1, enIpa: "/straɪk/", tr: "hava / füze harekâtı (vuruş)", trPos: 1, cat: "military", rank: 2, popularity: 950 },
  { en: "strike", enPos: 1, enIpa: "/straɪk/", tr: "opsiyon kullanım fiyatı", trPos: 1, cat: "trade", rank: 3, popularity: 915 },
  { en: "strike", enPos: 2, enIpa: "/straɪk/", tr: "tutanaktan çıkarmak (iptal etmek)", trPos: 2, cat: "law", rank: 4, popularity: 905 },

  { en: "string", enPos: 1, enIpa: "/strɪŋ/", tr: "dizge (metin karakter dizisi)", trPos: 1, cat: "comp", rank: 1, popularity: 975 },
  { en: "string", enPos: 1, enIpa: "/strɪŋ/", tr: "ip (tel)", trPos: 1, cat: "common", rank: 2, popularity: 960 },

  { en: "structure", enPos: 1, enIpa: "/ˈstrʌktʃə(r)/", tr: "yapı", trPos: 1, cat: "eng", rank: 1, popularity: 980 },
  { en: "structure", enPos: 1, enIpa: "/ˈstrʌktʃə(r)/", tr: "veri yapısı", trPos: 1, cat: "comp", rank: 2, popularity: 970 },
  { en: "structure", enPos: 2, enIpa: "/ˈstrʌktʃə(r)/", tr: "yapılandırmak", trPos: 2, cat: "trade", rank: 3, popularity: 945 },

  { en: "subject", enPos: 1, enIpa: "/ˈsʌbdʒɪkt/", tr: "konu (ders)", trPos: 1, cat: "academic", rank: 1, popularity: 980 },
  { en: "subject", enPos: 1, enIpa: "/ˈsʌbdʒɪkt/", tr: "katılımcı denek", trPos: 1, cat: "med", rank: 2, popularity: 935 },
  { en: "subject to", enPos: 7, enIpa: "/ˈsʌbdʒɪkt tuː/", tr: "-e tabi (koşuluna bağlı)", trPos: 3, cat: "law", rank: 1, popularity: 960 },

  { en: "suit", enPos: 1, enIpa: "/suːt/", tr: "hukuk davası", trPos: 1, cat: "law", rank: 1, popularity: 960 },
  { en: "suit", enPos: 1, enIpa: "/suːt/", tr: "takım elbise", trPos: 1, cat: "common", rank: 2, popularity: 970 },
  { en: "suit", enPos: 2, enIpa: "/suːt/", tr: "uygun gelmek (yakışmak)", trPos: 2, cat: "daily", rank: 3, popularity: 955 },

  { en: "supply", enPos: 1, enIpa: "/səˈplaɪ/", tr: "arz", trPos: 1, cat: "trade", rank: 1, popularity: 980 },
  { en: "supply", enPos: 1, enIpa: "/səˈplaɪ/", tr: "ikmal (tedarik)", trPos: 1, cat: "logistics", rank: 2, popularity: 965 },
  { en: "supply", enPos: 1, enIpa: "/səˈplaɪ/", tr: "güç beslemesi", trPos: 1, cat: "eng", rank: 3, popularity: 940 },

  { en: "support", enPos: 1, enIpa: "/səˈpɔːt/", tr: "destek", trPos: 1, cat: "common", rank: 1, popularity: 985 },
  { en: "support", enPos: 1, enIpa: "/səˈpɔːt/", tr: "mesnet (taşıyıcı ayak)", trPos: 1, cat: "eng", rank: 2, popularity: 925 },
  { en: "support", enPos: 1, enIpa: "/səˈpɔːt/", tr: "nafaka (bakım yükümlülüğü)", trPos: 1, cat: "law", rank: 3, popularity: 915 },

  { en: "switch", enPos: 1, enIpa: "/swɪtʃ/", tr: "şalter (anahtar)", trPos: 1, cat: "eng", rank: 1, popularity: 965 },
  { en: "switch", enPos: 1, enIpa: "/swɪtʃ/", tr: "ağ anahtarı", trPos: 1, cat: "comp", rank: 2, popularity: 960 },
  { en: "switch", enPos: 2, enIpa: "/swɪtʃ/", tr: "geçiş yapmak (değiştirmek)", trPos: 2, cat: "common", rank: 3, popularity: 975 },

  { en: "table", enPos: 1, enIpa: "/ˈteɪbl/", tr: "tablo (veri tablosu)", trPos: 1, cat: "comp", rank: 1, popularity: 985 },
  { en: "table", enPos: 1, enIpa: "/ˈteɪbl/", tr: "masa", trPos: 1, cat: "common", rank: 2, popularity: 990 },
  { en: "table", enPos: 2, enIpa: "/ˈteɪbl/", tr: "gündeme sunmak (müzakereye açmak)", trPos: 2, cat: "politics", rank: 3, popularity: 910 },

  { en: "tag", enPos: 1, enIpa: "/tæɡ/", tr: "etiket (işaretleme etiketi)", trPos: 1, cat: "comp", rank: 1, popularity: 970 },
  { en: "tag", enPos: 1, enIpa: "/tæɡ/", tr: "fiyat etiketi", trPos: 1, cat: "trade", rank: 2, popularity: 955 },

  { en: "target", enPos: 1, enIpa: "/ˈtɑːɡɪt/", tr: "hedef", trPos: 1, cat: "military", rank: 1, popularity: 980 },
  { en: "target", enPos: 1, enIpa: "/ˈtɑːɡɪt/", tr: "satış / büyüme hedefi", trPos: 1, cat: "trade", rank: 2, popularity: 970 },
  { en: "target", enPos: 1, enIpa: "/ˈtɑːɡɪt/", tr: "derleme hedefi", trPos: 1, cat: "comp", rank: 3, popularity: 940 },

  { en: "tie", enPos: 2, enIpa: "/taɪ/", tr: "bağlamak", trPos: 2, cat: "common", rank: 1, popularity: 970 },
  { en: "tie", enPos: 1, enIpa: "/taɪ/", tr: "beraberlik (eşit oy)", trPos: 1, cat: "politics", rank: 2, popularity: 935 },
  { en: "tie", enPos: 1, enIpa: "/taɪ/", tr: "diplomatik / ekonomik bağ", trPos: 1, cat: "politics", rank: 3, popularity: 945 },

  { en: "title", enPos: 1, enIpa: "/ˈtaɪtl/", tr: "başlık", trPos: 1, cat: "media", rank: 1, popularity: 985 },
  { en: "title", enPos: 1, enIpa: "/ˈtaɪtl/", tr: "mülkiyet hakkı (tapu senedi)", trPos: 1, cat: "law", rank: 2, popularity: 950, exEn: "Clean title transferred upon closing.", exTr: "Kapanışta takyidatsız mülkiyet hakkı devredildi." },
  { en: "title", enPos: 1, enIpa: "/ˈtaɪtl/", tr: "görev unvanı", trPos: 1, cat: "trade", rank: 3, popularity: 960 },

  { en: "token", enPos: 1, enIpa: "/ˈtəʊkən/", tr: "kimlik doğrulama belirteci (dil birimi)", trPos: 1, cat: "comp", rank: 1, popularity: 975 },
  { en: "token", enPos: 3, enIpa: "/ˈtəʊkən/", tr: "sembolik (göstermelik)", trPos: 3, cat: "general", rank: 2, popularity: 920 },

  { en: "track", enPos: 2, enIpa: "/træk/", tr: "takip etmek (izlemek)", trPos: 2, cat: "logistics", rank: 1, popularity: 980 },
  { en: "track", enPos: 1, enIpa: "/træk/", tr: "ray hattı", trPos: 1, cat: "eng", rank: 2, popularity: 945 },
  { en: "track", enPos: 1, enIpa: "/træk/", tr: "ses kanalı (parça)", trPos: 1, cat: "media", rank: 3, popularity: 950 },

  { en: "trade", enPos: 1, enIpa: "/treɪd/", tr: "ticaret", trPos: 1, cat: "trade", rank: 1, popularity: 990 },
  { en: "trade", enPos: 1, enIpa: "/treɪd/", tr: "alım-satım işlemi", trPos: 1, cat: "trade", rank: 2, popularity: 965 },
  { en: "trade", enPos: 1, enIpa: "/treɪd/", tr: "zanaat (meslek kolu)", trPos: 1, cat: "general", rank: 3, popularity: 930 },

  { en: "transfer", enPos: 1, enIpa: "/ˈtrænsfɜː(r)/", tr: "aktarım (veri / yolcu transferi)", trPos: 1, cat: "logistics", rank: 1, popularity: 980 },
  { en: "transfer", enPos: 1, enIpa: "/ˈtrænsfɜː(r)/", tr: "para transferi (havale)", trPos: 1, cat: "trade", rank: 2, popularity: 975 },
  { en: "transfer", enPos: 1, enIpa: "/ˈtrænsfɜː(r)/", tr: "devir (temlik)", trPos: 1, cat: "law", rank: 3, popularity: 955 },

  { en: "trial", enPos: 1, enIpa: "/ˈtraɪəl/", tr: "yargılama (duruşma)", trPos: 1, cat: "law", rank: 1, popularity: 975, exEn: "The trial lasted three weeks before a verdict was reached.", exTr: "Hükme varılmadan önce yargılama üç hafta sürdü." },
  { en: "trial", enPos: 1, enIpa: "/ˈtraɪəl/", tr: "klinik çalışma (ilaç denemesi)", trPos: 1, cat: "med", rank: 2, popularity: 955 },
  { en: "trial", enPos: 1, enIpa: "/ˈtraɪəl/", tr: "deneme sürümü", trPos: 1, cat: "comp", rank: 3, popularity: 965 },

  { en: "trust", enPos: 1, enIpa: "/trʌst/", tr: "güven", trPos: 1, cat: "common", rank: 1, popularity: 985 },
  { en: "trust", enPos: 1, enIpa: "/trʌst/", tr: "emanet fonu (vakıf / yediemin yönetimi)", trPos: 1, cat: "law", rank: 2, popularity: 935 },
  { en: "trust", enPos: 1, enIpa: "/trʌst/", tr: "tröst (tekelci şirketler birliği)", trPos: 1, cat: "trade", rank: 3, popularity: 920 },

  { en: "type", enPos: 1, enIpa: "/taɪp/", tr: "veri tipi", trPos: 1, cat: "comp", rank: 1, popularity: 985 },
  { en: "type", enPos: 1, enIpa: "/taɪp/", tr: "tür (çeşit)", trPos: 1, cat: "common", rank: 2, popularity: 985 },
  { en: "type", enPos: 2, enIpa: "/taɪp/", tr: "klavyeyle yazmak", trPos: 2, cat: "comp", rank: 3, popularity: 965 },

  { en: "unit", enPos: 1, enIpa: "/ˈjuːnɪt/", tr: "birim (ölçü birimi)", trPos: 1, cat: "eng", rank: 1, popularity: 980 },
  { en: "unit", enPos: 1, enIpa: "/ˈjuːnɪt/", tr: "askeri birlik", trPos: 1, cat: "military", rank: 2, popularity: 955 },
  { en: "unit", enPos: 1, enIpa: "/ˈjuːnɪt/", tr: "hastane ünitesi (yoğun bakım servisi)", trPos: 1, cat: "med", rank: 3, popularity: 950 },

  { en: "view", enPos: 1, enIpa: "/vjuː/", tr: "görünüm (arayüz / veritabanı görünümü)", trPos: 1, cat: "comp", rank: 1, popularity: 975 },
  { en: "view", enPos: 1, enIpa: "/vjuː/", tr: "görüş (kanaat)", trPos: 1, cat: "politics", rank: 2, popularity: 975 },
  { en: "view", enPos: 1, enIpa: "/vjuː/", tr: "izlenme sayısı", trPos: 1, cat: "media", rank: 3, popularity: 965 },

  { en: "void", enPos: 3, enIpa: "/vɔɪd/", tr: "hükümsüz (batıl / geçersiz)", trPos: 3, cat: "law", rank: 1, popularity: 955, exEn: "Clauses contrary to mandatory law are null and void.", exTr: "Emredici hukuka aykırı hükümler batıl ve hükümsüzdür." },
  { en: "void", enPos: 1, enIpa: "/vɔɪd/", tr: "dönüşsüz tip", trPos: 1, cat: "comp", rank: 2, popularity: 940 },
  { en: "void", enPos: 1, enIpa: "/vɔɪd/", tr: "boşluk (kovuk)", trPos: 1, cat: "eng", rank: 3, popularity: 910 },

  { en: "watch", enPos: 2, enIpa: "/wɒtʃ/", tr: "izlemek", trPos: 2, cat: "common", rank: 1, popularity: 990 },
  { en: "watch", enPos: 1, enIpa: "/wɒtʃ/", tr: "kol saati", trPos: 1, cat: "common", rank: 2, popularity: 975 },
  { en: "watch", enPos: 1, enIpa: "/wɒtʃ/", tr: "seyir vardiyası (gözcülük nöbeti)", trPos: 1, cat: "maritime", rank: 3, popularity: 925 },

  { en: "wave", enPos: 1, enIpa: "/weɪv/", tr: "dalga", trPos: 1, cat: "maritime", rank: 1, popularity: 975 },
  { en: "wave", enPos: 1, enIpa: "/weɪv/", tr: "elektromanyetik / ses dalgası", trPos: 1, cat: "eng", rank: 2, popularity: 955 },
  { en: "wave", enPos: 1, enIpa: "/weɪv/", tr: "salgın dalgası", trPos: 1, cat: "med", rank: 3, popularity: 940 },

  { en: "way", enPos: 1, enIpa: "/weɪ/", tr: "yol (yöntem)", trPos: 1, cat: "common", rank: 1, popularity: 992 },
  { en: "right of way", enPos: 1, enIpa: "/ˌraɪt əv ˈweɪ/", tr: "geçiş üstünlüğü (irtifak hakkı)", trPos: 1, cat: "law", rank: 1, popularity: 935 },

  { en: "weight", enPos: 1, enIpa: "/weɪt/", tr: "ağırlık", trPos: 1, cat: "eng", rank: 1, popularity: 980 },
  { en: "weight", enPos: 1, enIpa: "/weɪt/", tr: "model katsayısı (ağırlık parametresi)", trPos: 1, cat: "comp", rank: 2, popularity: 955 },

  { en: "will", enPos: 1, enIpa: "/wɪl/", tr: "irade", trPos: 1, cat: "common", rank: 1, popularity: 980 },
  { en: "will", enPos: 1, enIpa: "/wɪl/", tr: "vasiyetname", trPos: 1, cat: "law", rank: 2, popularity: 950, exEn: "The notary authenticated the handwritten will.", exTr: "Noter el yazılı vasiyetnameyi tasdik etti." },

  { en: "wire", enPos: 1, enIpa: "/ˈwaɪə(r)/", tr: "tel (iletken kablo)", trPos: 1, cat: "eng", rank: 1, popularity: 965 },
  { en: "wire", enPos: 1, enIpa: "/ˈwaɪə(r)/", tr: "banka havalesi (elektronik transfer)", trPos: 1, cat: "trade", rank: 2, popularity: 955 },
  { en: "wire", enPos: 1, enIpa: "/ˈwaɪə(r)/", tr: "haber ajansı bülteni", trPos: 1, cat: "media", rank: 3, popularity: 910 },
  { en: "wire", enPos: 1, enIpa: "/ˈwaɪə(r)/", tr: "gizli dinleme cihazı", trPos: 1, cat: "slang", rank: 4, popularity: 895 },

  { en: "write", enPos: 2, enIpa: "/raɪt/", tr: "yazmak", trPos: 2, cat: "common", rank: 1, popularity: 992 },
  { en: "write", enPos: 2, enIpa: "/raɪt/", tr: "diske / veritabanına yazmak", trPos: 2, cat: "comp", rank: 2, popularity: 970 },
  { en: "write", enPos: 2, enIpa: "/raɪt/", tr: "sigorta / opsiyon poliçesi düzenlemek", trPos: 2, cat: "trade", rank: 3, popularity: 910 },

  // ============================================================================
  // 2. SPECIALIZED MULTI-DOMAIN CLUSTERS (BALANCING ALL 18 CATEGORIES)
  // ============================================================================

  // --- MEDICAL & HEALTH (med) ---
  { en: "diagnosis", enPos: 1, enIpa: "/ˌdaɪəɡˈnəʊsɪs/", tr: "tanı (teşhis)", trPos: 1, cat: "med", rank: 1, popularity: 965, exEn: "Early diagnosis significantly improves survival rates.", exTr: "Erken tanı sağkalım oranlarını önemli ölçüde artırır." },
  { en: "symptom", enPos: 1, enIpa: "/ˈsɪmptəm/", tr: "belirti (semptom)", trPos: 1, cat: "med", rank: 1, popularity: 965 },
  { en: "prognosis", enPos: 1, enIpa: "/prɒɡˈnəʊsɪs/", tr: "hastalık seyri öngörüsü (prognoz)", trPos: 1, cat: "med", rank: 1, popularity: 920 },
  { en: "chronic", enPos: 3, enIpa: "/ˈkrɒnɪk/", tr: "kronik (süreğen)", trPos: 3, cat: "med", rank: 1, popularity: 950 },
  { en: "triage", enPos: 1, enIpa: "/ˈtriːɑːʒ/", tr: "triyaj (acil öncelik sınıflandırması)", trPos: 1, cat: "med", rank: 1, popularity: 925 },
  { en: "triage", enPos: 1, enIpa: "/ˈtriːɑːʒ/", tr: "hata önceliklendirme", trPos: 1, cat: "comp", rank: 2, popularity: 920 },
  { en: "dosage", enPos: 1, enIpa: "/ˈdəʊsɪdʒ/", tr: "dozaj (kullanım dozu)", trPos: 1, cat: "med", rank: 1, popularity: 940 },
  { en: "inflammation", enPos: 1, enIpa: "/ˌɪnfləˈmeɪʃn/", tr: "iltihaplanma (enflamasyon)", trPos: 1, cat: "med", rank: 1, popularity: 940 },
  { en: "benign", enPos: 3, enIpa: "/bɪˈnaɪn/", tr: "iyi huylu (selim)", trPos: 3, cat: "med", rank: 1, popularity: 925 },
  { en: "malignant", enPos: 3, enIpa: "/məˈlɪɡnənt/", tr: "kötü huylu (habis)", trPos: 3, cat: "med", rank: 1, popularity: 925 },
  { en: "outpatient", enPos: 1, enIpa: "/ˈaʊtpeɪʃnt/", tr: "ayakta tedavi gören hasta", trPos: 1, cat: "med", rank: 1, popularity: 915 },
  { en: "remission", enPos: 1, enIpa: "/rɪˈmɪʃn/", tr: "remisyon (hastalık belirtilerinin gerilemesi)", trPos: 1, cat: "med", rank: 1, popularity: 910 },
  { en: "stroke", enPos: 1, enIpa: "/strəʊk/", tr: "inme (felç)", trPos: 1, cat: "med", rank: 1, popularity: 950 },
  { en: "stroke", enPos: 1, enIpa: "/strəʊk/", tr: "piston kursu (zaman)", trPos: 1, cat: "eng", rank: 2, popularity: 910 },
  { en: "strain", enPos: 1, enIpa: "/streɪn/", tr: "kas zorlanması (suş)", trPos: 1, cat: "med", rank: 1, popularity: 930 },
  { en: "strain", enPos: 1, enIpa: "/streɪn/", tr: "birim şekil değiştirme (gerinim)", trPos: 1, cat: "eng", rank: 2, popularity: 915 },

  // --- MARITIME (maritime) ---
  { en: "berth", enPos: 1, enIpa: "/bɜːθ/", tr: "yanaşma yeri (rıhtım)", trPos: 1, cat: "maritime", rank: 1, popularity: 930, exEn: "The container vessel is waiting for an available berth.", exTr: "Konteyner gemisi boş bir yanaşma yeri bekliyor." },
  { en: "hull", enPos: 1, enIpa: "/hʌl/", tr: "gemi gövdesi (tekne)", trPos: 1, cat: "maritime", rank: 1, popularity: 925 },
  { en: "starboard", enPos: 1, enIpa: "/ˈstɑːbəd/", tr: "sancak tarafı (geminin sağ yanı)", trPos: 1, cat: "maritime", rank: 1, popularity: 920 },
  { en: "bow", enPos: 1, enIpa: "/baʊ/", tr: "pruva (geminin baş kısmı)", trPos: 1, cat: "maritime", rank: 1, popularity: 915 },
  { en: "stern", enPos: 1, enIpa: "/stɜːn/", tr: "pupa (geminin kıç kısmı)", trPos: 1, cat: "maritime", rank: 1, popularity: 915 },
  { en: "ballast", enPos: 1, enIpa: "/ˈbæləst/", tr: "safra (balast suyu)", trPos: 1, cat: "maritime", rank: 1, popularity: 910 },
  { en: "mooring", enPos: 1, enIpa: "/ˈmʊərɪŋ/", tr: "palamar bağlama (demirleme)", trPos: 1, cat: "maritime", rank: 1, popularity: 905 },
  { en: "charter party", enPos: 1, enIpa: "/ˈtʃɑːtə pɑːti/", tr: "navlun sözleşmesi (çarter parti)", trPos: 1, cat: "maritime", rank: 1, popularity: 915 },
  { en: "laytime", enPos: 1, enIpa: "/ˈleɪtaɪm/", tr: "starya süresi (yükleme-boşaltma serbest süresi)", trPos: 1, cat: "maritime", rank: 1, popularity: 895 },
  { en: "seaworthy", enPos: 3, enIpa: "/ˈsiːwɜːði/", tr: "denize elverişli", trPos: 3, cat: "maritime", rank: 1, popularity: 915 },
  { en: "knot", enPos: 1, enIpa: "/nɒt/", tr: "deniz mili hız birimi (knot)", trPos: 1, cat: "maritime", rank: 1, popularity: 930 },
  { en: "manifest", enPos: 1, enIpa: "/ˈmænɪfest/", tr: "yük manifestosu", trPos: 1, cat: "maritime", rank: 1, popularity: 925 },

  // --- LOGISTICS & CUSTOMS (logistics) ---
  { en: "bonded warehouse", enPos: 1, enIpa: "/ˌbɒndɪd ˈweəhaʊs/", tr: "gümrüklü antrepo", trPos: 1, cat: "logistics", rank: 1, popularity: 945, exEn: "Goods remain duty-free while stored in a bonded warehouse.", exTr: "Mallar gümrüklü antrepoda tutulduğu sürece vergiden muaftır." },
  { en: "waybill", enPos: 1, enIpa: "/ˈweɪbɪl/", tr: "sevk irsaliyesi (taşıma senedi)", trPos: 1, cat: "logistics", rank: 1, popularity: 945 },
  { en: "consignment", enPos: 1, enIpa: "/kənˈsaɪnmənt/", tr: "konsinye sevkiyat (gönderi partisi)", trPos: 1, cat: "logistics", rank: 1, popularity: 930 },
  { en: "transshipment", enPos: 1, enIpa: "/trænsˈʃɪpmənt/", tr: "aktarma (transhipment)", trPos: 1, cat: "logistics", rank: 1, popularity: 925 },
  { en: "certificate of origin", enPos: 1, enIpa: "/səˈtɪfɪkət əv ˈɒrɪdʒɪn/", tr: "menşe şahadetnamesi", trPos: 1, cat: "logistics", rank: 1, popularity: 940 },
  { en: "lead time", enPos: 1, enIpa: "/ˈliːd taɪm/", tr: "tedarik süresi (teslim temin süresi)", trPos: 1, cat: "logistics", rank: 1, popularity: 950 },
  { en: "supply chain", enPos: 1, enIpa: "/səˈplaɪ tʃeɪn/", tr: "tedarik zinciri", trPos: 1, cat: "logistics", rank: 1, popularity: 970 },
  { en: "cold chain", enPos: 1, enIpa: "/kəʊld tʃeɪn/", tr: "soğuk zincir", trPos: 1, cat: "logistics", rank: 1, popularity: 930 },
  { en: "packing list", enPos: 1, enIpa: "/ˈpækɪŋ lɪst/", tr: "çeki listesi (ambalaj listesi)", trPos: 1, cat: "logistics", rank: 1, popularity: 935 },
  { en: "backorder", enPos: 1, enIpa: "/ˈbækɔːdə(r)/", tr: "bekleyen teslimat siparişi", trPos: 1, cat: "logistics", rank: 1, popularity: 910 },

  // --- AVIATION (aviation) ---
  { en: "runway", enPos: 1, enIpa: "/ˈrʌnweɪ/", tr: "uçuş pisti", trPos: 1, cat: "aviation", rank: 1, popularity: 965, exEn: "Snow plows cleared the northern runway before dawn.", exTr: "Kar küreme araçları şafaktan önce kuzey uçuş pistini temizledi." },
  { en: "runway", enPos: 1, enIpa: "/ˈrʌnweɪ/", tr: "nakit ömrü (şirketin yetecek nakit süresi)", trPos: 1, cat: "trade", rank: 2, popularity: 935 },
  { en: "airspace", enPos: 1, enIpa: "/ˈeəspeɪs/", tr: "hava sahası", trPos: 1, cat: "aviation", rank: 1, popularity: 955 },
  { en: "altitude", enPos: 1, enIpa: "/ˈæltɪtjuːd/", tr: "irtifa (yükseklik)", trPos: 1, cat: "aviation", rank: 1, popularity: 955 },
  { en: "fuselage", enPos: 1, enIpa: "/ˈfjuːzəlɑːʒ/", tr: "uçak gövdesi", trPos: 1, cat: "aviation", rank: 1, popularity: 920 },
  { en: "avionics", enPos: 1, enIpa: "/ˌeɪviˈɒnɪks/", tr: "aviyonik (uçuş elektroniği)", trPos: 1, cat: "aviation", rank: 1, popularity: 915 },
  { en: "turbulence", enPos: 1, enIpa: "/ˈtɜːbjələns/", tr: "türbülans (hava boşluğu sarsıntısı)", trPos: 1, cat: "aviation", rank: 1, popularity: 950 },
  { en: "approach", enPos: 1, enIpa: "/əˈprəʊtʃ/", tr: "iniş yaklaşması", trPos: 1, cat: "aviation", rank: 1, popularity: 940 },
  { en: "approach", enPos: 1, enIpa: "/əˈprəʊtʃ/", tr: "yaklaşım (yöntem)", trPos: 1, cat: "academic", rank: 2, popularity: 975 },
  { en: "stall", enPos: 1, enIpa: "/stɔːl/", tr: "perdövites (tutunma kaybı)", trPos: 1, cat: "aviation", rank: 1, popularity: 915 },
  { en: "holding pattern", enPos: 1, enIpa: "/ˈhəʊldɪŋ ˈpætən/", tr: "havada bekleme turu", trPos: 1, cat: "aviation", rank: 1, popularity: 910 },
  { en: "touchdown", enPos: 1, enIpa: "/ˈtʌtʃdaʊn/", tr: "teker koyma (iniş teması)", trPos: 1, cat: "aviation", rank: 1, popularity: 920 },
  { en: "mayday", enPos: 8, enIpa: "/ˈmeɪdeɪ/", tr: "acil tehlike çağrısı (imdat)", trPos: 8, cat: "aviation", rank: 1, popularity: 930 },
  { en: "crosswind", enPos: 1, enIpa: "/ˈkrɒswɪnd/", tr: "yan rüzgâr", trPos: 1, cat: "aviation", rank: 1, popularity: 915 },

  // --- ACADEMIC & LINGUISTICS (academic) ---
  { en: "hypothesis", enPos: 1, enIpa: "/haɪˈpɒθəsɪs/", tr: "hipotez (varsayım)", trPos: 1, cat: "academic", rank: 1, popularity: 960, exEn: "Empirical data confirmed the initial hypothesis.", exTr: "Ampirik veriler başlangıç hipotezini doğruladı." },
  { en: "methodology", enPos: 1, enIpa: "/ˌmeθəˈdɒlədʒi/", tr: "yöntembilim (metodoloji)", trPos: 1, cat: "academic", rank: 1, popularity: 955 },
  { en: "peer review", enPos: 1, enIpa: "/ˈpɪə rɪvjuː/", tr: "hakem değerlendirmesi", trPos: 1, cat: "academic", rank: 1, popularity: 945 },
  { en: "citation", enPos: 1, enIpa: "/saɪˈteɪʃn/", tr: "alıntı (atıf)", trPos: 1, cat: "academic", rank: 1, popularity: 940 },
  { en: "polysemy", enPos: 1, enIpa: "/pəˈlɪsɪmi/", tr: "çokanlamlılık", trPos: 1, cat: "academic", rank: 1, popularity: 935 },
  { en: "morphology", enPos: 1, enIpa: "/mɔːˈfɒlədʒi/", tr: "biçimbilim (morfoloji)", trPos: 1, cat: "academic", rank: 1, popularity: 935 },
  { en: "corpus", enPos: 1, enIpa: "/ˈkɔːpəs/", tr: "derlem (metin bütünü)", trPos: 1, cat: "academic", rank: 1, popularity: 940 },
  { en: "abstract", enPos: 1, enIpa: "/ˈæbstrækt/", tr: "makale özeti (öz)", trPos: 1, cat: "academic", rank: 1, popularity: 950 },
  { en: "abstract", enPos: 3, enIpa: "/ˈæbstrækt/", tr: "soyut", trPos: 3, cat: "general", rank: 2, popularity: 960 },
  { en: "correlation", enPos: 1, enIpa: "/ˌkɒrəˈleɪʃn/", tr: "bağıntı (korelasyon)", trPos: 1, cat: "academic", rank: 1, popularity: 950 },

  // --- POLITICS & DIPLOMACY (politics) ---
  { en: "sovereignty", enPos: 1, enIpa: "/ˈsɒvrənti/", tr: "egemenlik", trPos: 1, cat: "politics", rank: 1, popularity: 960, exEn: "Data sovereignty rules require local storage.", exTr: "Veri egemenliği kuralları yerel depolamayı zorunlu kılar." },
  { en: "sanction", enPos: 1, enIpa: "/ˈsæŋkʃn/", tr: "yaptırım", trPos: 1, cat: "politics", rank: 1, popularity: 960 },
  { en: "sanction", enPos: 2, enIpa: "/ˈsæŋkʃn/", tr: "resmen onaylamak (izin vermek)", trPos: 2, cat: "law", rank: 2, popularity: 910 },
  { en: "treaty", enPos: 1, enIpa: "/ˈtriːti/", tr: "uluslararası antlaşma", trPos: 1, cat: "politics", rank: 1, popularity: 955 },
  { en: "diplomatic immunity", enPos: 1, enIpa: "/ˌdɪpləˈmætɪk ɪˈmjuːnəti/", tr: "diplomatik dokunulmazlık", trPos: 1, cat: "politics", rank: 1, popularity: 935 },
  { en: "ceasefire", enPos: 1, enIpa: "/ˈsiːsfaɪə(r)/", tr: "ateşkes", trPos: 1, cat: "politics", rank: 1, popularity: 955 },
  { en: "envoy", enPos: 1, enIpa: "/ˈenvɔɪ/", tr: "özel temsilci (elçi)", trPos: 1, cat: "politics", rank: 1, popularity: 935 },
  { en: "mandate", enPos: 1, enIpa: "/ˈmændeɪt/", tr: "yetki görevlendirmesi (manda)", trPos: 1, cat: "politics", rank: 1, popularity: 940 },
  { en: "amendment", enPos: 1, enIpa: "/əˈmendmənt/", tr: "anayasa / yasa değişikliği (ek tadil)", trPos: 1, cat: "politics", rank: 1, popularity: 950 },
  { en: "summit", enPos: 1, enIpa: "/ˈsʌmɪt/", tr: "zirve toplantısı", trPos: 1, cat: "politics", rank: 1, popularity: 950 },

  // --- MEDIA & COMMUNICATION (media) ---
  { en: "headline", enPos: 1, enIpa: "/ˈhedlaɪn/", tr: "manşet", trPos: 1, cat: "media", rank: 1, popularity: 965, exEn: "The central bank decision dominated morning headlines.", exTr: "Merkez bankası kararı sabah manşetlerine damga vurdu." },
  { en: "broadcast", enPos: 1, enIpa: "/ˈbrɔːdkɑːst/", tr: "yayın (radyo / televizyon yayını)", trPos: 1, cat: "media", rank: 1, popularity: 965 },
  { en: "editorial", enPos: 1, enIpa: "/ˌedɪˈtɔːriəl/", tr: "başyazı (editör yazısı)", trPos: 1, cat: "media", rank: 1, popularity: 935 },
  { en: "breaking news", enPos: 1, enIpa: "/ˌbreɪkɪŋ ˈnjuːz/", tr: "son dakika haberi", trPos: 1, cat: "media", rank: 1, popularity: 970 },
  { en: "caption", enPos: 1, enIpa: "/ˈkæpʃn/", tr: "altyazı (resim altı yazısı)", trPos: 1, cat: "media", rank: 1, popularity: 950 },
  { en: "footage", enPos: 1, enIpa: "/ˈfʊtɪdʒ/", tr: "ham görüntü kaydı", trPos: 1, cat: "media", rank: 1, popularity: 940 },
  { en: "circulation", enPos: 1, enIpa: "/ˌsɜːkjəˈleɪʃn/", tr: "tiraj (baskı adedi)", trPos: 1, cat: "media", rank: 1, popularity: 925 },
  { en: "circulation", enPos: 1, enIpa: "/ˌsɜːkjəˈleɪʃn/", tr: "kan dolaşımı", trPos: 1, cat: "med", rank: 2, popularity: 940 },
  { en: "prime time", enPos: 1, enIpa: "/ˈpraɪm taɪm/", tr: "altın saatler (en çok izlenen kuşak)", trPos: 1, cat: "media", rank: 1, popularity: 935 },

  // --- MILITARY & DEFENSE (military) ---
  { en: "reconnaissance", enPos: 1, enIpa: "/rɪˈkɒnɪsns/", tr: "keşif (istihbarat gözetlemesi)", trPos: 1, cat: "military", rank: 1, popularity: 940, exEn: "Drones conducted aerial reconnaissance along the border.", exTr: "İnsansız hava araçları sınır boyunca havadan keşif yürüttü." },
  { en: "deterrence", enPos: 1, enIpa: "/dɪˈterəns/", tr: "caydırıcılık", trPos: 1, cat: "military", rank: 1, popularity: 945 },
  { en: "sortie", enPos: 1, enIpa: "/ˈsɔːti/", tr: "sorti (uçuş çıkışı)", trPos: 1, cat: "military", rank: 1, popularity: 920 },
  { en: "chain of command", enPos: 1, enIpa: "/ˌtʃeɪn əv kəˈmɑːnd/", tr: "emir-komuta zinciri", trPos: 1, cat: "military", rank: 1, popularity: 945 },
  { en: "rules of engagement", enPos: 1, enIpa: "/ˌruːlz əv ɪnˈɡeɪdʒmənt/", tr: "angajman kuralları", trPos: 1, cat: "military", rank: 1, popularity: 940 },
  { en: "intercept", enPos: 2, enIpa: "/ˌɪntəˈsept/", tr: "önlemek (havada yakalayıp durdurmak)", trPos: 2, cat: "military", rank: 1, popularity: 935 },
  { en: "convoy", enPos: 1, enIpa: "/ˈkɒnvɔɪ/", tr: "konvoy", trPos: 1, cat: "military", rank: 1, popularity: 930 },
  { en: "outpost", enPos: 1, enIpa: "/ˈaʊtpəʊst/", tr: "ileri karakol", trPos: 1, cat: "military", rank: 1, popularity: 920 },
  { en: "stand down", enPos: 5, enIpa: "/stænd daʊn/", tr: "teyakkuzdan çıkmak (geri çekilmek)", trPos: 2, cat: "military", rank: 1, popularity: 920 },
  { en: "roger that", enPos: 8, enIpa: "/ˈrɒdʒə ðæt/", tr: "anlaşıldı tamam", trPos: 8, cat: "military", rank: 1, popularity: 930 },

  // --- TURKISH MORPHOLOGICAL VOWEL-DROP & CONSONANT-GEMINATION HEADWORDS ---
  { en: "loss", enPos: 1, enIpa: "/lɒs/", tr: "kayıp", trPos: 1, cat: "common", rank: 1, popularity: 980 },
  { en: "loss", enPos: 1, enIpa: "/lɒs/", tr: "zarar (mali kayıp)", trPos: 1, cat: "trade", rank: 2, popularity: 975 },
  { en: "termination", enPos: 1, enIpa: "/ˌtɜːmɪˈneɪʃn/", tr: "fesih", trPos: 1, cat: "law", rank: 1, popularity: 960 },
  { en: "rejection", enPos: 1, enIpa: "/rɪˈdʒekʃn/", tr: "ret", trPos: 1, cat: "law", rank: 1, popularity: 955 },
  { en: "cash", enPos: 1, enIpa: "/kæʃ/", tr: "nakit", trPos: 1, cat: "trade", rank: 1, popularity: 985 },
  { en: "permission", enPos: 1, enIpa: "/pəˈmɪʃn/", tr: "izin", trPos: 1, cat: "common", rank: 1, popularity: 980 },
  { en: "judgment", enPos: 1, enIpa: "/ˈdʒʌdʒmənt/", tr: "hüküm", trPos: 1, cat: "law", rank: 1, popularity: 960 },
  { en: "handover", enPos: 1, enIpa: "/ˈhændəʊvə(r)/", tr: "devir", trPos: 1, cat: "law", rank: 1, popularity: 955 },
  { en: "rpm", enPos: 1, enIpa: "/ˌɑː piː ˈem/", tr: "devir (dakikadaki dönüş sayısı)", trPos: 1, cat: "eng", rank: 2, popularity: 930 },
  { en: "ditch", enPos: 2, enIpa: "/dɪtʃ/", tr: "ekmek (başından savmak / terk etmek)", trPos: 2, cat: "slang", rank: 1, popularity: 915 },
  { en: "guts", enPos: 1, enIpa: "/ɡʌts/", tr: "yürek (cesaret)", trPos: 1, cat: "slang", rank: 1, popularity: 925 },
  { en: "jackpot", enPos: 1, enIpa: "/ˈdʒækpɒt/", tr: "büyük ikramiye (turnayı gözünden vurma)", trPos: 1, cat: "slang", rank: 1, popularity: 920 },
  { en: "hooked", enPos: 3, enIpa: "/hʊkt/", tr: "müptela olmuş (bağımlı)", trPos: 3, cat: "slang", rank: 1, popularity: 915 },
  { en: "flex", enPos: 2, enIpa: "/fleks/", tr: "hava atmak (gösteriş yapmak)", trPos: 2, cat: "slang", rank: 1, popularity: 925 },
];
