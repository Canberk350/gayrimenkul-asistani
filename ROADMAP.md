# Emlak Asistanı: Yol Haritası

## Nasıl kullanılır
1. `PROMPT.md` ve `ROADMAP.md` proje klasörünün kökünde dursun.
2. Her faz için **yeni bir ajan oturumu** aç ve o fazın promptunu yapıştır.
3. Faz bitince "Bitti sayılır" listesini kendin dene. Geçmeyen madde varsa sonraki faza geçme.
4. Ajan her fazın sonunda `PROGRESS.md` dosyasını günceller. Yeni oturum kaldığı yeri oradan öğrenir.
5. Her faz ayrı bir Git dalında yapılır, onayından sonra birleştirilir.

| Faz | Konu | Babam ne kazanır | Durum |
|---|---|---|---|
| 0 | Araştırma ve plan | - | [x] |
| 1 | Sohbet ekranı, tek model | Sohbet, ilan metni | [x] |
| 2 | Modeller arası geçiş | Kota bitince kesintisiz devam | [ ] |
| 3 | Babamın bilgisayarına kurulum | Uygulamayı kullanmaya başlar | [ ] |
| 4 | İlanlar ve dosyalar | Düzenli klasörler | [x] |
| 5 | Video düzenleme | Reels, hikaye, YouTube videosu | [~] İki şablon hazır, onay bekliyor |
| 6 | İlk paylaşım platformu | Yarı otomatik paylaşım | [x] |
| 7 | Diğer platformlar | Her platform için bir çözüm | [x] |
| 8 | Raporlar ve arama | İlan bazında rapor | [ ] |

Faz 4 ve sonrasının sırası, babamın kullanımına göre değişebilir.

---

## Faz 0: Araştırma ve plan

```
PROMPT.md ve ROADMAP.md dosyalarını oku. Şu an Faz 0'dayız. Uygulama kodu yazma.

1. Tasarımdaki hataları, riskleri ve daha basit alternatifleri söyle.
2. Gemini CLI, Codex CLI, DeepSeek, Kimi ve Grok için güncel resmi dokümanlardan doğrula: resmi CLI var mı, ücretsiz kota ne, etkileşimsiz mod nasıl, model seçimi nasıl, yetkiler nasıl kısıtlanıyor, Windows'ta çalışıyor mu. Kaynak linki ver.
3. Kurulu olan CLI'ları küçük birer istekle dene, gerçek çıktı biçimini kaydet.
4. Klasör yapısını ve veritabanı şemasını öner.
5. Bulguları docs/research.md dosyasına, durumu PROGRESS.md dosyasına yaz.

Doğrulayamadığın şeyi açıkça belirt. Sonunda yalnızca benim karar verebileceğim soruları sor ve dur.
```

**Bitti sayılır:**
- [x] En az iki CLI gerçek istekle çalıştı
- [x] Sağlayıcı sırasına karar verildi
- [x] Şema ve klasör yapısı onaylandı

---

## Faz 1: Sohbet ekranı, tek model

```
PROMPT.md, ROADMAP.md, PROGRESS.md ve docs/research.md dosyalarını oku. Şu an Faz 1'deyiz. Yalnızca bu fazı yap.

- Next.js + TypeScript projesini ve SQLite'ı kur. Sunucu yalnızca 127.0.0.1'i dinlesin, Origin/Host kontrolü olsun.
- Ortak sağlayıcı arayüzünü yaz ve yalnızca seçtiğimiz ilk CLI'ın adaptörünü ekle. Prompt'u stdin ile ver. Zaman aşımı ve iptal olsun.
- CLI'ı en kısıtlı yetkiyle, ayrı bir çalışma klasöründe çalıştır.
- Sohbet ekranını yap: büyük yazı, durum şeridi, kendiliğinden kapanan ve kalıcı bildirimler, "Durdur" düğmesi.
- Mesajları ve olayları kaydet. Günlük oturum mantığını kur.
- Emlak ilan metni için rol talimatı ekle. Model eksik bilgiyi uydurmasın, sorsun.
- Hataları sade Türkçe göster, ayrıntıyı loga yaz.

Dosya yükleme, ikinci sağlayıcı, video ve paylaşım bu fazda yok. Testleri çalıştır, PROGRESS.md'yi güncelle, nasıl deneyeceğimi yaz ve dur.
```

**Bitti sayılır:**
- [x] Türkçe karakterli uzun bir mesaj düzgün gidip geliyor
- [x] Sayfa yenilenince sohbet duruyor
- [ ] İnternet kesikken anlaşılır bir Türkçe mesaj çıkıyor (kodda ve testte var; gerçek bağlantı kesilerek elle denenmedi)
- [x] "Durdur" CLI sürecini gerçekten kapatıyor

---

## Faz 2: Modeller arası geçiş

