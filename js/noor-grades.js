/* =========================================================================
 * قسم «نور» (للإدارة): درجات نور كما سحبتها أداة مُدار، وتقاريرها:
 * تحليل المواد والمعلمين، كشف درجات الفصل، المتعثرون والمتفوقون، مقارنة الفترتين.
 * الحساب: مجموع المادة = مجموع أعمدتها، والنسبة = المجموع ÷ مجموع حدود الأعمدة.
 * الغائب والغاش والخانة غير المرصودة لا تدخل في المتوسطات وتُذكر في التقرير.
 * ========================================================================= */
import { sb, currentSchoolId, backToTiles, gradeLabels, printOrgName, officialFrame, OFFICIAL_CSS, ASSET_VERSION } from './core.js';
import { loadXLSX } from './lib-loader.js';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PERIODS = [['فترة أولى', 'الفترة الأولى', 'p1'], ['فترة ثانية', 'الفترة الثانية', 'p2'], ['نهاية فصل', 'نهاية الفصل', 'p3']];
const pLabel = p => (PERIODS.find(x => x[0] === p) || [p, p])[1];
const pCls = p => (PERIODS.find(x => x[0] === p) || [0, 0, 'p3'])[2];
const GRADES = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
const GFULL = { first_intermediate: 'الأول المتوسط', second_intermediate: 'الثاني المتوسط', third_intermediate: 'الثالث المتوسط' };
const gShort = g => gradeLabels[g] || GFULL[g] || g;
const r1 = n => Math.round(n * 10) / 10;
const fmt = n => (n == null || !Number.isFinite(n)) ? '—' : (Math.round(n * 100) / 100).toLocaleString('en-US');
const BINS = [[0, 50, 'أقل من 50%', 'b0'], [50, 70, '50–69%', 'b1'], [70, 90, '70–89%', 'b2'], [90, 101, '90% فأكثر', 'b3']];
const binOf = p => BINS.findIndex(([a, b]) => p >= a && p < b);
const sortAr = (a, b) => String(a).localeCompare(String(b), 'ar');

const S = { tab: 'analysis', sem: null, sems: [], period: null, periods: [], cache: {}, sched: [], log: null, grade: '', section: '', subject: '', byTeacher: false, detail: false, low: 60, high: 95, cmpA: 'فترة أولى', cmpB: 'فترة ثانية', cmpOrder: 'down' };
let subjectMatches = () => false;

/* ---------- الحساب ---------- */
function calc(r) {
  let tot = 0, max = 0, miss = 0, abs = 0, cheat = 0;
  (r.cols || []).forEach(c => {
    max += Number(c.max) || 0;
    if (c.a === '2') abs++; else if (c.a === '3') cheat++; else if (c.a === '4') tot += 0;
    else if (c.v === '' || c.v == null) miss++; else tot += Number(String(c.v).replace(/[^\d.]/g, '')) || 0;
  });
  const status = cheat ? 'cheat' : abs ? 'abs' : miss ? 'miss' : 'ok';
  return { tot: r1(tot), max, pct: status === 'ok' && max ? (tot / max) * 100 : null, status };
}
const STATUS_TXT = { abs: 'غائب', cheat: 'غاش', miss: 'غير مرصودة' };
function stats(vals) {
  const v = vals.filter(x => x != null);
  if (!v.length) return { n: 0, avg: null, max: null, min: null, bins: [0, 0, 0, 0] };
  const bins = [0, 0, 0, 0]; v.forEach(p => { bins[binOf(p)]++; });
  return { n: v.length, avg: v.reduce((a, b) => a + b, 0) / v.length, max: Math.max(...v), min: Math.min(...v), bins };
}
function teacherOf(grade, section, subject) {
  return [...new Set(S.sched.filter(x => x.grade_level === grade && String(x.class_section) === String(section) && subjectMatches(x.subject_name, subject)).map(x => x.teacher_name).filter(Boolean))].join('، ');
}

