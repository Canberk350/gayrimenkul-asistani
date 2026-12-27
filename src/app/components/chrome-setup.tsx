"use client";

import { useEffect, useState } from "react";

interface Guide { state: "running" | "ready" | "stopped"; text: string }
const LATER = "emlak-chrome-sonra";

/** The button that starts the guide in Chrome, and how far it is. */
export function ChromeGuide({ onReady }: { onReady?: () => void }) {
  const [guide, setGuide] = useState<Guide | null>(null);
  const running = guide?.state === "running";

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(async () => {
      const body = await fetch("/api/social", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
      if (!body?.guide) return;
      setGuide(body.guide);
      if (body.guide.state === "ready") onReady?.();
    }, 1000);
    return () => clearInterval(timer);
  }, [running, onReady]);

  async function start() {
    setGuide({ state: "running", text: "Chrome açılıyor" });
    const response = await fetch("/api/social", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "guide" }) }).catch(() => null);
    if (!response?.ok) setGuide({ state: "stopped", text: (await response?.json().catch(() => null))?.error ?? "Uygulamaya ulaşılamadı." });
  }

  return (
    <>
      {guide && <p role="status" className={guide.state === "stopped" ? "share-warning" : "muted"}>{guide.text}</p>}
      {guide?.state !== "ready" && (
        <button className="primary" disabled={running} onClick={start}>{running ? "Chrome'da devam edin" : guide ? "Yeniden başlat" : "Kurulumu başlat"}</button>
      )}
    </>
  );
}

/** Offered when the app is opened and the extension is missing. "Sonra" lasts until the next opening. */
export function ChromeSetup() {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(LATER)) return;
    } catch {
      // Storage may be switched off; then it is asked again.
    }
    fetch("/api/social", { cache: "no-store" }).then((r) => r.json()).then((b) => setOpen(b.offer === true)).catch(() => {});
  }, []);

  if (!open) return null;
  function close() {
    try {
      sessionStorage.setItem(LATER, "1");
    } catch {
      // As above.
    }
    setOpen(false);
  }
  return (
    <div className="dialog-scrim">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="chrome-setup-title">
        <h2 id="chrome-setup-title">Chrome&apos;u bir kez hazırlayalım</h2>
        <p>Paylaşımların her gün kullandığınız Chrome&apos;da hazırlanması için küçük bir eklenti gerekiyor. Yaklaşık bir dakika sürer.</p>
        <p>Chrome açılacak. <strong>Kırmızı çerçeveyle gösterilen üç yere</strong> sırayla tıklayın. Klasör aramanız gerekmez.</p>
        <ChromeGuide onReady={() => setReady(true)} />
        <div className="dialog-actions">
          <button className={ready ? "primary" : "ghost"} onClick={close}>{ready ? "Tamam" : "Sonra"}</button>
        </div>
      </div>
    </div>
  );
}
