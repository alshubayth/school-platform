/* التحضير داخل لجنة الاختبار
 * الملاحظ يفتح «لجنتي اليوم» من مركز الاختبارات، فيرى طلاب لجنته بأرقام جلوسهم،
 * ويلمس الغائب، ثم «اعتماد التحضير» فيصل العدد للإدارة مباشرة. */
import { sb } from './core.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GSHORT = { first_intermediate: 'أول', second_intermediate: 'ثاني', third_intermediate: 'ثالث' };
const GI = { first_intermediate: 1, second_intermediate: 2, third_intermediate: 3 };
export const SLOT = n => ['الأولى', 'الثانية', 'الثالثة', 'الرابعة'][(n || 1) - 1] || String(n);
export const comLabel = (num, special) => (special ? 'اللجنة الخاصة' : `لجنة ${num}`);
const subjTxt = sj => { const v = Object.entries(sj || {}).filter(([, x]) => x); return v.map(([g, x]) => `${GSHORT[g] || ''}: ${x}`).join(' · '); };
const timeTxt = d => { try { return new Date(d).toLocaleTimeString('ar-SA-u-nu-latn', { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } };

/* بطاقة «لجنتي اليوم» أعلى مركز الاختبارات لمن عنده ملاحظة اليوم */
export async function mountMyCommittees(host) {
  if (!host) return;
  const { data, error } = await sb.rpc('exam_my_sessions');
  host.querySelector('.ck-mine')?.remove();
  if (error || !data || !data.length) return;
  const box = document.createElement('section');
  box.className = 'ck-mine';
  box.innerHTML = `<div class="ck-mine-h"><span class="ck-pulse"></span><b>ملاحظتك اليوم</b><small>افتح لجنتك وسجّل الغائبين ثم اعتمد التحضير</small></div>
    <div class="ck-mine-list">${data.map((s, i) => s.role === 'reserve'
      ? `<div class="ck-card reserve"><span class="ck-slot">الفترة ${SLOT(s.slot)}</span><b>احتياط</b><small>${esc(subjTxt(s.subjects))}</small><span class="ck-note">تُستدعى عند غياب ملاحظ، ويمكنك فتح أي لجنة بعد تكليفك</span></div>`
      : `<button type="button" class="ck-card" data-i="${i}"><span class="ck-slot">الفترة ${SLOT(s.slot)}${s.start_time ? ' · ' + esc(s.start_time) : ''}</span>
          <b>${comLabel(s.committee_number, s.is_special)}</b><small>${esc(s.location || '')}</small><small>${esc(subjTxt(s.subjects))}</small>
          <span class="ck-st ${s.submitted_at ? 'ok' : ''}">${s.submitted_at ? 'اعتُمد التحضير ' + timeTxt(s.submitted_at) : 'افتح للتحضير ←'}</span></button>`).join('')}</div>`;
  host.prepend(box);
  box.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const s = data[+b.dataset.i]; openRoster({ session: s.session_id, committee: s.committee_number, special: s.is_special, title: comLabel(s.committee_number, s.is_special), sub: [s.location, 'الفترة ' + SLOT(s.slot)].filter(Boolean).join(' · '), onDone: () => mountMyCommittees(host) }); });
}

/* شاشة التحضير (ملء الشاشة، مناسبة للجوال) */
export async function openRoster({ session, committee, special, title, sub = '', onDone }) {
  const ov = document.createElement('div');
  ov.className = 'ck-ov';
  ov.innerHTML = '<div class="ck-sheet"><div class="tr-loading" style="padding:40px">جارٍ تحميل اللجنة...</div></div>';
  document.body.appendChild(ov);
  document.body.style.overflow = 'hidden';
  const close = () => { ov.remove(); document.body.style.overflow = ''; if (onDone) onDone(); };
  const { data, error } = await sb.rpc('exam_committee_roster', { p_session: session, p_committee: special ? null : committee, p_special: !!special });
  const sheet = ov.querySelector('.ck-sheet');
  if (error) { sheet.innerHTML = `<div class="ck-err"><b>تعذّر فتح اللجنة</b><span>${esc(error.message)}</span><button type="button" class="btn-secondary" id="ck-x">إغلاق</button></div>`; sheet.querySelector('#ck-x').onclick = close; return; }
  const rows = data || [];
  const absent = new Set(rows.filter(r => r.absent).map(r => r.student_id));
  let q = '';
  const draw = () => {
    const list = rows.filter(r => !q || String(r.full_name).includes(q) || String(r.seat_number).includes(q));
    sheet.innerHTML = `<header class="ck-head"><button type="button" class="ck-back" id="ck-x" aria-label="رجوع">→</button>
        <div><b>${esc(title)}</b><small>${esc(sub)}</small></div></header>
      <div class="ck-kpis"><div><b>${rows.length}</b><span>طالب</span></div><div class="ok"><b>${rows.length - absent.size}</b><span>حاضر</span></div><div class="bad"><b>${absent.size}</b><span>غائب</span></div></div>
      <input type="search" class="ck-q" id="ck-q" placeholder="ابحث بالاسم أو رقم الجلوس" value="${esc(q)}">
      <p class="ck-hint">الكل حاضر افتراضيًا. المس الطالب الغائب فقط.</p>
      <div class="ck-list">${list.map(r => `<button type="button" class="ck-st-row${absent.has(r.student_id) ? ' abs' : ''}" data-id="${r.student_id}">
          <span class="ck-seat g${GI[r.grade_level] || 0}">${esc(r.seat_number ?? '')}</span>
          <span class="ck-name"><b>${esc(r.full_name)}</b><small>${GSHORT[r.grade_level] || ''} متوسط</small></span>
          <span class="ck-mark">${absent.has(r.student_id) ? 'غائب' : 'حاضر'}</span></button>`).join('') || '<p class="ck-hint">لا نتائج</p>'}</div>
      <footer class="ck-foot"><span id="ck-msg"></span><button type="button" class="btn-primary" id="ck-submit">اعتماد التحضير (${absent.size} غائب)</button></footer>`;
    sheet.querySelector('#ck-x').onclick = close;
    const qi = sheet.querySelector('#ck-q');
    qi.oninput = () => { q = qi.value.trim(); const pos = qi.selectionStart; draw(); const n = sheet.querySelector('#ck-q'); n.focus(); n.setSelectionRange(pos, pos); };
    sheet.querySelectorAll('.ck-st-row').forEach(b => b.onclick = async () => {
      const id = b.dataset.id, toAbs = !absent.has(id);
      b.disabled = true;
      const { error: e } = await sb.rpc('exam_committee_mark', { p_session: session, p_committee: special ? null : committee, p_special: !!special, p_student: id, p_absent: toAbs });
      if (e) { alert('تعذّر الحفظ: ' + e.message); b.disabled = false; return; }
      if (toAbs) absent.add(id); else absent.delete(id);
      draw();
    });
    sheet.querySelector('#ck-submit').onclick = async () => {
      const btn = sheet.querySelector('#ck-submit');
      btn.disabled = true; btn.textContent = 'جارٍ الاعتماد...';
      const { error: e } = await sb.rpc('exam_committee_submit', { p_session: session, p_committee: special ? null : committee, p_special: !!special });
      if (e) { alert('تعذّر الاعتماد: ' + e.message); btn.disabled = false; draw(); return; }
      sheet.querySelector('#ck-msg').textContent = 'تم الاعتماد وأُرسل للإدارة';
      btn.textContent = 'تم الاعتماد ✓';
      setTimeout(close, 900);
    };
  };
  draw();
}
