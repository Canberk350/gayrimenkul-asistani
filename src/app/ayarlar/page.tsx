"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { dateTime } from "../components/format";
import { IconMenu, IconRefresh } from "../components/icons";
import { ChromeGuide } from "../components/chrome-setup";
import { Sidebar, type SessionSummary } from "../components/sidebar";
import { ThemeSwitch } from "../components/theme";
import { markFor, type OfficeInfo } from "../components/types";
import { Toasts, useToasts } from "../components/toasts";

interface Account {
  id: string;
  label: string;
  cli: string;
  installed: boolean;
  version?: string;
  signedIn: boolean | null;
  account?: string;
  method?: string;
  plan?: string;
  quota?: { remaining: number; resetsAt?: string };
  inUse: boolean;
  model?: string;
  detail?: string;
}

interface AppInfo {
  dataDir: string;
  order: string[];
  version: string;
  commit: string | null;
}

interface SocialAccount {
  id: string;
  label: string;
  use: string;
  signedIn: boolean | null;
}

const LOGIN_POLL_MS = 4000;
const LOGIN_WATCH_MS = 3 * 60_000;

function statusOf(a: Account): { text: string; tone: "ok" | "bad" | "off" } {
  if (!a.installed) return { text: "Bu bilgisayarda kurulu değil", tone: "off" };
  if (a.signedIn === true) return { text: "Giriş yapılmış", tone: "ok" };
  if (a.signedIn === false) return { text: "Giriş gerekli", tone: "bad" };
  return { text: "Durum okunamadı", tone: "off" };
}

