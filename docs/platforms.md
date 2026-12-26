# Paylaşım platformları

Araştırma tarihi: 26 Aralık 2026. Kaynaklar platformların kendi sayfalarıdır.

## Bugün çalışan yol: paylaşım kartı

Yapay zeka metni ve dosyayı hazırlar, uygulama sayfayı açar, son tuşa babam basar. Token, API onayı ya da şifre gerekmez, beş platformda da aynıdır.

## Instagram: onaydan sonra form doldurma

Gönderi ve reels için uygulama, onaydan sonra formu ayrı bir Chrome penceresinde doldurur ve Paylaş'tan önce durur (`src/lib/publish.ts`). Yapay zekanın tarayıcıya erişimi yoktur. Instagram otomatik kullanımı sevmez; az sayıda ve son tuşu insanın bastığı paylaşımda risk küçüktür ama sıfır değildir. Hesaba uyarı gelirse kullanmayı bırakın, karttaki adımlarla elle paylaşın. LinkedIn tarayıcı otomasyonunu yasakladığı için orada kullanılmaz.

## sahibinden.com ve MyRemax: yardımcı mod

Uygulama bu sitelerde hiçbir şeye basmaz ve yazmaz. Bilgileri tek tek kopyalatır, sayfayı açar, dosyaları gösterir.

- **sahibinden.com:** Kullanım koşulları sayfası okunamadı (403), otomasyon maddesi doğrulanmadı. Dolaylı işaretler var: ["otomatik erişim" gerekçesiyle kısıtlanan hesap](https://www.sikayetvar.com/sahibinden/otomatik-erisim-uyarisi-nedeniyle-hesabim-kisitlandi), [engellenen tarayıcı eklentisi](https://www.teknoblog.com/sahibinden-com-fiyat-gecmisini-gosteren-eklentiyi-engelliyor).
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
