/* =========================================================================
 * أنشطة الطلاب: المعلم المسؤول عن نشاط (داخلي أو خارجي) يسجّل طلابه وحصص النشاط،
 * فيُحتسب الطالب حاضرًا في تلك الحصص: يظهر لمعلم الحصة «في نشاط» ولا يمكن تغييبه،
 * ويُلغى أي غياب سُجّل له قبل إضافة النشاط.
 * الجداول: student_activities / student_activity_members — الدوال: activity_apply
 * ========================================================================= */
import { sb, currentSchoolId, currentUserId, currentProfile, isAdminOrDeputy, readScopedBySchool, writeWithSchool, gradeLabels } from './core.js';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GRADES = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
const SHORT = { first_intermediate: 'أول', second_intermediate: 'ثاني', third_intermediate: 'ثالث' };
const PERIODS = [1, 2, 3, 4, 5, 6, 7];
const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayIso = () => isoOf(new Date());
const shiftIso = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return isoOf(d); };
const dShort = iso => new Date(iso + 'T00:00:00').toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
const periodsTxt = ps => (ps.length === 7 ? 'اليوم الدراسي كاملًا' : ps.length === 1 ? `الحصة ${ps[0]}` : `الحصص ${ps.join('، ')}`);
const rangeTxt = a => (a.start_date === todayIso() ? `اليوم · ${dShort(a.start_date)}` : a.start_date === a.end_date ? dShort(a.start_date) : `من ${dShort(a.start_date)} إلى ${dShort(a.end_date)}`);

/* ---------- للتحضير: طلاب الفصل الذين في نشاط في هذه الحصة ---------- */
// يرجع Map: رقم الطالب ← { title, teacher }
export async function loadExcusals(date, period, studentIds) {
  const out = new Map();
  if (!studentIds || !studentIds.length) return out;
  const { data, error } = await readScopedBySchool(sc => {
    let q = sb.from('student_activities').select('id, title, teacher_name, teacher_id, periods, student_activity_members(student_id)')
      .lte('start_date', date).gte('end_date', date).contains('periods', [period]);
    if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q;
  });
  if (error) return out;
  const want = new Set(studentIds);
  (data || []).forEach(a => (a.student_activity_members || []).forEach(m => { if (want.has(m.student_id) && !out.has(m.student_id)) out.set(m.student_id, { title: a.title, teacher: a.teacher_name || '' }); }));
  return out;
}

/* ---------- نافذة الأنشطة ---------- */
const S = { list: [], edit: null, onChange: null, cls: [], grade: GRADES[0], section: null, roster: [], q: '', hits: [] };

export async function openActivities({ onChange } = {}) {
  S.onChange = onChange || null;
  let ov = $('sa-ov');
  if (!ov) { ov = document.createElement('div'); ov.id = 'sa-ov'; ov.className = 'av-perm-ov sa-ov'; document.body.appendChild(ov); }
  ov.classList.remove('hidden');
  ov.onclick = e => { if (e.target === ov) close(); };
  if (!S.cls.length) { const { data } = await sb.rpc('attendance_classes', { p_school: currentSchoolId || null }); S.cls = data || []; }
  S.edit = null;
  await loadList();
  draw();
}
function close() { const ov = $('sa-ov'); if (ov) ov.classList.add('hidden'); }

async function loadList() {
  const from = shiftIso(todayIso(), -14);
  const { data } = await readScopedBySchool(sc => {
    let q = sb.from('student_activities').select('*, student_activity_members(student_id, students(full_name, grade_level, class_section))').gte('end_date', from).order('start_date', { ascending: false });
    if (!isAdminOrDeputy()) q = q.eq('teacher_id', currentUserId);
    if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q;
  });
  S.list = data || [];
}

