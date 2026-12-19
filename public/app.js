import { FOODS, CATEGORIES, POPULAR, portionsFor, searchFoods } from "./foods.js";
import { icon, catIcon } from "./icons.js";

/* ================= state ================= */
const STORE_KEY = "enew.v1";
const state = load();
let viewDate = todayKey();
let aiReady = false;

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && s.days) return { goal: 2000, recent: [], ...s };
  } catch {}
  return { goal: 2000, days: {}, recent: [] };
}
function save() { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }

function todayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function shiftDay(key, delta) {
  const [y, m, d] = key.split("-").map(Number);
  return todayKey(new Date(y, m - 1, d + delta));
}
const entries = () => state.days[viewDate] || [];
const fmt = (n) => Math.round(n).toLocaleString("en-US");
const r1 = (n) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
function dayLabel(key) {
  const t = todayKey();
  if (key === t) return "วันนี้";
  if (key === shiftDay(t, -1)) return "เมื่อวาน";
  const [, m, d] = key.split("-").map(Number);
  return `${d} ${TH_MONTHS[m - 1]}`;
}

function mealOf(ts) {
  const h = new Date(ts).getHours() + new Date(ts).getMinutes() / 60;
  if (h >= 4 && h < 10.5) return "เช้า";
  if (h >= 10.5 && h < 15) return "กลางวัน";
  if (h >= 15 && h < 21) return "เย็น";
  return "มื้อดึก";
}
const MEAL_ORDER = ["เช้า", "กลางวัน", "เย็น", "มื้อดึก"];

/* ================= static icons ================= */
$("brandIcon").innerHTML = icon("bowl", 32);
$("prevDay").innerHTML = icon("left", 24);
$("nextDay").innerHTML = icon("right", 24);
$("goalIcon").innerHTML = icon("target", 16);
$("sheetClose").innerHTML = icon("close", 20);
$("sheetBack").innerHTML = icon("left", 20);
document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon, 24)));

/* ================= render ================= */
function render() {
  const list = entries();
  const tot = list.reduce((a, e) => ({ kcal: a.kcal + e.kcal, p: a.p + e.p, c: a.c + e.c, f: a.f + e.f }), { kcal: 0, p: 0, c: 0, f: 0 });
  const goal = state.goal;
  const remain = goal - tot.kcal;
  const over = remain < 0;

  $("dayLabel").textContent = dayLabel(viewDate);
  $("nextDay").disabled = viewDate >= todayKey();
  $("logTitle").textContent = viewDate === todayKey() ? "มื้อของวันนี้" : `มื้อของ${dayLabel(viewDate)}`;

  $("remainLabel").textContent = over ? "เกินเป้ามาแล้ว" : "เหลือกินได้อีก";
  $("remainNum").textContent = fmt(Math.abs(remain));
  document.querySelector(".summary").classList.toggle("over", over);
  $("eatenNum").textContent = fmt(tot.kcal);
  $("goalNum").textContent = fmt(goal);

  // energy bar: 20 blocks
  const ratio = tot.kcal / goal;
  const filled = Math.min(20, Math.round(ratio * 20));
  const hp = $("hpBar");
  hp.className = "hp" + (over ? " over" : ratio > 0.85 ? " warn" : "");
  hp.setAttribute("aria-valuemax", goal);
  hp.setAttribute("aria-valuenow", Math.round(tot.kcal));
  hp.innerHTML = Array.from({ length: 20 }, (_, i) => `<i class="${i < filled ? "on" : ""}"></i>`).join("");

  // macro targets from goal: 20% protein, 50% carbs, 30% fat
  const tgt = { p: (goal * 0.2) / 4, c: (goal * 0.5) / 4, f: (goal * 0.3) / 9 };
  const macro = (name, key, color) => {
    const pct = Math.min(100, (tot[key] / tgt[key]) * 100);
    return `<div class="macro"><div class="m-name">${name}</div>
      <div class="m-val">${fmt(tot[key])}<small>/${fmt(tgt[key])}g</small></div>
      <div class="mbar"><i style="width:${pct}%;background:${color}"></i></div></div>`;
  };
  $("macros").innerHTML = macro("โปรตีน", "p", "var(--red)") + macro("คาร์บ", "c", "var(--blue)") + macro("ไขมัน", "f", "var(--yellow)");

  // log grouped by meal
  if (!list.length) {
    $("logList").innerHTML = `<div class="empty">${icon("bowl", 64)}<div>ยังไม่ได้บันทึกอะไรเลย<br>กด <b>ถ่ายรูปอาหาร</b> หรือ <b>เลือกเมนู</b> ได้เลย</div></div>`;
  } else {
    const groups = {};
    list.forEach((e) => (groups[mealOf(e.t)] ||= []).push(e));
    $("logList").innerHTML = MEAL_ORDER.filter((m) => groups[m]).map((m) => {
      const sum = groups[m].reduce((a, e) => a + e.kcal, 0);
      return `<div class="meal"><div class="meal-head"><span>${m}</span><span class="num">${fmt(sum)} kcal</span></div>
        ${groups[m].map((e) => `
          <div class="entry">
            <div class="entry-ico">${catIcon(e.cat, 24)}</div>
            <div><div class="entry-name">${esc(e.name)}</div><div class="entry-sub">${esc(e.label)}${e.src === "ai" ? " · จากรูป" : ""}</div></div>
            <div class="entry-kcal num">${fmt(e.kcal)}<small> kcal</small></div>
            <button class="icon-btn" data-del="${e.id}" aria-label="ลบ ${esc(e.name)}">${icon("close", 16)}</button>
          </div>`).join("")}
      </div>`;
    }).join("");
  }

  // quick add: recent foods, else popular
  const ids = [...new Set([...state.recent, ...POPULAR])].slice(0, 8);
  const quick = ids.map((id) => FOODS.find((f) => f.id === id)).filter(Boolean);
  $("quickChips").innerHTML = quick.map((f) => `<button class="chip" data-food="${f.id}">${catIcon(f.cat, 16)}${esc(f.name)}</button>`).join("");
  $("quickWrap").querySelector(".mini-title").textContent = state.recent.length ? "กินบ่อย แตะเพื่อเพิ่มเร็วๆ" : "เมนูยอดนิยม แตะเพื่อเพิ่มเร็วๆ";

  // photo button badge
  const pb = $("photoBtn");
  pb.querySelector(".badge")?.remove();
  if (!aiReady) pb.insertAdjacentHTML("beforeend", `<span class="badge">AI ปิด</span>`);
}

