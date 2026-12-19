// Food exchange list (รายการอาหารแลกเปลี่ยน), used by the "next meal" planner.
// One portion (ส่วน) of any item in a group gives the same energy and macros,
// so the planner can work in portions and then show grams / household units.
//
// Group values: Thai food exchange lists (สมาคมนักกำหนดอาหารแห่งประเทศไทย).
// Starch 18 g carb + 2 g protein, vegetables 5 g carb + 2 g protein (25 kcal),
// fruit 15 g carb, milk 12 g carb + 8 g protein, and the portion sizes of
// starches, fruit and vegetables match the Carb Count Book tables.

export const GROUPS = {
  starch: { label: "ข้าว แป้ง เส้น ขนมปัง", short: "ข้าวแป้ง", cat: "rice", kcal: 80, c: 18, p: 2, f: 0 },
  meat1: { label: "เนื้อสัตว์ไขมันต่ำมาก", short: "เนื้อสัตว์", cat: "meat", kcal: 35, c: 0, p: 7, f: 1 },
  meat2: { label: "เนื้อสัตว์ไขมันต่ำ", short: "เนื้อสัตว์", cat: "meat", kcal: 55, c: 0, p: 7, f: 3 },
  meat3: { label: "เนื้อสัตว์ไขมันปานกลาง", short: "เนื้อสัตว์", cat: "meat", kcal: 75, c: 0, p: 7, f: 5 },
  veg: { label: "ผัก (ประเภท ข)", short: "ผัก", cat: "veg", kcal: 25, c: 5, p: 2, f: 0 },
  fruit: { label: "ผลไม้", short: "ผลไม้", cat: "fruit", kcal: 60, c: 15, p: 0, f: 0 },
  milk1: { label: "นมจืดไขมันเต็มส่วน", short: "นม", cat: "drink", kcal: 150, c: 12, p: 8, f: 8 },
  milk2: { label: "นมพร่องมันเนย", short: "นม", cat: "drink", kcal: 120, c: 12, p: 8, f: 5 },
  milk3: { label: "นมขาดมันเนย", short: "นม", cat: "drink", kcal: 90, c: 12, p: 8, f: 1 },
  fat: { label: "ไขมัน น้ำมัน", short: "ไขมัน", cat: "fat", kcal: 45, c: 0, p: 0, f: 5 },
};

