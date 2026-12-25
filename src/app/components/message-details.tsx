"use client";

import { useState } from "react";
import { clock, count, seconds } from "./format";
import { IconInfo } from "./icons";
import { CLI_NAME, PROVIDER_LABEL, effortLabel, type Message } from "./types";

export type { Message };

/** The name of the AI that wrote this message, not of the one in use now. */
export function labelFor(message: Message, fallback: string): string {
  return (message.provider && PROVIDER_LABEL[message.provider]) || fallback;
}

const STATUS: Record<Message["status"], string> = {
  done: "Tamamlandı",
  running: "Hazırlanıyor",
  cancelled: "Durduruldu",
  failed: "Hata",
  queued: "Sırada",
};

/** The short line under an answer; hover or tap shows everything a developer needs. */
export function MessageDetails({ message, label }: { message: Message; label: string }) {
  const [pinned, setPinned] = useState(false);
  let usage: Record<string, number> = {};
  try {
    usage = message.usage_json ? JSON.parse(message.usage_json) : {};
  } catch {
    // Shown as dashes.
  }
  const rows: [string, string][] = [
    ["Yapay zeka", label],
    ["Ajan", message.provider ? CLI_NAME[message.provider] ?? message.provider : "–"],
    ["Model", message.model ?? "–"],
    ["Düşünme", message.effort ? `${effortLabel(message.effort)} (${message.effort})` : "–"],
    ["Durum", STATUS[message.status] + (message.error_kind ? ` (${message.error_kind})` : "")],
    ["Soru saati", clock(message.created_at)],
    ["Cevap saati", clock(message.finished_at) || "–"],
    ["Süre", seconds(message.duration_ms) || "–"],
    ["Girdi token", count(usage.input_tokens)],
    ["Önbellekten", count(usage.cache_read_tokens ?? usage.cached_input_tokens)],
    ["Çıktı token", count(usage.output_tokens)],
    ["Düşünme token", count(usage.thinking_tokens ?? usage.reasoning_tokens)],
    ["Mesaj no", `#${message.id}`],
  ];

  return (
    <div className={`details${pinned ? " pinned" : ""}`}>
      <button
        className="meta"
        onClick={() => setPinned((p) => !p)}
        aria-expanded={pinned}
        aria-label="Cevap ayrıntıları"
      >
        <IconInfo />
        <span>{clock(message.finished_at ?? message.created_at)}</span>
      </button>
      <div className="details-card" role="tooltip">
        <dl>
          {rows.map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      </div>
    </div>
  );
}
