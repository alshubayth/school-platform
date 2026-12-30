import { sb, currentUserId, setupCollapsible, backToTiles, gradeLabels, currentSchoolId, readScopedBySchool, writeWithSchool, setSubRoute, printOrgName, printLogo, firstName as firstNameOf, schoolBrand, ASSET_VERSION } from './core.js';
import { initOverlayCard, setOverlayPeriod } from './overlay-print.js';
import { loadXLSX } from './lib-loader.js';

// شعار الترويسة من هوية المدرسة (printLogo بملف core.js)

document.getElementById('exam-period-toggle').addEventListener('click', () => {
  const body = document.getElementById('exam-period-body');
  const open = body.classList.toggle('hidden') === false;
  document.querySelector('#exam-period-toggle span').textContent = open ? 'إلغاء' : '+ فترة جديدة';
  document.getElementById('exam-period-toggle').classList.toggle('btn-secondary', open);
  if (open) document.getElementById('exam-period-name').focus();
});

/* إدراج المتغيرات بالسحب أو بالضغط */
function insertAtCursor(textarea, text) {
  const start = textarea.selectionStart != null ? textarea.selectionStart : textarea.value.length;
  const end = textarea.selectionEnd != null ? textarea.selectionEnd : textarea.value.length;
  textarea.value = textarea.value.slice(0, start) + text + textarea.value.slice(end);
  const newPos = start + text.length;
  textarea.focus();
  textarea.setSelectionRange(newPos, newPos);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

document.querySelectorAll('.exam-var-chip').forEach(chip => {
  chip.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', chip.dataset.var);
    e.dataTransfer.effectAllowed = 'copy';
  });
  chip.addEventListener('click', () => {
    const textarea = document.getElementById('exam-message-template');
    insertAtCursor(textarea, chip.dataset.var);
  });
});

const messageTemplateEl = document.getElementById('exam-message-template');
messageTemplateEl.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
messageTemplateEl.addEventListener('drop', (e) => {
  e.preventDefault();
  const varText = e.dataTransfer.getData('text/plain');
  if (!varText) return;
  insertAtCursor(messageTemplateEl, varText);
});

let currentPeriodId = null;
let currentPeriodRow = null;

export async function loadExamsModule(sub = null) {
  initOverlayCard();
  showListView(true);
  await Promise.all([refreshStudentStats(), refreshPeriodsList()]);
  if (sub) {
    const p = periodsCache.find(x => String(x.id) === String(sub));
    if (p) { selectPeriod(p); return; }
    setSubRoute(null, true);
  }
}

function showListView(resetRoute = false) {
  document.getElementById('exam-list-view').classList.remove('hidden');
  document.getElementById('exam-period-detail').classList.add('hidden');
  currentPeriodId = null;
  currentPeriodRow = null;
  if (resetRoute) return;
  setSubRoute(null);
  window.scrollTo(0, 0);
}
async function backToList() { showListView(); await refreshPeriodsList(); }
document.getElementById('exam-back-to-list').addEventListener('click', backToList);
document.getElementById('exam-finish-btn').addEventListener('click', backToList);

/* ---------- استيراد الطلاب ---------- */
async function refreshStudentStats() {
  const { data } = await readScopedBySchool(scoped => {
    let q = sb.from('students').select('grade_level');
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q;
  });
  const grades = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
  const counts = { first_intermediate: 0, second_intermediate: 0, third_intermediate: 0 };
  (data || []).forEach(s => { if (counts[s.grade_level] !== undefined) counts[s.grade_level]++; });
  const container = document.getElementById('exam-student-stats');
  const total = counts.first_intermediate + counts.second_intermediate + counts.third_intermediate;
  container.innerHTML = `<span class="ess-total">${total} طالب</span>` + grades.map(g => `<span class="ess-chip">${gradeLabels[g]} <b>${counts[g]}</b></span>`).join('');
}

/* ---------- فترات الاختبار ---------- */
document.getElementById('exam-period-add').addEventListener('click', async () => {
  const name = document.getElementById('exam-period-name').value.trim();
  const academicYear = document.getElementById('exam-academic-year').value.trim();
  const semester = document.getElementById('exam-semester').value;
  const committeeCount = parseInt(document.getElementById('exam-committee-count').value);
  const seatFirst = parseInt(document.getElementById('exam-seat-first').value) || 1;
  const seatSecond = parseInt(document.getElementById('exam-seat-second').value) || 1;
  const seatThird = parseInt(document.getElementById('exam-seat-third').value) || 1;
  const specialSeatStart = parseInt(document.getElementById('exam-special-seat-start').value) || 1;
  const errEl = document.getElementById('exam-period-error');
  errEl.style.display = 'none';

  if (!name || !committeeCount || committeeCount < 1) {
    errEl.textContent = 'اكتب اسم الفترة وعدد اللجان أولًا';
    errEl.style.display = 'block';
    return;
  }

  const { error } = await writeWithSchool(extra => sb.from('exam_periods').insert({
    name, academic_year: academicYear || null, semester,
    committee_count: committeeCount,
    seat_start_first: seatFirst, seat_start_second: seatSecond, seat_start_third: seatThird,
    special_seat_start: specialSeatStart, created_by: currentUserId,
    ...extra,
  }));
  if (error) { errEl.textContent = 'تعذر الإنشاء: ' + error.message; errEl.style.display = 'block'; return; }

  document.getElementById('exam-period-name').value = '';
  document.getElementById('exam-academic-year').value = '';
  document.getElementById('exam-committee-count').value = '';
  document.getElementById('exam-period-toggle').click();
  await refreshPeriodsList();
});

let periodsCache = [];
let progressByPeriod = new Map(); // period_id -> { located, special, students }

