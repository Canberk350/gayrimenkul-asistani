"use client";

import { useCallback, useEffect, useState } from "react";
import type { Report } from "../../lib/reports";
import { IconMenu } from "../components/icons";
import { Sidebar, type SessionSummary } from "../components/sidebar";

interface Answer {
  report: Report;
  range: { from: string; to: string };
  today: string;
  listings: { id: number; title: string; active: boolean }[];
}

const back = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

export default function ReportPage() {
  const [query, setQuery] = useState<{ listing: string; from: string; to: string } | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setQuery({ listing: new URLSearchParams(window.location.search).get("ilan") ?? "", from: "", to: "" });
    fetch("/api/chat", { cache: "no-store" }).then((r) => r.json()).then((s) => setSessions(s.sessions ?? [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!query) return;
    let gone = false;
    fetch(`/api/report?${new URLSearchParams(query)}`, { cache: "no-store" })
      .then(async (r) => {
        const body = await r.json();
        if (gone) return;
        setError(r.ok ? null : body.error ?? "Rapor hazırlanamadı.");
        if (r.ok) setAnswer(body);
      })
      .catch(() => !gone && setError("Uygulamaya ulaşılamadı."));
    return () => { gone = true; };
  }, [query]);

  const download = useCallback(async () => {
    if (!query) return;
    setMaking(true);
    try {
      const r = await fetch(`/api/report?${new URLSearchParams({ ...query, format: "pdf" })}`);
      if (!r.ok) throw new Error((await r.json()).error);
      const url = URL.createObjectURL(await r.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = decodeURIComponent(/filename\*=UTF-8''(.+)$/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "rapor.pdf");
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setError(null);
    } catch (e) {
      setError((e as Error).message || "PDF hazırlanamadı.");
    } finally {
      setMaking(false);
    }
  }, [query]);

  const range = { from: query?.from || answer?.range.from || "", to: query?.to || answer?.range.to || "" };
  const set = (change: Partial<{ listing: string; from: string; to: string }>) => setQuery((q) => q && { ...q, ...range, ...change });
  const report = answer?.report;

  return (
    <div className="shell">
      <Sidebar sessions={sessions} currentId={null} today={answer?.today ?? null} page="report" open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="main">
        <header className="topbar">
          <button className="icon-button menu-button" onClick={() => setMenuOpen(true)} aria-label="Menü"><IconMenu /></button>
          <div className="title-block"><h1>Rapor</h1></div>
          <button className="primary" disabled={!report || making || error !== null} onClick={download}>{making ? "Hazırlanıyor…" : "PDF indir"}</button>
        </header>
        <main className="thread">
          <div className="guide report">
            <div className="report-pick">
              <label>İlan
                <select className="share-input" value={query?.listing ?? ""} onChange={(e) => set({ listing: e.target.value })}>
                  <option value="">Bütün ilanlar</option>
                  {answer?.listings.map((l) => <option key={l.id} value={l.id}>{l.title}{l.active ? "" : " (bitti)"}</option>)}
                </select>
              </label>
              <label>Başlangıç<input className="share-input" type="date" value={range.from} onChange={(e) => e.target.value && set({ from: e.target.value })} /></label>
              <label>Bitiş<input className="share-input" type="date" value={range.to} onChange={(e) => e.target.value && set({ to: e.target.value })} /></label>
            </div>
            {answer && (
              <div className="move-actions">
                <button className="chip" onClick={() => set({ from: back(answer.today, 6), to: answer.today })}>Son 7 gün</button>
                <button className="chip" onClick={() => set({ from: `${answer.today.slice(0, 7)}-01`, to: answer.today })}>Bu ay</button>
                <button className="chip" onClick={() => set({ from: "2020-01-01", to: answer.today })}>Tümü</button>
              </div>
            )}
            {error && <p className="share-warning" role="alert">{error}</p>}
            {report && !error && (
              <div className="md">
                <h2>{report.title}</h2>
                <p className="muted">{report.period}</p>
                {report.details.length > 0 && <p>{report.details.map(([k, v]) => `${k}: ${v}`).join(" · ")}</p>}
                {report.sections.length === 0 && <p><strong>Kayıt bulunamadı.</strong></p>}
                {report.sections.map((s) => (
                  <section key={s.title}>
                    <h3>{s.title}</h3>
                    <div className="md-table"><table>
                      <thead><tr>{s.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                      <tbody>{s.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
                    </table></div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
