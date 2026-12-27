/* =========================================================================
 * نواقص الرصد
 * تُرسلها أداة مُدار من «تقرير حالة الرصد» في نور: كل طالب له خانة فارغة أو غائب أو غاش أو صفر،
 * مع أعمدة المادة كما هي في نور. المعلم يعبّئ نواقص طلابه (درجة، أو تأكيد الحالة)،
 * ثم تسحبها الأداة وترصدها في نور وتعلّمها «رُصدت». الإدارة ترى الكل ونسبة الإنجاز وتطبع التقرير.
 * ========================================================================= */
import { sb, currentUserId, currentProfile, currentSchoolId, backToTiles, gradeLabels, printOrgName, officialFrame, OFFICIAL_CSS, readScopedBySchool, writeWithSchool, ASSET_VERSION } from './core.js';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PERIODS = [['فترة أولى', 'الفترة الأولى', 'p1'], ['فترة ثانية', 'الفترة الثانية', 'p2'], ['نهاية فصل', 'نهاية الفصل', 'p3']];
const pLabel = p => (PERIODS.find(x => x[0] === p) || [p, p])[1];
const pCls = p => (PERIODS.find(x => x[0] === p) || [0, 0, 'p3'])[2];
const ABS = { 2: 'غائب', 3: 'غاش', 4: 'صفر' };
const GRADES = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
const GFULL = { first_intermediate: 'الأول المتوسط', second_intermediate: 'الثاني المتوسط', third_intermediate: 'الثالث المتوسط' };
const isManager = () => currentProfile && ['admin', 'deputy', 'owner'].includes(currentProfile.role);

const S = { rows: [], period: null, grade: '', subject: '', q: '', showDone: false, sched: [], scope: null, busy: new Set(), viewer: false, all: true, raw: [] };
// يرى نواقص المدرسة كاملة: الإدارة، أو معلم مُنح صلاحية الاطلاع واختار «كل المدرسة»
const seesAll = () => isManager() || (S.viewer && S.all);

/* ---------- حالة الخانة ---------- */
// تُرجع: posted | done-num | done-confirm | open (ناقصة لم تُعبّأ)
function cellState(r, c) {
  if (!c.gap) return 'ok';
  if ((r.posted || {})[c.k]) return 'posted';
  const f = (r.fills || {})[c.k];
  if (!f) return 'open';
  return f.v === 'confirm' ? 'done-confirm' : 'done-num';
}
function rowStats(r) {
  const o = { gaps: 0, open: 0, num: 0, confirm: 0, posted: 0 };
  (r.cols || []).forEach(c => { const s = cellState(r, c); if (s === 'ok') return; o.gaps++; if (s === 'open') o.open++; else if (s === 'done-num') o.num++; else if (s === 'done-confirm') o.confirm++; else o.posted++; });
  return o;
}
const addStats = (a, b) => { Object.keys(b).forEach(k => { a[k] = (a[k] || 0) + b[k]; }); return a; };
const pct = s => s.gaps ? Math.round(((s.gaps - s.open) / s.gaps) * 100) : 100;

