import { sb, currentSchoolId, isAdminOrDeputy, readScopedBySchool, writeWithSchool, gradeLabels, printOrgName, printLogo, loadAcademicCalendar, academicCalendar, ASSET_VERSION } from './core.js';

/* =========================================================================
 * تقارير الغياب وسجل غياب الطالب
 * - التصنيف اليومي لكل طالب (من التحضير بالحصص):
 *   غياب يوم: سُجّل غائبًا في جميع الحصص المحددة (1 .. early)؛ فإن لم يُسجَّل غيابه في إحداها (حضر أو لم تُحضَّر) فلا يُحتسب غياب يوم.
 *   غياب جزئي: حضر الحصص الأولى ثم غاب حصة لاحقة أو أكثر (قد يكون مستأذنًا أو خرج مبكرًا).
 *   تأخر: لا غياب وله حصة «متأخر».
 * - عدد «الحصص الأولى» إعداد للمدرسة: school_settings (attendance_rules.early)، الافتراضي 2.
 * - البيانات: attendance_student_days_json (صف لكل طالب ويوم فيه غياب أو تأخر، مع الحصص المحضّرة لفصله).
 * ========================================================================= */

export const DEFAULT_EARLY = 2;
const GRADES = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
const SHORT = { first_intermediate: 'أول', second_intermediate: 'ثاني', third_intermediate: 'ثالث' };
const PERIODS = [1, 2, 3, 4, 5, 6, 7];
const ORD = ['', 'الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة'];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => isoOf(new Date());
const dLong = iso => new Date(iso + 'T00:00:00').toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
const dShort = iso => new Date(iso + 'T00:00:00').toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' });
const wday = iso => new Date(iso + 'T00:00:00').toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long' });
const hijri = iso => new Date(iso + 'T12:00:00').toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
const cls = (g, s) => `${SHORT[g] || gradeLabels[g] || g || ''} ${s || ''}`.trim();
const days = n => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n <= 10 ? `${n} أيام` : `${n} يومًا`);
const pers = n => (n === 1 ? 'حصة واحدة' : n === 2 ? 'حصتان' : n <= 10 ? `${n} حصص` : `${n} حصة`);
const listAr = a => a.length <= 1 ? a.join('') : a.slice(0, -1).join('، ') + ' و' + a[a.length - 1];

/* ---------- القاعدة ---------- */
let rules = null;
export async function loadAttRules(force = false) {
  if (rules && !force) return rules;
  rules = { early: DEFAULT_EARLY };
  try {
    const { data } = await readScopedBySchool(sc => { let q = sb.from('school_settings').select('value').eq('key', 'attendance_rules'); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q.maybeSingle(); });
    const e = data && data.value && Number(data.value.early);
    if (e >= 1 && e <= 5) rules.early = e;
  } catch { /* الافتراضي */ }
  return rules;
}
export async function saveAttRules(early) {
  const value = { ...(rules || {}), early };
  const res = await writeWithSchool(extra => sb.from('school_settings').upsert({ key: 'attendance_rules', value, updated_at: new Date().toISOString(), ...extra }, { onConflict: 'school_id,key' }));
  if (!res.error) rules = value;
  return res;
}
// r: { abs:[], late:[], taken:[] }
export function classify(r, early = (rules || {}).early || DEFAULT_EARLY) {
  const ab = r.abs || [];
  if (!ab.length) return (r.late || []).length ? 'late' : null;
  if (PERIODS.slice(0, early).every(p => ab.includes(p))) return 'full';
  return 'part';
}
export const attEarly = () => (rules || {}).early || DEFAULT_EARLY;
export const earlyTxt = e => (e === 1 ? 'الحصة الأولى' : `الحصص ${listAr(PERIODS.slice(0, e).map(String))} جميعها`);
export function reasonTxt(r, kind, early = (rules || {}).early || DEFAULT_EARLY) {
  if (kind === 'full') {
    const e = PERIODS.slice(0, early);
    return `غاب ${e.length === 1 ? 'الحصة ' + ORD[e[0]] : 'الحصص ' + listAr(e.map(String))}${r.abs.length > e.length ? ` (ومجموع ${pers(r.abs.length)})` : ''}`;
  }
  if (kind === 'part') {
    const ab = `غاب ${r.abs.length === 1 ? 'الحصة ' + ORD[r.abs[0]] : 'الحصص ' + listAr(r.abs.map(String))}`;
    const miss = PERIODS.slice(0, early).filter(p => !r.abs.includes(p));
    const pres = miss.filter(p => (r.taken || []).includes(p)), nt = miss.filter(p => !(r.taken || []).includes(p));
    const why = [pres.length ? `حضر ${pres.length === 1 ? 'الحصة ' + ORD[pres[0]] : 'الحصص ' + listAr(pres.map(String))}` : '', nt.length ? `${nt.length === 1 ? 'الحصة ' + ORD[nt[0]] + ' لم تُحضَّر' : 'الحصص ' + listAr(nt.map(String)) + ' لم تُحضَّر'}` : ''].filter(Boolean).join('، و');
    return `${ab}، و${why} — لا يُحتسب غياب يوم`;
  }

  if (kind === 'late') return `متأخر ${r.late.length === 1 ? 'الحصة ' + ORD[r.late[0]] : 'الحصص ' + listAr(r.late.map(String))}`;
  return '';
}

