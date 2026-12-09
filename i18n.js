// Считалка углеводов — выбор языка и перевод. Сами переводы лежат в lang-en.js, lang-es.js, lang-pl.js, lang-de.js.
// Язык: выбранный в настройках, а по умолчанию («Авто») — язык телефона: русский (и для языков СНГ), испанский, польский, немецкий, иначе английский.
const LANGS = ["ru", "en", "es", "pl", "de"];
function systemLang() {
  const n = String((navigator.languages && navigator.languages[0]) || navigator.language || "ru").toLowerCase();
  if (/^(ru|uk|be|kk|ky|uz|tg|hy|az|ka)\b/.test(n)) return "ru";
  if (n.startsWith("es")) return "es";
  if (n.startsWith("pl")) return "pl";
  if (n.startsWith("de")) return "de";
  return "en";
}
const LANG_PICK = (() => { try { const v = JSON.parse(localStorage.getItem("xe.lang") || "null"); return LANGS.includes(v) ? v : "auto"; } catch (e) { return "auto"; } })();
const LANG = LANG_PICK === "auto" ? systemLang() : LANG_PICK;
// В режиме «Авто»: если язык телефона сменили, пока приложение было открыто, — перезапуск на новом языке.
function checkLang() { if (LANG_PICK === "auto" && systemLang() !== LANG) location.reload(); }
window.addEventListener("languagechange", checkLang);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkLang(); });
// Загружаем только файл выбранного языка (русский встроен в саму страницу).
// Если файл не загрузится, приложение покажет текст по-русски, а не пустой экран.
if (LANG !== "ru") {
  const v = (document.currentScript && document.currentScript.src.split("?")[1]) || "";
  document.write('<script src="lang-' + LANG + '.js' + (v ? "?" + v : "") + '"><\/script>');
}
function L10() { return (LANG !== "ru" && self.L10N) || {}; }
const DEC = LANG === "en" ? "." : ",";
const LOCALE = { ru: "ru-RU", en: "en-GB", es: "es-ES", pl: "pl-PL", de: "de-DE" }[LANG];
// Неразрывный пробел между числом и единицей («150 г», «5,8 ХЕ», «2 ед.») и после «ГИ»/«ГН»:
// единица не уезжает одна на новую строку.
const UNIT_RE = /(\d)[ \u2009](?=(?:г|ХЕ|ед\.|мл|ммоль\/л|см|g|BU|U|rac\.|ml|mmol\/L|cm|WW|j\.|KE|IE|mmol\/l|mg\/dl|mg\/dL|%)(?![\p{L}\d]))/gu;
const GI_RE = /(ГИ|ГН|GI|GL|IG|CG|ŁG) (?=[≈\d])/g;
function nbsp(s) { return typeof s === "string" ? s.replace(UNIT_RE, "$1\u00a0").replace(GI_RE, "$1\u00a0").replace(/≈ (?=\d)/g, "≈\u00a0") : s; }
function T(key, ...a) {
  const s = (L10().ui || {})[key] ?? key;
  return nbsp(a.length ? s.replace(/\{(\d+)\}/g, (m, i) => (a[i] ?? "")) : s);
}
// Названия продуктов, разделов и порций на выбранном языке (свои продукты пользователя — как записаны).
// Американская база: английское название — ключ; русское берётся из самой базы, остальные — из файла языка.
const US_RU = {};
if (typeof US_DB !== "undefined") for (const r of US_DB) US_RU[r[1]] = r[2];
function tn(name) {
  if (!name) return name;
  const d = L10();
  if (US_RU[name] != null) return LANG === "ru" ? US_RU[name] : (d.us || {})[name] || name;
  if (LANG === "ru") return name;
  if (d.food && d.food[name]) return d.food[name];
  const m = /^(.*) — (сух|варён)\S*$/.exec(name), g = m && d.grain && d.grain[m[1]];
  return g ? `${g[0]} — ${g[m[2] === "сух" ? 1 : 2]}` : name;
}
function tc(c) { return (L10().cat || {})[c] || c; }
function tp(p) { return (L10().por || {})[p] || p; }
// Статичный текст страницы: текстовые узлы и подписи (placeholder, aria-label, title).
function translateDOM(root) {
  const dict = L10().ui || {};
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
  for (const n of nodes) {
    const raw = n.nodeValue, key = raw.replace(/\s+/g, " ").trim();
    if (key && dict[key] != null) n.nodeValue = raw.replace(/\S(?:[\s\S]*\S)?/, () => dict[key]);
    if (/\d/.test(n.nodeValue)) n.nodeValue = nbsp(n.nodeValue);
  }
  if (LANG === "ru") return;
  for (const el of root.querySelectorAll("[placeholder],[aria-label],[title]")) {
    for (const a of ["placeholder", "aria-label", "title"]) { const v = el.getAttribute(a); if (v && dict[v] != null) el.setAttribute(a, dict[v]); }
  }
}
