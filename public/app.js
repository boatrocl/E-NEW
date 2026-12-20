import { FOODS, CATEGORIES, POPULAR, portionsFor, searchFoods } from "./foods.js";
import { icon, catIcon, face } from "./icons.js";
import { recognize, modelCached, MODEL_MB } from "./vision.js";
import { GROUPS, EXCHANGE, SECTIONS, planMeal, amountText } from "./exchange.js";

/* ================= state ================= */
const STORE_KEY = "enew.v1";
const state = load();
let viewDate = todayKey();
let aiReady = false;

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && s.days) return { goal: 2000, recent: [], profile: null, macros: null, mine: [], ...s, mine: s.mine || [] };
  } catch {}
  return { goal: 2000, days: {}, recent: [], profile: null, macros: null, mine: [] };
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

/* ---------- my menus: foods the user typed in, kept for next time ---------- */
// Saved menus live in state.mine and behave like list foods (quick chips,
// search, portions). One "ที่" is the amount that was logged the first time.
const foodById = (id) => FOODS.find((f) => f.id === id) || state.mine.find((f) => f.id === id);
const allFoods = () => [...state.mine, ...FOODS];
const MINE_PORTIONS = [{ label: "ครึ่งที่", m: 0.5 }, { label: "1 ที่", m: 1 }, { label: "1.5 ที่", m: 1.5 }, { label: "2 ที่", m: 2 }];
const portionsOf = (f) => (f.mine ? MINE_PORTIONS : portionsFor(f));
function rememberMine(e) {
  const name = e.name.trim();
  let f = state.mine.find((x) => x.name === name);
  if (!f) {
    f = { id: "my_" + Math.random().toString(36).slice(2, 9), mine: true, name, unit: "ที่", cat: e.cat || "dish" };
    state.mine.unshift(f);
  }
  Object.assign(f, { kcal: Math.round(e.kcal), p: r1(e.p), c: r1(e.c), f: r1(e.f), note: e.note || "" });
  return f.id;
}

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
  return "ของว่าง";
}
const MEAL_ORDER = ["เช้า", "กลางวัน", "เย็น", "ของว่าง"];
const mealOfEntry = (e) => (MEAL_ORDER.includes(e.meal) ? e.meal : mealOf(e.t));
// default meal for a new entry: by clock today, lunch on past days
const defaultMeal = () => (viewDate === todayKey() ? mealOf(Date.now()) : "กลางวัน");

// meal picker shown on every "save" screen
function mealChips(selected) {
  return `<div class="meal-pick"><span class="meal-pick-label">บันทึกเป็นมื้อ</span>
    <div class="chips">${MEAL_ORDER.map((m) => `<button class="chip${m === selected ? " on" : ""}" data-meal="${m}">${m}</button>`).join("")}</div></div>`;
}
function wireMealChips(root, onPick) {
  root.querySelectorAll("[data-meal]").forEach((b) => (b.onclick = () => onPick(b.dataset.meal)));
}

/* ================= targets (Mifflin-St Jeor) ================= */
const ACTIVITY = [
  { id: "low", label: "นั่งทั้งวัน", sub: "ไม่ค่อยออกกำลัง", f: 1.2 },
  { id: "mid", label: "ออกกำลังบ้าง", sub: "1-3 วัน/สัปดาห์", f: 1.375 },
  { id: "high", label: "ออกกำลังบ่อย", sub: "4+ วัน/สัปดาห์", f: 1.55 },
];
const AIMS = [
  { id: "lose", label: "ลดน้ำหนัก", adj: -400 },
  { id: "keep", label: "คงน้ำหนัก", adj: 0 },
  { id: "gain", label: "เพิ่มน้ำหนัก", adj: 300 },
];
function calcTargets(p) {
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === "m" ? 5 : -161);
  const tdee = bmr * (ACTIVITY.find((a) => a.id === p.activity) || ACTIVITY[0]).f;
  const aim = AIMS.find((a) => a.id === p.aim) || AIMS[1];
  const floor = p.sex === "m" ? 1500 : 1200; // don't suggest less than this
  const kcal = Math.round(Math.max(floor, tdee + aim.adj) / 10) * 10;
  const protein = Math.round(p.weight * (p.aim === "keep" ? 1.2 : 1.6));
  const fat = Math.round((kcal * 0.28) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, p: protein, c: carbs, f: fat, bmr: Math.round(bmr), tdee: Math.round(tdee) };
}

/* ================= static icons ================= */
$("brandIcon").innerHTML = icon("bowl", 32);
$("prevDay").innerHTML = icon("left", 24);
$("nextDay").innerHTML = icon("right", 24);
$("statsBtn").innerHTML = icon("chart", 24);
$("visitBtn").innerHTML = icon("users", 24);
$("goalIcon").innerHTML = icon("target", 16);
$("planIcon").innerHTML = icon("plate", 24);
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
  $("remainNum").innerHTML = fmt(Math.abs(remain)).replace(",", '<span class="sep">,</span>');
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

  // daily mood: smile within target, sad when over, plain face before anything is logged
  const mood = !list.length ? "idle" : over ? "sad" : "happy";
  const moodText = {
    idle: viewDate === todayKey() ? "เริ่มบันทึกกันเลย" : "วันนี้ไม่ได้บันทึก",
    happy: "ยังอยู่ในเป้า",
    sad: `เกินไป ${fmt(-remain)}`,
  }[mood];
  $("mood").innerHTML = `${face(mood, 64)}<span>${moodText}</span>`;
  $("mood").className = "mood " + mood;

  // macro targets: from the profile if set, else 20% protein, 50% carbs, 30% fat of the goal
  const tgt = state.macros || { p: (goal * 0.2) / 4, c: (goal * 0.5) / 4, f: (goal * 0.3) / 9 };
  const macro = (name, key, color) => {
    const pct = Math.min(100, (tot[key] / tgt[key]) * 100);
    return `<div class="macro"><div class="m-name">${name}</div>
      <div class="m-val">${fmt(tot[key])}<small>จาก ${fmt(tgt[key])}g</small></div>
      <div class="mbar"><i style="width:${pct}%;background:${color}"></i></div></div>`;
  };
  $("macros").innerHTML = macro("โปรตีน", "p", "var(--red)") + macro("คาร์บ", "c", "var(--blue)") + macro("ไขมัน", "f", "var(--yellow)");

  // log grouped by meal
  if (!list.length) {
    $("logList").innerHTML = `<div class="empty">${icon("bowl", 64)}<div>ยังไม่ได้บันทึกอะไรเลย<br>กด <b>ถ่ายรูปอาหาร</b> หรือ <b>เลือกเมนู</b> ได้เลย</div></div>`;
  } else {
    const groups = {};
    list.forEach((e) => (groups[mealOfEntry(e)] ||= []).push(e));
    $("logList").innerHTML = MEAL_ORDER.filter((m) => groups[m]).map((m) => {
      const sum = groups[m].reduce((a, e) => a + e.kcal, 0);
      return `<div class="meal"><div class="meal-head"><span>${m}</span><span class="num">${fmt(sum)} kcal</span></div>
        ${groups[m].map((e) => `
          <div class="entry">
            <div class="entry-ico">${catIcon(e.cat, 24)}</div>
            <div><div class="entry-name">${esc(e.name)}</div><div class="entry-sub">${esc(e.label)}${e.src === "ai" || e.src === "photo" ? " · จากรูป" : e.src === "ai-text" ? " · AI ประเมิน" : ""}</div></div>
            <div class="entry-kcal num">${fmt(e.kcal)}<small> kcal</small></div>
            <button class="icon-btn" data-del="${e.id}" aria-label="ลบ ${esc(e.name)}">${icon("close", 16)}</button>
          </div>`).join("")}
      </div>`;
    }).join("") + `
      <div class="day-total ${mood}">
        ${face(mood, 32)}
        <div class="day-total-body">
          <div class="day-total-head"><span>รวมทั้งวัน</span><span class="day-total-num num"><b>${fmt(tot.kcal)}</b><small> / ${fmt(goal)} kcal</small></span></div>
          <div class="entry-sub">${over ? "เกินเป้าไปนิด พรุ่งนี้ค่อยว่ากันใหม่" : "อยู่ในเป้า ทำได้ดีมาก"}</div>
        </div>
      </div>`;
  }

  // quick add: recent foods, else popular
  const ids = [...new Set([...state.recent, ...POPULAR])].slice(0, 8);
  const quick = ids.map(foodById).filter(Boolean);
  $("quickChips").innerHTML = quick.map((f) => `<button class="chip" data-food="${f.id}">${catIcon(f.cat, 16)}${esc(f.name)}</button>`).join("");
  $("quickWrap").querySelector(".mini-title").textContent = state.recent.length ? "กินบ่อย แตะเพื่อเพิ่มเร็วๆ" : "เมนูยอดนิยม แตะเพื่อเพิ่มเร็วๆ";

}

