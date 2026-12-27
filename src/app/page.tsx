"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { shorten } from "./components/format";
import { AttachmentChips, MoveList, SavedFiles } from "./components/attachments";
import { IconCopy, IconFile, IconFolder, IconMenu, IconPlus, IconRefresh, IconSend, IconStop, IconUser } from "./components/icons";
import { Markdown } from "./components/markdown";
import { MessageDetails, labelFor } from "./components/message-details";
import { ModelPicker } from "./components/model-picker";
import { ShareCardView, type ApprovedShare } from "./components/share-card";
import { ListingName, type ListingForm } from "./components/listing-name";
import { ChromeSetup } from "./components/chrome-setup";
import { ShareDialog, type ShareRequest } from "./components/share-dialog";
import { Sidebar, rememberChat } from "./components/sidebar";
import { VideoDialog, type VideoRequest } from "./components/video-dialog";
import { Toasts, useToasts } from "./components/toasts";
import {
  PROVIDER_LABEL, activeProvider, folderName, fullText, markFor, parseList, type AttachmentInfo, type ChatState, type Message, type OfficeInfo,
  type ProviderCatalog, type Selection, type ShareCard, type WrittenFile,
} from "./components/types";

const POLL_MS = 2000;
const ACTIVITY_MS = 1000;
const nothing = () => {};
const EXAMPLES = [
  "Kadıköy'deki 3+1 daire için sahibinden ilanı yaz",
  "Bu ilan için kısa bir Instagram paylaşımı hazırla",
  "Müşteriye fiyat güncellemesi için nazik bir mesaj yaz",
];

async function post(url: string, body: unknown = {}) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { ok: response.ok, body: await response.json() };
}

