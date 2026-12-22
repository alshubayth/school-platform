/* الملاحظة ومتابعة اللجان (لفترة اختبار)
 * - جلسات الاختبار: اليوم والفترة ومادة كل صف
 * - توزيع الملاحظين: عادل بين المعلمين، لا يكرر الملاحظ في اللجنة نفسها ما أمكن، ويوازن فترتي اليوم الواحد
 * - متابعة اللجان: حالة تحضير كل لجنة وغيابها لحظيًا */
import { sb, currentSchoolId, readScopedBySchool, writeWithSchool, printOrgName } from './core.js';
import { openRoster, SLOT, comLabel } from './exam-checkin.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GR = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
const GSHORT = { first_intermediate: 'أول', second_intermediate: 'ثاني', third_intermediate: 'ثالث' };
const SUBJECTS = ['اللغة العربية', 'الرياضيات', 'العلوم', 'اللغة الإنجليزية', 'الدراسات الإسلامية', 'الدراسات الاجتماعية', 'المهارات الرقمية', 'التفكير الناقد', 'المهارات الحياتية والأسرية', 'التربية الفنية', 'التربية البدنية'];
const DEF = { per: 1, reserve: 2, special: true, excluded: [] };
const scoped = (table, cols, fn) => readScopedBySchool(sc => { let q = sb.from(table).select(cols); if (fn) q = fn(q); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; });
const dayTxt = d => { try { const x = new Date(d + 'T12:00:00'); return x.toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return d; } };
const shortName = n => { const p = String(n || '').trim().split(/\s+/); return p.length > 2 ? `${p[0]} ${p[p.length - 1]}` : p.join(' '); };
const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

let P = null, S = { sessions: [], proctors: [], staff: [], locs: new Map(), hasSpecial: false, cfg: { ...DEF } };

async function loadAll(period) {
  P = period;
  const [ses, pro, staff, locs, sp, supT] = await Promise.all([
    scoped('exam_sessions', 'id, exam_date, slot, start_time, subjects', q => q.eq('period_id', period.id).order('exam_date').order('slot')),
    scoped('exam_proctors', 'id, session_id, committee_number, is_special, role, profile_id', q => q.eq('period_id', period.id)),
    scoped('profiles', 'id, full_name, role', q => q.in('role', ['teacher', 'deputy'])),
    scoped('exam_committee_locations', 'committee_number, location', q => q.eq('period_id', period.id)),
    scoped('exam_special_members', 'id', q => q.eq('period_id', period.id).limit(1)),
    scoped('exam_period_teams', 'member_id', q => q.eq('period_id', period.id).eq('team_type', 'supervision').eq('role', 'مراقب لجان')),
  ]);
  S.sessions = ses.data || [];
  S.proctors = pro.data || [];
  S.staff = (staff.data || []).sort((a, b) => String(a.full_name).localeCompare(String(b.full_name), 'ar'));
  S.locs = new Map((locs.data || []).map(l => [l.committee_number, l.location]));
  S.hasSpecial = !!(sp.data && sp.data.length);
  S.cfg = { ...DEF, ...(period.proctor_settings || {}) };
  // نطاق مراقب حُذف من لجنة الإشراف لا يُعتدّ به: يعود معلمًا متاحًا للملاحظة، ويسقط تثبيت ملاحظيه
  if (!supT.error) {
    const cur = new Set((supT.data || []).map(r => r.member_id));
    S.cfg.zones = (S.cfg.zones || []).filter(z => cur.has(z.sup));
    S.cfg.pinned = Object.fromEntries(Object.entries(S.cfg.pinned || {}).filter(([, sup]) => cur.has(sup)));
  }
}
const nameOf = id => (S.staff.find(x => x.id === id) || {}).full_name || '—';
const slots = () => { const out = []; for (let c = 1; c <= P.committee_count; c++) out.push({ committee: c, special: false }); if (S.hasSpecial && S.cfg.special) out.push({ committee: null, special: true }); return out; };
const loadCount = () => { const m = new Map(); S.proctors.forEach(x => m.set(x.profile_id, (m.get(x.profile_id) || 0) + (x.role === 'reserve' ? 0.5 : 1))); return m; };

/* ================= الخطوة: الملاحظة ================= */
export async function renderProctorStep(box, period) {
  box.innerHTML = '<div class="tr-loading">جارٍ التحميل...</div>';
  await loadAll(period);
  drawStep(box);
}

