// The link between the app on this computer and ONE tab that this page opens itself. The app fills the form
// in that tab; this page passes its commands on, and refuses what has nothing to do with filling a form.
// No other tab can be reached. The link ends when the form is ready, when either tab is closed, or when
// the user presses "İptal" on Chrome's own bar.
const SITES = new Set(["www.instagram.com", "www.facebook.com", "business.facebook.com", "www.linkedin.com", "www.youtube.com", "studio.youtube.com", "accounts.google.com", "web.whatsapp.com", "www.sahibinden.com", "secure.sahibinden.com", "banaozel.sahibinden.com", "127.0.0.1"]);
/** Kinds of commands a form needs; cookies, storage, downloads and other tabs are not among them. */
const ALLOWED = /^(Accessibility|CSS|DOM|DOMSnapshot|Emulation|Input|Log|Page|Runtime)\.|^Network\.(enable|disable|setCacheDisabled)$|^Target\.(setAutoAttach|getTargetInfo)$|^Security\.enable$|^ServiceWorker\.enable$|^Performance\.enable$/;

const allowedUrl = (url) => {
  try {
    const u = new URL(url);
    return url === "about:blank" || ((u.protocol === "https:" || u.hostname === "127.0.0.1") && SITES.has(u.hostname));
  } catch {
    return false;
  }
};

const query = new URLSearchParams(location.search);
const say = (text) => { document.getElementById("text").textContent = text; };
let tab = null;
let done = false;
let used = false;

async function finish(text) {
  if (done) return;
  done = true;
  if (tab) await chrome.debugger.detach({ tabId: tab.id }).catch(() => {});
  if (tab && !used) await chrome.tabs.remove(tab.id).catch(() => {}); // only a test of the link
  socket.close();
  if (text) return say(text);
  window.close();
}

async function open() {
  tab = await chrome.tabs.create({ url: "about:blank", active: true });
  await chrome.debugger.attach({ tabId: tab.id }, "1.3");
  const { targetInfo } = await chrome.debugger.sendCommand({ tabId: tab.id }, "Target.getTargetInfo");
  return { targetInfo };
}

async function run({ method, params, session }) {
  if (method === "emlak.open") return open();
  if (method === "emlak.front") {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update((await chrome.tabs.get(tab.id)).windowId, { focused: true });
    return {};
  }
  if (!ALLOWED.test(method)) throw new Error(`refused: ${method}`);
  if (method === "Page.navigate" && !allowedUrl(params.url)) throw new Error("refused: address");
  if (method === "Page.navigate") used = true;
  return (await chrome.debugger.sendCommand(session ? { tabId: tab.id, sessionId: session } : { tabId: tab.id }, method, params)) ?? {};
}

const socket = new WebSocket(`ws://127.0.0.1:${Number(query.get("port"))}/eklenti?anahtar=${encodeURIComponent(query.get("anahtar") ?? "")}`);
const send = (message) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); };
socket.onmessage = async (event) => {
  const { id, ...command } = JSON.parse(event.data);
  try {
    send({ id, result: await run(command) });
  } catch (error) {
    send({ id, error: String(error?.message ?? error) });
  }
};
socket.onerror = () => finish("Emlak Asistanı'na bağlanılamadı. Uygulamayı açıp yeniden deneyin. Bu sekmeyi kapatabilirsiniz.");
socket.onclose = () => finish();

chrome.debugger.onEvent.addListener((source, method, params) => {
  if (source.tabId !== tab?.id) return;
  // The tab went somewhere else (the user, or a link): that is no longer the app's business.
  if (method === "Page.frameNavigated" && !source.sessionId && !params.frame.parentId && !allowedUrl(params.frame.url)) return void finish();
  send({ method, params, session: source.sessionId });
});
chrome.debugger.onDetach.addListener((source) => { if (source.tabId === tab?.id) finish(); });
