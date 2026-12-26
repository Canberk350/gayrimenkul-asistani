"use client";

import { useEffect, useRef, useState } from "react";
import { filmStrip, type Strip } from "./video-frames";

const HEIGHT = 72;
const STEPS = 1000;

interface Props {
  src: string;
  /** Seconds into the video, or null while nothing was chosen. */
  at: number | null;
  onChange: (at: number | null) => void;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** As on Instagram: the video as a film strip, and a white frame dragged along it. The large picture follows. */
export function CoverPicker({ src, at, onChange }: Props) {
  const line = useRef<HTMLDivElement>(null);
  const large = useRef<HTMLVideoElement>(null);
  const small = useRef<HTMLCanvasElement>(null);
  const wanted = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [strip, setStrip] = useState<Strip | "failed" | null>(null);

  useEffect(() => {
    let gone = false;
    filmStrip(src, line.current?.clientWidth || 500, HEIGHT)
      .then((s) => !gone && setStrip(s))
      .catch(() => !gone && setStrip("failed"));
    return () => { gone = true; };
  }, [src]);

  /** One jump at a time; while it runs, only the newest place counts. */
  function follow() {
    const video = large.current;
    if (video && !video.seeking && Math.abs(video.currentTime - wanted.current) > 0.01) video.currentTime = wanted.current;
  }

  function shown() {
    const video = large.current, canvas = small.current;
    if (video && canvas && video.videoWidth) {
      canvas.width = Math.round((HEIGHT * 2 * video.videoWidth) / video.videoHeight);
      canvas.height = HEIGHT * 2;
      canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
    }
    follow();
  }

  /** Watching ends back at the chosen frame. */
  function watch(on: boolean) {
    const video = large.current;
    if (!video) return;
    setPlaying(on);
    video.muted = !on;
    if (on) {
      video.currentTime = 0;
      void video.play().catch(() => setPlaying(false));
    } else {
      video.pause();
      follow();
    }
  }

  if (strip === "failed") return <><video className="cover-large" src={src} controls preload="metadata" /><p className="muted">Bu videodan kare alınamadı. Kapağı paylaşım sayfasında siz seçebilirsiniz.</p></>;
  // The very end has no picture in some videos.
  const last = strip ? Math.max(0, strip.duration - 0.1) : 0;
  const part = strip && last > 0 ? (at ?? 0) / last : 0;
  const frame = strip ? Math.round(Math.min(HEIGHT * 1.8, Math.max(40, HEIGHT * strip.ratio))) : 0;
  return (
    <div className="cover-picker">
      <video ref={large} className="cover-large" src={src} muted playsInline preload="auto" onLoadedData={shown} onSeeked={() => !playing && shown()} onEnded={() => watch(false)} aria-label="Kapak önizlemesi" />
      <button className="ghost" onClick={() => watch(!playing)}>{playing ? "Durdur" : "Videoyu izle"}</button>
      <div ref={line} className="cover-strip" style={{ height: HEIGHT }}>
        {strip === null ? <p className="muted">Video açılıyor…</p> : (
          <>
            <div className="cover-film">{strip.frames.map((f, i) => <img key={i} src={f} alt="" draggable={false} />)}</div>
            <div className="cover-window" style={{ width: frame, left: `calc((100% - ${frame}px) * ${part})` }}><canvas ref={(c) => { small.current = c; if (c && c.width === 300) shown(); }} /></div>
            <input
              type="range" min={0} max={STEPS} value={Math.round(part * STEPS)} aria-label="Kapak karesi" aria-valuetext={clock(at ?? 0)}
              style={{ "--frame": `${frame}px` } as React.CSSProperties}
              onChange={(e) => {
                if (playing) watch(false);
                wanted.current = (Number(e.target.value) / STEPS) * last;
                onChange(wanted.current);
                follow();
              }}
            />
          </>
        )}
      </div>
      <p className="muted small">
        {at === null ? "Beyaz çerçeveyi sağa sola kaydırıp kapağı seçin. Dokunmazsanız kapağı site kendisi koyar." : <>Yukarıda gördüğünüz kare kapak olacak ({clock(at)}). <button className="chip" onClick={() => { wanted.current = 0; follow(); onChange(null); }}>Vazgeç</button></>}
      </p>
    </div>
  );
}