function draw() {
  const ov = $('sa-ov');
  if (S.edit) { drawForm(ov); return; }
  const mgr = isAdminOrDeputy();
  ov.innerHTML = `<div class="av-perm sa" role="dialog" aria-label="طلاب في نشاط">
    <div class="av-perm-h"><b>طلاب في نشاط</b><button type="button" class="av-perm-x" data-x aria-label="إغلاق">✕</button></div>
    <p class="sa-p">سجّل الطلاب المشاركين معك في نشاط وحدد حصصه، فيظهرون لمعلم الحصة «في نشاط» ويُحتسبون حاضرين، ولا يمكن تغييبهم فيها.</p>
    <button type="button" class="btn-primary sa-new" data-new>+ نشاط جديد</button>
    <div class="sa-list">${S.list.length ? S.list.map(a => {
      const mem = a.student_activity_members || [], mine = a.teacher_id === currentUserId, past = a.end_date < todayIso();
      return `<div class="sa-row${past ? ' past' : ''}">
        <div class="sa-row-m"><b>${esc(a.title)}</b>
          <span>${esc(rangeTxt(a))} · ${esc(periodsTxt(a.periods))}</span>
          <span class="sa-row-s">${mem.length} ${mem.length === 1 ? 'طالب' : 'طلاب'}${mgr && !mine && a.teacher_name ? ` · مع ${esc(a.teacher_name)}` : ''}${past ? ' · انتهى' : ''}</span></div>
        <div class="sa-row-a"><button type="button" class="text-action-btn" data-ed="${a.id}">تعديل</button><button type="button" class="text-action-btn danger" data-del="${a.id}">حذف</button></div>
      </div>`;
    }).join('') : '<div class="sa-empty">لا توجد أنشطة مسجلة في الأسبوعين الأخيرين.</div>'}</div>
  </div>`;
  ov.querySelector('[data-x]').onclick = close;
  ov.querySelector('[data-new]').onclick = () => { S.edit = { title: '', start_date: todayIso(), end_date: todayIso(), periods: [], note: '', members: new Map() }; S.q = ''; S.hits = []; draw(); };
  ov.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => {
    const a = S.list.find(x => x.id === b.dataset.ed); if (!a) return;
    S.edit = { id: a.id, title: a.title, start_date: a.start_date, end_date: a.end_date, periods: [...a.periods], note: a.note || '',
      members: new Map((a.student_activity_members || []).map(m => [m.student_id, m.students || { full_name: '' }])) };
    S.q = ''; S.hits = []; draw();
  });
  ov.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const a = S.list.find(x => x.id === b.dataset.del);
    if (!a || !confirm(`حذف نشاط «${a.title}»؟ لن يُحتسب طلابه حاضرين في حصصه بعد الحذف.`)) return;
    const { error } = await sb.from('student_activities').delete().eq('id', a.id);
    if (error) { alert('تعذّر الحذف: ' + error.message); return; }
    await loadList(); draw(); if (S.onChange) S.onChange();
  });
}

async function loadRoster() {
  S.roster = [];
  if (!S.section) return;
  const { data } = await sb.rpc('attendance_class_students', { p_grade: S.grade, p_section: Number(S.section), p_school: currentSchoolId || null });
  S.roster = (data || []).map(s => ({ ...s, grade_level: S.grade, class_section: Number(S.section) }));
}