/* ================= entries ================= */
function addEntry(e) {
  const t = viewDate === todayKey() ? Date.now() : new Date(viewDate + "T12:00").getTime();
  const entry = { id: Math.random().toString(36).slice(2, 10), t, meal: defaultMeal(), ...e, kcal: Math.round(e.kcal), p: r1(e.p), c: r1(e.c), f: r1(e.f) };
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
        <span><span class="entry-name">${esc(f.name)}</span><br><span class="entry-sub">${f.mine ? "เมนูของฉัน" + (f.note ? " · " + esc(f.note) : "") : "1 " + f.unit}</span></span>
        <span class="entry-kcal num">${fmt(f.kcal)}<small> kcal</small></span></button>`;
    const customBtn = (name) => `<p class="center"><button class="text-btn" id="customBtn">ไม่เจอเมนูนี้? กรอกเองแบบง่ายๆ</button></p>`;

    // free text: let the AI estimate whatever was typed
    const aiRow = (text) => `<button class="food-row ai-row" id="aiEst">
        <span class="entry-ico">${icon("flame", 24)}</span>
        <span><span class="entry-name">"${esc(text)}"</span><br><span class="entry-sub">ให้ AI ประเมินแคลจากชื่อที่พิมพ์</span></span>
        <span class="ai-go">${icon("right", 20)}</span></button>`;

    const draw = () => {
      let html = "";
      const text = query.trim();
      if (text) {
        const found = searchFoods(text, allFoods()).filter((f) => !cat || f.cat === cat);
        const exact = found.some((f) => f.name === text);
        if (aiReady && text.length >= 2 && !exact) html += `<div class="food-list">${aiRow(text)}</div>`;
        html += found.length
          ? `${aiReady && !exact ? '<div class="list-label">หรือเลือกจากรายการ</div>' : ""}<div class="food-list">${found.slice(0, 30).map(row).join("")}</div>`
          : aiReady ? "" : `<div class="empty">${icon("search", 48)}<div>ไม่เจอ "${esc(text)}" ในรายการ</div></div>`;
      } else if (cat) {
        html = `<div class="food-list">${FOODS.filter((f) => f.cat === cat).map(row).join("")}</div>`;
      } else {
        const recent = state.recent.slice(0, 5).map(foodById).filter(Boolean);
        const mineRest = state.mine.filter((f) => !recent.includes(f));
        if (mineRest.length) html += `<div class="list-label">เมนูที่บันทึกไว้</div><div class="food-list">${mineRest.slice(0, 20).map(row).join("")}</div>`;
        if (recent.length) html += `<div class="list-label">ล่าสุด</div><div class="food-list">${recent.map(row).join("")}</div>`;
        const pop = POPULAR.map((id) => FOODS.find((f) => f.id === id)).filter((f) => !recent.includes(f));
        html += `<div class="list-label">ยอดนิยม</div><div class="food-list">${pop.map(row).join("")}</div>`;
      }
      results.innerHTML = html + customBtn();
      results.querySelector("#customBtn").onclick = () => openCustom(query.trim());
      const est = results.querySelector("#aiEst");
      if (est) est.onclick = () => estimateText(query.trim());
    };

    q.addEventListener("input", () => { query = q.value; draw(); });
    q.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !query.trim()) return;
      const found = searchFoods(query.trim(), allFoods());
      if (found[0]?.name === query.trim()) openPortion(found[0], true);
      else if (aiReady) estimateText(query.trim());
    });
    body.querySelector("#cats").addEventListener("click", (e) => {
      const b = e.target.closest("[data-cat]");
      if (!b) return;
      cat = cat === b.dataset.cat ? null : b.dataset.cat;
      body.querySelectorAll("#cats .chip").forEach((c) => c.classList.toggle("on", c.dataset.cat === cat));
      draw();
    });
    results.addEventListener("click", (e) => {
      const b = e.target.closest("[data-food]");
      if (b) openPortion(foodById(b.dataset.food), true);
    });
    draw();
    if (matchMedia("(hover: hover)").matches) setTimeout(() => q.focus(), 50);
  }, { push });
}

/* ---------- portion picker ---------- */
function openPortion(food, push = false, src = "db") {
  const opts = portionsOf(food);
  let sel = 1;
  let meal = defaultMeal();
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
        ${mealChips(meal)}
        <div class="sheet-foot"><button class="btn btn-green btn-block" id="addIt">${icon("plus", 20)}<span>เพิ่มในมื้อ${meal} · ${fmt(food.kcal * o.m)} kcal</span></button></div>
        ${food.mine ? `<p class="center"><button class="text-btn" id="forget">ลบเมนูนี้ออกจากที่บันทึกไว้</button></p>` : ""}`;
      body.querySelector("#forget")?.addEventListener("click", () => {
        state.mine = state.mine.filter((x) => x.id !== food.id);
        state.recent = state.recent.filter((x) => x !== food.id);
        save();
        render();
        closeSheet();
        toast(`ลบ ${food.name} ออกจากเมนูที่บันทึกไว้แล้ว`);
      });
      body.querySelectorAll(".portion").forEach((b) => (b.onclick = () => { sel = +b.dataset.i; draw(); }));
      wireMealChips(body, (m) => { meal = m; draw(); });
      body.querySelector("#addIt").onclick = () => {
        addEntry({ name: food.name, label: food.mine ? (food.note ? `${o.label} · ${food.note}` : o.label) : o.label, cat: food.cat, foodId: food.id, src: food.mine ? "mine" : src, meal, kcal: food.kcal * o.m, p: food.p * o.m, c: food.c * o.m, f: food.f * o.m });
        closeSheet();
        toast(`เพิ่ม ${food.name} ในมื้อ${meal}แล้ว`);
      };
    };
    draw();
  }, { push });
}

