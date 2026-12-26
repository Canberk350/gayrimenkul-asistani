"use client";

import { useEffect, useState } from "react";
import type { ListingDetails, OfficeInfo } from "./types";

export interface ListingForm {
  name: string;
  owner: string;
  details: Record<keyof ListingDetails, string>;
}

interface Props {
  label: OfficeInfo["labels"][string];
  details: ListingDetails;
  onClose: () => void;
  onSave: (form: ListingForm) => void;
}

const show = (n: number | null) => (n === null ? "" : n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }));

/** "İlan bilgileri": the name in the list, and the numbers videos and reports use. No file changes. */
export function ListingName({ label, details: d, onClose, onSave }: Props) {
  const [name, setName] = useState(label.title ?? "");
  const [owner, setOwner] = useState(label.owner ?? "");
  const [details, setDetails] = useState<ListingForm["details"]>({
    deal_type: d.deal_type ?? "", location: d.location ?? "", price: show(d.price), rooms: d.rooms ?? "", gross_m2: show(d.gross_m2), net_m2: show(d.net_m2), url: d.url ?? "",
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const field = (key: keyof ListingDetails, text: string, placeholder: string, wide = false) => (
    <label className={wide ? "wide" : ""}>{text}
      <input className="share-input" value={details[key]} maxLength={500} placeholder={placeholder} onChange={(e) => setDetails({ ...details, [key]: e.target.value })} />
    </label>
  );

  return (
    <div className="dialog-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="dialog listing-form" role="dialog" aria-modal="true" aria-label="İlan bilgileri" onSubmit={(e) => { e.preventDefault(); onSave({ name, owner, details }); }}>
        <h2>İlan bilgileri</h2>
        <label className="wide">İlanın adı
          <input className="share-input" autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Örnek: Urla Taş Ev" />
        </label>
        <label>Sahibi
          <input className="share-input" value={owner} maxLength={80} onChange={(e) => setOwner(e.target.value)} placeholder="Örnek: Reyhan Çelik" />
        </label>
        <label>Durumu
          <select className="share-input" value={details.deal_type} onChange={(e) => setDetails({ ...details, deal_type: e.target.value })}>
            <option value="">Seçilmedi</option>
            <option value="sale">Satılık</option>
            <option value="rent">Kiralık</option>
          </select>
        </label>
        {field("location", "Konum", "Örnek: İzmir, Urla")}
        {field("price", "Fiyat (TL)", "Örnek: 5.250.000")}
        {field("gross_m2", "Brüt metrekare", "Örnek: 140")}
        {field("net_m2", "Net metrekare", "Örnek: 120")}
        {field("rooms", "Oda sayısı", "Örnek: 3+1")}
        {field("url", "Yayındaki ilanın bağlantısı", "Örnek: https://www.sahibinden.com/ilan/…", true)}
        <p className="muted small wide">Boş bırakabilirsiniz. Videolardaki ve raporlardaki rakamlar buradan gelir; klasördeki dosyalar değişmez.</p>
        <div className="dialog-actions wide">
          <button type="button" className="ghost" onClick={onClose}>Vazgeç</button>
          <button className="primary">Kaydet</button>
        </div>
      </form>
    </div>
  );
}