function drawForm(ov) {
  const e = S.edit, today = todayIso();
  const grades = GRADES.filter(g => S.cls.some(c => c.grade_level === g));
  if (!grades.includes(S.grade)) S.grade = grades[0] || GRADES[0];
  const secs = S.cls.filter(c => c.grade_level === S.grade);
  ov.innerHTML = `<div class="av-perm sa" role="dialog" aria-label="${e.id ? 'تعديل النشاط' : 'نشاط جديد'}">
    <div class="av-perm-h"><b>${e.id ? 'تعديل النشاط' : 'نشاط جديد'}</b><button type="button" class="av-perm-x" data-x aria-label="إغلاق">✕</button></div>
    <label class="sa-f"><span>اسم النشاط</span><input type="text" id="sa-title" maxlength="120" value="${esc(e.title)}" placeholder="مثال: مسابقة الروبوت في الإدارة" /></label>
    <div class="sa-f"><span>يوم النشاط</span>
      <div class="sa-day">
        <button type="button" data-today class="${e.start_date === today ? 'on' : ''}" aria-pressed="${e.start_date === today}">اليوم</button>
        <label class="sa-other${e.start_date !== today ? ' on' : ''}"><span>${e.start_date !== today ? esc(dShort(e.start_date)) : 'يوم آخر'}</span><input type="date" id="sa-from" value="${e.start_date}" aria-label="اختيار يوم آخر" /></label>
      </div></div>
    <div class="sa-f"><span>الحصص التي يكون فيها الطلاب في النشاط</span>
      <div class="sa-per">${PERIODS.map(p => `<button type="button" data-pp="${p}" class="${e.periods.includes(p) ? 'on' : ''}" aria-pressed="${e.periods.includes(p)}">${p}</button>`).join('')}
        <button type="button" data-all class="sa-all${e.periods.length === 7 ? ' on' : ''}">اليوم كاملًا</button></div></div>
    <div class="sa-f"><span>الطلاب المشاركون <em id="sa-cnt">${e.members.size}</em></span>
      <div class="sa-chosen" id="sa-chosen">${chosenHtml()}</div>
      <label class="sa-search"><input type="search" id="sa-q" value="${esc(S.q)}" placeholder="ابحث باسم الطالب في المدرسة" autocomplete="off" /></label>
      <div class="sa-hits" id="sa-hits">${hitsHtml()}</div>
      <div class="sa-pick">
        <div class="sa-seg">${grades.map(g => `<button type="button" data-gg="${g}" class="${g === S.grade ? 'on' : ''}">${esc(gradeLabels[g])}</button>`).join('')}</div>
        <div class="sa-secs">${secs.map(c => `<button type="button" data-ss="${c.class_section}" class="${String(c.class_section) === String(S.section) ? 'on' : ''}">${esc(SHORT[S.grade])} ${c.class_section}</button>`).join('')}</div>
        ${S.section ? `<div class="sa-roster">${S.roster.length ? `<button type="button" class="text-action-btn" data-allr>${S.roster.every(s => e.members.has(s.id)) ? 'إلغاء تحديد الفصل' : 'تحديد كل الفصل'}</button>` + S.roster.map(s => `<label class="sa-st"><input type="checkbox" data-st="${s.id}" ${e.members.has(s.id) ? 'checked' : ''} /><span>${esc(s.full_name)}</span></label>`).join('') : '<span class="sa-none">لا يوجد طلاب</span>'}</div>` : '<p class="sa-hint">أو اختر الصف والفصل لتحديد الطلاب من القائمة.</p>'}
      </div>
    </div>
    <label class="sa-f"><span>ملاحظة (اختياري)</span><input type="text" id="sa-note" maxlength="200" value="${esc(e.note)}" placeholder="مثال: المسابقة في مقر الإدارة" /></label>
    <p class="sa-err" id="sa-err"></p>
    <div class="sa-btns"><button type="button" class="btn-primary" id="sa-save" style="width:auto; padding:10px 22px;">${e.id ? 'حفظ التعديل' : 'حفظ النشاط'}</button><button type="button" class="text-action-btn" data-back>رجوع</button></div>
  </div>`;
  // كل نشاط ليوم واحد
  const keep = () => { e.title = $('sa-title').value; e.note = $('sa-note').value; e.start_date = $('sa-from').value || today; e.end_date = e.start_date; };
  ov.querySelector('[data-x]').onclick = close;
  ov.querySelector('[data-back]').onclick = () => { S.edit = null; draw(); };
  $('sa-from').onchange = () => { keep(); drawForm(ov); };
  ov.querySelector('[data-today]').onclick = () => { keep(); e.start_date = e.end_date = today; $('sa-from').value = today; drawForm(ov); };
  ov.querySelectorAll('[data-pp]').forEach(b => b.onclick = () => { keep(); const p = +b.dataset.pp; e.periods = e.periods.includes(p) ? e.periods.filter(x => x !== p) : e.periods.concat(p).sort((a, c) => a - c); drawForm(ov); });
  ov.querySelector('[data-all]').onclick = () => { keep(); e.periods = e.periods.length === 7 ? [] : [...PERIODS]; drawForm(ov); };
  // تحديث الطلاب المختارين دون إعادة رسم النافذة (حتى لا تضيع مواضع التمرير)
  const paintChosen = () => {
    $('sa-chosen').innerHTML = chosenHtml(); $('sa-cnt').textContent = e.members.size;
    ov.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { e.members.delete(b.dataset.rm); const c = ov.querySelector(`[data-st="${b.dataset.rm}"]`); if (c) c.checked = false; paintChosen(); });
    const ar0 = ov.querySelector('[data-allr]'); if (ar0) ar0.textContent = S.roster.every(s => e.members.has(s.id)) ? 'إلغاء تحديد الفصل' : 'تحديد كل الفصل';
  };
  paintChosen();
  ov.querySelectorAll('[data-gg]').forEach(b => b.onclick = async () => { keep(); S.grade = b.dataset.gg; S.section = null; S.roster = []; drawForm(ov); });
  ov.querySelectorAll('[data-ss]').forEach(b => b.onclick = async () => { keep(); S.section = b.dataset.ss; await loadRoster(); drawForm(ov); });
  ov.querySelectorAll('[data-st]').forEach(c => c.onchange = () => { const s = S.roster.find(x => x.id === c.dataset.st); if (c.checked) e.members.set(s.id, s); else e.members.delete(s.id); paintChosen(); });
  const ar = ov.querySelector('[data-allr]');
  if (ar) ar.onclick = () => { const all = S.roster.every(s => e.members.has(s.id)); S.roster.forEach(s => { if (all) e.members.delete(s.id); else e.members.set(s.id, s); const c = ov.querySelector(`[data-st="${s.id}"]`); if (c) c.checked = !all; }); paintChosen(); };
  let tm = null;
  $('sa-q').oninput = ev => {
    S.q = ev.target.value; clearTimeout(tm);
    tm = setTimeout(async () => {
      const q = S.q.trim();
      if (q.length < 2) { S.hits = []; $('sa-hits').innerHTML = ''; return; }
      const { data } = await readScopedBySchool(sc => { let x = sb.from('students').select('id, full_name, grade_level, class_section').ilike('full_name', `%${q}%`).order('full_name').limit(12); if (sc && currentSchoolId) x = x.eq('school_id', currentSchoolId); return x; });
      S.hits = data || [];
      $('sa-hits').innerHTML = hitsHtml(); bindHits();
    }, 250);
  };
  const bindHits = () => ov.querySelectorAll('[data-hit]').forEach(b => b.onclick = () => { keep(); const s = S.hits.find(x => x.id === b.dataset.hit); if (s) e.members.set(s.id, s); S.q = ''; S.hits = []; drawForm(ov); const qi = $('sa-q'); if (qi) qi.focus(); });
  bindHits();
  $('sa-save').onclick = () => { keep(); save(); };
}
function chosenHtml() {
  const chosen = [...S.edit.members.entries()];
  return chosen.length ? chosen.map(([id, s]) => `<span class="sa-chip">${esc(s.full_name)}${s.grade_level ? ` <small>${esc(SHORT[s.grade_level] || '')} ${esc(s.class_section || '')}</small>` : ''}<button type="button" data-rm="${id}" aria-label="إزالة">✕</button></span>`).join('') : '<span class="sa-none">لم يُختر طالب بعد</span>';
}
function hitsHtml() {
  const e = S.edit;
  return S.hits.map(s => `<button type="button" data-hit="${s.id}" class="${e.members.has(s.id) ? 'in' : ''}"><b>${esc(s.full_name)}</b><small>${esc(gradeLabels[s.grade_level] || '')}${s.class_section ? ' · فصل ' + esc(s.class_section) : ''}</small>${e.members.has(s.id) ? '<i>مضاف</i>' : ''}</button>`).join('');
}

