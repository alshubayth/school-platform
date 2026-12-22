/* =========================================================================
 * التصحيح بكاميرا الجوال (مساند للسكانر / Remark)
 *
 * المعلم (أو الإدارة) يختار مفتاح الاختبار المحفوظ، ويصوّر أوراق الطلاب: المنصة تلقى علامات الزوايا
 * وتقرأ الباركود (رقم الهوية) والفقاعات، ويراجع النتيجة ويحفظها. كل ورقة تنحفظ بجدول exam_scans،
 * والتقرير (exam_reports) ينبني منها بنفس صيغة تقارير Remark عشان كل التحليلات تشتغل.
 * المعلم يشوف تقاريره هو بس (RLS)، والإدارة تشوف الكل ومن صحح.
 * ========================================================================= */
import { sb, currentUserId, currentProfile, currentSchoolId, readScopedBySchool, writeWithSchool, gradeLabels, ASSET_VERSION } from './core.js';
import { fetchSavedKeys, sheetGeometry, PAGE, itemKinds, TF_LETTERS } from './answer-sheet.js';
import { grayFromImageData, findMarkInRegion, locateSheet, readSheet, readBarcode, rectifyToCanvas } from './omr.js';
import { computeExamStats, gradeWithModels, rawFromIdx, canonSubject, canonGrade } from './exam-reports.js';
import { kindLabel, reportTypeOf, dateLine, loadGradingOpen, isGradingOpen } from './exam-kinds.js';
import { loadPdfJs } from './lib-loader.js';

const AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const EN = ['A', 'B', 'C', 'D', 'E', 'F'];
const KEY_ID = '0000000000';
const MODEL_A = 'أ', MODEL_B = 'ب';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = id => document.getElementById(id);
const normAr = s => String(s || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();

const S = {
  keys: [], key: null, geo: null, report: null, scans: new Map(), students: [], byId: new Map(),
  queue: [], cam: null, opts: {}, busy: false, names: new Map(), roles: new Map(),
};

/* ---------- تحميل ---------- */
export async function openOmrPanel(opts = {}) {
  S.opts = opts;
  const root = $('omr-root');
  root.innerHTML = '<div class="placeholder" style="padding:20px;"><p>جارٍ التحميل...</p></div>';
  const [keysRes] = await Promise.all([fetchSavedKeys(), loadStudents()]);
  if (keysRes.error) { root.innerHTML = `<div class="omr-err">${esc(keysRes.error)}</div>`; return; }
  S.keys = keysRes.data.filter(k => k.questions > 0 || k.essay_total > 0).concat(await loadPaperKeys());
  // اسم المعلم لكل اختبار حتى تتميّز الأوراق المتشابهة في العنوان
  const ids = [...new Set(S.keys.map(k => k.created_by).filter(id => id && !S.names.has(id)))];
  if (ids.length) { const { data: ps } = await sb.from('profiles').select('id, full_name, role').in('id', ids); (ps || []).forEach(x => { S.names.set(x.id, x.full_name); S.roles.set(x.id, x.role); }); }
  // المعلم يرى اختباراته، وما أعدّته الإدارة لمادته وصفه، وأوراق الأسئلة المنشورة المشتركة لمادته وصفه
  if (currentProfile && currentProfile.role === 'teacher') {
    let sc = null;
    try { const ts = await import('./teacher-scope.js?v=' + ASSET_VERSION); sc = await ts.myTeachingScope(); sc.match = ts.subjectMatches; } catch (e) { sc = null; }
    S.keys = S.keys.filter(k => {
      if (k.created_by === currentUserId) return true;
      const r = S.roles.get(k.created_by);
      // اختبارات المعلمين الآخرين لا تظهر؛ وما أعدّته الإدارة (أو حساب لا يُقرأ دوره مثل المالك) يظهر حسب المادة والفصول
      // ورقة أسئلة منشورة أعدّها زميل لمادة وصف يدرّسه المعلم: اختبار مشترك للصف، فيظهر له ليصحّح فصوله
      const sharedPaper = r === 'teacher' && k.isPaper && k.paper && k.paper.published_at;
      if (!k.created_by || (r === 'teacher' && !sharedPaper) || !sc || !k.subject) return false;
      // اختبارات نافس مشتركة لكل معلمي الصف
      // اختبارات نافس للإدارة فقط
      if (k.exam_kind === 'nafes' || k.subject === 'نافس') return false;
      // صفوف النموذج وفصوله المحددة (إن وُجدت)، ويظهر للمعلم إذا كان يدرّس أحد هذه الفصول
      const ks = k.sections && typeof k.sections === 'object' && !Array.isArray(k.sections) ? k.sections : {};
      const kg = Array.isArray(ks.grades) && ks.grades.length ? ks.grades : (k.grade_level ? [k.grade_level] : null);
      const kc = Array.isArray(ks.classes) && ks.classes.length ? ks.classes.map(Number) : (Array.isArray(k.sections) && k.sections.length ? k.sections.map(Number) : null);
      const mine = (sc.lessons || []).filter(c => sc.match(c.subject, k.subject));
      if (sharedPaper) return mine.some(c => kg && kg.includes(c.grade)) || (sc.subjGrades || []).some(t => sc.match(t.subject, k.subject) && kg && kg.includes(t.grade));
      if (mine.length) return mine.some(c => (!kg || kg.includes(c.grade)) && (!kc || kc.includes(Number(c.section))));
      // بلا جدول للمادة: نعتمد على تخصصات المعلم (المادة والصف)
      return (sc.subjGrades || []).some(t => sc.match(t.subject, k.subject) && (!kg || kg.includes(t.grade)));
    });
  }
  // الفترات المغلقة من الإدارة لا تظهر للمعلم، وتظهر للإدارة بعلامة «مغلق للمعلمين»
  S.openKinds = await loadGradingOpen();
  if (currentProfile && currentProfile.role === 'teacher') S.keys = S.keys.filter(k => isGradingOpen(k.exam_kind, S.openKinds));
  renderPanel();
  const want = opts.keyId || (S.key && S.key.id);
  if (want && S.keys.some(k => k.id === want)) { $('omr-key').value = want; await selectKey(want); $('omr-pick').innerHTML = pickTriggerHtml(); }
}

// أوراق الأسئلة مع التظليل المطبوعة من المنصة: تُصحَّح بالكاميرا مثل ورقة الإجابة، وكل طالب بترتيب ورقته
async function loadPaperKeys() {
  try {
    const qp = await import('./question-paper.js?v=' + ASSET_VERSION);
    const { data } = await qp.fetchPapers({ shared: true });
    const out = [];
    (data || []).filter(p => Object.keys(p.perms || {}).length && (p.questions || []).length).forEach(p => {
      out.push(mk(p));
      // نموذج صعوبات التعلم: خيار مستقل بمفتاحه وتقريره
      const lp = qp.ldPaperOf(p);
      if (lp && Object.values(p.perms || {}).some(x => x && x.m === 'ld')) {
        const sp = qp.paperScanSpec(lp);
        const prev = sp.zone ? qp.paperScanSpec({ ...lp, settings: { ...lp.settings, zone: false } }) : null;
        out.push({ id: p.settings.ld.id, isPaper: true, isLd: true, paper: lp, spec: sp, alt: null, prev, title: (p.title || 'ورقة أسئلة') + ' — نموذج صعوبات التعلم', subject: p.subject, grade_level: p.grade_level, size: 'A4', questions: sp.n, choices: sp.slots,
          lang: sp.lang, essay_total: sp.essayAll || 0, tf_count: sp.tfCount, tf_first: sp.tfFirst, answers: [], created_by: p.created_by, exam_kind: p.exam_kind || null, created_at: p.created_at, updated_at: p.updated_at });
      }
    });
    return out;
    function mk(p) {
      const spec = qp.paperScanSpec(p);
      // الورقة قد تكون طُبعت بالشبكة الأخرى (متكيفة/ثابتة): تُجرَّب الشبكتان عند القراءة ويُؤخذ الأوضح
      const fits = spec.n <= 10 && p.questions.every(q => q.type === 'tf' || (q.options || []).length <= 3);
      const alt = spec.mode === 'fixed' ? qp.paperScanSpec(p, 'auto') : (fits ? qp.paperScanSpec(p, 'fixed') : null);
      // منطقة التصحيح: الأوراق المطبوعة قبلها تبقى على زوايا الصفحة، فتُجرَّب أيضًا
      const prev = spec.zone ? qp.paperScanSpec({ ...p, settings: { ...p.settings, zone: false } }) : null;
      return { id: p.id, isPaper: true, paper: p, spec, alt, prev, title: p.title || 'ورقة أسئلة', subject: p.subject, grade_level: p.grade_level, size: 'A4', questions: spec.n, choices: spec.slots,
        lang: spec.lang, essay_total: spec.essayAll || 0, tf_count: spec.tfCount, tf_first: spec.tfFirst, answers: [], created_by: p.created_by, exam_kind: p.exam_kind || null, created_at: p.created_at, updated_at: p.updated_at };
    }
  } catch (e) { return []; }
}
// خريطة ورقة الطالب، بشرط أن تكون من النموذج المختار (الرئيسي أو الصعوبات)
const rawPerm = it => { const k = S.key; if (!k || !k.isPaper || !it || !it.student) return null; return (k.paper.perms || {})[String(it.student.national_id).trim()] || null; };
const permOf = it => { const pm = rawPerm(it); return pm && (pm.m === 'ld') === !!S.key.isLd ? pm : null; };
const permMsg = it => { const pm = rawPerm(it); if (!pm) return 'لم تُطبع لهذا الطالب ورقة أسئلة من المنصة، فلا يمكن تصحيح ورقته. اختر الطالب صاحب الورقة.'; return pm.m === 'ld' ? 'ورقة هذا الطالب من «نموذج صعوبات التعلم». اختر الاختبار نفسه بعنوان «— نموذج صعوبات التعلم» لتصحيحها.' : 'ورقة هذا الطالب من النموذج الرئيسي، لا من نموذج صعوبات التعلم. اختر الاختبار بعنوانه الأصلي لتصحيحها.'; };
// أعلى درجة للأسئلة الموضوعية (ورقة الأسئلة قد تحمل درجات مختلفة للأسئلة)
const mcMax = k => (k.isPaper ? k.spec.points.reduce((a, b) => a + b, 0) : k.questions);

async function loadStudents() {
  if (S.students.length) return;
  const { data } = await readScopedBySchool(scoped => {
    let q = sb.from('students').select('full_name, national_id, grade_level, class_section');
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q;
  });
  S.students = (data || []).filter(s => s.national_id);
  S.byId = new Map(S.students.map(s => [String(s.national_id).trim(), s]));
  // المعلم يختار من طلاب فصوله بس (الباركود يتعرف على أي طالب بالمدرسة)
  S.pickable = S.students;
  if (currentProfile && currentProfile.role === 'teacher') {
    try {
      const { myTeachingScope, inMyClasses } = await import('./teacher-scope.js?v=' + ASSET_VERSION);
      const sc = await myTeachingScope();
      const mine = S.students.filter(s => inMyClasses(sc, s.grade_level, s.class_section));
      if (mine.length) S.pickable = mine;
    } catch (e) { /* نخلي الكل */ }
  }
}

function keyOpts(k) {
  const m = k.models && k.models.mode ? k.models : null;
  return { size: k.size || 'A4', questions: k.questions, choices: k.choices, lang: k.lang || 'ar', essayTotal: k.essay_total || 0, modelsOn: !!m, modelBubble: !!(m && m.assign === 'bubble'), tf: k.tf_count || 0, tfFirst: k.tf_first !== false };
}

/* ---------- لوحة اختيار الاختبار والأوراق المصححة ---------- */
function renderPanel() {
  const root = $('omr-root');
  if (!S.keys.length) {
    root.innerHTML = `<div class="ex-empty"><b>لا توجد مفاتيح إجابة محفوظة ولا أوراق أسئلة مطبوعة</b><span>يتطلب التصحيح بالجوال حفظ مفتاح الاختبار من «ورقة الإجابة والمفتاح»، أو طباعة «ورقة أسئلة مع التظليل» للطلاب${currentProfile && currentProfile.role === 'teacher' ? ' - يمكنك إعداده من تبويب «ورقة الإجابة والمفتاح» أو طلبه من الإدارة' : ''}.</span></div>`;
    return;
  }
  root.innerHTML = `
    <div class="form-card omr-card">
      <div class="omr-head">
        <span class="omr-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3.2"/></svg></span>
        <div><b>التصحيح بكاميرا الجوال</b><span>خيار مساند للماسح الضوئي: صوّر ورقة الطالب لتقرأ المنصة الباركود والإجابات وتُظهر التقرير</span></div>
      </div>
      <span class="omr-lbl">الاختبار</span>
      <input type="hidden" id="omr-key" value="">
      <button type="button" id="omr-pick" class="omr-pick">${pickTriggerHtml()}</button>
      <div id="omr-key-info" class="omr-key-info"></div>
      <div class="omr-actions hidden" id="omr-actions">
        <button type="button" class="btn-primary" id="omr-start">📷 ابدأ التصحيح بالكاميرا</button>
        <label class="btn-secondary omr-file-btn">📸 صورة بكاميرا الجوال<input type="file" id="omr-shot" accept="image/*" capture="environment" hidden></label>
        <label class="btn-secondary omr-file-btn">🖼 صور أو PDF من الجهاز<input type="file" id="omr-files" accept="image/*,application/pdf,.pdf" multiple hidden></label>
        <button type="button" class="btn-secondary omr-manual-btn" id="omr-manual">✍️ إدخال ورقة يدويًا</button>
      </div>
      <div class="omr-tips">
        <b>«ابدأ التصحيح»</b> أسرع (يلتقط الأوراق تلقائيًا ورقة تلو الأخرى)، و<b>«صورة بكاميرا الجوال»</b> أدق لأنها بدقة الكاميرا الكاملة - استخدمها إذا لم يُقرأ الباركود.<br>
        <b>للحصول على قراءة دقيقة:</b> صوّر الورقة كاملة بحيث تظهر <b>المربعات السوداء الأربع</b> بالزوايا، على سطح مستوٍ وبإضاءة جيدة بدون ظل على الورقة.
        يمكنك تصوير ورقة A4 بالعرض (طالبان) كاملة قبل القص، فتُقرأ الورقتان معًا.<br>
        <b>ورقة الأسئلة مع التظليل:</b> صوّر الصفحة التي فيها «نموذج الإجابة» وحدها (بعد قص ورقة A3)، ويُصحَّح كل طالب وفق ترتيب ورقته.
      </div>
    </div>
    <div id="omr-scans"></div>`;
  $('omr-pick').addEventListener('click', openPicker);
  $('omr-start').addEventListener('click', openCamera);
  $('omr-manual').addEventListener('click', () => {
    if (!S.key) return;
    const n = S.key.questions;
    openReview([{ student: null, barcode: null, manual: true, answers: Array(n).fill(-1), auto: Array(n).fill(-1), unsure: Array(n).fill(false), essay: null, model: null, modelUnsure: false, thumb: null }]);
  });
  $('omr-files').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; processFiles(f); });
  $('omr-shot').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; processFiles(f); });
}

