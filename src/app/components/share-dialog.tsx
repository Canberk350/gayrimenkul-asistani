"use client";

import { useEffect, useState } from "react";
import { size } from "./attachments";
import { folderName, officePath, type OfficeInfo } from "./types";
import { contactSheet, grabFrames } from "./video-frames";

const TARGETS = [
  { id: "instagram-reels", label: "Instagram Reels" },
  { id: "instagram-hikaye", label: "Instagram hikaye" },
  { id: "facebook", label: "Facebook" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "youtube", label: "YouTube" },
  { id: "whatsapp", label: "WhatsApp" },
];

export interface ShareRequest {
  customer: string | null;
  message: string;
  sheet: File | null;
}

interface Props {
  office: OfficeInfo;
  folders: string[];
  current: string | null;
  onClose: () => void;
  onStart: (request: ShareRequest) => void;
}

/** Listing + the user's own video + platforms. The AI then writes the texts; nothing opens yet. */
export function ShareDialog({ office, folders, current, onClose, onStart }: Props) {
  const [customer, setCustomer] = useState(current ?? "");
  const [videos, setVideos] = useState<{ path: string; bytes: number }[] | null>(null);
  const [video, setVideo] = useState("");
  const [targets, setTargets] = useState<string[]>(["instagram-reels"]);
  const [note, setNote] = useState("");
  const [preparing, setPreparing] = useState(false);

  useEffect(() => {
    fetch("/api/share/video", { cache: "no-store" }).then((r) => r.json()).then((b) => setVideos(b.videos ?? [])).catch(() => setVideos([]));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const under = (folder: string, p: string) => p.startsWith(`${officePath(folder, office)}/`);
  const inside = (p: string) => customer !== "" && under(customer, p);
  const own = videos?.filter((v) => inside(v.path)) ?? [];
  const others = videos?.filter((v) => !inside(v.path)) ?? [];
  const option = (v: { path: string; bytes: number }) => {
    const parts = v.path.split("/");
    const folder = [...office.listings, ...office.customers].find((f) => under(f, v.path));
    const where = inside(v.path) ? "" : ` – ${folder ? folderName(folder, office) : parts[0]}`;
    return <option key={v.path} value={v.path}>{parts.at(-1)}{where} ({size(v.bytes)})</option>;
  };

  async function start() {
    setPreparing(true);
    // If the frames cannot be made, everything else still works and the user picks the cover.
    const sheet = await grabFrames(`/api/share/video?path=${encodeURIComponent(video)}`, 360).then(contactSheet).catch(() => null);
    const names = TARGETS.filter((t) => targets.includes(t.id)).map((t) => t.label).join(", ");
    onStart({
      customer: customer || null, sheet,
      message: [
        `${customer ? `"${folderName(customer, office, Infinity)}" için bu videoyu` : "Bu videoyu"} paylaşmak istiyorum: ${names}.`,
        `Video: ${video}`,
        "Videoyu olduğu gibi paylaşacağım. Her platform için ayrı paylaşım kartı hazırla: başlık, metin ve etiketler.",
        sheet ? "Ekte videonun 1'den 8'e numaralı kareleri var; kapağa en uygun olanın numarasını yaz." : "",
        note.trim() && `Notum: ${note.trim()}`,
      ].filter(Boolean).join("\n"),
    });
  }

  return (
    <div className="dialog-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog share-dialog" role="dialog" aria-modal="true" aria-label="Paylaşım hazırla">
        <h2>Paylaşım hazırla</h2>
        <label>İlan
          <select aria-label="İlan" value={customer} onChange={(e) => { setCustomer(e.target.value); setVideo(""); }}>
            <option value="">Seçilmedi</option>
            {folders.map((f) => <option key={f} value={f}>{folderName(f, office)}</option>)}
          </select>
        </label>
        <label>Video
          <select aria-label="Video" value={video} onChange={(e) => setVideo(e.target.value)} disabled={!videos?.length}>
            <option value="">{videos === null ? "Videolar okunuyor…" : videos.length ? "Video seçin" : "Ofis klasöründe video yok"}</option>
            {own.length > 0 && <optgroup label="Bu ilanın videoları">{own.map(option)}</optgroup>}
            {others.length > 0 && <optgroup label={customer ? "Diğer klasörler" : "Bütün videolar"}>{others.map(option)}</optgroup>}
          </select>
        </label>
        {video && <video key={video} className="share-preview" controls preload="metadata" src={`/api/share/video?path=${encodeURIComponent(video)}`} />}
        <fieldset>
          <legend>Nerede paylaşılacak?</legend>
          {TARGETS.map((t) => (
            <label key={t.id} className="share-target">
              <input
                type="checkbox"
                checked={targets.includes(t.id)}
                onChange={(e) => setTargets((list) => (e.target.checked ? [...list, t.id] : list.filter((x) => x !== t.id)))}
              />
              {t.label}
            </label>
          ))}
        </fieldset>
        <label>Eklemek istediğiniz (isteğe bağlı)
          <textarea className="share-input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Örnek: fiyatı yazma" />
        </label>
        <p className="muted small">Asistan ad, metin ve etiketleri yazar. Siz onaylamadan hiçbir sayfa açılmaz.</p>
        <div className="dialog-actions">
          <button className="ghost" onClick={onClose}>Vazgeç</button>
          <button className="primary" disabled={!video || targets.length === 0 || preparing} onClick={start}>{preparing ? "Hazırlanıyor…" : "Metinleri hazırla"}</button>
        </div>
      </div>
    </div>
  );
}
