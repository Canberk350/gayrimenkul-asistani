"use client";

import { useEffect, useState } from "react";
import { IconMonitor, IconMoon, IconSun } from "./icons";

export type Theme = "system" | "light" | "dark";
const KEY = "emlak-theme";

/** Runs in <head> before the first paint so the page never flashes the wrong colours. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") setTheme(saved);
  }, []);
  function choose(next: Theme) {
    setTheme(next);
    if (next === "system") {
      localStorage.removeItem(KEY);
      delete document.documentElement.dataset.theme;
    } else {
      localStorage.setItem(KEY, next);
      document.documentElement.dataset.theme = next;
    }
  }
  return [theme, choose];
}

const OPTIONS: [Theme, string, () => React.ReactElement][] = [
  ["light", "Açık", IconSun],
  ["dark", "Koyu", IconMoon],
  ["system", "Sistem", IconMonitor],
];

/** Three-way switch. `compact` shows icons only (sidebar); the settings page shows words too. */
export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const [theme, choose] = useTheme();
  return (
    <div className={`segmented${compact ? " compact" : ""}`} role="radiogroup" aria-label="Görünüm">
      {OPTIONS.map(([value, label, Icon]) => (
        <button
          key={value}
          role="radio"
          aria-checked={theme === value}
          className={theme === value ? "on" : ""}
          onClick={() => choose(value)}
          title={`${label} görünüm`}
        >
          <Icon />
          {!compact && <span>{label}</span>}
        </button>
      ))}
    </div>
  );
}
