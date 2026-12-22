import type { Metadata } from "next";
import Link from "next/link";
import { termSources } from "@/data/term-sources";
import styles from "./sources.module.css";

export const metadata: Metadata = {
  title: "Kaynaklar ve lisanslar",
  description: "Tilmaç’taki kelimelerin, alan terimlerinin ve örnek cümlelerin kaynakları ile kullanım lisansları.",
  alternates: { canonical: "/kaynaklar" },
};

export default function SourcesPage() {
  return (
    <main className={styles.page}>
      <Link href="/" prefetch={false}>← Çeviriye dön</Link>
      <h1>Kaynaklar ve lisanslar</h1>
      <p>Tilmaç, açık sözlükleri ve çift dilli örnekleri kendi hazırladığı çevirilerle bir araya getirir.
        Alan terimlerini seçerken aşağıdaki kurumların yayınlarından da yararlanıyoruz.</p>

      <section>
        <h2>24 alanda terimler ve kalıplar</h2>
        <p><a href="/kaynak/alanlar.txt">Tilmaç için hazırladığımız çevirileri</a> ve
          <a href="/kaynak/alan-sayilari.txt"> alanlara göre yeni kayıt sayılarını</a> inceleyebilirsiniz.
          Listelerdeki kodlar konu alanlarını gösterir. Bir terim birden çok sektörde kullanılabilir.
          Kaynaklardan seçilen çiftleri yazım ve anlam yakınlığı açısından otomatik olarak
          taradık. Her çeviri alan uzmanı incelemesinden geçmedi.</p>
        <details>
          <summary>Yeni kayıtların kaynakları ve lisansları</summary>
          <p>Makale yazarlarının Türkçe ve İngilizce terimlerini Musa Peker’in
            <a href="https://huggingface.co/datasets/musapeker/dergipark-tr-en-abstracts"> DergiPark derleminden</a> seçtik.
            Dergi lisansı CC BY veya CC BY-SA olan kayıtları ayrı tuttuk. Anahtar
            sözcükleri ve birden fazla makalede geçen kısa ifadeleri eşleştirdik.
            Yazımı ve büyük harfleri düzenledik. Makale metinlerinin hakları yazarlarına ve dergilerine aittir.</p>
          <ul>
            <li><a href="/kaynak/dergipark-teknik.txt">Teknik terimler</a>,
              <a href="/kaynak/dergipark-meslek.txt"> mesleki terimler</a> ve
              <a href="/kaynak/dergipark-egitim-saglik.txt"> eğitim ve sağlık</a> seçkileri
              <a href="https://creativecommons.org/licenses/by/4.0/deed.tr"> CC BY</a> kapsamındadır.</li>
            <li><a href="/kaynak/dergipark-sa.txt">Aynı lisansla paylaşılan terimler</a> için
              <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.tr"> CC BY-SA</a> geçerlidir.</li>
          </ul>
          <p>Son sütunda her kaynak için dergi kodu ve makale numarası yer alır.
            Yazar ve yayın bilgilerine ulaşmak için
            <a href="https://dergipark.org.tr/en/pub/sagakaderg/article/1000065"> bu örnek bağlantıdaki</a>
            {" "}dergi kodunu ve makale numarasını değiştirin. İki kaynak varsa aralarında virgül bulunur.</p>
          <p><a href="/kaynak/tatoeba-konusma.txt">Konuşma örnekleri</a> ve
            <a href="/kaynak/tatoeba-is-seyahat.txt"> iş, seyahat ve diğer alanlardaki ifadeler</a>
            {" "}aşağıda açıklanan Tatoeba arşivinden gelir. Sondaki noktalama işaretini kaldırdık,
            bazı yazımları düzelttik. Dosyalarda iki dilde de cümle numaraları ve katkıcılar yer alır.
            Lisans <a href="https://creativecommons.org/licenses/by/2.0/fr/">CC BY 2.0 Fransa</a>.</p>
          <p><a href="/kaynak/odoo.txt">Odoo Community seçkisi</a> için
            <a href="/kaynak/odoo-lisans.txt"> LGPL v3 ve telif bildirimi</a> geçerlidir.
            Odoo S.A. ve katkıcıların çevirilerinden seçtiğimiz terimlerin yazımını düzenleyip alan kodu ekledik.
            Özgün çevirmen bilgileri için
            <a href="https://github.com/odoo/odoo/tree/f45e40046f1e9e43fb5b0f47f48d4941cf7408b9/addons"> modül dizininde</a>
            {" "}son sütunda belirtilen modülün <code>i18n/tr.po</code> dosyasına bakın.</p>
          <p><a href="/kaynak/microsoft-alan.txt">Microsoft terimleri</a> için
            <a href="/kaynak/ms-pl.txt"> Microsoft Public License</a>,
            <a href="/kaynak/vikiveri-alan.txt"> Vikiveri başlıkları</a> için
            <a href="https://www.wikidata.org/wiki/Wikidata:Licensing"> CC0</a> geçerlidir.
            Terim kimlikleri son sütundadır.</p>
        </details>
      </section>
      <section>
        <h2>Günlük İngilizce ve iş yazışmaları</h2>
        <p><a href="/kaynak/ifadeler.txt">Günlük ve iş İngilizcesi kalıpları</a> için Türkçe karşılıkları Tilmaç’ta hazırladık.
          İngilizce kullanımları kontrol ederken ABD Dışişleri Bakanlığının
          <a href="https://americanenglish.state.gov/resources/loop" lang="en"> In the Loop</a> kılavuzundan,
          <a href="https://dictionary.cambridge.org/dictionary/english/" lang="en"> Cambridge Dictionary</a> ve
          <a href="https://tatoeba.org/"> Tatoeba</a> örneklerinden yararlandık.</p>
        <p>Listede <code>loop</code> kılavuzu, <code>cambridge</code> sözlük maddesini,
          <code> tatoeba</code> İngilizce örneğin numarasını ve yazarını gösterir.
          <code> topic</code> işaretli kalıpları ise British Council’ın
          <a href="https://learnenglish.britishcouncil.org/free-resources/speaking"> konuşma</a> ve
          <a href="https://www.teachingenglish.org.uk/teaching-resources/teaching-adults/english-business/meetings-3-managing-meeting"> toplantı yönetimi</a>
          gibi derslerindeki konulardan yola çıkarak hazırladık.</p>
        <p>Konuşma kalıpları ve örnek cümleler arasında <a href="https://tatoeba.org/">Tatoeba</a> katkıcılarının
          metinleri yer alıyor. Yeni seçkiyi <a href="https://www.manythings.org/anki/">ManyThings</a> üzerinden
          aldık. İfadeleri madde başına dönüştürürken sondaki noktalama işaretlerini kaldırdık.</p>
        <p><a href="https://creativecommons.org/licenses/by/2.0/fr/">CC BY 2.0 Fransa</a> lisanslı
          bu seçkide her iki dildeki katkıcıyı ve özgün cümleyi aşağıdaki listelerde bulabilirsiniz.</p>
        <ul>
          <li><a href="/kaynak/tatoeba-talk.txt">Konuşma kalıpları ve katkıcılar</a></li>
          <li><a href="/kaynak/tatoeba-examples.txt">Örnek cümleler ve katkıcılar</a></li>
          <li><a href="/kaynak/tatoeba-daily.txt">Günlük ifadeler ve katkıcılar</a></li>
          <li><a href="/kaynak/tatoeba-trade.txt">İş hayatında kullanılan ifadeler ve katkıcılar</a></li>
        </ul>
        <p>Son iki listede özgün cümlelerin numaraları ve yazarları yer alıyor.
          Bir cümleyi açmak için <a href="https://tatoeba.org/en/sentences/show/505870">bu örnek bağlantının</a> sonundaki
          sayıyı ilgili dilin cümle numarasıyla değiştirin.</p>
        <p>Tilmaç için ayrıca öbek fiiller, deyimler, e-posta kalıpları ve çift dilli kullanım örnekleri hazırladık.
          Öbek fiillerdeki kelime sıralaması için British Council’ın
          <a href="https://learnenglish.britishcouncil.org/free-resources/grammar/c1/word-order-phrasal-verbs" lang="en"> Word order in phrasal verbs</a> dersinden yararlandık.</p>
      </section>

      <section>
        <h2>Mesleki terimler</h2>
        <p><a href="/kaynak/terimler.txt">Hukuk ve teknik İngilizce seçkisinde</a> her satırın son iki sütununda
          kaynak kodunu ve metinde geçen biçimi bulabilirsiniz. “=” işareti, büyük harf ve noktalama
          farkları dışında aynı sözcüklerin geçtiğini gösterir. Türkçe karşılıkları Tilmaç için hazırladık.</p>
        <details>
          <summary>Seçkinin kaynakları</summary>
          <ul>
            {Object.entries(termSources).map(([code, source]) => (
              <li key={code}><code>{code}</code> · <a href={source.url}>{source.title}</a></li>
            ))}
          </ul>
        </details>
        <p>Bilişim ve iş süreçleriyle ilgili terimleri <a href="https://learn.microsoft.com/en-us/globalization/reference/microsoft-terminology">Microsoft Terminology Collection</a> içinden seçtik.
          Bir terimin farklı sektörlerde başka karşılıkları olabilir.
          <a href="https://github.com/cozcanco-hash/tilmac/blob/main/data/professional/microsoft.tsv"> Terim listesi</a> özgün kayıt numaralarını içerir.
          Bu seçki için <a href="/kaynak/ms-pl.txt" lang="en">Microsoft Public License</a> geçerlidir.</p>
        <p>Bilim, mühendislik, hukuk ve diğer alanlarda aynı <a href="https://www.wikidata.org/">Vikiveri</a> kavramına bağlı Türkçe ve İngilizce başlıkları
          <a href="https://dumps.wikimedia.org/trwiki/"> Wikimedia verilerinden</a> eşleştirdik.
          <a href="https://github.com/cozcanco-hash/tilmac/blob/main/data/professional/wikidata.tsv"> Kavram listesi</a> her kaydın
          <a href="https://www.wikidata.org/wiki/Wikidata:Licensing"> CC0</a> kapsamındaki Vikiveri kimliğini içerir.</p>
        <p>Eşleştirmeleri yazım ve anlam yakınlığına göre otomatik olarak süzdük. Her terim uzman incelemesinden geçmedi.
          Hukuki ve tıbbi kullanımlarda ilgili kurumun güncel metnini kontrol edin.</p>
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
          <li><a href="https://sozluk.adalet.gov.tr/Harf/%C3%82">Adalet Bakanlığı Hukuk Sözlüğü</a> · âkit</li>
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
        <p>Türkçe yazımda <a href="https://tdk.gov.tr/icerik/yazim-kurallari/duzeltme-isareti/">TDK’nın düzeltme işareti kurallarını</a> esas aldık.
          “Hala” ve “hâlâ” gibi anlamı değişen sözcükler ayrı sonuçlarda gösterilir.</p>
        <p><a href="https://kaikki.org/">Kaikki</a> üzerinden derlenen <a href="https://en.wiktionary.org/">Wiktionary</a> ve <a href="https://tr.wiktionary.org/">Vikisözlük</a> verileri
          <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.tr"> CC BY-SA 4.0</a> kapsamındadır.
          Maddelere yazım, sınıflandırma ve sıralama düzenlemeleri uyguladık. Diğer kaynaklar arasında <a href="https://freedict.org/">FreeDict</a> ve Tatoeba yer alır.</p>
      </section>
    </main>
  );
}