function drawStep(box) {
  const supIds = new Set((S.cfg.zones || []).map(z => z.sup));
  const eligible = S.staff.filter(x => !S.cfg.excluded.includes(x.id) && !supIds.has(x.id));
  const need = slots().length * S.cfg.per + Number(S.cfg.reserve || 0);
  const ld = loadCount();
  box.innerHTML = `
  <div class="form-card px-card">
    <div class="px-h"><div><h5 class="ex-sub" style="margin:0">جلسات الاختبار</h5><p>كل يوم وفترة اختبار، ومادة كل صف فيها. تظهر المادة للملاحظ في لجنته وتُربط بغياب المادة.</p></div>
      <button type="button" class="btn-secondary" id="px-add" style="width:auto;padding:8px 14px">+ جلسة</button></div>
    <div class="px-ses">
      <div class="px-ses-h"><span>التاريخ</span><span>الفترة</span><span>الوقت</span>${GR.map(g => `<span>${GSHORT[g]} متوسط</span>`).join('')}<span></span></div>
      ${S.sessions.map((s, i) => sesRow(s, i)).join('') || '<p class="px-empty">لا توجد جلسات بعد. أضف أول يوم اختبار.</p>'}
    </div>
    <datalist id="px-subj">${SUBJECTS.map(x => `<option value="${x}">`).join('')}</datalist>
    <div class="px-act"><button type="button" class="btn-primary" id="px-save" style="width:auto;padding:10px 18px">حفظ الجلسات</button><span class="px-msg" id="px-ses-msg"></span></div>
  </div>

  <div class="form-card px-card">
    <h5 class="ex-sub" style="margin-top:0">إعدادات التوزيع</h5>
    <div class="px-cfg">
      <label>ملاحظ لكل لجنة<select id="px-per"><option value="1"${S.cfg.per == 1 ? ' selected' : ''}>ملاحظ واحد</option><option value="2"${S.cfg.per == 2 ? ' selected' : ''}>ملاحظان</option></select></label>
      <label>احتياط لكل جلسة<input type="number" id="px-res" min="0" max="20" value="${S.cfg.reserve}"></label>
      ${S.hasSpecial ? `<label class="px-chk"><input type="checkbox" id="px-sp" ${S.cfg.special ? 'checked' : ''}> ملاحظ للجنة الخاصة</label>` : ''}
    </div>
    <p class="px-note">يحتاج كل جلسة <b>${need}</b> ملاحظًا، والمتاحون <b class="${eligible.length < need ? 'bad' : ''}">${eligible.length}</b>. المس اسم من لا يشارك في الملاحظة لاستثنائه.</p>
    <div class="px-staff">${S.staff.map(x => `<button type="button" class="px-st${S.cfg.excluded.includes(x.id) ? ' off' : ''}" data-ex="${x.id}">${esc(shortName(x.full_name))}${x.role === 'deputy' ? ' <i>وكيل</i>' : ''}${ld.get(x.id) ? ` <em>${ld.get(x.id)}</em>` : ''}</button>`).join('')}</div>
    <div class="px-act"><button type="button" class="btn-primary" id="px-gen" style="width:auto;padding:11px 20px" ${S.sessions.length ? '' : 'disabled'}>${S.proctors.length ? 'إعادة توزيع الملاحظين' : 'توزيع الملاحظين على كل الجلسات'}</button><span class="px-msg" id="px-gen-msg"></span></div>
  </div>

  ${S.proctors.length ? matrixHtml() : ''}`;
  bindStep(box);
}

function sesRow(s, i) {
  return `<div class="px-ses-r" data-i="${i}">
    <span class="px-date"><input type="date" class="px-d" value="${esc(s.exam_date || '')}"><small>${s.exam_date ? esc(dayTxt(s.exam_date)) : ''}</small></span>
    <select class="px-slot">${[1, 2, 3].map(n => `<option value="${n}"${s.slot == n ? ' selected' : ''}>${SLOT(n)}</option>`).join('')}</select>
    <input type="text" class="px-time" value="${esc(s.start_time || '')}" placeholder="7:30">
    ${GR.map(g => `<input type="text" class="px-sj" data-g="${g}" list="px-subj" value="${esc((s.subjects || {})[g] || '')}" placeholder="—">`).join('')}
    <button type="button" class="px-del" data-del="${i}" aria-label="حذف الجلسة">✕</button></div>`;
}

