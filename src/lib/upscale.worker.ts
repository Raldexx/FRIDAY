import * as ort from 'onnxruntime-web/wasm';
import { enlarge, MODEL_SCALE, type Model } from '@/lib/aiUpscale';
import { resize, upscale } from '@/lib/upscale';

export interface UpscaleJob { pixels: ArrayBuffer; width: number; height: number; scale: number; ai: boolean }
export type UpscaleReply = { progress: number } | { pixels: ArrayBuffer } | { error: string };

const send = (reply: UpscaleReply, transfer: Transferable[] = []) =>
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(reply, transfer);

/** The model ships with the app (public/models), so nothing is downloaded. */
async function loadModel(): Promise<Model> {
  // Threads would need cross-origin isolation, which the window does not have.
  ort.env.wasm.numThreads = 1;
  const url = new URL('/models/realesr-general-x4v3.onnx', self.location.origin).href;
  const session = await ort.InferenceSession.create(url);
  return async (rgb, width, height) => {
    const result = await session.run({ input: new ort.Tensor('float32', rgb, [1, 3, height, width]) });
    return result.output.data as Float32Array;
  };
}

async function withAi(src: Uint8ClampedArray, width: number, height: number, scale: number): Promise<Uint8ClampedArray> {
  const big = await enlarge(src, width, height, await loadModel(), p => send({ progress: p * 0.95 }));
  // The model always gives ×4; smaller factors are shrunk from that.
  const out = scale === MODEL_SCALE ? big : resize(big, width * MODEL_SCALE, height * MODEL_SCALE, width * scale, height * scale);
  // The model knows colour only, so transparency is enlarged the ordinary way.
  if (src.some((v, i) => i % 4 === 3 && v < 255)) {
    const soft = resize(src, width, height, width * scale, height * scale);
    for (let i = 3; i < out.length; i += 4) out[i] = soft[i];
  }
  return out;
}

self.onmessage = async (e: MessageEvent<UpscaleJob>) => {
  const { pixels, width, height, scale, ai } = e.data;
  try {
    const src = new Uint8ClampedArray(pixels);
    const out = ai
      ? await withAi(src, width, height, scale)
      : upscale(src, width, height, scale, progress => send({ progress }));
    send({ pixels: out.buffer as ArrayBuffer }, [out.buffer as ArrayBuffer]);
  } catch (err) {
    send({ error: err instanceof Error ? err.message : String(err) });
  }
};
