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

const isVideo = (name: string) => /\.(mp4|m4v|mov|webm)$/i.test(name);
const isPicture = (name: string) => /\.(jpe?g|png|webp)$/i.test(name);

/** What happens after the button, one line each; the last ones are the user's. */
function planOf(share: ShareCard, auto: boolean, text: string, cover: boolean): { app: string[]; user: string } {
  const files = share.files.length === 0 ? [] : share.files.length > 1 ? [`${share.files.length} dosya eklenir`] : [isVideo(share.files[0].name) ? "Video eklenir" : isPicture(share.files[0].name) ? "Fotoğraf eklenir" : "Dosya eklenir"];
  if (share.platform === "whatsapp") {
    return { app: [share.kind === "durum" ? "WhatsApp'ta Durum açılır" : "WhatsApp'ta sohbet açılır", ...files, ...(text && share.kind !== "durum" ? ["Metin yazılır"] : [])], user: share.kind !== "durum" && !share.phone ? "Kişiyi seçer, kontrol edip göndermeye basarsınız" : "Kontrol edip göndermeye basarsınız" };
  }
  if (!auto) return { app: [`${share.label} açılır`, ...(text ? ["Metin kopyalanır"] : [])], user: "Kalan adımları karttaki sırayla siz yaparsınız" };
  return { app: [`Chrome'da ${share.label} açılır`, ...files, ...(cover ? ["Seçili kare kapak yapılır"] : []), ...(text ? ["Metin yazılır"] : []), "Chrome öne gelir"], user: "Kontrol edip Paylaş'a basarsınız" };
}

