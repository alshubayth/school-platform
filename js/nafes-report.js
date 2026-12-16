/* =========================================================================
 * التقرير الشامل لاختبار نافس
 * - لوحة النتائج: مؤشرات عامة، المواد، مستويات الأداء، توزيع الدرجات، مقارنة الفصول.
 * - المهارات والأسئلة: إتقان كل مهارة، صعوبة كل سؤال، والإجابة الخاطئة الأكثر اختيارًا.
 * - الطلاب: قائمة كاملة بالفرز والتصفية، وشهادة تحليلية لكل طالب (تُطبع منفردة أو مجتمعة).
 * - المعلمون: تحليل طلاب كل معلم في فصوله (من الجدول المدرسي) مقارنةً بمتوسط المدرسة.
 * الحساب من أوراق الطلاب ومفتاح التقرير نفسه (key_raw) وأجزاء المواد ومهارات الأسئلة في نموذج الإجابة.
 * ========================================================================= */
import { sb, printOrgName, printLogo, ASSET_VERSION, currentSchoolId, readScopedBySchool, gradeLabels, currentProfile, currentUserId } from './core.js';
import { letterFor } from './grading-core.js';
import { loadJSZip } from './lib-loader.js';
import { certFromData, CERT_CSS } from './nafes-cert.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r1 = v => (v == null || !Number.isFinite(v) ? '—' : String(Math.round(v * 10) / 10));
const r2 = v => (v == null || !Number.isFinite(v) ? '—' : String(Math.round(v * 100) / 100));
const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const sd = a => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length) : 0; };
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const normSj = s => String(s || '').trim().replace(/^ال/, '').replace(/[أإآ]/g, 'ا').replace(/ة$/, 'ه').replace(/\s+/g, '');
const plural = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`);
const SUBJ_COLORS = ['#3B5BDB', '#0CA678', '#E8590C', '#AE3EC9', '#1098AD', '#F08C00'];

let D = null;          // بيانات التقرير المحسوبة
let P = { ready: false, tests: [], off: new Set() };   // التطور عبر الاختبارات
let V = { tab: 'overview', sec: 'all', q: '', pass: 'all', sort: 'rank', subj: null, teacher: null };

/* ---------- المستويات ---------- */
function levels(passPct) {
  return [
    { k: 4, t: 'متقدم', min: 90, c: '#2B8A3E', bg: '#EBFBEE' },
    { k: 3, t: 'متمكن', min: passPct, c: '#1971C2', bg: '#E7F5FF' },
    { k: 2, t: 'أساسي', min: 50, c: '#E67700', bg: '#FFF4E6' },
    { k: 1, t: 'دون الأساسي', min: 0, c: '#C92A2A', bg: '#FFF5F5' },
  ];
}
const levelOf = p => (p == null ? null : D.levels.find(l => p >= l.min - 1e-9) || D.levels[D.levels.length - 1]);
const lvTag = p => { const l = levelOf(p); return l ? `<span class="nr-lv" style="--c:${l.c};--b:${l.bg}">${l.t}</span>` : '—'; };

/* ---------- الحساب ---------- */
async function build(rep, key) {
  const rd = rep.raw_data || {};
  const [{ scoreReport }, { allStudents }] = await Promise.all([
    import('./student-profile.js?v=' + ASSET_VERSION),
    import('./students-cache.js?v=' + ASSET_VERSION),
  ]);
  const plat = await allStudents();
  const platMap = new Map(plat.filter(p => p.national_id).map(p => [String(p.national_id).trim(), p]));
  const sr = scoreReport(rep, platMap);
  if (!sr) return null;
  const n = sr.n;
  const PW = j => (Array.isArray(rd.points) && Number.isFinite(+rd.points[j]) ? +rd.points[j] : 1);
  const passPct = Number.isFinite(+key.pass_pct) && +key.pass_pct > 0 ? +key.pass_pct : 75;
  const reversed = rd.reversedOrder !== false;
  const nCh = (rd.choiceCounts && rd.choiceCounts[0]) || key.choices || 4;
  const ansKey = rep.key_raw || [];

  // المواد (أجزاء الاختبار) ومهارات كل مادة
  // حد اجتياز كل مادة (٪): المحفوظ للمادة، وإلا حد الاختبار العام
  const parts = (Array.isArray(key.parts) && key.parts.length ? key.parts : [{ s: key.subject || 'الاختبار', from: 1, to: n }])
    .map((pt, i) => { const qs = []; for (let q = +pt.from - 1; q < Math.min(n, +pt.to); q++) qs.push(q); return { s: pt.s, from: +pt.from, to: +pt.to, qs, w: qs.reduce((a, j) => a + PW(j), 0), color: SUBJ_COLORS[i % SUBJ_COLORS.length], teacherId: pt.teacher_id || null, pass: Number.isFinite(+pt.pass) && +pt.pass > 0 ? +pt.pass : passPct }; })
    .filter(p => p.qs.length);
  // الحد العام (للمستوى الكلي والخطوط المرجعية): متوسط حدود المواد موزونًا بدرجاتها
  const wSum = parts.reduce((a, p) => a + p.w, 0);
  const passAll = wSum ? Math.round(parts.reduce((a, p) => a + p.pass * p.w, 0) / wSum * 100) / 100 : passPct;
  const samePass = parts.every(p => Math.abs(p.pass - parts[0].pass) < 0.01);
  const subjOfQ = new Map(); parts.forEach(p => p.qs.forEach(j => subjOfQ.set(j, p)));
  const skills = new Map();
  (key.skills || []).slice(0, n).forEach((x, j) => {
    if (!x || !x.k) return;
    const p = subjOfQ.get(j); const s = p ? p.s : (x.s || '');
    const id = s + '|' + x.k;
    if (!skills.has(id)) skills.set(id, { id, s, k: x.k, qs: [], w: 0 });
    const g = skills.get(id); g.qs.push(j); g.w += PW(j);
  });
  parts.forEach(p => { p.skills = [...skills.values()].filter(g => g.s === p.s); });

  // أوراق الطلاب الخام (لتحليل البدائل)
  const rawBy = new Map();
  (rd.students || []).forEach(st => {
    const nm = String(st.name || '').trim().replace(/\s+/g, ' ');
    const id = String(st.id || '').trim().replace(/-\d{1,2}$/, '') || (nm ? 'name:' + nm : null);
    if (id && !rawBy.has(id)) rawBy.set(id, st.answers || []);
  });

  const students = sr.recs.map(r => {
    const p = platMap.get(r.id);
    const subj = {};
    parts.forEach(pt => {
      const got = pt.qs.reduce((a, j) => a + (r.correct[j] ? PW(j) : 0), 0);
      subj[pt.s] = { got, w: pt.w, pct: pt.w ? got / pt.w * 100 : null, pass: got >= (pt.pass / 100) * pt.w - 1e-6 };
    });
    const sk = {};
    skills.forEach(g => { const got = g.qs.reduce((a, j) => a + (r.correct[j] ? PW(j) : 0), 0); sk[g.id] = g.w ? got / g.w * 100 : null; });
    const fails = parts.filter(pt => !subj[pt.s].pass).map(pt => pt.s);
    return {
      id: r.id, nid: p ? p.national_id : (String(r.id).startsWith('name:') ? '' : r.id),
      name: p ? p.full_name : r.name, section: String((p && p.class_section) || r.section || ''),
      correct: r.correct, answers: rawBy.get(r.id) || rawBy.get('name:' + String(r.name || '').trim().replace(/\s+/g, ' ')) || [], total: r.total, max: r.max, pct: r.pct, subj, sk, fails, passed: !fails.length,
    };
  });
  // الترتيب على مستوى الصف
  const byScore = [...students].sort((a, b) => b.total - a.total);
  byScore.forEach((s, i) => { s.rank = byScore.findIndex(x => x.total === s.total) + 1; s.pctile = Math.round((byScore.filter(x => x.total < s.total).length / students.length) * 100); });

  // تحليل الأسئلة
  const items = Array.from({ length: n }, (_, j) => {
    const p = subjOfQ.get(j), g = [...skills.values()].find(x => x.qs.includes(j));
    const counts = {}; let blank = 0, right = 0;
    students.forEach(s => {
      const v = s.answers[j];
      if (s.correct[j]) right++;
      if (typeof v !== 'number' || v <= 0) blank++;
      else counts[v] = (counts[v] || 0) + 1;
    });
    const kv = Array.isArray(ansKey[j]) ? ansKey[j] : [ansKey[j]];
    const wrong = Object.entries(counts).filter(([v]) => !kv.includes(+v)).sort((a, b) => b[1] - a[1])[0];
    return {
      j, subj: p ? p.s : '', skill: g ? g.k : '', p: students.length ? right / students.length * 100 : 0,
      keyL: kv.map(v => letterFor(v, nCh, reversed)).filter(Boolean).join('/'),
      wrongL: wrong ? letterFor(+wrong[0], nCh, reversed) : '', wrongP: wrong ? wrong[1] / students.length * 100 : 0,
      blankP: students.length ? blank / students.length * 100 : 0,
      dist: Object.fromEntries(Object.entries(counts).map(([v, c]) => [letterFor(+v, nCh, reversed), c / students.length * 100])),
    };
  });

  // المعلمون: من الجدول المدرسي للصف نفسه، مطابقة بالمادة
  const gradeCode = key.grade_level || Object.keys(gradeLabels).find(k => gradeLabels[k] === rep.grade_level) || null;
  let teachers = [];
  if (gradeCode) {
    const { data: sched } = await readScopedBySchool(sc => { let q = sb.from('class_schedules').select('teacher_id, subject_name, class_section').eq('grade_level', gradeCode); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; });
    const tids = [...new Set((sched || []).map(r => r.teacher_id).filter(Boolean))];
    const { data: profs } = tids.length ? await sb.from('profiles').select('id, full_name').in('id', tids) : { data: [] };
    const nameOf = new Map((profs || []).map(x => [x.id, x.full_name]));
    const tm = new Map();
    (sched || []).forEach(r => {
      const pt = parts.find(p => normSj(p.s) === normSj(r.subject_name)); if (!pt || !r.teacher_id) return;
      const k = r.teacher_id + '|' + pt.s;
      if (!tm.has(k)) tm.set(k, { id: r.teacher_id, name: nameOf.get(r.teacher_id) || '—', subj: pt.s, secs: new Set() });
      tm.get(k).secs.add(String(r.class_section));
    });
    teachers = [...tm.values()].map(t => ({ ...t, secs: [...t.secs].sort((a, b) => +a - +b) }))
      .sort((a, b) => parts.findIndex(p => p.s === a.subj) - parts.findIndex(p => p.s === b.subj) || a.name.localeCompare(b.name, 'ar'));
  }
  const sections = [...new Set(students.map(s => s.section).filter(Boolean))].sort((a, b) => +a - +b);
  return { rep, key, passPct: passAll, samePass, parts, skills: [...skills.values()], students, items, teachers, sections, levels: levels(passAll), n, gradeTxt: rep.grade_level || gradeLabels[gradeCode] || '' };
}

/* ---------- مؤشرات مجموعة طلاب ---------- */
function groupStats(studs, subj = null) {
  const vals = subj ? studs.map(s => s.subj[subj].pct) : studs.map(s => s.pct);
  const pass = subj ? studs.filter(s => s.subj[subj].pass).length : studs.filter(s => s.passed).length;
  const lv = D.levels.map(l => ({ ...l, n: vals.filter(v => levelOf(v) === l).length }));
  return { n: studs.length, mean: mean(vals), sd: sd(vals), med: median(vals), pass, passP: studs.length ? pass / studs.length * 100 : 0, lv, hi: vals.length ? Math.max(...vals) : null, lo: vals.length ? Math.min(...vals) : null };
}
const skillMean = (g, studs) => mean(studs.map(s => s.sk[g.id]).filter(v => v != null));

/* ---------- الرسوم (SVG) ---------- */
function ring(p, color, size = 112, label = '') {
  const r = size / 2 - 9, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, p || 0));
  return `<svg class="nr-ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${r1(p)}%">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#EDF1F7" stroke-width="10"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${c * v / 100} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="${label ? '47%' : '53%'}" text-anchor="middle" dominant-baseline="middle" font-size="${size / 4.6}" font-weight="900" fill="#0F2447">${r1(p)}%</text>
    ${label ? `<text x="50%" y="66%" text-anchor="middle" font-size="${size / 10}" fill="#6B7684" font-weight="700">${esc(label)}</text>` : ''}</svg>`;
}
function levelBar(lv, total) {
  return `<div class="nr-lvbar">${lv.map(l => l.n ? `<i style="flex:${l.n};background:${l.c}" title="${esc(l.t)}: ${l.n}"><b>${l.n}</b></i>` : '').join('')}</div>
    <div class="nr-lvleg">${lv.map(l => `<span><i style="background:${l.c}"></i>${esc(l.t)} <b>${l.n}</b> <small>(${total ? r1(l.n / total * 100) : 0}%)</small></span>`).join('')}</div>`;
}
// مدرج تكراري للنسب: ١٠ فئات
function histogram(vals, color = '#3B5BDB', passPct = null) {
  const bins = Array(10).fill(0); vals.forEach(v => bins[Math.min(9, Math.floor((v || 0) / 10))]++);
  const mx = Math.max(1, ...bins), W = 560, H = 200, bw = W / 10;
  const px = passPct != null ? (passPct / 100) * W : null;
  return `<svg class="nr-svg" viewBox="0 0 ${W} ${H + 26}" role="img" aria-label="توزيع الدرجات">
    ${bins.map((b, i) => { const h = (b / mx) * (H - 44); return `<g><rect x="${W - (i + 1) * bw + 4}" y="${H - h}" width="${bw - 8}" height="${h}" rx="5" fill="${color}" opacity="${0.45 + 0.55 * (i / 9)}"/>${b ? `<text x="${W - (i + 0.5) * bw}" y="${H - h - 6}" text-anchor="middle" font-size="12" font-weight="800" fill="#0F2447">${b}</text>` : ''}<text x="${W - (i + 0.5) * bw}" y="${H + 17}" text-anchor="middle" font-size="10.5" fill="#6B7684">${i * 10}–${i === 9 ? 100 : i * 10 + 9}</text></g>`; }).join('')}
    ${px != null ? `<line x1="${W - px}" x2="${W - px}" y1="4" y2="${H}" stroke="#C92A2A" stroke-width="2" stroke-dasharray="5 4"/><text x="${W - px - 6}" y="13" font-size="11" fill="#C92A2A" font-weight="800" text-anchor="start" direction="rtl">حد الاجتياز ${passPct}٪</text>` : ''}
    <line x1="0" x2="${W}" y1="${H}" y2="${H}" stroke="#D5DCE6"/></svg>`;
}
// أعمدة متجاورة: مجموعات (الفصول) × سلاسل (المواد)
function groupedBars(groups, series, valOf, opts = {}) {
  const W = Math.max(620, groups.length * 135), H = 210, gw = W / Math.max(1, groups.length), pad = 10, bw = Math.min(26, (gw - pad * 2) / Math.max(1, series.length));
  const ref = opts.ref;
  return `<svg class="nr-svg" viewBox="0 0 ${W} ${H + 30}" role="img" aria-label="${esc(opts.label || '')}">
    ${[0, 25, 50, 75, 100].map(t => `<line x1="0" x2="${W}" y1="${H - t / 100 * (H - 16)}" y2="${H - t / 100 * (H - 16)}" stroke="#EEF2F7"/><text x="${W - 2}" y="${H - t / 100 * (H - 16) - 3}" font-size="9" fill="#98A2B3" text-anchor="end">${t}</text>`).join('')}
    ${ref != null ? `<line x1="0" x2="${W}" y1="${H - ref / 100 * (H - 16)}" y2="${H - ref / 100 * (H - 16)}" stroke="#C92A2A" stroke-dasharray="5 4" stroke-width="1.5"/>` : ''}
    ${groups.map((g, gi) => { const x0 = W - (gi + 1) * gw + (gw - bw * series.length) / 2; return series.map((s, si) => { const v = valOf(g, s) || 0, h = v / 100 * (H - 16); return `<rect x="${x0 + (series.length - 1 - si) * bw + 1}" y="${H - h}" width="${bw - 2}" height="${h}" rx="4" fill="${s.color}"><title>${esc(g.label)} · ${esc(s.s)}: ${r1(v)}%</title></rect>${bw > 17 ? `<text x="${x0 + (series.length - 1 - si) * bw + bw / 2}" y="${H - h - 4}" font-size="9" text-anchor="middle" fill="#344054" font-weight="700">${Math.round(v)}</text>` : ''}`; }).join('') + `<text x="${W - (gi + 0.5) * gw}" y="${H + 18}" text-anchor="middle" font-size="11.5" font-weight="800" fill="#0F2447">${esc(g.label)}</text>`; }).join('')}
  </svg>`;
}
function hbars(rows, opts = {}) {
  return `<div class="nr-hb">${rows.map(r => `<div class="nr-hb-r"><span class="nr-hb-l">${r.label}</span><div class="nr-hb-t"><i style="width:${Math.max(0, Math.min(100, r.v || 0))}%;background:${r.color || levelOf(r.v)?.c || '#3B5BDB'}"></i>${r.ref != null ? `<em style="right:${Math.max(0, Math.min(100, r.ref))}%" title="${esc(opts.refLabel || 'المرجع')}: ${r1(r.ref)}%"></em>` : ''}</div><b>${r1(r.v)}%</b>${r.extra ? `<small>${r.extra}</small>` : ''}</div>`).join('')}</div>`;
}

/* ---------- الواجهة ---------- */
export async function openNafesReport(rep, key, startTab = 'brief') {
  let ov = document.getElementById('nr-ov');
  if (!ov) { ov = document.createElement('div'); ov.id = 'nr-ov'; ov.className = 'nr-ov'; document.body.appendChild(ov); }
  injectCss();
  ov.innerHTML = '<div class="nr-load"><div class="tx-loading"><span></span><span></span><span></span></div><p>جارٍ تحليل نتائج نافس...</p></div>';
  ov.classList.remove('hidden'); document.body.classList.add('nr-lock');
  try { D = await build(rep, key); } catch (e) { console.error(e); D = null; }
  if (!D) { ov.innerHTML = `<div class="nr-load"><p>تعذر إعداد التقرير، فلا توجد أوراق طلاب صالحة.</p><button type="button" class="nr-btn" data-close>إغلاق</button></div>`; ov.querySelector('[data-close]').onclick = close; return; }
  V = { tab: ['brief', 'overview', 'skills', 'students', 'teachers', 'progress'].includes(startTab) ? startTab : 'brief', sec: 'all', q: '', pass: 'all', sort: 'rank', subj: D.parts[0].s, teacher: null };
  P = { ready: false, err: null, tests: [], off: new Set(), subj: 'all', cmp: 'prev', view: 'school', filter: 'all', st: null, q: '' };
  draw();
}
// نص حد الاجتياز: موحّد أو لكل مادة
function passTxt(long) {
  if (D.samePass) return `${long ? '' : 'الاجتياز '}${r1(D.parts[0] ? D.parts[0].pass : D.passPct)}% في كل مادة`;
  return (long ? '' : 'الاجتياز: ') + D.parts.map(p => `${p.s} ${r1(p.pass)}%`).join(' · ');
}
const passOf = sj => { const p = D.parts.find(x => x.s === sj); return p ? p.pass : D.passPct; };
const canEditPass = () => { const r = currentProfile && currentProfile.role; return ['owner', 'admin', 'deputy'].includes(r) || (D.key && D.key.created_by && D.key.created_by === currentUserId); };

// تعديل حد الاجتياز لكل مادة: يُحفظ في نموذج الإجابة، فيُطبَّق على كل تقارير هذا النموذج
function openPassEditor() {
  const old = document.querySelector('.nr-modal'); if (old) old.remove();
  const m = document.createElement('div'); m.className = 'nr-modal';
  const rows = D.parts.map((p, i) => `<label class="nr-pe-row"><b style="color:${p.color}">${esc(p.s)}</b>
      <span class="nr-pe-in"><input type="number" data-i="${i}" min="0" max="${p.w}" step="0.5" value="${r2(p.pass / 100 * p.w)}" inputmode="decimal"><small>من ${p.w} درجة</small></span>
      <em data-o="${i}">${r1(p.pass)}%</em></label>`).join('');
  m.innerHTML = `<div class="nr-mbox nr-pe" role="dialog" aria-modal="true" aria-label="تعديل حد الاجتياز">
    <header><h3>حد الاجتياز لكل مادة</h3><button type="button" class="nr-x" data-x aria-label="إغلاق">✕</button></header>
    <p class="nr-pe-p">اكتب أقل درجة يجتاز بها الطالب المادة. يُطبَّق الحد على هذا الاختبار وكل اختبار يستخدم نموذج الإجابة نفسه.</p>
    <div class="nr-pe-rows">${rows}</div>
    <div class="nr-pe-all"><span>توحيد النسبة لكل المواد</span><input type="number" id="nr-pe-pct" min="1" max="100" step="1" placeholder="مثال: 75" inputmode="decimal"><small>%</small><button type="button" class="nr-btn ghost" id="nr-pe-apply">تطبيق</button></div>
    <p class="nr-pe-err" id="nr-pe-err"></p>
    <footer><button type="button" class="nr-btn ghost" data-x>إلغاء</button><button type="button" class="nr-btn" id="nr-pe-save">حفظ وإعادة الحساب</button></footer></div>`;
  document.getElementById('nr-ov').appendChild(m);
  const ins = [...m.querySelectorAll('input[data-i]')];
  const sync = inp => { const p = D.parts[+inp.dataset.i], v = parseFloat(inp.value); m.querySelector(`[data-o="${inp.dataset.i}"]`).textContent = Number.isFinite(v) && p.w ? r1(v / p.w * 100) + '%' : '—'; };
  ins.forEach(inp => inp.addEventListener('input', () => sync(inp)));
  m.querySelector('#nr-pe-apply').onclick = () => { const pc = parseFloat(m.querySelector('#nr-pe-pct').value); if (!(pc > 0 && pc <= 100)) return; ins.forEach(inp => { const p = D.parts[+inp.dataset.i]; inp.value = r2(pc / 100 * p.w); sync(inp); }); };
  m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => m.remove());
  m.addEventListener('click', e => { if (e.target === m) m.remove(); });
  m.querySelector('#nr-pe-save').onclick = async () => {
    const err = m.querySelector('#nr-pe-err'); err.textContent = '';
    const vals = ins.map(inp => ({ i: +inp.dataset.i, v: parseFloat(inp.value) }));
    const bad = vals.find(x => !(x.v > 0 && x.v <= D.parts[x.i].w));
    if (bad) { err.textContent = `درجة الاجتياز في ${D.parts[bad.i].s} يجب أن تكون بين 0.5 و${D.parts[bad.i].w}`; return; }
    const pcts = vals.map(x => Math.round(x.v / D.parts[x.i].w * 10000) / 100);
    const base = Array.isArray(D.key.parts) && D.key.parts.length ? D.key.parts : D.parts.map(p => ({ s: p.s, from: p.from, to: p.to }));
    const parts = base.map(pt => { const k = D.parts.findIndex(p => p.s === pt.s); return k >= 0 ? { ...pt, pass: pcts[k] } : pt; });
    const btn = m.querySelector('#nr-pe-save'); btn.disabled = true; btn.textContent = 'جارٍ الحفظ...';
    const { data, error } = await sb.from('answer_keys').update({ parts, updated_at: new Date().toISOString() }).eq('id', D.key.id).select('id');
    if (error || !data || !data.length) { btn.disabled = false; btn.textContent = 'حفظ وإعادة الحساب'; err.textContent = error ? 'تعذّر الحفظ: ' + error.message : 'لا تملك صلاحية تعديل نموذج هذا الاختبار'; return; }
    const key = { ...D.key, parts };
    const nd = await build(D.rep, key);
    if (nd) { D = nd; P.ready = false; P.tests = []; }
    m.remove(); draw();
    const ov = document.getElementById('nr-ov'); const t = document.createElement('div'); t.className = 'nr-toast'; t.textContent = 'حُفظ حد الاجتياز وأُعيد حساب النتائج ✓ (النتائج المنشورة لأولياء الأمور تتحدّث من «تحديث الدرجات»)'; ov.appendChild(t); setTimeout(() => t.remove(), 6000);
  };
}

function close() { const ov = document.getElementById('nr-ov'); if (ov) ov.classList.add('hidden'); document.body.classList.remove('nr-lock'); document.removeEventListener('keydown', onKey); }
function onKey(e) { if (e.key === 'Escape') { const m = document.querySelector('.nr-modal'); if (m) m.remove(); else close(); } }
const studsOf = () => D.students.filter(s => V.sec === 'all' || s.section === V.sec);

function draw() {
  const ov = document.getElementById('nr-ov');
  const TABS = [['brief', 'الملخص'], ['overview', 'لوحة النتائج'], ['skills', 'المهارات والأسئلة'], ['students', 'الطلاب'], ['teachers', 'المعلمون'], ['progress', 'التطور عبر الاختبارات']];
  if (V.tab === 'progress' && !P.ready) { loadProgress().then(draw); }
  const body = V.tab === 'brief' ? viewBrief() : V.tab === 'progress' ? viewProgress() : V.tab === 'skills' ? viewSkills() : V.tab === 'students' ? viewStudents() : V.tab === 'teachers' ? viewTeachers() : viewOverview();
  ov.innerHTML = `<div class="nr">
    <header class="nr-top">
      <div class="nr-ttl"><span class="nr-badge">نافس</span><div><h2>التقرير الشامل لاختبار نافس</h2><p>${esc(printOrgName())} · ${esc(D.gradeTxt)} · ${D.students.length} طالبًا · ${passTxt()}</p></div></div>
      <div class="nr-acts">${canEditPass() ? '<button type="button" class="nr-btn ghost" id="nr-pass">حد الاجتياز</button>' : ''}${V.tab === 'brief' ? '' : '<button type="button" class="nr-btn ghost" id="nr-print">طباعة هذا القسم</button><button type="button" class="nr-btn pdf" id="nr-pdf">تنزيل PDF</button>'}<button type="button" class="nr-x" data-close aria-label="إغلاق">✕</button></div>
      <nav class="nr-tabs">${TABS.map(([k, t]) => `<button type="button" data-tab="${k}" class="${V.tab === k ? 'on' : ''}">${t}</button>`).join('')}</nav>
    </header>
    ${V.tab !== 'teachers' && !(V.tab === 'progress' && P.view !== 'students') ? `<div class="nr-secs"><span>الفصل</span>${['all', ...D.sections].map(x => `<button type="button" data-sec="${esc(x)}" class="${V.sec === x ? 'on' : ''}">${x === 'all' ? 'كل الفصول' : 'فصل ' + esc(x)}</button>`).join('')}</div>` : ''}
    <main class="nr-main" id="nr-main">${body}</main></div>`;
  ov.querySelector('[data-close]').onclick = close;
  const pe = ov.querySelector('#nr-pass'); if (pe) pe.onclick = openPassEditor;
  document.removeEventListener('keydown', onKey); document.addEventListener('keydown', onKey);
  ov.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { V.tab = b.dataset.tab; draw(); ov.querySelector('.nr-main').scrollTop = 0; });
  ov.querySelectorAll('[data-sec]').forEach(b => b.onclick = () => { V.sec = b.dataset.sec; draw(); });
  ov.querySelectorAll('[data-subj]').forEach(b => b.onclick = () => { V.subj = b.dataset.subj; draw(); });
  ov.querySelectorAll('[data-pass]').forEach(b => b.onclick = () => { V.pass = b.dataset.pass; draw(); });
  const so = ov.querySelector('#nr-sort'); if (so) so.onchange = () => { V.sort = so.value; draw(); };
  bindProgress(ov);
  const xp = ov.querySelector('#xs-print'); if (xp) xp.onclick = () => import('./exam-summary.js?v=' + ASSET_VERSION).then(m => m.printSheet(ov.querySelector('.xs-sheet')));
  const q = ov.querySelector('#nr-q'); if (q) q.oninput = () => { V.q = q.value; const pos = q.selectionStart; draw(); const n = ov.querySelector('#nr-q'); n.focus(); n.setSelectionRange(pos, pos); };
  ov.querySelectorAll('[data-st]').forEach(b => b.onclick = () => openCert(b.dataset.st));
  ov.querySelectorAll('[data-tch]').forEach(b => b.onclick = () => { V.teacher = V.teacher === b.dataset.tch ? null : b.dataset.tch; draw(); const el = ov.querySelector('.nr-tdetail'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  const both = (id, fn) => { const a = ov.querySelector('#nr-print' + id), b = ov.querySelector('#nr-pdf' + id); if (a) a.onclick = () => fn('print'); if (b) b.onclick = () => fn('pdf'); };
  both('-certs', m => printDoc(m === 'pdf' ? 'شهادات نافس' + (V.sec !== 'all' ? ' - فصل ' + V.sec : '') : 'شهادات نافس', filteredStudents().map(certHtml).join(''), true, m));
  both('-teacher', m => { const t = D.teachers.find(x => x.id + '|' + x.subj === V.teacher); if (t) printDoc('تقرير المعلم - ' + t.name, teacherDetail(t, true), false, m); });
  { const z = ov.querySelector('#nr-zip-teachers'); if (z) z.onclick = () => saveTeachersZip(); }
  both('-teachers', m => printDoc('تقارير المعلمين', D.teachers.map(t => `<div class="nr-page">${teacherDetail(t, true)}</div>`).join(''), true, m));
  both('', m => printDoc((m === 'pdf' ? 'تقرير نافس - ' : '') + TABS.find(t => t[0] === V.tab)[1], ov.querySelector('#nr-main').innerHTML, false, m));
}

/* ---------- الملخص: صفحة واحدة ---------- */
function viewBrief() {
  const studs = studsOf(); if (!studs.length) return '<div class="nr-empty">لا يوجد طلاب</div>';
  const Pc = x => `${Math.round(x || 0)}%\u200E`;
  const cnt = n => (n === 1 ? 'طالب واحد' : n === 2 ? 'طالبان' : n >= 3 && n <= 10 ? `${n} طلاب` : `${n} طالبًا`);
  const all = groupStats(studs), n = all.n;
  const subj = D.parts.map(p => ({ p, g: groupStats(studs, p.s) })).sort((a, b) => b.g.mean - a.g.mean);
  const one = studs.filter(s => !s.passed && s.fails.length === 1).length;
  const secs = V.sec === 'all' ? D.sections.map(x => { const ss = studs.filter(s => s.section === x); return { x, g: groupStats(ss) }; }).filter(r => r.g.n).sort((a, b) => b.g.passP - a.g.passP || b.g.mean - a.g.mean) : [];
  const sk = D.skills.map(g => ({ g, m: skillMean(g, studs) })).filter(x => x.m != null).sort((a, b) => a.m - b.m).slice(0, 5);
  const best = subj[0], worst = subj[subj.length - 1];
  const verdict = `اجتاز جميع المواد ${cnt(all.pass)} من ${n} بنسبة ${Pc(all.passP)}، ومتوسط الأداء ${Pc(all.mean)}.`;
  const note = subj.length > 1 ? `أعلى المواد ${esc(best.p.s)} بمتوسط ${Pc(best.g.mean)}، وأدناها ${esc(worst.p.s)} بمتوسط ${Pc(worst.g.mean)}.` : '';
  const todo = [];
  if (one) todo.push(`البدء بـ ${cnt(one)} تعثروا في مادة واحدة فقط، فهم الأقرب إلى الاجتياز.`);
  if (sk.length) todo.push(`تركيز المراجعة على أضعف المهارات: ${sk.slice(0, 3).map(x => `${esc(x.g.k)} (${esc(x.g.s)})`).join('، ')}.`);
  if (subj.length > 1 && worst.g.passP < 60) todo.push(`زيادة التدريب في ${esc(worst.p.s)}، فنسبة الاجتياز فيها ${Pc(worst.g.passP)}.`);
  if (secs.length > 1 && secs[0].g.passP - secs[secs.length - 1].g.passP >= 10) todo.push(`دعم فصل ${esc(secs[secs.length - 1].x)}، فنسبة الاجتياز فيه ${Pc(secs[secs.length - 1].g.passP)} مقابل ${Pc(secs[0].g.passP)} في فصل ${esc(secs[0].x)}.`);
  if (!todo.length) todo.push('النتائج مطمئنة، ولا يظهر ما يستدعي إجراءً علاجيًا عامًّا.');
  const date = (() => { try { return new Date(D.rep.created_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } })();
  const bar = (v, low) => `<td class="bar"><span><i class="${low ? 'low' : ''}" style="width:${Math.max(3, Math.min(100, v || 0))}%"></i></span></td>`;
  const meta = [['الصف', D.gradeTxt], ['النطاق', V.sec === 'all' ? 'كل الفصول' : 'فصل ' + V.sec], ['عدد الأسئلة', D.n], ['حد الاجتياز', passTxt(true)], ['التاريخ', date]].filter(([, v]) => v);
  return `<div class="xs-bar"><button type="button" class="xs-print" id="xs-print">طباعة الملخص</button></div>
  <article class="xs-sheet">
    <header class="xs-head"><p class="xs-org">${esc(printOrgName())}</p><h2>ملخص نتائج اختبار نافس</h2>
      <dl class="xs-meta">${meta.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></header>
    <p class="xs-verdict">${verdict}${note ? `<span>${note}</span>` : ''}</p>
    <div class="xs-nums">
      <div><b>${Math.round(all.passP)}<i>%</i></b><span>نسبة الاجتياز الكلي</span><small>${all.pass} من ${n}</small></div>
      <div><b>${Math.round(all.mean)}<i>%</i></b><span>متوسط الأداء</span><small>الوسيط ${Pc(all.med)}</small></div>
      <div><b>${n - all.pass}</b><span>لم يجتازوا</span><small>${Pc(100 - all.passP)} من الطلاب</small></div>
      <div><b>${one}</b><span>تعثروا في مادة واحدة</span><small>الأقرب إلى الاجتياز</small></div>
    </div>
    <div class="xs-two">
      <section class="xs-sec"><h3>المواد</h3>
        <table class="xs-t"><thead><tr><th>المادة</th><th class="n">اجتازوا</th><th colspan="2">المتوسط</th></tr></thead>
        <tbody>${subj.map(x => `<tr><td>${esc(x.p.s)}</td><td class="n">${Pc(x.g.passP)}</td><td class="n">${Pc(x.g.mean)}</td>${bar(x.g.mean, x.g.mean < x.p.pass)}</tr>`).join('')}</tbody></table></section>
      ${secs.length > 1 ? `<section class="xs-sec"><h3>الفصول</h3>
        <table class="xs-t"><thead><tr><th>الفصل</th><th class="c">الطلاب</th><th class="n">المتوسط</th><th colspan="2">اجتازوا</th></tr></thead>
        <tbody>${secs.map(r => `<tr><td>${esc(r.x)}</td><td class="c">${r.g.n}</td><td class="n">${Pc(r.g.mean)}</td><td class="n">${Pc(r.g.passP)}</td>${bar(r.g.passP, r.g.passP < 50)}</tr>`).join('')}</tbody></table></section>` : ''}
    </div>
    <div class="xs-two">
      ${sk.length ? `<section class="xs-sec"><h3>أضعف المهارات</h3>
        <table class="xs-t"><thead><tr><th>المهارة</th><th colspan="2">نسبة الإتقان</th></tr></thead>
        <tbody>${sk.map(x => `<tr><td>${esc(x.g.k)}<small>${esc(x.g.s)}</small></td><td class="n">${Pc(x.m)}</td>${bar(x.m, x.m < passOf(x.g.s))}</tr>`).join('')}</tbody></table></section>` : ''}
      <section class="xs-sec"><h3>الأعلى درجة</h3>
        <table class="xs-t"><thead><tr><th>الطالب</th><th class="c">الفصل</th><th class="n">النسبة</th></tr></thead>
        <tbody>${[...studs].sort((a, b) => b.pct - a.pct).slice(0, 5).map(s => `<tr><td>${esc(s.name)}</td><td class="c">${esc(s.section)}</td><td class="n">${Pc(s.pct)}</td></tr>`).join('')}</tbody></table></section>
    </div>
    <section class="xs-sec xs-todo"><h3>ما يُقترح عمله</h3><ol>${todo.map(t => `<li>${t}</li>`).join('')}</ol></section>
  </article>`;
}

/* ---------- لوحة النتائج ---------- */
function insights(studs) {
  const out = [];
  const st = D.parts.map(p => ({ p, g: groupStats(studs, p.s) }));
  const best = [...st].sort((a, b) => b.g.mean - a.g.mean)[0], worst = [...st].sort((a, b) => a.g.mean - b.g.mean)[0];
  if (st.length > 1) out.push(`أعلى المواد أداءً <b>${esc(best.p.s)}</b> بمتوسط ${r1(best.g.mean)}%، وأدناها <b>${esc(worst.p.s)}</b> بمتوسط ${r1(worst.g.mean)}%.`);
  const sk = D.skills.map(g => ({ g, m: skillMean(g, studs) })).filter(x => x.m != null).sort((a, b) => a.m - b.m);
  if (sk.length) out.push(`أضعف المهارات <b>${esc(sk[0].g.s)} · ${esc(sk[0].g.k)}</b> (${r1(sk[0].m)}%)، وأقواها <b>${esc(sk[sk.length - 1].g.s)} · ${esc(sk[sk.length - 1].g.k)}</b> (${r1(sk[sk.length - 1].m)}%).`);
  const near = studs.filter(s => !s.passed && s.fails.length === 1 && D.parts.some(p => s.fails[0] === p.s && s.subj[p.s].got >= (p.pass / 100) * p.w - 2)).length;
  if (near) out.push(`<b>${near}</b> ${near === 1 ? 'طالب' : 'طالبًا'} على بُعد سؤال أو سؤالين من الاجتياز في مادة واحدة، وهم أولوية للدعم السريع.`);
  const hard = [...D.items].sort((a, b) => a.p - b.p).slice(0, 3);
  if (hard.length) out.push(`أصعب الأسئلة: ${hard.map(i => `<b>س${i.j + 1}</b> (${esc(i.subj)}، ${r1(i.p)}% أجابوا صحيحًا)`).join('، ')}.`);
  const trap = D.items.filter(i => i.wrongP > i.p && i.wrongP >= 35);
  if (trap.length) out.push(`<b>${trap.length}</b> من الأسئلة اختار أغلب الطلاب فيها إجابة خاطئة واحدة بعينها (مثل ${trap.slice(0, 3).map(i => `س${i.j + 1}: «${esc(i.wrongL)}» ${r1(i.wrongP)}%`).join('، ')})، فيُنصح بمراجعة المفهوم، والتأكد من مفتاح الإجابة.`);
  if (V.sec === 'all' && D.sections.length > 1) {
    const ss = D.sections.map(x => ({ x, m: mean(D.students.filter(s => s.section === x).map(s => s.pct)) })).sort((a, b) => b.m - a.m);
    out.push(`أعلى الفصول متوسطًا <b>فصل ${esc(ss[0].x)}</b> (${r1(ss[0].m)}%)، وأدناها <b>فصل ${esc(ss[ss.length - 1].x)}</b> (${r1(ss[ss.length - 1].m)}%).`);
  }
  return out;
}
function viewOverview() {
  const studs = studsOf(); if (!studs.length) return '<div class="nr-empty">لا يوجد طلاب</div>';
  const all = groupStats(studs);
  const nearPass = studs.filter(s => !s.passed && s.fails.length === 1).length;
  return `
  <section class="nr-hero">
    <div class="nr-kpi big"><span>نسبة الاجتياز الكلي</span>${ring(all.passP, all.passP >= 50 ? '#2B8A3E' : '#C92A2A', 132, `${all.pass} من ${all.n}`)}</div>
    <div class="nr-kpis">
      <div class="nr-kpi"><span>الطلاب المختبَرون</span><b>${all.n}</b><small>${V.sec === 'all' ? `${D.sections.length} فصول` : 'فصل ' + esc(V.sec)}</small></div>
      <div class="nr-kpi"><span>متوسط الأداء</span><b>${r1(all.mean)}%</b><small>الوسيط ${r1(all.med)}% · الانحراف ${r1(all.sd)}</small></div>
      <div class="nr-kpi ok"><span>اجتازوا جميع المواد</span><b>${all.pass}</b><small>${r1(all.passP)}% من الطلاب</small></div>
      <div class="nr-kpi warn"><span>تعثروا في مادة واحدة</span><b>${nearPass}</b><small>أقرب الطلاب إلى الاجتياز</small></div>
    </div>
  </section>
  <section class="nr-subjs">${D.parts.map(p => { const g = groupStats(studs, p.s); return `<article class="nr-subj" style="--sc:${p.color}">
    <header><h3>${esc(p.s)}</h3><small>${p.qs.length} سؤالًا · ${p.w} درجة · الاجتياز ${r2(p.pass / 100 * p.w)} درجة (${r1(p.pass)}%)</small></header>
    <div class="nr-subj-b">${ring(g.mean, p.color, 104, 'المتوسط')}<div class="nr-subj-n"><div><b>${g.pass}</b><span>اجتازوا (${r1(g.passP)}%)</span></div><div><b>${r2(g.mean / 100 * p.w)}</b><span>متوسط الدرجة من ${p.w}</span></div><div><b>${r2(g.hi / 100 * p.w)} / ${r2(g.lo / 100 * p.w)}</b><span>أعلى / أدنى درجة</span></div></div></div>
    ${levelBar(g.lv, g.n)}</article>`; }).join('')}</section>
  <section class="nr-grid2">
    <div class="nr-card"><h4>توزيع الدرجة الكلية</h4>${histogram(studs.map(s => s.pct), '#3B5BDB', D.passPct)}</div>
    <div class="nr-card"><h4>أبرز النتائج</h4><ul class="nr-ins">${insights(studs).map(x => `<li>${x}</li>`).join('')}</ul></div>
  </section>
  ${V.sec === 'all' && D.sections.length > 1 ? `<section class="nr-card"><h4>مقارنة الفصول في المواد <small>متوسط النسبة، والخط المتقطع حد الاجتياز</small></h4>
    ${groupedBars(D.sections.map(x => ({ x, label: 'فصل ' + x })), D.parts, (g, s) => mean(D.students.filter(st => st.section === g.x).map(st => st.subj[s.s].pct)), { ref: D.passPct, label: 'مقارنة الفصول' })}
    <div class="nr-leg">${D.parts.map(p => `<span><i style="background:${p.color}"></i>${esc(p.s)}</span>`).join('')}</div>
    <div class="nr-twrap"><table class="nr-t"><thead><tr><th>الفصل</th><th>الطلاب</th>${D.parts.map(p => `<th>${esc(p.s)}<small>المتوسط · الاجتياز</small></th>`).join('')}<th>الاجتياز الكلي</th></tr></thead><tbody>
    ${D.sections.map(x => { const ss = D.students.filter(s => s.section === x), a = groupStats(ss); return `<tr><td><b>فصل ${esc(x)}</b></td><td>${ss.length}</td>${D.parts.map(p => { const g = groupStats(ss, p.s); return `<td>${r1(g.mean)}% · <b>${g.pass}</b></td>`; }).join('')}<td><b>${a.pass}</b> (${r1(a.passP)}%)</td></tr>`; }).join('')}</tbody></table></div></section>` : ''}
  <section class="nr-card"><h4>إتقان المهارات <small>متوسط نسبة إتقان الطلاب لكل مهارة</small></h4>
    <div class="nr-skcols">${D.parts.map(p => `<div><h5 style="color:${p.color}">${esc(p.s)}</h5>${hbars(p.skills.map(g => ({ label: esc(g.k) + ` <small>(${g.qs.length} س)</small>`, v: skillMean(g, studs) })))}</div>`).join('')}</div>
    ${lvLegend()}</section>`;
}
const lvLegend = () => `<div class="nr-leg">${D.levels.map(l => `<span><i style="background:${l.c}"></i>${l.t} ${l.k === 1 ? `أقل من 50%` : l.k === 4 ? '90% فأكثر' : `${l.min}% فأكثر`}</span>`).join('')}</div>`;

/* ---------- المهارات والأسئلة ---------- */
function viewSkills() {
  const studs = studsOf();
  const p = D.parts.find(x => x.s === V.subj) || D.parts[0];
  const qsSt = j => { const r = studs.filter(s => s.correct[j]).length; return studs.length ? r / studs.length * 100 : 0; };
  return `<div class="nr-chips">${D.parts.map(x => `<button type="button" data-subj="${esc(x.s)}" class="${x.s === p.s ? 'on' : ''}" style="--sc:${x.color}">${esc(x.s)}</button>`).join('')}</div>
  <section class="nr-card"><h4>مهارات ${esc(p.s)} <small>نسبة الإتقان، وعدد الطلاب في كل مستوى</small></h4>
    <div class="nr-twrap"><table class="nr-t"><thead><tr><th>المهارة</th><th>الأسئلة</th><th style="min-width:180px">الإتقان</th><th>المستوى</th>${D.levels.map(l => `<th style="color:${l.c}">${l.t}</th>`).join('')}</tr></thead><tbody>
    ${p.skills.map(g => { const m = skillMean(g, studs); return `<tr><td><b>${esc(g.k)}</b></td><td class="nr-q">${g.qs.map(j => j + 1).join('، ')}</td><td>${hbars([{ label: '', v: m }])}</td><td>${lvTag(m)}</td>${D.levels.map(l => `<td>${studs.filter(s => levelOf(s.sk[g.id]) === l).length}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div></section>
  <section class="nr-card"><h4>تحليل أسئلة ${esc(p.s)} <small>نسبة الإجابة الصحيحة، والإجابة الخاطئة الأكثر اختيارًا (مؤشر على المفهوم الخاطئ الشائع)</small></h4>
    ${qChart(p, studs)}
    <div class="nr-twrap"><table class="nr-t"><thead><tr><th>السؤال</th><th>المهارة</th><th>الإجابة الصحيحة</th><th style="min-width:160px">أجابوا صحيحًا</th><th>توزيع الاختيارات</th><th>الخطأ الأكثر شيوعًا</th></tr></thead><tbody>
    ${p.qs.map(j => { const it = D.items[j], pr = qsSt(j), flag = it.wrongP > pr && it.wrongP >= 35; return `<tr class="${flag ? 'flag' : ''}"><td><b>${j + 1}</b></td><td>${esc(it.skill)}</td><td><span class="nr-key">${esc(it.keyL)}</span></td><td>${hbars([{ label: '', v: pr }])}</td>
      <td><div class="nr-dist">${Object.entries(it.dist).sort((a, b) => a[0].localeCompare(b[0], 'ar')).map(([l, v]) => `<span class="${it.keyL.split('/').includes(l) ? 'k' : ''}"><b>${esc(l)}</b>${Math.round(v)}%</span>`).join('')}${it.blankP >= 1 ? `<span class="bl"><b>—</b>${Math.round(it.blankP)}%</span>` : ''}</div></td>
      <td>${it.wrongL ? `«${esc(it.wrongL)}» ${r1(it.wrongP)}%${flag ? ' <em class="nr-flag" title="اختار أغلب الطلاب هذه الإجابة الخاطئة: راجع المفهوم وتأكد من مفتاح الإجابة">⚠</em>' : ''}` : '—'}</td></tr>`; }).join('')}</tbody></table></div></section>`;
}
function qChart(p, studs) {
  const W = 620, H = 150, bw = W / p.qs.length;
  return `<svg class="nr-svg" viewBox="0 0 ${W} ${H + 22}" role="img" aria-label="صعوبة الأسئلة">
    <line x1="0" x2="${W}" y1="${H - D.passPct / 100 * (H - 10)}" y2="${H - D.passPct / 100 * (H - 10)}" stroke="#C92A2A" stroke-dasharray="5 4"/>
    ${p.qs.map((j, i) => { const v = studs.length ? studs.filter(s => s.correct[j]).length / studs.length * 100 : 0, h = v / 100 * (H - 10); return `<rect x="${W - (i + 1) * bw + 2}" y="${H - h}" width="${bw - 4}" height="${h}" rx="3" fill="${levelOf(v).c}"><title>س${j + 1}: ${r1(v)}%</title></rect><text x="${W - (i + 0.5) * bw}" y="${H + 15}" text-anchor="middle" font-size="10" fill="#475467" font-weight="700">${j + 1}</text>`; }).join('')}
  </svg>`;
}

/* ---------- الطلاب ---------- */
function filteredStudents() {
  const q = V.q.trim();
  let l = studsOf().filter(s => !q || s.name.includes(q) || String(s.nid).includes(q));
  if (V.pass === 'pass') l = l.filter(s => s.passed); else if (V.pass === 'fail') l = l.filter(s => !s.passed); else if (V.pass === 'near') l = l.filter(s => !s.passed && s.fails.length === 1);
  else if (V.pass.startsWith('f:')) l = l.filter(s => s.fails.includes(V.pass.slice(2)));
  const S = { rank: (a, b) => a.rank - b.rank, name: (a, b) => a.name.localeCompare(b.name, 'ar'), low: (a, b) => b.rank - a.rank, sec: (a, b) => +a.section - +b.section || a.rank - b.rank };
  return l.sort(S[V.sort] || S.rank);
}
function viewStudents() {
  const l = filteredStudents(), base = studsOf();
  const F = [['all', 'الكل', base.length], ['pass', 'المجتازون', base.filter(s => s.passed).length], ['fail', 'غير المجتازين', base.filter(s => !s.passed).length], ['near', 'تعثروا في مادة واحدة', base.filter(s => !s.passed && s.fails.length === 1).length], ...D.parts.map(p => ['f:' + p.s, 'لم يجتز ' + p.s, base.filter(s => s.fails.includes(p.s)).length])];
  return `<div class="nr-sbar">
      <input type="search" id="nr-q" placeholder="ابحث بالاسم أو رقم الهوية" value="${esc(V.q)}">
      <select id="nr-sort" aria-label="الترتيب">${[['rank', 'الأعلى درجة'], ['low', 'الأدنى درجة'], ['name', 'الاسم'], ['sec', 'الفصل']].map(([k, t]) => `<option value="${k}" ${V.sort === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <button type="button" class="nr-btn" id="nr-print-certs">🎓 طباعة شهادات القائمة (${l.length})</button><button type="button" class="nr-btn pdf" id="nr-pdf-certs">⬇ الشهادات PDF</button></div>
    <div class="nr-chips">${F.map(([k, t, c]) => `<button type="button" data-pass="${esc(k)}" class="${V.pass === k ? 'on' : ''}">${esc(t)} <i>${c}</i></button>`).join('')}</div>
    <div class="nr-twrap"><table class="nr-t nr-st"><thead><tr><th>الترتيب</th><th>الطالب</th><th>الفصل</th>${D.parts.map(p => `<th style="color:${p.color}">${esc(p.s)}<small>من ${p.w}</small></th>`).join('')}<th>الكلية</th><th>المستوى</th><th>الاجتياز</th><th></th></tr></thead><tbody>
    ${l.map(s => `<tr><td class="nr-rk">${s.rank}</td><td><b>${esc(s.name)}</b></td><td>${esc(s.section)}</td>${D.parts.map(p => { const x = s.subj[p.s]; return `<td class="nr-sc ${x.pass ? 'ok' : 'no'}">${r2(x.got)}</td>`; }).join('')}<td><b>${r1(s.pct)}%</b></td><td>${lvTag(s.pct)}</td><td>${s.passed ? '<span class="nr-ps yes">✓ اجتاز</span>' : `<span class="nr-ps no">لم يجتز<small>${esc(s.fails.join('، '))}</small></span>`}</td><td><button type="button" class="nr-btn sm" data-st="${esc(s.id)}">الشهادة</button></td></tr>`).join('') || '<tr><td colspan="99" class="nr-empty">لا يوجد طلاب</td></tr>'}</tbody></table></div>`;
}

/* ---------- شهادة الطالب ---------- */
// بيانات الشهادة (تُستخدم في المنصة وتُحفظ لصفحة أولياء الأمور)
function certData(s) {
  const lv = p => { const l = levelOf(p); return l ? l.k : null; };
  const sk = D.skills.map(g => ({ g, v: s.sk[g.id] })).filter(x => x.v != null);
  return {
    v: 1, passPct: D.passPct, passed: s.passed, total: r2n(s.total), max: s.max, pct: r2n(s.pct), lv: lv(s.pct),
    subjects: D.parts.map(p => { const x = s.subj[p.s]; return { s: p.s, color: p.color, got: r2n(x.got), w: p.w, pct: r2n(x.pct), pass: x.pass, passPct: p.pass, need: x.pass ? 0 : Math.max(0, Math.ceil((p.pass / 100) * p.w - x.got - 1e-9)), skills: p.skills.map(g => ({ k: g.k, pct: r2n(s.sk[g.id]), lv: lv(s.sk[g.id]) })) }; }),
    strong: sk.filter(x => x.v >= 80).sort((a, b) => b.v - a.v).slice(0, 4).map(x => ({ k: x.g.k, s: x.g.s })),
    weak: sk.filter(x => x.v < 50).sort((a, b) => a.v - b.v).slice(0, 4).map(x => ({ k: x.g.k, s: x.g.s })),
  };
}
const r2n = v => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
const needTxt = n => (n === 1 ? 'درجة واحدة' : n === 2 ? 'درجتان' : `${n} درجات`);
function certHtml(s) {
  return `<div class="nr-certp">${certFromData(certData(s), { name: s.name, grade: D.gradeTxt, section: s.section, nid: s.nid, org: printOrgName(), logo: printLogo(), date: new Date().toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }) })}</div>`;
}
function openCert(id) {
  const s = D.students.find(x => x.id === id); if (!s) return;
  const list = filteredStudents(); let i = list.findIndex(x => x.id === id);
  const m = document.createElement('div'); m.className = 'nr-modal';
  const paint = () => {
    const st = list[i] || s;
    m.innerHTML = `<div class="nr-modal-b"><div class="nr-modal-t"><button type="button" class="nr-btn ghost" data-nav="-1" ${i <= 0 ? 'disabled' : ''}>‹ السابق</button><span>${i + 1} / ${list.length}</span><button type="button" class="nr-btn ghost" data-nav="1" ${i >= list.length - 1 ? 'disabled' : ''}>التالي ›</button><button type="button" class="nr-btn" data-printc>🖨 طباعة</button><button type="button" class="nr-btn pdf" data-pdfc>⬇ PDF</button><button type="button" class="nr-x" data-closem aria-label="إغلاق">✕</button></div>${certHtml(st)}</div>`;
    m.querySelector('[data-closem]').onclick = () => m.remove();
    m.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => { i = Math.max(0, Math.min(list.length - 1, i + +b.dataset.nav)); paint(); });
    m.querySelector('[data-printc]').onclick = () => printDoc('شهادة ' + st.name, certHtml(st), true);
    m.querySelector('[data-pdfc]').onclick = () => printDoc('شهادة نافس - ' + st.name, certHtml(st), true, 'pdf');
  };
  if (i < 0) { list.unshift(s); i = 0; }
  paint();
  m.onclick = e => { if (e.target === m) m.remove(); };
  document.getElementById('nr-ov').appendChild(m);
}

/* ---------- المعلمون ---------- */
function teacherDetail(t, print = false) {
  const p = D.parts.find(x => x.s === t.subj);
  const studs = D.students.filter(s => t.secs.includes(s.section));
  if (!studs.length) return `<div class="nr-empty">لا يوجد طلاب في فصول ${esc(t.name)} ضمن التقرير.</div>`;
  const g = groupStats(studs, p.s), sch = groupStats(D.students, p.s);
  const diff = g.mean - sch.mean;
  const sk = p.skills.map(x => ({ x, m: skillMean(x, studs), s: skillMean(x, D.students) })).sort((a, b) => a.m - b.m);
  const hardQ = p.qs.map(j => ({ j, v: studs.filter(s => s.correct[j]).length / studs.length * 100, it: D.items[j] })).sort((a, b) => a.v - b.v).slice(0, 5);
  const fails = studs.filter(s => !s.subj[p.s].pass).sort((a, b) => a.subj[p.s].got - b.subj[p.s].got);
  const near = fails.filter(s => s.subj[p.s].got >= (p.pass / 100) * p.w - 2);
  const ins = [];
  ins.push(`متوسط طلاب المعلم في ${esc(p.s)} <b>${r1(g.mean)}%</b> مقابل ${r1(sch.mean)}% لمتوسط المدرسة (${diff >= 0 ? 'أعلى' : 'أدنى'} بفارق ${r1(Math.abs(diff))} نقطة).`);
  ins.push(`اجتاز المادة <b>${g.pass}</b> من ${g.n} طالبًا (${r1(g.passP)}%)، ومتوسط المدرسة ${r1(sch.passP)}%.`);
  if (sk.length) ins.push(`أكبر مواطن الإخفاق: <b>${esc(sk[0].x.k)}</b> بإتقان ${r1(sk[0].m)}%${sk[1] ? `، ثم <b>${esc(sk[1].x.k)}</b> ${r1(sk[1].m)}%` : ''}.`);
  if (near.length) ins.push(`<b>${near.length}</b> ${near.length === 1 ? 'طالب' : 'طالبًا'} على بُعد درجة أو درجتين من اجتياز المادة؛ دعمهم يرفع نسبة الاجتياز إلى ${r1((g.pass + near.length) / g.n * 100)}%.`);
  return `<div class="nr-tdetail">
    <header class="nr-th" style="--sc:${p.color}"><div><h3>${esc(t.name)}</h3><span>${esc(p.s)} · فصول ${t.secs.map(esc).join('، ')} · ${g.n} طالبًا</span></div>${print ? '' : '<button type="button" class="nr-btn" id="nr-print-teacher">🖨 طباعة تقرير المعلم</button><button type="button" class="nr-btn pdf" id="nr-pdf-teacher">⬇ PDF</button>'}</header>
    <div class="nr-tk">
      <div class="nr-kpi">${ring(g.mean, p.color, 100, 'المتوسط')}</div>
      <div class="nr-kpi"><span>الاجتياز</span><b>${g.pass} / ${g.n}</b><small>${r1(g.passP)}% · المدرسة ${r1(sch.passP)}%</small></div>
      <div class="nr-kpi ${diff >= 0 ? 'ok' : 'warn'}"><span>الفرق عن المدرسة</span><b>${diff >= 0 ? '+' : '−'}${r1(Math.abs(diff))}</b><small>نقطة مئوية</small></div>
      <div class="nr-kpi"><span>متوسط الدرجة</span><b>${r2(g.mean / 100 * p.w)}</b><small>من ${p.w}</small></div>
    </div>
    <div class="nr-card"><h4>مستويات الأداء</h4>${levelBar(g.lv, g.n)}</div>
    <ul class="nr-ins">${ins.map(x => `<li>${x}</li>`).join('')}</ul>
    <div class="nr-grid2">
      <div class="nr-card"><h4>المهارات <small>طلاب المعلم، والعلامة متوسط المدرسة</small></h4>${hbars(sk.map(o => ({ label: esc(o.x.k), v: o.m, ref: o.s })), { refLabel: 'متوسط المدرسة' })}</div>
      <div class="nr-card"><h4>الفصول</h4>${hbars(t.secs.map(x => { const ss = studs.filter(s => s.section === x); const gg = groupStats(ss, p.s); return { label: 'فصل ' + esc(x), v: gg.mean, extra: `اجتاز ${gg.pass}/${gg.n}`, color: p.color }; }))}</div>
    </div>
    <div class="nr-card"><h4>أصعب الأسئلة على طلابه</h4><div class="nr-twrap"><table class="nr-t"><thead><tr><th>السؤال</th><th>المهارة</th><th>أجابوا صحيحًا</th><th>المدرسة</th><th>الخطأ الشائع</th></tr></thead><tbody>${hardQ.map(q => `<tr><td><b>${q.j + 1}</b></td><td>${esc(q.it.skill)}</td><td>${r1(q.v)}%</td><td>${r1(q.it.p)}%</td><td>${q.it.wrongL ? `«${esc(q.it.wrongL)}» ${r1(q.it.wrongP)}%` : '—'}</td></tr>`).join('')}</tbody></table></div></div>
    ${print ? anonFails(t, studs, fails, p) : `<div class="nr-card"><h4>الطلاب غير المجتازين للمادة (${fails.length})</h4>${fails.length ? `<${print ? 'div' : 'details class="nr-more"'}>${print ? '' : `<summary>عرض القائمة (الأقرب إلى الاجتياز مظلّلون)</summary>`}<div class="nr-twrap"><table class="nr-t"><thead><tr><th>#</th><th>الطالب</th><th>الفصل</th><th>الدرجة</th><th>ينقصه</th><th>أضعف مهارة</th></tr></thead><tbody>${[...fails].sort((a, b) => b.subj[p.s].got - a.subj[p.s].got).map((s, k) => { const need = Math.max(0, Math.ceil((D.passPct / 100) * p.w - s.subj[p.s].got - 1e-9)); const w = p.skills.map(x => ({ x, v: s.sk[x.id] })).sort((a, b) => a.v - b.v)[0]; return `<tr class="${need <= 2 ? 'near' : ''}"><td>${k + 1}</td><td>${esc(s.name)}</td><td>${esc(s.section)}</td><td>${r2(s.subj[p.s].got)} / ${p.w}</td><td>${need}</td><td>${w ? esc(w.x.k) + ` (${Math.round(w.v)}%)` : '—'}</td></tr>`; }).join('')}</tbody></table></div></${print ? 'div' : 'details'}>` : '<p class="nr-empty">اجتاز جميع طلابه المادة.</p>'}</div>`}
  </div>`;
}
// المطبوع للمعلم: أعداد غير المجتازين لكل فصل دون أسماء الطلاب أو درجاتهم
function anonFails(t, studs, fails, p) {
  const nearOf = s => Math.max(0, Math.ceil((D.passPct / 100) * p.w - s.subj[p.s].got - 1e-9)) <= 2;
  const rows = t.secs.map(x => { const n = studs.filter(s => s.section === x).length; const f = fails.filter(s => s.section === x); return { x, n, f: f.length, near: f.filter(nearOf).length }; });
  return `<div class="nr-card"><h4>غير المجتازين للمادة (${fails.length})</h4>${fails.length ? `<div class="nr-twrap"><table class="nr-t"><thead><tr><th>الفصل</th><th>عدد الطلاب</th><th>غير المجتازين</th><th>على بُعد درجة أو درجتين من الاجتياز</th></tr></thead><tbody>${rows.map(r => `<tr><td>فصل ${esc(r.x)}</td><td>${r.n}</td><td>${r.f}</td><td>${r.near}</td></tr>`).join('')}</tbody></table></div><p class="nr-hint">لا يتضمن التقرير المطبوع أسماء الطلاب أو درجاتهم؛ تُعرض القائمة التفصيلية للإدارة داخل المنصة.</p>` : '<p class="nr-empty">اجتاز جميع طلابه المادة.</p>'}</div>`;
}
function viewTeachers() {
  if (!D.teachers.length) return '<div class="nr-empty">لم يُعثر على معلمين لمواد الاختبار في الجدول المدرسي لهذا الصف. أدخل الجدول المدرسي ليظهر تحليل المعلمين.</div>';
  const cards = D.parts.map(p => {
    const ts = D.teachers.filter(t => t.subj === p.s); if (!ts.length) return '';
    const sch = groupStats(D.students, p.s);
    return `<section class="nr-card"><h4 style="color:${p.color}">${esc(p.s)} <small>متوسط المدرسة ${r1(sch.mean)}% · الاجتياز ${r1(sch.passP)}%</small></h4><div class="nr-tcards">${ts.map(t => {
      const studs = D.students.filter(s => t.secs.includes(s.section)); const g = groupStats(studs, p.s); const k = t.id + '|' + t.subj; const diff = g.mean - sch.mean;
      return `<button type="button" class="nr-tcard ${V.teacher === k ? 'on' : ''}" data-tch="${esc(k)}" style="--sc:${p.color}">
        <b>${esc(t.name)}</b><small>فصول ${t.secs.map(esc).join('، ')} · ${g.n} طالبًا</small>
        <div class="nr-tcard-n"><span><b>${r1(g.mean)}%</b>المتوسط</span><span><b>${g.pass}/${g.n}</b>اجتازوا</span><span class="${diff >= 0 ? 'up' : 'down'}"><b>${diff >= 0 ? '▲' : '▼'} ${r1(Math.abs(diff))}</b>عن المدرسة</span></div>
        <div class="nr-mini"><i style="width:${g.passP}%;background:${p.color}"></i></div></button>`;
    }).join('')}</div></section>`;
  }).join('');
  const t = V.teacher && D.teachers.find(x => x.id + '|' + x.subj === V.teacher);
  return `<div class="nr-sbar"><p class="nr-hint">اختر معلمًا لعرض تحليل طلاب فصوله التي يدرّسها (من الجدول المدرسي).</p><button type="button" class="nr-btn" id="nr-print-teachers">🖨 طباعة تقارير جميع المعلمين</button><button type="button" class="nr-btn pdf" id="nr-pdf-teachers">⬇ PDF</button><button type="button" class="nr-btn pdf" id="nr-zip-teachers" title="ملف PDF مستقل لكل معلم داخل ملف مضغوط">⬇ ملف لكل معلم</button></div>${cards}${t ? teacherDetail(t) : ''}`;
}

/* =========================================================================
 * التطور عبر الاختبارات: كل اختبارات نافس للصف نفسه مرتبة زمنيًا،
 * مع الفروق والتحسن والانخفاض للمدرسة والفصول والمعلمين وكل طالب.
 * ========================================================================= */
const TCOL = ['#94A3B8', '#3B5BDB', '#0CA678', '#E8590C', '#AE3EC9', '#1098AD', '#F08C00', '#C2255C'];
async function loadProgress() {
  try {
    const { data: reps, error } = await readScopedBySchool(sc => { let q = sb.from('exam_reports').select('*').eq('exam_type', 'nafes').eq('grade_level', D.rep.grade_level).order('created_at'); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; });
    if (error) throw error;
    const ids = [...new Set((reps || []).map(r => r.key_id || (r.raw_data || {}).keyId).filter(Boolean))];
    const { data: keys } = ids.length ? await sb.from('answer_keys').select('id, subject, skills, exam_kind, pass_pct, parts, grade_level, choices').in('id', ids) : { data: [] };
    const km = new Map((keys || []).map(k => [k.id, k]));
    const tests = [];
    for (const r of reps || []) {
      const key = r.id === D.rep.id ? D.key : km.get(r.key_id || (r.raw_data || {}).keyId); if (!key) continue;
      const d = r.id === D.rep.id ? D : await build(r, key); if (!d) continue;
      tests.push({ id: r.id, d, date: new Date(r.created_at), cur: r.id === D.rep.id });
    }
    tests.forEach((t, i) => { t.no = i + 1; t.label = 'الاختبار ' + (i + 1); t.dateTxt = t.date.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short' }); t.color = TCOL[i % TCOL.length]; t.by = new Map(t.d.students.map(s => [s.id, s])); });
    P.tests = tests; P.ready = true;
  } catch (e) { console.error(e); P.err = 'تعذر تحميل الاختبارات السابقة'; P.ready = true; }
}
const ptests = () => P.tests.filter(t => !P.off.has(t.id));
const subjNames = () => { const all = []; ptests().forEach(t => t.d.parts.forEach(p => { if (!all.some(x => normSj(x) === normSj(p.s))) all.push(p.s); })); return all; };
const partOf = (t, sj) => t.d.parts.find(p => normSj(p.s) === normSj(sj));
// قيمة الطالب في اختبار: الكلي أو مادة محددة
const sVal = (t, s, sj = P.subj) => { if (!s) return null; if (sj === 'all') return s.pct; const p = partOf(t, sj); return p && s.subj[p.s] ? s.subj[p.s].pct : null; };
const sPass = (t, s, sj = P.subj) => { if (!s) return null; if (sj === 'all') return s.passed; const p = partOf(t, sj); return p && s.subj[p.s] ? s.subj[p.s].pass : null; };
const gMean = (t, studs, sj) => mean(studs.map(s => sVal(t, s, sj)).filter(v => v != null));
const gPass = (t, studs, sj) => { const v = studs.map(s => sPass(t, s, sj)).filter(v => v != null); return v.length ? v.filter(Boolean).length / v.length * 100 : null; };
const dlt = (a, b) => (a == null || b == null ? null : b - a);
const dTag = (d, unit = '') => d == null ? '<span class="pg-d na">—</span>' : Math.abs(d) < 0.05 ? '<span class="pg-d eq">= 0</span>' : `<span class="pg-d ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${r1(Math.abs(d))}${unit}</span>`;
const baseOf = (vals) => { const v = vals.filter(x => x != null); if (v.length < 2) return [null, v[v.length - 1] ?? null]; return [P.cmp === 'first' ? v[0] : v[v.length - 2], v[v.length - 1]]; };
function trendOf(vals) {
  const v = vals.filter(x => x != null); if (v.length < 2) return { k: 'na', t: 'اختبار واحد' };
  const d = v[v.length - 1] - v[0];
  const ups = v.slice(1).every((x, i) => x >= v[i] - 0.5), downs = v.slice(1).every((x, i) => x <= v[i] + 0.5);
  if (v.length >= 3 && ups && d >= 3) return { k: 'up2', t: 'تحسّن مستمر' };
  if (v.length >= 3 && downs && d <= -3) return { k: 'down2', t: 'تراجع مستمر' };
  if (d >= 5) return { k: 'up', t: 'تحسّن' };
  if (d <= -5) return { k: 'down', t: 'تراجع' };
  return { k: 'flat', t: 'مستقر' };
}
function spark(vals, w = 110, h = 30) {
  const pts = vals.map((v, i) => [i, v]).filter(p => p[1] != null); if (pts.length < 2) return '<span class="pg-na">—</span>';
  const n = vals.length, X = i => w - 4 - (i / Math.max(1, n - 1)) * (w - 8), Y = v => h - 3 - (v / 100) * (h - 6);
  const last = pts[pts.length - 1], first = pts[0], c = last[1] >= first[1] ? '#2B8A3E' : '#C92A2A';
  return `<svg class="pg-spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><polyline fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" points="${pts.map(p => X(p[0]) + ',' + Y(p[1])).join(' ')}"/>${pts.map(p => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="2.4" fill="${c}"/>`).join('')}</svg>`;
}
// مخطط خطي متعدد السلاسل (من اليمين لليسار حسب الزمن)
function lineChart(labels, series, opts = {}) {
  const W = Math.max(620, labels.length * 120), H = 230, L = 34, R = 30, T = 18, B = 38, n = labels.length;
  const X = i => W - R - (n === 1 ? (W - L - R) / 2 : i / (n - 1) * (W - L - R)), Y = v => T + (1 - v / 100) * (H - T - B);
  const ref = opts.ref;
  return `<svg class="nr-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || '')}">
    ${[0, 25, 50, 75, 100].map(v => `<line x1="${L}" x2="${W - R + 6}" y1="${Y(v)}" y2="${Y(v)}" stroke="#EEF2F7"/><text x="${L - 6}" y="${Y(v) + 3}" font-size="9.5" fill="#98A2B3" text-anchor="end">${v}</text>`).join('')}
    ${ref != null ? `<line x1="${L}" x2="${W - R + 6}" y1="${Y(ref)}" y2="${Y(ref)}" stroke="#C92A2A" stroke-dasharray="5 4" stroke-width="1.4"/><text x="${W - R}" y="${Y(ref) - 5}" font-size="10" fill="#C92A2A" font-weight="800" text-anchor="start">حد الاجتياز ${ref}%</text>` : ''}
    ${labels.map((l, i) => `<text x="${X(i)}" y="${H - 20}" text-anchor="middle" font-size="11.5" font-weight="800" fill="#0F2447">${esc(l[0])}</text><text x="${X(i)}" y="${H - 6}" text-anchor="middle" font-size="9.5" fill="#6B7684">${esc(l[1] || '')}</text>`).join('')}
    ${series.map(s => { const pts = s.v.map((v, i) => [i, v]).filter(p => p[1] != null); return `<polyline fill="none" stroke="${s.color}" stroke-width="${s.w || 2.6}" ${s.dash ? 'stroke-dasharray="6 4"' : ''} stroke-linejoin="round" stroke-linecap="round" points="${pts.map(p => X(p[0]) + ',' + Y(p[1])).join(' ')}"/>` + pts.map(p => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="4" fill="#fff" stroke="${s.color}" stroke-width="2.4"><title>${esc(s.name)} · ${esc(labels[p[0]][0])}: ${r1(p[1])}%</title></circle>${opts.values !== false ? `<text x="${X(p[0])}" y="${Y(p[1]) - 9}" text-anchor="middle" font-size="10" font-weight="800" fill="${s.color}">${Math.round(p[1])}</text>` : ''}`).join(''); }).join('')}
  </svg><div class="pg-leg">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
}
function viewProgress() {
  if (!P.ready) return '<div class="nr-load in"><div class="tx-loading"><span></span><span></span><span></span></div><p>جارٍ تحميل اختبارات نافس السابقة وتحليلها...</p></div>';
  if (P.err) return `<div class="nr-empty">${esc(P.err)}</div>`;
  if (P.tests.length < 2) return `<div class="nr-empty">يوجد اختبار نافس واحد فقط لهذا الصف. عند رفع اختبار آخر يظهر هنا التطور بين الاختبارات للمدرسة والفصول والمعلمين وكل طالب.</div>`;
  const T = ptests();
  const subs = subjNames();
  const head = `<div class="pg-tests">${P.tests.map(t => { const on = !P.off.has(t.id); const g = groupStats.call(null, t.d.students); return `<button type="button" class="pg-test ${on ? 'on' : ''} ${t.cur ? 'cur' : ''}" data-ptest="${t.id}" style="--tc:${t.color}"><i>${t.no}</i><div><b>${esc(t.label)}</b><small>${esc(t.dateTxt)} · ${t.d.students.length} طالبًا</small></div><em>${r1(mean(t.d.students.map(s => s.pct)))}%</em></button>`; }).join('')}</div>
    <div class="pg-bar">
      <div class="nr-chips">${[['all', 'الكلي'], ...subs.map(x => [x, x])].map(([k, l]) => `<button type="button" data-psubj="${esc(k)}" class="${P.subj === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
      <div class="nr-chips">${[['prev', 'مقارنة بالاختبار السابق'], ['first', 'مقارنة بالاختبار الأول']].map(([k, l]) => `<button type="button" data-pcmp="${k}" class="${P.cmp === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    </div>
    <nav class="pg-views">${[['school', 'المدرسة'], ['sections', 'الفصول'], ['teachers', 'المعلمون'], ['students', 'الطلاب']].map(([k, l]) => `<button type="button" data-pview="${k}" class="${P.view === k ? 'on' : ''}">${l}</button>`).join('')}</nav>`;
  if (T.length < 2) return head + '<div class="nr-empty">اختر اختبارين على الأقل للمقارنة.</div>';
  const body = P.view === 'sections' ? pgSections(T) : P.view === 'teachers' ? pgTeachers(T) : P.view === 'students' ? pgStudents(T) : pgSchool(T, subs);
  return head + body;
}
const lbls = T => T.map(t => [t.label, t.dateTxt]);
const cmpTxt = () => (P.cmp === 'first' ? 'عن الاختبار الأول' : 'عن الاختبار السابق');
function pgSchool(T, subs) {
  const all = T.map(t => t.d.students);
  const meanV = T.map((t, i) => gMean(t, all[i], P.subj)), passV = T.map((t, i) => gPass(t, all[i], P.subj));
  const [m0, m1] = baseOf(meanV), [p0, p1] = baseOf(passV);
  // الطلاب الحاضرون في آخر اختبارين للمقارنة
  const A = T[P.cmp === 'first' ? 0 : T.length - 2], Bt = T[T.length - 1];
  const both = Bt.d.students.filter(s => A.by.has(s.id));
  const ds = both.map(s => ({ s, d: dlt(sVal(A, A.by.get(s.id)), sVal(Bt, s)) })).filter(x => x.d != null);
  const up = ds.filter(x => x.d >= 5).length, down = ds.filter(x => x.d <= -5).length, flat = ds.length - up - down;
  const gained = both.filter(s => sPass(Bt, s) && !sPass(A, A.by.get(s.id))).length, lost = both.filter(s => !sPass(Bt, s) && sPass(A, A.by.get(s.id))).length;
  const subjSeries = subs.map((sj, i) => ({ name: sj, color: SUBJ_COLORS[i % SUBJ_COLORS.length], v: T.map((t, k) => gMean(t, all[k], sj)) }));
  const passSeries = subs.map((sj, i) => ({ name: sj, color: SUBJ_COLORS[i % SUBJ_COLORS.length], v: T.map((t, k) => gPass(t, all[k], sj)) }));
  return `<section class="pg-kpis">
      <div class="pg-k"><span>المتوسط ${P.subj === 'all' ? 'الكلي' : 'في ' + esc(P.subj)}</span><b>${r1(m1)}%</b>${dTag(dlt(m0, m1), ' نقطة')}<small>${cmpTxt()}</small></div>
      <div class="pg-k"><span>نسبة الاجتياز</span><b>${r1(p1)}%</b>${dTag(dlt(p0, p1), ' نقطة')}<small>${cmpTxt()}</small></div>
      <div class="pg-k up"><span>تحسّنوا (+5 فأكثر)</span><b>${up}</b><small>من ${ds.length} طالبًا حضروا الاختبارين</small></div>
      <div class="pg-k down"><span>تراجعوا (−5 فأكثر)</span><b>${down}</b><small>واستقر ${flat}</small></div>
      <div class="pg-k up"><span>أصبحوا مجتازين</span><b>${gained}</b><small>لم يجتازوا سابقًا</small></div>
      <div class="pg-k down"><span>فقدوا الاجتياز</span><b>${lost}</b><small>كانوا مجتازين</small></div>
    </section>
    <section class="nr-card"><h4>متوسط المواد عبر الاختبارات</h4>${lineChart(lbls(T), [...subjSeries, ...(subs.length > 1 ? [{ name: 'الكلي', color: '#0F2447', w: 3.2, dash: true, v: T.map((t, k) => gMean(t, all[k], 'all')) }] : [])], { label: 'متوسط المواد' })}</section>
    <section class="nr-card"><h4>نسبة الاجتياز في كل مادة عبر الاختبارات</h4>${lineChart(lbls(T), passSeries, { label: 'نسبة الاجتياز' })}</section>
    <section class="nr-card"><h4>تحوّل مستويات الأداء <small>${esc(P.subj === 'all' ? 'الكلي' : P.subj)}</small></h4>
      <div class="pg-lvrows">${T.map(t => { const vals = t.d.students.map(s => sVal(t, s)).filter(v => v != null); const lv = t.d.levels.map(l => ({ ...l, n: vals.filter(v => (t.d.levels.find(x => v >= x.min - 1e-9) || t.d.levels[t.d.levels.length - 1]) === l).length })); return `<div class="pg-lvrow"><span><b>${esc(t.label)}</b><small>${esc(t.dateTxt)}</small></span><div class="nr-lvbar">${lv.map(l => l.n ? `<i style="flex:${l.n};background:${l.c}" title="${esc(l.t)}: ${l.n}"><b>${l.n}</b></i>` : '').join('')}</div></div>`; }).join('')}</div>
      <div class="nr-lvleg">${D.levels.map(l => `<span><i style="background:${l.c}"></i>${esc(l.t)}</span>`).join('')}</div></section>
    <section class="nr-card"><h4>المهارات: الأكثر تحسنًا والأكثر تراجعًا <small>${esc(T[0].label)} ← ${esc(T[T.length - 1].label)}</small></h4>${pgSkills(T)}</section>`;
}
function pgSkills(T) {
  const A = T[P.cmp === 'first' ? 0 : T.length - 2], Bt = T[T.length - 1];
  const rows = [];
  Bt.d.skills.forEach(g => {
    if (P.subj !== 'all' && normSj(g.s) !== normSj(P.subj)) return;
    const ga = A.d.skills.find(x => normSj(x.s) === normSj(g.s) && x.k === g.k); if (!ga) return;
    const b = mean(Bt.d.students.map(s => s.sk[g.id]).filter(v => v != null)), a = mean(A.d.students.map(s => s.sk[ga.id]).filter(v => v != null));
    if (a != null && b != null) rows.push({ g, a, b, d: b - a });
  });
  if (!rows.length) return '<p class="nr-hint">لا توجد مهارات مشتركة بين الاختبارين (تأكد من تسمية المهارات بالأسماء نفسها في نماذج الإجابة).</p>';
  rows.sort((x, y) => y.d - x.d);
  const li = r => `<li><span>${esc(r.g.s)} · ${esc(r.g.k)}</span><small>${r1(r.a)}% ← ${r1(r.b)}%</small>${dTag(r.d)}</li>`;
  return `<div class="nr-grid2"><div><h5 class="pg-h up">الأكثر تحسنًا</h5><ul class="pg-sk">${rows.filter(r => r.d > 0).slice(0, 6).map(li).join('') || '<li class="na">لا يوجد</li>'}</ul></div>
    <div><h5 class="pg-h down">الأكثر تراجعًا</h5><ul class="pg-sk">${rows.filter(r => r.d < 0).reverse().slice(0, 6).map(li).join('') || '<li class="na">لا يوجد</li>'}</ul></div></div>`;
}
function pgTable(rows, T, firstCol) {
  return `<div class="nr-twrap"><table class="nr-t pg-t"><thead><tr><th>${firstCol}</th>${T.map(t => `<th style="color:${t.color}">${esc(t.label)}<small>${esc(t.dateTxt)}</small></th>`).join('')}<th>الفرق ${cmpTxt()}</th><th>المنحنى</th><th>الاتجاه</th></tr></thead>
    <tbody>${rows.map(r => { const [a, b] = baseOf(r.vals), tr = trendOf(r.vals); return `<tr ${r.attr || ''}><td class="pg-nm">${r.name}${r.sub ? `<small>${r.sub}</small>` : ''}</td>${r.vals.map((v, i) => `<td class="c">${v == null ? '<span class="pg-na">غائب</span>' : `<b style="color:${levelOf(v)?.c}">${r1(v)}</b>`}</td>`).join('')}<td class="c">${dTag(dlt(a, b))}</td><td class="c">${spark(r.vals)}</td><td class="c"><span class="pg-tr ${tr.k}">${tr.t}</span></td></tr>`; }).join('')}</tbody></table></div>`;
}
function pgSections(T) {
  const secs = [...new Set(T.flatMap(t => t.d.sections))].sort((a, b) => +a - +b);
  const rows = secs.map(x => ({ name: 'فصل ' + esc(x), vals: T.map(t => gMean(t, t.d.students.filter(s => s.section === x))), passV: T.map(t => gPass(t, t.d.students.filter(s => s.section === x))) }));
  return `<section class="nr-card"><h4>متوسط الفصول عبر الاختبارات <small>${esc(P.subj === 'all' ? 'الكلي' : P.subj)}</small></h4>
      ${lineChart(lbls(T), rows.map((r, i) => ({ name: r.name.replace(/&[^;]+;/g, ''), color: SUBJ_COLORS.concat(TCOL)[i % 14], v: r.vals })), { values: secs.length <= 4 })}</section>
    <section class="nr-card"><h4>المتوسط %</h4>${pgTable(rows, T, 'الفصل')}</section>
    <section class="nr-card"><h4>نسبة الاجتياز %</h4>${pgTable(rows.map(r => ({ ...r, vals: r.passV })), T, 'الفصل')}</section>`;
}
function pgTeachers(T) {
  const L = T[T.length - 1];
  const list = L.d.teachers.filter(t => P.subj === 'all' || normSj(t.subj) === normSj(P.subj));
  if (!list.length) return '<div class="nr-empty">لا توجد بيانات معلمين لهذه المادة في الجدول المدرسي.</div>';
  const rows = list.map(t => ({ name: esc(t.name), sub: `${esc(t.subj)} · فصول ${t.secs.map(esc).join('، ')}`, vals: T.map(x => gMean(x, x.d.students.filter(s => t.secs.includes(s.section)), t.subj)), school: T.map(x => gMean(x, x.d.students, t.subj)) }));
  return `<p class="nr-hint">متوسط طلاب كل معلم في مادته، في الفصول التي يدرّسها حسب الجدول المدرسي الحالي.</p>
    <section class="nr-card"><h4>متوسط المعلمين عبر الاختبارات</h4>${lineChart(lbls(T), rows.map((r, i) => ({ name: r.name, color: SUBJ_COLORS.concat(TCOL)[i % 14], v: r.vals })), { values: rows.length <= 4 })}</section>
    <section class="nr-card"><h4>المتوسط % ومقارنته بمتوسط المدرسة في المادة</h4>${pgTable(rows.map(r => ({ ...r, sub: r.sub + ` · المدرسة: ${r.school.map(v => r1(v)).join(' ← ')}` })), T, 'المعلم')}</section>`;
}
function pgStudents(T) {
  const L = T[T.length - 1];
  const ids = [...new Set(T.flatMap(t => t.d.students.map(s => s.id)))];
  let rows = ids.map(id => {
    const ss = T.map(t => t.by.get(id)); const any = ss.slice().reverse().find(Boolean);
    const vals = T.map((t, i) => sVal(t, ss[i])), [a, b] = baseOf(vals);
    const pa = (() => { const k = P.cmp === 'first' ? 0 : T.length - 2; return ss[k] ? sPass(T[k], ss[k]) : null; })(), pb = ss[T.length - 1] ? sPass(L, ss[T.length - 1]) : null;
    return { id, s: any, vals, d: dlt(a, b), tr: trendOf(vals), pa, pb };
  }).filter(r => r.s && (V.sec === 'all' || r.s.section === V.sec));
  const q = (P.q || '').trim(); if (q) rows = rows.filter(r => r.s.name.includes(q));
  const F = { all: () => true, up: r => r.d != null && r.d >= 5, down: r => r.d != null && r.d <= -5, gain: r => r.pb === true && r.pa === false, lost: r => r.pb === false && r.pa === true, abs: r => r.vals.some(v => v == null) };
  const cnt = k => rows.filter(F[k]).length;
  const shown = rows.filter(F[P.filter] || F.all).sort((x, y) => P.filter === 'down' ? (x.d ?? 0) - (y.d ?? 0) : P.filter === 'up' ? (y.d ?? 0) - (x.d ?? 0) : (y.vals[y.vals.length - 1] ?? -1) - (x.vals[x.vals.length - 1] ?? -1));
  return `<div class="nr-sbar"><input type="search" id="pg-q" placeholder="ابحث باسم الطالب..." value="${esc(P.q || '')}">
      <div class="nr-chips">${[['all', 'الكل'], ['up', '▲ تحسّنوا'], ['down', '▼ تراجعوا'], ['gain', 'أصبحوا مجتازين'], ['lost', 'فقدوا الاجتياز'], ['abs', 'غابوا عن اختبار']].map(([k, l]) => `<button type="button" data-pfilter="${k}" class="${P.filter === k ? 'on' : ''}">${l} <i>${cnt(k)}</i></button>`).join('')}</div></div>
    ${pgTable(shown.map(r => ({ name: `<button type="button" class="pg-sbtn" data-pst="${esc(r.id)}">${esc(r.s.name)}</button>`, sub: `فصل ${esc(r.s.section)}${r.pb === true && r.pa === false ? ' · <b class="pg-g">أصبح مجتازًا</b>' : r.pb === false && r.pa === true ? ' · <b class="pg-l">فقد الاجتياز</b>' : ''}`, vals: r.vals })), T, `الطالب <small>(${shown.length})</small>`)}
    ${P.st ? pgStudentCard(T, P.st) : ''}`;
}
function pgStudentCard(T, id) {
  const ss = T.map(t => t.by.get(id)), s = ss.slice().reverse().find(Boolean); if (!s) return '';
  const subs = subjNames();
  return `<div class="nr-modal pg-modal" data-pclose><div class="nr-modal-b" onclick="event.stopPropagation()">
    <header><b>${esc(s.name)}</b><span>فصل ${esc(s.section)}</span><button type="button" class="nr-x" data-pclose aria-label="إغلاق">✕</button></header>
    ${lineChart(lbls(T), [...subs.map((sj, i) => ({ name: sj, color: SUBJ_COLORS[i % SUBJ_COLORS.length], v: T.map((t, k) => sVal(t, ss[k], sj)) })), { name: 'الكلي', color: '#0F2447', dash: true, w: 3, v: T.map((t, k) => sVal(t, ss[k], 'all')) }], { ref: D.passPct, label: 'تطور الطالب' })}
    <div class="nr-twrap"><table class="nr-t pg-t"><thead><tr><th>المادة</th>${T.map(t => `<th>${esc(t.label)}<small>${esc(t.dateTxt)}</small></th>`).join('')}<th>الفرق</th></tr></thead>
      <tbody>${['all', ...subs].map(sj => { const vals = T.map((t, k) => sVal(t, ss[k], sj)), [a, b] = baseOf(vals); return `<tr><td class="pg-nm">${sj === 'all' ? 'الكلي' : esc(sj)}</td>${vals.map((v, k) => `<td class="c">${v == null ? '<span class="pg-na">غائب</span>' : `<b style="color:${levelOf(v)?.c}">${r1(v)}</b>${sPass(T[k], ss[k], sj) ? ' ✓' : ''}`}</td>`).join('')}<td class="c">${dTag(dlt(a, b))}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="nr-hint">✓ = اجتاز المادة في ذلك الاختبار · الخط المتقطع الأحمر = حد الاجتياز.</p></div></div>`;
}
function bindProgress(ov) {
  ov.querySelectorAll('[data-ptest]').forEach(b => b.onclick = () => { const id = b.dataset.ptest; P.off.has(id) ? P.off.delete(id) : P.off.add(id); draw(); });
  ov.querySelectorAll('[data-psubj]').forEach(b => b.onclick = () => { P.subj = b.dataset.psubj; draw(); });
  ov.querySelectorAll('[data-pcmp]').forEach(b => b.onclick = () => { P.cmp = b.dataset.pcmp; draw(); });
  ov.querySelectorAll('[data-pview]').forEach(b => b.onclick = () => { P.view = b.dataset.pview; P.st = null; draw(); });
  ov.querySelectorAll('[data-pfilter]').forEach(b => b.onclick = () => { P.filter = b.dataset.pfilter; draw(); });
  ov.querySelectorAll('[data-pst]').forEach(b => b.onclick = () => { P.st = b.dataset.pst; draw(); });
  ov.querySelectorAll('[data-pclose]').forEach(b => b.onclick = e => { if (e.target === b) { P.st = null; draw(); } });
  const q = ov.querySelector('#pg-q'); if (q) q.oninput = () => { P.q = q.value; const pos = q.selectionStart; draw(); const n = ov.querySelector('#pg-q'); n.focus(); n.setSelectionRange(pos, pos); };
}

/* ---------- الطباعة ---------- */
function docHtml(title, body, paged, pdf) {
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(title)}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&family=Tajawal:wght@500;700;800;900&display=swap" rel="stylesheet">
    <style>${NR_CSS}${CERT_CSS}
    @page{ size:A4; margin:10mm; } body{ margin:0; background:#fff; font-family:'IBM Plex Sans Arabic',Tahoma,sans-serif; }
    .nr-print{ padding:0; height:auto; display:block; } .nr-btn,.nr-x,#nr-print-teacher,#nr-pdf-teacher{ display:none !important; } .nr-more summary{ display:none; }
    .nr-certp{ break-after:page; } .nr-certp:last-child{ break-after:auto; } .nr-certp .nc{ border:0; } .nr-page{ break-after:page; } .nr-page:last-child{ break-after:auto; }
    .nr-card,.nr-subj,.nr-tcard,.nr-cert-s,tr{ break-inside:avoid; } .nr-twrap{ overflow:visible; }
    ${pdf ? `html,body{ width:${pdf}px; } .nr-print{ width:${pdf}px; box-sizing:border-box; } .nr-pblock{ padding:${paged ? '28px 30px' : '34px 38px'}; box-sizing:border-box; width:${pdf}px; background:#fff; }` : ''}
    *{ -webkit-print-color-adjust:exact; print-color-adjust:exact; }</style></head>
    <body><div class="nr nr-print">${paged ? '' : `<header class="nr-phead">${printLogo() ? `<img src="${esc(printLogo())}" alt="">` : ''}<div><b>${esc(printOrgName())}</b><span>تقرير نافس · ${esc(title.replace(/^تقرير نافس - /, ''))} · ${esc(D.gradeTxt)}${V.sec !== 'all' && V.tab !== 'teachers' ? ' · فصل ' + esc(V.sec) : ''}</span></div></header>`}${body}</div>
    ${pdf ? '' : '<script>window.onload=()=>setTimeout(()=>window.print(),600)<\/script>'}</body></html>`;
}
function printDoc(title, body, paged = false, mode = 'print') {
  if (mode === 'pdf') return savePdf(title, body, paged);
  const w = window.open('', '_blank');
  if (!w) { alert('اسمح بالنوافذ المنبثقة للطباعة'); return; }
  w.document.open(); w.document.write(docHtml(title, body, paged, false)); w.document.close();
}

/* ---------- تنزيل PDF: تصوير المحتوى وتقسيمه إلى صفحات A4 عند حدود العناصر ---------- */
const LIBS = { html2canvas: 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js' };
const loadLib = k => new Promise((res, rej) => { const s = document.createElement('script'); s.src = LIBS[k]; s.onload = res; s.onerror = () => rej(new Error('تعذر تحميل مكتبة ' + k)); document.head.appendChild(s); });
function busy(text) {
  let el = document.getElementById('nr-busy');
  if (text == null) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'nr-busy'; el.className = 'nr-busy'; (document.getElementById('nr-ov') || document.body).appendChild(el); }
  el.innerHTML = `<div><span class="nr-spin"></span><b>${esc(text)}</b></div>`;
}
// ملف PDF مستقل لكل معلم، مجمّعة في ملف مضغوط واحد
async function saveTeachersZip() {
  if (!D.teachers.length) return;
  const fname = x => String(x).replace(/[\\/:*?"<>|]/g, '-').trim();
  try {
    const JSZip = await loadJSZip();
    const zip = new JSZip(), used = new Set();
    for (let i = 0; i < D.teachers.length; i++) {
      const t = D.teachers[i];
      const blob = await savePdf('تقرير المعلم - ' + t.name, teacherDetail(t, true), false, { blob: true, label: `جارٍ تجهيز تقارير المعلمين... ${i + 1} من ${D.teachers.length}` });
      let n = fname(`${t.name} - ${t.subj}`), k = 2; while (used.has(n)) n = fname(`${t.name} - ${t.subj} (${k++})`); used.add(n);
      zip.file(n + '.pdf', blob);
    }
    busy('جارٍ ضغط الملفات...');
    const out = await zip.generateAsync({ type: 'blob' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(out); a.download = fname('تقارير معلمي نافس - ' + (gradeLabels[D.rep.grade_level] || D.rep.grade_level || '')) + '.zip';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch (e) { console.error(e); alert('تعذر تجهيز ملفات المعلمين: ' + (e.message || e)); }
  finally { busy(null); }
}
async function savePdf(title, body, paged, opt = {}) {
  busy(opt.label || 'جارٍ تجهيز ملف PDF...');
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;top:0;left:0;width:794px;height:1123px;border:0;opacity:0;pointer-events:none;z-index:-1;';
  document.body.appendChild(iframe);
  try {
    if (!window.html2canvas) await loadLib('html2canvas');
    if (!window.jspdf) await loadLib('jspdf');
    const idoc = iframe.contentDocument;
    const W = paged ? 794 : 1040; iframe.style.width = W + 'px';
    idoc.open(); idoc.write(docHtml(title, body, paged, W)); idoc.close();
    await new Promise(r => { if (idoc.readyState === 'complete') r(); else iframe.onload = r; });
    if (idoc.fonts && idoc.fonts.ready) await idoc.fonts.ready;
    await Promise.all([...idoc.images].map(img => (img.complete ? null : new Promise(r => { img.onload = img.onerror = r; }))));
    // كل شهادة أو تقرير معلم صفحة مستقلة، وإلا فالمحتوى كله كتلة واحدة تُقسَّم
    const root = idoc.querySelector('.nr-print');
    let blocks = paged ? [...root.querySelectorAll(':scope > .nr-certp, :scope > .nr-page')] : [];
    if (!blocks.length) { const w = idoc.createElement('div'); w.className = 'nr-pblock'; while (root.firstChild) w.appendChild(root.firstChild); root.appendChild(w); blocks = [w]; }
    else blocks.forEach(b => b.classList.add('nr-pblock'));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    const PW = 210, PH = 297, scale = paged ? (blocks.length > 40 ? 1.3 : 1.6) : 2, q = paged ? 0.82 : 0.9;
    let first = true;
    for (let bi = 0; bi < blocks.length; bi++) {
      if (blocks.length > 1 && !opt.blob) busy(`جارٍ تجهيز ملف PDF... ${bi + 1} من ${blocks.length}`);
      const el = blocks[bi], rect = el.getBoundingClientRect();
      const canvas = await window.html2canvas(el, { scale, useCORS: true, backgroundColor: '#ffffff', logging: false, windowWidth: W, windowHeight: Math.max(1123, el.scrollHeight) });
      const pxPerMm = canvas.width / PW, pageH = Math.floor(PH * pxPerMm);
      // نقاط القطع المفضلة: بدايات البطاقات والصفوف حتى لا يُقص عنصر في منتصفه
      const tops = [...el.querySelectorAll('.nr-card, .nr-subj, .nr-kpi, .nr-th, .nr-tk, .nr-ins li, tr, .nc-sj, .nc-an, .nc-leg, h4, .nr-grid2 > *')]
        .map(x => Math.round((x.getBoundingClientRect().top - rect.top) * scale)).filter(t => t > 0).sort((a, b) => a - b);
      let start = 0;
      while (start < canvas.height - 2) {
        let end = Math.min(canvas.height, start + pageH);
        if (end < canvas.height) { const c = tops.filter(t => t > start + pageH * 0.45 && t <= end).pop(); if (c) end = c; }
        const slice = document.createElement('canvas'); slice.width = canvas.width; slice.height = end - start;
        const ctx = slice.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, slice.width, slice.height); ctx.drawImage(canvas, 0, start, canvas.width, end - start, 0, 0, canvas.width, end - start);
        if (!first) pdf.addPage(); first = false;
        pdf.addImage(slice.toDataURL('image/jpeg', q), 'JPEG', 0, 0, PW, (end - start) / pxPerMm, undefined, 'FAST');
        start = end;
      }
    }
    if (opt.blob) return pdf.output('blob');
    pdf.save(title.replace(/[\\/:*?"<>|]/g, '-') + '.pdf');
  } catch (e) { console.error(e); if (opt.blob) throw e; alert('تعذر إنشاء ملف PDF: ' + (e.message || e)); }
  finally { iframe.remove(); if (!opt.blob) busy(null); }
}

/* ---------- التنسيق ---------- */
function injectCss() { if (document.getElementById('nr-css')) return; const s = document.createElement('style'); s.id = 'nr-css'; s.textContent = NR_CSS + CERT_CSS; document.head.appendChild(s); }
const NR_CSS = `
.nr-ov{ position:fixed; inset:0; z-index:9000; background:#F4F6FB; overflow:hidden; }
.nr-load.in{ position:static; padding:60px 0; }
.pg-tests{ display:flex; gap:10px; overflow-x:auto; padding:2px 2px 8px; margin-bottom:12px; }
.pg-test{ flex:0 0 auto; display:flex; align-items:center; gap:10px; border:2px solid #E3E8F0; background:#fff; border-radius:14px; padding:9px 12px; cursor:pointer; font:inherit; text-align:start; opacity:.55; transition:.15s; }
.pg-test.on{ opacity:1; border-color:var(--tc); box-shadow:0 4px 14px rgba(15,36,71,.08); }
.pg-test i{ font-style:normal; width:30px; height:30px; border-radius:50%; background:var(--tc); color:#fff; display:grid; place-items:center; font-weight:900; }
.pg-test b{ display:block; font-size:13.5px; color:#0F2447; } .pg-test small{ font-size:11.5px; color:#6B7684; } .pg-test em{ font-style:normal; font-weight:900; color:var(--tc); font-size:15px; margin-inline-start:6px; }
.pg-test.cur{ position:relative; } .pg-test.cur::after{ content:'الحالي'; position:absolute; top:-8px; inset-inline-end:10px; background:#0F2447; color:#fff; font-size:10px; border-radius:6px; padding:0 6px; }
.pg-bar{ display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:10px; }
.pg-views{ display:flex; gap:4px; background:#E9EEF6; border-radius:12px; padding:4px; width:fit-content; margin-bottom:14px; }
.pg-views button{ border:0; background:none; font:inherit; font-weight:800; font-size:13.5px; padding:7px 16px; border-radius:9px; cursor:pointer; color:#475467; }
.pg-views button.on{ background:#fff; color:#0F2447; box-shadow:0 2px 6px rgba(15,36,71,.1); }
.pg-kpis{ display:grid; grid-template-columns:repeat(6,1fr); gap:10px; margin-bottom:14px; }
.pg-k{ background:#fff; border:1px solid #E6EBF2; border-radius:14px; padding:12px; display:grid; gap:2px; }
.pg-k span{ font-size:12px; color:#6B7684; font-weight:700; } .pg-k b{ font-size:24px; font-weight:900; color:#0F2447; font-family:'Tajawal',sans-serif; } .pg-k small{ font-size:11px; color:#98A2B3; }
.pg-k.up b{ color:#2B8A3E; } .pg-k.down b{ color:#C92A2A; }
.pg-d{ font-weight:900; font-size:12.5px; white-space:nowrap; } .pg-d.up{ color:#2B8A3E; } .pg-d.down{ color:#C92A2A; } .pg-d.eq,.pg-d.na,.pg-na{ color:#98A2B3; font-size:12px; }
.pg-leg{ display:flex; flex-wrap:wrap; gap:6px 16px; justify-content:center; font-size:12.5px; font-weight:700; color:#344054; margin-top:4px; }
.pg-leg i{ display:inline-block; width:12px; height:12px; border-radius:3px; margin-inline-end:5px; vertical-align:-1px; }
.pg-lvrows{ display:grid; gap:8px; } .pg-lvrow{ display:grid; grid-template-columns:120px 1fr; gap:10px; align-items:center; } .pg-lvrow small{ display:block; color:#6B7684; font-size:11px; }
.pg-h{ margin:0 0 8px; font-size:14px; } .pg-h.up{ color:#2B8A3E; } .pg-h.down{ color:#C92A2A; }
.pg-sk{ list-style:none; margin:0; padding:0; display:grid; gap:6px; } .pg-sk li{ display:grid; grid-template-columns:1fr auto auto; gap:10px; align-items:center; background:#F8FAFC; border-radius:10px; padding:7px 10px; font-size:13px; } .pg-sk small{ color:#6B7684; } .pg-sk li.na{ display:block; color:#98A2B3; }
.pg-t th small{ display:block; font-weight:500; font-size:10.5px; opacity:.8; } .pg-t td.c{ text-align:center; } .pg-nm small{ display:block; color:#6B7684; font-size:11.5px; }
.pg-spark{ display:block; margin:auto; }
.pg-tr{ font-size:11.5px; font-weight:800; border-radius:20px; padding:2px 9px; white-space:nowrap; } .pg-tr.up,.pg-tr.up2{ background:#EBFBEE; color:#2B8A3E; } .pg-tr.down,.pg-tr.down2{ background:#FFF5F5; color:#C92A2A; } .pg-tr.flat{ background:#F1F3F5; color:#495057; } .pg-tr.na{ color:#98A2B3; } .pg-tr.up2::before{ content:'⇈ '; } .pg-tr.down2::before{ content:'⇊ '; }
.pg-sbtn{ border:0; background:none; font:inherit; font-weight:800; color:#1971C2; cursor:pointer; padding:0; text-align:start; }
.pg-g{ color:#2B8A3E; } .pg-l{ color:#C92A2A; }
.pg-modal .nr-modal-b{ max-width:860px; background:#fff; border-radius:18px; padding:16px 18px; height:fit-content; box-shadow:0 20px 50px rgba(10,24,48,.3); }
.pg-modal header{ display:flex; align-items:center; gap:10px; margin-bottom:8px; } .pg-modal header b{ font-size:17px; color:#0F2447; } .pg-modal header span{ color:#6B7684; font-size:13px; flex:1; }
.pg-test,.pg-views button,.pg-sbtn{ width:auto; margin:0; }
@media (max-width:900px){ .pg-kpis{ grid-template-columns:repeat(2,1fr); } .pg-lvrow{ grid-template-columns:1fr; } }
.nr-ov.hidden{ display:none; } body.nr-lock{ overflow:hidden; }
.nr-load{ display:flex; flex-direction:column; align-items:center; justify-content:center; height:100%; gap:12px; color:#475467; font-weight:700; }
.nr{ display:flex; flex-direction:column; height:100%; color:#14233A; }
.nr-top{ position:relative; background:radial-gradient(120% 140% at 100% 0%,#24508F 0%,#0F2447 55%,#0A1830 100%); color:#fff; padding:16px 22px 0; display:grid; grid-template-columns:1fr auto; gap:10px 16px; overflow:hidden; }
.nr-top::after{ content:''; position:absolute; left:-60px; top:-80px; width:260px; height:260px; border-radius:50%; background:radial-gradient(circle,rgba(12,166,120,.35),transparent 70%); pointer-events:none; }
.nr-ttl{ display:flex; align-items:center; gap:14px; } .nr-ttl h2{ margin:0; font-size:20px; font-weight:900; } .nr-ttl p{ margin:3px 0 0; color:#B9C8E2; font-size:12.5px; }
.nr-badge{ background:linear-gradient(135deg,#0CA678,#3B5BDB); border-radius:14px; padding:10px 14px; font-weight:900; font-size:15px; box-shadow:0 6px 18px rgba(12,166,120,.35); }
.nr-acts{ display:flex; gap:8px; align-items:center; z-index:1; }
.nr-tabs{ grid-column:1/-1; display:flex; gap:4px; overflow-x:auto; z-index:1; }
.nr-tabs button{ border:0; background:none; color:#C8D6EE; font:inherit; font-weight:800; font-size:14px; padding:11px 16px; border-radius:12px 12px 0 0; cursor:pointer; white-space:nowrap; width:auto; margin:0; }
.nr-tabs button.on{ background:#F4F6FB; color:#0F2447; }
.nr-x{ width:38px; height:38px; margin:0; border-radius:11px; border:0; background:rgba(255,255,255,.14); color:#fff; font-size:16px; cursor:pointer; }
.nr-btn{ width:auto; margin:0; border:0; background:#0F2447; color:#fff; font:inherit; font-weight:800; font-size:13px; padding:9px 14px; border-radius:11px; cursor:pointer; white-space:nowrap; }
.nr-top .nr-btn.ghost{ background:rgba(255,255,255,.14); }
.nr-btn.ghost{ background:#EEF2F8; color:#0F2447; } .nr-btn.pdf{ background:#C92A2A; color:#fff; } .nr-top .nr-btn.pdf{ background:#E03131; }
.nr-busy{ position:fixed; inset:0; z-index:9800; background:rgba(10,24,48,.45); display:grid; place-items:center; } .nr-busy > div{ display:flex; align-items:center; gap:12px; background:#fff; border-radius:16px; padding:16px 22px; box-shadow:0 20px 50px rgba(0,0,0,.25); } .nr-spin{ width:20px; height:20px; border-radius:50%; border:3px solid #DCE3EE; border-top-color:#C92A2A; animation:nrSpin .8s linear infinite; } @keyframes nrSpin{ to{ transform:rotate(360deg); } } .nr-btn.sm{ padding:5px 10px; font-size:12px; border-radius:9px; } .nr-btn:disabled{ opacity:.4; cursor:default; }
.nr-secs{ display:flex; gap:6px; align-items:center; flex-wrap:wrap; padding:12px 22px 0; }
.nr-secs span{ font-size:12px; font-weight:800; color:#667085; }
.nr-secs button,.nr-chips button{ width:auto; margin:0; border:1px solid #DCE3EE; background:#fff; color:#344054; font:inherit; font-size:12.5px; font-weight:800; padding:6px 12px; border-radius:99px; cursor:pointer; }
.nr-secs button.on{ background:#0F2447; color:#fff; border-color:#0F2447; }
.nr-chips{ display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px; }
.nr-chips button i{ font-style:normal; background:#F2F4F7; border-radius:99px; padding:0 7px; margin-inline-start:4px; font-size:11px; }
.nr-chips button.on{ background:var(--sc,#0F2447); color:#fff; border-color:var(--sc,#0F2447); } .nr-chips button.on i{ background:rgba(255,255,255,.22); }
.nr-main{ flex:1; overflow:auto; padding:16px 22px 40px; }
.nr-hero{ display:grid; grid-template-columns:auto 1fr; gap:14px; margin-bottom:14px; }
.nr-kpis{ display:grid; grid-template-columns:repeat(4,1fr); gap:12px; }
.nr-kpi{ background:#fff; border:1px solid #E4E9F2; border-radius:18px; padding:14px 16px; display:flex; flex-direction:column; gap:4px; justify-content:center; box-shadow:0 1px 2px rgba(16,24,40,.04); }
.nr-kpi span{ font-size:12px; color:#667085; font-weight:800; } .nr-kpi b{ font-size:26px; font-weight:900; color:#0F2447; line-height:1.1; } .nr-kpi small{ color:#667085; font-size:11.5px; }
.nr-kpi.big{ align-items:center; padding:12px 20px; background:linear-gradient(160deg,#fff,#F1F5FD); }
.nr-kpi.ok b{ color:#2B8A3E; } .nr-kpi.warn b{ color:#C2410C; }
.nr-subjs{ display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:12px; margin-bottom:14px; }
.nr-subj{ background:#fff; border:1px solid #E4E9F2; border-radius:20px; padding:14px 16px; border-top:5px solid var(--sc); }
.nr-subj header h3{ margin:0; font-size:17px; color:var(--sc); } .nr-subj header small{ color:#667085; font-size:11.5px; }
.nr-subj-b{ display:flex; align-items:center; gap:12px; margin:8px 0; }
.nr-subj-n{ display:grid; gap:6px; flex:1; } .nr-subj-n div{ display:flex; align-items:baseline; gap:8px; } .nr-subj-n b{ font-size:17px; font-weight:900; min-width:56px; } .nr-subj-n span{ font-size:11.5px; color:#667085; }
.nr-lvbar{ display:flex; height:22px; border-radius:8px; overflow:hidden; background:#F2F4F7; }
.nr-lvbar i{ display:flex; align-items:center; justify-content:center; min-width:18px; } .nr-lvbar b{ color:#fff; font-size:11px; font-weight:900; }
.nr-lvleg{ display:flex; flex-wrap:wrap; gap:4px 12px; margin-top:7px; font-size:11.5px; color:#475467; } .nr-lvleg i,.nr-leg i{ display:inline-block; width:10px; height:10px; border-radius:3px; margin-inline-end:4px; vertical-align:-1px; }
.nr-grid2{ display:grid; grid-template-columns:1.25fr 1fr; gap:12px; margin-bottom:14px; }
.nr-card{ background:#fff; border:1px solid #E4E9F2; border-radius:20px; padding:14px 16px; margin-bottom:14px; }
.nr-grid2 .nr-card{ margin-bottom:0; }
.nr-card h4{ margin:0 0 10px; font-size:15px; font-weight:900; } .nr-card h4 small{ font-weight:600; color:#667085; font-size:11.5px; margin-inline-start:6px; }
.nr-svg{ width:100%; height:auto; max-height:300px; display:block; font-family:inherit; direction:ltr; } .nr-svg text,.nr-ring text{ direction:rtl; unicode-bidi:plaintext; }
.nr-more summary{ cursor:pointer; font-weight:800; color:#1971C2; font-size:13px; padding:4px 0; }
.nr-ins{ margin:0; padding:0; list-style:none; display:grid; gap:8px; }
.nr-ins li{ position:relative; padding:9px 12px 9px 12px; padding-inline-start:30px; background:#F7F9FC; border-radius:12px; font-size:13px; line-height:1.75; }
.nr-ins li::before{ content:'◆'; position:absolute; inset-inline-start:11px; top:9px; color:#0CA678; font-size:11px; }
.nr-leg{ display:flex; gap:14px; flex-wrap:wrap; font-size:12px; color:#475467; margin-top:8px; }
.nr-twrap{ overflow-x:auto; margin-top:10px; }
.nr-t{ width:100%; border-collapse:separate; border-spacing:0; font-size:13px; }
.nr-t th{ background:#F5F7FB; color:#475467; font-weight:800; font-size:12px; padding:8px 10px; text-align:right; white-space:nowrap; border-bottom:1px solid #E4E9F2; }
.nr-t th small{ display:block; font-weight:600; color:#98A2B3; font-size:10.5px; }
.nr-t td{ padding:8px 10px; border-bottom:1px solid #F0F2F6; vertical-align:middle; }
.nr-t tr.flag td{ background:#FFF8F1; } .nr-t tr.near td{ background:#FFFBEB; }
.nr-q{ color:#667085; font-size:12px; }
.nr-skcols{ display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:18px; } .nr-skcols h5{ margin:0 0 8px; font-size:14px; }
.nr-hb{ display:grid; gap:7px; }
.nr-hb-r{ display:grid; grid-template-columns:minmax(110px,190px) 1fr 52px; align-items:center; gap:8px; font-size:12.5px; }
.nr-hb-r:has(.nr-hb-l:empty){ grid-template-columns:1fr 52px; } .nr-hb-l:empty{ display:none; }
.nr-hb-l{ font-weight:700; max-width:190px; } .nr-hb-l small{ color:#98A2B3; font-weight:600; }
.nr-hb-r > small{ grid-column:1/-1; color:#667085; font-size:11px; margin-top:-4px; }
.nr-hb-t{ position:relative; height:12px; background:#EEF2F7; border-radius:99px; overflow:visible; }
.nr-hb-t i{ position:absolute; inset-block:0; right:0; border-radius:99px; }
.nr-hb-t em{ position:absolute; top:-4px; width:3px; height:20px; background:#0F2447; border-radius:2px; transform:translateX(50%); }
.nr-hb-r b{ font-weight:900; text-align:left; }
.nr-lv{ display:inline-block; font-size:11px; font-weight:900; color:var(--c); background:var(--b); border:1px solid rgba(15,36,71,.08); border-radius:99px; padding:2px 9px; white-space:nowrap; }
.nr-key{ display:inline-block; min-width:24px; text-align:center; background:#E7F5FF; color:#1971C2; font-weight:900; border-radius:7px; padding:1px 6px; }
.nr-dist{ display:flex; gap:4px; flex-wrap:wrap; } .nr-dist span{ font-size:11px; background:#F2F4F7; border-radius:7px; padding:2px 6px; color:#475467; } .nr-dist span b{ margin-inline-end:3px; }
.nr-dist span.k{ background:#EBFBEE; color:#2B8A3E; } .nr-dist span.bl{ background:#fff; border:1px dashed #D0D5DD; }
.nr-flag{ font-style:normal; color:#C2410C; }
.nr-sbar{ display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:12px; }
.nr-sbar input,.nr-sbar select{ width:auto; margin:0; font:inherit; font-size:13px; padding:9px 12px; border-radius:11px; border:1px solid #D0D5DD; background:#fff; }
.nr-sbar input{ flex:1; min-width:200px; } .nr-hint{ margin:0; flex:1; color:#667085; font-size:13px; }
.nr-st .nr-rk{ font-weight:900; color:#98A2B3; } .nr-sc{ font-weight:900; } .nr-sc.ok{ color:#2B8A3E; } .nr-sc.no{ color:#C92A2A; }
.nr-ps{ display:inline-flex; flex-direction:column; font-size:12px; font-weight:900; border-radius:9px; padding:3px 9px; }
.nr-ps.yes{ background:#EBFBEE; color:#2B8A3E; } .nr-ps.no{ background:#FFF5F5; color:#C92A2A; } .nr-ps small{ font-weight:600; font-size:10.5px; }
.nr-empty{ padding:30px; text-align:center; color:#667085; }
.nr-modal{ position:absolute; inset:0; background:rgba(10,24,48,.55); backdrop-filter:blur(3px); display:flex; justify-content:center; overflow:auto; padding:18px 10px; z-index:2; }
.nr-modal-b{ width:min(860px,100%); } .nr-modal-b .nc{ box-shadow:0 20px 50px rgba(10,24,48,.3); }
#nr-pass{ background:rgba(255,255,255,.14); color:#fff; border:1px solid rgba(255,255,255,.45); }
#nr-pass:hover{ background:rgba(255,255,255,.24); }
.nr-pe{ width:min(520px,100%); align-self:flex-start; margin-top:40px; background:#fff; border-radius:16px; padding:16px 18px; box-shadow:0 20px 50px rgba(10,24,48,.3); }
.nr-pe header{ display:flex; align-items:center; justify-content:space-between; gap:10px; }
.nr-pe h3{ margin:0; font-size:17px; color:#0F2447; }
.nr-pe-p{ font-size:13px; color:#5B6575; line-height:1.8; margin:8px 0 12px; }
.nr-pe-rows{ display:flex; flex-direction:column; gap:8px; }
.nr-pe-row{ display:grid; grid-template-columns:1fr auto 64px; align-items:center; gap:10px; border:1px solid #E3E8EF; border-radius:12px; padding:9px 12px; margin:0; }
.nr-pe-row b{ font-size:14px; }
.nr-pe-in{ display:flex; align-items:center; gap:6px; }
.nr-pe-in input{ width:84px; margin:0; padding:7px 8px; text-align:center; font-size:15px; font-weight:700; }
.nr-pe-in small{ font-size:12px; color:#5B6575; white-space:nowrap; }
.nr-pe-row em{ font-style:normal; font-weight:800; color:#1971C2; text-align:center; }
.nr-pe-all{ display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-top:12px; padding:10px 12px; background:#F5F7FA; border-radius:12px; font-size:13px; color:#3A4558; }
.nr-pe-all input{ width:96px; margin:0; padding:6px 8px; text-align:center; }
.nr-pe-err{ color:#C92A2A; font-size:13px; min-height:18px; margin:8px 0 0; }
.nr-pe footer{ display:flex; justify-content:flex-end; gap:8px; margin-top:6px; }
.nr-toast{ position:absolute; bottom:22px; left:50%; transform:translateX(-50%); background:#0F2447; color:#fff; padding:11px 18px; border-radius:12px; font-size:13.5px; z-index:20; box-shadow:0 10px 30px rgba(10,24,48,.3); max-width:92%; text-align:center; }
.nr-modal-t{ display:flex; gap:8px; align-items:center; margin-bottom:10px; color:#fff; font-weight:800; }
.nr-modal-t span{ flex:1; text-align:center; } .nr-modal-t .nr-x{ background:rgba(255,255,255,.2); }
.nr-cert{ position:relative; background:#fff; border-radius:22px; padding:20px 22px; box-shadow:0 20px 50px rgba(10,24,48,.25); overflow:hidden; }
.nr-cert::before{ content:''; position:absolute; inset:0 0 auto 0; height:7px; background:linear-gradient(90deg,#3B5BDB,#0CA678,#E8590C); }
.nr-cert-h{ display:flex; align-items:center; gap:12px; border-bottom:1px solid #EEF2F7; padding-bottom:12px; }
.nr-cert-h img{ height:52px; } .nr-cert-org{ flex:1; display:flex; flex-direction:column; }
.nr-cert-h b{ font-size:15px; } .nr-cert-h span{ font-size:18px; font-weight:900; color:#0F2447; }
.nr-cert-st{ font-weight:900; font-size:15px; padding:9px 16px; border-radius:14px; } .nr-cert-st.yes{ background:#EBFBEE; color:#2B8A3E; border:1.5px solid #8CE99A; } .nr-cert-st.no{ background:#FFF5F5; color:#C92A2A; border:1.5px solid #FFA8A8; }
.nr-cert-who{ display:grid; grid-template-columns:2fr 1.2fr 1.2fr; gap:10px; margin:12px 0; }
.nr-cert-who div{ background:#F7F9FC; border-radius:12px; padding:8px 12px; } .nr-cert-who small{ display:block; color:#667085; font-size:11px; font-weight:700; } .nr-cert-who b{ font-size:14px; }
.nr-cert-tot{ display:flex; align-items:center; gap:16px; background:linear-gradient(135deg,#F1F5FD,#F2FBF7); border-radius:16px; padding:8px 16px; margin-bottom:12px; }
.nr-cert-tot > div{ display:flex; flex-direction:column; gap:6px; align-items:flex-start; } .nr-cert-tot b{ font-size:30px; font-weight:900; } .nr-cert-tot b small{ font-size:15px; color:#667085; } .nr-cert-tot span{ font-size:12px; color:#667085; }
.nr-cert-subjs{ display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:10px; }
.nr-cert-s{ border:1px solid #E4E9F2; border-radius:16px; padding:10px 12px; border-top:4px solid var(--sc); }
.nr-cert-s header{ display:flex; align-items:center; gap:8px; } .nr-cert-s header > b{ flex:1; color:var(--sc); font-size:15px; }
.nr-cert-sc{ font-weight:900; font-size:17px; } .nr-cert-sc small{ font-size:11px; color:#667085; }
.nr-cert-bar{ position:relative; height:10px; background:#EEF2F7; border-radius:99px; margin:8px 0; } .nr-cert-bar i{ position:absolute; inset-block:0; right:0; background:var(--sc); border-radius:99px; } .nr-cert-bar em{ position:absolute; top:-4px; width:2px; height:18px; background:#C92A2A; }
.nr-cert-s table{ width:100%; border-collapse:collapse; font-size:11.5px; } .nr-cert-s td{ padding:4px 2px; border-top:1px solid #F2F4F7; } .nr-cert-s td:first-child{ font-weight:700; }
.nr-mini{ height:7px; background:#EEF2F7; border-radius:99px; overflow:hidden; min-width:50px; } .nr-mini i{ display:block; height:100%; border-radius:99px; }
.nr-cert-an{ margin-top:12px; background:#F7F9FC; border-radius:16px; padding:10px 14px; } .nr-cert-an h5{ margin:0 0 6px; font-size:14px; } .nr-cert-an ul{ margin:0; padding-inline-start:18px; font-size:12.5px; line-height:1.9; }
.nr-cert-f{ display:flex; justify-content:space-between; gap:12px; margin-top:16px; font-size:12px; color:#475467; text-align:center; } .nr-cert-f div{ flex:1; } .nr-cert-f i{ display:block; border-bottom:1px solid #98A2B3; height:26px; }
.nr-tcards{ display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:10px; }
.nr-tcard{ width:auto; margin:0; text-align:right; border:1.5px solid #E4E9F2; background:#fff; border-radius:16px; padding:12px 14px; cursor:pointer; font:inherit; display:flex; flex-direction:column; gap:6px; transition:transform .15s,box-shadow .15s; }
.nr-tcard:hover{ transform:translateY(-2px); box-shadow:0 8px 20px rgba(16,24,40,.08); } .nr-tcard.on{ border-color:var(--sc); box-shadow:0 0 0 3px rgba(15,36,71,.12); }
.nr-tcard > b{ font-size:15px; color:#0F2447; } .nr-tcard > small{ color:#667085; font-size:11.5px; }
.nr-tcard-n{ display:flex; gap:10px; } .nr-tcard-n span{ display:flex; flex-direction:column; font-size:11px; color:#667085; } .nr-tcard-n b{ font-size:16px; color:#0F2447; } .nr-tcard-n .up b{ color:#2B8A3E; } .nr-tcard-n .down b{ color:#C92A2A; }
.nr-tdetail{ margin-top:6px; }
.nr-th{ display:flex; align-items:center; gap:12px; background:linear-gradient(135deg,#F2F6FD,#fff); border:1px solid #E4E9F2; border-inline-start:6px solid var(--sc); border-radius:18px; padding:12px 16px; margin-bottom:12px; }
.nr-th > div{ flex:1; } .nr-th h3{ margin:0; font-size:19px; } .nr-th span{ color:#475467; font-size:12.5px; }
.nr-tk{ display:grid; grid-template-columns:auto repeat(3,1fr); gap:10px; margin-bottom:12px; }
.nr-tdetail > .nr-ins{ margin-bottom:12px; }
.nr-phead{ display:flex; align-items:center; gap:12px; border-bottom:2px solid #0F2447; padding-bottom:8px; margin-bottom:12px; } .nr-phead img{ height:44px; } .nr-phead b{ display:block; font-size:15px; } .nr-phead span{ color:#475467; font-size:12px; }
@media (max-width:820px){
  .nr-top{ padding:12px 12px 0; } .nr-ttl h2{ font-size:16px; } .nr-ttl p{ font-size:11px; } .nr-badge{ display:none; }
  #nr-print{ display:none; } .nr-main{ padding:12px 12px 40px; } .nr-secs{ padding:10px 12px 0; overflow-x:auto; flex-wrap:nowrap; }
  .nr-hero,.nr-grid2{ grid-template-columns:1fr; } .nr-kpis{ grid-template-columns:repeat(2,1fr); } .nr-kpi b{ font-size:21px; }
  .nr-cert{ padding:16px 14px; } .nr-cert-who{ grid-template-columns:1fr 1fr; } .nr-tk{ grid-template-columns:1fr 1fr; }
  .nr-hb-l{ max-width:120px; }
}`;

/* ---------- لنشر النتائج: شهادة كل طالب (رقم الهوية ← بيانات الشهادة) ---------- */
export async function nafesCertificates(rep) {
  const rd = rep.raw_data || {};
  const keyId = rep.key_id || rd.keyId || (rd.models && rd.models.keyId) || null;
  if (!keyId) return null;
  const { data: key } = await sb.from('answer_keys').select('id, subject, skills, exam_kind, pass_pct, parts, grade_level, choices').eq('id', keyId).maybeSingle();
  if (!key || !(key.exam_kind === 'nafes' || key.subject === 'نافس')) return null;
  const prev = D;
  try {
    D = await build(rep, key);
    if (!D) return null;
    return new Map(D.students.filter(x => x.nid).map(x => [String(x.nid), certData(x)]));
  } finally { D = prev; }
}