/* ---------- custom entry ---------- */
function openCustom(name = "") {
  let meal = defaultMeal();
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
      ${mealChips(meal)}
      <div class="sheet-foot"><button class="btn btn-green btn-block" id="saveC">${icon("check", 20)}<span>บันทึก</span></button></div>`;
    wireMealChips(body, (m) => {
      meal = m;
      body.querySelectorAll("[data-meal]").forEach((c) => c.classList.toggle("on", c.dataset.meal === m));
    });
    body.querySelector("#more").onclick = (e) => { body.querySelector("#macroFields").hidden = false; e.target.closest("p").remove(); body.querySelector("#cP").focus(); };
    body.querySelector("#saveC").onclick = () => {
      const n = body.querySelector("#cName").value.trim();
      const k = parseFloat(body.querySelector("#cKcal").value);
      if (!n) return body.querySelector("#cName").focus();
      if (!(k >= 0)) return body.querySelector("#cKcal").focus();
      const v = (id) => parseFloat(body.querySelector(id).value) || 0;
      const e = { name: n, cat: guessCat(n), kcal: k, p: v("#cP"), c: v("#cC"), f: v("#cF") };
      addEntry({ ...e, label: "กรอกเอง", src: "custom", meal, foodId: rememberMine(e) });
      closeSheet();
      toast(`เพิ่ม ${n} แล้ว`);
    };
    setTimeout(() => body.querySelector(name ? "#cKcal" : "#cName").focus(), 50);
  }, { push: true });
}

/* ---------- profile: sex, age, weight, height -> daily targets ---------- */
const LIMITS = { age: [10, 100], weight: [25, 250], height: [100, 230] };
function openProfile({ first = false } = {}) {
  const p = { sex: "", age: "", weight: "", height: "", activity: "low", aim: "keep", ...(state.profile || {}) };
  let step = "form";
  openSheet(first ? "ยินดีต้อนรับ" : "ข้อมูลของฉัน", (body) => {
    const drawForm = () => {
      body.innerHTML = `
        ${first ? `<div class="welcome">${face("happy", 48)}<div>กรอกข้อมูล 4 อย่าง<br>แล้วเราจะคำนวณว่าวันนึงควรกินกี่แคล</div></div>` : ""}
        <div class="form-label">เพศ</div>
        <div class="seg two">${[["m", "ชาย"], ["f", "หญิง"]].map(([v, l]) => `<button class="portion${p.sex === v ? " on" : ""}" data-sex="${v}"><span class="p-label">${l}</span></button>`).join("")}</div>
        <div class="row3">
          ${[["age", "อายุ", "ปี", "25"], ["weight", "น้ำหนัก", "กก.", "60"], ["height", "ส่วนสูง", "ซม.", "165"]].map(([k, l, u, ph]) => `
            <div><label class="form-label" for="p_${k}">${l}</label>
            <div class="field"><input id="p_${k}" data-k="${k}" type="number" inputmode="decimal" placeholder="${ph}" value="${esc(p[k])}"><span class="unit-s">${u}</span></div></div>`).join("")}
        </div>
        <div class="form-label">ขยับตัวแค่ไหน</div>
        <div class="seg">${ACTIVITY.map((a) => `<button class="portion${p.activity === a.id ? " on" : ""}" data-act="${a.id}"><span class="p-label">${a.label}</span><span class="p-sub">${a.sub}</span></button>`).join("")}</div>
        <div class="form-label">เป้าหมาย</div>
        <div class="seg">${AIMS.map((a) => `<button class="portion${p.aim === a.id ? " on" : ""}" data-aim="${a.id}"><span class="p-label">${a.label}</span></button>`).join("")}</div>
        <div class="form-error" id="pErr" hidden></div>
        <div class="sheet-foot stack">
          <button class="btn btn-primary btn-block" id="calc">${icon("flame", 20)}<span>คำนวณแคลที่ควรกิน</span></button>
          ${first ? `<button class="text-btn" id="skip">ข้ามไปก่อน (ใช้ 2,000 kcal)</button>` : ""}
        </div>`;
      const pick = (attr, key) => body.querySelectorAll(`[data-${attr}]`).forEach((b) => (b.onclick = () => {
        p[key] = b.dataset[attr];
        body.querySelectorAll(`[data-${attr}]`).forEach((x) => x.classList.toggle("on", x === b));
      }));
      pick("sex", "sex"); pick("act", "activity"); pick("aim", "aim");
      body.querySelectorAll("[data-k]").forEach((i) => (i.oninput = () => { p[i.dataset.k] = i.value; i.closest(".field").classList.remove("bad"); }));
      body.querySelector("#calc").onclick = () => {
        const err = body.querySelector("#pErr");
        if (!p.sex) { err.hidden = false; err.textContent = "เลือกเพศก่อนนะ"; return; }
        for (const k of ["age", "weight", "height"]) {
          const v = parseFloat(p[k]);
          const [lo, hi] = LIMITS[k];
          if (!(v >= lo && v <= hi)) {
            const inp = body.querySelector(`#p_${k}`);
            inp.closest(".field").classList.add("bad");
            inp.focus();
            err.hidden = false;
            err.textContent = `ใส่${{ age: "อายุ", weight: "น้ำหนัก", height: "ส่วนสูง" }[k]}ระหว่าง ${lo} ถึง ${hi}`;
            return;
          }
          p[k] = v;
        }
        step = "result";
        draw();
      };
      body.querySelector("#skip")?.addEventListener("click", () => {
        state.profileSkipped = true;
        save();
        closeSheet();
      });
    };
    const drawResult = () => {
      const t = calcTargets(p);
      body.innerHTML = `
        <div class="result-head">ควรกินวันละประมาณ</div>
        <div class="result-kcal"><span class="big num">${fmt(t.kcal).replace(",", '<span class="sep">,</span>')}</span><span class="unit">kcal</span></div>
        <div class="ai-macros result-macros">
          <div><span>โปรตีน</span><b>${t.p}g</b></div>
          <div><span>คาร์บ</span><b>${t.c}g</b></div>
          <div><span>ไขมัน</span><b>${t.f}g</b></div>
        </div>
        <p class="entry-sub center">ร่างกายใช้พลังงานพื้นฐาน ${fmt(t.bmr)} kcal รวมกิจกรรมแล้ว ${fmt(t.tdee)} kcal<br>${p.aim === "lose" ? "ลดลงวันละ 400 เพื่อลดน้ำหนักอย่างค่อยเป็นค่อยไป" : p.aim === "gain" ? "เพิ่มวันละ 300 เพื่อเพิ่มน้ำหนัก" : "เท่ากับที่ใช้ เพื่อคงน้ำหนัก"}</p>
        <div class="sheet-foot stack">
          <button class="btn btn-green btn-block" id="useIt">${icon("check", 20)}<span>ใช้เป้านี้</span></button>
          <button class="text-btn" id="editIt">แก้ข้อมูล</button>
        </div>
        <p class="goal-note">เป็นค่าประมาณด้วยสูตร Mifflin-St Jeor ไม่ใช่คำแนะนำทางการแพทย์</p>`;
      body.querySelector("#editIt").onclick = () => { step = "form"; draw(); };
      body.querySelector("#useIt").onclick = () => {
        state.profile = { sex: p.sex, age: p.age, weight: p.weight, height: p.height, activity: p.activity, aim: p.aim };
        state.goal = t.kcal;
        state.macros = { p: t.p, c: t.c, f: t.f };
        save();
        render();
        closeSheet();
        toast(`ตั้งเป้า ${fmt(t.kcal)} kcal แล้ว`);
      };
    };
    const draw = () => { body.scrollTop = 0; step === "form" ? drawForm() : drawResult(); };
    draw();
  });
}