/* ---------- تحميل ---------- */
async function loadAll() {
  const out = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await sb.from('grade_gaps').select('id, year_label, sem_label, period, grade_level, class_section, subject, student_nid, student_name, cols, fills, posted, pushed_at')
      .eq('school_id', currentSchoolId).is('resolved_at', null).order('subject').order('grade_level').order('class_section').order('student_name').range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
async function loadSched() {
  const { data } = await sb.from('class_schedules').select('grade_level, class_section, subject_name, teacher_name, teacher_id').eq('school_id', currentSchoolId);
  return data || [];
}

let subjectMatches = () => false;
function teacherOf(g) {
  const names = [...new Set(S.sched.filter(x => x.grade_level === g.grade_level && String(x.class_section) === String(g.class_section) && subjectMatches(x.subject_name, g.subject)).map(x => x.teacher_name).filter(Boolean))];
  return names.join('، ');
}
// يحق له التعبئة: الإدارة، أو معلم المادة في هذا الفصل (صلاحية الاطلاع للعرض فقط، والخادم يمنع غير ذلك أيضًا)
function mine(r) {
  if (isManager()) return true;
  if (!S.scope) return false;
  return (S.scope.lessons || []).some(l => l.grade === r.grade_level && String(l.section) === String(r.class_section) && subjectMatches(l.subject, r.subject));
}

/* ---------- صلاحية الاطلاع على كامل النواقص (للعرض فقط) ---------- */
async function loadViewers() {
  const { data, error } = await readScopedBySchool(sc => { let q = sb.from('school_settings').select('value').eq('key', 'grade_gaps_viewers'); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q.maybeSingle(); });
  if (error) throw error;
  return Array.isArray(data && data.value && data.value.ids) ? data.value.ids : [];
}
async function setViewer(id, on) {
  const ids = new Set(await loadViewers()); // نقرأ الأحدث قبل الحفظ حتى لا يُمحى تعديل مسؤول آخر
  if (on) ids.add(id); else ids.delete(id);
  const { error } = await writeWithSchool(extra => sb.from('school_settings').upsert({ key: 'grade_gaps_viewers', value: { ids: [...ids] }, updated_at: new Date().toISOString(), ...extra }, { onConflict: 'school_id,key' }));
  if (error) throw error;
}
async function openViewers() {
  let ov = $('gg-perm-ov');
  if (!ov) { ov = document.createElement('div'); ov.id = 'gg-perm-ov'; ov.className = 'av-perm-ov'; document.body.appendChild(ov); }
  const close = () => ov.classList.add('hidden');
  const show = inner => {
    ov.innerHTML = `<div class="av-perm" role="dialog" aria-label="صلاحية الاطلاع على نواقص الرصد"><div class="av-perm-h"><b>صلاحية الاطلاع على نواقص الرصد</b><button type="button" class="av-perm-x" aria-label="إغلاق">✕</button></div>${inner}</div>`;
    ov.querySelector('.av-perm-x').onclick = close;
  };
  show('<div class="tr-loading">جارٍ التحميل...</div>');
  ov.classList.remove('hidden');
  ov.onclick = e => { if (e.target === ov) close(); };
  try {
    const [{ data: staff, error }, ids] = await Promise.all([
      sb.from('profiles').select('id, full_name').eq('role', 'teacher').eq('school_id', currentSchoolId).order('full_name'), loadViewers()]);
    if (error) throw error;
    const on = new Set(ids);
    const label = v => v ? 'يطّلع على الجميع' : 'طلابه فقط';
    const list = (staff || []).slice().sort((a, b) => (on.has(b.id) - on.has(a.id)) || String(a.full_name).localeCompare(String(b.full_name), 'ar'));
    show(`<p class="av-perm-d">الموظف الممنوح هذه الصلاحية يطّلع على نواقص الرصد في المدرسة كاملة ويطبع تقريرها، للعرض فقط. ويبقى له تعبئة درجات طلابه وحدهم. المدير والوكيل يطّلعان على الجميع دون منح.</p>
      <input type="search" class="gg-perm-q" placeholder="بحث باسم الموظف" aria-label="بحث باسم الموظف">
      <ul class="av-perm-list cv-perm-list gg-perm-list">${list.map(d => `<li><b>${esc(d.full_name)}</b><label class="cv-switch"><input type="checkbox" data-pid="${esc(d.id)}" ${on.has(d.id) ? 'checked' : ''} /><span></span><em>${label(on.has(d.id))}</em></label></li>`).join('') || '<li class="empty">لا يوجد معلمون مسجّلون في المدرسة</li>'}</ul>`);
    ov.querySelector('.gg-perm-q').oninput = e => { const q = e.target.value.trim(); ov.querySelectorAll('.gg-perm-list li').forEach(li => { li.style.display = !q || li.textContent.includes(q) ? '' : 'none'; }); };
    let chain = Promise.resolve(); // الحفظ بالتتابع حتى لا يتعارض تعديلان سريعان
    ov.querySelectorAll('input[data-pid]').forEach(cb => cb.onchange = () => {
      cb.disabled = true;
      chain = chain.then(() => setViewer(cb.dataset.pid, cb.checked))
        .catch(err => { cb.checked = !cb.checked; alert('تعذر حفظ الصلاحية: ' + err.message); })
        .then(() => { cb.disabled = false; cb.closest('label').querySelector('em').textContent = label(cb.checked); });
    });
  } catch (err) { show(`<p class="av-perm-err">تعذر تحميل الصلاحيات: ${esc(err.message)}</p>`); }
}

function applyScope() {
  S.rows = seesAll() ? S.raw : S.raw.filter(mine);
  const periods = [...new Set(S.rows.map(r => r.period))];
  if (!S.period || !periods.includes(S.period)) {
    // الفترة الافتراضية: آخر فترة أُرسلت نواقصها
    const latest = S.rows.slice().sort((a, b) => String(b.pushed_at).localeCompare(String(a.pushed_at)))[0];
    S.period = latest ? latest.period : PERIODS[0][0];
  }
}

export async function loadGradeGapsModule() {
  const root = $('gg-root');
  const back = $('back-to-tiles-gg'); if (back) back.onclick = () => backToTiles();
  root.innerHTML = '<div class="gg-empty">جارٍ تحميل نواقص الرصد…</div>';
  try {
    const ts = await import('./teacher-scope.js?v=' + ASSET_VERSION);
    subjectMatches = ts.subjectMatches;
    const [rows, sched, scope, viewers] = await Promise.all([loadAll(), loadSched(), isManager() ? null : ts.myTeachingScope(), isManager() ? [] : loadViewers().catch(() => [])]);
    S.sched = sched; S.scope = scope; S.raw = rows; S.viewer = viewers.includes(currentUserId);
    applyScope();
    render();
  } catch (e) { root.innerHTML = `<div class="gg-empty err">تعذّر التحميل: ${esc(e.message)}</div>`; }
}

/* ---------- العرض ---------- */
function viewRows() {
  const q = S.q.trim();
  return S.rows.filter(r => r.period === S.period && (!S.grade || r.grade_level === S.grade) && (!S.subject || r.subject === S.subject)
    && (!q || String(r.student_name || '').includes(q) || String(r.student_nid).includes(q)));
}
function groupsOf(rows) {
  const m = new Map();
  rows.forEach(r => {
    const k = `${r.subject}|${r.grade_level}|${r.class_section ?? ''}`;
    if (!m.has(k)) m.set(k, { key: k, subject: r.subject, grade_level: r.grade_level, class_section: r.class_section, period: r.period, rows: [] });
    m.get(k).rows.push(r);
  });
  const arr = [...m.values()];
  arr.forEach(g => { g.stats = g.rows.reduce((a, r) => addStats(a, rowStats(r)), {}); g.teacher = teacherOf(g); });
  return arr.sort((a, b) => a.subject.localeCompare(b.subject, 'ar') || GRADES.indexOf(a.grade_level) - GRADES.indexOf(b.grade_level) || (a.class_section || 99) - (b.class_section || 99));
}

function render() {
  const root = $('gg-root');
  const inPeriod = S.rows.filter(r => r.period === S.period);
  const subjects = [...new Set(inPeriod.filter(r => !S.grade || r.grade_level === S.grade).map(r => r.subject))].sort((a, b) => a.localeCompare(b, 'ar'));
  if (S.subject && !subjects.includes(S.subject)) S.subject = '';
  const rows = viewRows();
  const tot = rows.reduce((a, r) => addStats(a, rowStats(r)), { gaps: 0, open: 0, num: 0, confirm: 0, posted: 0 });
  const groups = groupsOf(rows).filter(g => S.showDone || g.stats.open);
  const doneGroups = groupsOf(rows).filter(g => !g.stats.open).length;
  const pc = pct(tot);

  root.innerHTML = `<div class="gg">
    <div class="gg-top">
      <div class="gg-periods" role="tablist" aria-label="الفترة">${PERIODS.map(([v, t, c]) => { const n = S.rows.filter(r => r.period === v).reduce((a, r) => a + rowStats(r).open, 0); const has = S.rows.some(r => r.period === v);
        return `<button type="button" role="tab" class="gg-p ${c} ${S.period === v ? 'on' : ''}" data-period="${esc(v)}" aria-selected="${S.period === v}" ${has || !seesAll() ? '' : 'disabled'}><span>${t}</span><small>${has ? (n ? n + ' خانة ناقصة' : 'مكتملة') : (seesAll() ? 'لم تُرسل' : 'لا توجد لديك نواقص')}</small></button>`; }).join('')}</div>
      ${isManager() ? `<button type="button" class="btn-secondary gg-print" id="gg-perm">صلاحية الاطلاع</button>` : ''}
      ${S.viewer && !isManager() ? `<div class="gg-scope" role="group" aria-label="نطاق العرض"><button type="button" data-all="1" class="${S.all ? 'on' : ''}" aria-pressed="${S.all}">كل المدرسة</button><button type="button" data-all="" class="${S.all ? '' : 'on'}" aria-pressed="${!S.all}">طلابي</button></div>` : ''}
      ${seesAll() ? `<button type="button" class="btn-secondary gg-print" id="gg-print">طباعة التقرير</button>` : ''}
    </div>
    <div class="gg-hero ${pCls(S.period)}">
      <div class="gg-ring" style="--p:${pc}"><b>${pc}%</b><small>أُنجز</small></div>
      <div class="gg-hero-t">
        <span class="gg-ptag">${esc(pLabel(S.period))}</span>
        <h3>${seesAll() ? 'نواقص الرصد في المدرسة' : 'نواقص رصد طلابي'}</h3>
        <div class="gg-nums">
          <span><b>${tot.open}</b> متبقية</span><span><b>${tot.num}</b> درجة معبّأة</span><span><b>${tot.confirm}</b> حالة مؤكدة</span><span><b>${tot.posted}</b> رُصدت في نور</span>
        </div>
      </div>
    </div>
    <div class="gg-filters">
      <select id="gg-grade" aria-label="الصف"><option value="">كل الصفوف</option>${GRADES.filter(g => inPeriod.some(r => r.grade_level === g)).map(g => `<option value="${g}" ${S.grade === g ? 'selected' : ''}>${esc(GFULL[g])}</option>`).join('')}</select>
      <select id="gg-subj" aria-label="المادة"><option value="">كل المواد</option>${subjects.map(s => `<option ${S.subject === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
      <input type="search" id="gg-q" placeholder="بحث باسم الطالب أو الهوية" value="${esc(S.q)}">
      <label class="gg-chk"><input type="checkbox" id="gg-done" ${S.showDone ? 'checked' : ''}> إظهار المكتمل${doneGroups ? ` (${doneGroups})` : ''}</label>
    </div>
    ${seesAll() && !S.subject ? teacherBoard(rows) : ''}
    ${groups.length ? groups.map(groupCard).join('') : `<div class="gg-empty">${S.rows.length && (seesAll() || inPeriod.length) ? (tot.gaps ? (seesAll() ? 'كل النواقص في هذا العرض مكتملة.' : 'أكملت كل نواقصك في هذه الفترة.') : 'لا توجد نواقص في هذا العرض.') : (seesAll() ? 'لم تُرسل نواقص بعد. من أداة مُدار في نور افتح «تقرير حالة الرصد» ثم اضغط «إرسال النواقص إلى مُدار».' : `لا توجد لديك نواقص في «${esc(pLabel(S.period))}».`)}</div>`}
  </div>`;
  bind();
}

function teacherBoard(rows) {
  const m = new Map();
  groupsOf(rows).forEach(g => {
    const t = g.teacher || 'غير مسند في الجدول';
    const o = m.get(t) || { t, subjects: new Set(), st: { gaps: 0, open: 0, num: 0, confirm: 0, posted: 0 } };
    o.subjects.add(g.subject); addStats(o.st, g.stats); m.set(t, o);
  });
  const list = [...m.values()].filter(o => o.st.gaps).sort((a, b) => b.st.open - a.st.open);
  if (!list.length) return '';
  return `<details class="gg-board" ${list.length <= 12 ? 'open' : ''}><summary>الإنجاز حسب المعلم <small>${list.length} معلمًا</small></summary>
    <div class="gg-board-list">${list.map(o => { const p = pct(o.st); return `<div class="gg-bt ${o.st.open ? '' : 'full'}"><div class="gg-bt-n"><b>${esc(o.t)}</b><small>${esc([...o.subjects].join('، '))}</small></div>
      <div class="gg-bar"><i style="width:${p}%"></i></div><span class="gg-bt-p">${o.st.open ? `${o.st.open} متبقية` : 'مكتمل'}</span></div>`; }).join('')}</div></details>`;
}

function groupCard(g) {
  const cols = [];
  g.rows.forEach(r => (r.cols || []).forEach(c => { if (!cols.some(x => x.k === c.k)) cols.push(c); }));
  const p = pct(g.stats);
  return `<section class="gg-card" data-gk="${esc(g.key)}">
    <header class="gg-ch">
      <span class="gg-ptag sm ${pCls(g.period)}">${esc(pLabel(g.period))}</span>
      <div class="gg-ch-t"><b>${esc(g.subject)}</b><small>${esc(GFULL[g.grade_level] || g.grade_level)} / ${g.class_section ? 'فصل ' + esc(g.class_section) : 'فصل غير محدد'}${g.teacher ? ' — ' + esc(g.teacher) : ''}</small></div>
      <div class="gg-ch-p"><div class="gg-bar"><i style="width:${p}%"></i></div><small>${g.stats.open ? `${g.stats.open} من ${g.stats.gaps} متبقية` : 'مكتمل'}</small></div>
    </header>
    <div class="gg-tw"><table class="gg-t">
      <thead><tr><th class="gg-st">الطالب</th>${cols.map(c => `<th>${esc(c.n)}<small>من ${esc(c.max)}</small></th>`).join('')}</tr></thead>
      <tbody>${g.rows.map(r => `<tr>${`<td class="gg-st"><b>${esc(r.student_name)}</b><small>${esc(r.student_nid)}</small></td>`}${cols.map(c => { const cc = (r.cols || []).find(x => x.k === c.k); return cc ? cellHtml(r, cc) : '<td class="gg-na">—</td>'; }).join('')}</tr>`).join('')}</tbody>
    </table></div>
  </section>`;
}

function cellHtml(r, c) {
  const s = cellState(r, c);
  const id = `${r.id}|${c.k}`;
  if (s === 'ok') return `<td class="gg-ok">${esc(c.v)}</td>`;
  const f = (r.fills || {})[c.k];
  const by = f && f.by_name ? ` title="${esc(f.by_name)}"` : '';
  const absTxt = ABS[c.a];
  const tag = absTxt ? `<span class="gg-abs a${esc(c.a)}">${absTxt} في نور</span>` : '';
  if (s === 'posted') return `<td class="gg-cell posted"${by}>${tag}<span class="gg-val">${f && f.v !== 'confirm' ? esc(f.v) : (absTxt || '')}</span><span class="gg-pill ok">رُصدت في نور</span></td>`;
  const busy = S.busy.has(id) ? ' busy' : '';
  if (!mine(r)) return `<td class="gg-cell ${s === 'open' ? 'open' : 'done'}"${by}>${tag}${s === 'open' ? '<span class="gg-pill wait">لم تُعبّأ</span>' : s === 'done-confirm' ? '<span class="gg-pill conf">الحالة مؤكدة</span>' : `<span class="gg-val">${esc(f.v)}</span><span class="gg-pill fill">معبّأة</span>`}</td>`;
  if (s === 'done-confirm') return `<td class="gg-cell done${busy}"${by}>${tag}<span class="gg-pill conf">الحالة مؤكدة</span><button type="button" class="gg-mini" data-clear="${esc(id)}">تراجع</button></td>`;
  const val = s === 'done-num' ? f.v : '';
  return `<td class="gg-cell ${s === 'done-num' ? 'done' : 'open'}${busy}"${by}>${tag}
    <input type="text" inputmode="decimal" autocomplete="off" class="gg-in" data-cell="${esc(id)}" data-max="${esc(c.max)}" value="${esc(val)}" placeholder="درجة" aria-label="${esc(c.n)} — ${esc(r.student_name)}">
    ${absTxt && s === 'open' ? `<button type="button" class="gg-mini" data-confirm="${esc(id)}">تأكيد ${absTxt}</button>` : ''}</td>`;
}

/* ---------- الحفظ ---------- */
async function saveCell(id, value, el) {
  const [rid, ...rest] = id.split('|'); const key = rest.join('|');
  const r = S.rows.find(x => x.id === rid); if (!r) return;
  const td = el && el.closest('td');
  S.busy.add(id); if (td) td.classList.add('busy');
  const { data, error } = await sb.rpc('grade_gaps_fill', { p_id: rid, p_key: key, p_value: value });
  S.busy.delete(id);
  if (error) {
    if (td) { td.classList.remove('busy'); td.classList.add('bad'); td.setAttribute('data-err', error.message); }
    return;
  }
  r.fills = data || {};
  if (el && el.matches('input')) { // إدخال درجة: تحديث في مكانه حتى لا ينتقل التركيز
    if (td) { td.classList.remove('busy', 'bad', 'open', 'done'); td.classList.add(value ? 'done' : 'open'); td.removeAttribute('data-err'); }
    refreshCounts();
  } else render();
}
function refreshCounts() {
  const rows = viewRows();
  const tot = rows.reduce((a, r) => addStats(a, rowStats(r)), { gaps: 0, open: 0, num: 0, confirm: 0, posted: 0 });
  const nums = document.querySelector('#gg-root .gg-nums');
  if (nums) nums.innerHTML = `<span><b>${tot.open}</b> متبقية</span><span><b>${tot.num}</b> درجة معبّأة</span><span><b>${tot.confirm}</b> حالة مؤكدة</span><span><b>${tot.posted}</b> رُصدت في نور</span>`;
  const ring = document.querySelector('#gg-root .gg-ring'); if (ring) { ring.style.setProperty('--p', pct(tot)); ring.querySelector('b').textContent = pct(tot) + '%'; }
  groupsOf(rows).forEach(g => {
    const card = document.querySelector(`#gg-root .gg-card[data-gk="${CSS.escape(g.key)}"]`); if (!card) return;
    card.querySelector('.gg-ch-p i').style.width = pct(g.stats) + '%';
    card.querySelector('.gg-ch-p small').textContent = g.stats.open ? `${g.stats.open} من ${g.stats.gaps} متبقية` : 'مكتمل';
  });
}

