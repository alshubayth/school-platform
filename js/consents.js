/* الموافقات الإلكترونية لأولياء الأمور
 * الإدارة (ومن تمنحه الصلاحية من المعلمين) تنشئ طلب موافقة لرحلة أو تدريب أو ظهور إعلامي،
 * فيصل كل ولي أمر رابط خاص برسالة نصية، يوافق أو يرفض ويوقّع، وتتابع المدرسة الردود وتطبع الكشف. */
import { sb, currentSchoolId, currentUserId, currentProfile, isAdminOrDeputy, readScopedBySchool, writeWithSchool, gradeLabels, printOrgName, printLogo, schoolBrand } from './core.js';

const $ = id => document.getElementById(id);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GRADES = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
const KINDS = [
  ['trip', 'رحلة مدرسية', '<path d="M4 17h16M6 17V9l6-4 6 4v8M10 17v-4h4v4"/>'],
  ['training', 'تدريب خارجي', '<circle cx="12" cy="8" r="3.2"/><path d="M5.5 20c.8-3.6 3.4-5.6 6.5-5.6s5.7 2 6.5 5.6"/>'],
  ['evening', 'تدريب مسائي', '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'],
  ['media', 'ظهور إعلامي', '<rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 11l5-3v8l-5-3"/>'],
  ['competition', 'مسابقة', '<path d="M8 4h8v5a4 4 0 0 1-8 0zM6 5H3v2a3 3 0 0 0 3 3M18 5h3v2a3 3 0 0 1-3 3M10 17h4M12 13v4M8 20h8"/>'],
  ['other', 'أخرى', '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>'],
];
const KIND = Object.fromEntries(KINDS.map(k => [k[0], k]));
const kIcon = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${(KIND[k] || KIND.other)[2]}</svg>`;
const ST = { approved: ['وافق', 'ok'], rejected: ['لم يوافق', 'no'], pending: ['لم يرد', 'wait'] };
const dateTxt = d => { if (!d) return ''; try { return new Date(d + 'T12:00:00').toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return d; } };
const stamp = t => { if (!t) return ''; try { return new Date(t).toLocaleString('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } };
const clsName = (g, s) => `${gradeLabels[g] || ''}${s ? ' / ' + s : ''}`;
const linkOf = token => `https://www.mudaar.online/consent.html?k=${token}`;
const wait = ms => new Promise(r => setTimeout(r, ms));
function toast(msg, bad = false) {
  let t = $('cn-toast'); if (!t) { t = document.createElement('div'); t.id = 'cn-toast'; document.body.appendChild(t); }
  t.className = 'cn-toast show' + (bad ? ' bad' : ''); t.textContent = msg;
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3200);
}
const scoped = (table, cols, fn) => readScopedBySchool(sc => { let q = sb.from(table).select(cols); if (fn) q = fn(q); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; });

const S = { view: 'list', list: [], cur: null, recs: [], filter: 'all', students: null, pick: new Set(), grade: GRADES[0], q: '' };

export async function loadConsentsModule() {
  S.view = 'list';
  await drawList();
}

/* ================= قائمة الطلبات ================= */
async function drawList() {
  const root = $('cn-root');
  root.innerHTML = '<div class="tx-loading"><span></span><span></span><span></span></div>';
  const [{ data: reqs }, { data: recs }] = await Promise.all([
    scoped('consent_requests', '*', q => q.order('created_at', { ascending: false }).limit(100)),
    scoped('consent_recipients', 'request_id, status, sms_status'),
  ]);
  const by = new Map();
  (recs || []).forEach(r => { if (!by.has(r.request_id)) by.set(r.request_id, { approved: 0, rejected: 0, pending: 0, total: 0 }); const o = by.get(r.request_id); o[r.status]++; o.total++; });
  S.list = (reqs || []).map(r => ({ ...r, c: by.get(r.id) || { approved: 0, rejected: 0, pending: 0, total: 0 } }));
  const tot = S.list.reduce((a, r) => ({ a: a.a + r.c.approved, p: a.p + r.c.pending }), { a: 0, p: 0 });
  root.innerHTML = `
    <section class="cn-hero">
      <div class="cn-hero-t"><span class="cn-eyebrow">بدل الورقة التي تُنسى في الحقيبة</span><h2>الموافقات الإلكترونية</h2>
        <p>رابط خاص يصل لكل ولي أمر برسالة نصية، فيوافق أو يعتذر ويوقّع من جواله، وتصلكم الردود فورًا.</p>
        <div class="cn-hero-act"><button type="button" class="cn-btn gold" id="cn-new">＋ طلب موافقة جديد</button>${isAdminOrDeputy() ? '<button type="button" class="cn-btn ghost" id="cn-perm">صلاحيات المعلمين</button>' : ''}</div></div>
      <div class="cn-hero-stats"><div><b>${S.list.length}</b><span>طلب</span></div><div><b>${tot.a}</b><span>موافقة</span></div><div><b>${tot.p}</b><span>بانتظار الرد</span></div></div>
    </section>
    ${S.list.length ? `<div class="cn-grid">${S.list.map(cardHtml).join('')}</div>` : `<div class="cn-empty">${kIcon('trip', 'cn-empty-ic')}<b>لا توجد طلبات موافقة بعد</b><span>أنشئ أول طلب لرحلة أو تدريب أو ظهور إعلامي.</span></div>`}`;
  $('cn-new').onclick = () => openForm();
  if ($('cn-perm')) $('cn-perm').onclick = openPerms;
  root.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openDetail(b.dataset.open));
}

