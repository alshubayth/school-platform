/* =========================================================================
 * مكتبة الاختبارات: نماذج الإجابة وأوراق الأسئلة في جدول واحد
 * تعديل المادة والصف والنوع مباشرة، وحفظ كل التعديلات مرة واحدة،
 * وفتح المحرر الكامل في لوحة جانبية دون مغادرة المكتبة.
 * ========================================================================= */
import { sb, currentUserId, currentProfile, gradeLabels, ASSET_VERSION } from './core.js';
import { fetchSavedKeys } from './answer-sheet.js';
import { EXAM_KINDS, kindLabel, dateLine, loadGradingOpen, saveGradingOpen } from './exam-kinds.js';

const $ = id => document.getElementById(id);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GRADES = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
const GSHORT = { first_intermediate: 'أول', second_intermediate: 'ثاني', third_intermediate: 'ثالث' };
const isManager = () => ['admin', 'deputy', 'owner'].includes(currentProfile && currentProfile.role);
const NAFES = 'نافس';

const L = { open: null, rows: [], drafts: new Map(), names: new Map(), f: { q: '', type: 'all', grade: '' }, qp: null, subjects: [] };

const qpMod = () => import('./question-paper.js?v=' + ASSET_VERSION);
const autoKeyTitle = (subject, grade) => `اختبار ${subject === NAFES ? 'نافس' : subject}${grade ? ' - ' + (gradeLabels[grade] || grade) : ''}`;
const qCount = n => (n === 1 ? 'سؤال واحد' : n === 2 ? 'سؤالان' : n >= 3 && n <= 10 ? `${n} أسئلة` : `${n} سؤالًا`);

async function load() {
  const qp = L.qp = await qpMod();
  L.subjects = qp.SUBJECTS || [];
  const [keysRes, papersRes, open] = await Promise.all([fetchSavedKeys(), qp.fetchPapers(), loadGradingOpen()]);
  L.open = open;
  const mgr = isManager();
  const keys = (keysRes.data || []).map(k => ({
    type: 'key', id: k.id, raw: k, title: k.title || 'نموذج إجابة', subject: k.subject || '', grade_level: k.grade_level || '',
    exam_kind: k.exam_kind || '', created_by: k.created_by, created_at: k.created_at, date: k.updated_at,
    info: `نموذج إجابة · ${qCount(k.questions || 0)}${k.essay_total ? ' + مقالي' : ''}`, printed: 0,
  }));
  const papers = (papersRes.data || []).filter(p => !(p.settings && p.settings.mergedInto)).map(p => {
    const mcq = (p.questions || []).length, ess = ((p.settings || {}).essays || []).length;
    return {
      type: 'paper', id: p.id, raw: p, title: p.title || 'ورقة أسئلة', subject: p.subject || '', grade_level: p.grade_level || '',
      exam_kind: p.exam_kind || '', created_by: p.created_by, created_at: p.created_at, date: p.updated_at,
      info: `ورقة أسئلة · ${qCount(mcq)}${ess ? ' + مقالي' : ''}${(p.settings && p.settings.ld && (p.settings.ld.questions || []).length) ? ' · فيها نموذج صعوبات' : ''}`,
      printed: Object.keys(p.perms || {}).length,
    };
  });
  // المعلم يرى اختباراته فقط، والإدارة ترى الكل
  L.rows = [...keys, ...papers].filter(r => mgr || r.created_by === currentUserId);
  const ids = [...new Set(L.rows.map(r => r.created_by).filter(id => id && !L.names.has(id)))];
  if (ids.length) { const { data } = await sb.from('profiles').select('id, full_name').in('id', ids); (data || []).forEach(x => L.names.set(x.id, x.full_name)); }
  // التعديلات غير المحفوظة لصف حُذف تُهمل
  [...L.drafts.keys()].forEach(id => { if (!L.rows.some(r => r.id === id)) L.drafts.delete(id); });
}

const canEditRow = r => isManager() || r.created_by === currentUserId;
const val = (r, f) => { const d = L.drafts.get(r.id); return d && f in d ? d[f] : r[f]; };
function setDraft(r, f, v) {
  const d = { ...(L.drafts.get(r.id) || {}) };
  if (v === r[f]) delete d[f]; else d[f] = v;
  if (Object.keys(d).length) L.drafts.set(r.id, d); else L.drafts.delete(r.id);
}
const shortName = id => { const n = String(L.names.get(id) || '').trim().split(/\s+/); return n.length > 1 ? `${n[0]} ${n[n.length - 1]}` : (n[0] || 'الإدارة'); };

