import { REVIEWED_PAIRS } from "./reviewed";
import { EXTENDED_SEED_PAIRS } from "./core-lexicon-ext";
import { DOMAIN_SEED_PAIRS } from "./domain-lexicon-ext";
import { MEGA_PRO_PAIRS } from "./mega-lexicon-pro";
import { MEGA_IDIOM_PAIRS, MEGA_PRO_INFLECTIONS } from "./mega-idioms-phrasals";
import { MEGA_DAILY_PAIRS } from "./mega-lexicon-daily";

export type LanguageCode = "tr" | "en";

export type PosCode = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export interface CategoryDef {
  id: number;
  slug: string;
  nameTr: string;
  nameEn: string;
  displayOrder: number;
}

export interface PosMeta {
  code: PosCode;
  abbrTr: string;
  abbrEn: string;
  labelTr: string;
}

export const POS_MAP: Record<PosCode, PosMeta> = {
  1: { code: 1, abbrTr: "i.", abbrEn: "n.", labelTr: "İsim" },
  2: { code: 2, abbrTr: "f.", abbrEn: "v.", labelTr: "Fiil" },
  3: { code: 3, abbrTr: "s.", abbrEn: "adj.", labelTr: "Sıfat" },
  4: { code: 4, abbrTr: "zf.", abbrEn: "adv.", labelTr: "Zarf" },
  5: { code: 5, abbrTr: "f. öb.", abbrEn: "phr. v.", labelTr: "Fiil Öbeği" },
  6: { code: 6, abbrTr: "dey.", abbrEn: "idiom", labelTr: "Deyim" },
  7: { code: 7, abbrTr: "ifd.", abbrEn: "expr.", labelTr: "İfade" },
  9: { code: 9, abbrTr: "zm.", abbrEn: "pron.", labelTr: "Zamir" },
  10: { code: 10, abbrTr: "tan.", abbrEn: "art.", labelTr: "Tanımlık" },
  8: { code: 8, abbrTr: "ünl.", abbrEn: "interj.", labelTr: "Ünlem" },
};

export const CATEGORIES: CategoryDef[] = [
  { id: 1, slug: "common", nameTr: "Yaygın Kullanım", nameEn: "Common Usage", displayOrder: 1 },
  { id: 2, slug: "general", nameTr: "Genel", nameEn: "General", displayOrder: 2 },
  { id: 3, slug: "idiom", nameTr: "Deyim", nameEn: "Idioms", displayOrder: 3 },
  { id: 4, slug: "phrasal", nameTr: "Fiil Öbeği", nameEn: "Phrasal Verbs", displayOrder: 4 },
  { id: 5, slug: "daily", nameTr: "Konuşma Dili", nameEn: "Spoken", displayOrder: 5 },
  { id: 6, slug: "trade", nameTr: "Ticaret / Ekonomi", nameEn: "Trade & Finance", displayOrder: 6 },
  { id: 7, slug: "law", nameTr: "Hukuk", nameEn: "Law", displayOrder: 7 },
  { id: 8, slug: "comp", nameTr: "Bilişim / Yazılım", nameEn: "Computing & IT", displayOrder: 8 },
  { id: 9, slug: "eng", nameTr: "Mühendislik / Teknik", nameEn: "Engineering", displayOrder: 9 },
  { id: 10, slug: "med", nameTr: "Tıp / Sağlık", nameEn: "Medical", displayOrder: 10 },
  { id: 11, slug: "maritime", nameTr: "Denizcilik", nameEn: "Maritime", displayOrder: 11 },
  { id: 12, slug: "logistics", nameTr: "Lojistik / Gümrük", nameEn: "Logistics & Customs", displayOrder: 12 },
  { id: 13, slug: "aviation", nameTr: "Havacılık", nameEn: "Aviation", displayOrder: 13 },
  { id: 14, slug: "academic", nameTr: "Akademik", nameEn: "Academic", displayOrder: 14 },
  { id: 15, slug: "politics", nameTr: "Siyaset / Diplomasi", nameEn: "Politics", displayOrder: 15 },
  { id: 16, slug: "media", nameTr: "Medya / İletişim", nameEn: "Media", displayOrder: 16 },
  { id: 17, slug: "military", nameTr: "Askeri", nameEn: "Military", displayOrder: 17 },
  { id: 18, slug: "slang", nameTr: "Argo", nameEn: "Slang", displayOrder: 18 },
];

export interface SeedPair {
  en: string;
  enPos: PosCode;
  enIpa?: string;
  tr: string;
  trPos: PosCode;
  cat: string; // category slug
  rank?: number;
  popularity?: number;
  note?: string;
  exEn?: string;
  exTr?: string;
}

export interface SeedInflection {
  form: string;
  lang: LanguageCode;
  lemma: string;
  note: string;
}

