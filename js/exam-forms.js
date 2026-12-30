/* =========================================================================
 * المحاضر والتعهدات (الاختبارات النهائية)
 * المرحلة الأولى: تعهد تصوير الأسئلة المركزية والمحافظة على سريتها.
 * كل تعهد يُحفظ تعميمًا (circulars) باسم المعلم، فيصله للتوقيع الإلكتروني في «التعاميم»،
 * ويُطبع بالبيانات المعبأة وتوقيعه إن وقّع، أو بخانة توقيع فارغة للتوقيع الورقي.
 * محاضر اللجان والتعهدات (يعبئها مراقب اللجان من شاشته) ونماذج الكنترول: جدول exam_forms.
 * ========================================================================= */
import { FORM_KINDS, COMMITTEE_KINDS, CHEAT_METHODS, CHEAT_ACTIONS, ABSENCE_ACTIONS, SCRIBE_REASONS, printForms, subjectOf } from './exam-form-docs.js';
import { sb, currentSchoolId, currentProfile, readScopedBySchool, backToTiles, setSubRoute, schoolBrand, officialFrame, OFFICIAL_CSS } from './core.js';

const $ = id => document.getElementById(id);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const schoolId = () => currentSchoolId || (currentProfile && currentProfile.school_id);
const hijri = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' }); } catch (e) { return d || ''; } };
const hijriAt = t => { try { return new Date(t).toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' }); } catch (e) { return ''; } };
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const SUBJECTS = ['الرياضيات', 'العلوم', 'اللغة العربية', 'اللغة الإنجليزية'];
const GRADES = [['first_intermediate', 'الأول المتوسط'], ['second_intermediate', 'الثاني المتوسط'], ['third_intermediate', 'الثالث المتوسط']];
export const PLEDGE_ITEMS = [
  'المحافظة على سرية الأسئلة وعدم الاطلاع عليها أو تداولها إلا في حدود ما تقتضيه مهمة التصوير.',
  'عدم تصوير أو نسخ أو الاحتفاظ بأي نسخة إضافية من الأسئلة خارج نطاق التكليف.',
  'عدم مشاركة الأسئلة أو صورها أو محتواها مع أي شخص غير مخوّل.',
  'المحافظة على أصول الأسئلة والنسخ المصوّرة، وعدم تركها في أماكن مكشوفة أو غير آمنة.',
  'تسليم جميع النسخ المصوّرة للجهة المختصة فور الانتهاء من عملية التصوير.',
  'تحمّل المسؤولية عن أي إخلال بسرية الأسئلة أو مخالفة التعليمات المنظمة لذلك.',
];
const PLEDGE_INTRO = 'أتعهد أنا الموقّع أدناه بالمحافظة التامة على سرية الأسئلة المركزية، وألتزم بما يلي:';
const PLEDGE_END = 'وأُقرّ بأنني اطلعت على هذا التعهد، وألتزم بما ورد فيه، وأتحمل المسؤولية النظامية المترتبة على مخالفته.';

let F = { periods: [], period: null, staff: [], list: [] };
const root = () => $('xf-root');

function toast(msg, bad = false) {
  let t = $('xf-toast'); if (!t) { t = document.createElement('div'); t.id = 'xf-toast'; document.body.appendChild(t); }
  t.className = 'xf-toast show' + (bad ? ' bad' : ''); t.textContent = msg;
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3000);
}

export async function loadExamFormsModule(sub = null) {
  injectCss();
  const bk = $('back-to-tiles-xf'); if (bk) bk.onclick = backToTiles;
  root().innerHTML = '<div class="xf-loading">جارٍ التحميل...</div>';
  const [{ data: ps }, staff] = await Promise.all([
    readScopedBySchool(sc => { let q = sb.from('exam_periods').select('id, name, status, start_date, semester, academic_year').order('created_at', { ascending: false }); if (sc && schoolId()) q = q.eq('school_id', schoolId()); return q; }),
    loadStaff(),
  ]);
  F.periods = ps || []; F.staff = staff;
  F.period = F.periods.find(p => p.id === sub) || F.periods.find(p => p.status === 'active') || F.periods[0] || null;
  if (!F.period) { root().innerHTML = '<div class="xf-empty"><b>لا توجد فترة اختبارات</b><span>أنشئ فترة الاختبارات من «إعداد الفترة» أولًا.</span></div>'; return; }
  setSubRoute(F.period.id, true);
  await drawHome();
}

async function loadStaff() {
  let q = sb.from('profiles').select('id, full_name, role');
  if (schoolId()) q = q.eq('school_id', schoolId());
  const { data } = await q;
  return (data || []).filter(p => ['admin', 'deputy', 'teacher'].includes(p.role) && p.full_name).sort((a, b) => a.full_name.localeCompare(b.full_name, 'ar'));
}
const nameOf = id => (F.staff.find(s => s.id === id) || {}).full_name || '—';
const keyPrefix = () => `form:pledge:${F.period.id}:`;

async function loadPledges() {
  const { data, error } = await sb.from('circulars').select('id, title, meta, created_at, source_key, circular_recipients(profile_id, signed_at, signature)')
    .eq('source', 'exam_form').like('source_key', keyPrefix() + '%').order('created_at', { ascending: false });
  if (error) throw error;
  F.list = data || [];
}

const isAdm = () => ['admin', 'deputy', 'owner'].includes(currentProfile && currentProfile.role);
async function drawHome() {
  const r = root();
  if (!isAdm()) { r.innerHTML = `<div class="xf-top"><div><h3>نماذج الكنترول</h3><p>${esc(F.period.name)}</p></div></div><div id="xf-forms"></div>`; drawForms(); return; }
  try { await loadPledges(); } catch (e) { r.innerHTML = `<div class="xf-empty">تعذر التحميل: ${esc(e.message)}</div>`; return; }
  const signed = F.list.filter(c => (c.circular_recipients || []).some(x => x.signed_at)).length;
  r.innerHTML = `
    <div class="xf-top">
      <div><h3>المحاضر والتعهدات</h3><p>تُحفظ إلكترونيًا، وتصل لصاحبها للتوقيع في «التعاميم»، وتُطبع بالبيانات المعبأة.</p></div>
      ${F.periods.length > 1 ? `<select id="xf-period">${F.periods.map(p => `<option value="${p.id}" ${p.id === F.period.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : `<span class="xf-pn">${esc(F.period.name)}</span>`}
    </div>
    <div class="xf-kinds">
      <section class="xf-kind on">
        <div class="xf-kind-ic">🔒</div>
        <div class="xf-kind-b"><b>تعهد تصوير الأسئلة المركزية</b><small>لجنة التصوير ومن يشارك في تصوير الأسئلة: المادة والصف وتاريخ التصوير وعدد النماذج، مع التعهد بالمحافظة على سريتها.</small>
          <div class="xf-stats"><span>${F.list.length} ${F.list.length === 1 ? 'تعهد' : 'تعهدات'}</span><span class="g">وقّع إلكترونيًا ${signed}</span></div></div>
        <button type="button" class="xf-btn pri" id="xf-new">+ تعهد جديد</button>
      </section>
    </div>
    <div class="xf-list-h"><h4>تعهدات ${esc(F.period.name)}</h4>${F.list.length ? '<button type="button" class="xf-btn" id="xf-printall">🖨 طباعة الكل</button>' : ''}</div>
    ${F.list.length ? `<div class="xf-table"><div class="xf-tr hd"><span>المعلم</span><span>المادة</span><span>الصف</span><span>تاريخ التصوير</span><span>النماذج</span><span>التوقيع</span><span></span></div>
      ${F.list.map(c => { const m = c.meta || {}, rc = (c.circular_recipients || [])[0] || {};
        return `<div class="xf-tr"><b>${esc(m.teacher_name || nameOf(rc.profile_id))}</b><span>${esc(m.subject || '')}</span><span>${esc((m.grades || []).join('، '))}</span><span>${esc(hijri(m.date))}</span><span>${esc(m.copies || '—')}</span>
          <span>${rc.signed_at ? `<img src="${rc.signature}" alt="توقيع" class="xf-sig">` : '<em class="xf-wait">بانتظار التوقيع</em>'}</span>
          <span class="xf-acts"><button type="button" data-print="${c.id}" title="طباعة">🖨</button><button type="button" data-del="${c.id}" title="حذف" class="d">✕</button></span></div>`; }).join('')}</div>`
      : '<div class="xf-empty sm">لم تُسجَّل تعهدات لهذه الفترة بعد.</div>'}
    <div id="xf-forms" style="margin-top:22px"></div>`;
  drawForms();
  const ps = $('xf-period'); if (ps) ps.onchange = () => { F.period = F.periods.find(p => p.id === ps.value); setSubRoute(F.period.id, true); drawHome(); };
  $('xf-new').onclick = () => drawNew();
  const pa = $('xf-printall'); if (pa) pa.onclick = () => printPledges(F.list);
  r.querySelectorAll('[data-print]').forEach(b => b.onclick = () => printPledges(F.list.filter(c => c.id === b.dataset.print)));
  r.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const c = F.list.find(x => x.id === b.dataset.del);
    if (!confirm(`حذف تعهد ${(c.meta || {}).teacher_name || ''}${(c.circular_recipients || []).some(x => x.signed_at) ? ' وتوقيعه' : ''} نهائيًا؟`)) return;
    const { error } = await sb.from('circulars').delete().eq('id', c.id);
    if (error) { toast(error.message, true); return; }
    drawHome();
  });
}

/* ---------- المحاضر ونماذج الكنترول ---------- */
const GS = { first_intermediate: 'أول', second_intermediate: 'ثاني', third_intermediate: 'ثالث' };
const GLF = Object.fromEntries(GRADES);
const fHij = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return d; } };
const sessLabel = s => s ? `${fHij(s.date)} · ${[...new Set(Object.values(s.subjects || {}).filter(Boolean))].join('، ')}` : '';
async function formsData() {
  const [{ data: x, error: e1 }, { data: list, error: e2 }] = await Promise.all([sb.rpc('exam_forms_students', { p_period: F.period.id }), sb.rpc('exam_forms_list', { p_period: F.period.id })]);
  if (e1 || e2) throw (e1 || e2);
  F.ctx = x || {}; F.forms = list || [];
}
async function drawForms(filter = null) {
  const box = $('xf-forms'); if (!box) return;
  box.innerHTML = '<div class="xf-loading">جارٍ تحميل النماذج...</div>';
  try { await formsData(); } catch (e) { box.innerHTML = `<div class="xf-empty sm">تعذر تحميل النماذج: ${esc(e.message)}</div>`; return; }
  const adm = F.ctx.role === 'admin';
  const kinds = adm ? Object.keys(FORM_KINDS) : ['grade_change', 'random_check'];
  const all = F.forms;
  const shown = all.filter(f => !filter || f.kind === filter);
  const cnt = k => all.filter(f => f.kind === k).length;
  const grp = (g, t) => { const ks = kinds.filter(k => FORM_KINDS[k].g === g); return ks.length ? `<div class="xf-fg"><span>${t}</span><div>${ks.map(k => `<button type="button" class="xf-fk ${g}" data-new="${k}"><b>${esc(FORM_KINDS[k].s || FORM_KINDS[k].t)}</b><small>${cnt(k) ? cnt(k) + ' مسجّل' : 'جديد'}</small></button>`).join('')}</div></div>` : ''; };
  box.innerHTML = `<div class="xf-list-h"><h4>${adm ? 'المحاضر والتعهدات ونماذج الكنترول' : 'نماذج الكنترول'}</h4>${shown.length ? '<button type="button" class="xf-btn" id="xf-fprint">🖨 طباعة المعروض</button>' : ''}</div>
    ${adm ? '<p class="xf-note" style="margin:0 0 10px">محاضر اللجان يعبئها مراقب اللجان من شاشته، وتظهر هنا مباشرة. للإدارة إنشاء أي نموذج وتعديله.</p>' : ''}
    <div class="xf-fgs">${grp('record', 'محاضر اللجان')}${grp('pledge', 'تعهدات الطلاب')}${grp('sheet', 'نماذج الكنترول')}</div>
    <div class="xf-filt"><button type="button" data-flt="" class="${!filter ? 'on' : ''}">الكل (${all.length})</button>${Object.keys(FORM_KINDS).filter(cnt).map(k => `<button type="button" data-flt="${k}" class="${filter === k ? 'on' : ''}">${esc(FORM_KINDS[k].s || FORM_KINDS[k].t)} (${cnt(k)})</button>`).join('')}</div>
    ${shown.length ? `<div class="xf-table xf-ft"><div class="xf-tr hd"><span>النموذج</span><span>الطالب / البيان</span><span>اللجنة</span><span>الجلسة</span><span>بواسطة</span><span></span></div>
      ${shown.map(f => `<div class="xf-tr"><b>${esc(FORM_KINDS[f.kind].s || FORM_KINDS[f.kind].t)}</b><span>${esc(f.student ? f.student.name : f.kind === 'random_check' ? `${f.data.subject || ''} · ${GLF[f.data.grade] || ''}` : f.kind === 'grade_change' ? `${(f.data.rows || []).filter(r => r.name).length} طالب` : '')}</span>
        <span>${f.student_id ? (f.special ? 'الخاصة' : esc(f.committee ?? '')) : '—'}</span><span>${esc(f.session ? fHij(f.session.date) : '—')}</span><span>${esc(f.by || '')}${f.via === 'supervisor' ? ' <em class="xf-via">المراقب</em>' : ''}</span>
        <span class="xf-acts"><button type="button" data-fpr="${f.id}" title="طباعة">🖨</button>${adm || FORM_KINDS[f.kind].who === 'control' ? `<button type="button" data-fed="${f.id}" title="تعديل">✎</button><button type="button" data-fdl="${f.id}" title="حذف" class="d">✕</button>` : ''}</span></div>`).join('')}</div>`
      : '<div class="xf-empty sm">لا توجد نماذج مسجّلة.</div>'}`;
  box.querySelectorAll('[data-new]').forEach(b => b.onclick = () => formEditor(b.dataset.new, null));
  box.querySelectorAll('[data-flt]').forEach(b => b.onclick = () => drawForms(b.dataset.flt || null));
  box.querySelectorAll('[data-fpr]').forEach(b => b.onclick = () => printForms([F.forms.find(f => f.id === b.dataset.fpr)]));
  box.querySelectorAll('[data-fed]').forEach(b => b.onclick = () => { const f = F.forms.find(x => x.id === b.dataset.fed); formEditor(f.kind, f); });
  box.querySelectorAll('[data-fdl]').forEach(b => b.onclick = async () => {
    if (!confirm('حذف هذا النموذج نهائيًا؟')) return;
    const { error } = await sb.rpc('exam_form_delete', { p_id: b.dataset.fdl }); if (error) { toast(error.message, true); return; } drawForms(filter);
  });
  const fp = $('xf-fprint'); if (fp) fp.onclick = () => printForms(shown.slice().reverse());
}