/* ---------- اختيار الاختبار: بطاقات بدل القائمة المنسدلة ---------- */
const PK_GRADES = [['first_intermediate', 'أول', 'الأول المتوسط'], ['second_intermediate', 'ثاني', 'الثاني المتوسط'], ['third_intermediate', 'ثالث', 'الثالث المتوسط']];
const pkGrade = g => PK_GRADES.find(x => x[0] === g) || null;
const pkTitle = k => String(k.title || '').replace(/ — نموذج صعوبات التعلم$/, '');
const pkWhen = k => new Date(k.updated_at || k.created_at || 0).getTime();
const pkQ = k => { const n = k.questions || 0; const w = n === 1 ? 'سؤال واحد' : n === 2 ? 'سؤالان' : n <= 10 ? `${n} أسئلة` : `${n} سؤالًا`; return w + (k.essay_total ? ' + مقالي' : ''); };
function pkAvatar(k) { const g = pkGrade(k.grade_level); return `<span class="omr-pk-av ${g ? g[0].split('_')[0] : 'none'}">${g ? g[1] : '—'}<small>${g ? 'متوسط' : 'صف'}</small></span>`; }
function pkBadges(k) {
  const kd = k.exam_kind || (k.subject === 'نافس' ? 'nafes' : '');
  const closed = S.openKinds && !isGradingOpen(k.exam_kind, S.openKinds);
  return `${kd ? `<span class="omr-pk-b kind k-${esc(kd)}">${esc(kindLabel(kd))}</span>` : ''}${closed ? '<span class="omr-pk-b closed">🔒 مغلق للمعلمين</span>' : ''}<span class="omr-pk-b ${k.isPaper ? 'paper' : 'sheet'}">${k.isPaper ? 'ورقة أسئلة' : 'ورقة إجابة'}</span>${k.isLd ? '<span class="omr-pk-b ld">صعوبات التعلم</span>' : ''}<span class="omr-pk-b n">${pkQ(k)}</span>`;
}
function pickTriggerHtml() {
  const k = S.key;
  if (!k) return `<span class="omr-pk-empty"><b>اختر الاختبار للتصحيح</b><small>${S.keys.length} ${S.keys.length === 1 ? 'اختبار متاح' : 'اختبارات متاحة'} لك</small></span><span class="omr-pk-chev" aria-hidden="true">▾</span>`;
  const g = pkGrade(k.grade_level), t = S.names.get(k.created_by) || (k.created_by && k.created_by !== currentUserId ? 'الإدارة' : '');
  return `${pkAvatar(k)}<span class="omr-pk-main"><b>${esc(k.subject ? k.subject + ' · ' : '')}${esc(pkTitle(k))}</b><small>${[g ? g[2] : '', t || '', dateLine(k.created_at, k.updated_at)].filter(Boolean).map(esc).join(' · ')}</small><span class="omr-pk-bs">${pkBadges(k)}</span></span><span class="omr-pk-change">تغيير</span>`;
}
function openPicker() {
  const ov = document.createElement('div');
  ov.className = 'omr-pk-ov';
  const present = PK_GRADES.filter(g => S.keys.some(k => k.grade_level === g[0]));
  const st = { q: '', g: S.key && S.key.grade_level && present.some(x => x[0] === S.key.grade_level) ? 'all' : 'all' };
  ov.innerHTML = `<div class="omr-pk-sheet" role="dialog" aria-modal="true" aria-label="اختيار الاختبار">
    <div class="omr-pk-grip" aria-hidden="true"></div>
    <div class="omr-pk-top"><b>اختر الاختبار</b><button type="button" class="omr-pk-x" aria-label="إغلاق">✕</button></div>
    <input type="search" class="omr-pk-search" placeholder="ابحث بالمادة أو العنوان أو اسم المعلم">
    <div class="omr-pk-chips"><button type="button" data-g="all" class="on">الكل</button>${present.map(g => `<button type="button" data-g="${g[0]}">${g[1]} متوسط</button>`).join('')}</div>
    <div class="omr-pk-list"></div>
  </div>`;
  document.body.appendChild(ov);
  document.body.classList.add('omr-pk-lock');
  const list = ov.querySelector('.omr-pk-list');
  const draw = () => {
    const q = normQ(st.q);
    const match = k => (st.g === 'all' || k.grade_level === st.g) && (!q || normQ([k.subject, k.title, S.names.get(k.created_by)].join(' ')).includes(q));
    const groups = [...PK_GRADES.slice().reverse().map(g => [g[0], g[2]]), ['', 'بلا صف محدد']];
    const html = groups.map(([g, label]) => {
      const ks = S.keys.filter(k => (g ? k.grade_level === g : !pkGrade(k.grade_level)) && match(k)).sort((a, b) => pkWhen(b) - pkWhen(a));
      if (!ks.length) return '';
      return `<div class="omr-pk-gh">${label}<span>${ks.length}</span></div>` + ks.map(k => {
        const on = S.key && S.key.id === k.id, t = S.names.get(k.created_by) || (k.created_by && k.created_by !== currentUserId ? 'الإدارة' : '');
        return `<button type="button" class="omr-pk-card${on ? ' on' : ''}" data-id="${esc(k.id)}">${pkAvatar(k)}<span class="omr-pk-main"><b>${esc(k.subject ? k.subject + ' · ' : '')}${esc(pkTitle(k))}</b><small>${[t || '', dateLine(k.created_at, k.updated_at)].filter(Boolean).map(esc).join(' · ')}</small><span class="omr-pk-bs">${pkBadges(k)}</span></span>${on ? '<span class="omr-pk-tick" aria-hidden="true">✓</span>' : ''}</button>`;
      }).join('');
    }).join('');
    list.innerHTML = html || '<div class="omr-pk-none">لا توجد اختبارات مطابقة للبحث.</div>';
  };
  const close = () => { ov.remove(); document.body.classList.remove('omr-pk-lock'); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  ov.querySelector('.omr-pk-x').addEventListener('click', close);
  ov.querySelector('.omr-pk-search').addEventListener('input', e => { st.q = e.target.value; draw(); });
  ov.querySelectorAll('.omr-pk-chips button').forEach(b => b.addEventListener('click', () => {
    st.g = b.dataset.g; ov.querySelectorAll('.omr-pk-chips button').forEach(x => x.classList.toggle('on', x === b)); draw();
  }));
  list.addEventListener('click', async e => {
    const c = e.target.closest('.omr-pk-card'); if (!c) return;
    close();
    $('omr-key').value = c.dataset.id;
    await selectKey(c.dataset.id);
    $('omr-pick').innerHTML = pickTriggerHtml();
  });
  draw();
  if (window.matchMedia('(min-width: 700px)').matches) ov.querySelector('.omr-pk-search').focus();
}
const normQ = t => String(t || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ًٌٍَُِّْـ]/g, '').trim();

