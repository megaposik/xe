// Считалка углеводов — чтение штрихкодов EAN-13 и EAN-8 (UPC-A читается как EAN-13 с ведущим 0).
// Своя небольшая реализация, без сторонних библиотек: строка яркостей с камеры → цифры кода.
// Защита от ошибок: контрольная цифра штрихкода, проверка охранных полос и (в app.html) несколько одинаковых прочтений подряд.

// Ширины четырёх полос цифры (пробел, штрих, пробел, штрих) в модулях — код «L» стандарта EAN.
// Код «R» — те же ширины, но начиная со штриха; код «G» — ширины в обратном порядке.
const EAN_L = [[3, 2, 1, 1], [2, 2, 2, 1], [2, 1, 2, 2], [1, 4, 1, 1], [1, 1, 3, 2], [1, 2, 3, 1], [1, 1, 1, 4], [1, 3, 1, 2], [1, 2, 1, 3], [3, 1, 1, 2]];
// Первая цифра EAN-13 не нарисована, она задаётся чередованием кодов L и G в левой половине.
const EAN_PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

// Контрольная цифра (общая для EAN-8, UPC-A, EAN-13): веса 3 и 1 справа налево.
function eanValid(code) {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return false;
  const d = code.split("").map(Number), check = d.pop();
  let s = 0;
  for (let i = d.length - 1, w = 3; i >= 0; i--, w = 4 - w) s += d[i] * w;
  return (10 - (s % 10)) % 10 === check;
}

// Одна цифра по четырём ширинам: { d, g, err } — цифра, код G или нет, отклонение от эталона.
// Сравниваем не сами ширины, а расстояния между одинаковыми краями (передний край штриха → передний край
// следующего штриха и т. п.): размытие и «растекание» краски сдвигают оба края одинаково, и эти расстояния не меняются.
// Цифры 1/7 и 2/8 по таким расстояниям совпадают — их различаем по суммарной ширине штрихов.
function eanDigit(w, allowG, startsDark) {
  const s = w[0] + w[1] + w[2] + w[3];
  if (!(s > 0)) return null;
  const n = w.map(x => x * 7 / s), t = [n[0] + n[1], n[1] + n[2], n[2] + n[3]];
  const bars = startsDark ? n[0] + n[2] : n[1] + n[3];
  let best = null;
  for (let d = 0; d < 10; d++) {
    for (const g of allowG ? [false, true] : [false]) {
      const p = g ? EAN_L[d].slice().reverse() : EAN_L[d];
      const pb = startsDark ? p[0] + p[2] : p[1] + p[3];
      const err = Math.abs(t[0] - p[0] - p[1]) + Math.abs(t[1] - p[1] - p[2]) + Math.abs(t[2] - p[2] - p[3]) + 0.3 * Math.abs(bars - pb);
      if (!best || err < best.err) best = { d, g, err };
    }
  }
  return best && best.err <= 1.6 ? best : null;
}

// Охранные полосы (по одному модулю каждая). Как и у цифр, проверяем расстояния между одинаковыми краями:
// соседние две полосы вместе — около 2 модулей, даже если размытие сделало тонкую полосу ещё тоньше.
function guardOk(w, from, count, m) {
  for (let i = from; i < from + count - 1; i++) { const p = w[i] + w[i + 1]; if (!(p > m * 1.3 && p < m * 2.7)) return false; }
  return true;
}

// Разбор последовательности полос. w — ширины, dark0 — тёмная ли первая полоса.
function eanFromRuns(w, dark0) {
  const isDark = i => (i % 2 === 0) === dark0;
  for (let i = 0; i < w.length; i++) {
    if (!isDark(i)) continue;
    // EAN-13: 59 полос, 95 модулей. EAN-8: 43 полосы, 67 модулей.
    for (const [runs, mods, half] of [[59, 95, 6], [43, 67, 4]]) {
      if (i + runs > w.length) continue;
      let tot = 0; for (let k = i; k < i + runs; k++) tot += w[k];
      const m = tot / mods;
      // Перед кодом должно быть светлое поле (или край кадра), иначе это кусок другого рисунка.
      if (i > 0 && w[i - 1] < m * 2.5) continue;
      const mid = i + 3 + half * 4, end = mid + 5 + half * 4;
      if (!guardOk(w, i, 3, m) || !guardOk(w, mid, 5, m) || !guardOk(w, end, 3, m)) continue;
      let digits = "", parity = "", bad = false;
      for (let j = 0; j < half && !bad; j++) {
        const k = i + 3 + j * 4, r = eanDigit([w[k], w[k + 1], w[k + 2], w[k + 3]], runs === 59, false);
        if (!r) bad = true; else { digits += r.d; parity += r.g ? "G" : "L"; }
      }
      for (let j = 0; j < half && !bad; j++) {
        const k = mid + 5 + j * 4, r = eanDigit([w[k], w[k + 1], w[k + 2], w[k + 3]], false, true);
        if (!r) bad = true; else digits += r.d;
      }
      if (bad) continue;
      let code = digits;
      if (runs === 59) { const first = EAN_PARITY.indexOf(parity); if (first < 0) continue; code = first + digits; }
      if (eanValid(code)) return code;
    }
  }
  return null;
}