function formEditor(kind, f) {
  const K = FORM_KINDS[kind], r = root(), data = JSON.parse(JSON.stringify(f ? f.data : {}));
  const studs = F.ctx.students || [], sess = F.ctx.sessions || [];
  let stu = f && f.student_id ? studs.find(s => s.id === f.student_id) : null;
  const today = todayISO();
  let sessId = f ? f.session_id : ((sess.find(s => s.date === today) || sess.find(s => s.date > today) || sess[sess.length - 1] || {}).id || null);
  const chips = (key, list, multi) => `<div class="xf-chips" data-ch="${key}">${list.map(x => `<label><input type="${multi ? 'checkbox' : 'radio'}" name="ch-${key}" value="${esc(x)}" ${(multi ? (data[key] || []).includes(x) : data[key] === x) ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div>`;
  const inp = (id, label, v, t = 'text', ph = '') => `<label class="xf-f"><span>${label}</span><input id="${id}" type="${t}" value="${esc(v ?? '')}" placeholder="${esc(ph)}"></label>`;
  const subjects = [...new Set(sess.flatMap(s => Object.values(s.subjects || {})).filter(Boolean))];
  let fields = '';
  const isCom = K.who === 'committee';
  if (kind === 'absence') fields = `<div class="xf-f"><span>الإجراءات المتخذة</span>${chips('actions', ABSENCE_ACTIONS, true)}</div>${inp('fe-note', 'ملاحظة (اختياري)', data.note)}`;
  if (kind === 'cheating') fields = `<div class="xf-row">${inp('fe-time', 'وقت الضبط', data.time, 'time')}<span></span></div><div class="xf-f"><span>وسيلة الغش</span>${chips('method', CHEAT_METHODS, false)}</div>
    <label class="xf-f"><span>وصف الواقعة والمضبوطات</span><textarea id="fe-det" rows="3">${esc(data.details || '')}</textarea></label><div class="xf-f"><span>الإجراءات المتخذة</span>${chips('actions', CHEAT_ACTIONS, true)}</div>`;
  if (kind === 'scribe') fields = `<div class="xf-f"><span>سبب الكتابة عنه</span>${chips('reason', SCRIBE_REASONS, false)}</div><div class="xf-row">${inp('fe-det', 'توضيح (اختياري)', data.details)}${inp('fe-scr', 'اسم الكاتب', data.scribe, 'text', 'فارغ = ملاحظ اللجنة')}</div>`;
  if (kind === 'late_pledge') fields = `<div class="xf-row">${inp('fe-arr', 'وقت الحضور', data.arrived, 'time')}${inp('fe-min', 'مدة التأخر (دقيقة)', data.minutes, 'number')}</div>`;
  if (kind === 'tamper_pledge' || kind === 'conduct_pledge') fields = `<label class="xf-f"><span>ما حدث (اختياري)</span><textarea id="fe-det" rows="3">${esc(data.details || '')}</textarea></label>`;
  if (kind === 'grade_change') { data.rows = data.rows && data.rows.length ? data.rows : [{}];
    fields = `<div class="xf-row">${inp('fe-term', 'البيان (اختياري)', data.term, 'text', 'مثال: الفترة الثانية')}${inp('fe-teacher', 'اسم المعلم', data.teacher)}</div><div class="xf-f"><span>الطلاب</span><div id="fe-rows"></div><button type="button" class="xf-btn" id="fe-add" style="justify-self:start">+ إضافة طالب</button></div>`; }
  if (kind === 'random_check') fields = `<div class="xf-row"><label class="xf-f"><span>المادة</span><select id="fe-sj">${subjects.map(x => `<option ${data.subject === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
    <label class="xf-f"><span>الصف</span><select id="fe-gr">${GRADES.map(([k, t]) => `<option value="${k}" ${data.grade === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
    <div class="xf-row">${inp('fe-teacher', 'المعلم المصحح', data.teacher)}${inp('fe-rev', 'المراجع', data.reviewer)}</div>
    <div class="xf-f"><span>الطلاب <em id="fe-rc">0</em></span><div id="fe-rows"></div><div style="display:flex;gap:8px"><button type="button" class="xf-btn pri" id="fe-rand">اختيار ٥ طلاب عشوائيًا</button><button type="button" class="xf-btn" id="fe-add">+ إضافة طالب</button></div></div>`;
  r.innerHTML = `<div class="xf-bar"><button type="button" class="xf-link" id="xf-back">→ ${isAdm() ? 'المحاضر والتعهدات' : 'نماذج الكنترول'}</button></div>
    <form class="xf-form" id="fe-form" novalidate><h3>${esc(K.t)}</h3>
      ${isCom ? `<label class="xf-f"><span>الجلسة</span><select id="fe-sess">${sess.map(s => `<option value="${s.id}" ${s.id === sessId ? 'selected' : ''}>${esc(sessLabel(s))}</option>`).join('')}</select></label><div class="xf-f"><span>الطالب</span><div id="fe-stu"></div></div>` : ''}
      ${fields}<p class="xf-err" id="fe-err"></p>
      <div class="xf-foot"><button type="button" class="xf-btn" id="fe-cancel">إلغاء</button><button type="button" class="xf-btn" id="fe-only">حفظ</button><button type="submit" class="xf-btn pri">حفظ وطباعة</button></div></form>`;
  $('xf-back').onclick = $('fe-cancel').onclick = () => drawHome();
  const drawStu = () => { const b = $('fe-stu'); if (!b) return;
    if (stu) { b.innerHTML = `<div class="xf-stusel"><b>${esc(stu.name)}</b><span>جلوس ${esc(stu.seat)} · ${stu.special ? 'الخاصة' : 'لجنة ' + esc(stu.committee)} · ${esc(GLF[stu.grade] || '')}</span><button type="button" class="xf-link" id="fe-chg">تغيير</button></div>`; $('fe-chg').onclick = () => { stu = null; drawStu(); }; return; }
    b.innerHTML = `<input id="fe-q" placeholder="ابحث باسم الطالب أو رقم الجلوس أو رقم اللجنة"><div class="xf-people" id="fe-sl"></div>`;
    const q = $('fe-q'), l = $('fe-sl');
    const dr = () => { const v = q.value.trim(); l.innerHTML = studs.filter(s => !v || s.name.includes(v) || String(s.seat) === v || String(s.committee) === v).slice(0, 40).map(s => `<label data-p="${s.id}"><span><b style="display:block">${esc(s.name)}</b><small style="color:var(--slate)">جلوس ${esc(s.seat)} · ${s.special ? 'الخاصة' : 'لجنة ' + esc(s.committee)} · ${GS[s.grade] || ''}</small></span></label>`).join('') || '<div class="xf-empty sm">لا يوجد طالب مطابق</div>';
      l.querySelectorAll('[data-p]').forEach(x => x.onclick = () => { stu = studs.find(s => s.id === x.dataset.p); drawStu(); }); };
    q.oninput = dr; dr(); };
  drawStu();
  const rowsBox = $('fe-rows');
  const drawRows = () => { if (!rowsBox) return;
    if (kind === 'grade_change') rowsBox.innerHTML = data.rows.map((x, i) => `<div class="xf-gr" data-i="${i}"><input data-k="name" list="fe-names" placeholder="اسم الطالب" value="${esc(x.name || '')}">
      <select data-k="subject">${subjects.map(sj => `<option ${(x.subject || '') === sj ? 'selected' : ''}>${esc(sj)}</option>`).join('')}</select>
      <input data-k="prev_tools" placeholder="أدوات سابقة" value="${esc(x.prev_tools ?? '')}"><input data-k="prev_exam" placeholder="اختبار سابق" value="${esc(x.prev_exam ?? '')}">
      <input data-k="cur_tools" placeholder="أدوات حالية" value="${esc(x.cur_tools ?? '')}"><input data-k="cur_exam" placeholder="اختبار حالي" value="${esc(x.cur_exam ?? '')}">
      <input data-k="reason" placeholder="سبب التعديل" value="${esc(x.reason || '')}"><button type="button" class="xf-x" data-rm="${i}">✕</button></div>`).join('') + `<datalist id="fe-names">${studs.map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>`;
    else { rowsBox.innerHTML = (data.rows || []).map((x, i) => `<div class="xf-gr rc" data-i="${i}"><b>${esc(x.name)}</b><span>جلوس ${esc(x.seat)} · ${GS[x.grade] || ''}</span><input data-k="score" placeholder="الدرجة" value="${esc(x.score ?? '')}"><input data-k="note" placeholder="ملاحظات" value="${esc(x.note || '')}"><button type="button" class="xf-x" data-rm="${i}">✕</button></div>`).join('') || '<div class="xf-empty sm">اختر الطلاب عشوائيًا أو أضفهم.</div>'; $('fe-rc').textContent = (data.rows || []).length; }
    rowsBox.querySelectorAll('[data-k]').forEach(e => e.oninput = () => { data.rows[+e.closest('[data-i]').dataset.i][e.dataset.k] = e.value; if (kind === 'grade_change' && e.dataset.k === 'name') { const s = studs.find(z => z.name === e.value); if (s) data.rows[+e.closest('[data-i]').dataset.i].grade = s.grade; } });
    rowsBox.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { data.rows.splice(+b.dataset.rm, 1); drawRows(); });
  };
  drawRows();
  const add = $('fe-add');
  if (add) add.onclick = () => {
    if (kind === 'grade_change') { data.rows.push({ subject: subjects[0] }); drawRows(); return; }
    const g = $('fe-gr').value, have = new Set((data.rows || []).map(x => x.id));
    const name = prompt('اكتب اسم الطالب أو رقم جلوسه'); if (!name) return;
    const s = studs.find(z => z.grade === g && !have.has(z.id) && (String(z.seat) === name.trim() || z.name.includes(name.trim())));
    if (!s) { toast('لم يُعثر على الطالب في هذا الصف', true); return; }
    (data.rows = data.rows || []).push({ id: s.id, name: s.name, grade: s.grade, seat: s.seat }); drawRows();
  };
  const rnd = $('fe-rand');
  if (rnd) rnd.onclick = () => { const g = $('fe-gr').value, pool = studs.filter(z => z.grade === g).slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    data.rows = pool.slice(0, 5).sort((a, b) => a.seat - b.seat).map(z => ({ id: z.id, name: z.name, grade: z.grade, seat: z.seat })); drawRows(); };
  const gr = $('fe-gr'); if (gr) gr.onchange = () => { data.rows = []; drawRows(); };
  const save = async print => {
    const err = $('fe-err'); err.textContent = '';
    r.querySelectorAll('[data-ch]').forEach(g => { const k = g.dataset.ch, v = [...g.querySelectorAll('input:checked')].map(x => x.value); data[k] = k === 'actions' ? v : (v[0] || ''); });
    const map = { 'fe-note': 'note', 'fe-time': 'time', 'fe-det': 'details', 'fe-scr': 'scribe', 'fe-arr': 'arrived', 'fe-min': 'minutes', 'fe-term': 'term', 'fe-teacher': 'teacher', 'fe-rev': 'reviewer', 'fe-sj': 'subject', 'fe-gr': 'grade' };
    Object.entries(map).forEach(([id, k]) => { const e = $(id); if (e) data[k] = e.value.trim(); });
    if (isCom && !stu) { err.textContent = 'اختر الطالب'; return; }
    if (kind === 'cheating' && !data.method) { err.textContent = 'اختر وسيلة الغش'; return; }
    if (kind === 'scribe' && !data.reason) { err.textContent = 'اختر سبب الكتابة عن الطالب'; return; }
    if (kind === 'grade_change') { data.rows = data.rows.filter(x => x.name); if (!data.rows.length) { err.textContent = 'أضف طالبًا واحدًا على الأقل'; drawRows(); data.rows = [{}]; return; } }
    if (kind === 'random_check' && !(data.rows || []).length) { err.textContent = 'اختر الطلاب'; return; }
    const w = print ? window.open('', '_blank') : null;
    const sid = isCom ? $('fe-sess').value : null;
    const { data: res, error } = await sb.rpc('exam_form_save', { p_period: F.period.id, p_session: sid, p_kind: kind, p_committee: null, p_special: null, p_student: isCom ? stu.id : null, p_data: data, p_id: f ? f.id : null });
    if (error) { if (w) w.close(); err.textContent = error.message; return; }
    toast('حُفظ النموذج');
    if (w) printForms([res], { win: w });
    drawHome();
  };
  $('fe-only').onclick = () => save(false);
  $('fe-form').onsubmit = e => { e.preventDefault(); save(true); };
}

function drawNew() {
  const r = root(), picked = new Set();
  r.innerHTML = `
    <div class="xf-bar"><button type="button" class="xf-link" id="xf-back">→ المحاضر والتعهدات</button></div>
    <form class="xf-form" id="xf-form" novalidate>
      <h3>تعهد تصوير الأسئلة المركزية</h3>
      <p class="xf-note">يُنشأ تعهد مستقل لكل معلم مختار بالبيانات نفسها، ويصله للتوقيع الإلكتروني.</p>
      <div class="xf-f"><span>المادة الدراسية</span><div class="xf-chips" id="xf-sj">${SUBJECTS.map((s, i) => `<label><input type="radio" name="xf-sj" value="${esc(s)}" ${i === 0 ? 'checked' : ''}><span>${esc(s)}</span></label>`).join('')}</div></div>
      <div class="xf-f"><span>الصف الدراسي</span><div class="xf-chips" id="xf-gr">${GRADES.map(([k, t]) => `<label><input type="checkbox" value="${esc(t)}"><span>${esc(t)}</span></label>`).join('')}</div></div>
      <div class="xf-row">
        <label class="xf-f"><span>تاريخ التصوير</span><input type="date" id="xf-date" value="${todayISO()}"><small id="xf-dh">${esc(hijri(todayISO()))}</small></label>
        <label class="xf-f"><span>عدد النماذج المصوّرة</span><input type="number" min="1" id="xf-copies" placeholder="مثال: 250"></label>
      </div>
      <div class="xf-f"><span>المعلمون <em id="xf-cnt">0</em></span>
        <input id="xf-q" placeholder="ابحث باسم المعلم">
        <div class="xf-people" id="xf-people">${F.staff.map(p => `<label data-n="${esc(p.full_name)}"><input type="checkbox" value="${p.id}"><span>${esc(p.full_name)}</span></label>`).join('')}</div></div>
      <p class="xf-err" id="xf-err"></p>
      <div class="xf-foot"><button type="button" class="xf-btn" id="xf-cancel">إلغاء</button><button type="submit" class="xf-btn pri" id="xf-save">حفظ التعهدات وإرسالها للتوقيع</button></div>
    </form>`;
  $('xf-back').onclick = $('xf-cancel').onclick = () => drawHome();
  $('xf-date').oninput = e => { $('xf-dh').textContent = hijri(e.target.value); };
  r.querySelectorAll('#xf-people input').forEach(b => b.onchange = () => { b.checked ? picked.add(b.value) : picked.delete(b.value); b.closest('label').classList.toggle('on', b.checked); $('xf-cnt').textContent = picked.size; });
  $('xf-q').oninput = e => { const q = e.target.value.trim(); r.querySelectorAll('#xf-people label').forEach(l => l.classList.toggle('hidden', !!q && !l.dataset.n.includes(q))); };
  $('xf-form').onsubmit = async e => {
    e.preventDefault();
    const err = $('xf-err'); err.textContent = '';
    const subject = (r.querySelector('#xf-sj input:checked') || {}).value;
    const grades = [...r.querySelectorAll('#xf-gr input:checked')].map(x => x.value);
    const date = $('xf-date').value, copies = parseInt($('xf-copies').value, 10) || null;
    if (!grades.length) { err.textContent = 'اختر الصف الدراسي'; return; }
    if (!date) { err.textContent = 'حدد تاريخ التصوير'; return; }
    if (!picked.size) { err.textContent = 'اختر المعلمين'; return; }
    const btn = $('xf-save'); btn.disabled = true; btn.textContent = 'جارٍ الحفظ...';
    for (const id of picked) {
      const meta = { kind: 'pledge', form: 'print_pledge', school: schoolBrand.name || '', teacher_id: id, teacher_name: nameOf(id), subject, grades, date, copies,
        intro: PLEDGE_INTRO, items: PLEDGE_ITEMS, end: PLEDGE_END, signLabel: 'أتعهد بما ورد وأوقّع', period: F.period.name };
      const { error } = await sb.rpc('circular_save', { p_school: schoolId(), p_id: null, p_title: `تعهد تصوير الأسئلة المركزية — ${subject}`, p_body: '', p_mode: 'approve',
        p_att_path: null, p_att_name: null, p_att_type: null, p_due_at: null, p_recipients: [id], p_source: 'exam_form',
        p_source_key: keyPrefix() + crypto.randomUUID(), p_meta: meta, p_audience: nameOf(id) });
      if (error) { err.textContent = `تعذر حفظ تعهد ${nameOf(id)}: ${error.message}`; btn.disabled = false; btn.textContent = 'حفظ التعهدات وإرسالها للتوقيع'; return; }
    }
    toast(`حُفظ ${picked.size === 1 ? 'التعهد' : picked.size + ' تعهدات'} وأُرسل للتوقيع`);
    drawHome();
  };
}

// التعهد المطبوع: صفحة لكل معلم بالترويسة الرسمية
export function pledgeBody(m, sig) {
  const ck = s => `<span class="ck">${(m.subject === s) ? '✓' : ''}</span>${esc(s)}`;
  return `<h1 class="pt">نموذج تصوير الأسئلة المركزية والتعهد بالمحافظة على سريتها</h1>
    <table class="pf">
      <tr><th>اسم المدرسة</th><td>${esc(m.school || '')}</td></tr>
      <tr><th>اسم المعلم</th><td>${esc(m.teacher_name || '')}</td></tr>
      <tr><th>المادة الدراسية</th><td class="sjs">${SUBJECTS.map(ck).join('')}${m.subject && !SUBJECTS.includes(m.subject) ? `<span class="ck">✓</span>${esc(m.subject)}` : ''}</td></tr>
      <tr><th>الصف الدراسي</th><td>${esc((m.grades || []).join('، '))}</td></tr>
      <tr><th>تاريخ التصوير</th><td>${esc(hijri(m.date))}</td></tr>
      <tr><th>عدد النماذج المصوّرة</th><td>${esc(m.copies || '')}</td></tr>
    </table>
    <h2 class="ph">التعهد بالمحافظة على سرية الأسئلة</h2>
    <p>${esc(m.intro || PLEDGE_INTRO)}</p>
    <ol>${(m.items || PLEDGE_ITEMS).map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    <p>${esc(m.end || PLEDGE_END)}</p>
    <div class="psig"><div><span>اسم المعلم:</span><b>${esc(m.teacher_name || '')}</b></div>
      <div><span>التوقيع:</span>${sig && sig.signature ? `<img src="${sig.signature}" alt="توقيع">` : '<i></i>'}</div>
      <div><span>التاريخ:</span>${sig && sig.signed_at ? `<b>${esc(hijriAt(sig.signed_at))}</b>` : '<i></i>'}</div></div>`;
}

function printPledges(list) {
  if (!list.length) return;
  const w = window.open('', '_blank'); if (!w) { alert('اسمح بالنوافذ المنبثقة للطباعة'); return; }
  const pages = list.map(c => {
    const m = c.meta || {}, rc = (c.circular_recipients || [])[0] || null;
    return `<div class="pg">${officialFrame(pledgeBody(m, rc), [F.period.academic_year ? 'العام الدراسي ' + F.period.academic_year : '', F.period.semester || '', F.period.name])}</div>`;
  }).join('');
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>تعهدات تصوير الأسئلة المركزية</title><style>
    @page{ size:A4; margin:12mm 14mm; } *{ box-sizing:border-box; }
    body{ margin:0; font-family:Calibri, Tahoma, Arial, sans-serif; color:#13233F; font-size:13px; line-height:1.85; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .bar{ position:sticky; top:0; background:#13233F; padding:8px 14px; text-align:left; z-index:3; } .bar button{ font:inherit; font-weight:700; border:0; border-radius:8px; padding:6px 16px; background:#1D9E75; color:#fff; cursor:pointer; }
    .pg{ max-width:182mm; margin:0 auto; padding:10px 0 20px; } .pg + .pg{ break-before:page; page-break-before:always; }
    ${OFFICIAL_CSS}
    h1.pt{ font-size:17px; text-align:center; margin:6px 0 14px; background:#EEF3F8; border:1.5px solid #C9D5E8; border-radius:8px; padding:8px; }
    table.pf{ width:100%; border-collapse:collapse; margin-bottom:14px; } table.pf th, table.pf td{ border:1px solid #9AA6BA; padding:7px 10px; text-align:right; } table.pf th{ width:30%; background:#F2F5FA; font-weight:700; }
    .sjs{ display:flex; flex-wrap:wrap; gap:6px 18px; } .ck{ display:inline-grid; place-items:center; width:16px; height:16px; border:1.5px solid #13233F; border-radius:3px; margin-inline-end:6px; font-size:12px; font-weight:800; vertical-align:-3px; }
    h2.ph{ font-size:15px; text-align:center; margin:10px 0 6px; text-decoration:underline; text-underline-offset:5px; }
    ol{ margin:4px 0 8px; padding-right:22px; } ol li{ margin:3px 0; }
    .psig{ margin-top:26px; display:grid; gap:14px; max-width:110mm; } .psig div{ display:flex; align-items:center; gap:10px; min-height:34px; } .psig span{ width:80px; font-weight:700; }
    .psig i{ flex:1; border-bottom:1.5px dotted #6B7891; height:20px; } .psig img{ max-height:52px; max-width:180px; }
    @media print{ .bar{ display:none; } .pg{ max-width:none; padding:0; } }
  </style></head><body><div class="bar"><button onclick="window.print()">طباعة</button></div>${pages}</body></html>`);
  w.document.close();
}

function injectCss() {
  if ($('xf-css')) return;
  const s = document.createElement('style'); s.id = 'xf-css';
  s.textContent = `
#xf-root{ --xf-ink:#13233F; --xf-acc:#2C4A7C; --xf-b:#E3E9F3; }
.xf-loading,.xf-empty{ padding:40px 20px; text-align:center; color:var(--slate); display:grid; gap:6px; justify-items:center; } .xf-empty b{ color:var(--xf-ink); font-size:16px; } .xf-empty.sm{ padding:22px; border:1.5px dashed var(--xf-b); border-radius:14px; }
.xf-top{ display:flex; justify-content:space-between; align-items:flex-end; gap:12px; flex-wrap:wrap; margin-bottom:14px; } .xf-top h3{ margin:0; color:var(--xf-ink); } .xf-top p{ margin:4px 0 0; color:var(--slate); font-size:13px; }
.xf-top select{ width:auto; margin:0; } .xf-pn{ font-weight:800; color:var(--xf-acc); background:#F1F5FB; padding:6px 12px; border-radius:10px; font-size:13px; }
.xf-kinds{ display:grid; gap:10px; margin-bottom:18px; }
.xf-kind{ display:flex; align-items:center; gap:14px; background:linear-gradient(135deg,#F6F9FE,#fff); border:1.5px solid #CFDDF1; border-radius:16px; padding:14px 16px; }
.xf-kind-ic{ width:48px; height:48px; border-radius:14px; display:grid; place-items:center; font-size:22px; background:#13233F; flex:none; }
.xf-kind-b{ flex:1; display:grid; gap:3px; } .xf-kind-b b{ color:var(--xf-ink); font-size:15.5px; } .xf-kind-b small{ color:var(--slate); font-size:12.5px; }
.xf-stats{ display:flex; gap:8px; margin-top:4px; } .xf-stats span{ font-size:11.5px; font-weight:800; background:#EEF2F8; color:var(--xf-acc); padding:2px 10px; border-radius:20px; } .xf-stats span.g{ background:#E1F5EE; color:#0F6E56; }
.xf-soon{ border:1.5px dashed var(--xf-b); border-radius:14px; padding:10px 14px; color:var(--slate); font-size:12.5px; } .xf-soon b{ color:var(--xf-ink); } .xf-soon div{ display:flex; flex-wrap:wrap; gap:6px; margin-top:6px; } .xf-soon div span{ background:#F4F6F9; border-radius:20px; padding:3px 10px; font-size:12px; color:#7A869A; }
.xf-btn{ width:auto; height:auto; margin:0; border:1.5px solid #CFDDF1; background:#F3F7FD; color:var(--xf-acc); font-family:inherit; font-weight:800; font-size:13px; padding:9px 16px; border-radius:11px; cursor:pointer; white-space:nowrap; }
.xf-btn.pri{ border:0; color:#fff; background:linear-gradient(135deg,#13233F,#2C4A7C); box-shadow:0 10px 20px -14px #13233F; } .xf-btn:disabled{ opacity:.6; cursor:wait; }
.xf-list-h{ display:flex; justify-content:space-between; align-items:center; margin:6px 0 8px; } .xf-list-h h4{ margin:0; color:var(--xf-ink); }
.xf-table{ display:grid; gap:4px; } .xf-tr{ display:grid; grid-template-columns:minmax(0,1.6fr) 1fr 1.2fr .9fr .6fr 1fr 70px; gap:8px; align-items:center; background:#fff; border:1px solid #EEF2F8; border-radius:10px; padding:8px 12px; font-size:13px; }
.xf-tr.hd{ background:#13233F; color:#fff; font-weight:700; font-size:12.5px; border:0; } .xf-tr b{ color:var(--xf-ink); }
.xf-sig{ height:30px; max-width:110px; object-fit:contain; } .xf-wait{ font-style:normal; font-size:11.5px; font-weight:800; background:#FAEEDA; color:#633806; padding:2px 9px; border-radius:20px; justify-self:start; }
.xf-acts{ display:flex; gap:4px; justify-content:flex-end; } .xf-acts button{ width:30px; height:30px; margin:0; padding:0; border:0; border-radius:8px; background:#F1F5FB; cursor:pointer; } .xf-acts button.d{ background:#FCEBEB; color:#A32D2D; }
.xf-bar{ margin-bottom:12px; } .xf-link{ width:auto; height:auto; margin:0; border:0; background:#F1F5FB; color:var(--xf-acc); font-family:inherit; font-weight:800; font-size:13px; padding:8px 12px; border-radius:10px; cursor:pointer; }
.xf-form{ background:#fff; border:1.5px solid var(--xf-b); border-radius:18px; padding:20px 22px; max-width:820px; margin:0 auto; display:grid; gap:14px; } .xf-form h3{ margin:0; color:var(--xf-ink); } .xf-note{ margin:-8px 0 0; color:var(--slate); font-size:13px; }
.xf-f{ display:grid; gap:6px; } .xf-f > span{ font-size:13px; font-weight:800; color:var(--slate); } .xf-f em{ font-style:normal; background:#13233F; color:#fff; border-radius:20px; padding:0 8px; font-size:11.5px; } .xf-f input{ margin:0; } .xf-f small{ color:#0F6E56; font-size:12px; }
.xf-row{ display:grid; grid-template-columns:1fr 1fr; gap:12px; }
.xf-chips{ display:flex; flex-wrap:wrap; gap:8px; } .xf-chips label{ cursor:pointer; } .xf-chips input{ display:none; }
.xf-chips span{ display:inline-block; border:1.5px solid #CFDDF1; border-radius:12px; padding:8px 14px; font-weight:700; font-size:13.5px; color:var(--xf-acc); background:#fff; } .xf-chips input:checked + span{ background:#13233F; border-color:#13233F; color:#fff; }
.xf-people{ display:grid; grid-template-columns:repeat(auto-fill,minmax(210px,1fr)); gap:6px; max-height:260px; overflow:auto; padding:2px; }
.xf-people label{ display:flex; align-items:center; gap:8px; border:1px solid #EEF2F8; border-radius:10px; padding:7px 10px; cursor:pointer; font-size:13px; background:#FBFCFE; } .xf-people label.on{ border-color:#9DB4DA; background:#EEF4FF; } .xf-people label.hidden{ display:none; } .xf-people input{ width:16px; height:16px; margin:0; }
.xf-err{ color:#A32D2D; font-size:13px; min-height:16px; margin:0; text-align:center; } .xf-foot{ display:flex; justify-content:flex-end; gap:10px; }
.xf-toast{ position:fixed; bottom:22px; left:50%; transform:translate(-50%,20px); background:#13233F; color:#fff; padding:10px 18px; border-radius:12px; font-weight:700; opacity:0; transition:.25s; z-index:9999; pointer-events:none; } .xf-toast.show{ opacity:1; transform:translate(-50%,0); } .xf-toast.bad{ background:#A32D2D; }
.xf-fgs{ display:grid; gap:10px; margin-bottom:12px; } .xf-fg > span{ display:block; font-size:12.5px; font-weight:800; color:var(--slate); margin-bottom:6px; } .xf-fg > div{ display:grid; grid-template-columns:repeat(auto-fill,minmax(170px,1fr)); gap:8px; }
.xf-fk{ width:auto; height:auto; margin:0; text-align:right; display:grid; gap:2px; border:1.5px solid #E3E9F3; border-inline-start:4px solid #2C4A7C; background:#fff; border-radius:12px; padding:10px 12px; cursor:pointer; font-family:inherit; }
.xf-fk b{ color:var(--xf-ink); font-size:13.5px; } .xf-fk small{ color:var(--slate); font-size:11.5px; } .xf-fk.record{ border-inline-start-color:#C0453D; } .xf-fk.pledge{ border-inline-start-color:#E07A34; } .xf-fk.sheet{ border-inline-start-color:#1D9E75; }
.xf-fk:hover{ background:#F6F9FE; }
.xf-filt{ display:flex; flex-wrap:wrap; gap:6px; margin:6px 0 10px; } .xf-filt button{ width:auto; height:auto; margin:0; border:1px solid #E3E9F3; background:#fff; border-radius:20px; padding:4px 12px; font-family:inherit; font-size:12px; font-weight:700; color:var(--slate); cursor:pointer; } .xf-filt button.on{ background:#13233F; color:#fff; border-color:#13233F; }
.xf-ft .xf-tr{ grid-template-columns:minmax(0,1.2fr) minmax(0,1.6fr) .6fr 1fr 1.1fr 100px; }
.xf-via{ font-style:normal; font-size:10.5px; font-weight:800; background:#E6F1FB; color:#185FA5; padding:1px 7px; border-radius:20px; }
.xf-form select, .xf-form textarea{ margin:0; width:100%; font-family:inherit; } .xf-form textarea{ border:1px solid #D9E1EE; border-radius:10px; padding:8px 10px; }
.xf-stusel{ display:flex; align-items:center; gap:10px; background:#EEF4FF; border-radius:12px; padding:10px 14px; } .xf-stusel b{ color:var(--xf-ink); } .xf-stusel span{ flex:1; color:var(--slate); font-size:12.5px; }
.xf-people label span{ display:block; }
.xf-gr{ display:grid; grid-template-columns:2fr 1.2fr repeat(4,.8fr) 1.6fr 32px; gap:6px; align-items:center; margin-bottom:6px; } .xf-gr input, .xf-gr select{ margin:0; height:36px; padding:4px 8px; font-size:12.5px; }
.xf-gr.rc{ grid-template-columns:2fr 1fr .7fr 1.6fr 32px; background:#FBFCFE; border:1px solid #EEF2F8; border-radius:10px; padding:6px 10px; } .xf-gr.rc span{ color:var(--slate); font-size:12px; }
.xf-x{ width:32px; height:32px; margin:0; padding:0; border:0; border-radius:8px; background:#FCEBEB; color:#A32D2D; cursor:pointer; }
@media (max-width:700px){ .xf-gr{ grid-template-columns:1fr 1fr; } }
@media (max-width:700px){ .xf-tr{ grid-template-columns:1fr 1fr; } .xf-tr.hd{ display:none; } .xf-kind{ flex-wrap:wrap; } .xf-row{ grid-template-columns:1fr; } }
`;
  document.head.appendChild(s);
}
