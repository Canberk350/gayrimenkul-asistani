"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { dayLabel } from "./format";
import { IconHelp, IconPlus, IconSearch, IconSettings } from "./icons";
import { ThemeSwitch } from "./theme";
import type { SessionSummary } from "./types";

export type { SessionSummary };

interface Props {
  sessions: SessionSummary[];
  /** Highlighted chat; null on the settings screen. */
  currentId: number | null;
  /** Today's date as the server sees it: earlier chats are read-only. */
  today: string | null;
  page: "chat" | "settings" | "guide";
  open: boolean;
  onSelect?: (id: number) => void;
  onNew?: () => void;
  onClose: () => void;
}

const LAST_CHAT = "emlak-last-chat";
/** The chat on screen, so the logo can lead back to it from the settings and the guide. */
export function rememberChat(id: number) {
  try {
    localStorage.setItem(LAST_CHAT, String(id));
  } catch {
    // Storage may be switched off; the logo then opens today's chat.
  }
}

const fold = (s: string) => s.toLocaleLowerCase("tr-TR");

export function Sidebar({ sessions, currentId, today, page, open, onSelect, onNew, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [lastChat, setLastChat] = useState("/");
  useEffect(() => {
    try {
      const id = Number(localStorage.getItem(LAST_CHAT));
      if (Number.isInteger(id) && id > 0) setLastChat(`/?session=${id}`);
    } catch {
      // Today's chat.
    }
  }, []);

  // Grouped by day, newest first, as Claude and ChatGPT do.
  const groups = useMemo(() => {
    const q = fold(query.trim());
    const hits = q ? sessions.filter((s) => fold(`${s.title ?? ""} ${s.topic ?? ""}`).includes(q)) : sessions;
    const byDay = new Map<string, SessionSummary[]>();
    for (const s of hits) byDay.set(s.day, [...(byDay.get(s.day) ?? []), s]);
    return [...byDay].sort(([a], [b]) => b.localeCompare(a));
  }, [sessions, query]);

  const logo = <><span className="mark" aria-hidden>E</span><span>Emlak Asistanı</span></>;

  return (
    <>
      <div className={`scrim${open ? " open" : ""}`} onClick={onClose} aria-hidden />
      <aside className={`sidebar${open ? " open" : ""}`}>
        {page === "chat" ? (
          <button className="brand" onClick={onClose}>{logo}</button>
        ) : (
          <Link className="brand" href={lastChat} title="Sohbete dön">{logo}</Link>
        )}

        {page === "chat" && onNew ? (
          <button className="primary wide new-chat" onClick={onNew}><IconPlus /> Yeni sohbet</button>
        ) : (
          <Link className="button primary wide new-chat" href="/?yeni=1"><IconPlus /> Yeni sohbet</Link>
        )}

        <label className="search">
          <IconSearch />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Sohbetlerde ara"
            aria-label="Sohbetlerde ara"
          />
        </label>

        <nav className="history" aria-label="Sohbetler">
          {sessions.length === 0 && <p className="muted small pad">Henüz sohbet yok.</p>}
          {sessions.length > 0 && groups.length === 0 && <p className="muted small pad">Bulunamadı.</p>}
          {groups.map(([day, list]) => (
            <div key={day} className="h-group">
              <h2 className="side-title">{dayLabel(day)}</h2>
              {list.map((s) => {
                const body = <span className="h-title">{s.title ?? "Yeni sohbet"}</span>;
                const hint = s.topic && s.topic !== s.title ? `${s.title} · ${s.topic}` : s.title ?? "";
                const cls = `h-item${s.id === currentId ? " active" : ""}`;
                return page === "chat" && onSelect ? (
                  <button key={s.id} className={cls} onClick={() => onSelect(s.id)} title={hint}>{body}</button>
                ) : (
                  <Link key={s.id} className={cls} href={`/?session=${s.id}`} title={hint}>{body}</Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="side-foot">
          <Link className={`side-link${page === "guide" ? " active" : ""}`} href="/kilavuz">
            <IconHelp /> Nasıl kullanılır
          </Link>
          <div className="side-foot-row">
            <Link className={`side-link${page === "settings" ? " active" : ""}`} href="/ayarlar">
              <IconSettings /> Ayarlar
            </Link>
            <ThemeSwitch compact />
          </div>
        </div>
      </aside>
    </>
  );
}