function cardHtml(r) {
  const c = r.c, pct = x => (c.total ? Math.round(100 * x / c.total) : 0);
  const closed = r.closed_at || (r.deadline && new Date(r.deadline) < new Date());
  return `<button type="button" class="cn-card k-${esc(r.kind)}" data-open="${r.id}">
    <span class="cn-card-ic">${kIcon(r.kind)}</span>
    <span class="cn-card-k">${esc((KIND[r.kind] || KIND.other)[1])}${closed ? ' · <i>مغلق</i>' : ''}</span>
    <b>${esc(r.title)}</b>
    <small>${esc([dateTxt(r.event_date), r.location].filter(Boolean).join(' · ') || 'بلا تاريخ')}</small>
    <span class="cn-bar"><i class="ok" style="width:${pct(c.approved)}%"></i><i class="no" style="width:${pct(c.rejected)}%"></i></span>
    <span class="cn-card-c"><em class="ok">${c.approved} وافق</em><em class="no">${c.rejected} لم يوافق</em><em class="wait">${c.pending} لم يرد</em></span>
  </button>`;
}

/* ================= إنشاء طلب / تعديله ================= */
async function openForm(edit = null) {
  const root = $('cn-root');
  S.view = 'form';
  const r = edit || { kind: 'trip', require_signature: true };
  S.pick = new Set(edit ? S.recs.map(x => x.student_id) : []);
  const locked = new Set(edit ? S.recs.map(x => x.student_id) : []);
  root.innerHTML = `
    <div class="cn-top"><button type="button" class="cn-back" id="cn-back">→ الطلبات</button><h3>${edit ? 'تعديل الطلب' : 'طلب موافقة جديد'}</h3></div>
    <div class="cn-form">
      <section class="cn-sec"><h4><span>1</span>نوع الطلب</h4>
        <div class="cn-kinds">${KINDS.map(([k, t]) => `<button type="button" class="cn-kind${r.kind === k ? ' on' : ''}" data-k="${k}">${kIcon(k)}<span>${t}</span></button>`).join('')}</div></section>
      <section class="cn-sec"><h4><span>2</span>التفاصيل التي يراها ولي الأمر</h4>
        <div class="cn-fields">
          <label class="w">العنوان<input id="f-title" value="${esc(r.title || '')}" placeholder="مثال: رحلة إلى مركز إثراء"></label>
          <label>التاريخ<input type="date" id="f-date" value="${esc(r.event_date || '')}"></label>
          <label>إلى تاريخ (اختياري)<input type="date" id="f-end" value="${esc(r.event_end || '')}"></label>
          <label>وقت الانطلاق<input id="f-time" value="${esc(r.event_time || '')}" placeholder="7:00 صباحًا"></label>
          <label>وقت العودة<input id="f-ret" value="${esc(r.return_time || '')}" placeholder="1:00 ظهرًا"></label>
          <label>المكان<input id="f-loc" value="${esc(r.location || '')}"></label>
          <label>المشرف<input id="f-sup" value="${esc(r.supervisor || '')}" placeholder="اسم المعلم المرافق"></label>
          <label class="w">تفاصيل إضافية<textarea id="f-det" rows="3" placeholder="البرنامج، والمطلوب من الطالب، والتكلفة إن وجدت...">${esc(r.details || '')}</textarea></label>
          <label>آخر موعد للرد<input type="datetime-local" id="f-dl" value="${r.deadline ? esc(new Date(new Date(r.deadline).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)) : ''}"></label>
          <label class="chk"><input type="checkbox" id="f-sig" ${r.require_signature !== false ? 'checked' : ''}> التوقيع مطلوب عند الموافقة</label>
        </div></section>
      <section class="cn-sec"><h4><span>3</span>الطلاب <em id="f-cnt"></em></h4><div id="cn-pick"></div></section>
      <div class="cn-save"><span id="f-err"></span><button type="button" class="cn-btn" id="f-save">${edit ? 'حفظ التعديل' : 'إنشاء الطلب'}</button></div>
    </div>`;
  let kind = r.kind;
  root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { kind = b.dataset.k; root.querySelectorAll('[data-k]').forEach(x => x.classList.toggle('on', x === b)); });
  $('cn-back').onclick = () => (edit ? openDetail(edit.id) : drawList());
  await drawPicker(locked);
  $('f-save').onclick = async () => {
    const err = $('f-err'), title = $('f-title').value.trim();
    if (!title) { err.textContent = 'اكتب عنوان الطلب'; $('f-title').focus(); return; }
    if (!S.pick.size) { err.textContent = 'اختر الطلاب'; return; }
    const dl = $('f-dl').value;
    const row = { kind, title, details: $('f-det').value.trim() || null, event_date: $('f-date').value || null, event_end: $('f-end').value || null,
      event_time: $('f-time').value.trim() || null, return_time: $('f-ret').value.trim() || null, location: $('f-loc').value.trim() || null,
      supervisor: $('f-sup').value.trim() || null, deadline: dl ? new Date(dl).toISOString() : null, require_signature: $('f-sig').checked };
    const btn = $('f-save'); btn.disabled = true; btn.textContent = 'جارٍ الحفظ...'; err.textContent = '';
    let id = edit && edit.id;
    if (id) {
      const { error } = await sb.from('consent_requests').update(row).eq('id', id);
      if (error) { err.textContent = 'تعذّر الحفظ: ' + error.message; btn.disabled = false; btn.textContent = 'حفظ التعديل'; return; }
    } else {
      const { data, error } = await writeWithSchool(extra => sb.from('consent_requests').insert({ ...row, created_by: currentUserId, created_by_name: currentProfile.full_name || null, ...extra }).select('id').single());
      if (error) { err.textContent = 'تعذّر الحفظ: ' + error.message; btn.disabled = false; btn.textContent = 'إنشاء الطلب'; return; }
      id = data.id;
    }
    const add = [...S.pick].filter(x => !locked.has(x));
    const removed = [...locked].filter(x => !S.pick.has(x));
    if (add.length) {
      const byId = new Map(S.students.map(s => [s.id, s]));
      const { error } = await writeWithSchool(extra => sb.from('consent_recipients').insert(add.map(sid => ({ request_id: id, student_id: sid, mobile: (byId.get(sid) || {}).mobile || null, ...extra }))));
      if (error) { err.textContent = 'تعذّر حفظ الطلاب: ' + error.message; btn.disabled = false; return; }
    }
    if (removed.length) await sb.from('consent_recipients').delete().eq('request_id', id).eq('status', 'pending').in('student_id', removed);
    toast(edit ? 'تم حفظ التعديل' : 'تم إنشاء الطلب، أرسل الرسائل لأولياء الأمور');
    openDetail(id);
  };
}

