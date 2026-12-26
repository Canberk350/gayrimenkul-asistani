"use client";

import { useEffect, useState } from "react";
import type { OfficeInfo } from "./types";

interface Props {
  label: OfficeInfo["labels"][string];
  onClose: () => void;
  onSave: (name: string, owner: string) => void;
}

/** The listing's name as shown in the list at the top. Only the app remembers it; no file changes. */
export function ListingName({ label, onClose, onSave }: Props) {
  const [name, setName] = useState(label.title ?? "");
  const [owner, setOwner] = useState(label.owner ?? "");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="dialog-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="dialog" role="dialog" aria-modal="true" aria-label="İlanın adı" onSubmit={(e) => { e.preventDefault(); onSave(name, owner); }}>
        <h2>İlanın adı</h2>
        <input className="share-input" autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Örnek: Urla Taş Ev" aria-label="İlanın adı" />
        <input className="share-input" value={owner} maxLength={80} onChange={(e) => setOwner(e.target.value)} placeholder="Sahibi, örnek: Reyhan Çelik" aria-label="Sahibi" />
        <p className="muted small">Yalnızca bu listede görünür; klasörün adı değişmez.</p>
        <div className="dialog-actions">
          <button type="button" className="ghost" onClick={onClose}>Vazgeç</button>
          <button className="primary">Kaydet</button>
        </div>
      </form>
    </div>
  );
}