async function save() {
  const e = S.edit, err = $('sa-err'), btn = $('sa-save');
  err.textContent = '';
  if (!e.title.trim()) { err.textContent = 'اكتب اسم النشاط'; return; }
  if (!e.periods.length) { err.textContent = 'حدد حصة واحدة على الأقل'; return; }
  if (!e.members.size) { err.textContent = 'اختر الطلاب المشاركين'; return; }
  e.end_date = e.start_date;
  btn.disabled = true; btn.textContent = 'جارٍ الحفظ...';
  try {
    const row = { title: e.title.trim(), start_date: e.start_date, end_date: e.end_date, periods: e.periods, note: e.note.trim() || null, updated_at: new Date().toISOString() };
    let id = e.id;
    if (id) {
      const { error } = await sb.from('student_activities').update(row).eq('id', id);
      if (error) throw error;
      const { error: e2 } = await sb.from('student_activity_members').delete().eq('activity_id', id);
      if (e2) throw e2;
    } else {
      const { data, error } = await writeWithSchool(extra => sb.from('student_activities').insert({ ...row, teacher_id: currentUserId, teacher_name: currentProfile.full_name || null, ...extra }).select('id').single());
      if (error) throw error;
      id = data.id;
    }
    const { error: e3 } = await sb.from('student_activity_members').insert([...e.members.keys()].map(student_id => ({ activity_id: id, student_id })));
    if (e3) throw e3;
    const { data: fixed } = await sb.rpc('activity_apply', { p_activity: id });
    S.edit = null;
    await loadList(); draw();
    const p = document.querySelector('#sa-ov .sa-p');
    if (p) p.insertAdjacentHTML('afterend', `<div class="sa-ok">حُفظ النشاط ✓${fixed ? `، وأُلغي غياب سُجّل سابقًا في ${fixed === 1 ? 'حصة واحدة' : fixed === 2 ? 'حصتين' : fixed <= 10 ? fixed + ' حصص' : fixed + ' حصة'}` : ''}. يظهر الطلاب لمعلمي الحصص «في نشاط» ويُحتسبون حاضرين.</div>`);
    if (S.onChange) S.onChange();
  } catch (x) {
    btn.disabled = false; btn.textContent = e.id ? 'حفظ التعديل' : 'حفظ النشاط';
    err.textContent = 'تعذّر الحفظ: ' + (x.message || x);
  }
}