// عرض الجدول: يوم محدد (افتراضيًا اليوم إن كان من أيام الاختبار، وإلا أول يوم) أو كل الأيام
let VIEW = null;
const daysOf = () => [...new Set(S.sessions.map(s => s.exam_date))].sort();
function viewSessions() {
  const days = daysOf();
  if (VIEW !== 'all' && !days.includes(VIEW)) VIEW = days.includes(todayISO()) ? todayISO() : (days[0] || 'all');
  return VIEW === 'all' ? S.sessions : S.sessions.filter(s => s.exam_date === VIEW);
}
// المعلمون غير المكلّفين في جلسة (لا ملاحظة ولا احتياط) وغير المستثنين
function freeIn(sid) {
  const busy = new Set(S.proctors.filter(x => x.session_id === sid).map(x => x.profile_id));
  const sups = new Set((S.cfg.zones || []).map(z => z.sup));
  return S.staff.filter(x => !busy.has(x.id) && !S.cfg.excluded.includes(x.id) && !sups.has(x.id));
}
function matrixHtml() {
  const sl = slots(), ld = loadCount(), ses = viewSessions(), days = daysOf();
  const cell = (s, c) => {
    const xs = S.proctors.filter(x => x.session_id === s.id && x.role === 'main' && x.is_special === c.special && (c.special || x.committee_number === c.committee));
    return `<td><button type="button" class="px-cell${xs.length < S.cfg.per ? ' miss' : ''}" data-s="${s.id}" data-c="${c.special ? 'sp' : c.committee}">${xs.map(x => esc(shortName(nameOf(x.profile_id)))).join('<br>') || 'بلا ملاحظ'}</button></td>`;
  };
  const counts = [...ld.entries()].sort((a, b) => b[1] - a[1]);
  const mx = counts.length ? counts[0][1] : 0, mn = S.staff.filter(x => !S.cfg.excluded.includes(x.id)).reduce((m, x) => Math.min(m, ld.get(x.id) || 0), Infinity);
  const dayChip = d => { const n = S.sessions.filter(s => s.exam_date === d).length; return `<button type="button" class="px-day${VIEW === d ? ' on' : ''}" data-day="${d}"><b>${esc(dayTxt(d))}</b><small>${n > 1 ? 'فترتان' : 'فترة واحدة'}${d === todayISO() ? ' · اليوم' : ''}</small></button>`; };
  const oneDay = VIEW !== 'all';
  return `<div class="form-card px-card">
    <div class="px-h"><div><h5 class="ex-sub" style="margin:0">جدول الملاحظة</h5><p>اختر اليوم، والمس أي خانة لتغيير الملاحظ. أقل نصاب ${mn === Infinity ? 0 : mn} وأعلاه ${mx} (الاحتياط بنصف).</p></div>
      <div class="px-prints"><button type="button" class="btn-secondary" id="px-print" style="width:auto;padding:8px 14px">${oneDay ? 'طباعة جدول اليوم' : 'طباعة الجدول'}</button><button type="button" class="btn-secondary" id="px-print-t" style="width:auto;padding:8px 14px">بطاقات الملاحظين</button></div></div>
    <div class="px-days">${days.map(dayChip).join('')}<button type="button" class="px-day all${VIEW === 'all' ? ' on' : ''}" data-day="all"><b>كل الأيام</b><small>${S.sessions.length} جلسة</small></button></div>
    <div class="px-mx-wrap${oneDay ? ' day' : ''}"><table class="px-mx"><thead><tr><th>اللجنة</th>${ses.map(s => `<th>${oneDay ? `الفترة ${SLOT(s.slot)}` : esc(dayTxt(s.exam_date))}<small>${oneDay ? esc(subjLine(s)) : 'الفترة ' + SLOT(s.slot)}</small></th>`).join('')}</tr></thead>
      <tbody>${sl.map(c => `<tr><th>${comLabel(c.committee, c.special)}<small>${esc(c.special ? '' : S.locs.get(c.committee) || '')}</small></th>${ses.map(s => cell(s, c)).join('')}</tr>`).join('')}
      <tr class="px-res-row"><th>الاحتياط</th>${ses.map(s => `<td>${S.proctors.filter(x => x.session_id === s.id && x.role === 'reserve').map(x => `<button type="button" class="px-rs" data-rid="${x.id}">${esc(shortName(nameOf(x.profile_id)))}</button>`).join('')}<button type="button" class="px-rs add" data-radd="${s.id}">+</button></td>`).join('')}</tr></tbody></table></div>
    ${oneDay ? `<div class="px-free">${ses.map(s => { const fr = freeIn(s.id).sort((a, b) => (ld.get(a.id) || 0) - (ld.get(b.id) || 0)); return `<div class="px-free-col"><div class="px-free-h"><b>المتاحون في الفترة ${SLOT(s.slot)}</b><span>${fr.length}</span></div><div class="px-free-l">${fr.map(x => `<button type="button" class="px-fr" data-fs="${s.id}" data-fp="${x.id}" title="إضافته احتياطًا في هذه الفترة">${esc(shortName(x.full_name))}<i>${ld.get(x.id) || 0}</i></button>`).join('') || '<em>لا يوجد معلم متاح</em>'}</div></div>`; }).join('')}<p class="px-free-n">الرقم بجانب الاسم نصابه في الفترة كلها. المس اسمًا لإضافته احتياطًا، أو المس خانة اللجنة لاستبدال ملاحظها بأحد المتاحين.</p></div>` : ''}
    <details class="px-load"><summary>نصاب كل معلم</summary><div>${S.staff.filter(x => !S.cfg.excluded.includes(x.id)).sort((a, b) => (ld.get(b.id) || 0) - (ld.get(a.id) || 0)).map(x => `<span>${esc(shortName(x.full_name))} <b>${ld.get(x.id) || 0}</b></span>`).join('')}</div></details>
  </div>`;
}
// مواد الجلسة مختصرة: «أول: العلوم · ثاني: …»
function subjLine(s) { const sj = s.subjects || {}; return GR.filter(g => sj[g]).map(g => `${GSHORT[g]}: ${sj[g]}`).join(' · '); }

function readSessions(box) {
  return [...box.querySelectorAll('.px-ses-r')].map(r => {
    const old = S.sessions[+r.dataset.i] || {};
    const subjects = {}; r.querySelectorAll('.px-sj').forEach(i => { if (i.value.trim()) subjects[i.dataset.g] = i.value.trim(); });
    return { id: old.id, exam_date: r.querySelector('.px-d').value, slot: +r.querySelector('.px-slot').value, start_time: r.querySelector('.px-time').value.trim() || null, subjects };
  });
}