/* ---------- next meal planner (food exchange list) ---------- */
// Takes what is left of today's energy and macros, splits it over the meals
// still to come, and turns the next meal into amounts of starch, protein, fat
// and vegetables the user can cook with.
const PLAN_DEFAULT = { starch: "rice", meat: "chicken-breast", fat: "oil" };
const exItem = (id) => EXCHANGE.find((x) => x.id === id);

function openPlanner() {
  const picks = { ...PLAN_DEFAULT, ...(state.planPicks || {}) };
  const isToday = viewDate === todayKey();
  const h = new Date().getHours();
  let meals = !isToday ? 1 : h < 10 ? 3 : h < 15 ? 2 : 1;
  let meal = defaultMeal();

  openSheet("มื้อหน้ากินอะไรดี", (body) => {
    const draw = () => {
      const list = entries();
      const tot = list.reduce((a, e) => ({ kcal: a.kcal + e.kcal, p: a.p + e.p, c: a.c + e.c, f: a.f + e.f }), { kcal: 0, p: 0, c: 0, f: 0 });
      const tgt = state.macros || { p: (state.goal * 0.2) / 4, c: (state.goal * 0.5) / 4, f: (state.goal * 0.3) / 9 };
      const rem = { kcal: Math.max(0, state.goal - tot.kcal), c: Math.max(0, tgt.c - tot.c), p: Math.max(0, tgt.p - tot.p), f: Math.max(0, tgt.f - tot.f) };
      const b = { kcal: rem.kcal / meals, c: rem.c / meals, p: rem.p / meals, f: rem.f / meals };
      const remBox = `
        <div class="list-label">${isToday ? "วันนี้" : dayLabel(viewDate)}ยังเหลือ</div>
        <div class="ai-macros plan-rem">
          <div><span>พลังงาน</span><b>${fmt(rem.kcal)}</b></div>
          <div><span>คาร์บ</span><b>${fmt(rem.c)}g</b></div>
          <div><span>โปรตีน</span><b>${fmt(rem.p)}g</b></div>
          <div><span>ไขมัน</span><b>${fmt(rem.f)}g</b></div>
        </div>`;

      if (b.kcal < 80) {
        body.innerHTML = `${remBox}
          <div class="empty">${face(rem.kcal > 0 ? "idle" : "sad", 48)}<div>${rem.kcal > 0 ? "เหลืออีกนิดเดียว" : "วันนี้ครบเป้าแล้ว"}<br>ถ้ายังหิว กินผักใบเขียวหรือดื่มน้ำเปล่าได้เลย</div></div>
          <p class="center"><button class="text-btn" id="table">ดูตารางอาหารแลกเปลี่ยน</button></p>`;
        body.querySelector("#table").onclick = () => openExchangeTable();
        return;
      }

      const plan = planMeal(b, picks);
      const rows = [
        { key: "starch", n: plan.starch, item: exItem(picks.starch), pick: true },
        { key: "meat", n: plan.meat, item: exItem(picks.meat), pick: true },
        { key: "veg", n: plan.veg, item: exItem("veg-cooked") },
        { key: "fat", n: plan.fat, item: exItem(picks.fat), pick: true, hint: "ใช้ผัดหรือทอด" },
      ].filter((r) => r.n > 0);
      const row = (r) => {
        const a = amountText(r.item, r.n);
        const g = GROUPS[r.item.group];
        const big = r.key === "meat" && r.item.unit === "ช้อนโต๊ะ" ? a.g : a.qty;
        const small = big === a.g ? `≈ ${a.qty}` : `≈ ${a.g}`;
        return `<${r.pick ? `button data-pick="${r.key}"` : "div"} class="food-row plan-row">
            <div class="entry-ico">${catIcon(g.cat, 24)}</div>
            <div><div class="entry-name">${esc(r.item.name)}</div><div class="entry-sub">${g.short} ${r.n} ส่วน · ${fmt(g.kcal * r.n)} kcal${r.hint ? ` · ${r.hint}` : ""}${r.pick ? " · แตะเพื่อเปลี่ยน" : ""}</div></div>
            <div class="plan-amt"><b class="num">${big}</b><small>${small}</small></div>
          </${r.pick ? "button" : "div"}>`;
      };
      const t = plan.tot;
      const names = rows.filter((r) => r.key !== "fat").map((r) => r.item.name.split(" /")[0].split(" (")[0]);

      body.innerHTML = `${remBox}
        <div class="form-label">แบ่งที่เหลือให้กี่มื้อ</div>
        <div class="seg">${[1, 2, 3].map((n) => `<button class="portion${meals === n ? " on" : ""}" data-meals="${n}"><span class="p-label">${n === 1 ? "มื้อเดียว" : `${n} มื้อ`}</span></button>`).join("")}</div>
        <div class="plan-budget">มื้อหน้ากินได้ประมาณ <b class="num">${fmt(b.kcal)}</b> kcal</div>
        <div class="list-label">ควรกิน (น้ำหนักสุก)</div>
        <div class="plan-list">${rows.map(row).join("")}</div>
        <div class="macro-line">รวม ${fmt(t.kcal)} kcal · คาร์บ ${fmt(t.c)}g · โปรตีน ${fmt(t.p)}g · ไขมัน ${fmt(t.f)}g</div>
        ${plan.meat === 0 ? `<p class="entry-sub center">โปรตีนวันนี้ครบแล้ว ไม่ต้องเพิ่มเนื้อสัตว์</p>` : ""}
        ${mealChips(meal)}
        <div class="sheet-foot stack">
          <button class="btn btn-green btn-block" id="logPlan">${icon("check", 20)}<span>กินตามนี้ บันทึกในมื้อ${meal}</span></button>
          <button class="text-btn" id="table">ดูตารางอาหารแลกเปลี่ยนทั้งหมด</button>
        </div>
        <p class="goal-note">คำนวณจากรายการอาหารแลกเปลี่ยน (Food Exchange List) เป็นค่าประมาณ ผู้ที่เป็นเบาหวานหรือโรคไตควรปรึกษานักกำหนดอาหาร</p>`;

      body.querySelectorAll("[data-meals]").forEach((x) => (x.onclick = () => { meals = +x.dataset.meals; draw(); }));
      body.querySelectorAll("[data-pick]").forEach((x) => (x.onclick = () => pickExchange(x.dataset.pick, picks, () => { state.planPicks = { ...picks }; save(); })));
      wireMealChips(body, (m) => { meal = m; draw(); });
      body.querySelector("#table").onclick = () => openExchangeTable();
      body.querySelector("#logPlan").onclick = () => {
        const e = { name: names.join(" + "), cat: "dish", kcal: t.kcal, p: t.p, c: t.c, f: t.f };
        addEntry({ ...e, label: "มื้อตามแผน", src: "plan", meal, foodId: rememberMine(e) });
        closeSheet();
        toast(`บันทึกมื้อ${meal}แล้ว`);
      };
    };
    draw();
  });
}

