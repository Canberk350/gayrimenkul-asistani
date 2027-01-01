# İlerleme

Açık işler, denenmeyenler ve sonraki fikirler: `docs/yapilacaklar.md`.

## ChatGPT dosyaları görüyor, Gemini beklemesi (1 Ocak 2027)

- **Sebep (destek dosyası, 1 Ocak):** Gemini 300 saniyede çalışırken kesiliyordu (60 adım, yüksek çözünürlüklü okumalar, 140 MB'lık video denemeleri). Sırada 5 saniyede baştan başlatmak okunan dosyaları da siliyordu. ChatGPT ise dosya açamıyordu; sohbet bir ilana bağlı değilse "fotoğraflara bak" da bir şey göndermiyordu.
- **ChatGPT:** `scripts/file-reader.mjs` (yerel MCP sunucusu) ile fotoğraf, PDF (taranmış sayfalar görüntü olarak) ve metin açıyor. Yalnızca listeler ve okur; `denyRead`, gizli dosyalar ve klasör dışına çıkan bağlantılar kodla reddedilir. Onay ayarına dokunulmadı. Yeni paketler: `pdfjs-dist`, `@napi-rs/canvas`.
- GPT-6 Luna araçları `exec` içinden çağırıyor ve MCP araçlarını listede görmüyor; çağrı biçimi bu yüzden `config/providers.json` → `codex.note` içinde yazılı.
- **Grok:** yalnızca sohbete yüklenen dosyalar (`uploadsOnly`).
- **Bekleme** (`routing.handover`): toplam 15 sn sıra, 60 sn sessizlik ya da 2 dakika aşılırsa dosyaları gören sıradaki yapay zeka devralır; başka bir hatada da öyle. Yetiştiremeyen 15 dakika sona kalır (otomatik seçimde), sonraki mesaj onu beklemez. Devralacak kimse yoksa sınır 10 dakika; dosya okunduysa baştan başlatmak için 45 sn beklenir (`workedWaitingMs`).
- **Denendi (1 Ocak):** sahte ofiste babamın mesajı aynen, gerçek GPT ve Gemini ile. İkisi de taranmış yetki belgesinden m²'yi okudu, havadan çekimlerdeki ağaçları doğru saydı (12 ve 9), iki sahibinden kartı hazırladı (GPT 44 sn, Gemini 41 sn). GPT'nin ilan metnine "teyit edin" yazması `role.md` kuralıyla düzeldi; fiyatı artık soruyor.
- **Form bilgileri kartta:** fiyat, ada, parsel, imar gibi bilgiler paylaşım bloğunda ayrı satır (`src/lib/listing-form.ts`, göç 010). Sohbette söylenen, İlan bilgileri'nden önce gelir; fiyatlar farklıysa uyarı çıkar.
- **sahibinden formu:** koşulları otomasyonu yasaklıyor; Canberk riski bilerek doldurulmasına karar verdi (`docs/platforms.md`). Gerçek formda, Canberk'in bireysel hesabında kural onayına kadar dolduruldu; ölçülen alanlarla `fillSahibinden` yazıldı, yalnızca satılık arsa. Seçenek tam uymuyorsa boş bırakılıp danışmana söylenir. Uygulamanın kodu gerçek formda var olan taslak üzerinde denendi: alanlar, özellikler ve fotoğraf tamam. Kategori adımı ve "Okudum, anladım" uyarısında bekleme yalnızca sahte sayfada (`experiments/sahte-sahibinden`) denendi; fiyat değişince çıkan bu uyarıyı uygulama onaylamaz, danışmanı bekler. **Denenmedi:** babamın hesabının formu (kurumsalsa farklı olabilir), diğer kategoriler, gerçek Gemini yoğunluğunda devir, babamın bilgisayarı.

## Babamın Chrome'unda "engellendi" sayfası, sessiz güncelleme (27 Aralık 2026)

- **Sebep:** bağlantı sayfası, eklentinin kurulu ya da açık olmadığı bir Chrome profilinde açılıyordu. Artık önce eklentinin hangi profilde olduğuna bakılıyor (`src/lib/chrome-profile.ts`) ve o profil açılıyor; eklenti yoksa sayfa hiç açılmıyor, kurulum öneriliyor.
- Kurum yönetimindeki hesapta geliştirici modu kapalıysa rehber bunu söyleyip duruyor. **Denenmedi** (böyle bir hesap yok).
- Rehberin hataları `extension_guide.ended` kaydına yazılıyor; destek dosyasından okunabilir.
- **Denendi:** iki profilli geçici Chrome'da ikinci profile kurulum. **Denenmedi:** babamın bilgisayarı.
- **Güncelleme** artık terminal açmıyor; küçük bir bilgi penceresi (`scripts/guncelleniyor.ps1`) görünüyor. Ayrıntı ve hatalar `logs/update.log`'da.

## Eklenti rehberi, geçmiş grupları, güncelleme yalnızca main'den (27 Aralık 2026)

- Geliştirme `main`'de sürüyor. **Güncelleme ve ilk kurulum yalnızca `main`'i alır**; önceden GitHub'daki herhangi bir dal babamın bilgisayarına gidebiliyordu.
- **Soldaki geçmiş:** Bugün, Dün, Önceki gün, Son 1 hafta, Son 1 ay, Geçmiş işler. İlk ikisi açık gelir; açık sohbetin grubu ve arama sonuçları da açıktır.
- **Eklenti kurulumu:** Chrome, mağaza dışındaki eklentiyi bir programa kurdurmuyor. `scripts/eklenti-rehberi.ps1` Chrome'un gerçek düğmelerini kırmızı çerçeveyle gösterir ve klasör yolunu yazar; düğmelere kullanıcı basar. Eklenti eksikse uygulama açılınca önerilir ("Sonra" bir sonraki açılışa kadar).
- "Ayrı pencereye dön" seçilmişse önerilmez. Eklentinin varlığı Chrome'un ayar dosyasındaki tek kayda bakılarak anlaşılır.
- **Denendi:** geçici Chrome profilinde, Türkçe Chrome'da baştan sona. **Denenmedi:** babamın bilgisayarı, İngilizce Chrome, birden çok ekran.
- **Bilinen risk:** eklenti, bu bilgisayarda çalışan başka bir programın isteğini uygulamanınkinden ayıramaz. Web sayfaları ve internetten gelenler ulaşamaz.

## Günlük Chrome ile gerçek sitelerde deneme (27 Aralık 2026)

Canberk'in hesapları, eklentiyle bağlı günlük Chrome. Hiçbir şey paylaşılmadı; her deneme son düğmede durdu.

| Site | Son düğmeye kadar gelen türler (süre) |
| --- | --- |
| Instagram | 2 fotoğraflı gönderi (13 sn), kapaklı Reels (13 sn) |
| Facebook | Fotoğraf (10 sn), video (9 sn), metin (10 sn), hikaye (6 sn), Reels (75 sn, yükleme uzun) |
| YouTube | Shorts (30 sn), kapaklı yatay video (14 sn) |
| LinkedIn | Fotoğraf (13 sn), video (17 sn), metin (16 sn). Güvenlik uyarısı çıkmadı |
| WhatsApp Web | Yalnız metin, fotoğraflı, iki fotoğraflı ve videolu mesaj (17-18 sn); fotoğraflı ve kısa videolu Durum (11-14 sn) |

- **WhatsApp Web'de yanlış "Hazır" düzeltildi.** Fotoğraf sohbetteki çıkartma alanına gidiyordu; Durum'da ana sayfadaki "Belgeyi gönder" son düğme sanılıyordu. Artık dosya yolu sabit adımla açılıyor (`config/publish.json` → `attach`), üstü örtülü düğmeler sayılmıyor ve dosya ekranda görünmeden "Hazır" denmiyor. Yapay zeka yalnızca bu yol tutmazsa soruluyor.
- **Durum videosu en çok 10 MB** (WhatsApp Web'in sınırı). Sitenin uyarısı kartta gösteriliyor.
- **Facebook'un "Anında ilet bildirimleri isteği" penceresi** formu örtüyordu; izin verilmeden kapatılıyor (`notes`).
- Instagram açıklama kutusu İngilizce sayfada, LinkedIn'de "Medya" düğmesi adıyla bulunuyor.
- **Denenmedi:** uygulamanın kendi kartından, Meta Business Suite (Instagram hikaye), MyRemax.

## Masaüstü ve İndirilenler (27 Aralık 2026)

- Gemini ve GPT iki klasörü görüyor; taşıma, ad değiştirme, silme ve metin değiştirme önerisi onaydan sonra uygulama tarafından yapılıyor (`src/lib/moves.ts`, `areas.ts`, `recycle.ts`, şema 9). Hepsi geri alınabiliyor.
- Grok yalnızca masaüstünü okuyor; İndirilenler ona kapalı, dosya işlemi önerileri kodla atılıyor (`config/providers.json`: `areas`, `proposesFileWork`).
- Ofis klasöründe silme ve içerik değiştirme yok. Uygulamanın ve ofisin kendi klasörü "Masaüstü/..." yoluyla taşınamaz, silinemez.
- **G.M.D** (`config/office.json` → `keepFolders`): oradan taşıma kopyalamaya döner, aslı kalır; içi silinmez, değişmez. Oraya dosya konabilir. Klasör adından tanınır, yeri fark etmez.
- Klasör listesi yalnızca mesaj masaüstü, indirilenler ya da silmeyle ilgiliyse gönderiliyor (en yeni 150 satır).

## Paylaşım günlük Chrome'da (27 Aralık 2026, yalnızca `ai-media-automation`)

- **Neden:** babam her gün kullandığı Chrome'da zaten giriş yapmış; ayrı pencerede yeniden girmek gerekmesin (Canberk'in kararı). Chrome, günlük profilin dışarıdan yönetilmesine izin vermiyor; bu yüzden uygulamanın kendi eklentisi var: `chrome-eklentisi/`.
- **Nasıl:** `src/lib/daily-chrome.ts` rastgele bir yerel kapıda, tek kullanımlık anahtarla bekler ve eklentinin sayfasını Chrome'da açar. Eklenti bir sekme açar, yalnızca o sekmenin komutlarını taşır. `publish.ts`'teki adımlar aynen çalışır. Form hazır olunca ya da durunca bağlantı kesilir, sekme kullanıcıda kalır.
- **Sınırlar:** yalnızca sosyal medya siteleri; başka adres, çerez ve depolama komutları, başka sekme yok. Giriş ekranı çıkarsa bağlantı bırakılır, şifre yazılırken uygulama bağlı değildir.
- **Ayarlar → Günlük Chrome:** kurulum adımları ve **Bağlan**. Eklenti cevap verirse açılır (`chrome.daily`); vermezse eski ayrı pencere kullanılmaya devam eder.
- Chrome eklentinin program tarafından yüklenmesine izin vermiyor; bir kez elle yükleniyor (Geliştirici modu).
- **Denendi:** geçici Chrome profilinde sahte YouTube ile (`tests/daily-chrome.test.ts`). YouTube Shorts gerçek hesapta eski ayrı pencerede Yayınla'ya kadar denendi (21 sn).
- Gerçek sitelerdeki deneme: yukarıdaki bölüm.

## Bütün siteler Instagram gibi: son düğmeye kadar dolar (26 Aralık 2026, yalnızca `ai-media-automation`)

- **Canberk'in kararı:** YouTube ve LinkedIn de sabit adımlarla doluyor. İkisinin koşulları otomatik araçları yasaklıyor; hesap kısıtlanma riski biliniyor ve Ayarlar'da yazıyor. Bu iki sitede yapay zeka devralmaz.
- **Facebook:** gönderi, Reels (`reelsUrl`) ve hikaye (`storyUrl`). Üçü de gerçek hesapta Paylaş'a kadar denendi (10, 10 ve 5 sn). Hikayede metin yok.
- **YouTube video ve Shorts:** başlık, açıklama, kapak, "çocuklara özel değil", "Herkese açık"; Yayınla'da durur. Kapak eklenemezse kullanıcıya bırakılır. Dosya seçilince kanalda gizli taslak oluşur. Google otomatik pencerede girişe izin vermediği için giriş Ayarlar'dan.
- **LinkedIn:** metin, fotoğraflar (en çok 9) ya da video.
- Facebook'ta "Post" düğmesi yapay zekaya da yasak (`forbidden`).

## Yazarak paylaşım denemeleri: gerçek Gemini, Instagram ve WhatsApp (26 Aralık 2026, yalnızca `ai-media-automation`)

- **Eski sunucu:** uygulama açıkken yeniden derlenirse kısayol eskisini açmaya devam ediyordu. Artık sunucu derlemeden eskiyse (`startedAt`) ve meşgul değilse yeniden başlatılıyor.
- **Soru yerine kart:** ilanda birden çok video varsa yapay zeka seçip kartı hazırlıyor; karttaki **Bu ilanın videoları** listesinden değiştiriliyor (`changeShareVideo`, yalnızca aynı ilanın videoları).
- **"Yapmadı", "devam et"** deyince kart yeniden geliyor.
- **Gemini'ye daha çok süre:** paylaşımda sessizlik sınırı 25 → 45 sn, toplam 60 → 120 sn. Dosyaları incelerken ChatGPT'ye geçiyordu.
- **Telefon:** danışmanın yazmadığı ve Ayarlar'da olmayan numara metinden çıkarılıyor (`dropStrangePhones`). Danışmanın kendi numarası **Ayarlar → Telefonunuz**'da.
- **Gizli not:** başlığı bozuk yazılan durum notu da ayıklanıyor (ChatGPT'de görüldü).
- **Kaybolan mesaj:** "Yeni sohbet"e basıp hemen yazılan mesaj, sohbet açılana kadar bekletiliyor; önce sessizce siliniyordu.
- **İnternet yoksa** paylaşım bunu söylüyor, yapay zekaya devretmiyor.
- **Gerçekte denendi, Paylaş/Gönder'e basılmadı:** Instagram Reels (kaydırılan kapakla, 12 sn), iki fotoğraflı Instagram gönderisi (6 sn), numaraya video + yazı (6 sn), iki fotoğraflı Durum (11 sn).
- **Denenmedi:** gerçek Instagram'da giriş yaptıktan sonra devam etme.

## Kısayoldan güncelleme, WhatsApp'ta kişi bulma, kapak şeridi, etiketler (26 Aralık 2026, yalnızca `ai-media-automation`)

- **Güncelleme** (`scripts/launch.mjs`, `scripts/lib/updates.mjs`): simgeye her tıklamada GitHub'daki bütün dallara bakılır. Kurulu sürümün devamı olan en yeni sürüm kurulur; `ai-media-automation`'da yenisi varsa önce o. Kurulumu yine `update.mjs` yapar (yedek, geri dönüş).
  - Cevap, paylaşım ya da video sürerken ve paylaşım penceresi açıkken güncellemez (`/api/health` → `busy`). Yerel değişiklik ya da internet yoksa dokunmaz.
  - Açılmayan sürüm 24 saat yeniden denenmez. Penceresi kapatılan güncelleme hemen ya da sonraki tıklamada tamamlanır.
  - **Dikkat:** başka bir daldan güncellenen bilgisayar, o dal `ai-media-automation`'a birleştirilmeden bu daldan yeni sürüm alamaz.
  - Deneme kopyasında gerçek derlemeyle görüldü: başka daldan güncelleme, bozuk sürümden dönüş, yarıda kesilme.
- **WhatsApp'ta kişi** (`src/lib/whatsapp.ts`, `PERSON`): numara yoksa ad WhatsApp'ın arama kutusunda aranır. Tek eşleşmede satıra tıklanır (o noktada o kişinin satırı olduğu doğrulanarak), yazı ve dosya eklenir, Gönder'de durulur. Birden çok ya da hiç eşleşme yoksa kişiyi danışman seçer. Kutuda yarım yazı varsa dokunulmaz. Yalnızca yazıdan oluşan mesajda da çalışır.
  - Gerçek WhatsApp'ta Canberk'in kendi numarasıyla denendi, hiçbir şey gönderilmedi. Rehberde adla kayıtlı bir kişide denenmedi.
- **Kapak** (`cover-picker.tsx`): Instagram'daki gibi film şeridi ve kaydırılan çerçeve. Yapay zeka kapak önermiyor, video kareleri artık ona gönderilmiyor.
- **Etiketler** (`src/lib/tags.ts`, `config/tags.json`): hepsi küçük harf; `#remaxflex #remaxflextürkiye` her zaman eklenir. Instagram Aralık 2025'ten beri en çok 5 etiket kabul ediyor (`tagLimit`): 3 ilan + 2 ofis. Ofisin Instagram hesabının adı doğrulanamadı; bilinince `mention` alanına yazılacak.

## Kurulum, tek ekranlık kart, öne gelen Chrome (26 Aralık 2026, yalnızca `ai-media-automation`)

- **`scripts/tools.ps1`:** eksik olan Gemini (agy), ChatGPT (codex), Grok ve Google Chrome'u kurar. `kur.cmd`, `Emlak-Asistani-Kurulum.cmd`, `guncelle.cmd` ve Ayarlar'daki **Bilgisayara kur** düğmesi bunu kullanır. Biri kurulamazsa diğerleri sürer.
- **İlk kurulum artık `ai-media-automation` dalını indirir** (dal GitHub'dan silinince `main`). Kurulum dosyası bu daldan alınmalı; `main`'deki eski dosya eski sürümü kurar.
- **Tarayıcı aracı:** ayrı eklenti ya da CLI'ların kendi tarayıcı aracı kurulmuyor. Onlarda Paylaş'a basmayı kod engelleyemez; bizimkinde (`browser-agent.ts` + `playwright-core`, paketlerle gelir) engelliyor ve Gemini ile ChatGPT'nin ikisi de kullanabiliyor.
- **Kart tek ekran:** bütün dosyaların önizlemesi, metin, kapak, sırayla ne olacağı ve **Paylaşıma ilerle**. Sabit adım varsa o, yoksa doğrudan yapay zeka çalışır; yapılanlar kartta işaretlenir.
- **Sabit adım takılırsa** yapay zeka yeni sekmede baştan dener (giriş yapılmadıysa ya da güvenlik kilidiyse denemez; kapak o yolda danışmana kalır). O da takılırsa sayfa açık kalır, danışman devam eder.
- **Chrome öne gelir** (`src/lib/foreground.ts`): gerçek pencerede denendi, VS Code öndeyken Chrome öne geçti.
- LinkedIn ve YouTube'da tıklama hâlâ yok (koşulları yasaklıyor); sayfa açılır, metin kopyalanır.

## Sosyal medya hesapları ve tarayıcıda yapay zeka (26 Aralık 2026, yalnızca `ai-media-automation`)

- **Ayarlar → Sosyal medya hesapları** (`config/social.json`, `src/lib/social.ts`): Instagram, Facebook, WhatsApp Web, LinkedIn, YouTube. Giriş, uygulamanın kendi Chrome profilinde, normal bir pencerede elle yapılıyor. Durum yalnızca çerez **adlarından** anlaşılıyor; değer ve şifre okunmuyor. Pencere açıkken dosya kilitli, kapanınca görünüyor. WhatsApp Web'in durumu buradan anlaşılmıyor.
- **Tarayıcıda yapay zeka** (`src/lib/browser-agent.ts`): kartta "Onayla, yapay zeka tarayıcıda hazırlasın". Instagram, Facebook (Reels, hikaye dahil), WhatsApp Web (Durum, numarası yazılmış mesaj).
  - Yapay zeka tarayıcıya dokunmuyor: düğmelerin numaralı listesini görüp birini seçiyor, uygulama basıyor. Metnin kendisi, akış ve sohbet listesi gönderilmiyor; düğme adları Gemini'ye ya da ChatGPT'ye gidiyor. Grok kullanılmıyor.
  - Paylaş/Gönder/Hikayene ekle ile silme, çıkış, takip, beğeni, reklam düğmeleri kilitli. Site dışına çıkınca, giriş yapılmayınca ya da 14 adımda bitmeyince duruyor.
  - LinkedIn ve YouTube bilerek yok (koşulları yasaklıyor). Meta ve WhatsApp koşulları da izinsiz otomasyonu yasaklıyor; risk sürüyor.
- Gerçek Gemini ile sahte Facebook'ta: metni yazdı, fotoğrafta takıldı, Paylaş'a basmadı; adım başına 8-19 sn. Düzeltmeden sonra aynı cevaplar testte tekrar oynatıldı ve form tamamlandı; gerçek yapay zeka ile yeniden denenmedi.
- Gerçek sitelerde denenmedi (giriş gerekiyor). API ile doğrudan yayınlama Meta geliştirici uygulaması bekliyor.

## Bütün paylaşım türleri (26 Aralık 2026, yalnızca `ai-media-automation`)

- **Instagram:** gönderide 10'a kadar fotoğraf (kaydırmalı) form doldurma ile gidiyor. Kapaksız gönderide İleri'ye sayfa değişmeden iki kez basma hatası düzeltildi.
- **Facebook gönderi:** metin, fotoğraflar ya da video ayrı Chrome penceresinde dolduruluyor; İleri/Paylaş'ta duruyor. Düğme adları gerçek sayfada denenmedi (`config/publish.json`); bulunamazsa duruyor, elle adımlar çıkıyor.
- **Facebook Reels, hikaye; YouTube video, Shorts:** seçilebiliyor, doğru sayfa açılıyor, elle paylaşılıyor.
- **LinkedIn:** gönderi kutusu metinle açılması için `shareActive` bağlantısı kullanılıyor; tıklama yok.
- Harf sınırları (`limits`): Instagram 2200, LinkedIn 3000, YouTube 100/5000. Aşan metin açılmadan söyleniyor.
- Paylaşım penceresinde birden çok fotoğraf sırayla seçiliyor.
- **Gerçek sayfada denenecek (giriş gerekiyor):** Instagram gönderi, kaydırmalı, reels, `instagram.com/create/story`; Facebook gönderi, hikaye, Reels; LinkedIn metin bağlantısı; YouTube Studio.

## Faz 8: Raporlar ve arama (26 Aralık 2026)

- **Arama** (`src/lib/search.ts`, şema 8, FTS5): soldaki kutu ilanlarda, mesajlarda ve yapılan işlerde arıyor. I/ı/İ/i ve ş/s, ğ/g gibi harfler aynı sayılıyor. Dizin veritabanı tetikleyicileriyle güncel kalıyor.
- **Rapor** (`src/lib/reports.ts`, `/rapor`): ilan ve tarih aralığına göre hazır SQL. Platformlara göre paylaşımlar, paylaşım listesi, WhatsApp'ta açılan kişi mesajları (isim ve numara yok), hazırlanan dosyalar ve videolar. Kayıt yoksa "Kayıt bulunamadı".
- **PDF:** bilgisayardaki Chrome (yoksa Edge) ile, görünmeden, internete kapalı olarak basılıyor (`src/lib/pdf.ts`).
- **Sohbette:** "Bu ilanın raporunu çıkar" denince sayıları uygulama hesaplayıp cevabın altına ekliyor. Yapay zekaya yalnızca bu satırlar gidiyor ve ondan rakamsız özet isteniyor.
- Serbest text-to-SQL yok. Paylaşım sayıları Faz 6'dan sonraki kayıtlardan geliyor; daha eski paylaşımlar raporda yok.

## Faz 7: Diğer platformlar (26 Aralık 2026)

- Bütün platformlar aynı akışı kullanıyor: kart, onay, kayıt, günlük sınır, "paylaştınız mı?" sorusu. Tekrar engeli testi `config/platforms.json` içindeki her platform için dönüyor.

| Platform | Nasıl |
| --- | --- |
| Instagram (gönderi, reels) | Form ayrı Chrome penceresinde dolduruluyor, Paylaş'tan önce duruyor |
| WhatsApp mesaj ve Durum | Dosya kendiliğinden ekleniyor, gönder tuşundan önce duruyor |
| Facebook, LinkedIn, YouTube, hikaye | Sayfa açılıyor; başlık, metin ve etiketler tek tek kopyalanıyor |
| sahibinden.com, MyRemax | Aynısı, ilanın fiyat, metrekare gibi bilgileriyle |

- LinkedIn tarayıcı otomasyonunu yasaklıyor. YouTube ve LinkedIn API'si için Google Cloud / LinkedIn geliştirici hesabı ve babamın izni gerekiyor; kurulmadı.

## Faz 6: Paylaşım kaydı ve güvenlik (26 Aralık 2026)

- **Kayıt** (`src/lib/publications.ts`, şema 7): bir paylaşım açılmadan önce `publications` tablosuna yazılıyor. İlan + platform + tür + içerik (metin ve dosyaların sha256'sı) için tek satır olabiliyor.
- **Sonucu danışman söylüyor:** kartta "Evet, paylaştım / Hayır, paylaşmadım / Emin değilim". Cevap gelmeden ya da "emin değilim"de aynısı başka karttan açılamıyor, uygulama kendiliğinden tekrar denemiyor. "Paylaştım" denen içerik bir daha açılamıyor.
- **Günlük sınır:** platform başına 3 (`config/platforms.json` → `dailyLimit`). "Paylaşmadım" denenler sayılmıyor. Kişiye giden WhatsApp mesajı sayılmıyor, Durum sayılıyor.
- Uygulama yarıda kapanırsa kayıt "cevap bekliyor" olarak kalıyor. İlk açılış hata verirse "paylaşılmadı" oluyor.
- **Yardımcı mod:** sahibinden.com ve MyRemax kartında bilgiler tek tek kopyalanıyor; tarayıcı otomasyonu yok (sebebi `docs/platforms.md`). MyRemax'ın kendi panel adresi bilinmiyor, şimdilik remax.com.tr açılıyor.
- **İlan bağlantısı:** İlan bilgileri'ne eklendi, paylaşım metnine yazılıyor. Metinde bağlantı yoksa kart uyarıyor ama engellemiyor (EİDS, `docs/platforms.md`).
- Bilinen sınır: metinde tek kelime değişirse başka içerik sayılır; ona yalnızca günlük sınır bakar.

## Faz 5: Video (26 Aralık 2026)

- **Video yap** (ilan seçiliyken üstteki düğme) ya da sohbette "video yap": fotoğraflar ve videolardan sahneler, sırayla. İki şablon: *Fotoğraflardan slayt*, *Hızlı tanıtım*. Biçimler: Reels/Shorts, hikaye, YouTube; ayarlar `config/video.json`.
- `src/lib/video.ts`: yapay zeka yalnızca şablon ve dosya adı verir, ffmpeg komutunu kod kurar. Fiyat, metrekare ve konum `listings` tablosundan yazılır. Kaynak dosyalar yalnızca okunur; sonuç ilanın `yapay-zeka/<tarih>/` klasöründe yeni dosyadır ve sohbette izlenir. Aynı anda tek video, yüzde ve **Durdur** var.
- ffmpeg 4.1, `@ffmpeg-installer/win32-x64` paketiyle geliyor (kurulum betiği yok, 64 MB). Babamda ayrıca kurulum gerekmez.
- Telefon fotoğraflarının yönü (EXIF) kodda düzeltilir; ffmpeg bunu yapmıyor.
- Müzik: ofis klasörüne `MÜZİKLER` klasörü açılıp telifsiz müzik konursa seçilebilir. Uygulama müzik getirmez.
- Sahne seçimi elle: videodan 8 kare gösterilir. Yapay zekaya kare gönderip seçtirme eklenmedi.
- **Bekleyen:** Canberk iki şablonu onaylayınca "Lüks daire" ve "Balık gözü tur". HEIC (iPhone) fotoğraflar desteklenmiyor. Gerçek telefon videosuyla denenmedi; döndürme bilgisi yapay bir dosyayla sınandı.

## Faz 4: İlanlar ve dosyalar (26 Aralık 2026)

- İlan açma, bitirme (arşiv: `İLANLARIM`), taşıma ve geri alma önceden vardı. Eklenenler:
- **İlan bilgileri** (üstteki düğme): ad, sahip, satılık/kiralık, konum, fiyat, metrekare, oda. `listings` tablosunda; klasör taşınınca kayıt da izler, aktif klasörden çıkınca `closed` olur. Yapay zekaya "kesin bilgi" olarak gider; video ve rapor rakamları buradan alır (`src/lib/listing-details.ts`).
- **İlan klasörüne kaydet** (dosyalı mesajın altında): dosyalar türüne göre FOTOĞRAFLAR, VİDEOLAR ya da EVRAKLAR'a **kopyalanır**; var olan klasör adı kullanılır, üzerine yazılmaz (`src/lib/listing-files.ts`).
- Olaylar artık ilana bağlanıyor (`events.listing_id`), raporlar için.
- Testler: ofis dışı yol, aynı adlı dosya, başka programda açık dosya, onaysız taşımama, geri alma.

## WhatsApp mesajına dosyayı kendiliğinden ekleme (26 Aralık 2026)

- **Dal:** iş `ai-media-automation` dalında. `guncelle.cmd` artık bu dalı izler (`UPDATE_BRANCH`, `scripts/update.mjs`); dal GitHub'dan silinirse `main`'e döner. Babamda geçiş için bir kez **iki defa** çalıştırılmalı.
- **`src/lib/whatsapp.ts`:** sohbet metni hazır açılır, Windows erişilebilirlik arayüzüyle (UIA) içinde bizim metnimiz olan mesaj kutusu beklenir, yalnızca oraya Ctrl+V yapılır. Başka tuşa ve Gönder'e basılmaz. Kutu bulunamazsa durur, elle yapılacak adımı yazar.
- **Gerçek WhatsApp'ta denendi** (2.2649, Türkçe): kişiye mesaj 4,7 sn, metin açıklamaya geçti. Kişi seçmeli akış yalnızca sahte pencerede denendi.
- **Durum** da otomatik: Durum → Durum ekle → Fotoğraflar ve Videolar → dosya penceresi. Fotoğraf 7,7 sn, video 5,9 sn; önizlemede duruyor, gönder okuna basılmıyor (adında gönder/paylaş geçen düğmeye basmayı kod reddeder). Düğme adları `config/platforms.json`'da; WhatsApp bir adı değiştirirse oraya eklenir.
- **İkinci gerçek deneme, üç düzeltme:** (1) WhatsApp odağı bir kez alınca Ctrl+V'yi çoğu zaman yok sayıyordu; odak artık iki kez veriliyor (ölçüm: iki kez 6/6, tek 5/6 ve daha az). (2) Aynı sohbette ikinci denemede WhatsApp metni eskisinin arkasına ekliyor; yalnızca bizim metnimizin tekrarıysa teke indiriliyor, danışmanın kendi taslağı varsa durulur. (3) Dosya penceresi yeni bir klasörde dosyayı almadan yalnızca klasöre gidebiliyor; pencere açık kaldıkça dosya yeniden veriliyor. Sonuç: mesaj 4/4, yeni klasörden Durum 2/2.

## Gerçek Instagram ekranları (26 Aralık 2026)

Canberk'in izniyle, girişli olduğu Firefox'ta ayrı bir pencerede bakıldı (Türkçe arayüz). Deneme dosyalarıyla son ekrana kadar gidildi, Paylaş'a basılmadı, taslaklar silindi.

- **Gönderi:** menüde doğrudan "Gönderi" (Oluştur yok) → Bilgisayardan seç → Kırp ("Kırpmayı seç" → Orijinal) → İleri → Düzenle → İleri → "Bir açıklama ekle..." → Paylaş.
- **Reels:** aynı yol; dosyadan sonra Kırp ekranının üstüne "Video gönderileri artık Reels videoları oldu / Tamam" geliyor. Düzenle ekranında Kapak fotoğrafı → Bilgisayardan seç çalışıyor.
- **Hikaye:** bilgisayar sitesinde yok. Yapay zekanın Instagram hikaye denemesi kaldırıldı; kart Business Suite'i açıyor.
- Eski ayarla uygulama gerçek sayfada ilk adımda dururdu. `config/publish.json`, `publish.ts` ve sahte sayfa gerçeğine göre düzeltildi (eski menü `?eski=1` ile hâlâ deneniyor).
- Son ekranda "Şurada paylaş: Facebook" anahtarı var (kapalı geliyor); tek paylaşımla iki yere gönderebilir, uygulama dokunmuyor.
- **YouTube:** `youtube.com/upload` girişli hesapta yükleme penceresini açıyor. Dosya seçilmedi, çünkü kanala taslak yükler.
- **Denenmedi:** uygulamanın kendisi gerçek Instagram'da (kendi Chrome profilinde giriş yok); açıklama kutusuna yazma ve gizli dosya alanları yalnızca sahte sayfada denendi. Facebook'ta oturum kapalıydı.
- **"Dosyayı göster" Belgelerim'i açıyordu:** yolda boşluk olunca Node bütün parametreyi tırnağa alıyor, Explorer anlamıyordu (`src/lib/reveal.ts`).

## Paylaşımda bekleme yok, WhatsApp Durum, Grok'a arama (26 Aralık 2026)

- **Sebep:** agy bir cevap için birçok sunucu isteği yapıyor (bak, oku, düşün, yaz), her biri 503 sırasına girebiliyor; yeniden başlatma yapılan işi de siliyordu, araya giren başarılı adım sayacı sıfırlıyordu.
- **Paylaşım işlerinde** (`routing.sharing`, `runQuick`): yeniden başlatma yok. Toplam sıra bekleme 5 sn, 25 sn sessizlik ya da toplam 60 sn aşılırsa sıradaki yapay zeka alır: Gemini, ChatGPT, Grok. Yoğun olan 10 dakika sona kalır. Giriş, zaman aşımı gibi hatalarda da geçilir; ağ hatası ve Durdur geçirmez. Klasördeki metin dosyaları mesaja konur ki Gemini daha az istek yapsın. Diğer işlerde eski davranış sürüyor.
- **Grok:** `web_search` açıldı. `web_fetch`, kabuk, yazma ve silme kapalı; dosyayı uygulama oluşturur. Hazırladığı paylaşımı uygulama forma doldurmaz (`fillsForms: false`).
- **WhatsApp:** kişi varsa mesaj; "paylaş" ise Durum (`tür: durum`), yalnızca fotoğraf/video. Dosyanın yolu panoya konur, WhatsApp'ın dosya penceresine yapıştırılır. Durum için hazır bağlantı yok; adımlar WhatsApp yardım sayfasından, gerçek hesapta denenmedi.

## İlan açma ve bitirme (26 Aralık 2026)

- Babamın düzeni: `İLANLARIM/AKTİF İLANLARIM/<ilan>`; `config/office.json` buna göre. Eski adlar da bulunur.
- Yapay zeka ```` ```ilan ```` bloğu yazar (`yeni` ya da `bitti`), klasörü `src/lib/listings.ts` seçer. Yeni ilanın klasörü hemen açılır ve sohbet ona bağlanır. Biten ilan **Taşı** onayıyla `İLANLARIM` içine geçer, **Geri al** çalışır. Bitmiş ilan yeniden söylenirse geri taşımayı önerir.
- İlanın adı ve sahibi `listing_labels` ayarında; klasörle birlikte taşınır.

## Üstteki listede ilan adı ve sahibi (26 Aralık 2026)

- Babamda `İLANLAR/AKTİF İLANLAR`, MÜŞTERİLER'in yanında duruyor; uygulama yalnızca içine bakıyordu. Artık ikisi de bulunuyor (sohbette `../İLANLAR/...` olarak saklanır).
- Ad sırası: uygulamadan verilen ad (`listing_labels` ayarı), `musteri-bilgileri.md` içindeki **Mülk / Portföy Adı**, klasör adı. Sahibi: **Ad Soyad** ya da ilanın içinde durduğu müşteri klasörü. Uzun ad 32 harfte kesilir.
- Babamın klasör yapısı bizdekinden farklı ve görülmedi; bu yüzden tek düzene bağlı değil: AKTİF İLANLAR ofisin 4 seviyesine kadar her yerde, yazımı farklı olsa da bulunur; `<ilan>/` ve `<müşteri>/<ilan>/` düzenleri tanınır; bilgi dosyası ilanın içinde herhangi bir klasörde olabilir, hiç olmayabilir.

## Onaylı paylaşım ve Instagram formunu doldurma (26 Aralık 2026)

- **Paylaşım hazırla** penceresi: ilan, ofisteki video, platformlar. Yapay zeka başlık, metin, etiket ve kapak karesi önerir (8 kareyi tarayıcı çıkarır, ffmpeg gerekmez).
- Kart sırayla ad, metin, etiket, kapak onaylatır. Sunucu **Onayla ve başlat**'ta gelen metni kaydeder; onaysız paylaşım açılmaz (`approved_at`, şema 6).
- Instagram gönderi/reels (tek dosya): `src/lib/publish.ts`, `playwright-core` ile kurulu Chrome'da, ayrı profilde (`paylasim-chrome`), görünür pencerede sabit adımlar. Bütün tıklamalar `safeClick`'ten geçer; Paylaş/Yayınla/Gönder adlı düğmeye basmaz. Alan bulunamazsa durur, `logs` klasörüne ekran görüntüsü koyar. Düğme adları `config/publish.json`'da.
- Diğer platformlar eskisi gibi: sayfa açılır, metin panoda.
- **Denendi:** `experiments/sahte-instagram` (sahte sayfa) üzerinde. **Denenmedi:** gerçek Instagram'da oturum açıkken; düğme adları doğrulanmadı.
- Yapay zekaya doldurtma karşılaştırması (aynı sahte sayfa, birer deneme): sabit adımlar 6,5 sn ve 0 token; Codex 53 sn, 21 araç çağrısı, 425 bin girdi token'ı (409 bini önbellek), hepsi doğru; Gemini (`agy /browser`) 64 sn sonra başlayamadı, çünkü günlük Chrome profilinde uzaktan hata ayıklama açılmasını istiyor.

## Paylaşım kartı: WhatsApp, Instagram, Facebook, LinkedIn, YouTube (26 Aralık 2026)

- Yapay zeka ```` ```paylaş ```` bloğu yazıyor; uygulama (`src/lib/shares.ts`) metni ve dosyaları doğrulayıp cevabın altında kart gösteriyor. Sayfa adresleri ve adımlar `config/platforms.json`'da.
- **WhatsApp:** `whatsapp://send` ile metin hazır açılıyor, dosyalar panoya konuyor (Ctrl+V). Numara yalnızca danışmanın kendi yazdığı mesajda geçiyorsa kullanılıyor.
- **Diğerleri:** metin kopyalanıyor, sayfa varsayılan tarayıcıda açılıyor, dosya Gezgin'de gösteriliyor.
- Hiçbir şey kendiliğinden gönderilmiyor. Aynı paylaşım daha önce açıldıysa kartta uyarı var; gönderilip gönderilmediğini uygulama bilemez.
- Araştırma ve tam otomatik yol: `docs/platforms.md`. Şema 5 (`shares`).

## Aktif ilanlar, takılan Gemini, canlı durum, Ctrl+V (26 Aralık 2026)

- **Takılmanın sebebi (ölçüldü):** Google sunucusu `503 No capacity available for model gemini-helium-*` dönüyor. agy bunu göstermeden bekleyip kendi içinde yeniden deniyor (günlüklerde 4 ile 60 sn arası beklemeler). stream-json'da yalnızca `error_message` adımı görünüyor.
- **Çözüm:** `runWatched` (`cli-provider.ts`), sunucu hatasından 5 sn sonra hâlâ ilerleme yoksa süreci durdurup aynı soruyu yeniden gönderiyor (arka arkaya en çok 10 deneme, toplam süre sınırı 5 dk; arada iş yapılırsa sayaç sıfırlanır). Hiç ses çıkmazsa 90 sn sonra bir kez. Eşikler `config/providers.json` → `agy.stall`.
- 10 deneme de boşa giderse yalnızca o mesajı sıradaki yapay zeka cevaplıyor; Gemini "bitti" sayılmıyor, sonraki mesaj yine onunla başlıyor.
- **Klasör açma:** yapay zeka cevabında ```` ```klasör ```` bloğu yazıyor, klasörü uygulama açıyor (`createFolders`): yalnızca ofis içinde, gizli klasör ve bağlantı yok. Silme kodu hiç yok.
- **Taşıma** (`src/lib/moves.ts`): yapay zeka ```` ```taşı ```` bloğunda `eski -> yeni` satırları yazıyor; liste `file_operations` tablosuna gidiyor, cevabın altında **Taşı** / **Geri al** çıkıyor. Üzerine yazma yok, ofis dışı, gizli klasör, bağlantı ve ana klasörler reddediliyor. Taşınan klasöre bağlı sohbetler yeni yerini izliyor. Bilinen eksik: taşınan klasördeki eski cevapların "Klasörde göster" düğmesi dosyayı bulamaz.
- **ChatGPT görselleri:** `codex exec --image`. Eklenen görseller her zaman, seçili klasörün fotoğrafları mesajda "foto/görsel/resim" ya da dosya adı geçince gidiyor (en çok 8). PDF'ler hâlâ gitmiyor.
- **Canlı durum:** CLI olayları `Progress`'e çevriliyor, ekran saniyede bir `/api/chat/activity` okuyor. Grok tek parça JSON verdiği için onda yalnızca "açılıyor" yazar.
- **Aktif ilanlar:** `MÜŞTERİLER` altında en çok 3 seviyede bulunan `AKTİF İLANLAR` klasörünün içindekiler. Klasör yoksa ya da boşsa müşteri listesi görünür. Uygulama bu klasörü kendisi açmaz.
- Gerçek agy ile denendi: ilan seçimi, yapıştırılan görseli okuma, durum yazısı. Yeniden gönderme yalnızca sahte CLI ile denendi, gerçek 503 anında henüz görülmedi.
- **Ctrl+V:** ekran görüntüsü ve kopyalanan dosyalar.

## Faz 3: Babamın bilgisayarına kurulum (onay bekliyor, 26 Aralık 2026)

**Yapıldı**
- **Kurulum:** `kur.cmd` → `scripts/install.ps1`. Tekrar çalıştırmak güvenli.
  - Kontrol ettikleri: Node.js 22+, npm, git (güncelleme için), OneDrive içinde mi, agy/codex/grok kurulu mu (en az biri şart), ofis klasörü var mı.
  - Sonra `npm ci`, `npm run build`, veri klasörlerini açma ve masaüstü kısayolu (ev simgeli "Emlak Asistanı").
  - Eksikleri `[eksik]`/`[uyarı]` diye sade bir listeyle söylüyor; kritik eksikte duruyor. PowerShell izni yalnızca o çalışma için (`-ExecutionPolicy Bypass`), sistem ayarı değişmiyor.
- **Kısayol:** `wscript scripts\launch.vbs` → `scripts/launch.mjs`. Terminal görünmüyor.
  - `/api/health` ile zaten çalışıyor mu bakıyor; çalışıyorsa yalnızca tarayıcıyı açıyor.
  - Çalışmıyorsa `next start`'ı gizli başlatıp hazır olunca tarayıcıyı açıyor.
  - Aynı anda iki çift tıklamaya kilit dosyası var. Porttaki başka bir programa dokunmuyor.
  - Sorunlarda sade Türkçe mesaj kutusu: port dolu, kurulmamış, Node yok, açılmadı.
- **Günlük yedek** (`src/lib/backup.ts`, `src/instrumentation.ts`): sunucu açılınca ve saatte bir kontrol.
  - Günde bir kez SQLite'ın kendi `backup()`'ı ile `backups\daily\emlak-YYYY-AA-GG.db` (tek parça dosya, WAL'sız).
  - En yeni 14'ü kalıyor (`config/app.json`); başka yedeklere dokunmuyor.
- **Güncelleme:** `guncelle.cmd` → `scripts/update.mjs`.
  - Uygulama klasöründe değişiklik varsa hiçbir şeye dokunmuyor.
  - Önce veritabanı yedeği (`backups\update\…-before-update.db`, son 5), sonra uygulamayı durdurma.
  - Eski derlemeyi `.next-prev` olarak saklama, `git merge --ff-only`, paketler değiştiyse `npm ci`, derleme.
  - Yeni sürümü başlatıp `/api/health` ve `/api/chat` ile deneme.
  - Herhangi bir hatada eski commit'e, eski derlemeye, gerekirse eski paketlere dönüyor; şema değiştiyse veritabanını yedekten geri koyuyor (eskisi silinmiyor, yeniden adlandırılıyor). Uygulama önceden açıksa yeniden açıyor.
  - Veriler (`%LOCALAPPDATA%\EmlakAsistani`) proje dışında olduğu için güncelleme onlara dokunmuyor.
- **"Canberk'e gönder":** Ayarlar → "Bir sorun mu var?" → "Canberk'e gönderilecek dosyayı hazırla".
  - Masaüstüne `Emlak Asistanı destek <tarih saat>.txt` yazıyor: sürüm/commit, Windows ve Node sürümü, yapay zekaların durumu, mesaj sayıları, yedek listesi, son 200 olay (yalnızca tür ve teknik alanlar), son 7 günün logları.
  - Mesaj metinleri, müşteri adları ve dosyalar yok. Her şey yeniden maskeleniyor: e-posta, ev klasörü yolu, token/anahtar/şifre/Bearer kalıpları.
  - Dosyayı uygulama göndermiyor. "Klasörde göster" yalnızca bu adla eşleşen dosyayı açıyor.
- **Kullanım kılavuzu:** `docs/kullanim-kilavuzu.md` (bir sayfa, sade Türkçe). Uygulamada sol alttaki **Nasıl kullanılır** ile de açılıyor.
- Ayarlar'da sürüm ve commit. Uygulama simgesi (`src/app/icon.png`, `scripts/assets/emlak.ico`). Sürüm 0.3.0.
- 89 otomatik test (7 yeni): yedeğin açılıp aynı veriyi vermesi, günde bir yedek, yalnızca kendi dosyalarını temizleme, destek dosyasında gizli bilgi/isim/eski log olmaması, maskeleme, commit okuma, porttaki yabancı programın durdurulmaması, çift tıklama kilidi.

**Canberk'in isteğiyle (26 Aralık 2026 gece)**
- Eski günlerin sohbetleri artık salt okunur değil: her sohbete kaldığı yerden yazılabiliyor. Kilit simgeleri ve "yalnızca okunur" çubuğu kaldırıldı.
- Başlık: sohbetin kendi gününde ilk sorudan gelen konu; ertesi günden itibaren başladığı tarih ("25 Aralık 2026"). Aynı gün birden çok sohbet varsa başlama saati de ekleniyor ("25 Aralık 2026 · 14:02"). Veritabanındaki başlık değişmiyor, gösterirken hesaplanıyor (`displayTitle`). Konu başlığın altında ve fareyle üzerine gelince görünüyor; arama konuda da arıyor.
- Sol alttaki simge hatası düzeltildi: "Nasıl kullanılır" eklenince bağlantılar tema düğmeleriyle aynı satıra sıkışıp simgeler eziliyordu. Bağlantılar alt alta dizildi. Ekran görüntüsüyle kontrol edildi.

**Elle denemeler (geçici bir kopyada: sahte "GitHub" deposu, 3211 portu, ayrı veri klasörü)**
- `install.ps1` temiz bir klondan baştan sona çalıştı, kısayolu oluşturdu.
- Kısayolu `wscript launch.vbs` ile çift tıklama gibi çalıştırdım:
  - İlk açılış sunucuyu başlattı.
  - İkinci tıklama 0,2 sn'de aynı sunucuyu açtı.
  - Sunucu öldürülünce (yeniden başlatma gibi, eski pid dosyası kaldı) tekrar başlattı.
  - İki eşzamanlı tıklamada tek sunucu kaldı.
  - Portta başka program varken ona dokunmadı (çıkış 2); derleme yokken çıkış 3. Açılışta günlük yedek oluştu.
- Güncelleme senaryoları:
  1. Derlemesi bozuk sürüm: geri döndü, eski sürüm çalışıyor.
  2. Şemayı 5'e taşıyıp sonra bozulan sürüm: geri döndü, veritabanı yedekten 4'e döndü, test mesajı yerinde.
  3. Paketleri değiştiren bozuk sürüm: iki yönde `npm ci`, geri döndü.
  4. Sağlam sürüm (0.3.0): tamamlandı, test mesajı yerinde.
  5. Zaten güncel: hiçbir şey yapmadı.
  6. Klasörde yerel değişiklik: dokunmadan durdu.
- **Denemede bulunup düzeltilen hata:** güncelleyici veritabanı yedeği için `better-sqlite3`'ü kendi içine yüklüyordu. Windows yüklü native modülü kilitlediği için `npm ci` onu silemedi; `node_modules` yarım kaldı ve geri dönüş de aynı sebeple başarısız oldu. Veritabanı işleri artık ayrı kısa bir süreçte (`scripts/lib/db-tool.mjs`); 3. ve 4. senaryo bundan sonra geçti.
- Destek dosyası gerçek sunucudan oluşturuldu: e-posta, anahtar ve ev klasörü yolu yok. Geçersiz dosya adıyla "Klasörde göster" reddedildi. Test dosyası silindi.

**Babanın bilgisayarına kurulum adımları (boş Windows 11)**
1. GitHub'dan `Emlak-Asistani-Kurulum.cmd` dosyasını indir (Raw → Kaydet) ve çift tıkla. SmartScreen çıkarsa "Ek bilgi → Yine de çalıştır".
   - Dosya `scripts/bootstrap.ps1`'i GitHub'dan alıp çalıştırır. O da sırayla şunları kurar: Node.js LTS, Git, Antigravity CLI (winget ile; winget yoksa resmi sitelerden indirip SHA-256 ile doğrulayarak), npm ile `@openai/codex` ve `@xai-official/grok`.
   - Sonra uygulamayı `C:\EmlakAsistani`'ya `git clone` eder ve `scripts/install.ps1`'i çalıştırır (paketler, derleme, kısayol). En sonda uygulamayı açar.
   - Node ve Git için Windows "Evet/Hayır" izni ister. Python ya da Visual Studio gerekmez (better-sqlite3 hazır derlenmiş geliyor).
   - Masaüstü OneDrive'a taşınmışsa ofis klasörünün yerini kullanıcı ortam değişkeni `EMLAK_OFFICE_DIR` ile görünen masaüstüne ayarlar.
   - Kayıt: `%LOCALAPPDATA%\EmlakAsistani\logs\kurulum-<tarih>.txt`. Tekrar çalıştırmak güvenli, kurulu olanı atlar.
   - Yedek yol: PowerShell'e `irm https://raw.githubusercontent.com/Canberk350/gayrimenkul-asistani/main/scripts/bootstrap.ps1 | iex` (ya da kayıtlı dosyayı `-ExecutionPolicy Bypass -File` ile).
2. `emlak-ofisim` klasörünü babanın masaüstüne koy.
3. Ayarlar → her yapay zeka için **Giriş yap**. ChatGPT ve Grok hesapları ücretsiz olmalı.
4. Bir deneme mesajı gönder. Bilgisayarı yeniden başlatıp simgeyle tekrar aç (ROADMAP maddesi).
5. Sonraki güncellemeler: `C:\EmlakAsistani\guncelle.cmd`.
- Denendi: bu bilgisayarda `-DryRun` (kurulu olanları atladı), winget'siz yedek yolun indirme adresleri ve SHA-256 bilgileri (Node 26.15.1 msi, Git 2.56.1.2, Antigravity kurulum betiği) bulundu. Temiz bir Windows'ta uçtan uca denenmedi.

**Kararlar**
- Kurulum ve güncelleme git ile: geri dönüş için commit'e dönmek en güvenilir yol. Zip ile kurulum yok.
- Destek dosyası masaüstüne düz metin olarak yazılıyor. Zip için yeni bağımlılık eklemedim; WhatsApp'tan gönderilebilir.
- Bilgisayar açılınca otomatik başlatma yok (istenmedi); kısayol yeterli.

**Bilinen sorunlar ve doğrulanmayanlar**
- ROADMAP'teki üç madde babanın bilgisayarında denenmeli: yeniden başlatma sonrası kısayol, babanın yardımsız ilan yazdırması, güncelleme sonrası sohbetler. Bu bilgisayarda geçici kopyada geçti.
- Yeni npm, `better-sqlite3`'ün kurulum betiğine "onaylanmadı" uyarısı veriyor. Paket hazır derlenmiş geldiği için çalışıyor; başka bir Node sürümünde derleme gerekirse `npm install-scripts approve better-sqlite3` gerekebilir.
- Ayarlar'daki yeni bölüm ve kılavuz sayfası ekran görüntüsüyle kontrol edilmedi; sayfalar 200 döndü ve içerik doğru.
- Dev klasöründe bu sefer `npm run build` çalıştırmadım (3210'daki sunucunun `.next`'ini bozmamak için); derleme geçici kopyada temiz geçti, Turbopack uyarısı da giderildi.
- Kılavuzdaki "İnternet gerekir" ve hata mesajları babayla birlikte okunup sadeleştirilebilir.

## Faz 2: Modeller arası geçiş (bitti, 26 Aralık 2026)

**Yapıldı**
- Seçim artık iki türlü (`src/lib/routing.ts`): **Otomatik** (varsayılan) ya da elle seçilen model. Otomatik modda sıra `config/providers.json` → `order` (agy, codex, grok). Her sağlayıcının hafif ve güçlü modeli `tiers` altında. Eski elle seçimler elle seçim olarak okunuyor.
- Hafif/güçlü kuralı (`routing`, config'te): 400 karakterden uzun mesaj, dosya eki ya da anahtar kelime (ilan, rapor, video, dosya, sosyal medya, instagram...) varsa güçlü model, yoksa hafif model.
- Hata türleri: kota, geçici hız sınırı (429), giriş gerekli, ağ, zaman aşımı, kurulu değil, cevapsız, bilinmeyen (`providers/classify.ts`). Kota kalıpları genişletildi; 429 tek başına hâlâ geçici.
- **Yalnızca kota hatası** sağlayıcıyı "bitti" yapıyor (`provider_status` tablosu). Sıfırlanma zamanı hata metninden okunuyor (ISO saat, "try again in 2 hours", "on Jan 3"); okunamazsa agy için `agy usage --json` soruluyor; o da yoksa sağlayıcı config'teki süre kadar (180 dk) dinlendiriliyor. Ağ, hız sınırı ve giriş hatalarında geçiş yok, sade mesajla duruyor.
- Kota dolunca aynı soru sıradakine gidiyor. Sohbette ortada sade bir not çıkıyor ve bildirim gösteriliyor: "Gemini'nin hakkı 1 Ocak'a kadar doldu, ChatGPT ile devam ediyoruz." (aynı gün ise "bugünlük hakkı doldu", bilinmiyorsa "şimdilik doldu").
- Yarım işin körü körüne tekrarlanmaması: sohbet cevabı başarıya kadar hiçbir yan etki yapmıyor (dosyalar yalnızca başarılı cevapta yazılıyor). Bu yüzden aynı soruyu sıradakine vermek güvenli. Yeni yapay zekaya olay özeti gidiyor: kaydedilen dosyalar ("tekrar yazma"), müşteri seçimi, geçişler.
- **Gizli durum JSON'u** (`src/lib/state.ts`): `config/role.md` her cevabın sonuna bir ```` ```durum ```` bloğu istiyor (konu, ilan bilgileri, dosyalar, yarım iş, notlar). Uygulama bloğu cevaptan her durumda çıkarıyor (bozuk olsa da), bilinen anahtarları ve boyutları denetliyor (`stateMaxChars` 3000), geçerliyse `sessions.state_json`'a yazıyor. Bozuksa son geçerli durum kalıyor ve `state.invalid` olayı yazılıyor. Ekrana, veritabanındaki mesaja ve sohbet geçmişine hiç girmiyor.
- **Bağlam aktarımı:** rol + ofis bağlamı + durum JSON'u + olay özeti (en çok 15 olay) + son mesajlar (12 mesaj / 12.000 karakter) + yeni mesaj. Sağlayıcı değiştiyse "devralıyorsun, tamamlanmış işi baştan yapma" notu ekleniyor. CLI ara çıktıları gönderilmiyor. Sınırlar config'te (`history`).
- **Hepsi bitince:** istek "bekliyor" olarak kaydediliyor: "Bütün yapay zekaların kullanım hakkı şimdilik doldu. İsteğiniz kaydedildi. İlk hak bugün 14:00 yenileniyor; o zaman "Tekrar dene"ye basabilirsiniz." Son mesajın altında **Tekrar dene** düğmesi var. Hepsi bitmişken yeni mesaj hiçbir CLI'ı çalıştırmadan aynı şekilde kaydediliyor.
- Model menüsü: en üstte "Otomatik (önerilen)". Hakkı dolan yapay zekanın yanında "Hakkı doldu, 1 Ocak 13:00 yenilenir". Sağ üst rozet otomatik modda "Otomatik · şu an Gemini" gösteriyor; cevap hazırlanırken o an cevap veren yapay zekanın adı ve simgesi görünüyor. Ayarlar ekranında "kullanımda" işareti otomatik modda ilk uygun yapay zekada.
- Sahte CLI: `tests/fake-cli.mjs quota` kota dolmuş gibi hata verip çıkıyor ("weekly limit. Resets at 2027-01-01T10:00:00Z"). `EMLAK_FAKE_QUOTA=agy` (ya da `agy,codex`) ortam değişkeni config'te o sağlayıcının yerine bu sahte CLI'ı koyuyor. Gerçek CLI'lara ve hesaplara dokunmuyor; değişken yoksa hiçbir şey değişmiyor.
- 82 otomatik test (23 yeni). Kotada geçiş ve bildirim metni, yeni modelin evi bilmesi, sıfırlanma sonrası geri dönüş, ağ/hız/giriş hatasında geçiş olmaması, hepsi bitince kaydetme ve Tekrar dene, `agy usage` ile sıfırlanma zamanı, bozuk durumda son geçerlinin korunması, hafif/güçlü seçimi. Ayrıca sahte CLI gerçek süreç olarak gerçek agy adaptörüyle çalıştırılıp geçiş test edildi (`tests/switch-fake-cli.test.ts`).

**Gerçek deneme (3211 portu, sahte ofis, ayrı veri klasörü)**
1. Gerçek Gemini (gemini-helium-low, 8 sn): "Bornova Kazımdirik'te 3+1… 140 m², 5. kat, 5.000.000 TL, not al." Cevap temiz geldi. Gizli durum geçerliydi ve kaydedildi (konum, oda, m², kat, fiyat), ekranda görünmedi.
2. Sunucu `EMLAK_FAKE_QUOTA=agy` ile yeniden başlatıldı: "Bu ev için kısa bir Instagram paylaşım metni yaz." Sonuç: "Gemini'nin hakkı 1 Ocak'a kadar doldu, ChatGPT ile devam ediyoruz." notu çıktı. Gerçek ChatGPT (gpt-6-luna, güçlü model, 12 sn) metni Bornova Kazımdirik, 3+1, 140 m², 5. kat ve 5.000.000 TL ile yazdı. Menüde Gemini "Hakkı doldu, 1 Ocak 13:00 yenilenir" görünüyordu.
3. Gerçek kotalardan toplam iki kısa mesaj harcandı. Hiçbir kota bilerek bitirilmedi.

**Gerçek ofiste deneme (Canberk'in isteği, 26 Aralık 2026 gece)**
- Gerçek emlak-ofisim, ayrı veri klasörü, Otomatik mod; ikisini de Gemini (güçlü model, high) yaptı.
- **Pazarlama raporu** (önceki PDF raporları olan bir müşteri, 91 sn): rol dosyasına uydu, PDF'leri okudu (el yazısı tutar dahil), başka mülke ait görünen bir yer gösterme belgesini fark etti, portal rakamlarını uydurmadı, WhatsApp özeti ekledi. Dosya müşterinin `yapay-zeka/` klasörüne kaydedildi. Eksik: `PAZARLAMA RAPORLARI/<müşteri>/` içindeki önceki raporları göremedi (klasör ağacı yalnızca müşteri klasöründen gidiyor, listeleme aracı kapalı).
- **Video** (Reels isteği, 71 sn): videoyu kesemeyeceğini ve izleyemediğini dürüstçe söyledi, süresini (46,9 sn) okudu, saniye planı + alt yazılar + açıklama + etiket dosyası yazdı, fiyatı sormak için durdu. Gerçek düzenleme Faz 5.
- Denemeden önce ve sonra 398 kaynak dosyanın sha256'sı karşılaştırıldı: hepsi aynı; yalnızca iki yeni dosya eklendi.
- Yarınki babayla deneme listesi: `docs/test-listesi.md`.

**Sonraya kalanlar (Canberk'in kararı)**
- Faz 3'ten sonra: agy'nin tarayıcı araçlarını yalnızca bilgisayardaki sahte bir ilan formunda, ayrı bir deneme ayarıyla dene. Adım sayısı, kota harcaması ve alan doğruluğu ölçülecek. Babanın hesabına dokunulmayacak.
- Raporun `PAZARLAMA RAPORLARI/<müşteri>/` içindeki önceki raporları görmesi (küçük düzeltme, onay bekliyor).

**Geçişi elle nasıl denersin**
1. `npm run build` (gerekirse).
2. PowerShell'de sahte kotayla başlat. Gerçek veriye dokunmamak için ayrı veri klasörü kullan:
   ```powershell
   $env:EMLAK_DATA_DIR = "$env:TEMP\emlak-deneme"
   $env:EMLAK_FAKE_QUOTA = "agy"
   # İstersen gerçek ofis yerine bir kopyası: $env:EMLAK_OFFICE_DIR = "C:\deneme-ofis"
   npx next start -p 3211 -H 127.0.0.1
   ```
3. `http://127.0.0.1:3211` aç. Menüde "Otomatik" seçili olsun. Bir ev anlatan mesaj yaz (ör. "Bornova'da 3+1, 140 m², 5 milyon TL, Instagram metni yaz").
4. Beklenen: ortada "Gemini'nin hakkı 1 Ocak'a kadar doldu, ChatGPT ile devam ediyoruz." notu ve bildirim; cevabı ChatGPT verir (simge C). Menüde Gemini'nin yanında "Hakkı doldu…" yazar.
5. Yeni modelin evi bildiğini görmek için: önce değişkensiz başlatıp Gemini ile evi anlat, sunucuyu kapat, sonra değişkenle aynı `EMLAK_DATA_DIR` ile başlatıp "Bu ev için ilan yaz" de.
6. Hepsi bitti durumu için: `$env:EMLAK_FAKE_QUOTA = "agy,codex,grok"`. Beklenen: üç not ve "İsteğiniz kaydedildi… Tekrar dene".
7. Ağ hatası: interneti kesip değişkensiz mesaj gönder. Beklenen: "İnternet bağlantısı yok…" ve menüde hiçbir yapay zeka "hakkı doldu" olmaz.
8. Sıfırlamak için deneme klasörünü sil (`Remove-Item -Recurse $env:TEMP\emlak-deneme`). Sahte kota 1 Ocak 2027'ye kadar "dolu" kalır.

**Kararlar**
- Elle seçilen modelin hakkı dolarsa da sıradakine geçiliyor (seçim elle kalıyor, hakkı yenilenince yine o kullanılıyor).
- Giriş hatası `provider_status`'a `login_required` diye yazılıyor ama sağlayıcıyı sıradan çıkarmıyor.
- Durum JSON'u Türkçe anahtarlı (`konu`, `ilan`, `dosyalar`, `yarim_is`, `notlar`). Faz 4'te ilan tablosu gelince `ilan` alanı oradan beslenebilir.

**Bilinen sorunlar ve doğrulanmayanlar**
- Gerçek bir kota bitiş metni hâlâ görülmedi (bilerek bitirmiyoruz). Kalıplar ve sıfırlanma okuması tahmine dayalı; gerçek metin gelince loglardan (`provider.failed`) bakılıp düzeltilmeli.
- Modeller durum bloğunu bazen unutabilir; o zaman son geçerli durum kalır, bağlamı son mesajlar taşır.
- Arayüzdeki not ve "Tekrar dene" düğmesi ekran görüntüsüyle kontrol edilmedi; API ve testlerle doğrulandı.
- `npm run build` 3210'daki çalışan sunucunun `.next` klasörünü yeniledi; Faz 2'yi görmek için o sunucu yeniden başlatılmalı.
- codex'e her mesajda müşteri dosyaları da gittiği için geçişte prompt büyüyebilir (üst sınır `inlineTextMaxChars`).

## Faz 1: Sohbet ekranı, elle model seçimi (bitti, 26 Aralık 2026)

**Yapıldı** (GitHub `Canberk350/gayrimenkul-asistani`, `main` dalı)
- Next.js 16 + TypeScript, `better-sqlite3`. Sunucu yalnızca `127.0.0.1:3210`'da dinliyor. API'de Host ve Origin kontrolü: `src/lib/local-request.ts`.
- Ortak sağlayıcı arayüzü (`src/lib/providers/types.ts`) ve agy adaptörü. Prompt stdin'den gidiyor, zaman aşımı ve süreç ağacını kapatan iptal var (`process.ts`).
- agy, `%LOCALAPPDATA%\EmlakAsistani\cli-workspace` içinde, tüm araçları reddedilmiş oturumluk ayarlarla çalışıyor. Sıra, model, parametreler ve ayarlar: `config/providers.json`. Rol talimatı: `config/role.md`.
- Sohbet ekranı: büyük yazı, sabit durum şeridi (geçen saniyeyle), kendiliğinden kapanan ve kalıcı bildirimler, Durdur, cevabı Kopyala.
- Mesajlar ve olaylar SQLite'ta. Onaylı şema ilk migration (`src/lib/db/migrations/001_init.sql`). Oturumlar İstanbul tarihine göre günlük. Yarıda kalan cevap yeniden başlatmada "tamamlanamadı" olur.
- Hatalar sade Türkçe (`src/lib/messages-tr.ts`), ayrıntı `%LOCALAPPDATA%\EmlakAsistani\logs\` altına. Hata belirsizse internet kontrol ediliyor, yoksa "İnternet bağlantısı yok" deniyor.
- İlk sürümde 31 otomatik test (`npm test`): stdin'de Türkçe, iptalde torun süreç dahil kapanma, zaman aşımı, gerçek agy çıktısının ayrıştırılması, hata türleri, Host/Origin, günlük oturum, sohbet servisi.

**Gerçek denemeler (Windows, 25 Aralık 2026)**
- Türkçe karakterli uzun bir ilan isteği agy'ye gidip geldi (8 sn). Model eksik bilgileri (fiyat, m², kat, aidat...) uydurmak yerine sordu.
- Durdur, çalışan `agy.exe`'yi kapattı; mesaj "Durduruldu." olarak kaydedildi.
- Yabancı Origin ve yabancı Host 403 aldı, ağ adresinden bağlantı kurulamadı.
- Deneme sırasında bulunan hata düzeltildi: cevapla dönen durum `busy: true` diyordu; test eklendi.

**Arayüz yenilendi (Canberk'in isteği, 25 Aralık 2026)**
- Yeni tasarım: kenar çubuğunda geçmiş sohbetler (günlere göre, geçmiş günler salt okunur), sabit durum rozeti, büyük yazı, açık/koyu tema (Windows ayarına göre). Fontlar build sırasında gömülüyor.
- Her cevabın altında kısa satır; üzerine gelince veya dokununca ayrıntı kartı: yapay zeka, ajan (CLI), model, durum ve hata türü, saatler, süre, token sayıları, mesaj no.
- Ayarlar ekranı (`/ayarlar`): her yapay zeka için kurulu mu, sürüm, giriş durumu, hesap e-postası, giriş yöntemi, plan, model, agy için haftalık kota. "Giriş yap / Hesap değiştir" CLI'ın kendi girişini görünür bir pencerede açar (tarayıcı oradan açılır); "Çıkış yap" onay ister. Komutlar `config/providers.json` → `accounts`.
- Migration 002: mesajlara `duration_ms`, `usage_json`, `error_kind`, `finished_at`.
- Gerçek okuma doğrulandı: üç hesap da e-posta, yöntem ve sürümüyle okundu; agy kotası %94.
- Giriş ve çıkış düğmeleri gerçek hesaplarda denenmedi (oturumları bozmamak için).

**Tarayıcı kullanımı (araştırma, 25 Aralık 2026)**
- agy'nin tarayıcı araçları var; kendi ayrı profili (`antigravity-browser-profile`) dışında, Chrome'da uzaktan hata ayıklama açılırsa kullanıcının varsayılan Chrome profiline bağlanabiliyor (agy'nin kendi talimat metninden). Codex masaüstü uygulamasında da Chrome eklentisi köprüsü var.
- Uygulamada hepsi kapalı: agy araçları reddediliyor, codex'te `browser_use` özellikleri kapatılıyor. Kişisel tarayıcı hiçbir ajana açılmayacak; paylaşım Faz 6'da ayrı profilli Playwright ile.

**Arayüz 2. tur: Claude benzeri (Canberk'in isteği, 25 Aralık 2026)**
- Tema düğmesi: Açık / Koyu / Sistem (kenar çubuğunun altında ve Ayarlar'da). Tarayıcıda saklanıyor; sayfa açılırken yanlış renk görünmüyor.
- Yeni sohbet: aynı gün birden çok sohbet açılabiliyor (Ctrl+Shift+O da çalışıyor). Boş sohbet varsa yenisi açılmıyor, o kullanılıyor. Sohbet başlığı ilk sorudan geliyor. Kenar çubuğunda sohbetler günlere göre gruplu ve aranabiliyor; geçmiş günler kilit simgesiyle ve salt okunur.
- Sağ üstteki rozet model menüsünü açıyor: kurulu üç yapay zekanın (agy, codex, grok) bütün modelleri ve düşünme seviyeleri. Liste CLI'ların kendisinden okunuyor (`agy models`, `~/.codex/models_cache.json`, `~/.grok/models_cache.json`), 10 dakika önbellekte. Seçim veritabanında saklanıyor; katalogda olmayan model ya da seviye reddediliyor. Model adı ve seviye ayrıca katı bir desenle kontrol ediliyor (cmd.exe'ye kabuk sözdizimi gitmesin diye).
- codex ve grok adaptörleri eklendi (`src/lib/providers/codex.ts`, `grok.ts`), ortak gövde `cli-provider.ts`. Bayraklar Faz 0'da doğrulanan kısıtlı mod: codex `--sandbox read-only`, kabuk/tarayıcı/eklenti özellikleri kapalı, web araması kapalı; grok bütün dosya ve kabuk araçları reddedilmiş, `--max-turns 3`, web araması kapalı. Her CLI kendi boş klasöründe çalışıyor (`cli-workspace\<id>`). Otomatik geçiş hâlâ yok (Faz 2); seçim elle.
- Cevaplar Markdown olarak gösteriliyor (başlık, liste, kalın, tablo, kod). HTML'e çevrilmiyor, React öğeleri kuruluyor; modelden gelen metin sayfaya kod sokamaz.
- Son cevabın altında "Tekrar sor": son soru seçili modelle yeniden soruluyor, eski cevap da duruyor. Ayrıntı kartına "Düşünme" satırı eklendi.
- Migration 003: `sessions` tablosundaki günlük UNIQUE kaldırıldı, `title` ve `updated_at` eklendi, mesajlara `effort`, seçim için `app_settings`. Gerçek veritabanı geçişten önce yedeklendi: `%LOCALAPPDATA%\EmlakAsistani\backups\emlak.db*.before-003`.
- 50 otomatik test: codex/grok gerçek çıktı ayrıştırma, katalog okuma, seçim doğrulama, tehlikeli model adının reddi, config'te yasak bayrak olmaması, bir günde iki sohbet, sohbetlerin birbirine karışmaması, Tekrar sor, eski veritabanının 003'e geçişi.
- Gerçek deneme (3211 portunda, veritabanı kopyasıyla): aynı soru agy (gemini-helium-medium, 20 sn), codex (gpt-5.6-luna low, 6,6 sn) ve grok (grok-4.7 low, 8,5 sn) ile cevaplandı. Kotalar için toplam üç kısa mesaj.

**Ofis klasörü: emlak-ofisim (Canberk'in isteği, 25 Aralık 2026)**
- Ana bağlam klasörü `C:\Users\<kullanıcı>\Desktop\emlak-ofisim` (`config/office.json`; geliştirmede `EMLAK_OFFICE_DIR` ile değişir). CLI'lar orada, IDE'deki proje gibi çalışıyor ve yalnızca okuyor. Ayrıntı ve ölçümler: docs/research.md 3.1.2, kural PROMPT.md 8.8.
- `config/role.md` uygulamanın kendi AGENTS.md'si gibi: klasörün yeri, amacı, müşteri düzeni, rol dosyaları (`.agents/skills`), "yalnızca oku" kuralı ve dosya isteme biçimi (```` ```dosya: ad.md ```` bloğu). Ofisteki AGENTS.md'ye dokunulmadı; git/push ve tarayıcı talimatlarının bu uygulamada geçmediği yazıldı.
- Uygulama dosyaları `src/lib/office.ts` ile yazıyor: yalnızca `<müşteri>/yapay-zeka/<YYYY-AA-GG SS.dd>/`, yeni dosya (`wx`), aynı ad "(2)", güvenli dosya adı, bağlantı/junction ve klasör dışı yazma reddi. Cevapta "Kaydedildi" kartı ve "Klasörde göster" (yalnızca uygulamanın yazdığı dosyalar).
- Sohbetin üstünde müşteri seçici (yalnızca var olan klasörler). Seçilen müşterinin klasör ağacı her mesajla gidiyor. Codex dosya açamadığı için ona müşterinin metin dosyaları ve metin ekleri mesajın içinde veriliyor.
- Artı tuşu ve sürükle-bırak ile dosya ekleme. Ekler `%LOCALAPPDATA%\EmlakAsistani\uploads\<sohbet>\` altında, emlak-ofisim'e girmiyor; en fazla 500 MB.
- npm `.cmd` kısayolları (grok) artık cmd.exe olmadan, doğrudan node ile başlatılıyor; Türkçe harfli ve boşluklu yollar bozulmadan gidiyor.
- Migration 004: sohbetlere `customer`, mesajlara `attachments_json` ve `files_json`.
- Arayüz: cevabın altında yalnızca Kopyala, (i) ve saat; ayrıntılar (i) kartında. Grok'un simgesi "Q". "Tekrar sor" düğmesi kaldırıldı (API duruyor).
- 59 otomatik test. Uçtan uca deneme sahte ofiste üç yapay zekayla yapıldı, kaynak dosyalar değişmedi.

**Kararlar**
- Enter gönderir, Shift+Enter yeni satır. Bağlam: rol + bu sohbetin son 12 mesajı (en çok 12.000 karakter), sınırlar config'de.
- Testler için `vitest`; başka bağımlılık eklenmedi.

**Bilinen sorunlar ve doğrulanmayanlar**
- İnternet kesikken agy'nin gerçek çıktısı görülmedi; ağ hatası metin kalıpları + DNS kontrolüyle yakalanıyor. Elle denenmeli.
- agy her mesajda ~12 bin girdi token'ı harcıyor (araçlar kaldırılamıyor, yalnızca reddediliyor).
- Geliştirici bilgisayarındaki agy `trustedWorkspaces` ayarı hâlâ kullanıcı klasörünü kapsıyor.
- Testler Git Bash'ten çalıştırılınca bütün dosyalar "no tests" ile düşüyor, PowerShell'den sorunsuz (sürücü harfi/yol farkı olduğu düşünülüyor). `npm test`'i PowerShell'den çalıştırın.
- Kopyala yalnızca sohbetteki metni kopyalar; kaydedilen dosyanın içeriği dosyada.
- agy ve grok bilgisayardaki diğer dosyaları da okuyabilir (yalnızca okuma); hassas klasörler listeyle kapalı, liste eksik kalabilir.
- Vitest 5'in disk önbelleği burada testleri bozuyordu, kapatıldı (`vitest.config.ts`). Bir kez de önbellek yokken bütün dosyalar "no tests" ile düştü, tekrar çalıştırınca geçti; sebebi bulunamadı.
- Model menüsünün açık hâlinin ekran görüntüsü alınamadı; menü API üzerinden ve sayfa görüntüsüyle denendi.
- Uygulama verisi gerçek klasörde: denemelerden kalan iki konuşma `%LOCALAPPDATA%\EmlakAsistani\data\emlak.db` içinde.

## Faz 0: Araştırma ve plan (bitti, 25 Aralık 2026)

**Yapıldı**
- Sağlayıcı araştırması, tasarım riskleri, klasör yapısı: `docs/research.md`
- Şema: `docs/schema.sql`
- Deneme script'leri (uygulama kodu değil): `scripts/probe-clis.mjs`, `scripts/probe-agent-files.mjs`
- Windows'ta gerçek deneme: agy, codex ve grok üçü de çalıştı (`docs/research.md` 3.1). `agent-files` denemesi: 3.1.1. Ham çıktılar `docs/cli-samples/`.

**Kararlar** (hepsi Canberk, 25 Aralık 2026)
- Sıra: Gemini (`agy`) > GPT (`codex`) > Grok (`grok`). Dördüncü sağlayıcı yok.
- Claude Code kullanılmayacak, ücretli hesap kullanılmayacak. Grok hesabı ücretsiz.
- Codex ücretsiz hesapta CLI'dan çalışıyor. Resmi npm paketi `@openai/codex` kullanılacak (kuruldu, 0.180.0).
- Şema ve klasör yapısı onaylandı. `PROMPT.md` 4.1, 8.8 ve 9 güncellendi.
- Dosya erişimi: kaynak dosyalar değişmez, silinmez, CLI'lar onları görmez. Uygulama gereken dosyayı `agent-files`'a kopyalar; CLI'ın çalışma klasörü yalnızca orasıdır ve orada serbesttir. Kabuk kapalı, video şablonla. Grok en az güvenilen sağlayıcı, sıkı kurallarla çalışır.
- CLI'ların bilinmeyen davranışları kendilerine sorulabilir: konu başına tek prompt, ikincisinden önce Canberk'e sorulur.

**Faz 4'ten önce çözülecek**
- agy: `write_file(<klasör>)` izin kuralı `agent-files` içine yazmayı açmadı; kabuksuz silme aracı yok.
- codex: `workspace-write`'ta bile dosya değişikliği onay istiyor, `exec` reddediyor. Açmak için onay ayarına dokunmak gerekiyor (kural 8 ile çelişebilir, Canberk'e sorulacak).
- grok: Windows'ta `--sandbox strict` etkisiz (kendi uyarısı). Koruma yalnızca izin kurallarında. Silme aracı açılmadı.

**Bilinen sorunlar ve doğrulanmayanlar**
- agy yasak araca takılınca boş cevap ve çıkış kodu 0 veriyor; `denied_actions` alanına bakılmalı. stream-json iptal edilen adımı "DONE" gösteriyor.
- agy genel ayarlarında `trustedWorkspaces` kullanıcı klasörünü ve `system32`'yi içeriyor (geliştirici bilgisayarı). Babamın bilgisayarında boş tutulmalı.
- Grok araçlar kapalıyken araç aramaya tur harcıyor.
- Hiçbir CLI'ın gerçek kota hatası henüz görülmedi.