async function drawPicker(locked) {
  const box = $('cn-pick');
  if (!S.students) {
    box.innerHTML = '<div class="tx-loading"><span></span><span></span><span></span></div>';
    const { data, error } = await sb.rpc('consent_students', { p_school: currentSchoolId || null });
    if (error) { box.innerHTML = `<p class="cn-err">تعذّر تحميل الطلاب: ${esc(error.message)}</p>`; return; }
    S.students = data || [];
  }
  const { data: acts } = await scoped('student_activities', 'id, title, start_date, student_activity_members(student_id)', q => q.gte('end_date', new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)).order('start_date', { ascending: false }).limit(20));
  const paint = () => {
    const q = S.q.trim();
    const inGrade = S.students.filter(s => s.grade_level === S.grade);
    const secs = [...new Set(inGrade.map(s => s.class_section))].sort((a, b) => a - b);
    const hits = q ? S.students.filter(s => s.full_name.includes(q)).slice(0, 40) : null;
    const row = s => `<label class="cn-st${S.pick.has(s.id) ? ' on' : ''}${locked.has(s.id) ? ' lock' : ''}"><input type="checkbox" data-sid="${s.id}" ${S.pick.has(s.id) ? 'checked' : ''}><span>${esc(s.full_name)}</span>${s.mobile ? '' : '<i title="لا يوجد جوال لولي الأمر">بلا جوال</i>'}</label>`;
    box.innerHTML = `
      <div class="cn-pick-tools">
        <input type="search" id="cn-q" placeholder="ابحث باسم الطالب" value="${esc(S.q)}">
        ${(acts || []).length ? `<select id="cn-act"><option value="">استيراد طلاب نشاط...</option>${acts.map(a => `<option value="${a.id}">${esc(a.title)} (${(a.student_activity_members || []).length})</option>`).join('')}</select>` : ''}
        ${S.pick.size ? '<button type="button" class="cn-link" id="cn-clear">إلغاء التحديد</button>' : ''}
      </div>
      ${hits ? `<div class="cn-sts">${hits.map(row).join('') || '<p class="cn-muted">لا نتائج</p>'}</div>` : `
      <div class="cn-gtabs">${GRADES.map(g => { const n = S.students.filter(s => s.grade_level === g && S.pick.has(s.id)).length; return `<button type="button" data-g="${g}" class="${S.grade === g ? 'on' : ''}">${gradeLabels[g]}${n ? ` <em>${n}</em>` : ''}</button>`; }).join('')}</div>
      <div class="cn-secs">${secs.map(sec => { const ss = inGrade.filter(s => s.class_section === sec), n = ss.filter(s => S.pick.has(s.id)).length;
        return `<details class="cn-secd"${n ? ' open' : ''}><summary><b>فصل ${sec}</b><span>${n ? `${n} من ${ss.length}` : ss.length + ' طالبًا'}</span><button type="button" class="cn-link" data-all="${sec}">${n === ss.length ? 'إلغاء الكل' : 'تحديد الكل'}</button></summary><div class="cn-sts">${ss.map(row).join('')}</div></details>`; }).join('')}</div>`}`;
    $('f-cnt').textContent = S.pick.size ? `${S.pick.size} طالبًا` : '';
    const qi = $('cn-q');
    qi.oninput = () => { S.q = qi.value; const pos = qi.selectionStart; paint(); const n = $('cn-q'); n.focus(); n.setSelectionRange(pos, pos); };
    box.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { S.grade = b.dataset.g; paint(); });
    box.querySelectorAll('[data-sid]').forEach(cb => cb.onchange = () => { if (locked.has(cb.dataset.sid) && !cb.checked && !confirm('إزالة الطالب من الطلب؟ (يُحذف فقط إن لم يرد ولي أمره)')) { cb.checked = true; return; } if (cb.checked) S.pick.add(cb.dataset.sid); else S.pick.delete(cb.dataset.sid); paint(); });
    box.querySelectorAll('[data-all]').forEach(b => b.onclick = e => { e.preventDefault(); const ss = inGrade.filter(s => s.class_section === +b.dataset.all); const all = ss.every(s => S.pick.has(s.id)); ss.forEach(s => (all ? S.pick.delete(s.id) : S.pick.add(s.id))); paint(); });
    const act = $('cn-act'); if (act) act.onchange = () => { const a = acts.find(x => x.id === act.value); if (a) { (a.student_activity_members || []).forEach(m => S.pick.add(m.student_id)); toast(`أُضيف طلاب «${a.title}»`); } paint(); };
    const clr = $('cn-clear'); if (clr) clr.onclick = () => { [...S.pick].forEach(id => { if (!locked.has(id)) S.pick.delete(id); }); paint(); };
  };
  paint();
}