// Pick which food to use for a group (starch / protein / fat).
function pickExchange(key, picks, onDone) {
  const groups = key === "meat" ? ["meat1", "meat2", "meat3"] : [key];
  openSheet({ starch: "เลือกข้าวแป้ง", meat: "เลือกเนื้อสัตว์", fat: "เลือกไขมัน" }[key], (body) => {
    body.innerHTML = groups.map((gid) => {
      const g = GROUPS[gid];
      return `<div class="list-label">${g.label} · 1 ส่วน ${g.kcal} kcal</div>
        ${EXCHANGE.filter((x) => x.group === gid).map((x) => `
          <button class="food-row${picks[key] === x.id ? " picked" : ""}" data-id="${x.id}">
            <div class="entry-ico">${catIcon(g.cat, 24)}</div>
            <div><div class="entry-name">${esc(x.name)}</div><div class="entry-sub">1 ส่วน = ${amountText(x, 1).qty} (${amountText(x, 1).g})</div></div>
            <div>${picks[key] === x.id ? icon("check", 20) : ""}</div>
          </button>`).join("")}`;
    }).join("");
    body.querySelectorAll("[data-id]").forEach((b) => (b.onclick = () => {
      picks[key] = b.dataset.id;
      onDone();
      sheet.stack.pop();
      drawSheet();
    }));
  }, { push: true });
}

// The whole exchange list: one portion of each food, by group.
function openExchangeTable() {
  openSheet("ตารางอาหารแลกเปลี่ยน", (body) => {
    body.innerHTML = `<p class="entry-sub">อาหารในกลุ่มเดียวกัน 1 ส่วน ให้พลังงานและสารอาหารใกล้กัน สลับกันกินได้</p>` +
      SECTIONS.map((s) => `
        <h3 class="ex-title">${s.title}</h3>
        ${s.groups.map((gid) => {
          const g = GROUPS[gid];
          return `<div class="ex-group">
            <div class="ex-head"><span>${s.groups.length > 1 ? g.label : "1 ส่วน"}</span><span class="num">${g.kcal} kcal · C${g.c} P${g.p} F${g.f}</span></div>
            ${EXCHANGE.filter((x) => x.group === gid).map((x) => {
              const a = amountText(x, 1);
              return `<div class="ex-row"><span>${esc(x.name)}</span><span class="num">${a.qty} · ${a.g}</span></div>`;
            }).join("")}
          </div>`;
        }).join("")}`).join("") +
      `<p class="goal-note">ค่าต่อส่วนตามรายการอาหารแลกเปลี่ยนของไทย ปริมาณข้าวแป้ง ผัก ผลไม้ อ้างอิง Carb Count Book (C = คาร์บ P = โปรตีน F = ไขมัน หน่วยกรัม)</p>`;
  }, { push: true });
}