// Строка яркостей (0 — чёрный, 255 — белый) → код или null. Пробуем в обе стороны: упаковку могут держать вверх ногами.
function decodeEANRow(lum) {
  const n = lum.length;
  if (n < 120) return null;
  // Сглаживание от шума матрицы.
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = (lum[Math.max(0, i - 1)] + 6 * lum[i] + lum[Math.min(n - 1, i + 1)]) / 8;
  let lo = 255, hi = 0;
  for (let i = 0; i < n; i++) { if (s[i] < lo) lo = s[i]; if (s[i] > hi) hi = s[i]; }
  if (hi - lo < 35) return null; // слишком мало контраста — штрихкода нет
  // Порог — середина между самым тёмным и самым светлым в окрестности (так неровный свет не мешает).
  // Где перепада почти нет (белое поле вокруг кода), порог — общая середина строки.
  const W = Math.max(12, Math.round(n / 25)), midAll = (lo + hi) / 2, thr = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let a = 255, b = 0;
    for (let k = Math.max(0, i - W), e = Math.min(n - 1, i + W); k <= e; k++) { const v = s[k]; if (v < a) a = v; if (v > b) b = v; }
    thr[i] = b - a < (hi - lo) * 0.3 ? midAll : (a + b) / 2;
  }
  // Границы полос ищем с точностью до доли пикселя: где яркость пересекает порог (линейная интерполяция).
  // Это важно, когда на один модуль приходится всего 2–3 пикселя.
  const w = [];
  const dark0 = s[0] < thr[0];
  let cur = dark0, last = 0;
  for (let i = 1; i < n; i++) {
    const dark = s[i] < thr[i];
    if (dark === cur) continue;
    const d0 = s[i - 1] - thr[i - 1], d1 = s[i] - thr[i];
    const x = i - 1 + (d0 === d1 ? 0.5 : d0 / (d0 - d1));
    w.push(x - last); last = x; cur = dark;
  }
  w.push(n - last);
  const fwd = eanFromRuns(w, dark0);
  if (fwd) return fwd;
  const darkLast = w.length % 2 === 1 ? dark0 : !dark0;
  return eanFromRuns(w.slice().reverse(), darkLast);
}

// Для проверок: рисует идеальный штрихкод EAN-13 как последовательность модулей (1 — штрих, 0 — пробел).
function eanModules(code) {
  if (!eanValid(code) || code.length !== 13) return null;
  const pat = d => EAN_L[d].reduce((s, x, i) => s + (i % 2 ? "1" : "0").repeat(x), "");
  const inv = p => p.split("").map(c => c === "1" ? "0" : "1").join("");
  const par = EAN_PARITY[+code[0]];
  let out = "101";
  for (let j = 0; j < 6; j++) { const p = pat(+code[1 + j]); out += par[j] === "L" ? p : inv(p).split("").reverse().join(""); }
  out += "01010";
  for (let j = 0; j < 6; j++) out += inv(pat(+code[7 + j]));
  return out + "101";
}

// Ответ Open Food Facts → { name, k, pg, warn } или null, если продукта нет.
// k — углеводы на 100 г; null, если их нет или цифра неправдоподобна (тогда warn = true):
// больше 100 г, сахара больше углеводов, или калорий из одних углеводов больше, чем во всём продукте.
function offParse(j, lang) {
  const p = j && j.status === 1 && j.product;
  if (!p || typeof p !== "object") return null;
  const num = v => { const x = typeof v === "string" ? parseFloat(v.replace(",", ".")) : v; return typeof x === "number" && isFinite(x) ? x : null; };
  const clean = v => typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  let name = clean(p["product_name_" + lang]) || clean(p.product_name);
  const brand = clean(String(p.brands || "").split(",")[0]);
  if (brand && !name.toLowerCase().includes(brand.toLowerCase())) name = name ? name + ", " + brand : brand;
  name = name.slice(0, 80);
  const n = p.nutriments || {};
  let k = num(n.carbohydrates_100g), warn = false;
  if (k != null) {
    const sugar = num(n.sugars_100g), kcal = num(n["energy-kcal_100g"]);
    if (k < 0 || k > 100 || (sugar != null && sugar > k + 1) || (kcal != null && kcal > 0 && k * 4 > kcal * 1.05 + 4)) { k = null; warn = true; }
    else k = Math.round(k * 10) / 10;
  }
  const sq = num(p.serving_quantity);
  const pg = sq != null && sq >= 1 && sq <= 1000 ? Math.round(sq * 10) / 10 : null;
  if (!name && k == null) return null;
  return { name, k, pg, warn };
}
