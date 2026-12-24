/* =========================================================================
 * ورقة الأسئلة مع التظليل (للتصحيح الآلي ببرنامج Remark)
 *
 * المعلم يكتب الأسئلة بالمنصة (اختيار من متعدد بثلاث خيارات أ ب ج / صح وخطأ)، والمنصة تطبع
 * لكل طالب ورقة A4 بالطول خاصة فيه: ترتيب الأسئلة وترتيب الخيارات عشوائي ومربوط برقم هويته.
 *
 * الأسئلة فوق، و"نموذج الإجابة" (شبكة التظليل) أسفل الصفحة الأولى بمكان ثابت بالمليمتر:
 * ٣ أعمدة × ١٠ أسئلة = ٣٠ سؤال، ٣ دوائر بكل سطر (أ ب ج من اليمين). فقالب Remark واحد يقرأ
 * كل الطلاب وكل الاختبارات. الباركود = رقم هوية الطالب. لو الأسئلة ما كفتها الصفحة الأولى
 * تكمل بصفحة ثانية (تنطبع على ظهر الأولى)، والتظليل يبقى بالأولى.
 *
 * التصحيح: لما يُرفع ملف Remark بتقارير الاختبارات، نرجّع إجابات كل طالب لترتيب الأسئلة
 * الأصلي (بخريطة الطالب المحفوظة perms)، ونصحح بمفتاح واحد.
 * ========================================================================= */
import { sb, currentUserId, currentProfile, currentSchoolId, readScopedBySchool, writeWithSchool, gradeLabels, printOrgName, printLogo, ASSET_VERSION } from './core.js';
import { code128Svg } from './answer-sheet.js';
import { mapPaperAnswers } from './grading-core.js';
import { kindLabel, kindOptions } from './exam-kinds.js';
import { downloadWord } from './paper-word.js';

const AR = ['أ', 'ب', 'ج', 'د'];
const EN = ['A', 'B', 'C', 'D'];
// لغة الورقة: العربية (من اليمين) أو الإنجليزية (من اليسار، حروف A B C D، والشبكة معكوسة أفقيًا)
const langOf = paper => ((paper && paper.settings || {}).lang === 'en' ? 'en' : 'ar');
const isEn = paper => langOf(paper) === 'en';
const lettersOf = paper => (isEn(paper) ? EN : AR);
const EN_GRADES = { first_intermediate: 'Grade 7 (1st Intermediate)', second_intermediate: 'Grade 8 (2nd Intermediate)', third_intermediate: 'Grade 9 (3rd Intermediate)' };
const gradeTxt = (paper, g) => (isEn(paper) && EN_GRADES[g]) || gradeLabels[g] || '';
const TX = {
  ar: { tf: ['صح', 'خطأ'], name: 'اسم الطالب', school: 'المدرسة', grade: 'الصف', cls: 'الفصل', score: 'الدرجة', outOf: 'من', exam: 'اختبار', keyCopy: 'نسخة المعلم: الإجابات مظللة', teacher: 'نسخة المعلم', barcode: 'الباركود',
    gridTitle: 'نموذج الإجابة', gridHint: 'ظلّل دائرة واحدة لكل سؤال تظليلًا كاملًا', q: 'السؤال', qs: 'س', ans: 'الإجابة', essayMark: 'درجة المقالي', byMarker: 'يظلّلها المصحح · من', tens: 'عشرات', ones: 'آحاد',
    esScore: (m) => `الدرجة: ......... من ${m}`, qCount: 'عدد الأسئلة', time: 'الزمن', gridOnFirst: 'التظليل في الصفحة الأولى',
    instr: (where) => `اقرأ كل سؤال، ثم ظلّل الإجابة الصحيحة في «نموذج الإجابة» ${where} — إجابة واحدة لكل سؤال`, last: 'آخر الورقة', bottom: 'أسفل الصفحة' },
  en: { tf: ['True', 'False'], name: 'Student name', school: 'School', grade: 'Grade', cls: 'Class', score: 'Score', outOf: 'out of', exam: 'Exam', keyCopy: 'Teacher copy: answers shaded', teacher: 'Teacher copy', barcode: 'Barcode',
    gridTitle: 'Answer Sheet', gridHint: 'Shade one circle completely for each question', q: 'No.', qs: 'Q', ans: 'Answer', essayMark: 'Essay mark', byMarker: 'Shaded by the teacher · out of', tens: 'Tens', ones: 'Ones',
    esScore: (m) => `Mark: ......... / ${m}`, qCount: 'Questions', time: 'Time', gridOnFirst: 'Shade your answers on the first page',
    instr: (where) => `Shade the correct answer in the Answer Sheet ${where} — one answer per question`, last: 'at the end of the paper', bottom: 'at the bottom of the page' },
};
const tx = paper => TX[langOf(paper)];
const GRADES = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
const SLOTS = 3;              // دوائر كل سطر بشبكة التظليل (أ ب ج)
const G_COLS = 2, G_ROWS = 5;
const CAP = G_COLS * G_ROWS;  // أقصى عدد أسئلة في الشبكة الثابتة
const CAP_AUTO = 40, SLOTS_AUTO = 4; // الشبكة المتكيفة: حتى ٤٠ سؤالًا و٤ خيارات
/* الشبكة المتكيفة: تُرسم آخر الورقة (أسفل الصفحة الأخيرة) بعدد أسئلة الورقة وخياراتها.
 * مكانها ثابت من أسفل الصفحة، فالأوراق التي لها العدد نفسه من الأسئلة والخيارات تشترك في قالب Remark واحد. */
const GA = { numW: 9, pitch: 9, bubble: 6.2, pad: 2, rowH: 8, titleH: 7, headH: 5.5, gap: 4, bandGap: 3, block: 5, stripH: 13, bottom: 16 };

/* ---------- أبعاد الصفحة الأولى (مم) - ثابتة لكل الأوراق ---------- */
const P = {
  w: 210, h: 297, side: 12, mark: 6, markInset: 6,
  titleTop: 10, titleH: 15,
  infoTop: 27, infoRowH: 6.6, barcodeW: 56, barModule: 0.36, barH: 10,
  instrTop: 48.5, instrH: 6,
  qTop: 57,
  gridTitleH: 7, gridHeadH: 6.5, gridRowH: 9.5, gridBottomY: 281,
  gNumW: 16, gPitch: 13, gBubble: 7.2, gPad: 4,
};
P.gridTop = P.gridBottomY - (P.gridTitleH + 2 + P.gridHeadH + G_ROWS * P.gridRowH);
P.gridRowsTop = P.gridTop + P.gridTitleH + 2 + P.gridHeadH;
P.gridBottom = P.gridRowsTop + G_ROWS * P.gridRowH;
P.qBottom = P.gridTop - 4;
P.gColW = P.gNumW + SLOTS * P.gPitch + 2 * P.gPad;
P.innerW = P.w - 2 * P.side;
P.gGap = Math.min(16, (P.innerW - G_COLS * P.gColW) / Math.max(1, G_COLS - 1));
P.gOff = (P.innerW - G_COLS * P.gColW - (G_COLS - 1) * P.gGap) / 2; // توسيط الشبكة

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mm = v => `${Math.round(v * 100) / 100}mm`;

// وضع الشبكة: الأوراق المطبوعة سابقًا تبقى على الشبكة الثابتة حتى لا يتغيّر قالبها
const gridMode = paper => (paper.settings || {}).grid || (Object.keys(paper.perms || {}).length ? 'fixed' : 'auto');
const isAuto = paper => gridMode(paper) === 'auto';
/* منطقة التصحيح: مربعات المحاذاة حول شريط الاسم وشبكة التظليل فقط (لا على زوايا الصفحة)،
 * والباركود أكبر داخل الشريط؛ فيصوّر المعلم المنطقة وحدها بدقة أعلى. الأوراق السابقة تبقى على الزوايا. */
const isZone = paper => isAuto(paper) && (paper.settings || {}).zone === true;
const ZB = { module: 0.46, h: 8.5, stripH: 15 };
const stripHOf = paper => (isZone(paper) ? ZB.stripH : GA.stripH);
function zoneMarksHtml(paper, n) {
  const g = autoGeom(n, slotsOf(paper), totalsOf(paper).essay);
  const stripTop = P.h - GA.bottom - g.h - stripHOf(paper);
  const top = Math.max(P.markInset, stripTop - 2.5 - P.mark), bot = P.h - P.markInset - P.mark;
  // الإطار يمر بين المربعات ولا يلمسها (لو قطعها تنقسم المربع لأجزاء ولا يُتعرَّف عليه)
  const gap = 1.5, x0 = P.markInset + P.mark + gap, y0 = top + P.mark / 2, x1 = P.w - P.markInset - P.mark - gap, y1 = bot + P.mark / 2;
  const L = (l, t, w, h) => `<div class="qp-zone" style="left:${mm(l)}; top:${mm(t)}; width:${mm(w)}; height:${mm(h)};"></div>`;
  return [[P.markInset, top], [P.w - P.markInset - P.mark, top], [P.markInset, bot], [P.w - P.markInset - P.mark, bot]]
    .map(([x, y]) => `<div class="qp-mark" style="left:${mm(x)}; top:${mm(y)}; width:${mm(P.mark)}; height:${mm(P.mark)};"></div>`).join('')
    + L(x0, y0, x1 - x0, 0) + L(x0, y1, x1 - x0, 0)
    + L(P.markInset + P.mark / 2, top + P.mark + gap, 0, bot - top - P.mark - 2 * gap) + L(P.w - P.markInset - P.mark / 2, top + P.mark + gap, 0, bot - top - P.mark - 2 * gap);
}
const capOf = paper => (isAuto(paper) ? CAP_AUTO : CAP);
const maxOptsOf = paper => (isAuto(paper) ? SLOTS_AUTO : SLOTS);
const slotsOf = paper => (isAuto(paper) ? Math.max(2, ...paper.questions.map(q => (q.type === 'tf' ? 2 : (q.options || []).length))) : SLOTS);
// الشبكة مجموعات، كل مجموعة ٥ أسئلة، تُصف متجاورة من اليمين؛ وما زاد عن عرض الورقة ينزل صفًّا ثانيًا
// درجة المقالي تُظلَّل بيد المصحح: صف واحد 0..الدرجة حتى 10، وما فوقها صفّان (عشرات + آحاد) كما في ورقة الإجابة
const ESSAY_BUB_MAX = 40;
const essayRows = total => { const t = Math.min(ESSAY_BUB_MAX, Math.ceil(total || 0)); if (!t) return []; return t <= 10 ? [Array.from({ length: t + 1 }, (_, i) => i)] : [Array.from({ length: Math.floor(t / 10) + 1 }, (_, i) => i * 10), Array.from({ length: 10 }, (_, i) => i)]; };
function autoGeom(n, slots, essayTotal = 0) {
  const er = essayRows(essayTotal), essayH = er.length ? GA.bandGap + er.length * 8 + 2 : 0;
  const colW = GA.numW + slots * GA.pitch + 2 * GA.pad;
  const perBand = Math.max(1, Math.floor((P.innerW + GA.gap) / (colW + GA.gap)));
  const blocks = Math.max(1, Math.ceil(n / GA.block));
  const bands = Math.ceil(blocks / perBand);
  const bandH = GA.headH + GA.block * GA.rowH;
  const bodyH = bands * bandH + (bands - 1) * GA.bandGap;
  return { colW, perBand, blocks, bands, bandH, bodyH, essayH, cols: Math.min(blocks, perBand), h: GA.titleH + 2 + bodyH + essayH };
}

/* ---------- مواقع عناصر الورقة للتصحيح بكاميرا الجوال (بنفس صيغة sheetGeometry) ----------
 * الشبكة مثبّتة من أسفل الصفحة، فمواقع الدوائر واحدة سواء جاءت في الصفحة الأولى أو في صفحة لاحقة.
 * الباركود في رأس الصفحة الأولى، أو في شريط الاسم فوق الشبكة إذا جاءت الشبكة في صفحة لاحقة. */
export function paperScanSpec(paper, force = null) {
  const en = isEn(paper), auto = force ? force === 'auto' : isAuto(paper);
  const s = paper.settings || {};
  const types = (s.order === 'tf' ? ['tf', 'mcq'] : ['mcq', 'tf']);
  const kinds = [].concat(...types.map(t => paper.questions.filter(q => q.type === t).map(() => t)));
  const n = kinds.length, slots = slotsOf(paper), tot = totalsOf(paper);
  const X = x => (en ? P.w - x : x);                       // مرآة أفقية للورقة الإنجليزية
  const m = P.markInset + P.mark / 2;
  const geo = { w: P.w, h: P.h, mark: P.mark, marks: [[m, m], [P.w - m, m], [m, P.h - m], [P.w - m, P.h - m]], model: null, essay: null, items: [] };
  const zoneOn = auto && s.zone === true;
  const bcW = code128Svg('1000000000', P.barModule, 7).wMm;
  const headBc = { x: en ? P.w - P.side - P.barcodeW : P.side, y: P.infoTop + 4, w: P.barcodeW, h: 12 };
  let stripBc = null;
  if (auto) {
    const g = autoGeom(n, slots, tot.essay), bottom = P.h - GA.bottom;
    const bodyTop = bottom - g.essayH - g.bodyH, stripTop = bodyTop - 2 - GA.titleH - (zoneOn ? ZB.stripH : GA.stripH);
    if (zoneOn) { const top = Math.max(P.markInset, stripTop - 2.5 - P.mark) + P.mark / 2; geo.marks = [[m, top], [P.w - m, top], [m, P.h - m], [P.w - m, P.h - m]]; geo.zone = true; }
    geo.bubble = GA.bubble; geo.pitch = GA.pitch; geo.rowH = GA.rowH;
    for (let pos = 0; pos < n; pos++) {
      const k = Math.floor(pos / GA.block), r = pos % GA.block, band = Math.floor(k / g.perBand), c = k % g.perBand;
      const inBand = Math.min(g.perBand, g.blocks - band * g.perBand);
      const off = (P.innerW - (inBand * g.colW + (inBand - 1) * GA.gap)) / 2;
      const x = P.innerW - off - (c + 1) * g.colW - c * GA.gap;
      const y = bodyTop + band * (g.bandH + GA.bandGap) + GA.headH + r * GA.rowH + GA.rowH / 2;
      geo.items[pos] = Array.from({ length: kinds[pos] === 'tf' ? 2 : slots }, (_, sI) => [X(P.side + x + g.colW - GA.numW - GA.pad - (sI + 1) * GA.pitch + GA.pitch / 2), y]);
    }
    const rows = essayRows(tot.essay);
    if (rows.length) {
      const top = bottom - (rows.length * 8 + 2), labW = 44, pitch = 9.4, bub = 6.4;
      geo.essay = rows.map((values, ri) => ({ values, pts: values.map((_, i) => [X(P.w - P.side - (labW + (rows.length > 1 ? 17 : 4) + i * pitch) - bub / 2), top + 1 + ri * 8 + 4]) }));
    }
    // شريط الاسم: الباركود ملاصق لطرف الشريط (يسارًا في العربية)
    const x0 = P.side + 3.35;
    if (zoneOn) { const zw = code128Svg('1000000000', ZB.module, ZB.h).wMm; stripBc = { x: (en ? P.w - x0 - zw : x0) - 2, y: stripTop + 0.4, w: zw + 4, h: ZB.h + 0.4 }; }
    else stripBc = { x: (en ? P.w - x0 - bcW : x0) - 2, y: stripTop + 0.3, w: bcW + 4, h: 7.6 };
  } else {
    geo.bubble = P.gBubble; geo.pitch = P.gPitch; geo.rowH = P.gridRowH;
    for (let pos = 0; pos < Math.min(n, CAP); pos++) {
      const c = Math.floor(pos / G_ROWS), r = pos % G_ROWS;
      const x = P.w - P.side - P.gOff - (c + 1) * P.gColW - c * P.gGap;
      const y = P.gridRowsTop + r * P.gridRowH + P.gridRowH / 2;
      geo.items[pos] = Array.from({ length: kinds[pos] === 'tf' ? 2 : SLOTS }, (_, sI) => [X(x + P.gColW - P.gNumW - P.gPad - (sI + 1) * P.gPitch + P.gPitch / 2), y]);
    }
  }
  geo.barcode = zoneOn ? stripBc : headBc;
  return { zone: zoneOn, mode: auto ? 'auto' : 'fixed', geo, stripBc, kinds, n, slots: auto ? slots : SLOTS, essayTotal: auto ? tot.essay : 0, essayAll: tot.essay, lang: langOf(paper), tfCount: kinds.filter(k => k === 'tf').length, tfFirst: s.order === 'tf', points: paper.questions.map(markOf) };
}

/* ---------- التنسيق والدرجات والأسئلة المقالية (لا تدخل في توقيع الهيكل ولا في شبكة التظليل) ---------- */
const FMT_DEF = { size: 'm', opts: 'auto', gap: 'm', cols: 1, heads: true, showMarks: true, total: true, time: '', digits: 'latin' };
const FS = { s: 9, m: 10, l: 11.5 };
const fmtOf = paper => ({ ...FMT_DEF, ...((paper.settings || {}).fmt || {}) });
const essaysOf = paper => (Array.isArray((paper.settings || {}).essays) ? paper.settings.essays : []);
const markOf = q => { const v = Number(q && q.marks); return Number.isFinite(v) && v > 0 ? v : 1; };
const num = v => String(Math.round(v * 100) / 100);
const marksTxt = (v, en) => (en ? `${num(v)} ${v === 1 ? 'mark' : 'marks'}` : v === 1 ? 'درجة واحدة' : v === 2 ? 'درجتان' : v >= 3 && v <= 10 && Number.isInteger(v) ? `${num(v)} درجات` : `${num(v)} درجة`);
function totalsOf(paper) {
  const obj = paper.questions.reduce((a, q) => a + markOf(q), 0);
  const essay = essaysOf(paper).reduce((a, q) => a + markOf(q), 0);
  return { obj, essay, all: obj + essay };
}

/* ---------- الرياضيات: ما بين علامتي $ يُعرض معادلةً (كسر، أس، دليل، جذر) ----------
 * {بسط}/{مقام} أو 3/4 ← كسر · س^2 أو س^{2ن} ← أس · س_1 ← دليل · √{...} ← جذر
 * الاتجاه تلقائي: معادلة فيها حروف لاتينية تُكتب من اليسار، وغيرها من اليمين كما في الكتاب المدرسي */
const TOK = '[0-9A-Za-z\\u0660-\\u0669\\u0621-\\u064A.]+';
function mathHtml(src) {
  let t = esc(src);
  const frac = (a, b) => `<span class="fr"><span>${a}</span><span>${b}</span></span>`;
  t = t.replace(/√\{([^{}]*)\}|√\(([^()]*)\)/g, (_, a, b) => `<span class="rt">√<span class="rd">${a != null ? a : b}</span></span>`);
  t = t.replace(/\{([^{}]*)\}\s*\/\s*\{([^{}]*)\}/g, (_, a, b) => frac(a, b));
  t = t.replace(/\^\{([^{}]*)\}/g, '<sup>$1</sup>').replace(/_\{([^{}]*)\}/g, '<sub>$1</sub>');
  t = t.replace(new RegExp(`(${TOK})\\/(${TOK})`, 'g'), (_, a, b) => frac(a, b));
  t = t.replace(/\^([0-9A-Za-z\u0660-\u0669\u0621-\u064A+\-−]+)/g, '<sup>$1</sup>').replace(/_([0-9A-Za-z\u0660-\u0669\u0621-\u064A]+)/g, '<sub>$1</sub>');
  return t;
}
/* ---------- المعادلات (مثل محرر معادلات Word) ----------
 * تُحفظ داخل النص بين \( و \) بصيغة LaTeX، وتُكتب بمحرر مرئي (MathLive) وتُعرض وتُطبع معادلةً حقيقية. */