/* ================= entries ================= */
function addEntry(e) {
  const t = viewDate === todayKey() ? Date.now() : new Date(viewDate + "T12:00").getTime();
  const entry = { id: Math.random().toString(36).slice(2, 10), t, ...e, kcal: Math.round(e.kcal), p: r1(e.p), c: r1(e.c), f: r1(e.f) };
  (state.days[viewDate] ||= []).push(entry);
  if (e.foodId) state.recent = [e.foodId, ...state.recent.filter((x) => x !== e.foodId)].slice(0, 12);
  save();
  render();
}

function removeEntry(id) {
  const list = entries();
  const idx = list.findIndex((e) => e.id === id);
  if (idx < 0) return;
  const [removed] = list.splice(idx, 1);
  save();
  render();
  toast(`ลบ ${removed.name} แล้ว`, "เลิกทำ", () => {
    list.splice(idx, 0, removed);
    state.days[viewDate] = list;
    save();
    render();
  });
}

/* ================= sheet ================= */
const sheet = { stack: [] };
function openSheet(title, renderFn, { push = false } = {}) {
  if (!push) sheet.stack = [];
  sheet.stack.push({ title, renderFn });
  drawSheet();
  $("sheetBackdrop").hidden = false;
  document.body.style.overflow = "hidden";
}
function drawSheet() {
  const top = sheet.stack[sheet.stack.length - 1];
  $("sheetTitle").textContent = top.title;
  $("sheetBack").hidden = sheet.stack.length < 2;
  const body = $("sheetBody");
  body.innerHTML = "";
  body.scrollTop = 0;
  top.renderFn(body);
}
function closeSheet() {
  $("sheetBackdrop").hidden = true;
  document.body.style.overflow = "";
  sheet.stack = [];
}
$("sheetClose").onclick = closeSheet;
$("sheetBack").onclick = () => { sheet.stack.pop(); drawSheet(); };
$("sheetBackdrop").addEventListener("click", (e) => { if (e.target.id === "sheetBackdrop") closeSheet(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("sheetBackdrop").hidden) closeSheet(); });

