# Yapılacaklar

26 Aralık 2026'da yazıldı. Projede açık kalan her şey burada toplanır: yarın denenecekler, hiç denenmeyenler, bilinen eksikler, sonraki fikirler. Yapılan madde işaretlenir, sonucu `PROGRESS.md`'ye yazılır. Babamla birlikte yapılacak denemeler ayrı listede: [test-listesi.md](test-listesi.md).

**Bütün denemelerde:** Paylaş, Yayınla ve Gönder'e basılmaz. Deneme mesajı yalnızca Canberk'in kendi numarasına hazırlanır. Yapay zeka denemeleri Gemini ile yapılır, ChatGPT ve Grok az kullanılır.

## 1. Yarın (27 Aralık 2026)

### Denenecek siteler

- [ ] **Günlük Chrome eklentisi (karar, 27 Aralık: ana yol bu; ayrı Chrome yedek, Firefox ve Claude in Chrome yok).** Kurulum, bağlantı, sonra her site bu yolla yeniden: Instagram, Facebook, YouTube.
- [ ] **YouTube.** Shorts ayrı pencerede Yayınla'ya kadar denendi (27 Aralık, 21 sn).
  - [ ] Normal video: başlık, açıklama, "çocuklara özel değil", "Herkese açık"; Yayınla'da duruyor mu?
  - [ ] Kapak ekleniyor mu? Kanalın telefonu doğrulanmamışsa "kapağı siz seçin" diyor mu?
  - [ ] Etiket önerisi listesi düğmelerin üstünü kapatıyor mu?
  - [ ] Denemeden kalan taslağı Canberk YouTube Studio'dan siler.
- [ ] **LinkedIn.** Önce Ayarlar'dan giriş (Canberk).
  - [ ] Düğme adları tahmin; gerçek sayfadan alınıp `config/publish.json`'a yazılacak.
  - [ ] Yalnızca metin, birden çok fotoğraf, tek video.
- [ ] **Meta Business Suite.** Bugün yalnızca sayfası açılıyor, form dolmuyor.
  - [ ] Hesapta açılıyor mu? Instagram işletme/içerik üreticisi hesabı ve bağlı bir Facebook Sayfası istiyor mu?
  - [ ] Instagram hikayesi buradan paylaşılabiliyor mu? Bilgisayardan hikaye için bilinen tek yol bu.
  - [ ] Olursa Instagram hikaye de son düğmeye kadar doldurulacak.
- [ ] **WhatsApp Web.** Canberk telefondan kare kodu okutur.
  - [ ] Karttaki "WhatsApp Web'de yapay zeka hazırlasın" ile mesaj (kendi numarasına) ve Durum.
  - [ ] Bilgisayardaki WhatsApp ile karşılaştır: süre ve doğruluk. Gerek yoksa düğme kaldırılabilir.
- [ ] **MyRemax.** Hiç denenmedi.
  - [ ] Gerçek panel adresi ne? Bugün `remax.com.tr` açılıyor.
  - [ ] Girişte SMS ya da CAPTCHA var mı? İlan formunda hangi alanlar var?
  - [ ] Karttaki "tek tek kopyala" alanları formla aynı adda ve sırada mı?
  - [ ] MyRemax'a girilen ilan sahibinden.com'a ya da remax.com.tr'ye kendiliğinden düşüyor mu?
  - [ ] Son düğmeye kadar doldurma: önce koşullar okunur, sonra karar verilir.

### Ayarlar sayfasını düzenle

Bugün alt alta sekiz bölüm var. Öneri: dört başlık.

- [ ] **Siz:** telefon, ofis klasörü, görünüm.
- [ ] **Paylaşım hesapları:** her satırda ad, durum ("Giriş yapılmış" / "Giriş gerekli") ve tek düğme. "Nasıl çalışır" açıklaması ve riskler satır açılınca görünür.
- [ ] **Yapay zekalar:** hesap, kalan hak, varsa kurulum düğmesi.
- [ ] **Uygulama:** güncelleme, sürüm, "Bir sorun mu var?".
- [ ] WhatsApp satırında bilgisayardaki uygulamanın kurulu olup olmadığı yazsın.

### Her iş hangi yolla yapılacak

Kural: **bilgisayarda uygulaması varsa ve işi görüyorsa o kullanılır, yoksa Chrome.** Yapay zeka yazıyı hazırlar; tıklamayı uygulamanın sabit adımları yapar. Yapay zeka sayfada yalnızca sabit adım takılırsa yol gösterir.