export async function fetchDays(from, to, student = null) {
  const { data, error } = await sb.rpc('attendance_student_days_json', { p_from: from, p_to: to, p_school: currentSchoolId || null, p_student: student });
  if (error) throw error;
  return (data || []).map(([id, date, abs, late, taken]) => ({ id, date, abs: abs || [], late: late || [], taken: taken || [] }));
}

const dotsHtml = r => `<span class="av-dots" aria-hidden="true">${PERIODS.map(p => { const a = r.abs.includes(p), l = r.late.includes(p), t = r.taken.includes(p); return `<i class="${a ? 'a' : l ? 'l' : t ? 'p' : ''}" title="الحصة ${p}: ${a ? 'غائب' : l ? 'متأخر' : t ? 'حاضر' : 'لم تُحضَّر'}">${p}</i>`; }).join('')}</span>`;
const KIND = { full: ['غياب يوم', 'full'], part: ['غياب جزئي', 'part'], late: ['تأخر', 'late'] };
const kindPill = k => k ? `<span class="ar-k ${KIND[k][1]}">${KIND[k][0]}</span>` : '';

/* ---------- سجل غياب الطالب (يُضمَّن في بيانات الطالب وملف الطالب) ---------- */
export async function renderStudentAbsence(el, student) {
  if (!el || !student || !student.id) return;
  el.innerHTML = '<div class="ar-st"><div class="ar-st-h"><b>سجل الغياب</b><span>جارٍ التحميل...</span></div></div>';
  try {
    await Promise.all([loadAttRules(), loadAcademicCalendar()]);
    const from = academicCalendar.start || '2026-08-23', to = today();
    const rows = (await fetchDays(from, to, student.id)).map(r => ({ ...r, k: classify(r) })).filter(r => r.k).sort((a, b) => b.date.localeCompare(a.date));
    const n = k => rows.filter(r => r.k === k).length;
    const absP = rows.reduce((a, r) => a + r.abs.length, 0);
    const show = rows.filter(r => r.k !== 'late' || el.dataset.late === '1');
    el.innerHTML = `<div class="ar-st">
      <div class="ar-st-h"><b>سجل الغياب</b><span>منذ بداية العام الدراسي (${esc(dShort(from))}) · يُحتسب غياب يوم إذا غاب ${esc(earlyTxt(rules.early))}</span></div>
      <div class="ar-st-k">
        <div class="full"><b>${n('full')}</b><span>أيام غياب</span></div>
        <div class="part"><b>${n('part')}</b><span>غياب جزئي (مستأذن)</span></div>
        <div class="late"><b>${n('late')}</b><span>مرات التأخر</span></div>
        <div><b>${absP}</b><span>مجموع الحصص الغائبة</span></div>
      </div>
      ${rows.length ? `<ul class="ar-st-l">${show.map(r => `<li class="${r.k}"><span class="ar-st-d"><b>${esc(wday(r.date))}</b><small>${esc(dShort(r.date))}</small></span>${kindPill(r.k)}<span class="ar-st-r">${esc(reasonTxt(r, r.k))}</span>${dotsHtml(r)}</li>`).join('') || '<li class="none">لا يوجد غياب</li>'}</ul>
        ${n('late') ? `<button type="button" class="text-action-btn ar-st-tg">${el.dataset.late === '1' ? 'إخفاء أيام التأخر' : `إظهار أيام التأخر (${n('late')})`}</button>` : ''}`
        : '<p class="ar-st-none">لا يوجد غياب أو تأخر مسجّل للطالب هذا العام ✓</p>'}
    </div>`;
    const tg = el.querySelector('.ar-st-tg'); if (tg) tg.onclick = () => { el.dataset.late = el.dataset.late === '1' ? '' : '1'; renderStudentAbsence(el, student); };
  } catch (e) {
    el.innerHTML = `<div class="ar-st"><div class="ar-st-h"><b>سجل الغياب</b><span>تعذّر التحميل: ${esc(e.message || e)}</span></div></div>`;
  }
}

