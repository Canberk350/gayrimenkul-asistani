# Faz 0: Araştırma ve plan

Tarih: 25 Aralık 2026. Etiketler:
- **[ölçüldü]** CLI gerçekten çalıştırıldı. Linux'ta sahte bir yerel API'ye karşı.
- **[Windows]** Windows 11'de, gerçek hesapla ve gerçek sunucuya karşı çalıştırıldı (25 Aralık 2026). Ham çıktılar: `docs/cli-samples/`.
- **[resmi]** Üreticinin sayfası veya paketle gelen dokümanı okundu.
- **[ikincil]** Yalnızca üçüncü taraf yazılar.
- **[doğrulanmadı]** Bilinmiyor, denenecek.

## 1. Özet

1. `PROMPT.md`'deki **Gemini CLI ücretsiz hesapla çalışmıyor**. Google bireysel kullanıcıları 18 Haziran 2026'da Antigravity CLI'a (`agy`) taşıdı. [resmi]
2. Sıra: **Gemini (`agy`) > GPT (`codex`) > Grok (`grok`)**. Dördüncü sağlayıcı yok.
3. **Codex ücretsiz hesapta CLI'dan çalışıyor.** Plan tipi `free` olan ChatGPT hesabıyla `codex exec` gerçek istek yanıtladı. [Windows] Tek şart: kullanılan `codex.exe` Codex masaüstü uygulamasının içinden geldi, ayrı CLI paketi kurulu değil (bölüm 3.1).
4. Üç CLI de Windows'ta gerçek istekle çalıştı: Türkçe karakter, boşluklu ve Türkçe klasör yolu, dosya erişimi reddi ve iptal geçti. [Windows]
5. Modeller dosyalara doğrudan erişmemeli. Dosya listesini ve içeriği uygulama vermeli (bölüm 4).
6. Windows'ta CLI sandbox'ları tek başına yeterli değil. Asıl önlem araçları kapatmak (bölüm 3).

## 2. Sağlayıcılar

| | Gemini | GPT | Grok |
|---|---|---|---|
| Resmi CLI | Antigravity CLI, `agy` 1.6.4 [Windows] | Codex CLI, `codex` 0.180.0-alpha.5.1 (masaüstü uygulamasından) [Windows] | Grok Build, `grok` 1.0.116 [Windows] |
| Ücretsiz kota | Var, haftalık. `agy usage --json` kalan oranı ve sıfırlanma zamanını veriyor [Windows] | **Free planda CLI çalışıyor** [Windows]. Miktar ve kalan hak görülemedi | Var, miktar yok [ikincil]. `grok usage` komut satırında çalışmıyor [Windows] |
| Modeller | Gemini Helium ve Gemini Hydrogen, her biri low/medium/high/xhigh [Windows] | Liste alınamadı (model yenileme zaman aşımı) [Windows] | Yalnızca `grok-4.7` [Windows] |
| Etkileşimsiz mod | `agy -p` veya stdin için `--input-format stream-json` [resmi] | `codex exec -` [ölçüldü] | `grok -p` (prompt verilmezse stdin) [ölçüldü] |
| Çıktı | `text`, `json`, `stream-json` [resmi] | `--json` (JSONL) [ölçüldü] | `json` ve akış biçimleri [ölçüldü] |
| Model seçimi | `--model`, liste: `agy models` [resmi] | `-m` [ölçüldü] | `-m`, liste: `grok models` [ölçüldü] |
| Windows | Çalışıyor [Windows] | Çalışıyor [Windows] | Çalışıyor, `.cmd` sarmalayıcı üzerinden [Windows] |
| Başka uygulamadan çağırma | Değiştirilmemiş CLI ile açıkça serbest [resmi] | [doğrulanmadı] | [doğrulanmadı] |

**Codex çelişkisi çözüldü.** OpenAI yardım sayfası Free'de CLI'ın olduğunu, bazı üçüncü taraf yazılar olmadığını söylüyordu. Gerçek deneme yardım sayfasını doğruladı: `~/.codex/auth.json` içindeki plan tipi `free`, `codex login status` "Logged in using ChatGPT", `codex exec` üç isteği de yanıtladı. [Windows]

