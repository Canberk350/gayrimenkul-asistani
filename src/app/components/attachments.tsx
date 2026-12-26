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

const MOVE_STATUS: Record<FileMove["status"], string> = { proposed: "", done: "Taşındı", undone: "Geri alındı", failed: "Taşınamadı" };

/** The move list of an answer: nothing moves until "Taşı" is pressed, and "Geri al" puts it back. */
export function MoveList({ moves, disabled, onRun }: { moves: FileMove[]; disabled: boolean; onRun: (action: "apply" | "undo") => void }) {
  if (moves.length === 0) return null;
  const waiting = moves.filter((m) => m.status !== "done").length;
  const done = moves.length - waiting;
  const fresh = moves.every((m) => m.status === "proposed");
  return (
    <div className="saved">
      <p className="saved-title"><IconFolder /> {fresh ? `Taşınacak ${moves.length} öğe. Kontrol edip Taşı'ya basın.` : `Taşıma listesi: ${done} / ${moves.length} taşındı`}</p>
      <ul className="moves">
        {moves.map((m) => (
          <li key={m.id}>
            <strong>{m.from_path.split("/").at(-1)}</strong>
            {MOVE_STATUS[m.status] && <span className={`move-status ${m.status}`}>{MOVE_STATUS[m.status]}</span>}
            <span className="move-path">{m.from_path.split("/").join(" › ")}</span>
            <span className="move-path">→ {m.to_path.split("/").join(" › ")}</span>
          </li>
        ))}
      </ul>
      <div className="move-actions">
        {waiting > 0 && <button className="primary" disabled={disabled} onClick={() => onRun("apply")}>{fresh ? "Taşı" : "Kalanları taşı"}</button>}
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
