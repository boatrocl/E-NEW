// Runs the food recognizer off the main thread. Everything happens in this
// browser: the photo is never uploaded. The model (OpenAI CLIP ViT-B/16, MIT
// license, ONNX build by Xenova) is downloaded once and kept in the browser
// cache by Transformers.js, so it works offline afterwards.
import { AutoProcessor, CLIPVisionModelWithProjection, RawImage, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";

env.allowLocalModels = false;

let ready = null;
let labels, proc, model;

function load() {
  ready ??= (async () => {
    const res = await fetch("/vision/labels.json");
    const L = await res.json();
    const q = Uint8Array.from(atob(L.data), (c) => c.charCodeAt(0));
    labels = { ids: L.ids, dim: L.dim, vec: new Int8Array(q.buffer) };
    const files = {};
    const progress_callback = (p) => {
      if (p.status !== "progress" || !p.total) return;
      files[p.file] = [p.loaded, p.total];
      let a = 0, b = 0;
      for (const [l, t] of Object.values(files)) { a += l; b += t; }
      postMessage({ type: "progress", loaded: a, total: b });
    };
    proc = await AutoProcessor.from_pretrained(L.model, { progress_callback });
    model = await CLIPVisionModelWithProjection.from_pretrained(L.model, { dtype: "q8", device: "wasm", progress_callback });
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

async function classify(blob) {
  await load();
  const image = await RawImage.fromBlob(blob);
  const { image_embeds } = await model(await proc(image));
  const v = image_embeds.data;
  let norm = 0;
  for (let j = 0; j < v.length; j++) norm += v[j] * v[j];
  norm = Math.sqrt(norm) * 127;
  const { ids, dim, vec } = labels;
  let bestNone = -1;
  const dishes = [];
  for (let i = 0; i < ids.length; i++) {
    let d = 0;
    for (let j = 0; j < dim; j++) d += vec[i * dim + j] * v[j];
    d /= norm;
    if (ids[i] === "_none") bestNone = Math.max(bestNone, d);
    else dishes.push([ids[i], d]);
  }
  dishes.sort((a, b) => b[1] - a[1]);
  // softmax with CLIP's logit scale, over dishes only
  const exp = dishes.map(([, d]) => Math.exp(100 * (d - dishes[0][1])));
  const sum = exp.reduce((a, b) => a + b, 0);
  return {
    top: dishes.slice(0, 3).map(([id], i) => ({ id, p: exp[i] / sum })),
    notFood: bestNone > dishes[0][1],
  };
}

onmessage = async ({ data }) => {
  try {
    if (data.type === "load") { await load(); postMessage({ id: data.id, ok: true }); }
    if (data.type === "classify") postMessage({ id: data.id, ok: true, result: await classify(data.blob) });
  } catch (e) {
    postMessage({ id: data.id, ok: false, error: String(e?.message || e) });
  }
};
