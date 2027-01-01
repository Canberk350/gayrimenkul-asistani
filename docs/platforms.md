# Paylaşım platformları

Araştırma tarihi: 26 Aralık 2026. Kaynaklar platformların kendi sayfalarıdır.

## Bugün çalışan yol: paylaşım kartı

Yapay zeka metni ve dosyayı hazırlar, uygulama sayfayı açar, son tuşa babam basar. Token, API onayı ya da şifre gerekmez, beş platformda da aynıdır.

## Instagram: onaydan sonra form doldurma

Gönderi ve reels için uygulama, onaydan sonra formu ayrı bir Chrome penceresinde doldurur ve Paylaş'tan önce durur (`src/lib/publish.ts`). Yapay zekanın tarayıcıya erişimi yoktur. Instagram otomatik kullanımı sevmez; az sayıda ve son tuşu insanın bastığı paylaşımda risk küçüktür ama sıfır değildir. Hesaba uyarı gelirse kullanmayı bırakın, karttaki adımlarla elle paylaşın. LinkedIn tarayıcı otomasyonunu yasakladığı için orada kullanılmaz.

## Paylaşım seçenekleri, tek tek (26 Aralık 2026)

| Seçenek | Bilgisayardan olur mu | Uygulama ne yapıyor |
| --- | --- | --- |
| Instagram gönderi, kaydırmalı | Evet, instagram.com | Formu dolduruyor (en çok 10 dosya; bloglar 20 diyor) |
| Instagram Reels | Evet, instagram.com (müzik kitaplığı yok) | Formu dolduruyor |
| Instagram hikaye | Hayır. Girişli hesapta menüde yok, `instagram.com/create/story` ana sayfaya dönüyor (bakıldı). Kaynaklar Meta Business Suite'te var diyor | Business Suite'i açıyor |
| Facebook gönderi | Evet | Formu dolduruyor (gerçek hesapta denendi) |
| Facebook hikaye, Reels | `/stories/create` ve `/reels/create` adresleri var (olmayan adres 404 veriyor). Hikaye sayfası video da kabul ediyor görünüyor; yalnızca fotoğrafla denendi | Formu dolduruyor (gerçek hesapta denendi) |
| LinkedIn gönderi | Evet, en çok 20 fotoğraf | Formu dolduruyor, en çok 9 dosya (27 Aralık 2026'da gerçek sayfada denendi) |
| YouTube video, Shorts | Evet. Dik ya da kare ve en çok 3 dakika olan video Shorts sayılıyor. Başlık 100, açıklama 5000 harf. Yarıda kapatılan yükleme gizli kaydediliyor | Formu Yayınla'ya kadar dolduruyor (27 Aralık 2026'da gerçek sayfada denendi) |

**Masaüstü uygulamaları:** Microsoft Store'da Instagram, Facebook ve LinkedIn var; YouTube ve Meta Business Suite bulunmadı. Uygulamaların hangi paylaşım türlerine izin verdiği denenmedi.

**Kurallar:** Meta'nın ve YouTube'un koşulları izinsiz otomatik erişimi yasaklıyor, LinkedIn siteyi otomatikleştiren araçları açıkça yasaklıyor ve hesabı kısıtlayabiliyor. Form doldurma bu yüzden dördünde de risk taşır. Canberk 26 Aralık 2026'da bu riski bilerek YouTube ve LinkedIn'de de istedi. YouTube'un resmi yolu API.