export default function ChatPage() {
  const [state, setState] = useState<ChatState | null>(null);
  const [catalog, setCatalog] = useState<ProviderCatalog[] | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [activity, setActivity] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [office, setOffice] = useState<OfficeInfo | null>(null);
  const [pending, setPending] = useState<AttachmentInfo[]>([]);
  const [uploading, setUploading] = useState(0);
  const [moving, setMoving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [naming, setNaming] = useState(false);
  const [filming, setFilming] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const { toasts, notify, close } = useToasts();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** A new chat that is still being opened; a message written meanwhile waits for it. */
  const opening = useRef<Promise<ChatState | null> | null>(null);

  const busy = sending || state?.busy === true;
  const busyHere = sending || (state !== null && state.busy && state.runningSessionId === state.sessionId);
  const active = activeProvider(state);
  const label = active ? state?.providers.find((p) => p.id === active)?.label ?? PROVIDER_LABEL[active] ?? active : "Yapay zeka";

  const show = useCallback((next: ChatState) => {
    setState(next);
    rememberChat(next.sessionId);
    const url = `/?session=${next.sessionId}`;
    if (window.location.pathname + window.location.search !== url) window.history.replaceState(null, "", url);
  }, []);

  const load = useCallback(async (session?: number) => {
    try {
      const query = session ? `?session=${session}` : "";
      const response = await fetch(`/api/chat${query}`, { cache: "no-store" });
      if (response.ok) show(await response.json());
    } catch {
      // The server may be restarting; the next poll tries again.
    }
  }, [show]);

  const loadModels = useCallback(async (fresh = false) => {
    try {
      const response = await fetch(`/api/models${fresh ? "?fresh=1" : ""}`, { cache: "no-store" });
      const body = await response.json();
      if (response.ok) setCatalog(body.providers);
    } catch {
      // The menu shows "Modeller okunuyor…" and tries again when reopened.
    }
  }, []);

  const newChat = useCallback(async () => {
    setMenuOpen(false);
    setText(""); // now, not afterwards: the user may already be writing the next question
    inputRef.current?.focus();
    const opened = post("/api/chat/new").then(({ ok, body }) => {
      if (ok) {
        show(body);
        return body as ChatState;
      }
      notify(body.error ?? "Yeni sohbet açılamadı.");
      return null;
    }, () => {
      notify("Uygulamaya ulaşılamadı.", "action");
      return null;
    });
    opening.current = opened;
    await opened;
    if (opening.current === opened) opening.current = null;
  }, [show, notify]);

  // /?session=12 opens that chat; /?yeni=1 (from the settings screen) opens a new one.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("yeni") === "1") newChat();
    else {
      const fromUrl = Number(params.get("session"));
      load(Number.isInteger(fromUrl) && fromUrl > 0 ? fromUrl : undefined);
    }
    loadModels();
  }, [load, loadModels, newChat]);

  // Read again when the user comes back from Explorer, so a new listing folder shows up by itself.
  // Also after each answer: the AI may have asked for a new folder.
  const messageCount = state?.messages.length;
  const moveStates = state?.moves.map((m) => m.status).join();
  useEffect(() => {
    const read = () => {
      fetch("/api/office", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((o) => o && setOffice(o)).catch(() => {});
    };
    read();
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, [messageCount, moveStates]);

  // Uploads belong to one chat; switching chats starts with an empty list.
  useEffect(() => setPending([]), [state?.sessionId]);

  // Ctrl+Shift+O opens a new chat, as in ChatGPT and Claude.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        newChat();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newChat]);

  // After a refresh during an answer, keep checking until it is finished.
  useEffect(() => {
    if (!state?.busy || sending) return;
    const timer = setInterval(() => load(state.sessionId), POLL_MS);
    return () => clearInterval(timer);
  }, [state?.busy, state?.sessionId, sending, load]);

  useEffect(() => {
    if (!busy) return;
    setElapsed(0);
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  // How far Chrome is with filling the share form.
  const publishing = state?.publish?.state === "running";
  const openedChat = state?.sessionId;
  useEffect(() => {
    if (!publishing) return;
    const timer = setInterval(async () => {
      try {
        const { publish } = await (await fetch("/api/share", { cache: "no-store" })).json();
        if (publish?.state === "running") setState((s) => s && { ...s, publish });
        else await load(openedChat);
      } catch {
        // The next poll tries again.
      }
    }, ACTIVITY_MS);
    return () => clearInterval(timer);
  }, [publishing, openedChat, load]);

  // How far the video is; when it is finished the chat has a new answer with it.
  const filmingNow = state?.video?.state === "running";
  useEffect(() => {
    if (!filmingNow) return;
    const timer = setInterval(async () => {
      try {
        const { video } = await (await fetch("/api/video", { cache: "no-store" })).json();
        if (video?.state === "running") setState((s) => s && { ...s, video });
        else {
          await load(openedChat);
          if (video?.state === "failed") notify(video.text, "action");
          if (video?.state === "done") notify("Video hazır.");
        }
      } catch {
        // The next poll tries again.
      }
    }, ACTIVITY_MS);
    return () => clearInterval(timer);
  }, [filmingNow, openedChat, load, notify]);

  // What the AI is doing, while waiting.
  useEffect(() => {
    if (!busyHere) return;
    setActivity(null);
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const response = await fetch("/api/chat/activity", { cache: "no-store" });
        const body = await response.json();
        if (response.ok && !stopped) setActivity(body.activity);
      } catch {
        // The last line stays until the next poll.
      }
    }, ACTIVITY_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [busyHere]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [state?.messages.length, state?.sessionId, sending]);

  // The box grows with the text, up to a third of the screen.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, window.innerHeight * 0.35)}px`;
  }, [text]);

  function select(id: number) {
    setMenuOpen(false);
    load(id);
  }

  /** from and files: another chat than the one on screen, when it was made a moment ago. */
  async function run(url: string, body: object, optimistic?: string, from = state, files = pending) {
    if (!from || busy) return;
    const sessionId = from.sessionId;
    setSending(true);
    if (optimistic !== undefined) {
      setText("");
      // Show the question at once; the server's copy replaces it with the answer.
      setState((s) => s && {
        ...s,
        messages: [...s.messages, {
          id: -1, role: "user", content: optimistic, status: "done", provider: null, model: null, effort: null,
          created_at: new Date().toISOString(), duration_ms: null, usage_json: null, error_kind: null, finished_at: null,
          attachments_json: files.length ? JSON.stringify(files) : null, files_json: null,
        }],
      });
    }
    try {
      const { ok, body: answer } = await post(url, { ...body, session: sessionId });
      if (ok && optimistic !== undefined) setPending([]);
      if (!ok) {
        notify(answer.error ?? "Mesaj gönderilemedi.");
        if (optimistic !== undefined) setText(optimistic);
        await load(sessionId);
        return;
      }
      // A plain note when the AI ran out and another one took over (PROMPT.md part 9).
      const before = Math.max(0, ...(from.messages.map((m) => m.id)));
      for (const m of (answer.messages as Message[]).filter((m) => m.id > before && m.role === "notice")) notify(m.content);
      show(answer);
      const last: Message | undefined = answer.messages.at(-1);
      if (last?.status === "cancelled") notify("Durduruldu.");
      if (last?.status === "failed" && last.content.includes("Canberk")) notify(last.content, "action");
    } catch {
      notify("Uygulamaya ulaşılamadı. Sayfayı yenileyip tekrar deneyin.", "action");
      if (optimistic !== undefined) setText(optimistic);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }

  const send = async (raw = text) => {
    const message = raw.trim();
    if (!message || uploading > 0) return;
    if (opening.current) {
      setText(""); // a second Enter must not send it again
      const chat = await opening.current;
      if (!chat) setText(message);
      else await run("/api/chat", { text: message, attachments: [] }, message, chat, []);
      return;
    }
    await run("/api/chat", { text: message, attachments: pending.map((a) => a.id) }, message);
  };

  async function stop() {
    try {
      await fetch("/api/chat/stop", { method: "POST" });
    } catch {
      notify("Durdurma isteği gönderilemedi.");
    }
    if (!sending) await load(state?.sessionId);
  }

  async function copy(content: string) {
    try {
      await navigator.clipboard.writeText(content);
      notify("Metin kopyalandı. İstediğiniz yere yapıştırabilirsiniz.");
    } catch {
      notify("Metin kopyalanamadı.");
    }
  }

  async function upload(files: File[]) {
    if (!state || files.length === 0) return;
    const form = new FormData();
    form.append("session", String(state.sessionId));
    for (const f of files) form.append("file", f);
    setUploading((n) => n + files.length);
    try {
      const response = await fetch("/api/uploads", { method: "POST", body: form });
      const body = await response.json();
      if (!response.ok) notify(body.error ?? "Dosya eklenemedi.");
      else setPending((p) => [...p, ...body.files]);
    } catch {
      notify("Dosya eklenemedi. Uygulamaya ulaşılamadı.", "action");
    } finally {
      setUploading((n) => n - files.length);
      inputRef.current?.focus();
    }
  }

  // Ctrl+V anywhere on the page adds a copied screenshot or file. Text copied from Word or Excel
  // also carries a picture of itself; then the text is what the user wants.
  const uploadRef = useRef(upload);
  uploadRef.current = upload;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length === 0 || e.clipboardData?.types.includes("text/plain")) return;
      e.preventDefault();
      const time = new Date().toLocaleTimeString("tr-TR", { hour12: false }).replaceAll(":", ".");
      uploadRef.current(files.map((f) =>
        // Browsers call every pasted screenshot "image.png".
        /^image\.\w+$/i.test(f.name) ? new File([f], `Ekran görüntüsü ${time}${f.name.slice(5)}`, { type: f.type }) : f));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  async function chooseCustomer(customer: string) {
    if (!state) return;
    try {
      const { ok, body } = await post("/api/chat/customer", { session: state.sessionId, customer });
      if (ok) show(body);
      else notify(body.error ?? "Seçilemedi.");
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    }
  }

  async function runMoves(message: number, action: "apply" | "undo") {
    if (moving) return;
    setMoving(true);
    try {
      const { ok, body } = await post("/api/files/move", { message, action });
      if (!ok) {
        notify(body.error ?? "Yapılamadı.");
        return;
      }
      const errors = body.moveErrors as string[];
      show(body);
      if (errors.length === 0) notify(action === "apply" ? "Yapıldı." : "Geri alındı, her şey eski yerinde.");
      else notify(`Yapılamadı: ${errors.slice(0, 3).join(" · ")}${errors.length > 3 ? ` ve ${errors.length - 3} öğe daha` : ""}`, "action");
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    } finally {
      setMoving(false);
    }
  }

  /** The "Paylaşım hazırla" window: a new chat on that listing, with the request already written. */
  async function prepareShare({ customer, message }: ShareRequest) {
    setSharing(false);
    try {
      let { ok, body } = await post("/api/chat/new");
      if (ok && customer) ({ ok, body } = await post("/api/chat/customer", { session: body.sessionId, customer }));
      if (!ok) {
        notify(body.error ?? "Paylaşım hazırlanamadı.");
        return;
      }
      const chat = body as ChatState;
      show(chat);
      await run("/api/chat", { text: message, attachments: [] }, message, chat, []);
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    }
  }

  async function openShare(share: ShareCard, approved?: ApprovedShare) {
    if (moving) return;
    setMoving(true);
    try {
      // WhatsApp gets the text in the link and the files on the clipboard; the others get the text.
      const whatsapp = share.platform === "whatsapp";
      const content = fullText(approved ?? share);
      if (!whatsapp && content) await navigator.clipboard.writeText(content).catch(() => {});
      const { ok, body } = await post("/api/share", { ...approved, id: share.id, action: approved ? "start" : "open" });
      if (!ok) {
        notify(body.error ?? "Açılamadı.", "action");
        await load(state?.sessionId); // the card may now have a question to answer
        return;
      }
      show(body);
      if (whatsapp && content && !body.hasText) {
        notify("Metin uzun olduğu için WhatsApp'a kendiliğinden yazılamadı. Önce Ctrl + V ile dosyayı ekleyin, sonra Metni kopyala'ya basıp yapıştırın.", "action");
      }
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    } finally {
      setMoving(false);
    }
  }

  async function changeVideo(share: ShareCard, path: string) {
    try {
      const { ok, body } = await post("/api/share", { id: share.id, action: "video", path });
      if (ok) show(body);
      else notify(body.error ?? "Video değiştirilemedi.");
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    }
  }

  async function settleShare(share: ShareCard, answer: string) {
    try {
      const { ok, body } = await post("/api/share", { id: share.id, action: "settle", answer });
      if (ok) show(body);
      else notify(body.error ?? "Kaydedilemedi.");
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    }
  }

  async function showShareFile(share: ShareCard, action: "show" | "cover") {
    try {
      const { ok, body } = await post("/api/share", { id: share.id, action });
      if (!ok) notify(body.error ?? "Klasör açılamadı.");
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    }
  }

  async function openFile(file: WrittenFile) {
    try {
      const { ok, body } = await post("/api/files/open", { path: file.path });
      if (!ok) notify(body.error ?? "Klasör açılamadı.");
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    }
  }

  async function keepUploads(message: number) {
    try {
      const { ok, body } = await post("/api/files/keep", { message });
      if (!ok) notify(body.error ?? "Dosyalar kaydedilemedi.", "action");
      else if (body.copied) notify(`${body.copied} dosya ${body.folder} klasörüne kopyalandı.`);
      else notify("Bu dosyalar zaten ilan klasöründe.");
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    }
  }

  const closeFilming = useCallback(() => setFilming(false), []);
  async function startVideo(request: VideoRequest) {
    try {
      const { ok, body } = await post("/api/video", { ...request, session: state?.sessionId });
      if (!ok) {
        notify(body.error ?? "Video başlatılamadı.", "action");
        return;
      }
      setFilming(false);
      setState((s) => s && { ...s, video: body.video });
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    }
  }

  const closeNaming = useCallback(() => setNaming(false), []);
  async function nameListing(form: ListingForm) {
    try {
      const { ok, body } = await post("/api/office", { listing: state?.customer, ...form });
      if (ok) {
        setOffice(body);
        setNaming(false);
      } else notify(body.error ?? "Bilgiler kaydedilemedi.");
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    }
  }
  const closeSharing = useCallback(() => setSharing(false), []);

  const dropHandlers = {
    onDragEnter: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      dragDepth.current++;
      setDragging(true);
    },
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes("Files")) e.preventDefault();
    },
    onDragLeave: () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      upload([...e.dataTransfer.files]);
    },
  };

  async function choose(next: Selection) {
    try {
      const { ok, body } = await post("/api/models", next);
      if (!ok) {
        notify(body.error ?? "Model değiştirilemedi.");
        return;
      }
      await load(state?.sessionId);
    } catch {
      notify("Uygulamaya ulaşılamadı.", "action");
    }
  }

  // Until an AKTİF İLANLAR folder with listings exists, the customers are offered as before.
  const hasListings = (office?.listings.length ?? 0) > 0;
  const folders = (hasListings ? office?.listings : office?.customers) ?? [];

  const pastDay = state !== null && state.day < state.today;
  const messages = state?.messages.filter((m) => !(m.role === "assistant" && m.status === "running")) ?? [];
  const empty = state !== null && messages.length === 0 && !busyHere;

  return (
    <div className="shell">
      <Sidebar
        sessions={state?.sessions ?? []}
        currentId={state?.sessionId ?? null}
        today={state?.today ?? null}
        page="chat"
        open={menuOpen}
        onSelect={select}
        onNew={newChat}
        onClose={() => setMenuOpen(false)}
      />

      <div className="main" {...dropHandlers}>
        {dragging && (
          <div className="drop-overlay" aria-hidden>
            <div><IconFile /> Dosyaları buraya bırakın</div>
          </div>
        )}
        <header className="topbar">
          <button className="icon-button menu-button" onClick={() => setMenuOpen(true)} aria-label="Sohbetler">
            <IconMenu />
          </button>
          <div className="title-block">
            <div className="title-row">
              <h1 title={state?.title ?? ""}>{shorten(state?.title ?? "Yeni sohbet")}</h1>
              {/* The title of an earlier chat is its date; its topic goes beside it. */}
              {pastDay && state.topic && (
                <span className="muted subline-text" title={state.topic}>{shorten(state.topic)}</span>
              )}
            </div>
            {state && (
              <div className="subline">
                {office && (
                  <label className="customer-pick" title={office.exists ? office.root : `Ofis klasörü bulunamadı: ${office.root}`}>
                    <IconUser />
                    <select
                      value={state.customer ?? ""}
                      disabled={!office.exists}
                      onChange={(e) => chooseCustomer(e.target.value)}
                      aria-label={hasListings ? "Bu sohbetin aktif ilanı" : "Bu sohbetin müşterisi"}
                    >
                      <option value="">{office.exists ? (hasListings ? "Aktif ilan seçin" : "Genel (müşteri seçilmedi)") : "Ofis klasörü bulunamadı"}</option>
                      {state.customer && !folders.includes(state.customer) && <option value={state.customer}>{folderName(state.customer, office)}</option>}
                      {folders.map((f) => <option key={f} value={f}>{folderName(f, office)}</option>)}
                    </select>
                  </label>
                )}
                {office && state.customer && office.labels[state.customer] && (
                  <button className="chip" onClick={() => setNaming(true)}>İlan bilgileri</button>
                )}
                {office && state.customer && office.labels[state.customer] && (
                  <button className="chip" onClick={() => setFilming(true)}>Video yap</button>
                )}
              </div>
            )}
          </div>
          <button className="ghost share-top" onClick={() => setSharing(true)} disabled={busy || !office?.exists}>Paylaşım hazırla</button>
          <ModelPicker
            selection={state?.selection ?? null}
            active={active}
            providers={state?.providers ?? []}
            catalog={catalog}
            busy={busy}
            elapsed={elapsed}
            onChoose={choose}
            onRefresh={() => loadModels(true)}
          />
        </header>

        <main className="thread" ref={listRef}>
          <div className="thread-inner">
            {empty && (
              <div className="welcome">
                <h2>Merhaba, bugün ne hazırlayalım?</h2>
                <p className="muted">Bir ilan metni, sosyal medya paylaşımı ya da müşteriye mesaj yazdırabilirsiniz. Eksik bilgi olursa asistan size sorar.</p>
                <div className="examples">
                  {EXAMPLES.map((e) => (
                    <button key={e} className="example" onClick={() => { setText(e); inputRef.current?.focus(); }}>{e}</button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, i) =>
              m.role === "notice" ? (
                <div key={m.id} className="row notice" role="status">
                  <span className="notice-pill">{m.content}</span>
                </div>
              ) : m.role === "user" ? (
                <div key={m.id} className="row user">
                  <div className="user-col">
                    <AttachmentChips files={parseList<AttachmentInfo>(m.attachments_json)} />
                    <div className="bubble">{m.content}</div>
                    {m.attachments_json && m.id > 0 && state?.customer?.includes("/") && (
                      <button className="chip" onClick={() => keepUploads(m.id)}><IconFolder /> İlan klasörüne kaydet</button>
                    )}
                  </div>
                </div>
              ) : (
                <div key={m.id} className={`row assistant ${m.status}`}>
                  <span className={`avatar ai-${m.provider ?? "none"}`} aria-hidden>{markFor(m.provider, labelFor(m, label))}</span>
                  <div className="answer">
                    <div className="answer-text">
                      {m.status === "done" ? <Markdown text={m.content} /> : m.content}
                    </div>
                    <MoveList moves={state?.moves.filter((x) => x.message_id === m.id) ?? []} disabled={busy || moving} onRun={(a) => runMoves(m.id, a)} />
                    {state?.shares.filter((s) => s.message_id === m.id).map((s) => (
                      <ShareCardView
                        key={s.id} share={s} publish={state.publish} disabled={moving}
                        onStart={(approved) => openShare(s, approved)} onOpen={() => openShare(s)} onCopy={copy} onShow={(what) => showShareFile(s, what)} onSettle={(answer) => settleShare(s, answer)} onVideo={(path) => changeVideo(s, path)}
                      />
                    ))}
                    <SavedFiles files={parseList<WrittenFile>(m.files_json)} root={office?.root} onOpen={openFile} />
                    <div className="answer-foot">
                      {m.status === "done" && (
                        <button className="chip" onClick={() => copy(m.content)}><IconCopy /> Kopyala</button>
                      )}
                      {(m.status === "queued" || m.status === "failed" || m.status === "cancelled") && i === messages.length - 1 && (
                        <button className="chip" disabled={busy} onClick={() => run("/api/chat/retry", {})}>
                          <IconRefresh /> Tekrar dene
                        </button>
                      )}
                      <MessageDetails message={m} label={labelFor(m, label)} />
                    </div>
                  </div>
                </div>
              ),
            )}

            {busyHere && (
              <div className="row assistant">
                <span className={`avatar ai-${active ?? "none"}`} aria-hidden>{markFor(active, label)}</span>
                <div className="answer typing">
                  <span className="dots" aria-hidden><span /><span /><span /></span>
                  <span className="activity" role="status">{activity ?? "Cevap hazırlanıyor"}</span>
                  {elapsed >= 5 && <span className="activity-time">{elapsed} sn</span>}
                </div>
              </div>
            )}
          </div>
        </main>

        <footer className="composer">
            <AttachmentChips files={sending ? [] : pending} onRemove={(id) => setPending((p) => p.filter((a) => a.id !== id))} />
            <div className="composer-box">
              <input
                ref={fileRef}
                type="file"
                multiple
                hidden
                onChange={(e) => { upload([...(e.target.files ?? [])]); e.target.value = ""; }}
              />
              <button
                className="icon-button attach"
                onClick={() => fileRef.current?.click()}
                disabled={uploading > 0}
                aria-label="Dosya ekle"
                title="Dosya ekle (ya da dosyaları buraya sürükleyin)"
              >
                <IconPlus />
              </button>
              <textarea
                ref={inputRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    send();
                  }
                }}
                placeholder={`${label} için mesajınızı yazın…`}
                aria-label="Mesaj"
                rows={1}
              />
              {busy ? (
                <button className="danger big" onClick={stop}><IconStop /> Durdur</button>
              ) : (
                <button className="primary big" onClick={() => send()} disabled={!text.trim() || uploading > 0}><IconSend /> Gönder</button>
              )}
            </div>
            {state?.video?.state === "running" && (
              <div className="video-status" role="status">
                <span>Video hazırlanıyor %{state.video.percent} · {state.video.text}</span>
                <progress max={100} value={state.video.percent} />
                <button className="chip" onClick={() => post("/api/video", { action: "cancel" }).catch(() => notify("Durdurulamadı."))}>Durdur</button>
              </div>
            )}
            {(uploading > 0 || (busy && !busyHere)) && (
              <p className="hint" role="status">
                {uploading > 0 ? "Dosyalar ekleniyor…" : "Başka bir sohbette cevap hazırlanıyor; bitince buradan devam edebilirsiniz."}
              </p>
            )}
          </footer>
      </div>

      {filming && office && state?.customer && office.labels[state.customer] && (
        <VideoDialog office={office} listing={state.customer} onClose={naming ? nothing : closeFilming} onStart={startVideo} onDetails={() => setNaming(true)} />
      )}
      {naming && office && state?.customer && office.labels[state.customer] && (
        <ListingName label={office.labels[state.customer]} details={office.details[state.customer]} onClose={closeNaming} onSave={nameListing} />
      )}
      {sharing && office && (
        <ShareDialog office={office} folders={folders} current={state?.customer ?? null} onClose={closeSharing} onStart={prepareShare} />
      )}
      <ChromeSetup />
      <Toasts toasts={toasts} close={close} />
    </div>
  );
}