const BASE_SEED_PAIRS: SeedPair[] = [
  // --- RUN & PHRASAL VERBS / IDIOMS ---
  { en: "run", enPos: 2, enIpa: "/rʌn/", tr: "koşmak", trPos: 2, cat: "common", rank: 1, popularity: 990, exEn: "She runs five kilometers every morning.", exTr: "Her sabah beş kilometre koşar." },
  { en: "run", enPos: 2, enIpa: "/rʌn/", tr: "çalıştırmak", trPos: 2, cat: "comp", rank: 2, popularity: 960, exEn: "Run the migration script before deploying.", exTr: "Dağıtımdan önce göç betiğini çalıştırın." },
  { en: "run", enPos: 2, enIpa: "/rʌn/", tr: "işletmek", trPos: 2, cat: "trade", rank: 3, popularity: 950, exEn: "They run a family-owned logistics company.", exTr: "Aileye ait bir lojistik şirketi işletiyorlar." },
  { en: "run", enPos: 2, enIpa: "/rʌn/", tr: "yönetmek", trPos: 2, cat: "trade", rank: 4, popularity: 910 },
  { en: "run", enPos: 2, enIpa: "/rʌn/", tr: "sefer yapmak", trPos: 2, cat: "logistics", rank: 5, popularity: 850, exEn: "Ferries run every twenty minutes.", exTr: "Vapurlar her yirmi dakikada bir sefer yapar." },
  { en: "run", enPos: 2, enIpa: "/rʌn/", tr: "aday olmak", trPos: 2, cat: "politics", rank: 6, popularity: 830, exEn: "He decided to run for mayor.", exTr: "Belediye başkanlığına aday olmaya karar verdi." },
  { en: "run", enPos: 1, enIpa: "/rʌn/", tr: "koşu", trPos: 1, cat: "common", rank: 7, popularity: 900 },
  { en: "run", enPos: 1, enIpa: "/rʌn/", tr: "üretim serisi", trPos: 1, cat: "eng", rank: 8, popularity: 790 },
  { en: "run out of", enPos: 5, enIpa: "/rʌn aʊt əv/", tr: "tüketmek", trPos: 2, cat: "phrasal", rank: 1, popularity: 920, exEn: "We ran out of memory on the build server.", exTr: "Derleme sunucusunda belleği tükettik." },
  { en: "run out of", enPos: 5, enIpa: "/rʌn aʊt əv/", tr: "kalmamak (elinde)", trPos: 2, cat: "phrasal", rank: 2, popularity: 900 },
  { en: "run into", enPos: 5, enIpa: "/rʌn ˈɪntuː/", tr: "tesadüfen karşılaşmak", trPos: 2, cat: "phrasal", rank: 1, popularity: 890, exEn: "I ran into an old colleague at the airport.", exTr: "Havalimanında eski bir iş arkadaşımla tesadüfen karşılaştım." },
  { en: "run into", enPos: 5, enIpa: "/rʌn ˈɪntuː/", tr: "maruz kalmak (sorun / engel)", trPos: 2, cat: "phrasal", rank: 2, popularity: 860 },
  { en: "in the long run", enPos: 6, enIpa: "/ɪn ðə lɒŋ rʌn/", tr: "uzun vadede", trPos: 4, cat: "idiom", rank: 1, popularity: 940, exEn: "Caching saves significant compute cost in the long run.", exTr: "Önbellekleme uzun vadede ciddi işlem maliyetinden tasarruf sağlar." },
  { en: "bank run", enPos: 1, enIpa: "/bæŋk rʌn/", tr: "banka hücumu (mevduat çekme paniği)", trPos: 1, cat: "trade", rank: 1, popularity: 820 },
  { en: "dry run", enPos: 1, enIpa: "/draɪ rʌn/", tr: "deneme provası", trPos: 1, cat: "general", rank: 1, popularity: 860 },
  { en: "dry run", enPos: 1, enIpa: "/draɪ rʌn/", tr: "simülasyon çalıştırması", trPos: 1, cat: "comp", rank: 2, popularity: 850 },

  // --- CLEARANCE / TAHLİYE / DISCHARGE / EVACUATION ---
  { en: "clearance", enPos: 1, enIpa: "/ˈklɪərəns/", tr: "gümrükleme (gümrük izni)", trPos: 1, cat: "logistics", rank: 1, popularity: 940, exEn: "Customs clearance took less than four hours.", exTr: "Gümrükleme işlemi dört saatten kısa sürdü." },
  { en: "clearance", enPos: 1, enIpa: "/ˈklɪərəns/", tr: "güvenlik yetkisi", trPos: 1, cat: "military", rank: 2, popularity: 910, exEn: "Only personnel with top-secret clearance may enter.", exTr: "Yalnızca çok gizli güvenlik yetkisine sahip personel girebilir." },
  { en: "clearance", enPos: 1, enIpa: "/ˈklɪərəns/", tr: "kalkış izni (iniş izni)", trPos: 1, cat: "aviation", rank: 3, popularity: 900, exEn: "The pilot requested takeoff clearance from the tower.", exTr: "Pilot kuleden kalkış izni talep etti." },
  { en: "clearance", enPos: 1, enIpa: "/ˈklɪərəns/", tr: "boşluk payı (tolerans)", trPos: 1, cat: "eng", rank: 4, popularity: 870 },
  { en: "clearance", enPos: 1, enIpa: "/ˈklɪərəns/", tr: "seri sonu tasfiye satışı", trPos: 1, cat: "trade", rank: 5, popularity: 860 },
  { en: "customs clearance", enPos: 1, enIpa: "/ˈkʌstəmz ˈklɪərəns/", tr: "gümrükten çekme", trPos: 1, cat: "logistics", rank: 1, popularity: 910 },

  { en: "evacuation", enPos: 1, enIpa: "/ɪˌvækjuˈeɪʃn/", tr: "tahliye", trPos: 1, cat: "common", rank: 1, popularity: 950, exEn: "Emergency evacuation of the building was completed calmly.", exTr: "Binanın acil tahliyesi sakin bir şekilde tamamlandı." },
  { en: "eviction", enPos: 1, enIpa: "/ɪˈvɪkʃn/", tr: "tahliye (kiracıyı çıkarma)", trPos: 1, cat: "law", rank: 2, popularity: 930, exEn: "The landlord filed an eviction lawsuit.", exTr: "Ev sahibi tahliye davası açtı." },
  { en: "release", enPos: 1, enIpa: "/rɪˈliːs/", tr: "tahliye (cezaevinden salıverme)", trPos: 1, cat: "law", rank: 3, popularity: 940, exEn: "The court ordered the immediate release of the defendant.", exTr: "Mahkeme sanığın derhal tahliyesine karar verdi." },
  { en: "discharge", enPos: 1, enIpa: "/ˈdɪstʃɑːdʒ/", tr: "tahliye (yük boşaltma)", trPos: 1, cat: "maritime", rank: 4, popularity: 900, exEn: "Port of discharge is listed on the bill of lading.", exTr: "Tahliye limanı konşimentoda belirtilmiştir." },
  { en: "discharge", enPos: 1, enIpa: "/ˈdɪstʃɑːdʒ/", tr: "taburcu etme", trPos: 1, cat: "med", rank: 1, popularity: 910, exEn: "The patient is ready for hospital discharge.", exTr: "Hasta hastaneden taburcu edilmeye hazır." },
  { en: "discharge", enPos: 1, enIpa: "/ˈdɪstʃɑːdʒ/", tr: "deşarj (boşalma)", trPos: 1, cat: "eng", rank: 2, popularity: 870 },
  { en: "discharge", enPos: 1, enIpa: "/ˈdɪstʃɑːdʒ/", tr: "ibra (borçtan kurtulma)", trPos: 1, cat: "law", rank: 3, popularity: 850 },
  { en: "drainage", enPos: 1, enIpa: "/ˈdreɪnɪdʒ/", tr: "tahliye (su / sıvı boşaltımı)", trPos: 1, cat: "eng", rank: 5, popularity: 860 },
  { en: "port of discharge", enPos: 1, enIpa: "/pɔːt əv ˈdɪstʃɑːdʒ/", tr: "tahliye limanı", trPos: 1, cat: "maritime", rank: 1, popularity: 880 },
  { en: "eviction notice", enPos: 1, enIpa: "/ɪˈvɪkʃn ˈnəʊtɪs/", tr: "tahliye ihtarnamesi", trPos: 1, cat: "law", rank: 1, popularity: 860 },

  // --- KUR (CROSS-LANGUAGE HOMOGRAPH & POLYSEMY) ---
  { en: "exchange rate", enPos: 1, enIpa: "/ɪksˈtʃeɪndʒ reɪt/", tr: "kur", trPos: 1, cat: "trade", rank: 1, popularity: 970, exEn: "Fluctuations in the exchange rate affect import costs.", exTr: "Kurdaki dalgalanmalar ithalat maliyetlerini etkiler." },
  { en: "rate", enPos: 1, enIpa: "/reɪt/", tr: "kur", trPos: 1, cat: "trade", rank: 2, popularity: 930 },
  { en: "course", enPos: 1, enIpa: "/kɔːs/", tr: "kur (eğitim aşaması)", trPos: 1, cat: "academic", rank: 3, popularity: 880, exEn: "She completed the upper-intermediate language course.", exTr: "Orta-üstü dil kurunu tamamladı." },
  { en: "courtship", enPos: 1, enIpa: "/ˈkɔːtʃɪp/", tr: "kur (flört)", trPos: 1, cat: "general", rank: 4, popularity: 810 },
  { en: "set up", enPos: 5, enIpa: "/set ʌp/", tr: "kurmak", trPos: 2, cat: "common", rank: 1, popularity: 960, exEn: "You can set up the database in two minutes.", exTr: "Veritabanını iki dakikada kurabilirsiniz." },
  { en: "establish", enPos: 2, enIpa: "/ɪˈstæblɪʃ/", tr: "kurmak (şirket / kurum)", trPos: 2, cat: "trade", rank: 2, popularity: 940 },
  { en: "install", enPos: 2, enIpa: "/ɪnˈstɔːl/", tr: "kurmak (yazılım / donanım)", trPos: 2, cat: "comp", rank: 3, popularity: 950 },
  { en: "wind", enPos: 2, enIpa: "/waɪnd/", tr: "kurmak (saat / yay)", trPos: 2, cat: "general", rank: 4, popularity: 830 },
  { en: "exchange rate difference", enPos: 1, enIpa: "/ɪksˈtʃeɪndʒ reɪt ˈdɪfrəns/", tr: "kur farkı", trPos: 1, cat: "trade", rank: 1, popularity: 910 },
  { en: "floating exchange rate", enPos: 1, enIpa: "/ˈfləʊtɪŋ ɪksˈtʃeɪndʒ reɪt/", tr: "dalgalı kur", trPos: 1, cat: "trade", rank: 1, popularity: 870 },
  { en: "flirt", enPos: 2, enIpa: "/flɜːt/", tr: "kur yapmak", trPos: 2, cat: "idiom", rank: 1, popularity: 830 },

  // --- EXECUTION / İCRA ---
  { en: "execution", enPos: 1, enIpa: "/ˌeksɪˈkjuːʃn/", tr: "yürütme (uygulama)", trPos: 1, cat: "common", rank: 1, popularity: 950, exEn: "Flawless execution matters more than ideas alone.", exTr: "Kusursuz uygulama tek başına fikirden daha önemlidir." },
  { en: "execution", enPos: 1, enIpa: "/ˌeksɪˈkjuːʃn/", tr: "çalıştırma (kod / komut)", trPos: 1, cat: "comp", rank: 2, popularity: 940, exEn: "Function execution finished in twelve milliseconds.", exTr: "Fonksiyon çalıştırması on iki milisaniyede tamamlandı." },
  { en: "execution", enPos: 1, enIpa: "/ˌeksɪˈkjuːʃn/", tr: "icra (infaz)", trPos: 1, cat: "law", rank: 3, popularity: 930, exEn: "The court granted a stay of execution.", exTr: "Mahkeme icranın durdurulmasına karar verdi." },
  { en: "execution", enPos: 1, enIpa: "/ˌeksɪˈkjuːʃn/", tr: "akdetme (sözleşme imzalama)", trPos: 1, cat: "law", rank: 4, popularity: 880 },
  { en: "execution", enPos: 1, enIpa: "/ˌeksɪˈkjuːʃn/", tr: "idam", trPos: 1, cat: "general", rank: 5, popularity: 870 },
  { en: "stay of execution", enPos: 1, enIpa: "/steɪ əv ˌeksɪˈkjuːʃn/", tr: "icranın durdurulması", trPos: 1, cat: "law", rank: 1, popularity: 880 },
  { en: "enforcement proceedings", enPos: 1, enIpa: "/ɪnˈfɔːsmənt prəˈsiːdɪŋz/", tr: "icra takibi", trPos: 1, cat: "law", rank: 1, popularity: 910, exEn: "Creditors initiated enforcement proceedings for unpaid invoices.", exTr: "Alacaklılar ödenmeyen faturalar için icra takibi başlattı." },
  { en: "bailiff's office", enPos: 1, enIpa: "/ˈbeɪlɪfs ˈɒfɪs/", tr: "icra dairesi", trPos: 1, cat: "law", rank: 1, popularity: 870 },

  // --- SET (MASSIVE POLYSEMY) ---
  { en: "set", enPos: 2, enIpa: "/set/", tr: "ayarlamak", trPos: 2, cat: "common", rank: 1, popularity: 980, exEn: "Set the timeout value to thirty seconds.", exTr: "Zaman aşımı değerini otuz saniyeye ayarlayın." },
  { en: "set", enPos: 2, enIpa: "/set/", tr: "belirlemek", trPos: 2, cat: "general", rank: 2, popularity: 950 },
  { en: "set", enPos: 1, enIpa: "/set/", tr: "set (takım)", trPos: 1, cat: "common", rank: 3, popularity: 940 },
  { en: "set", enPos: 1, enIpa: "/set/", tr: "küme", trPos: 1, cat: "academic", rank: 4, popularity: 910, exEn: "An empty set contains zero elements.", exTr: "Boş küme sıfır eleman içerir." },
  { en: "set", enPos: 1, enIpa: "/set/", tr: "film seti (sahne)", trPos: 1, cat: "media", rank: 5, popularity: 890 },
  { en: "set", enPos: 2, enIpa: "/set/", tr: "batmak (güneş)", trPos: 2, cat: "general", rank: 6, popularity: 880 },
  { en: "set", enPos: 2, enIpa: "/set/", tr: "priz almak (beton donması)", trPos: 2, cat: "eng", rank: 7, popularity: 830 },
  { en: "set off", enPos: 5, enIpa: "/set ɒf/", tr: "yola çıkmak", trPos: 2, cat: "phrasal", rank: 1, popularity: 920, exEn: "We set off at dawn to beat the traffic.", exTr: "Trafiğe kalmamak için şafakta yola çıktık." },
  { en: "set off", enPos: 5, enIpa: "/set ɒf/", tr: "mahsup etmek (denkleştirmek)", trPos: 2, cat: "trade", rank: 2, popularity: 880 },
  { en: "set aside", enPos: 5, enIpa: "/set əˈsaɪd/", tr: "kenara ayırmak (para / zaman)", trPos: 2, cat: "phrasal", rank: 1, popularity: 900 },
  { en: "set aside", enPos: 5, enIpa: "/set əˈsaɪd/", tr: "bozmak (mahkeme kararını iptal etmek)", trPos: 2, cat: "law", rank: 2, popularity: 870 },

  // --- PITCH ---
  { en: "pitch", enPos: 1, enIpa: "/pɪtʃ/", tr: "yatırımcı sunumu (satış konuşması)", trPos: 1, cat: "trade", rank: 1, popularity: 940, exEn: "Her startup pitch convinced the seed investors.", exTr: "Girişim sunumu tohum yatırımcılarını ikna etti." },
  { en: "pitch", enPos: 1, enIpa: "/pɪtʃ/", tr: "saha (futbol / kriket)", trPos: 1, cat: "general", rank: 2, popularity: 910 },
  { en: "pitch", enPos: 1, enIpa: "/pɪtʃ/", tr: "ses perdesi (ton yüksekliği)", trPos: 1, cat: "media", rank: 3, popularity: 890 },
  { en: "pitch", enPos: 1, enIpa: "/pɪtʃ/", tr: "yunuslama (burun-kıç salınımı)", trPos: 1, cat: "aviation", rank: 4, popularity: 860 },
  { en: "pitch", enPos: 1, enIpa: "/pɪtʃ/", tr: "diş adımı (hatve)", trPos: 1, cat: "eng", rank: 5, popularity: 850 },
  { en: "pitch", enPos: 1, enIpa: "/pɪtʃ/", tr: "zift (katran)", trPos: 1, cat: "general", rank: 6, popularity: 810 },
  { en: "elevator pitch", enPos: 1, enIpa: "/ˈelɪveɪtə pɪtʃ/", tr: "kısa ve çarpıcı tanıtım konuşması", trPos: 1, cat: "trade", rank: 1, popularity: 880 },

  // --- YIELD / DRAFT / ISSUE / CHARGE ---
  { en: "yield", enPos: 1, enIpa: "/jiːld/", tr: "getiri (verim)", trPos: 1, cat: "trade", rank: 1, popularity: 940, exEn: "Bond yields rose sharply this quarter.", exTr: "Tahvil getirileri bu çeyrekte sert yükseldi." },
  { en: "yield", enPos: 2, enIpa: "/jiːld/", tr: "sonuç vermek (ürün vermek)", trPos: 2, cat: "general", rank: 2, popularity: 910 },
  { en: "yield", enPos: 2, enIpa: "/jiːld/", tr: "yol vermek", trPos: 2, cat: "daily", rank: 3, popularity: 880 },
  { en: "yield", enPos: 1, enIpa: "/jiːld/", tr: "akma dayanımı", trPos: 1, cat: "eng", rank: 4, popularity: 840 },

  { en: "draft", enPos: 1, enIpa: "/drɑːft/", tr: "taslak", trPos: 1, cat: "common", rank: 1, popularity: 950, exEn: "Please review the first draft of the contract.", exTr: "Lütfen sözleşmenin ilk taslağını inceleyin." },
  { en: "draft", enPos: 1, enIpa: "/drɑːft/", tr: "poliçe (keşide senedi)", trPos: 1, cat: "trade", rank: 2, popularity: 890 },
  { en: "draft", enPos: 1, enIpa: "/drɑːft/", tr: "su çekimi (draft)", trPos: 1, cat: "maritime", rank: 3, popularity: 880, exEn: "Maximum vessel draft at the berth is eleven meters.", exTr: "Rıhtımdaki azami gemi su çekimi on bir metredir." },
  { en: "draft", enPos: 1, enIpa: "/drɑːft/", tr: "cereyan (hava akımı)", trPos: 1, cat: "general", rank: 4, popularity: 860 },
  { en: "draft", enPos: 1, enIpa: "/drɑːft/", tr: "askere alma", trPos: 1, cat: "military", rank: 5, popularity: 840 },

  { en: "issue", enPos: 1, enIpa: "/ˈɪʃuː/", tr: "sorun (mesele)", trPos: 1, cat: "common", rank: 1, popularity: 980, exEn: "Latency was the main issue under heavy load.", exTr: "Yoğun yük altında temel sorun gecikmeydi." },
  { en: "issue", enPos: 1, enIpa: "/ˈɪʃuː/", tr: "sayı (dergi nüshası)", trPos: 1, cat: "media", rank: 2, popularity: 910 },
  { en: "issue", enPos: 2, enIpa: "/ˈɪʃuː/", tr: "düzenlemek (belge / fatura)", trPos: 2, cat: "law", rank: 3, popularity: 930, exEn: "The consulate issued the visa within three days.", exTr: "Konsolosluk vizeyi üç gün içinde düzenledi." },
  { en: "issue", enPos: 2, enIpa: "/ˈɪʃuː/", tr: "ihraç etmek (hisse / tahvil)", trPos: 2, cat: "trade", rank: 4, popularity: 900 },

  { en: "charge", enPos: 1, enIpa: "/tʃɑːdʒ/", tr: "ücret (masraf)", trPos: 1, cat: "trade", rank: 1, popularity: 960, exEn: "Delivery is free of charge.", exTr: "Teslimat ücretsizdir." },
  { en: "charge", enPos: 2, enIpa: "/tʃɑːdʒ/", tr: "şarj etmek", trPos: 2, cat: "common", rank: 2, popularity: 970 },
  { en: "charge", enPos: 1, enIpa: "/tʃɑːdʒ/", tr: "suçlama (itham)", trPos: 1, cat: "law", rank: 3, popularity: 930, exEn: "All criminal charges were dropped.", exTr: "Tüm cezai suçlamalar düşürüldü." },
  { en: "charge", enPos: 1, enIpa: "/tʃɑːdʒ/", tr: "elektrik yükü", trPos: 1, cat: "eng", rank: 4, popularity: 890 },
  { en: "in charge of", enPos: 7, enIpa: "/ɪn tʃɑːdʒ əv/", tr: "-den sorumlu (yetkili)", trPos: 3, cat: "idiom", rank: 1, popularity: 930 },
  { en: "reverse charge", enPos: 1, enIpa: "/rɪˈvɜːs tʃɑːdʒ/", tr: "KDV tevkifatı", trPos: 1, cat: "trade", rank: 1, popularity: 870 },

  // --- TAKE / BREAK / CALL ---
  { en: "take off", enPos: 5, enIpa: "/teɪk ɒf/", tr: "havalanmak (kalkış yapmak)", trPos: 2, cat: "aviation", rank: 1, popularity: 960, exEn: "The flight took off right on schedule.", exTr: "Uçak tam zamanında havalandı." },
  { en: "take off", enPos: 5, enIpa: "/teɪk ɒf/", tr: "çıkarmak (kıyafet / ayakkabı)", trPos: 2, cat: "common", rank: 2, popularity: 950 },
  { en: "take off", enPos: 5, enIpa: "/teɪk ɒf/", tr: "sıçrama yapmak (hızla popülerleşmek)", trPos: 2, cat: "trade", rank: 3, popularity: 900 },
  { en: "take into account", enPos: 6, enIpa: "/teɪk ˈɪntuː əˈkaʊnt/", tr: "göz önünde bulundurmak (hesaba katmak)", trPos: 2, cat: "idiom", rank: 1, popularity: 950, exEn: "We must take regional latency into account.", exTr: "Bölgesel gecikmeyi göz önünde bulundurmalıyız." },
  { en: "take for granted", enPos: 6, enIpa: "/teɪk fɔː ˈɡrɑːntɪd/", tr: "çantada keklik görmek (kıymetini bilmemek)", trPos: 2, cat: "idiom", rank: 1, popularity: 920 },

  { en: "break down", enPos: 5, enIpa: "/breɪk daʊn/", tr: "bozulmak (arıza yapmak)", trPos: 2, cat: "common", rank: 1, popularity: 950, exEn: "The cooling pump broke down overnight.", exTr: "Soğutma pompası gece arıza yaptı." },
  { en: "break down", enPos: 5, enIpa: "/breɪk daʊn/", tr: "kalem kalem ayrıştırmak", trPos: 2, cat: "trade", rank: 2, popularity: 910, exEn: "Can you break down the quarterly expenses by team?", exTr: "Üç aylık giderleri ekip bazında kalem kalem ayrıştırabilir misiniz?" },
  { en: "break down", enPos: 5, enIpa: "/breɪk daʊn/", tr: "çökmek (duygusal olarak)", trPos: 2, cat: "daily", rank: 3, popularity: 870 },
  { en: "breakdown", enPos: 1, enIpa: "/ˈbreɪkdaʊn/", tr: "arıza", trPos: 1, cat: "eng", rank: 1, popularity: 920 },
  { en: "breakdown", enPos: 1, enIpa: "/ˈbreɪkdaʊn/", tr: "maliyet dökümü (veri kırılımı)", trPos: 1, cat: "trade", rank: 2, popularity: 910 },
  { en: "break the ice", enPos: 6, enIpa: "/breɪk ði aɪs/", tr: "buzları eritmek (ilk adımı atmak)", trPos: 2, cat: "idiom", rank: 1, popularity: 910 },

  { en: "call off", enPos: 5, enIpa: "/kɔːl ɒf/", tr: "iptal etmek", trPos: 2, cat: "phrasal", rank: 1, popularity: 920, exEn: "They called off the merger talks.", exTr: "Birleşme görüşmelerini iptal ettiler." },
  { en: "call it a day", enPos: 6, enIpa: "/kɔːl ɪt ə deɪ/", tr: "paydos etmek (bugünü kapatmak)", trPos: 2, cat: "idiom", rank: 1, popularity: 910 },
  { en: "port of call", enPos: 1, enIpa: "/pɔːt əv kɔːl/", tr: "uğrak limanı", trPos: 1, cat: "maritime", rank: 1, popularity: 870 },

  // --- TURKISH SHOWCASE POLYSEMY & DIACRITIC BENCHMARKS ---
  { en: "connotation", enPos: 1, enIpa: "/ˌkɒnəˈteɪʃn/", tr: "çağrışım", trPos: 1, cat: "academic", rank: 1, popularity: 940, exEn: "The word carries a subtle positive connotation.", exTr: "Kelime ince bir olumlu çağrışım taşıyor." },
  { en: "association", enPos: 1, enIpa: "/əˌsəʊsiˈeɪʃn/", tr: "çağrışım (zihinsel bağlantı)", trPos: 1, cat: "general", rank: 2, popularity: 930 },
  { en: "evoke", enPos: 2, enIpa: "/ɪˈvəʊk/", tr: "çağrışım uyandırmak", trPos: 2, cat: "general", rank: 1, popularity: 880 },

  { en: "collateral", enPos: 1, enIpa: "/kəˈlætərəl/", tr: "teminat", trPos: 1, cat: "trade", rank: 1, popularity: 940, exEn: "Real estate was pledged as loan collateral.", exTr: "Gayrimenkul kredi teminatı olarak gösterildi." },
  { en: "security deposit", enPos: 1, enIpa: "/sɪˈkjʊərəti dɪˈpɒzɪt/", tr: "teminat (depozito)", trPos: 1, cat: "law", rank: 2, popularity: 920 },
  { en: "guarantee", enPos: 1, enIpa: "/ˌɡærənˈtiː/", tr: "teminat (güvence)", trPos: 1, cat: "common", rank: 3, popularity: 950 },
  { en: "letter of guarantee", enPos: 1, enIpa: "/ˈletər əv ˌɡærənˈtiː/", tr: "teminat mektubu", trPos: 1, cat: "trade", rank: 1, popularity: 930, exEn: "A bank letter of guarantee is required for the tender.", exTr: "İhale için banka teminat mektubu gerekiyor." },

  { en: "reconciliation", enPos: 1, enIpa: "/ˌrekənsɪliˈeɪʃn/", tr: "mutabakat (hesap / cari)", trPos: 1, cat: "trade", rank: 1, popularity: 940, exEn: "Monthly account reconciliation revealed no discrepancy.", exTr: "Aylık cari hesap mutabakatında hiçbir fark çıkmadı." },
  { en: "consensus", enPos: 1, enIpa: "/kənˈsensəs/", tr: "mutabakat (uzlaşı)", trPos: 1, cat: "politics", rank: 2, popularity: 930 },
  { en: "memorandum of understanding", enPos: 1, enIpa: "/ˌmeməˈrændəm əv ˌʌndəˈstændɪŋ/", tr: "mutabakat zaptı", trPos: 1, cat: "law", rank: 1, popularity: 920 },

  { en: "offset", enPos: 2, enIpa: "/ˈɒfset/", tr: "mahsup etmek", trPos: 2, cat: "trade", rank: 1, popularity: 910, exEn: "Tax credits can be offset against future liabilities.", exTr: "Vergi alacakları gelecekteki borçlara mahsup edilebilir." },
  { en: "deduction", enPos: 1, enIpa: "/dɪˈdʌkʃn/", tr: "mahsup (indirim)", trPos: 1, cat: "trade", rank: 2, popularity: 890 },

  { en: "shipment", enPos: 1, enIpa: "/ˈʃɪpmənt/", tr: "sevkiyat", trPos: 1, cat: "logistics", rank: 1, popularity: 950, exEn: "Your shipment has departed from the Frankfurt hub.", exTr: "Sevkiyatınız Frankfurt merkezinden yola çıktı." },
  { en: "dispatch", enPos: 1, enIpa: "/dɪˈspætʃ/", tr: "sevkiyat (gönderim)", trPos: 1, cat: "logistics", rank: 2, popularity: 910 },
  { en: "bill of lading", enPos: 1, enIpa: "/bɪl əv ˈleɪdɪŋ/", tr: "konşimento", trPos: 1, cat: "maritime", rank: 1, popularity: 940, exEn: "Original bills of lading must be endorsed.", exTr: "Orijinal konşimentoların ciro edilmesi gerekir." },
  { en: "demurrage", enPos: 1, enIpa: "/dɪˈmʌrɪdʒ/", tr: "demuraj (bekleme ücreti)", trPos: 1, cat: "maritime", rank: 1, popularity: 890 },

  // --- COMPUTING & VERCEL / SOFTWARE TERMINOLOGY ---
  { en: "deployment", enPos: 1, enIpa: "/dɪˈplɔɪmənt/", tr: "dağıtım (yayına alma)", trPos: 1, cat: "comp", rank: 1, popularity: 960, exEn: "Every pull request creates an isolated preview deployment.", exTr: "Her çekme isteği izole bir önizleme dağıtımı oluşturur." },
  { en: "deployment", enPos: 1, enIpa: "/dɪˈplɔɪmənt/", tr: "konuşlandırma", trPos: 1, cat: "military", rank: 2, popularity: 890 },
  { en: "distribution", enPos: 1, enIpa: "/ˌdɪstrɪˈbjuːʃn/", tr: "dağıtım", trPos: 1, cat: "logistics", rank: 1, popularity: 950 },
  { en: "latency", enPos: 1, enIpa: "/ˈleɪtənsi/", tr: "gecikme süresi", trPos: 1, cat: "comp", rank: 1, popularity: 950, exEn: "Edge caching keeps read latency below twenty milliseconds.", exTr: "Uç önbellekleme okuma gecikme süresini yirmi milisaniyenin altında tutar." },
  { en: "throughput", enPos: 1, enIpa: "/ˈθruːpʊt/", tr: "işlem hacmi (veri akış hızı)", trPos: 1, cat: "comp", rank: 1, popularity: 910 },
  { en: "concurrency", enPos: 1, enIpa: "/kənˈkʌrənsi/", tr: "eşzamanlılık", trPos: 1, cat: "comp", rank: 1, popularity: 920 },
  { en: "cache invalidation", enPos: 1, enIpa: "/kæʃ ɪnˌvælɪˈdeɪʃn/", tr: "önbellek geçersiz kılma", trPos: 1, cat: "comp", rank: 1, popularity: 900 },
  { en: "rate limiting", enPos: 1, enIpa: "/reɪt ˈlɪmɪtɪŋ/", tr: "istek hızı sınırlama", trPos: 1, cat: "comp", rank: 1, popularity: 910 },
  { en: "query", enPos: 1, enIpa: "/ˈkwɪəri/", tr: "sorgu", trPos: 1, cat: "comp", rank: 1, popularity: 960, exEn: "Indexed queries return in under five milliseconds.", exTr: "İndekslenmiş sorgular beş milisaniyenin altında döner." },
  { en: "query", enPos: 1, enIpa: "/ˈkwɪəri/", tr: "soru (istifsar)", trPos: 1, cat: "general", rank: 2, popularity: 890 },

  // --- KALEM / AÇIK / KAPSAM / KİTAP / GELMEK / GİTMEK ---
  { en: "pen", enPos: 1, enIpa: "/pen/", tr: "kalem (tükenmez / dolma)", trPos: 1, cat: "common", rank: 1, popularity: 970 },
  { en: "pencil", enPos: 1, enIpa: "/ˈpensl/", tr: "kalem (kurşun)", trPos: 1, cat: "common", rank: 2, popularity: 960 },
  { en: "line item", enPos: 1, enIpa: "/laɪn ˈaɪtəm/", tr: "kalem (bütçe / fatura satırı)", trPos: 1, cat: "trade", rank: 3, popularity: 930, exEn: "Each expense is recorded as a separate budget line item.", exTr: "Her gider ayrı bir bütçe kalemi olarak kaydedilir." },
  { en: "chisel", enPos: 1, enIpa: "/ˈtʃɪzl/", tr: "kalem (keski / oyma aleti)", trPos: 1, cat: "eng", rank: 4, popularity: 840 },
  { en: "court clerk's office", enPos: 1, enIpa: "/kɔːt klɑːks ˈɒfɪs/", tr: "mahkeme kalemi", trPos: 1, cat: "law", rank: 1, popularity: 880 },

  { en: "open", enPos: 3, enIpa: "/ˈəʊpən/", tr: "açık", trPos: 3, cat: "common", rank: 1, popularity: 980 },
  { en: "clear", enPos: 3, enIpa: "/klɪə(r)/", tr: "açık (net)", trPos: 3, cat: "general", rank: 2, popularity: 960 },
  { en: "deficit", enPos: 1, enIpa: "/ˈdefɪsɪt/", tr: "açık (bütçe / dış ticaret)", trPos: 1, cat: "trade", rank: 3, popularity: 950, exEn: "The current account deficit narrowed significantly.", exTr: "Cari açık önemli ölçüde daraldı." },
  { en: "vulnerability", enPos: 1, enIpa: "/ˌvʌlnərəˈbɪləti/", tr: "açık (güvenlik açığı)", trPos: 1, cat: "comp", rank: 4, popularity: 940, exEn: "The patch fixes a critical security vulnerability.", exTr: "Yama kritik bir güvenlik açığını kapatıyor." },
  { en: "loophole", enPos: 1, enIpa: "/ˈluːphəʊl/", tr: "açık (yasal boşluk)", trPos: 1, cat: "law", rank: 5, popularity: 920 },
  { en: "current account deficit", enPos: 1, enIpa: "/ˈkʌrənt əˈkaʊnt ˈdefɪsɪt/", tr: "cari açık", trPos: 1, cat: "trade", rank: 1, popularity: 930 },

  { en: "scope", enPos: 1, enIpa: "/skəʊp/", tr: "kapsam", trPos: 1, cat: "common", rank: 1, popularity: 960, exEn: "Authentication is outside the initial MVP scope.", exTr: "Kimlik doğrulama ilk MVP kapsamının dışındadır." },
  { en: "coverage", enPos: 1, enIpa: "/ˈkʌvərɪdʒ/", tr: "kapsam (sigorta / yayın / test)", trPos: 1, cat: "trade", rank: 2, popularity: 930 },
  { en: "out of scope", enPos: 7, enIpa: "/aʊt əv skəʊp/", tr: "kapsam dışı", trPos: 3, cat: "general", rank: 1, popularity: 920 },

  { en: "book", enPos: 1, enIpa: "/bʊk/", tr: "kitap", trPos: 1, cat: "common", rank: 1, popularity: 990, exEn: "This reference book covers maritime law in detail.", exTr: "Bu başvuru kitabı deniz hukukunu ayrıntılı biçimde ele alıyor." },
  { en: "book", enPos: 2, enIpa: "/bʊk/", tr: "rezervasyon yaptırmak", trPos: 2, cat: "common", rank: 2, popularity: 960, exEn: "We booked our flight two months in advance.", exTr: "Uçuşumuzu iki ay önceden rezerve ettik." },
  { en: "book", enPos: 2, enIpa: "/bʊk/", tr: "muhasebeleştirmek (deftere kaydetmek)", trPos: 2, cat: "trade", rank: 3, popularity: 890 },
  { en: "by the book", enPos: 6, enIpa: "/baɪ ðə bʊk/", tr: "kitabına uygun (kurallara harfiyen uyarak)", trPos: 4, cat: "idiom", rank: 1, popularity: 910 },

  { en: "come", enPos: 2, enIpa: "/kʌm/", tr: "gelmek", trPos: 2, cat: "common", rank: 1, popularity: 990, exEn: "Results come directly from the regional cache.", exTr: "Sonuçlar doğrudan bölgesel önbellekten gelir." },
  { en: "arrive", enPos: 2, enIpa: "/əˈraɪv/", tr: "gelmek (varmak)", trPos: 2, cat: "common", rank: 2, popularity: 960 },
  { en: "come across", enPos: 5, enIpa: "/kʌm əˈkrɒs/", tr: "rastlamak (denk gelmek)", trPos: 2, cat: "phrasal", rank: 1, popularity: 930, exEn: "I came across a rare maritime idiom in the archive.", exTr: "Arşivde nadir bir denizcilik deyimine rastladım." },
  { en: "come up with", enPos: 5, enIpa: "/kʌm ʌp wɪð/", tr: "ortaya atmak (fikir / çözüm bulmak)", trPos: 2, cat: "phrasal", rank: 1, popularity: 940 },

  { en: "go", enPos: 2, enIpa: "/ɡəʊ/", tr: "gitmek", trPos: 2, cat: "common", rank: 1, popularity: 995 },
  { en: "go through", enPos: 5, enIpa: "/ɡəʊ θruː/", tr: "üzerinden geçmek (incelemek)", trPos: 2, cat: "phrasal", rank: 1, popularity: 930 },
  { en: "go through", enPos: 5, enIpa: "/ɡəʊ θruː/", tr: "onaylanmak (resmileşmek)", trPos: 2, cat: "law", rank: 2, popularity: 900 },

  // --- MEDICAL, ACADEMIC & DAILY IDIOMS ---
  { en: "acute", enPos: 3, enIpa: "/əˈkjuːt/", tr: "akut (şiddetli)", trPos: 3, cat: "med", rank: 1, popularity: 910, exEn: "The clinic treats acute respiratory infections.", exTr: "Klinik akut solunum yolu enfeksiyonlarını tedavi ediyor." },
  { en: "acute", enPos: 3, enIpa: "/əˈkjuːt/", tr: "keskin (ciddi)", trPos: 3, cat: "general", rank: 2, popularity: 890 },
  { en: "prescription", enPos: 1, enIpa: "/prɪˈskrɪpʃn/", tr: "reçete", trPos: 1, cat: "med", rank: 1, popularity: 930 },
  { en: "prescription", enPos: 1, enIpa: "/prɪˈskrɪpʃn/", tr: "zamanaşımı", trPos: 1, cat: "law", rank: 2, popularity: 880 },
  { en: "statute of limitations", enPos: 1, enIpa: "/ˈstætʃuːt əv ˌlɪmɪˈteɪʃnz/", tr: "zamanaşımı süresi", trPos: 1, cat: "law", rank: 1, popularity: 900 },

  { en: "rule of thumb", enPos: 6, enIpa: "/ruːl əv θʌm/", tr: "pratik genel kural (göz kararı ilkesi)", trPos: 1, cat: "idiom", rank: 1, popularity: 930, exEn: "As a rule of thumb, keep database indexes compact.", exTr: "Pratik bir kural olarak veritabanı indekslerini kompakt tutun." },
  { en: "on the same page", enPos: 6, enIpa: "/ɒn ðə seɪm peɪdʒ/", tr: "hemfikir (aynı fikirde)", trPos: 3, cat: "idiom", rank: 1, popularity: 940 },
  { en: "cut corners", enPos: 6, enIpa: "/kʌt ˈkɔːnəz/", tr: "işin kolayına kaçmak (kaliteden ödün vermek)", trPos: 2, cat: "idiom", rank: 1, popularity: 920 },
  { en: "bottleneck", enPos: 1, enIpa: "/ˈbɒtlnek/", tr: "darboğaz (tıkanıklık noktası)", trPos: 1, cat: "eng", rank: 1, popularity: 940, exEn: "Connection pooling eliminated our database bottleneck.", exTr: "Bağlantı havuzlama veritabanı darboğazımızı ortadan kaldırdı." },
  { en: "trade-off", enPos: 1, enIpa: "/ˈtreɪd ɒf/", tr: "ödünleşim (denge tercihi)", trPos: 1, cat: "academic", rank: 1, popularity: 930, exEn: "Every architecture involves a trade-off between latency and consistency.", exTr: "Her mimari gecikme ile tutarlılık arasında bir ödünleşim içerir." },
  { en: "leverage", enPos: 1, enIpa: "/ˈliːvərɪdʒ/", tr: "kaldıraç", trPos: 1, cat: "trade", rank: 1, popularity: 930 },
  { en: "leverage", enPos: 2, enIpa: "/ˈliːvərɪdʒ/", tr: "etkin biçimde yararlanmak", trPos: 2, cat: "trade", rank: 2, popularity: 920 },
  { en: "benchmark", enPos: 1, enIpa: "/ˈbentʃmɑːk/", tr: "kıyaslama ölçütü (referans testi)", trPos: 1, cat: "comp", rank: 1, popularity: 930 },
  { en: "resilience", enPos: 1, enIpa: "/rɪˈzɪliəns/", tr: "dayanıklılık (esnek direnç)", trPos: 1, cat: "general", rank: 1, popularity: 920 },
  { en: "ambiguous", enPos: 3, enIpa: "/æmˈbɪɡjuəs/", tr: "muğlak (çok anlamlı)", trPos: 3, cat: "academic", rank: 1, popularity: 910 },
  { en: "context", enPos: 1, enIpa: "/ˈkɒntekst/", tr: "bağlam", trPos: 1, cat: "common", rank: 1, popularity: 975, exEn: "Meaning shifts dramatically depending on context.", exTr: "Anlam bağlama göre çarpıcı biçimde değişir." },
  { en: "out of context", enPos: 7, enIpa: "/aʊt əv ˈkɒntekst/", tr: "bağlamından koparılmış", trPos: 3, cat: "idiom", rank: 1, popularity: 920 },
  { en: "interpreter", enPos: 1, enIpa: "/ɪnˈtɜːprɪtə(r)/", tr: "tilmaç", note: "Eski Türkçe: dilmaç / sözlü çevirmen", trPos: 1, cat: "academic", rank: 1, popularity: 965, exEn: "In Old Turkic inscriptions, the tilmac bridged envoys across languages.", exTr: "Eski Türkçe yazıtlarda tilmaç, elçiler arasında diller arası köprü kurardı." },
  { en: "translator", enPos: 1, enIpa: "/trænzˈleɪtə(r)/", tr: "tilmaç (çevirmen / tercüman)", trPos: 1, cat: "general", rank: 2, popularity: 955 },
  { en: "dragoman", enPos: 1, enIpa: "/ˈdræɡəmən/", tr: "tilmaç (diplomatik baştercüman)", trPos: 1, cat: "politics", rank: 3, popularity: 910 },
];