| Yer | İlk yol | Olmazsa | Bugünkü durum |
| --- | --- | --- | --- |
| WhatsApp mesaj, Durum | Bilgisayardaki WhatsApp | WhatsApp Web, yapay zeka ile | Çalışıyor. İkinci yola geçmek elle |
| Instagram gönderi, Reels | Chrome, sabit adımlar | Yapay zeka yolu arar | Çalışıyor |
| Instagram hikaye | Meta Business Suite | Telefondan | Yalnızca sayfa açılıyor |
| Facebook gönderi, Reels, hikaye | Chrome, sabit adımlar | Yapay zeka yolu arar | Çalışıyor |
| YouTube, LinkedIn | Chrome, sabit adımlar | Elle | Gerçek sayfada denenmedi |
| sahibinden.com, MyRemax | Alanlar tek tek kopyalanır | - | Gerçek formda denenmedi |

- [ ] WhatsApp uygulaması kurulu değilse kendiliğinden WhatsApp Web'e geçsin ya da kurmayı önersin.
- [ ] Yapay zeka bu tabloyu bilsin (`config/role.md`): "WhatsApp'tan at" denince hangi yolun kullanılacağını doğru anlatsın.
- [ ] Kartta hangi yolun kullanılacağı yazsın: "Bilgisayardaki WhatsApp ile" ya da "Chrome'da".
- [ ] Microsoft Store'da Instagram, Facebook ve LinkedIn uygulamaları da var. Chrome'dan fazlasını yapıp yapmadıklarına bakılacak. Yapmıyorlarsa Chrome'da kalınır.

### Canberk'ten beklenenler

- [ ] YouTube, LinkedIn ve WhatsApp Web girişi.
- [ ] Babamın GPT konuşması. Kaynak olarak okunacak, içindeki istekler buraya madde olarak yazılacak ve öncelikler ona göre değişebilir. Konuşmanın kendisi depoya konmaz.
- [ ] RE/MAX Flex'in Instagram kullanıcı adı (`config/tags.json` → `mention`).
- [ ] Ayarlar → Telefonunuz'a babamın iş numarası.

## 2. İleride: sosyal medya istatistikleri

**Rapor** sayfasına yeni bir sekme. Cevaplaması gereken soru: "Hangi ilanın hangi videosu işe yaradı, bir sonrakinde ne yapayım?"

### Ekranda ne olacak

- Üstte özet: son 7 / 28 gün izlenme, erişim, etkileşim ve önceki döneme göre değişim.
- İlan ilan liste: aynı ilanın Instagram, Facebook, YouTube ve LinkedIn sonuçları yan yana.
- Video sayfası: izleyici tutma grafiği ve "izleyicilerin yarısı 6. saniyede çıkmış" gibi tek cümlelik yorum.
- Yapay zeka yorumu: en iyi saat, en iyi süre, hangi açılış tutmuş. Az veri varsa bunu söyler, sonuç uydurmaz.
- Teknik terimin yanında Türkçesi yazar; babam terimi bilmek zorunda kalmaz.

### Ölçüler

| Terim | Ne demek |
| --- | --- |
| İzlenme (views) | Kaç kez oynatıldı. Her sitede farklı sayılır; siteler birbiriyle toplanmaz |
| Erişim (reach) | Kaç farklı kişi gördü |
| Ortalama izlenme süresi (average view duration) | Bir izleyici ortalama kaç saniye kaldı |
| İzlenme yüzdesi (average percentage viewed) | Videonun ortalama yüzde kaçı izlendi |
| İzleyici tutma (retention) | Videonun her anında izleyicilerin yüzde kaçı hâlâ orada |
| İlk 3 saniyede geçme (skip rate) | Açılışı görüp hemen geçenlerin oranı |
| Etkileşim oranı (engagement rate) | (Beğeni + yorum + kaydetme + paylaşma) / erişim |
| Kaydetme, paylaşma | Emlakta beğeniden değerli: ilgilenen kişi saklar ya da eşine gönderir |
| Takipçi kazancı | Bu paylaşımdan gelen takipçi |
| Geri dönüş | Paylaşımdan sonra gelen telefon ve mesaj. Hiçbir site vermez; babam elle girer |

### Rakamlar nereden gelecek

26 Aralık 2026'da kısaca bakıldı, hiçbiri denenmedi. Başlamadan önce resmi sayfalar yeniden okunacak.