/* ---------- visitors (site analytics) ---------- */
// Each browser gets a random id (no personal data). A visit is counted once
// per browser session; the server keeps per-day totals (lib/visits.mjs).
function visitorId() {
  let id = localStorage.getItem("enew.vid");
  if (!/^[a-z0-9]{8,32}$/.test(id || "")) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("");
    localStorage.setItem("enew.vid", id);
  }
  return id;
}
function countVisit() {
  try {
    if (sessionStorage.getItem("enew.counted")) return;
    sessionStorage.setItem("enew.counted", "1");
  } catch {}
  fetch("/api/visit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vid: visitorId() }) }).catch(() => {});
}

function openVisits() {
  let range = 7;
  let data = null;
  let err = false;
  let sel = null;
  openSheet("ผู้เข้าใช้งาน", (body) => {
    const load = () => {
      data = null; err = false; sel = null;
      draw();
      fetch(`/api/visits?days=${range}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => { data = d; draw(); })
        .catch(() => { err = true; draw(); });
    };
    const seg = () => `<div class="seg">${[7, 30, 90].map((n) => `<button class="portion${range === n ? " on" : ""}" data-range="${n}"><span class="p-label">${n} วัน</span></button>`).join("")}</div>`;
    const draw = () => {
      if (err || (data && !data.enabled) || !data) {
        body.innerHTML = seg() + (err
          ? `<div class="empty">${face("sad", 48)}<div>โหลดข้อมูลไม่ได้ ลองใหม่อีกครั้ง</div></div>`
          : data ? `<div class="empty">${face("idle", 48)}<div>ยังไม่ได้เปิดการนับผู้เข้าใช้<br>ต้องเชื่อม Upstash Redis ใน Vercel ก่อน (ดู README)</div></div>`
          : `<div class="empty">${face("idle", 48)}<div>กำลังโหลด...</div></div>`);
        wire();
        return;
      }
      const days = data.days;
      const today = days[days.length - 1];
      const sumPv = days.reduce((a, d) => a + d.pv, 0);
      const avgUv = days.reduce((a, d) => a + d.uv, 0) / days.length;
      const top = Math.max(1, ...days.map((d) => d.pv));
      const every = range === 7 ? 1 : range === 30 ? 5 : 15;
      const label = (d, i) => {
        if (range === 7) { const [y, m, dd] = d.date.split("-").map(Number); return TH_DAYS[new Date(y, m - 1, dd).getDay()]; }
        return (days.length - 1 - i) % every === 0 ? String(+d.date.slice(8)) : "";
      };
      const pick = sel != null ? days[sel] : null;
      const last = data.last ? new Date(data.last) : null;

      body.innerHTML = `${seg()}
        <div class="visit-kpi">
          <div><span>วันนี้</span><b class="num">${fmt(today.uv)}</b><small>คน · ${fmt(today.pv)} ครั้ง</small></div>
          <div><span>${range} วันล่าสุด</span><b class="num">${fmt(sumPv)}</b><small>ครั้ง</small></div>
          <div><span>ทั้งหมด</span><b class="num">${fmt(data.total.uv)}</b><small>คน · ${fmt(data.total.pv)} ครั้ง</small></div>
        </div>
        <div class="legend"><span><i class="lg-uv"></i>คน</span><span><i class="lg-pv"></i>ครั้งที่เข้า</span></div>
        <div class="visit-pick">${pick ? `${dayLabelShort(pick.date)} · <b>${fmt(pick.uv)}</b> คน · <b>${fmt(pick.pv)}</b> ครั้ง` : "แตะแท่งเพื่อดูตัวเลขของวันนั้น"}</div>
        <div class="bars visit-bars r${range}" role="img" aria-label="จำนวนผู้เข้าใช้รายวัน">
          ${days.map((d, i) => `
            <button class="bar-col${sel === i ? " sel" : ""}" data-i="${i}" title="${dayLabelShort(d.date)} · ${d.uv} คน · ${d.pv} ครั้ง">
              <div class="bar-track">
                <div class="bar pv" style="height:${(d.pv / top) * 100}%">
                  <div class="bar uv" style="height:${d.pv ? (d.uv / d.pv) * 100 : 0}%"></div>
                  ${range === 7 && d.pv ? `<span class="bar-num num">${fmt(d.pv)}</span>` : ""}
                </div>
              </div>
              <div class="bar-label${i === days.length - 1 ? " today" : ""}">${label(d, i)}</div>
            </button>`).join("")}
        </div>
        <div class="stats-range">${dayLabelShort(days[0].date)} - ${dayLabelShort(today.date)} · เฉลี่ย ${r1(avgUv)} คน/วัน</div>
        <div class="list-label">รายวัน</div>
        <div class="ex-group">
          <div class="ex-head"><span>วันที่</span><span>คน · ครั้ง</span></div>
          ${days.slice().reverse().filter((d) => d.pv).map((d) => `<div class="ex-row"><span>${dayLabelShort(d.date)}</span><span class="num">${fmt(d.uv)} · ${fmt(d.pv)}</span></div>`).join("") || `<div class="ex-row"><span>ยังไม่มีคนเข้าในช่วงนี้</span><span></span></div>`}
        </div>
        <p class="goal-note">เข้าล่าสุด ${last ? `${dayLabelShort(todayKey(last))} ${String(last.getHours()).padStart(2, "0")}:${String(last.getMinutes()).padStart(2, "0")}` : "-"}<br>"คน" นับจากเบราว์เซอร์ที่ไม่ซ้ำกัน "ครั้ง" นับเมื่อเปิดเว็บใหม่ ไม่เก็บข้อมูลส่วนตัว</p>`;
      body.querySelectorAll(".visit-bars .bar-col").forEach((b) => (b.onclick = () => { sel = sel === +b.dataset.i ? null : +b.dataset.i; draw(); }));
      wire();
    };
    const wire = () => body.querySelectorAll("[data-range]").forEach((b) => (b.onclick = () => { range = +b.dataset.range; load(); }));
    load();
  });
}

/* ---------- stats ---------- */
// Everything comes from this device's own log (no server), so the stats are
// about the user's own days: a 7-day bar chart and how many days fall in each
// kcal range.
const TH_DAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const RANGES = [
  { label: "ต่ำกว่า 1,000", max: 1000 },
  { label: "1,000-1,499", max: 1500 },
  { label: "1,500-1,999", max: 2000 },
  { label: "2,000-2,499", max: 2500 },
  { label: "2,500+", max: Infinity },
];
const dayKcal = (key) => (state.days[key] || []).reduce((a, e) => a + e.kcal, 0);

function openStats() {
  let weekOff = 0;
  openSheet("สถิติการกิน", (body) => {
    const draw = () => {
      const today = todayKey();
      const [y, m, d] = today.split("-").map(Number);
      const dow = (new Date(y, m - 1, d).getDay() + 6) % 7; // Monday = 0
      const monday = shiftDay(today, -dow - weekOff * 7);
      const days = [...Array(7)].map((_, i) => {
        const key = shiftDay(monday, i);
        const [yy, mm, dd] = key.split("-").map(Number);
        return { key, kcal: dayKcal(key), logged: !!state.days[key]?.length, future: key > today, label: TH_DAYS[new Date(yy, mm - 1, dd).getDay()] };
      });
      const goal = state.goal;
      const top = Math.max(goal * 1.25, ...days.map((x) => x.kcal)) || 1;
      const logged = days.filter((x) => x.logged);
      const avg = logged.length ? logged.reduce((a, x) => a + x.kcal, 0) / logged.length : 0;
      const inGoal = logged.filter((x) => x.kcal <= goal).length;
      const sunday = shiftDay(monday, 6);
      const range = `${dayLabelShort(monday)} - ${dayLabelShort(sunday)}`;

      // last 30 days, grouped into kcal ranges
      const counts = RANGES.map(() => 0);
      let n30 = 0;
      for (let i = 0; i < 30; i++) {
        const key = shiftDay(today, -i);
        if (!state.days[key]?.length) continue;
        n30++;
        const k = dayKcal(key);
        counts[RANGES.findIndex((r) => k < r.max)]++;
      }
      const cMax = Math.max(1, ...counts);
      const goalRange = RANGES.findIndex((r) => goal < r.max);

      body.innerHTML = `
        <div class="stats-week">
          <button class="icon-btn" id="wkPrev" aria-label="สัปดาห์ก่อน">${icon("left", 20)}</button>
          <span>${weekOff === 0 ? "สัปดาห์นี้" : weekOff === 1 ? "สัปดาห์ที่แล้ว" : range}</span>
          <button class="icon-btn" id="wkNext" aria-label="สัปดาห์ถัดไป" ${weekOff === 0 ? "disabled" : ""}>${icon("right", 20)}</button>
        </div>
        <div class="stats-range">${range}</div>
        <div class="legend"><span><i class="lg-goal"></i>เป้า ${fmt(goal)}</span><span><i class="lg-ok"></i>ในเป้า</span><span><i class="lg-over"></i>เกิน</span></div>
        <div class="bars week-bars" role="img" aria-label="แคลที่กินแต่ละวันของสัปดาห์">
          <div class="goal-line" style="bottom:calc((100% - 24px) * ${goal / top})"></div>
          ${days.map((x) => `
            <div class="bar-col${x.future ? " future" : ""}">
              <div class="bar-track">
                <div class="bar ${x.kcal > goal ? "over" : "ok"}" style="height:${(x.kcal / top) * 100}%">${x.logged ? `<span class="bar-num num">${fmt(x.kcal)}</span>` : ""}</div>
              </div>
              <div class="bar-label${x.key === today ? " today" : ""}">${x.label}</div>
            </div>`).join("")}
        </div>
        <div class="stats-sum">
          <div><span>เฉลี่ยต่อวัน</span><b class="num">${logged.length ? fmt(avg) : "-"}</b><small>kcal</small></div>
          <div><span>อยู่ในเป้า</span><b class="num">${inGoal}/${logged.length}</b><small>วันที่บันทึก</small></div>
        </div>

        <div class="list-label">กินวันละเท่าไหร่ (30 วันล่าสุด)</div>
        ${n30 ? `
        <div class="bars range-bars" role="img" aria-label="จำนวนวันในแต่ละช่วงแคล">
          ${counts.map((c, i) => `
            <div class="bar-col">
              <div class="bar-track">
                <div class="bar range${i === goalRange ? " goal" : ""}" style="height:${(c / cMax) * 100}%"><span class="bar-num">${c} วัน</span></div>
              </div>
              <div class="bar-label">${RANGES[i].label}</div>
            </div>`).join("")}
        </div>
        <p class="entry-sub center">แท่งสีเขียวคือช่วงที่มีเป้าของคุณ (${fmt(goal)} kcal)</p>`
        : `<div class="empty">${face("idle", 48)}<div>ยังไม่มีข้อมูล ลองบันทึกสักวันก่อนนะ</div></div>`}`;

      body.querySelector("#wkPrev").onclick = () => { weekOff++; draw(); };
      body.querySelector("#wkNext").onclick = () => { if (weekOff > 0) { weekOff--; draw(); } };
    };
    draw();
  });
}
function dayLabelShort(key) {
  const [, m, d] = key.split("-").map(Number);
  return `${d} ${TH_MONTHS[m - 1]}`;
}

/* ---------- photo ---------- */
// Recognition runs in this browser (vision.js), so it is free and the photo
// never leaves the phone. It suggests 3 dishes from the list; the user taps one
// and picks the portion as usual.
$("photoBtn").onclick = () => $("fileInput").click();
$("fileInput").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  let dataUrl;
  try {
    dataUrl = await shrink(file, 640);
  } catch {
    return toast("เปิดรูปนี้ไม่ได้ ลองรูปอื่นนะ");
  }
  openPhoto(dataUrl);
});

function openPhoto(dataUrl) {
  const photo = `<div class="photo-wrap"><img src="${dataUrl}" alt="รูปอาหารที่เลือก"></div>`;
  let result = null; // kept so "back" from the portion screen does not re-run
  let agreed = modelCached();

  openSheet("ผลจากรูป", (body) => {
    const manual = (extra = "") => `<div class="stack">${extra}
      <button class="btn btn-ghost btn-block" id="manual">${icon("search", 20)}<span>เลือกเมนูเอง</span></button></div>`;
    const wireManual = () => {
      body.querySelector("#manual").onclick = () => openSearch("", true);
      body.querySelector("#retry")?.addEventListener("click", () => { closeSheet(); $("fileInput").click(); });
    };
    const retryBtn = `<button class="btn btn-primary btn-block" id="retry">${icon("camera", 20)}<span>ถ่ายใหม่</span></button>`;

    const showResult = () => {
      const foods = result.top.map((t) => FOODS.find((f) => f.id === t.id)).filter(Boolean);
      body.innerHTML = photo + `
        ${result.notFood ? `<div class="notice">ไม่ค่อยเห็นอาหารในรูปนี้ ถ้าใช่ก็เลือกจากด้านล่างได้</div>` : ""}
        <div class="list-label">เมนูนี้คืออะไร? แตะเพื่อเลือก</div>
        <div class="food-list guess-list">${foods.map((f, i) => `
          <button class="food-row${i === 0 ? " guess-top" : ""}" data-food="${f.id}">
            <span class="entry-ico">${catIcon(f.cat, 24)}</span>
            <span><span class="entry-name">${esc(f.name)}</span>${i === 0 ? `<span class="conf high">น่าจะใช่</span>` : ""}<br><span class="entry-sub">1 ${f.unit}</span></span>
            <span class="entry-kcal num">${fmt(f.kcal)}<small> kcal</small></span></button>`).join("")}</div>
        <p class="center"><button class="text-btn" id="none">ไม่ใช่ทั้ง 3 อย่าง</button></p>`;
      body.querySelectorAll("[data-food]").forEach((b) => (b.onclick = () =>
        openPortion(FOODS.find((f) => f.id === b.dataset.food), true, "photo")));
      body.querySelector("#none").onclick = () => openSearch("", true);
    };

    const run = async () => {
      const first = !modelCached();
      body.innerHTML = photo.replace("</div>", `<div class="scan-line"></div></div>`) + `
        <div class="loading"><div class="loader"><i></i><i></i><i></i></div>
        <div id="vstatus">${first ? "กำลังโหลดตัวจำอาหาร..." : "กำลังดูว่าเป็นอาหารอะไร..."}</div>
        ${first ? `<div class="dl-bar"><i id="vbar"></i></div>` : ""}</div>`;
      try {
        result = await recognize(await (await fetch(dataUrl)).blob(), (loaded, total) => {
          const bar = body.querySelector("#vbar");
          if (bar) bar.style.width = Math.round((loaded / total) * 100) + "%";
          const st = body.querySelector("#vstatus");
          if (st) st.textContent = loaded >= total ? "กำลังดูว่าเป็นอาหารอะไร..." : `กำลังโหลดตัวจำอาหาร ${Math.floor(loaded / 1048576)}/${Math.ceil(total / 1048576)} MB`;
        });
      } catch {
        if (!body.isConnected) return;
        body.innerHTML = photo + `<div class="notice">โหลดตัวจำอาหารไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วลองใหม่ (ต้องต่อเน็ตแค่ครั้งแรก)</div>` + manual(retryBtn);
        return wireManual();
      }
      if (!body.isConnected || $("sheetBackdrop").hidden) return;
      showResult();
    };

    if (result) return showResult();
    if (!agreed) {
      // first time: the model is a one-off download, so ask before using data
      body.innerHTML = photo + `
        <div class="notice">ครั้งแรกต้องโหลดตัวจำอาหารประมาณ ${MODEL_MB} MB (ครั้งเดียว แนะนำต่อ Wi-Fi)<br>หลังจากนั้นใช้ได้แม้ไม่มีเน็ต และรูปจะไม่ถูกส่งออกจากเครื่อง</div>` +
        manual(`<button class="btn btn-primary btn-block" id="dl">${icon("check", 20)}<span>โหลดเลย</span></button>`);
      wireManual();
      body.querySelector("#dl").onclick = () => { agreed = true; run(); };
      return;
    }
    run();
  });
}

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
  rate_limited: "ใช้ถี่ไป รอสักครู่แล้วลองใหม่",
  offline: "เชื่อมต่อ AI ไม่ได้ เช็กอินเทอร์เน็ต",
  refused: "AI วิเคราะห์รูปนี้ไม่ได้",
};

// Runs one AI request inside a sheet: loading view, error view, then the result view.
function runAi({ title, endpoint, payload, header, loadingHeader, loadingText, mode, push = false }) {
  let cached = null; // keep the result so going "back" does not re-send the request
  openSheet(title, async (body) => {
    if (cached) return showAiResult(body, header, cached, mode);
    body.innerHTML = loadingHeader + `<div class="loading"><div class="loader"><i></i><i></i><i></i></div><div>${loadingText}</div></div>`;
    let data;
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      data = await res.json();
      if (!res.ok) throw new Error(data.error || "error");
      cached = data;
    } catch (err) {
      if (!body.isConnected || $("sheetBackdrop").hidden) return;
      body.innerHTML = header + `<div class="notice">${ERR_TEXT[err.message] || "วิเคราะห์ไม่สำเร็จ ลองใหม่อีกครั้ง"}</div>
        <div class="stack">${mode === "photo" ? `<button class="btn btn-primary btn-block" id="retry">${icon("camera", 20)}<span>ลองรูปใหม่</span></button>` : ""}
        <button class="btn btn-ghost btn-block" id="manual">${icon("search", 20)}<span>เลือกเมนูเอง</span></button></div>`;
      body.querySelector("#retry")?.addEventListener("click", () => { closeSheet(); $("fileInput").click(); });
      body.querySelector("#manual").onclick = () => openSearch("", true);
      return;
    }
    if (!body.isConnected || $("sheetBackdrop").hidden) return;
    showAiResult(body, header, data, mode);
  }, { push });
}

function estimateText(text) {
  const head = `<div class="typed">${icon("pencil", 16)}<span>"${esc(text)}"</span></div>`;
  runAi({
    title: "ประเมินจากชื่อ", endpoint: "/api/estimate", payload: { text }, mode: "text", push: true,
    header: head, loadingHeader: head, loadingText: "กำลังประเมินแคล...",
  });
}

const SIZE_SETS = {
  photo: [{ l: "ครึ่ง", m: 0.5 }, { l: "ตามรูป", m: 1 }, { l: "พิเศษ", m: 1.5 }, { l: "2 เท่า", m: 2 }],
  text: [{ l: "ครึ่ง", m: 0.5 }, { l: "ปกติ", m: 1 }, { l: "พิเศษ", m: 1.5 }, { l: "2 เท่า", m: 2 }],
};
const CONF = { high: "มั่นใจ", medium: "น่าจะใช่", low: "ไม่ค่อยแน่ใจ" };

function guessCat(name) {
  const hit = searchFoods(name)[0];
  if (hit) return hit.cat;
  if (/ก๋วยเตี๋ยว|บะหมี่|เส้น|ผัดไทย|ขนมจีน/.test(name)) return "noodle";
  if (/ข้าว|โจ๊ก/.test(name)) return "rice";
  if (/ชา|กาแฟ|นม|น้ำ/.test(name)) return "drink";
  return "dish";
}

function showAiResult(body, photo, data, mode = "photo") {
  const SIZES = SIZE_SETS[mode];
  if (!data.is_food || !data.items?.length) {
    body.innerHTML = photo + `<div class="notice">${mode === "photo" ? "ไม่เจออาหารในรูปนี้ ลองถ่ายให้เห็นจานชัดๆ อีกครั้ง" : "ไม่แน่ใจว่าเป็นอาหารอะไร ลองพิมพ์ชื่อเมนูให้ชัดขึ้น"}</div>
      <div class="stack">${mode === "photo" ? `<button class="btn btn-primary btn-block" id="retry">${icon("camera", 20)}<span>ถ่ายใหม่</span></button>` : ""}
      <button class="btn btn-ghost btn-block" id="manual">${icon("search", 20)}<span>เลือกเมนูเอง</span></button></div>`;
    body.querySelector("#retry")?.addEventListener("click", () => { closeSheet(); $("fileInput").click(); });
    body.querySelector("#manual").onclick = () => openSearch("", true);
    return;
  }
  const items = data.items.map((it) => ({ ...it, m: 1, on: true }));
  let meal = defaultMeal();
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
      ${mealChips(meal)}
      <div class="sheet-foot stack">
        <button class="btn btn-green btn-block" id="saveAi" ${!items.some((i) => i.on) ? "disabled" : ""}>${icon("check", 20)}<span>บันทึกเป็นมื้อ${meal}</span></button>
        <button class="text-btn" id="wrong">ไม่ใช่เมนูนี้? เลือกเอง</button>
      </div>`;
    wireMealChips(body, (m) => { meal = m; const st = body.scrollTop; draw(); body.scrollTop = st; });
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
        cat: guessCat(it.name_th), src: "ai-text", meal,
        kcal: it.kcal * it.m, p: it.protein_g * it.m, c: it.carbs_g * it.m, f: it.fat_g * it.m,
        foodId: rememberMine({ name: it.name_th, cat: guessCat(it.name_th), note: it.portion_th, kcal: it.kcal, p: it.protein_g, c: it.carbs_g, f: it.fat_g }),
      }));
      closeSheet();
      toast(`บันทึกมื้อ${meal} ${chosen.length} รายการแล้ว`);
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
$("goalBtn").onclick = () => openProfile();
$("statsBtn").onclick = () => openStats();
$("visitBtn").onclick = () => openVisits();
$("planBtn").onclick = () => openPlanner();
$("prevDay").onclick = () => { viewDate = shiftDay(viewDate, -1); render(); };
$("nextDay").onclick = () => { if (viewDate < todayKey()) { viewDate = shiftDay(viewDate, 1); render(); } };
$("logList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-del]");
  if (b) removeEntry(b.dataset.del);
});
$("quickChips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-food]");
  if (b) openPortion(foodById(b.dataset.food));
});

render();
if (!state.profile && !state.profileSkipped) openProfile({ first: true });
fetch("/api/status").then((r) => r.json()).then((s) => { aiReady = !!s.ai; render(); }).catch(() => {});
countVisit();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