async function saveCfg() {
  P.proctor_settings = S.cfg;
  return sb.from('exam_periods').update({ proctor_settings: S.cfg }).eq('id', P.id);
}

function bindStep(box) {
  const $ = id => box.querySelector('#' + id);
  $('px-add').onclick = () => {
    const cur = readSessions(box); const last = cur[cur.length - 1];
    let d = todayISO(), slot = 1;
    if (last && last.exam_date) { if (last.slot < 2) { d = last.exam_date; slot = 2; } else { const x = new Date(last.exam_date + 'T12:00:00'); do { x.setDate(x.getDate() + 1); } while (x.getDay() === 5 || x.getDay() === 6); d = x.toISOString().slice(0, 10); } }
    S.sessions = [...cur, { exam_date: d, slot, start_time: last ? last.start_time : '', subjects: {} }];
    drawStep(box);
  };
  box.querySelectorAll('.px-d').forEach(i => i.onchange = () => { i.nextElementSibling.textContent = i.value ? dayTxt(i.value) : ''; });
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const cur = readSessions(box), s = cur[+b.dataset.del];
    if (s.id) {
      const n = S.proctors.filter(x => x.session_id === s.id).length;
      if (!confirm(`حذف جلسة ${dayTxt(s.exam_date)} الفترة ${SLOT(s.slot)}؟${n ? `\nسيُحذف معها ${n} تكليف ملاحظة وغياب اللجان المسجل فيها.` : ''}`)) return;
      const { error } = await sb.from('exam_sessions').delete().eq('id', s.id);
      if (error) { alert('تعذّر الحذف: ' + error.message); return; }
      S.proctors = S.proctors.filter(x => x.session_id !== s.id);
    }
    cur.splice(+b.dataset.del, 1); S.sessions = cur; drawStep(box);
  });
  $('px-save').onclick = async () => {
    const msg = $('px-ses-msg'), cur = readSessions(box);
    if (cur.some(s => !s.exam_date)) { msg.textContent = 'حدد تاريخ كل جلسة'; msg.className = 'px-msg bad'; return; }
    const keys = cur.map(s => s.exam_date + '|' + s.slot);
    if (new Set(keys).size !== keys.length) { msg.textContent = 'يوجد يوم وفترة مكرران'; msg.className = 'px-msg bad'; return; }
    msg.textContent = 'جارٍ الحفظ...'; msg.className = 'px-msg';
    for (const s of cur) {
      const row = { exam_date: s.exam_date, slot: s.slot, start_time: s.start_time, subjects: s.subjects };
      const { error } = s.id ? await sb.from('exam_sessions').update(row).eq('id', s.id)
        : await writeWithSchool(extra => sb.from('exam_sessions').insert({ ...row, period_id: P.id, ...extra }));
      if (error) { msg.textContent = 'تعذّر الحفظ: ' + error.message; msg.className = 'px-msg bad'; return; }
    }
    await loadAll(P); drawStep(box);
    const m = box.querySelector('#px-ses-msg'); m.textContent = 'تم حفظ الجلسات'; m.className = 'px-msg ok';
  };
  $('px-per').onchange = async e => { S.cfg.per = +e.target.value; await saveCfg(); drawStep(box); };
  $('px-res').onchange = async e => { S.cfg.reserve = Math.max(0, Math.min(20, +e.target.value || 0)); await saveCfg(); drawStep(box); };
  const sp = $('px-sp'); if (sp) sp.onchange = async () => { S.cfg.special = sp.checked; await saveCfg(); drawStep(box); };
  box.querySelectorAll('[data-ex]').forEach(b => b.onclick = async () => {
    const id = b.dataset.ex, ex = new Set(S.cfg.excluded);
    if (ex.has(id)) ex.delete(id); else ex.add(id);
    S.cfg.excluded = [...ex]; await saveCfg(); drawStep(box);
  });
  $('px-gen').onclick = async () => {
    const unsaved = readSessions(box).some(s => !s.id);
    if (unsaved) { alert('احفظ الجلسات أولًا'); return; }
    if (S.proctors.length && !confirm('إعادة التوزيع تستبدل جدول الملاحظة الحالي بالكامل (ومنه تعديلاتك اليدوية). متأكد؟')) return;
    const msg = $('px-gen-msg'); msg.textContent = 'جارٍ التوزيع...'; msg.className = 'px-msg';
    const { rows, short } = distribute();
    const { error: dErr } = await sb.from('exam_proctors').delete().eq('period_id', P.id);
    if (dErr) { msg.textContent = 'تعذّر الحفظ: ' + dErr.message; msg.className = 'px-msg bad'; return; }
    if (rows.length) {
      const { error } = await writeWithSchool(extra => sb.from('exam_proctors').insert(rows.map(r => ({ ...r, ...extra }))));
      if (error) { msg.textContent = 'تعذّر الحفظ: ' + error.message; msg.className = 'px-msg bad'; return; }
    }
    await loadAll(P); drawStep(box);
    const m = box.querySelector('#px-gen-msg');
    m.textContent = short ? `وُزّع الملاحظون، لكن نقص ${short} في بعض الجلسات: قلّل المستثنين أو الاحتياط.` : 'تم توزيع الملاحظين';
    m.className = 'px-msg ' + (short ? 'bad' : 'ok');
  };
  if (!S.proctors.length) return;
  box.querySelectorAll('.px-cell').forEach(b => b.onclick = () => pickProctor(box, b));
  box.querySelectorAll('[data-rid]').forEach(b => b.onclick = async () => {
    if (!confirm(`إزالة ${nameOf((S.proctors.find(x => x.id === b.dataset.rid) || {}).profile_id)} من الاحتياط؟`)) return;
    await sb.from('exam_proctors').delete().eq('id', b.dataset.rid); await loadAll(P); drawStep(box);
  });
  box.querySelectorAll('[data-radd]').forEach(b => b.onclick = () => pickProctor(box, b, true));
  $('px-print').onclick = printMatrix;
  box.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { VIEW = b.dataset.day; drawStep(box); });
  box.querySelectorAll('[data-fp]').forEach(b => b.onclick = async () => {
    const { error } = await writeWithSchool(extra => sb.from('exam_proctors').insert({ period_id: P.id, session_id: b.dataset.fs, committee_number: null, is_special: false, role: 'reserve', profile_id: b.dataset.fp, ...extra }));
    if (error) { alert('تعذّر الإضافة: ' + error.message); return; }
    await loadAll(P); drawStep(box);
  });
  $('px-print-t').onclick = printCards;
}