```
PROMPT.md, ROADMAP.md, PROGRESS.md ve docs/research.md dosyalarını oku. Şu an Faz 2'deyiz. Yalnızca bu fazı yap. PROMPT.md'nin 4.1-4.4 bölümleri esastır.

- İkinci sağlayıcının adaptörünü ekle. Sıra ve model adları config'den gelsin.
- Hataları sınıflandır: kota, geçici hız sınırı, giriş gerekli, ağ, bilinmeyen.
- Kota bitince sıradakine geç, sıfırlanma zamanını sakla, babama sade bir bildirim göster.
- Gizli durum JSON'unu ayır, doğrula, kaydet. Bozuksa son geçerli durumu koru.
- Bağlam aktarımını yap: rol + durum + olay özeti + son mesajlar. Üst sınırı config'de olsun.
- Hafif/güçlü model kurallarını ekle.
- Tüm sağlayıcılar bittiğinde isteği kaydet.
- Kota bitişini taklit eden sahte bir CLI yaz ve geçişi bununla test et.

PROGRESS.md'yi güncelle, geçişi elle nasıl deneyeceğimi yaz ve dur.
```

**Bitti sayılır:**
- [x] Sahte kota hatasında sohbet diğer modelde devam ediyor
- [x] Yeni model hangi evden bahsedildiğini biliyor
- [x] Ağ hatası sağlayıcıyı "bitti" yapmıyor
- [x] Gizli JSON ekranda hiç görünmüyor

---

## Faz 3: Babamın bilgisayarına kurulum

```
PROMPT.md, ROADMAP.md ve PROGRESS.md dosyalarını oku. Şu an Faz 3'teyiz. Yalnızca bu fazı yap.

- Windows için kurulum script'i yaz: gereksinimleri kontrol etsin, production build alsın, eksikleri söylesin.
- Masaüstü kısayolu uygulamayı terminal göstermeden başlatsın ve tarayıcıyı açsın. Zaten çalışıyorsa ikinci kopya açmasın.
- Günlük veritabanı yedeği al, eski yedekleri temizle.
- Güncelleme script'i yaz: önce yedek alsın, verilere dokunmasın, hata olursa eski sürüme dönebilsin.
- Logları tek dosyada paketleyen "Canberk'e gönder" düğmesi ekle. Yalnızca dosyayı oluştursun, kendisi göndermesin. İçinde anahtar veya şifre olmasın.
- Bir sayfalık, sade Türkçe kullanım kılavuzu yaz.

PROGRESS.md'yi güncelle, kurulum adımlarını sırayla yaz ve dur.
```

**Bitti sayılır:**
- [ ] Bilgisayar yeniden başlatılınca kısayol çalışıyor
- [ ] Babam yardım almadan bir ilan metni yazdırdı
- [ ] Güncelleme sonrası eski sohbetler duruyor

> Burada birkaç gün dur ve babamın ne istediğini not al. Sonraki fazların sırasını buna göre belirle.

---

## Faz 4: İlanlar ve dosyalar

```
PROMPT.md, ROADMAP.md ve PROGRESS.md dosyalarını oku. Şu an Faz 4'teyiz. Yalnızca bu fazı yap. PROMPT.md bölüm 5 ve 8 esastır.

- İlan oluşturma, düzenleme ve sohbette aktif ilan seçme ekle. Uygulamada kayıt silme olmasın, arşivleme olsun.
- Sohbete sürükle-bırak dosya ekleme yap. Dosyalar ilan klasörüne kopyalansın, orijinali yerinde kalsın.
- Her ilana standart klasör yapısı oluştur: fotoğraflar, videolar, çıktılar, belgeler.
- Model dosyalara doğrudan dokunmasın, taşıma planını JSON olarak önersin. Kod planı doğrulasın, babam listeyi görüp onaylasın.
- Yalnızca izinli klasörlerde çalış. "Geri al" özelliği ekle.
- Yol kaçışı, aynı isimli dosya ve açık/kilitli dosya durumlarını test et.

PROGRESS.md'yi güncelle, nasıl deneyeceğimi yaz ve dur.
```

**Bitti sayılır:**
- [x] İzinli klasör dışına erişim reddediliyor
- [x] Toplu taşıma onaysız çalışmıyor ve geri alınabiliyor
- [x] Aynı isimli dosyanın üzerine yazılmıyor

---

## Faz 5: Video düzenleme

```
PROMPT.md, ROADMAP.md ve PROGRESS.md dosyalarını oku. Şu an Faz 5'teyiz. Yalnızca bu fazı yap. PROMPT.md bölüm 6 esastır.

- ffmpeg/ffprobe entegrasyonunu ve arka plan iş kuyruğunu yap: ilerleme yüzdesi, iptal, tek seferde tek iş.
- Önce iki şablon yap: "Fotoğraflardan slayt" ve "Reels hızlı tanıtım".
- Model yalnızca şablon ve parametre JSON'u üretsin. Kod şemayla doğrulasın.
- Reels/Shorts, hikaye ve YouTube çıktılarını destekle. Hikayede güvenli alanı uygula.
- Türkçe karakterli yazıları doğru fontla bas.
- Küçük kare çıkarma ile sahne seçimini ekle. Görüntü desteği olmayan modelde elle seçime dön.
- Sonucu sohbette ön izlet.

Bu iki şablonu onaylamamı bekle. Onaydan sonra "Lüks daire" ve "Balık gözü tur" şablonlarını ekle. PROGRESS.md'yi güncelle ve dur.
```

