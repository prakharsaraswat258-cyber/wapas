// Photo processing on the phone, before anything is uploaded. The photo is
// drawn to a canvas and re-encoded as JPEG, which drops every EXIF field
// (GPS, camera, time) because a canvas holds pixels only. The original file
// is never uploaded or stored. Supabase image transformations aren't on the
// free plan, so the 480 px thumbnail is made here too.

export const FULL_MAX_EDGE = 1600;
export const THUMB_MAX_EDGE = 480;
export const TARGET_BYTES = 400 * 1024;
const FULL_QUALITIES = [0.8, 0.72, 0.64, 0.56, 0.48];
const THUMB_QUALITY = 0.75;

export type ProcessedPhoto = { full: Blob; thumb: Blob };

/** Scales a size down (never up) so its long edge is at most maxEdge. */
export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= maxEdge) return { width: Math.round(width), height: Math.round(height) };
  const scale = maxEdge / long;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

type Source = { image: CanvasImageSource; width: number; height: number; release: () => void };

async function sourceFromBlob(blob: Blob): Promise<Source> {
  // createImageBitmap applies the EXIF orientation, so the pixels come out upright.
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
      return { image: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch {
      // Fall through to an <img>, which some older browsers decode better.
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { image: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function sourceFromVideo(video: HTMLVideoElement): Source {
  return { image: video, width: video.videoWidth, height: video.videoHeight, release: () => {} };
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Couldn't encode the photo."))),
      "image/jpeg",
      quality,
    );
  });
}

function draw(source: Source, maxEdge: number): HTMLCanvasElement {
  const size = fitWithin(source.width, source.height, maxEdge);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't prepare the photo.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source.image, 0, 0, size.width, size.height);
  return canvas;
}

async function encode(source: Source): Promise<ProcessedPhoto> {
  if (!source.width || !source.height) throw new Error("The photo is empty.");
  const fullCanvas = draw(source, FULL_MAX_EDGE);
  let full = await toJpeg(fullCanvas, FULL_QUALITIES[0]);
  // Lower the quality step by step until it's under the target size.
  for (const quality of FULL_QUALITIES.slice(1)) {
    if (full.size <= TARGET_BYTES) break;
    full = await toJpeg(fullCanvas, quality);
  }
  const thumb = await toJpeg(draw(source, THUMB_MAX_EDGE), THUMB_QUALITY);
  return { full, thumb };
}

/** A photo from the camera viewfinder (the current video frame). */
export async function processVideoFrame(video: HTMLVideoElement): Promise<ProcessedPhoto> {
  return encode(sourceFromVideo(video));
}

/** A photo from the file input or gallery. */
export async function processPhotoFile(file: Blob): Promise<ProcessedPhoto> {
  const source = await sourceFromBlob(file);
  try {
    return await encode(source);
  } finally {
    source.release();
  }
}