/* ================= تفاصيل الطلب والمتابعة ================= */
async function openDetail(id) {
  S.view = 'detail';
  const root = $('cn-root');
  root.innerHTML = '<div class="tx-loading"><span></span><span></span><span></span></div>';
  const [{ data: req }, { data: recs }] = await Promise.all([
    sb.from('consent_requests').select('*').eq('id', id).single(),
    scoped('consent_recipients', 'id, student_id, token, mobile, status, guardian_name, signature, note, responded_at, viewed_at, sms_status, sms_error, sms_count, students(full_name, grade_level, class_section, mobile)', q => q.eq('request_id', id)),
  ]);
  if (!req) { toast('تعذّر فتح الطلب', true); drawList(); return; }
  S.cur = req;
  S.recs = (recs || []).sort((a, b) => GRADES.indexOf(a.students.grade_level) - GRADES.indexOf(b.students.grade_level) || a.students.class_section - b.students.class_section || a.students.full_name.localeCompare(b.students.full_name, 'ar'));
  drawDetail();
  if (S.recs.some(r => r.sms_status === 'sending')) syncSms();
}

function drawDetail() {
  const r = S.cur, R = S.recs, root = $('cn-root');
  const n = s => R.filter(x => x.status === s).length;
  const unsent = R.filter(x => x.status === 'pending' && (!x.sms_status || x.sms_status === 'failed') && (x.mobile || x.students.mobile)).length;
  const remind = R.filter(x => x.status === 'pending' && x.sms_status === 'sent').length;
  const closed = r.closed_at || (r.deadline && new Date(r.deadline) < new Date());
  const tot = R.length || 1, a = n('approved'), j = n('rejected'), p = n('pending');
  const C = 2 * Math.PI * 42, seg = (v, off) => `stroke-dasharray="${(C * v / tot).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-C * off / tot).toFixed(2)}"`;
  const F = { all: () => true, approved: x => x.status === 'approved', rejected: x => x.status === 'rejected', pending: x => x.status === 'pending', unsent: x => x.status === 'pending' && x.sms_status !== 'sent' };
  const list = R.filter(F[S.filter] || F.all);
  root.innerHTML = `
    <div class="cn-top"><button type="button" class="cn-back" id="cn-back">→ الطلبات</button></div>
    <section class="cn-dhero k-${esc(r.kind)}">
      <div class="cn-dhero-t"><span class="cn-eyebrow">${kIcon(r.kind)}${esc((KIND[r.kind] || KIND.other)[1])}${closed ? ' · مغلق' : ''}</span><h2>${esc(r.title)}</h2>
        <p>${esc([dateTxt(r.event_date) + (r.event_end && r.event_end !== r.event_date ? ' إلى ' + dateTxt(r.event_end) : ''), r.event_time && 'الانطلاق ' + r.event_time, r.return_time && 'العودة ' + r.return_time, r.location, r.supervisor && 'المشرف: ' + r.supervisor].filter(Boolean).join(' · '))}</p>
        ${r.deadline ? `<p class="cn-dl">آخر موعد للرد: ${esc(stamp(r.deadline))}</p>` : ''}
        <div class="cn-dact">
          ${unsent ? `<button type="button" class="cn-btn gold" id="cn-send">إرسال الرابط لـ ${unsent} ${unsent === 1 ? 'ولي أمر' : 'أولياء أمور'}</button>` : ''}
          ${remind && !closed ? `<button type="button" class="cn-btn ghost" id="cn-remind">تذكير من لم يرد (${remind})</button>` : ''}
          <button type="button" class="cn-btn ghost" id="cn-print">طباعة الكشف</button>
          <button type="button" class="cn-btn ghost" id="cn-edit">تعديل وإضافة طلاب</button>
          <button type="button" class="cn-btn ghost" id="cn-close">${r.closed_at ? 'إعادة فتح' : 'إغلاق الطلب'}</button>
        </div></div>
      <div class="cn-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" class="bg"/><circle cx="50" cy="50" r="42" class="ok" ${seg(a, 0)}/><circle cx="50" cy="50" r="42" class="no" ${seg(j, a)}/></svg>
        <div><b>${a}<small>/${R.length}</small></b><span>موافقة</span></div></div>
    </section>
    <div class="cn-filters">${[['all', 'الكل', R.length], ['approved', 'وافق', a], ['rejected', 'لم يوافق', j], ['pending', 'لم يرد', p], ['unsent', 'لم تصله الرسالة', R.filter(F.unsent).length]].map(([k, t, c]) => `<button type="button" data-f="${k}" class="${S.filter === k ? 'on' : ''} f-${k}">${t} <em>${c}</em></button>`).join('')}</div>
    <div class="cn-rows">${list.map(rowHtml).join('') || '<p class="cn-muted" style="padding:20px;text-align:center">لا يوجد طلاب في هذا التصنيف</p>'}</div>
    <div class="cn-foot"><span>أنشأه ${esc(r.created_by_name || '—')} · ${esc(stamp(r.created_at))}</span><button type="button" class="cn-link danger" id="cn-del">حذف الطلب</button></div>`;
  $('cn-back').onclick = drawList;
  root.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { S.filter = b.dataset.f; drawDetail(); });
  const snd = $('cn-send'); if (snd) snd.onclick = () => send('unsent', snd);
  const rem = $('cn-remind'); if (rem) rem.onclick = () => { if (confirm(`إرسال تذكير لـ ${remind} ولي أمر لم يرد؟`)) send('remind', rem); };
  $('cn-print').onclick = printSheet;
  $('cn-edit').onclick = () => openForm(S.cur);
  $('cn-close').onclick = async () => { const v = S.cur.closed_at ? null : new Date().toISOString(); await sb.from('consent_requests').update({ closed_at: v }).eq('id', S.cur.id); S.cur.closed_at = v; toast(v ? 'أُغلق الطلب، ولا يمكن الرد عليه الآن' : 'أُعيد فتح الطلب'); drawDetail(); };
  $('cn-del').onclick = async () => { if (!confirm(`حذف طلب «${S.cur.title}» وكل الردود والتواقيع فيه نهائيًا؟`)) return; await sb.from('consent_requests').delete().eq('id', S.cur.id); toast('حُذف الطلب'); drawList(); };
  root.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { const x = S.recs.find(y => y.id === b.dataset.copy); try { await navigator.clipboard.writeText(linkOf(x.token)); toast('نُسخ الرابط، أرسله لولي الأمر'); } catch (e) { prompt('انسخ الرابط:', linkOf(x.token)); } });
  root.querySelectorAll('[data-wa]').forEach(b => b.onclick = () => { const x = S.recs.find(y => y.id === b.dataset.wa); const m = String(x.mobile || x.students.mobile || '').replace(/\D/g, '').replace(/^0/, '966'); window.open(`https://wa.me/${m}?text=${encodeURIComponent(`ولي أمر الطالب ${x.students.full_name.split(' ')[0]}، نأمل الاطلاع على طلب الموافقة «${S.cur.title}» والرد عليه عبر الرابط:\n${linkOf(x.token)}`)}`, '_blank'); });
  root.querySelectorAll('[data-man]').forEach(b => b.onclick = () => manual(S.recs.find(y => y.id === b.dataset.man)));
  root.querySelectorAll('[data-sigv]').forEach(b => b.onclick = () => { const x = S.recs.find(y => y.id === b.dataset.sigv); const ov = document.createElement('div'); ov.className = 'cn-ov'; ov.innerHTML = `<div class="cn-modal"><h4>توقيع ${esc(x.guardian_name || '')}</h4><img src="${x.signature}" alt="التوقيع" class="cn-sig-big"><p class="cn-muted">ولي أمر ${esc(x.students.full_name)} · ${esc(stamp(x.responded_at))}</p><button type="button" class="cn-btn">إغلاق</button></div>`; document.body.appendChild(ov); ov.onclick = e => { if (e.target === ov || e.target.tagName === 'BUTTON') ov.remove(); }; });
}