async function selectKey(id) {
  S.key = S.keys.find(k => k.id === id) || null;
  S.report = null; S.scans = new Map();
  $('omr-actions').classList.toggle('hidden', !S.key);
  const info = $('omr-key-info');
  if (!S.key) { info.innerHTML = ''; $('omr-scans').innerHTML = ''; return; }
  const k = S.key, o = keyOpts(k);
  try { S.geo = k.isPaper ? k.spec.geo : sheetGeometry(o); } catch (e) { info.innerHTML = `<span class="omr-err">${esc(e.message)}</span>`; $('omr-actions').classList.add('hidden'); return; }
  const missing = k.isPaper ? k.paper.questions.filter(q => q.answer == null).length : (k.answers || []).slice(0, k.questions).filter(v => v == null).length + Math.max(0, k.questions - (k.answers || []).length);
  info.innerHTML = [
    k.isPaper ? `<i>${k.isLd ? 'نموذج صعوبات التعلم' : 'ورقة أسئلة مع التظليل'} · عدد الطلاب المطبوعة لهم: ${Object.values(k.paper.perms || {}).filter(x => x && (x.m === 'ld') === !!k.isLd).length}</i>` : `<i>${PAGE[o.size] ? esc(PAGE[o.size].label) : esc(o.size)}</i>`, `<i>${k.questions} سؤال × ${k.choices} خيارات</i>`,
    k.essay_total ? `<i>مقالي من ${k.essay_total}</i>` : '', o.modelsOn ? `<i>نموذجين (${o.modelBubble ? 'الطالب يظلّل نموذجه' : 'موزّعة من المنصة'})</i>` : '',
    (() => {
      const sc = k.sections && typeof k.sections === 'object' && !Array.isArray(k.sections) ? k.sections : null;
      if (sc && sc.grades === null) return '<i>جميع المراحل</i>';
      const gs = sc && Array.isArray(sc.grades) ? sc.grades : (k.grade_level ? [k.grade_level] : []);
      const cl = sc && Array.isArray(sc.classes) ? sc.classes : (Array.isArray(k.sections) ? k.sections : null);
      return gs.length ? `<i>${gs.map(g => esc(gradeLabels[g] || g)).join('، ')}${cl && cl.length ? ' · فصل ' + esc(cl.join('، ')) : ''}</i>` : '';
    })(),
    missing ? `<b class="omr-warn">المفتاح ناقص ${missing} إجابة</b>` : '',
  ].filter(Boolean).join('');
  await loadScans();
}

async function loadScans() {
  const box = $('omr-scans');
  box.innerHTML = '';
  // تقرير واحد للاختبار يشترك فيه كل من يصحح؛ المعلم يرى في قائمته أوراق طلابه التي صححها
  const { data: rep0, error } = await sb.rpc('camera_report_for_key', { p_key: S.key.id });
  const reps = rep0 ? [rep0] : [];
  if (error) {
    box.innerHTML = `<div class="omr-err">${/source|key_id|exam_scans|schema cache|does not exist/i.test(error.message || '') ? 'التصحيح بالجوال يحتاج تشغيل ملف sql/omr_camera.sql في قاعدة البيانات أولًا' : esc(error.message)}</div>`;
    $('omr-actions').classList.add('hidden');
    return;
  }
  S.report = reps && reps[0] ? reps[0] : null;
  if (S.report) {
    const e2 = await refreshScans();
    if (e2) { box.innerHTML = `<div class="omr-err">${esc(e2)}</div>`; return; }
  }
  renderScans();
}

async function refreshScans() {
  if (!S.report) return null;
  const { data, error } = await sb.rpc('camera_report_scans', { p_report: S.report.id });
  if (error) return error.message;
  S.scans = new Map((data || []).map(s => [s.national_id, s]));
  return null;
}
const isTeacher = () => !!(currentProfile && currentProfile.role === 'teacher');
// ما يُعرض في قائمة الأوراق: المعلم يرى ما صححه هو، والإدارة ترى كل أوراق الاختبار
const myScans = () => [...S.scans.values()].filter(s => !isTeacher() || s.scanned_by === currentUserId);

function totalOf(k) { return mcMax(k) + (k.essay_total || 0); }
function scoreText(s) {
  const k = S.key;
  const mc = s.score != null ? s.score : 0;
  return k.essay_total ? `${fmt(mc + (Number(s.essay) || 0))} / ${fmt(totalOf(k))}` : `${fmt(mc)} / ${fmt(mcMax(k))}`;
}
const fmt = n => (Math.round(n * 10) / 10).toString();

function renderScans() {
  const box = $('omr-scans');
  if (!S.key) { box.innerHTML = ''; return; }
  const list = myScans().sort((a, b) => String(b.scanned_at).localeCompare(String(a.scanned_at)));
  const bySec = {};
  list.forEach(s => { const k = (gradeLabels[s.grade_level] || s.grade_level || '') + ' ' + (s.class_section || ''); bySec[k] = (bySec[k] || 0) + 1; });
  box.innerHTML = `
    <div class="form-card omr-card">
      <div class="omr-scans-head">
        <h4>الأوراق المصححة <span class="omr-count">${list.length}</span></h4>
        ${S.report ? `<button type="button" class="btn-secondary" id="omr-open-report">فتح التقرير</button>` : ''}
      </div>
      ${list.length ? `<div class="omr-secs">${Object.entries(bySec).map(([k, n]) => `<i>${esc(k.trim() || 'بدون فصل')}: ${n}</i>`).join('')}</div>` : ''}
      ${list.length ? `<div class="omr-list">${list.map(s => `
        <div class="omr-row" data-id="${esc(s.national_id)}" role="button" tabindex="0">
          <span class="omr-row-main"><b>${esc(s.student_name || s.national_id)}</b><small>${esc((gradeLabels[s.grade_level] || s.grade_level || '').replace(' متوسط', ''))} ${esc(s.class_section || '')}${s.model ? ` · نموذج ${esc(s.model)}` : ''}${s.flags && s.flags.manual ? ' · إدخال يدوي' : s.flags && s.flags.edited ? ' · عُدّلت يدويًا' : ''}</small></span>
          <span class="omr-score">${scoreText(s)}</span>
          <button type="button" class="omr-del" data-id="${esc(s.national_id)}" aria-label="حذف الورقة" title="حذف">✕</button>
        </div>`).join('')}</div>` : '<p class="omr-empty">لم تصحّح أي ورقة لهذا الاختبار بعد.</p>'}
    </div>`;
  if ($('omr-open-report')) $('omr-open-report').addEventListener('click', () => S.opts.openReport && S.opts.openReport(S.report.id));
  box.querySelectorAll('.omr-row').forEach(r => r.addEventListener('click', e => {
    if (e.target.closest('.omr-del')) return;
    const s = S.scans.get(r.dataset.id);
    if (s) openReview([fromSaved(s)]);
  }));
  box.querySelectorAll('.omr-del').forEach(b => b.addEventListener('click', async e => {
    e.stopPropagation();
    const s = S.scans.get(b.dataset.id);
    if (!s || !confirm(`حذف ورقة ${s.student_name || s.national_id}؟`)) return;
    const { error } = await sb.from('exam_scans').delete().eq('id', s.id);
    if (error) { alert('تعذر الحذف: ' + error.message); return; }
    S.scans.delete(b.dataset.id);
    await rebuildReport();
    renderScans();
  }));
}