/* ---------- search ---------- */
function openSearch(initialQuery = "", push = false) {
  let query = initialQuery;
  let cat = null;
  openSheet("เลือกเมนู", (body) => {
    body.innerHTML = `
      <label class="field">${icon("search", 20)}<input id="q" type="search" placeholder="พิมพ์ชื่ออาหาร เช่น ก๋วยเตี๋ยว" autocomplete="off" enterkeyhint="search" value="${esc(query)}"></label>
      <div class="chips scroll" id="cats">${CATEGORIES.map((c) => `<button class="chip${cat === c.id ? " on" : ""}" data-cat="${c.id}">${catIcon(c.id, 16)}${c.label}</button>`).join("")}</div>
      <div id="results"></div>`;
    const q = body.querySelector("#q");
    const results = body.querySelector("#results");

    const row = (f) => `<button class="food-row" data-food="${f.id}">
        <span class="entry-ico">${catIcon(f.cat, 24)}</span>
        <span><span class="entry-name">${esc(f.name)}</span><br><span class="entry-sub">1 ${f.unit}</span></span>
        <span class="entry-kcal num">${fmt(f.kcal)}<small> kcal</small></span></button>`;
    const customBtn = (name) => `<p class="center"><button class="text-btn" id="customBtn">ไม่เจอเมนูนี้? กรอกเองแบบง่ายๆ</button></p>`;

    const draw = () => {
      let html = "";
      if (query.trim()) {
        const found = searchFoods(query).filter((f) => !cat || f.cat === cat);
        html = found.length
          ? `<div class="food-list">${found.slice(0, 30).map(row).join("")}</div>`
          : `<div class="empty">${icon("search", 48)}<div>ไม่เจอ "${esc(query)}"</div></div>`;
      } else if (cat) {
        html = `<div class="food-list">${FOODS.filter((f) => f.cat === cat).map(row).join("")}</div>`;
      } else {
        const recent = state.recent.slice(0, 5).map((id) => FOODS.find((f) => f.id === id)).filter(Boolean);
        if (recent.length) html += `<div class="list-label">ล่าสุด</div><div class="food-list">${recent.map(row).join("")}</div>`;
        const pop = POPULAR.map((id) => FOODS.find((f) => f.id === id)).filter((f) => !recent.includes(f));
        html += `<div class="list-label">ยอดนิยม</div><div class="food-list">${pop.map(row).join("")}</div>`;
      }
      results.innerHTML = html + customBtn();
      results.querySelector("#customBtn").onclick = () => openCustom(query.trim());
    };

    q.addEventListener("input", () => { query = q.value; draw(); });
    body.querySelector("#cats").addEventListener("click", (e) => {
      const b = e.target.closest("[data-cat]");
      if (!b) return;
      cat = cat === b.dataset.cat ? null : b.dataset.cat;
      body.querySelectorAll("#cats .chip").forEach((c) => c.classList.toggle("on", c.dataset.cat === cat));
      draw();
    });
    results.addEventListener("click", (e) => {
      const b = e.target.closest("[data-food]");
      if (b) openPortion(FOODS.find((f) => f.id === b.dataset.food), true);
    });
    draw();
    if (matchMedia("(hover: hover)").matches) setTimeout(() => q.focus(), 50);
  }, { push });
}

/* ---------- portion picker ---------- */
function openPortion(food, push = false) {
  const opts = portionsFor(food);
  let sel = 1;
  openSheet("ปริมาณที่กิน", (body) => {
    const draw = () => {
      const o = opts[sel];
      body.innerHTML = `
        <div class="pick-head"><div class="pick-ico">${catIcon(food.cat, 40)}</div>
          <div><div class="pick-name">${esc(food.name)}</div><div class="pick-hint">กินไปประมาณเท่าไหร่?</div></div></div>
        <div class="portions">${opts.map((p, i) => `
          <button class="portion${i === sel ? " on" : ""}" data-i="${i}">
            <span class="p-label">${p.label}</span>
            <span class="p-kcal">${fmt(food.kcal * p.m)}<small> kcal</small></span>
          </button>`).join("")}</div>
        <div class="macro-line">โปรตีน ${r1(food.p * o.m)}g · คาร์บ ${r1(food.c * o.m)}g · ไขมัน ${r1(food.f * o.m)}g</div>
        <div class="sheet-foot"><button class="btn btn-green btn-block" id="addIt">${icon("plus", 20)}<span>เพิ่ม ${fmt(food.kcal * o.m)} kcal</span></button></div>`;
      body.querySelectorAll(".portion").forEach((b) => (b.onclick = () => { sel = +b.dataset.i; draw(); }));
      body.querySelector("#addIt").onclick = () => {
        addEntry({ name: food.name, label: o.label, cat: food.cat, foodId: food.id, src: "db", kcal: food.kcal * o.m, p: food.p * o.m, c: food.c * o.m, f: food.f * o.m });
        closeSheet();
        toast(`เพิ่ม ${food.name} แล้ว`);
      };
    };
    draw();
  }, { push });
}