/* ---------- تبويب «تقارير الغياب» ---------- */
const R = { preset: 'week', from: '', to: '', grade: '', section: '', view: 'stu', q: '', open: null, data: null, studs: null, sort: 'full' };
function presetRange(p) {
  const t = new Date(); const to = today();
  if (p === 'today') return [to, to];
  if (p === 'week') { const d = new Date(t); d.setDate(d.getDate() - d.getDay()); return [isoOf(d), to]; }
  if (p === 'month') return [isoOf(new Date(t.getFullYear(), t.getMonth(), 1)), to];
  if (p === 'sem') return [academicCalendar.start || '2026-08-23', to];
  return [R.from || to, R.to || to];
}

export async function renderReports(box) {
  box.innerHTML = '<div class="tx-loading"><span></span><span></span><span></span></div>';
  await Promise.all([loadAttRules(), loadAcademicCalendar()]);
  if (!R.studs) {
    const m = await import('./students-cache.js?v=' + ASSET_VERSION);
    R.studs = new Map((await m.allStudents()).map(s => [s.id, s]));
  }
  if (!R.from) [R.from, R.to] = presetRange(R.preset);
  await load(box);
}
async function load(box) {
  const area = box.querySelector('#ar-body');
  if (area) area.innerHTML = '<div class="tx-loading"><span></span><span></span><span></span></div>';
  try { R.data = await fetchDays(R.from, R.to); }
  catch (e) { box.innerHTML = `<div class="av-card">تعذّر تحميل البيانات: ${esc(e.message || e)}</div>`; return; }
  draw(box);
}

function compute() {
  const early = rules.early;
  const rows = R.data.map(r => { const s = R.studs.get(r.id) || { id: r.id, full_name: '—' }; return { ...r, s, k: classify(r, early) }; })
    .filter(r => r.k && (!R.grade || r.s.grade_level === R.grade) && (!R.section || String(r.s.class_section) === String(R.section)));
  const byStu = new Map();
  rows.forEach(r => {
    if (!byStu.has(r.id)) byStu.set(r.id, { s: r.s, full: 0, part: 0, late: 0, absP: 0, last: '', rows: [] });
    const o = byStu.get(r.id); o[r.k]++; o.absP += r.abs.length; o.rows.push(r); if (r.k !== 'late' && r.date > o.last) o.last = r.date;
  });
  const byDay = new Map();
  rows.forEach(r => { if (!byDay.has(r.date)) byDay.set(r.date, { full: 0, part: 0, late: 0 }); byDay.get(r.date)[r.k]++; });
  const byCls = new Map();
  rows.forEach(r => { const k = `${r.s.grade_level}|${r.s.class_section}`; if (!byCls.has(k)) byCls.set(k, { g: r.s.grade_level, sec: r.s.class_section, full: 0, part: 0, late: 0, stu: new Set() }); const o = byCls.get(k); o[r.k]++; if (r.k === 'full') o.stu.add(r.id); });
  return { rows, byStu, byDay, byCls };
}
const sizeOf = (g, s) => [...R.studs.values()].filter(x => x.grade_level === g && String(x.class_section) === String(s)).length;
const lvl = n => (n >= 10 ? 'l3' : n >= 5 ? 'l2' : n >= 3 ? 'l1' : '');