/* التوزيع: الأقل نصابًا أولًا، مع تجنب تكرار اللجنة نفسها وتكرار الفترتين في اليوم نفسه */
// نطاق لجان كل مراقب: [{ sup, from, to }]، والملاحظون الثابتون: { معرف الملاحظ: معرف المراقب }
const zoneOf = c => { const z = (S.cfg.zones || []).find(z => c >= Number(z.from) && c <= Number(z.to)); return z ? z.sup : null; };
let pinned = {};
function distribute() {
  pinned = { ...(S.cfg.pinned || {}) };
  // مراقبو اللجان يتابعون لجانهم فلا يُكلَّفون بالملاحظة
  const sups = new Set((S.cfg.zones || []).map(z => z.sup));
  const pool = S.staff.filter(x => !S.cfg.excluded.includes(x.id) && !sups.has(x.id)).map(x => x.id);
  const load = new Map(pool.map(id => [id, 0])), had = new Map(pool.map(id => [id, new Set()])), dayCnt = new Map();
  const rows = []; let short = 0;
  const shuffled = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  S.sessions.forEach(s => {
    const free = new Set(shuffled(pool));
    const dk = id => dayCnt.get(s.exam_date + '|' + id) || 0;
    // الملاحظ الثابت يُكلَّف في لجان مراقبه فقط، ويُقدَّم فيها على غيره؛ والبقية يوزَّعون على كل اللجان
    const take = (key, role) => {
      let best = null, bs = Infinity;
      const zk = role === 'main' && typeof key === 'number' ? zoneOf(key) : null;
      free.forEach(id => {
        const pz = pinned[id];
        if (role === 'main' && pz && pz !== zk) return;
        const sc = load.get(id) * 10 + dk(id) * 6 + (key && had.get(id).has(key) ? 4 : 0) + (role === 'main' && pz && pz === zk ? -100000 : 0);
        if (sc < bs) { bs = sc; best = id; }
      });
      if (!best) return null;
      free.delete(best); load.set(best, load.get(best) + (role === 'reserve' ? 0.5 : 1)); dayCnt.set(s.exam_date + '|' + best, dk(best) + 1);
      if (key) had.get(best).add(key);
      return best;
    };
    // أولًا: الملاحظون الثابتون في لجان مراقبيهم، مع تدويرهم على لجان النطاق
    const filled = new Map();
    (S.cfg.zones || []).forEach(z => {
      const coms = []; for (let c = Number(z.from); c <= Number(z.to); c++) if (c >= 1 && c <= P.committee_count) coms.push(c);
      shuffled([...free].filter(id => pinned[id] === z.sup)).sort((a, b) => load.get(a) - load.get(b)).forEach(id => {
        const open = coms.filter(c => (filled.get(c) || 0) < S.cfg.per);
        if (!open.length) return;
        const fresh = open.filter(c => !had.get(id).has(c)), pick = shuffled(fresh.length ? fresh : open)[0];
        free.delete(id); load.set(id, load.get(id) + 1); dayCnt.set(s.exam_date + '|' + id, dk(id) + 1); had.get(id).add(pick);
        filled.set(pick, (filled.get(pick) || 0) + 1);
        rows.push({ period_id: P.id, session_id: s.id, committee_number: pick, is_special: false, role: 'main', profile_id: id });
      });
    });
    slots().forEach(c => {
      for (let k = c.special ? 0 : (filled.get(c.committee) || 0); k < S.cfg.per; k++) {
        const id = take(c.special ? 'sp' : c.committee, 'main');
        if (!id) { short++; continue; }
        rows.push({ period_id: P.id, session_id: s.id, committee_number: c.special ? null : c.committee, is_special: c.special, role: 'main', profile_id: id });
      }
    });
    for (let k = 0; k < (S.cfg.reserve || 0); k++) {
      const id = take(null, 'reserve');
      if (!id) { short++; continue; }
      rows.push({ period_id: P.id, session_id: s.id, committee_number: null, is_special: false, role: 'reserve', profile_id: id });
    }
  });
  return { rows, short };
}

