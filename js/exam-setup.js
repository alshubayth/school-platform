/* =========================================================================
 * إعداد فترة الاختبارات (للإدارة: المالك والمدير والوكلاء)
 * معالج بخطوات: بيانات الفترة واليوم الاختباري ← لجان العمل والمهام ← جدول الاختبارات
 * ← الملاحظون والمناوبات ← لجان الطلاب ← المراجعة وطباعة النشرة.
 * الفترة مسودة حتى تُفعَّل؛ والتفعيل في الخطوة الأخيرة.
 * ========================================================================= */
import { subjectMatches } from './teacher-scope.js';
import { sb, currentUserId, currentProfile, currentSchoolId, readScopedBySchool, writeWithSchool, setSubRoute, openTile, backToTiles, ASSET_VERSION, printOrgName, printLogo, officialFrame, OFFICIAL_CSS } from './core.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = id => document.getElementById(id);
const scoped = (table, cols, fn) => readScopedBySchool(sc => { let q = sb.from(table).select(cols); if (fn) q = fn(q); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; });

/* ---------- لجان العمل كما في نشرة الاختبارات، بمهامها الافتراضية (قابلة للتعديل) ---------- */
export const TEAMS = [
  { key: 'kontrol', title: 'لجنة التحكم والضبط', roles: ['نائب الرئيس', 'مقرر', 'عضو'], tasks: [
    'التواجد يوميًا عند الساعة {arrive} صباحًا لفرز أوراق الاختبارات حسب اللجان.',
    'تسليم مراقبي اللجان أوراق الإجابة عند الساعة {distribute} صباحًا.',
    'فتح مظاريف الأسئلة بحضور لجنة التصوير وتوزيعها حسب اللجان قبل الاختبار بخمس عشرة دقيقة.',
    'استلام أوراق الطلاب من مراقبي اللجان بعد نهاية الفترة، وتسليمها للمصححين حسب كشف التسليم بالعدد.',
    'إعداد محاضر الغش والغياب وتعهد الطالب المتأخر، وتصوير الكمية اللازمة للاختبار.',
    'إعداد وتجهيز أوراق الأسئلة والإجابة يوميًا قبل خروجها إلى اللجان، ووضعها في ملف لكل لجنة حسب العدد الفعلي.',
    'ترتيب غرفة التحكم والضبط، وحفظ الأوراق بعد تغليفها في مكان آمن.',
    'إعداد ملف لأصل الأسئلة وأصل الإجابة، وملف لكشوف استلام أوراق الإجابة وكشوف الملاحظة اليومية.',
    'تسليم المصحح مظروف إجابات الطلاب مع صور الإجابة النموذجية وكشوف الرصد، والتوقيع بالاستلام.',
    'استلام أوراق الإجابة من المصححين والمراجعين بعد عدّها ومطابقتها مع كشف الرصد، وأخذ التوقيع على الاستلام.',
    'إعداد كشوف لمتابعة سير أعمال التصحيح والمراجعة، وحفظ أوراق الإجابة بعد تصحيحها.',
  ] },
  { key: 'supervision', title: 'لجنة الإشراف والملاحظة', roles: ['نائب الرئيس', 'مراقب لجان', 'مراقب اللجنة الخاصة'], scope: 'اللجان', tasks: [
    'متابعة تجهيز الفصول للاختبارات، وإزالة الوسائل المتعلقة بالمواد، وترتيب الطاولات وأرقام الجلوس، وتعليق جدول الاختبار ورقم اللجنة وأسماء الطلاب على مدخلها.',
    'متابعة حالات التأخر والغياب قبل بدء الاختبار بالتعاون مع الموجه الطلابي.',
    'إدخال الطلاب إلى قاعة الاختبار والتأكد من وجود الملاحظين في مواقعهم، وإبلاغ الإدارة فورًا عند خلو أي قاعة من الملاحظ.',
    'متابعة الملاحظين في تنفيذ الواجبات المنوطة بهم، وإبلاغ إدارة المدرسة عند ملاحظة أي إخلال.',
    'استلام أوراق الأسئلة أو الإجابة الزائدة من الملاحظين، وتسليمهم نماذج محاضر غياب الطلاب لتعبئتها.',
    'استلام أوراق الإجابة من الملاحظين بعد عدّها ومطابقتها مع الكشف بالتسلسل، والتأكد من توقيع كل طالب بتسليم ورقته.',
    'تحرير محضر عند حدوث حالة غش، والتأكد من توقيع الطالب والملاحظين والمراقب عليه.',
    'كتابة تقرير يومي عن سير الاختبارات وتسليمه للجنة الإشراف والملاحظة.',
    'إعداد بيان بأسماء الطلاب الغائبين موضحًا فيه الصف والمادة واسم معلم المادة.',
  ] },
  { key: 'internal_review', title: 'لجنة المراجعة الداخلية أثناء الاختبار', roles: ['عضو'], scope: 'اللجان', tasks: [
    'التأكد من تظليل المعلومات الأساسية.',
    'التأكد من كتابة الاسم في ورقة الأسئلة.',
    'مطابقة توزيع الأسئلة والإجابة حسب الصف.',
    'التأكد من مطابقة ورقة الإجابة لبيانات الطاولة وأنها تخص الطالب نفسه.',
    'التأكد من مطابقة ورقة الأسئلة لبيانات الطاولة وأنها تخص الصف أو المرحلة.',
  ] },
  { key: 'tadqeeq', title: 'لجنة تدقيق الدرجات في نظام نور', roles: ['نائب الرئيس', 'عضو'], tasks: [
    'التأكد من تصحيح السؤال المقالي وتظليله في أوراق الإجابة بعد الانتهاء من التصحيح والمراجعة لكل مادة، والتأكد من تصحيح كل سؤال له درجة، مع وضع مربع الإجمالي وكتابة الدرجة بسطًا ومقامًا.',
    'تدقيق الكشوف بعد انتهاء معلم المادة من المراجعة، ولا تبدأ لجنة التدقيق قبل معلم المادة مهما كانت الأسباب.',
    'مطابقة الكشوف المخرجة من نظام نور مع كشف التصحيح الآلي.',
    'تعبئة النموذج الخاص بلجنة التدقيق عند وجود خطأ، وتسليمه للجنة الرصد لتعديله في نظام نور.',
    'توقيع عضو كل مرحلة داخل الختم المخصص (الاسم الثلاثي والتوقيع والتاريخ).',
    'وضع الكشوف في الملفات المخصصة، وكتابة اسم المدقق والتوقيع على ورقة إجابة الطالب.',
  ] },
  { key: 'noor', title: 'لجنة نظام نور والتصحيح الآلي', roles: ['نائب الرئيس', 'منسق اللجنة', 'عضو'], scope: 'الصفوف', tasks: [
    'القيام بمهام التصحيح الآلي.',
    'استلام أوراق إجابات الطلاب من لجنة الإشراف والملاحظة للتصحيح كلٌّ حسب مرحلته وإعادتها لهم.',
    'إجراء التصحيح الآلي والرصد في نظام نور، وتسليم كشف الدرجات للجنة التدقيق.',
    'استخراج التقارير المطلوبة لتحليل نتائج الاختبارات، وإرسال نسخة لمعلم المادة، وتزويد مدير المدرسة والإشراف التربوي بنسخة إلكترونية.',
    'طباعة كشوف الدرجات وحفظها بصيغة PDF، وحفظ كشوف المعلم ولجان التدقيق في ملفات مستقلة.',
    'تجهيز بيانات المعلمين في نظام نور، وطباعة كشوف المواد وتسليمها مع كشوف التصحيح الآلي للجان التدقيق للمطابقة.',
    'عدم تعديل أي درجة بعد الإدخال إلا بعد موافقة رئيس اللجنة.',
    'إغلاق الدرجات وإرسال ملف الدرجات في الموعد المحدد.',
  ] },
  { key: 'student_supervision', title: 'لجنة الإشراف على الطلاب أثناء فترة الاختبارات', roles: ['رئيس اللجنة', 'نائب الرئيس', 'عضو'], subs: true, tasks: [
    'الإشراف على الطلاب قبل بدء الاختبار وبعد خروجهم من اللجان.',
    'متابعة المناوبين في مواقعهم قبل الاختبار ووقت الانصراف.',
    'تنظيم خروج الطلاب وعدم السماح لهم بالبقاء في أماكن أداء الاختبار.',
  ] },
];
export const teamTitle = k => (TEAMS.find(t => t.key === k) || {}).title || k;
const MARK_NOTES = [
  { title: 'طريقة التصحيح في الأسئلة المقالية (بالقلم الأحمر):', items: [
    'يشير المصحح بعلامة صح أمام الإجابة الصحيحة، ويكتب درجة هذه الفقرة في دائرة.',
    'يشير المصحح بعلامة خطأ أمام الفقرة الخاطئة.',
    'تُجمع درجات الفقرات التفصيلية في ناتج نهائي في (مربع بسط ومقام)، وتُظلَّل في الخانة المخصصة لها في ورقة الإجابة.',
    'وضع عبارة (متروك) في الخانات الفارغة من ورقة إجابة الطالب.'] },
  { title: 'طريقة المراجعة في الأسئلة المقالية (بالقلم الأسود):', items: [
    'تتم المراجعة الفنية للتأكد من أن كل إجابة أخذت حقها من الدرجات.',
    'توضع علامة صح أمام الإجابة، ويوقّع المراجع بالقلم الأسود.',
    'التأكد من تظليل درجة المقالي في المكان المخصص.'] },
];
// مهام الملاحظ: كل سطر بند مرقّم، والسطر المبدوء بـ «-» بند فرعي، والمبدوء بـ «*» سطر ختامي بلا ترقيم
const PROCTOR_NOTES = `الحرص على الحضور للدوام من يوم الخميس الموافق 1448/07/22هـ، في تمام الساعة [6:55] صباحًا.
الحرص على الالتزام بالحضور المبكر والمحافظة على أوقات الدوام خلال هذه الفترة لما لها من أهمية بالغة.
سوف يُقرع الجرس الأول عند الساعة [7:10] صباحًا، لدخول الطلاب والملاحظين قاعات الاختبار، ويبدأ الاختبار [7:30] صباحًا.
على الملاحظ معرفة عدد الحضور والغياب قبل بداية الاختبار، والتأكد من ضبط الهدوء داخل القاعة قبل الاختبار.
يُدخل الملاحظ غياب الطلاب عن طريق منصة مُدار فور التحقق من الحضور، ليتم التواصل مع الطلاب الغائبين قبل بدء الاختبار.
الملاحظ مسؤول مسؤولية مباشرة عمّا يحدث داخل قاعة الاختبار من مخالفات لأنظمة الاختبارات، والتأكد من نماذج الأسئلة المخصصة لكل مرحلة وكذلك نماذج الإجابات ما لم يُبلّغ عنه في حينه لمراقب اللجنة أو لإدارة المدرسة، والتأكيد على النقاط التالية:
- التأكيد على تحرّي الدقة أثناء توزيع الأسئلة وأوراق الإجابة على كل طالب حسب الاسم المدوّن في ورقة الإجابة.
- التأكيد على تظليل بيانات السجل المدني بالقلم الرصاص.
- التأكد من كتابة اسم الطالب على ورقة الإجابة وفصله ورقم جلوسه (قبل البدء في الإجابة).
- التأكيد على تظليل الطالب في ورقة الإجابة على الفقرات للسؤال الموضوعي.
- التأكيد على الطلاب بحل السؤال المقالي في بداية الاختبار.
على الملاحظ إعطاء التعليمات التالية للطلاب في بداية كل اختبار:
- التأكيد على الابتعاد عن الغش أو محاولته، أو الإخلال بنظام الاختبارات.
- إحضار جميع أدواتهم ومستلزماتهم، وعدم السماح بالاستعارة من زملائهم.
يتم توزيع الأسئلة من قِبل المراقب على الملاحظين قبل بدء الاختبارات بخمس دقائق.
توزَّع الأسئلة على الطلاب مع سماع النداء إيذانًا ببداية الاختبار، ويُمنع توزيعها قبل ذلك أو تأخيرها، وفي حال لم يُسمع نداء الاختبار يتم التوزيع الساعة (7:30 صباحًا) مباشرة.
يُمنع لأي ملاحظ ترك قاعة الاختبار إلا بعد التنسيق مع مراقب اللجان أو إدارة المدرسة مهما كانت الحالات أو الظروف.
يُمنع استخدام الهاتف الجوال في قاعة الاختبار منعًا باتًا ووضعه على الصامت.
يُمنع الجلوس في القاعة أثناء الملاحظة.
لا يُسمح لأي طالب بالخروج من قاعة الاختبار قبل مضي نصف الوقت مهما كانت الأسباب، ويكون بالتنسيق مع المراقب.
لا يُسمح بإدخال الطالب المتأخر إلى قاعة الاختبار إلا بإذن مراقب اللجنة أو إدارة المدرسة.
التأكد من توقيع الطالب عند تسليم ورقة الإجابة، والتأكد من اكتمال محتويات ورقة الإجابة عند الاستلام بأن كامل البيانات موجودة وواضحة ومظللة حسب التعليمات.
على الملاحظ تعبئة إشعار الغياب للطالب الغائب والتوقيع عليه، ثم تدوين اسم الطالب الغائب وسجله المدني وكتابة "غائب" على ورقة الإجابة وكشف المناداة.
التأكد من عدد أوراق إجابة الطلاب ==وترتيبها وفق أرقام الجلوس== قبل تسليمها لمراقب اللجنة بعد نهاية الاختبار.
في جميع الحالات يُمنع على الملاحظ الاجتهاد أو اتخاذ قرار يعيق الطالب من تأدية الاختبار إلا بعد الرجوع لإدارة المدرسة.
يتم التوقيع على كشف الملاحظة اليومية بعد التوقيع في موارد.
التعاون مع إدارة المدرسة بشأن الدقة في تطبيق النظام المدرسي، وعدم السماح لأي طالب بإثارة الفوضى والتساهل في اتباع التعليمات والتوجيهات المدرسية، سواء داخل قاعة الاختبار أو في أي مكان بالمدرسة.
لا يُسمح بإخراج الطلاب من قاعة الاختبار إلا بعد التنسيق مع مراقب اللجنة، وللضرورة القصوى.
* مهام الموجه الطلابي: التواصل مع أولياء الأمور بناءً على حالات التأخر والغياب المرصودة في منصة مُدار.
* مهام المشرف الصحي: متابعة الحالات الصحية للطلاب والتعامل مع أي حالة طارئة.`;
const proctorNotesText = () => { const v = X.period && X.period.setup && X.period.setup.proctor_notes; return typeof v === 'string' && v.trim() ? v : PROCTOR_NOTES; };
export function parseNotes(txt) {
  const items = [], tail = [];
  String(txt || '').split('\n').map(x => x.trim()).filter(Boolean).forEach(l => {
    if (l.startsWith('*')) tail.push(l.replace(/^\*\s*/, ''));
    else if (l.startsWith('-') && items.length) items[items.length - 1].sub.push(l.replace(/^-\s*/, ''));
    else items.push({ t: l.replace(/^-\s*/, ''), sub: [] });
  });
  return { items, tail };
}
const ABJ = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];
const hl = x => esc(x).replace(/==(.+?)==/g, '<mark>$1</mark>');
export const notesHtml = n => `<ol class="pn">${n.items.map(i => `<li>${hl(i.t)}${i.sub.length ? `<ul class="ab">${i.sub.map((x, k) => `<li><span>${ABJ[k] || '-'}-</span> ${hl(x)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ol>${n.tail.map(x => { const k = x.indexOf(':'); return `<p class="pt">${k > 0 ? `<b>${esc(x.slice(0, k + 1))}</b>${esc(x.slice(k + 1))}` : esc(x)}</p>`; }).join('')}`;
const markNotes = () => { const v = X.period && X.period.setup && X.period.setup.mark_notes; return Array.isArray(v) && v.length ? v : MARK_NOTES; };
// ترتيب أعضاء اللجنة: بالصفة، ثم ببداية نطاق اللجان (1–8 قبل 9–16)، ثم بالترتيب المحفوظ
const scopeStart = sc => { const m = String(sc || '').match(/\d+/); return m ? +m[0] : Infinity; };
const scopeTxt = sc => { const m = String(sc || '').match(/(\d+)\s*[-–—]\s*(\d+)/); if (!m) return sc || '—'; const [a, b] = [+m[1], +m[2]].sort((x, y) => x - y); return `من ${a} إلى ${b}`; };
const memberOrder = t => (a, b) => t.roles.indexOf(a.role) - t.roles.indexOf(b.role) || scopeStart(a.scope) - scopeStart(b.scope) || a.sort_order - b.sort_order;
const CUSTOM_ROLES = ['رئيس اللجنة', 'نائب الرئيس', 'مقرر', 'عضو'];
/* لجان الفترة: لجان النشرة (بأسماء قابلة للتعديل) + لجان تضيفها الإدارة، محفوظة في setup.teams */
function teamsOf() {
  const cfg = (X.period && X.period.setup && X.period.setup.teams) || {};
  const titles = cfg.titles || {}, hidden = new Set(cfg.hidden || []);
  return [
    ...TEAMS.filter(t => !hidden.has(t.key)).map(t => ({ ...t, title: titles[t.key] || t.title, base: t.title })),
    ...(cfg.custom || []).map(c => ({ key: c.key, title: c.title, roles: CUSTOM_ROLES, tasks: [], custom: true })),
  ];
}

const STEPS = [
  ['بيانات الفترة', 'التاريخ واليوم الاختباري'],
  ['لجان العمل والمهام', 'الأعضاء وصفاتهم'],
  ['جدول الاختبارات', 'المواد والأسئلة'],
  ['الملاحظون والمناوبات', 'التوزيع والمواقع'],
  ['لجان الطلاب', 'التسكين وأرقام الجلوس'],
  ['المراجعة والنشرة', 'الطباعة والتفعيل'],
];
const DEF_PLAN = { arrive: '06:45', distribute: '07:15', slots: [{ start: '07:30', minutes: 120 }], break_minutes: 30, days_off: [] };
const STATUS = { draft: ['مسودة', 'dr'], active: ['مفعّلة', 'on'], closed: ['منتهية', 'off'] };

let X = { periods: [], period: null, step: 1, staff: [], members: [] };

/* ---------- أدوات الوقت والتاريخ ---------- */
const toMin = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const toTime = n => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const t12 = t => { const n = toMin(t), h = Math.floor(n / 60), m = n % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`; };
const durTxt = m => { const h = Math.floor(m / 60), r = m % 60; return [h ? (h === 1 ? 'ساعة' : h === 2 ? 'ساعتان' : `${h} ساعات`) : '', r ? `${r} دقيقة` : ''].filter(Boolean).join(' و'); };
const hijri = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };
const dayName = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('ar-SA', { weekday: 'long' }); } catch (e) { return ''; } };
const greg = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long' }); } catch (e) { return d; } };
// أيام الدوام (الأحد إلى الخميس) بين تاريخين
function workDays(a, b) {
  if (!a || !b || a > b) return [];
  const out = []; const d = new Date(a + 'T12:00:00'), end = new Date(b + 'T12:00:00');
  for (let i = 0; d <= end && i < 120; i++) { const w = d.getDay(); if (w !== 5 && w !== 6) out.push(d.toISOString().slice(0, 10)); d.setDate(d.getDate() + 1); }
  return out;
}
// إعداد اليوم الاختباري: افتراضي للفترة، ولكل يوم أن يختلف بعدد الفترات أو مددها (per_day)
export function normPlan(plan) {
  const p = { ...DEF_PLAN, ...(plan || {}) };
  const sl = Array.isArray(p.slots) && p.slots.length ? p.slots : DEF_PLAN.slots;
  return {
    arrive: p.arrive, distribute: p.distribute,
    start: p.start || sl[0].start,
    n: Number(p.n) || sl.length,
    m1: Number(p.m1) || Number(sl[0].minutes) || 120,
    m2: Number(p.m2) || Number((sl[1] || {}).minutes) || 90,
    break_minutes: p.break_minutes == null ? 30 : Math.max(0, Number(p.break_minutes) || 0),
    per_day: p.per_day || {}, days_off: p.days_off || [],
  };
}
export function dayConf(plan, date) {
  const p = normPlan(plan), o = (date && p.per_day[date]) || {};
  const n = Number(o.n) || p.n, m1 = Number(o.m1) || p.m1, m2 = Number(o.m2) || p.m2;
  const slots = [{ start: p.start, minutes: m1 }];
  if (n > 1) slots.push({ start: toTime(toMin(p.start) + m1 + p.break_minutes), minutes: m2 });
  return { arrive: p.arrive, distribute: p.distribute, slots, break_minutes: n > 1 ? p.break_minutes : 0, n, m1, m2 };
}
// جدول يوم اختباري (افتراضي أو ليوم محدد)
export function dayTimeline(plan, date = null) {
  const p = dayConf(plan, date), rows = [];
  rows.push({ t: p.arrive, label: 'حضور لجنة التحكم والضبط وفرز الأوراق' });
  rows.push({ t: p.distribute, label: 'تسليم مراقبي اللجان أوراق الإجابة' });
  p.slots.forEach((sl, i) => {
    const st = toMin(sl.start), en = st + Number(sl.minutes || 0);
    rows.push({ t: sl.start, end: toTime(en), label: (p.slots.length > 1 ? (i ? 'الفترة الثانية' : 'الفترة الأولى') : 'الاختبار'), slot: true, minutes: Number(sl.minutes || 0) });
    if (i === 0 && p.slots.length > 1 && p.break_minutes > 0) rows.push({ t: toTime(en), end: toTime(en + p.break_minutes), label: 'استراحة', brk: true, minutes: p.break_minutes });
  });
  return rows;
}