/* ---------- الكاميرا ---------- */
async function openCamera() {
  if (!S.key) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { alert('المتصفح لا يدعم الكاميرا هنا - استخدم «صور من الجهاز»'); return; }
  const ov = document.createElement('div');
  ov.className = 'omr-cam';
  ov.innerHTML = `
    <video playsinline muted autoplay></video>
    <canvas class="omr-cam-ov"></canvas>
    <div class="omr-cam-top">
      <button type="button" class="omr-cam-x" aria-label="إغلاق">✕</button>
      <div class="omr-cam-title"><b>${esc(S.key.title)}</b><span id="omr-cam-cnt">${myScans().length} ورقة</span></div>
      <button type="button" class="omr-cam-torch hidden" aria-label="الفلاش">⚡</button>
    </div>
    <div class="omr-cam-msg">جارٍ تشغيل الكاميرا...</div>
    <div class="omr-cam-bottom">
      <label class="omr-auto"><input type="checkbox" checked> التقاط تلقائي</label>
      <button type="button" class="omr-shutter" aria-label="التقاط"></button>
      <span class="omr-auto" style="visibility:hidden">.</span>
    </div>`;
  document.body.appendChild(ov);
  document.body.classList.add('omr-noscroll');
  const video = ov.querySelector('video');
  const msg = ov.querySelector('.omr-cam-msg');
  const cam = { ov, video, msg, stream: null, timer: null, hist: [], lastShot: 0, auto: true, wake: null, paused: false };
  S.cam = cam;
  ov.querySelector('.omr-cam-x').addEventListener('click', closeCamera);
  ov.querySelector('.omr-auto input').addEventListener('change', e => { cam.auto = e.target.checked; });
  ov.querySelector('.omr-shutter').addEventListener('click', () => capture(true));
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
  } catch (e) {
    try { cam.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment' } }); }
    catch (e2) { msg.textContent = 'تعذّر فتح الكاميرا - اسمح للمتصفح باستخدامها، أو استخدم «صور من الجهاز»'; return; }
  }
  video.srcObject = cam.stream;
  await video.play().catch(() => {});
  const track = cam.stream.getVideoTracks()[0];
  try {
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.torch) {
      const tb = ov.querySelector('.omr-cam-torch'); tb.classList.remove('hidden');
      let on = false;
      tb.addEventListener('click', async () => { on = !on; tb.classList.toggle('on', on); try { await track.applyConstraints({ advanced: [{ torch: on }] }); } catch (e) {} });
    }
    if (caps.focusMode && caps.focusMode.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  } catch (e) {}
  try { if (navigator.wakeLock) cam.wake = await navigator.wakeLock.request('screen'); } catch (e) {}
  msg.textContent = 'قرّب الجوال حتى تدخل المربعات السوداء في الورقة داخل الإطارات';
  cam.timer = setInterval(detectTick, 220);
}

function closeCamera() {
  const cam = S.cam;
  if (!cam) return;
  clearInterval(cam.timer);
  if (cam.stream) cam.stream.getTracks().forEach(t => t.stop());
  if (cam.wake) cam.wake.release().catch(() => {});
  cam.ov.remove();
  document.body.classList.remove('omr-noscroll');
  S.cam = null;
}

// كشف سريع (صورة صغيرة) لرسم الزوايا والالتقاط التلقائي لما تثبت الورقة
const smallCanvas = document.createElement('canvas');
/* إطار موجّه: ٤ مربعات ثابتة على الشاشة بمكان زوايا الورقة. المعلم يقرّب الجوال لين تدخل المربعات
 * السوداء اللي بالورقة داخلها، وأول ما تتطابق الأربع يلتقط تلقائيًا. */
function guideRect() {
  const cam = S.cam;
  const r = cam.video.getBoundingClientRect();
  const m = S.geo.marks;   // TL TR BL BR (مم)
  const aspect = (m[2][1] - m[0][1]) / (m[1][0] - m[0][0]);
  const cx = r.width / 2, cy = r.height * 0.47;
  // منطقة التصحيح عريضة وقصيرة: تُعرض بطول الشاشة (الورقة مُدارة) فتأخذ دقة الكاميرا كلها
  const rot = aspect < 0.85 && r.height > r.width;
  let gw, gh, pts;
  if (rot) {
    gw = r.height * 0.74; gh = gw * aspect;          // gw: ضلع عرض الورقة (عمودي على الشاشة)
    if (gh > r.width * 0.84) { gh = r.width * 0.84; gw = gh / aspect; }
    const L = cx - gh / 2, R = cx + gh / 2, T = cy - gw / 2, B = cy + gw / 2;
    pts = [[R, T], [R, B], [L, T], [L, B]];          // أعلى الورقة جهة يمين الشاشة
  } else {
    gw = r.width * 0.84; gh = gw * aspect;
    const maxH = r.height * 0.68;
    if (gh > maxH) { gh = maxH; gw = gh / aspect; }
    pts = [[cx - gw / 2, cy - gh / 2], [cx + gw / 2, cy - gh / 2], [cx - gw / 2, cy + gh / 2], [cx + gw / 2, cy + gh / 2]];
  }
  const box = Math.max(54, Math.min(gw, gh * 2) * 0.17);
  // شاشة ← إحداثيات الفيديو (الفيديو معروض بـ object-fit: cover)
  const vw = cam.video.videoWidth, vh = cam.video.videoHeight;
  const sc = Math.max(r.width / vw, r.height / vh);
  const ox = (r.width - vw * sc) / 2, oy = (r.height - vh * sc) / 2;
  return { r, pts, box, gw, rot, toVid: ([x, y]) => [(x - ox) / sc, (y - oy) / sc], toScr: ([x, y]) => [ox + x * sc, oy + y * sc], sc };
}

function detectTick() {
  const cam = S.cam;
  if (!cam || cam.paused || S.busy || !cam.video.videoWidth) return;
  const v = cam.video;
  const G = guideRect();
  const scale = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight));
  const w = Math.round(v.videoWidth * scale), h = Math.round(v.videoHeight * scale);
  smallCanvas.width = w; smallCanvas.height = h;
  const ctx = smallCanvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(v, 0, 0, w, h);
  const g = grayFromImageData(ctx.getImageData(0, 0, w, h));
  // حجم العلامة المتوقع لو الورقة مطابقة للإطار (بكسلات الصورة المصغرة)
  const mmToPx = (G.gw / G.sc) * scale / (S.geo.marks[1][0] - S.geo.marks[0][0]);
  const markPx = S.geo.mark * mmToPx;
  const half = (G.box / 2) / G.sc * scale;   // نصف المربع الموجّه بإحداثيات الصورة المصغرة
  const hits = G.pts.map(p => {
    const [vx, vy] = G.toVid(p);
    return findMarkInRegion(g, vx * scale, vy * scale, half, markPx);
  });
  // المربعات الأربع لازم تكون متقاربة بالحجم (مو نقطة صغيرة بالغلط)
  const found = hits.filter(Boolean);
  let ok = found.length === 4;
  if (ok) { const a = found.map(c => c.area); ok = Math.max(...a) < Math.min(...a) * 4; }
  // والشكل الذي تكوّنه يطابق شكل الورقة: لو التقط الإطار فقاعة مظللة أو نصًا بدل المربع ينكسر الشكل
  if (ok) {
    const [tl, tr, bl, br] = hits.map(c => [c.x, c.y]), D = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const wT = D(tl, tr), wB = D(bl, br), hL = D(tl, bl), hR = D(tr, br);
    const m = S.geo.marks, asp = (m[2][1] - m[0][1]) / (m[1][0] - m[0][0]), got = (hL + hR) / (wT + wB);
    ok = Math.min(wT, wB) / Math.max(wT, wB) > 0.82 && Math.min(hL, hR) / Math.max(hL, hR) > 0.82 && Math.abs(got / asp - 1) < 0.18;
  }
  drawGuide(G, hits.map(c => (c ? G.toScr([c.x / scale, c.y / scale]) : null)));
  if (!ok) {
    cam.match = 0;
    cam.msg.textContent = found.length >= 2 ? `طابق المربعات الأربع (${found.length} من 4)` : (G.rot ? 'اجعل منطقة التصحيح بطول الشاشة، وأدخل مربعاتها الأربعة في الإطارات' : 'قرّب الجوال حتى تدخل المربعات السوداء في الورقة داخل الإطارات');
    return;
  }
  cam.match = (cam.match || 0) + 1;
  cam.quad = hits.map(c => [c.x / scale, c.y / scale]);   // بإحداثيات الفيديو الكاملة
  cam.msg.textContent = 'ممتاز ✓ لا تتحرك...';
  if (cam.auto && cam.match >= 2 && Date.now() - cam.lastShot > 1200) { cam.match = 0; capture(false); }
}

