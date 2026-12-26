// Still pictures from a video, made by the browser itself: nothing to install, no AI involved.

function once(video: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(reject), 15_000);
    const ok = () => done(resolve);
    const bad = () => done(reject);
    function done(finish: (value?: never) => void) {
      clearTimeout(timer);
      video.removeEventListener(event, ok);
      video.removeEventListener("error", bad);
      finish();
    }
    video.addEventListener(event, ok);
    video.addEventListener("error", bad);
  });
}

/** Loads the video out of sight, hands it over, and lets go of it. Throws if this browser cannot play it. */
async function withVideo<T>(src: string, use: (video: HTMLVideoElement, seek: (seconds: number) => Promise<void>) => Promise<T>): Promise<T> {
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  try {
    const ready = once(video, "loadeddata");
    video.src = src;
    await ready;
    return await use(video, async (seconds) => {
      const seeked = once(video, "seeked");
      video.currentTime = seconds;
      await seeked;
    });
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

function draw(video: HTMLVideoElement, height = Infinity): HTMLCanvasElement {
  const scale = Math.min(1, height / video.videoHeight);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export interface Strip {
  /** Small pictures, evenly spread over the video, in order. */
  frames: string[];
  duration: number;
  /** Width divided by height. */
  ratio: number;
}

/** The film strip under the cover: small frames that together fill a line of the given width. */
export const filmStrip = (src: string, width: number, height: number): Promise<Strip> => withVideo(src, async (video, seek) => {
  const ratio = video.videoWidth / video.videoHeight;
  const count = Math.min(16, Math.max(4, Math.round(width / (height * ratio))));
  const frames: string[] = [];
  for (let n = 0; n < count; n++) {
    await seek((video.duration * (n + 0.5)) / count);
    frames.push(draw(video, height * 2).toDataURL("image/jpeg", 0.7));
  }
  return { frames, duration: video.duration, ratio };
});

export const FRAME_COUNT = 8;

/** Evenly spread frames, in order. */
export const grabFrames = (src: string, height: number): Promise<Blob[]> => withVideo(src, async (video, seek) => {
  const frames: Blob[] = [];
  for (let n = 1; n <= FRAME_COUNT; n++) {
    await seek((video.duration * (n - 0.5)) / FRAME_COUNT);
    const canvas = draw(video, height);
    frames.push(await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no picture"))), "image/jpeg", 0.9)));
  }
  return frames;
});

/** One frame in full size, as a JPEG data URL. */
export const frameAt = (src: string, seconds: number): Promise<string> => withVideo(src, async (video, seek) => {
  await seek(seconds);
  return draw(video).toDataURL("image/jpeg", 0.9);
});

/** The length of a video in seconds. */
export async function videoLength(src: string): Promise<number> {
  const video = document.createElement("video");
  video.preload = "metadata";
  const ready = once(video, "loadedmetadata");
  video.src = src;
  await ready;
  const { duration } = video;
  video.removeAttribute("src");
  video.load();
  return duration;
}