/* =========================================================================
 * الدخول للقسم
 * ========================================================================= */
export async function loadExamSetupModule(sub = null) {
  injectCss();
  const bk = $('back-to-tiles-xs'); if (bk) bk.onclick = backToTiles;
  const root = $('xs-root');
  root.innerHTML = '<div class="xs-loading">جارٍ التحميل...</div>';
  await Promise.all([loadPeriods(), loadStaff()]);
  const [pid, stp] = String(sub || '').split(':');
  const p = pid && X.periods.find(x => String(x.id) === pid);
  if (p) openPeriod(p, +stp >= 1 && +stp <= 6 ? +stp : null); else drawList();
}

async function loadPeriods() {
  const { data } = await scoped('exam_periods', '*', q => q.order('created_at', { ascending: false }));
  X.periods = data || [];
}
async function loadStaff() {
  const { data } = await scoped('profiles', 'id, full_name, role', q => q.in('role', ['admin', 'deputy', 'teacher']));
  let list = data || [];
  if (currentProfile && currentProfile.role === 'owner' && !list.some(x => x.id === currentUserId)) list.push({ id: currentUserId, full_name: currentProfile.full_name, role: 'owner' });
  X.staff = list.filter(x => x.full_name).sort((a, b) => String(a.full_name).localeCompare(String(b.full_name), 'ar'));
}
const nameOf = id => (X.staff.find(s => s.id === id) || {}).full_name || '—';

/* ---------- قائمة الفترات ---------- */
function drawList() {
  X.period = null;
  setSubRoute(null, true);
  const root = $('xs-root');
  root.innerHTML = `
    <div class="xs-head"><div><h3>فترات الاختبارات</h3><p>أعدّ الفترة خطوة بخطوة، ثم اطبع النشرة وفعّلها عند بدء الاختبارات.</p></div>
      <button type="button" class="btn-primary xs-new" id="xs-new">+ إعداد فترة جديدة</button></div>
    <div class="xs-plist">${X.periods.map(p => {
      const st = STATUS[p.status] || STATUS.draft, done = doneSteps(p);
      return `<button type="button" class="xs-pcard" data-id="${p.id}">
        <div class="xs-pc-top"><b>${esc(p.name)}</b><i class="xs-st ${st[1]}">${st[0]}</i></div>
        <span>${[p.semester, p.academic_year].filter(Boolean).map(esc).join(' · ')}</span>
        <span>${p.start_date ? `${esc(hijri(p.start_date))} ← ${esc(hijri(p.end_date || p.start_date))}` : 'لم يُحدَّد التاريخ بعد'}</span>
        <div class="xs-pc-bar"><i style="width:${Math.round(done / 6 * 100)}%"></i></div><small>اكتمل ${done} من 6</small></button>`;
    }).join('') || '<div class="xs-empty">لا توجد فترات بعد. ابدأ بإعداد فترة جديدة.</div>'}</div>`;
  $('xs-new').onclick = () => newPeriod();
  root.querySelectorAll('.xs-pcard').forEach(b => b.onclick = () => openPeriod(X.periods.find(p => p.id === b.dataset.id)));
}
function doneSteps(p) {
  const s = (p.setup && p.setup.done) || {};
  return [1, 2, 3, 4, 5, 6].filter(n => s[n]).length;
}

async function newPeriod() {
  const prev = X.periods[0];
  const row = {
    name: 'اختبارات نهاية الفصل الدراسي', semester: prev ? prev.semester : 'الفصل الثاني', academic_year: prev ? prev.academic_year : '',
    committee_count: prev ? prev.committee_count : 24, day_plan: prev && prev.day_plan && prev.day_plan.slots ? { ...prev.day_plan, days_off: [], per_day: {} } : DEF_PLAN,
    setup: prev && prev.setup && prev.setup.tasks ? { tasks: prev.setup.tasks } : {}, status: 'draft', created_by: currentUserId,
    seat_start_first: prev ? prev.seat_start_first : 1, seat_start_second: prev ? prev.seat_start_second : 1, seat_start_third: prev ? prev.seat_start_third : 1, special_seat_start: prev ? prev.special_seat_start : 1,
  };
  const { data, error } = await writeWithSchool(extra => sb.from('exam_periods').insert({ ...row, ...extra }).select('*').single());
  if (error) { alert('تعذر إنشاء الفترة: ' + error.message); return; }
  X.periods.unshift(data);
  openPeriod(data, 1);
}

/* =========================================================================
 * المعالج
 * ========================================================================= */
async function openPeriod(p, step = null) {
  X.period = p;
  setSubRoute(p.id, true);
  const { data } = await scoped('exam_period_teams', 'id, team_type, member_id, role, scope, sort_order, sub_no', q => q.eq('period_id', p.id));
  X.members = data || [];
  const done = (p.setup && p.setup.done) || {};
  X.step = step || ([1, 2, 3, 4, 5, 6].find(n => !done[n]) || 6);
  drawWizard();
}

function drawWizard() {
  const p = X.period, st = STATUS[p.status] || STATUS.draft, done = (p.setup && p.setup.done) || {};
  const root = $('xs-root');
  root.innerHTML = `
    <div class="xs-wtop">
      <button type="button" class="xs-back" id="xs-back">→ الفترات</button>
      <div class="xs-wt"><b>${esc(p.name)}</b><span>${[p.semester, p.academic_year].filter(Boolean).map(esc).join(' · ')} · اكتمل ${doneSteps(p)} من 6</span></div>
      <i class="xs-st ${st[1]}">${st[0]}</i>
    </div>
    <div class="xs-wrap">
      <nav class="xs-steps">${STEPS.map(([t, d], i) => { const n = i + 1; return `<button type="button" class="xs-sb ${n === X.step ? 'cur' : ''} ${done[n] ? 'done' : ''}" data-n="${n}"><span class="xs-n">${done[n] ? '✓' : n}</span><span><b>${t}</b><small>${d}</small></span></button>`; }).join('')}</nav>
      <section class="xs-pane" id="xs-pane"></section>
    </div>`;
  $('xs-back').onclick = async () => { await loadPeriods(); drawList(); };
  root.querySelectorAll('.xs-sb').forEach(b => b.onclick = () => { X.step = +b.dataset.n; drawWizard(); });
  const pane = $('xs-pane');
  if (X.step === 1) drawStep1(pane);
  else if (X.step === 2) drawStep2(pane);
  else if (X.step === 3) drawStep3(pane);
  else if (X.step === 4) drawStep4(pane);
  else if (X.step === 5) drawStep5(pane);
  else if (X.step === 6) drawStep6(pane);
  else drawLater(pane);
}

async function savePeriod(patch) {
  const { data, error } = await sb.from('exam_periods').update(patch).eq('id', X.period.id).select('*').single();
  if (error) { alert('تعذر الحفظ: ' + error.message); return false; }
  X.period = data;
  const i = X.periods.findIndex(x => x.id === data.id); if (i >= 0) X.periods[i] = data;
  return true;
}
const markDone = (n, v = true) => ({ ...(X.period.setup || {}), done: { ...((X.period.setup || {}).done || {}), [n]: v } });
const footer = (n) => `<div class="xs-foot">${n > 1 ? `<button type="button" class="btn-secondary xs-prev" data-n="${n - 1}">→ السابق</button>` : '<span></span>'}<span class="xs-msg" id="xs-msg"></span><button type="button" class="btn-primary xs-save" id="xs-save">حفظ والمتابعة ←</button></div>`;

