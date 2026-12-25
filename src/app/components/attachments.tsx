"use client";

import { IconFile, IconFolder, IconX } from "./icons";
import type { AttachmentInfo, WrittenFile } from "./types";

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

/** Files the app saved from an answer, each with "Klasörde göster". */
export function SavedFiles({ files, onOpen }: { files: WrittenFile[]; onOpen: (f: WrittenFile) => void }) {
  if (files.length === 0) return null;
  const folder = files[0].path.replace(/[\\/][^\\/]+$/, "");
  const short = folder.split(/[\\/]/).slice(-3).join(" › ");
  return (
    <div className="saved">
      <p className="saved-title"><IconFolder /> Kaydedildi: <span title={folder}>{short}</span></p>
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