/* ---------- التحميل ---------- */
async function loadMeta() {
  const { data: logs } = await sb.from('noor_sync_log').select('year_label, sem_label, period, rows, by_name, at').eq('school_id', currentSchoolId).order('at', { ascending: false }).limit(200);
  const L = logs || [];
  const semKey = x => `${x.year_label}|${x.sem_label}`;
  S.sems = [...new Map(L.map(x => [semKey(x), { k: semKey(x), year: x.year_label, sem: x.sem_label }])).values()];
  if (!S.sem || !S.sems.some(x => x.k === S.sem)) S.sem = S.sems[0] ? S.sems[0].k : null;
  const inSem = L.filter(x => semKey(x) === S.sem);
  S.periods = PERIODS.map(p => p[0]).filter(p => inSem.some(x => x.period === p));
  S.lastSync = Object.fromEntries(S.periods.map(p => [p, inSem.find(x => x.period === p)]));
  if (!S.period || !S.periods.includes(S.period)) S.period = inSem[0] ? inSem[0].period : null;
}
async function rowsFor(period) {
  const k = `${S.sem}|${period}`;
  if (S.cache[k]) return S.cache[k];
  const [year, sem] = S.sem.split('|');
  const out = [];
  for (let from = 0; from < 100000; from += 1000) {
    const { data, error } = await sb.from('noor_grades').select('grade_level, class_section, subject, student_nid, student_name, cols')
      .eq('school_id', currentSchoolId).eq('year_label', year).eq('sem_label', sem).eq('period', period).order('id').range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  out.forEach(r => { r.c = calc(r); });
  S.cache[k] = out;
  return out;
}

export async function loadNoorGradesModule() {
  const root = $('ng-root');
  const back = $('back-to-tiles-ng'); if (back) back.onclick = () => backToTiles();
  root.innerHTML = '<div class="ng-empty">جارٍ تحميل درجات نور…</div>';
  try {
    const ts = await import('./teacher-scope.js?v=' + ASSET_VERSION); subjectMatches = ts.subjectMatches;
    const { data: sched } = await sb.from('class_schedules').select('grade_level, class_section, subject_name, teacher_name').eq('school_id', currentSchoolId);
    S.sched = sched || [];
    S.cache = {};
    await loadMeta();
    await render();
  } catch (e) { root.innerHTML = `<div class="ng-empty err">تعذّر التحميل: ${esc(e.message)}</div>`; }
}

/* ---------- الهيكل ---------- */
const TABS = [['analysis', 'تحليل المواد والمعلمين'], ['sheet', 'كشف درجات الفصل'], ['risk', 'المتعثرون والمتفوقون'], ['compare', 'مقارنة الفترتين']];
async function render() {
  const root = $('ng-root');
  if (!S.sem) {
    root.innerHTML = `<div class="ng-empty"><b>لم تُسحب درجات من نور بعد.</b><br>في أداة مُدار داخل نور افتح «تقرير حالة الرصد»، واختر الفترة والصفوف، ثم بعد انتهائه اضغط «حفظ الدرجات في مُدار».</div>`;
    return;
  }
  const semObj = S.sems.find(x => x.k === S.sem);
  const last = S.lastSync[S.period];
  root.innerHTML = `<div class="ng">
    <section class="ng-hero">
      <div class="ng-hero-t">
        <span class="ng-kicker">${esc([semObj.year, semObj.sem].filter(Boolean).join(' — '))}</span>
        <h3>درجات نور</h3>
        <p>${last ? `آخر سحب لـ«${esc(pLabel(S.period))}»: ${esc(new Date(last.at).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }))}${last.by_name ? ' — ' + esc(last.by_name) : ''}` : ''}</p>
      </div>
      <div class="ng-hero-side">
        ${S.sems.length > 1 ? `<select id="ng-sem" aria-label="الفصل الدراسي">${S.sems.map(x => `<option value="${esc(x.k)}" ${x.k === S.sem ? 'selected' : ''}>${esc([x.year, x.sem].join(' — '))}</option>`).join('')}</select>` : ''}
        <div class="ng-periods">${PERIODS.map(([v, t, c]) => `<button type="button" class="ng-p ${c} ${S.period === v ? 'on' : ''}" data-period="${esc(v)}" ${S.periods.includes(v) ? '' : 'disabled'} ${S.tab === 'compare' ? 'hidden' : ''}>${t}</button>`).join('')}</div>
      </div>
    </section>
    <nav class="ng-tabs" role="tablist">${TABS.map(([k, t]) => `<button type="button" role="tab" aria-selected="${S.tab === k}" class="${S.tab === k ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('')}</nav>
    <div id="ng-body"><div class="ng-empty">جارٍ الحساب…</div></div>
  </div>`;
  root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; render(); });
  root.querySelectorAll('[data-period]').forEach(b => b.onclick = () => { S.period = b.dataset.period; render(); });
  const sm = $('ng-sem'); if (sm) sm.onchange = async e => { S.sem = e.target.value; S.period = null; await loadMeta(); render(); };
  try { await ({ analysis: renderAnalysis, sheet: renderSheet, risk: renderRisk, compare: renderCompare })[S.tab](); }
  catch (e) { $('ng-body').innerHTML = `<div class="ng-empty err">${esc(e.message)}</div>`; }
}

/* عناصر مشتركة */
const gradeSel = (rows, withAll = true) => `<select id="ng-grade" aria-label="الصف">${withAll ? '<option value="">كل الصفوف</option>' : ''}${GRADES.filter(g => rows.some(r => r.grade_level === g)).map(g => `<option value="${g}" ${S.grade === g ? 'selected' : ''}>${esc(GFULL[g])}</option>`).join('')}</select>`;
const tools = () => `<div class="ng-tools"><button type="button" class="ng-tb" data-x="xlsx">تصدير Excel</button><button type="button" class="ng-tb" data-x="print">طباعة</button></div>`;
function bindCommon(exportFn) {
  const g = $('ng-grade'); if (g) g.onchange = e => { S.grade = e.target.value; S.section = ''; render(); };
  document.querySelectorAll('#ng-body [data-x]').forEach(b => b.onclick = () => exportFn(b.dataset.x));
}
const barHtml = bins => { const n = bins.reduce((a, b) => a + b, 0) || 1; return `<div class="ng-dist" title="${BINS.map((b, i) => `${b[2]}: ${bins[i]}`).join(' · ')}">${bins.map((v, i) => v ? `<i class="${BINS[i][3]}" style="width:${(v / n) * 100}%"></i>` : '').join('')}</div>`; };
const legend = () => `<div class="ng-legend">${BINS.map(b => `<span><i class="${b[3]}"></i>${b[2]}</span>`).join('')}</div>`;

/* ---------- 1) تحليل المواد والمعلمين ---------- */
async function renderAnalysis() {
  const rows = (await rowsFor(S.period)).filter(r => !S.grade || r.grade_level === S.grade);
  const groups = new Map();
  rows.forEach(r => {
    const t = teacherOf(r.grade_level, r.class_section, r.subject) || 'غير مسند في الجدول';
    const k = S.byTeacher ? `${t}|${r.subject}` : `${r.subject}|${r.grade_level}|${r.class_section ?? ''}`;
    if (!groups.has(k)) groups.set(k, { subject: r.subject, grade: r.grade_level, section: r.class_section, teacher: t, rows: [], secs: new Set() });
    const g = groups.get(k); g.rows.push(r); g.secs.add(`${gShort(r.grade_level)}/${r.class_section ?? '—'}`);
  });
  const list = [...groups.values()].map(g => {
    const st = stats(g.rows.map(r => r.c.pct));
    const ex = { abs: 0, cheat: 0, miss: 0 }; g.rows.forEach(r => { if (r.c.status !== 'ok') ex[r.c.status]++; });
    return { ...g, st, ex };
  }).sort((a, b) => S.byTeacher ? sortAr(a.teacher, b.teacher) || sortAr(a.subject, b.subject) : sortAr(a.subject, b.subject) || GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade) || (a.section || 99) - (b.section || 99));
  const all = stats(rows.map(r => r.c.pct));
  // ملخص المواد: متوسط كل مادة على مستوى المدرسة/الصف
  const subjAvg = [...new Set(rows.map(r => r.subject))].map(s => ({ s, st: stats(rows.filter(r => r.subject === s).map(r => r.c.pct)) })).filter(x => x.st.n).sort((a, b) => b.st.avg - a.st.avg);
  S._analysis = list;
  $('ng-body').innerHTML = `
    <div class="ng-bar">${gradeSel(await rowsFor(S.period))}
      <div class="ng-seg"><button type="button" class="${S.byTeacher ? '' : 'on'}" data-by="0">حسب المادة والفصل</button><button type="button" class="${S.byTeacher ? 'on' : ''}" data-by="1">حسب المعلم</button></div>${tools()}</div>
    <div class="ng-kpis">
      <div><b>${fmt(all.avg != null ? r1(all.avg) : null)}%</b><span>متوسط المدرسة</span></div>
      <div><b>${all.n}</b><span>درجة مادة مكتملة</span></div>
      <div class="warn"><b>${all.bins[0]}</b><span>أقل من 50%</span></div>
      <div class="good"><b>${all.bins[3]}</b><span>90% فأكثر</span></div>
    </div>
    <div class="ng-card"><h4>متوسط المواد</h4><div class="ng-subjs">${subjAvg.map(x => `<div class="ng-subj"><span>${esc(x.s)}</span><div class="ng-track"><i style="width:${x.st.avg}%"></i></div><b>${fmt(r1(x.st.avg))}%</b></div>`).join('')}</div></div>
    <div class="ng-card"><div class="ng-tw"><table class="ng-t">
      <thead><tr><th class="l">${S.byTeacher ? 'المعلم / المادة' : 'المادة / الفصل'}</th><th>الطلاب</th><th>المتوسط</th><th>الأعلى</th><th>الأدنى</th><th class="w">التوزيع</th><th>لم تكتمل</th></tr></thead>
      <tbody>${list.map(g => `<tr><td class="l"><b>${esc(S.byTeacher ? g.teacher : g.subject)}</b><small>${esc(S.byTeacher ? `${g.subject} — ${[...g.secs].join('، ')}` : `${gShort(g.grade)} / ${g.section ?? '—'} — ${g.teacher}`)}</small></td>
        <td>${g.st.n}</td><td class="avg ${g.st.avg != null && g.st.avg < 60 ? 'low' : ''}">${g.st.avg == null ? '—' : fmt(r1(g.st.avg)) + '%'}</td><td>${g.st.max == null ? '—' : fmt(r1(g.st.max)) + '%'}</td><td>${g.st.min == null ? '—' : fmt(r1(g.st.min)) + '%'}</td>
        <td class="w">${barHtml(g.st.bins)}</td><td class="mut">${['abs', 'cheat', 'miss'].filter(k => g.ex[k]).map(k => `${g.ex[k]} ${STATUS_TXT[k]}`).join('، ') || '—'}</td></tr>`).join('')}</tbody>
    </table></div>${legend()}</div>`;
  document.querySelectorAll('#ng-body [data-by]').forEach(b => b.onclick = () => { S.byTeacher = b.dataset.by === '1'; render(); });
  bindCommon(x => out(x, `تحليل المواد والمعلمين — ${pLabel(S.period)}`, ['المعلم', 'المادة', 'الصف / الفصل', 'الطلاب', 'المتوسط %', 'الأعلى %', 'الأدنى %', 'أقل من 50%', '50–69%', '70–89%', '90% فأكثر', 'لم تكتمل'],
    list.map(g => [g.teacher, g.subject, S.byTeacher ? [...g.secs].join('، ') : `${gShort(g.grade)} / ${g.section ?? '—'}`, g.st.n, g.st.avg == null ? '' : r1(g.st.avg), g.st.max == null ? '' : r1(g.st.max), g.st.min == null ? '' : r1(g.st.min), ...g.st.bins, g.ex.abs + g.ex.cheat + g.ex.miss])));
}

/* ---------- 2) كشف درجات الفصل ---------- */
async function renderSheet() {
  const all = await rowsFor(S.period);
  if (!S.grade) S.grade = GRADES.find(g => all.some(r => r.grade_level === g)) || '';
  const secs = [...new Set(all.filter(r => r.grade_level === S.grade).map(r => r.class_section))].sort((a, b) => (a || 99) - (b || 99));
  if (!secs.map(String).includes(String(S.section))) S.section = secs.length ? String(secs[0]) : '';
  const rows = all.filter(r => r.grade_level === S.grade && String(r.class_section) === S.section);
  const subjects = [...new Set(rows.map(r => r.subject))].sort(sortAr);
  const colsOf = {}; subjects.forEach(s => { const r = rows.find(x => x.subject === s); colsOf[s] = (r.cols || []).map(c => ({ n: c.n, max: c.max })); });
  const studs = [...new Map(rows.map(r => [r.student_nid, r.student_name])).entries()].map(([nid, name]) => {
    const by = {}; rows.filter(r => r.student_nid === nid).forEach(r => { by[r.subject] = r; });
    let tot = 0, max = 0, incomplete = 0;
    subjects.forEach(s => { const r = by[s]; if (!r) { incomplete++; return; } if (r.c.status === 'ok') { tot += r.c.tot; max += r.c.max; } else incomplete++; });
    return { nid, name, by, tot: r1(tot), max, pct: max ? (tot / max) * 100 : null, incomplete };
  });
  const ranked = studs.filter(s => !s.incomplete && s.pct != null).sort((a, b) => b.pct - a.pct);
  ranked.forEach((s, i) => { s.rank = i && Math.abs(ranked[i - 1].pct - s.pct) < 1e-9 ? ranked[i - 1].rank : i + 1; });
  studs.sort((a, b) => sortAr(a.name, b.name));
  const cell = (r, s) => {
    if (!r) return '<td class="mut">—</td>';
    if (S.detail) return (r.cols || []).map(c => `<td class="${c.a !== '1' && c.a !== '4' ? 'st' : ''}">${c.a === '2' ? 'غ' : c.a === '3' ? 'غش' : c.a === '4' ? '0' : esc(c.v === '' ? '·' : c.v)}</td>`).join('') + `<td class="sum">${r.c.status === 'ok' ? fmt(r.c.tot) : `<span class="st">${STATUS_TXT[r.c.status]}</span>`}</td>`;
    return `<td class="${r.c.status === 'ok' ? (r.c.pct < 50 ? 'low' : '') : 'st'}">${r.c.status === 'ok' ? fmt(r.c.tot) : STATUS_TXT[r.c.status]}</td>`;
  };
  const head1 = subjects.map(s => S.detail ? `<th colspan="${colsOf[s].length + 1}" class="grp">${esc(s)}</th>` : `<th>${esc(s)}<small>من ${colsOf[s].reduce((a, c) => a + Number(c.max), 0)}</small></th>`).join('');
  const head2 = S.detail ? `<tr>${subjects.map(s => colsOf[s].map(c => `<th class="sub">${esc(c.n)}<small>${esc(c.max)}</small></th>`).join('') + `<th class="sub sum">المجموع</th>`).join('')}</tr>` : '';
  S._sheet = { subjects, colsOf, studs };
  $('ng-body').innerHTML = `
    <div class="ng-bar">${gradeSel(all, false)}
      <select id="ng-sec" aria-label="الفصل">${secs.map(s => `<option value="${esc(s)}" ${String(s) === S.section ? 'selected' : ''}>فصل ${esc(s ?? '—')}</option>`).join('')}</select>
      <div class="ng-seg"><button type="button" class="${S.detail ? '' : 'on'}" data-detail="0">مجموع المادة</button><button type="button" class="${S.detail ? 'on' : ''}" data-detail="1">أعمدة المادة</button></div>${tools()}</div>
    <div class="ng-card"><div class="ng-tw"><table class="ng-t sheet">
      <thead><tr><th class="l" ${S.detail ? 'rowspan="2"' : ''}>الطالب</th>${head1}<th ${S.detail ? 'rowspan="2"' : ''}>النسبة</th><th ${S.detail ? 'rowspan="2"' : ''}>الترتيب</th></tr>${head2}</thead>
      <tbody>${studs.map(st => `<tr><td class="l"><b>${esc(st.name)}</b></td>${subjects.map(s => cell(st.by[s], s)).join('')}<td class="avg">${st.incomplete ? '<span class="mut">غير مكتملة</span>' : fmt(r1(st.pct)) + '%'}</td><td>${st.rank || '—'}</td></tr>`).join('')}</tbody>
    </table></div><div class="ng-note">${studs.length} طالبًا. النسبة والترتيب لمن اكتملت درجاته في كل المواد. المجموع الأحمر: أقل من 50% في المادة.</div></div>`;
  $('ng-sec').onchange = e => { S.section = e.target.value; render(); };
  document.querySelectorAll('#ng-body [data-detail]').forEach(b => b.onclick = () => { S.detail = b.dataset.detail === '1'; render(); });
  bindCommon(x => {
    const head = ['الطالب', 'الهوية', ...subjects.flatMap(s => S.detail ? [...colsOf[s].map(c => `${s} — ${c.n} (${c.max})`), `${s} — المجموع`] : [`${s} (${colsOf[s].reduce((a, c) => a + Number(c.max), 0)})`]), 'النسبة %', 'الترتيب'];
    const body = studs.map(st => [st.name, st.nid, ...subjects.flatMap(s => { const r = st.by[s]; if (!r) return S.detail ? [...colsOf[s].map(() => ''), ''] : ['']; const sum = r.c.status === 'ok' ? r.c.tot : STATUS_TXT[r.c.status]; return S.detail ? [...(r.cols || []).map(c => c.a === '2' ? 'غ' : c.a === '3' ? 'غش' : c.a === '4' ? 0 : (c.v === '' ? '' : Number(c.v))), sum] : [sum]; }), st.incomplete ? '' : r1(st.pct), st.rank || '']);
    out(x, `كشف درجات ${GFULL[S.grade]} / فصل ${S.section} — ${pLabel(S.period)}`, head, body, true);
  });
}

/* ---------- 3) المتعثرون والمتفوقون ---------- */
async function renderRisk() {
  const all = await rowsFor(S.period);
  const rows = all.filter(r => !S.grade || r.grade_level === S.grade);
  const byStu = new Map();
  rows.forEach(r => { if (!byStu.has(r.student_nid)) byStu.set(r.student_nid, { nid: r.student_nid, name: r.student_name, grade: r.grade_level, section: r.class_section, list: [] }); byStu.get(r.student_nid).list.push(r); });
  const low = [], high = [];
  byStu.forEach(s => {
    const weak = s.list.filter(r => r.c.pct != null && r.c.pct < S.low).sort((a, b) => a.c.pct - b.c.pct);
    if (weak.length) low.push({ ...s, weak });
    const ok = s.list.filter(r => r.c.status === 'ok');
    if (ok.length === s.list.length && ok.length && ok.every(r => r.c.pct >= S.high)) high.push({ ...s, avg: ok.reduce((a, r) => a + r.c.pct, 0) / ok.length });
  });
  low.sort((a, b) => b.weak.length - a.weak.length || sortAr(a.name, b.name));
  high.sort((a, b) => b.avg - a.avg);
  const bySubj = {}; low.forEach(s => s.weak.forEach(r => { bySubj[r.subject] = (bySubj[r.subject] || 0) + 1; }));
  $('ng-body').innerHTML = `
    <div class="ng-bar">${gradeSel(all)}
      <label class="ng-lbl">متعثر إذا أقل من <input type="number" id="ng-low" min="1" max="99" value="${S.low}">%</label>
      <label class="ng-lbl">متفوق إذا ${'\u2265'} <input type="number" id="ng-high" min="1" max="100" value="${S.high}">% في كل المواد</label>${tools()}</div>
    <div class="ng-kpis"><div class="warn"><b>${low.length}</b><span>طالبًا متعثرًا في مادة على الأقل</span></div><div class="warn"><b>${low.filter(s => s.weak.length >= 3).length}</b><span>متعثر في 3 مواد فأكثر</span></div><div class="good"><b>${high.length}</b><span>طالبًا متفوقًا</span></div></div>
    ${Object.keys(bySubj).length ? `<div class="ng-card"><h4>المواد الأكثر تعثرًا</h4><div class="ng-chips">${Object.entries(bySubj).sort((a, b) => b[1] - a[1]).map(([s, n]) => `<span class="ng-chip">${esc(s)} <b>${n}</b></span>`).join('')}</div></div>` : ''}
    <div class="ng-cols">
      <div class="ng-card"><h4>المتعثرون <small>أقل من ${S.low}%</small></h4>${low.length ? `<div class="ng-tw"><table class="ng-t"><thead><tr><th class="l">الطالب</th><th>الفصل</th><th class="l">المواد</th></tr></thead><tbody>
        ${low.map(s => `<tr><td class="l"><b>${esc(s.name)}</b></td><td>${esc(gShort(s.grade))} / ${esc(s.section ?? '—')}</td><td class="l">${s.weak.map(r => `<span class="ng-tag low">${esc(r.subject)} ${fmt(r1(r.c.pct))}%</span>`).join('')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="ng-empty sm">لا يوجد متعثرون بهذه النسبة.</div>'}</div>
      <div class="ng-card"><h4>المتفوقون <small>${'\u2265'} ${S.high}% في كل المواد</small></h4>${high.length ? `<div class="ng-tw"><table class="ng-t"><thead><tr><th class="l">الطالب</th><th>الفصل</th><th>المتوسط</th></tr></thead><tbody>
        ${high.map(s => `<tr><td class="l"><b>${esc(s.name)}</b></td><td>${esc(gShort(s.grade))} / ${esc(s.section ?? '—')}</td><td class="avg">${fmt(r1(s.avg))}%</td></tr>`).join('')}</tbody></table></div>` : '<div class="ng-empty sm">لا يوجد متفوقون بهذه النسبة.</div>'}</div>
    </div>`;
  const num = (id, key) => { const el = $(id); el.onchange = () => { const v = Number(el.value); if (v > 0 && v <= 100) { S[key] = v; render(); } }; };
  num('ng-low', 'low'); num('ng-high', 'high');
  bindCommon(x => out(x, `المتعثرون والمتفوقون — ${pLabel(S.period)}`, ['التصنيف', 'الطالب', 'الهوية', 'الصف / الفصل', 'التفاصيل'],
    [...low.map(s => ['متعثر', s.name, s.nid, `${gShort(s.grade)} / ${s.section ?? '—'}`, s.weak.map(r => `${r.subject} ${r1(r.c.pct)}%`).join('، ')]),
     ...high.map(s => ['متفوق', s.name, s.nid, `${gShort(s.grade)} / ${s.section ?? '—'}`, `المتوسط ${r1(s.avg)}%`])]));
}

/* ---------- 4) مقارنة الفترتين ---------- */
async function renderCompare() {
  const avail = S.periods;
  if (avail.length < 2) { $('ng-body').innerHTML = `<div class="ng-empty">المقارنة تحتاج درجات فترتين. المحفوظ حاليًا: ${avail.map(pLabel).join('، ') || 'لا شيء'}. اسحب درجات الفترة الأخرى من الأداة.</div>`; return; }
  if (!avail.includes(S.cmpA)) S.cmpA = avail[0];
  if (!avail.includes(S.cmpB) || S.cmpB === S.cmpA) S.cmpB = avail.find(p => p !== S.cmpA);
  const [A, B] = await Promise.all([rowsFor(S.cmpA), rowsFor(S.cmpB)]);
  const key = r => `${r.student_nid}|${r.subject}`;
  const mapA = new Map(A.map(r => [key(r), r]));
  const pairs = B.filter(r => (!S.grade || r.grade_level === S.grade) && r.c.pct != null && mapA.has(key(r)) && mapA.get(key(r)).c.pct != null)
    .map(r => ({ r, a: mapA.get(key(r)).c.pct, b: r.c.pct, d: r.c.pct - mapA.get(key(r)).c.pct }));
  const subj = {}; pairs.forEach(p => { const s = subj[p.r.subject] || (subj[p.r.subject] = { n: 0, a: 0, b: 0 }); s.n++; s.a += p.a; s.b += p.b; });
  const subjList = Object.entries(subj).map(([s, o]) => ({ s, a: o.a / o.n, b: o.b / o.n, d: (o.b - o.a) / o.n, n: o.n })).sort((x, y) => x.d - y.d);
  const sorted = pairs.slice().sort((x, y) => S.cmpOrder === 'down' ? x.d - y.d : y.d - x.d).filter(p => S.cmpOrder === 'down' ? p.d < 0 : p.d > 0);
  const top = sorted.slice(0, 150);
  const down = pairs.filter(p => p.d <= -10).length, up = pairs.filter(p => p.d >= 10).length;
  const opt = (sel) => avail.map(p => `<option value="${esc(p)}" ${p === sel ? 'selected' : ''}>${esc(pLabel(p))}</option>`).join('');
  const maxAbs = Math.max(1, ...subjList.map(x => Math.abs(x.d)));
  $('ng-body').innerHTML = `
    <div class="ng-bar">${gradeSel(B)}
      <label class="ng-lbl">من <select id="ng-a">${opt(S.cmpA)}</select></label><label class="ng-lbl">إلى <select id="ng-b">${opt(S.cmpB)}</select></label>${tools()}</div>
    <div class="ng-kpis"><div><b>${pairs.length}</b><span>درجة مادة مقارنة</span></div><div class="warn"><b>${down}</b><span>تراجع 10 نقاط فأكثر</span></div><div class="good"><b>${up}</b><span>تحسّن 10 نقاط فأكثر</span></div></div>
    <div class="ng-card"><h4>متوسط التغيّر لكل مادة <small>${esc(pLabel(S.cmpA))} ← ${esc(pLabel(S.cmpB))}</small></h4>
      <div class="ng-diverge">${subjList.map(x => `<div class="ng-dv"><span class="n">${esc(x.s)}</span><div class="ng-dv-axis"><i class="${x.d < 0 ? 'neg' : 'pos'}" style="width:${(Math.abs(x.d) / maxAbs) * 50}%"></i></div><b class="${x.d < 0 ? 'neg' : 'pos'}">${x.d > 0 ? '+' : ''}${fmt(r1(x.d))}</b><small>${fmt(r1(x.a))}% ← ${fmt(r1(x.b))}%</small></div>`).join('')}</div></div>
    <div class="ng-card"><div class="ng-h4row"><h4>${S.cmpOrder === 'down' ? 'الأكثر تراجعًا' : 'الأكثر تحسّنًا'} <small>${sorted.length} حالة${sorted.length > top.length ? `، يُعرض أول ${top.length}` : ''}</small></h4>
      <div class="ng-seg"><button type="button" class="${S.cmpOrder === 'down' ? 'on' : ''}" data-ord="down">التراجع</button><button type="button" class="${S.cmpOrder === 'up' ? 'on' : ''}" data-ord="up">التحسّن</button></div></div>
      <div class="ng-tw"><table class="ng-t"><thead><tr><th class="l">الطالب</th><th>الفصل</th><th>المادة</th><th>${esc(pLabel(S.cmpA))}</th><th>${esc(pLabel(S.cmpB))}</th><th>الفرق</th></tr></thead><tbody>
      ${top.map(p => `<tr><td class="l"><b>${esc(p.r.student_name)}</b></td><td>${esc(gShort(p.r.grade_level))} / ${esc(p.r.class_section ?? '—')}</td><td>${esc(p.r.subject)}</td><td>${fmt(r1(p.a))}%</td><td>${fmt(r1(p.b))}%</td><td class="${p.d < 0 ? 'neg' : 'pos'}">${p.d > 0 ? '+' : ''}${fmt(r1(p.d))}</td></tr>`).join('')}</tbody></table></div>
      <div class="ng-note">الفرق بالنقاط المئوية لنسبة المادة. لا تدخل المقارنة إلا المواد المكتملة في الفترتين.</div></div>`;
  $('ng-a').onchange = e => { S.cmpA = e.target.value; render(); };
  $('ng-b').onchange = e => { S.cmpB = e.target.value; render(); };
  document.querySelectorAll('#ng-body [data-ord]').forEach(b => b.onclick = () => { S.cmpOrder = b.dataset.ord; render(); });
  bindCommon(x => out(x, `مقارنة ${pLabel(S.cmpA)} و${pLabel(S.cmpB)}`, ['الطالب', 'الهوية', 'الصف / الفصل', 'المادة', `${pLabel(S.cmpA)} %`, `${pLabel(S.cmpB)} %`, 'الفرق'],
    pairs.slice().sort((x, y) => x.d - y.d).map(p => [p.r.student_name, p.r.student_nid, `${gShort(p.r.grade_level)} / ${p.r.class_section ?? '—'}`, p.r.subject, r1(p.a), r1(p.b), r1(p.d)])));
}

/* ---------- التصدير والطباعة ---------- */
async function out(kind, title, head, body, landscape) {
  if (kind === 'xlsx') {
    await loadXLSX();
    const ws = XLSX.utils.aoa_to_sheet([head, ...body]);
    ws['!cols'] = head.map((h, i) => ({ wch: Math.min(40, Math.max(8, String(h).length + 2, ...body.slice(0, 200).map(r => String(r[i] ?? '').length + 2))) }));
    ws['!views'] = [{ RTL: true }];
    const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(wb, ws, 'التقرير');
    XLSX.writeFile(wb, `${title.replace(/[\\/:*?"<>|]/g, '-')}.xlsx`);
    return;
  }
  const semObj = S.sems.find(x => x.k === S.sem) || {};
  const html = `<div class="ttl"><h1>${esc(title)}</h1><div class="sub">${esc([semObj.year, semObj.sem, S.grade && S.tab !== 'sheet' ? GFULL[S.grade] : ''].filter(Boolean).join(' — '))}</div></div>
    <table class="rp"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <div class="foot">المصدر: درجات نور كما سُحبت إلى مُدار — طُبع ${new Date().toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })}</div>`;
  const css = `${OFFICIAL_CSS} @page{ size:A4 ${landscape || head.length > 9 ? 'landscape' : 'portrait'}; margin:10mm; } body{ font-family:Tajawal, Tahoma, Arial, sans-serif; color:#13233F; margin:0; }
    .ttl{ text-align:center; margin:4px 0 10px; } .ttl h1{ font-size:17px; margin:0 0 3px; } .ttl .sub{ font-size:12px; color:#5A6475; }
    table.rp{ width:100%; border-collapse:collapse; font-size:${head.length > 14 ? 8.5 : 10.5}px; } table.rp th{ background:#EEF2F7; } table.rp th, table.rp td{ border:1px solid #D9E0EA; padding:4px 5px; text-align:center; } table.rp td:first-child{ text-align:right; font-weight:600; }
    table.rp tr{ break-inside:avoid; } table.rp thead{ display:table-header-group; } .foot{ margin-top:12px; font-size:10px; color:#8A94A6; text-align:center; }`;
  const w = window.open('', '_blank'); if (!w) { alert('اسمح بالنوافذ المنبثقة للطباعة'); return; }
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>${officialFrame(html, [printOrgName(), [semObj.year, semObj.sem].filter(Boolean).join(' — ')])}</body></html>`);
  w.document.close(); setTimeout(() => w.print(), 400);
}
