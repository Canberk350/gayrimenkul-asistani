"use client";

import { IconFile, IconFolder, IconX } from "./icons";
import type { AttachmentInfo, FileMove, WrittenFile } from "./types";

export function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

/** Files waiting to be sent, or sent with a question. */
export function AttachmentChips({ files, onRemove }: { files: AttachmentInfo[]; onRemove?: (id: string) => void }) {
  if (files.length === 0) return null;
  return (
    <div className="attachments">
      {files.map((f) => (
        <span key={f.id} className="attachment" title={f.name}>
          <IconFile />
          <span className="att-name">{f.name}</span>
          <span className="att-size">{size(f.size)}</span>
          {onRemove && (
            <button className="att-remove" onClick={() => onRemove(f.id)} aria-label={`${f.name} dosyasını çıkar`}>
              <IconX />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}

const DONE: Record<FileMove["operation"], string> = { move: "Taşındı", copy: "Kopyalandı", recycle: "Geri Dönüşüm Kutusu'nda", change: "Değiştirildi" };
const WHAT: Record<FileMove["operation"], string> = { move: "Taşınacak", copy: "Kopyalanacak", recycle: "Silinecek", change: "İçi değişecek" };

function statusText(m: FileMove, mixed: boolean): string {
  if (m.status === "done") return DONE[m.operation];
  if (m.status === "undone") return "Geri alındı";
  if (m.status === "failed") return "Yapılamadı";
  return mixed ? WHAT[m.operation] : "";
}

/** The file list of an answer: nothing happens until the button is pressed, and "Geri al" puts it back. */
export function MoveList({ moves, disabled, onRun }: { moves: FileMove[]; disabled: boolean; onRun: (action: "apply" | "undo") => void }) {
  if (moves.length === 0) return null;
  const waiting = moves.filter((m) => m.status !== "done").length;
  const done = moves.length - waiting;
  const fresh = moves.every((m) => m.status === "proposed");
  const kinds = new Set(moves.map((m) => m.operation));
  const only = kinds.size === 1 ? moves[0].operation : null;
  const button = only === "move" ? "Taşı" : only === "copy" ? "Kopyala" : only === "recycle" ? "Sil" : only === "change" ? "Değiştir" : "Hepsini yap";
  const title = only ? `${WHAT[only]} ${moves.length} ${only === "change" ? "dosya" : "öğe"}` : `Yapılacak ${moves.length} dosya işlemi`;
  return (
    <div className="saved">
      <p className="saved-title"><IconFolder /> {fresh ? `${title}. Kontrol edip ${button}'${{ Taşı: "ya", Kopyala: "ya", Sil: "e", Değiştir: "e", "Hepsini yap": "a" }[button]} basın.` : `Dosya listesi: ${done} / ${moves.length} yapıldı`}</p>
      <ul className="moves">
        {moves.map((m) => {
          const status = statusText(m, kinds.size > 1);
          return (
            <li key={m.id}>
              <strong>{m.from_path.split("/").at(-1)}</strong>
              {status && <span className={`move-status ${m.status}`}>{status}</span>}
              <span className="move-path">{m.from_path.split("/").join(" › ")}{m.note ? ` (${m.note})` : ""}</span>
              {m.to_path && <span className="move-path">→ {m.to_path.split("/").join(" › ")}</span>}
              {m.operation === "change" && (
                <details className="change-text">
                  <summary>Eski ve yeni hâlini göster</summary>
                  <p>Eski</p><pre>{m.before_text}</pre>
                  <p>Yeni</p><pre>{m.after_text}</pre>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {kinds.has("copy") && <p className="muted small">Kopyalananların aslı yerinde kalır.</p>}
      {kinds.has("recycle") && waiting > 0 && <p className="muted small">Silinenler Geri Dönüşüm Kutusu&apos;na gider; <strong>Geri al</strong> ile dönebilir.</p>}
      <div className="move-actions">
        {waiting > 0 && <button className="primary" disabled={disabled} onClick={() => onRun("apply")}>{fresh ? button : "Kalanları yap"}</button>}
        {done > 0 && <button className="ghost" disabled={disabled} onClick={() => onRun("undo")}>Geri al</button>}
      </div>
    </div>
  );
}

/** Files the app saved from an answer, each with "Klasörde göster". */
export function SavedFiles({ files, root, onOpen }: { files: WrittenFile[]; root?: string; onOpen: (f: WrittenFile) => void }) {
  if (files.length === 0) return null;
  const folder = files[0].path.replace(/[\\/][^\\/]+$/, "");
  const short = folder.split(/[\\/]/).slice(-3).join(" › ");
  return (
    <div className="saved">
      <p className="saved-title"><IconFolder /> Kaydedildi: <span title={folder}>{short}</span></p>
      {root && files.filter((f) => /\.mp4$/i.test(f.name) && f.path.startsWith(root)).map((f) => (
        <video key={f.path} className="share-preview made-video" controls preload="metadata"
          src={`/api/share/video?path=${encodeURIComponent(f.path.slice(root.length + 1).replaceAll("\\", "/"))}`} />
      ))}
      {files.map((f) => (
        <div key={f.path} className="saved-file">
          <IconFile />
          <span className="att-name">{f.name}</span>
          <span className="att-size">{size(f.bytes)}</span>
          <button className="chip" onClick={() => onOpen(f)}>Klasörde göster</button>
        </div>
      ))}
    </div>
  );
}