function deduplicatePairs(lists: readonly (readonly SeedPair[])[]): SeedPair[] {
  const seen = new Set<string>();
  const merged: SeedPair[] = [];
  for (const list of lists) {
    for (const pair of list) {
      const key = `${pair.en.toLowerCase()}|${pair.tr.toLowerCase()}|${pair.cat}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(pair);
    }
  }
  return merged;
}

function deduplicateInflections(
  lists: readonly (readonly SeedInflection[])[]
): SeedInflection[] {
  const seen = new Set<string>();
  const merged: SeedInflection[] = [];
  for (const list of lists) {
    for (const inf of list) {
      const key = `${inf.lang}|${inf.form.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(inf);
    }
  }
  return merged;
}

/**
 * Curated multi-domain bilingual corpus (open-licensed lexical senses modeled after Wiktionary/WordNet/Tatoeba).
 * Every pair is indexed bidirectionally (EN -> TR and TR -> EN).
 */
export const SEED_PAIRS: SeedPair[] = deduplicatePairs([
  REVIEWED_PAIRS,
  BASE_SEED_PAIRS,
  EXTENDED_SEED_PAIRS,
  DOMAIN_SEED_PAIRS,
  MEGA_PRO_PAIRS,
  MEGA_IDIOM_PAIRS,
  MEGA_DAILY_PAIRS,
]);

const BASE_SEED_INFLECTIONS: SeedInflection[] = [
  { form: "accomodation", lang: "en", lemma: "accommodation", note: "doğru yazım" },
  // --- English irregular verbs & irregular plurals ---
  { form: "went", lang: "en", lemma: "go", note: "past tense (geçmiş zaman)" },
  { form: "gone", lang: "en", lemma: "go", note: "past participle (3. hal)" },
  { form: "ran", lang: "en", lemma: "run", note: "past tense (geçmiş zaman)" },
  { form: "running", lang: "en", lemma: "run", note: "present participle (-ing)" },
  { form: "took", lang: "en", lemma: "take", note: "past tense (geçmiş zaman)" },
  { form: "taken", lang: "en", lemma: "take", note: "past participle (3. hal)" },
  { form: "broke", lang: "en", lemma: "break", note: "past tense (geçmiş zaman)" },
  { form: "broken", lang: "en", lemma: "break", note: "past participle (3. hal)" },
  { form: "came", lang: "en", lemma: "come", note: "past tense (geçmiş zaman)" },
  { form: "did", lang: "en", lemma: "do", note: "past tense (geçmiş zaman)" },
  { form: "done", lang: "en", lemma: "do", note: "past participle (3. hal)" },
  { form: "made", lang: "en", lemma: "make", note: "past tense & participle" },
  { form: "gave", lang: "en", lemma: "give", note: "past tense (geçmiş zaman)" },
  { form: "given", lang: "en", lemma: "give", note: "past participle (3. hal)" },
  { form: "held", lang: "en", lemma: "hold", note: "past tense & participle" },
  { form: "kept", lang: "en", lemma: "keep", note: "past tense & participle" },
  { form: "paid", lang: "en", lemma: "pay", note: "past tense & participle" },
  { form: "led", lang: "en", lemma: "lead", note: "past tense & participle" },
  { form: "left", lang: "en", lemma: "leave", note: "past tense & participle" },
  { form: "meant", lang: "en", lemma: "mean", note: "past tense & participle" },
  { form: "dealt", lang: "en", lemma: "deal", note: "past tense & participle" },
  { form: "fell", lang: "en", lemma: "fall", note: "past tense (geçmiş zaman)" },
  { form: "fallen", lang: "en", lemma: "fall", note: "past participle (3. hal)" },
  { form: "rose", lang: "en", lemma: "rise", note: "past tense (geçmiş zaman)" },
  { form: "risen", lang: "en", lemma: "rise", note: "past participle (3. hal)" },
  { form: "drove", lang: "en", lemma: "drive", note: "past tense (geçmiş zaman)" },
  { form: "driven", lang: "en", lemma: "drive", note: "past participle (3. hal)" },
  { form: "wrote", lang: "en", lemma: "write", note: "past tense (geçmiş zaman)" },
  { form: "written", lang: "en", lemma: "write", note: "past participle (3. hal)" },
  { form: "threw", lang: "en", lemma: "throw", note: "past tense (geçmiş zaman)" },
  { form: "thrown", lang: "en", lemma: "throw", note: "past participle (3. hal)" },
  { form: "withdrew", lang: "en", lemma: "withdraw", note: "past tense (geçmiş zaman)" },
  { form: "withdrawn", lang: "en", lemma: "withdraw", note: "past participle (3. hal)" },
  { form: "shot", lang: "en", lemma: "shoot", note: "past tense & participle" },
  { form: "bought", lang: "en", lemma: "buy", note: "past tense & participle" },
  { form: "sought", lang: "en", lemma: "seek", note: "past tense & participle" },
  { form: "stood", lang: "en", lemma: "stand", note: "past tense & participle" },
  { form: "struck", lang: "en", lemma: "strike", note: "past tense & participle" },
  { form: "diagnoses", lang: "en", lemma: "diagnosis", note: "irregular plural (çoğul)" },
  { form: "hypotheses", lang: "en", lemma: "hypothesis", note: "irregular plural (çoğul)" },

  // --- Turkish verbal narrowing, consonant softening, vowel drop & gemination ---
  { form: "gelebileceklerdi", lang: "tr", lemma: "gelmek", note: "yeterlilik + gelecek zaman çekimi" },
  { form: "gidiyor", lang: "tr", lemma: "gitmek", note: "şimdiki zaman çekimi (t > d yumuşaması)" },
  { form: "gideceğim", lang: "tr", lemma: "gitmek", note: "gelecek zaman çekimi (t > d yumuşaması)" },
  { form: "gitti", lang: "tr", lemma: "gitmek", note: "belirli geçmiş zaman çekimi" },
  { form: "ediyor", lang: "tr", lemma: "etmek", note: "şimdiki zaman çekimi (t > d yumuşaması)" },
  { form: "etti", lang: "tr", lemma: "etmek", note: "belirli geçmiş zaman çekimi" },
  { form: "edecek", lang: "tr", lemma: "etmek", note: "gelecek zaman çekimi (t > d yumuşaması)" },
  { form: "bekliyor", lang: "tr", lemma: "beklemek", note: "şimdiki zaman ünlü daralması" },
  { form: "başlıyor", lang: "tr", lemma: "başlamak", note: "şimdiki zaman ünlü daralması" },
  { form: "çalışmıyor", lang: "tr", lemma: "çalışmak", note: "olumsuz şimdiki zaman çekimi" },
  { form: "arıyor", lang: "tr", lemma: "aramak", note: "şimdiki zaman ünlü daralması" },
  { form: "ödüyor", lang: "tr", lemma: "ödemek", note: "şimdiki zaman ünlü daralması" },
  { form: "istiyor", lang: "tr", lemma: "istemek", note: "şimdiki zaman ünlü daralması" },
  { form: "istendi", lang: "tr", lemma: "istemek", note: "edilgen geçmiş zaman çekimi" },
  { form: "aldığımız", lang: "tr", lemma: "almak", note: "sıfat-fiil çekimi" },
  { form: "verdiği", lang: "tr", lemma: "vermek", note: "sıfat-fiil çekimi" },
  { form: "çektiği", lang: "tr", lemma: "çekmek", note: "sıfat-fiil çekimi" },
  { form: "geçtiği", lang: "tr", lemma: "geçmek", note: "sıfat-fiil çekimi" },
  { form: "çıktığı", lang: "tr", lemma: "çıkmak", note: "sıfat-fiil çekimi" },
  { form: "düştüğü", lang: "tr", lemma: "düşmek", note: "sıfat-fiil çekimi" },
  { form: "attığı", lang: "tr", lemma: "atmak", note: "sıfat-fiil çekimi" },
  { form: "bozduğu", lang: "tr", lemma: "bozmak", note: "sıfat-fiil çekimi" },
  { form: "açtığı", lang: "tr", lemma: "açmak", note: "sıfat-fiil çekimi" },
  { form: "kapattığı", lang: "tr", lemma: "kapatmak", note: "sıfat-fiil çekimi" },
  { form: "sağladığı", lang: "tr", lemma: "sağlamak", note: "sıfat-fiil çekimi" },
  { form: "geliştirdiği", lang: "tr", lemma: "geliştirmek", note: "sıfat-fiil çekimi" },
  { form: "belirlediği", lang: "tr", lemma: "belirlemek", note: "sıfat-fiil çekimi" },
  { form: "değerlendirdiği", lang: "tr", lemma: "değerlendirmek", note: "sıfat-fiil çekimi" },
  { form: "uyguladığı", lang: "tr", lemma: "uygulamak", note: "sıfat-fiil çekimi" },
  { form: "ödediği", lang: "tr", lemma: "ödemek", note: "sıfat-fiil çekimi" },
  { form: "aradığı", lang: "tr", lemma: "aramak", note: "sıfat-fiil çekimi" },
  { form: "kitaplarimizdan", lang: "tr", lemma: "kitap", note: "çoğul + iyelik + ayrılma eki" },
  { form: "kitabı", lang: "tr", lemma: "kitap", note: "belirtme / iyelik eki (p > b yumuşaması)" },
  { form: "sözlüğü", lang: "tr", lemma: "sözlük", note: "belirtme / iyelik eki (k > ğ yumuşaması)" },
  { form: "ortağı", lang: "tr", lemma: "ortak", note: "belirtme / iyelik eki (k > ğ yumuşaması)" },
  { form: "sözleşmenin", lang: "tr", lemma: "sözleşme", note: "tamlayan eki" },
  { form: "uygulamalarından", lang: "tr", lemma: "uygulama", note: "çoğul + iyelik + ayrılma eki" },
  { form: "tahliyesine", lang: "tr", lemma: "tahliye", note: "iyelik + yönelme eki" },
  { form: "tahliyesini", lang: "tr", lemma: "tahliye", note: "iyelik + belirtme eki" },
  { form: "cagrisimlar", lang: "tr", lemma: "çağrışım", note: "çoğul çekimi" },
  { form: "kurlar", lang: "tr", lemma: "kur", note: "çoğul çekimi" },
  { form: "kurdugumuz", lang: "tr", lemma: "kurmak", note: "sıfat-fiil çekimi" },
  { form: "dilmac", lang: "tr", lemma: "tilmaç", note: "günümüz Türkçe ses değişimi (t > d)" },
  { form: "kaybı", lang: "tr", lemma: "kayıp", note: "ünlü düşmesi + ünsüz yumuşaması" },
  { form: "kaydı", lang: "tr", lemma: "kayıt", note: "ünlü düşmesi + ünsüz yumuşaması" },
  { form: "feshine", lang: "tr", lemma: "fesih", note: "ünlü düşmesi + yönelme eki" },
  { form: "feshi", lang: "tr", lemma: "fesih", note: "ünlü düşmesi + iyelik eki" },
  { form: "devrine", lang: "tr", lemma: "devir", note: "ünlü düşmesi + yönelme eki" },
  { form: "devri", lang: "tr", lemma: "devir", note: "ünlü düşmesi + iyelik eki" },
  { form: "hükmü", lang: "tr", lemma: "hüküm", note: "ünlü düşmesi + iyelik eki" },
  { form: "izni", lang: "tr", lemma: "izin", note: "ünlü düşmesi + iyelik eki" },
  { form: "nakdi", lang: "tr", lemma: "nakit", note: "ünlü düşmesi + ünsüz yumuşaması" },
  { form: "hakkı", lang: "tr", lemma: "hak", note: "ünsüz türemesi + iyelik eki" },
  { form: "reddine", lang: "tr", lemma: "ret", note: "ünsüz yumuşaması ve türemesi" },
];

export const SEED_INFLECTIONS: SeedInflection[] = deduplicateInflections([
  BASE_SEED_INFLECTIONS,
  MEGA_PRO_INFLECTIONS,
]);

export const FEATURED_SEARCHES = [
  { label: "tilmaç", hint: "Eski Türkçe · Akademik · Diplomasi" },
  { label: "tahliye", hint: "Hukuk · Denizcilik · Genel" },
  { label: "run", hint: "Bilişim · Ticaret · Fiil Öbeği" },
  { label: "clearance", hint: "Gümrük · Havacılık · Askeri" },
  { label: "kur", hint: "TR ↔ EN Çift Yönlü" },
  { label: "execution", hint: "Yazılım · Hukuk · Genel" },
  { label: "çağrışım", hint: "Türkçe Karakter Testi: cagrisim" },
  { label: "açık", hint: "Ekonomi · Güvenlik · Hukuk" },
];