function drawGuide(G, hits) {
  const cam = S.cam;
  const c = cam.ov.querySelector('.omr-cam-ov');
  c.width = G.r.width; c.height = G.r.height;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  const all = hits.every(Boolean);
  // إطار الورقة الخفيف
  const xs = G.pts.map(p => p[0]), ys = G.pts.map(p => p[1]);
  ctx.strokeStyle = all ? 'rgba(47,210,122,0.9)' : 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2; ctx.setLineDash([8, 8]);
  ctx.strokeRect(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  ctx.setLineDash([]);
  G.pts.forEach(([x, y], i) => {
    const on = !!hits[i];
    ctx.lineWidth = 4;
    ctx.strokeStyle = on ? '#2FD27A' : '#FFFFFF';
    ctx.fillStyle = on ? 'rgba(47,210,122,0.28)' : 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - G.box / 2, y - G.box / 2, G.box, G.box, 10); else ctx.rect(x - G.box / 2, y - G.box / 2, G.box, G.box);
    ctx.fill(); ctx.stroke();
    if (on) { const [hx, hy] = hits[i]; ctx.fillStyle = '#2FD27A'; ctx.beginPath(); ctx.arc(hx, hy, 6, 0, Math.PI * 2); ctx.fill(); }
  });

}

async function capture(manual) {
  const cam = S.cam;
  if (!cam || S.busy || !cam.video.videoWidth) return;
  S.busy = true;
  cam.lastShot = Date.now();
  cam.msg.textContent = 'جارٍ قراءة الورقة...';
  const v = cam.video;
  const c = document.createElement('canvas');
  c.width = v.videoWidth; c.height = v.videoHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(v, 0, 0);
  await new Promise(r => setTimeout(r, 30));
  const results = processCanvas(c, manual ? null : cam.quad);
  S.busy = false;
  if (!results.ok) {
    cam.hist = [];
    cam.msg.textContent = results.msg;
    if (manual) flash(cam.ov, 'bad');
    return;
  }
  if (navigator.vibrate) navigator.vibrate(60);
  flash(cam.ov, 'ok');
  cam.msg.textContent = 'راجع النتيجة واحفظها';
  cam.paused = true;
  openReview(results.items, () => { if (S.cam) { S.cam.paused = false; S.cam.match = 0; S.cam.lastShot = Date.now(); S.cam.msg.textContent = 'الورقة التالية...'; const cnt = $('omr-cam-cnt'); if (cnt) cnt.textContent = myScans().length + ' ورقة'; } });
}

function flash(el, kind) {
  el.classList.remove('flash-ok', 'flash-bad');
  void el.offsetWidth;
  el.classList.add(kind === 'ok' ? 'flash-ok' : 'flash-bad');
}

