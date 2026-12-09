// Subject cut-out in the browser: MediaPipe selfie segmentation (multiclass model: hair, face,
// body, clothes vs background). Gives a soft person matte per frame, smoothed over time.
import type { ImageSegmenter } from '@mediapipe/tasks-vision';

const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
const WASM = '/mp';

const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite';
type Fileset = Awaited<ReturnType<typeof import('@mediapipe/tasks-vision').FilesetResolver.forVisionTasks>>;
let filesP: Promise<Fileset> | null = null;
const fileset = () => (filesP ??= import('@mediapipe/tasks-vision').then((m) => m.FilesetResolver.forVisionTasks(WASM)));

const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

/** Point between the eyes (0..1 of the frame) from MediaPipe's face detector, largest face wins. */
export async function findFace(src: string): Promise<{ x: number; y: number } | null> {
  try {
    const { FaceDetector } = await import('@mediapipe/tasks-vision');
    const det = await FaceDetector.createFromOptions(await fileset(), { baseOptions: { modelAssetPath: FACE_MODEL, delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: 0.4 });
    const img = await loadImg(src);
    const res = det.detect(img);
    det.close();
    const d = [...res.detections].sort((a, b) => (b.boundingBox?.width ?? 0) * (b.boundingBox?.height ?? 0) - (a.boundingBox?.width ?? 0) * (a.boundingBox?.height ?? 0))[0];
    if (!d) return null;
    const kp = d.keypoints;
    if (kp && kp.length >= 2) return { x: (kp[0].x + kp[1].x) / 2, y: (kp[0].y + kp[1].y) / 2 };
    const b = d.boundingBox;
    return b ? { x: (b.originX + b.width / 2) / img.naturalWidth, y: (b.originY + b.height * 0.42) / img.naturalHeight } : null;
  } catch (e) { console.warn('face detector unavailable', e); return null; }
}

let seg: ImageSegmenter | null = null;
let loading: Promise<boolean> | null = null;
export type SegState = 'idle' | 'loading' | 'ready' | 'failed';
let state: SegState = 'idle';
const listeners = new Set<(s: SegState) => void>();
const setState = (s: SegState) => { state = s; listeners.forEach((f) => f(s)); };
export const segState = () => state;
export const onSegState = (f: (s: SegState) => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export function loadSegmenter(): Promise<boolean> {
  if (loading) return loading;
  setState('loading');
  loading = (async () => {
    try {
      const { ImageSegmenter } = await import('@mediapipe/tasks-vision');
      const files = await fileset();
      const make = (delegate: 'GPU' | 'CPU') => ImageSegmenter.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false,
      });
      try { seg = await make('GPU'); } catch { seg = await make('CPU'); }
      setState('ready');
      return true;
    } catch (e) {
      console.warn('Subject cut-out unavailable', e);
      setState('failed');
      return false;
    }
  })();
  return loading;
}

// The model works at 256x256. We hand it the frame already shrunk to that size: given a full
// 1080x1920 (or 2560 px) frame, MediaPipe returns a full-size mask, and reading that back and
// shaping it in JS was most of the cut-out's cost per export frame. The model's 256 output is
// upscaled here to a grid of at most MATTE_LONG px *before* the edge ramp, which keeps edges as
// crisp as the full-size mask did (ramping at 256 and stretching would soften hair). The caller
// stretches the matte canvas over the source frame.
const S = 256;
const MATTE_LONG = 960;
let segIn: HTMLCanvasElement | null = null;
let maskCanvas: HTMLCanvasElement | null = null;
let prev: Float32Array | null = null;
let prevKey = -1;

const sizeOf = (img: CanvasImageSource): [number, number] => {
  const v = img as HTMLVideoElement & VideoFrame & HTMLImageElement;
  if (v.videoWidth) return [v.videoWidth, v.videoHeight];
  if (v.displayWidth) return [v.displayWidth, v.displayHeight];
  if (v.naturalWidth) return [v.naturalWidth, v.naturalHeight];
  return [Number(v.width) || S, Number(v.height) || S];
};

/** Bilinear resize of a w x h float grid to uw x uh (pixel-centre aligned, like canvas smoothing). */
function upscale(src: Float32Array, w: number, h: number, uw: number, uh: number): Float32Array {
  const out = new Float32Array(uw * uh);
  const sx = w / uw, sy = h / uh;
  for (let y = 0; y < uh; y++) {
    const fy = Math.min(h - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), wy = fy - y0;
    const r0 = y0 * w, r1 = y1 * w;
    for (let x = 0; x < uw; x++) {
      const fx = Math.min(w - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), wx = fx - x0;
      const a = src[r0 + x0] + (src[r0 + x1] - src[r0 + x0]) * wx;
      const b = src[r1 + x0] + (src[r1 + x1] - src[r1 + x0]) * wx;
      out[y * uw + x] = a + (b - a) * wy;
    }
  }
  return out;
}

/** Person matte for a frame. `key` = source time; consecutive keys are blended to stop flicker. */
export function personMask(img: CanvasImageSource, key: number): HTMLCanvasElement | null {
  if (!seg) return null;
  if (key === prevKey && maskCanvas && prev) return maskCanvas;
  const [iw, ih] = sizeOf(img);
  if (!segIn) { segIn = document.createElement('canvas'); segIn.width = segIn.height = S; }
  let res;
  try {
    segIn.getContext('2d')!.drawImage(img, 0, 0, S, S);
    res = seg.segment(segIn);
  } catch { return null; }
  const masks = res.confidenceMasks;
  if (!masks?.length) { res.close?.(); return null; }
  const bg = masks[0].getAsFloat32Array();
  const w = masks[0].width, h = masks[0].height;
  const cur = new Float32Array(w * h);
  for (let i = 0; i < cur.length; i++) cur[i] = 1 - bg[i];
  res.close?.();
  // Blending and bilinear upscaling are both linear, so blending at model size matches blending after.
  const near = prev && prev.length === cur.length && Math.abs(key - prevKey) < 0.12 && key !== prevKey;
  if (near) for (let i = 0; i < cur.length; i++) cur[i] = cur[i] * 0.6 + prev![i] * 0.4;
  if (key !== prevKey) { prev = cur; prevKey = key; }
  const k = Math.min(1, MATTE_LONG / Math.max(iw, ih));
  const uw = Math.max(1, Math.round(iw * k)), uh = Math.max(1, Math.round(ih * k));
  const up = uw === w && uh === h ? cur : upscale(cur, w, h, uw, uh);
  if (!maskCanvas) { maskCanvas = document.createElement('canvas'); }
  if (maskCanvas.width !== uw || maskCanvas.height !== uh) { maskCanvas.width = uw; maskCanvas.height = uh; }
  const g = maskCanvas.getContext('2d')!;
  const id = g.createImageData(uw, uh);
  for (let i = 0; i < up.length; i++) {
    const v = up[i];
    const a = v <= 0.32 ? 0 : v >= 0.68 ? 1 : (v - 0.32) / 0.36;
    id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255;
    id.data[i * 4 + 3] = Math.round(a * a * (3 - 2 * a) * 255);
  }
  g.putImageData(id, 0, 0);
  return maskCanvas;
}
export const MASK_SIZE = S;
export function resetMaskHistory() { prev = null; prevKey = -1; }