**Bitti sayılır:**
- [x] Telefondan gelen dikey ve yatay videolar doğru yönde çıkıyor
- [x] ğ, ş, ı, İ harfleri videoda düzgün
- [x] Fiyat ve metrekare ilandaki değerle aynı
- [x] Orijinal dosyalar değişmedi

---

## Faz 6: İlk paylaşım platformu

```
PROMPT.md, ROADMAP.md ve PROGRESS.md dosyalarını oku. Şu an Faz 6'dayız. PROMPT.md bölüm 7 ve 8 esastır.

Önce araştır, kod yazma: sahibinden.com, MyRemax, Instagram, LinkedIn ve YouTube için resmi API, kullanım koşulları, hesap şartları ve kısıtlamalar. Sonucu docs/platforms.md dosyasına yaz, hangi platformla başlayacağımızı öner ve onayımı bekle.

Onaydan sonra yalnızca o platformu yap:
- Ortak yayın akışı: taslak > kontrol > babam yayınlar > sonuç kaydı.
- Tekrar paylaşım engeli (veritabanı kısıtıyla) ve günlük sınır.
- Belirsiz sonuçta otomatik tekrar yok, babama sor.
- Tarayıcı kullanılacaksa ayrı Chrome profili, görünür pencere. CAPTCHA, giriş ekranı veya beklenmeyen sayfada dur ve haber ver.
- Otomasyon yasaksa yardımcı mod: alan alan kopyala düğmeleri, dosya klasörünü aç, sayfayı aç.

Testlerde gerçek hesaba paylaşım yapma. PROGRESS.md'yi güncelle ve dur.
```

**Bitti sayılır:**
- [x] Aynı içerik ikinci kez paylaşılamıyor
- [x] Günlük sınır aşılamıyor
- [x] Son yayın adımı her zaman babamda
- [x] İşlem yarıda kesilince çift paylaşım olmuyor

---

## Faz 7: Diğer platformlar

Bu promptu her platform için ayrı oturumda kullan.

```
PROMPT.md, ROADMAP.md, PROGRESS.md ve docs/platforms.md dosyalarını oku. Şu an Faz 7'deyiz. Yalnızca şu platformu ekle: [PLATFORM ADI]

Faz 6'daki ortak yayın akışını ve güvenlik kontrollerini kullan, kopyasını yazma. docs/platforms.md'deki karara uy. Mevcut platformun testleri geçmeye devam etsin. PROGRESS.md'yi güncelle, nasıl deneyeceğimi yaz ve dur.
```

**Bitti sayılır:** Faz 6 listesi bu platform için de geçiyor.

---

## Faz 8: Raporlar ve arama

```
PROMPT.md, ROADMAP.md ve PROGRESS.md dosyalarını oku. Şu an Faz 8'deyiz. Yalnızca bu fazı yap.

- FTS5 ile ilan, mesaj ve olay araması ekle. Türkçe büyük/küçük harf (I/ı, İ/i) durumlarını test et.
- İlan ve tarih aralığına göre hazır SQL raporları yaz. Modele yalnızca sonuç satırlarını gönder.
- Rakamlar koddan gelsin, model yalnızca metni yazsın.
- Raporu ekranda göster ve PDF olarak indir.

Serbest text-to-SQL ekleme. Hazır raporlar yetmezse salt okunur bir tasarım öner. PROGRESS.md'yi güncelle ve dur.
```

**Bitti sayılır:**
- [ ] Rapordaki sayılar veritabanıyla birebir aynı
- [ ] Kayıt yoksa uydurmak yerine "kayıt bulunamadı" diyor

---

## Hazır yardımcı promptlar

**Faz sonu kontrolü (yeni oturumda):**
```
PROMPT.md, ROADMAP.md ve PROGRESS.md dosyalarını oku. Faz [N] için yapılan değişiklikleri incele. Kod değiştirme. "Bitti sayılır" maddelerini tek tek doğrula. PROMPT.md bölüm 8'deki güvenlik kurallarına aykırı bir durum ara. Bulguları önem sırasıyla yaz.
```

**Hata düzeltme:**
```
PROMPT.md ve PROGRESS.md dosyalarını oku. Sorun: [NE OLDU]. Beklenen: [NE OLMALIYDI]. Log: [LOG].
Önce hatayı tekrar üret ve kök nedenini açıkla. Sonra en küçük düzeltmeyi yap ve bu hatayı yakalayan bir test ekle. İlgisiz kodu değiştirme.
```
