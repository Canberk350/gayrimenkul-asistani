// Still pictures from a video, made by the browser itself: nothing to install, no AI involved.
export const FRAME_COUNT = 8;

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

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no picture"))), "image/jpeg", quality));

/** Evenly spread frames, in order. Throws if this browser cannot play the video. */
export async function grabFrames(src: string, height = Infinity): Promise<Blob[]> {
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  try {
    const ready = once(video, "loadeddata");
    video.src = src;
    await ready;
    const frames: Blob[] = [];
    for (let n = 1; n <= FRAME_COUNT; n++) {
      const seeked = once(video, "seeked");
      video.currentTime = (video.duration * (n - 0.5)) / FRAME_COUNT;
      await seeked;
      const scale = Math.min(1, height / video.videoHeight);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(await toJpeg(canvas, 0.9));
    }
    return frames;
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

/** The frames side by side with their numbers, as one small picture for the AI. */
export async function contactSheet(frames: Blob[]): Promise<File> {
  const images = await Promise.all(frames.map((f) => createImageBitmap(f)));
  const { width, height } = images[0];
  const canvas = document.createElement("canvas");
  canvas.width = width * 4;
  canvas.height = height * Math.ceil(images.length / 4);
  const g = canvas.getContext("2d")!;
  g.font = "bold 40px sans-serif";
  images.forEach((image, i) => {
    const x = (i % 4) * width;
    const y = Math.floor(i / 4) * height;
    g.drawImage(image, x, y);
    g.fillStyle = "#000";
    g.fillRect(x, y, 48, 52);
    g.fillStyle = "#fff";
    g.fillText(String(i + 1), x + 12, y + 40);
  });
  return new File([await toJpeg(canvas, 0.8)], "video-kareleri.jpg", { type: "image/jpeg" });
}

export const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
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