function filtered() {
  const q = L.f.q.trim();
  return L.rows.filter(r => (L.f.type === 'all' || (L.f.type === 'nokind' ? !val(r, 'exam_kind') && r.subject !== NAFES : r.type === L.f.type))
    && (!L.f.grade || val(r, 'grade_level') === L.f.grade)
    && (!q || [r.title, r.subject, L.names.get(r.created_by)].some(x => String(x || '').includes(q))))
    .sort((a, b) => GRADES.indexOf(val(a, 'grade_level')) - GRADES.indexOf(val(b, 'grade_level')) || String(val(a, 'subject')).localeCompare(String(val(b, 'subject')), 'ar') || String(b.date || '').localeCompare(String(a.date || '')));
}

function subjOpts(cur) {
  const list = cur && !L.subjects.includes(cur) ? [...L.subjects, cur] : L.subjects;
  return `<option value="">—</option>${list.map(s => `<option value="${esc(s)}"${s === cur ? ' selected' : ''}>${esc(s)}</option>`).join('')}`;
}

function rowHtml(r) {
  const ed = canEditRow(r), dirty = L.drafts.has(r.id), nafes = r.subject === NAFES || r.exam_kind === 'nafes';
  const g = val(r, 'grade_level'), k = val(r, 'exam_kind'), s = val(r, 'subject');
  const dis = ed ? '' : ' disabled';
  return `<div class="xl-row${dirty ? ' dirty' : ''}" data-id="${esc(r.id)}">
    <div class="xl-t"><span class="xl-ic ${r.type}" aria-hidden="true">${r.type === 'key' ? '✓' : '؟'}</span><div><b>${esc(r.title)}</b><small>${esc(r.info)}${r.printed ? ` · مطبوعة لـ ${r.printed} طالب` : ''}</small></div></div>
    <div class="xl-c"><span class="xl-lbl">المادة</span>${nafes ? '<span class="xl-fixed">نافس</span>' : `<select data-f="subject"${dis}>${subjOpts(s)}</select>`}</div>
    <div class="xl-c"><span class="xl-lbl">الصف</span><select data-f="grade_level"${dis}><option value="">—</option>${GRADES.map(x => `<option value="${x}"${g === x ? ' selected' : ''}>${GSHORT[x]} متوسط</option>`).join('')}</select></div>
    <div class="xl-c"><span class="xl-lbl">النوع</span>${nafes ? '<span class="xl-fixed k-nafes">نافس</span>' : `<select data-f="exam_kind" class="${k ? 'k-' + esc(k) : 'nokind'}"${dis}><option value="">— اختر —</option>${EXAM_KINDS.map(([v, t]) => `<option value="${v}"${k === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`}</div>
    <div class="xl-c xl-who"><span class="xl-lbl">المعلم</span>${esc(shortName(r.created_by))}<small>${esc(dateLine(r.created_at, r.date))}</small></div>
    <div class="xl-act">${dirty ? '<span class="xl-mod">معدّل</span>' : ''}<button type="button" class="xl-open">${ed ? 'فتح' : 'عرض'}</button></div>
  </div>`;
}

function draw() {
  const root = $('xl-root'); if (!root) return;
  const list = filtered();
  const n = t => L.rows.filter(r => t === 'all' || (t === 'nokind' ? !val(r, 'exam_kind') && r.subject !== NAFES : r.type === t)).length;
  root.innerHTML = `
    ${isManager() ? `<div class="xl-gate">
      <div class="xl-gate-h"><b>🔓 التصحيح المتاح للمعلمين</b><small>الفترة المغلقة لا تظهر اختباراتها للمعلمين في التصحيح بالجوال، وتبقى متاحة للإدارة. الاختبار بلا نوع يبقى متاحًا.</small></div>
      <div class="xl-gate-k">${EXAM_KINDS.map(([v, t]) => { const on = !L.open || L.open.has(v); return `<button type="button" class="xl-gk${on ? ' on' : ''}" data-k="${v}" aria-pressed="${on}"><i>${on ? '✓' : '🔒'}</i>${t}<small>${on ? 'متاح' : 'مغلق'}</small></button>`; }).join('')}<span id="xl-gate-st" class="xl-gate-st"></span></div>
    </div>` : ''}
    <div class="xl-top">
      <input type="search" id="xl-q" class="xl-search" placeholder="ابحث بالعنوان أو المادة أو المعلم" value="${esc(L.f.q)}">
      <div class="xl-chips">${[['all', 'الكل'], ['key', 'نماذج الإجابة'], ['paper', 'أوراق الأسئلة'], ['nokind', 'بلا نوع']].map(([k, t]) => `<button type="button" data-t="${k}" class="${L.f.type === k ? 'on' : ''}${k === 'nokind' ? ' warn' : ''}">${t} <i>${n(k)}</i></button>`).join('')}</div>
      <select id="xl-g" class="xl-gsel"><option value="">كل الصفوف</option>${GRADES.map(g => `<option value="${g}"${L.f.grade === g ? ' selected' : ''}>${GSHORT[g]} متوسط</option>`).join('')}</select>
    </div>
    <div class="xl-table">
      <div class="xl-head"><span>الاختبار</span><span>المادة</span><span>الصف</span><span>النوع</span><span>المعلم</span><span></span></div>
      ${list.map(rowHtml).join('') || '<div class="xl-empty">لا توجد اختبارات مطابقة.</div>'}
    </div>
    <div class="xl-bar${L.drafts.size ? ' on' : ''}" role="status">
      <span class="xl-bar-ic" aria-hidden="true">💾</span>
      <span class="xl-bar-t">${L.drafts.size === 1 ? 'تعديل واحد غير محفوظ' : L.drafts.size === 2 ? 'تعديلان غير محفوظين' : L.drafts.size ? L.drafts.size + ' تعديلات غير محفوظة' : 'لا توجد تعديلات'}</span>
      <span id="xl-msg" class="xl-msg"></span>
      <button type="button" id="xl-undo" class="xl-undo">تراجع</button>
      <button type="button" id="xl-save" class="xl-save">حفظ الكل</button>
    </div>`;
  $('xl-q').oninput = e => { L.f.q = e.target.value; const pos = e.target.selectionStart; draw(); const q = $('xl-q'); q.focus(); q.setSelectionRange(pos, pos); };
  $('xl-g').onchange = e => { L.f.grade = e.target.value; draw(); };
  root.querySelectorAll('.xl-chips button').forEach(b => b.onclick = () => { L.f.type = b.dataset.t; draw(); });
  root.querySelectorAll('.xl-row').forEach(el => {
    const r = L.rows.find(x => x.id === el.dataset.id); if (!r) return;
    el.querySelectorAll('select[data-f]').forEach(s => s.onchange = () => { setDraft(r, s.dataset.f, s.value); draw(); });
    el.querySelector('.xl-open').onclick = () => openDrawer(r);
  });
  $('xl-undo').onclick = () => { L.drafts.clear(); draw(); };
  root.querySelectorAll('.xl-gk').forEach(b => b.onclick = async () => {
    const set = new Set(L.open || EXAM_KINDS.map(k => k[0]));
    if (set.has(b.dataset.k)) set.delete(b.dataset.k); else set.add(b.dataset.k);
    const prev = L.open; L.open = set; draw();
    const { error } = await saveGradingOpen(set);
    const st = $('xl-gate-st');
    if (error) { L.open = prev; draw(); const s2 = $('xl-gate-st'); if (s2) { s2.textContent = 'تعذّر الحفظ: ' + error.message; s2.className = 'xl-gate-st err'; } }
    else if (st) { st.textContent = `تم: ${kindLabel(b.dataset.k)} ${set.has(b.dataset.k) ? 'متاح للتصحيح' : 'مغلق أمام المعلمين'} ✓`; st.className = 'xl-gate-st ok'; }
  });
  $('xl-save').onclick = saveAll;
}

async function saveAll() {
  if (!L.drafts.size) return;
  const items = [...L.drafts.entries()].map(([id, ch]) => ({ r: L.rows.find(x => x.id === id), ch })).filter(x => x.r);
  // تغيير مادة أو صف ورقة مطبوعة يربك ربط الأوراق بالطلاب
  const risky = items.filter(({ r, ch }) => r.printed && ('subject' in ch || 'grade_level' in ch));
  if (risky.length && !confirm(`تنبيه: ${risky.map(x => `«${x.r.title}»`).join('، ')} ${risky.length === 1 ? 'مطبوعة' : 'مطبوعة'} للطلاب، وتغيير المادة أو الصف قد يجعل الأوراق المطبوعة لا تُصحَّح تصحيحًا سليمًا.\nأكمل الحفظ؟`)) return;
  const btn = $('xl-save'); btn.disabled = true; $('xl-msg').textContent = 'جارٍ الحفظ...';
  let ok = 0; const fails = [];
  for (const { r, ch } of items) {
    let res;
    if (r.type === 'key') {
      const patch = { ...ch, updated_at: new Date().toISOString() };
      if ('exam_kind' in patch) patch.exam_kind = patch.exam_kind || null;
      const ns = val(r, 'subject'), ng = val(r, 'grade_level');
      if (('subject' in ch || 'grade_level' in ch) && r.title === autoKeyTitle(r.subject, r.grade_level)) patch.title = autoKeyTitle(ns, ng);
      if ('grade_level' in ch && r.raw.sections) patch.sections = null;
      res = await sb.from('answer_keys').update(patch).eq('id', r.id).select('id').maybeSingle();
    } else {
      const c = { ...ch }; if ('exam_kind' in c) c.exam_kind = c.exam_kind || null;
      if ('subject' in c) c.subject = c.subject || null;
      if ('grade_level' in c) c.grade_level = c.grade_level || null;
      res = await sb.from('exam_papers').update(L.qp.paperMetaPatch(r.raw, c)).eq('id', r.id).select('id').maybeSingle();
    }
    if (res.error || !res.data) fails.push(r.title); else { ok++; L.drafts.delete(r.id); }
  }
  await load(); draw();
  $('xl-msg').textContent = fails.length ? `تعذّر حفظ: ${fails.join('، ')}` : `تم حفظ ${ok === 1 ? 'تعديل واحد' : ok === 2 ? 'تعديلين' : ok + ' تعديلات'} ✓`;
  $('xl-msg').className = 'xl-msg ' + (fails.length ? 'err' : 'ok');
  const bar = document.querySelector('.xl-bar'); if (bar) bar.classList.add('on');
  setTimeout(() => { const b = document.querySelector('.xl-bar'); if (b && !L.drafts.size) b.classList.remove('on'); }, 2600);
}

/* ---------- لوحة المحرر الجانبية ---------- */
let drawer = null;
async function openDrawer(r) {
  if (drawer) return;
  const host = r.type === 'key' ? $('er-mode-sheet') : $('er-mode-paper');
  if (!host) return;
  const ov = document.createElement('div');
  ov.className = 'xl-dw-ov';
  ov.innerHTML = `<aside class="xl-dw" role="dialog" aria-modal="true" aria-label="تحرير الاختبار">
    <header class="xl-dw-h"><div><small>${r.type === 'key' ? 'نموذج إجابة' : 'ورقة أسئلة'}</small><b>${esc(r.title)}</b></div><button type="button" class="xl-dw-x">✓ تم، الرجوع إلى المكتبة</button></header>
    <div class="xl-dw-b"></div></aside>`;
  document.body.appendChild(ov);
  document.body.classList.add('xl-lock');
  const body = ov.querySelector('.xl-dw-b');
  const home = { parent: host.parentNode, next: host.nextSibling };
  body.appendChild(host); host.classList.remove('hidden');
  drawer = { ov, host, home };
  ov.querySelector('.xl-dw-x').onclick = closeDrawer;
  ov.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
  if (r.type === 'key') { const m = await import('./answer-sheet.js'); await m.openKeyById(r.id); }
  else { await L.qp.openPaperById(r.id); }
}
async function closeDrawer() {
  if (!drawer) return;
  const { ov, host, home } = drawer;
  // ورقة أسئلة فيها تعديلات غير محفوظة: نستأذن قبل الإغلاق
  const st = document.getElementById('qp-status');
  const unsaved = host.id === 'er-mode-paper' && st && /غير محفوظة/.test(st.textContent || '');
  if (unsaved && !confirm('توجد تعديلات غير محفوظة في الورقة. هل تريد الرجوع دون حفظ؟')) return;
  home.parent.insertBefore(host, home.next); host.classList.add('hidden');
  ov.remove(); document.body.classList.remove('xl-lock'); drawer = null;
  await load(); draw();
}

export async function renderExamLibrary() {
  const root = $('xl-root'); if (!root) return;
  if (!L.rows.length) root.innerHTML = '<div class="tr-loading">جارٍ تحميل الاختبارات...</div>';
  try { await load(); } catch (e) { root.innerHTML = `<div class="error-msg" style="display:block;">تعذّر التحميل: ${esc(e.message)}</div>`; return; }
  draw();
}
