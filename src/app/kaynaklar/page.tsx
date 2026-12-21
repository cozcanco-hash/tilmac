import type { Metadata } from "next";
import Link from "next/link";
import styles from "./sources.module.css";

export const metadata: Metadata = {
  title: "Kaynaklar ve lisanslar",
  description: "Tilmaç’taki kelimelerin, alan terimlerinin ve örnek cümlelerin kaynakları ile kullanım lisansları.",
  alternates: { canonical: "/kaynaklar" },
};

export default function SourcesPage() {
  return (
    <main className={styles.page}>
      <Link href="/" prefetch={false}>← Sözlüğe dön</Link>
      <h1>Kaynaklar ve lisanslar</h1>
      <p>Tilmaç, açık sözlükleri ve çift dilli örnekleri kendi hazırladığı çevirilerle bir araya getirir.
        Alan terimlerini seçerken aşağıdaki kurumların yayınlarından da yararlanıyoruz.</p>

      <section>
        <h2>Günlük İngilizce</h2>
        <p>Konuşma kalıpları ve örnek cümleler arasında <a href="https://tatoeba.org/">Tatoeba</a> katkıcılarının
          metinleri yer alıyor. Yeni seçkiyi <a href="https://www.manythings.org/anki/">ManyThings</a> üzerinden
          aldık. İfadeleri madde başına dönüştürürken sondaki noktalama işaretlerini kaldırdık.</p>
        <p><a href="https://creativecommons.org/licenses/by/2.0/fr/">CC BY 2.0 Fransa</a> lisanslı
          bu seçkide her iki dildeki katkıcıyı ve özgün cümleyi aşağıdaki listelerde bulabilirsiniz.</p>
        <ul>
          <li><a href="/kaynak/tatoeba-talk.txt">Konuşma kalıpları ve katkıcılar</a></li>
          <li><a href="/kaynak/tatoeba-examples.txt">Örnek cümleler ve katkıcılar</a></li>
        </ul>
      </section>

      <section>
        <h2>İş İngilizcesi ve finans</h2>
        <p>Finans terimlerinde <a href="https://tcmb.gov.tr/wps/wcm/connect/TR/TCMB%2BTR/Main%2BMenu/Banka%2BHakkinda/Egitim-Akademik/Terimler%2BSozlugu/">TCMB Terimler Sözlüğü</a>,
          yazışma ve toplantı kalıplarında British Council’ın <a href="https://learnenglish.britishcouncil.org/free-resources/business/english-emails" lang="en">English for emails</a> dersleri
          başvuru kaynaklarımız arasındadır.</p>
      </section>

      <section>
        <h2>Hukuk</h2>
        <p>Hukuki kavramların kapsamı ülkeye ve yargı sistemine göre değişebilir. Örnek cümleler dil öğrenimi içindir.</p>
        <ul>
          <li>Avrupa İnsan Hakları Sözleşmesi · <a href="https://www.echr.coe.int/documents/d/echr/convention_tur">Türkçe</a> ve <a href="https://www.echr.coe.int/documents/d/echr/convention_eng">İngilizce</a></li>
          <li>6698 sayılı Kişisel Verilerin Korunması Kanunu · <a href="https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6698.pdf">Türkçe</a> ve <a href="https://www.kvkk.gov.tr/Icerik/6649/Personal-Data-Protection-Law">İngilizce</a></li>
          <li><a href="https://www.justice.gov/usao/justice-101/glossary">ABD Adalet Bakanlığı hukuk terimleri sözlüğü</a></li>
        </ul>
      </section>

      <section>
        <h2>Bilişim, mühendislik ve ölçü birimleri</h2>
        <p>Teknik kavramlar için Microsoft Learn’ün <a href="https://learn.microsoft.com/tr-tr/dotnet/standard/glossary">.NET sözlüğü</a> ve <a href="https://learn.microsoft.com/tr-tr/azure/architecture/patterns/">Azure mimari desenleri</a> ile
          <a href="https://jcgm.bipm.org/vim/en/2.26.html"> Uluslararası Metroloji Sözlüğü</a> başvuru kaynaklarımız arasındadır.</p>
        <p>Seçili nesne adlarını ve ölçü birimlerini <a href="https://github.com/unicode-org/cldr-json/tree/48.0.0">Unicode CLDR 48</a> verisindeki
          ortak tanımlayıcılarla eşleştirdik. <a href="/kaynak/unicode.txt">Unicode lisansı ve telif bildirimi</a></p>
      </section>

      <section>
        <h2>Temel sözlük</h2>
        <p><a href="https://kaikki.org/">Kaikki</a> üzerinden derlenen <a href="https://en.wiktionary.org/">Wiktionary</a> ve <a href="https://tr.wiktionary.org/">Vikisözlük</a> verileri
          <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.tr"> CC BY-SA 4.0</a> kapsamındadır.
          Maddelere yazım, sınıflandırma ve sıralama düzenlemeleri uyguladık. Diğer kaynaklar arasında <a href="https://freedict.org/">FreeDict</a> ve Tatoeba yer alır.</p>
      </section>
    </main>
  );
}