/* ---------- صور من الجهاز ---------- */
// ملف PDF من السكانر: كل صفحة تُرسم صورةً بدقة كافية لقراءة التظليل (~٢٠٠ نقطة/بوصة) ثم تُصحَّح كالصور
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
async function pdfPages(file) {
  await loadPdfJs();
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
  const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const out = [];
  for (let n = 1; n <= pdf.numPages; n++) out.push({ name: `${file.name} · صفحة ${n}`, render: async () => {
    const page = await pdf.getPage(n), vp1 = page.getViewport({ scale: 1 });
    const scale = Math.min(200 / 72, 4200 / Math.max(vp1.width, vp1.height));
    const vp = page.getViewport({ scale }), c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise; page.cleanup();
    return c;
  } });
  return out;
}
async function processFiles(files) {
  if (!files.length || !S.key) return;
  const items = [], fails = [];
  const st = $('omr-key-info');
  st.dataset.prev = st.dataset.prev || st.innerHTML;
  // تجهيز المصادر: الصور كما هي، وكل صفحة PDF مصدر مستقل
  const srcs = [];
  for (const f of files) {
    if (isPdf(f)) {
      st.innerHTML = `<i>جارٍ فتح الملف ${esc(f.name)}...</i>`;
      try { srcs.push(...await pdfPages(f)); } catch (e) { fails.push(f.name + ': تعذر فتح ملف PDF'); }
    } else srcs.push({ name: f.name, render: async () => {
      const bm = await createImageBitmap(f);
      const k = Math.min(1, 4200 / Math.max(bm.width, bm.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
      c.getContext('2d', { willReadFrequently: true }).drawImage(bm, 0, 0, c.width, c.height);
      return c;
    } });
  }
  let skipped = 0;
  for (let i = 0; i < srcs.length; i++) {
    st.innerHTML = `<i>جارٍ قراءة ${srcs.length > 1 ? `الصفحة ${i + 1} من ${srcs.length}` : 'الصورة'}... (قُرئت ${items.length})</i>`;
    await new Promise(r => setTimeout(r, 20));
    try {
      const r = processCanvas(await srcs[i].render());
      if (r.ok) items.push(...r.items);
      else if (/\· صفحة/.test(srcs[i].name)) skipped++; // صفحات الأسئلة في ملف السكانر لا تحوي منطقة تظليل
      else fails.push(srcs[i].name + ': ' + r.msg);
    } catch (e) { fails.push(srcs[i].name + ': تعذر فتح الصورة'); }
  }
  st.innerHTML = st.dataset.prev || ''; delete st.dataset.prev;
  if (fails.length) alert(`لم تُقرأ ${fails.length} صورة:\n` + fails.slice(0, 8).join('\n'));
  if (skipped && !items.length) alert(`لم يُعثر على ورقة تظليل في ${skipped} صفحة من ملف PDF. تأكد أن الملف يحوي صفحات التظليل وأن دقة السكان ٢٠٠ نقطة/بوصة فأكثر.`);
  else if (skipped) alert(`قُرئت ${items.length} ورقة، وتُجوهلت ${skipped} صفحة بلا منطقة تظليل (صفحات الأسئلة غالبًا). راجع العدد قبل الحفظ.`);
  if (items.length > 1) batchReview(items);
  else if (items.length) openReview(items);
}

/* ---------- دفعة أوراق (ملف PDF أو عدة صور): ما قُرئ كاملًا يُعتمد تلقائيًا، والباقي للمراجعة ---------- */
function needsReview(it) {
  const k = S.key, o = keyOpts(k), r = [];
  if (!it.student) r.push(it.barcode ? 'الطالب غير موجود' : 'لم يُقرأ الباركود');
  else if (S.scans.get(String(it.student.national_id))) r.push('مصحّحة من قبل');
  if (it.student && k.isPaper && !permOf(it)) r.push('ليست من نموذج هذا الاختبار');
  const un = it.unsure.filter(Boolean).length; if (un) r.push(`${un} ${un === 1 ? 'خانة غير واضحة' : 'خانات غير واضحة'}`);
  const bl = it.answers.filter(a => a === -1 || a == null).length; if (bl) r.push(`${bl} فارغة`);
  const mu = it.answers.filter(a => a === -2).length; if (mu) r.push(`${mu} متعددة`);
  if (o.modelsOn && (!it.model || it.modelUnsure)) r.push('النموذج غير واضح');
  if (k.essay_total && (it.essay == null || it.essayUnsure)) r.push('درجة المقالي');
  return r;
}
async function batchReview(items) {
  const k = S.key;
  const ok = [], bad = [];
  items.forEach(it => { const r = needsReview(it); (r.length ? bad : ok).push({ it, r }); });
  const wrap = document.createElement('div');
  wrap.className = 'omr-rev-wrap';
  wrap.innerHTML = `<div class="omr-rev omr-batch" role="dialog" aria-label="نتيجة القراءة">
    <div class="omr-rev-head"><div class="omr-rev-st"><b>قُرئت ${items.length} ورقة</b><span>تُعتمد الأوراق المقروءة كاملة تلقائيًا، وتُراجَع الباقية ورقةً ورقة.</span></div><button type="button" class="omr-rev-x" aria-label="إغلاق">✕</button></div>
    <div class="omr-rev-body">
      <div class="omr-bt-sum"><div class="g"><b>${ok.length}</b><span>مقروءة كاملة</span></div><div class="y"><b>${bad.length}</b><span>تحتاج مراجعة</span></div></div>
      <p class="omr-bt-msg" id="omr-bt-msg"></p>
      ${bad.length ? `<h5 class="omr-bt-h">تحتاج مراجعة</h5><div class="omr-bt-list">${bad.map(({ it, r }, i) => `<div class="omr-bt-row y" data-b="${i}"><span class="omr-bt-n">${esc(it.student ? it.student.full_name || it.student.national_id : (it.barcode ? 'هوية ' + it.barcode : 'بدون باركود'))}</span><span class="omr-bt-c">${esc(it.student ? (it.student.class_section || '') : '')}</span><span class="omr-bt-s">${fmt(scoreOf(it.answers, it))}</span><span class="omr-bt-r">${esc(r.join('، '))}</span></div>`).join('')}</div>` : ''}
      ${ok.length ? `<h5 class="omr-bt-h">مقروءة كاملة (${ok.length})</h5><div class="omr-bt-list">${ok.map(({ it }) => `<div class="omr-bt-row g"><span class="omr-bt-n">${esc(it.student.full_name || it.student.national_id)}</span><span class="omr-bt-c">${esc(it.student.class_section || '')}</span><span class="omr-bt-s">${fmt(scoreOf(it.answers, it) + (k.essay_total ? Number(it.essay) || 0 : 0))} / ${fmt(k.essay_total ? totalOf(k) : mcMax(k))}</span><span class="omr-bt-r">✓</span></div>`).join('')}</div>` : ''}
    </div>
    <div class="omr-rev-foot">
      ${ok.length ? `<button type="button" class="btn-primary omr-bt-save">✓ اعتماد ${ok.length} ${ok.length === 1 ? 'ورقة' : 'ورقة'}${bad.length ? ` ثم مراجعة ${bad.length}` : ''}</button>` : `<button type="button" class="btn-primary omr-bt-rev">مراجعة ${bad.length} ورقة</button>`}
      <button type="button" class="text-action-btn omr-bt-all">مراجعة الكل ورقةً ورقة</button>
    </div></div>`;
  (S.cam ? S.cam.ov : document.body).appendChild(wrap);
  const $w = sel => wrap.querySelector(sel);
  const close = () => wrap.remove();
  $w('.omr-rev-x').onclick = close;
  $w('.omr-bt-all').onclick = () => { close(); openReview(items); };
  const rv = $w('.omr-bt-rev'); if (rv) rv.onclick = () => { close(); openReview(bad.map(x => x.it)); };
  const sv = $w('.omr-bt-save');
  if (sv) sv.onclick = async () => {
    sv.disabled = true; $w('.omr-bt-all').disabled = true;
    const msg = $w('#omr-bt-msg'), errs = [];
    for (let i = 0; i < ok.length; i++) {
      msg.textContent = `جارٍ اعتماد الورقة ${i + 1} من ${ok.length}...`;
      const e = await saveScan(ok[i].it, true);
      if (e) errs.push(`${ok[i].it.student.full_name || ok[i].it.student.national_id}: ${e}`);
    }
    msg.textContent = 'جارٍ تحديث التقرير...';
    const e2 = await rebuildReport(); if (e2) errs.push('التقرير: ' + e2);
    renderScans();
    close();
    if (errs.length) alert(`تعذر حفظ ${errs.length}:\n` + errs.slice(0, 8).join('\n'));
    if (bad.length) openReview(bad.map(x => x.it));
  };
}

/* ---------- قراءة صورة ← نتائج (ورقة أو ورقتين) ---------- */
function processCanvas(canvas, quad = null) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const g = grayFromImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
  const k = S.key;
  const specs = k.isPaper ? [k.spec, k.prev, k.alt].filter(Boolean) : [null];
  let best = null, fail = null;
  for (const sp of specs) {
    const geo = sp ? sp.geo : S.geo;
    const loc = locateSheet(g, geo, keyOpts(k).size, quad ? { quad } : {});
    if (!loc.ok) { fail = fail || loc; continue; }
    const reads = [];
    for (const ox of loc.layout.sheets) {
      const r = readSheet(g, geo, loc, ox);
      if (r.contrast < 8) continue;
      // ورقة الأسئلة: إذا جاءت الشبكة في صفحة لاحقة فالباركود في شريط الاسم فوقها
      if (sp && !r.barcode && sp.stripBc) r.barcode = readBarcode(g, loc.H, { barcode: sp.stripBc }, ox);
      reads.push({ r, ox });
    }
    const score = reads.reduce((a, x) => Math.max(a, x.r.contrast), 0);
    if (reads.length && (!best || score > best.score)) best = { geo, loc, reads, score };
  }
  if (!best) {
    if (fail) return { ok: false, msg: fail.reason === 'marks' || fail.reason === 'shape' ? 'لم يُعثر على المربعات السوداء الأربعة - اجعلها كلها داخل الصورة' : 'الصورة غير واضحة أو الورقة ليست لهذا الاختبار' };
    return { ok: false, msg: 'هذه ورقة النموذج أو أن الورقة غير واضحة' };
  }
  const items = [];
  for (const { r, ox } of best.reads) {
    if (r.barcode === KEY_ID) continue;   // ورقة النموذج نفسها
    const thumb = document.createElement('canvas');
    rectifyToCanvas(g, best.loc.H, ox, best.geo.w, best.geo.h, 2.4, thumb);
    const it = fromRead(r, thumb, ox);
    it.geo = best.geo;
    items.push(it);
  }
  if (!items.length) return { ok: false, msg: 'هذه ورقة النموذج أو أن الورقة غير واضحة' };
  return { ok: true, items };
}

function fromRead(r, thumb, ox) {
  const k = S.key, o = keyOpts(k);
  const id = r.barcode ? String(r.barcode).trim() : '';
  const st = id ? S.byId.get(id) : null;
  let model = null;
  if (o.modelsOn) {
    if (o.modelBubble && r.model && r.model.idx >= 0) model = r.model.idx === 0 ? MODEL_A : MODEL_B;
    else if (st && k.model_map && k.model_map[id]) model = k.model_map[id];
  }
  return {
    student: st ? { ...st, national_id: id } : null, barcode: id || null,
    answers: r.answers.slice(), auto: r.answers.slice(), unsure: r.unsure.slice(),
    essay: r.essay ? r.essay.value : null, essayUnsure: r.essay ? r.essay.unsure : false,
    model, modelUnsure: o.modelsOn && (!model || (r.model && r.model.unsure)),
    thumb, offsets: r.offsets, modelRead: r.model, essayRead: r.essay,
  };
}

function fromSaved(s) {
  return {
    student: { full_name: s.student_name, national_id: s.national_id, grade_level: s.grade_level, class_section: s.class_section },
    barcode: s.national_id, answers: (s.answers || []).slice(), auto: (s.answers || []).slice(), unsure: (s.flags && s.flags.unsure) || [],
    essay: s.essay, model: s.model, saved: s, thumb: null,
  };
}

/* ---------- الدرجة ---------- */
function keyFor(it) {
  const k = S.key, model = it && it.model;
  if (k.isPaper) {   // مفتاح الطالب بترتيب ورقته: موضع ← خانة الإجابة الصحيحة
    const pm = permOf(it);
    return pm ? pm.q.map((qi, pos) => {
      const q = k.paper.questions[qi]; if (q.answer == null) return null;
      const acc = [q.answer, ...((q.alt || []).filter(a => a !== q.answer))].map(a => pm.o[pos].indexOf(a));
      return acc.length > 1 ? acc : acc[0];
    }) : [];
  }
  if (model === MODEL_B && k.models && Array.isArray(k.models.answers_b)) return k.models.answers_b;
  return k.answers || [];
}
function scoreOf(answers, it) {
  const key = keyFor(it), pm = permOf(it);
  let s = 0;
  answers.forEach((a, i) => { if (a != null && a >= 0 && (Array.isArray(key[i]) ? key[i].includes(a) : key[i] === a)) s += pm ? S.key.spec.points[pm.q[i]] : 1; });
  return s;
}

/* ---------- مراجعة النتيجة ---------- */
function openReview(items, onDone) {
  const queue = items.slice();
  const next = () => {
    const it = queue.shift();
    if (!it) { if (onDone) onDone(); return; }
    reviewOne(it, next, queue.length);
  };
  next();
}

function reviewOne(it, next, remaining) {
  const k = S.key, o = keyOpts(k);
  const mcqLetters = (o.lang === 'en' ? EN : AR).slice(0, k.choices);
  const kinds = itemKinds(o);
  const lettersOf = q => (kinds[q] === 'tf' ? TF_LETTERS[o.lang === 'en' ? 'en' : 'ar'] : mcqLetters);
  const wrap = document.createElement('div');
  wrap.className = 'omr-rev-wrap';
  wrap.innerHTML = `<div class="omr-rev" role="dialog" aria-label="مراجعة الورقة">
    <div class="omr-rev-head">
      <div class="omr-rev-st"></div>
      <button type="button" class="omr-rev-x" aria-label="إغلاق">✕</button>
    </div>
    <div class="omr-rev-body">
      <div class="omr-rev-score"></div>
      <div class="omr-rev-model ${o.modelsOn ? '' : 'hidden'}"><span>النموذج:</span>
        <button type="button" data-m="${MODEL_A}">أ</button><button type="button" data-m="${MODEL_B}">ب</button></div>
      <div class="omr-rev-essay ${k.essay_total ? '' : 'hidden'}"><label>درجة المقالي <input type="number" min="0" max="${k.essay_total}" step="0.5" inputmode="decimal"> / ${k.essay_total}</label></div>
      <div class="omr-legend"><i class="ok"></i>صحيحة <i class="no"></i>خاطئة <i class="bl"></i>فارغة/متعددة <i class="un"></i>راجعها</div>
      <div class="omr-grid"></div>
      ${it.thumb ? `<details class="omr-photo"${needsReview(it).length ? ' open' : ''}><summary>صورة الورقة</summary><div class="omr-photo-box"></div></details>` : ''}
    </div>
    <div class="omr-rev-foot">
      <button type="button" class="btn-primary omr-save">✓ حفظ${remaining ? ' والتالي' : ''}</button>
      <button type="button" class="text-action-btn omr-skip">${it.saved || it.manual ? 'إلغاء' : 'تجاهل الورقة'}</button>
    </div>
  </div>`;
  (S.cam ? S.cam.ov : document.body).appendChild(wrap);
  const $w = sel => wrap.querySelector(sel);
  const close = () => { wrap.remove(); next(); };
  $w('.omr-rev-x').addEventListener('click', close);
  $w('.omr-skip').addEventListener('click', close);

  // الطالب
  const renderStudent = () => {
    const st = it.student;
    const dup = st && !it.saved && S.scans.get(String(st.national_id));
    $w('.omr-rev-st').innerHTML = st
      ? `<b>${esc(st.full_name || ('رقم الهوية ' + st.national_id))}</b><span>${esc(gradeLabels[st.grade_level] || st.grade_level || '')} ${esc(st.class_section || '')}${it.barcode && !it.saved ? ' · من الباركود ✓' : ''}</span>
         ${it.saved ? '' : '<button type="button" class="ope-link omr-change-st">تغيير</button>'}
         ${dup ? `<div class="omr-dup">سبق تصحيح ورقته (${scoreText(dup)}) - الحفظ يستبدلها</div>` : ''}
         ${k.isPaper && !permOf(it) ? `<div class="omr-dup">${permMsg(it)}</div>` : ''}`
      : `<b class="${it.manual ? '' : 'omr-warn'}">${it.manual ? 'إدخال يدوي - اختر الطالب وظلّل إجاباته بالضغط على كل سؤال' : it.barcode ? `رقم الهوية ${esc(it.barcode)} غير موجود في قائمة طلابك` : 'لم يُقرأ الباركود'}${it.manual ? '' : ' - اختر الطالب:'}</b>
         ${it.barcode && /^\d{6,}$/.test(it.barcode) ? `<button type="button" class="ope-link omr-use-id">أو احفظها برقم الهوية فقط</button>` : ''}${pickerHtml()}`;
    if (!st) bindPicker();
    const ui = $w('.omr-use-id');
    if (ui) ui.addEventListener('click', () => { it.student = { full_name: '', national_id: it.barcode, grade_level: k.grade_level || null, class_section: null }; renderStudent(); renderAll(); });
    const ch = $w('.omr-change-st');
    if (ch) ch.addEventListener('click', () => { it.student = null; renderStudent(); });
  };
  const pickerHtml = () => {
    const grades = [...new Set((S.pickable || S.students).map(s => s.grade_level))].filter(Boolean);
    const g0 = k.grade_level && grades.includes(k.grade_level) ? k.grade_level : '';
    return `<div class="omr-pick">
      <div class="omr-pick-row">
        <select class="omr-pick-g"><option value="">كل الصفوف</option>${grades.map(g => `<option value="${esc(g)}"${g === g0 ? ' selected' : ''}>${esc(gradeLabels[g] || g)}</option>`).join('')}</select>
        <select class="omr-pick-s"><option value="">كل الفصول</option></select>
      </div>
      <input type="search" class="omr-pick-q" placeholder="ابحث بالاسم أو رقم الهوية">
      <div class="omr-pick-list"></div>
    </div>`;
  };
  const bindPicker = () => {
    const gs = $w('.omr-pick-g'), ss = $w('.omr-pick-s'), qi = $w('.omr-pick-q'), list = $w('.omr-pick-list');
    const fillSecs = () => {
      const secs = [...new Set((S.pickable || S.students).filter(s => !gs.value || s.grade_level === gs.value).map(s => s.class_section).filter(v => v != null))].sort((a, b) => a - b);
      ss.innerHTML = '<option value="">كل الفصول</option>' + secs.map(n => `<option value="${n}">${n}</option>`).join('');
    };
    const draw = () => {
      const q = normAr(qi.value);
      const rows = (S.pickable || S.students).filter(s => (!gs.value || s.grade_level === gs.value) && (!ss.value || String(s.class_section) === ss.value)
        && (!q || normAr(s.full_name).includes(q) || String(s.national_id).includes(q)))
        .sort((a, b) => String(a.full_name).localeCompare(String(b.full_name), 'ar')).slice(0, 60);
      list.innerHTML = rows.map(s => `<button type="button" data-id="${esc(s.national_id)}"><b>${esc(s.full_name)}</b><small>${esc((gradeLabels[s.grade_level] || '').replace(' متوسط', ''))} ${esc(s.class_section || '')}${S.scans.has(String(s.national_id).trim()) ? ' · مصحح ✓' : ''}</small></button>`).join('')
        || '<span class="omr-empty">لا توجد نتائج</span>';
      list.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
        const s = S.byId.get(b.dataset.id);
        it.student = { ...s, national_id: String(s.national_id).trim() };
        if (o.modelsOn && !o.modelBubble && k.model_map && k.model_map[it.student.national_id]) { it.model = k.model_map[it.student.national_id]; it.modelUnsure = false; }
        renderStudent(); renderAll();
      }));
    };
    gs.addEventListener('change', () => { fillSecs(); draw(); });
    ss.addEventListener('change', draw);
    qi.addEventListener('input', draw);
    fillSecs();
    const kc = k.sections && Array.isArray(k.sections.classes) ? k.sections.classes : (Array.isArray(k.sections) ? k.sections : null);
    if (kc && kc.length === 1 && gs.value === k.grade_level) ss.value = String(kc[0]);
    draw();
  };

  // الإجابات
  const renderGrid = () => {
    const key = keyFor(it);
    $w('.omr-grid').innerHTML = it.answers.map((a, i) => {
      const ok = a != null && a >= 0 && (Array.isArray(key[i]) ? key[i].includes(a) : key[i] === a);
      const cls = a === -1 || a === -2 || a == null ? 'bl' : ok ? 'ok' : 'no';
      const txt = a === -1 || a == null ? '—' : a === -2 ? 'متعدد' : lettersOf(i)[a] || '?';
      return `<button type="button" class="omr-q ${cls}${it.unsure[i] ? ' un' : ''}${it.auto[i] !== a ? ' ed' : ''}" data-q="${i}"><small>${i + 1}</small><b>${txt}</b></button>`;
    }).join('');
    wrap.querySelectorAll('.omr-q').forEach(b => b.addEventListener('click', () => pickAnswer(+b.dataset.q, b)));
  };
  const pickAnswer = (q, btn) => {
    wrap.querySelectorAll('.omr-qpick').forEach(x => x.remove());
    const pop = document.createElement('div');
    pop.className = 'omr-qpick';
    pop.innerHTML = `<b>سؤال ${q + 1}</b>` + lettersOf(q).map((l, i) => `<button type="button" data-v="${i}"${it.answers[q] === i ? ' class="on"' : ''}>${l}</button>`).join('') +
      `<button type="button" data-v="-1"${it.answers[q] === -1 ? ' class="on"' : ''}>فارغ</button><button type="button" data-v="-2"${it.answers[q] === -2 ? ' class="on"' : ''}>متعدد</button>`;
    btn.after(pop);
    pop.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { it.answers[q] = +b.dataset.v; it.unsure[q] = false; pop.remove(); renderAll(); }));
  };
  const renderScore = () => {
    const mc = scoreOf(it.answers, it);
    const un = it.unsure.filter(Boolean).length + (it.essayUnsure ? 1 : 0) + (it.modelUnsure ? 1 : 0);
    const essay = Number(it.essay) || 0;
    $w('.omr-rev-score').innerHTML = `<span class="omr-big">${fmt(mc + (k.essay_total ? essay : 0))}<small> / ${fmt(k.essay_total ? totalOf(k) : mcMax(k))}</small></span>
      <span class="omr-sub">${k.essay_total ? `الموضوعي ${fmt(mc)} / ${fmt(mcMax(k))} · مقالي ${it.essay == null ? '؟' : fmt(essay)} / ${k.essay_total}` : `${it.answers.filter(a => a === -1).length} فارغة · ${it.answers.filter(a => a === -2).length} متعددة`}</span>
      ${un ? `<span class="omr-unsure">⚠ ${un} ${un === 1 ? 'خانة' : 'خانات'} تحتاج مراجعة (مظللة بالأصفر)</span>` : ''}`;
  };
  const renderModel = () => {
    wrap.querySelectorAll('.omr-rev-model button').forEach(b => b.classList.toggle('on', b.dataset.m === it.model));
    $w('.omr-rev-model').classList.toggle('un', !!it.modelUnsure);
  };
  const renderAll = () => { renderGrid(); renderScore(); renderModel(); };
  wrap.querySelectorAll('.omr-rev-model button').forEach(b => b.addEventListener('click', () => { it.model = b.dataset.m; it.modelUnsure = false; renderAll(); }));
  const ei = $w('.omr-rev-essay input');
  if (ei) {
    if (it.essay != null) ei.value = it.essay;
    $w('.omr-rev-essay').classList.toggle('un', !!it.essayUnsure);
    ei.addEventListener('input', () => { it.essay = ei.value === '' ? null : Math.max(0, Math.min(k.essay_total, Number(ei.value))); it.essayUnsure = false; $w('.omr-rev-essay').classList.remove('un'); renderScore(); });
  }
  if (it.thumb) {
    drawThumbMarks(it);
    it.thumb.className = 'omr-thumb';
    $w('.omr-photo-box').appendChild(it.thumb);
  }
  renderStudent(); renderAll();

  $w('.omr-save').addEventListener('click', async () => {
    if (!it.student) { alert('اختر الطالب أولًا'); return; }
    if (k.isPaper && !permOf(it)) { alert(permMsg(it)); return; }
    if (o.modelsOn && !it.model) { alert('حدد نموذج الطالب'); return; }
    if (k.essay_total && it.essay == null && !confirm('لم تحدد درجة المقالي - هل تريد الحفظ بدونها (صفر)؟')) return;
    const btn = $w('.omr-save');
    btn.disabled = true; btn.textContent = 'جارٍ الحفظ...';
    const err = await saveScan(it);
    if (err) { btn.disabled = false; btn.textContent = '✓ حفظ'; alert('تعذر الحفظ: ' + err); return; }
    renderScans();
    close();
  });
}