/** Everything on one screen: the files, the text, what will happen. The button starts it; nothing here ever sends. */
export function ShareCardView({ share, publish, disabled, onStart, onOpen, onCopy, onShow, onSettle }: Props) {
  const [title, setTitle] = useState(share.title);
  const [text, setText] = useState(share.text);
  const [tags, setTags] = useState(share.tags);
  const [frames, setFrames] = useState<{ blob: Blob; url: string }[] | "failed" | null>(null);
  const [frame, setFrame] = useState<number | null>(share.cover_frame);
  const [changing, setChanging] = useState(false);
  const [covers, setCovers] = useState(share.cover_frame !== null);
  const [editing, setEditing] = useState(share.approved_at === null);

  const whatsapp = share.platform === "whatsapp";
  const video = share.files.length === 1 && isVideo(share.files[0].name);
  const hasCover = video && share.kind !== "hikaye" && share.kind !== "shorts" && (share.platform === "instagram" || share.platform === "youtube");
  // WhatsApp on the computer needs no sign-in, so it goes first there; elsewhere an AI does what has no fixed steps.
  const byAi = share.ai && !share.fills && !whatsapp;
  const auto = share.fills || byAi;
  useEffect(() => {
    if (!editing || !hasCover || !covers || frames !== null) return;
    let gone = false;
    grabFrames(`/api/share/video?share=${share.id}`)
      .then((blobs) => !gone && setFrames(blobs.map((blob) => ({ blob, url: URL.createObjectURL(blob) }))))
      .catch(() => !gone && setFrames("failed"));
    return () => { gone = true; };
  }, [editing, hasCover, covers, frames, share.id]);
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
  const byHand = share.fields.length > 0 && (mine ? mine.state === "stopped" : !auto);
  const plan = planOf(share, auto, all, chosen !== null);
  const link = share.needs_link && !/https?:\/\//.test(text) && (
    <p className="share-warning">Metinde ilanın bağlantısı yok. Haberlere göre Ticaret Bakanlığı, emlakçıların sosyal medyada yalnızca EİDS ile doğrulanmış ilanın bağlantısını paylaşmasını istiyor. Bağlantıyı <strong>İlan bilgileri</strong>'ne yazın ya da metne ekleyin.</p>
  );

  async function start(ai = byAi) {
    onStart({ title, text, tags, ai, cover: hasCover && chosen ? await asDataUrl(chosen.blob) : null });
    setEditing(false);
  }

  return (
    <div className="saved">
      <p className="saved-title">
        <strong className="share-platform">{share.label}</strong>
        {[share.kind, to && `Kime: ${to}${share.person && share.phone ? ` (+${share.phone})` : ""}`].filter(Boolean).join(" · ")}
      </p>
      {editing && outcome !== "published" && share.files.some((f) => isVideo(f.name) || isPicture(f.name)) && (
        <div className={`share-media${share.files.length > 1 ? " many" : ""}`}>
          {share.files.map((f, i) => isVideo(f.name)
            ? <video key={f.name} controls preload="metadata" src={`/api/share/video?share=${share.id}&file=${i}`} />
            : isPicture(f.name) && <img key={f.name} src={`/api/share/video?share=${share.id}&file=${i}`} alt={f.name} />)}
        </div>
      )}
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
          {changing ? (
            <>
              {!whatsapp && <input className="share-input" value={title} maxLength={100} placeholder="Başlık" onChange={(e) => setTitle(e.target.value)} aria-label="Başlık" />}
              <textarea className="share-input" value={text} rows={8} onChange={(e) => setText(e.target.value)} aria-label="Metin" />
              {!whatsapp && <textarea className="share-input" value={tags} rows={2} placeholder="Etiketler" onChange={(e) => setTags(e.target.value)} aria-label="Etiketler" />}
            </>
          ) : all && <div className="share-text">{all}</div>}
          {hasCover && covers && (
            <>
              <p className="share-step">Kapak fotoğrafı</p>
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
          <div className="move-actions">
            {!(whatsapp && share.kind === "durum" && !share.text) && <button className="ghost" onClick={() => setChanging(!changing)}>{changing ? "Yazı tamam" : "Yazıyı değiştir"}</button>}
            {hasCover && !covers && <button className="ghost" onClick={() => setCovers(true)}>Kapak seç</button>}
          </div>
          <ol className="share-plan" aria-label="Ne olacak">
            {plan.app.map((line) => <li key={line}>{line}</li>)}
            <li className="you"><strong>Siz:</strong> {plan.user}</li>
          </ol>
          {link}
          {share.opened_at && !share.publication && <p className="share-warning">Bu paylaşımı {dateTime(share.opened_at)} tarihinde açtınız. İki kez paylaşmamaya dikkat edin.</p>}
          {question}
          <div className="move-actions">
            <button className="primary" disabled={disabled || running || (hasCover && covers && frames === null)} onClick={() => start()}>Paylaşıma ilerle</button>
            {whatsapp && share.ai && <button className="ghost" disabled={disabled || running} onClick={() => start(true)}>WhatsApp Web&apos;de yapay zeka hazırlasın</button>}
          </div>
        </>
      ) : (
        <>
          {fullText(share) && !byHand && <div className="share-text">{fullText(share)}</div>}
          {mine && mine.steps.length > 0 && (
            <ol className="share-plan" aria-label="Yapılanlar">
              {mine.steps.map((line, i) => <li key={i} className={mine.state === "ready" || i < mine.steps.length - 1 ? "done" : mine.state === "stopped" ? "failed" : "now"}>{line}</li>)}
            </ol>
          )}
          {mine && <p className={mine.state === "stopped" ? "share-warning" : "share-status"} role="status">{mine.text}{mine.state === "running" ? "…" : ""}</p>}
          {!mine && share.opened_at && !share.publication && <p className="share-warning">Bu paylaşımı {dateTime(share.opened_at)} tarihinde açtınız. İki kez paylaşmamaya dikkat edin.</p>}
          {(mine ? mine.state === "stopped" : !auto) && <ol className="share-steps">{share.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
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
            {auto && mine?.state === "stopped" && <button className="primary" disabled={disabled} onClick={onOpen}>{share.label} aç, kendim yapayım</button>}
            {auto && mine?.state === "stopped" && <button className="ghost" disabled={disabled} onClick={() => start()}>Yeniden dene</button>}
            {!auto && <button className={share.opened_at ? "ghost" : "primary"} disabled={disabled} onClick={onOpen}>{share.opened_at ? "Yeniden aç" : `${share.label} aç`}</button>}
            {fullText(share) && <button className="ghost" onClick={() => onCopy(fullText(share))}><IconCopy /> {byHand ? "Metnin tamamını kopyala" : "Metni kopyala"}</button>}
            {share.files.length > 0 && <button className="ghost" onClick={() => onShow("show")}><IconFolder /> Dosyayı göster</button>}
            {share.has_cover && <button className="ghost" onClick={() => onShow("cover")}><IconFolder /> Kapağı göster</button>}
            <button className="ghost" disabled={mine?.state === "running"} onClick={() => setEditing(true)}>Değiştir ya da yeniden başlat</button>
          </div>
        </>
      )}
    </div>
  );
}