function bind() {
  const root = $('gg-root');
  root.querySelectorAll('[data-period]').forEach(b => b.onclick = () => { S.period = b.dataset.period; S.grade = ''; S.subject = ''; render(); });
  $('gg-grade').onchange = e => { S.grade = e.target.value; render(); };
  $('gg-subj').onchange = e => { S.subject = e.target.value; render(); };
  let t; $('gg-q').oninput = e => { clearTimeout(t); t = setTimeout(() => { S.q = e.target.value; render(); const q = $('gg-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 250); };
  $('gg-done').onchange = e => { S.showDone = e.target.checked; render(); };
  const pr = $('gg-print'); if (pr) pr.onclick = printReport;
  const pm = $('gg-perm'); if (pm) pm.onclick = openViewers;
  root.querySelectorAll('.gg-scope button').forEach(b => b.onclick = () => { S.all = !!b.dataset.all; S.grade = ''; S.subject = ''; applyScope(); render(); });
  root.querySelectorAll('input.gg-in').forEach(inp => {
    const commit = () => {
      const v = inp.value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫,]/g, '.').trim();
      const td = inp.closest('td');
      if (v !== '' && (!/^\d+(\.\d{1,2})?$/.test(v) || Number(v) > Number(inp.dataset.max))) { td.classList.add('bad'); td.setAttribute('data-err', `من 0 إلى ${inp.dataset.max}`); return; }
      const [rid, ...rest] = inp.dataset.cell.split('|'); const r = S.rows.find(x => x.id === rid); const f = r && (r.fills || {})[rest.join('|')];
      if ((f ? String(f.v) : '') === v) { td.classList.remove('bad'); return; }
      saveCell(inp.dataset.cell, v, inp);
    };
    inp.addEventListener('change', commit);
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return; e.preventDefault();
      const all = [...root.querySelectorAll('input.gg-in')]; const nx = all[all.indexOf(inp) + 1];
      commit(); if (nx) nx.focus();
    });
  });
  root.querySelectorAll('[data-confirm]').forEach(b => b.onclick = () => saveCell(b.dataset.confirm, 'confirm', b));
  root.querySelectorAll('[data-clear]').forEach(b => b.onclick = () => saveCell(b.dataset.clear, '', b));
}