function pickProctor(box, btn, reserve = false) {
  box.querySelector('.px-pop')?.remove();
  const sid = reserve ? btn.dataset.radd : btn.dataset.s, ck = reserve ? null : btn.dataset.c;
  const special = ck === 'sp', committee = special || reserve ? null : +ck;
  const inSes = new Set(S.proctors.filter(x => x.session_id === sid).map(x => x.profile_id));
  const cur = reserve ? [] : S.proctors.filter(x => x.session_id === sid && x.role === 'main' && x.is_special === special && (special || x.committee_number === committee));
  const ld = loadCount();
  const supIds = new Set((S.cfg.zones || []).map(z => z.sup));
  const free = S.staff.filter(x => !inSes.has(x.id) && !S.cfg.excluded.includes(x.id) && !supIds.has(x.id)).sort((a, b) => (ld.get(a.id) || 0) - (ld.get(b.id) || 0));
  const pop = document.createElement('div');
  pop.className = 'px-pop';
  pop.innerHTML = `<b>${reserve ? 'إضافة احتياط' : comLabel(committee, special)}</b>
    ${cur.map(x => `<div class="px-pop-cur"><span>${esc(nameOf(x.profile_id))}</span><button type="button" data-rm="${x.id}">إزالة</button></div>`).join('')}
    <small class="px-pop-n">المتاحون في هذه الفترة: ${free.length}</small><select id="px-pop-sel"><option value="">${reserve || !cur.length ? 'اختر معلمًا' : 'استبدال بـ...'}</option>${free.map(x => `<option value="${x.id}">${esc(x.full_name)} (${ld.get(x.id) || 0})</option>`).join('')}</select>
    <div class="px-pop-act"><button type="button" class="btn-primary" id="px-pop-ok" style="width:auto;padding:7px 14px">حفظ</button><button type="button" class="btn-secondary" id="px-pop-x" style="width:auto;padding:7px 14px">إلغاء</button></div>`;
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect();
  pop.style.top = Math.min(window.innerHeight - pop.offsetHeight - 10, r.bottom + 6) + 'px';
  pop.style.left = Math.max(10, Math.min(window.innerWidth - pop.offsetWidth - 10, r.left)) + 'px';
  const done = async () => { pop.remove(); await loadAll(P); drawStep(box); };
  pop.querySelector('#px-pop-x').onclick = () => pop.remove();
  pop.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { await sb.from('exam_proctors').delete().eq('id', b.dataset.rm); done(); });
  pop.querySelector('#px-pop-ok').onclick = async () => {
    const id = pop.querySelector('#px-pop-sel').value;
    if (!id) { pop.remove(); return; }
    let error;
    if (!reserve && cur.length >= S.cfg.per) ({ error } = await sb.from('exam_proctors').update({ profile_id: id }).eq('id', cur[cur.length - 1].id));
    else ({ error } = await writeWithSchool(extra => sb.from('exam_proctors').insert({ period_id: P.id, session_id: sid, committee_number: committee, is_special: special, role: reserve ? 'reserve' : 'main', profile_id: id, ...extra })));
    if (error) { alert('تعذّر الحفظ: ' + error.message); return; }
    done();
  };
}

/* ---------- الطباعة ---------- */
const PRINT_CSS = `@page{ size:A4 landscape; margin:8mm; } body{ font-family:Calibri, Tahoma, Arial, sans-serif; margin:0; color:#13254A; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  h1{ font-size:18px; margin:0 0 2px; } .sub{ font-size:11px; color:#4A5872; margin:0 0 8px; }
  table{ width:100%; border-collapse:collapse; } th,td{ border:1px solid #8A95A8; padding:3px 4px; font-size:10px; text-align:center; vertical-align:middle; }
  thead th{ background:#13254A; color:#fff; } tbody th{ background:#EEF2F8; white-space:nowrap; } small{ display:block; font-weight:normal; font-size:9px; }
  .res td{ background:#FDF8EC; } .cards{ display:grid; grid-template-columns:repeat(3,1fr); gap:8px; } .card{ border:1.5px solid #13254A; border-radius:8px; padding:8px; break-inside:avoid; }
  .card h2{ font-size:13px; margin:0 0 6px; border-bottom:1px solid #CBD3E1; padding-bottom:4px; } .card td,.card th{ font-size:10px; }`;