// علامات على صورة الورقة المصححة: دائرة خضراء = الإجابة الصحيحة، حمراء = اختيار خاطئ، صفراء = راجعها
function drawThumbMarks(it) {
  const c = it.thumb, ctx = c.getContext('2d'), s = 2.4, key = keyFor(it), geo = it.geo || S.geo;
  const r = geo.bubble / 2 * s + 1.5;
  ctx.lineWidth = 2.2;
  geo.items.forEach((row, q) => {
    const [dx, dy] = it.offsets ? it.offsets[q] : [0, 0];
    const a = it.auto[q], kc = key[q];
    const circle = (i, col) => { ctx.strokeStyle = col; ctx.beginPath(); ctx.arc((row[i][0] + dx) * s, (row[i][1] + dy) * s, r, 0, Math.PI * 2); ctx.stroke(); };
    if (kc != null && row[kc]) circle(kc, '#18A957');
    if (a >= 0 && a !== kc) circle(a, '#E0413A');
    if (it.unsure[q]) { ctx.strokeStyle = '#F2B705'; ctx.strokeRect((row[0][0] + dx) * s - r - 3, (row[0][1] + dy) * s - r - 3, (row[row.length - 1][0] - row[0][0]) * s + 2 * r + 6, 2 * r + 6); }
  });
}