const STEP_TITLES = ['الإعداد', 'اللجنة الخاصة', 'التوزيع', 'الطباعة', 'الرسائل', 'الملاحظة', 'متابعة اللجان'];
// الخطوة الحالية للفترة: 1 لو المقرات ناقصة، 3 لو ما تولّد التوزيع، 4 بعد التوليد
function periodStage(p) {
  const pr = progressByPeriod.get(p.id) || {};
  if (p.generated_at) return 4;
  if ((pr.located || 0) < (p.committee_count || 0)) return 1;
  return 3;
}
function escHtml(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmtDate(iso) { try { return new Date(iso).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long' }); } catch { return ''; } }

async function loadPeriodProgress(ids) {
  progressByPeriod = new Map();
  if (!ids.length) return;
  const [{ data: locs }, { data: specials }] = await Promise.all([
    readScopedBySchool(scoped => {
      let q = sb.from('exam_committee_locations').select('period_id, committee_number, location').in('period_id', ids);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
    readScopedBySchool(scoped => {
      let q = sb.from('exam_special_members').select('period_id').in('period_id', ids);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
  ]);
  ids.forEach(id => progressByPeriod.set(id, { located: 0, special: 0 }));
  (locs || []).forEach(l => { const e = progressByPeriod.get(l.period_id); if (e && String(l.location || '').trim()) e.located++; });
  (specials || []).forEach(m => { const e = progressByPeriod.get(m.period_id); if (e) e.special++; });
}

async function refreshPeriodsList() {
  const { data } = await readScopedBySchool(scoped => {
    let q = sb.from('exam_periods').select('*');
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q.order('created_at', { ascending: false });
  });
  periodsCache = data || [];
  await loadPeriodProgress(periodsCache.map(p => p.id));
  const list = document.getElementById('exam-periods-list');
  list.innerHTML = '';
  if (!periodsCache.length) {
    list.innerHTML = '<div class="ex-empty"><b>لا توجد فترات اختبار بعد</b><span>اضغط «+ فترة جديدة» وحدد عدد اللجان وبداية أرقام الجلوس.</span></div>';
    return;
  }
  periodsCache.forEach(p => {
    const stage = periodStage(p);
    const pr = progressByPeriod.get(p.id) || {};
    const card = document.createElement('div');
    card.className = 'ex-period-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    const meta = [p.academic_year, p.semester, `${p.committee_count} ${p.committee_count >= 3 && p.committee_count <= 10 ? 'لجان' : 'لجنة'}`].filter(Boolean).map(escHtml).join(' · ');
    const stageText = p.generated_at ? `تم التوليد ${fmtDate(p.generated_at)} · جاهزة للطباعة` : stage === 1 ? `الخطوة 1 من 5 · مقرات اللجان ${pr.located || 0} من ${p.committee_count}` : 'الخطوة 3 من 5 · بانتظار توليد التوزيع';
    card.innerHTML = `
      <div class="epc-top">
        <div class="epc-titles"><b>${escHtml(p.name)}</b><span>${meta}</span></div>
        <button type="button" class="text-action-btn epc-del" style="color:var(--danger) !important;">حذف</button>
      </div>
      <div class="epc-bar">${[1, 2, 3, 4, 5].map(i => `<i class="${i < stage || (p.generated_at && i <= 3) ? 'on' : i === stage ? 'cur' : ''}"></i>`).join('')}</div>
      <div class="epc-stage ${p.generated_at ? 'ok' : ''}">${stageText}${pr.special ? ` · اللجنة الخاصة: ${pr.special}` : ''}</div>`;
    const open = () => selectPeriod(p);
    card.addEventListener('click', (e) => { if (!e.target.closest('.epc-del')) open(); });
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    card.querySelector('.epc-del').addEventListener('click', async () => {
      if (!confirm(`هل أنت متأكد من حذف الفترة "${p.name}"؟ سيؤدي ذلك إلى حذف التوزيع المرتبط بها كاملًا.`)) return;
      await sb.from('exam_periods').delete().eq('id', p.id);
      await refreshPeriodsList();
    });
    list.appendChild(card);
  });
}

let currentStep = 1;
async function selectPeriod(period) {
  currentPeriodId = period.id;
  currentPeriodRow = period;
  document.getElementById('exam-list-view').classList.add('hidden');
  document.getElementById('exam-period-detail').classList.remove('hidden');
  document.getElementById('exam-detail-title').textContent = period.name;
  renderPeriodMeta();
  fillEditForm();
  document.getElementById('exam-special-search').value = '';
  document.getElementById('exam-special-search-results').innerHTML = '';
  setSubRoute(period.id);
  window.scrollTo(0, 0);
  if (!progressByPeriod.has(period.id)) await loadPeriodProgress([period.id]);
  goStep(periodStage(period));
  await Promise.all([refreshSpecialList(), refreshResults(), refreshCommitteeLocations()]);
  setOverlayPeriod(period.id); // بطاقة "الطباعة على النموذج المعتمد" تستخدم لجان وأرقام جلوس هذي الفترة
}

function renderPeriodMeta() {
  const p = currentPeriodRow;
  if (!p) return;
  document.getElementById('exam-detail-meta').textContent = [p.academic_year, p.semester, `${p.committee_count} ${p.committee_count >= 3 && p.committee_count <= 10 ? 'لجان' : 'لجنة'}`].filter(Boolean).join(' · ');
}

/* شريط الخطوات: كل خطوة توضح حالتها (مكتملة / الحالية / اختيارية) */
function renderSteps() {
  const p = currentPeriodRow;
  if (!p) return;
  const pr = progressByPeriod.get(p.id) || { located: 0, special: 0 };
  const states = [
    { done: pr.located >= p.committee_count, note: `${pr.located} من ${p.committee_count} مقر` },
    { done: pr.special > 0, note: pr.special ? `${pr.special} طالب` : 'اختيارية' },
    { done: !!p.generated_at, note: p.generated_at ? 'تم التوليد' : 'لم يُولَّد' },
    { done: false, note: p.generated_at ? 'جاهزة' : 'بعد التوليد' },
    { done: false, note: 'إكسل' },
    { done: false, note: 'الجلسات والملاحظون' },
    { done: false, note: 'التحضير والغياب' },
  ];
  const nav = document.getElementById('exam-steps');
  nav.innerHTML = STEP_TITLES.map((t, i) => {
    const n = i + 1, st = states[i];
    return `<button type="button" class="ex-step-btn ${n === currentStep ? 'cur' : ''} ${st.done ? 'done' : ''}" data-step="${n}" ${n === currentStep ? 'aria-current="step"' : ''}>
      <span class="esb-num">${st.done ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>' : n}</span>
      <span class="esb-txt"><b>${t}</b><span>${st.note}</span></span></button>`;
  }).join('');
  nav.querySelectorAll('.ex-step-btn').forEach(b => b.addEventListener('click', () => goStep(+b.dataset.step)));
  const cnt = document.getElementById('exam-locations-count');
  if (cnt) { cnt.textContent = `${pr.located} من ${p.committee_count}`; cnt.classList.toggle('ok', pr.located >= p.committee_count); }
  // بوابة الطباعة: الكشوف والملصقات تحتاج توزيع مولّد
  const gen = !!p.generated_at;
  document.getElementById('exam-print-gate').classList.toggle('hidden', gen);
  document.querySelectorAll('#exam-period-detail .ex-print-tile').forEach(b => { b.disabled = !gen; });
  // ملصقات اعتزاز بهوية الهيئة الملكية، فتظهر لمدارسها فقط
  document.getElementById('exam-labels-etizaz-btn').classList.toggle('hidden', schoolBrand.authority !== 'rc');
  const st = document.getElementById('exam-generate-state');
  if (st) st.innerHTML = gen
    ? `<span class="ex-dot ok"></span><span>تم التوليد ${fmtDate(p.generated_at)}. إعادة التوليد تعيد ترقيم الكل من الصفر.</span>`
    : `<span class="ex-dot"></span><span>لم يتم التوليد بعد. تأكد من اللجنة الخاصة قبل التوليد.</span>`;
  document.getElementById('exam-generate-btn').textContent = gen ? 'إعادة توليد التوزيع' : 'توليد التوزيع والترقيم';
}

function goStep(n) {
  currentStep = Math.max(1, Math.min(STEP_TITLES.length, n));
  document.querySelectorAll('#exam-period-detail .ex-step').forEach(sec => sec.classList.toggle('hidden', +sec.dataset.step !== currentStep));
  if (currentStep === 5 && currentPeriodRow) emLoad();
  if (currentStep === 6 && currentPeriodRow) import('./exam-proctors.js?v=' + ASSET_VERSION).then(m => m.renderProctorStep(document.getElementById('exam-proctors'), currentPeriodRow));
  if (currentStep === 7 && currentPeriodRow) import('./exam-proctors.js?v=' + ASSET_VERSION).then(m => m.renderMonitorStep(document.getElementById('exam-monitor'), currentPeriodRow));
  renderSteps();
  const nav = document.getElementById('exam-steps'), cur = nav.querySelector('.ex-step-btn.cur');
  if (cur && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = cur.offsetLeft - (nav.clientWidth - cur.offsetWidth) / 2;
}
document.querySelectorAll('#exam-period-detail .ex-next').forEach(b => b.addEventListener('click', () => {
  goStep(+b.dataset.go);
  document.getElementById('exam-steps').scrollIntoView({ block: 'start', behavior: 'smooth' });
}));

/* ---------- تعديل بيانات الفترة ---------- */
const EDIT_FIELDS = [
  ['exam-edit-name', 'name', 'text'], ['exam-edit-year', 'academic_year', 'text'], ['exam-edit-semester', 'semester', 'text'],
  ['exam-edit-committees', 'committee_count', 'num'], ['exam-edit-seat-first', 'seat_start_first', 'num'],
  ['exam-edit-seat-second', 'seat_start_second', 'num'], ['exam-edit-seat-third', 'seat_start_third', 'num'],
  ['exam-edit-seat-special', 'special_seat_start', 'num'],
];
function fillEditForm() {
  const p = currentPeriodRow;
  const sem = document.getElementById('exam-edit-semester');
  if (p.semester && ![...sem.options].some(o => o.value === p.semester)) sem.add(new Option(p.semester, p.semester));
  EDIT_FIELDS.forEach(([id, col]) => { document.getElementById(id).value = p[col] == null ? '' : p[col]; });
  document.getElementById('exam-edit-warn').classList.add('hidden');
  document.getElementById('exam-edit-error').style.display = 'none';
  document.getElementById('exam-edit-ok').classList.add('hidden');
}
document.getElementById('exam-edit-save').addEventListener('click', async () => {
  const p = currentPeriodRow;
  const errEl = document.getElementById('exam-edit-error');
  errEl.style.display = 'none';
  if (!p) return;
  const upd = {};
  EDIT_FIELDS.forEach(([id, col, kind]) => {
    const raw = document.getElementById(id).value.trim();
    upd[col] = kind === 'num' ? (parseInt(raw) || null) : (raw || null);
  });
  if (!upd.name || !upd.committee_count || upd.committee_count < 1) { errEl.textContent = 'اسم الفترة وعدد اللجان مطلوبة'; errEl.style.display = 'block'; return; }
  ['seat_start_first', 'seat_start_second', 'seat_start_third', 'special_seat_start'].forEach(k => { if (!upd[k]) upd[k] = 1; });
  const structural = ['committee_count', 'seat_start_first', 'seat_start_second', 'seat_start_third', 'special_seat_start'].some(k => Number(upd[k]) !== Number(p[k]));
  const { error } = await sb.from('exam_periods').update(upd).eq('id', p.id);
  if (error) { errEl.textContent = 'تعذر الحفظ: ' + error.message; errEl.style.display = 'block'; return; }
  Object.assign(p, upd);
  document.getElementById('exam-detail-title').textContent = p.name;
  renderPeriodMeta();
  document.getElementById('exam-edit-warn').classList.toggle('hidden', !(structural && p.generated_at));
  const ok = document.getElementById('exam-edit-ok');
  ok.classList.remove('hidden'); setTimeout(() => ok.classList.add('hidden'), 1800);
  await refreshCommitteeLocations();
});

/* ---------- مقرات اللجان ---------- */
let locStudentTotal = 0;
async function refreshCommitteeLocations() {
  const container = document.getElementById('exam-locations-list');
  container.innerHTML = '';
  if (!currentPeriodId || !currentPeriodRow) return;

  const [{ data }, { count: stuCount }, { count: spCount }] = await Promise.all([
    readScopedBySchool(scoped => {
      let q = sb.from('exam_committee_locations').select('committee_number, location, capacity, cols').eq('period_id', currentPeriodId);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
    readScopedBySchool(scoped => { let q = sb.from('students').select('id', { count: 'exact', head: true }); if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; }),
    readScopedBySchool(scoped => { let q = sb.from('exam_special_members').select('id', { count: 'exact', head: true }).eq('period_id', currentPeriodId); if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; }),
  ]);
  locStudentTotal = Math.max(0, (stuCount || 0) - (spCount || 0));
  const existing = {};
  (data || []).forEach(row => { existing[row.committee_number] = row; });

  container.className = 'ex-loc-table';
  container.innerHTML = `<div class="exl-head"><span>اللجنة</span><span>المقر</span><span>السعة</span><span>أعمدة المقاعد</span></div>` +
    Array.from({ length: currentPeriodRow.committee_count }, (_, k) => k + 1).map(i => { const r = existing[i] || {};
      return `<div class="exl-row"><b>لجنة ${i}</b>
        <input type="text" class="exam-location-input" data-committee="${i}" placeholder="مثال: الفصل 101" value="${escHtml(r.location || '')}" />
        <input type="number" class="exam-cap-input" data-committee="${i}" min="1" max="200" placeholder="تلقائي" value="${r.capacity ?? ''}" />
        <input type="number" class="exam-cols-input" data-committee="${i}" min="1" max="12" placeholder="6" value="${r.cols ?? ''}" /></div>`; }).join('') +
    `<div class="exl-tools"><label>تعبئة سعة كل اللجان: <input type="number" id="exl-fill-cap" min="1" max="200" placeholder="مثال: 34"></label><label>أعمدة كل اللجان: <input type="number" id="exl-fill-cols" min="1" max="12" placeholder="6"></label><button type="button" class="text-action-btn" id="exl-fill">تطبيق على الكل</button></div>
    <div class="exl-sum" id="exl-sum"></div>`;
  const sum = () => {
    const caps = [...container.querySelectorAll('.exam-cap-input')].map(i => parseInt(i.value)).filter(n => n > 0);
    const all = caps.length === currentPeriodRow.committee_count, tot = caps.reduce((a, b) => a + b, 0);
    const el = $('exl-sum');
    if (!caps.length) { el.className = 'exl-sum'; el.innerHTML = `${locStudentTotal} طالب يتوزعون بالتساوي على ${currentPeriodRow.committee_count} لجنة (نحو ${Math.ceil(locStudentTotal / currentPeriodRow.committee_count)} في كل لجنة). حدد السعة إذا اختلفت أحجام القاعات.`; return; }
    const short = all && tot < locStudentTotal;
    el.className = 'exl-sum ' + (short ? 'bad' : 'ok');
    el.innerHTML = all ? `السعة الإجمالية <b>${tot}</b> مقعدًا لعدد <b>${locStudentTotal}</b> طالب${short ? ` · ينقص ${locStudentTotal - tot} مقعدًا: زِد السعة أو عدد اللجان` : ` · يتوزع الطلاب على اللجان بنسبة سعتها`}`
      : `حُددت سعة ${caps.length} من ${currentPeriodRow.committee_count} لجنة. اللجان بلا سعة تأخذ نصيبًا متوسطًا.`;
  };
  container.addEventListener('input', sum);
  $('exl-fill').onclick = () => {
    const c = $('exl-fill-cap').value, k = $('exl-fill-cols').value;
    if (c) container.querySelectorAll('.exam-cap-input').forEach(i => { i.value = c; });
    if (k) container.querySelectorAll('.exam-cols-input').forEach(i => { i.value = k; });
    sum();
  };
  sum();
  const pr = progressByPeriod.get(currentPeriodId) || { located: 0, special: 0 };
  pr.located = Object.entries(existing).filter(([n, v]) => +n <= currentPeriodRow.committee_count && String(v.location || '').trim()).length;
  progressByPeriod.set(currentPeriodId, pr);
  renderSteps();
}
const $ = id => document.getElementById(id);

document.getElementById('exam-locations-save').addEventListener('click', async () => {
  const errEl = document.getElementById('exam-locations-error');
  const successEl = document.getElementById('exam-locations-success');
  errEl.style.display = 'none';
  successEl.style.display = 'none';
  if (!currentPeriodId) return;
  const val = (sel, i, lo, hi) => { const v = parseInt((document.querySelector(`${sel}[data-committee="${i}"]`) || {}).value); return v >= lo && v <= hi ? v : null; };
  const rows = Array.from(document.querySelectorAll('.exam-location-input')).map(input => { const i = parseInt(input.dataset.committee); return {
    period_id: currentPeriodId,
    committee_number: i,
    location: input.value.trim(),
    capacity: val('.exam-cap-input', i, 1, 200),
    cols: val('.exam-cols-input', i, 1, 12),
  }; });

  const { error } = await writeWithSchool(extra => sb.from('exam_committee_locations').upsert(rows.map(r => ({ ...r, ...extra })), { onConflict: 'period_id,committee_number' }));
  if (error) { errEl.textContent = 'تعذر الحفظ: ' + error.message; errEl.style.display = 'block'; return; }
  successEl.style.display = 'block';
  setTimeout(() => { successEl.style.display = 'none'; }, 2000);
  await refreshCommitteeLocations();
});

/* ---------- اللجنة الخاصة ---------- */
document.getElementById('exam-special-search-btn').addEventListener('click', async () => {
  const q = document.getElementById('exam-special-search').value.trim();
  const resultsEl = document.getElementById('exam-special-search-results');
  resultsEl.innerHTML = '';
  if (!q || !currentPeriodId) return;

  const { data } = await readScopedBySchool(scoped => {
    let query = sb.from('students').select('id, full_name, national_id, grade_level')
      .or(`full_name.ilike.%${q.replace(/[,()%*\\]/g, ' ')}%,national_id.ilike.%${q.replace(/[,()%*\\]/g, ' ')}%`);
    if (scoped && currentSchoolId) query = query.eq('school_id', currentSchoolId);
    return query.order('full_name').limit(15);
  });

  if (!data || data.length === 0) {
    resultsEl.innerHTML = '<div class="placeholder" style="padding:14px;"><p>لا توجد نتائج</p></div>';
    return;
  }
  data.forEach(s => {
    const row = document.createElement('div');
    row.className = 'emp-row';
    row.innerHTML = `
      <div class="info"><div class="name">${escHtml(s.full_name)}</div>
      <div class="title">${gradeLabels[s.grade_level] || ''} · ${escHtml(s.national_id)}</div></div>
      <button class="text-action-btn add-special-btn">إضافة للجنة الخاصة</button>`;
    row.querySelector('.add-special-btn').addEventListener('click', async () => {
      const conditionNote = prompt('الحالة (مثل: صعوبات تعلم، توحد، إعاقة حركية) — اختياري:', '');
      if (conditionNote === null) return;
      const { error } = await writeWithSchool(extra => sb.from('exam_special_members').insert({ period_id: currentPeriodId, student_id: s.id, condition_note: conditionNote.trim() || null, ...extra }));
      if (error) { alert(error.message.includes('duplicate') ? 'هذا الطالب مضاف مسبقًا' : 'تعذر الإضافة: ' + error.message); return; }
      document.getElementById('exam-special-search').value = '';
      resultsEl.innerHTML = '';
      await refreshSpecialList();
    });
    resultsEl.appendChild(row);
  });
});

// طلاب صعوبات التعلم المسجّل لهم «لجنة خاصة» في بيانات الطلاب: إضافتهم دفعة واحدة
async function drawSpecialLd(existingIds) {
  const box = document.getElementById('exam-special-ld'); if (!box) return;
  let m, all;
  try { m = await import('./student-support.js?v=' + ASSET_VERSION); all = await m.loadSupport(); } catch (e) { box.innerHTML = ''; return; }
  const want = [...all].filter(([, r]) => m.needsSpecialCommittee(r));
  const missing = want.filter(([id]) => !existingIds.has(id));
  if (!want.length) { box.innerHTML = '<p class="ex-ld-p">لا يوجد طلاب صعوبات تعلم مسجّل لهم «لجنة خاصة». يُسجَّلون من «بيانات الطلاب».</p>'; return; }
  box.innerHTML = missing.length
    ? `<p class="ex-ld-p"><b>${missing.length}</b> من طلاب صعوبات التعلم مسجّل لهم «لجنة خاصة» ولم يُضافوا بعد.</p><button type="button" class="btn-secondary" id="exam-special-ld-go" style="width:auto; padding:9px 16px;">إضافة طلاب صعوبات التعلم (${missing.length})</button>`
    : `<p class="ex-ld-p ok">طلاب صعوبات التعلم المسجّل لهم «لجنة خاصة» (${want.length}) مضافون كلهم ✓</p>`;
  const go = document.getElementById('exam-special-ld-go');
  if (go) go.onclick = async () => {
    go.disabled = true;
    const rows = missing.map(([id, r]) => ({ period_id: currentPeriodId, student_id: id, condition_note: m.supportLabel(r) || 'صعوبات تعلم' }));
    const { error } = await writeWithSchool(extra => sb.from('exam_special_members').upsert(rows.map(x => ({ ...x, ...extra })), { onConflict: 'period_id,student_id', ignoreDuplicates: true }));
    if (error) { go.disabled = false; alert('تعذرت الإضافة: ' + error.message); return; }
    await refreshSpecialList();
  };
}

async function refreshSpecialList() {
  const { data } = await readScopedBySchool(scoped => {
    let q = sb.from('exam_special_members').select('id, student_id, condition_note, students(full_name, national_id, grade_level)').eq('period_id', currentPeriodId);
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q;
  });
  const list = document.getElementById('exam-special-list');
  list.innerHTML = '';
  drawSpecialLd(new Set((data || []).map(x => x.student_id)));
  const pr = progressByPeriod.get(currentPeriodId) || { located: 0, special: 0 };
  pr.special = (data || []).length;
  progressByPeriod.set(currentPeriodId, pr);
  renderSteps();
  if (!data || data.length === 0) {
    list.innerHTML = '<div class="placeholder" style="padding:14px;"><p>لا يوجد طلاب باللجنة الخاصة بعد</p></div>';
    return;
  }
  data.forEach(m => {
    const row = document.createElement('div');
    row.className = 'emp-row';
    const conditionHtml = m.condition_note
      ? `<span style="font-size:11.5px; background:var(--sand); color:var(--ink); padding:3px 10px; border-radius:20px; font-weight:600;">${escHtml(m.condition_note)}</span>`
      : '';
    row.innerHTML = `
      <div class="info"><div class="name">${m.students ? escHtml(m.students.full_name) : '-'} ${conditionHtml}</div>
      <div class="title">${m.students ? (gradeLabels[m.students.grade_level] || '') : ''} · ${m.students ? escHtml(m.students.national_id) : ''}</div></div>
      <button class="text-action-btn edit-condition-btn">تعديل الحالة</button>
      <button class="text-action-btn" style="color:var(--danger) !important;">حذف</button>`;
    row.querySelector('.edit-condition-btn').addEventListener('click', async () => {
      const newNote = prompt('الحالة:', m.condition_note || '');
      if (newNote === null) return;
      await sb.from('exam_special_members').update({ condition_note: newNote.trim() || null }).eq('id', m.id);
      await refreshSpecialList();
    });
    row.querySelectorAll('button')[1].addEventListener('click', async () => {
      await sb.from('exam_special_members').delete().eq('id', m.id);
      await refreshSpecialList();
    });
    list.appendChild(row);
  });
}

/* ---------- توليد التوزيع ---------- */
/* عدد طلاب كل صف في كل لجنة: نصيب كل لجنة من الإجمالي بنسبة سعتها (أو بالتساوي إن لم تُحدد)،
 * ثم يتوزع كل صف داخل الأنصبة بالنسبة نفسها حتى تبقى الصفوف مختلطة في كل لجنة */
export function planCommittees(caps, gradeCounts) {
  const n = caps.length, N = gradeCounts.reduce((a, b) => a + b, 0);
  const set = caps.filter(c => c), avg = set.length ? set.reduce((a, b) => a + b, 0) / set.length : 1;
  const w = caps.map(c => c || avg), W = w.reduce((a, b) => a + b, 0);
  if (set.length === n && set.reduce((a, b) => a + b, 0) < N) return { error: `السعة الإجمالية للجان (${set.reduce((a, b) => a + b, 0)}) أقل من عدد الطلاب (${N}). عدّل السعة من الخطوة 1.` };
  const lr = (total, weights, limits) => {
    const ws = weights.reduce((a, b) => a + b, 0) || 1;
    const raw = weights.map(x => total * x / ws), out = raw.map((x, i) => Math.min(Math.floor(x), limits ? limits[i] : Infinity));
    let left = total - out.reduce((a, b) => a + b, 0);
    const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    for (let pass = 0; left > 0 && pass < 3; pass++) for (const i of order) { if (left <= 0) break; if (!limits || out[i] < limits[i]) { out[i]++; left--; } }
    return out;
  };
  let quota = lr(N, w, caps.map(c => c || Infinity));
  // اللجان بلا سعة تمتص ما زاد عن سعة غيرها
  const over = N - quota.reduce((a, b) => a + b, 0);
  if (over > 0) { const free = caps.map((c, i) => (c ? 0 : 1)); const add = lr(over, free.some(Boolean) ? free : w); quota = quota.map((q, i) => q + add[i]); }
  const alloc = quota.map(() => gradeCounts.map(() => 0)), room = quota.slice();
  gradeCounts.forEach((cnt, gi) => {
    const last = gi === gradeCounts.length - 1;
    const share = last ? room.slice() : lr(cnt, quota, room);
    share.forEach((v, i) => { alloc[i][gi] = v; room[i] -= v; });
  });
  return { alloc, quota };
}

function arabicSort(a, b) {
  return a.full_name.localeCompare(b.full_name, 'ar');
}

document.getElementById('exam-generate-btn').addEventListener('click', async () => {
  const errEl = document.getElementById('exam-generate-error');
  errEl.style.display = 'none';
  if (!currentPeriodId || !currentPeriodRow) return;
  if (!confirm('توليد التوزيع يعيد ترقيم وتسكين كل الطلاب من الصفر لهذه الفترة. متأكد؟')) return;

  const [{ data: allStudents }, { data: specialMembers }] = await Promise.all([
    readScopedBySchool(scoped => {
      let q = sb.from('students').select('id, full_name, grade_level');
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
    readScopedBySchool(scoped => {
      let q = sb.from('exam_special_members').select('student_id').eq('period_id', currentPeriodId);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
  ]);

  const specialIds = new Set((specialMembers || []).map(m => m.student_id));
  const specialStudents = (allStudents || []).filter(s => specialIds.has(s.id)).sort(arabicSort);
  const mainStudents = (allStudents || []).filter(s => !specialIds.has(s.id));

  const n = currentPeriodRow.committee_count;
  const gradeKeys = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
  const seatStarts = {
    first_intermediate: currentPeriodRow.seat_start_first,
    second_intermediate: currentPeriodRow.seat_start_second,
    third_intermediate: currentPeriodRow.seat_start_third,
  };
  const { data: capRows } = await readScopedBySchool(scoped => { let q = sb.from('exam_committee_locations').select('committee_number, capacity').eq('period_id', currentPeriodId); if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; });
  const caps = Array.from({ length: n }, (_, i) => { const r = (capRows || []).find(x => x.committee_number === i + 1); return r && r.capacity > 0 ? r.capacity : null; });
  const lists = Object.fromEntries(gradeKeys.map(g => [g, mainStudents.filter(s => s.grade_level === g).sort(arabicSort)]));
  const plan = planCommittees(caps, gradeKeys.map(g => lists[g].length));
  if (plan.error) { errEl.textContent = plan.error; errEl.style.display = 'block'; return; }

  const assignments = [];
  gradeKeys.forEach((grade, gi) => {
    const list = lists[grade];
    let cursor = 0;
    for (let committee = 1; committee <= n; committee++) {
      for (let k = 0; k < plan.alloc[committee - 1][gi]; k++) {
        const student = list[cursor];
        if (!student) break;
        assignments.push({ period_id: currentPeriodId, student_id: student.id, committee_number: committee, is_special: false, seat_number: seatStarts[grade] + cursor });
        cursor++;
      }
    }
  });

  specialStudents.forEach((s, idx) => {
    assignments.push({
      period_id: currentPeriodId,
      student_id: s.id,
      committee_number: null,
      is_special: true,
      seat_number: currentPeriodRow.special_seat_start + idx,
    });
  });

  const { error: delErr } = await sb.from('exam_committee_assignments').delete().eq('period_id', currentPeriodId);
  if (delErr) { errEl.textContent = 'تعذر الحفظ: ' + delErr.message; errEl.style.display = 'block'; return; }
  const { error } = await writeWithSchool(extra => sb.from('exam_committee_assignments').insert(assignments.map(a => ({ ...a, ...extra }))));
  if (error) { errEl.textContent = 'تعذر الحفظ: ' + error.message; errEl.style.display = 'block'; return; }

  await sb.from('exam_periods').update({ generated_at: new Date().toISOString() }).eq('id', currentPeriodId);
  currentPeriodRow.generated_at = new Date().toISOString();
  document.getElementById('exam-edit-warn').classList.add('hidden');
  renderSteps();
  await refreshResults();
});

/* ---------- عرض النتائج ---------- */
async function refreshResults() {
  const container = document.getElementById('exam-results');
  container.innerHTML = '';
  if (!currentPeriodId) return;

  const { data } = await readScopedBySchool(scoped => {
    let q = sb.from('exam_committee_assignments')
      .select('committee_number, is_special, seat_number, students(full_name, national_id, grade_level)')
      .eq('period_id', currentPeriodId);
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q.order('committee_number', { ascending: true }).order('seat_number', { ascending: true });
  });

  if (!data || data.length === 0) {
    container.innerHTML = '';
    return;
  }
  const { data: locs } = await readScopedBySchool(scoped => {
    let q = sb.from('exam_committee_locations').select('committee_number, location, cols').eq('period_id', currentPeriodId);
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q;
  });
  resultLocations = new Map((locs || []).map(l => [l.committee_number, l.location]));
  resultCols = new Map((locs || []).map(l => [l.committee_number, l.cols]));
  container.className = 'ex-results-grid';
  const head = document.createElement('div');
  head.className = 'ex-results-head';
  head.innerHTML = `<h5 class="ex-sub" style="margin:0;">نتيجة التوزيع <span class="ex-pill">${data.length} طالب</span></h5><button type="button" class="text-action-btn" id="exam-expand-all">عرض كل الأسماء</button>`;
  container.appendChild(head);
  head.querySelector('#exam-expand-all').addEventListener('click', (e) => {
    const cards = container.querySelectorAll('.ex-com-card');
    const anyClosed = [...cards].some(c => !c.classList.contains('open'));
    cards.forEach(c => c.classList.toggle('open', anyClosed));
    e.target.textContent = anyClosed ? 'إخفاء الأسماء' : 'عرض كل الأسماء';
  });

  const committees = new Map();
  const special = [];
  data.forEach(row => {
    if (row.is_special) { special.push(row); return; }
    if (!committees.has(row.committee_number)) committees.set(row.committee_number, []);
    committees.get(row.committee_number).push(row);
  });

  const sortedNumbers = Array.from(committees.keys()).sort((a, b) => a - b);
  sortedNumbers.forEach(num => {
    container.appendChild(buildCommitteeCard('لجنة رقم ' + num, committees.get(num)));
  });
  if (special.length > 0) {
    container.appendChild(buildCommitteeCard('اللجنة الخاصة', special));
  }
}

let resultLocations = new Map(), resultCols = new Map();
const seating = () => import('./exam-seating.js?v=' + ASSET_VERSION);
async function seatPage(num, rows) {
  const m = await seating();
  return m.seatMapInner({ title: num === 'خاصة' ? 'اللجنة الخاصة' : 'لجنة رقم ' + num, location: num === 'خاصة' ? '' : resultLocations.get(+num), rows, cols: num === 'خاصة' ? 5 : resultCols.get(+num), year: currentPeriodRow ? currentPeriodRow.academic_year : '', semester: currentPeriodRow ? currentPeriodRow.semester : '' });
}
function buildCommitteeCard(title, rows) {
  const card = document.createElement('div');
  card.className = 'ex-com-card';
  const num = (title.match(/\d+/) || [])[0];
  const loc = num ? resultLocations.get(+num) : null;
  const byGrade = { first_intermediate: 0, second_intermediate: 0, third_intermediate: 0 };
  rows.forEach(r => { const g = r.students && r.students.grade_level; if (byGrade[g] != null) byGrade[g]++; });
  const seats = rows.map(r => r.seat_number).filter(n => n != null);
  const tableRows = rows.map((r, i) => `
    <tr><td>${i + 1}</td><td>${r.students ? escHtml(r.students.full_name) : ''}</td><td>${r.students ? (gradeLabels[r.students.grade_level] || '') : ''}</td><td dir="ltr">${r.students ? escHtml(r.students.national_id) : ''}</td><td><b>${r.seat_number ?? ''}</b></td></tr>`).join('');
  card.innerHTML = `
    <div class="ecc-head">
      <div class="ecc-title"><b>${escHtml(title)}</b><span>${loc ? escHtml(loc) : (num ? '<i style="color:var(--status-warn); font-style:normal;">بدون مقر</i>' : '')}</span></div>
      <span class="ecc-count">${rows.length}</span>
    </div>
    <div class="ecc-grades">
      <span>أول ${byGrade.first_intermediate}</span><span>ثاني ${byGrade.second_intermediate}</span><span>ثالث ${byGrade.third_intermediate}</span>
      ${seats.length ? `<span class="ecc-seats" dir="ltr">${Math.min(...seats)}–${Math.max(...seats)}</span>` : ''}
    </div>
    <div class="ecc-actions">
      <button type="button" class="text-action-btn ecc-toggle">الأسماء</button>
      <button type="button" class="text-action-btn print-btn">طباعة</button>
      <button type="button" class="text-action-btn seat-btn">خريطة الجلوس</button>
    </div>
    <div class="ecc-table"><table><thead><tr><th>م</th><th>اسم الطالب</th><th>الصف</th><th>الهوية</th><th>الجلوس</th></tr></thead><tbody>${tableRows}</tbody></table></div>`;
  card.querySelector('.ecc-toggle').addEventListener('click', () => card.classList.toggle('open'));
  card.querySelector('.print-btn').addEventListener('click', () => printCommittee(title, rows));
  card.querySelector('.seat-btn').addEventListener('click', async () => { const m = await seating(); m.printSeatMaps([await seatPage(committeeLabelFromTitle(title), rows)], 'خريطة جلوس ' + title); });
  return card;
}

function committeeLabelFromTitle(title) {
  const match = title.match(/\d+/);
  return match ? match[0] : 'خاصة';
}

function committeeInnerHtml(num, rows) {
  const year = currentPeriodRow ? (currentPeriodRow.academic_year || '') : '';
  const semester = currentPeriodRow ? (currentPeriodRow.semester || '') : '';
  const tableRows = rows.map((r, i) => {
    const gradeClass = r.students && r.students.grade_level === 'second_intermediate' ? ' class="grade-shade"' : '';
    return `
    <tr${gradeClass}>
      <td>${i + 1}</td>
      <td>${r.students ? escHtml(r.students.national_id) : ''}</td>
      <td class="name-cell">${r.students ? escHtml(r.students.full_name) : ''}</td>
      <td>${r.students ? (gradeLabels[r.students.grade_level] || '') : ''}</td>
      <td>${r.seat_number}</td>
      <td></td>
    </tr>`;
  }).join('');

  return `
    <div class="print-page">
    <div class="header">
      <img class="print-logo" style="width:216px;" />
      <div class="meta">
        <p>رقم اللجنة: ${num}</p>
        <p>العام: ${year}</p>
        <p>الفصل الدراسي: ${semester}</p>
        <p>المادة: ........................</p>
      </div>
    </div>
    <h2>كشف مناداة لجنة رقم ${num}</h2>
    <table>
      <colgroup><col style="width:4%;"><col style="width:10%;"><col style="width:42%;"><col style="width:10%;"><col style="width:8%;"><col class="sig"></colgroup>
      <thead><tr><th>م</th><th>رقم الهوية</th><th>اسم الطالب</th><th>الصف</th><th>رقم الجلوس</th><th>التوقيع</th></tr></thead>
      <tbody>${tableRows}</tbody>
    </table>
    <div class="footer">
      <span>مراقب اللجان : ____________________</span>
      <span>الملاحظ: ____________________</span>
    </div>
    </div>`;
}

const PRINT_STYLES = `
  @page{ size: A4; margin: 10mm; }
  body{ font-family: Arial, sans-serif; margin:0; padding:8px; font-size:12px; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  table{ width:100%; border-collapse:collapse; margin-top:8px; }
  th, td{ border:1px solid #333; padding:4px 6px; text-align:center; font-size:12px; }
  th{ background:#B3E5F2 !important; color:#E8763A !important; font-size:15px; font-weight:bold; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .name-cell{ text-align:right; }
  .grade-shade{ background:#E6E6E6 !important; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  h2{ text-align:center; margin:6px 0 3px; font-size:20px; }
  .header{ display:flex; justify-content:space-between; align-items:center; }
  .meta p{ margin:2px 0; font-size:12px; font-weight:bold; text-align:right; }
  .footer{ display:flex; justify-content:space-between; margin-top:18px; font-size:15px; font-weight:bold; }
  col.sig{ width:22%; }
  .print-page{ page-break-after: always; }
  .print-page:last-child{ page-break-after: auto; }
`;

function openPrintWindow(win, title, innerHtml) {
  win.document.write(`
    <html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>${escHtml(title)}</title>
    <style>${PRINT_STYLES}</style></head><body>${innerHtml}</body></html>`);
  win.document.close();
  const logoSrc = printLogo();
  const logos = win.document.querySelectorAll('.print-logo');
  if (!logoSrc) logos.forEach(img => img.remove());
  if (logos.length === 0 || !logoSrc) { win.print(); return; }
  let loaded = 0;
  const done = () => { loaded++; if (loaded === logos.length) win.print(); };
  logos.forEach(img => { img.onload = done; img.onerror = done; img.src = logoSrc; });
}

function printCommittee(title, rows) {
  const num = committeeLabelFromTitle(title);
  const inner = committeeInnerHtml(num, rows);
  const win = window.open('', '_blank');
  openPrintWindow(win, title, inner);
}

async function printAllCommittees(win) {
  if (!currentPeriodId) { win.close(); return; }
  const { data } = await readScopedBySchool(scoped => {
    let q = sb.from('exam_committee_assignments')
      .select('committee_number, is_special, seat_number, students(full_name, national_id, grade_level)')
      .eq('period_id', currentPeriodId);
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q.order('committee_number', { ascending: true }).order('seat_number', { ascending: true });
  });

  if (!data || data.length === 0) { win.close(); alert('لا يوجد توزيع مولّد لهذه الفترة بعد'); return; }

  const committees = new Map();
  const special = [];
  data.forEach(row => {
    if (row.is_special) { special.push(row); return; }
    if (!committees.has(row.committee_number)) committees.set(row.committee_number, []);
    committees.get(row.committee_number).push(row);
  });

  const sortedNumbers = Array.from(committees.keys()).sort((a, b) => a - b);
  let innerHtml = sortedNumbers.map(num => committeeInnerHtml(num, committees.get(num))).join('');
  if (special.length > 0) innerHtml += committeeInnerHtml('خاصة', special);
  openPrintWindow(win, 'كل كشوف المناداة', innerHtml);
}

/* ---------- كشوف الفصول (مقر كل طالب) ---------- */
function classSheetInnerHtml(title, rows) {
  const year = currentPeriodRow ? (currentPeriodRow.academic_year || '') : '';
  const semester = currentPeriodRow ? (currentPeriodRow.semester || '') : '';
  const tableRows = rows.map((r, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${escHtml(r.national_id)}</td>
      <td class="name-cell">${escHtml(r.full_name)}</td>
      <td>${r.seat_number}</td>
      <td>${escHtml(r.committee_label)}</td>
      <td>${escHtml(r.location || '-')}</td>
    </tr>`).join('');

  return `
    <div class="print-page">
    <div class="header">
      <img class="print-logo" style="width:216px;" />
      <div class="meta">
        <p>العام: ${year}</p>
        <p>الفصل الدراسي: ${semester}</p>
      </div>
    </div>
    <h2>كشف مقاعد الاختبار — ${title}</h2>
    <table>
      <colgroup><col style="width:5%;"><col style="width:14%;"><col style="width:38%;"><col style="width:13%;"><col style="width:13%;"><col style="width:17%;"></colgroup>
      <thead><tr><th>م</th><th>رقم الهوية</th><th>اسم الطالب</th><th>رقم الجلوس</th><th>رقم اللجنة</th><th>مقر اللجنة</th></tr></thead>
      <tbody>${tableRows}</tbody>
    </table>
    </div>`;
}

async function printClassSheets(win) {
  if (!currentPeriodId) { win.close(); return; }

  const [{ data: students }, { data: assignments }, { data: locations }] = await Promise.all([
    readScopedBySchool(scoped => {
      let q = sb.from('students').select('id, full_name, national_id, grade_level, class_section');
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
    readScopedBySchool(scoped => {
      let q = sb.from('exam_committee_assignments').select('student_id, committee_number, seat_number, is_special').eq('period_id', currentPeriodId);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
    readScopedBySchool(scoped => {
      let q = sb.from('exam_committee_locations').select('committee_number, location').eq('period_id', currentPeriodId);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
  ]);

  if (!assignments || assignments.length === 0) { win.close(); alert('لا يوجد توزيع مولّد لهذه الفترة بعد'); return; }

  const locationMap = {};
  (locations || []).forEach(l => { locationMap[l.committee_number] = l.location; });

  const assignMap = {};
  assignments.forEach(a => { assignMap[a.student_id] = a; });
  // اللجنة الخاصة تُكتب برقمها (بعد آخر لجنة عادية)
  const specialNo = Math.max(0, ...assignments.filter(a => !a.is_special).map(a => a.committee_number || 0)) + 1;

  const classGroups = new Map();
  (students || []).forEach(s => {
    const a = assignMap[s.id];
    if (!a) return;
    const key = s.grade_level + '|' + s.class_section;
    if (!classGroups.has(key)) classGroups.set(key, { grade_level: s.grade_level, class_section: s.class_section, rows: [] });
    classGroups.get(key).rows.push({
      full_name: s.full_name,
      national_id: s.national_id,
      seat_number: a.seat_number,
      committee_label: a.is_special ? specialNo : a.committee_number,
      location: a.is_special ? '-' : (locationMap[a.committee_number] || '-'),
    });
  });

  const gradeOrder = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
  const sortedKeys = Array.from(classGroups.keys()).sort((k1, k2) => {
    const g1 = classGroups.get(k1), g2 = classGroups.get(k2);
    const gi1 = gradeOrder.indexOf(g1.grade_level), gi2 = gradeOrder.indexOf(g2.grade_level);
    if (gi1 !== gi2) return gi1 - gi2;
    return (g1.class_section || 0) - (g2.class_section || 0);
  });

  let innerHtml = '';
  sortedKeys.forEach(key => {
    const group = classGroups.get(key);
    group.rows.sort((a, b) => a.full_name.localeCompare(b.full_name, 'ar'));
    const title = (gradeLabels[group.grade_level] || '') + ' ' + (group.class_section || '');
    innerHtml += classSheetInnerHtml(title, group.rows);
  });

  if (!innerHtml) { win.close(); alert('لا توجد بيانات كافية لبناء كشوف الفصول'); return; }
  openPrintWindow(win, 'كشوف مقاعد الاختبار حسب الفصل', innerHtml);
}

/* ---------- كشف توقيع حضور الملاحظين والمراقبين (صفحة لكل جلسة) ---------- */
async function printProctorSignSheets(win) {
  if (!currentPeriodId) { win.close(); return; }
  const pid = currentPeriodId;
  const q = (t, c, f) => readScopedBySchool(sc => { let x = sb.from(t).select(c).eq('period_id', pid); if (f) x = f(x); if (sc && currentSchoolId) x = x.eq('school_id', currentSchoolId); return x; });
  const [{ data: ses }, { data: pr }, { data: tm }] = await Promise.all([
    q('exam_sessions', 'id, exam_date, slot, start_time, subjects', x => x.order('exam_date').order('slot')),
    q('exam_proctors', 'session_id, committee_number, is_special, role, profiles(full_name)', x => x.eq('role', 'main')),
    q('exam_period_teams', 'member_id, role, scope, sort_order, profiles:member_id(full_name)', x => x.eq('team_type', 'supervision')),
  ]);
  if (!ses || !ses.length) { win.close(); alert('لا توجد جلسات اختبار في هذه الفترة'); return; }
  const num = t => { const m = String(t || '').match(/\d+/g); return m ? m.map(Number) : []; };
  const sups = (tm || []).map(t => { const n = num(t.scope); return { name: (t.profiles && t.profiles.full_name) || '', a: n[0] ?? null, b: n.length > 1 ? n[n.length - 1] : (n[0] ?? null), role: t.role || '', so: t.sort_order || 0 }; })
    .filter(x => x.a != null).sort((x, y) => (x.a || 0) - (y.a || 0) || x.so - y.so);
  const chair = (currentPeriodRow && currentPeriodRow.setup && currentPeriodRow.setup.chair) || (schoolBrand && schoolBrand.principal) || '';
  const supTxt = s => s.a == null ? 'جميع اللجان' + (s.role ? ` (${s.role})` : '') : s.a === s.b ? `اللجنة ${s.a}` : `من ${s.a} إلى ${s.b}`;
  const hj = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return d; } };
  const slotN = ['الأولى', 'الثانية', 'الثالثة'];
  const year = currentPeriodRow ? (currentPeriodRow.academic_year || '') : '';
  const sem = currentPeriodRow ? (currentPeriodRow.semester || '') : '';
  const pages = ses.map(s => {
    const list = (pr || []).filter(x => x.session_id === s.id).sort((x, y) => (x.is_special - y.is_special) || ((x.committee_number || 0) - (y.committee_number || 0)));
    const subj = [...new Set(Object.values(s.subjects || {}).filter(Boolean))].join('، ');
    const rows = list.map((x, i) => `<tr><td>${i + 1}</td><td class="name-cell">${escHtml(x.profiles ? x.profiles.full_name : '')}</td><td><b>${x.is_special ? 'الخاصة' : x.committee_number}</b></td><td></td><td></td></tr>`).join('');
    const srows = sups.map((x, i) => `<tr><td>${i + 1}</td><td class="name-cell">${escHtml(x.name)}</td><td><b>${escHtml(supTxt(x))}</b></td><td></td><td></td></tr>`).join('');
    return `<div class="print-page sgn">
      <div class="header"><img class="print-logo" style="width:200px;" /><div class="meta"><p>العام الدراسي: ${escHtml(year)}</p><p>${escHtml(sem)}</p><p>${escHtml(currentPeriodRow ? currentPeriodRow.name : '')}</p></div></div>
      <h2>كشف توقيع حضور الملاحظين</h2>
      <p class="sub">${escHtml(hj(s.exam_date))} · الفترة ${slotN[(s.slot || 1) - 1] || s.slot}${s.start_time ? ' · ' + escHtml(String(s.start_time).slice(0, 5)) : ''}${subj ? ' · ' + escHtml(subj) : ''}</p>
      <table><colgroup><col style="width:6%"><col style="width:40%"><col style="width:12%"><col style="width:16%"><col style="width:26%"></colgroup>
        <thead><tr><th>م</th><th>اسم الملاحظ</th><th>اللجنة</th><th>وقت الحضور</th><th>التوقيع</th></tr></thead><tbody>${rows || '<tr><td colspan="5">لم يُوزَّع الملاحظون على هذه الجلسة</td></tr>'}</tbody></table>
      ${sups.length ? `<h3>مراقبو اللجان</h3><table><colgroup><col style="width:6%"><col style="width:40%"><col style="width:12%"><col style="width:16%"><col style="width:26%"></colgroup>
        <thead><tr><th>م</th><th>اسم المراقب</th><th>اللجان</th><th>وقت الحضور</th><th>التوقيع</th></tr></thead><tbody>${srows}</tbody></table>` : ''}
      <div class="sg-mgr"><b>مدير المدرسة ورئيس لجان الاختبارات</b><span>الاسم: ${escHtml(chair)}</span><span>التوقيع: ............................</span></div>
    </div>`;
  }).join('');
  const css = `<style>.sgn td{ height:21px; font-size:13px; } .sgn .print-logo{ width:170px !important; } .sgn th{ font-size:13.5px; } .sgn .sub{ text-align:center; margin:0 0 4px; font-size:13px; font-weight:bold; } .sgn h3{ margin:12px 0 0; font-size:15px; }
    .sgn td:nth-child(3){ white-space:nowrap; } .sgn .sg-mgr{ display:flex; flex-direction:column; gap:6px; width:260px; margin:16px auto 0 0; text-align:center; font-size:13px; } .sgn .sg-mgr b{ font-size:14px; }</style>`;
  openPrintWindow(win, 'كشف توقيع حضور الملاحظين', css + pages);
}

/* ---------- كشف بحالات اللجنة الخاصة ---------- */
function specialConditionsInnerHtml(rows) {
  const year = currentPeriodRow ? (currentPeriodRow.academic_year || '') : '';
  const semester = currentPeriodRow ? (currentPeriodRow.semester || '') : '';
  const tableRows = rows.map((r, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${escHtml(r.national_id)}</td>
      <td class="name-cell">${escHtml(r.full_name)}</td>
      <td>${r.grade_label}</td>
      <td>${r.seat_number}</td>
      <td>${r.condition_note || '-'}</td>
    </tr>`).join('');

  return `
    <div class="print-page">
    <div class="header">
      <img class="print-logo" style="width:216px;" />
      <div class="meta">
        <p>اللجنة: خاصة</p>
        <p>العام: ${year}</p>
        <p>الفصل الدراسي: ${semester}</p>
      </div>
    </div>
    <h2>كشف بحالات اللجنة الخاصة</h2>
    <table>
      <colgroup><col style="width:4%;"><col style="width:12%;"><col style="width:34%;"><col style="width:10%;"><col style="width:10%;"><col style="width:30%;"></colgroup>
      <thead><tr><th>م</th><th>رقم الهوية</th><th>اسم الطالب</th><th>الصف</th><th>رقم الجلوس</th><th>الحالة</th></tr></thead>
      <tbody>${tableRows}</tbody>
    </table>
    </div>`;
}

async function printSpecialConditions(win) {
  if (!currentPeriodId) { win.close(); return; }

  const [{ data: assignments }, { data: members }] = await Promise.all([
    readScopedBySchool(scoped => {
      let q = sb.from('exam_committee_assignments')
        .select('student_id, seat_number, students(full_name, national_id, grade_level)')
        .eq('period_id', currentPeriodId).eq('is_special', true);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q.order('seat_number', { ascending: true });
    }),
    readScopedBySchool(scoped => {
      let q = sb.from('exam_special_members').select('student_id, condition_note').eq('period_id', currentPeriodId);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
  ]);

  if (!assignments || assignments.length === 0) { win.close(); alert('لا يوجد طلاب باللجنة الخاصة مسكّنين لهذه الفترة بعد'); return; }

  const conditionMap = {};
  (members || []).forEach(m => { conditionMap[m.student_id] = m.condition_note; });

  const rows = assignments.map(a => ({
    full_name: a.students ? a.students.full_name : '',
    national_id: a.students ? a.students.national_id : '',
    grade_label: a.students ? (gradeLabels[a.students.grade_level] || '') : '',
    seat_number: a.seat_number,
    condition_note: conditionMap[a.student_id] || '',
  }));

  openPrintWindow(win, 'كشف بحالات اللجنة الخاصة', specialConditionsInnerHtml(rows));
}

/* ---------- كشاف اللجان (ملخص الأعداد) ---------- */
function committeeRosterInnerHtml(rows, totals) {
  const year = currentPeriodRow ? (currentPeriodRow.academic_year || '') : '';
  const semester = currentPeriodRow ? (currentPeriodRow.semester || '') : '';
  const tableRows = rows.map(r => `
    <tr>
      <td class="name-cell">${r.label}</td>
      <td>${escHtml(r.location || '-')}</td>
      <td>${r.first}</td>
      <td>${r.second}</td>
      <td>${r.third}</td>
      <td>${r.total}</td>
    </tr>`).join('');

  return `
    <div class="print-page">
    <div class="header">
      <img class="print-logo" style="width:216px;" />
      <div class="meta">
        <p>العام: ${year}</p>
        <p>الفصل الدراسي: ${semester}</p>
      </div>
    </div>
    <h2>كشاف اللجان</h2>
    <table>
      <colgroup><col style="width:12%;"><col style="width:20%;"><col style="width:17%;"><col style="width:17%;"><col style="width:17%;"><col style="width:17%;"></colgroup>
      <thead><tr><th>اللجنة</th><th>مقرها</th><th>أول متوسط</th><th>ثاني متوسط</th><th>ثالث متوسط</th><th>الإجمالي</th></tr></thead>
      <tbody>${tableRows}
      <tr style="font-weight:bold;">
        <td colspan="2">الإجمالي</td>
        <td>${totals.first}</td>
        <td>${totals.second}</td>
        <td>${totals.third}</td>
        <td>${totals.total}</td>
      </tr>
      </tbody>
    </table>
    </div>`;
}

async function printCommitteeRoster(win) {
  if (!currentPeriodId || !currentPeriodRow) { win.close(); return; }

  const [{ data: assignments }, { data: locations }] = await Promise.all([
    readScopedBySchool(scoped => {
      let q = sb.from('exam_committee_assignments').select('committee_number, is_special, students(grade_level)').eq('period_id', currentPeriodId);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
    readScopedBySchool(scoped => {
      let q = sb.from('exam_committee_locations').select('committee_number, location').eq('period_id', currentPeriodId);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
  ]);

  if (!assignments || assignments.length === 0) { win.close(); alert('لا يوجد توزيع مولّد لهذه الفترة بعد'); return; }

  const locationMap = {};
  (locations || []).forEach(l => { locationMap[l.committee_number] = l.location; });

  const counts = new Map();
  let specialCounts = { first: 0, second: 0, third: 0 };
  assignments.forEach(a => {
    const grade = a.students ? a.students.grade_level : null;
    if (a.is_special) {
      if (grade === 'first_intermediate') specialCounts.first++;
      else if (grade === 'second_intermediate') specialCounts.second++;
      else if (grade === 'third_intermediate') specialCounts.third++;
      return;
    }
    if (!counts.has(a.committee_number)) counts.set(a.committee_number, { first: 0, second: 0, third: 0 });
    const c = counts.get(a.committee_number);
    if (grade === 'first_intermediate') c.first++;
    else if (grade === 'second_intermediate') c.second++;
    else if (grade === 'third_intermediate') c.third++;
  });

  const rows = [];
  const totals = { first: 0, second: 0, third: 0, total: 0 };
  const sortedNumbers = Array.from(counts.keys()).sort((a, b) => a - b);
  sortedNumbers.forEach(num => {
    const c = counts.get(num);
    const total = c.first + c.second + c.third;
    rows.push({ label: 'لجنة' + num, location: locationMap[num] || '', first: c.first, second: c.second, third: c.third, total });
    totals.first += c.first; totals.second += c.second; totals.third += c.third; totals.total += total;
  });

  const specialTotal = specialCounts.first + specialCounts.second + specialCounts.third;
  if (specialTotal > 0) {
    rows.push({ label: 'لجنة خاصة', location: locationMap['special'] || '', first: specialCounts.first, second: specialCounts.second, third: specialCounts.third, total: specialTotal });
    totals.first += specialCounts.first; totals.second += specialCounts.second; totals.third += specialCounts.third; totals.total += specialTotal;
  }

  openPrintWindow(win, 'كشاف اللجان', committeeRosterInnerHtml(rows, totals));
}

document.getElementById('exam-seatmaps-btn').addEventListener('click', async () => {
  if (!currentPeriodId) return;
  const [{ data }, { data: locs }] = await Promise.all([
    readScopedBySchool(scoped => { let q = sb.from('exam_committee_assignments').select('committee_number, is_special, seat_number, students(full_name, national_id, grade_level)').eq('period_id', currentPeriodId); if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q.order('committee_number').order('seat_number'); }),
    readScopedBySchool(scoped => { let q = sb.from('exam_committee_locations').select('committee_number, location, cols').eq('period_id', currentPeriodId); if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; }),
  ]);
  if (!data || !data.length) { alert('لا يوجد توزيع مولّد لهذه الفترة بعد'); return; }
  resultLocations = new Map((locs || []).map(l => [l.committee_number, l.location]));
  resultCols = new Map((locs || []).map(l => [l.committee_number, l.cols]));
  const groups = new Map(); const special = [];
  data.forEach(r => { if (r.is_special) { special.push(r); return; } if (!groups.has(r.committee_number)) groups.set(r.committee_number, []); groups.get(r.committee_number).push(r); });
  const pages = [];
  for (const num of [...groups.keys()].sort((a, b) => a - b)) pages.push(await seatPage(num, groups.get(num)));
  if (special.length) pages.push(await seatPage('خاصة', special));
  (await seating()).printSeatMaps(pages);
});
document.getElementById('exam-print-all-btn').addEventListener('click', () => {
  const win = window.open('', '_blank');
  printAllCommittees(win);
});
document.getElementById('exam-class-sheets-btn').addEventListener('click', () => {
  const win = window.open('', '_blank');
  printClassSheets(win);
});
document.getElementById('exam-proctor-sign-btn').addEventListener('click', () => {
  const win = window.open('', '_blank');
  printProctorSignSheets(win);
});
document.getElementById('exam-conditions-print-btn').addEventListener('click', () => {
  const win = window.open('', '_blank');
  printSpecialConditions(win);
});
document.getElementById('exam-roster-print-btn').addEventListener('click', () => {
  const win = window.open('', '_blank');
  printCommitteeRoster(win);
});

/* ---------- ملصقات الطلاب (GS-1114، 105×42مم، عمودين × 7 صفوف) ---------- */
const LABEL_LOGO_B64 = 'iVBORw0KGgoAAAANSUhEUgAAATkAAABMCAMAAAAhpzAFAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAINUExURQAAAP////////7+/v7+/v////7+/v39/f7+/v7+/v39/f////7+/v7+/v////7+/v7+/v7+/v////39/f7+/v////////////7+/v39/f7+/v////////7+/v7+/v////7+/v////7+/v39/f////////7+/v7+/v7+/v7+/v7+/v////39/f39/f////7+/v////////////////7+/v39/f////////////////////////////////////39/f39/f////////z8/P////////////7+/v39/f////////////7+/v7+/v////39/f////7+/v7+/v////39/f39/f7+/v////7+/v7+/v////39/f39/f7+/v////////39/f////39/f7+/v////7+/vz8/P39/f////////////////7+/v39/f////39/fz8/P////7+/v39/f////39/f39/f7+/v7+/v39/f7+/v39/f////////7+/v////39/f////39/f39/f7+/v7+/v////7+/v////////////7+/v////7+/v7+/vv7+/////7+/v7+/v////////////39/f39/f7+/v7+/v////7+/v7+/v////////7+/v////39/f7+/vz8/P////7+/v39/f39/f////39/f///////////////////yfN8loAAACvdFJOUwBl//SvStX+/a6jAtzsKdHowwaQyQUvaNqP8UUSwsp1uyDPlHhu5u25vd8Hqds58xxIXjXS72waaR8DEDJQTW6mCvBZb3Fb+4cBCBbZ+TuiLtb1qt/l+mT4/ojg9asbC6EEjPwzsVGNSUBaTO/aD5a5IbjyFGfktLOeyJIsNuc8m1159PLgPr4eJETpGMHN1kL32F9zFZzM5ep03eFUS61Og7zGKuuIdiL4WBlWEVVmFzv+AAAACXBIWXMAACHVAAAh1QEEnLSdAAAIK0lEQVR4Xu2bh78dRRXHxxHCQ0OLIIRQBKN0gnQFUWnBKAqIggIBjAVCx0KTokRUmgYLKlhAwQL6N3LO7/xmdmZ3dnf23pcHvHu/n3dnTvmdM7vn3dzc19ySJUuWrCkf8NP5IGsXGs5iMixfYDiI6bB+ceEcZoANFhfOYQbYYHHhHGaADRYXzmEG2GBh2Y9zmAF2WFg4hllgh4WFY5jO/mywuHAQU9hghVgXGY6jkqRkOTubwzgQH0BHcH4FoXeDAzfYEz9jA4K2rhpo96Fyzw9zEgNAt5FOQEZ+EBKTQe3BdCrQw3IO6UQEkyVinHMonRLdxh0gOaxHJ8l+NqniI3QytO5wNJgKammPo2cdQTswYXK0SwwmCdr1TU6zJT7KdE8e4SMp2XfIIUfRbKib3Bh6AzR7gaR3cmiRsTmGZTlazC0IZ1jVMVBOZuOx2mEcPYJmSvXkNh53fNU5GXpoqILRPzlqjTyQtDErkmQmYoVDpUyaLOFjyCaTQ/SEaMcVICnQ7RJzqQglSvAGJ0d5YgYa90TJfZy2EjIomoIWbd06WBmSKs1BOE6OwejEVdHE5k80fpeYSw3vPymG/r/JwPDkjJNQmGG9Aiqi2WRQWs/J3p8i22BhXzLEOTlzQzD3gjX0rzVqkxbKqU0I2+DkTkNJl9AscrqIz1CjyViHWlgwWNebZCKbXL7F0jPtRXjK5LYlHRjCNvycE0mJYhz6JIMGtVA/WNabZKJycvoCOGVyZ2H7FNa06eDkyiOSCu5tztaaiPWoxPSDZX25c5hgcVxDMK5Kni0RU8HAHhZ/bogMT+48iDuUo4p93RqcCbBkFTmfu16GrYqF5kY6DU9OcpRm9J+PzAUoVW8CF1oB6nrozTLx6VTg3Gbsn9Hm8I2LNDh4Tkx2VVsY0kYjkyufUYoZMWPl6LKI2AgwiYwsdDF3kGbYZPX4LPe14hLuM2AD+By2lGY+YtkHaSyDjeZnlduN4v3n5zmPl2tbQoyI5gtO3yDRL2lXh0u92+Qvo7MGyIVfPse1h5vnHmkCV0B3Jb3S5OR4vx2qRYL3flV7HsGnTAkR7inui1gXCty40FgGXQnbdyR2REVpct59yfYvQ7yPqPzU6OXMCVuMvSsxElPJEnrNV9MtT867r9DQgn1DbetVuAS2qJucaGiA6GhYP5oA9xbZd6K+yu6ri7+GxjByPq2ZYYvKyXl3LQ0lJK5DF318DX6TaeOup0F4wNoz29lbvp782IMtaieXzaSTWDGzlUlx36ARuYGHrC1yMK1qbrTrFcynUT25dChZot/JcN+k0ZC9WWFs4n3FgmDEAD+Z5jQUQm2ihIZM7lvO3RS7ca+f3MWNCyu42d5oOhRSPEZhRGCgjqgPRthv1lYKvIZupEOUtLTB5V4/OdHR4BCoCJ0shrVMN6dlhF4eHCfqg5Hv3XbdSIcoaWlvocvwhMmJMBjcd4pmO95J3cpIuySjk8QhxPsrsQ5cToGoD0a+39ZpV3FApyeZY3Le3c7dNqWl65RktLMoJua2gqNEfTDy/Yp2ujH66dPOM7nwMt8k9L2Zd9+ml2ZK7Gql7RQi/i55fGcK39UuanwvGLKFbuJ/P5wRwowPcUeUqHEnLKDubu53NScVUU2OhUKCmkRaKEm5O89rYYChydzDPR59b94vetEYpynmTrZzv4+7tSxBQQpi/ef3Z4z7MwGPURiZSizV96n6RkR/iEQeePDBH4QzKDXjEC3o54ciw7vPH4nxY4TAQ+I+LPsjsj/q/cmy9WIVGZtwttkF+jNkd6rgMULmrB6x7WO0ZPsJAvsYOaeDRosJ0J8J7EwkPEbInAk8zp1Ik/DlqwwoPQM2YKAPyetvG9GMjJW14Fk52oVml/5M5LRGw2OE3KumVaVdQsTsJ8wR7rLA2G+omSqY2JXUrgFdOrgnexJCf6ah6ctjFEamXZ+8HNEg2vspM4+zF6bJaIvGjLQOGoN306Y3UTe5pp7HGIXQ+xe7mS5zTi6OjsesQ+z+uswy0ww24DHrENxegf5U5eQwOjtjncL7bIOX0SL1k1v//JT3moInDO2cmsndzc4LAe85oL57xOyc0cmxYT2hRH+PqJ+8b/eUgZOzhD0pBhnLF7BbV2AmfkMxGPgZGxUwAZ0Mi3r/9LahS97D3egoC61jJEuFycWL0T1TdJvX8XO7w2TNKcUMNugBeTz8M9HRdnR0wY7wLzQDy/tbzdqJn/kGhXO/xF8KsfxXEn3WUhqyVlb3XNB4/7x/ITgvcnfu12L9Rh0VI8gV1lS0Vsi+eCeFkMC6AXgxe23zL2FdwarV/rdBZR+3R2sXrZ2yuN85fzV0GqJArd97/4eDxXjZooAamVyQ/bGZnPN/okz8kHd+W3NN8CmZxp8xEMwlpRup+//A+1esHx6vSh/3F70wu0Rb1JPHXyHaL+TkY0UsfCPhb7oghlW7wDLXdt0UavQ5B+fvssbJoQ2VqoobwyxGfhpob0ZOK0DVOLgQXg8eusSQzGYHVK9pFLnd0QqT0zwW8SyjBqzgOn+ZaZx7ghqZ3G3udTrN5FROJWz51x8sf5/7B/UmmATGwta0jcRLvsc4DnqxXKwjzBXfMnYK1rMQ6U7un1BQBmUwUG0tVhCC+QZWndwe/HmkOnFyb4rzLyhR8G/9WTwsyfq9+IMp1ZtgEloG3H/wzev4dzohA9Xs/HfeBu9ZOB/BzBjUBc58+LdorDt0SCTabzO3ZAgOS/lf4zC5ZACOCpj3f2aWDIORBRhbUgNnpjCypA5ObS/dJfXI2GgtWbJkQXDuHcRosAW6UnNNAAAAAElFTkSuQmCC';

const LABEL_STYLES = `
  @page{ size: A4; margin: 0; }
  body{ font-family: Arial, sans-serif; margin:0; padding:0; }
  .label-page{ display:flex; flex-wrap:wrap; align-content:flex-start; width:210mm; height:297mm; box-sizing:border-box; }
  .label-card{ width:105mm; height:42mm; box-sizing:border-box; border:1px solid #999; display:flex; flex-direction:row; overflow:hidden; page-break-inside:avoid; background:#fff; }
  .label-strip{ width:12mm; background:#538135; display:flex; align-items:center; justify-content:center; flex-shrink:0; overflow:visible; }
  .label-strip img{ width:34mm; height:auto; transform:rotate(-90deg); }
  .label-main{ flex:1; padding:2mm 4mm; display:flex; flex-direction:column; }
  .label-tag{ margin-right:auto; border:0.4mm solid #375623; border-radius:3mm; padding:0.5mm 3mm; font-size:13px; font-weight:bold; color:#375623; flex-shrink:0; }
  .label-title{ text-align:center; font-weight:bold; font-size:15px; color:#2F5496; margin-top:1mm; }
  .label-body{ flex:1; display:flex; flex-direction:column; justify-content:center; gap:1.3mm; }
  .label-row{ font-size:15px; color:#000; }
  .label-row .lbl{ font-weight:bold; color:#7030A0; }
  .label-row .val-green{ color:#00B050; font-weight:bold; }
  .label-row .val-red{ color:#FF0000; font-weight:bold; }
`;

const LABELS_PER_PAGE = 14; // ورقة GS-1114: عمودين × 7 صفوف = 14 ملصق بالحجم الصحيح 105×42مم

/* يقسّم صفوف الملصقات إلى صفحات فعلية (كل صفحة 14 ملصق كحد أقصى بالحجم الصحيح).
   أي مجموعة (لجنة/مرحلة) دائمًا تبدأ بصفحة جديدة حتى لو فيه مكان فاضي بآخر صفحة قبلها،
   ولو المجموعة أكبر من صفحة وحدة تكمل على أكثر من صفحة بنفس الحجم الصحيح للملصقات. */
function buildLabelPagesHtml(rows, groupKeyFn) {
  const pages = [];
  let currentKey = null, currentPage = null;
  rows.forEach(r => {
    const key = groupKeyFn(r);
    if (key !== currentKey || !currentPage || currentPage.length >= LABELS_PER_PAGE) {
      currentPage = [];
      pages.push(currentPage);
      currentKey = key;
    }
    currentPage.push(r);
  });
  return pages.map(g => `<div class="label-page">` + g.map(studentLabelHtml).join('') + '</div>').join('');
}

const LABEL_STRIP_COLORS = {
  first_intermediate: '#2F5496',   // أول متوسط - أزرق
  second_intermediate: '#538135',  // ثاني متوسط - أخضر
  third_intermediate: '#D9A400',   // ثالث متوسط - أصفر
};

function studentLabelHtml(r) {
  // اللجنة الخاصة شريطها أحمر أيًّا كانت المرحلة
  const stripColor = r.special ? '#C0392B' : (LABEL_STRIP_COLORS[r.grade_level] || '#538135');
  return `
    <div class="label-card">
      <div class="label-strip" style="background:${stripColor};"><img src="data:image/png;base64,${LABEL_LOGO_B64}"></div>
      <div class="label-main">
        <div class="label-tag">${r.committee_label}</div>
        <div class="label-title">بيانات الطالب</div>
        <div class="label-body">
          <div class="label-row"><span class="lbl">اسم الطالب : </span>${escHtml(r.full_name)}</div>
          <div class="label-row"><span class="lbl">رقم الهوية : </span><span class="val-green">${escHtml(r.national_id)}</span></div>
          <div class="label-row"><span class="lbl">رقم الجلوس : </span><span class="val-red">${r.seat_number}</span>&nbsp;&nbsp;&nbsp;<span class="lbl">الصف : </span>${r.grade_label}</div>
        </div>
      </div>
    </div>`;
}

const PDF_LIB_URLS = {
  html2canvas: 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
};
const scriptLoadPromises = {};
function loadScript(key, src) {
  if (scriptLoadPromises[key]) return scriptLoadPromises[key];
  scriptLoadPromises[key] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => { delete scriptLoadPromises[key]; reject(new Error('تعذر تحميل مكتبة إنشاء PDF (' + key + ')')); };
    document.head.appendChild(s);
  });
  return scriptLoadPromises[key];
}
async function loadPdfLibs() {
  if (!window.html2canvas) await loadScript('html2canvas', PDF_LIB_URLS.html2canvas);
  if (!window.jspdf) await loadScript('jspdf', PDF_LIB_URLS.jspdf);
}

// يبني الملصقات في عنصر مخفي بالصفحة الحالية، يصوّر كل صفحة (كل لجنة/مرحلة) على حدة،
// ثم يجمعها في ملف PDF وينزّله مباشرة. نستخدم html2canvas وjsPDF مباشرة (بدون مكوّن
// تقسيم الصفحات التلقائي بمكتبات أخرى) عشان لو صار خطأ أثناء التصوير نقدر نمسكه ونبلّغ المستخدم،
// بدل ما ننتج ملف فارغ بصمت.
async function downloadLabelsPdf(innerHtml, filename) {
  await loadPdfLibs();

  const container = document.createElement('div');
  // بالزاوية (0,0) وخلف كل شي بـ z-index سالب - عناصر بعيدة جدًا عن الشاشة تخلي html2canvas يطلع صورة فارغة أحيانًا
  container.style.cssText = 'position:fixed; top:0; left:0; width:210mm; background:#fff; z-index:-9999;';
  container.innerHTML = `<style>${LABEL_STYLES}</style>${innerHtml}`;
  document.body.appendChild(container);

  // ننتظر إطارين عشان نضمن اكتمال الرسم/تخطيط الصفحة (وتحميل صورة الشعار) قبل التصوير
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  try {
    const pageEls = Array.from(container.querySelectorAll('.label-page'));
    if (pageEls.length === 0) throw new Error('لا توجد ملصقات لعرضها');

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

    for (let i = 0; i < pageEls.length; i++) {
      const canvas = await window.html2canvas(pageEls[i], {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        scrollX: 0,
        scrollY: 0,
        windowWidth: pageEls[i].scrollWidth || 794,
        windowHeight: pageEls[i].scrollHeight || 1123,
      });
      if (!canvas.width || !canvas.height) throw new Error('فشل تصوير الملصقات (الصورة الناتجة فارغة)');

      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      if (i > 0) doc.addPage();
      doc.addImage(imgData, 'JPEG', 0, 0, 210, 297);
    }

    doc.save(filename);
  } catch (err) {
    alert('تعذر إنشاء ملف PDF: ' + (err && err.message ? err.message : err));
  } finally {
    document.body.removeChild(container);
  }
}

async function printStudentLabels() {
  if (!currentPeriodId) return;

  const { data } = await readScopedBySchool(scoped => {
    let q = sb.from('exam_committee_assignments')
      .select('committee_number, is_special, seat_number, students(full_name, national_id, grade_level)')
      .eq('period_id', currentPeriodId);
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q.order('committee_number', { ascending: true }).order('seat_number', { ascending: true });
  });

  if (!data || data.length === 0) { alert('لا يوجد توزيع مولّد لهذه الفترة بعد'); return; }

  const rows = data.map(r => ({
    full_name: r.students ? r.students.full_name : '',
    national_id: r.students ? r.students.national_id : '',
    grade_level: r.students ? r.students.grade_level : '',
    grade_label: r.students ? (gradeLabels[r.students.grade_level] || '') : '',
    seat_number: r.seat_number,
    committee_label: r.is_special ? 'لجنة خاصة' : ('لجنة رقم \u200F' + r.committee_number),
    special: !!r.is_special,
    _committee_key: r.is_special ? 'special' : r.committee_number,
  }));

  // كل لجنة تبدأ بصفحة جديدة
  const innerHtml = buildLabelPagesHtml(rows, r => r._committee_key);
  await downloadLabelsPdf(innerHtml, 'ملصقات-الطلاب.pdf');
}

async function printStudentLabelsByGrade() {
  if (!currentPeriodId) return;

  const { data } = await readScopedBySchool(scoped => {
    let q = sb.from('exam_committee_assignments')
      .select('committee_number, is_special, seat_number, students(full_name, national_id, grade_level)')
      .eq('period_id', currentPeriodId);
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q.order('committee_number', { ascending: true }).order('seat_number', { ascending: true });
  });

  if (!data || data.length === 0) { alert('لا يوجد توزيع مولّد لهذه الفترة بعد'); return; }

  const GRADE_ORDER = ['first_intermediate', 'second_intermediate', 'third_intermediate'];

  const rows = data.map(r => ({
    full_name: r.students ? r.students.full_name : '',
    national_id: r.students ? r.students.national_id : '',
    grade_level: r.students ? r.students.grade_level : '',
    grade_label: r.students ? (gradeLabels[r.students.grade_level] || '') : '',
    seat_number: r.seat_number,
    committee_label: r.is_special ? 'لجنة خاصة' : ('لجنة رقم \u200F' + r.committee_number),
    special: !!r.is_special,
  })).sort((a, b) => GRADE_ORDER.indexOf(a.grade_level) - GRADE_ORDER.indexOf(b.grade_level));

  // كل مرحلة (أول متوسط، ثاني متوسط، ثالث متوسط) تبدأ بصفحة جديدة مستقلة
  const innerHtml = buildLabelPagesHtml(rows, r => r.grade_level);
  await downloadLabelsPdf(innerHtml, 'ملصقات-الطلاب-حسب-المرحلة.pdf');
}

document.getElementById('exam-labels-print-btn').addEventListener('click', () => {
  printStudentLabels();
});

document.getElementById('exam-labels-print-bygrade-btn').addEventListener('click', () => {
  printStudentLabelsByGrade();
});

/* ---------- ملصقات اعتزاز (ورق مقاس 14) ---------- */
document.getElementById('exam-labels-etizaz-btn').addEventListener('click', async () => {
  if (!currentPeriodId) return;
  const periodId = currentPeriodId, committees = (currentPeriodRow && currentPeriodRow.committee_count) || 0;
  // تُفتح النافذة مع الضغطة مباشرة حتى لا يمنعها المتصفح
  const win = window.open('', '_blank');
  if (!win) { alert('اسمح بالنوافذ المنبثقة للطباعة'); return; }
  try {
    const data = [];
    for (let from = 0; ; from += 1000) { // قاعدة البيانات ترجع 1000 صف كحد أقصى في الطلب
      const res = await readScopedBySchool(scoped => {
        let q = sb.from('exam_committee_assignments')
          .select('id, committee_number, is_special, seat_number, students(full_name, national_id, grade_level)')
          .eq('period_id', periodId);
        if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
        return q.order('is_special').order('committee_number').order('seat_number').order('id').range(from, from + 999);
      });
      if (res.error) throw res.error;
      data.push(...(res.data || []));
      if (!res.data || res.data.length < 1000) break;
    }
    if (!data.length) { win.close(); alert('لا يوجد توزيع مولّد لهذه الفترة بعد'); return; }
    // اللجنة الخاصة تُكتب برقم يلي آخر لجنة (مثال: 25) دون كلمة «خاصة»
    const specialNo = Math.max(committees, ...data.filter(r => !r.is_special).map(r => r.committee_number || 0)) + 1;
    const rows = data.map(r => {
      const s = r.students || {};
      return {
        full_name: s.full_name, national_id: s.national_id, grade_level: s.grade_level, grade_label: gradeLabels[s.grade_level] || '',
        seat_number: r.seat_number, special: !!r.is_special, committee: r.is_special ? specialNo : r.committee_number,
      };
    });
    const { printEtizazLabels } = await import('./labels-etizaz.js?v=' + ASSET_VERSION);
    await printEtizazLabels(win, rows);
  } catch (err) {
    win.close();
    alert('تعذر تجهيز الملصقات: ' + (err && err.message ? err.message : err));
  }
});

/* ---------- رسائل أولياء الأمور: قوالب، واختيار المستلمين، وإرسال نصي مباشر ---------- */
const EM = { pid: null, rows: [], scope: 'all', comms: new Set(), stus: new Set(), tpls: [] };
const emEl = id => document.getElementById(id);
const emEsc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const emKey = a => a.is_special ? 'S' : String(a.committee_number);

async function emLoad(force = false) {
  if (!currentPeriodId) return;
  if (EM.pid !== currentPeriodId || force) {
    EM.pid = currentPeriodId; EM.rows = []; EM.comms = new Set(); EM.stus = new Set();
    emEl('em-count').textContent = 'جارٍ تحميل الطلاب...';
    const pid = currentPeriodId;
    const [{ data: asg }, { data: st }, { data: locs }] = await Promise.all([
      readScopedBySchool(sc => { let q = sb.from('exam_committee_assignments').select('student_id, committee_number, seat_number, is_special').eq('period_id', pid); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; }),
      readScopedBySchool(sc => { let q = sb.from('students').select('id, full_name, grade_level, mobile, national_id'); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; }),
      readScopedBySchool(sc => { let q = sb.from('exam_committee_locations').select('committee_number, location').eq('period_id', pid); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; }),
    ]);
    if (pid !== currentPeriodId) return;
    const sm = new Map((st || []).map(x => [x.id, x])), lm = new Map((locs || []).map(l => [l.committee_number, l.location]));
    EM.rows = (asg || []).map(a => ({ a, s: sm.get(a.student_id), loc: a.is_special ? '' : (lm.get(a.committee_number) || '') })).filter(r => r.s)
      .sort((x, y) => (x.a.is_special - y.a.is_special) || (x.a.committee_number - y.a.committee_number) || (x.a.seat_number - y.a.seat_number));
  }
  await emLoadTpls();
  emRender();
}
async function emLoadTpls() {
  const { data } = await readScopedBySchool(sc => { let q = sb.from('exam_message_templates').select('id, name, body').order('created_at'); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; });
  EM.tpls = data || [];
  const sel = emEl('em-tpl-sel'), cur = sel.value;
  sel.innerHTML = '<option value="">— اختر قالبًا —</option>' + EM.tpls.map(t => `<option value="${t.id}">${emEsc(t.name)}</option>`).join('');
  if (EM.tpls.some(t => t.id === cur)) sel.value = cur;
  emEl('em-tpl-del').classList.toggle('hidden', !sel.value);
}
function emSelected() {
  if (EM.scope === 'committees') return EM.rows.filter(r => EM.comms.has(emKey(r.a)));
  if (EM.scope === 'students') return EM.rows.filter(r => EM.stus.has(r.s.id));
  return EM.rows;
}
function emBody(r, tpl) {
  return tpl.replaceAll('#الاسم_الاول', firstNameOf(r.s.full_name))
    .replaceAll('#اللجنة', r.a.is_special ? 'اللجنة الخاصة' : 'لجنة ' + r.a.committee_number)
    .replaceAll('#الصف', gradeLabels[r.s.grade_level] || '')
    .replaceAll('#رقم_الجلوس', String(r.a.seat_number ?? ''))
    .replaceAll('#المقر', r.loc);
}
function emRender() {
  document.querySelectorAll('#em-scope [data-scope]').forEach(b => b.classList.toggle('active', b.dataset.scope === EM.scope));
  emEl('em-comms').classList.toggle('hidden', EM.scope !== 'committees');
  emEl('em-stu').classList.toggle('hidden', EM.scope !== 'students');
  if (EM.scope === 'committees') {
    const cnt = new Map(); EM.rows.forEach(r => cnt.set(emKey(r.a), (cnt.get(emKey(r.a)) || 0) + 1));
    const keys = [...cnt.keys()].sort((x, y) => (x === 'S' ? 1e6 : +x) - (y === 'S' ? 1e6 : +y));
    emEl('em-comms').innerHTML = keys.map(k => `<button type="button" data-comm="${k}" class="${EM.comms.has(k) ? 'on' : ''}" title="${cnt.get(k)} طالب">${k === 'S' ? 'الخاصة' : k}</button>`).join('')
      + `<button type="button" class="em-all" data-comm-all="1">${EM.comms.size === keys.length ? 'إلغاء الكل' : 'الكل'}</button>`;
  }
  if (EM.scope === 'students') {
    emEl('em-stu-picked').innerHTML = EM.rows.filter(r => EM.stus.has(r.s.id)).map(r => `<span>${emEsc(r.s.full_name)}<button type="button" data-unstu="${r.s.id}" aria-label="إزالة">×</button></span>`).join('');
  }
  const sel = emSelected(), withMob = sel.filter(r => r.s.mobile).length;
  emEl('em-count').textContent = !EM.rows.length ? 'لا يوجد توزيع مولّد لهذه الفترة بعد'
    : !sel.length ? (EM.scope === 'committees' ? 'اختر لجنة واحدة على الأقل' : EM.scope === 'students' ? 'ابحث عن الطالب واختره' : '')
    : `سيُرسل إلى ${withMob} ولي أمر${sel.length - withMob ? ` · ${sel.length - withMob} طالب بلا رقم جوال` : ''}`;
  const tpl = emEl('exam-message-template').value.trim(), first = sel.find(r => r.s.mobile);
  emEl('em-preview').classList.toggle('hidden', !(tpl && first));
  if (tpl && first) emEl('em-preview').innerHTML = `<small>معاينة: رسالة ولي أمر ${emEsc(first.s.full_name)}</small>${emEsc(emBody(first, tpl))}`;
  emEl('em-send').disabled = !(tpl && withMob);
  emEl('em-prev-all').disabled = !(tpl && withMob);
  if (!emEl('em-list').classList.contains('hidden')) emShowList();
}
function emSearch() {
  const q = emEl('em-stu-q').value.trim();
  if (q.length < 2) { emEl('em-stu-res').innerHTML = ''; return; }
  const hits = EM.rows.filter(r => String(r.s.full_name || '').includes(q) || String(r.s.national_id || '').includes(q) || String(r.a.seat_number) === q).slice(0, 8);
  emEl('em-stu-res').innerHTML = hits.length ? hits.map(r => `<button type="button" data-stu="${r.s.id}"><b>${emEsc(r.s.full_name)}</b><small>${emEsc(gradeLabels[r.s.grade_level] || '')} · ${r.a.is_special ? 'اللجنة الخاصة' : 'لجنة ' + r.a.committee_number} · جلوس ${r.a.seat_number}${r.s.mobile ? '' : ' · بلا جوال'}</small></button>`).join('')
    : '<div style="font-size:13px;color:var(--slate);padding:6px">لا يوجد طالب بهذا البحث</div>';
}
document.querySelectorAll('#em-scope [data-scope]').forEach(b => b.addEventListener('click', () => { EM.scope = b.dataset.scope; emRender(); }));
emEl('em-comms').addEventListener('click', e => {
  const all = e.target.closest('[data-comm-all]');
  if (all) { const keys = [...new Set(EM.rows.map(r => emKey(r.a)))]; if (EM.comms.size === keys.length) EM.comms.clear(); else keys.forEach(k => EM.comms.add(k)); emRender(); return; }
  const b = e.target.closest('[data-comm]'); if (!b) return;
  EM.comms.has(b.dataset.comm) ? EM.comms.delete(b.dataset.comm) : EM.comms.add(b.dataset.comm); emRender();
});
emEl('em-stu-q').addEventListener('input', emSearch);
emEl('em-stu-res').addEventListener('click', e => { const b = e.target.closest('[data-stu]'); if (!b) return; EM.stus.add(b.dataset.stu); emEl('em-stu-q').value = ''; emEl('em-stu-res').innerHTML = ''; emRender(); emEl('em-stu-q').focus(); });
emEl('em-stu-picked').addEventListener('click', e => { const b = e.target.closest('[data-unstu]'); if (!b) return; EM.stus.delete(b.dataset.unstu); emRender(); });
emEl('exam-message-template').addEventListener('input', () => emRender());
emEl('em-tpl-sel').addEventListener('change', () => {
  const t = EM.tpls.find(x => x.id === emEl('em-tpl-sel').value);
  if (t) emEl('exam-message-template').value = t.body;
  emEl('em-tpl-del').classList.toggle('hidden', !t); emRender();
});
emEl('em-tpl-save').addEventListener('click', async () => {
  const body = emEl('exam-message-template').value.trim();
  if (!body) { alert('اكتب نص الرسالة أولًا'); return; }
  const cur = EM.tpls.find(x => x.id === emEl('em-tpl-sel').value);
  const name = prompt('اسم القالب:', cur ? cur.name : ''); if (!name || !name.trim()) return;
  const same = EM.tpls.find(x => x.name === name.trim());
  const res = same ? await sb.from('exam_message_templates').update({ body }).eq('id', same.id).select('id').single()
    : await sb.from('exam_message_templates').insert({ school_id: (currentPeriodRow && currentPeriodRow.school_id) || currentSchoolId, name: name.trim(), body }).select('id').single();
  if (res.error) { alert('تعذر حفظ القالب: ' + res.error.message); return; }
  await emLoadTpls(); emEl('em-tpl-sel').value = res.data.id; emEl('em-tpl-del').classList.remove('hidden');
  emResult('✓ حُفظ القالب «' + name.trim() + '»', true);
});
emEl('em-tpl-del').addEventListener('click', async () => {
  const t = EM.tpls.find(x => x.id === emEl('em-tpl-sel').value); if (!t || !confirm(`حذف القالب «${t.name}»؟`)) return;
  const { error } = await sb.from('exam_message_templates').delete().eq('id', t.id);
  if (error) { alert('تعذر الحذف: ' + error.message); return; }
  emEl('em-tpl-sel').value = ''; await emLoadTpls();
});
function emResult(msg, ok) { const el = emEl('em-result'); el.textContent = msg; el.className = 'em-result ' + (ok ? 'ok' : 'err'); }
const emWait = ms => new Promise(r => setTimeout(r, ms));
async function emEnsureSender() {
  const sch = { p_school: currentSchoolId || null };
  const { data: q } = await sb.rpc('sms_status_request', sch);
  if (!q || q.configured === false || q.error) return;
  for (let i = 0; i < 6; i++) { await emWait(1500); const { data: r } = await sb.rpc('sms_status_result', { p_senders_req: q.senders_req, p_balance_req: q.balance_req }); if (r && !r.pending) return; }
}
function emShowList() {
  const tpl = emEl('exam-message-template').value.trim();
  const sel = emSelected(), box = emEl('em-list');
  if (!tpl || !sel.length) { box.classList.add('hidden'); return; }
  const fmtMob = m => String(m || '').replace(/\D/g, '');
  box.innerHTML = `<div class="em-list-h"><b>معاينة الرسائل (${sel.length})</b><button type="button" class="em-lnk" id="em-list-x">إغلاق</button></div>
    <div class="em-list-b">${sel.map(r => `<div class="em-it${r.s.mobile ? '' : ' no'}"><div class="em-it-h"><b>${emEsc(r.s.full_name)}</b><span>${r.a.is_special ? 'الخاصة' : 'لجنة ' + r.a.committee_number} · جلوس ${r.a.seat_number} · <span dir="ltr">${r.s.mobile ? emEsc(fmtMob(r.s.mobile)) : 'بلا جوال — لن تُرسل'}</span></span></div><p>${emEsc(emBody(r, tpl))}</p></div>`).join('')}</div>`;
  box.classList.remove('hidden');
  emEl('em-list-x').onclick = () => box.classList.add('hidden');
}
emEl('em-prev-all').addEventListener('click', () => { emShowList(); emEl('em-list').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });

emEl('em-send').addEventListener('click', async () => {
  const tpl = emEl('exam-message-template').value.trim();
  const list = emSelected().filter(r => r.s.mobile);
  if (!tpl || !list.length) return;
  if (!confirm(`إرسال ${list.length} رسالة نصية لأولياء الأمور الآن؟`)) return;
  const btn = emEl('em-send'); btn.disabled = true; btn.textContent = 'جارٍ الإرسال...'; emResult('', true);
  try {
    const args = { p_period: currentPeriodId, p_rows: list.map(r => ({ student_id: r.s.id, body: emBody(r, tpl) })), p_school: currentSchoolId || null };
    let { data, error } = await sb.rpc('exam_sms_send', args);
    if (!error && data && /المرسل/.test(data.error || '')) { await emEnsureSender(); ({ data, error } = await sb.rpc('exam_sms_send', args)); }
    if (error) throw error;
    if (data.configured === false) { emResult('خدمة الرسائل غير مربوطة بعد', false); return; }
    if (data.error) { emResult('تعذر الإرسال: ' + data.error, false); return; }
    let res = {};
    for (let i = 0; i < 6; i++) { await emWait(2000); const { data: d } = await sb.rpc('exam_sms_sync', { p_batch: data.batch }); res = d || {}; if (!res.waiting) break; }
    const f = res.failed || 0;
    emResult(`✓ أُرسلت ${res.sent || 0} رسالة${f ? ` · تعذر إرسال ${f}${(res.errors || []).length ? ' (' + res.errors.join('، ') + ')' : ''}` : ''}${res.waiting ? ` · ${res.waiting} جارٍ إرسالها` : ''}`, !f);
  } catch (e) { emResult('تعذر الإرسال: ' + (e.message || e), false); }
  finally { btn.disabled = false; btn.textContent = 'إرسال الرسائل'; }
});

document.getElementById('exam-messages-export-btn').addEventListener('click', async () => {
  const errEl = document.getElementById('exam-messages-error');
  errEl.style.display = 'none';
  const template = emEl('exam-message-template').value;
  if (!template.trim()) { errEl.textContent = 'اكتب نص الرسالة أولًا'; errEl.style.display = 'block'; return; }
  const rows = emSelected().filter(r => r.s.mobile).map(r => [r.s.mobile, emBody(r, template)]);
  if (!rows.length) { errEl.textContent = 'لا يوجد مستلمون لديهم رقم جوال بهذا الاختيار'; errEl.style.display = 'block'; return; }
  await loadXLSX();
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'الرسائل');
  XLSX.writeFile(wb, 'رسائل_اولياء_الامور.xlsx');
});
document.getElementById('back-to-tiles-9').addEventListener('click', backToTiles);