function rowHtml(x) {
  const s = x.students, [stTxt, stCls] = ST[x.status];
  const sms = x.status !== 'pending' ? '' : x.sms_status === 'sent' ? `<span class="cn-sms ok">وصلت الرسالة${x.sms_count > 1 ? ` (${x.sms_count})` : ''}${x.viewed_at ? ' · فتح الرابط' : ''}</span>` : x.sms_status === 'sending' ? '<span class="cn-sms">جارٍ الإرسال</span>' : x.sms_status === 'failed' ? `<span class="cn-sms bad" title="${esc(x.sms_error || '')}">تعذّر الإرسال${x.sms_error ? ': ' + esc(x.sms_error) : ''}</span>` : !(x.mobile || s.mobile) ? '<span class="cn-sms bad">لا يوجد جوال</span>' : '<span class="cn-sms">لم تُرسل بعد</span>';
  return `<div class="cn-row ${stCls}">
    <span class="cn-dot"></span>
    <div class="cn-row-n"><b>${esc(s.full_name)}</b><small>${esc(clsName(s.grade_level, s.class_section))}</small></div>
    <div class="cn-row-s"><span class="cn-pill ${stCls}">${stTxt}</span>${x.guardian_name ? `<small>${esc(x.guardian_name)} · ${esc(stamp(x.responded_at))}</small>` : sms}${x.note ? `<small class="cn-note">📝 ${esc(x.note)}</small>` : ''}</div>
    ${x.signature ? `<button type="button" class="cn-sig" data-sigv="${x.id}" title="عرض التوقيع"><img src="${x.signature}" alt="التوقيع"></button>` : '<span class="cn-sig empty"></span>'}
    <div class="cn-row-a">${x.status === 'pending' ? `<button type="button" title="نسخ الرابط" data-copy="${x.id}">🔗</button><button type="button" title="إرسال عبر واتساب" data-wa="${x.id}">💬</button><button type="button" title="تسجيل رد ورقي" data-man="${x.id}">✍️</button>` : ''}</div>
  </div>`;
}