/* ---------- الحفظ وبناء التقرير ---------- */
async function saveScan(it, defer = false) {
  const k = S.key;
  const st = it.student;
  const id = String(st.national_id).trim();
  const row = {
    key_id: k.id, national_id: id, student_name: st.full_name || null, grade_level: st.grade_level || null,
    class_section: st.class_section != null ? String(st.class_section) : null, model: it.model || null,
    answers: it.answers, essay: k.essay_total ? (it.essay == null ? 0 : it.essay) : null, score: scoreOf(it.answers, it),
    flags: { unsure: it.unsure, manual: !!it.manual || !!(it.saved && it.saved.flags && it.saved.flags.manual), edited: it.answers.some((a, i) => a !== it.auto[i]) || (it.saved && it.saved.flags && it.saved.flags.edited) || false },
    scanned_by: currentUserId, scanned_at: new Date().toISOString(),
  };
  // زميل صحّح الورقة من قبل: لا تُستبدل ورقته
  const prev = S.scans.get(id);
  if (prev && prev.scanned_by && prev.scanned_by !== currentUserId && isTeacher()) return 'ورقة هذا الطالب صحّحها معلم آخر لهذا الاختبار — تواصل مع الإدارة لتعديلها';
  // أول ورقة في الاختبار كله: ننشئ التقرير (أو نلتحق بتقرير أنشأه زميل للتو)
  if (!S.report) {
    const { data: ex } = await sb.rpc('camera_report_for_key', { p_key: k.id });
    if (ex) { S.report = ex; await refreshScans(); }
  }
  if (!S.report) {
    const all = new Map(S.scans); all.set(id, row);
    const payload = reportPayload([...all.values()]);
    const { data, error } = await writeWithSchool(extra => sb.from('exam_reports').insert({ ...payload, created_by: currentUserId, source: 'camera', key_id: k.id, ...(k.exam_kind === 'nafes' || k.subject === 'نافس' ? { exam_type: 'nafes' } : reportTypeOf(k.exam_kind) ? { exam_type: reportTypeOf(k.exam_kind) } : {}), ...extra }).select('id, title, students_count, created_at').single());
    if (error) {
      if (!/duplicate|unique/i.test(error.message || '')) return error.message;
      const { data: ex } = await sb.rpc('camera_report_for_key', { p_key: k.id });
      if (!ex) return error.message;
      S.report = ex; await refreshScans();
    } else S.report = data;
  }
  const { data: saved, error } = await writeWithSchool(extra => sb.from('exam_scans').upsert({ ...row, report_id: S.report.id, ...extra }, { onConflict: 'report_id,national_id' }).select('*').single());
  if (error) return error.message;
  if (it.saved && it.saved.national_id !== id) S.scans.delete(it.saved.national_id);
  S.scans.set(id, saved);
  if (defer) return null;
  const e2 = await rebuildReport();
  return e2;
}

// تقرير ورقة الأسئلة: إجابات كل طالب تُعاد إلى ترتيب الأسئلة الأصلي (أ = ١) كما في رفع ملف Remark
function paperPayload(scans) {
  const k = S.key, P = k.paper, n = P.questions.length;
  const choiceCounts = P.questions.map(q => (q.type === 'tf' ? 2 : (q.options || []).length));
  const itemTypes = P.questions.map(q => (q.type === 'tf' ? 'tf' : 'mcq'));
  const students = scans.map(s => {
    const pm = (P.perms || {})[s.national_id], answers = Array(n).fill(-2);
    if (pm) pm.q.forEach((qi, pos) => { const a = (s.answers || [])[pos]; answers[qi] = a == null || a === -1 ? -2 : a === -2 ? -3 : ((pm.o[pos] || [])[a] == null ? -3 : pm.o[pos][a] + 1); });
    return { id: s.national_id, name: s.student_name || '', grade: gradeLabels[s.grade_level] || s.grade_level || '', section: s.class_section || '', subject: k.subject || '', modelRaw: null, answers, essay: s.essay };
  });
  const grades = [...new Set(students.map(s => s.grade).filter(Boolean))];
  const pts = k.spec.points.some(v => v !== 1) ? k.spec.points.slice() : null;
  const base = { title: k.title, subject_name: canonSubject(k.subject) || null, grade_level: canonGrade(grades.length === 1 ? grades[0] : (gradeLabels[k.grade_level] || '')) || null, item_count: n, students_count: students.length };
  const rd = { students, choiceCounts, itemTypes, reversedOrder: false, source: 'camera', paper: { id: P.id, title: P.title }, ...(pts ? { points: pts } : {}), ...(k.essay_total ? { essayMax: k.essay_total, hasEssay: true } : {}) };
  if (!students.length || !n) return { ...base, key_raw: [], stats: null, raw_data: rd };
  const keyRaw = rawFromIdx(P.questions.map(q => (q.answer == null ? null : (q.alt || []).filter(a => a !== q.answer).length ? [q.answer, ...q.alt.filter(a => a !== q.answer)] : q.answer)), choiceCounts, false);
  const stats = computeExamStats({ itemCount: n, keyRaw, choiceCounts, students, reversedOrder: false, itemTypes, points: pts });
  return { ...base, key_raw: keyRaw, stats, raw_data: rd };
}

function reportPayload(scans) {
  if (S.key.isPaper) return paperPayload(scans);
  const k = S.key, o = keyOpts(k);
  const reversed = o.lang !== 'en';
  const n = k.questions;
  const kinds = itemKinds(o);
  const choiceCounts = kinds.map(t => (t === 'tf' ? 2 : k.choices));
  const itemTypes = kinds.map(t => (t === 'tf' || k.choices === 2 ? 'tf' : 'mcq'));
  const toRawQ = (a, i) => (a == null || a === -1 ? -2 : a === -2 ? -3 : reversed ? choiceCounts[i] - a : a + 1);
  const students = scans.map(s => ({
    id: s.national_id, name: s.student_name || '', grade: gradeLabels[s.grade_level] || s.grade_level || '', section: s.class_section || '',
    subject: k.subject || '', modelRaw: null, answers: (s.answers || []).slice(0, n).map(toRawQ), essay: s.essay, model: s.model || undefined,
  }));
  const grades = [...new Set(students.map(s => s.grade).filter(Boolean))];
  const pts = Array.isArray(k.points) && k.points.length === n ? k.points.slice() : null;
  const base = {
    title: k.title, subject_name: canonSubject(k.subject) || null, grade_level: canonGrade(grades.length === 1 ? grades[0] : (gradeLabels[k.grade_level] || '')) || null,
    item_count: n, students_count: students.length,
  };
  if (!students.length || !n) return { ...base, key_raw: [], stats: null, raw_data: { students, choiceCounts, itemTypes, reversedOrder: reversed, source: 'camera', keyId: k.id } };
  if (o.modelsOn) {
    const g = gradeWithModels({
      parsed: { itemCount: n, choiceCounts, itemTypes, students, points: pts },
      keyA: rawFromIdx(k.answers, choiceCounts, reversed), keyB: rawFromIdx(k.models.answers_b, choiceCounts, reversed),
      mode: k.models.mode, orderB: k.models.order_b, reversedOrder: reversed, keyId: k.id,
      modelOf: st => st.model || MODEL_A,
    });
    g.raw_data.source = 'camera';
    return { ...base, key_raw: g.key_raw, stats: g.stats, raw_data: g.raw_data };
  }
  const keyRaw = rawFromIdx(k.answers, choiceCounts, reversed);
  const stats = computeExamStats({ itemCount: n, keyRaw, choiceCounts, students, reversedOrder: reversed, itemTypes, points: pts });
  return { ...base, key_raw: keyRaw, stats, raw_data: { students, choiceCounts, itemTypes, reversedOrder: reversed, source: 'camera', keyId: k.id, ...(pts ? { points: pts } : {}) } };
}

async function rebuildReport() {
  if (!S.report) return null;
  // أوراق الزملاء قد تكون أُضيفت بعد فتح الصفحة: نعيد قراءتها قبل بناء التقرير
  const e1 = await refreshScans();
  if (e1) return e1;
  if (!S.scans.size) {   // انحذفت كل أوراق الاختبار: نحذف التقرير
    const { error } = await sb.from('exam_reports').delete().eq('id', S.report.id);
    if (!error) { S.report = null; return null; }
  }
  const payload = reportPayload([...S.scans.values()]);
  const { error } = await sb.rpc('camera_report_update', { p_report: S.report.id, p_payload: payload });
  return error ? error.message : null;
}