function draw(box) {
  const C = compute();
  const tot = k => C.rows.filter(r => r.k === k).length;
  const stuN = [...C.byStu.values()].filter(o => o.full).length;
  const secs = R.grade ? [...new Set([...R.studs.values()].filter(s => s.grade_level === R.grade).map(s => Number(s.class_section)).filter(Boolean))].sort((a, b) => a - b) : [];
  const q = R.q.trim().replace(/[أإآ]/g, 'ا');
  let stu = [...C.byStu.values()].filter(o => !q || String(o.s.full_name || '').replace(/[أإآ]/g, 'ا').includes(q) || String(o.s.national_id || '').includes(q));
  stu.sort(R.sort === 'part' ? (a, b) => b.part - a.part || b.full - a.full : R.sort === 'late' ? (a, b) => b.late - a.late || b.full - a.full : R.sort === 'name' ? (a, b) => String(a.s.full_name).localeCompare(String(b.s.full_name), 'ar') : (a, b) => b.full - a.full || b.part - a.part || b.absP - a.absP);
  const dayList = [...C.byDay.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  const maxDay = Math.max(1, ...dayList.map(([, v]) => v.full + v.part + v.late));
  const clsList = [...C.byCls.values()].sort((a, b) => GRADES.indexOf(a.g) - GRADES.indexOf(b.g) || a.sec - b.sec);
  const admin = isAdminOrDeputy();

  box.innerHTML = `
  <div class="av-card ar-ctl">
    <div class="ar-row"><span class="av-lbl">الفترة</span>
      <div class="av-seg">${[['today', 'اليوم'], ['week', 'هذا الأسبوع'], ['month', 'هذا الشهر'], ['sem', 'منذ بداية العام'], ['custom', 'فترة محددة']].map(([k, t]) => `<button type="button" data-pre="${k}" class="${R.preset === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <span class="ar-dates"><label>من <input type="date" id="ar-from" value="${R.from}" max="${today()}"></label><label>إلى <input type="date" id="ar-to" value="${R.to}" max="${today()}"></label></span>
    </div>
    <div class="ar-row"><span class="av-lbl">النطاق</span>
      <div class="av-filters">${[['', 'المدرسة كاملة'], ...GRADES.map(g => [g, gradeLabels[g] || SHORT[g]])].map(([k, t]) => `<button type="button" data-g="${k}" class="${R.grade === k ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>
      ${R.grade ? `<select id="ar-sec" aria-label="الفصل"><option value="">كل الفصول</option>${secs.map(n => `<option value="${n}" ${String(R.section) === String(n) ? 'selected' : ''}>فصل ${n}</option>`).join('')}</select>` : ''}
    </div>
    <div class="ar-rule">
      <span>يُحتسب <b>غياب يوم</b> إذا غاب الطالب ${esc(earlyTxt(rules.early))}. وما عدا ذلك من غياب يُصنَّف <b>غيابًا جزئيًّا</b> ولا يدخل في أيام الغياب.</span>
      ${admin ? `<label>الحصص الأولى: <select id="ar-early">${[1, 2, 3, 4].map(n => `<option value="${n}" ${rules.early === n ? 'selected' : ''}>${n === 1 ? 'الأولى فقط' : `1 – ${n}`}</option>`).join('')}</select></label>` : ''}
    </div>
  </div>

  <div class="av-kpis">
    <div class="av-kpi a"><div><b>${tot('full')}</b><span>يوم غياب (مجموع الطلاب)</span></div></div>
    <div class="av-kpi"><div><b>${stuN}</b><span>طالبًا غاب يومًا فأكثر</span></div></div>
    <div class="av-kpi f"><div><b>${tot('part')}</b><span>حالة غياب جزئي (مستأذن)</span></div></div>
    <div class="av-kpi"><div><b>${tot('late')}</b><span>حالة تأخر</span></div></div>
  </div>

  <div class="ar-bar">
    <div class="av-subtabs">${[['stu', 'حسب الطالب', C.byStu.size], ['day', 'حسب اليوم', C.byDay.size], ['cls', 'حسب الفصل', C.byCls.size]].map(([k, t, n]) => `<button type="button" data-v="${k}" class="${R.view === k ? 'on' : ''}">${t} <i>${n}</i></button>`).join('')}</div>
    <div class="ar-acts"><button type="button" class="tx-btn ghost sm" id="ar-xls">تصدير Excel</button><button type="button" class="tx-btn ghost sm" id="ar-print">طباعة التقرير</button></div>
  </div>

  <div id="ar-body">${!C.rows.length ? `<div class="av-card av-empty-day small"><b>لا يوجد غياب أو تأخر مسجّل في هذه الفترة</b><span>${esc(dShort(R.from))} – ${esc(dShort(R.to))}</span></div>`
    : R.view === 'day' ? `<div class="av-card"><table class="ar-tbl"><thead><tr><th>اليوم</th><th>غياب يوم</th><th>غياب جزئي</th><th>تأخر</th><th class="w"></th></tr></thead><tbody>
        ${dayList.map(([d, v]) => `<tr><td class="s"><b>${esc(wday(d))}</b> <small>${esc(dShort(d))}</small></td><td><b class="c-full">${v.full}</b></td><td>${v.part}</td><td>${v.late}</td><td class="w"><span class="ar-stack"><i class="full" style="width:${v.full / maxDay * 100}%"></i><i class="part" style="width:${v.part / maxDay * 100}%"></i><i class="late" style="width:${v.late / maxDay * 100}%"></i></span></td></tr>`).join('')}
      </tbody></table></div>`
    : R.view === 'cls' ? `<div class="av-card"><table class="ar-tbl"><thead><tr><th>الفصل</th><th>عدد الطلاب</th><th>أيام الغياب</th><th>طلاب غابوا</th><th>متوسط أيام الغياب للطالب</th><th>غياب جزئي</th><th>تأخر</th></tr></thead><tbody>
        ${clsList.map(o => { const n = sizeOf(o.g, o.sec); return `<tr><td class="s"><b>${esc(cls(o.g, o.sec))}</b></td><td>${n || '—'}</td><td><b class="c-full">${o.full}</b></td><td>${o.stu.size}</td><td>${n ? (Math.round(o.full / n * 10) / 10) : '—'}</td><td>${o.part}</td><td>${o.late}</td></tr>`; }).join('')}
      </tbody></table></div>`
    : `<div class="av-card ar-stu">
        <div class="ar-stu-top"><label class="ar-q"><input type="search" id="ar-q" placeholder="بحث باسم الطالب أو رقم الهوية" value="${esc(R.q)}"></label>
          <label>الترتيب: <select id="ar-sort">${[['full', 'الأكثر غيابًا'], ['part', 'الأكثر غيابًا جزئيًّا'], ['late', 'الأكثر تأخرًا'], ['name', 'الاسم']].map(([k, t]) => `<option value="${k}" ${R.sort === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
        <table class="ar-tbl"><thead><tr><th>#</th><th class="s">الطالب</th><th>الفصل</th><th>أيام الغياب</th><th>غياب جزئي</th><th>تأخر</th><th>الحصص الغائبة</th><th>آخر غياب</th></tr></thead><tbody>
        ${stu.slice(0, 500).map((o, i) => `<tr class="ar-r${R.open === o.s.id ? ' open' : ''}" data-id="${esc(o.s.id)}"><td>${i + 1}</td><td class="s"><b>${esc(o.s.full_name)}</b></td><td>${esc(cls(o.s.grade_level, o.s.class_section))}</td><td>${o.full ? `<b class="ar-n ${lvl(o.full)}">${o.full}</b>` : "—"}</td><td>${o.part || '—'}</td><td>${o.late || '—'}</td><td>${o.absP}</td><td>${o.last ? esc(dShort(o.last)) : '—'}</td></tr>
          ${R.open === o.s.id ? `<tr class="ar-det"><td colspan="8"><ul class="ar-st-l">${o.rows.slice().sort((a, b) => b.date.localeCompare(a.date)).map(r => `<li class="${r.k}"><span class="ar-st-d"><b>${esc(wday(r.date))}</b><small>${esc(dShort(r.date))}</small></span>${kindPill(r.k)}<span class="ar-st-r">${esc(reasonTxt(r, r.k))}</span>${dotsHtml(r)}</li>`).join('')}</ul></td></tr>` : ''}`).join('')}
        </tbody></table>
        ${stu.length > 500 ? '<p class="ar-more">يظهر أول 500 طالب؛ استخدم البحث أو النطاق للتضييق.</p>' : ''}
      </div>`}</div>`;

  box.querySelectorAll('[data-pre]').forEach(b => b.onclick = () => { R.preset = b.dataset.pre; if (R.preset !== 'custom') [R.from, R.to] = presetRange(R.preset); load(box); });
  const setRange = () => { const f = box.querySelector('#ar-from').value, t = box.querySelector('#ar-to').value; if (!f || !t) return; R.preset = 'custom'; R.from = f <= t ? f : t; R.to = f <= t ? t : f; load(box); };
  box.querySelector('#ar-from').onchange = setRange; box.querySelector('#ar-to').onchange = setRange;
  box.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { R.grade = b.dataset.g; R.section = ''; R.open = null; draw(box); });
  const sec = box.querySelector('#ar-sec'); if (sec) sec.onchange = () => { R.section = sec.value; R.open = null; draw(box); };
  const ea = box.querySelector('#ar-early'); if (ea) ea.onchange = async () => { const { error } = await saveAttRules(+ea.value); if (error) alert('تعذّر حفظ الإعداد: ' + error.message); draw(box); };
  box.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { R.view = b.dataset.v; draw(box); });
  const qi = box.querySelector('#ar-q'); if (qi) qi.oninput = () => { R.q = qi.value; const p = qi.selectionStart; draw(box); const n = box.querySelector('#ar-q'); n.focus(); n.setSelectionRange(p, p); };
  const so = box.querySelector('#ar-sort'); if (so) so.onchange = () => { R.sort = so.value; draw(box); };
  box.querySelectorAll('tr.ar-r').forEach(tr => tr.onclick = () => { R.open = R.open === tr.dataset.id ? null : tr.dataset.id; draw(box); });
  box.querySelector('#ar-print').onclick = () => printReport(C, stu, dayList, clsList);
  box.querySelector('#ar-xls').onclick = () => exportCsv(C, stu, dayList, clsList);
}

function scopeTxt() { return R.grade ? (gradeLabels[R.grade] || SHORT[R.grade]) + (R.section ? ` – فصل ${R.section}` : '') : 'المدرسة كاملة'; }
function tableFor(C, stu, dayList, clsList) {
  if (R.view === 'day') return { head: ['اليوم', 'التاريخ', 'غياب يوم', 'غياب جزئي', 'تأخر'], rows: dayList.map(([d, v]) => [wday(d), dShort(d), v.full, v.part, v.late]) };
  if (R.view === 'cls') return { head: ['الفصل', 'عدد الطلاب', 'أيام الغياب', 'طلاب غابوا', 'غياب جزئي', 'تأخر'], rows: clsList.map(o => [cls(o.g, o.sec), sizeOf(o.g, o.sec) || '', o.full, o.stu.size, o.part, o.late]) };
  return { head: ['م', 'اسم الطالب', 'رقم الهوية', 'الفصل', 'أيام الغياب', 'غياب جزئي', 'تأخر', 'الحصص الغائبة', 'تواريخ الغياب'], rows: stu.map((o, i) => [i + 1, o.s.full_name, o.s.national_id || '', cls(o.s.grade_level, o.s.class_section), o.full, o.part, o.late, o.absP, o.rows.filter(r => r.k === 'full').map(r => dShort(r.date)).sort().join('، ')]) };
}
function exportCsv(C, stu, dayList, clsList) {
  const t = tableFor(C, stu, dayList, clsList);
  const cell = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = '﻿' + [t.head, ...t.rows].map(r => r.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `تقرير الغياب ${R.from} - ${R.to}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function printReport(C, stu, dayList, clsList) {
  const w = window.open('', '_blank'); if (!w) { alert('اسمح بالنوافذ المنبثقة لطباعة التقرير'); return; }
  const t = tableFor(C, stu, dayList, clsList);
  const logo = printLogo();
  const VT = { stu: 'حسب الطالب', day: 'حسب اليوم', cls: 'حسب الفصل' }[R.view];
  const tot = k => C.rows.filter(r => r.k === k).length;
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>تقرير الغياب</title>
  <style>@page{size:A4;margin:12mm}body{font-family:Tahoma,Arial,sans-serif;color:#152238;font-size:11.5px;margin:0}.hd{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #152238;padding-bottom:8px;margin-bottom:12px}
  .hd img{height:54px}.hd .o{text-align:left;font-size:11px;line-height:1.6}h1{font-size:17px;margin:0 0 2px}.sub{color:#4a5872;font-size:11.5px;margin-bottom:10px}
  .kp{display:flex;gap:8px;margin:8px 0 12px}.kp div{flex:1;border:1px solid #d6dbe4;border-radius:8px;padding:6px;text-align:center;color:#555;font-size:10.5px}.kp b{display:block;font-size:16px;color:#152238}
  .rule{border:1px dashed #b9c5d6;border-radius:8px;padding:6px 10px;background:#f7f9fc;font-size:10.5px;margin-bottom:10px}
  table{width:100%;border-collapse:collapse}th,td{border:1px solid #c9ced8;padding:4px 5px;text-align:center;vertical-align:top}th{background:#152238;color:#fff}td.n{text-align:right}tr:nth-child(even) td{background:#f5f6f8}thead{display:table-header-group}tr{break-inside:avoid}
  .sig{display:flex;justify-content:space-between;margin-top:34px;font-size:12px}.sig div{width:40%}.sig b{display:block;margin-bottom:22px}</style></head><body>
  <div class="hd">${logo ? `<img src="${esc(logo)}">` : '<span></span>'}<div class="o">${esc(printOrgName())}<br>${esc(hijri(today()))}</div></div>
  <h1>تقرير غياب الطلاب (${esc(VT)})</h1>
  <div class="sub">الفترة: من ${esc(dLong(R.from))} إلى ${esc(dLong(R.to))} · النطاق: ${esc(scopeTxt())}</div>
  <div class="kp"><div><b>${tot('full')}</b>يوم غياب</div><div><b>${[...C.byStu.values()].filter(o => o.full).length}</b>طالبًا غاب يومًا فأكثر</div><div><b>${tot('part')}</b>غياب جزئي (مستأذن)</div><div><b>${tot('late')}</b>حالة تأخر</div></div>
  <div class="rule">يُحتسب غياب يوم إذا غاب الطالب ${esc(earlyTxt(rules.early))}، وما عدا ذلك يُصنَّف غيابًا جزئيًّا ولا يدخل في أيام الغياب.</div>
  <table><thead><tr>${t.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map(r => `<tr>${r.map((v, i) => `<td class="${(R.view === 'stu' && (i === 1 || i === 8)) || (R.view !== 'stu' && i === 0) ? 'n' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>
  <div class="sig"><div><b>وكيل شؤون الطلاب</b>الاسم: ....................<br><br>التوقيع: ....................</div><div><b>اعتماد مدير المدرسة</b>الاسم: ....................<br><br>التوقيع: ....................</div></div>
  <script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
  w.document.close();
}