export default function SettingsPage() {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [social, setSocial] = useState<{ accounts: SocialAccount[]; open: boolean; chrome: boolean; daily: boolean; extensionDir: string } | null>(null);
  const [app, setApp] = useState<AppInfo | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [today, setToday] = useState<string | null>(null);
  const [office, setOffice] = useState<OfficeInfo | null>(null);
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Account | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [support, setSupport] = useState<{ name: string; folder: string } | null>(null);
  const [making, setMaking] = useState(false);
  const watchUntil = useRef(0);
  const { toasts, notify, close } = useToasts();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/accounts", { cache: "no-store" });
      const body = await response.json();
      setAccounts(body.accounts);
      setApp(body.app);
    } catch {
      notify("Hesap bilgileri okunamadı.");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const loadSocial = useCallback(() => {
    fetch("/api/social", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((s) => s && setSocial(s)).catch(() => {});
  }, []);
  // The window for signing in is closed by hand, so look again whenever the user comes back.
  useEffect(() => {
    loadSocial();
    const timer = setInterval(() => { if (!document.hidden) loadSocial(); }, LOGIN_POLL_MS);
    return () => clearInterval(timer);
  }, [loadSocial]);

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify(done, "action");
    } catch {
      notify(`Kopyalanamadı. Elle yazın: ${text}`, "action");
    }
  }

  async function chromeAction(action: { action: string; on?: boolean }, done: string) {
    setWorking("daily");
    try {
      const response = await fetch("/api/social", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(action) });
      const body = await response.json();
      notify(response.ok ? done : body.error ?? "Olmadı.", "action");
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    } finally {
      setWorking(null);
      loadSocial();
    }
  }

  async function openSite(account: SocialAccount) {
    setWorking(account.id);
    try {
      const response = await fetch("/api/social", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: account.id }) });
      const body = await response.json();
      notify(response.ok ? social?.daily ? `${account.label} Chrome'da açıldı.` : `${account.label} ayrı bir Chrome penceresinde açıldı. Girişi yapın, bitince o pencereyi kapatın.` : body.error ?? "Açılamadı.", "action");
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    } finally {
      setWorking(null);
      loadSocial();
    }
  }

  useEffect(() => {
    load();
    fetch("/api/chat", { cache: "no-store" })
      .then((r) => r.json())
      .then((s) => { setSessions(s.sessions ?? []); setToday(s.today ?? null); })
      .catch(() => {});
    fetch("/api/office", { cache: "no-store" }).then((r) => r.json()).then((o) => { setOffice(o); setPhone(o.phone ?? ""); }).catch(() => {});
  }, [load]);

  // After "Giriş yap", re-check for a while so the card turns green by itself.
  useEffect(() => {
    const timer = setInterval(() => {
      if (Date.now() < watchUntil.current) load();
    }, LOGIN_POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function act(account: { id: string; label: string }, action: "login" | "logout" | "install") {
    setWorking(account.id);
    try {
      const response = await fetch("/api/accounts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: account.id, action }),
      });
      const body = await response.json();
      if (!response.ok || body.ok === false) {
        notify(body.error ?? `${account.label} için işlem yapılamadı.`, "action");
      } else if (action === "install") {
        watchUntil.current = Date.now() + LOGIN_WATCH_MS;
        notify(`${account.label} için bir kurulum penceresi açıldı. Bitince bu sayfa kendini yeniler.`, "action");
      } else if (action === "login") {
        watchUntil.current = Date.now() + LOGIN_WATCH_MS;
        notify(`${account.label} için bir giriş penceresi açıldı. Tarayıcıda girişi tamamlayın; bu sayfa kendini yeniler.`, "action");
      } else {
        notify(`${account.label} hesabından çıkış yapıldı.`);
        await load();
      }
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    } finally {
      setWorking(null);
    }
  }

  async function savePhone() {
    try {
      const response = await fetch("/api/office", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone }) });
      const body = await response.json();
      notify(response.ok ? (body.phone ? "Numaranız kaydedildi." : "Numara kaldırıldı.") : body.error ?? "Kaydedilemedi.", "action");
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    }
  }

  async function supportFile(action: "create" | "show") {
    if (action === "create") setMaking(true);
    try {
      const response = await fetch("/api/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action === "show" ? { action, name: support?.name } : { action }),
      });
      const body = await response.json();
      if (!response.ok) notify(body.error ?? "Dosya hazırlanamadı.", "action");
      else if (action === "create") setSupport(body);
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    } finally {
      setMaking(false);
    }
  }

  return (
    <div className="shell">
      <Sidebar sessions={sessions} currentId={null} today={today} page="settings" open={menuOpen} onClose={() => setMenuOpen(false)} />

      <div className="main">
        <header className="topbar">
          <button className="icon-button menu-button" onClick={() => setMenuOpen(true)} aria-label="Menü">
            <IconMenu />
          </button>
          <div className="title-block">
            <h1>Ayarlar</h1>
            <p className="muted">Yapay zeka ve sosyal medya hesapları, uygulama bilgileri</p>
          </div>
          <button className="ghost" onClick={load} disabled={loading}>
            <IconRefresh /> {loading ? "Kontrol ediliyor…" : "Yenile"}
          </button>
        </header>

        <main className="settings">
          <section>
            <h2 className="section-title">Görünüm</h2>
            <p className="muted section-lead">Açık, koyu ya da bilgisayarın ayarına göre.</p>
            <ThemeSwitch />
          </section>

          {office && (
            <section>
              <h2 className="section-title">Ofis klasörü</h2>
              <p className="muted section-lead">
                Yapay zekalar bu klasörü yalnızca okur; hiçbir dosyayı silemez ya da değiştiremez. Taşıma, siz listeyi görüp onaylayınca yapılır. Hazırladıkları
                dosyaları uygulama, ilgili ilanın ya da müşterinin <strong>yapay-zeka</strong> klasörüne tarih ve saatle kaydeder.
              </p>
              <dl className="facts wide-facts">
                <div><dt>Konum</dt><dd className="path">{office.root}</dd></div>
                <div>
                  <dt>Durum</dt>
                  <dd className={office.exists ? "" : "danger-text"}>
                    {office.exists ? `Bulundu · ${office.listings.length} aktif ilan · ${office.customers.length} müşteri` : "Bulunamadı. Lütfen Canberk'e haber verin."}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          <section>
            <h2 className="section-title">Telefonunuz</h2>
            <p className="muted section-lead">Paylaşım ve ilan metinlerinin sonuna yazılır. Belgelerden gelen başka numaralar metinden çıkarılır.</p>
            <form className="phone-form" onSubmit={(e) => { e.preventDefault(); void savePhone(); }}>
              <input className="share-input" type="tel" value={phone} maxLength={25} placeholder="0532 111 22 33" aria-label="Telefonunuz" onChange={(e) => setPhone(e.target.value)} />
              <button className="primary">Kaydet</button>
            </form>
          </section>

          <section>
            <h2 className="section-title">Yapay zeka hesapları</h2>
            <p className="muted section-lead">
              Her yapay zeka kendi hesabıyla çalışır. Hangisinin kullanılacağını sohbet ekranında sağ üstten seçersiniz. Giriş yaparken bir pencere ve tarayıcı açılır;
              şifrenizi uygulama görmez ve saklamaz.
            </p>
            {!accounts && <p className="muted">Hesaplar kontrol ediliyor…</p>}
            <div className="cards">
              {accounts?.map((a) => {
                const s = statusOf(a);
                return (
                  <article key={a.id} className={`card tone-${s.tone}`}>
                    <header className="card-head">
                      <span className={`ai-mark ai-${a.id}`} aria-hidden>{markFor(a.id, a.label)}</span>
                      <div>
                        <h3>{a.label}</h3>
                        <p className="muted small">{a.cli}</p>
                      </div>
                      {a.inUse && <span className="badge">Kullanımda</span>}
                    </header>

                    <p className={`state state-${s.tone}`}><span className="dot" aria-hidden /> {s.text}</p>

                    <dl className="facts">
                      <div><dt>Hesap</dt><dd>{a.account ?? "–"}</dd></div>
                      <div><dt>Giriş yöntemi</dt><dd>{a.method ?? "–"}</dd></div>
                      {a.plan && <div><dt>Plan</dt><dd>{a.plan === "free" ? "Ücretsiz" : a.plan}</dd></div>}
                      {a.model && <div><dt>Seçili model</dt><dd className="path">{a.model}</dd></div>}
                      <div><dt>Sürüm</dt><dd>{a.version ?? "–"}</dd></div>
                      {a.detail && <div><dt>Not</dt><dd>{a.detail}</dd></div>}
                    </dl>

                    {a.quota && (
                      <div className="quota">
                        <div className="quota-row">
                          <span>Haftalık hak</span>
                          <strong>%{Math.round(a.quota.remaining * 100)} kaldı</strong>
                        </div>
                        <div className="bar"><span style={{ width: `${Math.round(a.quota.remaining * 100)}%` }} /></div>
                        {a.quota.resetsAt && <p className="muted small">Yenilenme: {dateTime(a.quota.resetsAt)}</p>}
                      </div>
                    )}

                    {!a.installed && (
                      <div className="card-actions">
                        <button className="primary" disabled={working === a.id} onClick={() => act(a, "install")}>Bilgisayara kur</button>
                      </div>
                    )}
                    {a.installed && (
                      <div className="card-actions">
                        <button className="primary" disabled={working === a.id} onClick={() => act(a, "login")}>
                          {a.signedIn ? "Hesap değiştir" : "Giriş yap"}
                        </button>
                        {a.signedIn && (
                          <button className="ghost danger-text" disabled={working === a.id} onClick={() => setConfirm(a)}>
                            Çıkış yap
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <section>
            <h2 className="section-title">Sosyal medya hesapları</h2>
            <p className="muted section-lead">
              {social?.daily
                ? "Paylaşımlar her zamanki Chrome'unuzda, orada giriş yaptığınız hesaplarla hazırlanır. "
                : "Paylaşımlar buradaki hesaplarla hazırlanır. Giriş, uygulamaya ait ayrı bir Chrome penceresinde yapılır; her zamanki Chrome'unuzdaki girişler burada geçmez. "}
              Şifrenizi uygulama görmez ve saklamaz. Paylaş tuşuna her zaman siz basarsınız.
            </p>
            {social && !social.chrome && (
              <div className="card-actions">
                <p className="share-warning">Paylaşımlar için Google Chrome gerekiyor, bu bilgisayarda yok.</p>
                <button className="primary" disabled={working === "chrome"} onClick={() => act({ id: "chrome", label: "Google Chrome" }, "install")}>Chrome&apos;u kur</button>
              </div>
            )}
            {social?.open && <p className="share-warning">Paylaşım penceresi açık. İşiniz bitince o Chrome penceresini kapatın; durum burada görünür.</p>}
            {social?.chrome && (
              <article className={`card tone-${social.daily ? "ok" : "off"} daily-chrome`}>
                <header className="card-head"><div><h3>Günlük Chrome</h3></div></header>
                {social.daily ? (
                  <>
                    <p className="state state-ok"><span className="dot" aria-hidden /> Bağlı</p>
                    <div className="card-actions">
                      <button className="ghost" disabled={working === "daily"} onClick={() => chromeAction({ action: "daily", on: true }, "Bağlantı çalışıyor.")}>Bağlantıyı dene</button>
                      <button className="ghost" disabled={working === "daily"} onClick={() => chromeAction({ action: "daily", on: false }, "Paylaşımlar yine ayrı Chrome penceresinde hazırlanacak.")}>Ayrı pencereye dön</button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="muted small">Paylaşımlar, her gün kullandığınız ve zaten giriş yaptığınız Chrome&apos;da hazırlansın. Bir kez kurulur: Chrome&apos;da kırmızı çerçeveyle gösterilen üç yere tıklarsınız.</p>
                    <ChromeGuide onReady={loadSocial} />
                    <details>
                      <summary>Elle kurmak isterseniz</summary>
                    <ol className="share-steps">
                      <li>Her gün kullandığınız Chrome&apos;u açın. <button className="link" onClick={() => copy("chrome://extensions", "Adres kopyalandı. Chrome'un adres çubuğuna yapıştırın.")}>Adresi kopyala</button>, adres çubuğuna yapıştırıp Enter&apos;a basın (<strong>chrome://extensions</strong>).</li>
                      <li>Sağ üstteki <strong>Geliştirici modu</strong>&apos;nu açın.</li>
                      <li><button className="link" onClick={() => copy(social.extensionDir, "Klasör yolu kopyalandı. Açılan pencerede Klasör kutusuna yapıştırın.")}>Klasör yolunu kopyala</button>, Chrome&apos;da <strong>Paketlenmemiş öğe yükle</strong>&apos;ye basın, yolu <strong>Klasör</strong> kutusuna yapıştırıp <strong>Klasör Seç</strong>&apos;e basın.</li>
                      <li>Aynı Chrome&apos;da Instagram, Facebook gibi hesaplarınıza giriş yapmış olun.</li>
                      <li>Buraya dönüp <strong>Bağlan</strong>&apos;a basın.</li>
                    </ol>
                    <div className="card-actions">
                      <button className="ghost" disabled={working === "daily"} onClick={() => chromeAction({ action: "daily", on: true }, "Bağlandı. Paylaşımlar artık günlük Chrome'unuzda hazırlanacak.")}>{working === "daily" ? "Bağlanıyor" : "Bağlan"}</button>
                      <button className="ghost" onClick={() => chromeAction({ action: "extension" }, "Klasör açıldı.")}>Klasörü göster</button>
                    </div>
                    </details>
                  </>
                )}
              </article>
            )}
            <div className="cards">
              {social?.accounts.map((a) => {
                const tone = a.signedIn === null ? "off" : a.signedIn ? "ok" : "bad";
                return (
                  <article key={a.id} className={`card tone-${tone}`}>
                    <header className="card-head"><div><h3>{a.label}</h3></div></header>
                    <p className={`state state-${tone}`}><span className="dot" aria-hidden /> {a.signedIn ? "Giriş yapılmış" : a.signedIn === false ? "Giriş gerekli" : social.daily ? "Chrome'unuzdaki girişle çalışır" : social.open ? "Pencere kapanınca görünür" : "Açınca görünür"}</p>
                    <p className="muted small">{a.use}</p>
                    <div className="card-actions">
                      <button className={a.signedIn ? "ghost" : "primary"} disabled={working === a.id} onClick={() => openSite(a)}>{a.signedIn ? "Aç ya da hesap değiştir" : a.signedIn === null ? "Aç" : "Giriş yap"}</button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {app && (
            <section>
              <h2 className="section-title">Uygulama</h2>
              <dl className="facts wide-facts">
                <div><dt>Yapay zekalar</dt><dd>{app.order.join(", ")}</dd></div>
                <div><dt>Veri klasörü</dt><dd className="path">{app.dataDir}</dd></div>
                {app.version && <div><dt>Sürüm</dt><dd>{app.version}{app.commit ? ` (${app.commit})` : ""}</dd></div>}
              </dl>
            </section>
          )}

          <section>
            <h2 className="section-title">Bir sorun mu var?</h2>
            <p className="muted section-lead">
              Bu düğme, sorunu anlamak için gereken teknik bilgileri tek bir dosyada toplar ve masaüstüne kaydeder. Dosyayı
              uygulama göndermez; WhatsApp ya da e-postayla siz Canberk&apos;e gönderirsiniz. İçinde mesajlarınız, müşteri
              belgeleri ve şifreler yoktur.
            </p>
            <div className="card-actions">
              <button className="primary" disabled={making} onClick={() => supportFile("create")}>
                {making ? "Hazırlanıyor…" : "Canberk'e gönderilecek dosyayı hazırla"}
              </button>
              {support && <button className="ghost" onClick={() => supportFile("show")}>Klasörde göster</button>}
            </div>
            {support && (
              <p className="support-done">
                Hazır: <strong>{support.name}</strong> masaüstüne kaydedildi. Bu dosyayı Canberk&apos;e gönderin.
              </p>
            )}
          </section>
        </main>
      </div>

      {confirm && (
        <div className="dialog-scrim" role="dialog" aria-modal aria-labelledby="confirm-title">
          <div className="dialog">
            <h2 id="confirm-title">{confirm.label} hesabından çıkılsın mı?</h2>
            <p>Çıkış yaparsanız {confirm.label} tekrar giriş yapılana kadar kullanılamaz.</p>
            <div className="dialog-actions">
              <button className="ghost" onClick={() => setConfirm(null)}>Vazgeç</button>
              <button className="danger" onClick={() => { const a = confirm; setConfirm(null); act(a, "logout"); }}>
                Çıkış yap
              </button>
            </div>
          </div>
        </div>
      )}

      <Toasts toasts={toasts} close={close} />
    </div>
  );
}