/* ---------- الخطوة ١: بيانات الفترة واليوم الاختباري ---------- */
function drawStep1(pane) {
  const p = X.period, plan = normPlan(p.day_plan);
  pane.innerHTML = `
    <div class="xs-h"><h4>بيانات الفترة</h4><p>اسم الفترة وتاريخها، وشكل اليوم الاختباري الذي يُبنى عليه جدول الاختبارات والمناوبات.</p></div>
    <div class="xs-grid">
      <label class="xs-f wide"><span>اسم الفترة</span><input id="xs-name" value="${esc(p.name)}"></label>
      <label class="xs-f"><span>الفصل الدراسي</span><select id="xs-sem">${['الفصل الأول', 'الفصل الثاني', 'الفصل الثالث'].map(s => `<option ${s === p.semester ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label class="xs-f"><span>العام الدراسي</span><input id="xs-year" value="${esc(p.academic_year || '')}" placeholder="1447هـ"></label>
      <label class="xs-f"><span>أول يوم اختبار</span><input type="date" id="xs-start" value="${esc(p.start_date || '')}"><small id="xs-start-h">${p.start_date ? esc(hijri(p.start_date)) : ''}</small></label>
      <label class="xs-f"><span>آخر يوم اختبار</span><input type="date" id="xs-end" value="${esc(p.end_date || '')}"><small id="xs-end-h">${p.end_date ? esc(hijri(p.end_date)) : ''}</small></label>
      <label class="xs-f wide"><span>رئيس لجان الاختبارات</span><input id="xs-chair" value="${esc((p.setup && p.setup.chair) || '')}" placeholder="مدير المدرسة"></label>
    </div>

    <div class="xs-h sub"><h4>اليوم الاختباري</h4><p>الشكل الافتراضي لليوم، ثم تستطيع تغيير عدد الفترات أو مددها لأي يوم من جدول الأيام.</p></div>
    <div class="xs-dfl"><span>الافتراضي</span><div class="xs-seg" id="xs-nslots"><button type="button" data-v="1" class="${plan.n > 1 ? '' : 'on'}">فترة واحدة</button><button type="button" data-v="2" class="${plan.n > 1 ? 'on' : ''}">فترتان</button></div></div>
    <div class="xs-grid">
      <label class="xs-f"><span>حضور لجنة التحكم</span><input type="time" id="xs-arrive" value="${esc(plan.arrive)}"></label>
      <label class="xs-f"><span>تسليم أوراق الإجابة للمراقبين</span><input type="time" id="xs-dist" value="${esc(plan.distribute)}"></label>
      <label class="xs-f"><span>بداية الاختبار</span><input type="time" id="xs-s1" value="${esc(plan.start)}"></label>
      <label class="xs-f"><span>مدة الفترة الأولى (دقيقة)</span><input type="number" min="15" step="5" id="xs-m1" value="${esc(plan.m1)}"></label>
      <label class="xs-f"><span>مدة الفترة الثانية (دقيقة)</span><input type="number" min="15" step="5" id="xs-m2" value="${esc(plan.m2)}"><small class="xs-hint">في أيام الفترتين</small></label>
      <label class="xs-f"><span>استراحة بين الفترتين</span><select id="xs-brk"><option value="1" ${plan.break_minutes > 0 ? 'selected' : ''}>نعم</option><option value="0" ${plan.break_minutes > 0 ? '' : 'selected'}>لا</option></select></label>
      <label class="xs-f ${plan.break_minutes > 0 ? '' : 'hide'}" id="xs-brkm-w"><span>مدة الاستراحة (دقيقة)</span><input type="number" min="5" step="5" id="xs-brkm" value="${esc(plan.break_minutes || 30)}"></label>
    </div>
    <div class="xs-days" id="xs-days"></div>
    <div class="xs-tl" id="xs-tl"></div>
    ${footer(1)}`;
  X._daysOff = [...plan.days_off];
  X._perDay = JSON.parse(JSON.stringify(plan.per_day || {}));
  const readBase = () => ({
    arrive: $('xs-arrive').value || '06:45', distribute: $('xs-dist').value || '07:15', start: $('xs-s1').value || '07:30',
    n: pane.querySelector('#xs-nslots .on').dataset.v === '2' ? 2 : 1,
    m1: Math.max(15, Number($('xs-m1').value) || 120), m2: Math.max(15, Number($('xs-m2').value) || 90),
    break_minutes: $('xs-brk').value === '1' ? Math.max(5, Number($('xs-brkm').value) || 30) : 0,
  });
  // التخصيص يُحفظ فقط فيما يختلف عن الافتراضي
  const cleanPerDay = (base, days) => {
    const out = {};
    Object.entries(X._perDay).forEach(([d, o]) => {
      if (!days.includes(d)) return;
      const c = {};
      if (o.n && Number(o.n) !== base.n) c.n = Number(o.n);
      const n = c.n || base.n;
      if (o.m1 && Number(o.m1) !== base.m1) c.m1 = Number(o.m1);
      if (n > 1 && o.m2 && Number(o.m2) !== base.m2) c.m2 = Number(o.m2);
      if (Object.keys(c).length) out[d] = c;
    });
    return out;
  };
  const curDays = () => { const a = $('xs-start').value, b = $('xs-end').value || a; return workDays(a, b); };
  const readPlan = () => { const base = readBase(), days = curDays(); return { ...base, slots: dayConf({ ...base, per_day: {} }).slots, per_day: cleanPerDay(base, days), days_off: X._daysOff.filter(d => days.includes(d)) }; };
  const drawDays = () => {
    const a = $('xs-start').value;
    $('xs-start-h').textContent = a ? hijri(a) : ''; $('xs-end-h').textContent = $('xs-end').value ? hijri($('xs-end').value) : '';
    const days = curDays(), plan2 = readPlan();
    if (!days.length) { $('xs-days').innerHTML = '<p class="xs-note">حدّد أول وآخر يوم اختبار لتظهر أيام الاختبار.</p>'; return; }
    const active = days.filter(d => !X._daysOff.includes(d));
    $('xs-days').innerHTML = `<div class="xs-dh">أيام الاختبار <small>${active.length} يوم اختبار · غيّر عدد الفترات أو المدة لأي يوم، أو استبعد يوم الإجازة</small></div>
      <div class="xs-dt"><div class="xs-dr hd"><span>اليوم</span><span>عدد الفترات</span><span>الفترة الأولى</span><span>الفترة الثانية</span><span>الوقت</span><span></span></div>
      ${days.map(d => {
        const off = X._daysOff.includes(d), c = dayConf(plan2, d), cust = !!plan2.per_day[d];
        const end = c.slots[c.slots.length - 1], endT = toTime(toMin(end.start) + end.minutes);
        return `<div class="xs-dr ${off ? 'off' : ''} ${cust ? 'cust' : ''}" data-d="${d}">
          <span class="xs-dn"><b>${esc(dayName(d))}</b><small>${esc(hijri(d))} · ${esc(greg(d))}</small></span>
          ${off ? '<span class="xs-offt">لا يوجد اختبار</span><span></span><span></span><span></span>' : `
          <span class="xs-seg sm"><button type="button" data-n="1" class="${c.n === 1 ? 'on' : ''}">فترة</button><button type="button" data-n="2" class="${c.n > 1 ? 'on' : ''}">فترتان</button></span>
          <span class="xs-mi"><input type="number" min="15" step="5" class="xs-dm1" value="${c.m1}"><i>د</i></span>
          <span class="xs-mi ${c.n > 1 ? '' : 'na'}">${c.n > 1 ? `<input type="number" min="15" step="5" class="xs-dm2" value="${c.m2}"><i>د</i>` : '—'}</span>
          <span class="xs-dtime">${esc(t12(c.slots[0].start))} – ${esc(t12(endT))}</span>`}
          <span class="xs-da">${cust && !off ? '<button type="button" class="xs-dreset" title="إرجاع للافتراضي">↺</button>' : ''}<button type="button" class="xs-doff" title="${off ? 'إرجاع اليوم' : 'استبعاد اليوم'}">${off ? 'إرجاع' : '✕'}</button></span>
        </div>`;
      }).join('')}</div>`;
    $('xs-days').querySelectorAll('.xs-dr[data-d]').forEach(row => {
      const d = row.dataset.d, set = (k, v) => { X._perDay[d] = { ...(X._perDay[d] || {}), [k]: v }; };
      row.querySelector('.xs-doff').onclick = () => { X._daysOff = X._daysOff.includes(d) ? X._daysOff.filter(x => x !== d) : [...X._daysOff, d]; drawDays(); drawTl(); };
      const rs = row.querySelector('.xs-dreset'); if (rs) rs.onclick = () => { delete X._perDay[d]; drawDays(); drawTl(); };
      row.querySelectorAll('.xs-seg button').forEach(bt => bt.onclick = () => { set('n', +bt.dataset.n); drawDays(); drawTl(); });
      const i1 = row.querySelector('.xs-dm1'); if (i1) i1.onchange = () => { set('m1', Math.max(15, Number(i1.value) || 0)); drawDays(); drawTl(); };
      const i2 = row.querySelector('.xs-dm2'); if (i2) i2.onchange = () => { set('m2', Math.max(15, Number(i2.value) || 0)); drawDays(); drawTl(); };
    });
  };
  // المعاينة: الأيام المتشابهة تُجمع في جدول واحد
  const drawTl = () => {
    const plan2 = readPlan(), days = curDays().filter(d => !X._daysOff.includes(d));
    const groups = new Map();
    (days.length ? days : [null]).forEach(d => { const c = dayConf(plan2, d), k = c.slots.map(x => x.start + '/' + x.minutes).join('|'); if (!groups.has(k)) groups.set(k, { d, days: [] }); if (d) groups.get(k).days.push(d); });
    $('xs-tl').innerHTML = `<div class="xs-dh">معاينة اليوم الاختباري</div>${[...groups.values()].map(g => {
      const rows = dayTimeline(plan2, g.d), lastEnd = rows.filter(r => r.end && !r.brk).pop();
      return `<div class="xs-tg">${g.days.length && groups.size > 1 ? `<div class="xs-tgh">${g.days.map(d => esc(dayName(d)) + ' ' + esc(hijri(d).replace(/\s*\d{4}.*$/, ''))).join('، ')}</div>` : ''}
        ${rows.map(r => `<div class="xs-tr ${r.slot ? 'slot' : ''} ${r.brk ? 'brk' : ''}"><span class="xs-tt">${esc(t12(r.t))}${r.end ? ` – ${esc(t12(r.end))}` : ''}</span><b>${esc(r.label)}</b>${r.minutes ? `<small>${esc(durTxt(r.minutes))}</small>` : ''}</div>`).join('')}
        ${lastEnd ? `<p class="xs-note">ينتهي آخر اختبار الساعة ${esc(t12(lastEnd.end))}.</p>` : ''}</div>`;
    }).join('')}`;
  };
  pane.querySelectorAll('#xs-nslots button').forEach(b2 => b2.onclick = () => { pane.querySelectorAll('#xs-nslots button').forEach(x => x.classList.toggle('on', x === b2)); drawDays(); drawTl(); });
  pane.oninput = e => { if (e.target.closest('.xs-grid')) { drawDays(); drawTl(); } };
  pane.onchange = e => { if (e.target.id === 'xs-brk') { $('xs-brkm-w').classList.toggle('hide', e.target.value !== '1'); drawDays(); drawTl(); } };
  drawDays(); drawTl();
  bindFooter(pane, async () => {
    const name = $('xs-name').value.trim(), a = $('xs-start').value, b = $('xs-end').value || a;
    if (!name) return 'اكتب اسم الفترة';
    if (!a) return 'حدّد أول يوم اختبار';
    if (b < a) return 'آخر يوم اختبار قبل أوله';
    const plan2 = readPlan();
    if (!curDays().some(d => !plan2.days_off.includes(d))) return 'لا يوجد يوم اختبار بين التاريخين';
    const ok = await savePeriod({ name, semester: $('xs-sem').value, academic_year: $('xs-year').value.trim(), start_date: a, end_date: b, day_plan: plan2, setup: { ...markDone(1), chair: $('xs-chair').value.trim() } });
    return ok ? null : 'تعذر الحفظ';
  });
}

function bindFooter(pane, save) {
  pane.querySelectorAll('.xs-prev').forEach(b => b.onclick = () => { X.step = +b.dataset.n; drawWizard(); });
  $('xs-save').onclick = async () => {
    const btn = $('xs-save'); btn.disabled = true; $('xs-msg').textContent = '';
    const err = await save();
    btn.disabled = false;
    if (err) { $('xs-msg').textContent = err; $('xs-msg').className = 'xs-msg err'; return; }
    X.step = Math.min(6, X.step + 1); drawWizard();
  };
}

/* ---------- الخطوة ٢: لجان العمل والمهام ---------- */
function teamTasks(key) {
  const t = teamsOf().find(x => x.key === key) || { tasks: [] }, saved = X.period.setup && X.period.setup.tasks && X.period.setup.tasks[key];
  const plan = { ...DEF_PLAN, ...(X.period.day_plan || {}) };
  return (Array.isArray(saved) ? saved : t.tasks).map(s => s.replace('{arrive}', t12(plan.arrive)).replace('{distribute}', t12(plan.distribute)).replace(/ ص صباحًا/g, ' صباحًا').replace(/ م مساءً/g, ' مساءً'));
}
function drawStep2(pane) {
  const load = new Map(); X.members.forEach(m => load.set(m.member_id, (load.get(m.member_id) || 0) + 1));
  pane.innerHTML = `
    <div class="xs-h"><h4>لجان العمل والمهام</h4><p>أضف أعضاء كل لجنة وصفة كل عضو. المهام من نشرة الاختبارات وتستطيع تعديلها، وتظهر لكل عضو في حسابه بعد تفعيل الفترة.</p></div>
    <label class="xs-f wide xs-chair"><span>رئيس لجان الاختبارات</span><b>${esc((X.period.setup && X.period.setup.chair) || 'مدير المدرسة')}</b></label>
    <datalist id="xs-staff">${X.staff.map(s => `<option value="${esc(s.full_name)}">`).join('')}</datalist>
    ${teamsOf().map(t => {
      const ms = X.members.filter(m => m.team_type === t.key).sort(memberOrder(t));
      return `<div class="xs-team" data-t="${t.key}">
        <div class="xs-th"><b class="xs-tn">${esc(t.title)}</b><button type="button" class="xs-ren" title="تعديل اسم اللجنة" aria-label="تعديل اسم اللجنة">✎</button>${t.custom || ms.length === 0 ? `<button type="button" class="xs-tdel" title="${t.custom ? 'حذف اللجنة' : 'إخفاء اللجنة من هذه الفترة'}" aria-label="حذف اللجنة">🗑</button>` : ''}<span>${ms.length ? `${ms.length} ${ms.length === 1 ? 'عضو' : ms.length === 2 ? 'عضوان' : ms.length <= 10 ? 'أعضاء' : 'عضوًا'}` : 'لم يُضف أعضاء'}</span></div>
        <div class="xs-ms">${ms.map(m => `<div class="xs-m" data-id="${m.id}">
          <span class="xs-mn">${esc(nameOf(m.member_id))}${load.get(m.member_id) > 1 ? `<i class="xs-ld" title="عضو في أكثر من لجنة">${load.get(m.member_id) === 2 ? 'لجنتان' : load.get(m.member_id) + ' لجان'}</i>` : ''}</span>
          <select class="xs-mr">${t.roles.map(r => `<option ${r === m.role ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
          ${t.scope ? `<input class="xs-msc" value="${esc(m.scope || '')}" placeholder="${t.scope === 'اللجان' ? 'اللجان: 1 – 8' : 'الصفوف'}">` : t.subs ? `<select class="xs-msub" title="بديل ملاحظ"><option value="">ليس بديلًا</option>${Array.from({ length: 12 }, (_, k) => `<option value="${k + 1}" ${m.sub_no === k + 1 ? 'selected' : ''}>بديل ملاحظ ${k + 1}</option>`).join('')}</select>` : '<span></span>'}
          <button type="button" class="xs-mx" aria-label="حذف">✕</button></div>`).join('')}</div>
        <div class="xs-add"><input class="xs-an" list="xs-staff" placeholder="اكتب اسم المعلم لإضافته"><select class="xs-ar">${t.roles.map(r => `<option>${esc(r)}</option>`).join('')}</select><button type="button" class="btn-secondary xs-ab">إضافة</button></div>
        <details class="xs-tasks"><summary>مهام اللجنة (${teamTasks(t.key).length})</summary>
          <textarea class="xs-tt-ed" rows="${Math.min(14, teamTasks(t.key).length + 2)}">${esc(teamTasks(t.key).join('\n'))}</textarea>
          <div class="xs-tk-a"><small>كل سطر مهمة.</small><button type="button" class="text-action-btn xs-tk-reset">استعادة نص النشرة</button><button type="button" class="btn-secondary xs-tk-save">حفظ المهام</button></div></details>
      </div>`;
    }).join('')}
    <div class="xs-newteam"><input class="xs-nt" placeholder="اسم لجنة جديدة، مثل: لجنة الاختبارات البديلة"><button type="button" class="btn-secondary xs-ntb">+ إضافة لجنة</button>${((X.period.setup || {}).teams || {}).hidden && X.period.setup.teams.hidden.length ? `<button type="button" class="text-action-btn xs-unhide">إظهار لجان النشرة المخفية (${X.period.setup.teams.hidden.length})</button>` : ''}</div>
    ${footer(2)}`;
  const saveTeams = async patch => {
    const cur = (X.period.setup || {}).teams || {};
    return savePeriod({ setup: { ...(X.period.setup || {}), teams: { ...cur, ...patch } } });
  };
  pane.querySelector('.xs-ntb').onclick = async () => {
    const inp = pane.querySelector('.xs-nt'); const title = inp.value.trim();
    if (!title) { inp.focus(); inp.classList.add('bad'); return; }
    if (teamsOf().some(t => t.title === title)) { alert('توجد لجنة بهذا الاسم'); return; }
    const cur = (X.period.setup || {}).teams || {};
    const key = 'c_' + Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, 'x');
    if (await saveTeams({ custom: [...(cur.custom || []), { key, title }] })) drawStep2(pane);
  };
  pane.querySelector('.xs-nt').onkeydown = e => { e.target.classList.remove('bad'); if (e.key === 'Enter') pane.querySelector('.xs-ntb').click(); };
  const uh = pane.querySelector('.xs-unhide'); if (uh) uh.onclick = async () => { if (await saveTeams({ hidden: [] })) drawStep2(pane); };
  pane.querySelectorAll('.xs-team').forEach(box => {
    const key = box.dataset.t, T = teamsOf().find(t => t.key === key);
    box.querySelector('.xs-ren').onclick = async () => {
      const v = prompt('اسم اللجنة:', T.title); if (v == null) return;
      const title = v.trim(); if (!title || title === T.title) return;
      const cur = (X.period.setup || {}).teams || {};
      const ok = T.custom
        ? await saveTeams({ custom: (cur.custom || []).map(c => (c.key === key ? { ...c, title } : c)) })
        : await saveTeams({ titles: { ...(cur.titles || {}), [key]: title === T.base ? undefined : title } });
      if (ok) drawStep2(pane);
    };
    const del = box.querySelector('.xs-tdel');
    if (del) del.onclick = async () => {
      if (X.members.some(m => m.team_type === key)) { alert('احذف أعضاء اللجنة أولًا'); return; }
      if (!confirm(T.custom ? `حذف «${T.title}»؟` : `إخفاء «${T.title}» من هذه الفترة؟ تستطيع إظهارها لاحقًا.`)) return;
      const cur = (X.period.setup || {}).teams || {};
      const ok = T.custom ? await saveTeams({ custom: (cur.custom || []).filter(c => c.key !== key) }) : await saveTeams({ hidden: [...new Set([...(cur.hidden || []), key])] });
      if (ok) drawStep2(pane);
    };
    box.querySelector('.xs-ab').onclick = async () => {
      const nm = box.querySelector('.xs-an').value.trim(); const s = X.staff.find(x => x.full_name === nm);
      if (!s) { box.querySelector('.xs-an').focus(); box.querySelector('.xs-an').classList.add('bad'); return; }
      if (X.members.some(m => m.team_type === key && m.member_id === s.id)) { alert('المعلم مضاف في هذه اللجنة'); return; }
      const row = { period_id: X.period.id, team_type: key, member_id: s.id, role: box.querySelector('.xs-ar').value, sort_order: X.members.filter(m => m.team_type === key).length };
      const { data, error } = await writeWithSchool(extra => sb.from('exam_period_teams').insert({ ...row, ...extra }).select('id, team_type, member_id, role, scope, sort_order, sub_no').single());
      if (error) { alert('تعذر الإضافة: ' + error.message); return; }
      X.members.push(data); drawStep2(pane);
    };
    box.querySelector('.xs-an').oninput = e => e.target.classList.remove('bad');
    box.querySelector('.xs-an').onkeydown = e => { if (e.key === 'Enter') box.querySelector('.xs-ab').click(); };
    box.querySelectorAll('.xs-m').forEach(row => {
      const id = row.dataset.id, m = X.members.find(x => x.id === id);
      row.querySelector('.xs-mx').onclick = async () => { const { error } = await sb.from('exam_period_teams').delete().eq('id', id); if (error) { alert(error.message); return; } X.members = X.members.filter(x => x.id !== id); drawStep2(pane); };
      row.querySelector('.xs-mr').onchange = async e => { const { error } = await sb.from('exam_period_teams').update({ role: e.target.value }).eq('id', id); if (!error) m.role = e.target.value; };
      const sb2 = row.querySelector('.xs-msub'); if (sb2) sb2.onchange = async e => { const v = e.target.value ? Number(e.target.value) : null; const { error } = await sb.from('exam_period_teams').update({ sub_no: v }).eq('id', id); if (error) alert(error.message); else m.sub_no = v; };
      const sc = row.querySelector('.xs-msc'); if (sc) sc.onchange = async e => { const v = e.target.value.trim() || null; const { error } = await sb.from('exam_period_teams').update({ scope: v }).eq('id', id); if (!error) m.scope = v; };
    });
    box.querySelector('.xs-tk-save').onclick = async () => {
      const pl = { ...DEF_PLAN, ...(X.period.day_plan || {}) };
      // الأوقات تُحفظ متغيّرات حتى تتبع وقت اليوم الاختباري إذا تغيّر
      const lines = box.querySelector('.xs-tt-ed').value.split('\n').map(s => s.trim()).filter(Boolean).map(s => s.split(t12(pl.arrive)).join('{arrive}').split(t12(pl.distribute)).join('{distribute}'));
      const setup = { ...(X.period.setup || {}), tasks: { ...((X.period.setup || {}).tasks || {}), [key]: lines } };
      if (await savePeriod({ setup })) { const b = box.querySelector('.xs-tk-save'); b.textContent = 'تم الحفظ ✓'; setTimeout(() => { b.textContent = 'حفظ المهام'; }, 1500); }
    };
    box.querySelector('.xs-tk-reset').onclick = async () => {
      const tasks = { ...((X.period.setup || {}).tasks || {}) }; delete tasks[key];
      if (await savePeriod({ setup: { ...(X.period.setup || {}), tasks } })) drawStep2(pane);
    };
  });
  bindFooter(pane, async () => {
    const empty = teamsOf().filter(t => !X.members.some(m => m.team_type === t.key));
    if (empty.length && !confirm(`لم يُضف أعضاء في: ${empty.map(t => t.title).join('، ')}.\nالمتابعة على أي حال؟`)) return 'أكمل أعضاء اللجان';
    return (await savePeriod({ setup: markDone(2) })) ? null : 'تعذر الحفظ';
  });
}

/* ---------- الخطوة ٣: جدول الاختبارات والأسئلة ---------- */
const GR = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
const GL = { first_intermediate: 'الأول المتوسط', second_intermediate: 'الثاني المتوسط', third_intermediate: 'الثالث المتوسط' };
const SUBJ = ['اللغة العربية', 'الرياضيات', 'العلوم', 'اللغة الإنجليزية', 'الدراسات الإسلامية', 'الدراسات الاجتماعية', 'المهارات الرقمية', 'التفكير الناقد', 'المهارات الحياتية والأسرية', 'التربية الفنية', 'التربية البدنية'];
const SLOTN = ['الأولى', 'الثانية'];
const shortN = n => { const p = String(n || '').trim().split(/\s+/); return p.length > 2 ? `${p[0]} ${p[p.length - 1]}` : p.join(' '); };
const activeDays = () => { const p = X.period, pl = normPlan(p.day_plan); return workDays(p.start_date, p.end_date || p.start_date).filter(d => !pl.days_off.includes(d)); };

async function loadStep3() {
  const [ses, asg, subs, sch] = await Promise.all([
    scoped('exam_sessions', 'id, exam_date, slot, start_time, subjects', q => q.eq('period_id', X.period.id)),
    scoped('exam_subject_assignments', 'id, subject_id, grade_level, responsible_teacher_id', q => q.eq('period_id', X.period.id)),
    sb.from('subjects').select('id, name'),
    scoped('class_schedules', 'teacher_id, teacher_name, grade_level, subject_name'),
  ]);
  X.sessions = ses.data || [];
  X.assign = asg.data || [];
  X.subjects = subs.data || [];
  // من يدرّس كل مادة في كل صف (من الجدول المدرسي) لاقتراح المكلّف بالأسئلة
  X.teach = new Map();
  (sch.data || []).forEach(r => {
    const t = r.teacher_id ? X.staff.find(s => s.id === r.teacher_id) : X.staff.find(s => s.full_name === r.teacher_name);
    if (!t || !r.subject_name || !r.grade_level) return;
    const sj = SUBJ.find(x => subjectMatches(r.subject_name, x)); if (!sj) return;
    const k = sj + '|' + r.grade_level;
    if (!X.teach.has(k)) X.teach.set(k, new Map());
    X.teach.get(k).set(t.id, (X.teach.get(k).get(t.id) || 0) + 1);
  });
  // مسودة الجدول من الجلسات المحفوظة
  X.grid = {};
  X.sessions.forEach(x => { X.grid[x.exam_date + '|' + x.slot] = { ...(x.subjects || {}) }; });
}

async function drawStep3(pane) {
  pane.innerHTML = '<div class="xs-loading">جارٍ التحميل...</div>';
  if (!X.period.start_date) { pane.innerHTML = `<div class="xs-soon">حدّد تاريخ الفترة في الخطوة الأولى أولًا.<br><button type="button" class="btn-secondary xs-prev" data-n="1">بيانات الفترة</button></div>`; pane.querySelector('.xs-prev').onclick = () => { X.step = 1; drawWizard(); }; return; }
  if (!X.grid || X._gridFor !== X.period.id) { await loadStep3(); X._gridFor = X.period.id; }
  drawStep3Body(pane);
}

// المواد المجدولة لكل صف (مادة ← أول جلسة لها)
function scheduled() {
  const out = new Map();
  activeDays().forEach(d => { const c = dayConf(X.period.day_plan, d); for (let n = 1; n <= c.n; n++) { const g = X.grid[d + '|' + n] || {}; GR.forEach(gr => { if (g[gr]) { const k = g[gr] + '|' + gr; if (!out.has(k)) out.set(k, { subject: g[gr], grade: gr, date: d, slot: n }); } }); } });
  return out;
}

function drawStep3Body(pane) {
  const p = X.period, days = activeDays(), setup = p.setup || {};
  const sch = scheduled();
  const dup = new Set(); { const seen = new Map(); days.forEach(d => { const c = dayConf(p.day_plan, d); for (let n = 1; n <= c.n; n++) GR.forEach(gr => { const v = (X.grid[d + '|' + n] || {})[gr]; if (!v) return; const k = v + '|' + gr; if (seen.has(k)) { dup.add(k); } else seen.set(k, 1); }); }); }
  const asgFor = (sj, gr) => { const sid = (X.subjects.find(x => x.name === sj) || {}).id; return X.assign.find(a => a.subject_id === sid && a.grade_level === gr); };
  const printDays = setup.print_days || {};
  // مراجعة التصحيح: لكل مادة في كل صف مصحح ومراجع (وقد يكون للمادة أكثر من مصحح)
  const review = Array.isArray(setup.review) ? setup.review : [];
  const sjOpts = (v) => `<option value="">—</option>${SUBJ.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}`;
  const tOpts = (sj, gr, cur) => {
    const tm = X.teach.get(sj + '|' + gr) || new Map(), top = [...tm.keys()];
    const rest = X.staff.filter(s => !tm.has(s.id));
    return `<option value="">— اختر المعلم —</option>${top.length ? `<optgroup label="يدرّس المادة لهذا الصف">${top.map(id => `<option value="${id}" ${id === cur ? 'selected' : ''}>${esc(nameOf(id))}</option>`).join('')}</optgroup>` : ''}<optgroup label="بقية المعلمين">${rest.map(s => `<option value="${s.id}" ${s.id === cur ? 'selected' : ''}>${esc(s.full_name)}</option>`).join('')}</optgroup>`;
  };
  const rowsQ = [...sch.values()].sort((a, b) => SUBJ.indexOf(a.subject) - SUBJ.indexOf(b.subject) || GR.indexOf(a.grade) - GR.indexOf(b.grade));
  const revRows = rowsQ.flatMap(r => { const ex = review.filter(x => x.sj === r.subject && x.g === r.grade); return ex.length ? ex.map(x => ({ ...x })) : [{ sj: r.subject, g: r.grade, t: '', r: '' }]; });
  const subjList = [...new Set(rowsQ.map(r => r.subject))];
  const qBlock = () => `
    <div class="xs-h sub"><h4>المكلّفون بإعداد الأسئلة</h4><p>المعلم المسؤول عن أسئلة كل مادة وتصويرها وتسليمها. يظهر في القائمة أولًا من يدرّس المادة لهذا الصف حسب الجدول المدرسي.</p></div>
    ${rowsQ.length ? `<div class="xs-qt"><div class="xs-qr hd"><span>المادة</span><span>الصف</span><span>موعد الاختبار</span><span>المعلم المكلّف</span></div>
      ${rowsQ.map(r => { const a = asgFor(r.subject, r.grade); return `<div class="xs-qr" data-sj="${esc(r.subject)}" data-g="${r.grade}"><b>${esc(r.subject)}</b><span>${GL[r.grade]}</span><small>${esc(dayName(r.date))} ${esc(hijri(r.date).replace(/\s*\d{4}.*$/, ''))} · ${dayConf(p.day_plan, r.date).n > 1 ? 'الفترة ' + SLOTN[r.slot - 1] : ''}</small><select class="xs-qtch">${tOpts(r.subject, r.grade, a && a.responsible_teacher_id)}</select></div>`; }).join('')}</div>
      <button type="button" class="text-action-btn" id="xs-q-auto">تعبئة تلقائية من الجدول المدرسي (للخانات الفارغة)</button>` : '<p class="xs-note">اختر المواد في الجدول أعلاه لتظهر هنا.</p>'}

    <div class="xs-h sub"><h4>تصوير الأسئلة وتسليمها</h4><p>يوم تصوير أسئلة كل مادة، وآخر موعد لتسليم الأسئلة الأساسية والبديلة وأسئلة اللجنة الخاصة.</p></div>
    <div class="xs-grid"><label class="xs-f"><span>آخر موعد لتسليم الأسئلة</span><input type="date" id="xs-qdl" value="${esc(setup.q_deadline || '')}"><small>${setup.q_deadline ? esc(hijri(setup.q_deadline)) : ''}</small></label>
      <label class="xs-f"><span>المسؤول عن استلام المظاريف</span><select id="xs-env">${`<option value="">—</option>` + X.staff.filter(s => s.role !== 'teacher').concat(X.staff.filter(s => s.role === 'teacher')).map(s => `<option value="${s.id}" ${s.id === setup.envelopes_to ? 'selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select></label></div>
    ${subjList.length ? `<div class="xs-pd">${subjList.map(sj => `<label class="xs-pdi"><b>${esc(sj)}</b><input type="date" class="xs-pdd" data-sj="${esc(sj)}" value="${esc(printDays[sj] || '')}"><small>${printDays[sj] ? esc(dayName(printDays[sj]) + ' ' + hijri(printDays[sj])) : ''}</small></label>`).join('')}</div>` : ''}`;
  pane.innerHTML = `
    <div class="xs-h"><h4>جدول الاختبارات</h4><p>اختر مادة كل صف في كل فترة. الأوقات من اليوم الاختباري في الخطوة الأولى، ويُبنى عليه توزيع الملاحظين وغياب المواد.</p></div>
    <div class="xs-st3"><div class="xs-sr hd"><span>اليوم</span><span>الفترة</span>${GR.map(g => `<span>${GL[g]}</span>`).join('')}</div>
    ${days.map(d => { const c = dayConf(p.day_plan, d); return c.slots.map((sl, i) => { const n = i + 1, g = X.grid[d + '|' + n] || {}, end = toTime(toMin(sl.start) + sl.minutes);
      return `<div class="xs-sr ${i ? 'cont' : ''}" data-k="${d}|${n}">
        <span class="xs-dn">${i ? '' : `<b>${esc(dayName(d))}</b><small>${esc(hijri(d))}</small>`}</span>
        <span class="xs-sl"><b>${c.n > 1 ? SLOTN[i] : 'الاختبار'}</b><small>${esc(t12(sl.start))} – ${esc(t12(end))}</small></span>
        ${GR.map(gr => `<select class="xs-sj ${g[gr] && dup.has(g[gr] + '|' + gr) ? 'dup' : ''}" data-g="${gr}">${sjOpts(g[gr] || '')}</select>`).join('')}</div>`; }).join(''); }).join('')}
    </div>
    ${dup.size ? `<p class="xs-warn">مادة مكررة لنفس الصف: ${[...dup].map(k => { const [sj, gr] = k.split('|'); return esc(sj) + ' (' + GL[gr] + ')'; }).join('، ')}</p>` : ''}
    <p class="xs-note">${GR.map(gr => { const n = rowsQ.filter(r => r.grade === gr).length; return `${GL[gr]}: ${n === 0 ? 'لا توجد مواد' : n === 1 ? 'مادة واحدة' : n === 2 ? 'مادتان' : n + (n <= 10 ? ' مواد' : ' مادة')}`; }).join(' · ')}</p>

    <div class="xs-h sub"><h4>إعداد الأسئلة وتصويرها</h4></div>
    <label class="xs-qc"><input type="checkbox" id="xs-qcentral" ${setup.q_central ? 'checked' : ''}><span><b>الأسئلة مركزية — لا يوجد مكلّفون بإعداد الأسئلة وتصويرها</b><small>تُخفى أقسام المكلّفين والتصوير من المعالج والنشرة، وتبقى بياناتها محفوظة إن احتجتها لاحقًا.</small></span></label>
    ${setup.q_central ? '' : qBlock()}
    <div class="xs-h sub"><h4>لجان مراجعة التصحيح</h4><p>لكل مادة في كل صف: المصحح ومن يراجع تصحيحه. ويمكن إضافة أكثر من مصحح للمادة نفسها.</p></div>
    ${revRows.length ? `<div class="xs-qt xs-rv"><div class="xs-qr hd"><span>المادة</span><span>الصف</span><span>المصحح</span><span>المراجع</span><span></span></div>
      ${revRows.map((x, i) => { const first = i === 0 || revRows[i - 1].sj !== x.sj || revRows[i - 1].g !== x.g; const last = i === revRows.length - 1 || revRows[i + 1].sj !== x.sj || revRows[i + 1].g !== x.g;
        return `<div class="xs-qr ${first ? '' : 'cont'}" data-i="${i}"><b>${first ? esc(x.sj) : ''}</b><span>${first ? GL[x.g] : ''}</span>
          <select class="xs-rt">${tOpts(x.sj, x.g, x.t).replace('— اختر المعلم —', '— اختر المصحح —')}</select><select class="xs-rr">${tOpts(x.sj, x.g, x.r).replace('— اختر المعلم —', '— اختر المراجع —')}</select>
          <span class="xs-ra">${last ? '<button type="button" class="xs-radd" title="مصحح آخر لهذه المادة">+</button>' : ''}${first ? '' : '<button type="button" class="xs-mx xs-rdel" aria-label="حذف">✕</button>'}</span></div>`; }).join('')}</div>
      <button type="button" class="text-action-btn" id="xs-rauto">تعبئة تلقائية: المصحح معلم المادة، والمراجع زميل يدرّس المادة نفسها</button>` : '<p class="xs-note">اختر المواد في الجدول أعلاه لتظهر هنا.</p>'}
    <div class="xs-h sub"><h4>تعليمات التصحيح والمراجعة</h4><p>تُطبع في النشرة تحت لجان مراجعة التصحيح. كل سطر بند.</p></div>
    <div class="xs-mkn">${markNotes().map((x, i) => `<label class="xs-f wide"><span>${esc(x.title)}</span><textarea class="xs-mkt" data-i="${i}" rows="${Math.max(3, x.items.length + 1)}">${esc(x.items.join('\n'))}</textarea></label>`).join('')}
      <button type="button" class="text-action-btn" id="xs-mkreset">استعادة النص الافتراضي</button></div>
    ${footer(3)}`;
  pane.querySelectorAll('.xs-mkt').forEach(ta => ta.onchange = async () => {
    const cur = markNotes().map(x => ({ ...x }));
    cur[+ta.dataset.i].items = ta.value.split('\n').map(x => x.trim()).filter(Boolean);
    await saveSetup({ mark_notes: cur });
  });
  $('xs-mkreset').onclick = async () => { if (!confirm('استعادة نص التعليمات الافتراضي؟')) return; await saveSetup({ mark_notes: null }); drawStep3Body(pane); };

  // الجدول
  pane.querySelectorAll('.xs-sr[data-k]').forEach(row => row.querySelectorAll('.xs-sj').forEach(sel => sel.onchange = () => {
    const k = row.dataset.k; X.grid[k] = { ...(X.grid[k] || {}), [sel.dataset.g]: sel.value }; if (!sel.value) delete X.grid[k][sel.dataset.g];
    drawStep3Body(pane);
  }));
  // المكلّفون: تُحفظ مباشرة
  const saveAsg = async (sj, gr, tid) => {
    let sid = (X.subjects.find(x => x.name === sj) || {}).id;
    if (!sid) { const { data, error } = await sb.from('subjects').insert({ name: sj }).select('id, name').single(); if (error) { alert(error.message); return; } X.subjects.push(data); sid = data.id; }
    const a = X.assign.find(x => x.subject_id === sid && x.grade_level === gr);
    if (!tid) { if (a) { await sb.from('exam_subject_assignments').delete().eq('id', a.id); X.assign = X.assign.filter(x => x !== a); } return; }
    if (a) { const { error } = await sb.from('exam_subject_assignments').update({ responsible_teacher_id: tid }).eq('id', a.id); if (!error) a.responsible_teacher_id = tid; else alert(error.message); return; }
    const { data, error } = await writeWithSchool(extra => sb.from('exam_subject_assignments').insert({ period_id: X.period.id, subject_id: sid, grade_level: gr, responsible_teacher_id: tid, ...extra }).select('id, subject_id, grade_level, responsible_teacher_id').single());
    if (error) alert('تعذر الحفظ: ' + error.message); else X.assign.push(data);
  };
  pane.querySelectorAll('.xs-qr[data-sj]').forEach(r => { r.querySelector('.xs-qtch').onchange = e => saveAsg(r.dataset.sj, r.dataset.g, e.target.value); });
  const qa = $('xs-q-auto'); if (qa) qa.onclick = async () => {
    for (const r of rowsQ) { if (asgFor(r.subject, r.grade)) continue; const tm = X.teach.get(r.subject + '|' + r.grade); if (!tm || !tm.size) continue; const best = [...tm.entries()].sort((a, b) => b[1] - a[1])[0][0]; await saveAsg(r.subject, r.grade, best); }
    drawStep3Body(pane);
  };
  // التصوير
  const saveSetup = async patch => savePeriod({ setup: { ...(X.period.setup || {}), ...patch } });
  pane.querySelectorAll('.xs-pdd').forEach(i => i.onchange = async () => { const pd = { ...((X.period.setup || {}).print_days || {}) }; if (i.value) pd[i.dataset.sj] = i.value; else delete pd[i.dataset.sj]; await saveSetup({ print_days: pd }); drawStep3Body(pane); });
  const qdl = $('xs-qdl'); if (qdl) qdl.onchange = async e => { await saveSetup({ q_deadline: e.target.value || null }); drawStep3Body(pane); };
  const env = $('xs-env'); if (env) env.onchange = async e => { await saveSetup({ envelopes_to: e.target.value || null }); };
  $('xs-qcentral').onchange = async e => { if (await saveSetup({ q_central: e.target.checked })) drawStep3Body(pane); };
  // مراجعة التصحيح
  const saveRev = async rows => { await saveSetup({ review: rows.filter(x => x.t || x.r).map(({ sj, g, t, r }) => ({ sj, g, t: t || null, r: r || null })) }); drawStep3Body(pane); };
  pane.querySelectorAll('.xs-rv .xs-qr[data-i]').forEach(row => {
    const i = +row.dataset.i;
    row.querySelector('.xs-rt').onchange = e => { revRows[i].t = e.target.value; if (revRows[i].t && revRows[i].t === revRows[i].r) { alert('المراجع لا يكون المصحح نفسه'); revRows[i].r = ''; } saveRev(revRows); };
    row.querySelector('.xs-rr').onchange = e => { if (e.target.value && e.target.value === revRows[i].t) { alert('المراجع لا يكون المصحح نفسه'); drawStep3Body(pane); return; } revRows[i].r = e.target.value; saveRev(revRows); };
    const ad = row.querySelector('.xs-radd'); if (ad) ad.onclick = () => { const rows = [...revRows]; rows.splice(i + 1, 0, { sj: revRows[i].sj, g: revRows[i].g, t: '', r: '' }); X.period.setup = { ...(X.period.setup || {}), review: rows }; drawStep3Body(pane); };
    const dl = row.querySelector('.xs-rdel'); if (dl) dl.onclick = () => saveRev(revRows.filter((_, k) => k !== i));
  });
  const ra = $('xs-rauto'); if (ra) ra.onclick = async () => {
    const out = [];
    rowsQ.forEach(r => {
      const cur = revRows.filter(x => x.sj === r.subject && x.g === r.grade && (x.t || x.r));
      if (cur.length) { out.push(...cur); return; }
      const tm = X.teach.get(r.subject + '|' + r.grade) || new Map();
      const correctors = [...tm.keys()];
      const pool = [...new Set(GR.flatMap(gr => [...((X.teach.get(r.subject + '|' + gr) || new Map()).keys())]))];
      if (!correctors.length) { out.push({ sj: r.subject, g: r.grade, t: '', r: '' }); return; }
      correctors.forEach((t, k) => { const others = pool.filter(id => id !== t); out.push({ sj: r.subject, g: r.grade, t, r: others.length ? others[k % others.length] : '' }); });
    });
    await saveRev(out);
  };
  bindFooter(pane, async () => {
    if (dup.size) return 'أزل المواد المكررة أولًا';
    const err = await saveSessions(); if (err) return err;
    const missing = (X.period.setup || {}).q_central ? [] : rowsQ.filter(r => !asgFor(r.subject, r.grade));
    if (missing.length && !confirm(`لم يُحدَّد المكلّف بالأسئلة لـ ${missing.length} ${missing.length <= 10 ? 'مواد' : 'مادة'}. المتابعة على أي حال؟`)) return 'أكمل المكلّفين بالأسئلة';
    const st = markDone(3); if (Array.isArray(st.review)) st.review = st.review.filter(x => x.t || x.r);
    return (await savePeriod({ setup: st })) ? null : 'تعذر الحفظ';
  });
}

// حفظ الجدول في جلسات الاختبار (تُستخدم في توزيع الملاحظين ولجنتي اليوم)
async function saveSessions() {
  const p = X.period, want = [];
  activeDays().forEach(d => { const c = dayConf(p.day_plan, d); c.slots.forEach((sl, i) => { const subjects = { ...(X.grid[d + '|' + (i + 1)] || {}) }; if (Object.keys(subjects).length) want.push({ exam_date: d, slot: i + 1, start_time: sl.start, subjects }); }); });
  const key = x => x.exam_date + '|' + x.slot;
  const gone = X.sessions.filter(x => !want.some(w => key(w) === key(x)));
  if (gone.length) {
    const { data: pr } = await scoped('exam_proctors', 'session_id', q => q.in('session_id', gone.map(g => g.id)));
    if (pr && pr.length && !confirm(`سيُحذف ${gone.length} ${gone.length <= 10 ? 'جلسات' : 'جلسة'} من الجدول، ومعها ${pr.length} تكليف ملاحظة. المتابعة؟`)) return 'لم يُحفظ الجدول';
    for (const g of gone) { const { error } = await sb.from('exam_sessions').delete().eq('id', g.id); if (error) return 'تعذر الحذف: ' + error.message; }
  }
  for (const w of want) {
    const ex = X.sessions.find(x => key(x) === key(w));
    const { error } = ex ? await sb.from('exam_sessions').update({ start_time: w.start_time, subjects: w.subjects }).eq('id', ex.id)
      : await writeWithSchool(extra => sb.from('exam_sessions').insert({ ...w, period_id: p.id, ...extra }));
    if (error) return 'تعذر حفظ الجدول: ' + error.message;
  }
  const { data } = await scoped('exam_sessions', 'id, exam_date, slot, start_time, subjects', q => q.eq('period_id', p.id));
  X.sessions = data || [];
  return null;
}

/* ---------- الخطوة ٤: الملاحظون والمناوبات ---------- */
async function drawStep4(pane) {
  const p = X.period, setup = p.setup || {}, pl = normPlan(p.day_plan);
  const firstEnd = toTime(toMin(pl.start) + pl.m1);
  const lastEnd = activeDays().reduce((m, d) => { const c = dayConf(p.day_plan, d), sl = c.slots[c.slots.length - 1]; return Math.max(m, toMin(sl.start) + sl.minutes); }, toMin(firstEnd));
  const dt = { before_from: pl.arrive, before_to: pl.start, after_from: firstEnd, after_to: toTime(lastEnd), ...(setup.duty_times || {}) };
  const duties = Array.isArray(setup.duties) ? setup.duties : [];
  // مواقع المناوبة خاصة بفترة الاختبارات (تختلف مسمياتها عن المناوبة المعتادة): تُكتب وتُعتمد للفترة
  const used = duties.flatMap(d => [d.before, d.after]).filter(Boolean);
  const places = [...new Set([...(Array.isArray(setup.duty_places) ? setup.duty_places : []), ...used])];
  const { data: sesN } = await scoped('exam_sessions', 'id', q => q.eq('period_id', p.id));
  pane.innerHTML = `
    <div class="xs-h"><h4>الملاحظون</h4><p>توزيع الملاحظين على لجان كل جلسة في جدول الاختبارات، بعدالة بين المعلمين ودون تكرار الملاحظ في اللجنة نفسها ما أمكن.</p></div>
    <div class="xs-grid"><label class="xs-f"><span>عدد لجان الاختبار</span><input type="number" min="1" id="xs-cc" value="${esc(p.committee_count || 1)}"><small class="xs-hint">يُستكمل تسكين الطلاب في الخطوة الخامسة</small></label></div>
    ${zonesHtml()}
    ${(sesN || []).length ? '<div id="xs-px" class="xs-px"></div>' : '<div class="xs-soon">أكمل جدول الاختبارات في الخطوة الثالثة لتظهر جلسات التوزيع.</div>'}

    <div class="xs-h sub"><h4>مهام الملاحظ</h4><p>تُطبع في النشرة تحت قائمة الملاحظين وخانات توقيعهم، وتصل لكل ملاحظ للتوقيع. كل سطر بند، والسطر المبدوء بـ «-» بند فرعي، والمبدوء بـ «*» سطر ختامي.</p></div>
    <textarea id="xs-pnotes" class="xs-pnotes" rows="10">${esc(proctorNotesText())}</textarea>
    <div class="xs-row-btns" style="margin-top:6px"><button type="button" class="text-action-btn" id="xs-pnreset">استعادة النص الافتراضي</button><small class="xs-note" id="xs-pnmsg"></small></div>

    <div class="xs-h sub"><h4>المناوبات أثناء فترة الاختبارات</h4><p>موقع كل مناوب قبل بدء الاختبار ووقت انصراف الطلاب. تظهر في النشرة، ويراها المعلم في حسابه بعد التفعيل.</p></div>
    <div class="xs-grid">
      <label class="xs-f"><span>المناوبة قبل الاختبار: من</span><input type="time" class="xs-dtm" data-k="before_from" value="${esc(dt.before_from)}"></label>
      <label class="xs-f"><span>إلى</span><input type="time" class="xs-dtm" data-k="before_to" value="${esc(dt.before_to)}"></label>
      <label class="xs-f"><span>مناوبة الانصراف: من</span><input type="time" class="xs-dtm" data-k="after_from" value="${esc(dt.after_from)}"></label>
      <label class="xs-f"><span>إلى</span><input type="time" class="xs-dtm" data-k="after_to" value="${esc(dt.after_to)}"></label>
    </div>
    <div class="xs-dpl"><b>مواقع المناوبة المعتمدة للفترة</b>
      <div class="xs-dpc">${places.map(x => `<span class="xs-chip">${esc(x)}<button type="button" class="xs-dpx" data-v="${esc(x)}" aria-label="حذف الموقع" ${used.includes(x) ? 'disabled title="مستخدم في المناوبات"' : ''}>✕</button></span>`).join('') || '<small>لم تُعتمد مواقع بعد.</small>'}</div>
      <div class="xs-dpa"><input id="xs-dpn" placeholder="اكتب اسم الموقع، مثل: بوابة خروج الطلاب"><button type="button" class="btn-secondary" id="xs-dpadd">اعتماد الموقع</button></div></div>
    <datalist id="xs-places">${places.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="xs-staff4">${X.staff.map(x => `<option value="${esc(x.full_name)}">`).join('')}</datalist>
    <div class="xs-qt xs-du"><div class="xs-qr hd"><span>#</span><span>المناوب</span><span>قبل الاختبار (${esc(t12(dt.before_from))} – ${esc(t12(dt.before_to))})</span><span>الانصراف (${esc(t12(dt.after_from))} – ${esc(t12(dt.after_to))})</span><span>ملاحظة</span><span></span></div>
      ${duties.map((d, i) => `<div class="xs-qr" data-i="${i}"><span class="xs-num">${i + 1}</span><b>${esc(nameOf(d.t))}</b>
        <input class="xs-dp" data-k="before" list="xs-places" value="${esc(d.before || '')}" placeholder="الموقع">
        <input class="xs-dp" data-k="after" list="xs-places" value="${esc(d.after || '')}" placeholder="الموقع">
        <input class="xs-dp" data-k="note" value="${esc(d.note || '')}" placeholder="مثل: من 7:00 ص إلى 3:00 م">
        <button type="button" class="xs-mx" aria-label="حذف">✕</button></div>`).join('') || '<p class="xs-note" style="padding:10px 12px">لم يُضف مناوبون بعد.</p>'}
    </div>
    <div class="xs-add"><input id="xs-dn" list="xs-staff4" placeholder="اسم المناوب"><input id="xs-dbefore" list="xs-places" placeholder="موقعه قبل الاختبار"><button type="button" class="btn-secondary" id="xs-dadd">إضافة</button></div>
    <label class="xs-chk"><input type="checkbox" id="xs-susp" ${setup.suspend_duty === false ? '' : 'checked'}> إيقاف المناوبات المعتادة (الصباح والفسحة والصلاة) في أيام الاختبار، وتُستأنف بعد الفترة تلقائيًا</label>
    ${footer(4)}`;
  if ($('xs-px')) { const m = await import('./exam-proctors.js?v=' + ASSET_VERSION); await m.renderProctorStep($('xs-px'), p); }
  const saveSetup = async patch => savePeriod({ setup: { ...(X.period.setup || {}), ...patch } });
  bindZones(pane);
  $('xs-pnotes').onchange = async e => { const v = e.target.value.trim(); if (await saveSetup({ proctor_notes: v && v !== PROCTOR_NOTES.trim() ? v : null })) $('xs-pnmsg').textContent = 'حُفظت مهام الملاحظ'; };
  $('xs-pnreset').onclick = async () => { if (!confirm('استعادة نص مهام الملاحظ الافتراضي؟')) return; if (await saveSetup({ proctor_notes: null })) drawStep4(pane); };
  $('xs-cc').onchange = async e => { const n = Math.max(1, parseInt(e.target.value, 10) || 1); if (await savePeriod({ committee_count: n })) drawStep4(pane); };
  pane.querySelectorAll('.xs-dtm').forEach(i => i.onchange = async () => { await saveSetup({ duty_times: { ...dt, [i.dataset.k]: i.value } }); drawStep4(pane); });
  // حفظ المناوبات فور الكتابة أو الاختيار: الحفظات تُنفَّذ بالترتيب، وكل حفظ يبني على آخر نسخة محفوظة
  // (لا على نسخة وقت رسم الصفحة) حتى لا يمحو تعديلٌ تعديلًا سبقه
  const curSetup = () => X.period.setup || {};
  const queue = fn => (X.dutyQ = (X.dutyQ || Promise.resolve()).then(() => savePeriod({ setup: { ...curSetup(), ...fn(curSetup()) } })).catch(() => false));
  const setDuty = (i, k, v) => queue(su => { const list = (su.duties || []).map(x => ({ ...x })); if (list[i]) list[i][k] = v; return { duties: list }; });
  const addPlace = v => queue(su => { const pl = Array.isArray(su.duty_places) ? su.duty_places : []; return pl.includes(v) ? {} : { duty_places: [...pl, v] }; });
  pane.querySelectorAll('.xs-du .xs-qr[data-i]').forEach(row => {
    const i = +row.dataset.i;
    row.querySelectorAll('.xs-dp').forEach(inp => {
      let tm = null;
      inp.oninput = () => { clearTimeout(tm); tm = setTimeout(() => setDuty(i, inp.dataset.k, inp.value.trim()), 500); };
      inp.onchange = async () => {
        clearTimeout(tm); const v = inp.value.trim();
        setDuty(i, inp.dataset.k, v);
        if (inp.dataset.k !== 'note' && v && !places.includes(v)) { places.push(v); addPlace(v); const dl = $('xs-places'); if (dl) dl.insertAdjacentHTML('beforeend', `<option value="${esc(v)}">`); }
      };
    });
    row.querySelector('.xs-mx').onclick = async () => { await queue(su => ({ duties: (su.duties || []).filter((_, k) => k !== i) })); drawStep4(pane); };
  });
  $('xs-dadd').onclick = async () => {
    const t = X.staff.find(x => x.full_name === $('xs-dn').value.trim());
    if (!t) { $('xs-dn').classList.add('bad'); $('xs-dn').focus(); return; }
    if ((curSetup().duties || []).some(d => d.t === t.id)) { alert('المعلم مضاف في المناوبات'); return; }
    const pv = $('xs-dbefore').value.trim();
    await queue(su => ({ duties: [...(su.duties || []), { t: t.id, before: pv, after: pv, note: '' }], ...(pv && !places.includes(pv) ? { duty_places: [...new Set([...(su.duty_places || []), ...places, pv])] } : {}) })); drawStep4(pane);
  };
  $('xs-dn').oninput = e => e.target.classList.remove('bad');
  $('xs-dpadd').onclick = async () => { const v = $('xs-dpn').value.trim(); if (!v) { $('xs-dpn').focus(); return; } await queue(su => ({ duty_places: [...new Set([...(su.duty_places || []), ...places, v])] })); drawStep4(pane); };
  $('xs-dpn').onkeydown = e => { if (e.key === 'Enter') $('xs-dpadd').click(); };
  pane.querySelectorAll('.xs-dpx').forEach(b => b.onclick = async () => { await queue(() => ({ duty_places: places.filter(x => x !== b.dataset.v) })); drawStep4(pane); });
  $('xs-susp').onchange = e => saveSetup({ suspend_duty: e.target.checked });
  bindFooter(pane, async () => {
    // أي حقل لم يُغادَر بعد (الاختيار من القائمة ثم الضغط على الحفظ مباشرة) يُحفظ أولًا
    pane.querySelectorAll('.xs-du .xs-dp').forEach(inp => { const i = +inp.closest('.xs-qr').dataset.i, d = (curSetup().duties || [])[i]; if (d && (d[inp.dataset.k] || '') !== inp.value.trim()) setDuty(i, inp.dataset.k, inp.value.trim()); });
    await X.dutyQ;
    const { data: pr } = await scoped('exam_proctors', 'id', q => q.eq('period_id', p.id).limit(1));
    if (!(pr && pr.length) && !confirm('لم يُوزَّع الملاحظون بعد. المتابعة على أي حال؟')) return 'وزّع الملاحظين أولًا';
    return (await savePeriod({ setup: markDone(4) })) ? null : 'تعذر الحفظ';
  });
}

/* ---------- مراقبو اللجان ونطاقاتهم، والملاحظون الثابتون ---------- */
const supsOf = () => X.members.filter(m => m.team_type === 'supervision' && m.role === 'مراقب لجان').sort((a, b) => a.sort_order - b.sort_order);
// نطاقات من حُذفوا من مراقبي اللجان لا تُعرض ولا تُطبع
const zonesCfg = () => { const ps = X.period.proctor_settings || {}, cur = new Set(supsOf().map(m => m.member_id));
  return { zones: (Array.isArray(ps.zones) ? ps.zones : []).filter(z => cur.has(z.sup)), pinned: Object.fromEntries(Object.entries(ps.pinned || {}).filter(([, sup]) => cur.has(sup))) }; };
function zonesHtml() {
  const N = Number(X.period.committee_count) || 0, sups = supsOf(), { zones, pinned } = zonesCfg();
  const zFor = id => zones.find(z => z.sup === id) || {};
  const owner = c => { const z = zones.find(z => c >= Number(z.from) && c <= Number(z.to) && sups.some(m => m.member_id === z.sup)); return z ? z.sup : null; };
  const cnt = new Map(); for (let c = 1; c <= N; c++) { zones.filter(z => sups.some(m => m.member_id === z.sup) && c >= Number(z.from) && c <= Number(z.to)).forEach(() => cnt.set(c, (cnt.get(c) || 0) + 1)); }
  const miss = [], over = []; for (let c = 1; c <= N; c++) { if (!cnt.get(c)) miss.push(c); else if (cnt.get(c) > 1) over.push(c); }
  const hue = i => ['#E6F1FB|#0C447C', '#E1F5EE|#085041', '#FAEEDA|#633806', '#FBEAF0|#72243E', '#EEEDFE|#3C3489', '#FAECE7|#712B13'][i % 6].split('|');
  const sIdx = id => sups.findIndex(m => m.member_id === id);
  const pinnedOf = sup => Object.keys(pinned).filter(id => pinned[id] === sup);
  return `<div class="xs-h sub"><h4>توزيع اللجان على المراقبين</h4><p>حدّد لجان كل مراقب (من لجنة إلى لجنة) حسب الوضع، ثم الملاحظين الثابتين في لجانه. بقية الملاحظين يوزَّعون على كل اللجان، والمراقبون لا يُكلَّفون بالملاحظة.</p></div>
    ${sups.length ? `<div class="xs-zones">${sups.map((m, i) => { const z = zFor(m.member_id), [bg, fg] = hue(i), pins = pinnedOf(m.member_id);
      return `<div class="xs-zone" data-sup="${m.member_id}" style="--zb:${bg};--zf:${fg}">
        <div class="xs-zh"><b>${esc(nameOf(m.member_id))}</b><span>مراقب لجان</span></div>
        <div class="xs-zr"><label>من لجنة<input type="number" min="1" max="${N}" class="xs-zf" value="${esc(z.from || '')}"></label><label>إلى لجنة<input type="number" min="1" max="${N}" class="xs-zt" value="${esc(z.to || '')}"></label>
          <small>${z.from && z.to ? `${Number(z.to) - Number(z.from) + 1} ${Number(z.to) - Number(z.from) + 1 <= 10 ? 'لجان' : 'لجنة'}` : ''}</small></div>
        <div class="xs-zp"><span>الملاحظون الثابتون في لجانه${pins.length ? ` (${pins.length})` : ''}</span>
          <div class="xs-zc">${pins.map(id => `<i class="xs-pin" data-id="${id}">${esc(shortN(nameOf(id)))}<button type="button" aria-label="إزالة">✕</button></i>`).join('') || '<em>لا يوجد</em>'}</div>
          <div class="xs-zadd"><input class="xs-zpn" list="xs-staff4" placeholder="أضف ملاحظًا ثابتًا"><button type="button" class="btn-secondary xs-zpa">إضافة</button></div></div>
      </div>`; }).join('')}</div>
      <div class="xs-cmap">${Array.from({ length: N }, (_, k) => { const c = k + 1, o = owner(c), i = sIdx(o), [bg, fg] = i >= 0 ? hue(i) : ['#FCEBEB', '#A32D2D']; return `<span style="background:${bg};color:${fg}" title="${o ? esc(nameOf(o)) : 'بلا مراقب'}" class="${over.includes(c) ? 'ov' : ''}">${c}</span>`; }).join('')}</div>
      ${miss.length ? `<p class="xs-warn">لجان بلا مراقب: ${miss.join('، ')}</p>` : ''}${over.length ? `<p class="xs-warn">لجان عند أكثر من مراقب: ${over.join('، ')}</p>` : ''}
      <button type="button" class="text-action-btn" id="xs-zauto">تقسيم اللجان بالتساوي على المراقبين</button>` : ''}
    <div class="xs-add"><input id="xs-supn" list="xs-staff4" placeholder="إضافة مراقب لجان"><span></span><button type="button" class="btn-secondary" id="xs-supa">إضافة مراقب</button></div>`;
}
function bindZones(pane) {
  const N = Number(X.period.committee_count) || 0;
  const saveCfg = async patch => { const ps = { ...(X.period.proctor_settings || {}), ...patch }; return savePeriod({ proctor_settings: ps }); };
  const syncScope = async zones => { for (const m of supsOf()) { const z = zones.find(x => x.sup === m.member_id); const sc = z && z.from && z.to ? `${z.from} – ${z.to}` : null; if (m.scope !== sc) { await sb.from('exam_period_teams').update({ scope: sc }).eq('id', m.id); m.scope = sc; } } };
  const saveZones = async zones => { if (await saveCfg({ zones })) { await syncScope(zones); drawStep4(pane); } };
  pane.querySelectorAll('.xs-zone').forEach(box => {
    const sup = box.dataset.sup;
    const upd = () => { const { zones } = zonesCfg(); const f = Math.max(1, Math.min(N, parseInt(box.querySelector('.xs-zf').value, 10) || 0)), t = Math.max(1, Math.min(N, parseInt(box.querySelector('.xs-zt').value, 10) || 0));
      if (!box.querySelector('.xs-zf').value || !box.querySelector('.xs-zt').value) return; if (t < f) { alert('«إلى لجنة» أصغر من «من لجنة»'); return; }
      saveZones([...zones.filter(z => z.sup !== sup), { sup, from: f, to: t }]); };
    box.querySelector('.xs-zf').onchange = upd; box.querySelector('.xs-zt').onchange = upd;
    box.querySelectorAll('.xs-pin button').forEach(b => b.onclick = async () => { const { pinned } = zonesCfg(); const pn = { ...pinned }; delete pn[b.parentElement.dataset.id]; if (await saveCfg({ pinned: pn })) drawStep4(pane); });
    box.querySelector('.xs-zpa').onclick = async () => {
      const inp = box.querySelector('.xs-zpn'), t = X.staff.find(x => x.full_name === inp.value.trim());
      if (!t) { inp.classList.add('bad'); inp.focus(); return; }
      const { pinned } = zonesCfg(), ps = X.period.proctor_settings || {};
      if (pinned[t.id] && pinned[t.id] !== sup && !confirm(`${t.full_name} ثابت في لجان ${nameOf(pinned[t.id])}. نقله إلى لجان ${nameOf(sup)}؟`)) return;
      const excluded = (ps.excluded || []).filter(id => id !== t.id);
      if (await saveCfg({ pinned: { ...pinned, [t.id]: sup }, excluded })) drawStep4(pane);
    };
    box.querySelector('.xs-zpn').onkeydown = e => { if (e.key === 'Enter') box.querySelector('.xs-zpa').click(); };
  });
  const za = $('xs-zauto'); if (za) za.onclick = () => {
    const sups = supsOf(), k = sups.length, base = Math.floor(N / k), extra = N % k; let c = 1;
    saveZones(sups.map((m, i) => { const n = base + (i < extra ? 1 : 0), z = { sup: m.member_id, from: c, to: c + n - 1 }; c += n; return z; }));
  };
  $('xs-supa').onclick = async () => {
    const inp = $('xs-supn'), t = X.staff.find(x => x.full_name === inp.value.trim());
    if (!t) { inp.classList.add('bad'); inp.focus(); return; }
    const ex = X.members.find(m => m.team_type === 'supervision' && m.member_id === t.id);
    if (ex) { await sb.from('exam_period_teams').update({ role: 'مراقب لجان' }).eq('id', ex.id); ex.role = 'مراقب لجان'; }
    else {
      const row = { period_id: X.period.id, team_type: 'supervision', member_id: t.id, role: 'مراقب لجان', sort_order: X.members.filter(m => m.team_type === 'supervision').length };
      const { data, error } = await writeWithSchool(extra => sb.from('exam_period_teams').insert({ ...row, ...extra }).select('id, team_type, member_id, role, scope, sort_order, sub_no').single());
      if (error) { alert('تعذر الإضافة: ' + error.message); return; }
      X.members.push(data);
    }
    drawStep4(pane);
  };
}

/* ---------- الخطوة ٥: لجان الطلاب (ملخص التوزيع من «اللجان وتسكين الطلاب») ---------- */
async function committeeStats() {
  const [{ data: asg }, { data: locs }, { data: sp }] = await Promise.all([
    scoped('exam_committee_assignments', 'committee_number, is_special, students(grade_level)', q => q.eq('period_id', X.period.id)),
    scoped('exam_committee_locations', 'committee_number, location', q => q.eq('period_id', X.period.id)),
    scoped('exam_special_members', 'id', q => q.eq('period_id', X.period.id)),
  ]);
  const rows = asg || [], by = new Map(); let special = 0;
  rows.forEach(r => { if (r.is_special) { special++; return; } const k = r.committee_number; if (!by.has(k)) by.set(k, { n: 0, g: {} }); const x = by.get(k); x.n++; const g = r.students && r.students.grade_level; x.g[g] = (x.g[g] || 0) + 1; });
  const loc = new Map((locs || []).map(l => [l.committee_number, l.location]));
  return { total: rows.length, special, specialMembers: (sp || []).length, by, loc, noLoc: [...by.keys()].filter(k => !loc.get(k)).length };
}
async function drawStep5(pane) {
  pane.innerHTML = '<div class="xs-loading">جارٍ التحميل...</div>';
  const st = await committeeStats(), p = X.period;
  const gen = p.generated_at ? new Date(p.generated_at).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) : '';
  const counts = [...st.by.values()].map(x => x.n);
  pane.innerHTML = `
    <div class="xs-h"><h4>لجان الطلاب</h4><p>تسكين الطلاب في اللجان وأرقام الجلوس واللجنة الخاصة وخرائط الجلوس والملصقات تُدار من «اللجان وتسكين الطلاب»، وهذا ملخصها لهذه الفترة.</p></div>
    ${st.total ? `<div class="xs-kpis">
      <div><span>عدد اللجان</span><b>${st.by.size}</b></div>
      <div><span>الطلاب الموزَّعون</span><b>${st.total}</b></div>
      <div><span>اللجنة الخاصة</span><b>${st.special}</b></div>
      <div><span>طلاب اللجنة الواحدة</span><b>${counts.length ? Math.min(...counts) + (Math.min(...counts) !== Math.max(...counts) ? ' – ' + Math.max(...counts) : '') : 0}</b></div></div>
      <p class="xs-note">آخر توليد للتوزيع: ${esc(gen || '—')}${st.noLoc ? ` · <span class="xs-warnt">${st.noLoc} ${st.noLoc <= 10 ? 'لجان' : 'لجنة'} بلا مقر محدد</span>` : ''}${Number(p.committee_count) !== st.by.size ? ` · <span class="xs-warnt">عدد اللجان في الإعداد ${p.committee_count} ويختلف عن التوزيع (${st.by.size})، أعد التوليد</span>` : ''}</p>`
      : `<div class="xs-soon">لم يُولَّد توزيع الطلاب لهذه الفترة بعد.</div>`}
    <div class="xs-row-btns"><button type="button" class="btn-secondary" id="xs-go-com">فتح «اللجان وتسكين الطلاب»</button></div>
    ${footer(5)}`;
  $('xs-go-com').onclick = () => openTile('exams', null, X.period.id);
  bindFooter(pane, async () => {
    if (!st.total && !confirm('لم يُولَّد توزيع الطلاب بعد. المتابعة على أي حال؟')) return 'ولّد توزيع الطلاب أولًا';
    return (await savePeriod({ setup: markDone(5) })) ? null : 'تعذر الحفظ';
  });
}

/* ---------- التوقيع الإلكتروني: كل لجنة تعميم مستقل في قسم التعاميم ---------- */
const circKey = sfx => `exam:${X.period.id}:${sfx}`;
async function loadExamCirculars() {
  const { data } = await sb.from('circulars').select('id, title, source_key, closed, circular_recipients(profile_id, signed_at, signature)')
    .eq('source', 'exam').like('source_key', `exam:${X.period.id}:%`);
  const by = new Map((data || []).map(c => [c.source_key, c]));
  const sig = (sfx, id) => { const c = by.get(circKey(sfx)); const r = c && (c.circular_recipients || []).find(x => x.profile_id === id); return r && r.signature || null; };
  return { list: data || [], by, sig };
}
// قائمة الملاحظين: كل من له تكليف ملاحظة في جلسات الفترة، مرتبين أبجديًا
const proctorIds = D => [...new Set((D.proctors || []).map(x => x.profile_id).filter(Boolean))].sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ar'));
function examCircularSpecs(D) {
  const p = X.period, su = p.setup || {}, out = [];
  const intro = what => `نفيدكم بتكليفكم ${what} خلال ${p.name}${p.start_date ? ` (من ${dayName(p.start_date)} ${hijri(p.start_date)} إلى ${dayName(p.end_date || p.start_date)} ${hijri(p.end_date || p.start_date)})` : ''}، آملين الاطلاع على ما ورد أدناه والموافقة عليه بالتوقيع.`;
  teamsOf().forEach(t => {
    const ms = X.members.filter(m => m.team_type === t.key).sort(memberOrder(t));
    if (!ms.length) return;
    out.push({ key: 'team:' + t.key, title: `${t.title} — ${p.name}`, body: intro(`ضمن أعضاء ${t.title}`), recipients: [...new Set(ms.map(m => m.member_id))],
      meta: { kind: 'team', scope: !!t.scope, members: ms.map(m => ({ id: m.member_id, name: nameOf(m.member_id), role: (m.role || 'عضو') + (m.sub_no ? ` — بديل ملاحظ ${m.sub_no}` : ''), scope: t.scope ? scopeTxt(m.scope) : null })), tasks: teamTasks(t.key) } });
  });
  const rv = (su.review || []).filter(x => x.t || x.r);
  [...new Set(rv.map(x => x.sj))].forEach(sj => {
    const rows = rv.filter(x => x.sj === sj);
    out.push({ key: 'review:' + sj, title: `لجنة تصحيح ومراجعة مادة ${sj} — ${p.name}`, body: intro(`بتصحيح ومراجعة مادة ${sj}`),
      recipients: [...new Set(rows.flatMap(x => [x.t, x.r]).filter(Boolean))],
      meta: { kind: 'review', rows: rows.map(x => ({ g: x.g, t: x.t || null, tn: x.t ? nameOf(x.t) : null, r: x.r || null, rn: x.r ? nameOf(x.r) : null })), notes: markNotes().filter(n => n.items.length) } });
  });
  const prs = D ? proctorIds(D) : [];
  if (prs.length) out.push({ key: 'proctors', title: `مهام الملاحظ — ${p.name}`, body: intro('بأعمال الملاحظة'), recipients: prs,
    meta: { kind: 'proctors', notes: parseNotes(proctorNotesText()) } });
  const duties = (su.duties || []).filter(d => d.t);
  if (duties.length) {
    const pl = normPlan(p.day_plan), dt = { before_from: pl.arrive, before_to: pl.start, ...(su.duty_times || {}) };
    out.push({ key: 'duty', title: `المناوبة أثناء فترة الاختبارات — ${p.name}`, body: intro('بالمناوبة'), recipients: [...new Set(duties.map(d => d.t))],
      meta: { kind: 'duty', beforeLabel: `قبل الاختبار (${t12(dt.before_from)} – ${t12(dt.before_to)})`, rows: duties.map(d => ({ t: d.t, tn: nameOf(d.t), before: d.before || null, after: d.after || null, note: d.note || null })) } });
  }
  return out;
}
function circBlock(D) {
  const specs = examCircularSpecs(D), C = D.circ;
  const stale = C.list.filter(c => !specs.some(s => circKey(s.key) === c.source_key));
  const rows = specs.map(s => { const c = C.by.get(circKey(s.key)), R = (c && c.circular_recipients) || [], n = R.length, k = R.filter(x => x.signed_at).length;
    return `<div class="xs-cr ${c ? (k === n ? 'ok' : '') : 'new'}"><b>${esc(s.title.split(' — ')[0])}</b>${c ? `<span class="xs-crp"><i style="width:${n ? Math.round(k * 100 / n) : 0}%"></i></span><small>وقّع ${k} من ${n}</small><button type="button" class="text-action-btn" data-circ="${c.id}">فتح</button>` : `<small>${(n2 => n2 === 1 ? 'عضو واحد' : n2 === 2 ? 'عضوان' : `${n2} ${n2 <= 10 ? 'أعضاء' : 'عضوًا'}`)(s.recipients.length)} · لم يُرسل</small>`}</div>`; }).join('');
  return `<div class="xs-h sub"><h4>التوقيع الإلكتروني</h4><p>تُرسل كل لجنة لأعضائها تعميمًا مستقلًا في قسم «التعاميم»، فيطّلع كل معلم على لجنته ومهامه ويوافق ويوقّع، وتُطبع التواقيع في النشرة داخل خانات أصحابها.</p></div>
    ${specs.length ? `<div class="xs-crs">${rows}</div>` : '<p class="xs-note">لا توجد لجان بأعضاء بعد.</p>'}
    ${stale.length ? `<p class="xs-note xs-warnt">${stale.length} ${stale.length <= 10 ? 'تعاميم' : 'تعميمًا'} لم تعد مطابقة لأي لجنة وستُحذف عند التحديث.</p>` : ''}
    <div class="xs-row-btns">${specs.length ? `<button type="button" class="btn-primary" id="xs-circ">${C.list.length ? 'تحديث التعاميم وإرسال الجديد' : 'إرسال اللجان للتوقيع'}</button>` : ''}
      ${C.list.length ? '<label class="xs-crreset"><input type="checkbox" id="xs-crreset"> طلب إعادة التوقيع ممن وقّع (عند تغيّر المهام)</label>' : ''}</div>`;
}
async function sendExamCirculars(pane, btn, D) {
  const specs = examCircularSpecs(D), C = await loadExamCirculars();
  const stale = C.list.filter(c => !specs.some(s => circKey(s.key) === c.source_key));
  const reset = !!($('xs-crreset') && $('xs-crreset').checked);
  if (!confirm(`${C.list.length ? 'تحديث' : 'إرسال'} ${specs.length} ${specs.length <= 10 ? 'تعاميم' : 'تعميمًا'} للتوقيع؟${reset ? '\nسيُطلب من الجميع التوقيع من جديد.' : ''}${stale.length ? `\nوسيُحذف ${stale.length} لم يعد مطابقًا.` : ''}`)) return;
  btn.disabled = true; btn.textContent = 'جارٍ الإرسال...';
  const p = X.period, due = p.start_date ? new Date(p.start_date + 'T06:00:00+03:00').toISOString() : null;
  for (const s of specs) {
    const { error } = await sb.rpc('circular_save', { p_school: p.school_id || currentSchoolId, p_id: null, p_title: s.title, p_body: s.body, p_mode: 'approve',
      p_att_path: null, p_att_name: null, p_att_type: null, p_due_at: due, p_recipients: s.recipients, p_source: 'exam', p_source_key: circKey(s.key),
      p_meta: s.meta, p_audience: 'أعضاء اللجنة', p_reset: reset });
    if (error) { alert(`تعذر إرسال «${s.title}»: ${error.message}`); break; }
  }
  if (stale.length) await sb.from('circulars').delete().in('id', stale.map(c => c.id));
  drawStep6(pane);
}

/* ---------- الخطوة ٦: المراجعة والنشرة والتفعيل ---------- */
async function loadAllForBulletin() {
  if (!X.grid || X._gridFor !== X.period.id) { await loadStep3(); X._gridFor = X.period.id; }
  const [{ data: ses }, { data: pr }, st] = await Promise.all([
    scoped('exam_sessions', 'id, exam_date, slot, start_time, subjects', q => q.eq('period_id', X.period.id)),
    scoped('exam_proctors', 'id, session_id, role, profile_id', q => q.eq('period_id', X.period.id)),
    committeeStats(),
  ]);
  return { ses: (ses || []).sort((a, b) => (a.exam_date + a.slot).localeCompare(b.exam_date + b.slot)), proctors: pr || [], st, circ: await loadExamCirculars() };
}
// عدد مع تمييزه: (n, 'لجنة', 'لجنتان', 'لجان')
const cnt = (n, one, two, many) => n === 1 ? `${one} واحدة`.replace(/(مناوب|مراقب|معلم) واحدة/, '$1 واحد') : n === 2 ? two : `${n} ${n <= 10 ? many : one}`;
function checks(D) {
  const p = X.period, su = p.setup || {}, done = su.done || {};
  const out = [];
  const add = (ok, t, step, warn = false) => out.push({ ok, t, step, warn });
  add(!!p.start_date, p.start_date ? `تاريخ الفترة: ${hijri(p.start_date)} – ${hijri(p.end_date || p.start_date)}` : 'لم يُحدَّد تاريخ الفترة', 1);
  const emptyTeams = teamsOf().filter(t => !X.members.some(m => m.team_type === t.key));
  add(!emptyTeams.length, emptyTeams.length ? `لجان بلا أعضاء: ${emptyTeams.map(t => t.title.replace('لجنة ', '')).join('، ')}` : 'جميع لجان العمل مكتملة الأعضاء', 2, true);
  add(D.ses.length > 0, D.ses.length ? `جدول الاختبارات: ${D.ses.length} ${D.ses.length <= 10 ? 'جلسات' : 'جلسة'}` : 'جدول الاختبارات فارغ', 3);
  const rowsQ = [...scheduled().values()];
  const asgFor = (sj, gr) => { const sid = (X.subjects.find(x => x.name === sj) || {}).id; return X.assign.find(a => a.subject_id === sid && a.grade_level === gr); };
  const miss = rowsQ.filter(r => !asgFor(r.subject, r.grade)).length;
  if (!su.q_central) add(!miss, miss ? `${miss} ${miss <= 10 ? 'مواد' : 'مادة'} بلا معلم مكلّف بالأسئلة` : 'المكلّفون بالأسئلة مكتملون', 3, true);
  if (!su.q_central) add(!!su.q_deadline, su.q_deadline ? `آخر موعد لتسليم الأسئلة: ${hijri(su.q_deadline)}` : 'لم يُحدَّد آخر موعد لتسليم الأسئلة', 3, true);
  const main = D.proctors.filter(x => x.role === 'main').length;
  add(main > 0, main ? `الملاحظون موزَّعون (${main} تكليف)` : 'لم يُوزَّع الملاحظون', 4);
  const zs = zonesCfg().zones.length;
  add(zs > 0, zs ? `توزيع اللجان على ${cnt(zs, 'مراقب', 'مراقبَين', 'مراقبين')}` : 'لم توزَّع اللجان على المراقبين', 4, true);
  const du = (su.duties || []).length;
  add(du > 0, du ? `المناوبات: ${cnt(du, 'مناوب', 'مناوبان', 'مناوبين')}` : 'لم يُضف مناوبون', 4, true);
  add(D.st.total > 0, D.st.total ? `تسكين الطلاب: ${D.st.total} طالبًا في ${cnt(D.st.by.size, 'لجنة', 'لجنتين', 'لجان')}، واللجنة الخاصة ${D.st.special}` : 'لم يُولَّد توزيع الطلاب', 5);
  return out;
}
async function drawStep6(pane) {
  pane.innerHTML = '<div class="xs-loading">جارٍ التحميل...</div>';
  const D = await loadAllForBulletin(), p = X.period, ck = checks(D);
  const blockers = ck.filter(c => !c.ok && !c.warn), warns = ck.filter(c => !c.ok && c.warn);
  const days = activeDays();
  pane.innerHTML = `
    <div class="xs-h"><h4>المراجعة والنشرة</h4><p>راجع اكتمال الإعداد، واطبع النشرة، ثم فعّل الفترة عند بدء الاختبارات.</p></div>
    <div class="xs-ck">${ck.map(c => `<button type="button" class="xs-cki ${c.ok ? 'ok' : c.warn ? 'w' : 'bad'}" data-go="${c.step}"><i>${c.ok ? '✓' : c.warn ? '!' : '✕'}</i><span>${esc(c.t)}</span><small>الخطوة ${c.step}</small></button>`).join('')}</div>

    <div class="xs-h sub"><h4>نشرة الاختبارات</h4><p>تُبنى من بيانات الخطوات السابقة: اليوم الاختباري، وجدول الاختبارات، والتسليم والتصوير، ولجان العمل ومهامها، وتوزيع اللجان على المراقبين، والمناوبات، ومراجعة التصحيح.</p></div>
    <div class="xs-row-btns"><button type="button" class="btn-primary" id="xs-bul">معاينة النشرة وطباعتها</button>
      <label style="display:inline-flex; align-items:center; gap:6px; font-size:13px; font-weight:600; cursor:pointer;"><input type="checkbox" id="xs-bul-rv" checked style="width:auto; margin:0;"> تضمين صفحات لجان مراجعة التصحيح</label></div>

    ${circBlock(D)}

    <div class="xs-h sub"><h4>تفعيل الفترة</h4><p>${p.status === 'active' ? 'الفترة مفعّلة الآن.' : 'عند التفعيل تصبح هذه الفترة فترة الاختبارات الحالية للمدرسة.'}</p></div>
    <div class="xs-act ${p.status}">
      <ul>
        <li>${(p.setup || {}).suspend_duty === false ? 'تبقى المناوبات المعتادة كما هي.' : `تتوقف المناوبات المعتادة في ${days.length} ${days.length <= 10 ? 'أيام' : 'يومًا'} اختبار، وتُستأنف بعدها.`}</li>
      </ul>
      ${blockers.length ? `<p class="xs-warnt">أكمل أولًا: ${blockers.map(b => esc(b.t)).join('، ')}</p>` : ''}
      ${p.status === 'active'
        ? '<button type="button" class="btn-secondary" id="xs-deact">إلغاء التفعيل</button>'
        : `<button type="button" class="btn-primary" id="xs-act" ${blockers.length ? 'disabled' : ''}>تفعيل الفترة</button>${warns.length ? `<small class="xs-note">ملاحظات غير مانعة: ${warns.length}</small>` : ''}`}
      <span class="xs-msg" id="xs-msg"></span>
    </div>
    <div class="xs-foot"><button type="button" class="btn-secondary xs-prev" data-n="5">→ السابق</button><span></span><span></span></div>`;
  pane.querySelectorAll('.xs-prev').forEach(b => b.onclick = () => { X.step = +b.dataset.n; drawWizard(); });
  pane.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { X.step = +b.dataset.go; drawWizard(); });
  $('xs-bul').onclick = () => printBulletin(D, { review: $('xs-bul-rv').checked });
  const cb = $('xs-circ'); if (cb) cb.onclick = () => sendExamCirculars(pane, cb, D);
  pane.querySelectorAll('[data-circ]').forEach(b => b.onclick = () => openTile('circulars', null, b.dataset.circ));
  const act = $('xs-act'); if (act) act.onclick = async () => {
    if (!confirm('تفعيل الفترة الآن؟')) return;
    act.disabled = true;
    const others = X.periods.filter(x => x.id !== p.id && x.status === 'active');
    for (const o of others) await sb.from('exam_periods').update({ status: 'closed' }).eq('id', o.id);
    if ((p.setup || {}).suspend_duty !== false && days.length) {
      const { error } = await writeWithSchool(extra => sb.from('duty_suspensions').upsert(days.map(d => ({ duty_date: d, created_by: currentUserId, ...extra })), { onConflict: 'school_id,duty_date', ignoreDuplicates: true }));
      if (error) { $('xs-msg').textContent = 'تعذر إيقاف المناوبات: ' + error.message; $('xs-msg').className = 'xs-msg err'; act.disabled = false; return; }
    }
    const ok = await savePeriod({ status: 'active', setup: { ...markDone(6), suspended_days: days } });
    if (ok) drawWizard();
  };
  const de = $('xs-deact'); if (de) de.onclick = async () => {
    if (!confirm('إلغاء تفعيل الفترة؟ تعود المناوبات المعتادة في أيامها.')) return;
    const sd = (p.setup || {}).suspended_days || [];
    if (sd.length && currentSchoolId) await sb.from('duty_suspensions').delete().eq('school_id', currentSchoolId).in('duty_date', sd);
    const su = { ...(p.setup || {}) }; delete su.suspended_days;
    if (await savePeriod({ status: 'draft', setup: su })) drawWizard();
  };
}

// النشرة: مستند رسمي A4 يُبنى من بيانات الإعداد
const sigImg = src => src ? `<img class="esig" src="${src}" alt="توقيع">` : '';
function printBulletin(D, opt = {}) {
  const withReview = opt.review !== false;
  const p = X.period, su = p.setup || {}, pl = normPlan(p.day_plan), logo = printLogo();
  const days = activeDays();
  const sesBy = new Map(); D.ses.forEach(x => { if (!sesBy.has(x.exam_date)) sesBy.set(x.exam_date, []); sesBy.get(x.exam_date).push(x); });
  const sec = (n, t, body) => `<section><h2><span>${n}</span>${esc(t)}</h2>${body}</section>`;
  // اعتماد المدير ورئيس لجان الاختبارات أسفل كل لجنة وكل صفحة (يسارًا)
  const MGR = `<div class="signs mgr"><span></span><div><b>مدير المدرسة ورئيس لجان الاختبارات</b><span>الاسم: ${su.chair ? esc(su.chair) : '............................'}</span><span>التوقيع: ....................</span></div></div>`;
  const tbl = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  let n = 0;
  // ١ اليوم الاختباري
  const groups = new Map();
  days.forEach(d => { const c = dayConf(p.day_plan, d), k = c.slots.map(x => x.start + '/' + x.minutes).join('|'); if (!groups.has(k)) groups.set(k, { d, days: [] }); groups.get(k).days.push(d); });
  // جدول واحد لليوم الاختباري: البنود المتطابقة سطر واحد، وما يختلف بين الأيام (مدة الاختبار) يُذكر بأيامه
  const G = [...groups.values()].map(g => ({ ...g, rows: dayTimeline(p.day_plan, g.d) }));
  const sameShape = G.length > 1 && G.every(g => g.rows.map(r => r.label).join('|') === G[0].rows.map(r => r.label).join('|'));
  const tTxt = r => `${t12(r.t)}${r.end ? ' – ' + t12(r.end) : ''}`, dTxt = r => (r.minutes ? ` (${durTxt(r.minutes)})` : '');
  const dayHtml = sameShape ? tbl(['الوقت', 'البيان'], G[0].rows.map((r0, i) => {
    const vs = G.map(g => g.rows[i]), same = vs.every(r => tTxt(r) === tTxt(r0) && dTxt(r) === dTxt(r0));
    if (same) return `<tr><td class="t">${esc(tTxt(r0))}</td><td>${esc(r0.label)}${esc(dTxt(r0))}</td></tr>`;
    return `<tr><td class="t">${G.map((g, k) => `<div>${esc(tTxt(vs[k]))}</div>`).join('')}</td><td>${esc(r0.label)}${G.map((g, k) => `<div class="dv">${esc(g.days.map(d => dayName(d)).join('، '))}${esc(dTxt(vs[k]))}</div>`).join('')}</td></tr>`;
  })) : [...groups.values()].map(g => `${groups.size > 1 ? `<p class="gh">${g.days.map(d => esc(dayName(d))).join('، ')}</p>` : ''}${tbl(['الوقت', 'البيان'], dayTimeline(p.day_plan, g.d).map(r => `<tr><td class="t">${esc(t12(r.t))}${r.end ? ' – ' + esc(t12(r.end)) : ''}</td><td>${esc(r.label)}${r.minutes ? ` (${esc(durTxt(r.minutes))})` : ''}</td></tr>`))}`).join('');
  // ٢ جدول الاختبارات
  const schedRows = [...sesBy.entries()].map(([d, xs]) => xs.map((x, i) => `<tr>${i === 0 ? `<td rowspan="${xs.length}" class="d"><b>${esc(dayName(d))}</b><br>${esc(hijri(d).replace(/\s*هـ$/, ''))}</td>` : ''}<td>${xs.length > 1 ? 'الفترة ' + SLOTN[x.slot - 1] : 'الاختبار'}<br><small>${esc(t12(x.start_time || pl.start))}</small></td>${GR.map(g => `<td>${esc((x.subjects || {})[g] || '—')}</td>`).join('')}</tr>`).join(''));
  // ٣ الأسئلة
  const sch = [...scheduled().values()].sort((a, b) => SUBJ.indexOf(a.subject) - SUBJ.indexOf(b.subject) || GR.indexOf(a.grade) - GR.indexOf(b.grade));
  const asgFor = (sj, gr) => { const sid = (X.subjects.find(x => x.name === sj) || {}).id; return X.assign.find(a => a.subject_id === sid && a.grade_level === gr); };
  const pd = su.print_days || {};
  const qHtml = `<ul class="notes">${su.q_deadline ? `<li>آخر موعد لتسليم الأسئلة الأساسية والبديلة وأسئلة اللجنة الخاصة: <b>${esc(dayName(su.q_deadline))} ${esc(hijri(su.q_deadline))}</b>.</li>` : ''}${su.envelopes_to ? `<li>تُسلَّم المظاريف إلى: <b>${esc(nameOf(su.envelopes_to))}</b>.</li>` : ''}<li>يُرفق نموذج الإجابة مفصّلًا، وتُفرز الأوراق حسب اللجان بفواصل.</li></ul>
    ${tbl(['المادة', 'الصف', 'المعلم المكلّف بالأسئلة', 'يوم التصوير'], sch.map(r => { const a = asgFor(r.subject, r.grade); return `<tr><td>${esc(r.subject)}</td><td>${esc(GL[r.grade])}</td><td>${a ? esc(nameOf(a.responsible_teacher_id)) : '—'}</td><td>${pd[r.subject] ? esc(dayName(pd[r.subject]) + ' ' + hijri(pd[r.subject])) : '—'}</td></tr>`; }))}`;
  // ٤ لجان العمل
  const teamsN = 1 + (D.ses.length ? 1 : 0) + (sch.length && !su.q_central ? 1 : 0) + 1;
  const teamsHtml = teamsOf().map((t, ti) => {
    const ms = X.members.filter(m => m.team_type === t.key).sort(memberOrder(t));
    return `<div class="team pg">${ti === 0 ? `<h2><span>${teamsN}</span>لجان العمل ومهامها</h2>${su.chair ? `<p>رئيس لجان الاختبارات: <b>${esc(su.chair)}</b></p>` : ''}` : `<p class="run">لجان العمل ومهامها</p>`}<h3>${esc(t.title)}</h3>${ms.length ? tbl(['م', 'الاسم', 'الصفة', t.scope ? 'النطاق' : '', 'التوقيع'].filter(Boolean), ms.map((m, i) => `<tr><td>${i + 1}</td><td>${esc(nameOf(m.member_id))}</td><td>${esc(m.role || 'عضو')}${m.sub_no ? `<div class="subn">بديل ملاحظ ${m.sub_no}</div>` : ''}</td>${t.scope ? `<td>${esc(scopeTxt(m.scope))}</td>` : ''}<td class="sg">${sigImg(D.circ && D.circ.sig('team:' + t.key, m.member_id))}</td></tr>`)) : '<p class="muted">لم يُحدَّد أعضاء.</p>'}
      <p class="th">المهام:</p><ol>${teamTasks(t.key).map(x => `<li>${esc(x)}</li>`).join('')}</ol>${MGR}</div>`;
  }).join('');
  // ٥ توزيع اللجان على المراقبين
  const { zones } = zonesCfg();
  const zHtml = zones.length ? tbl(['المراقب', 'اللجان'], zones.slice().sort((a, b) => a.from - b.from).map(z => `<tr><td>${esc(nameOf(z.sup))}</td><td>من ${z.from} إلى ${z.to}</td></tr>`)) : '';
  // الملاحظون: قائمة بخانة توقيع (عمودان عند كثرة العدد) ثم مهام الملاحظ
  const prIds = proctorIds(D);
  const prRow = (id, i) => `<tr><td>${i + 1}</td><td class="nm">${esc(nameOf(id))}</td><td class="sg">${sigImg(D.circ && D.circ.sig('proctors', id))}</td></tr>`;
  const prTbl = (ids, off) => tbl(['م', 'الملاحظ', 'التوقيع'], ids.map((id, i) => prRow(id, i + off)));
  const half = Math.ceil(prIds.length / 2);
  const prHtml = prIds.length ? `${prIds.length > 12 ? `<div class="two">${prTbl(prIds.slice(0, half), 0)}${prTbl(prIds.slice(half), half)}</div>` : prTbl(prIds, 0)}
    <p class="mk">تعليمات خاصة بالملاحظة اليومية والدوام خلال ${esc(p.name)}</p>${notesHtml(parseNotes(proctorNotesText()))}` : '';
  // ٦ المناوبات
  const dt = { before_from: pl.arrive, before_to: pl.start, ...(su.duty_times || {}) };
  const duties = su.duties || [];
  const duHtml = duties.length ? tbl(['م', 'المناوب', `قبل الاختبار (${t12(dt.before_from)} – ${t12(dt.before_to)})`, 'وقت الانصراف', 'التوقيع'], duties.map((d, i) => `<tr${d.note ? ' class="hn"' : ''}><td${d.note ? ' rowspan="2"' : ''}>${i + 1}</td><td>${esc(nameOf(d.t))}</td><td>${esc(d.before || '—')}</td><td>${esc(d.after || '—')}</td><td class="sig"${d.note ? ' rowspan="2"' : ''}>${sigImg(D.circ && D.circ.sig('duty', d.t))}</td></tr>${d.note ? `<tr class="nt"><td colspan="3">ملاحظة: ${esc(d.note)}</td></tr>` : ''}`)) : '';
  // ٧ مراجعة التصحيح
  const rv = (su.review || []).filter(x => x.t || x.r);
  // لجان مراجعة التصحيح: كل مادة في صفحة، وتحت كل اسم خانة توقيعه، ثم تعليمات التصحيح والمراجعة
  const sgCell = (id, sj) => { if (!id) return '<td>—</td>'; const im = D.circ && D.circ.sig('review:' + sj, id); return `<td class="ps"><b>${esc(nameOf(id))}</b>${im ? `<span class="si">${sigImg(im)}</span>` : '<span>التوقيع: ..............................</span>'}</td>`; };
  const mkHtml = markNotes().filter(x => x.items.length).map(x => `<p class="mk">${esc(x.title)}</p><ol>${x.items.map(i => `<li>${esc(i)}</li>`).join('')}</ol>`).join('');
  const rvSubj = [...new Set(rv.map(x => x.sj))];
  const rvHtml = rvSubj.map((sj, k) => `<div class="pg">${k === 0 ? `<h2><span>@RVN@</span>لجان مراجعة التصحيح</h2>` : `<p class="run">لجان مراجعة التصحيح</p>`}<h3 class="sjh">مادة ${esc(sj)}</h3>
    ${tbl(['م', 'الصف', 'المصحح', 'المراجع'], rv.filter(x => x.sj === sj).map((x, i) => `<tr><td>${i + 1}</td><td>${esc(GL[x.g] || '')}</td>${sgCell(x.t, sj)}${sgCell(x.r, sj)}</tr>`))}${mkHtml}${MGR}</div>`).join('');
  const body = `
    <div class="ttl"><h1>نشرة ${esc(p.name)}</h1><div class="sub">${p.start_date ? `من ${esc(dayName(p.start_date))} ${esc(hijri(p.start_date))} إلى ${esc(dayName(p.end_date || p.start_date))} ${esc(hijri(p.end_date || p.start_date))}` : ''}</div></div>
    ${sec(++n, 'اليوم الاختباري', dayHtml)}
    ${D.ses.length ? sec(++n, 'جدول الاختبارات', tbl(['اليوم', 'الفترة', ...GR.map(g => GL[g])], schedRows)) : ''}
    ${sch.length && !su.q_central ? sec(++n, 'إعداد الأسئلة وتسليمها وتصويرها', qHtml) : ''}
    ${MGR}
    ${(++n, `<section class="teams">${teamsHtml}</section>`)}
    <div class="pg"></div>${zHtml ? sec(++n, 'توزيع اللجان على المراقبين', zHtml + MGR) : ''}
    ${prHtml ? `<div class="pg"></div>${sec(++n, 'الملاحظون ومهامهم', prHtml + MGR)}` : ''}
    ${duHtml ? `<div class="pg"></div>${sec(++n, 'المناوبة أثناء فترة الاختبارات', duHtml + MGR)}` : ''}
    ${!withReview ? '' : rvHtml ? `<section>${rvHtml.replace('@RVN@', ++n)}</section>` : (mkHtml ? sec(++n, 'تعليمات التصحيح والمراجعة', mkHtml + MGR) : '')}`;
  const w = window.open('', '_blank');
  if (!w) { alert('اسمح بالنوافذ المنبثقة لمعاينة النشرة'); return; }
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>نشرة ${esc(p.name)}</title><style>
    @page{ size:A4 portrait; margin:12mm 14mm 14mm; } *{ box-sizing:border-box; }
    body{ margin:0; font-family:Calibri, Tahoma, Arial, sans-serif; color:#13233F; font-size:12px; line-height:1.7; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .bar{ position:sticky; top:0; background:#13233F; padding:8px 14px; text-align:left; } .bar button{ font:inherit; font-weight:700; border:0; border-radius:8px; padding:6px 16px; background:#1D9E75; color:#fff; cursor:pointer; }
    .doc{ max-width:186mm; margin:0 auto; padding:10px 0 30px; } table{ table-layout:auto; } td{ word-break:break-word; }
    @media print{ .doc{ max-width:none; width:auto; margin:0; padding:0; } html,body{ width:auto; } }
    ${OFFICIAL_CSS}
    .ttl{ text-align:center; margin:2px 0 12px; } .ttl h1{ display:inline-block; background:#EEF3F8; border:1.5px solid #C9D5E8; border-radius:8px; padding:6px 26px; }
    .org{ font-size:12px; color:#4A5872; font-weight:700; } h1{ margin:2px 0; font-size:20px; } .sub{ font-size:12px; color:#2C4A7C; }
    section{ margin-top:16px; } h2{ font-size:15px; margin:0 0 8px; display:flex; align-items:center; gap:8px; color:#13233F; border-bottom:1.5px solid #D8E0EC; padding-bottom:4px; break-after:avoid; }
    h2 span{ display:inline-grid; place-items:center; width:24px; height:24px; border-radius:50%; background:#13233F; color:#fff; font-size:12px; }
    table{ width:100%; border-collapse:collapse; margin:4px 0 8px; } th,td{ border:1px solid #9AA6BA; padding:4px 6px; text-align:center; vertical-align:middle; }
    th{ background:#13233F; color:#fff; font-size:11.5px; } tr{ break-inside:avoid; } tbody tr:nth-child(even) td{ background:#F6F8FB; }
    td.t{ white-space:nowrap; font-weight:700; color:#2C4A7C; } td.d{ background:#EEF3F8 !important; } td small{ color:#4A5872; } td.sig{ width:70px; }
    .team{ border:1px solid #D8E0EC; border-radius:8px; padding:10px 12px; margin-bottom:14px; } .team h3{ margin:4px 0 8px; font-size:16px; color:#13233F; text-align:center; background:#EEF3F8; border-radius:6px; padding:6px; }
    .pg{ break-before:page; page-break-before:always; } .teams{ margin-top:0; } .run{ margin:0 0 4px; font-size:11px; color:#4A5872; border-bottom:1px solid #D8E0EC; padding-bottom:3px; }
    td.sg{ width:110px; height:30px; } .two{ display:grid; grid-template-columns:1fr 1fr; gap:10px; } .two table{ margin:0; } td.nm{ text-align:right; } ol.pn{ margin:4px 0; padding-right:22px; } ol.pn > li{ margin:3px 0; } ul.ab{ list-style:none; margin:2px 0; padding-right:14px; color:#6B2A2A; } ul.ab span{ font-weight:700; } p.pt{ margin:6px 0 0; } img.esig{ max-height:34px; max-width:120px; display:block; margin:0 auto; } td.ps span.si img{ margin:4px 0 0; } td.ps{ text-align:right; padding:8px 10px; } td.ps b{ display:block; } td.ps span{ display:block; margin-top:10px; color:#4A5872; font-size:11px; }
    .sjh{ margin:6px 0 10px; font-size:16px; text-align:center; background:#EEF3F8; border-radius:6px; padding:6px; } tr.nt td{ text-align:right; font-size:11px; color:#633806; background:#FFF8EC !important; } .team td{ padding:7px 6px; } .team ol li{ margin:3px 0; }
    @media print{ .team{ border:0; padding:0; } }
    .th{ margin:4px 0 0; font-weight:700; } ol{ margin:2px 0 0; padding-right:20px; } ol li{ margin:1px 0; } .notes{ margin:0 0 6px; padding-right:18px; }
    .gh{ margin:6px 0 2px; font-weight:700; color:#633806; } .mk{ margin:10px 0 2px; font-weight:800; color:#A11D1D; text-decoration:underline; text-underline-offset:4px; } td .dv{ font-size:11px; color:#4A5872; } .muted{ color:#8A95A8; margin:2px 0; }
    .signs{ display:flex; justify-content:space-between; margin-top:28px; break-inside:avoid; } .signs div{ display:grid; gap:8px; min-width:230px; }
    .signs.mgr{ margin-top:18px; font-size:12px; } .signs.mgr div{ gap:5px; } mark{ background:#FFE34D; padding:0 2px; } .subn{ font-size:10.5px; font-weight:700; color:#7A4E07; background:#FFF3D6; border-radius:4px; padding:0 5px; margin-top:2px; display:inline-block; }
    @media print{ .bar{ display:none; } }
  </style></head><body><div class="bar"><button onclick="window.print()">طباعة</button></div><div class="doc">${officialFrame(body, [p.academic_year ? 'العام الدراسي ' + p.academic_year : '', p.semester || '', 'نشرة ' + p.name])}</div></body></html>`);
  w.document.close();
}

/* ---------- الخطوات القادمة ---------- */
function drawLater(pane) {
  const n = X.step, [t] = STEPS[n - 1];
  const what = {
    3: 'أيام الاختبار ومادة كل صف في كل فترة، والمعلم المكلّف بإعداد أسئلة كل مادة، وجدول تصوير الأسئلة، وأزواج المصحح والمراجع.',
    4: 'توزيع الملاحظين على اللجان في كل جلسة، ومواقع المناوبين قبل الاختبار ووقت الانصراف، وإيقاف المناوبات المعتادة خلال الفترة.',
    5: 'عدد اللجان ومقارها، وأرقام الجلوس، واللجنة الخاصة، وتوزيع الطلاب. هذه الخطوة موجودة حاليًا في «اللجان وتسكين الطلاب» وستُربط هنا.',
    6: 'فحص اكتمال البيانات، ومعاينة النشرة وطباعتها، وتفعيل الفترة وإشعار المعلمين بمهامهم.',
  }[n];
  pane.innerHTML = `<div class="xs-h"><h4>${esc(t)}</h4><p>${esc(what)}</p></div>
    <div class="xs-soon">هذه الخطوة في المرحلة التالية من البناء.${n === 5 ? '<br><button type="button" class="btn-secondary" id="xs-go-com">فتح اللجان وتسكين الطلاب</button>' : ''}</div>
    <div class="xs-foot"><button type="button" class="btn-secondary xs-prev" data-n="${n - 1}">→ السابق</button><span></span>${n < 6 ? `<button type="button" class="btn-secondary xs-prev" data-n="${n + 1}">التالي ←</button>` : '<span></span>'}</div>`;
  pane.querySelectorAll('.xs-prev').forEach(b => b.onclick = () => { X.step = +b.dataset.n; drawWizard(); });
  const g = $('xs-go-com'); if (g) g.onclick = () => openTile('exams', null, X.period.id);
}

/* ---------- التنسيق ---------- */
function injectCss() {
  if ($('xs-css')) return;
  const s = document.createElement('style'); s.id = 'xs-css';
  s.textContent = `
#xs-root{ --xs-b:#E3E9F3; --xs-ink:#13233F; --xs-acc:#2C4A7C; }
.xs-loading,.xs-empty{ padding:40px; text-align:center; color:var(--slate); }
.xs-head{ display:flex; justify-content:space-between; align-items:flex-end; gap:12px; flex-wrap:wrap; margin-bottom:14px; }
.xs-head h3{ margin:0; color:var(--xs-ink); } .xs-head p{ margin:4px 0 0; color:var(--slate); font-size:13px; }
.xs-new{ width:auto !important; padding:10px 16px !important; }
.xs-plist{ display:grid; grid-template-columns:repeat(auto-fill,minmax(260px,1fr)); gap:12px; }
.xs-pcard{ text-align:right; background:#fff; border:1.5px solid var(--xs-b); border-radius:16px; padding:14px 16px; display:grid; gap:5px; cursor:pointer; font-family:inherit; width:auto; height:auto; margin:0; color:inherit; transition:border-color .15s, transform .15s; }
.xs-pcard:hover{ border-color:#9DB4DA; transform:translateY(-1px); }
.xs-pc-top{ display:flex; justify-content:space-between; gap:8px; align-items:center; } .xs-pc-top b{ font-size:15px; color:var(--xs-ink); }
.xs-pcard > span{ font-size:12.5px; color:var(--slate); } .xs-pcard small{ font-size:11.5px; color:var(--slate); }
.xs-pc-bar{ height:6px; border-radius:6px; background:#EEF2F8; overflow:hidden; margin-top:4px; } .xs-pc-bar i{ display:block; height:100%; background:#1D9E75; border-radius:6px; }
.xs-st{ font-style:normal; font-size:11.5px; font-weight:800; padding:3px 10px; border-radius:20px; white-space:nowrap; }
.xs-st.dr{ background:#FAEEDA; color:#633806; } .xs-st.on{ background:#E1F5EE; color:#085041; } .xs-st.off{ background:#EFEFEF; color:#444; }
.xs-wtop{ display:flex; align-items:center; gap:12px; background:#fff; border:1.5px solid var(--xs-b); border-radius:16px; padding:12px 16px; margin-bottom:12px; }
.xs-back{ width:auto; height:auto; margin:0; border:0; background:#F1F5FB; color:var(--xs-acc); font-family:inherit; font-weight:800; font-size:13px; padding:8px 12px; border-radius:10px; cursor:pointer; }
.xs-wt{ flex:1; display:grid; } .xs-wt b{ font-size:16px; color:var(--xs-ink); } .xs-wt span{ font-size:12.5px; color:var(--slate); }
.xs-wrap{ display:grid; grid-template-columns:230px minmax(0,1fr); gap:12px; align-items:start; }
.xs-steps{ display:grid; gap:6px; position:sticky; top:12px; }
.xs-sb{ display:flex; align-items:center; gap:10px; text-align:right; width:100%; height:auto; margin:0; background:#fff; border:1.5px solid var(--xs-b); border-radius:12px; padding:9px 11px; cursor:pointer; font-family:inherit; color:inherit; }
.xs-sb b{ display:block; font-size:13.5px; color:var(--xs-ink); } .xs-sb small{ font-size:11.5px; color:var(--slate); }
.xs-n{ flex:none; width:26px; height:26px; border-radius:50%; display:grid; place-items:center; font-size:12.5px; font-weight:800; background:#EEF2F8; color:var(--xs-acc); }
.xs-sb.done .xs-n{ background:#E1F5EE; color:#0F6E56; }
.xs-sb.cur{ border-color:var(--xs-acc); background:#F3F7FD; } .xs-sb.cur .xs-n{ background:var(--xs-acc); color:#fff; }
.xs-pane{ background:#fff; border:1.5px solid var(--xs-b); border-radius:16px; padding:16px 18px; min-width:0; }
.xs-h h4{ margin:0; font-size:16px; color:var(--xs-ink); } .xs-h p{ margin:4px 0 12px; font-size:13px; color:var(--slate); }
.xs-h.sub{ margin-top:18px; padding-top:14px; border-top:1px dashed var(--xs-b); }
.xs-grid{ display:grid; grid-template-columns:repeat(auto-fill,minmax(190px,1fr)); gap:10px 12px; }
.xs-f{ display:grid; gap:4px; } .xs-f.wide{ grid-column:1/-1; } .xs-f.hide{ display:none; }
.xs-f > span{ font-size:12.5px; font-weight:700; color:var(--slate); } .xs-f input,.xs-f select{ margin:0; } .xs-f small{ font-size:11.5px; color:#0F6E56; min-height:14px; }
.xs-dh{ font-size:13px; font-weight:800; color:var(--xs-ink); margin:14px 0 8px; } .xs-dh small{ font-weight:600; color:var(--slate); }
.xs-dl{ display:flex; flex-wrap:wrap; gap:8px; }
.xs-day{ width:auto; height:auto; margin:0; display:grid; gap:1px; text-align:center; font-family:inherit; background:#F3F7FD; border:1.5px solid #CFDDF1; border-radius:12px; padding:7px 12px; cursor:pointer; color:var(--xs-ink); }
.xs-day b{ font-size:13px; } .xs-day span{ font-size:11.5px; } .xs-day small{ font-size:10.5px; color:var(--slate); }
.xs-day.off{ background:#fff; border-style:dashed; border-color:#D1D1D1; color:#9AA3B2; text-decoration:line-through; }
.xs-note{ font-size:12px; color:var(--slate); margin:6px 0 0; }
.xs-seg{ display:inline-flex; background:#EEF2F8; border-radius:12px; padding:4px; gap:4px; margin-bottom:12px; }
.xs-seg button{ width:auto; height:auto; margin:0; border:0; background:transparent; font-family:inherit; font-weight:800; font-size:13px; padding:8px 16px; border-radius:9px; cursor:pointer; color:var(--slate); }
.xs-seg button.on{ background:#fff; color:var(--xs-acc); box-shadow:0 1px 3px rgba(19,35,63,.12); }
.xs-tl{ margin-top:6px; border:1.5px solid var(--xs-b); border-radius:14px; padding:4px 14px 12px; background:#FBFCFE; }
.xs-tr{ display:grid; grid-template-columns:150px 1fr auto; gap:10px; align-items:center; padding:8px 0; border-bottom:1px solid #EEF2F8; font-size:13px; }
.xs-tr:last-of-type{ border-bottom:0; } .xs-tt{ font-weight:800; color:var(--xs-acc); direction:rtl; } .xs-tr small{ color:var(--slate); }
.xs-tr.slot b{ color:#085041; } .xs-tr.slot{ background:#F2FBF7; margin:0 -14px; padding:8px 14px; }
.xs-tr.brk b{ color:#854F0B; }
.xs-foot{ display:flex; justify-content:space-between; align-items:center; gap:10px; margin-top:18px; padding-top:14px; border-top:1.5px solid var(--xs-b); }
.xs-foot .btn-primary,.xs-foot .btn-secondary{ width:auto; padding:10px 18px; margin:0; }
.xs-msg{ font-size:12.5px; flex:1; text-align:center; } .xs-msg.err{ color:#A32D2D; }
.xs-chair{ background:#F3F7FD; border-radius:12px; padding:10px 12px; margin-bottom:12px; } .xs-chair b{ color:var(--xs-ink); }
.xs-team{ border:1.5px solid var(--xs-b); border-radius:14px; padding:12px 14px; margin-bottom:10px; }
.xs-th{ display:flex; align-items:center; gap:6px; margin-bottom:8px; } .xs-th b{ color:var(--xs-ink); font-size:14.5px; } .xs-th span{ font-size:12px; color:var(--slate); margin-inline-start:auto; }
.xs-ren,.xs-tdel{ border:0; background:transparent; cursor:pointer; color:var(--slate); font-size:14px; padding:2px 6px; border-radius:8px; opacity:.55; } .xs-ren:hover,.xs-tdel:hover{ opacity:1; background:#EEF2F7; } .xs-tdel:hover{ background:#FDECEC; }
.xs-qc{ display:flex; gap:10px; align-items:flex-start; border:1.5px solid var(--xs-b); border-radius:12px; padding:10px 14px; margin:0 0 14px; cursor:pointer; } .xs-qc input{ margin-top:4px; width:18px; height:18px; } .xs-qc b{ display:block; font-size:14px; color:var(--xs-ink); } .xs-qc small{ color:var(--slate); font-size:12.5px; }
.xs-dpl{ border:1.5px solid var(--xs-b); border-radius:12px; padding:10px 14px; margin:6px 0 12px; } .xs-dpl > b{ font-size:13.5px; color:var(--xs-ink); } .xs-dpc{ display:flex; flex-wrap:wrap; gap:6px; margin:8px 0; } .xs-dpc small{ color:var(--slate); }
.xs-chip{ display:inline-flex; align-items:center; gap:4px; background:#EEF4FF; color:#1E3A6B; border-radius:999px; padding:4px 6px 4px 12px; font-size:13px; font-weight:600; } .xs-chip button{ border:0; background:transparent; color:#8A96A8; cursor:pointer; font-size:12px; } .xs-chip button:disabled{ opacity:.3; cursor:not-allowed; }
.xs-dpa{ display:flex; gap:8px; } .xs-dpa input{ flex:1; }
.xs-pnotes{ width:100%; font-size:13.5px; line-height:1.8; margin:0; }
.xs-mkn textarea{ font-size:13.5px; line-height:1.7; } .xs-mkn{ display:grid; gap:10px; }
.xs-newteam{ display:flex; gap:8px; align-items:center; flex-wrap:wrap; border:1.5px dashed var(--xs-b); border-radius:14px; padding:12px 14px; margin-bottom:10px; } .xs-newteam .xs-nt{ flex:1; min-width:220px; } .xs-nt.bad{ border-color:#C0392B; } .xs-newteam .xs-ntb{ padding:10px 18px; font-size:14px; }
.xs-ms{ display:grid; gap:6px; }
.xs-m{ display:grid; grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr) 34px; gap:8px; align-items:center; background:#FBFCFE; border:1px solid #EEF2F8; border-radius:10px; padding:6px 8px; }
.xs-m select,.xs-m input{ margin:0; height:34px; padding:4px 8px; font-size:13px; }
.xs-mn{ font-size:13.5px; font-weight:700; color:var(--xs-ink); display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
.xs-ld{ font-style:normal; font-size:10.5px; font-weight:800; background:#FAEEDA; color:#633806; padding:1px 7px; border-radius:20px; }
.xs-mx{ width:30px; height:30px; margin:0; border:0; border-radius:8px; background:#FCEBEB; color:#A32D2D; cursor:pointer; font-size:13px; padding:0; }
.xs-add{ display:grid; grid-template-columns:minmax(0,1.6fr) minmax(0,1fr) auto; gap:8px; margin-top:8px; }
.xs-add input,.xs-add select{ margin:0; height:38px; } .xs-add select{ padding:4px 8px; } .xs-add .btn-secondary{ width:auto; margin:0; padding:8px 14px; }
.xs-add input.bad{ border-color:#E24B4A; }
.xs-tasks{ margin-top:8px; } .xs-tasks summary{ cursor:pointer; font-size:12.5px; font-weight:800; color:var(--xs-acc); }
.xs-tasks textarea{ width:100%; margin:8px 0 6px; font-size:13px; line-height:1.8; }
.xs-tk-a{ display:flex; gap:10px; align-items:center; } .xs-tk-a small{ flex:1; color:var(--slate); } .xs-tk-a .btn-secondary{ width:auto; margin:0; padding:7px 14px; }
.xs-dfl{ display:flex; align-items:center; gap:10px; } .xs-dfl > span{ font-size:12.5px; font-weight:800; color:var(--slate); }
.xs-hint{ color:var(--slate) !important; }
.xs-dt{ border:1.5px solid var(--xs-b); border-radius:14px; overflow:hidden; }
.xs-dr{ display:grid; grid-template-columns:minmax(150px,1.4fr) 150px 90px 90px minmax(130px,1fr) 70px; gap:10px; align-items:center; padding:8px 12px; border-top:1px solid #EEF2F8; font-size:13px; }
.xs-dr.hd{ border-top:0; background:#F6F8FC; font-size:12px; font-weight:800; color:var(--slate); padding:8px 12px; }
.xs-dr.cust{ background:#FFFBF2; } .xs-dr.off{ background:#FAFAFA; color:#9AA3B2; } .xs-dr.off .xs-dn b{ text-decoration:line-through; }
.xs-dn{ display:grid; } .xs-dn b{ color:var(--xs-ink); } .xs-dn small{ font-size:11px; color:var(--slate); }
.xs-seg.sm{ margin:0; padding:3px; } .xs-seg.sm button{ padding:5px 10px; font-size:12px; }
.xs-mi{ display:flex; align-items:center; gap:4px; } .xs-mi input{ margin:0; height:32px; width:64px; padding:4px 6px; font-size:13px; text-align:center; } .xs-mi i{ font-style:normal; font-size:11px; color:var(--slate); } .xs-mi.na{ color:#B3B3B3; }
.xs-dtime{ font-size:12.5px; font-weight:700; color:var(--xs-acc); } .xs-offt{ font-size:12.5px; }
.xs-da{ display:flex; gap:4px; justify-content:flex-end; }
.xs-da button{ width:auto; height:28px; margin:0; border:0; border-radius:8px; padding:0 8px; font-family:inherit; font-size:12px; font-weight:800; cursor:pointer; background:#F1F5FB; color:var(--xs-acc); }
.xs-da .xs-doff{ background:#FCEBEB; color:#A32D2D; } .xs-dr.off .xs-doff{ background:#E1F5EE; color:#0F6E56; }
.xs-tg + .xs-tg{ margin-top:10px; padding-top:10px; border-top:1px dashed var(--xs-b); }
.xs-tgh{ font-size:12.5px; font-weight:800; color:#633806; background:#FAEEDA; border-radius:8px; padding:5px 10px; margin:6px 0 4px; display:inline-block; }
@media (max-width:820px){ .xs-dt{ overflow-x:auto; } .xs-dr{ min-width:680px; } }
.xs-st3{ border:1.5px solid var(--xs-b); border-radius:14px; overflow:hidden; }
.xs-sr{ display:grid; grid-template-columns:minmax(120px,1fr) 130px repeat(3,minmax(130px,1.2fr)); gap:8px; align-items:center; padding:7px 12px; border-top:1px solid #EEF2F8; }
.xs-sr.hd{ border-top:0; background:#F6F8FC; font-size:12px; font-weight:800; color:var(--slate); }
.xs-sr.cont{ border-top:1px dashed #EEF2F8; }
.xs-sr select{ margin:0; height:36px; padding:4px 8px; font-size:13px; } .xs-sr select.dup{ border-color:#E24B4A; background:#FFF6F6; }
.xs-sl{ display:grid; } .xs-sl b{ font-size:12.5px; color:#085041; } .xs-sl small{ font-size:11px; color:var(--slate); }
.xs-warn{ font-size:12.5px; color:#A32D2D; margin:8px 0 0; }
.xs-qt{ border:1.5px solid var(--xs-b); border-radius:14px; overflow:hidden; margin-bottom:6px; }
.xs-qr{ display:grid; grid-template-columns:minmax(130px,1fr) 120px minmax(120px,1fr) minmax(200px,1.6fr); gap:8px; align-items:center; padding:7px 12px; border-top:1px solid #EEF2F8; font-size:13px; }
.xs-qr.hd{ border-top:0; background:#F6F8FC; font-size:12px; font-weight:800; color:var(--slate); }
.xs-qr b{ color:var(--xs-ink); } .xs-qr small{ color:var(--slate); font-size:11.5px; } .xs-qr select{ margin:0; height:36px; padding:4px 8px; font-size:13px; }
.xs-pd{ display:grid; grid-template-columns:repeat(auto-fill,minmax(190px,1fr)); gap:8px; margin-top:10px; }
.xs-pdi{ display:grid; gap:3px; border:1.5px solid var(--xs-b); border-radius:12px; padding:8px 10px; } .xs-pdi b{ font-size:13px; color:var(--xs-ink); } .xs-pdi input{ margin:0; height:34px; } .xs-pdi small{ font-size:11px; color:#0F6E56; min-height:13px; }
.xs-rv .xs-qr{ grid-template-columns:minmax(120px,1fr) 110px minmax(170px,1.4fr) minmax(170px,1.4fr) 64px; }
.xs-rv .xs-qr.cont{ border-top:1px dashed #EEF2F8; }
.xs-ra{ display:flex; gap:4px; justify-content:flex-end; }
.xs-radd{ width:30px; height:30px; margin:0; border:0; border-radius:8px; background:#E1F5EE; color:#0F6E56; font-size:16px; font-weight:800; cursor:pointer; padding:0; }
.xs-px > .px-card:first-child{ display:none; }
.xs-px{ margin-top:12px; }
.xs-du .xs-qr{ grid-template-columns:30px minmax(150px,1.2fr) minmax(140px,1fr) minmax(140px,1fr) minmax(130px,1fr) 30px; }
.xs-du input{ margin:0; height:34px; padding:4px 8px; font-size:13px; } .xs-num{ font-size:12px; color:var(--slate); font-weight:800; }
.xs-chk{ display:flex; gap:8px; align-items:center; font-size:13px; margin-top:12px; color:var(--xs-ink); } .xs-chk input{ width:auto; margin:0; }
@media (max-width:820px){ .xs-du{ overflow-x:auto; } .xs-du .xs-qr{ min-width:720px; } }
.xs-zones{ display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:10px; }
.xs-zone{ border:1.5px solid var(--xs-b); border-top:5px solid var(--zf); border-radius:14px; padding:10px 12px; background:#fff; display:grid; gap:8px; }
.xs-zh{ display:flex; justify-content:space-between; gap:6px; align-items:center; } .xs-zh b{ color:var(--xs-ink); font-size:14px; } .xs-zh span{ font-size:11px; font-weight:800; background:var(--zb); color:var(--zf); padding:2px 8px; border-radius:20px; }
.xs-zr{ display:grid; grid-template-columns:1fr 1fr auto; gap:8px; align-items:end; } .xs-zr label{ display:grid; gap:3px; font-size:11.5px; font-weight:700; color:var(--slate); } .xs-zr input{ margin:0; height:34px; text-align:center; } .xs-zr small{ font-size:11.5px; color:var(--zf); font-weight:800; padding-bottom:8px; }
.xs-zp > span{ font-size:11.5px; font-weight:800; color:var(--slate); }
.xs-zc{ display:flex; flex-wrap:wrap; gap:5px; margin:5px 0; } .xs-zc em{ font-size:12px; color:#9AA3B2; font-style:normal; }
.xs-pin{ font-style:normal; display:inline-flex; align-items:center; gap:4px; background:var(--zb); color:var(--zf); font-size:12px; font-weight:800; padding:3px 4px 3px 9px; border-radius:20px; }
.xs-pin button{ width:18px; height:18px; margin:0; padding:0; border:0; border-radius:50%; background:rgba(255,255,255,.7); color:inherit; font-size:10px; cursor:pointer; }
.xs-zadd{ display:grid; grid-template-columns:1fr auto; gap:6px; } .xs-zadd input{ margin:0; height:34px; font-size:13px; } .xs-zadd input.bad{ border-color:#E24B4A; } .xs-zadd .btn-secondary{ width:auto; margin:0; padding:6px 12px; }
.xs-cmap{ display:flex; flex-wrap:wrap; gap:4px; margin-top:10px; } .xs-cmap span{ width:30px; height:30px; border-radius:8px; display:grid; place-items:center; font-size:12px; font-weight:800; } .xs-cmap span.ov{ outline:2px solid #E24B4A; }
.xs-pairs{ display:grid; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); gap:8px; margin-bottom:8px; }
.xs-pair{ display:grid; grid-template-columns:1fr auto 1fr 30px; gap:8px; align-items:center; border:1.5px solid var(--xs-b); border-radius:12px; padding:7px 10px; }
.xs-pair span{ display:grid; } .xs-pair small{ font-size:10.5px; color:var(--slate); } .xs-pair b{ font-size:13px; color:var(--xs-ink); } .xs-pair i{ font-style:normal; color:var(--slate); }
.xs-pane .text-action-btn{ margin-top:6px; }
@media (max-width:820px){ .xs-st3,.xs-qt{ overflow-x:auto; } .xs-sr{ min-width:640px; } .xs-qr{ min-width:600px; } }
.xs-kpis{ display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:10px; margin-bottom:8px; }
.xs-kpis div{ background:#F3F7FD; border-radius:12px; padding:10px 12px; display:grid; } .xs-kpis span{ font-size:12px; color:var(--slate); font-weight:700; } .xs-kpis b{ font-size:22px; color:var(--xs-ink); }
.xs-warnt{ color:#A32D2D; font-weight:700; }
.xs-crs{ display:grid; gap:6px; } .xs-cr{ display:grid; grid-template-columns:minmax(0,1.6fr) minmax(80px,1fr) auto auto; gap:10px; align-items:center; border:1px solid #EEF2F8; border-radius:10px; padding:8px 12px; background:#FBFCFE; } .xs-cr b{ font-size:13.5px; color:var(--xs-ink); } .xs-cr small{ font-size:12px; color:var(--slate); white-space:nowrap; } .xs-cr.ok{ background:#F2FBF7; border-color:#D5EEE4; } .xs-cr.new{ grid-template-columns:minmax(0,1fr) auto; border-style:dashed; }
.xs-crp{ height:6px; border-radius:6px; background:#EEF2F8; overflow:hidden; } .xs-crp i{ display:block; height:100%; background:#1D9E75; } .xs-crreset{ display:flex; align-items:center; gap:6px; font-size:12.5px; color:var(--slate); } .xs-crreset input{ width:16px; height:16px; margin:0; }
.xs-row-btns{ display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; } .xs-row-btns .btn-primary,.xs-row-btns .btn-secondary{ width:auto; margin:0; padding:10px 18px; }
.xs-ck{ display:grid; gap:6px; }
.xs-cki{ display:grid; grid-template-columns:28px 1fr auto; gap:10px; align-items:center; text-align:right; width:100%; height:auto; margin:0; border:1.5px solid var(--xs-b); background:#fff; border-radius:12px; padding:8px 12px; font-family:inherit; font-size:13px; color:var(--xs-ink); cursor:pointer; }
.xs-cki i{ font-style:normal; width:26px; height:26px; border-radius:50%; display:grid; place-items:center; font-weight:800; }
.xs-cki.ok i{ background:#E1F5EE; color:#0F6E56; } .xs-cki.w i{ background:#FAEEDA; color:#854F0B; } .xs-cki.bad i{ background:#FCEBEB; color:#A32D2D; }
.xs-cki.bad{ border-color:#F7C1C1; } .xs-cki small{ font-size:11px; color:var(--slate); }
.xs-act{ border:1.5px solid var(--xs-b); border-radius:14px; padding:12px 14px; display:grid; gap:8px; } .xs-act.active{ border-color:#5DCAA5; background:#F5FBF8; }
.xs-act ul{ margin:0; padding-right:18px; font-size:13px; } .xs-act .btn-primary,.xs-act .btn-secondary{ width:auto; justify-self:start; margin:0; padding:10px 20px; }
.xs-soon{ background:#F3F7FD; border:1.5px dashed #CFDDF1; border-radius:14px; padding:22px; text-align:center; color:var(--slate); font-size:13.5px; line-height:2; }
.xs-soon .btn-secondary{ width:auto; margin-top:8px; padding:8px 16px; }
@media (max-width:820px){ .xs-wrap{ grid-template-columns:1fr; } .xs-steps{ position:static; grid-auto-flow:column; grid-auto-columns:minmax(150px,1fr); overflow-x:auto; } .xs-m{ grid-template-columns:1fr 1fr; } .xs-m .xs-mn{ grid-column:1/-1; } .xs-add{ grid-template-columns:1fr 1fr; } .xs-add input{ grid-column:1/-1; } .xs-tr{ grid-template-columns:120px 1fr; } .xs-tr small{ grid-column:2; } }
`;
  document.head.appendChild(s);
}
