"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconCheck, IconChevron, IconRefresh, IconSettings } from "./icons";
import { PROVIDER_LABEL, effortLabel, markFor, type ProviderCatalog, type ProviderInfo, type Selection } from "./types";

interface Props {
  selection: Selection | null;
  /** The AI answering now (in automatic mode, the first with allowance left). */
  active: string | null;
  providers: ProviderInfo[];
  catalog: ProviderCatalog[] | null;
  busy: boolean;
  elapsed: number;
  onChoose: (s: Selection) => Promise<void>;
  onRefresh: () => Promise<void>;
}

/** Top-right button: the AI in use. Opens a menu with every installed AI, model and effort. */
export function ModelPicker({ selection, active, providers, catalog, busy, elapsed, onChoose, onRefresh }: Props) {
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

  const manual = selection?.mode === "manual" ? selection : null;
  const auto = selection?.mode === "auto";
  const provider = catalog?.find((p) => p.id === manual?.provider);
  const model = provider?.models.find((m) => m.id === manual?.model);
  const activeName = active ? catalog?.find((p) => p.id === active)?.label ?? PROVIDER_LABEL[active] ?? active : null;
  const providerName = auto ? "Otomatik" : provider?.label ?? (manual ? PROVIDER_LABEL[manual.provider] ?? manual.provider : "Yapay zeka");
  const idleText = auto
    ? activeName ? `şu an ${activeName}` : "hakları doldu"
    : manual && active && active !== manual.provider
      ? `hakkı doldu · şu an ${activeName}`
      : `${model?.label ?? manual?.model ?? ""} · ${effortLabel(manual?.effort)}`;
  const infoOf = (id: string) => providers.find((p) => p.id === id);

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
          {busy ? `${activeName ?? ""} cevap hazırlıyor · ${elapsed} sn`.trim() : idleText}
        </span>
        <IconChevron />
      </button>

      {open && (
        <div className="picker-menu" role="dialog" aria-label="Model seçimi">
          <div className="picker-head">
            <strong>Model seçin</strong>
            <span className="muted small">Seçim bir sonraki mesajdan itibaren geçerli olur. Elle seçilen modelin hakkı dolarsa da sıradakiyle devam edilir.</span>
          </div>
          <div className="picker-list">
            <section className="picker-group">
              <div className={`picker-model${auto ? " active" : ""}`}>
                <button className="pm-main" disabled={saving} onClick={() => choose({ mode: "auto" })}>
                  <span className="pm-text">
                    <span className="pm-label">Otomatik (önerilen)</span>
                    <span className="pm-desc">
                      Kısa işlerde hızlı model, dosya ve uzun işlerde güçlü model kullanılır. Bir yapay zekanın hakkı dolarsa sıradakiyle devam edilir.
                    </span>
                  </span>
                  {auto && <IconCheck />}
                </button>
              </div>
            </section>
            {!catalog && <p className="muted picker-loading">Modeller okunuyor…</p>}
            {catalog?.map((p) => (
              <section key={p.id} className="picker-group">
                <header>
                  <span className={`ai-dot ai-${p.id}`} aria-hidden>{markFor(p.id, p.label)}</span>
                  <span className="pg-name">{p.label}</span>
                  <span className="muted small">{p.cli}</span>
                  {!p.installed && <span className="badge off">kurulu değil</span>}
                  {p.installed && infoOf(p.id)?.note && <span className="badge off" title={infoOf(p.id)?.note ?? ""}>{infoOf(p.id)?.note}</span>}
                </header>
                {p.models.map((m) => {
                  const on = manual?.provider === p.id && manual.model === m.id ? manual : null;
                  const keepEffort = manual && m.efforts.includes(manual.effort) ? manual.effort : m.defaultEffort;
                  return (
                    <div key={m.id} className={`picker-model${on ? " active" : ""}`}>
                      <button
                        className="pm-main"
                        disabled={!p.installed || saving}
                        onClick={() => choose({ mode: "manual", provider: p.id, model: m.id, effort: on ? on.effort : keepEffort })}
                      >
                        <span className="pm-text">
                          <span className="pm-label">{m.label}</span>
                          <span className="pm-id">{m.id}</span>
                          {m.description && <span className="pm-desc">{m.description}</span>}
                        </span>
                        {on && <IconCheck />}
                      </button>
                      {on && (
                        <div className="efforts" role="radiogroup" aria-label="Düşünme seviyesi">
                          <span className="efforts-title">Düşünme</span>
                          {m.efforts.map((e) => (
                            <button
                              key={e}
                              role="radio"
                              aria-checked={on.effort === e}
                              className={on.effort === e ? "on" : ""}
                              disabled={saving}
                              onClick={() => choose({ mode: "manual", provider: p.id, model: m.id, effort: e })}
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
