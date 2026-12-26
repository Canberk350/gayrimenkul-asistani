"use client";

import { useEffect, useState } from "react";
import { folderName, officePath, type OfficeInfo } from "./types";
import { FRAME_COUNT, grabFrames, videoLength } from "./video-frames";

export interface VideoRequest {
  template: string;
  formats: string[];
  title: string;
  music: string | null;
  scenes: { file: string; start: number }[];
}

interface Choices {
  templates: { id: string; label: string }[];
  formats: { id: string; label: string }[];
  music: string[];
  maxScenes: number;
}

interface Props {
  office: OfficeInfo;
  listing: string;
  onClose: () => void;
  onStart: (request: VideoRequest) => Promise<void>;
  onDetails: () => void;
}

const source = (path: string) => `/api/share/video?path=${encodeURIComponent(path)}`;
const read = (url: string) => fetch(url, { cache: "no-store" }).then((r) => r.json());

/** Photos and moments of clips, in the order they are pressed. The app makes the video; no AI is involved. */
export function VideoDialog({ office, listing, onClose, onStart, onDetails }: Props) {
  const [choices, setChoices] = useState<Choices | null>(null);
  const [pictures, setPictures] = useState<string[] | null>(null);
  const [clips, setClips] = useState<string[]>([]);
  const [frames, setFrames] = useState<Record<string, { url: string; start: number }[] | "loading" | "failed">>({});
  const [scenes, setScenes] = useState<{ file: string; start: number }[]>([]);
  const [template, setTemplate] = useState("slayt");
  const [formats, setFormats] = useState<string[]>(["reels"]);
  const [title, setTitle] = useState(office.labels[listing]?.title ?? "");
  const [music, setMusic] = useState("");
  const [starting, setStarting] = useState(false);
  const details = office.details[listing];

  useEffect(() => {
    let gone = false;
    const folder = `${officePath(listing, office)}/`;
    read("/api/video").then((c) => !gone && setChoices(c)).catch(() => {});
    read(`/api/share/video?pictures=${encodeURIComponent(listing)}`)
      .then((b) => !gone && setPictures((b.pictures ?? []).map((p: { path: string }) => p.path))).catch(() => !gone && setPictures([]));
    read("/api/share/video").then((b) => !gone && setClips((b.videos ?? []).map((v: { path: string }) => v.path)
      // Finished videos carry writing already.
      .filter((p: string) => p.startsWith(folder) && !p.includes("/yapay-zeka/")))).catch(() => {});
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => { gone = true; window.removeEventListener("keydown", onKey); };
  }, [listing, office, onClose]);

  const max = choices?.maxScenes ?? 20;
  const at = (file: string, start: number) => scenes.findIndex((s) => s.file === file && s.start === start);
  function toggle(file: string, start = 0) {
    const i = at(file, start);
    setScenes((list) => (i >= 0 ? list.filter((_, n) => n !== i) : list.length < max ? [...list, { file, start }] : list));
  }

  async function openClip(file: string) {
    setFrames((f) => ({ ...f, [file]: "loading" }));
    try {
      const [blobs, length] = [await grabFrames(source(file), 240), await videoLength(source(file))];
      setFrames((f) => ({ ...f, [file]: blobs.map((b, i) => ({ url: URL.createObjectURL(b), start: Math.round(((i + 0.2) * length * 10) / FRAME_COUNT) / 10 })) }));
    } catch {
      setFrames((f) => ({ ...f, [file]: "failed" }));
    }
  }

  const tile = (key: string, url: string, file: string, start: number, name: string) => {
    const n = at(file, start) + 1;
    return (
      <button key={key} type="button" className={n ? "chosen" : ""} aria-pressed={n > 0} onClick={() => toggle(file, start)}>
        <img src={url} alt={name} loading="lazy" />
        {n > 0 && <span className="scene-number">{n}</span>}
      </button>
    );
  };

  return (
    <div className="dialog-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog share-dialog video-dialog" role="dialog" aria-modal="true" aria-label="Video yap">
        <h2>Video yap</h2>
        <p className="muted small">{folderName(listing, office, Infinity)}. Görmek istediğiniz sırayla basın; özgün dosyalar değişmez.</p>
        <fieldset className="one">
          <legend>Fotoğraflar ({scenes.length} / {max} sahne seçildi)</legend>
          {pictures === null ? <p className="muted">Okunuyor…</p> : pictures.length === 0 ? <p className="muted">Bu ilanın klasöründe fotoğraf yok.</p> : (
            <>
              <div className="share-frames scenes">{pictures.map((p) => tile(p, source(p), p, 0, p.split("/").at(-1)!))}</div>
              <div><button type="button" className="chip" onClick={() => setScenes(scenes.length ? [] : pictures.slice(0, 10).map((file) => ({ file, start: 0 })))}>{scenes.length ? "Seçimi temizle" : "İlk 10 fotoğrafı seç"}</button></div>
            </>
          )}
        </fieldset>
        {clips.length > 0 && (
          <fieldset className="one">
            <legend>Videolardan sahne</legend>
            {clips.map((c) => {
              const f = frames[c];
              return (
                <div key={c} className="clip">
                  <span className="att-name">{c.split("/").at(-1)}</span>
                  {f === undefined && <button type="button" className="chip" onClick={() => openClip(c)}>Sahneleri göster</button>}
                  {f === "loading" && <p className="muted">Kareler alınıyor…</p>}
                  {f === "failed" && <button type="button" className="chip" onClick={() => toggle(c)}>{at(c, 0) >= 0 ? "Çıkar" : "Kareler alınamadı; başından ekle"}</button>}
                  {Array.isArray(f) && <div className="share-frames scenes">{f.map((x, i) => tile(x.url, x.url, c, x.start, `${i + 1}. sahne`))}</div>}
                </div>
              );
            })}
          </fieldset>
        )}
        <fieldset>
          <legend>Şablon</legend>
          {choices?.templates.map((t) => (
            <label key={t.id} className="share-target"><input type="radio" name="template" checked={template === t.id} onChange={() => setTemplate(t.id)} />{t.label}</label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Nerede kullanılacak?</legend>
          {choices?.formats.map((f) => (
            <label key={f.id} className="share-target">
              <input type="checkbox" checked={formats.includes(f.id)} onChange={(e) => setFormats((l) => (e.target.checked ? [...l, f.id] : l.filter((x) => x !== f.id)))} />{f.label}
            </label>
          ))}
        </fieldset>
        <label>Videodaki başlık
          <input className="share-input" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="Örnek: Urla'da bahçeli taş ev" />
        </label>
        {choices && choices.music.length > 0 && (
          <label>Müzik
            <select value={music} onChange={(e) => setMusic(e.target.value)}>
              <option value="">Müzik yok</option>
              {choices.music.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
        )}
        <p className="muted small">
          {details?.price ? "Fiyat, metrekare ve konum İlan bilgileri'nden yazılır." : "Bu ilanın fiyatı girilmemiş; videoda fiyat yazmaz."}{" "}
          <button type="button" className="chip" onClick={onDetails}>İlan bilgileri</button>
        </p>
        <div className="dialog-actions">
          <button className="ghost" onClick={onClose}>Vazgeç</button>
          <button className="primary" disabled={scenes.length === 0 || formats.length === 0 || starting}
            onClick={async () => { setStarting(true); await onStart({ template, formats, title, music: music || null, scenes }); setStarting(false); }}>
            Videoyu hazırla
          </button>
        </div>
      </div>
    </div>
  );
}