async function manual(x) {
  const ov = document.createElement('div');
  ov.className = 'cn-ov';
  ov.innerHTML = `<div class="cn-modal"><h4>تسجيل رد ورقي</h4><p class="cn-muted">لولي أمر ${esc(x.students.full_name)}، إذا وصلتكم الموافقة ورقيًا.</p>
    <div class="cn-man-c"><button type="button" data-d="approved" class="ok">وافق</button><button type="button" data-d="rejected" class="no">لم يوافق</button></div>
    <label class="cn-ml">اسم ولي الأمر<input id="m-name"></label>
    <div class="cn-man-a"><button type="button" class="cn-btn ghost dark" id="m-x">إلغاء</button><button type="button" class="cn-btn" id="m-ok" disabled>حفظ</button></div></div>`;
  document.body.appendChild(ov);
  let d = null;
  ov.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { d = b.dataset.d; ov.querySelectorAll('[data-d]').forEach(y => y.classList.toggle('on', y === b)); ov.querySelector('#m-ok').disabled = false; });
  ov.querySelector('#m-x').onclick = () => ov.remove();
  ov.querySelector('#m-ok').onclick = async () => {
    const { error } = await sb.from('consent_recipients').update({ status: d, guardian_name: ov.querySelector('#m-name').value.trim() || null, note: 'سُجّل يدويًا من رد ورقي بواسطة ' + (currentProfile.full_name || ''), responded_at: new Date().toISOString() }).eq('id', x.id);
    if (error) { toast('تعذّر الحفظ: ' + error.message, true); return; }
    ov.remove(); toast('سُجّل الرد'); openDetail(S.cur.id);
  };
}

