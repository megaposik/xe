// Считалка углеводов — расчёты. Только чистые функции: без экрана, без текстов, без хранилища.
// Этот же файл проверяют автоматические тесты (tests/calc.test.js) перед каждой сборкой.

// Число из поля ввода: «12,5» и «12.5» одинаково; пусто или мусор — null.
const parseNum = s => {
  if (s == null) return null;
  const t = String(s).trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

// Углеводы на 100 г продукта в тарелке: только 0–100, иначе null (ошибка ввода).
function itemK(it) { const k = parseNum(it.k); return k != null && k >= 0 && k <= 100 ? k : null; }
// Углеводы продукта в тарелке, г: вес × углеводы на 100 г / 100.
function itemCarbs(it) { const g = parseNum(it.g), k = itemK(it); return g && g > 0 && k != null ? g * k / 100 : 0; }

// ---- Сахар: внутри всегда ммоль/л; мг/дл — только для ввода и показа ----
const MGDL = 18;
// Число из поля (в выбранных единицах) → ммоль/л.
function bgToMmol(v, mg) { return v == null ? null : mg ? v / MGDL : v; }
// ммоль/л → число в выбранных единицах (мг/дл — целые).
function bgFromMmol(v, mg) { return v == null ? null : mg ? Math.round(v * MGDL) : v; }
// Правдоподобный сахар: 1–35 ммоль/л (18–630 мг/дл). Всё остальное — почти наверняка опечатка или не те единицы.
const BG_MIN = 1, BG_MAX = 35;
function bgValid(v) { return typeof v === "number" && Number.isFinite(v) && v >= BG_MIN && v <= BG_MAX; }

// Правдоподобные коэффициенты врача. Вне диапазона — сохранять нельзя (защита от опечатки и путаницы единиц).
//   xe: единиц инсулина на 1 ХЕ, 0,1–10;  g: граммов углеводов на 1 ед., 1–150;
//   target: целевой сахар, 3–20 ммоль/л;  isf: на сколько ммоль/л снижает 1 ед., 0,2–20.
const LIMITS = { xe: [0.1, 10], g: [1, 150], target: [3, 20], isf: [0.2, 20] };
function inLimits(kind, v) { const l = LIMITS[kind]; return typeof v === "number" && Number.isFinite(v) && v >= l[0] && v <= l[1]; }

// Доза короткого инсулина. Все входы явные.
// unit "xe": coef — единиц на 1 ХЕ; unit "g": coef — граммов углеводов на 1 единицу.
// corrReason: почему подколка не посчитана — "no-bg" (нет сахара), "no-target" (нет цели или чувствительности),
// "recent" (недавний укол: положительная подколка не добавляется), "bad-bg" (сахар вне 1–35 ммоль/л — подколку не считаем);
// null — подколка учтена.
function calcDose({ carbs, unit, xeSize, coef, bg, target, isf, recent, step, round = "nearest" }) {
  const xe = carbs / xeSize;
  const food = unit === "g" ? carbs / coef : xe * coef;
  let corr = 0, corrReason = null;
  if (bg == null) corrReason = "no-bg";
  else if (!bgValid(bg)) corrReason = "bad-bg";
  else if (target == null || !isf) corrReason = "no-target";
  else {
    corr = (bg - target) / isf;
    if (recent && corr > 0) { corr = 0; corrReason = "recent"; }
  }
  const raw = food + corr;
  const units = raw / step;
  const steps = round === "down" ? Math.floor(units + 1e-9) : Math.round(units + 1e-9);
  const total = Math.max(0, Math.round(steps * step * 10) / 10);
  const lo = Math.max(0, Math.floor(units + 1e-9) * step), hi = Math.ceil(units - 1e-9) * step;
  return { xe, food, corr, raw: Math.max(0, raw), rawSigned: raw, total, lo, hi, corrReason, corrUsed: corrReason == null };
}

// Предупреждения к расчёту (коды). hypo — сахар < 3,9; ketones — сахар ≥ 13,9; negative — подколка «съела» дозу;
// rounding — округление заметно меняет дозу; max — доза выше предела пользователя.
function doseAlerts({ bg, r, step, max }) {
  const out = [];
  if (bgValid(bg) && bg < 3.9) out.push("hypo");
  if (bg != null && !bgValid(bg)) out.push("bad-bg");
  if (!r) return out;
  if (r.lo !== r.hi && Math.abs(r.total - r.raw) >= 0.3 * step && step >= 1 && r.total > 0) out.push("rounding");
  if (r.rawSigned < 0) out.push("negative");
  if (bgValid(bg) && bg >= 13.9) out.push("ketones");
  if (max != null && r.total > max) out.push("max");
  return out;
}

// Предел дозы «по умолчанию», если человек не задал свой: 20 ед. или в полтора раза больше самой большой
// дозы из журнала (за последние 90 дней) — что больше. Это только предупреждение, на саму дозу не влияет.
const AUTO_MAX_MIN = 20;
function autoMax(pastDoses) {
  const xs = (Array.isArray(pastDoses) ? pastDoses : []).filter(v => typeof v === "number" && Number.isFinite(v) && v > 0);
  const top = xs.length ? Math.max(...xs) : 0;
  return Math.max(AUTO_MAX_MIN, Math.ceil(top * 1.5));
}

// Скорость подъёма: ГИ блюда — средний по углеводам; гликемическая нагрузка — сумма ГИ × углеводы / 100.
function mealGI(items) {
  let cKnown = 0, giSum = 0, gl = 0, cUnknown = 0, cEst = 0, top = null;
  for (const it of items) {
    const c = itemCarbs(it);
    if (c <= 0) continue;
    if (it.gi == null) { cUnknown += c; continue; }
    cKnown += c; giSum += it.gi * c; gl += it.gi * c / 100;
    if (it.giEst) cEst += c;
    const share = it.gi * c;
    if (!top || share > top.share) top = { n: it.n, share, gi: it.gi };
  }
  return { gi: cKnown > 0 ? giSum / cKnown : null, gl, cKnown, cUnknown, cEst, top };
}
// Оценка по стандартным границам: ГИ ≤55 низкий, 56–69 средний, ≥70 высокий; ГН <10 низкая, 10–19 средняя, ≥20 высокая.
function giLevel(gi, gl) {
  const fast = gi >= 70, mid = gi > 55 && gi < 70;
  if (gl >= 20) return fast || mid ? { cls: "hi", kind: "fast-strong" } : { cls: "mid", kind: "slow-strong" };
  if (gl >= 10) return fast ? { cls: "hi", kind: "fast" } : mid ? { cls: "mid", kind: "moderate" } : { cls: "lo", kind: "slow" };
  return { cls: "lo", kind: fast ? "fast-weak" : "weak" };
}

// Калькулятор-ориентир: «правило 500» (г углеводов на 1 ед.) и «правило 100» (ммоль/л на 1 ед.) по суточной дозе.
function rule500(tdd, xeSize) {
  if (!(tdd > 0) || tdd > 300) return null;
  const g = 500 / tdd;
  return { g, perXE: xeSize / g, isf: 100 / tdd };
}

// Несколько распространённых стартовых правил — у разных врачей и инсулинов они разные.
// Углеводный коэффициент: граммов углеводов на 1 ед. = N / суточная доза; правила 450, 500, 550.
//   450 — чаще для человеческого (короткого) инсулина, 500 — для ультракоротких аналогов, 550 — при высокой чувствительности.
// Чувствительность, ммоль/л на 1 ед. = M / суточная доза; M = 83, 94, 100 — это правила 1500, 1700, 1800 для мг/дл, делённые на 18.
//   83 (1500) — чаще для человеческого инсулина, 100 (1800) — для ультракоротких аналогов.
const CARB_RULES = [450, 500, 550];
const ISF_RULES = [[83, 1500], [94, 1700], [100, 1800]];
function carbRules(tdd, xeSize) {
  if (!(tdd > 0) || tdd > 300) return null;
  return {
    carb: CARB_RULES.map(n => { const g = n / tdd; return { rule: n, g, perXE: xeSize / g }; }),
    isf: ISF_RULES.map(([m, mg]) => ({ rule: m, mgRule: mg, isf: m / tdd }))
  };
}


// Время суток для коэффициентов: начало утра, дня и вечера в минутах от полуночи.
// По умолчанию утро 5:00–11:00, день 11:00–17:00, вечер 17:00–5:00. Пользователь может сдвинуть границы (шаг 30 минут).
// Правило: утро < день < вечер; вечер длится до начала утра следующего дня. Неверные границы → по умолчанию.
const PERIOD_DEFAULT = [300, 660, 1020];
function periodBounds(b) {
  return Array.isArray(b) && b.length === 3 && b.every(m => Number.isInteger(m) && m >= 0 && m < 1440 && m % 30 === 0) && b[0] < b[1] && b[1] < b[2]
    ? b : PERIOD_DEFAULT;
}
function periodOfMinute(min, b) {
  const [m, d, e] = periodBounds(b);
  return min >= m && min < d ? "morning" : min >= d && min < e ? "day" : "evening";
}
function minToTime(min) { return Math.floor(min / 60) + ":" + String(min % 60).padStart(2, "0"); }