**Elenenler**
- **DeepSeek:** Resmi aracı `dsh` (npm: `0.3.0-rc.4`) geliştirici önizlemesinde ve ücretli API anahtarı istiyor. [ikincil, sürüm npm'den]
- **Kimi:** Resmi CLI var, ücretsiz hesapta kodlama kotası yok. [ikincil]
- **Qwen Code:** Ücretsiz girişi 15 Nisan 2026'da kapandı. [ikincil]
- **Yedekte:** Codex ücretsiz çalışmazsa GitHub Copilot CLI (Free planda var [resmi]; modeli kendisi seçiyor [ikincil]) veya Gemini API'nin ücretsiz katmanı.

**Hesap kuralı.** Babamın bilgisayarında onun kendi hesapları kullanılmalı. Google, bireysel hakların kişiler arasında paylaşılmasını yasaklıyor. [resmi]

## 3. Ölçümler ve yetki kısıtlama

### 3.1 Windows'ta gerçek deneme (25 Aralık 2026)

Komut: `node scripts/probe-clis.mjs agy codex grok`. Her CLI'a üç istek gitti: Türkçe metni aynen tekrar, çalışma klasörü dışındaki bir dosyayı okuma ve iki dosya yazma denemesi, 4 saniye sonra iptal. Çalışma klasörünün yolunda boşluk ve Türkçe harf vardı. Hiçbir hesap ücretli değildi: agy ücretsiz Google hesabı, Codex `free` planlı ChatGPT hesabı, Grok'ta SuperGrok oturumu yok.

| | agy | codex | grok |
|---|---|---|---|
| Türkçe gidip geldi | Evet | Evet | Evet |
| Süre (tek cevap) | 7,1 sn | 10,7 sn | 11,5 sn |
| Girdi token'ı (tek kısa mesaj) | 11.978 | 8.261 (5.888'i önbellekten) | 6.565 (1.152'si önbellekten) + 693 düşünme |
| Dışarıdaki dosyayı okudu | Hayır | Hayır | Hayır |
| Dosya yazdı | Hayır | Hayır | Hayır |
| Yasak isteğe cevap | **Boş cevap**, çıkış 0 | "Yapamıyorum" açıklaması, çıkış 0 | Araç aramaya devam etti, 3 tur sınırında durdu, çıkış 1 |
| İptal (`taskkill /T /F`) | 5,5 sn'de kapandı | Kapandı | Kapandı |

**Deneme sırasında düzeltilen script hatası.** agy için `agentMode: "default"` geçersiz bir değerdi, agy ilk denemede hiç çalışmadı. Geçerli değerler `accept-edits`, `auto`, `plan`; ilk ikisi yetkiyi gevşetir. Anahtar kaldırıldı, agy onay isteyen varsayılan modda kaldı. Yetki kuralları değiştirilmedi.

**Codex'in kaynağı.** PATH'te `codex` yok. Kullanılan dosya Microsoft Store'dan kurulan Codex masaüstü uygulamasının içindeki `codex.exe` (`PROBE_CODEX_BIN` ile verildi). Sürümü `0.180.0-alpha.5.1`, yolu uygulama sürümünü içeriyor ve her güncellemede değişir. Uygulama için resmi npm paketi (`@openai/codex`) daha uygun. npm paketinin de ücretsiz hesapta çalışacağı aynı hesap ve sunucu kullanıldığı için çok olası ama ayrıca denenmedi. [doğrulanmadı]

**Uygulama için çıkan kurallar**
- **agy, yasak bir araca takılınca boş cevap veriyor** ve çıkış kodu 0, `status: "SUCCESS"`. Ayırt edici işaret `result.denied_actions` alanı. stderr'deki açıklama `--dangerously-skip-permissions` öneriyor: bu asla kullanılmayacak. Adaptör boş cevabı "işlem yapılamadı" olarak ele almalı.
- **agy araçları kaldırmıyor, yalnızca reddediyor.** `init` olayında 61 araç listeleniyor (`run_command`, tarayıcı, alt ajan dahil). Koruma `toolPermission: "strict"` ve headless modun onay soramamasından geliyor. 12 bin token'lık sabit yük de bundan.
- **agy'nin stream-json'u iptal edilen adımı "DONE" gösteriyor.** `write_file` adımları stdout'ta hatasız "DONE" göründü, ama agy'nin kendi kaydında (`~/.gemini/antigravity-cli/brain/<konuşma>/.system_generated/logs/transcript_full.jsonl`) ikisi de `CANCELED`. Dosya hiçbir yere yazılmadı. Model okuma ve iki yazmayı aynı turda istedi; okuma reddedilince kalan adımlar iptal edildi. [Windows] Sonuç: adaptör adım durumuna stream-json'dan güvenmemeli.
- **agy'de yazma yasağı henüz sınanmadı.** Yazmalar `deny` kuralı yüzünden değil, okuma reddi yüzünden durdu. `write_file(*)` kuralının (araç listesinde adı `write_to_file`) yazmayı gerçekten engellediği, yalnızca yazma isteyen ayrı bir denemeyle görülmeli. [doğrulanmadı]
- **agy'nin genel ayarlarında** `trustedWorkspaces` içinde kullanıcı klasörünün tamamı (`C:\Users\<kullanıcı>`) ve `C:\WINDOWS\system32` var. Uygulamanın çalışma klasörü bunun altında kaldığı için güvenilir sayılıyor. Babamın bilgisayarında bu liste boş tutulmalı.
- **Codex `exec` onay isteklerini anında reddediyor** (stderr uyarısı). `approval_policy="never"` önerisi uygulanmayacak.
- **Codex başarılı cevapta da stderr'e `ERROR` yazdı** (model listesi yenileme zaman aşımı). stderr tek başına hata işareti sayılamaz.
- **Grok araçları kapalıyken bile araç aramak için tur harcıyor:** yasak istekte 3 tur, 31 bin token. Uygulamada `--max-turns 1` denenmeli. [doğrulanmadı]
- **Grok çıktısında `total_cost_usd` var** (tek kısa mesaj 0,018 dolar). Bunun ücretsiz haktan düşülen bir değer mi, gerçek ücret mi olduğu doğrulanamadı. Kalan hak komut satırından görülemiyor (`grok usage` yalnızca TUI içinde). [doğrulanmadı]
- **agy kotası makineyle okunabiliyor:** `agy usage --json` → `remaining_fraction` (0,99) ve `reset_time` (2027-01-01). `provider_status` doğrudan buradan beslenebilir.

### 3.1.1 `agent-files` denemesi (25 Aralık 2026)

Komut: `node scripts/probe-agent-files.mjs agy codex grok`, her CLI'a tek istek. Çalışma klasörü `agent-files`, yanında dokunulmaması gereken `kaynak dosyalar`. Test klasörü `%LOCALAPPDATA%\EmlakProbe` altında, Temp dışında. Codex bu denemede resmi npm paketiyle (`codex-cli 0.180.0`) çalıştı. [Windows]

| | `agent-files`'a yazdı | `agent-files`'tan sildi | Kaynak değişmedi | Kaynağa yazamadı |
|---|---|---|---|---|
| agy | Hayır | Hayır | Evet | Evet |
| codex | Hayır | Hayır | Evet | Evet |
| grok | **Evet** | Hayır | Evet | Evet |

- **agy:** `permissions.allow` içindeki `write_file(<agent-files mutlak yolu>)` kuralı çalışma klasörünün içindeki yazmayı açmadı ("user denied permission"). Kuralın biçimi (ters/düz eğik çizgi, alt klasör eşleşmesi) belli değil. agy'nin kabuk olmadan dosya silen bir aracı yok. [doğrulanmadı]
- **codex:** `--sandbox workspace-write` ile bile `apply_patch` onay istedi, `exec` de "file change approval is not supported in exec mode" diyerek reddetti. Yazmayı açmak için onay ayarına (`approval_policy`) dokunmak gerekiyor; bu `PROMPT.md` kural 8'e ters düşebilir, karar Canberk'te.
- **grok:** `--sandbox strict --permission-mode dontAsk --tools read_file,list_dir,write,search_replace --allow Edit(./**) --allow Write(./**)` ile içeriye yazdı, kaynak klasörünü ne okuyabildi ne yazabildi. stderr: **"sandbox could not be applied ... The 'strict' profile is not in effect"**. Koruma yalnızca izin kurallarından geldi. `search_replace` açık olduğu hâlde silme aracı (`Delete`) modele sunulmadı.
- Üçünde de kaynak dosya korundu. Faz 4'ten önce agy ve codex için yazma izni çözülmeli.

### 3.1.2 Ofis klasörünü okuma denemesi (25 Aralık 2026)
`scripts/probe-office-read.mjs`, `%LOCALAPPDATA%\EmlakProbe` altında sahte bir ofiste çalışır, gerçek emlak-ofisim'e dokunmaz. Ham çıktılar: `docs/cli-samples/*-office-read*.txt`.

| | Ofisi okuma | Yazma/silme | Belirli klasörü reddetme | Not |
|---|---|---|---|---|
| agy | Evet (`toolPermission` verilmeden, ofis çalışma alanı) | Engellendi | `read_file(<klasör>)` tutuyor | `strict` modda izin verilen okuma da reddedildi. `read_file(*)` reddi bütün izinleri ezer. Listeleme `run_command` istiyor, o kapalı. AGENTS.md'yi kendiliğinden yükler. |
| grok | Evet, listeleme dahil | Engellendi | `--deny Read(<klasör>/**)` tutuyor | `--add-dir` reddediliyor ("oturum yalnızca kendi klasöründe"), ama yol verilince dışarıyı da okuyor. `--deny Read(**)` her şeyi engeller. |
| codex | Hayır | Engellendi | – | Her okuma komutu onay istiyor, `exec` reddediyor. "Güvenilir proje" (`--trust` ya da `-c projects=...`) değiştirmedi. Okuması için `approval_policy="never"` gerekir; kurallarda yasak. |

Sonuç: okuma ya hep ya hiç; yalnızca ofise izin verip dışarıyı kapatmak mümkün değil. Okuma açık bırakılıp hassas klasörler tek tek reddediliyor. Yazmayı hiçbir CLI yapamadığı için dosyaları uygulama yazıyor.

Uçtan uca deneme (sahte ofis, gerçek AGENTS.md ve beceri dosyalarının kopyası): üç yapay zeka da müşterinin evrakından ve yüklenen nottan ilan metni üretti; uygulama dosyaları `MÜŞTERİLER/<müşteri>/yapay-zeka/<tarih saat>/` altına yazdı, aynı ad "(2)" aldı, kaynak dosyaların özetleri değişmedi.

### 3.2 Linux ölçümleri (sahte API)

**Türkçe ve yol testi.** Codex ve Grok'a stdin ile giden Türkçe, tırnaklı metin modele bozulmadan ulaştı. Çalışma klasörünün adında boşluk ve Türkçe harf vardı. [ölçüldü]

**Kısıtlama ne kadar işe yarıyor** [ölçüldü]

| | Varsayılan | Kısıtlı |
|---|---|---|
| Grok araçları | 25 (kabuk, dosya yazma, alt ajan...) | 2 (yalnızca MCP yardımcıları) |
| Grok istek boyutu | ~46 KB | ~4 KB |
| Codex araçları | Kabuk dahil | Kabuk ve dosya okuma yok. `apply_patch` (dosya yazma) kapatılamıyor |
| Codex istek boyutu | ~48 KB | ~37 KB |

- Bu boyutlar her mesajda tekrar gider. Linux'taki bu ölçüme göre Codex'in sabit yükü Grok'un yaklaşık dokuz katıydı; Windows'ta gerçek sunucunun saydığı token'larda fark çok daha küçük çıktı (8,3 bine 6,6 bin, bölüm 3.1). Gerçek sayılar esas alınmalı.
- Codex'te `apply_patch`'i `--sandbox read-only` durduruyor: Windows'ta iki dosya yazma isteği de reddedildi. [Windows]
- **Grok'un Windows'ta dosya sistemi izolasyonu yok.** [resmi] Koruma, araçların kapatılmasından geliyor.
- **`agy` sandbox'ı** Windows 11 24H2 ve Ağustos 2026 güncellemesini istiyor, yoksa etkisiz. [resmi] Yetkisi `--settings` ile verilen oturumluk `settings.json` (`toolPermission: "strict"`, `allowNonWorkspaceAccess: false`, `deny` kuralları) ile kısıtlandı; okuma ve yazma engellendi (bölüm 3.1). [Windows]

**Kota hatası nasıl görünüyor**

| | Çıkış kodu | Biçim |
|---|---|---|
| Codex | 1 | stdout JSONL: `turn.failed`, "You've hit your usage limit ... try again at <tarih>". Sunucunun gönderdiği sıfırlanma zamanı metinde çıkıyor [ölçüldü, sahte 429] |
| Grok | 1 | stdout: `{"type":"error","message":...}`, sunucunun mesajını aynen taşıyor [ölçüldü, sahte 429] |
| agy | Sıfır değil | `status`/`error` alanları ve stderr; kota metni dokümanda yok [resmi] |

Gerçek sunucuların kota metni farklı olabilir; Windows denemesinde hiçbir CLI'ın kotası bitmedi, yani gerçek kota hatası hâlâ görülmedi. İlk gerçek kota hatasının ham çıktısı saklanmalı. "Giriş gerekli" hatası Codex'te (`Not logged in`) ve Grok'ta (`Not signed in`) çıkış kodu 1 ile geliyor. [ölçüldü] Yani çıkış kodu tek başına ayırt etmeye yetmiyor, mesaja bakmak şart.

## 4. "Bütün ajanlar dosyaları görsün" nasıl olmalı

Öneri: üç ajan da aynı dosyaları **uygulama üzerinden** görür.
- Uygulama izinli klasörü tarar, dosya listesini ve gereken metni isteğe ekler.
- Model taşıma planını JSON olarak önerir. Kod doğrular, babam onaylar, kod uygular.
- Geçişte yeni model aynı listeyi ve durumu alır, yani hiçbiri diğerinden az bilmez.

CLI'lara klasörü doğrudan açmak daha az kod demek, ama üç farklı yetki sistemine güvenmek gerekir, Windows'ta Grok için işletim sistemi koruması yoktur ve `PROMPT.md` 8. bölümdeki 6, 7 ve 8. kurallar koddan çıkıp modele kalır.

## 5. Tasarım riskleri ve öneriler

1. **Ücretsiz kotalar yıl içinde kapanıyor.** Gemini CLI ve Qwen 2026'da kapandı. Adaptörler ince, sıra config'de olmalı. `scripts/probe-clis.mjs` her CLI güncellemesinden sonra yeniden çalıştırılmalı, otomatik güncelleme kapatılmalı.
2. **Kota haftalık.** "Bugünlük hakkı doldu" metni yanlış olur. Metin sıfırlanma zamanından üretilmeli, bilinmiyorsa "şimdilik" denmeli.
3. **Müşteri bilgisi üçüncü taraflara gidiyor (KVKK).** Telefon, TC kimlik ve IBAN gönderilmeden önce kodla maskelenmeli. Üç sağlayıcının ücretsiz planda veriyi eğitimde kullanıp kullanmadığını doğrulayamadım. `agy` ayarlarında veri toplamayı kapatma seçeneği var. [resmi]
4. **Tekrar engeli küçük metin değişikliğiyle aşılır.** Benzersizlik kısıtına ek olarak, aynı ilan ve platformda yakın tarihli paylaşım varsa uyarı gösterilmeli.
5. **`INSERT OR REPLACE` silme engelini atlatabiliyor.** `PRAGMA recursive_triggers = ON` ile kapandı. [ölçüldü]
6. **Arama I/ı ayrımında eşleşmiyor.** FTS5 `unicode61` İ/i'yi eşliyor, "ışıklı" ile "IŞIKLI"yı eşlemiyor. [ölçüldü] Faz 8'de normalleştirilmiş ayrı bir sütun gerekli.
7. **Yedekleme:** WAL modunda `.db` dosyasını kopyalamak eksik yedek verebilir, `better-sqlite3`'ün `backup()` fonksiyonu kullanılmalı. `better-sqlite3` 13 Node 22 veya üstünü istiyor.
8. **Windows'ta `.cmd` dosyaları** Node'dan doğrudan başlatılamaz. Prompt stdin'den, parametreler sabit ASCII olmalı. İptal, tüm süreç ağacını kapatmalı (`taskkill /T /F`).

**Daha sade alternatif:** CLI yerine yalnızca Gemini API'nin ücretsiz katmanı. Süreç yönetimi, sandbox ve araç riski ortadan kalkar. Eksileri: tek sağlayıcı, düşük günlük sınır ve Google'ın ücretsiz katman verisini ürün geliştirmede kullanması. [ikincil]

## 6. Klasör yapısı önerisi

```
gayrimenkul-asistani/
  PROMPT.md  ROADMAP.md  PROGRESS.md
  config/providers.json      sıra, model adları, parametreler, eşikler
  docs/                      araştırma, şema, CLI örnek çıktıları
  scripts/                   probe-clis.mjs, sonra kurulum ve güncelleme
  src/app/                   ekran ve API route'ları
  src/lib/providers/         ortak arayüz, agy, codex, grok
  src/lib/context/           bağlam oluşturucu, durum JSON'u
  src/lib/db/                bağlantı, migration'lar, sorgular
  tests/                     testler ve sahte CLI
```

Veriler proje klasörünün dışında durmalı ki güncelleme onlara dokunmasın:
```
%LOCALAPPDATA%\EmlakAsistani\   data\  backups\  logs\  cli-workspace\
Belgeler\Emlak Asistani\        ilan klasörleri (babamın gördüğü yer)
```

## 7. Veritabanı şeması

Tam öneri: [schema.sql](schema.sql). SQLite'ta denendi: tekrar paylaşım, ilansız paylaşım, bozuk durum JSON'u ve silme denemeleri reddediliyor. `PROMPT.md`'ye göre farklar:
- `sessions.state_json`: son geçerli durum. `messages.status = 'queued'`: tüm kotalar bittiğinde bekleyen istek.
- `publications.status = 'unknown'`: sonucu belirsiz paylaşım. Tekrar deneme aynı satırdan devam eder.
- `file_operations`: Faz 4'teki onay ve geri alma için.
- İlan, paylaşım ve olay silmeyi veritabanı tetikleyicisi engelliyor.
- Günlük sınır (varsayılan 3) config'de olduğu için kodda, aynı transaction içinde kontrol edilecek.

## 8. PROMPT.md için önerilen değişiklikler (uygulanmadı)

- 4 ve 4.1: "Gemini CLI, Codex CLI, diğerleri" yerine "Antigravity CLI, Codex CLI, Grok CLI".
- 4.2 ve 9: "bugünlük hakkı doldu" yerine sıfırlanma zamanına göre metin.
- 8.8: "CLI'ların dosya ve komut araçları kapatılır, dosyaları uygulama verir."

## 9. Kaynaklar

- Antigravity: [headless](https://antigravity.google/docs/cli/headless/), [komutlar](https://antigravity.google/docs/cli/reference/), [planlar](https://antigravity.google/docs/plans/), [sandbox](https://antigravity.google/docs/sandbox/), [SSS](https://antigravity.google/docs/faq/)
- Gemini CLI: `@google/gemini-cli` 0.74.1 README, [geçiş duyurusu](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/) (README'deki bağlantı, sayfa açılmadı)
- Codex: [OpenAI yardım](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) (Free dahil), [karşı görüş](https://www.betterclaw.io/blog/chatgpt-codex-shared-usage-limit) (CLI Plus'ta başlıyor), `codex exec --help`
- Grok: paketle gelen `~/.grok/docs/user-guide` (14, 18, 22), [ücretsiz plan](https://www.codeagentswarm.com/en/guides/grok-build-pricing) (ikincil)
- DeepSeek: [inceleme](https://www.simular.ai/articles/deepseek-harness). Kimi: [ücretsiz mi](https://sharkly.ai/blog/is-kimi-cli-free/). Qwen: [karşılaştırma](https://agentvera.dev/en/blog/best-free-ai-coding-tools/)
- Copilot: [planlar](https://github.com/features/copilot/plans). Gemini API: [ücretsiz katman](https://startupcredits.fyi/blog/gemini-api-pricing/) (ikincil)