/* ---------- custom entry ---------- */
function openCustom(name = "") {
  openSheet("กรอกเอง", (body) => {
    body.innerHTML = `
      <div class="form-grid">
        <label class="form-label" for="cName">ชื่ออาหาร</label>
        <div class="field"><input id="cName" value="${esc(name)}" placeholder="เช่น ข้าวผัดปู"></div>
        <label class="form-label" for="cKcal">กี่แคลอรี (ถ้ารู้)</label>
        <div class="field"><input id="cKcal" type="number" inputmode="numeric" min="0" placeholder="เช่น 450"><span class="num">kcal</span></div>
        <p class="center"><button class="text-btn" id="more">+ ใส่โปรตีน / คาร์บ / ไขมัน (ไม่บังคับ)</button></p>
        <div class="row2" id="macroFields" hidden>
          ${[["cP", "โปรตีน"], ["cC", "คาร์บ"], ["cF", "ไขมัน"]].map(([id, l]) => `<div><label class="form-label" for="${id}">${l} g</label><div class="field"><input id="${id}" type="number" inputmode="decimal" min="0" placeholder="0"></div></div>`).join("")}
        </div>
      </div>
      <div class="sheet-foot"><button class="btn btn-green btn-block" id="saveC">${icon("check", 20)}<span>บันทึก</span></button></div>`;
    body.querySelector("#more").onclick = (e) => { body.querySelector("#macroFields").hidden = false; e.target.remove(); };
    body.querySelector("#saveC").onclick = () => {
      const n = body.querySelector("#cName").value.trim();
      const k = parseFloat(body.querySelector("#cKcal").value);
      if (!n) return body.querySelector("#cName").focus();
      if (!(k >= 0)) return body.querySelector("#cKcal").focus();
      const v = (id) => parseFloat(body.querySelector(id).value) || 0;
      addEntry({ name: n, label: "กรอกเอง", cat: "dish", src: "custom", kcal: k, p: v("#cP"), c: v("#cC"), f: v("#cF") });
      closeSheet();
      toast(`เพิ่ม ${n} แล้ว`);
    };
    setTimeout(() => body.querySelector(name ? "#cKcal" : "#cName").focus(), 50);
  }, { push: true });
}

/* ---------- goal ---------- */
function openGoal() {
  const choices = [1200, 1500, 1800, 2000, 2200, 2500, 2800, 3000, 3500];
  openSheet("เป้าหมายต่อวัน", (body) => {
    body.innerHTML = `
      <div class="goal-grid">${choices.map((g) => `<button class="portion${g === state.goal ? " on" : ""}" data-g="${g}"><span class="p-kcal">${fmt(g)}</span><span class="p-label">kcal</span></button>`).join("")}</div>
      <div class="goal-note">ไม่แน่ใจ? ผู้หญิงทั่วไปประมาณ 1,800<br>ผู้ชายทั่วไปประมาณ 2,200 kcal ต่อวัน</div>`;
    body.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => {
      state.goal = +b.dataset.g;
      save();
      render();
      closeSheet();
      toast(`ตั้งเป้า ${fmt(state.goal)} kcal แล้ว`);
    }));
  });
}

/* ---------- photo ---------- */
function openNoAi() {
  openSheet("ถ่ายรูปอาหาร", (body) => {
    body.innerHTML = `
      <div class="notice">ตอนนี้ยังไม่ได้เชื่อม AI วิเคราะห์รูป<br>ใส่ API key ในไฟล์ <code>.env</code> ของโปรเจกต์ แล้วรีสตาร์ตเซิร์ฟเวอร์ ปุ่มนี้จะใช้ได้ทันที</div>
      <button class="btn btn-secondary btn-block" id="goSearch">${icon("search", 20)}<span>เลือกเมนูเองแทน</span></button>`;
    body.querySelector("#goSearch").onclick = () => openSearch();
  });
}

