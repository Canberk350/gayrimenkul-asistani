"use client";

import { useEffect, useState } from "react";
import { size } from "./attachments";
import { dateTime } from "./format";
import { IconCopy, IconFile, IconFolder } from "./icons";
import { fullText, type PublishStatus, type ShareCard } from "./types";
import { asDataUrl, grabFrames } from "./video-frames";

export interface ApprovedShare {
  title: string;
  text: string;
  tags: string;
  /** JPEG as a data URL, or null when the user picks the cover on the platform. */
  cover: string | null;
  /** An AI prepares it in the browser instead of the usual way. */
  ai?: boolean;
}

interface Props {
  share: ShareCard;
  publish: PublishStatus | null;
  disabled: boolean;
  onStart: (approved: ApprovedShare) => void;
  onOpen: () => void;
  onCopy: (text: string) => void;
  onShow: (what: "show" | "cover") => void;
  onSettle: (answer: "published" | "abandoned" | "unknown") => void;
}

type Step = "title" | "text" | "tags" | "cover" | "check";
const HEADING: Record<Step, string> = {
  title: "Başlık", text: "Metin", tags: "Etiketler", cover: "Kapak fotoğrafı", check: "Son kontrol",
};

/** The user approves one thing at a time; only the last button starts anything, and it never sends. */
export function ShareCardView({ share, publish, disabled, onStart, onOpen, onCopy, onShow, onSettle }: Props) {
  const [title, setTitle] = useState(share.title);
  const [text, setText] = useState(share.text);
  const [tags, setTags] = useState(share.tags);
  const [frames, setFrames] = useState<{ blob: Blob; url: string }[] | "failed" | null>(null);
  const [frame, setFrame] = useState<number | null>(share.cover_frame);
  const [index, setIndex] = useState(0);
  const [editing, setEditing] = useState(share.approved_at === null);

  const whatsapp = share.platform === "whatsapp";
  const video = share.files.length === 1 && /\.(mp4|m4v|mov|webm)$/i.test(share.files[0].name);
  const hasCover = video && share.kind !== "hikaye" && share.kind !== "shorts" && (share.platform === "instagram" || share.platform === "youtube");
  const status = whatsapp && share.kind === "durum";
  const steps: Step[] = status && !share.text ? ["check"] : whatsapp ? ["text", "check"] : ["title", "text", "tags", ...(hasCover ? ["cover" as const] : []), "check"];
  const step = steps[Math.min(index, steps.length - 1)];

  useEffect(() => {
    if (!editing || step !== "cover" || frames !== null) return;
    let gone = false;
    grabFrames(`/api/share/video?share=${share.id}`)
      .then((blobs) => !gone && setFrames(blobs.map((blob) => ({ blob, url: URL.createObjectURL(blob) }))))
      .catch(() => !gone && setFrames("failed"));
    return () => { gone = true; };
  }, [editing, step, frames, share.id]);
  useEffect(() => () => { if (Array.isArray(frames)) frames.forEach((f) => URL.revokeObjectURL(f.url)); }, [frames]);

  const chosen = Array.isArray(frames) && frame !== null ? frames[frame - 1] : null;
  const to = share.person ?? (share.phone ? `+${share.phone}` : null);
  const mine = publish?.shareId === share.id ? publish : null;
  const running = publish?.state === "running";
  const all = fullText({ title, text, tags });
  const outcome = share.publication?.status;
  const asks = (outcome === "awaiting_user" || outcome === "unknown") && mine?.state !== "running";
  const question = asks && (
    <div className="share-asks" role="group" aria-label="Paylaştınız mı?">
      <strong>{outcome === "unknown" ? `Emin değilsiniz. ${share.label} hesabınıza bakıp seçin:` : `${share.label} üzerinde paylaştınız mı?`}</strong>
      <div className="move-actions">
        <button className="primary" disabled={disabled} onClick={() => onSettle("published")}>Evet, paylaştım</button>
        <button className="ghost" disabled={disabled} onClick={() => onSettle("abandoned")}>Hayır, paylaşmadım</button>
        {outcome !== "unknown" && <button className="ghost" disabled={disabled} onClick={() => onSettle("unknown")}>Emin değilim</button>}
      </div>
    </div>
  );
  const byHand = share.fields.length > 0 && (mine ? mine.state === "stopped" : !share.fills);
  const link = share.needs_link && !/https?:\/\//.test(text) && (
    <p className="share-warning">Metinde ilanın bağlantısı yok. Haberlere göre Ticaret Bakanlığı, emlakçıların sosyal medyada yalnızca EİDS ile doğrulanmış ilanın bağlantısını paylaşmasını istiyor. Bağlantıyı <strong>İlan bilgileri</strong>'ne yazın ya da metne ekleyin.</p>
  );

  async function start(ai = false) {
    onStart({ title, text, tags, ai, cover: hasCover && chosen ? await asDataUrl(chosen.blob) : null });
    setEditing(false);
  }

  return (
    <div className="saved">
      <p className="saved-title">
        <strong className="share-platform">{share.label}</strong>
        {[share.kind, to && `Kime: ${to}${share.person && share.phone ? ` (+${share.phone})` : ""}`].filter(Boolean).join(" · ")}
      </p>
      {share.files.map((f) => (
        <div key={f.name} className="saved-file">
          <IconFile />
          <span className="att-name">{f.name}</span>
          <span className="att-size">{size(f.bytes)}</span>
        </div>
      ))}

      {outcome === "published" ? (
        <>
          {fullText(share) && <div className="share-text">{fullText(share)}</div>}
          <p className="share-status" role="status">Paylaşıldı ({new Date(`${share.publication!.day}T12:00:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long" })}). Aynısı ikinci kez paylaşılamaz.</p>
        </>
      ) : editing ? (
        <>
          <p className="share-step">{Math.min(index, steps.length - 1) + 1}/{steps.length} · {HEADING[step]}</p>
          {step === "title" && <input className="share-input" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} aria-label={HEADING.title} />}
          {step === "text" && <textarea className="share-input" value={text} rows={8} onChange={(e) => setText(e.target.value)} aria-label={HEADING.text} />}
          {step === "tags" && <textarea className="share-input" value={tags} rows={3} onChange={(e) => setTags(e.target.value)} aria-label={HEADING.tags} />}
          {step === "cover" && (
            <>
              {frames === null && <p className="muted">Videodan kareler alınıyor…</p>}
              {frames === "failed" && <p className="muted">Bu videodan kare alınamadı. Kapağı paylaşım sayfasında siz seçebilirsiniz.</p>}
              {Array.isArray(frames) && (
                <div className="share-frames">
                  {frames.map((f, i) => (
                    <button key={f.url} className={frame === i + 1 ? "chosen" : ""} aria-pressed={frame === i + 1} onClick={() => setFrame(frame === i + 1 ? null : i + 1)}>
                      <img src={f.url} alt={`${i + 1}. kare`} />
                    </button>
                  ))}
                </div>
              )}
              <p className="muted small">{chosen ? "Seçili kare kapak olacak. Vazgeçmek için tekrar basın." : "Seçmezseniz kapağı paylaşım sayfasında siz seçersiniz."}</p>
            </>
          )}
          {step === "check" && (
            <>
              {all && <div className="share-text">{all}</div>}
              {status && (video
                ? <video className="share-cover" controls preload="metadata" src={`/api/share/video?share=${share.id}`} />
                : <img className="share-cover" src={`/api/share/video?share=${share.id}`} alt="Durumda paylaşılacak fotoğraf" />)}
              {chosen && <img className="share-cover" src={chosen.url} alt="Seçilen kapak" />}
              {link}
              {share.opened_at && !share.publication && <p className="share-warning">Bu paylaşımı {dateTime(share.opened_at)} tarihinde açtınız. İki kez paylaşmamaya dikkat edin.</p>}
            </>
          )}
          {question}
          <div className="move-actions">
            {index > 0 && <button className="ghost" onClick={() => setIndex(index - 1)}>Geri</button>}
            {step === "check"
              ? <button className="primary" disabled={disabled || running} onClick={() => start()}>Onayla ve başlat</button>
              : <button className="primary" disabled={step === "cover" && frames === null} onClick={() => setIndex(index + 1)}>Tamam, devam</button>}
            {step === "check" && share.ai && !share.fills && <button className="ghost" disabled={disabled || running} onClick={() => start(true)}>Onayla, yapay zeka tarayıcıda hazırlasın</button>}
          </div>
          {step === "check" && (
            <p className="muted small">{share.fields.length > 0 && !share.fills ? `${share.label} açılır. Bilgileri tek tek kopyalarsınız.` : share.fills ? "Chrome açılır ve form doldurulur. Son tuşa siz basarsınız." : status ? "WhatsApp açılır ve dosya Durum'a eklenir. Göndermeye siz basarsınız." : whatsapp && share.files.length > 0 ? "WhatsApp açılır; metin ve dosya eklenir. Gönder'e siz basarsınız." : `${share.label} açılır. Son tuşa siz basarsınız.`}</p>
          )}
        </>
      ) : (
        <>
          {fullText(share) && !byHand && <div className="share-text">{fullText(share)}</div>}
          {mine && <p className={mine.state === "stopped" ? "share-warning" : "share-status"} role="status">{mine.text}{mine.state === "running" ? "…" : ""}</p>}
          {!mine && share.opened_at && !share.publication && <p className="share-warning">Bu paylaşımı {dateTime(share.opened_at)} tarihinde açtınız. İki kez paylaşmamaya dikkat edin.</p>}
          {(mine ? mine.state === "stopped" : !share.fills) && <ol className="share-steps">{share.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
          {byHand && (
            <div className="share-fields">
              {share.fields.map(([label, value]) => (
                <div key={label}><span className="muted">{label}</span><span className="value">{value}</span><button className="chip" aria-label={`${label}: kopyala`} onClick={() => onCopy(value)}><IconCopy /> Kopyala</button></div>
              ))}
            </div>
          )}
          {outcome === "abandoned" && <p className="muted">Paylaşılmadı olarak işaretlendi.</p>}
          {question}
          <div className="move-actions">
            {share.fills && mine?.state === "stopped" && <button className="primary" disabled={disabled} onClick={onOpen}>{share.label} aç, kendim yapayım</button>}
            {share.ai && mine?.state === "stopped" && <button className="ghost" disabled={disabled} onClick={() => start(true)}>Yapay zeka tarayıcıda denesin</button>}
            {!share.fills && <button className={share.opened_at ? "ghost" : "primary"} disabled={disabled} onClick={onOpen}>{share.opened_at ? "Yeniden aç" : `${share.label} aç`}</button>}
            {fullText(share) && <button className="ghost" onClick={() => onCopy(fullText(share))}><IconCopy /> {byHand ? "Metnin tamamını kopyala" : "Metni kopyala"}</button>}
            {share.files.length > 0 && <button className="ghost" onClick={() => onShow("show")}><IconFolder /> Dosyayı göster</button>}
            {share.has_cover && <button className="ghost" onClick={() => onShow("cover")}><IconFolder /> Kapağı göster</button>}
            <button className="ghost" disabled={mine?.state === "running"} onClick={() => { setIndex(0); setEditing(true); }}>Değiştir ya da yeniden başlat</button>
          </div>
        </>
      )}
    </div>
  );
}