function openPrint(title, body, landscape = true) {
  const w = window.open('', '_blank'); if (!w) { alert('اسمح بالنوافذ المنبثقة للطباعة'); return; }
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}${landscape ? '' : '@page{ size:A4 portrait; }'}</style></head><body>${body}</body></html>`);
  w.document.close(); setTimeout(() => w.print(), 300);
}
function printMatrix() {
  const sl = slots(), all = S.sessions, ses = viewSessions();
  S.sessions = ses;
  try { printMatrixOf(sl); } finally { S.sessions = all; }
}
function printMatrixOf(sl) {
  const body = `<h1>جدول الملاحظة · ${esc(P.name)}</h1><p class="sub">${esc([printOrgName ? printOrgName() : '', P.academic_year, P.semester].filter(Boolean).join(' · '))}</p>
    <table><thead><tr><th>اللجنة</th>${S.sessions.map(s => `<th>${esc(dayTxt(s.exam_date))}<small>الفترة ${SLOT(s.slot)}</small></th>`).join('')}</tr></thead><tbody>
    ${sl.map(c => `<tr><th>${comLabel(c.committee, c.special)}<small>${esc(c.special ? '' : S.locs.get(c.committee) || '')}</small></th>${S.sessions.map(s => `<td>${S.proctors.filter(x => x.session_id === s.id && x.role === 'main' && x.is_special === c.special && (c.special || x.committee_number === c.committee)).map(x => esc(shortName(nameOf(x.profile_id)))).join('<br>')}</td>`).join('')}</tr>`).join('')}
    <tr class="res"><th>الاحتياط</th>${S.sessions.map(s => `<td>${S.proctors.filter(x => x.session_id === s.id && x.role === 'reserve').map(x => esc(shortName(nameOf(x.profile_id)))).join('<br>')}</td>`).join('')}</tr></tbody></table>`;
  openPrint('جدول الملاحظة', body);
}
function printCards() {
  const ids = [...new Set(S.proctors.map(x => x.profile_id))].sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ar'));
  const order = new Map(S.sessions.map((s, i) => [s.id, i]));
  const body = `<h1>بطاقات الملاحظين · ${esc(P.name)}</h1><p class="sub">قصّ البطاقة وسلّمها للمعلم</p><div class="cards">${ids.map(id => {
    const mine = S.proctors.filter(x => x.profile_id === id).sort((a, b) => order.get(a.session_id) - order.get(b.session_id));
    return `<div class="card"><h2>${esc(nameOf(id))}</h2><table><thead><tr><th>اليوم</th><th>الفترة</th><th>اللجنة</th><th>المقر</th></tr></thead><tbody>${mine.map(x => { const s = S.sessions.find(y => y.id === x.session_id) || {};
      return `<tr><td>${esc(dayTxt(s.exam_date))}</td><td>${SLOT(s.slot)}${s.start_time ? ' ' + esc(s.start_time) : ''}</td><td>${x.role === 'reserve' ? 'احتياط' : comLabel(x.committee_number, x.is_special)}</td><td>${esc(x.role === 'reserve' || x.is_special ? '' : S.locs.get(x.committee_number) || '')}</td></tr>`; }).join('')}</tbody></table></div>`;
  }).join('')}</div>`;
  openPrint('بطاقات الملاحظين', body, false);
}

/* ================= الخطوة: متابعة اللجان ================= */
let monTimer = null, monSession = null;
export async function renderMonitorStep(box, period) {
  clearInterval(monTimer);
  box.innerHTML = '<div class="tr-loading">جارٍ التحميل...</div>';
  await loadAll(period);
  if (!S.sessions.length) { box.innerHTML = '<div class="ex-empty"><b>لا توجد جلسات اختبار</b><span>أضف الجلسات ووزّع الملاحظين من خطوة «الملاحظة».</span></div>'; return; }
  const t = todayISO();
  if (!monSession || !S.sessions.some(s => s.id === monSession)) monSession = (S.sessions.find(s => s.exam_date === t) || S.sessions.find(s => s.exam_date > t) || S.sessions[S.sessions.length - 1]).id;
  await drawMonitor(box);
  monTimer = setInterval(() => { if (!document.body.contains(box) || box.offsetParent === null) { clearInterval(monTimer); return; } drawMonitor(box, true); }, 30000);
}

async function drawMonitor(box, quiet = false) {
  const s = S.sessions.find(x => x.id === monSession);
  const [{ data: chk }, { data: abs }, { data: asg }] = await Promise.all([
    scoped('exam_committee_checkins', 'committee_number, is_special, submitted_at, absent_count, submitted_by', q => q.eq('session_id', s.id)),
    scoped('exam_committee_absences', 'student_id, marked_at, students(full_name, grade_level)', q => q.eq('session_id', s.id)),
    scoped('exam_committee_assignments', 'student_id, committee_number, is_special, seat_number', q => q.eq('period_id', P.id)),
  ]);
  const where = new Map((asg || []).map(a => [a.student_id, a]));
  const total = c => (asg || []).filter(a => a.is_special === c.special && (c.special || a.committee_number === c.committee)).length;
  const sl = slots().concat(S.hasSpecial && !S.cfg.special ? [{ committee: null, special: true }] : []);
  const ck = c => (chk || []).find(x => x.is_special === c.special && (c.special || x.committee_number === c.committee));
  const absOf = c => (abs || []).filter(a => { const w = where.get(a.student_id); return w && w.is_special === c.special && (c.special || w.committee_number === c.committee); });
  const done = sl.filter(ck).length, absTotal = (abs || []).length;
  const scroll = window.scrollY;
  box.innerHTML = `<div class="mn">
    <div class="mn-ses">${S.sessions.map(x => `<button type="button" data-ses="${x.id}" class="${x.id === s.id ? 'on' : ''}"><b>${esc(dayTxt(x.exam_date))}</b><small>الفترة ${SLOT(x.slot)}</small></button>`).join('')}</div>
    <div class="mn-kpis"><div><b>${done}<small>/${sl.length}</small></b><span>لجان اعتمدت التحضير</span></div><div class="bad"><b>${absTotal}</b><span>غائب</span></div><div><b>${esc(Object.entries(s.subjects || {}).map(([g, v]) => `${GSHORT[g]}: ${v}`).join(' · ') || '—')}</b><span>المواد</span></div>
      <button type="button" class="btn-secondary" id="mn-print" style="width:auto;padding:8px 14px">طباعة كشف الغياب</button></div>
    <div class="mn-grid">${sl.map(c => { const k = ck(c), a = absOf(c), pr = S.proctors.filter(x => x.session_id === s.id && x.role === 'main' && x.is_special === c.special && (c.special || x.committee_number === c.committee));
      return `<button type="button" class="mn-c ${k ? (a.length ? 'abs' : 'ok') : 'wait'}" data-c="${c.special ? 'sp' : c.committee}">
        <span class="mn-n">${comLabel(c.committee, c.special)}</span><small>${esc(c.special ? '' : S.locs.get(c.committee) || '')}</small>
        <span class="mn-p">${pr.map(x => esc(shortName(nameOf(x.profile_id)))).join('، ') || 'بلا ملاحظ'}</span>
        <span class="mn-s">${k ? (a.length ? `${a.length} غائب من ${total(c)}` : `حضور كامل (${total(c)})`) : a.length ? `${a.length} غائب · لم يُعتمد` : 'لم يُعتمد التحضير'}</span></button>`; }).join('')}</div>
    ${absTotal ? `<div class="form-card"><h5 class="ex-sub" style="margin-top:0">الغائبون في هذه الجلسة</h5><table class="mn-abs"><thead><tr><th>الطالب</th><th>الصف</th><th>اللجنة</th><th>الجلوس</th></tr></thead><tbody>${(abs || []).map(a => { const w = where.get(a.student_id) || {}; return `<tr><td>${esc(a.students && a.students.full_name)}</td><td>${GSHORT[a.students && a.students.grade_level] || ''}</td><td>${w.is_special ? 'الخاصة' : w.committee_number || ''}</td><td>${w.seat_number || ''}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
    <p class="mn-note">تتحدث الصفحة كل 30 ثانية. المس أي لجنة لفتح كشفها وتسجيل الغياب بنفسك.</p></div>`;
  if (quiet) window.scrollTo(0, scroll);
  box.querySelectorAll('[data-ses]').forEach(b => b.onclick = () => { monSession = b.dataset.ses; drawMonitor(box); });
  box.querySelectorAll('.mn-c').forEach(b => b.onclick = () => {
    const sp = b.dataset.c === 'sp', num = sp ? null : +b.dataset.c;
    openRoster({ session: s.id, committee: num, special: sp, title: comLabel(num, sp), sub: [sp ? '' : S.locs.get(num), dayTxt(s.exam_date), 'الفترة ' + SLOT(s.slot)].filter(Boolean).join(' · '), onDone: () => drawMonitor(box) });
  });
  box.querySelector('#mn-print').onclick = () => {
    const rows = (abs || []).map(a => ({ a, w: where.get(a.student_id) || {} })).sort((x, y) => (x.w.committee_number || 999) - (y.w.committee_number || 999) || (x.w.seat_number || 0) - (y.w.seat_number || 0));
    openPrint('كشف غياب اللجان', `<h1>كشف غياب اللجان · ${esc(dayTxt(s.exam_date))} · الفترة ${SLOT(s.slot)}</h1><p class="sub">${esc(P.name)} · ${esc(Object.entries(s.subjects || {}).map(([g, v]) => `${GSHORT[g]}: ${v}`).join(' · '))}</p>
      <table><thead><tr><th>م</th><th>اسم الطالب</th><th>الصف</th><th>اللجنة</th><th>رقم الجلوس</th></tr></thead><tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td><td style="text-align:right">${esc(r.a.students && r.a.students.full_name)}</td><td>${GSHORT[r.a.students && r.a.students.grade_level] || ''} متوسط</td><td>${r.w.is_special ? 'الخاصة' : r.w.committee_number || ''}</td><td>${r.w.seat_number || ''}</td></tr>`).join('') || '<tr><td colspan="5">لا يوجد غياب</td></tr>'}</tbody></table>
      <p class="sub" style="margin-top:14px">لجان لم تعتمد التحضير: ${sl.filter(c => !ck(c)).map(c => comLabel(c.committee, c.special)).join('، ') || 'لا يوجد'}</p>`, false);
  };
}
