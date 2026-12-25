# İlerleme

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
