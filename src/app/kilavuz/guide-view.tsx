"use client";

import { useEffect, useState } from "react";
import { IconMenu } from "../components/icons";
import { Markdown } from "../components/markdown";
import { Sidebar, type SessionSummary } from "../components/sidebar";

export function GuideView({ text }: { text: string }) {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [today, setToday] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    fetch("/api/chat", { cache: "no-store" })
      .then((r) => r.json())
      .then((s) => { setSessions(s.sessions ?? []); setToday(s.today ?? null); })
      .catch(() => {});
  }, []);

  return (
    <div className="shell">
      <Sidebar sessions={sessions} currentId={null} today={today} page="guide" open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="main">
        <header className="topbar">
          <button className="icon-button menu-button" onClick={() => setMenuOpen(true)} aria-label="Menü"><IconMenu /></button>
          <div className="title-block"><h1>Nasıl kullanılır</h1></div>
        </header>
        <main className="thread"><div className="guide"><Markdown text={text} /></div></main>
      </div>
    </div>
  );
}