let ML = null, mlLoading = null, mlCss = '', mlCssReady = Promise.resolve();
const ML_BASE = '/vendor/mathlive/';
export function ensureMath() {
  if (ML) return Promise.resolve(ML);
  if (!mlLoading) {
    if (!document.getElementById('ml-static-css')) { const l = document.createElement('link'); l.id = 'ml-static-css'; l.rel = 'stylesheet'; l.href = ML_BASE + 'mathlive-static.css'; document.head.appendChild(l); }
    // أنماط المعادلات تُضمَّن نصًّا في نافذة الطباعة (روابط الخطوط مطلقة)
    // والخطوط مضمّنة فيها (data:) لأن نافذة الطباعة قد لا تحمّل ملفات خارجية
    mlCssReady = fetch(ML_BASE + 'mathlive-static.css').then(r => r.text()).then(async t => {
      const names = [...new Set([...t.matchAll(/url\(fonts\/([^)]+)\)/g)].map(m => m[1]))];
      const data = {};
      await Promise.all(names.map(n => fetch(ML_BASE + 'fonts/' + n).then(r => r.blob()).then(b => new Promise(res => { const fr = new FileReader(); fr.onload = () => { data[n] = fr.result; res(); }; fr.onerror = () => res(); fr.readAsDataURL(b); })).catch(() => {})));
      mlCss = t.replace(/url\(fonts\/([^)]+)\)/g, (m, n) => `url(${data[n] || location.origin + ML_BASE + 'fonts/' + n})`);
    }).catch(() => {});
    mlLoading = import(ML_BASE + 'mathlive.min.mjs').then(m => {
      ML = m;
      try { m.MathfieldElement.fontsDirectory = location.origin + ML_BASE + 'fonts/'; m.MathfieldElement.soundsDirectory = null; m.MathfieldElement.plonkSound = null; m.MathfieldElement.keypressSound = null; } catch (e) { /* إعدادات اختيارية */ }
      return m;
    }).catch(e => { mlLoading = null; throw e; });
  }
  return mlLoading;
}
// للطباعة: المحرك وأنماطه مع الخطوط
export async function ensureMathPrint() {
  const m = await ensureMath();
  await mlCssReady;
  return m;
}
const hasEq = t => /\\\(/.test(String(t || ''));
function eqHtml(latex) {
  if (ML) { try { return `<span class="eq" dir="ltr">${ML.convertLatexToMarkup(latex)}</span>`; } catch (e) { /* نعرض النص */ } }
  return `<span class="eq raw" dir="ltr">${esc(latex)}</span>`;
}
// يقسم النص إلى نص عادي ومعادلات
export function splitEq(text) {
  const out = [], str = String(text == null ? '' : text), re = /\\\(([\s\S]*?)\\\)/g;
  let last = 0, m;
  while ((m = re.exec(str))) { if (m.index > last) out.push({ t: str.slice(last, m.index) }); out.push({ eq: m[1], at: m.index, end: re.lastIndex }); last = re.lastIndex; }
  if (last < str.length) out.push({ t: str.slice(last) });
  return out;
}

export function rich(text) {
  if (hasEq(text)) return splitEq(text).map(x => (x.eq != null ? eqHtml(x.eq) : richOld(x.t))).join('');
  return richOld(text);
}
function richOld(text) {
  const parts = String(text == null ? '' : text).split('$');
  if (parts.length < 3 || parts.length % 2 === 0) return esc(text);
  return parts.map((seg, i) => (i % 2 ? `<span class="mth" dir="${/[A-Za-z]/.test(seg) ? 'ltr' : 'rtl'}">${mathHtml(seg)}</span>` : esc(seg))).join('');
}

/* ---------- العشوائية: ثابتة لكل طالب (نفس الطالب = نفس الورقة لو انطبعت مرة ثانية) ---------- */
function hashStr(s) { let h = 1779033703 ^ s.length; for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function shuffled(arr, rand) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const optCount = q => (q.type === 'tf' ? 2 : (q.options || []).length);
// توقيع هيكل الورقة: لو تغيّر (عدد/نوع/عدد خيارات/الترتيب/الخلط) تتغيّر أوراق الطلاب
// نصوص القراءة (فهم المقروء): settings.passages = [{ id, title, text, img }]، والسؤال مرتبط بنصه عبر q.pid
const passagesOf = p => (((p && p.settings) || {}).passages || []);
const psgOf = (p, id) => (id ? passagesOf(p).find(x => x.id === id) : null);
// أسئلة النص الواحد تبقى متتالية: تُخلط النصوص (كوحدة) والأسئلة المنفردة، ويبقى ترتيب أسئلة النص كما هو
function unitsOf(paper, idxs) {
  const units = [], byP = new Map();
  idxs.forEach(i => {
    const pid = paper.questions[i].pid;
    if (pid && psgOf(paper, pid)) { if (!byP.has(pid)) { const u = []; byP.set(pid, u); units.push(u); } byP.get(pid).push(i); }
    else units.push([i]);
  });
  return units;
}

function structSig(paper) {
  const s = paper.settings || {};
  return [paper.questions.map(q => q.type + optCount(q) + (q.fixOpts ? 'f' : '') + (q.pid && psgOf(paper, q.pid) ? '@' + q.pid.slice(0, 6) : '')).join(','), s.order || 'mcq', s.shuffleQ !== false ? 1 : 0, s.shuffleOpts !== false ? 1 : 0].join('|');
}
// ترتيب الأسئلة بورقة الطالب (q[موضع] = رقم السؤال الأصلي) وترتيب الخيارات (o[موضع][خانة] = الخيار الأصلي)
function makePerm(paper, nationalId) {
  const s = paper.settings || {};
  const rand = rng(hashStr(`${paper.id}|${nationalId}|${s.seed || 0}`));
  const groups = (s.order === 'tf' ? ['tf', 'mcq'] : ['mcq', 'tf']).map(t => paper.questions.map((q, i) => (q.type === t ? i : -1)).filter(i => i >= 0));
  const q = [].concat(...groups.map(g => { const u = unitsOf(paper, g); return [].concat(...(s.shuffleQ !== false ? shuffled(u, rand) : u)); }));
  const o = q.map(i => { const qq = paper.questions[i]; const base = [...Array(optCount(qq)).keys()]; return qq.type === 'mcq' && s.shuffleOpts !== false && !qq.fixOpts ? shuffled(base, rand) : base; });
  return { q, o };
}
// الترتيب الأصلي (نسخة المعلم)
function identityPerm(paper) {
  const s = paper.settings || {};
  const groups = (s.order === 'tf' ? ['tf', 'mcq'] : ['mcq', 'tf']).map(t => paper.questions.map((q, i) => (q.type === t ? i : -1)).filter(i => i >= 0));
  const q = [].concat(...groups.map(g => [].concat(...unitsOf(paper, g))));
  return { q, o: q.map(i => [...Array(optCount(paper.questions[i])).keys()]) };
}

/* =========================================================================
 * رسم الورقة
 * ========================================================================= */
const PAPER_STYLES = `
  .eq { display:inline-block; direction:ltr; unicode-bidi:isolate; vertical-align:middle; margin:0 0.4mm; line-height:1; font-weight:400; }
  .eq .ML__latex { font-size:1.12em; }
  .eq.raw { font-family:monospace; color:#900; }
  * { box-sizing:border-box; margin:0; padding:0; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  html, body { background:#fff; }
  body { font-family:'Tahoma','Arial',sans-serif; color:#16233A; }
  .qp-page { position:relative; width:210mm; height:297mm; overflow:hidden; background:#fff; page-break-after:always; break-after:page; }
  .qp-page:last-child { page-break-after:auto; break-after:auto; }
  .qp-abs { position:absolute; }
  .qp-mark { position:absolute; background:#000; }
  .qp-zone { position:absolute; border-top:0.3mm dashed #9aa6b8; border-left:0.3mm dashed #9aa6b8; pointer-events:none; }
  .qp-title { position:absolute; text-align:center; display:flex; flex-direction:column; justify-content:center; line-height:1.4; }
  .qp-title b { font-size:15pt; font-weight:900; }
  .qp-title span { font-size:9pt; color:#3c4a60; font-weight:700; }
  .qp-cell { position:absolute; display:flex; align-items:center; padding:0 2mm; white-space:nowrap; overflow:hidden; font-size:9pt; border:0.25mm solid #9aa6b8; }
  .qp-cell.lbl { background:#1d3557; color:#fff; font-weight:700; justify-content:center; border-color:#1d3557; }
  .qp-cell.val { font-weight:700; background:#fff; }
  .qp-bcbox { position:absolute; border:0.35mm solid #1d3557; border-radius:2mm; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:0.8mm; background:#fff; }
  .qp-instr { position:absolute; display:flex; align-items:center; justify-content:center; font-size:8.6pt; font-weight:700; background:#eef1f6; border-radius:1.5mm; color:#1d3557; text-align:center; padding:0 3mm; }
  .qp-qarea { position:absolute; overflow:hidden; }
  .qp-page.qp-blank { background:#fff; }
  .qb { border:0.25mm solid #b9c3d1; border-radius:1.6mm; margin-bottom:1.3mm; overflow:hidden; break-inside:avoid; }
  .qb-q { background:#eef1f6; padding:0.9mm 2.2mm; font-weight:700; font-size:var(--qfs,10pt); line-height:1.45; }
  .qb-q .n { color:#1d3557; font-weight:900; margin-inline-end:1.2mm; }
  .qb-opts { display:grid; font-size:var(--ofs,9.6pt); line-height:1.4; }
  .qb-opts.c3 { grid-template-columns:repeat(3, minmax(0,1fr)); }
  .qb-opts.c4 { grid-template-columns:repeat(4, minmax(0,1fr)); }
  .qb-opts.c4 .qb-o:not(:nth-child(4n+1)) { border-inline-start:0.2mm solid #dde3ec; }
  .qp-qarea.two { display:flex; flex-wrap:wrap; align-content:flex-start; column-gap:3mm; }
  .qp-qarea.two .qb { width:calc(50% - 1.5mm); } .qp-qarea.two .qb.es, .qp-qarea.two .qb-head { width:100%; }
  .qb-opts.c2 { grid-template-columns:repeat(2, minmax(0,1fr)); }
  .qb-opts.c1 { grid-template-columns:minmax(0,1fr); }
  .qb-o { display:flex; align-items:flex-start; gap:1.4mm; padding:0.8mm 1.8mm; border-top:0.2mm solid #dde3ec; }
  .qb-opts.c3 .qb-o:not(:nth-child(3n+1)), .qb-opts.c2 .qb-o:not(:nth-child(2n+1)) { border-inline-start:0.2mm solid #dde3ec; }
  .qb-o .l { flex-shrink:0; width:4.6mm; height:4.6mm; border:0.3mm solid #1d3557; border-radius:1mm; display:flex; align-items:center; justify-content:center; font-weight:900; font-size:8pt; color:#1d3557; margin-top:0.2mm; }
  .qb-o.correct { background:#e3f3ea; font-weight:700; }
  .qb-o.correct .l { background:#1d3557; color:#fff; }
  .qp-grid-title { position:absolute; display:flex; align-items:center; justify-content:center; gap:3mm; background:#1d3557; color:#fff; font-weight:900; font-size:10.5pt; border-radius:1.6mm; }
  .qp-gbox { position:absolute; border:0.35mm solid #1d3557; border-radius:1.8mm; overflow:hidden; background:#fff; }
  .qp-ghead { position:absolute; background:#1d3557; color:#fff; font-weight:700; font-size:9.5pt; display:flex; align-items:center; justify-content:center; }
  .qp-gnum { position:absolute; display:flex; align-items:center; justify-content:center; font-weight:900; font-size:12pt; background:#eef1f6; color:#1d3557; direction:ltr; }
  .qp-grule { position:absolute; height:0; border-top:0.2mm solid #d3dae5; }
  .qp-bubble { position:absolute; border:0.3mm solid #222; border-radius:50%; display:flex; align-items:center; justify-content:center; color:#8a8a8a; font-weight:700; line-height:1; font-size:10pt; background:#fff; }
  .qp-bubble.fill { background:#000; color:#000; border-color:#000; }
  .qp-foot { position:absolute; text-align:center; font-size:6.8pt; color:#6a7486; }
  .qp-ex { display:inline-block; width:3.4mm; height:3.4mm; border:0.3mm solid #000; border-radius:50%; vertical-align:middle; margin:0 0.8mm; }
  .qp-ex.fill { background:#000; }
  .qp-cont { position:absolute; display:flex; justify-content:space-between; align-items:center; font-size:9pt; font-weight:700; border-bottom:0.4mm solid #1d3557; padding-bottom:1mm; }
  .mth { unicode-bidi:isolate; display:inline-block; white-space:nowrap; font-family:'Cambria Math','Times New Roman','Tahoma',serif; font-size:1.06em; padding:0 0.6mm; }
  .mth .fr { display:inline-flex; flex-direction:column; vertical-align:middle; text-align:center; margin:0 0.5mm; line-height:1.15; font-size:0.92em; }
  .mth .fr span:first-child { border-bottom:0.25mm solid currentColor; padding:0 0.8mm 0.2mm; } .mth .fr span:last-child { padding:0.2mm 0.8mm 0; }
  .mth .rt { white-space:nowrap; } .mth .rd { border-top:0.25mm solid currentColor; padding:0 0.5mm; margin-inline-start:-0.2mm; }
  .mth sup, .mth sub { font-size:0.72em; line-height:0; }
  .qb-head { display:flex; justify-content:space-between; align-items:baseline; gap:3mm; font-weight:900; font-size:var(--qfs,10pt); color:#1d3557; border-bottom:0.45mm solid #1d3557; padding:0.6mm 0.5mm 0.8mm; margin:1.2mm 0 1.4mm; break-after:avoid; }
  .qb-psg { border:0.35mm solid #1d3557; border-radius:1.6mm; padding:1.6mm 2.4mm 1.8mm; margin:1mm 0 1.2mm; background:#fff; font-size:var(--qfs,10pt); line-height:var(--lh,1.75); }
  .qb-psg .psg-lead { font-weight:800; font-size:0.9em; color:#1d3557; margin-bottom:0.8mm; }
  .qb-psg .psg-t { font-weight:900; text-align:center; margin-bottom:0.6mm; }
  .qb-psg .psg-x { white-space:pre-wrap; text-align:justify; }
  .qb-psg.ref { border-style:dashed; padding:0.8mm 2.4mm; font-weight:700; font-size:0.9em; color:#1d3557; }
  .qp-qarea.two .qb-psg { width:100%; }
  .qb-head em { font-style:normal; font-weight:700; font-size:0.86em; white-space:nowrap; }
  .qb-q .mk { float:left; font-weight:700; font-size:0.84em; color:#3c4a60; margin-inline-start:2mm; white-space:nowrap; }
  .qp-qarea.gap-s .qb { margin-bottom:0.7mm; } .qp-qarea.gap-s .qb-q { padding:0.5mm 2mm; } .qp-qarea.gap-s .qb-o { padding:0.45mm 1.6mm; }
  .qp-qarea.gap-l .qb { margin-bottom:2.4mm; } .qp-qarea.gap-l .qb-q { padding:1.5mm 2.4mm; } .qp-qarea.gap-l .qb-o { padding:1.3mm 2mm; }
  .qb.es .es-body { position:relative; padding:0 2mm 1.6mm; }
  .qb.es .es-ln { display:block; height:var(--lh, 8mm); border-bottom:0.2mm dotted #5c6779; }
  .qp-qarea.gap-s .es-ln { height:var(--lh, 7mm); } .qp-qarea.gap-l .es-ln { height:var(--lh, 9mm); }
  .qp-page.gm .qp-cont { padding-inline:9mm; }
  .qp-stu.tight .qb { margin-bottom:0.6mm; } .qp-stu.tight .qb-q { padding:0.35mm 2mm; line-height:1.3; } .qp-stu.tight .qb-o { padding:0.3mm 1.6mm; line-height:1.25; }
  .qp-stu.tight .qb-head { margin:0.6mm 0 0.7mm; padding-bottom:0.4mm; } .qp-stu.tight .qb.es .es-body { padding-bottom:0.8mm; } .qp-stu.tight .qb.es .es-score { margin-top:0.7mm; }
  .qb.es .es-key { position:absolute; inset:0 2mm auto 2mm; padding-top:1.6mm; font-size:var(--ofs,9.6pt); line-height:8mm; color:#0b6b3a; font-weight:700; white-space:pre-wrap; }
  .qb.es .es-score { display:block; width:max-content; margin:1.4mm auto 0 0; background:#fff; border:0.3mm solid #1d3557; border-radius:1.2mm; padding:0.5mm 2mm; font-size:8.5pt; font-weight:700; color:#1d3557; direction:rtl; }
  .qp-score { position:absolute; border:0.4mm solid #1d3557; border-radius:2mm; display:flex; flex-direction:column; overflow:hidden; background:#fff; text-align:center; }
  .qp-score b { background:#1d3557; color:#fff; font-size:8pt; padding:0.5mm 0; } .qp-score span { flex:1; display:flex; align-items:flex-end; justify-content:center; font-size:8.5pt; font-weight:700; padding-bottom:0.8mm; color:#1d3557; }
  .qb-img { display:flex; justify-content:center; padding:1.2mm 2mm 1mm; background:#fff; }
  .qb-img img { display:block; object-fit:contain; }
  .qp-stu.imgs .qb-img img { zoom:0.78; } .qp-stu.imgs2 .qb-img img { zoom:0.6; } .qp-stu.imgs .qb-img { padding:0.6mm 2mm 0.4mm; }
  .qp-stu.ltr .qb-q .mk { float:right; }
  .qp-stu.ltr .qb.es .es-score { margin:1.4mm 0 0 auto; direction:ltr; }
  .qp-stu.ltr .qp-qarea, .qp-stu.ltr .qp-instr, .qp-stu.ltr .qp-title { direction:ltr; }
  .qp-agrid { position:absolute; display:flex; flex-direction:column; background:#fff; }
  .qp-astrip { display:none; align-items:center; justify-content:space-between; gap:4mm; border:0.35mm solid #1d3557; border-radius:1.8mm; padding:0 3mm; }
  .qp-agrid.with-strip .qp-astrip { display:flex; }
  .qp-astrip b { display:block; font-size:10pt; } .qp-astrip span { font-size:8pt; color:#3c4a60; }
  .qp-astrip .bc { display:flex; flex-direction:column; align-items:center; direction:ltr; } .qp-astrip .bc i { font-style:normal; font:700 7.5pt 'Courier New',monospace; letter-spacing:0.5mm; }
  .qp-es-strip { border:0.35mm solid #1d3557; border-radius:1.8mm; overflow:hidden; background:#fff; }
  .qp-es-lab { position:absolute; top:0; background:#1d3557; color:#fff; display:flex; flex-direction:column; align-items:center; justify-content:center; line-height:1.35; }
  .qp-es-lab b { font-size:9.5pt; } .qp-es-lab span { font-size:7pt; font-weight:400; }
  .qp-es-rl { position:absolute; display:flex; align-items:center; justify-content:center; font-size:7.5pt; font-weight:700; color:#1d3557; }
  .qp-a3 { position:relative; width:420mm; height:297mm; overflow:hidden; background:#fff; page-break-after:always; break-after:page; }
  .qp-a3:last-child { page-break-after:auto; break-after:auto; }
  .qp-a3 .qp-page { position:absolute; top:0; margin:0 !important; box-shadow:none !important; page-break-after:auto; break-after:auto; }
  .qp-a3 .qp-page.pr { right:0; } .qp-a3 .qp-page.pl { left:0; }
  .qp-a3 .qp-cut3 { position:absolute; left:210mm; top:0; bottom:0; width:0; border-left:0.3mm dashed #888; z-index:3; }
  .qp-a3 .qp-cut3 span { position:absolute; left:-2.4mm; font-size:10pt; color:#666; background:#fff; }
  /* A4 بالعرض لطالب واحد: صفحتاه متجاورتان مصغّرتان (A5 لكل صفحة) */
  /* التصغير بـ transform لا يعيد توزيع النص، فيبقى توزيع الأسئلة كما قيس تمامًا (zoom قد يغيّر التفاف السطور فيُقص سؤال) */
  .qp-a3.a4l1 { width:297mm; height:210mm; }
  /* A4 بالعرض لطالب واحد: الصفحة تُصغَّر من البداية (قبل توزيع الأسئلة) فيتطابق القياس مع الطباعة ولا يُقص شيء */
  body.l1 .qp-page { zoom:0.70711; }
  .qp-a3.a4l1 .qp-cut3 { left:148.5mm; } .qp-a3.a4l1 .qp-cut3 span { display:none; }
  @media screen { .qp-a3 { margin:0 auto 8mm; box-shadow:0 2px 14px rgba(0,0,0,.18); } }
  @media screen { body { background:#e9ecf1; padding:10mm 0; } .qp-page { margin:0 auto 8mm; box-shadow:0 2px 14px rgba(0,0,0,.18); } .qp-bar { position:sticky; top:0; z-index:5; display:flex; flex-wrap:wrap; gap:6px 14px; justify-content:center; align-items:center; padding:10px; background:#16233A; color:#fff; font:600 14px Tahoma; margin:-10mm 0 10mm; } .qp-bar button { font:700 14px Tahoma; padding:8px 18px; border-radius:8px; border:0; cursor:pointer; background:#fff; color:#16233A; } }
  @media print { .qp-bar { display:none; } }
`;

// توزيع الخيارات: ٣ بسطر للقصيرة، وإلا ٢ أو كل خيار بسطر
function optCols(texts, mode, half) {
  if (mode === 'col') return 'c1';
  if (half && mode !== 'row') { const mx = Math.max(0, ...texts.map(t => String(t || '').replace(/\$/g, '').length)); return texts.length === 2 ? (mx <= 36 ? 'c2' : 'c1') : texts.length === 4 ? (mx <= 9 ? 'c4' : mx <= 30 ? 'c2' : 'c1') : (mx <= 16 ? 'c3' : 'c1'); }
  if (texts.length === 4 && mode !== 'row') { const m4 = Math.max(0, ...texts.map(t => String(t || '').length)); return m4 <= 34 ? 'c4' : m4 <= 80 ? 'c2' : 'c1'; }
  if (mode === 'row' && texts.length === 4) return 'c4';
  if (mode === 'row') return texts.length === 2 ? 'c2' : 'c3';
  const max = Math.max(0, ...texts.map(t => String(t || '').length));
  if (texts.length === 2) return max <= 80 ? 'c2' : 'c1';
  return max <= 90 ? 'c3' : 'c1';
}

// صورة السؤال (رسم هندسي، شكل، خريطة…): تُطبع تحت نص السؤال بعرض ثابت بالمليمتر حتى لا يتغيّر توزيع الصفحات
const IMG_W = { s: 34, m: 52, l: 76 };
function imgHtml(q, half) {
  const im = q && q.img; if (!im || !im.src) return '';
  let w = Math.min(IMG_W[im.size] || IMG_W.m, half ? 80 : 170);
  const ratio = im.w > 0 && im.h > 0 ? im.h / im.w : 0.6;
  let h = w * ratio; if (h > 75) { h = 75; w = h / ratio; }
  return `<div class="qb-img"><img src="${esc(im.src)}" alt="" style="width:${mm(w)}; height:${mm(h)};"></div>`;
}

function questionBlock(paper, perm, pos, key) {
  const q = paper.questions[perm.q[pos]];
  const n = pos + 1;
  const f = fmtOf(paper);
  const en = isEn(paper), LT = lettersOf(paper);
  const mk = f.showMarks ? `<span class="mk">(${marksTxt(markOf(q), en)})</span>` : '';
  const correctSlots = key ? acceptedOf(q).map(a => perm.o[pos].indexOf(a)) : [];
  let opts;
  if (q.type === 'tf') {
    opts = `<div class="qb-opts c2">${tx(paper).tf.map((t, s) => `<div class="qb-o${correctSlots.includes(s) ? ' correct' : ''}"><span class="l">${s === 0 ? '✓' : '✗'}</span><span>${t}</span></div>`).join('')}</div>`;
  } else {
    const texts = perm.o[pos].map(oi => q.options[oi]);
    opts = `<div class="qb-opts ${optCols(texts, f.opts, Number(f.cols) === 2)}">${texts.map((t, s) => `<div class="qb-o${correctSlots.includes(s) ? ' correct' : ''}"><span class="l">${LT[s]}</span><span>${rich(t)}</span></div>`).join('')}</div>`;
  }
  return `<div class="qb"><div class="qb-q">${mk}<span class="n">${n}-</span>${rich(q.text)}</div>${imgHtml(q, Number(f.cols) === 2)}${opts}</div>`;
}

// السؤال المقالي: نص + سطور للإجابة + خانة درجة يكتبها المصحح (لا يدخل شبكة التظليل)
function essayBlock(paper, i, n, key) {
  const q = essaysOf(paper)[i];
  const lines = Math.min(20, Math.max(1, Number(q.lines) || 3));
  const m = markOf(q);
  return `<div class="qb es"><div class="qb-q"><span class="mk">(${marksTxt(m, isEn(paper))})</span><span class="n">${n}-</span>${rich(q.text)}</div>${imgHtml(q, false)}
    <div class="es-body">${key && q.model ? `<div class="es-key">${rich(q.model)}</div>` : ''}${'<i class="es-ln"></i>'.repeat(lines)}<span class="es-score">${tx(paper).esScore(num(m))}</span></div></div>`;
}
const ORD = ['الأول', 'الثاني', 'الثالث'];
const HEAD_EN = { mcq: 'Choose the correct answer, then shade it in the Answer Sheet', tf: 'Shade (✓) if the statement is true and (✗) if it is false in the Answer Sheet', essay: 'Answer the following questions' };
const HEAD_TXT = { mcq: 'اختر الإجابة الصحيحة فيما يأتي، ثم ظلّلها في نموذج الإجابة', tf: 'ظلّل (✓) للعبارة الصحيحة و(✗) للعبارة الخاطئة في نموذج الإجابة', essay: 'أجب عن الأسئلة الآتية' };
// كل بلوكات الورقة بالترتيب: عناوين الأقسام + الموضوعي + المقالي
// كتلة النص: تُطبع قبل أول سؤال عليه، وإذا جاءت أسئلة أخرى عليه في قسم لاحق يُشار إليه
function passageBlock(paper, ps, n) {
  const en = isEn(paper);
  const lead = en ? `Read the following passage${n > 1 ? ` (${n})` : ''}, then answer the questions` : `اقرأ النص الآتي${n > 1 ? ` (${['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس'][n] || n})` : ''}، ثم أجب عن الأسئلة التي تليه`;
  return `<div class="qb-psg"><div class="psg-lead">${lead}</div>${ps.title ? `<div class="psg-t">${rich(ps.title)}</div>` : ''}<div class="psg-x">${rich(ps.text || '')}</div>${imgHtml(ps, false)}</div>`;
}
function passageRef(paper, ps) {
  return `<div class="qb-psg ref">${isEn(paper) ? 'Refer to the passage' : 'ارجع إلى النص'}${ps.title ? ` «${rich(ps.title)}»` : ''}</div>`;
}

function allBlocks(paper, perm, key) {
  const f = fmtOf(paper), es = essaysOf(paper);
  let out = '', sec = 0, last = null, lastPid = null;
  const shown = new Map(), pnum = () => shown.size + 1;
  const psg = (q) => {
    const ps = q && q.pid ? psgOf(paper, q.pid) : null;
    if (!ps) { lastPid = null; return ''; }
    if (ps.id === lastPid) return '';
    lastPid = ps.id;
    if (shown.has(ps.id)) return passageRef(paper, ps);
    shown.set(ps.id, pnum());
    return passageBlock(paper, ps, passagesOf(paper).length > 1 ? shown.get(ps.id) : 1);
  };
  const en = isEn(paper);
  const head = (type, total) => (f.heads ? `<div class="qb-head"><span>${en ? `Question ${++sec}: ${HEAD_EN[type]}` : `السؤال ${ORD[sec++] || ''}: ${HEAD_TXT[type]}`}</span>${f.showMarks ? `<em>${marksTxt(total, en)}</em>` : ''}</div>` : '');
  perm.q.forEach((qi, pos) => {
    const t = paper.questions[qi].type;
    if (t !== last) { out += head(t, paper.questions.filter(q => q.type === t).reduce((a, q) => a + markOf(q), 0)); last = t; lastPid = null; }
    out += psg(paper.questions[qi]);
    out += questionBlock(paper, perm, pos, key);
  });
  if (es.length) { out += head('essay', es.reduce((a, q) => a + markOf(q), 0)); lastPid = null; es.forEach((q, i) => { out += psg(q); out += essayBlock(paper, i, perm.q.length + i + 1, key); }); }
  return out;
}

function marksHtml() {
  return [[P.markInset, P.markInset], [P.w - P.markInset - P.mark, P.markInset], [P.markInset, P.h - P.markInset - P.mark], [P.w - P.markInset - P.mark, P.h - P.markInset - P.mark]]
    .map(([x, y]) => `<div class="qp-mark" style="left:${mm(x)}; top:${mm(y)}; width:${mm(P.mark)}; height:${mm(P.mark)};"></div>`).join('');
}

// شبكة التظليل أسفل الصفحة الأولى: الأعمدة من اليمين (١-١٠ أقصى اليمين)، أ أقصى يمين كل سطر
function gridHtml(paper, perm, key) {
  const n = perm.q.length, en = isEn(paper), t = tx(paper), LT = lettersOf(paper);
  const mx = (left, w) => (en ? P.w - left - w : left);
  let h = `<div class="qp-grid-title" style="left:${mm(P.side)}; top:${mm(P.gridTop)}; width:${mm(P.innerW)}; height:${mm(P.gridTitleH)};">${t.gridTitle} <span style="font-weight:400; font-size:8.5pt;">${t.gridHint} <span class="qp-ex fill" style="border-color:#fff; background:#fff;"></span></span></div>`;
  const top = P.gridTop + P.gridTitleH + 2;
  for (let c = 0; c < G_COLS; c++) {
    const x = P.w - P.side - P.gOff - (c + 1) * P.gColW - c * P.gGap; // العمود الأول يمين
    const boxH = P.gridHeadH + G_ROWS * P.gridRowH;
    h += `<div class="qp-gbox" style="left:${mm(mx(x, P.gColW))}; top:${mm(top)}; width:${mm(P.gColW)}; height:${mm(boxH)};"></div>`;
    h += `<div class="qp-ghead" style="left:${mm(mx(x + P.gColW - P.gNumW, P.gNumW))}; top:${mm(top)}; width:${mm(P.gNumW)}; height:${mm(P.gridHeadH)};">${t.q}</div>`;
    h += `<div class="qp-ghead" style="left:${mm(mx(x, P.gColW - P.gNumW))}; top:${mm(top)}; width:${mm(P.gColW - P.gNumW)}; height:${mm(P.gridHeadH)};">${t.ans}</div>`;
    for (let r = 0; r < G_ROWS; r++) {
      const pos = c * G_ROWS + r;
      const y = P.gridRowsTop + r * P.gridRowH;
      if (r > 0) h += `<div class="qp-grule" style="left:${mm(mx(x, P.gColW))}; top:${mm(y)}; width:${mm(P.gColW)};"></div>`;
      h += `<div class="qp-gnum" style="left:${mm(mx(x + P.gColW - P.gNumW, P.gNumW))}; top:${mm(y)}; width:${mm(P.gNumW)}; height:${mm(P.gridRowH)};">${pos < n ? pos + 1 : ''}</div>`;
      if (pos >= n) continue;
      const q = paper.questions[perm.q[pos]];
      const correctSlots = key ? acceptedOf(q).map(a => perm.o[pos].indexOf(a)) : [];
      for (let s = 0; s < optCount(q); s++) {
        const bx = x + P.gColW - P.gNumW - P.gPad - (s + 1) * P.gPitch + (P.gPitch - P.gBubble) / 2;
        const label = q.type === 'tf' ? (s === 0 ? '✓' : '✗') : LT[s];
        h += `<div class="qp-bubble${correctSlots.includes(s) ? ' fill' : ''}" style="left:${mm(mx(bx, P.gBubble))}; top:${mm(y + (P.gridRowH - P.gBubble) / 2)}; width:${mm(P.gBubble)}; height:${mm(P.gBubble)};">${label}</div>`;
      }
    }
  }
  return h;
}

// الشبكة المتكيفة: بلوك يُثبَّت أسفل الصفحة الأخيرة؛ شريط الاسم والباركود يظهر إذا لم تكن الصفحة الأولى
function autoGridHtml(paper, perm, key, student) {
  const n = perm.q.length, slots = slotsOf(paper), esTotal = totalsOf(paper).essay, g = autoGeom(n, slots, esTotal);
  const en = isEn(paper), t = tx(paper), LT = lettersOf(paper);
  const mi = (left, w) => (en ? P.innerW - left - w : left);
  let b = '';
  for (let k = 0; k < g.blocks; k++) {
    const band = Math.floor(k / g.perBand), c = k % g.perBand;
    const inBand = Math.min(g.perBand, g.blocks - band * g.perBand);
    const off = (P.innerW - (inBand * g.colW + (inBand - 1) * GA.gap)) / 2;
    const x = P.innerW - off - (c + 1) * g.colW - c * GA.gap; // المجموعة الأولى يمين
    const y0 = band * (g.bandH + GA.bandGap);
    b += `<div class="qp-gbox" style="left:${mm(mi(x, g.colW))}; top:${mm(y0)}; width:${mm(g.colW)}; height:${mm(g.bandH)};"></div>`;
    b += `<div class="qp-ghead" style="left:${mm(mi(x + g.colW - GA.numW, GA.numW))}; top:${mm(y0)}; width:${mm(GA.numW)}; height:${mm(GA.headH)}; font-size:7.5pt;">${t.qs}</div>`;
    b += `<div class="qp-ghead" style="left:${mm(mi(x, g.colW - GA.numW))}; top:${mm(y0)}; width:${mm(g.colW - GA.numW)}; height:${mm(GA.headH)}; font-size:8pt;">${t.ans}</div>`;
    for (let r = 0; r < GA.block; r++) {
      const pos = k * GA.block + r, y = y0 + GA.headH + r * GA.rowH;
      if (r > 0) b += `<div class="qp-grule" style="left:${mm(mi(x, g.colW))}; top:${mm(y)}; width:${mm(g.colW)};"></div>`;
      b += `<div class="qp-gnum" style="left:${mm(mi(x + g.colW - GA.numW, GA.numW))}; top:${mm(y)}; width:${mm(GA.numW)}; height:${mm(GA.rowH)}; font-size:10.5pt;">${pos < n ? pos + 1 : ''}</div>`;
      if (pos >= n) continue;
      const q = paper.questions[perm.q[pos]];
      const correctSlots = key ? acceptedOf(q).map(a => perm.o[pos].indexOf(a)) : [];
      for (let sI = 0; sI < optCount(q); sI++) {
        const bx = x + g.colW - GA.numW - GA.pad - (sI + 1) * GA.pitch + (GA.pitch - GA.bubble) / 2;
        b += `<div class="qp-bubble${correctSlots.includes(sI) ? ' fill' : ''}" style="left:${mm(mi(bx, GA.bubble))}; top:${mm(y + (GA.rowH - GA.bubble) / 2)}; width:${mm(GA.bubble)}; height:${mm(GA.bubble)}; font-size:8.5pt;">${q.type === 'tf' ? (sI === 0 ? '✓' : '✗') : LT[sI]}</div>`;
      }
    }
  }
  const id = student && student.national_id ? String(student.national_id).trim() : '';
  const zone = isZone(paper);
  const strip = `<div class="qp-astrip" style="height:${mm(stripHOf(paper) - 2)}; margin-bottom:2mm;"><div><b>${esc(student ? student.full_name : (key ? t.teacher : ''))}</b><span>${esc(paper.title || '')}</span></div><div class="bc">${id ? code128Svg(id, zone ? ZB.module : P.barModule, zone ? ZB.h : 7).svg + `<i>${esc(id)}</i>` : ''}</div></div>`;
  return `<div class="qp-agrid${zone ? ' zone with-strip' : ''}" data-h="${g.h}" data-strip="${stripHOf(paper) + (zone ? 2.5 + P.mark + 1 : 0)}" style="left:${mm(P.side)}; bottom:${mm(GA.bottom)}; width:${mm(P.innerW)};">${strip}
    <div class="qp-grid-title" style="position:relative; height:${mm(GA.titleH)}; margin-bottom:2mm;">${t.gridTitle} <span style="font-weight:400; font-size:8.5pt;">${t.gridHint} <span class="qp-ex fill" style="border-color:#fff; background:#fff;"></span></span></div>
    <div style="position:relative; height:${mm(g.bodyH)};">${b}</div>${essayStripHtml(esTotal, g, paper)}</div>`;
}

function essayStripHtml(total, g, paper) {
  const en = isEn(paper), t = tx(paper), side = en ? 'left' : 'right';
  const rows = essayRows(total); if (!rows.length) return '';
  const h = rows.length * 8 + 2, labW = 44, pitch = 9.4, bub = 6.4;
  let x = '';
  rows.forEach((vals, ri) => {
    const y = 1 + ri * 8 + (8 - bub) / 2;
    if (rows.length > 1) x += `<div class="qp-es-rl" style="${side}:${mm(labW + 2)}; top:${mm(1 + ri * 8)}; width:${mm(13)}; height:${mm(8)};">${ri === 0 ? t.tens : t.ones}</div>`;
    vals.forEach((v, i) => { x += `<div class="qp-bubble" style="${side}:${mm(labW + (rows.length > 1 ? 17 : 4) + i * pitch)}; top:${mm(y)}; width:${mm(bub)}; height:${mm(bub)}; font-size:8pt; color:#555; direction:ltr;">${v}</div>`; });
  });
  return `<div class="qp-es-strip" style="position:relative; height:${mm(h)}; margin-top:${mm(GA.bandGap)};">
    <div class="qp-es-lab" style="${side}:0; width:${mm(labW)}; height:${mm(h)};"><b>${t.essayMark}</b><span>${t.byMarker} ${num(Math.ceil(total))}</span></div>${x}</div>`;
}

function firstPageHtml(paper, perm, student, opts) {
  let h = `<div class="qp-page qp-first">` + (isZone(paper) ? '' : marksHtml());
  const en = isEn(paper), t = tx(paper);
  const mx = (left, w) => (en ? P.w - left - w : left);
  const sub = [paper.subject, gradeTxt(paper, paper.grade_level)].filter(Boolean).join(' · ');
  const f = fmtOf(paper), tot = totalsOf(paper);
  if (f.total) h += `<div class="qp-score" style="left:${mm(mx(P.side + 9, 26))}; top:${mm(P.titleTop)}; width:${mm(26)}; height:${mm(P.titleH)};"><b>${t.score}</b><span>${t.outOf} ${num(tot.all)}</span></div>`;
  h += `<div class="qp-title" style="left:${mm(P.side + 37)}; top:${mm(P.titleTop)}; width:${mm(P.innerW - 74)}; height:${mm(P.titleH)};"><b>${esc(paper.title || t.exam)}</b><span>${esc(sub)}${opts.key ? ` — <span style="color:#b00;">${t.keyCopy}</span>` : ''}</span></div>`;
  // البيانات يمين، والباركود يسار
  const tblW = P.innerW - P.barcodeW - 4;
  const right = P.w - P.side;
  const g = gradeTxt(paper, student ? student.grade_level : paper.grade_level);
  const rows = [
    [[t.name, student ? student.full_name : '', en ? 27 : 22, null]],
    [[t.school, printOrgName(), en ? 27 : 22, null]],
    [[t.grade, g, en ? 27 : 22, null], [t.cls, student && student.class_section ? String(student.class_section) : '', 16, 18]],
  ];
  rows.forEach((cells, ri) => {
    const fixed = cells.reduce((a, c) => a + c[2] + (c[3] || 0), 0);
    const flexW = tblW - fixed;
    let off = 0;
    const y = P.infoTop + ri * (P.infoRowH + 0.6);
    cells.forEach(([lbl, val, lw, vw0]) => {
      const vw = vw0 == null ? flexW : vw0;
      h += `<div class="qp-cell lbl" style="left:${mm(mx(right - off - lw, lw))}; top:${mm(y)}; width:${mm(lw)}; height:${mm(P.infoRowH)};">${lbl}</div>`;
      h += `<div class="qp-cell val" style="left:${mm(mx(right - off - lw - vw, vw))}; top:${mm(y)}; width:${mm(vw)}; height:${mm(P.infoRowH)}; direction:${en ? 'ltr' : 'rtl'};" dir="auto">${esc(val || '')}</div>`;
      off += lw + vw;
    });
  });
  const bcH = 3 * P.infoRowH + 1.2;
  h += `<div class="qp-bcbox" style="left:${mm(mx(P.side, P.barcodeW))}; top:${mm(P.infoTop)}; width:${mm(P.barcodeW)}; height:${mm(bcH)};">`;
  if (student && student.national_id) {
    const id = String(student.national_id).trim();
    h += code128Svg(id, P.barModule, P.barH).svg + `<div class="nd" style="font-size:8.5pt; font-family:'Courier New',monospace; font-weight:700; letter-spacing:0.6mm; direction:ltr;">${esc(id)}</div>`;
  } else h += `<div style="font-size:9pt; color:#888;">${opts.key ? t.teacher : t.barcode}</div>`;
  h += `</div>`;
  h += `<div class="qp-instr" style="left:${mm(P.side)}; top:${mm(P.instrTop)}; width:${mm(P.innerW)}; height:${mm(P.instrH)};">${t.instr(isAuto(paper) ? t.last : t.bottom)}${perm.q.length ? ` · ${t.qCount}${en ? ':' : ''} ${perm.q.length + essaysOf(paper).length}` : ''}${f.time ? ` · ${t.time}: ${esc(f.time)}` : ''}</div>`;
  const auto = isAuto(paper);
  h += `<div class="qp-qarea gap-${f.gap}${Number(f.cols) === 2 ? ' two' : ''}" style="left:${mm(P.side)}; top:${mm(P.qTop)}; width:${mm(P.innerW)}; height:${mm((auto ? P.h - GA.bottom : P.qBottom) - P.qTop)};"></div>`;
  if (!auto) h += gridHtml(paper, perm, opts.key);
  const ag = auto ? autoGeom(perm.q.length, slotsOf(paper), totalsOf(paper).essay) : null;
  h += `<div class="qp-foot" style="left:${mm(P.side + P.mark)}; width:${mm(P.innerW - 2 * P.mark)}; top:${mm(P.h - P.markInset - P.mark + 0.6)};">${auto ? `ورقة أسئلة · قالب Remark لهذه الورقة: ${perm.q.length} سؤالًا · ${ag.blocks} مجموعات × ${GA.block} · ${slotsOf(paper)} دوائر بكل سطر${ag.essayH ? ' · درجة المقالي' : ''}` : `ورقة أسئلة · قالب Remark: ${G_COLS} أعمدة × ${G_ROWS} أسئلة · ${SLOTS} دوائر بكل سطر`}</div>`;
  return h + `</div>`;
}

function contPageHtml(paper, student) {
  return `<div class="qp-page qp-next"><div class="qp-cont" style="left:${mm(P.side)}; top:${mm(10)}; width:${mm(P.innerW)};"><span>${esc(paper.title || '')}</span><span>${esc(student ? student.full_name : '')}</span></div>
    <div class="qp-qarea gap-${fmtOf(paper).gap}${Number(fmtOf(paper).cols) === 2 ? ' two' : ''}" style="left:${mm(P.side)}; top:${mm(18)}; width:${mm(P.innerW)}; height:${mm(P.h - 18 - (isAuto(paper) ? GA.bottom : 12))};"></div>
    <div class="qp-foot" style="left:${mm(P.side + P.mark)}; width:${mm(P.innerW - 2 * P.mark)}; top:${mm(P.h - (isAuto(paper) ? P.markInset + P.mark - 0.6 : 9))};">${isAuto(paper) ? esc(paper.title || '') : tx(paper).gridOnFirst}</div></div>`;
}

// كل طالب: الصفحة الأولى (فيها التظليل) + قالب صفحة تكميلية + الأسئلة؛ السكربت يوزع الأسئلة على الصفحات
function studentBundle(paper, perm, student, opts = {}) {
  const blocks = allBlocks(paper, perm, opts.key);
  return `<div class="qp-stu${isEn(paper) ? ' ltr' : ''}" dir="${isEn(paper) ? 'ltr' : 'rtl'}">${firstPageHtml(paper, perm, student, opts)}<template class="qp-next-tpl">${contPageHtml(paper, student)}</template><template class="qp-blocks">${blocks}</template>${isAuto(paper) ? `<template class="qp-agrid-tpl">${autoGridHtml(paper, perm, opts.key, student)}</template><template class="qp-marks-tpl">${isZone(paper) ? zoneMarksHtml(paper, perm.q.length) : marksHtml()}</template>` : ''}</div>`;
}

// يوزّع الأسئلة: الصفحة الأولى ثم صفحات تكميلية؛ ولو كلها تقريبًا تدخل بالأولى يصغّر الخط شوي
const FLOW_SCRIPT = `(function(){
  // الأرقام الهندية: تُحوَّل أرقام النصوص (عدا الباركود) قبل توزيع الأسئلة
  if (window.QP_HINDI) {
    var H = '٠١٢٣٤٥٦٧٨٩', conv = function(root){
      var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: function(n){ var e = n.parentElement; return e && (e.closest('.bc, .nd, svg, script, style')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } }), n;
      while ((n = w.nextNode())) if (/[0-9]/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/[0-9]/g, function(d){ return H[+d]; });
    };
    document.querySelectorAll('.qp-stu').forEach(function(st){ conv(st); st.querySelectorAll('template').forEach(function(t){ conv(t.content); }); });
  }
  var RUN = function(){
  // هامش أمان: قياس الشاشة قد يختلف قليلًا عن الطباعة (تقريب الخطوط والتصغير)، فلا نملأ الصفحة حتى آخر ملّيمتر
  function SAFE(a){ return 4 * mmPx(a); }
  // هل تجاوز المحتوى المساحة المتاحة ناقص هامش الأمان؟ (scrollHeight لا يقل عن ارتفاع الصندوق، فنقيس آخر عنصر)
  function over(a){ var k = a.lastElementChild; if (!k) return false; return a.scrollHeight > a.clientHeight + 0.5 || k.offsetTop + k.offsetHeight > a.clientHeight - SAFE(a); }
  function fill(stu, fs){
    stu.querySelectorAll('.qp-next').forEach(function(p){ p.remove(); });
    var area = stu.querySelector('.qp-first .qp-qarea'); area.innerHTML = '';
    area.style.setProperty('--qfs', fs + 'pt'); area.style.setProperty('--ofs', (fs - 0.4) + 'pt');
    var tmp = document.createElement('div'); tmp.innerHTML = stu.querySelector('template.qp-blocks').innerHTML;
    var blocks = Array.prototype.slice.call(tmp.children), pages = 1, last = stu.querySelector('.qp-first');
    if (area.dataset.cut) { area.style.height = area.dataset.h0; delete area.dataset.cut; } else if (!area.dataset.h0) area.dataset.h0 = area.style.height;
    if (window.QP_SINGLE) { var gS = stu.querySelector('template.qp-agrid-tpl'); stu.querySelectorAll('.qp-agrid, .qp-page .qp-mark.x, .qp-zone').forEach(function(e){ e.remove(); });
      if (gS) { var g1 = gridEl(stu); area.style.height = (area.clientHeight - mmPx(area) * (parseFloat(g1.dataset.h) + (g1.classList.contains('zone') ? parseFloat(g1.dataset.strip) : 0) + 3)) + 'px'; area.dataset.cut = '1'; placeGrid(stu, stu.querySelector('.qp-first'), g1); }
      blocks.forEach(function(b){ area.appendChild(b); }); return over(area) ? 2 : 1; }
    var gT = stu.querySelector('template.qp-agrid-tpl');
    function newPage(){ var holder = document.createElement('div'); holder.innerHTML = stu.querySelector('template.qp-next-tpl').innerHTML; var pg = holder.firstElementChild; last.after(pg); last = pg; pages++; area = pg.querySelector('.qp-qarea'); area.style.setProperty('--qfs', fs + 'pt'); area.style.setProperty('--ofs', (fs - 0.4) + 'pt'); return pg; }
    stu.querySelectorAll('.qp-agrid, .qp-page .qp-mark.x, .qp-zone').forEach(function(e){ e.remove(); });
    blocks.forEach(function(b){
      area.appendChild(b);
      if (over(area) && area.children.length > 1) {
        area.removeChild(b);
        // عنوان القسم لا يبقى يتيمًا آخر الصفحة: ينتقل مع أول سؤال فيه
        var hold = [];
        while (area.children.length > 1 && area.lastElementChild && (area.lastElementChild.classList.contains('qb-head') || area.lastElementChild.classList.contains('qb-psg'))) hold.unshift(area.removeChild(area.lastElementChild));
        newPage();
        hold.forEach(function(h){ area.appendChild(h); });
        area.appendChild(b);
      }
    });
    if (gT) {
      // الشبكة آخر الورقة: أسفل الصفحة الأخيرة إن اتسعت، وإلا في صفحة جديدة
      var g = gridEl(stu), first = last.classList.contains('qp-first');
      var need = (parseFloat(g.dataset.h) + (first && !g.classList.contains('zone') ? 0 : parseFloat(g.dataset.strip)) + 3) * mmPx(area);
      var kids = area.children, used = kids.length ? kids[kids.length - 1].offsetTop + kids[kids.length - 1].offsetHeight : 0;
      if (area.clientHeight - used - SAFE(area) < need) newPage();
      placeGrid(stu, last, g);
    }
    return pages;
  }
  function mmPx(area){ return area.clientWidth / ${P.innerW}; }
  function gridEl(stu){ var h = document.createElement('div'); h.innerHTML = stu.querySelector('template.qp-agrid-tpl').innerHTML; return h.firstElementChild; }
  function placeGrid(stu, page, g){
    var first = page.classList.contains('qp-first');
    var zone = g.classList.contains('zone');
    g.classList.toggle('with-strip', !first || zone); page.appendChild(g);
    if (!first || zone) { page.classList.add('gm'); var m = document.createElement('div'); m.innerHTML = stu.querySelector('template.qp-marks-tpl').innerHTML; Array.prototype.slice.call(m.children).forEach(function(x){ x.classList.add('x'); page.appendChild(x); }); }
  }
  // الضبط: حجم الخط، ارتفاع سطر المقالي، والتراص. يُجرَّب من الأوسع إلى الأضيق حتى أقل عدد صفحات
  // (الهدف ألا تتجاوز الورقة صفحتين = ورقة A3 واحدة). يُحسب لأول طالب ويُعاد استعماله لمن بعده.
  function apply(stu, c){ if (c.lh) stu.style.setProperty('--lh', c.lh + 'mm'); else stu.style.removeProperty('--lh'); stu.classList.toggle('tight', !!c.tight); stu.classList.toggle('imgs', !!c.img); stu.classList.toggle('imgs2', c.img === 2); return fill(stu, c.fs); }
  var F0 = window.QP_FS || 10, CFG = null, CFGP = 0;
  function search(stu){
    if (window.QP_SINGLE) {
      var best = F0, bp = apply(stu, { fs: F0 });
      for (var f = F0 - 0.5; bp > 1 && f >= 6.5; f -= 0.5) { var pg = apply(stu, { fs: f }); if (pg < bp) { best = f; bp = pg; } }
      if (bp > 1) best = 6.5;
      return { c: { fs: best }, p: bp };
    }
    var list = [{ fs: F0 }], f2;
    for (f2 = F0 - 0.5; f2 >= Math.max(8, F0 - 2); f2 -= 0.5) list.push({ fs: f2 });
    [[F0 - 0.5, 7.2], [F0 - 1, 6.8], [F0 - 1.5, 6.4], [Math.max(8, F0 - 2), 6.2]].forEach(function(x){ list.push({ fs: Math.max(7.5, x[0]), lh: x[1] }); });
    [[Math.max(8, F0 - 1.5), 6.4], [Math.max(8, F0 - 2), 6], [7.5, 6], [7, 5.6]].forEach(function(x){ list.push({ fs: x[0], lh: x[1], tight: 1 }); });
    // آخر الحلول: تصغير صور الأسئلة حتى لا تنتقل شبكة التظليل وحدها إلى صفحة إضافية
    [[F0, 0, 1], [Math.max(8, F0 - 1), 0, 1], [Math.max(8, F0 - 1.5), 6.4, 1], [Math.max(8, F0 - 1), 0, 2], [7.5, 6, 2], [7, 5.6, 2]].forEach(function(x){ list.push({ fs: x[0], lh: x[1] || null, tight: x[0] < F0 ? 1 : 0, img: x[2] }); });
    var bestC = list[0], bestP = apply(stu, list[0]);
    for (var i = 1; i < list.length && bestP > 1; i++) { var pp = apply(stu, list[i]); if (pp < bestP) { bestP = pp; bestC = list[i]; } }
    return { c: bestC, p: bestP };
  }
  document.querySelectorAll('.qp-stu').forEach(function(stu){
    var r = null;
    if (CFG) { var pg0 = apply(stu, CFG); if (pg0 <= CFGP) r = { c: CFG, p: pg0 }; }
    if (!r) { r = search(stu); if (!CFG) { CFG = r.c; CFGP = r.p; } }
    apply(stu, r.c);
    if (window.QP_SINGLE && r.p > 1) stu.querySelector('.qp-first .qp-qarea').style.outline = '0.8mm solid #e00';
  });
  // توحيد مكان الشبكة: كل الطلاب على عدد الصفحات نفسه لتكون الشبكة في الصفحة نفسها (قالب Remark واحد للورقة)
  // ورقة المنطقة (التصحيح بالجوال) تُقرأ من أي صفحة، فلا داعي لتوحيد مكانها؛ التوحيد لقالب Remark فقط
  if (!window.QP_SINGLE && document.querySelector('.qp-agrid') && !document.querySelector('.qp-agrid.zone')) {
    var all = Array.prototype.slice.call(document.querySelectorAll('.qp-stu')), mx = 0;
    all.forEach(function(stu){ mx = Math.max(mx, stu.querySelectorAll('.qp-page').length); });
    all.forEach(function(stu){
      var pgs = stu.querySelectorAll('.qp-page'); if (pgs.length >= mx) return;
      var g = stu.querySelector('.qp-agrid'), lastP = pgs[pgs.length - 1];
      stu.querySelectorAll('.qp-mark.x, .qp-zone').forEach(function(e){ e.remove(); });
      for (var i = pgs.length; i < mx; i++) { var holder = document.createElement('div'); holder.innerHTML = stu.querySelector('template.qp-next-tpl').innerHTML; var pg = holder.firstElementChild; lastP.after(pg); lastP = pg; }
      placeGrid(stu, lastP, g);
    });
  }
  // A3 بالعرض: إذا احتاج أي طالب أكثر من صفحة تُطبع كل صفحتين متجاورتين (الأولى يمين) وتُقص من المنتصف
  if (window.QP_A3 && (window.QP_A4L1 || document.querySelector('.qp-next'))) {
    document.querySelectorAll('.qp-stu').forEach(function(stu){
      var pages = Array.prototype.slice.call(stu.querySelectorAll('.qp-page'));
      for (var i = 0; i < pages.length; i += 2) {
        var sh = document.createElement('div'); sh.className = window.QP_A4L1 ? 'qp-a3 a4l1' : 'qp-a3'; pages[i].before(sh);
        var lt = stu.classList.contains('ltr');
        pages[i].classList.add(lt ? 'pl' : 'pr'); sh.appendChild(pages[i]);
        if (pages[i + 1]) { pages[i + 1].classList.add(lt ? 'pr' : 'pl'); sh.appendChild(pages[i + 1]); }
        var cut = document.createElement('div'); cut.className = 'qp-cut3'; cut.innerHTML = '<span style="top:3mm;">✂</span><span style="bottom:3mm;">✂</span>'; sh.appendChild(cut);
      }
    });
    var L1 = !!window.QP_A4L1;
    var st = document.getElementById('qp-pg'); if (st) st.textContent = '@page { size:' + (L1 ? 'A4' : 'A3') + ' landscape; margin:0; }';
    var hp = document.getElementById('qp-hint'); if (hp) hp.textContent = 'في نافذة الطباعة: حجم الورق ' + (L1 ? 'A4 بالعرض' : 'A3') + ' · المقياس 100% (الحجم الفعلي) · الهوامش: بلا';
    var u = document.getElementById('qp-unit'); if (u) u.textContent = L1 ? 'ورقة A4 بالعرض (ورقة لكل طالب)' : 'ورقة A3 بالعرض (تُقص نصفين)';
  }
  // الطباعة على الوجهين (A4): ورقة الطالب ذات الصفحات الفردية (٣ مثلًا) تُكمَّل بصفحة بيضاء حتى لا تبدأ ورقة الطالب التالي على ظهرها
  if (!window.QP_SINGLE && !window.QP_A3) document.querySelectorAll('.qp-stu').forEach(function(stu){ var ps = stu.querySelectorAll('.qp-page'); if (ps.length > 1 && ps.length % 2) { var bl = document.createElement('div'); bl.className = 'qp-page qp-blank'; ps[ps.length - 1].after(bl); } });
  var mxP = 0; document.querySelectorAll('.qp-stu').forEach(function(stu){ mxP = Math.max(mxP, stu.querySelectorAll('.qp-page').length); });
  if (!window.QP_SINGLE && mxP > 2) { var w = document.getElementById('qp-warn'); if (w) w.textContent = 'تنبيه: الورقة ' + mxP + ' صفحات وتتجاوز ورقة A3 واحدة. قلّل سطور المقالي أو عدد الأسئلة، أو اختر خطًّا أصغر وتباعدًا مضغوطًا.'; }
  var n = document.querySelectorAll('.qp-sheet2').length || document.querySelectorAll('.qp-a3').length || document.querySelectorAll('.qp-page').length; var c = document.getElementById('qp-count'); if (c) c.textContent = n; window.QP_READY = true; if (window.QP_AUTO === 'print') setTimeout(function(){ window.print(); }, 300); if (window.QP_AUTO === 'pdf') setTimeout(function(){ window.QP_PDF(); }, 300);
  };
  // المعادلات: ننتظر خطوطها قبل توزيع الأسئلة على الصفحات حتى لا تتغيّر المقاسات بعده
  if (window.QP_MATH && document.fonts && document.fonts.load) {
    var done = false, go = function(){ if (!done) { done = true; setTimeout(function(){ try { RUN(); } catch (e) { console.error('QP RUN', e && e.stack || e); } }, 0); } };
    Promise.all(['KaTeX_Main', 'KaTeX_Math', 'KaTeX_AMS', 'KaTeX_Size1', 'KaTeX_Size2', 'KaTeX_Size3', 'KaTeX_Size4'].map(function(f){ return document.fonts.load('16px ' + f).catch(function(){}); })).then(go, go);
    setTimeout(go, 4000);
  } else RUN();
})();`;

// A4 بالعرض: ورقتين A5 (نفس تصميم A4 مصغّر بنسبة ١/√٢ بالضبط) مع خط قص بالنص - الطالب الأول يمين
const TWO_UP_STYLES = `
  .qp-sheet2 { position:relative; width:297mm; height:210mm; overflow:hidden; background:#fff; page-break-after:always; break-after:page; }
  .qp-sheet2:last-child { page-break-after:auto; break-after:auto; }
  .qp-slot { position:absolute; top:0; width:148.5mm; height:210mm; overflow:hidden; }
  /* zoom (مو transform): المتصفح يرتّب الورقة بحجمها المصغّر فعليًا، فما تنقص عند الطباعة */
  .qp-slot .qp-stu { position:absolute; top:0; right:0; width:210mm; height:297mm; zoom:0.70711; }
  @supports not (zoom: 1) { .qp-slot .qp-stu { zoom:normal; transform:scale(0.70711); transform-origin:top right; } }
  .qp-slot .qp-page { overflow:hidden; }
  .qp-slot .qp-page { margin:0 !important; box-shadow:none !important; page-break-after:auto; break-after:auto; }
  .qp-cut { position:absolute; left:148.5mm; top:0; bottom:0; width:0; border-left:0.3mm dashed #888; }
  .qp-cut span { position:absolute; left:-2.4mm; font-size:10pt; color:#666; }
  @media screen { .qp-sheet2 { margin:0 auto 8mm; box-shadow:0 2px 14px rgba(0,0,0,.18); } }
`;
// تحميل PDF مباشر من نافذة الطباعة: كل صفحة كما تُطبع (A4 أو A3 أو A4 بالعرض) صورة عالية الدقة
const PDF_SCRIPT = `window.QP_PDF = async function(){
  if (window.QP_BUSY) return; window.QP_BUSY = true;
  var bar = document.getElementById('qp-pdf'), old = bar ? bar.textContent : '';
  var set = function(t){ if (bar) bar.textContent = t; };
  var load = function(src){ return new Promise(function(ok, no){ var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); };
  try {
    set('جارٍ التجهيز...');
    if (!window.html2canvas) await load('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
    if (!window.jspdf) await load('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    var pages = document.querySelectorAll('.qp-sheet2'); if (!pages.length) pages = document.querySelectorAll('.qp-a3'); if (!pages.length) pages = document.querySelectorAll('.qp-page');
    var pdf = null;
    for (var i = 0; i < pages.length; i++) {
      set('PDF: صفحة ' + (i + 1) + ' من ' + pages.length);
      var el = pages[i], a3 = el.classList.contains('qp-a3'), land = a3 || el.classList.contains('qp-sheet2');
      var size = a3 && !el.classList.contains('a4l1') ? [420, 297] : land ? [297, 210] : [210, 297];
      var cv = await window.html2canvas(el, { scale: a3 ? 1.6 : 2, backgroundColor: '#ffffff', useCORS: true, logging: false });
      var img = cv.toDataURL('image/jpeg', 0.9);
      if (!pdf) pdf = new window.jspdf.jsPDF({ unit: 'mm', format: size, orientation: land ? 'landscape' : 'portrait', compress: true });
      else pdf.addPage(size, land ? 'landscape' : 'portrait');
      pdf.addImage(img, 'JPEG', 0, 0, size[0], size[1], undefined, 'FAST');
      cv.width = cv.height = 0;
      await new Promise(function(r){ setTimeout(r, 0); });
    }
    if (pdf) pdf.save((document.title || 'أوراق') + '.pdf');
    set('✓ تم التحميل');
    setTimeout(function(){ set(old); }, 2500);
  } catch (e) { console.error(e); set('تعذر إنشاء PDF'); setTimeout(function(){ set(old); }, 3000); }
  window.QP_BUSY = false;
};`;
function openPrintWindow(win, title, bundles, note, layout = 'A4', fs = 10, auto = '') {
  const two = layout === 'A4L2';
  let body = bundles.join('');
  if (two) {
    body = '';
    for (let i = 0; i < bundles.length; i += 2) {
      body += `<div class="qp-sheet2"><div class="qp-slot" style="right:0;">${bundles[i]}</div>${bundles[i + 1] ? `<div class="qp-slot" style="left:0;">${bundles[i + 1]}</div>` : ''}<div class="qp-cut"><span style="top:3mm;">✂</span><span style="bottom:3mm;">✂</span></div></div>`;
    }
  }
  win.document.open();
  win.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title>${body.includes('ML__') && mlCss ? `<style>${mlCss}</style>` : ''}<style id="qp-pg">@page { size:${two ? 'A4 landscape' : 'A4 portrait'}; margin:0; }</style><style>${PAPER_STYLES}${two ? TWO_UP_STYLES : ''}</style></head><body${layout === 'A4L1' ? ' class="l1"' : ''}>
    <div class="qp-bar"><span>${esc(note)} · <span id="qp-count"></span> <span id="qp-unit">${two ? 'ورقة A4 بالعرض' : 'صفحة'}</span></span><b id="qp-warn" style="color:#ffd27a;"></b><span id="qp-hint" style="font-weight:400; font-size:12px; color:#cfe3ff;">في نافذة الطباعة: المقياس 100% (الحجم الفعلي) · الهوامش: بلا</span><button onclick="window.print()">🖨️ طباعة</button><button id="qp-pdf" onclick="QP_PDF()">⬇ تحميل PDF</button></div>
    ${body}
    <script>${PDF_SCRIPT}window.QP_AUTO = '${auto}';window.QP_HINDI = ${cur && fmtOf(cur).digits === 'hindi' && !isEn(cur) ? 'true' : 'false'};window.QP_MATH = ${body.includes('ML__') ? 'true' : 'false'};window.QP_SINGLE = ${two ? 'true' : 'false'};window.QP_A3 = ${layout === 'A3' || layout === 'A4L1' ? 'true' : 'false'};window.QP_A4L1 = ${layout === 'A4L1' ? 'true' : 'false'};window.QP_FS = ${Number(fs) || 10};${FLOW_SCRIPT}<\/script></body></html>`);
  win.document.close();
  win.focus();
}

/* =========================================================================
 * التصحيح: تحويل ملف Remark (صف لكل طالب بالباركود = رقم الهوية) لإجابات بالترتيب الأصلي
 * ========================================================================= */
// المعلم يرى أوراقه فقط في التحرير والطباعة؛ shared يضيف الأوراق المنشورة المشتركة لمادته وصفه (للتصحيح)
export async function fetchPapers({ shared = false } = {}) {
  const { data, error } = await readScopedBySchool(scoped => {
    let q = sb.from('exam_papers').select('id, title, subject, grade_level, exam_kind, questions, settings, perms, created_by, created_at, updated_at, published_at, published_by');
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q.order('updated_at', { ascending: false });
  });
  let rows = data || [];
  if (!shared && currentProfile && currentProfile.role === 'teacher') rows = rows.filter(p => p.created_by === currentUserId);
  return { data: rows, error };
}

// يرجّع null لو الملف مو لورقة أسئلة، وإلا يحوّل parsed (بمكانه) ويرجّع ملخص
export async function applyPaperToParsed(parsed, { skip = false } = {}) {
  if (skip) return null;
  const idOf = s => String(s.id || '').trim().replace(/-\d{1,2}$/, '');
  const fileIds = parsed.students.map(idOf).filter(Boolean);
  if (!fileIds.length) return null;
  // ملف فيه عمود «النموذج» (أ/ب) = اختبار بنموذجين وليس ورقة أسئلة من المنصة
  if (parsed.students.some(st => st.modelRaw != null)) return null;
  const { data: papers, error } = await fetchPapers({ shared: true });
  if (error || !papers.length) return null;
  const answered = v => v != null && v !== '' && !(typeof v === 'number' && v <= 0);
  const answeredBeyond = n => parsed.students.some(st => (st.answers || []).slice(n).some(answered));
  let best = null, bestN = 0;
  papers.forEach(p => {
    // ملف فيه إجابات بعد آخر سؤال بالورقة ليس لهذه الورقة، حتى لو تطابقت أرقام هويات الطلاب
    // (نفس الطلاب يختبرون أكثر من مادة)
    if (!p.perms || !Array.isArray(p.questions) || p.questions.length > parsed.itemCount || answeredBeyond(p.questions.length)) return;
    const n = fileIds.filter(id => p.perms[id]).length;
    if (n > bestN) { best = p; bestN = n; }
  });
  if (!best || bestN < fileIds.length * 0.5) return null;

  const paper = best;
  const nQ = paper.questions.length;
  const unknown = [];
  const students = [];
  // أسطر الصح والخطأ بنفس المواضع لكل الطلاب: لو انقرت فيها القيمة ١ فالقالب معرّف بدائرتين (صح=٢، خطأ=١)
  const sample = paper.perms[Object.keys(paper.perms)[0]];
  const tfTwo = sample.q.map((qi, pos) => paper.questions[qi].type === 'tf' && parsed.students.some(st => st.answers[pos] === 1));
  parsed.students.forEach(st => {
    const id = idOf(st);
    const perm = paper.perms[id];
    if (!perm || perm.m === 'ld' || !Array.isArray(perm.q) || perm.q.length !== nQ) { unknown.push(id || st.name || '—'); return; }
    const answers = mapPaperAnswers(st.answers, perm, paper.questions, { textCoded: parsed.textCoded, tfTwo, slots: slotsOf(paper), ltr: isEn(paper) });
    students.push({ ...st, id, model: undefined, modelRaw: null, answers });
  });
  if (!students.length) return null;

  parsed.students = students;
  parsed.itemCount = nQ;
  parsed.choiceCounts = paper.questions.map(optCount);
  parsed.itemTypes = paper.questions.map(q => (q.type === 'tf' ? 'tf' : 'mcq'));
  parsed.detectedKeyRaw = null;
  parsed.presetLetters = paper.questions.map(q => { const a = acceptIdx(q); return a == null ? null : Array.isArray(a) ? a.map(j => AR[j]) : AR[a]; });
  parsed.paper = { id: paper.id, title: paper.title };
  parsed.textCoded = false;
  const es = essaysOf(paper);
  parsed.hasEssay = es.length > 0;
  parsed.paperEssayMax = es.length ? es.reduce((a, q) => a + markOf(q), 0) : null;
  parsed.essayMax = parsed.paperEssayMax;
  parsed.paperPoints = paper.questions.some(q => markOf(q) !== 1) ? paper.questions.map(markOf) : null;
  parsed.points = parsed.paperPoints;
  parsed.detected = { subject: paper.subject || parsed.detected.subject || '', grade: gradeLabels[paper.grade_level] || parsed.detected.grade || '' };
  return { paper, unknown, missingPages: [] };
}

/* =========================================================================
 * الواجهة
 * ========================================================================= */
let papers = [];
let cur = null;          // الورقة المفتوحة
let dirty = false;
let studentsList = null;
let scope = { grade: '', sections: new Set(), picked: new Set(), layout: (() => { try { return localStorage.getItem('qp-layout') || 'A3'; } catch (_) { return 'A3'; } })() };

function blankPaper() {
  return { id: null, title: '', subject: '', grade_level: '', questions: [], settings: { shuffleQ: true, shuffleOpts: true, order: 'mcq' }, perms: {} };
}
// نموذج صعوبات التعلم: الاختيار من متعدد بخيارين افتراضيًا
const newMcq = () => ({ type: 'mcq', text: '', options: qView === 'ld' ? ['', ''] : ['', '', ''], answer: null });
const newTf = () => ({ type: 'tf', text: '', answer: null });
const canEdit = p => !p.id || p.created_by === currentUserId || ['admin', 'deputy'].includes(currentProfile && currentProfile.role);
const isManager = () => ['admin', 'deputy', 'owner'].includes(currentProfile && currentProfile.role);
const isMine = p => !p.id || p.created_by === currentUserId;
// حالة النشر للإدارة: مسودة / منشورة / عُدّلت بعد النشر
// بصمة محتوى الأسئلة (العنوان والأسئلة والمقالي)، حتى لا تُعدّ الطباعة أو حفظ التنسيق تعديلًا بعد النشر
const contentSig = p => { const [mq, me, lq, le] = canonParts(p); const t = JSON.stringify([p.title || '', p.subject || '', p.grade_level || '', mq, me, ...(lq.length || le.length ? [lq, le] : [])]); let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + '.' + t.length; };
const pubState = p => (!p.published_at ? 'draft' : ((p.settings || {}).pubSig && p.settings.pubSig !== contentSig(p) ? 'edited' : 'published'));
const fmtWhen = iso => { try { return new Date(iso).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } };
const PUB_TAG = { draft: '<i class="muted">مسودة - لم تُنشر للإدارة</i>', published: '<i class="pub">منشورة للإدارة</i>', edited: '<i class="warn">عُدّلت بعد النشر</i>' };
let listFilter = null, authors = {};
/* ---------- تصنيف الأوراق ودمجها (للإدارة) ----------
 * settings.kind: 'gen' عام | 'ld' صعوبات تعلم (الافتراضي من العنوان)
 * settings.mergedInto: الورقة التي دُمجت فيها (تُخفى من القوائم ولا تُحذف) */
const kindOf = p => ((p.settings || {}).kind || (/صعوب|خاص/.test(p.title || '') ? 'ld' : 'gen'));
const mergedInto = p => (p.settings || {}).mergedInto || null;
const hasLdModel = p => { const l = ((p.settings || {}).ld) || null; return !!(l && l.on !== false && ((l.questions || []).length || (l.essays || []).length)); };
const objCount = qs => (qs || []).length;
let picked = new Set(), showMerged = false;
function buildMerge(list, roles, baseId) {
  const ordered = [list.find(p => p.id === baseId), ...list.filter(p => p.id !== baseId)];
  const main = { q: [], e: [] }, ld = { q: [], e: [] }, psg = new Map();
  ordered.forEach(p => {
    const t = roles[p.id] === 'ld' ? ld : main;
    t.q.push(...JSON.parse(JSON.stringify(p.questions || []))); t.e.push(...JSON.parse(JSON.stringify(essaysOf(p))));
    if (hasLdModel(p)) { ld.q.push(...JSON.parse(JSON.stringify(p.settings.ld.questions || []))); ld.e.push(...JSON.parse(JSON.stringify(p.settings.ld.essays || []))); }
    passagesOf(p).forEach(x => { if (!psg.has(x.id)) psg.set(x.id, JSON.parse(JSON.stringify(x))); });
  });
  const base = JSON.parse(JSON.stringify(ordered[0]));
  base.settings = { ...(base.settings || {}) };
  let kind = 'gen';
  if (!main.q.length && !main.e.length) { main.q = ld.q; main.e = ld.e; ld.q = []; ld.e = []; kind = 'ld'; }
  base.questions = main.q; base.settings.essays = main.e; base.settings.passages = [...psg.values()];
  if (ld.q.length || ld.e.length) base.settings.ld = { on: true, id: (base.settings.ld && base.settings.ld.id) || newId(), questions: ld.q, essays: ld.e };
  else delete base.settings.ld;
  base.settings.kind = kind;
  base.settings.mergedFrom = [...new Set([...(base.settings.mergedFrom || []), ...ordered.slice(1).map(p => p.id)])];
  delete base.settings.permSig; delete base.settings.ldSig; delete base.settings.mergedInto;
  base.perms = {};
  return { base, main, ld, kind };
}
async function saveMerged(base, others) {
  const st = { ...base.settings, pubSig: null };
  const row = { questions: base.questions, settings: st, perms: base.perms, updated_at: new Date().toISOString(), published_at: base.published_at || new Date().toISOString(), published_by: base.published_by || currentUserId };
  st.pubSig = contentSig({ ...base, ...row, settings: st });
  const { error } = await sb.from('exam_papers').update(row).eq('id', base.id);
  if (error) return error;
  for (const o of others) {
    const { error: e2 } = await sb.from('exam_papers').update({ settings: { ...(o.settings || {}), mergedInto: base.id, mergedAt: new Date().toISOString() } }).eq('id', o.id);
    if (e2) return e2;
  }
  return null;
}
function openMergeDialog(list, done) {
  const roles = {}; list.forEach(p => { roles[p.id] = kindOf(p); });
  let baseId = (list.find(p => roles[p.id] === 'gen') || list[0]).id;
  const ov = document.createElement('div'); ov.className = 'qp-mg-ov'; document.body.appendChild(ov);
  const close = () => ov.remove();
  const draw = () => {
    const m = buildMerge(list, roles, baseId);
    const printed = list.filter(p => Object.keys(p.perms || {}).length);
    const langs = new Set(list.map(p => (isEn(p) ? 'en' : 'ar')));
    const grades = new Set(list.map(p => p.grade_level || ''));
    const cap = capOf(m.base), over = m.main.q.length > cap || m.ld.q.length > cap;
    const base = list.find(p => p.id === baseId);
    ov.innerHTML = `<div class="qp-mg" role="dialog" aria-label="دمج الأوراق">
      <div class="qp-mg-h"><b>دمج ${list.length} أوراق في ورقة واحدة</b><button type="button" class="qp-mg-x" data-x aria-label="إغلاق">✕</button></div>
      <p class="qp-mg-p">حدّد نوع كل ورقة: أسئلة <b>العام</b> تصبح أسئلة الورقة، وأسئلة <b>الصعوبات</b> تصبح نموذج صعوبات التعلم داخلها فتُطبع تلقائيًّا لطلاب الصعوبات. والورقة الأساس تبقى باسم معلمها ويُكمل عليها.</p>
      <table class="qp-mg-t"><thead><tr><th>الأساس</th><th>الورقة</th><th>الأسئلة</th><th>النوع</th></tr></thead><tbody>
      ${list.map(p => `<tr class="${p.id === baseId ? 'on' : ''}"><td><input type="radio" name="qp-mg-base" value="${esc(p.id)}" ${p.id === baseId ? 'checked' : ''} aria-label="الورقة الأساس"></td>
        <td class="s"><b>${esc(p.title || 'بدون عنوان')}</b><small>${esc([authors[p.created_by], p.subject, gradeLabels[p.grade_level]].filter(Boolean).join(' · '))}</small></td>
        <td>${objCount(p.questions)}${essaysOf(p).length ? ` + ${essaysOf(p).length} مقالي` : ''}${hasLdModel(p) ? '<br><small>ومعها نموذج صعوبات</small>' : ''}</td>
        <td><div class="qp-mg-seg">${[['gen', 'عام'], ['ld', 'صعوبات']].map(([k, t]) => `<button type="button" data-role="${k}" data-id="${esc(p.id)}" class="${roles[p.id] === k ? 'on ' + k : ''}">${t}</button>`).join('')}</div></td></tr>`).join('')}
      </tbody></table>
      <div class="qp-mg-res">
        <div><span>الورقة الناتجة</span><b>${esc(base.title || 'بدون عنوان')}</b><small>باسم ${esc(authors[base.created_by] || 'المعلم')}</small></div>
        <div><span>${m.kind === 'ld' ? 'أسئلة الورقة (صعوبات)' : 'الأسئلة العامة'}</span><b>${m.main.q.length}${m.main.e.length ? ` + ${m.main.e.length} مقالي` : ''}</b></div>
        <div><span>نموذج الصعوبات</span><b>${m.ld.q.length || m.ld.e.length ? `${m.ld.q.length}${m.ld.e.length ? ` + ${m.ld.e.length} مقالي` : ''}` : '—'}</b></div>
      </div>
      ${langs.size > 1 ? '<div class="qp-mg-warn bad">لا يمكن دمج ورقة عربية مع ورقة إنجليزية.</div>' : ''}
      ${grades.size > 1 ? '<div class="qp-mg-warn">الأوراق من صفوف مختلفة؛ تأكد أن هذا مقصود.</div>' : ''}
      ${over ? `<div class="qp-mg-warn">عدد الأسئلة الموضوعية يتجاوز سعة شبكة التظليل (${cap})؛ قلّلها من المحرر بعد الدمج.</div>` : ''}
      ${printed.length ? `<div class="qp-mg-warn">طُبعت ${printed.length === 1 ? 'إحدى الأوراق' : printed.length + ' من الأوراق'} من قبل؛ بعد الدمج يجب طباعة الورقة الجديدة، ولن تُصحَّح الأوراق المطبوعة سابقًا بالكاميرا.</div>` : ''}
      <p class="qp-mg-p sm">الأوراق الأخرى لا تُحذف؛ تُخفى بوسم «مدموجة» ويمكن إظهارها من «كل الأوراق».</p>
      <div class="qp-mg-a"><button type="button" class="btn-secondary" data-x style="width:auto;padding:10px 18px">إلغاء</button><button type="button" class="btn-primary" id="qp-mg-go" style="width:auto;padding:10px 22px" ${langs.size > 1 ? 'disabled' : ''}>دمج الأوراق</button></div>
    </div>`;
    ov.querySelectorAll('[data-x]').forEach(b => b.onclick = close);
    ov.querySelectorAll('input[name="qp-mg-base"]').forEach(r => r.onchange = () => { baseId = r.value; draw(); });
    ov.querySelectorAll('[data-role]').forEach(b => b.onclick = () => { roles[b.dataset.id] = b.dataset.role; draw(); });
    $('qp-mg-go').onclick = async () => {
      const go = $('qp-mg-go'); go.disabled = true; go.textContent = 'جارٍ الدمج...';
      const r = buildMerge(list, roles, baseId);
      const err = await saveMerged(r.base, list.filter(p => p.id !== baseId));
      if (err) { alert('تعذّر الدمج: ' + err.message); go.disabled = false; go.textContent = 'دمج الأوراق'; return; }
      close(); done(r.base.id);
    };
  };
  draw();
}
async function setKind(p, kind) {
  const { error } = await sb.from('exam_papers').update({ settings: { ...(p.settings || {}), kind } }).eq('id', p.id);
  if (error) alert('تعذّر الحفظ: ' + error.message);
}
async function splitLd(p) {
  if (!hasLdModel(p)) return;
  if (!confirm(`فصل نموذج صعوبات التعلم من «${p.title || 'بدون عنوان'}» في ورقة مستقلة؟${Object.keys(p.perms || {}).length ? '\nتنبيه: طُبعت الورقة من قبل، ويلزم طباعتها من جديد.' : ''}`)) return;
  const ld = p.settings.ld;
  const { ld: _x, permSig, ldSig, mergedFrom, ...rest } = p.settings;
  const nw = { title: `${p.title || 'بدون عنوان'} - صعوبات التعلم`, subject: p.subject, grade_level: p.grade_level, questions: ld.questions || [], settings: { ...rest, essays: ld.essays || [], kind: 'ld' }, perms: {}, created_by: p.created_by, published_at: p.published_at, published_by: p.published_by };
  nw.settings.pubSig = contentSig(nw);
  const { error } = await writeWithSchool(extra => sb.from('exam_papers').insert({ ...nw, ...extra }));
  if (error) { alert('تعذّر إنشاء الورقة: ' + error.message); return; }
  const st = { ...rest, kind: 'gen' };
  const { error: e2 } = await sb.from('exam_papers').update({ settings: { ...st, pubSig: contentSig({ ...p, settings: st }) }, perms: Object.keys(p.perms || {}).length ? {} : p.perms }).eq('id', p.id);
  if (e2) alert('أُنشئت ورقة الصعوبات، وتعذّر حذف النموذج من الأصل: ' + e2.message);
}

/* ---------- نموذج صعوبات التعلم ----------
 * أسئلة مستقلة في settings.ld = { on, id, questions, essays }، تُطبع تلقائيًا لطلاب صعوبات التعلم
 * ضمن ترتيب أوراق فصلهم. في المحرر تُبدَّل أسئلة النموذجين في مكانها (qView) ليعمل المحرر نفسه على أيهما. */
let qView = 'main', supportMap = null;
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const ldInfo = p => ((p && p.settings) || {}).ld || null;
function swapLd(p) {
  const ld = p.settings.ld, q = p.questions, e = essaysOf(p);
  p.questions = ld.questions || []; ld.questions = q;
  p.settings.essays = ld.essays || []; ld.essays = e;
}
function setView(v) {
  if (!cur || v === qView) return;
  if (v === 'ld' && !cur.settings.ld) cur.settings.ld = { on: true, id: newId(), questions: [], essays: [] };
  swapLd(cur); qView = v;
  cur._ldView = v === 'ld';   // الحالة محفوظة على الورقة نفسها حتى لا تنقلب عند إعادة فتح المحرر
}
// أسئلة النموذجين بحالتها الأصلية مهما كان النموذج المعروض في المحرر
function canonParts(p) {
  const ld = ldInfo(p) || {};
  if (p === cur && qView === 'ld') return [ld.questions || [], ld.essays || [], p.questions, essaysOf(p)];
  return [p.questions || [], essaysOf(p), ld.questions || [], ld.essays || []];
}
// ورقة نموذج الصعوبات (من ورقة بحالتها الأصلية): الشبكة متكيفة دائمًا
export function ldPaperOf(p) {
  const ld = ldInfo(p);
  if (!ld || ld.on === false || !(ld.questions || []).length) return null;
  const { ld: _skip, ...st } = p.settings;
  return { ...p, questions: ld.questions, settings: { ...st, essays: ld.essays || [], grid: 'auto', seed: (Number(st.seed) || 0) + 7, isLd: true } };
}
async function loadSupportMap() {
  if (supportMap) return supportMap;
  try { const m = await import('./student-support.js?v=' + ASSET_VERSION); const all = await m.loadSupport(); supportMap = new Map([...all].filter(([, r]) => m.needsAltPaper(r))); }
  catch (e) { supportMap = new Map(); }
  return supportMap;
}

// مكتبة الاختبارات: تعديل بيانات الورقة (المادة/الصف/النوع) مع الحفاظ على حالة النشر
// الإجابات المقبولة لسؤال: الإجابة الأساسية وما يُقبل معها (q.alt)
export const acceptedOf = q => (q.answer == null ? [] : [q.answer, ...((Array.isArray(q.alt) ? q.alt : []).filter(a => a !== q.answer && a < ((q.options || []).length || 2)))]);
export const acceptIdx = q => { const a = acceptedOf(q); return !a.length ? null : a.length === 1 ? a[0] : a; };

export function paperMetaPatch(p, ch) {
  const patch = { ...ch, updated_at: new Date().toISOString() };
  if (pubState(p) === 'published') patch.settings = { ...(p.settings || {}), pubSig: contentSig({ ...p, ...ch }) };
  return patch;
}
// فتح ورقة بعينها في المحرر (من مكتبة الاختبارات)
export async function openPaperById(id) {
  if (cur && qView === 'ld') setView('main');
  cur = null; dirty = false;
  try { sessionStorage.setItem('qp-open', id); } catch (e) { /* التخزين ممنوع */ }
  await renderList();
}

export async function openQuestionPapers() {
  const root = $('qp-root');
  if (!root) return;
  let manage = false; try { manage = sessionStorage.getItem('qp-manage') === '1'; sessionStorage.removeItem('qp-manage'); } catch (e) { /* التخزين ممنوع */ }
  if (manage && isManager()) { cur = null; await renderManage(); return; }
  if (cur) { renderEditor(); return; }
  await renderList();
}

/* ================= تحرير الاختبارات (الإدارة) =================
 * مساحة لكل ورقة: نموذجها العام ونموذج الصعوبات، مع التبديل بينهما والدمج والفصل. */
const MG = { q: '', grade: '', drafts: false, open: null, add: {} };
const cnt = (qs, es) => `${(qs || []).length} سؤالًا${(es || []).length ? ` + ${(es || []).length} مقالي` : ''}`;
const ldQ = p => (hasLdModel(p) ? p.settings.ld : null);
function qPreview(qs) {
  const list = (qs || []).slice(0, 4).map(q => `<li>${esc(String(q.text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || '—')}</li>`).join('');
  return list ? `<ol class="qm-prev">${list}</ol>${(qs || []).length > 4 ? `<small class="qm-more">و${(qs || []).length - 4} أسئلة أخرى</small>` : ''}` : '<p class="qm-none">لا توجد أسئلة</p>';
}
async function swapModels(p) {
  const ld = ldQ(p);
  const printed = Object.keys(p.perms || {}).length;
  const msg = ld ? 'تبديل النموذجين: تصبح أسئلة الصعوبات هي العامة، والعامة نموذجًا للصعوبات؟' : (kindOf(p) === 'ld' ? 'تحويل الورقة كاملة إلى ورقة عامة؟' : 'تحويل الورقة كاملة إلى ورقة صعوبات تعلم؟');
  if (!confirm(msg + (printed ? '\nتنبيه: طُبعت الورقة من قبل، ويلزم طباعتها من جديد.' : ''))) return false;
  if (!ld) { await setKind(p, kindOf(p) === 'ld' ? 'gen' : 'ld'); return true; }
  const st = { ...p.settings, essays: ld.essays || [], ld: { ...ld, questions: p.questions || [], essays: essaysOf(p) } };
  delete st.permSig; delete st.ldSig;
  const nq = ld.questions || [];
  st.pubSig = p.published_at ? contentSig({ ...p, questions: nq, settings: st }) : st.pubSig;
  const { error } = await sb.from('exam_papers').update({ questions: nq, settings: st, perms: printed ? {} : p.perms, updated_at: new Date().toISOString() }).eq('id', p.id);
  if (error) { alert('تعذّر الحفظ: ' + error.message); return false; }
  return true;
}
async function renderManage() {
  const root = $('qp-root');
  root.innerHTML = '<div class="tr-loading">جارٍ التحميل...</div>';
  const { data, error } = await fetchPapers();
  if (error) { root.innerHTML = `<div class="error-msg" style="display:block;">تعذر التحميل: ${esc(error.message)}</div>`; return; }
  papers = data;
  const ids = [...new Set(papers.map(p => p.created_by).filter(id => id && !authors[id]))];
  if (ids.length) { const { data: ps } = await sb.from('profiles').select('id, full_name').in('id', ids); (ps || []).forEach(x => { authors[x.id] = x.full_name; }); }
  drawManage();
}
function drawManage() {
  const root = $('qp-root');
  const q = MG.q.trim();
  const live = papers.filter(p => !mergedInto(p));
  const list = live.filter(p => (MG.drafts || p.published_at) && (!MG.grade || p.grade_level === MG.grade)
    && (!q || [p.title, p.subject, authors[p.created_by]].some(x => String(x || '').includes(q))))
    .sort((a, b) => GRADES.indexOf(a.grade_level) - GRADES.indexOf(b.grade_level) || String(a.subject || '').localeCompare(String(b.subject || ''), 'ar'));
  const P = MG.open && papers.find(p => p.id === MG.open);
  const card = p => { const ld = ldQ(p), k = kindOf(p);
    return `<button type="button" class="qm-card${MG.open === p.id ? ' on' : ''}" data-open="${esc(p.id)}">
      <b>${esc(p.title || 'بدون عنوان')}</b>
      <small>${esc([authors[p.created_by], p.subject, gradeLabels[p.grade_level]].filter(Boolean).join(' · '))}</small>
      <span class="qm-models"><i class="${k === 'ld' && !ld ? 'ld' : 'gen'}">${k === 'ld' && !ld ? 'صعوبات' : 'عام'} ${(p.questions || []).length}</i>${ld ? `<i class="ld">صعوبات ${(ld.questions || []).length}</i>` : ''}${p.published_at ? '' : '<i class="dr">مسودة</i>'}</span>
    </button>`; };
  let work = '<div class="qm-empty"><b>اختر ورقة من القائمة</b><span>تظهر هنا نماذجها: العام والصعوبات، ومنها تبدّل بينهما أو تدمج معها أوراقًا أخرى.</span></div>';
  if (P) {
    const ld = ldQ(P), k = kindOf(P), printed = Object.keys(P.perms || {}).length;
    const genTitle = !ld && k === 'ld' ? 'الورقة كاملة: صعوبات تعلم' : 'النموذج العام';
    const cands = live.filter(x => x.id !== P.id && (!P.grade_level || !x.grade_level || x.grade_level === P.grade_level))
      .sort((a, b) => (String(b.subject || '') === String(P.subject || '')) - (String(a.subject || '') === String(P.subject || '')) || String(b.published_at || '').localeCompare(String(a.published_at || '')));
    const sel = cands.filter(x => MG.add[x.id]);
    work = `<div class="qm-work">
      <div class="qm-wh"><div><b>${esc(P.title || 'بدون عنوان')}</b><small>${esc([authors[P.created_by] ? 'المعلم: ' + authors[P.created_by] : '', P.subject, gradeLabels[P.grade_level]].filter(Boolean).join(' · '))}${printed ? ` · مطبوعة لـ ${printed} طالب` : ''}</small></div>
        <button type="button" class="btn-secondary" id="qm-edit" style="width:auto;padding:8px 14px">فتح في المحرر</button></div>
      <div class="qm-pair">
        <section class="qm-model ${!ld && k === 'ld' ? 'ld' : 'gen'}"><header><b>${genTitle}</b><span>${cnt(P.questions, essaysOf(P))}</span></header>${qPreview(P.questions)}</section>
        <button type="button" class="qm-swap" id="qm-swap" title="${ld ? 'تبديل النموذجين' : (k === 'ld' ? 'تحويل الورقة إلى عامة' : 'تحويل الورقة إلى صعوبات')}"><span>⇄</span>${ld ? 'تبديل' : 'تحويل'}</button>
        <section class="qm-model ld ${ld ? '' : 'empty'}"><header><b>نموذج صعوبات التعلم</b><span>${ld ? cnt(ld.questions, ld.essays) : 'لا يوجد'}</span></header>${ld ? qPreview(ld.questions) : '<p class="qm-none">أضف أسئلة ورقة صعوبات من «دمج ورقة أخرى» بالأسفل، فتُطبع تلقائيًّا لطلاب الصعوبات.</p>'}
          ${ld ? '<button type="button" class="text-action-btn" id="qm-split">فصله في ورقة مستقلة</button>' : ''}</section>
      </div>
      <div class="qm-merge">
        <header><b>دمج ورقة أخرى في هذه الورقة</b><span>اختر لكل ورقة أين تُضاف أسئلتها</span></header>
        ${cands.length ? `<div class="qm-cands">${cands.map(x => { const xl = ldQ(x); return `<div class="qm-cand${MG.add[x.id] ? ' on' : ''}">
          <div><b>${esc(x.title || 'بدون عنوان')}</b><small>${esc([authors[x.created_by], x.subject, gradeLabels[x.grade_level], cnt(x.questions, essaysOf(x)) + (xl ? ' ومعها نموذج صعوبات' : ''), x.published_at ? '' : 'مسودة'].filter(Boolean).join(' · '))}</small></div>
          <div class="qp-mg-seg">${[['', 'لا'], ['gen', 'إلى العام'], ['ld', 'إلى الصعوبات']].map(([v, t]) => `<button type="button" data-add="${esc(x.id)}" data-v="${v}" class="${(MG.add[x.id] || '') === v ? 'on ' + (v || 'no') : ''}">${t}</button>`).join('')}</div></div>`; }).join('')}</div>`
          : '<p class="qm-none">لا توجد أوراق أخرى لهذا الصف.</p>'}
        ${sel.length ? (() => { const roles = { [P.id]: !ld && k === 'ld' ? 'ld' : 'gen' }; sel.forEach(x => { roles[x.id] = MG.add[x.id]; }); const m = buildMerge([P, ...sel], roles, P.id);
          const langs = new Set([P, ...sel].map(x => (isEn(x) ? 'en' : 'ar'))), cap = capOf(m.base);
          return `<div class="qm-res"><span>بعد الدمج</span><b>العام: ${cnt(m.main.q, m.main.e)}</b><b>الصعوبات: ${m.ld.q.length || m.ld.e.length ? cnt(m.ld.q, m.ld.e) : '—'}</b></div>
            ${langs.size > 1 ? '<div class="qp-mg-warn bad">لا يمكن دمج ورقة عربية مع ورقة إنجليزية.</div>' : ''}
            ${m.main.q.length > cap || m.ld.q.length > cap ? `<div class="qp-mg-warn">عدد الأسئلة الموضوعية يتجاوز سعة شبكة التظليل (${cap}).</div>` : ''}
            ${[P, ...sel].some(x => Object.keys(x.perms || {}).length) ? '<div class="qp-mg-warn">طُبعت إحدى الأوراق من قبل؛ يلزم طباعة الورقة بعد الدمج.</div>' : ''}
            <div class="qm-go"><span>تبقى الورقة باسم ${esc(authors[P.created_by] || 'معلمها')}، وتُخفى الأوراق المدموجة دون حذف.</span><button type="button" class="btn-primary" id="qm-merge" style="width:auto;padding:10px 20px" ${langs.size > 1 ? 'disabled' : ''}>دمج ${sel.length === 1 ? 'الورقة' : sel.length + ' أوراق'}</button></div>`; })() : ''}
      </div>
      ${(P.settings || {}).mergedFrom && P.settings.mergedFrom.length ? `<div class="qm-from"><b>أوراق مدموجة في هذه الورقة:</b> ${P.settings.mergedFrom.map(id => papers.find(x => x.id === id)).filter(Boolean).map(x => `<span>${esc(x.title || 'بدون عنوان')} <button type="button" class="text-action-btn" data-unmerge="${esc(x.id)}">إظهارها</button></span>`).join('') || '—'}</div>` : ''}
    </div>`;
  }
  root.innerHTML = `<div class="qm">
    <div class="qm-top"><div><h3>تحرير الاختبارات</h3><span>افتح أي ورقة لتبديل نموذجيها (العام والصعوبات) أو دمج أوراق أخرى معها.</span></div>
      <button type="button" class="btn-secondary" id="qm-list" style="width:auto;padding:9px 16px">→ قائمة أوراق الأسئلة</button></div>
    <div class="qm-grid">
      <aside class="qm-side">
        <input type="search" id="qm-q" placeholder="بحث بالعنوان أو المادة أو المعلم" value="${esc(MG.q)}">
        <div class="qm-flt"><select id="qm-g"><option value="">كل الصفوف</option>${GRADES.map(g => `<option value="${g}" ${MG.grade === g ? 'selected' : ''}>${gradeLabels[g]}</option>`).join('')}</select>
          <label><input type="checkbox" id="qm-dr" ${MG.drafts ? 'checked' : ''}> المسودات</label></div>
        <div class="qm-list">${list.map(card).join('') || '<p class="qm-none">لا توجد أوراق</p>'}</div>
      </aside>
      <div class="qm-main">${work}</div>
    </div></div>`;
  $('qm-list').onclick = () => { MG.open = null; renderList(); };
  const qi = $('qm-q'); qi.oninput = () => { MG.q = qi.value; const pos = qi.selectionStart; drawManage(); const n = $('qm-q'); n.focus(); n.setSelectionRange(pos, pos); };
  $('qm-g').onchange = e => { MG.grade = e.target.value; drawManage(); };
  $('qm-dr').onchange = e => { MG.drafts = e.target.checked; drawManage(); };
  root.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { MG.open = b.dataset.open; MG.add = {}; drawManage(); });
  if (!P) return;
  $('qm-edit').onclick = () => { cur = JSON.parse(JSON.stringify(P)); cur.settings = { shuffleQ: true, shuffleOpts: true, order: 'mcq', ...(cur.settings || {}) }; cur.perms = cur.perms || {}; dirty = false; renderEditor(); };
  $('qm-swap').onclick = async () => { if (await swapModels(P)) renderManage(); };
  const sp = $('qm-split'); if (sp) sp.onclick = async () => { await splitLd(P); renderManage(); };
  root.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { if (b.dataset.v) MG.add[b.dataset.add] = b.dataset.v; else delete MG.add[b.dataset.add]; drawManage(); });
  const mb = $('qm-merge'); if (mb) mb.onclick = async () => {
    const ld = ldQ(P), k = kindOf(P);
    const sel = papers.filter(x => MG.add[x.id]);
    if (!confirm(`دمج ${sel.length === 1 ? 'الورقة المحددة' : sel.length + ' أوراق'} في «${P.title || 'بدون عنوان'}»؟`)) return;
    mb.disabled = true; mb.textContent = 'جارٍ الدمج...';
    const roles = { [P.id]: !ld && k === 'ld' ? 'ld' : 'gen' }; sel.forEach(x => { roles[x.id] = MG.add[x.id]; });
    const r = buildMerge([P, ...sel], roles, P.id);
    const err = await saveMerged(r.base, sel);
    if (err) { alert('تعذّر الدمج: ' + err.message); mb.disabled = false; return; }
    MG.add = {}; renderManage();
  };
  root.querySelectorAll('[data-unmerge]').forEach(b => b.onclick = async () => { const x = papers.find(y => y.id === b.dataset.unmerge); if (!x) return; const { mergedInto: _m, mergedAt: _a, ...st } = x.settings || {}; const { error } = await sb.from('exam_papers').update({ settings: st }).eq('id', x.id); if (error) alert('تعذّر الحفظ: ' + error.message); renderManage(); });
}
export function openPaperManager() { try { sessionStorage.setItem('qp-manage', '1'); } catch (e) { /* التخزين ممنوع */ } }

async function renderList() {
  const root = $('qp-root');
  root.innerHTML = '<div class="tr-loading">جارٍ التحميل...</div>';
  const { data, error } = await fetchPapers();
  if (error) { root.innerHTML = `<div class="error-msg" style="display:block;">تعذر التحميل: ${esc(error.message)}</div>`; return; }
  papers = data;
  const mgr = isManager();
  if (mgr) {
    await normalizeSubjects(papers);
    const ids = [...new Set(papers.map(p => p.created_by).filter(id => id && !authors[id]))];
    if (ids.length) { const { data: ps } = await sb.from('profiles').select('id, full_name').in('id', ids); (ps || []).forEach(x => { authors[x.id] = x.full_name; }); }
  }
  const live = papers.filter(p => !mergedInto(p)), mergedN = papers.length - live.length;
  const pubCount = live.filter(p => p.published_at).length;
  if (listFilter == null) listFilter = mgr && pubCount ? 'pub' : 'all';
  const shown = papers.filter(p => (listFilter === 'all' ? (showMerged || !mergedInto(p)) : !mergedInto(p)) && (listFilter === 'all' || (listFilter === 'pub' ? !!p.published_at : !p.published_at)))
    .sort((a, b) => (listFilter === 'pub' ? String(b.published_at).localeCompare(String(a.published_at)) : 0));
  const item = p => {
      const printed = Object.keys(p.perms || {}).length;
      const mcq = (p.questions || []).filter(q => q.type === 'mcq').length, tf = (p.questions || []).length - mcq;
      const mi = mergedInto(p), into = mi && papers.find(x => x.id === mi);
      return `<div class="qp-item${mi ? ' merged' : ''}" data-id="${esc(p.id)}">
        <div class="qpi-main">${mgr ? `<span class="qpi-gr g${GRADES.indexOf(p.grade_level) + 1}">${esc(GSHORT[p.grade_level] || 'بلا صف')}</span>` : ''}<b>${esc(p.title || 'بدون عنوان')}${canEdit(p) ? `<button type="button" class="qpi-ren" data-ren="${esc(p.id)}" title="تعديل العنوان والمادة والصف">${PEN}</button>` : ''}</b><span>${esc([mgr && p.created_by !== currentUserId && authors[p.created_by] ? 'المعلم: ' + authors[p.created_by] : '', mgr ? '' : p.subject, mgr ? '' : gradeLabels[p.grade_level]].filter(Boolean).join(' · '))}</span>${p.published_at ? `<span class="qpi-when">نُشرت ${esc(fmtWhen(p.published_at))}</span>` : ''}</div>
        <div class="qpi-tags">${p.exam_kind ? `<i class="kind k-${esc(p.exam_kind)}">${esc(kindLabel(p.exam_kind))}</i>` : '<i class="muted">بلا نوع</i>'}${mi ? `<i class="mg">مدموجة في «${esc(into ? into.title : 'ورقة أخرى')}»</i>` : ''}${hasLdModel(p) ? '<i class="ldm">فيها نموذج صعوبات</i>' : ''}${PUB_TAG[pubState(p)]}<i>${mcq} اختيار متعدد</i>${tf ? `<i>${tf} صح وخطأ</i>` : ''}${essaysOf(p).length ? `<i>${essaysOf(p).length} مقالي</i>` : ''}${printed ? `<i class="ok">مطبوعة لـ ${printed} طالب</i>` : '<i class="muted">لم تُطبع</i>'}</div>
        <div class="qpi-act"><button type="button" class="btn-secondary qp-open" data-id="${esc(p.id)}" style="width:auto; padding:8px 14px;">فتح</button>${canEdit(p) ? `<button type="button" class="text-action-btn qp-del" data-id="${esc(p.id)}" style="color:var(--danger) !important;">حذف</button>` : ''}</div>
      </div>`;
  };
  root.innerHTML = `
    <div class="qp-intro">
      <div><b>ورقة أسئلة مع التظليل</b><span>اكتب الأسئلة مرة واحدة، فتُطبع لكل طالب ورقة بترتيب مختلف للأسئلة والخيارات مرتبطة بهويته. وعند رفع ملف Remark في التقارير يُصحَّح كل طالب وفق نموذجه تلقائيًا.</span></div>
      <button type="button" class="btn-primary" id="qp-new" style="width:auto; padding:10px 18px;">+ ورقة أسئلة جديدة</button>
    </div>
    ${mgr && papers.length ? `<div class="qp-filt" role="tablist">${[['pub', 'جاهزة من المعلمين', pubCount], ['draft', 'مسودات', live.length - pubCount], ['all', 'كل الأوراق', live.length]].map(([k, t, n]) => `<button type="button" data-f="${k}" class="${listFilter === k ? 'on' : ''}">${t} <b>${n}</b></button>`).join('')}</div>` : ''}
    ${papers.length && !shown.length ? `<div class="ex-empty"><b>${listFilter === 'pub' ? 'لم ينشر المعلمون أسئلة بعد' : 'لا توجد مسودات'}</b><span>${listFilter === 'pub' ? 'تظهر هنا أوراق الأسئلة التي يضغط معلّموها «نشر الأسئلة للإدارة»، ويصلك تنبيه بها.' : ''}</span></div>` : ''}
    ${papers.length ? (mgr ? groupedList(shown, item) : `<div class="qp-list">${shown.map(item).join('')}</div>`) : '<div class="ex-empty"><b>لا توجد أوراق أسئلة بعد</b><span>اضغط «+ ورقة أسئلة جديدة» واكتب أسئلتك أو الصقها جاهزة.</span></div>'}`;
  root.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { listFilter = b.dataset.f; renderList(); });
  // فتح ورقة مباشرة (من «أسئلة جاهزة من المعلمين» في مركز الاختبارات)
  let want = null; try { want = sessionStorage.getItem('qp-open'); sessionStorage.removeItem('qp-open'); } catch (e) { /* التخزين ممنوع */ }
  if (want && papers.some(p => p.id === want)) { setTimeout(() => { const b = root.querySelector(`.qp-open[data-id="${want}"]`); if (b) b.click(); else { listFilter = 'all'; renderList().then(() => { const c = $('qp-root').querySelector(`.qp-open[data-id="${want}"]`); if (c) c.click(); }); } }, 0); }
  $('qp-new').onclick = () => { cur = blankPaper(); cur.questions.push(newMcq()); dirty = false; renderEditor(); };
  root.querySelectorAll('.qp-open').forEach(b => b.onclick = () => { const p = papers.find(x => x.id === b.dataset.id); if (!p) return; cur = JSON.parse(JSON.stringify(p)); cur.settings = { shuffleQ: true, shuffleOpts: true, order: 'mcq', ...(cur.settings || {}) }; cur.perms = cur.perms || {}; dirty = false; renderEditor(); });
  root.querySelectorAll('.qp-del').forEach(b => b.onclick = async () => {
    const p = papers.find(x => x.id === b.dataset.id);
    if (!p || !confirm(`حذف ورقة «${p.title || 'بدون عنوان'}» نهائيًا؟${Object.keys(p.perms || {}).length ? '\nتنبيه: لن تُصحَّح الأوراق المطبوعة بعد الحذف.' : ''}`)) return;
    const { error } = await sb.from('exam_papers').delete().eq('id', p.id);
    if (error) { alert('تعذر الحذف: ' + error.message); return; }
    renderList();
  });
  root.querySelectorAll('[data-ren]').forEach(b => b.onclick = e => { e.stopPropagation(); openRename(papers.find(x => x.id === b.dataset.ren)); });
}

/* تجميع أوراق الإدارة: كل مادة وتحتها اختباراتها مرتبة حسب الصف */
const GSHORT = { first_intermediate: 'أول متوسط', second_intermediate: 'ثاني متوسط', third_intermediate: 'ثالث متوسط' };
const PEN = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
/* أسماء المواد الرسمية: يُوحَّد ما يكتبه المعلم («علوم»، «English»...) على الاسم الرسمي، ويُستنتج من العنوان إن تُرك فارغًا */
export const SUBJECTS = ['اللغة العربية', 'الرياضيات', 'العلوم', 'اللغة الإنجليزية', 'الدراسات الإسلامية', 'الدراسات الاجتماعية', 'المهارات الرقمية', 'التفكير الناقد', 'المهارات الحياتية والأسرية', 'التربية الفنية', 'التربية البدنية'];
const normAr = t => String(t || '').toLowerCase().replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/(^|\s)ال/g, '$1').replace(/\s+/g, ' ').trim();
const SUBJ_HINTS = [
  ['اللغة الإنجليزية', /english|انجليز|انقليز|إنجليز/i], ['اللغة العربية', /عربي|لغتي|نحو|قراءه|ادب/], ['الرياضيات', /رياضيات|math/i],
  ['العلوم', /علوم|science/i], ['الدراسات الإسلامية', /اسلامي|دين|قران|توحيد|فقه|حديث|تفسير|تجويد/], ['الدراسات الاجتماعية', /اجتماعي|تاريخ|جغرافيا|وطني/],
  ['المهارات الرقمية', /رقمي|حاسب|computer/i], ['التفكير الناقد', /تفكير|ناقد/], ['المهارات الحياتية والأسرية', /حياتي|اسري/], ['التربية الفنية', /فني|رسم/], ['التربية البدنية', /بدني|رياضه بدنيه/]];
export function canonSubject(subject, title = '') {
  const n = normAr(subject);
  if (n) {
    const exact = SUBJECTS.find(x => normAr(x) === n);
    if (exact) return exact;
    const h = SUBJ_HINTS.find(([, re]) => re.test(n) || re.test(subject));
    return h ? h[0] : String(subject).trim();
  }
  const t = normAr(title), h = SUBJ_HINTS.find(([, re]) => re.test(t) || re.test(title || ''));
  return h ? h[0] : '';
}
const subjKey = p => canonSubject(p.subject, p.title) || 'بدون مادة';
// توحيد أسماء المواد في أوراق المدرسة (للإدارة): يُحفظ الاسم الرسمي مع إبقاء حالة النشر كما هي
async function normalizeSubjects(list) {
  const todo = list.filter(p => { const c = canonSubject(p.subject, p.title); return c && c !== p.subject && SUBJECTS.includes(c); });
  for (const p of todo) {
    const c = canonSubject(p.subject, p.title), wasPub = pubState(p) === 'published';
    const patch = { subject: c };
    if (wasPub) patch.settings = { ...(p.settings || {}), pubSig: contentSig({ ...p, subject: c }) };
    const { error } = await sb.from('exam_papers').update(patch).eq('id', p.id);
    if (!error) { p.subject = c; if (patch.settings) p.settings = patch.settings; }
  }
}
const subjOptions = cur => { const c = canonSubject(cur); const list = c && !SUBJECTS.includes(c) ? [...SUBJECTS, c] : SUBJECTS; return `<option value="">— اختر المادة —</option>${list.map(x => `<option value="${esc(x)}"${x === c ? ' selected' : ''}>${esc(x)}</option>`).join('')}`; };
function groupedList(list, item) {
  const groups = new Map();
  list.forEach(p => { const k = subjKey(p); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); });
  const gi = p => { const i = GRADES.indexOf(p.grade_level); return i < 0 ? 9 : i; };
  return [...groups.entries()].sort((a, b) => (a[0] === 'بدون مادة') - (b[0] === 'بدون مادة') || a[0].localeCompare(b[0], 'ar')).map(([k, ps]) => {
    ps.sort((a, b) => gi(a) - gi(b) || String(a.title || '').localeCompare(String(b.title || ''), 'ar'));
    const per = GRADES.map(g => [g, ps.filter(p => p.grade_level === g).length]).filter(x => x[1]);
    return `<section class="qp-subj"><header><b>${esc(k)}</b><span>${ps.length} ${ps.length === 1 ? 'اختبار' : ps.length === 2 ? 'اختباران' : 'اختبارات'}</span><div class="qp-subj-g">${per.map(([g, n]) => `<i class="g${GRADES.indexOf(g) + 1}">${GSHORT[g]} ${n}</i>`).join('')}</div></header>
      <div class="qp-list">${ps.map(item).join('')}</div></section>`;
  }).join('');
}
const TITLE_SUGG = ['اختبار الفترة الأولى', 'اختبار الفترة الثانية', 'الاختبار النهائي', 'الاختبار التشخيصي', 'اختبار قصير'];
function openRename(p) {
  if (!p) return;
  const ov = document.createElement('div');
  ov.className = 'qp-ren-ov';
  ov.innerHTML = `<div class="qp-ren" role="dialog" aria-label="تعديل بيانات الاختبار">
    <h4>تعديل بيانات الاختبار</h4>
    <label class="as-f">عنوان الاختبار<input type="text" id="rn-t" value="${esc(p.title || '')}"></label>
    <div class="qp-ren-sg">${TITLE_SUGG.map(t => `<button type="button" data-t="${esc(t)}">${t}</button>`).join('')}<button type="button" data-suf="1">+ لطلاب الصعوبات</button></div>
    <div class="qp-ren-row">
      <label class="as-f">المادة<select id="rn-s">${subjOptions(p.subject || canonSubject('', p.title))}</select></label>
      <label class="as-f">الصف<select id="rn-g"><option value="">—</option>${GRADES.map(g => `<option value="${g}"${p.grade_level === g ? ' selected' : ''}>${gradeLabels[g]}</option>`).join('')}</select></label>
    </div>
    <div class="qp-ren-act"><button type="button" class="btn-secondary" id="rn-x" style="width:auto;padding:9px 16px">إلغاء</button><button type="button" class="btn-primary" id="rn-ok" style="width:auto;padding:9px 22px">حفظ</button></div>
  </div>`;
  document.body.appendChild(ov);
  const close = () => ov.remove();
  ov.onclick = e => { if (e.target === ov) close(); };
  const ti = ov.querySelector('#rn-t'); ti.focus(); ti.select();
  ov.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const ld = /صعوبات/.test(ti.value); ti.value = b.dataset.t + (ld ? ' لطلاب الصعوبات' : ''); ti.focus(); });
  ov.querySelector('[data-suf]').onclick = () => { if (!/صعوبات/.test(ti.value)) ti.value = ti.value.trim() + ' لطلاب الصعوبات'; ti.focus(); };
  ov.querySelector('#rn-x').onclick = close;
  ov.querySelector('#rn-ok').onclick = async () => {
    const title = ti.value.trim(), subject = ov.querySelector('#rn-s').value.trim(), grade_level = ov.querySelector('#rn-g').value || null;
    if (!title) { ti.focus(); return; }
    const wasPub = pubState(p) === 'published';
    const np = { ...p, title, subject, grade_level };
    const patch = { title, subject, grade_level, updated_at: new Date().toISOString() };
    if (wasPub) patch.settings = { ...(p.settings || {}), pubSig: contentSig(np) };
    const btn = ov.querySelector('#rn-ok'); btn.disabled = true; btn.textContent = 'جارٍ الحفظ...';
    const { error } = await sb.from('exam_papers').update(patch).eq('id', p.id);
    if (error) { alert('تعذّر الحفظ: ' + error.message); btn.disabled = false; btn.textContent = 'حفظ'; return; }
    close(); renderList();
  };
  ov.addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (e.key === 'Enter' && e.target.tagName === 'INPUT') ov.querySelector('#rn-ok').click(); });
}

/* ---------- المحرر ---------- */
function renderEditor() {
  const root = $('qp-root');
  const p = cur;
  const ro = !canEdit(p);
  const s = p.settings;
  // لو أُعيد فتح المحرر والورقة معروضة بنموذج الصعوبات نعيدها لحالتها الأصلية قبل أي حفظ
  if (p._ldView) { swapLd(p); p._ldView = false; }
  qView = 'main';
  // نوع الشبكة يُثبَّت عند فتح الورقة، حتى لا تنقلب المتكيفة إلى الثابتة بعد أول طباعة
  if (!s.grid) s.grid = gridMode(p);
  root.innerHTML = `
    <div class="qp-top">
      <button type="button" class="btn-secondary" id="qp-back" style="width:auto; padding:9px 16px;">→ أوراق الأسئلة</button>
      <div class="qp-save">${ro ? '<span class="as-muted">للعرض فقط - الورقة لمعلم آخر</span>' : `<span id="qp-status" class="qp-status"></span><button type="button" class="btn-primary" id="qp-save-btn" style="width:auto; padding:10px 22px;">حفظ</button>`}</div>
    </div>
    <div id="qp-pub"></div>
    <div class="qp-grid">
      <div class="qp-side">
        <div class="form-card">
          <h4>بيانات الاختبار</h4>
          <label class="as-f">عنوان الاختبار<input type="text" id="qp-title" value="${esc(p.title)}" placeholder="مثال: اختبار الفترة الأولى" ${ro ? 'disabled' : ''}/></label>
          <label class="as-f">المادة<select id="qp-subject" ${ro ? 'disabled' : ''}>${subjOptions(p.subject || canonSubject('', p.title))}</select></label>
          <label class="as-f">الصف<select id="qp-grade" ${ro ? 'disabled' : ''}><option value="">—</option>${GRADES.map(g => `<option value="${g}"${p.grade_level === g ? ' selected' : ''}>${gradeLabels[g]}</option>`).join('')}</select></label>
          <label class="as-f">نوع الاختبار<select id="qp-kind" ${ro ? 'disabled' : ''}>${kindOptions(p.exam_kind || '')}</select></label>
          <label class="as-f">لغة الورقة<select id="qp-lang" ${ro ? 'disabled' : ''}><option value="ar"${isEn(p) ? '' : ' selected'}>العربية (من اليمين إلى اليسار)</option><option value="en"${isEn(p) ? ' selected' : ''}>الإنجليزية (من اليسار إلى اليمين · A B C D)</option></select></label>
        </div>
        <div class="form-card">
          <h4>العشوائية</h4>
          <label class="qp-chk"><input type="checkbox" id="qp-shq" ${s.shuffleQ !== false ? 'checked' : ''} ${ro ? 'disabled' : ''}/> ترتيب الأسئلة يختلف لكل طالب</label>
          <label class="qp-chk"><input type="checkbox" id="qp-sho" ${s.shuffleOpts !== false ? 'checked' : ''} ${ro ? 'disabled' : ''}/> ترتيب الخيارات يختلف لكل طالب</label>
          <label class="as-f" style="margin-top:8px;">ترتيب الأقسام<select id="qp-order" ${ro ? 'disabled' : ''}><option value="mcq"${s.order !== 'tf' ? ' selected' : ''}>الاختيار من متعدد ثم الصح والخطأ</option><option value="tf"${s.order === 'tf' ? ' selected' : ''}>الصح والخطأ ثم الاختيار من متعدد</option></select></label>
          <p class="qp-note">يتغيّر ترتيب الأسئلة داخل قسمها، ولا تتغيّر خيارات أسئلة الصح والخطأ.</p>
        </div>
        <div class="form-card">
          <h4>تنسيق الورقة</h4>
          <div class="qp-fmt">
            <label class="as-f">حجم الخط<select id="qp-f-size" ${ro ? 'disabled' : ''}>${[['s', 'صغير'], ['m', 'متوسط'], ['l', 'كبير']].map(([v, t]) => `<option value="${v}"${fmtOf(p).size === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
            <label class="as-f">تباعد الأسئلة<select id="qp-f-gap" ${ro ? 'disabled' : ''}>${[['s', 'مضغوط'], ['m', 'عادي'], ['l', 'واسع']].map(([v, t]) => `<option value="${v}"${fmtOf(p).gap === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          </div>
          <label class="as-f">عرض الأسئلة الموضوعية<select id="qp-f-cols" ${ro ? 'disabled' : ''}><option value="1"${Number(fmtOf(p).cols) === 2 ? '' : ' selected'}>عمود واحد بعرض الورقة</option><option value="2"${Number(fmtOf(p).cols) === 2 ? ' selected' : ''}>عمودان متجاوران (يوفّر المساحة للأسئلة القصيرة)</option></select></label>
          <label class="as-f">توزيع الخيارات<select id="qp-f-opts" ${ro ? 'disabled' : ''}>${[['auto', 'تلقائي حسب طول الخيار'], ['row', 'متجاورة في سطر واحد'], ['col', 'كل خيار في سطر']].map(([v, t]) => `<option value="${v}"${fmtOf(p).opts === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="as-f">شبكة التظليل<select id="qp-f-grid" ${ro ? 'disabled' : ''}><option value="auto"${isAuto(p) ? ' selected' : ''}>متكيفة: آخر الورقة، حسب عدد الأسئلة والخيارات</option><option value="fixed"${isAuto(p) ? '' : ' selected'}>ثابتة: 10 أسئلة و3 خيارات (قالب Remark واحد)</option></select></label>
          <label class="as-f">الأرقام في الورقة<select id="qp-f-digits" ${ro ? 'disabled' : ''}><option value="latin"${fmtOf(p).digits !== 'hindi' ? ' selected' : ''}>عربية (1 2 3)</option><option value="hindi"${fmtOf(p).digits === 'hindi' ? ' selected' : ''}>هندية (١ ٢ ٣)</option></select></label>
          <label class="as-f">زمن الاختبار (اختياري)<input type="text" id="qp-f-time" value="${esc(fmtOf(p).time)}" placeholder="مثال: 45 دقيقة" ${ro ? 'disabled' : ''}/></label>
          <label class="qp-chk"><input type="checkbox" id="qp-f-heads" ${fmtOf(p).heads ? 'checked' : ''} ${ro ? 'disabled' : ''}/> عناوين الأقسام (السؤال الأول، الثاني…)</label>
          <label class="qp-chk"><input type="checkbox" id="qp-f-marks" ${fmtOf(p).showMarks ? 'checked' : ''} ${ro ? 'disabled' : ''}/> إظهار درجة كل سؤال</label>
          <label class="qp-chk"><input type="checkbox" id="qp-f-total" ${fmtOf(p).total ? 'checked' : ''} ${ro ? 'disabled' : ''}/> خانة الدرجة الكلية أعلى الورقة</label>
        </div>
        <div class="form-card">
          <h4>الطباعة</h4>
          <div id="qp-print"></div>
        </div>
        <div class="form-card qp-remark">
          <h4>قالب Remark</h4>
          <div id="qp-remark-note">${remarkNote(p)}</div>
        </div>
      </div>
      <div class="qp-main">
        <div id="qp-models"></div>
        <div class="qp-qhead">
          <h4>الأسئلة <span id="qp-count" class="qp-count"></span></h4>
          ${ro ? '' : `<div class="qp-qtools">
            <button type="button" class="btn-secondary" id="qp-add-mcq" style="width:auto; padding:8px 12px;">+ اختيار من متعدد</button>
            <button type="button" class="btn-secondary" id="qp-add-tf" style="width:auto; padding:8px 12px;">+ صح وخطأ</button>
            <button type="button" class="btn-secondary" id="qp-add-es" style="width:auto; padding:8px 12px;">+ سؤال مقالي</button>
            <button type="button" class="btn-secondary" id="qp-add-psg" style="width:auto; padding:8px 12px;">+ نص قراءة (فهم المقروء)</button>
            <button type="button" class="btn-secondary qp-eqbtn" id="qp-eq-btn" style="width:auto; padding:8px 12px;" title="إدراج معادلة في الحقل الذي فيه المؤشر"><span dir="ltr" aria-hidden="true">∑ π</span> معادلة</button>
            <button type="button" class="text-action-btn" id="qp-paste-btn">لصق أسئلة جاهزة</button>
          </div>`}
        </div>
        ${ro ? '' : `<div class="qp-struct" id="qp-struct">
          <b>هيكل الورقة</b>
          ${[['mcq', 'اختيار من متعدد'], ['tf', 'صح وخطأ'], ['es', 'مقالي']].map(([k, t]) => `<div class="qp-st-g"><span>${t}</span>
            <label>العدد<input type="number" id="qp-n-${k}" min="0" max="${k === 'es' ? 20 : capOf(p)}" step="1" inputmode="numeric"/></label>
            <label>درجة السؤال<input type="number" id="qp-m-${k}" min="0.25" step="0.25" inputmode="decimal" placeholder="—"/></label></div>`).join('')}
          <button type="button" class="btn-primary" id="qp-st-go" style="width:auto; padding:9px 18px;">تجهيز الأسئلة</button>
          <span id="qp-st-msg" class="qp-status"></span>
        </div>`}
        <div id="qp-eqprev" class="qp-eqprev hidden" aria-live="polite"></div>
        <div id="qp-paste" class="qp-paste hidden">
          <p>الصق أسئلتك بهذا الشكل، وضع <b>*</b> بجانب الإجابة الصحيحة، و<b>(صح)</b> أو <b>(خطأ)</b> في نهاية سؤال الصح والخطأ:</p>
          <pre dir="rtl">1- عاصمة المملكة العربية السعودية؟
أ) جدة
ب) الرياض *
ج) الدمام
2- الماء يغلي عند 100 درجة مئوية (صح)</pre>
          <textarea id="qp-paste-text" rows="8" placeholder="الصق الأسئلة هنا"></textarea>
          <div style="display:flex; gap:8px; margin-top:8px;"><button type="button" class="btn-primary" id="qp-paste-go" style="width:auto; padding:9px 18px;">إضافة الأسئلة</button><button type="button" class="text-action-btn" id="qp-paste-cancel">إلغاء</button><span id="qp-paste-msg" class="qp-status"></span></div>
        </div>
        <div id="qp-questions"></div>
      </div>
    </div>`;

  drawPub();
  drawModels();
  $('qp-back').onclick = () => { if (dirty && !confirm('توجد تعديلات غير محفوظة. هل تريد الرجوع دون حفظ؟')) return; setView('main'); cur = null; dirty = false; renderList(); };
  if (!ro) {
    const bind = (id, fn) => { const el = $(id); el.addEventListener('input', () => { fn(el); markDirty(); }); el.addEventListener('change', () => { fn(el); markDirty(); }); };
    bind('qp-title', el => { p.title = el.value; });
    bind('qp-subject', el => { p.subject = el.value; });
    bind('qp-kind', el => { p.exam_kind = el.value || null; });
    if (!p.published_at) { const c = canonSubject(p.subject, p.title); if (c && c !== (p.subject || '')) p.subject = c; }
    bind('qp-grade', el => { p.grade_level = el.value; scope.grade = el.value; scope.sections = new Set(); renderPrint(); });
    bind('qp-lang', el => { s.lang = el.value === 'en' ? 'en' : 'ar'; renderQuestions(); });
    bind('qp-shq', el => { s.shuffleQ = el.checked; });
    bind('qp-sho', el => { s.shuffleOpts = el.checked; });
    bind('qp-order', el => { s.order = el.value; renderQuestions(); });
    $('qp-save-btn').onclick = async () => { if (await savePaper()) drawPub(); };
    $('qp-add-mcq').onclick = () => { p.questions.push(newMcq()); markDirty(); renderQuestions(true); };
    $('qp-add-psg').onclick = () => {
      p.settings.passages = passagesOf(p).concat([{ id: newId(), title: '', text: '' }]);
      markDirty(); renderQuestions();
      const c = [...document.querySelectorAll('.qp-psg')].pop(); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); const t = c.querySelector('.qp-psg-text'); if (t) t.focus(); }
    };
    $('qp-add-tf').onclick = () => { p.questions.push(newTf()); markDirty(); renderQuestions(true); };
    $('qp-add-es').onclick = () => { s.essays = essaysOf(p).concat([{ text: '', marks: 2, lines: 4, model: '' }]); markDirty(); renderQuestions(); const c = [...document.querySelectorAll('.qp-q.es')].pop(); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); c.querySelector('textarea').focus(); } };
    // هيكل الورقة: يحدد المعلم عدد كل نوع ودرجة سؤاله، فتُجهَّز خانات الأسئلة دفعة واحدة
    $('qp-st-go').onclick = () => {
      const msg = $('qp-st-msg'); const say = (t, warn) => { msg.textContent = t; msg.className = 'qp-status' + (warn ? ' warn' : ' ok'); };
      const want = k => { const v = $('qp-n-' + k).value.trim(); return v === '' ? null : Math.max(0, Math.round(Number(v) || 0)); };
      const mk = k => { const v = Number($('qp-m-' + k).value); return v > 0 ? v : null; };
      const nM = want('mcq'), nT = want('tf'), nE = want('es');
      const curM = p.questions.filter(q => q.type === 'mcq').length, curT = p.questions.length - curM;
      const tM = nM == null ? curM : nM, tT = nT == null ? curT : nT, tE = nE == null ? essaysOf(p).length : Math.min(20, nE);
      if (tM + tT > capOf(p)) { say(`مجموع الاختيار من متعدد والصح والخطأ ${tM + tT}، والحد الأقصى ${capOf(p)} سؤالًا${isAuto(p) ? '' : ' في الشبكة الثابتة. اختر «شبكة متكيفة» من تنسيق الورقة لزيادة العدد'}`, true); return; }
      const filled = q => String(q.text || '').trim() || (q.options || []).some(o => String(o || '').trim());
      // الحذف من الفارغ أولًا ثم من آخر القائمة
      const plan = (list, target) => { const drop = []; let extra = list.length - target; for (let i = list.length - 1; i >= 0 && extra > 0; i--) if (!filled(list[i])) { drop.push(list[i]); extra--; } for (let i = list.length - 1; i >= 0 && extra > 0; i--) if (!drop.includes(list[i])) { drop.push(list[i]); extra--; } return drop; };
      const dM = plan(p.questions.filter(q => q.type === 'mcq'), tM), dT = plan(p.questions.filter(q => q.type === 'tf'), tT), dE = plan(essaysOf(p), tE);
      const lost = [...dM, ...dT, ...dE].filter(filled).length;
      if (lost && !confirm(`سيُحذف ${lost === 1 ? 'سؤال مكتوب واحد' : lost + ' أسئلة مكتوبة'} لأن العدد المطلوب أقل من الموجود. هل تريد المتابعة؟`)) return;
      p.questions = p.questions.filter(q => !dM.includes(q) && !dT.includes(q));
      for (let i = curM - dM.length; i < tM; i++) p.questions.push(newMcq());
      for (let i = curT - dT.length; i < tT; i++) p.questions.push(newTf());
      const es = essaysOf(p).filter(q => !dE.includes(q));
      while (es.length < tE) es.push({ text: '', marks: mk('es') || 2, lines: 4, model: '' });
      s.essays = es;
      [['mcq', q => q.type === 'mcq'], ['tf', q => q.type === 'tf']].forEach(([k, f]) => { const m = mk(k); if (m) p.questions.filter(f).forEach(q => { if (m === 1) delete q.marks; else q.marks = m; }); });
      if (mk('es')) s.essays.forEach(q => { q.marks = mk('es'); });
      markDirty(); renderQuestions();
      const t = totalsOf(p);
      say(`جاهز: ${tM} اختيار من متعدد، ${tT} صح وخطأ، ${tE} مقالي — مجموع الدرجات ${num(t.all)}. اكتب نصوص الأسئلة في الخانات.`);
    };
    const setF = (k, v) => { s.fmt = { ...fmtOf(p), [k]: v }; };
    bind('qp-f-grid', el => { s.grid = el.value; renderQuestions(); const r = $('qp-remark-note'); if (r) r.innerHTML = remarkNote(p); });
    bind('qp-f-cols', el => setF('cols', Number(el.value)));
    bind('qp-f-size', el => setF('size', el.value)); bind('qp-f-gap', el => setF('gap', el.value)); bind('qp-f-opts', el => setF('opts', el.value));
    bind('qp-f-time', el => setF('time', el.value.trim())); bind('qp-f-digits', el => setF('digits', el.value)); bind('qp-f-heads', el => setF('heads', el.checked));
    bind('qp-f-marks', el => setF('showMarks', el.checked)); bind('qp-f-total', el => setF('total', el.checked));
    // المعادلات: تُدرج عند المؤشر في آخر حقل نصي كان التركيز عليه، وتظهر معاينتها تحته
    let lastField = null;
    const main = root.querySelector('.qp-main');
    const prev = $('qp-eqprev');
    const showPrev = el => {
      if (!prev) return;
      if (!el || !document.contains(el) || !hasEq(el.value)) { prev.classList.add('hidden'); return; }
      const parts = splitEq(el.value); let k = 0;
      prev.innerHTML = `<span class="qp-eqprev-h">المعاينة — اضغط المعادلة لتعديلها</span><div class="qp-eqprev-b" dir="auto">${parts.map(x => (x.eq != null ? `<button type="button" class="qp-eqedit" data-k="${k++}" title="تعديل المعادلة">${eqHtml(x.eq)}</button>` : esc(x.t))).join('')}</div>`;
      (el.closest('.qp-opt') || el).after(prev);
      prev.classList.remove('hidden');
    };
    main.addEventListener('focusin', e => { if (e.target.matches('textarea, input[type="text"]') && e.target.id !== 'qp-paste-text') { lastField = e.target; showPrev(lastField); } });
    main.addEventListener('input', e => { if (e.target === lastField) showPrev(lastField); });
    if (prev) {
      prev.addEventListener('mousedown', e => { if (e.target.closest('.qp-eqedit')) e.preventDefault(); });
      prev.addEventListener('click', e => { const b = e.target.closest('.qp-eqedit'); if (!b || !lastField) return; const eqs = splitEq(lastField.value).filter(x => x.eq != null); const it = eqs[Number(b.dataset.k)]; if (it) openEqEditor(lastField, it); });
    }
    ensureMath().then(() => { if (lastField) showPrev(lastField); renderQuestions(); }).catch(() => {});
    const eqb = $('qp-eq-btn');
    if (eqb) {
      eqb.addEventListener('mousedown', e => e.preventDefault());
      eqb.onclick = () => {
        const el = lastField && document.contains(lastField) ? lastField : main.querySelector('.qp-text');
        if (!el || el.disabled) return;
        // المؤشر داخل معادلة؟ نعدّلها بدل إدراج جديدة
        const at = el.selectionStart ?? el.value.length;
        const inside = splitEq(el.value).find(x => x.eq != null && at > x.at && at < x.end);
        openEqEditor(el, inside || null);
      };
    }
    function openEqEditor(el, existing) {
      const a0 = el.selectionStart ?? el.value.length, z0 = el.selectionEnd ?? a0;
      eqModal(existing ? existing.eq : '', latex => {
        const tok = latex ? `\\(${latex}\\)` : '';
        const a = existing ? existing.at : a0, z = existing ? existing.end : z0;
        const pre = el.value.slice(0, a), post = el.value.slice(z);
        const sp1 = tok && pre && !/\s$/.test(pre) ? ' ' : '', sp2 = tok && post && !/^\s/.test(post) ? ' ' : '';
        el.value = pre + sp1 + tok + sp2 + post;
        el.focus(); const c = (pre + sp1 + tok + sp2).length; el.setSelectionRange(c, c);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        showPrev(el);
      });
    }
    $('qp-paste-btn').onclick = () => { $('qp-paste').classList.toggle('hidden'); $('qp-paste-text').focus(); };
    $('qp-paste-cancel').onclick = () => $('qp-paste').classList.add('hidden');
    $('qp-paste-go').onclick = () => {
      const res = parsePasted($('qp-paste-text').value);
      if (!res.length) { $('qp-paste-msg').textContent = 'لم يُعثر على أسئلة في النص'; return; }
      // لو أول سؤال فاضي (الورقة جديدة) نشيله
      if (p.questions.length === 1 && !p.questions[0].text.trim() && (p.questions[0].options || []).every(o => !o.trim())) p.questions = [];
      p.questions.push(...res);
      $('qp-paste-text').value = '';
      $('qp-paste').classList.add('hidden');
      markDirty();
      renderQuestions();
      const noKey = res.filter(q => q.answer == null).length;
      setStatus(`أُضيف ${res.length} سؤال${noKey ? ` — ${noKey} بدون إجابة صحيحة، حددها` : ''}`, !!noKey);
    };
  }
  // صف الطباعة يتبع الورقة المفتوحة: عند فتح ورقة أخرى يُعاد ضبطه على صفها
  if (scope.paperId !== (p.id || 'new') || !scope.grade) { scope.grade = p.grade_level || ''; scope.sections = new Set(); scope.who = 'all'; scope.picked = new Set(); scope.paperId = p.id || 'new'; }
  renderQuestions();
  renderPrint();
}

// شرح قالب Remark حسب وضع الشبكة
function remarkNote(p) {
  const up = '<p>ارفع ملف النتائج من «التصحيح ← رفع ملف Remark»، وستتعرّف المنصة من الباركود على أنه ملف ورقة أسئلة وتصحح كل طالب وفق نموذجه.</p>';
  if (!isAuto(p)) return `<p>«نموذج الإجابة» أسفل الصفحة الأولى في المكان نفسه بكل الأوراق: <b>${G_COLS} أعمدة × ${G_ROWS} أسئلة</b>، وبكل سطر <b>${SLOTS} دوائر</b> (أ ب ج من اليمين). عرّف قالب Remark واحدًا: الباركود ← StudentID، والشبكة ← ${CAP} أسئلة اختيار متعدد، وهو يقرأ كل الاختبارات.</p>
    <p>إذا طبعت A4 بالعرض (طالبان)، فقص الورقة من المنتصف ليصبح كل نصف ورقة A5 بالتصميم نفسه مصغّرًا، وعرّف له قالب A5 مستقلًا.</p>${up}`;
  const n = p.questions.length, sl = slotsOf(p), et = totalsOf(p).essay, g = n ? autoGeom(n, sl, et) : null, er = essayRows(et);
  return `<p>الشبكة متكيفة وتُطبع <b>آخر الورقة</b> (أسفل الصفحة الأخيرة) ومعها الباركود.${g ? ` لهذه الورقة: <b>${n} سؤالًا</b> في <b>${g.blocks === 1 ? 'مجموعة واحدة' : g.blocks + ' مجموعات'}</b> كل مجموعة ${GA.block} أسئلة${g.bands > 1 ? ` (على ${g.bands} صفوف)` : ''}، وبكل سطر <b>${sl} دوائر</b> (أ من اليمين).` : ''}</p>
    ${er.length ? `<p><b>درجة المقالي:</b> شريط تحت الشبكة يظلّله المصحح بعد تصحيح المقالي: ${er.length === 1 ? `صف واحد من 0 إلى ${er[0].length - 1}` : 'صفّان (عشرات وآحاد) يُجمعان'}. عرّفه في Remark عمودًا رقميًا باسم «المقالي» لتُقرأ الدرجة مع الملف.${et > ESSAY_BUB_MAX ? ` الحد الأعلى للتظليل ${ESSAY_BUB_MAX} درجة.` : ''}${et !== Math.ceil(et) ? ' تُظلَّل الدرجة بالأعداد الصحيحة فقط.' : ''}</p>` : ''}
    <p><b>تنبيه:</b> يلزم تعريف قالب Remark لكل تشكيلة مختلفة. الأوراق التي لها العدد نفسه من الأسئلة والخيارات وعدد الصفحات نفسه تشترك في قالب واحد، لأن مكان الشبكة ثابت من أسفل الصفحة.</p>${up}`;
}
function markDirty() { dirty = true; const st = $('qp-status'); if (st) { st.textContent = 'توجد تعديلات غير محفوظة'; st.className = 'qp-status warn'; } }
function setStatus(msg, warn = false) { const st = $('qp-status'); if (st) { st.textContent = msg; st.className = 'qp-status' + (warn ? ' warn' : ' ok'); } }

// ترتيب العرض بالمحرر: نفس ترتيب الأقسام بالورقة الأصلية
function displayOrder() { return identityPerm(cur).q; }

// تبويبا النموذجين وشريط نموذج الصعوبات
function drawModels() {
  const box = $('qp-models'); if (!box || !cur) return;
  const p = cur, ro = !canEdit(p), ld = ldInfo(p);
  const [mq, me, lq, le] = canonParts(p);
  const has = !!(ld && ((lq || []).length || (le || []).length));
  if (ro && !has) { box.innerHTML = ''; return; }
  const n = (q, e) => q.length + e.length;
  box.innerHTML = `<div class="qp-models" role="tablist" aria-label="نماذج الاختبار">
      <button type="button" role="tab" data-view="main" aria-selected="${qView === 'main'}" class="${qView === 'main' ? 'on' : ''}">النموذج الرئيسي <i>${n(mq, me)}</i></button>
      <button type="button" role="tab" data-view="ld" aria-selected="${qView === 'ld'}" class="ld${qView === 'ld' ? ' on' : ''}">${has ? 'نموذج صعوبات التعلم' : '+ نموذج صعوبات التعلم'}${has ? ` <i>${n(lq, le)}</i>` : ''}</button>
    </div>
    ${qView === 'ld' ? `<div class="qp-ldbar">
      <p><b>نموذج صعوبات التعلم</b> أسئلته مستقلة عن النموذج الرئيسي، والاختيار من متعدد فيه بخيارين افتراضيًا. عند طباعة أوراق الفصل تُطبع هذه الورقة تلقائيًا لطلاب صعوبات التعلم في مكانهم من ترتيب الأوراق، بالعنوان والتصميم نفسيهما، فلا يتميّزون عن زملائهم.</p>
      <p class="qp-note">يُحدَّد طلاب صعوبات التعلم من «بيانات الطلاب» (الحالة والتسهيلات: «نموذج أسئلة خاص»).</p>
      ${ro ? '' : `<div class="qp-ldbtns"><button type="button" class="btn-secondary" id="qp-ld-copy" style="width:auto; padding:8px 12px;">نسخ أسئلة النموذج الرئيسي (بخيارين)</button>${has ? '<button type="button" class="text-action-btn danger" id="qp-ld-del">حذف نموذج الصعوبات</button>' : ''}</div>`}
    </div>` : ''}`;
  box.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { if (b.dataset.view === qView) return; setView(b.dataset.view); drawModels(); renderQuestions(); renderPrint(); });
  const cp = $('qp-ld-copy');
  if (cp) cp.onclick = () => {
    if ((p.questions.length || essaysOf(p).length) && !confirm('سيُستبدل ما في نموذج الصعوبات بنسخة من أسئلة النموذج الرئيسي. أكمل؟')) return;
    // الاختيار من متعدد: الإجابة الصحيحة وأول خيار غيرها، بترتيبهما الأصلي
    p.questions = mq.map(q => {
      const c = JSON.parse(JSON.stringify(q));
      if (c.type === 'mcq' && (c.options || []).length > 2) {
        const keep = c.answer != null ? [c.answer, c.options.findIndex((_, i) => i !== c.answer)].sort((a, b) => a - b) : [0, 1];
        c.options = keep.map(i => c.options[i]); c.answer = c.answer != null ? keep.indexOf(q.answer) : null;
      }
      return c;
    });
    p.settings.essays = JSON.parse(JSON.stringify(me));
    markDirty(); drawModels(); renderQuestions(); renderPrint();
  };
  const dl = $('qp-ld-del');
  if (dl) dl.onclick = () => {
    if (!confirm('حذف نموذج صعوبات التعلم وكل أسئلته؟ تُطبع بعدها ورقة النموذج الرئيسي لكل الطلاب.')) return;
    setView('main'); delete p.settings.ld; markDirty(); drawModels(); renderQuestions(); renderPrint();
  };
}
// الطباعة والنشر تعمل على النموذج الرئيسي بحالته الأصلية
function toMain() { if (qView !== 'ld') return; setView('main'); drawModels(); renderQuestions(); }

function renderQuestions(scrollLast = false) {
  const box = $('qp-questions');
  const p = cur;
  if ($('qp-models')) { const t = $('qp-models').querySelectorAll('[data-view] i'); if (t.length) { const [mq, me, lq, le] = canonParts(p); t[0].textContent = mq.length + me.length; if (t[1]) t[1].textContent = lq.length + le.length; } }
  const ro = !canEdit(p);
  const order = displayOrder();
  const mcq = p.questions.filter(q => q.type === 'mcq').length;
  const es = essaysOf(p), tot = totalsOf(p);
  { const rn = $('qp-remark-note'); if (rn) rn.innerHTML = qView === 'ld' ? '<p>نموذج صعوبات التعلم يُصحَّح بالتصحيح بالجوال (يظهر فيه باسم «نموذج صعوبات التعلم»)، أو يدويًا. قالب Remark هنا للنموذج الرئيسي.</p>' : remarkNote(p); }
  [['mcq', mcq], ['tf', p.questions.length - mcq], ['es', es.length]].forEach(([k, v]) => { const el = $('qp-n-' + k); if (el && document.activeElement !== el) el.value = v; });
  $('qp-count').textContent = `${p.questions.length} من ${capOf(p)} سؤال موضوعي · ${mcq} اختيار متعدد · ${p.questions.length - mcq} صح وخطأ${es.length ? ` · ${es.length} مقالي` : ''} · مجموع الدرجات ${num(tot.all)}${es.length ? ` (موضوعي ${num(tot.obj)} + مقالي ${num(tot.essay)})` : ''}`;
  const pss = passagesOf(p);
  const linked = id => p.questions.filter(q => q.pid === id).length + es.filter(q => q.pid === id).length;
  const psgHtml = !pss.length ? '' : `<div class="qp-sec">نصوص القراءة <small>(يُطبع النص قبل أول سؤال عليه، وتبقى أسئلته متتالية عند الخلط)</small></div>` + pss.map((ps, i) => `<div class="qp-psg${String(ps.text || '').trim() ? '' : ' bad'}" data-p="${i}">
      <div class="qp-q-h"><span class="qp-psg-n">نص ${i + 1}</span><span class="qp-psg-c">${linked(ps.id) ? `عليه ${linked(ps.id)} ${linked(ps.id) === 1 ? 'سؤال' : 'أسئلة'}` : 'لم يُربط به سؤال بعد'}</span>
        ${ro ? '' : `<div class="qp-q-act"><button type="button" class="qp-ic danger qp-psg-del" data-p="${i}" aria-label="حذف النص">🗑</button></div>`}</div>
      <input type="text" class="qp-psg-title" dir="auto" data-p="${i}" value="${esc(ps.title || '')}" placeholder="عنوان النص (اختياري)" ${ro ? 'disabled' : ''}/>
      <textarea class="qp-psg-text" dir="auto" data-p="${i}" rows="6" placeholder="اكتب نص القراءة أو الصقه هنا" ${ro ? 'disabled' : ''}>${esc(ps.text || '')}</textarea>
      ${String(ps.text || '').length > 2200 ? '<p class="qp-q-warn">النص طويل: يُفضَّل ألا يتجاوز نصف صفحة حتى يُطبع كاملًا مع أول سؤال عليه.</p>' : ''}
      ${imgEdHtml(ps, 'p', i, ro)}
      ${ro ? '' : `<div class="qp-psg-add"><span>إضافة سؤال على هذا النص:</span><button type="button" class="text-action-btn" data-padd="mcq" data-p="${i}">+ اختيار من متعدد</button><button type="button" class="text-action-btn" data-padd="tf" data-p="${i}">+ صح وخطأ</button><button type="button" class="text-action-btn" data-padd="es" data-p="${i}">+ مقالي</button></div>`}
    </div>`).join('');
  const pidSel = (q, attr) => (!pss.length ? '' : `<label class="qp-pid">النص <select ${attr} ${ro ? 'disabled' : ''}><option value="">— بلا نص —</option>${pss.map((ps, i) => `<option value="${esc(ps.id)}"${q.pid === ps.id ? ' selected' : ''}>نص ${i + 1}${ps.title ? ': ' + esc(String(ps.title).slice(0, 30)) : ''}</option>`).join('')}</select></label>`);
  if (!p.questions.length && !es.length && !pss.length) { box.innerHTML = qView === 'ld' ? '<div class="ex-empty"><b>لا توجد أسئلة في نموذج صعوبات التعلم</b><span>انسخ أسئلة النموذج الرئيسي ثم بسّطها، أو أضف أسئلة جديدة، أو استخدم «هيكل الورقة».</span></div>' : '<div class="ex-empty"><b>لا توجد أسئلة</b><span>أضف سؤالًا أو الصق أسئلة جاهزة.</span></div>'; return; }
  const esHtml = !es.length ? '' : `<div class="qp-sec">مقالي <small>(لا يدخل في التظليل، ويصححه المعلم يدويًا)</small></div>` + es.map((q, i) => `<div class="qp-q es${String(q.text || '').trim() ? '' : ' bad'}" data-e="${i}">
      <div class="qp-q-h"><span class="qp-q-n">${p.questions.length + i + 1}</span>
        <label class="qp-mk">الدرجة <input type="number" class="qp-es-marks" data-e="${i}" min="0.25" step="0.25" value="${markOf(q)}" ${ro ? 'disabled' : ''}/></label>
        <label class="qp-mk">سطور الإجابة <input type="number" class="qp-es-lines" data-e="${i}" min="1" max="20" step="1" value="${Number(q.lines) || 3}" ${ro ? 'disabled' : ''}/></label>
        ${pidSel(q, `class="qp-es-pid" data-e="${i}"`)}
        ${ro ? '' : `<div class="qp-q-act"><button type="button" class="qp-ic qp-es-up" data-e="${i}" aria-label="لفوق">↑</button><button type="button" class="qp-ic qp-es-down" data-e="${i}" aria-label="لتحت">↓</button><button type="button" class="qp-ic danger qp-es-del" data-e="${i}" aria-label="حذف السؤال">🗑</button></div>`}
      </div>
      <textarea class="qp-es-text" dir="auto" data-e="${i}" rows="2" placeholder="نص السؤال المقالي" ${ro ? 'disabled' : ''}>${esc(q.text || '')}</textarea>
      ${imgEdHtml(q, 'e', i, ro)}
      <textarea class="qp-es-model" dir="auto" data-e="${i}" rows="1" placeholder="الإجابة النموذجية (اختياري، تظهر في نسخة المعلم فقط)" ${ro ? 'disabled' : ''}>${esc(q.model || '')}</textarea>
    </div>`).join('');
  let lastType = null;
  box.innerHTML = psgHtml + order.map((qi, pos) => {
    const q = p.questions[qi];
    const head = q.type !== lastType ? `<div class="qp-sec">${q.type === 'tf' ? 'صح وخطأ' : 'اختيار من متعدد'}</div>` : '';
    lastType = q.type;
    const dis = ro ? 'disabled' : '';
    let body;
    if (q.type === 'mcq') {
      body = `<div class="qp-opts-ed">${q.options.map((o, oi) => `
        <div class="qp-opt-ed${q.answer === oi ? ' on' : ''}${q.answer !== oi && (q.alt || []).includes(oi) ? ' alt' : ''}">
          <label class="qp-radio" title="الإجابة الصحيحة"><input type="radio" name="qp-ans-${qi}" data-q="${qi}" data-o="${oi}" class="qp-ans" ${q.answer === oi ? 'checked' : ''} ${dis}/><b>${lettersOf(p)[oi]}</b></label>
          <input type="text" dir="auto" class="qp-opt-in" data-q="${qi}" data-o="${oi}" value="${esc(o)}" placeholder="${isEn(p) ? 'Option ' + EN[oi] : 'الخيار ' + AR[oi]}" ${dis}/>
          ${q.answer != null && q.answer !== oi ? `<label class="qp-alt-t" title="تُحتسب هذه الإجابة صحيحة أيضًا"><input type="checkbox" class="qp-alt" data-q="${qi}" data-o="${oi}" ${(q.alt || []).includes(oi) ? 'checked' : ''} ${dis}/> تُقبل أيضًا</label>` : ''}
          ${!ro && q.options.length > 2 ? `<button type="button" class="qp-x qp-opt-del" data-q="${qi}" data-o="${oi}" aria-label="حذف الخيار">×</button>` : ''}
        </div>`).join('')}
        <div class="qp-opt-tools">${!ro && q.options.length < maxOptsOf(p) ? `<button type="button" class="text-action-btn qp-opt-add" data-q="${qi}">+ خيار</button>` : ''}
          <label class="qp-chk sm"><input type="checkbox" class="qp-fix" data-q="${qi}" ${q.fixOpts ? 'checked' : ''} ${dis}/> ثبّت ترتيب الخيارات (مثل: جميع ما سبق)</label></div>
      </div>`;
    } else {
      body = `<div class="qp-tf-ed">${(isEn(p) ? ['True ✓', 'False ✗'] : ['صح ✓', 'خطأ ✗']).map((l, oi) => `<label class="qp-tf-opt${q.answer === oi ? ' on' : ''}${q.answer != null && q.answer !== oi && (q.alt || []).includes(oi) ? ' alt' : ''}"><input type="radio" name="qp-ans-${qi}" data-q="${qi}" data-o="${oi}" class="qp-ans" ${q.answer === oi ? 'checked' : ''} ${dis}/> ${l}</label>`).join('')}
        ${q.answer != null ? `<label class="qp-alt-t" title="تُحتسب الإجابتان صحيحتين"><input type="checkbox" class="qp-alt" data-q="${qi}" data-o="${1 - q.answer}" ${(q.alt || []).includes(1 - q.answer) ? 'checked' : ''} ${dis}/> تُقبل الإجابة الأخرى أيضًا</label>` : ''}</div>`;
    }
    const issues = questionIssues(q);
    return `${head}<div class="qp-q${issues.length ? ' bad' : ''}" data-q="${qi}">
      <div class="qp-q-h"><span class="qp-q-n">${pos + 1}</span>
        <label class="qp-mk">الدرجة <input type="number" class="qp-marks" data-q="${qi}" min="0.25" step="0.25" value="${markOf(q)}" ${dis}/></label>
        ${pidSel(q, `class="qp-q-pid" data-q="${qi}"`)}
        ${issues.length ? `<span class="qp-q-warn">${esc(issues.join('، '))}</span>` : ''}
        ${ro ? '' : `<div class="qp-q-act">
          <button type="button" class="qp-ic qp-up" data-q="${qi}" aria-label="لفوق">↑</button>
          <button type="button" class="qp-ic qp-down" data-q="${qi}" aria-label="لتحت">↓</button>
          <button type="button" class="qp-ic qp-dup" data-q="${qi}" aria-label="تكرار">⧉</button>
          <button type="button" class="qp-ic danger qp-del-q" data-q="${qi}" aria-label="حذف السؤال">🗑</button></div>`}
      </div>
      <textarea class="qp-text" dir="auto" data-q="${qi}" rows="2" placeholder="${q.type === 'tf' ? 'نص العبارة' : 'نص السؤال'}" ${dis}>${esc(q.text)}</textarea>
      ${imgEdHtml(q, 'q', qi, ro)}
      ${body}
    </div>`;
  }).join('') + esHtml;
  if (ro) return;
  bindPsg();
  box.querySelectorAll('.qp-q-pid').forEach(sel => sel.addEventListener('change', () => { const q = p.questions[sel.dataset.q]; if (sel.value) q.pid = sel.value; else delete q.pid; markDirty(); renderQuestions(); }));
  box.querySelectorAll('.qp-es-pid').forEach(sel => sel.addEventListener('change', () => { const q = p.settings.essays[sel.dataset.e]; if (sel.value) q.pid = sel.value; else delete q.pid; markDirty(); renderQuestions(); }));
  function bindPsg() {
    if (ro) return;
    const P0 = i => p.settings.passages[i];
    box.querySelectorAll('.qp-psg-title').forEach(t => t.addEventListener('input', () => { P0(t.dataset.p).title = t.value; markDirty(); }));
    box.querySelectorAll('.qp-psg-text').forEach(t => t.addEventListener('input', () => { P0(t.dataset.p).text = t.value; markDirty(); t.closest('.qp-psg').classList.toggle('bad', !t.value.trim()); }));
    box.querySelectorAll('.qp-psg-del').forEach(b => b.onclick = () => {
      const ps = P0(b.dataset.p), n = linked(ps.id);
      if (!confirm(n ? `حذف النص؟ تبقى أسئلته (${n}) في الورقة بلا نص.` : 'حذف هذا النص؟')) return;
      p.questions.forEach(q => { if (q.pid === ps.id) delete q.pid; }); essaysOf(p).forEach(q => { if (q.pid === ps.id) delete q.pid; });
      p.settings.passages.splice(Number(b.dataset.p), 1); markDirty(); renderQuestions();
    });
    box.querySelectorAll('[data-padd]').forEach(b => b.onclick = () => {
      const id = P0(b.dataset.p).id, k = b.dataset.padd;
      if (k === 'es') { p.settings.essays = essaysOf(p).concat([{ text: '', marks: 2, lines: 3, model: '', pid: id }]); markDirty(); renderQuestions(); const c = [...document.querySelectorAll('.qp-q.es')].pop(); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); c.querySelector('textarea').focus(); } return; }
      if (p.questions.length >= capOf(p)) { alert(`الحد الأقصى ${capOf(p)} سؤالًا موضوعيًا في الورقة`); return; }
      const q = k === 'tf' ? newTf() : newMcq(); q.pid = id; p.questions.push(q); markDirty(); renderQuestions();
      const c = document.querySelector(`.qp-q[data-q="${p.questions.length - 1}"]`); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); c.querySelector('textarea').focus(); }
    });
  }
  const recount = () => { const t = totalsOf(p), e = essaysOf(p), m = p.questions.filter(q => q.type === 'mcq').length; $('qp-count').textContent = `${p.questions.length} من ${capOf(p)} سؤال موضوعي · ${m} اختيار متعدد · ${p.questions.length - m} صح وخطأ${e.length ? ` · ${e.length} مقالي` : ''} · مجموع الدرجات ${num(t.all)}${e.length ? ` (موضوعي ${num(t.obj)} + مقالي ${num(t.essay)})` : ''}`; };
  box.querySelectorAll('.qp-marks').forEach(t => t.addEventListener('input', () => { const v = Number(t.value); if (v > 0) { if (v === 1) delete p.questions[t.dataset.q].marks; else p.questions[t.dataset.q].marks = v; markDirty(); recount(); } }));
  const E = i => p.settings.essays[i];
  box.querySelectorAll('.qp-es-text').forEach(t => t.addEventListener('input', () => { E(t.dataset.e).text = t.value; markDirty(); t.closest('.qp-q').classList.toggle('bad', !t.value.trim()); }));
  box.querySelectorAll('.qp-es-model').forEach(t => t.addEventListener('input', () => { E(t.dataset.e).model = t.value; markDirty(); }));
  box.querySelectorAll('.qp-es-marks').forEach(t => t.addEventListener('input', () => { const v = Number(t.value); if (v > 0) { E(t.dataset.e).marks = v; markDirty(); recount(); } }));
  box.querySelectorAll('.qp-es-lines').forEach(t => t.addEventListener('input', () => { const v = Math.round(Number(t.value)); if (v >= 1 && v <= 20) { E(t.dataset.e).lines = v; markDirty(); } }));
  const esMove = (i, d) => { const a = p.settings.essays, j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; markDirty(); renderQuestions(); };
  box.querySelectorAll('.qp-es-up').forEach(b => b.onclick = () => esMove(Number(b.dataset.e), -1));
  box.querySelectorAll('.qp-es-down').forEach(b => b.onclick = () => esMove(Number(b.dataset.e), 1));
  box.querySelectorAll('.qp-es-del').forEach(b => b.onclick = () => { const i = Number(b.dataset.e); if (String(E(i).text || '').trim() && !confirm('حذف هذا السؤال المقالي؟')) return; p.settings.essays.splice(i, 1); markDirty(); renderQuestions(); });

  // صورة السؤال: اختيار ملف أو لصق صورة من الحافظة داخل نص السؤال
  const target = (k, i) => (k === 'e' ? E(i) : k === 'p' ? p.settings.passages[i] : p.questions[i]);
  const setImg = async (k, i, file) => {
    try { target(k, i).img = await fileToImg(file); markDirty(); renderQuestions(); }
    catch (e) { alert('تعذّر قراءة الصورة. جرّب صورة بصيغة PNG أو JPG.'); }
  };
  box.querySelectorAll('.qp-img-file').forEach(inp => inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; inp.value = ''; if (f) setImg(inp.dataset.k, Number(inp.dataset.i), f); }));
  box.querySelectorAll('.qp-img-del').forEach(b => b.onclick = () => { delete target(b.dataset.k, Number(b.dataset.i)).img; markDirty(); renderQuestions(); });
  box.querySelectorAll('.qp-img-size').forEach(sel => sel.addEventListener('change', () => { const im = target(sel.dataset.k, Number(sel.dataset.i)).img; if (im) { im.size = sel.value; markDirty(); } }));
  box.querySelectorAll('.qp-text, .qp-es-text').forEach(t => t.addEventListener('paste', ev => {
    const it = [...((ev.clipboardData && ev.clipboardData.items) || [])].find(x => x.kind === 'file' && /^image\//.test(x.type));
    if (!it) return;
    ev.preventDefault();
    const isE = t.classList.contains('qp-es-text');
    setImg(isE ? 'e' : 'q', Number(isE ? t.dataset.e : t.dataset.q), it.getAsFile());
  }));

  const refreshCard = qi => {
    const card = box.querySelector(`.qp-q[data-q="${qi}"]`);
    if (!card) return;
    const issues = questionIssues(p.questions[qi]);
    card.classList.toggle('bad', !!issues.length);
    let w = card.querySelector('.qp-q-warn');
    if (issues.length) { if (!w) { w = document.createElement('span'); w.className = 'qp-q-warn'; (card.querySelector('.qp-mk') || card.querySelector('.qp-q-n')).after(w); } w.textContent = issues.join('، '); } else if (w) w.remove();
  };
  box.querySelectorAll('.qp-text').forEach(t => t.addEventListener('input', () => { p.questions[t.dataset.q].text = t.value; markDirty(); refreshCard(t.dataset.q); }));
  box.querySelectorAll('.qp-opt-in').forEach(t => t.addEventListener('input', () => { p.questions[t.dataset.q].options[t.dataset.o] = t.value; markDirty(); refreshCard(t.dataset.q); }));
  box.querySelectorAll('.qp-ans').forEach(r => r.addEventListener('change', () => {
    const q = p.questions[r.dataset.q]; q.answer = Number(r.dataset.o);
    if (Array.isArray(q.alt)) { q.alt = q.alt.filter(a => a !== q.answer); if (!q.alt.length) delete q.alt; }
    markDirty();
    renderQuestions(); return;
    box.querySelectorAll(`.qp-q[data-q="${r.dataset.q}"] .qp-opt-ed, .qp-q[data-q="${r.dataset.q}"] .qp-tf-opt`).forEach((el, i) => el.classList.toggle('on', i === q.answer));
    refreshCard(r.dataset.q);
  }));
  // إجابة إضافية مقبولة (تُحتسب صحيحة مع الإجابة الأساسية)
  box.querySelectorAll('.qp-alt').forEach(c => c.addEventListener('change', () => {
    const q = p.questions[c.dataset.q], oi = Number(c.dataset.o);
    const set = new Set(Array.isArray(q.alt) ? q.alt : []);
    if (c.checked) set.add(oi); else set.delete(oi);
    if (set.size) q.alt = [...set].sort((a, b) => a - b); else delete q.alt;
    const host = c.closest('.qp-opt-ed') || c.closest('.qp-q').querySelector(`.qp-tf-opt:nth-of-type(${oi + 1})`);
    if (host) host.classList.toggle('alt', c.checked);
    markDirty(); refreshCard(c.dataset.q);
  }));
  box.querySelectorAll('.qp-fix').forEach(c => c.addEventListener('change', () => { p.questions[c.dataset.q].fixOpts = c.checked; markDirty(); }));
  box.querySelectorAll('.qp-opt-add').forEach(b => b.onclick = () => { p.questions[b.dataset.q].options.push(''); markDirty(); renderQuestions(); });
  box.querySelectorAll('.qp-opt-del').forEach(b => b.onclick = () => {
    const q = p.questions[b.dataset.q], oi = Number(b.dataset.o);
    q.options.splice(oi, 1);
    if (q.answer === oi) q.answer = null; else if (q.answer > oi) q.answer--;
    if (Array.isArray(q.alt)) { q.alt = q.alt.filter(a => a !== oi).map(a => (a > oi ? a - 1 : a)); if (!q.alt.length) delete q.alt; }
    markDirty(); renderQuestions();
  });
  // التحريك داخل نفس القسم (حسب ترتيب العرض)
  const move = (qi, dir) => {
    const ord = displayOrder();
    const pos = ord.indexOf(qi), other = ord[pos + dir];
    if (other == null || p.questions[other].type !== p.questions[qi].type) return;
    [p.questions[qi], p.questions[other]] = [p.questions[other], p.questions[qi]];
    markDirty(); renderQuestions();
  };
  box.querySelectorAll('.qp-up').forEach(b => b.onclick = () => move(Number(b.dataset.q), -1));
  box.querySelectorAll('.qp-down').forEach(b => b.onclick = () => move(Number(b.dataset.q), 1));
  box.querySelectorAll('.qp-dup').forEach(b => b.onclick = () => { const qi = Number(b.dataset.q); p.questions.splice(qi + 1, 0, JSON.parse(JSON.stringify(p.questions[qi]))); markDirty(); renderQuestions(); });
  box.querySelectorAll('.qp-del-q').forEach(b => b.onclick = () => {
    const qi = Number(b.dataset.q); const q = p.questions[qi];
    if ((q.text.trim() || (q.options || []).some(o => o.trim())) && !confirm('حذف هذا السؤال؟')) return;
    p.questions.splice(qi, 1); markDirty(); renderQuestions();
  });
  if (scrollLast) { const cards = box.querySelectorAll('.qp-q'); const last = [...cards].find(c => Number(c.dataset.q) === p.questions.length - 1) || cards[cards.length - 1]; if (last) { last.scrollIntoView({ behavior: 'smooth', block: 'center' }); const t = last.querySelector('.qp-text'); if (t) t.focus(); } }
}