$("photoBtn").onclick = () => (aiReady ? $("fileInput").click() : openNoAi());
$("fileInput").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  let dataUrl;
  try {
    dataUrl = await shrink(file);
  } catch {
    return toast("เปิดรูปนี้ไม่ได้ ลองรูปอื่นนะ");
  }
  analyzePhoto(dataUrl);
});

function shrink(file, max = 1024) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

const ERR_TEXT = {
  no_key: "ยังไม่ได้ใส่ API key",
  bad_key: "API key ไม่ถูกต้อง ลองตรวจไฟล์ .env อีกครั้ง",
  rate_limited: "ส่งรูปถี่ไป รอสักครู่แล้วลองใหม่",
  offline: "เชื่อมต่อ AI ไม่ได้ เช็กอินเทอร์เน็ต",
  refused: "AI วิเคราะห์รูปนี้ไม่ได้",
};

function analyzePhoto(dataUrl) {
  const photo = `<div class="photo-wrap"><img src="${dataUrl}" alt="รูปอาหารที่เลือก"></div>`;
  let cached = null; // keep the result so going "back" does not re-send the photo
  openSheet("ผลจากรูป", async (body) => {
    if (cached) return showAiResult(body, photo, cached);
    body.innerHTML = photo.replace("</div>", `<div class="scan-line"></div></div>`) +
      `<div class="loading"><div class="loader"><i></i><i></i><i></i></div><div>กำลังดูว่าเป็นอาหารอะไร...</div></div>`;
    let data;
    try {
      const res = await fetch("/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image: dataUrl }) });
      data = await res.json();
      if (!res.ok) throw new Error(data.error || "error");
      cached = data;
    } catch (err) {
      if (!body.isConnected || $("sheetBackdrop").hidden) return;
      body.innerHTML = photo + `<div class="notice">${ERR_TEXT[err.message] || "วิเคราะห์ไม่สำเร็จ ลองใหม่อีกครั้ง"}</div>
        <div class="stack"><button class="btn btn-primary btn-block" id="retry">${icon("camera", 20)}<span>ลองรูปใหม่</span></button>
        <button class="btn btn-ghost btn-block" id="manual">${icon("search", 20)}<span>เลือกเมนูเอง</span></button></div>`;
      body.querySelector("#retry").onclick = () => { closeSheet(); $("fileInput").click(); };
      body.querySelector("#manual").onclick = () => openSearch();
      return;
    }
    if (!body.isConnected || $("sheetBackdrop").hidden) return;
    showAiResult(body, photo, data);
  });
}

const SIZES = [{ l: "ครึ่ง", m: 0.5 }, { l: "ตามรูป", m: 1 }, { l: "พิเศษ", m: 1.5 }, { l: "2 เท่า", m: 2 }];
const CONF = { high: "มั่นใจ", medium: "น่าจะใช่", low: "ไม่ค่อยแน่ใจ" };

function guessCat(name) {
  const hit = searchFoods(name)[0];
  if (hit) return hit.cat;
  if (/ก๋วยเตี๋ยว|บะหมี่|เส้น|ผัดไทย|ขนมจีน/.test(name)) return "noodle";
  if (/ข้าว|โจ๊ก/.test(name)) return "rice";
  if (/ชา|กาแฟ|นม|น้ำ/.test(name)) return "drink";
  return "dish";
}

function showAiResult(body, photo, data) {
  if (!data.is_food || !data.items?.length) {
    body.innerHTML = photo + `<div class="notice">ไม่เจออาหารในรูปนี้ ลองถ่ายให้เห็นจานชัดๆ อีกครั้ง</div>
      <div class="stack"><button class="btn btn-primary btn-block" id="retry">${icon("camera", 20)}<span>ถ่ายใหม่</span></button>
      <button class="btn btn-ghost btn-block" id="manual">${icon("search", 20)}<span>เลือกเมนูเอง</span></button></div>`;
    body.querySelector("#retry").onclick = () => { closeSheet(); $("fileInput").click(); };
    body.querySelector("#manual").onclick = () => openSearch("", true);
    return;
  }
  const items = data.items.map((it) => ({ ...it, m: 1, on: true }));
  const draw = () => {
    const total = items.filter((i) => i.on).reduce((a, i) => a + i.kcal * i.m, 0);
    body.innerHTML = photo + `
      <div class="ai-list">${items.map((it, idx) => `
        <div class="ai-item${it.on ? "" : " off"}">
          <div class="ai-top">
            <div><div class="ai-name">${esc(it.name_th)}<span class="conf ${it.confidence}">${CONF[it.confidence] || ""}</span></div>
              <div class="ai-portion">${esc(it.portion_th)}${it.grams ? ` · ~${fmt(it.grams * it.m)} g` : ""}</div></div>
            <div class="ai-kcal">${fmt(it.kcal * it.m)}<small> kcal</small></div>
          </div>
          <div class="ai-macros">
            <div><span>โปรตีน</span><b>${r1(it.protein_g * it.m)}g</b></div>
            <div><span>คาร์บ</span><b>${r1(it.carbs_g * it.m)}g</b></div>
            <div><span>ไขมัน</span><b>${r1(it.fat_g * it.m)}g</b></div>
          </div>
          <div class="ai-sizes">
            ${SIZES.map((s) => `<button class="chip${it.m === s.m && it.on ? " on" : ""}" data-i="${idx}" data-m="${s.m}">${s.l}</button>`).join("")}
            <button class="chip${it.on ? "" : " on"}" data-i="${idx}" data-off="1">ไม่ได้กิน</button>
          </div>
        </div>`).join("")}</div>
      ${data.note_th ? `<p class="entry-sub center">${esc(data.note_th)}</p>` : ""}
      <div class="ai-total"><span>รวม</span><span><b class="num">${fmt(total)}</b> kcal</span></div>
      <div class="sheet-foot stack">
        <button class="btn btn-green btn-block" id="saveAi" ${total <= 0 && !items.some((i) => i.on) ? "disabled" : ""}>${icon("check", 20)}<span>บันทึกมื้อนี้</span></button>
        <button class="text-btn" id="wrong">ไม่ใช่เมนูนี้? เลือกเอง</button>
      </div>`;
    body.querySelectorAll(".ai-sizes .chip").forEach((b) => (b.onclick = () => {
      const it = items[+b.dataset.i];
      if (b.dataset.off) it.on = !it.on;
      else { it.m = +b.dataset.m; it.on = true; }
      draw();
    }));
    body.querySelector("#saveAi").onclick = () => {
      const chosen = items.filter((i) => i.on);
      chosen.forEach((it) => addEntry({
        name: it.name_th,
        label: it.m === 1 ? it.portion_th : `${it.portion_th} (${SIZES.find((s) => s.m === it.m).l})`,
        cat: guessCat(it.name_th), src: "ai",
        kcal: it.kcal * it.m, p: it.protein_g * it.m, c: it.carbs_g * it.m, f: it.fat_g * it.m,
      }));
      closeSheet();
      toast(`บันทึก ${chosen.length} รายการแล้ว`);
    };
    body.querySelector("#wrong").onclick = () => openSearch(items[0].name_th.slice(0, 8), true);
  };
  draw();
}

/* ================= toast ================= */
let toastTimer;
function toast(msg, actionLabel, action) {
  const t = $("toast");
  t.innerHTML = `<span>${esc(msg)}</span>` + (actionLabel ? `<button>${esc(actionLabel)}</button>` : "");
  t.hidden = false;
  if (actionLabel) t.querySelector("button").onclick = () => { action(); t.hidden = true; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), actionLabel ? 5000 : 2200);
}

/* ================= wiring ================= */
$("addBtn").onclick = () => openSearch();
$("goalBtn").onclick = openGoal;
$("prevDay").onclick = () => { viewDate = shiftDay(viewDate, -1); render(); };
$("nextDay").onclick = () => { if (viewDate < todayKey()) { viewDate = shiftDay(viewDate, 1); render(); } };
$("logList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-del]");
  if (b) removeEntry(b.dataset.del);
});
$("quickChips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-food]");
  if (b) openPortion(FOODS.find((f) => f.id === b.dataset.food));
});

render();
fetch("/api/status").then((r) => r.json()).then((s) => { aiReady = !!s.ai; render(); }).catch(() => {});