// g: grams per portion (cooked weight for starch and meat), qty + unit: the
// same portion in a household measure.
export const EXCHANGE = [
  // ข้าวแป้ง: 1 ส่วน = 1 ทัพพี ตาม Carb Count Book
  { id: "rice", name: "ข้าวสวย / ข้าวกล้อง", group: "starch", g: 55, qty: 1, unit: "ทัพพี" },
  { id: "sticky", name: "ข้าวเหนียว", group: "starch", g: 35, qty: 0.5, unit: "ทัพพี" },
  { id: "congee", name: "ข้าวต้ม", group: "starch", g: 160, qty: 2, unit: "ทัพพี" },
  { id: "jok", name: "โจ๊ก", group: "starch", g: 135, qty: 2, unit: "ทัพพี" },
  { id: "noodle", name: "เส้นเล็ก / เส้นหมี่ (ลวก)", group: "starch", g: 70, qty: 1, unit: "ทัพพี" },
  { id: "wide", name: "เส้นใหญ่ (ลวก)", group: "starch", g: 65, qty: 1, unit: "ทัพพี" },
  { id: "egg-noodle", name: "บะหมี่", group: "starch", g: 45, qty: 0.5, unit: "ก้อน" },
  { id: "glass", name: "วุ้นเส้น (ลวก)", group: "starch", g: 80, qty: 1, unit: "ทัพพี" },
  { id: "kanom-jeen", name: "เส้นขนมจีน", group: "starch", g: 75, qty: 1, unit: "จับ" },
  { id: "pasta", name: "พาสต้า (สุก)", group: "starch", g: 70, qty: 1, unit: "ทัพพี" },
  { id: "bread", name: "ขนมปังขาว / โฮลวีต", group: "starch", g: 25, qty: 1, unit: "แผ่น" },
  { id: "oat", name: "ข้าวโอ๊ต (สุก)", group: "starch", g: 110, qty: 1, unit: "ทัพพี" },
  { id: "taro", name: "มันเทศ / เผือก (ต้ม)", group: "starch", g: 65, qty: 1, unit: "ทัพพี" },
  { id: "corn", name: "ข้าวโพด (สุก)", group: "starch", g: 65, qty: 0.5, unit: "ฝักกลาง" },
  { id: "pumpkin", name: "ฟักทอง (สุก)", group: "starch", g: 85, qty: 1, unit: "ทัพพี" },

  // เนื้อสัตว์: 1 ส่วน = เนื้อสุก 30 กรัม (ประมาณ 2 ช้อนโต๊ะ)
  { id: "chicken-breast", name: "อกไก่ไม่มีหนัง", group: "meat1", g: 30, qty: 2, unit: "ช้อนโต๊ะ" },
  { id: "white-fish", name: "ปลาเนื้อขาว (ปลานิล ดอลลี่)", group: "meat1", g: 30, qty: 2, unit: "ช้อนโต๊ะ" },
  { id: "shrimp", name: "กุ้ง", group: "meat1", g: 30, qty: 2, unit: "ช้อนโต๊ะ" },
  { id: "egg-white", name: "ไข่ขาว", group: "meat1", g: 66, qty: 2, unit: "ฟอง" },
  { id: "lean-pork", name: "หมูเนื้อแดง", group: "meat2", g: 30, qty: 2, unit: "ช้อนโต๊ะ" },
  { id: "lean-beef", name: "เนื้อวัวไม่ติดมัน", group: "meat2", g: 30, qty: 2, unit: "ช้อนโต๊ะ" },
  { id: "chicken-thigh", name: "สะโพกไก่ไม่มีหนัง", group: "meat2", g: 30, qty: 2, unit: "ช้อนโต๊ะ" },
  { id: "egg", name: "ไข่ไก่", group: "meat3", g: 50, qty: 1, unit: "ฟอง" },
  { id: "minced-pork", name: "หมูสับ", group: "meat3", g: 30, qty: 2, unit: "ช้อนโต๊ะ" },
  { id: "salmon", name: "ปลาแซลมอน", group: "meat3", g: 30, qty: 2, unit: "ช้อนโต๊ะ" },

  // ผัก: 1 ส่วน = ผักสุก 1 ทัพพี (½ ถ้วยตวง) หรือผักสด 1 ถ้วยตวง, 70-100 กรัม
  { id: "veg-cooked", name: "ผักสุก (คะน้า บร็อคโคลี แครอท ถั่วฝักยาว)", group: "veg", g: 80, qty: 1, unit: "ทัพพี" },
  { id: "veg-raw", name: "ผักสด (กะหล่ำปลี แตงกวา มะเขือเทศ)", group: "veg", g: 80, qty: 1, unit: "ถ้วยตวง" },

  // ผลไม้: 1 ส่วน = 15 กรัมคาร์บ ตาม Carb Count Book
  { id: "banana", name: "กล้วยน้ำว้า", group: "fruit", g: 45, qty: 1, unit: "ผล" },
  { id: "apple", name: "แอปเปิ้ล", group: "fruit", g: 100, qty: 1, unit: "ผลเล็ก" },
  { id: "tangerine", name: "ส้มเขียวหวาน", group: "fruit", g: 150, qty: 2, unit: "ผลกลาง" },
  { id: "guava", name: "ฝรั่ง", group: "fruit", g: 125, qty: 0.5, unit: "ผลกลาง" },
  { id: "papaya", name: "มะละกอสุก", group: "fruit", g: 115, qty: 8, unit: "ชิ้นคำ" },
  { id: "watermelon", name: "แตงโม", group: "fruit", g: 285, qty: 8, unit: "ชิ้นคำ" },
  { id: "pineapple", name: "สับปะรด", group: "fruit", g: 125, qty: 8, unit: "ชิ้นคำ" },
  { id: "mango", name: "มะม่วงสุก", group: "fruit", g: 80, qty: 0.5, unit: "ผลเล็ก" },

  // นม: 1 ส่วน = 1 แก้ว (240 มล.)
  { id: "milk-full", name: "นมจืดไขมันเต็มส่วน", group: "milk1", g: 240, qty: 1, unit: "แก้ว", ml: true },
  { id: "milk-low", name: "นมจืดพร่องมันเนย", group: "milk2", g: 240, qty: 1, unit: "แก้ว", ml: true },
  { id: "milk-skim", name: "นมจืดขาดมันเนย", group: "milk3", g: 240, qty: 1, unit: "แก้ว", ml: true },

  // ไขมัน: 1 ส่วน = ไขมัน 5 กรัม
  { id: "oil", name: "น้ำมันพืช", group: "fat", g: 5, qty: 1, unit: "ช้อนชา" },
  { id: "butter", name: "เนย", group: "fat", g: 5, qty: 1, unit: "ช้อนชา" },
  { id: "mayo", name: "มายองเนส", group: "fat", g: 5, qty: 1, unit: "ช้อนชา" },
  { id: "coconut-milk", name: "กะทิ", group: "fat", g: 15, qty: 1, unit: "ช้อนโต๊ะ", ml: true },
  { id: "peanut", name: "ถั่วลิสง", group: "fat", g: 10, qty: 10, unit: "เมล็ด" },
  { id: "almond", name: "อัลมอนด์", group: "fat", g: 8, qty: 6, unit: "เมล็ด" },
];