// محرر صورة السؤال
function imgEdHtml(q, k, i, ro) {
  const im = q.img;
  if (!im || !im.src) return ro ? '' : `<label class="qp-img-add"><input type="file" class="qp-img-file" data-k="${k}" data-i="${i}" accept="image/*" hidden/><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg> إضافة صورة أو رسم <small>(أو الصق الصورة داخل نص السؤال)</small></label>`;
  return `<div class="qp-img-ed"><img src="${esc(im.src)}" alt="صورة السؤال"/>
    <div class="qp-img-tools"><label>حجم الصورة في الورقة <select class="qp-img-size" data-k="${k}" data-i="${i}" ${ro ? 'disabled' : ''}>${[['s', 'صغير'], ['m', 'متوسط'], ['l', 'كبير']].map(([v, t]) => `<option value="${v}"${(im.size || 'm') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    ${ro ? '' : `<label class="text-action-btn qp-img-rep"><input type="file" class="qp-img-file" data-k="${k}" data-i="${i}" accept="image/*" hidden/>استبدال</label><button type="button" class="text-action-btn danger qp-img-del" data-k="${k}" data-i="${i}">حذف الصورة</button>`}</div></div>`;
}
// تصغير الصورة قبل حفظها مع الورقة: أطول ضلع 1000 بكسل على خلفية بيضاء
function fileToImg(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type || '')) { reject(new Error('type')); return; }
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(url);
      const k = Math.min(1, 1000 / Math.max(im.naturalWidth, im.naturalHeight));
      const w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(im, 0, 0, w, h);
      let src = c.toDataURL('image/jpeg', 0.85);
      // الرسوم الخطية الصغيرة تبقى PNG إذا كانت أخف
      try { const png = c.toDataURL('image/png'); if (png.length < src.length) src = png; } catch (_) { /* نبقي JPEG */ }
      resolve({ src, w, h, size: 'm' });
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('load')); };
    im.src = url;
  });
}

function questionIssues(q) {
  const out = [];
  if (!q.text.trim()) out.push('بدون نص');
  if (q.type === 'mcq' && q.options.some(o => !o.trim())) out.push('خيار فارغ');
  if (q.type === 'mcq' && cur && q.options.length > maxOptsOf(cur)) out.push(`أقصى ${maxOptsOf(cur)} خيارات`);
  if (q.answer == null) out.push('حدد الإجابة الصحيحة');
  return out;
}

// لصق أسئلة جاهزة من نص
function parsePasted(text) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const out = [];
  let q = null;
  const optRe = /^[([]?\s*([أاإبجدهـabcdABCD])\s*[)\].:\-–]\s*(.+)$/;
  const letterIdx = ch => { const c = ch.toLowerCase(); return ({ 'أ': 0, 'ا': 0, 'إ': 0, 'a': 0, 'ب': 1, 'b': 1, 'ج': 2, 'c': 2, 'د': 3, 'd': 3 })[c]; };
  const markRe = /\s*(\*|✓|✔|\(صح(يح)?\))\s*$/;
  const flush = () => { if (q) out.push(q); q = null; };
  lines.forEach(line => {
    const m = line.match(optRe);
    if (m && q && q.type === 'mcq' && letterIdx(m[1]) != null && q.options.length < 4) {
      let t = m[2];
      const correct = markRe.test(t) || /^\*/.test(t);
      t = t.replace(markRe, '').replace(/^\*\s*/, '').trim();
      if (correct) q.answer = q.options.length;
      q.options.push(t);
      return;
    }
    flush();
    let t = line.replace(/^[\d٠-٩]+\s*[-.)،:]\s*/, '').replace(/^س\s*[\d٠-٩]*\s*[-.:)]\s*/, '').trim();
    const tf = t.match(/\(\s*(صح|صحيح|ص|خطأ|خطا|خاطئ|خ)\s*\)\s*$/);
    if (tf) {
      t = t.replace(tf[0], '').trim();
      q = { type: 'tf', text: t, answer: /^(صح|صحيح|ص)$/.test(tf[1]) ? 0 : 1 };
      flush();
      return;
    }
    q = { type: 'mcq', text: t, options: [], answer: null };
  });
  flush();
  return out.map(x => (x.type === 'mcq' && x.options.length < 2 ? { ...x, options: [...x.options, '', '', ''].slice(0, 3) } : x));
}

/* ---------- الحفظ ---------- */
async function savePaper(silent = false) {
  const wasLd = qView === 'ld';
  if (wasLd) setView('main');
  try { return await savePaperCanon(silent); } finally { if (wasLd && cur) setView('ld'); }
}
async function savePaperCanon(silent) {
  const p = cur;
  if (!p.title.trim()) { setStatus('اكتب عنوان الاختبار', true); $('qp-title').focus(); return false; }
  const sig = structSig(p);
  const printed = Object.keys(p.perms || {}).length;
  if (printed && p.settings.permSig && p.settings.permSig !== sig) {
    if (!confirm(`طُبعت الورقة لـ ${printed} طالب، وتغيّر عدد الأسئلة أو أنواعها أو خياراتها أو إعدادات الخلط.\nلن تُصحَّح الأوراق المطبوعة سابقًا تصحيحًا سليمًا - يجب طباعتها من جديد.\nأكمل الحفظ؟`)) return false;
    p.perms = {};
  }
  // نموذج الصعوبات: لو تغيّر هيكله بعد طباعته تُلغى أوراقه فقط
  const ldp = ldPaperOf(p), ldSig = ldp ? structSig(ldp) : null;
  const ldPrinted = Object.keys(p.perms || {}).filter(k => p.perms[k] && p.perms[k].m === 'ld');
  if (ldPrinted.length && p.settings.ldSig && p.settings.ldSig !== ldSig) {
    if (!confirm(`طُبعت ورقة نموذج صعوبات التعلم لـ ${ldPrinted.length} طالب، وتغيّر هيكل أسئلتها.\nيجب طباعة أوراقهم من جديد. أكمل الحفظ؟`)) return false;
    ldPrinted.forEach(k => { delete p.perms[k]; });
  }
  const mainPrinted = Object.keys(p.perms || {}).some(k => p.perms[k] && p.perms[k].m !== 'ld');
  const anyLd = Object.keys(p.perms || {}).some(k => p.perms[k] && p.perms[k].m === 'ld');
  const row = { title: p.title.trim(), subject: (p.subject || '').trim() || null, grade_level: p.grade_level || null, exam_kind: p.exam_kind || null, questions: p.questions, settings: { ...p.settings, permSig: mainPrinted ? sig : (p.settings.permSig || null), ldSig: anyLd ? ldSig : (p.settings.ldSig || null) }, perms: p.perms, updated_at: new Date().toISOString() };
  const btn = $('qp-save-btn');
  if (btn) btn.disabled = true;
  let res;
  if (p.id) res = await sb.from('exam_papers').update(row).eq('id', p.id).select('id, created_by').maybeSingle();
  else res = await writeWithSchool(extra => sb.from('exam_papers').insert({ ...row, created_by: currentUserId, ...extra }).select('id, created_by').single());
  if (btn) btn.disabled = false;
  if (res.error) { setStatus('تعذر الحفظ: ' + res.error.message, true); return false; }
  if (res.data) { p.id = res.data.id; p.created_by = res.data.created_by || currentUserId; }
  p.settings = row.settings;
  dirty = false;
  if (p.published_at) drawPub();
  if (!silent) setStatus('تم الحفظ ✓');
  return true;
}

/* ---------- نافذة محرر المعادلات ---------- */
const EQ_TPL = [
  ['كسر', '\\frac{#@}{#?}', '<sup>□</sup>⁄<sub>□</sub>'], ['أس', '#@^{#?}', 'x<sup>□</sup>'], ['دليل سفلي', '#@_{#?}', 'x<sub>□</sub>'],
  ['جذر تربيعي', '\\sqrt{#0}', '√□'], ['جذر نوني', '\\sqrt[#?]{#0}', '<sup>n</sup>√□'], ['أقواس', '\\left(#0\\right)', '( )'],
  ['قيمة مطلقة', '\\left|#0\\right|', '|□|'], ['مجموع', '\\sum_{#?}^{#?}#0', '∑'], ['نهاية', '\\lim_{#?}#0', 'lim'],
  ['تكامل', '\\int_{#?}^{#?}#0\\,dx', '∫'], ['نظام معادلات', '\\begin{cases}#?\\\\#?\\end{cases}', '{ ⁝'], ['مصفوفة', '\\begin{pmatrix}#?&#?\\\\#?&#?\\end{pmatrix}', '[⠿]'],
];
const EQ_SYM = [['×', '\\times'], ['÷', '\\div'], ['±', '\\pm'], ['≠', '\\ne'], ['≈', '\\approx'], ['≤', '\\le'], ['≥', '\\ge'], ['π', '\\pi'], ['∞', '\\infty'], ['°', '^{\\circ}'],
  ['∠', '\\angle'], ['△', '\\triangle'], ['⊥', '\\perp'], ['∥', '\\parallel'], ['∈', '\\in'], ['∪', '\\cup'], ['∩', '\\cap'], ['→', '\\rightarrow'], ['θ', '\\theta'], ['α', '\\alpha'], ['β', '\\beta'], ['Δ', '\\Delta']];
async function eqModal(initial, onDone) {
  try { await ensureMath(); } catch (e) { alert('تعذّر تحميل محرر المعادلات. تحقق من الاتصال ثم حاول مرة أخرى.'); return; }
  const ov = document.createElement('div'); ov.className = 'qp-eqm';
  ov.innerHTML = `<div class="qp-eqm-box" role="dialog" aria-modal="true" aria-label="محرر المعادلات">
    <header><b>${initial ? 'تعديل المعادلة' : 'إدراج معادلة'}</b><button type="button" class="qp-eqm-x" data-x aria-label="إغلاق">✕</button></header>
    <div class="qp-eqm-tpl">${EQ_TPL.map(([t, l, ic]) => `<button type="button" data-ins="${esc(l)}" title="${t}"><span class="ic" dir="ltr">${ic}</span><small>${t}</small></button>`).join('')}</div>
    <div class="qp-eqm-sym" dir="ltr">${EQ_SYM.map(([c, l]) => `<button type="button" data-ins="${esc(l)}" title="${esc(c)}">${c}</button>`).join('')}</div>
    <div class="qp-eqm-field" dir="ltr"><math-field id="qp-mf" math-virtual-keyboard-policy="auto"></math-field></div>
    <div class="qp-eqm-kb"><button type="button" class="btn-secondary" data-kb style="width:auto; padding:7px 14px;">⌨ لوحة المفاتيح الرياضية</button></div>
    <p class="qp-eqm-hint">اكتب المعادلة كما في Word: <b dir="ltr">/</b> للكسر، <b dir="ltr">^</b> للأس، <b dir="ltr">_</b> للدليل، والأسهم للتنقل بين الخانات. على الجوال تظهر لوحة المفاتيح الرياضية عند لمس الخانة.</p>
    <footer><button type="button" class="btn-primary" data-ok style="width:auto; padding:9px 22px;">${initial ? 'حفظ التعديل' : 'إدراج'}</button><button type="button" class="text-action-btn" data-x>إلغاء</button>${initial ? '<button type="button" class="text-action-btn danger" data-del>حذف المعادلة</button>' : ''}</footer>
  </div>`;
  document.body.appendChild(ov);
  const mf = ov.querySelector('#qp-mf');
  const vk = window.mathVirtualKeyboard;
  try { mf.smartFence = true; mf.mathVirtualKeyboardPolicy = 'auto'; mf.menuItems = []; } catch (e) { /* اختياري */ }
  mf.value = initial || '';
  setTimeout(() => mf.focus(), 50);
  // لوحة المفاتيح الرياضية فوق النافذة، والنافذة تُرفع بقدر ارتفاعها حتى لا تغطي الخانة
  // وزر «إدراج» يطفو فوق لوحة المفاتيح ليبقى ظاهرًا
  const fit = () => {
    const h = vk && vk.visible && vk.boundingRect ? vk.boundingRect.height : 0;
    const ft = ov.querySelector('footer');
    ov.style.paddingBottom = h ? (h + 76) + 'px' : '';
    ov.classList.toggle('kb', !!h);
    ft.style.bottom = h ? (h + 8) + 'px' : '';
    if (h) mf.scrollIntoView({ block: 'nearest' });
  };
  if (vk) vk.addEventListener('geometrychange', fit);
  const close = () => { try { if (vk) { vk.removeEventListener('geometrychange', fit); vk.hide(); } } catch (e) { /* */ } ov.remove(); document.removeEventListener('keydown', onKey, true); };
  const done = v => { close(); onDone(v); };
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  document.addEventListener('keydown', onKey, true);
  // أزرار القوالب والرموز لا تأخذ التركيز من الخانة (وإلا اختفت لوحة المفاتيح)
  ['mousedown', 'pointerdown'].forEach(ev => ov.addEventListener(ev, e => { if (e.target.closest('[data-ins], [data-kb]')) e.preventDefault(); }));
  ov.addEventListener('click', e => {
    if (e.target === ov || e.target.closest('[data-x]')) { close(); return; }
    const ins = e.target.closest('[data-ins]');
    if (ins) { mf.executeCommand(['insert', ins.dataset.ins, { selectionMode: 'placeholder', format: 'latex' }]); mf.focus(); return; }
    if (e.target.closest('[data-kb]')) { mf.focus(); try { if (vk.visible) vk.hide(); else vk.show({ animate: true }); } catch (er) { /* */ } setTimeout(fit, 250); return; }
    if (e.target.closest('[data-del]')) { done(''); return; }
    if (e.target.closest('[data-ok]')) { const v = String(mf.getValue('latex-expanded') || mf.value || '').trim(); if (!v) { mf.focus(); return; } done(v); }
  });
  mf.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ov.querySelector('[data-ok]').click(); } });
  // زر ↵ في لوحة المفاتيح الرياضية: يُدرج (أما «change» الناتج عن ترك الخانة فلا)
  mf.addEventListener('change', () => { setTimeout(() => { if (document.contains(ov) && (document.activeElement === mf || mf.hasFocus?.())) ov.querySelector('[data-ok]').click(); }, 0); });
}

/* ---------- نشر الأسئلة للإدارة ---------- */
function drawPub() {
  const box = $('qp-pub'); if (!box || !cur) return;
  const p = cur, st = pubState(p), mine = isMine(p);
  const who = !mine && authors[p.created_by] ? `المعلم ${esc(authors[p.created_by])}` : 'المعلم';
  const ico = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>';
  if (!mine) {   // الإدارة تطّلع على ورقة معلم
    box.innerHTML = p.published_at
      ? `<div class="qp-pubbar ${st}"><span class="qpp-ico">${ico}</span><div><b>${st === 'edited' ? 'عدّل المعلم الأسئلة بعد نشرها' : 'الأسئلة جاهزة ومنشورة للإدارة'}</b><span>نشرها ${who} ${esc(fmtWhen(p.published_at))}</span></div></div>`
      : `<div class="qp-pubbar draft"><span class="qpp-ico">${ico}</span><div><b>مسودة</b><span>لم ينشر ${who} هذه الأسئلة للإدارة بعد</span></div></div>`;
    return;
  }
  const txt = { draft: ['أسئلتك جاهزة؟', 'انشرها للإدارة ليطّلع عليها المدير والوكيل، ويصلهم تنبيه بذلك. تبقى قادرًا على تعديلها.'],
    published: ['منشورة للإدارة', `نُشرت ${fmtWhen(p.published_at)}`],
    edited: ['عدّلت الأسئلة بعد نشرها', 'أعد النشر لتصل الإدارة النسخة الأخيرة وتنبيه بها.'] }[st];
  box.innerHTML = `<div class="qp-pubbar ${st}"><span class="qpp-ico">${ico}</span><div><b>${esc(txt[0])}</b><span>${esc(txt[1])}</span></div>
    <div class="qpp-act">${st === 'published' ? '<button type="button" class="text-action-btn" id="qp-unpub">سحب النشر</button>' : `<button type="button" class="btn-primary" id="qp-dopub" style="width:auto; padding:9px 18px;">${st === 'edited' ? 'إعادة النشر للإدارة' : 'نشر الأسئلة للإدارة'}</button>`}${st === 'edited' ? '<button type="button" class="text-action-btn" id="qp-unpub">سحب النشر</button>' : ''}</div></div>`;
  const pub = $('qp-dopub');
  if (pub) pub.onclick = async () => {
    if (!(p.questions || []).length && !essaysOf(p).length) { setStatus('أضف الأسئلة قبل النشر', true); return; }
    if (!confirm(`نشر أسئلة «${p.title || 'بدون عنوان'}» للإدارة؟\nسيصل تنبيه للمدير والوكيل بأن الأسئلة جاهزة.`)) return;
    pub.disabled = true;
    p.settings.pubSig = contentSig(p);   // البصمة تشمل النموذجين بحالتهما الأصلية
    if (!(await savePaper(true))) { pub.disabled = false; return; }
    const { data, error } = await sb.rpc('exam_paper_publish', { p_id: p.id, p_publish: true });
    if (error) { pub.disabled = false; setStatus('تعذّر النشر: ' + error.message, true); return; }
    p.published_at = data; p.published_by = currentUserId;
    setStatus('نُشرت الأسئلة للإدارة ✓'); drawPub();
  };
  const un = $('qp-unpub');
  if (un) un.onclick = async () => {
    if (!confirm('سحب نشر الأسئلة؟ ستعود مسودة، ولن تظهر للإدارة ضمن الأوراق الجاهزة.')) return;
    const { error } = await sb.rpc('exam_paper_publish', { p_id: p.id, p_publish: false });
    if (error) { setStatus('تعذّر السحب: ' + error.message, true); return; }
    p.published_at = null; p.published_by = null; setStatus('سُحب النشر'); drawPub();
  };
}

/* ---------- الطباعة ---------- */
async function loadStudents() {
  if (studentsList) return studentsList;
  const { allStudents } = await import('./students-cache.js?v=' + ASSET_VERSION);
  studentsList = await allStudents();
  return studentsList;
}

async function renderPrint() {
  const box = $('qp-print');
  if (!box) return;
  box.innerHTML = '<span class="as-muted">جارٍ تحميل الطلاب...</span>';
  let list;
  try { list = await loadStudents(); } catch (e) { box.innerHTML = `<span class="as-muted">تعذر تحميل الطلاب: ${esc(e.message)}</span>`; return; }
  if (!$('qp-print')) return;
  const g = scope.grade;
  const secs = [...new Set(list.filter(s => s.grade_level === g).map(s => Number(s.class_section) || 0).filter(Boolean))].sort((a, b) => a - b);
  let chosen = selectedStudents(list);
  const [, , lq0] = canonParts(cur);
  const ldOn = !!(ldInfo(cur) && lq0.length);
  const sup = await loadSupportMap();
  if (!$('qp-print')) return;
  const inScope = chosen;
  const nLdSel = inScope.filter(s => sup.has(s.id)).length;
  if (!nLdSel) scope.who = 'all';
  chosen = applyWho(inScope, sup);
  const ldNote = !nLdSel ? '' : ldOn
    ? `<p class="qp-ldnote on">يشمل التحديد <b>${nLdSel}</b> ${nLdSel === 1 ? 'طالب' : 'طلاب'} صعوبات تعلم، تُطبع لهم ورقة نموذج الصعوبات في مكانهم من ترتيب الأوراق.</p>`
    : `<p class="qp-ldnote">يشمل التحديد <b>${nLdSel}</b> ${nLdSel === 1 ? 'طالب' : 'طلاب'} صعوبات تعلم. أضف «نموذج صعوبات التعلم» من أعلى الأسئلة لتُطبع لهم ورقة خاصة، وإلا تُطبع لهم ورقة النموذج الرئيسي.</p>`;
  box.innerHTML = `
    <label class="as-f">الصف<select id="qp-pr-grade"><option value="">اختر الصف</option>${GRADES.map(x => `<option value="${x}"${g === x ? ' selected' : ''}>${gradeLabels[x]}</option>`).join('')}</select></label>${cur.grade_level && g && g !== cur.grade_level ? `<div class="qp-pr-warn">⚠ الورقة لـ${esc(gradeLabels[cur.grade_level])}، والطلاب المختارون من ${esc(gradeLabels[g])}. <button type="button" class="text-action-btn" id="qp-pr-fix">طلاب ${esc(gradeLabels[cur.grade_level])}</button></div>` : ''}
    ${g && !scope.picked.size ? `<div class="qp-secs">${secs.map(n => `<button type="button" class="sd-chip sm${scope.sections.has(n) ? ' on' : ''}" data-s="${n}">فصل ${n}</button>`).join('')}</div><p class="qp-note">${scope.sections.size ? '' : 'كل الفصول — '}اضغط على فصل لتحديده.</p>` : ''}
    <div class="as-f qp-pick"><span>طالب محدد <small class="as-muted">(اختياري: لإعادة طباعة ورقة طالب بعينه بنفس نموذجه)</small></span>
      ${scope.picked.size ? `<div class="qp-secs">${list.filter(x => scope.picked.has(x.id)).map(x => `<button type="button" class="sd-chip sm on" data-unpick="${x.id}" title="إزالة">${esc(x.full_name)} · ${esc(GSHORT[x.grade_level] || '')}${x.class_section ? ' ' + esc(x.class_section) : ''} ✕</button>`).join('')}<button type="button" class="text-action-btn" id="qp-unpick-all">إلغاء التحديد</button></div>` : ''}
      <input type="search" id="qp-pick-q" placeholder="ابحث باسم الطالب أو رقم هويته" autocomplete="off" style="padding:9px 12px; border-radius:10px; border:1px solid var(--border,#dde2ea); font:inherit;">
      <div id="qp-pick-res" class="qp-pick-res"></div></div>
    <label class="as-f">حجم الطباعة<select id="qp-pr-layout"><option value="A3"${scope.layout === 'A3' ? ' selected' : ''}>تلقائي: A4، وA3 بالعرض إذا لم تكفِ صفحة واحدة</option><option value="A4"${scope.layout === 'A4' ? ' selected' : ''}>A4 بالطول دائمًا (التكملة على ظهر الورقة)</option><option value="A4L1"${scope.layout === 'A4L1' ? ' selected' : ''}>A4 بالعرض لطالب واحد (صفحتاه متجاورتان)</option><option value="A4L2"${scope.layout === 'A4L2' ? ' selected' : ''}>A4 بالعرض (طالبان + علامة قص)</option></select></label>
    ${scope.layout === 'A3' ? '<p class="qp-note">إذا تجاوزت الأسئلة صفحة واحدة تُطبع صفحتا الطالب متجاورتين على ورقة A3 بالعرض، وتُقص من المنتصف فتصبح ورقتين A4 (التظليل في الأولى بمقاسه نفسه).</p>' : ''}
    ${nLdSel ? `<div class="as-f"><span>طلاب الطباعة</span><div class="qp-who">${[['all', `الكل (${inScope.length})`], ['ld', `صعوبات التعلم فقط (${nLdSel})`], ['reg', `بدون صعوبات التعلم (${inScope.length - nLdSel})`]].map(([v, t]) => `<button type="button" class="sd-chip sm${(scope.who || 'all') === v ? ' on' : ''}" data-who="${v}">${t}</button>`).join('')}</div></div>` : ''}
    ${scope.who === 'reg' ? '' : ldNote}
    <div class="qp-pr-sum">${chosen.length ? (scope.layout === 'A4L2' ? `<b>${chosen.length}</b> طالب — <b>${Math.ceil(chosen.length / 2)}</b> ورقة A4 بالعرض` : `<b>${chosen.length}</b> طالب — ورقة لكل طالب`) : 'اختر الصف'}</div>
    <div class="qp-pr-btns">
      <button type="button" class="btn-primary" id="qp-print-st" style="width:auto; padding:10px 16px;" ${chosen.length ? '' : 'disabled'}>🖨️ أوراق الطلاب</button>
      <button type="button" class="btn-secondary" id="qp-pdf-st" style="width:auto; padding:10px 16px;" ${chosen.length ? '' : 'disabled'}>⬇ أوراق الطلاب PDF</button>
      <button type="button" class="btn-secondary" id="qp-print-key" style="width:auto; padding:10px 14px;">نسخة المعلم</button>
      <button type="button" class="btn-secondary" id="qp-pdf-key" style="width:auto; padding:10px 14px;">⬇ نسخة المعلم PDF</button>
      <button type="button" class="btn-secondary" id="qp-word-q" style="width:auto; padding:10px 14px;">⬇ ورقة الأسئلة Word</button>
      <button type="button" class="btn-secondary" id="qp-word-k" style="width:auto; padding:10px 14px;">⬇ نموذج الإجابة Word</button>
      ${ldOn ? '<button type="button" class="btn-secondary" id="qp-print-key-ld" style="width:auto; padding:10px 14px;">نسخة المعلم (الصعوبات)</button>' : ''}
      <button type="button" class="text-action-btn" id="qp-preview">معاينة طالب</button>
    </div>
    <div id="qp-pr-msg" class="qp-status"></div>`;
  $('qp-pr-grade').onchange = e => { scope.grade = e.target.value; scope.sections = new Set(); scope.picked = new Set(); renderPrint(); };
  const fx = $('qp-pr-fix'); if (fx) fx.onclick = () => { scope.grade = cur.grade_level; scope.sections = new Set(); renderPrint(); };
  $('qp-pr-layout').onchange = e => { scope.layout = e.target.value; try { localStorage.setItem('qp-layout', scope.layout); } catch (_) { /* التخزين غير متاح */ } renderPrint(); };
  box.querySelectorAll('.qp-who button').forEach(b => b.onclick = () => { scope.who = b.dataset.who; renderPrint(); });
  box.querySelectorAll('[data-unpick]').forEach(b => b.onclick = () => { scope.picked.delete(b.dataset.unpick); renderPrint(); });
  const ua = $('qp-unpick-all'); if (ua) ua.onclick = () => { scope.picked.clear(); renderPrint(); };
  const pq = $('qp-pick-q'), pr = $('qp-pick-res');
  const norm = t => String(t || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
  pq.oninput = () => {
    const q = norm(pq.value), dq = pq.value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
    if (q.length < 2) { pr.innerHTML = ''; return; }
    const pool = list.filter(x => !scope.picked.has(x.id) && (!cur.grade_level || x.grade_level === cur.grade_level));
    const hits = pool.filter(x => (dq.length >= 3 && String(x.national_id || '').includes(dq)) || q.split(' ').every(w => norm(x.full_name).includes(w))).slice(0, 8);
    pr.innerHTML = hits.length ? hits.map(x => `<button type="button" data-pick="${x.id}"><b>${esc(x.full_name)}</b><small>${esc(GSHORT[x.grade_level] || '')}${x.class_section ? ' · فصل ' + esc(x.class_section) : ''} · ${esc(x.national_id || '')}</small></button>`).join('') : '<span class="as-muted">لا توجد نتائج</span>';
    pr.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { const st = list.find(x => x.id === b.dataset.pick); scope.picked.add(b.dataset.pick); if (st) scope.grade = st.grade_level; renderPrint(); setTimeout(() => { const i = $('qp-pick-q'); if (i) i.focus(); }, 0); });
  };
  box.querySelectorAll('.qp-secs button[data-s]').forEach(b => b.onclick = () => { const n = Number(b.dataset.s); if (scope.sections.has(n)) scope.sections.delete(n); else scope.sections.add(n); renderPrint(); });
  $('qp-print-st').onclick = () => printStudents(false, 'print');
  $('qp-pdf-st').onclick = () => printStudents(false, 'pdf');
  $('qp-preview').onclick = () => printStudents(true);
  $('qp-print-key').onclick = () => printKey(false, 'print');
  $('qp-pdf-key').onclick = () => printKey(false, 'pdf');
  $('qp-word-q').onclick = () => exportWord(false);
  $('qp-word-k').onclick = () => exportWord(true);
  const kl = $('qp-print-key-ld'); if (kl) kl.onclick = () => printKey(true);
}

// من تُطبع لهم الأوراق: الكل، أو طلاب صعوبات التعلم فقط، أو بقية الطلاب فقط
const applyWho = (list, sup) => scope.who === 'ld' ? list.filter(s => sup.has(s.id)) : scope.who === 'reg' ? list.filter(s => !sup.has(s.id)) : list;

function selectedStudents(list) {
  if (scope.picked && scope.picked.size) return list.filter(s => scope.picked.has(s.id));
  if (!scope.grade) return [];
  return list.filter(s => s.grade_level === scope.grade && (!scope.sections.size || scope.sections.has(Number(s.class_section) || 0)))
    .sort((a, b) => (Number(a.class_section) || 0) - (Number(b.class_section) || 0) || String(a.full_name).localeCompare(String(b.full_name), 'ar'));
}

function readyProblems() {
  const p = cur;
  if (!p.questions.length) return 'أضف سؤالًا موضوعيًا واحدًا على الأقل (اختيار من متعدد أو صح وخطأ)';
  if (essaysOf(p).some(q => !String(q.text || '').trim())) return 'يوجد سؤال مقالي بدون نص - أكمله أو احذفه قبل الطباعة';
  if (p.questions.length > capOf(p)) return `أقصى عدد ${capOf(p)} سؤالًا موضوعيًا في الورقة (لديك ${p.questions.length})`;
  const bad = p.questions.map((q, i) => (questionIssues(q).length ? i : -1)).filter(i => i >= 0);
  if (bad.length) { const ord = displayOrder(); return `يوجد ${bad.length} ${bad.length === 1 ? 'سؤال ناقص' : 'أسئلة ناقصة'} (رقم ${bad.map(i => ord.indexOf(i) + 1).sort((a, b) => a - b).slice(0, 6).join('، ')}) - يُرجى إكمالها قبل الطباعة`; }
  return null;
}

function ldProblems(ldp) {
  if (!ldp) return null;
  if (essaysOf(ldp).some(q => !String(q.text || '').trim())) return 'نموذج صعوبات التعلم: يوجد سؤال مقالي بدون نص';
  if (ldp.questions.length > CAP_AUTO) return `نموذج صعوبات التعلم: أقصى عدد ${CAP_AUTO} سؤالًا موضوعيًا`;
  const bad = ldp.questions.filter(q => questionIssues(q).length).length;
  return bad ? `نموذج صعوبات التعلم: يوجد ${bad} ${bad === 1 ? 'سؤال ناقص' : 'أسئلة ناقصة'} - أكملها أو احذفها قبل الطباعة` : null;
}

// كل طباعة جديدة للشبكة المتكيفة تكون بمنطقة التصحيح (تُحفظ مع الورقة عند الطباعة الفعلية)
const useZone = p => { if (p && isAuto(p)) p.settings.zone = true; };
async function printStudents(previewOnly, auto = '') {
  toMain();
  useZone(cur);
  const msg = $('qp-pr-msg');
  const prob = readyProblems() || ldProblems(ldPaperOf(cur));
  if (prob) { msg.textContent = prob; msg.className = 'qp-status warn'; return; }
  const list = applyWho(selectedStudents(studentsList || []), await loadSupportMap());
  if (!list.length) { msg.textContent = scope.who === 'ld' ? 'لا يوجد طلاب صعوبات تعلم في التحديد' : 'اختر الصف'; msg.className = 'qp-status warn'; return; }
  const win = window.open('', '_blank');
  if (!win) { msg.textContent = 'اسمح بالنوافذ المنبثقة للطباعة'; msg.className = 'qp-status warn'; return; }
  win.document.write('<p style="font:16px Tahoma; padding:30px; text-align:center;" dir="rtl">جارٍ تجهيز الأوراق...</p>');
  const p = cur;
  await ensureMathPrint().catch(() => {});
  const ldp = ldPaperOf(p), sup = ldp ? await loadSupportMap() : new Map();
  const isLdSt = st => !!ldp && sup.has(st.id);
  const targets = previewOnly ? list.slice(0, scope.layout === 'A4L2' ? 2 : 1) : list;
  const nLd = targets.filter(isLdSt).length;
  if (!previewOnly) {
    // نحفظ خريطة كل طالب قبل الطباعة (اللي انطبع له قبل يبقى على نفس ورقته)، ولطالب الصعوبات ورقة نموذجه
    const sig = structSig(p);
    if (p.settings.permSig && p.settings.permSig !== sig) Object.keys(p.perms).forEach(k => { if (p.perms[k].m !== 'ld') delete p.perms[k]; });
    if (ldp && p.settings.ldSig && p.settings.ldSig !== structSig(ldp)) Object.keys(p.perms).forEach(k => { if (p.perms[k].m === 'ld') delete p.perms[k]; });
    if (!p.id) { if (!(await savePaper(true))) { win.close(); return; } }
    targets.forEach(st => {
      const id = String(st.national_id).trim(), ld = isLdSt(st), cur0 = p.perms[id];
      if (cur0 && (cur0.m === 'ld') === ld) return;
      p.perms[id] = ld ? { ...makePerm(ldp, id), m: 'ld' } : makePerm(p, id);
    });
    p.settings.permSig = sig;
    if (ldp && nLd) p.settings.ldSig = structSig(ldp);
    if (!(await savePaper(true))) { win.close(); msg.textContent = 'تعذّر حفظ ربط الأوراق بالطلاب - لم تُطبع'; msg.className = 'qp-status warn'; return; }
    msg.textContent = `تم ربط ${targets.length} ورقة بالطلاب وحفظها ✓${nLd ? ` · منها ${nLd} بنموذج صعوبات التعلم` : ''}`; msg.className = 'qp-status ok';
  }
  const bundles = targets.map(st => {
    const id = String(st.national_id).trim(), ld = isLdSt(st);
    const pp = ld ? ldp : p;
    const saved = !previewOnly && p.perms[id];
    const perm = saved && (saved.m === 'ld') === ld ? saved : makePerm({ ...pp, id: p.id || 'preview' }, id);
    return studentBundle(pp, perm, st, {});
  });
  openPrintWindow(win, `${p.title} — أوراق الطلاب`, bundles, previewOnly ? 'معاينة (غير محفوظة)' : `${targets.length} طالب`, scope.layout, FS[fmtOf(p).size], auto);
}

/* ---------- تصدير Word: ورقة الأسئلة أو نموذج الإجابة بالترتيب الأصلي ---------- */
function wordModel(paper, key) {
  const en = isEn(paper), t = tx(paper), f = fmtOf(paper), perm = identityPerm(paper), es = essaysOf(paper);
  const blocks = [];
  let sec = 0, last = null, lastPid = null; const shown = new Map();
  const psg = (q) => {
    const ps = q && q.pid ? psgOf(paper, q.pid) : null;
    if (!ps) { lastPid = null; return; }
    if (ps.id === lastPid) return; lastPid = ps.id;
    if (shown.has(ps.id)) { blocks.push({ k: 'ref', text: (en ? 'Refer to the passage' : 'ارجع إلى النص') + (ps.title ? ` «${String(ps.title).replace(/\\\(|\\\)|\$/g, '')}»` : '') }); return; }
    shown.set(ps.id, shown.size + 1);
    const n = passagesOf(paper).length > 1 ? shown.get(ps.id) : 1;
    blocks.push({ k: 'psg', lead: en ? `Read the following passage${n > 1 ? ` (${n})` : ''}, then answer the questions` : `اقرأ النص الآتي${n > 1 ? ` (${['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس'][n] || n})` : ''}، ثم أجب عن الأسئلة التي تليه`, title: ps.title || '', text: ps.text || '', img: ps.img || null });
  };
  const HEAD_W = { mcq: en ? 'Choose the correct answer' : 'اختر الإجابة الصحيحة فيما يأتي', tf: en ? 'Mark (✓) for true statements and (✗) for false ones' : 'ضع علامة (✓) أمام العبارة الصحيحة وعلامة (✗) أمام العبارة الخاطئة', essay: en ? HEAD_EN.essay : HEAD_TXT.essay };
  const head = (type, total) => { if (f.heads) blocks.push({ k: 'head', text: en ? `Question ${++sec}: ${HEAD_W[type]}` : `السؤال ${ORD[sec++] || ''}: ${HEAD_W[type]}`, marks: f.showMarks ? marksTxt(total, en) : '' }); };
  perm.q.forEach((qi, pos) => {
    const q = paper.questions[qi];
    if (q.type !== last) { head(q.type, paper.questions.filter(x => x.type === q.type).reduce((a, x) => a + markOf(x), 0)); last = q.type; lastPid = null; }
    psg(q);
    const acc = acceptedOf(q);
    const opts = q.type === 'tf' ? t.tf.map((x, s) => ({ text: x, ok: acc.includes(s) })) : (q.options || []).map((x, s) => ({ text: x, ok: acc.includes(s) }));
    blocks.push({ k: 'q', n: pos + 1, text: q.text, img: q.img || null, tf: q.type === 'tf', opts, marks: f.showMarks ? marksTxt(markOf(q), en) : '' });
  });
  if (es.length) {
    head('essay', es.reduce((a, q) => a + markOf(q), 0)); lastPid = null;
    es.forEach((q, i) => { psg(q); blocks.push({ k: 'es', n: perm.q.length + i + 1, text: q.text, img: q.img || null, lines: Math.min(20, Math.max(1, Number(q.lines) || 3)), model: q.model || '', markNum: num(markOf(q)), marks: f.showMarks ? marksTxt(markOf(q), en) : '' }); });
  }
  return {
    lang: en ? 'en' : 'ar', key, size: f.size, hindi: f.digits === 'hindi' && !en, letters: lettersOf(paper), logo: printLogo(), school: printOrgName(),
    title: paper.title || t.exam, subtitle: [paper.subject, gradeTxt(paper, paper.grade_level)].filter(Boolean).join(' · '), grade: gradeTxt(paper, paper.grade_level),
    total: f.total ? num(totalsOf(paper).all) : '', time: f.time || '', instr: '',
    L: { keyCopy: en ? 'Answer key' : 'نموذج الإجابة', score: t.score, outOf: t.outOf, time: t.time, name: t.name, grade: t.grade, cls: t.cls, esScore: t.esScore, end: en ? 'End of questions — Good luck' : 'انتهت الأسئلة، مع تمنياتي لكم بالتوفيق' },
    blocks,
  };
}
async function exportWord(key) {
  toMain();
  const msg = $('qp-pr-msg');
  const prob = readyProblems();
  if (prob) { if (msg) { msg.textContent = prob; msg.className = 'qp-status warn'; } return; }
  if (msg) { msg.textContent = 'جارٍ تجهيز ملف Word...'; msg.className = 'qp-status'; }
  try {
    await downloadWord(wordModel(cur, key), `${cur.title || 'ورقة أسئلة'}${cur.subject ? ' - ' + cur.subject : ''} - ${key ? 'نموذج الإجابة' : 'ورقة الأسئلة'}`);
    if (msg) { msg.textContent = 'نُزّل ملف Word'; msg.className = 'qp-status ok'; }
  } catch (e) { if (msg) { msg.textContent = 'تعذّر إنشاء ملف Word: ' + e.message; msg.className = 'qp-status warn'; } }
}

async function printKey(ld = false, auto = '') {
  toMain();
  useZone(cur);
  const msg = $('qp-pr-msg');
  const pp = ld ? ldPaperOf(cur) : cur;
  const prob = ld ? ldProblems(pp) : readyProblems();
  if (!pp) return;
  if (prob) { msg.textContent = prob; msg.className = 'qp-status warn'; return; }
  const win = window.open('', '_blank');
  if (!win) return;
  await ensureMathPrint().catch(() => {});
  openPrintWindow(win, `${cur.title} — نسخة المعلم${ld ? ' (نموذج صعوبات التعلم)' : ''}`, [studentBundle(pp, identityPerm(pp), null, { key: true })], `نسخة المعلم${ld ? ' لنموذج صعوبات التعلم' : ''} بالترتيب الأصلي والإجابات مظللة`, scope.layout, FS[fmtOf(cur).size], auto);
}