Kaynaklar: [YouTube yükleme](https://support.google.com/youtube/answer/57407?hl=en), [Shorts](https://support.google.com/youtube/answer/15424877?hl=en), [YouTube koşulları](https://www.youtube.com/t/terms), [Meta koşulları](https://www.facebook.com/legal/terms), [LinkedIn yasak yazılımlar](https://www.linkedin.com/help/linkedin/answer/a1341387), [LinkedIn fotoğraf](https://www.linkedin.com/help/linkedin/answer/a527229), Instagram için yalnızca bloglar: [octospark](https://octospark.ai/blog/how-to-post-on-instagram-from-a-computer/), [panstag](https://www.panstag.com/2026/08/how-to-post-instagram-from-desktop.html). Instagram yardım sayfaları okunamadı.

## sahibinden.com ve MyRemax: yardımcı mod

Uygulama MyRemax'ta ve sahibinden'in satılık arsa dışındaki ilanlarında hiçbir şeye basmaz ve yazmaz. Bilgileri tek tek kopyalatır, sayfayı açar, dosyaları gösterir.

- **sahibinden.com:** Otomasyon yasak. [Kullanım Koşulları](https://www.sahibinden.com/sozlesmeler/kullanim-kosullari-35) 1 Ocak 2027'de okundu: madde 4.9 portalda otomatik program, robot, yapay zeka uygulaması ve otomatik alet kullanmayı aykırı sayıyor; tarayıcı uzantıları "Programatik Sistemler" tanımında. Açık ve yazılı izin gerekiyor, insan gibi davranıp kimliği gizlemek de yasak. **Karar (1 Ocak 2027, Canberk):** risk bilinerek form günlük Chrome'da doldurulacak; babam gözüyle kontrol edip kendisi yayınlar. CAPTCHA, SMS ya da uyarı çıkarsa uygulama durur, bot koruması aşılmaya çalışılmaz. Emlak > Arsa > Satılık formu dolduruluyor (`config/publish.json` → `sahibinden`); kural onayına, ilan süresine (ücretli olabilir), haritaya ve Devam Et'e dokunulmaz. Diğer kategoriler gerçek formları görülünce eklenir. Dolaylı işaret: ["otomatik erişim" gerekçesiyle kısıtlanan hesap](https://www.sikayetvar.com/sahibinden/otomatik-erisim-uyarisi-nedeniyle-hesabim-kisitlandi).
- **MyRemax:** Panel ya da toplu ilan aktarma hakkında herkese açık bilgi bulunamadı. Panelin adresi bilinince `config/platforms.json` içine yazılmalı.

## EİDS ve sosyal medya

Haberlere göre Ticaret Bakanlığı 13 Haziran 2026'da emlak işletmelerinin sosyal medyada (Instagram, Facebook, WhatsApp dahil) yalnızca EİDS ile doğrulanmış ilanın **bağlantısını** paylaşabileceğini açıkladı. 22 Ağustos 2026 tarihli olduğu yazılan ikinci bir açıklamanın bağlantının yanında fiyata izin verdiği söyleniyor. Bir blog, doğrulanmış ilanda fotoğraf ve metnin de serbest olduğunu yazıyor. Kaynaklar birbiriyle çelişiyor ve Bakanlığın kendi metni okunmadı. **Paylaşıma başlamadan RE/MAX ofisine ya da odaya sorulmalı.**

Kaynaklar: [alomaliye](https://www.alomaliye.com/?p=192321), [ogunhaber](https://www.ogunhaber.com/yasam/eids-uyarisi-emlakcilar-sosyal-medyada-ilan-detaylarini-paylasamayacak-3000068h.html), [emlakhaberi](https://www.emlakhaberi.com/ticaret-bakanligindan-eids-ve-sosyal-medya-ilanlari-aciklamasi), [emreodek](https://emreodek.com/sosyal-medyada-emlak-ilani-vermek-eids-2026/), [nextgeoagency](https://nextgeoagency.com/blog/instagram-emlak-reklami-yasak-mi), [asigazetesi](https://www.asigazetesi.com/emlak-ilanlarinda-yeni-donem-232-isletmeye-283-milyon-tl-ceza)

## Tam otomatik (API ile) yol

| Platform | Mümkün mü | Gerekenler | Engel |
| --- | --- | --- | --- |
| YouTube | Evet | Google Cloud projesi, babamın bir kez izin vermesi | Yok. Doğrulanmamış projelerin videolarını gizli tutma kuralı 2 Kasım 2026'da kalktı. Günde 100 yükleme |
| LinkedIn | Evet, kişisel profil | LinkedIn geliştirici uygulaması, `w_member_social` izni (onaysız açılıyor) | İzin 60 günde bir yenilenmeli |
| Instagram | Evet, yalnızca profesyonel hesap | Meta uygulaması. Yalnızca kendi hesabımız için uygulama incelemesi gerekmiyor | Bilgisayardaki videoyu doğrudan yüklemek için Facebook Login for Business gerekiyor. Fotoğrafların herkese açık bir adreste durması isteniyor. Hikaye desteğinde belge kendisiyle çelişiyor, denemek gerekir |
| Facebook | Sayfa için evet | Meta uygulaması, sayfa izni | Belge yalnızca Sayfa'ya gönderiyi anlatıyor; kişisel profil için bir yol bulunamadı |
| WhatsApp | Kişisel hesapta hayır | – | Otomatik ya da toplu gönderim her zaman kural ihlali sayılıyor, hesap kapatılabiliyor |

## Önerilen sıra

1. Paylaşım kartını gerçek işte kullanmak (yapıldı, deneniyor).
2. YouTube API: engeli kalmayan ve en çok el işi gerektiren platform.
3. LinkedIn API.
4. Instagram ve Facebook: önce hesapların profesyonel hesap ve Sayfa olduğu kontrol edilir.

`PROMPT.md` bölüm 8 API yolunda da geçerlidir: son "Yayınla" babamda, aynı içerik iki kez paylaşılmaz, günlük sınır vardır, sonucu belirsiz paylaşım kendiliğinden tekrarlanmaz.

## Kaynaklar

- YouTube: [değişiklik geçmişi](https://developers.google.com/youtube/v3/revision_history), [videos.insert](https://developers.google.com/youtube/v3/docs/videos/insert)
- Instagram: [içerik yayınlama](https://developers.facebook.com/docs/instagram-platform/content-publishing/), [genel bakış](https://developers.facebook.com/docs/instagram-platform/overview)
- Facebook: [Sayfa gönderileri](https://developers.facebook.com/docs/pages-api/posts/)
- LinkedIn: [izinler](https://learn.microsoft.com/en-us/linkedin/shared/authentication/getting-access), [izin süresi](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow)
- WhatsApp: [otomatik mesaj kuralı](https://faq.whatsapp.com/5957850900902049)