export const SECTIONS = [
  { title: "ข้าว แป้ง เส้น ขนมปัง", groups: ["starch"] },
  { title: "เนื้อสัตว์", groups: ["meat1", "meat2", "meat3"] },
  { title: "ผัก", groups: ["veg"] },
  { title: "ผลไม้", groups: ["fruit"] },
  { title: "นม", groups: ["milk1", "milk2", "milk3"] },
  { title: "ไขมัน น้ำมัน", groups: ["fat"] },
];

const half = (x) => Math.round(x * 2) / 2;

// How many portions of starch, protein, fat and vegetables fit a meal budget
// {kcal, c, p, f}. Vegetables first (2 portions for a real meal), then starch
// from the carbs, protein from what is left of the protein, fat from what is
// left of the fat. Everything is in half portions. If that adds up to more
// than the energy budget, take away fat first, then starch and protein in turn.
export function planMeal(b, picks) {
  const meat = GROUPS[EXCHANGE.find((x) => x.id === picks.meat).group];
  const veg = b.kcal >= 300 ? 2 : 1;
  const st = GROUPS.starch, vg = GROUPS.veg, ft = GROUPS.fat;
  let s = half(Math.max(0, (b.c - veg * vg.c) / st.c));
  let m = half(Math.max(0, (b.p - veg * vg.p - s * st.p) / meat.p));
  let x = half(Math.max(0, (b.f - m * meat.f) / ft.f));
  const kcal = () => veg * vg.kcal + s * st.kcal + m * meat.kcal + x * ft.kcal;
  let turn = 0;
  while (kcal() > b.kcal + 15) {
    if (x > 0) x -= 0.5;
    else if (s > 0 && (turn++ % 2 === 0 || m <= 0.5)) s -= 0.5;
    else if (m > 0.5) m -= 0.5;
    else break;
  }
  const tot = {
    kcal: kcal(),
    c: veg * vg.c + s * st.c,
    p: veg * vg.p + s * st.p + m * meat.p,
    f: m * meat.f + x * ft.f,
  };
  return { veg, starch: s, meat: m, fat: x, tot };
}

// "1.5 ทัพพี (≈ 85 g)" style text for n portions of an item.
export function amountText(item, n) {
  const q = Math.round(item.qty * n * 100) / 100;
  const g = Math.round(item.g * n);
  return { qty: `${q} ${item.unit}`, g: `${g} ${item.ml ? "มล." : "g"}` };
}