/* ---------- التقرير المطبوع ---------- */
function printReport() {
  const rows = viewRows();
  const groups = groupsOf(rows);
  const tot = rows.reduce((a, r) => addStats(a, rowStats(r)), { gaps: 0, open: 0, num: 0, confirm: 0, posted: 0 });
  const byT = new Map();
  groups.forEach(g => { const k = g.teacher || 'غير مسند في الجدول'; const o = byT.get(k) || []; o.push(g); byT.set(k, o); });
  const meta = rows[0] ? [rows[0].year_label, rows[0].sem_label].filter(Boolean).join(' — ') : '';
  const body = `<div class="ttl"><h1>تقرير نواقص الرصد — ${esc(pLabel(S.period))}</h1><div class="sub">${esc([meta, S.grade ? GFULL[S.grade] : '', S.subject].filter(Boolean).join(' — '))}</div></div>
    <div class="kpis"><div><b>${tot.gaps}</b><span>خانة ناقصة</span></div><div><b>${tot.num}</b><span>درجة معبّأة</span></div><div><b>${tot.confirm}</b><span>حالة مؤكدة</span></div><div><b>${tot.posted}</b><span>رُصدت في نور</span></div><div class="${tot.open ? 'bad' : ''}"><b>${tot.open}</b><span>متبقية</span></div><div><b>${pct(tot)}%</b><span>نسبة الإنجاز</span></div></div>
    <table class="rp"><thead><tr><th>المعلم</th><th>المادة</th><th>الصف / الفصل</th><th>الناقص</th><th>معبّأ</th><th>مؤكد</th><th>رُصد</th><th>المتبقي</th><th>الإنجاز</th></tr></thead><tbody>
    ${[...byT.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ar')).map(([t, gs]) => gs.map((g, i) => `<tr>${i === 0 ? `<td rowspan="${gs.length}" class="tn">${esc(t)}</td>` : ''}<td>${esc(g.subject)}</td><td>${esc(gradeLabels[g.grade_level] || g.grade_level)} / ${esc(g.class_section || '—')}</td><td>${g.stats.gaps}</td><td>${g.stats.num}</td><td>${g.stats.confirm}</td><td>${g.stats.posted}</td><td class="${g.stats.open ? 'bad' : ''}">${g.stats.open}</td><td>${pct(g.stats)}%</td></tr>`).join('')).join('')}
    </tbody></table>
    ${tot.open ? `<h2>الطلاب المتبقية نواقصهم</h2><table class="rp"><thead><tr><th>المادة</th><th>الصف / الفصل</th><th>الطالب</th><th>الخانات المتبقية</th></tr></thead><tbody>
      ${groups.flatMap(g => g.rows.filter(r => rowStats(r).open).map(r => `<tr><td>${esc(g.subject)}</td><td>${esc(gradeLabels[g.grade_level] || '')} / ${esc(g.class_section || '—')}</td><td>${esc(r.student_name)}</td><td>${esc((r.cols || []).filter(c => cellState(r, c) === 'open').map(c => c.n + (ABS[c.a] ? ` (${ABS[c.a]})` : '')).join('، '))}</td></tr>`)).join('')}</tbody></table>` : ''}
    <div class="foot">طُبع من منصة مُدار — ${new Date().toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })}</div>`;
  const css = `${OFFICIAL_CSS} @page{ size:A4 portrait; margin:12mm; } body{ font-family:Tajawal, Tahoma, Arial, sans-serif; color:#13233F; margin:0; }
    .ttl{ text-align:center; margin:4px 0 12px; } .ttl h1{ font-size:18px; margin:0 0 4px; } .ttl .sub{ font-size:12px; color:#5A6475; }
    .kpis{ display:grid; grid-template-columns:repeat(6,1fr); gap:6px; margin:0 0 14px; } .kpis div{ border:1px solid #D9E0EA; border-radius:8px; padding:7px; text-align:center; } .kpis b{ display:block; font-size:17px; } .kpis span{ font-size:10.5px; color:#5A6475; } .kpis .bad b{ color:#B42318; }
    h2{ font-size:14px; margin:16px 0 6px; } table.rp{ width:100%; border-collapse:collapse; font-size:11px; } table.rp th{ background:#EEF2F7; } table.rp th, table.rp td{ border:1px solid #D9E0EA; padding:5px 6px; text-align:center; } table.rp td.tn{ font-weight:700; background:#FAFBFD; } table.rp td.bad{ color:#B42318; font-weight:700; }
    table.rp tr{ break-inside:avoid; } .foot{ margin-top:14px; font-size:10px; color:#8A94A6; text-align:center; }`;
  const w = window.open('', '_blank'); if (!w) { alert('اسمح بالنوافذ المنبثقة للطباعة'); return; }
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>تقرير نواقص الرصد</title><style>${css}</style></head><body>${officialFrame(body, [printOrgName(), meta])}</body></html>`);
  w.document.close(); setTimeout(() => w.print(), 400);
}
