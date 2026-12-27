"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { OPEN_SPANS, bySpan, dayLabel } from "./format";
import { IconDown, IconHelp, IconPlus, IconReport, IconSearch, IconSettings } from "./icons";
import { ThemeSwitch } from "./theme";
import type { SearchResults } from "../../lib/search";
import type { SessionSummary } from "./types";

export type { SessionSummary };

interface Props {
  sessions: SessionSummary[];
  /** Highlighted chat; null on the settings screen. */
  currentId: number | null;
  /** Today's date as the server sees it: earlier chats are read-only. */
  today: string | null;
  page: "chat" | "settings" | "guide" | "report";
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

  // Which groups the user opened or closed; otherwise today, yesterday and the one with the chat on screen are open.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const groups = useMemo(() => {
    const q = fold(query.trim());
    const hits = q ? sessions.filter((s) => fold(`${s.title ?? ""} ${s.topic ?? ""}`).includes(q)) : sessions;
    return bySpan([...hits].sort((a, b) => b.day.localeCompare(a.day)), today ?? undefined);
  }, [sessions, query, today]);

  const [found, setFound] = useState<SearchResults | null>(null);
  const wanted = query.trim();
  useEffect(() => {
    if (wanted.length < 2) { setFound(null); return; }
    let gone = false;
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(wanted)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null)).then((r) => !gone && setFound(r)).catch(() => {});
    }, 250);
    return () => { gone = true; clearTimeout(timer); };
  }, [wanted]);
  const hit = (key: string, sessionId: number, day: string, text: string) => {
    const body = <><span className="h-title">{text}</span><span className="h-day">{dayLabel(day)}</span></>;
    return page === "chat" && onSelect
      ? <button key={key} className="h-item found" onClick={() => onSelect(sessionId)} title={text}>{body}</button>
      : <Link key={key} className="h-item found" href={`/?session=${sessionId}`} title={text}>{body}</Link>;
  };
  const hits = found ? found.listings.length + found.messages.length + found.events.length : 0;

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
            placeholder="İlan ve sohbetlerde ara"
            aria-label="İlan ve sohbetlerde ara"
          />
        </label>

        <nav className="history" aria-label="Sohbetler">
          {sessions.length === 0 && <p className="muted small pad">Henüz sohbet yok.</p>}
          {sessions.length > 0 && groups.length === 0 && hits === 0 && <p className="muted small pad">Bulunamadı.</p>}
          {groups.map(([span, list]) => {
            const shown = query.trim() !== "" || (toggled[span] ?? (OPEN_SPANS.includes(span) || list.some((s) => s.id === currentId)));
            return (
            <div key={span} className="h-group">
              <h2>
                <button className="side-title h-toggle" aria-expanded={shown} onClick={() => setToggled({ ...toggled, [span]: !shown })}>
                  <IconDown /> {span} <span className="h-count">{list.length}</span>
                </button>
              </h2>
              {shown && list.map((s) => {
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
            );
          })}
          {found && found.listings.length > 0 && (
            <div className="h-group">
              <h2 className="side-title">İlanlar</h2>
              {found.listings.map((l) => (
                <a key={l.id} className="h-item found" href={`/rapor?ilan=${l.id}`} title="Raporunu aç"><span className="h-title">{l.title}</span><span className="h-day">Raporunu aç</span></a>
              ))}
            </div>
          )}
          {found && found.messages.length > 0 && (
            <div className="h-group"><h2 className="side-title">Mesajlarda</h2>{found.messages.map((m, i) => hit(`m${i}`, m.sessionId, m.day, m.snippet))}</div>
          )}
          {found && found.events.length > 0 && (
            <div className="h-group"><h2 className="side-title">Yapılan işler</h2>{found.events.map((e, i) => hit(`e${i}`, e.sessionId, e.day, e.text))}</div>
          )}
        </nav>

        <div className="side-foot">
          <a className={`side-link${page === "report" ? " active" : ""}`} href="/rapor"><IconReport /> Rapor</a>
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
