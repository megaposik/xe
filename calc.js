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

// Доза короткого инсулина. Все входы явные.
// unit "xe": coef — единиц на 1 ХЕ; unit "g": coef — граммов углеводов на 1 единицу.
// corrReason: почему подколка не посчитана — "no-bg" (нет сахара), "no-target" (нет цели или чувствительности),
// "recent" (недавний укол: положительная подколка не добавляется); null — подколка учтена.
function calcDose({ carbs, unit, xeSize, coef, bg, target, isf, recent, step, round = "nearest" }) {
  const xe = carbs / xeSize;
  const food = unit === "g" ? carbs / coef : xe * coef;
  let corr = 0, corrReason = null;
  if (bg == null) corrReason = "no-bg";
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
  if (bg != null && bg < 3.9) out.push("hypo");
  if (!r) return out;
  if (r.lo !== r.hi && Math.abs(r.total - r.raw) >= 0.3 * step && step >= 1 && r.total > 0) out.push("rounding");
  if (r.rawSigned < 0) out.push("negative");
  if (bg != null && bg >= 13.9) out.push("ketones");
  if (max != null && r.total > max) out.push("max");
  return out;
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