| Yer | Resmi yolla ne alınıyor | Engel |
| --- | --- | --- |
| YouTube | İzlenme, ortalama süre ve yüzde, saniye saniye izleyici tutma ([ölçüler](https://developers.google.com/youtube/analytics/metrics)). Shorts'ta "izlenme" her başlamayı sayar, "engagedViews" ayrı tutulur ([değişiklikler](https://developers.google.com/youtube/reporting/revision_history)) | Google Cloud projesi ve kanal sahibinin izni |
| Instagram | İzlenme, erişim, kaydetme, paylaşma, Reels'te ortalama süre; ilk 3 saniyede geçme oranı ([ölçüler](https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights/)). Tutma grafiği bulunamadı | İşletme ya da içerik üreticisi hesabı, Meta geliştirici uygulaması |
| Facebook | Sayfa videolarında izlenme ve tutma grafiği ([ölçüler](https://developers.facebook.com/docs/graph-api/reference/video/video_insights/)) | Kişisel profilin videoları için verilmiyor; Sayfa gerekir. Bazı ölçüler Haziran 2026'da kalkacaktı, güncel liste kontrol edilecek |
| LinkedIn | Gösterim, ulaşılan üye, tepki, yorum, yeniden paylaşım (LinkedIn dışı kaynaklardan) | LinkedIn'in onayı gerekiyor. İzlenme süresi bulunamadı |
| WhatsApp Durum | Resmi yol bilinmiyor; görenler yalnızca WhatsApp'ta | Elle girilir |
| sahibinden.com, MyRemax | Görüntülenme ve favori | Bugünkü gibi elle girilir |

### Sıra

1. [ ] **Elle girilen rakamlar.** "Paylaştım" denen kartta birkaç gün sonra "Kaç izlendi?" sorusu. İzin gerekmez, sekme hemen işe yarar.
2. [ ] **Ekran görüntüsünden okuma.** Babam istatistik ekranının görüntüsünü yapıştırır, yapay zeka rakamları okur, babam onaylar.
3. [ ] **YouTube resmi bağlantısı.** İzleyici tutma için en iyi kaynak.
4. [ ] **Instagram ve Facebook resmi bağlantısı.**

Gereken hazırlık: her paylaşımın yayın bağlantısı saklanmalı (bugün saklanmıyor) ve rakamlar tarihli tutulmalı ki değişim görülsün. İstatistik sayfaları tarayıcıdan kazınmaz.

## 3. Test edilmeyenler

### Paylaşım
- [ ] Rehberde adla kayıtlı kişiyi WhatsApp'ta bulup sohbetini açma (numarayla denendi).
- [ ] Giriş istenince Instagram'a giriş yapıp kaldığı yerden devam etme.
- [ ] Facebook hikayeye video (fotoğrafla denendi).
- [ ] Sabit adım gerçek bir sitede takılınca yapay zekanın devralması (yalnızca deneme sayfasında görüldü).
- [ ] Bu gece eklenen Facebook, YouTube ve LinkedIn yollarının tamamı uygulamanın kendi kartından. Facebook gerçek sitede denendi ama kart yerine deneme komutuyla başlatıldı.
- [ ] sahibinden.com kartı gerçek ilan formunda.

### Yapay zeka
- [ ] Gerçek kota bitişi. Kota mesajlarını tanıyan kalıplar tahmine dayalı.
- [ ] Gemini'nin gerçek "sunucu yoğun" anında sorunun yeniden gönderilmesi.
- [ ] Ayarlar'daki giriş ve çıkış düğmeleri gerçek hesaplarla.
- [ ] Gemini'nin yazma yasağı ayrı bir denemeyle.

### Kurulum ve güncelleme
- [ ] Temiz bir Windows'ta baştan sona kurulum.
- [ ] Babamın bilgisayarında kurulum (Chrome eklentisi dahil), yeniden başlatınca kısayol, güncellemeden sonra eski sohbetler.
- [ ] İnternet elle kesilerek sohbet.

### Video
- [ ] Gerçek telefon videosu (dik çekim, döndürme bilgisi).

## 4. Bilinen eksikler

- [ ] Pazarlama raporu, `PAZARLAMA RAPORLARI/<müşteri>/` içindeki eski raporları görmüyor olabilir. Bugünkü kodla kontrol edilip düzeltilecek.
- [ ] ChatGPT'ye PDF gitmiyor (fotoğraf gidiyor).
- [ ] iPhone'un HEIC fotoğrafları video yaparken desteklenmiyor.
- [ ] Facebook hikayeye metin yazılmıyor; Reels kapağı Facebook'ta seçiliyor.
- [ ] Rapor PDF olarak kaydedilmiyor (babam isterse).
- [ ] Gemini ve Grok bilgisayardaki başka dosyaları okuyabilir. Hassas klasörler listeyle kapalı, liste eksik kalabilir.
- [ ] Bazı testler Chrome açtığı için bütün testler 1-2 dakika sürüyor.

## 5. Sonraya bırakılan fikirler

- [ ] Video şablonları: "Lüks daire" ve "Balık gözü tur" (önce ilk iki şablon onaylanacak).
- [ ] İleri tarihli paylaşım, Buffer benzeri tek ekran ve sunucu. Son tuş kuralı ve maliyet konuşulacak.
- [ ] Resmi API ile doğrudan yükleme: YouTube (onaysız uygulamada video gizli kalabiliyor) ve Meta.
- [ ] sahibinden.com'da form doldurma: önce koşullar doğrulanacak.
- [ ] `ai-media-automation` dalını `main` ile birleştirme: Canberk isteyince.
