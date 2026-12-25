"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconCheck, IconChevron, IconRefresh, IconSettings } from "./icons";
import { PROVIDER_LABEL, effortLabel, markFor, type ProviderCatalog, type Selection } from "./types";

interface Props {
  selection: Selection | null;
  catalog: ProviderCatalog[] | null;
  busy: boolean;
  elapsed: number;
  onChoose: (s: Selection) => Promise<void>;
  onRefresh: () => Promise<void>;
}

/** Top-right button: the AI in use. Opens a menu with every installed AI, model and effort. */
export function ModelPicker({ selection, catalog, busy, elapsed, onChoose, onRefresh }: Props) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const provider = catalog?.find((p) => p.id === selection?.provider);
  const model = provider?.models.find((m) => m.id === selection?.model);
  const providerName = provider?.label ?? (selection ? PROVIDER_LABEL[selection.provider] ?? selection.provider : "Yapay zeka");

  async function choose(next: Selection) {
    if (saving) return;
    setSaving(true);
    try {
      await onChoose(next);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="picker" ref={root}>
      <button
        className={`status-pill${busy ? " busy" : ""}${open ? " open" : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Yapay zekayı, modeli ve düşünme seviyesini seçin"
      >
        <span className="dot" aria-hidden />
        <span className="status-name">{providerName}</span>
        <span className="status-text">
          {busy ? `cevap hazırlanıyor · ${elapsed} sn` : `${model?.label ?? selection?.model ?? ""} · ${effortLabel(selection?.effort)}`}
        </span>
        <IconChevron />
      </button>

      {open && (
        <div className="picker-menu" role="dialog" aria-label="Model seçimi">
          <div className="picker-head">
            <strong>Model seçin</strong>
            <span className="muted small">Seçim bir sonraki mesajdan itibaren geçerli olur.</span>
          </div>
          {!catalog && <p className="muted picker-loading">Modeller okunuyor…</p>}
          <div className="picker-list">
            {catalog?.map((p) => (
              <section key={p.id} className="picker-group">
                <header>
                  <span className={`ai-dot ai-${p.id}`} aria-hidden>{markFor(p.id, p.label)}</span>
                  <span className="pg-name">{p.label}</span>
                  <span className="muted small">{p.cli}</span>
                  {!p.installed && <span className="badge off">kurulu değil</span>}
                </header>
                {p.models.map((m) => {
                  const active = selection?.provider === p.id && selection.model === m.id;
                  const keepEffort = selection && m.efforts.includes(selection.effort) ? selection.effort : m.defaultEffort;
                  return (
                    <div key={m.id} className={`picker-model${active ? " active" : ""}`}>
                      <button
                        className="pm-main"
                        disabled={!p.installed || saving}
                        onClick={() => choose({ provider: p.id, model: m.id, effort: active ? selection.effort : keepEffort })}
                      >
                        <span className="pm-text">
                          <span className="pm-label">{m.label}</span>
                          <span className="pm-id">{m.id}</span>
                          {m.description && <span className="pm-desc">{m.description}</span>}
                        </span>
                        {active && <IconCheck />}
                      </button>
                      {active && (
                        <div className="efforts" role="radiogroup" aria-label="Düşünme seviyesi">
                          <span className="efforts-title">Düşünme</span>
                          {m.efforts.map((e) => (
                            <button
                              key={e}
                              role="radio"
                              aria-checked={selection.effort === e}
                              className={selection.effort === e ? "on" : ""}
                              disabled={saving}
                              onClick={() => choose({ provider: p.id, model: m.id, effort: e })}
                              title={e}
                            >
                              {effortLabel(e)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
          <footer className="picker-foot">
            <button
              className="chip"
              disabled={refreshing}
              onClick={async () => { setRefreshing(true); try { await onRefresh(); } finally { setRefreshing(false); } }}
            >
              <IconRefresh /> {refreshing ? "Okunuyor…" : "Listeyi yenile"}
            </button>
            <Link className="chip button" href="/ayarlar"><IconSettings /> Hesaplar</Link>
          </footer>
        </div>
      )}
    </div>
  );
}
