"use client";

import { useCallback, useRef, useState } from "react";

export interface Toast {
  id: number;
  text: string;
  /** Action toasts stay until closed; info toasts close themselves (PROMPT.md part 9). */
  kind: "info" | "action";
}

const INFO_TOAST_MS = 5000;

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const close = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const notify = useCallback((text: string, kind: Toast["kind"] = "info") => {
    const id = nextId.current++;
    setToasts((all) => [...all, { id, text, kind }]);
    if (kind === "info") setTimeout(() => close(id), INFO_TOAST_MS);
  }, [close]);
  return { toasts, notify, close };
}

export function Toasts({ toasts, close }: { toasts: Toast[]; close: (id: number) => void }) {
  return (
    <div className="toasts" aria-live="assertive">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <p>{t.text}</p>
          {t.kind === "action" && <button className="ghost" onClick={() => close(t.id)}>Kapat</button>}
        </div>
      ))}
    </div>
  );
}
