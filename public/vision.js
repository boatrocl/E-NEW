// Promise wrapper around vision-worker.js.
const MODEL_FLAG = "enew.visionReady";
export const MODEL_MB = 85;

let worker = null;
let seq = 0;
const pending = new Map();
let onProgress = null;

function call(msg) {
  worker ??= new Worker("/vision-worker.js", { type: "module" });
  worker.onmessage = ({ data }) => {
    if (data.type === "progress") return onProgress?.(data.loaded, data.total);
    const p = pending.get(data.id);
    if (!p) return;
    pending.delete(data.id);
    data.ok ? p.resolve(data.result) : p.reject(new Error(data.error));
  };
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    worker.postMessage({ ...msg, id });
  });
}

// true once the model has been downloaded on this device
export const modelCached = () => localStorage.getItem(MODEL_FLAG) === "1";

export async function recognize(blob, progress) {
  onProgress = progress;
  const result = await call({ type: "classify", blob });
  localStorage.setItem(MODEL_FLAG, "1");
  return result;
}
