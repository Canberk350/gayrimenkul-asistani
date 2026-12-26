"use client";

import { useEffect, useState } from "react";
import { size } from "./attachments";
import { folderName, officePath, type OfficeInfo } from "./types";
import { contactSheet, grabFrames } from "./video-frames";

const TARGETS = [
  { id: "instagram", label: "Instagram Reels", picture: "Instagram gönderi" },
  { id: "instagram-hikaye", label: "Instagram hikaye", picture: "Instagram hikaye" },
  { id: "whatsapp", label: "WhatsApp Durum", picture: "WhatsApp Durum" },
  { id: "facebook", label: "Facebook gönderi", picture: "Facebook gönderi" },
  { id: "facebook-reels", label: "Facebook Reels", picture: null },
  { id: "facebook-hikaye", label: "Facebook hikaye", picture: "Facebook hikaye" },
  { id: "linkedin", label: "LinkedIn", picture: "LinkedIn" },
  { id: "youtube", label: "YouTube video", picture: null },
  { id: "youtube-shorts", label: "YouTube Shorts", picture: null },
  { id: "sahibinden", label: "sahibinden.com", picture: "sahibinden.com" },
  { id: "myremax", label: "MyRemax", picture: "MyRemax" },
];
/** Photos in one post; config/publish.json has the same number. */
const MAX_PICTURES = 10;
const isPicture = (p: string) => /\.(jpe?g|png|webp)$/i.test(p);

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

/** Listing + the user's own video or picture + platforms. The AI then writes the texts; nothing opens yet. */
export function ShareDialog({ office, folders, current, onClose, onStart }: Props) {
  const [customer, setCustomer] = useState(current ?? "");
  const [videos, setVideos] = useState<{ path: string; bytes: number }[] | null>(null);
  const [pictures, setPictures] = useState<{ path: string; bytes: number }[]>([]);
  const [video, setVideo] = useState("");
  const [more, setMore] = useState<string[]>([]);
  const [targets, setTargets] = useState<string[]>(["instagram"]);
  const [note, setNote] = useState("");
  const [preparing, setPreparing] = useState(false);

  useEffect(() => {
    fetch("/api/share/video", { cache: "no-store" }).then((r) => r.json()).then((b) => setVideos(b.videos ?? [])).catch(() => setVideos([]));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let gone = false;
    setPictures([]);
    if (customer) {
      fetch(`/api/share/video?pictures=${encodeURIComponent(customer)}`, { cache: "no-store" })
        .then((r) => r.json()).then((b) => !gone && setPictures(b.pictures ?? [])).catch(() => {});
    }
    return () => { gone = true; };
  }, [customer]);

  useEffect(() => setMore([]), [video]);

  const picture = isPicture(video);
  const shown = TARGETS.flatMap((t) => (picture ? (t.picture ? [{ id: t.id, label: t.picture }] : []) : [{ id: t.id, label: t.label }]));
  const chosen = shown.filter((t) => targets.includes(t.id));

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
    const sheet = picture ? null : await grabFrames(`/api/share/video?path=${encodeURIComponent(video)}`, 360).then(contactSheet).catch(() => null);
    const names = chosen.map((t) => t.label).join(", ");
    const what = more.length ? `${more.length + 1} fotoğrafı` : picture ? "fotoğrafı" : "videoyu";
    const status = chosen.some((t) => t.id === "whatsapp");
    const others = chosen.some((t) => t.id !== "whatsapp");
    onStart({
      customer: customer || null, sheet,
      message: [
        `${customer ? `"${folderName(customer, office, Infinity)}" için bu ${what}` : `Bu ${what}`} paylaşmak istiyorum: ${names}.`,
        more.length ? `Dosyalar, bu sırayla ve her kartta hepsi:\n${[video, ...more].map((p, i) => `${i + 1}. ${p}`).join("\n")}` : `Dosya: ${video}`,
        `Olduğu gibi paylaşacağım. Her platform için ayrı paylaşım kartı hazırla${others ? ": başlık, metin ve etiketler" : ""}.`,
        chosen.some((t) => t.id === "sahibinden" || t.id === "myremax") ? "sahibinden.com ve MyRemax kartında uzun, bilgilendirici ilan metni olsun; etiket yazma." : "",
        status ? "WhatsApp Durum kartında (tür: durum) yalnızca dosya olsun, metin yazma." : "",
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
        <label>Video ya da fotoğraf
          <select aria-label="Video ya da fotoğraf" value={video} onChange={(e) => setVideo(e.target.value)} disabled={!videos?.length && !pictures.length}>
            <option value="">{videos === null ? "Videolar okunuyor…" : videos.length || pictures.length ? "Seçin" : "Ofis klasöründe video yok"}</option>
            {own.length > 0 && <optgroup label="Bu ilanın videoları">{own.map(option)}</optgroup>}
            {pictures.length > 0 && <optgroup label="Bu ilanın fotoğrafları ve ilan kartları">{pictures.map(option)}</optgroup>}
            {others.length > 0 && <optgroup label={customer ? "Diğer klasörler" : "Bütün videolar"}>{others.map(option)}</optgroup>}
          </select>
        </label>
        {picture && <img className="share-preview" src={`/api/share/video?path=${encodeURIComponent(video)}`} alt="Seçilen fotoğraf" />}
        {picture && pictures.length > 1 && (
          <div>
            <p className="muted small">Başka fotoğraf eklemek için üstüne basın; tek gönderide yana kaydırılır ({more.length + 1}/{MAX_PICTURES}).</p>
            <div className="share-frames more">
              {pictures.filter((p) => p.path !== video).map((p) => {
                const at = more.indexOf(p.path);
                return (
                  <button key={p.path} type="button" className={at >= 0 ? "chosen" : ""} aria-pressed={at >= 0} disabled={at < 0 && more.length + 1 >= MAX_PICTURES}
                    onClick={() => setMore(at >= 0 ? more.filter((x) => x !== p.path) : [...more, p.path])}>
                    <img loading="lazy" src={`/api/share/video?path=${encodeURIComponent(p.path)}`} alt={p.path.split("/").at(-1)} />
                    {at >= 0 && <span className="order">{at + 2}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {video && !picture && <video key={video} className="share-preview" controls preload="metadata" src={`/api/share/video?path=${encodeURIComponent(video)}`} />}
        <fieldset>
          <legend>Nerede paylaşılacak?</legend>
          {shown.map((t) => (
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
          <button className="primary" disabled={!video || chosen.length === 0 || preparing} onClick={start}>{preparing ? "Hazırlanıyor…" : "Paylaşımı hazırla"}</button>
        </div>
      </div>
    </div>
  );
}