async function send(mode, btn) {
  btn.disabled = true; const t = btn.textContent; btn.textContent = 'جارٍ الإرسال...';
  const { data, error } = await sb.rpc('consent_send', { p_request: S.cur.id, p_mode: mode });
  if (error || !data || data.error || data.configured === false) {
    toast(error ? 'تعذّر الإرسال: ' + error.message : data && data.configured === false ? 'خدمة الرسائل غير مربوطة' : 'تعذّر الإرسال: ' + ((data && data.error) || ''), true);
    btn.disabled = false; btn.textContent = t; return;
  }
  toast(`أُرسلت ${data.queued} رسالة${data.invalid ? `، و${data.invalid} رقم غير صحيح` : ''}`);
  await syncSms();
}
async function syncSms() {
  for (let i = 0; i < 6; i++) {
    await wait(2000);
    const { data } = await sb.rpc('consent_sms_sync', { p_request: S.cur.id });
    if (!data || !data.waiting) break;
  }
  if (S.view === 'detail') openDetail(S.cur.id);
}

/* ================= الطباعة: كشف الردود بالتواقيع ================= */
function printSheet() {
  const r = S.cur, R = S.recs, logo = printLogo();
  const n = s => R.filter(x => x.status === s).length;
  const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(r.title)} · كشف الموافقات</title><style>
    @page{ size:A4 portrait; margin:12mm; } body{ font-family:Tahoma, Arial, sans-serif; color:#13254A; margin:0; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .hd{ display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #13254A; padding-bottom:8px; } .hd img{ height:52px; }
    .hd h1{ font-size:18px; margin:0; text-align:center; } .hd p{ margin:2px 0 0; font-size:11px; color:#4A5872; text-align:center; }
    .info{ display:grid; grid-template-columns:repeat(3,1fr); gap:4px 12px; font-size:11.5px; margin:10px 0; background:#F4F6FA; border-radius:8px; padding:8px 10px; }
    .info b{ color:#4A5872; font-weight:normal; } .sum{ font-size:12px; margin:6px 0 8px; } .sum span{ margin-left:14px; }
    table{ width:100%; border-collapse:collapse; } th,td{ border:1px solid #9AA5B8; padding:3px 5px; font-size:10.5px; text-align:center; vertical-align:middle; }
    th{ background:#13254A; color:#fff; } td.n{ text-align:right; } td img{ height:30px; max-width:110px; }
    .ok{ color:#13734B; font-weight:bold; } .no{ color:#A0261E; font-weight:bold; } .wait{ color:#8A95A8; }
    .sg{ display:flex; justify-content:space-between; margin-top:26px; font-size:12px; } .sg div{ width:40%; text-align:center; line-height:2.2; }
  </style></head><body>
    <div class="hd">${logo ? `<img src="${esc(logo)}">` : '<span></span>'}<div><h1>كشف موافقات أولياء الأمور</h1><p>${esc(printOrgName())} · ${esc((KIND[r.kind] || KIND.other)[1])}</p></div><span style="width:52px"></span></div>
    <div class="info"><div><b>الطلب:</b> ${esc(r.title)}</div><div><b>التاريخ:</b> ${esc(dateTxt(r.event_date) || '—')}</div><div><b>المكان:</b> ${esc(r.location || '—')}</div>
      <div><b>الانطلاق:</b> ${esc(r.event_time || '—')}</div><div><b>العودة:</b> ${esc(r.return_time || '—')}</div><div><b>المشرف:</b> ${esc(r.supervisor || '—')}</div></div>
    <div class="sum"><span class="ok">وافق: ${n('approved')}</span><span class="no">لم يوافق: ${n('rejected')}</span><span class="wait">لم يرد: ${n('pending')}</span><span>الإجمالي: ${R.length}</span></div>
    <table><thead><tr><th>م</th><th>اسم الطالب</th><th>الفصل</th><th>الرد</th><th>ولي الأمر</th><th>التوقيع</th><th>وقت الرد</th></tr></thead><tbody>
    ${R.map((x, i) => `<tr><td>${i + 1}</td><td class="n">${esc(x.students.full_name)}</td><td>${esc(clsName(x.students.grade_level, x.students.class_section))}</td><td class="${ST[x.status][1]}">${ST[x.status][0]}</td><td>${esc(x.guardian_name || '')}</td><td>${x.signature ? `<img src="${x.signature}">` : ''}</td><td>${esc(stamp(x.responded_at))}</td></tr>`).join('')}
    </tbody></table>
    <div class="sg"><div>المشرف على ${esc((KIND[r.kind] || KIND.other)[1])}<br>${esc(r.supervisor || '....................')}<br>التوقيع: ................</div><div>مدير المدرسة<br>${esc(schoolBrand.principal || '....................')}<br>التوقيع: ................</div></div>
  </body></html>`;
  const w = window.open('', '_blank'); if (!w) { toast('اسمح بالنوافذ المنبثقة للطباعة', true); return; }
  w.document.write(html); w.document.close(); setTimeout(() => w.print(), 400);
}

/* ================= صلاحيات المعلمين ================= */
async function openPerms() {
  const ov = document.createElement('div');
  ov.className = 'cn-ov';
  ov.innerHTML = '<div class="cn-modal wide"><div class="tx-loading"><span></span><span></span><span></span></div></div>';
  document.body.appendChild(ov);
  const [{ data: staff }, { data: mgr }] = await Promise.all([
    scoped('profiles', 'id, full_name, role', q => q.eq('role', 'teacher').order('full_name')),
    scoped('consent_managers', 'id, profile_id'),
  ]);
  const have = new Map((mgr || []).map(m => [m.profile_id, m.id]));
  let q = '';
  const paint = () => {
    const list = (staff || []).filter(x => !q || x.full_name.includes(q));
    ov.querySelector('.cn-modal').innerHTML = `<h4>صلاحيات الموافقات للمعلمين</h4><p class="cn-muted">المدير والوكلاء لهم الصلاحية دائمًا. حدد المعلمين الذين ينشئون طلبات الموافقة ويتابعونها (مثل رائد النشاط).</p>
      <input type="search" class="cn-pq" placeholder="ابحث عن معلم" value="${esc(q)}">
      <div class="cn-plist">${list.map(x => `<button type="button" class="cn-pp${have.has(x.id) ? ' on' : ''}" data-p="${x.id}"><span>${esc(x.full_name.charAt(0))}</span><b>${esc(x.full_name)}</b><i>${have.has(x.id) ? 'مُصرّح' : 'منح الصلاحية'}</i></button>`).join('')}</div>
      <div class="cn-man-a"><button type="button" class="cn-btn" id="p-x">تم</button></div>`;
    const qi = ov.querySelector('.cn-pq'); qi.oninput = () => { q = qi.value.trim(); const pos = qi.selectionStart; paint(); const n = ov.querySelector('.cn-pq'); n.focus(); n.setSelectionRange(pos, pos); };
    ov.querySelector('#p-x').onclick = () => ov.remove();
    ov.querySelectorAll('[data-p]').forEach(b => b.onclick = async () => {
      const pid = b.dataset.p; b.disabled = true;
      if (have.has(pid)) { const { error } = await sb.from('consent_managers').delete().eq('id', have.get(pid)); if (!error) have.delete(pid); else toast(error.message, true); }
      else { const { data, error } = await writeWithSchool(extra => sb.from('consent_managers').insert({ profile_id: pid, granted_by: currentUserId, ...extra }).select('id').single()); if (data) have.set(pid, data.id); else toast(error ? error.message : 'تعذّر الحفظ', true); }
      paint();
    });
  };
  paint();
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
}
