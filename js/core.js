import { renderDashboard, renderWorkspacePage } from './dashboard.js';
/* باقي وحدات الأقسام تُحمَّل ديناميكيًا (import() عند الحاجة فقط) داخل openTile()
 * بدل تحميلها كلها مسبقًا عند فتح الصفحة - يقلل حجم التحميل الأولي بشكل كبير
 * لأن المستخدم غالبًا يفتح قسم أو قسمين بس بكل جلسة. */

export const SUPABASE_URL = 'https://sovfrlvcvcyjcyauurpl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_jWUr3tDZL-Bg_Qjr-iH5bg_xSEipTmA';
export const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// يحوّل "رقم وظيفي" لإيميل داخلي وهمي (لو مافيه @، نعتبره رقم وظيفي)
export const STAFF_ID_DOMAIN = '@madrasa-almuruj.local';
export function toLoginEmail(value) {
  const v = (value || '').trim();
  return v.includes('@') ? v : v + STAFF_ID_DOMAIN;
}

export let currentProfile = null;
export let currentUserId = null;
export const roleLabels = { admin: 'مدير', deputy: 'وكيل', teacher: 'معلم', parent: 'ولي أمر' };
// أدوار إدارية فوق حساب المعلم: تحتفظ بصلاحيات المعلم وتضيف أقسامًا محددة
export const staffRoleLabels = { counselor: 'موجه طلابي', admin_assistant: 'مساعد إداري' };
export const roleLabelOf = p => (p && p.role === 'teacher' && staffRoleLabels[p.staff_role]) || roleLabels[p && p.role] || (p && p.role) || '';
export const myStaffRole = () => (currentProfile && currentProfile.role === 'teacher' && currentProfile.staff_role) || null;
export const gradeLabels = { first_intermediate: 'أول متوسط', second_intermediate: 'ثاني متوسط', third_intermediate: 'ثالث متوسط' };
export let isOpPlanMember = false;
// عضو فريق التميز: مسند إليه مؤشر واحد على الأقل في الاعتماد المدرسي
export let hasAccAssignment = false;
export function setOpPlanMember(v) { isOpPlanMember = v; }
// هل عند المعلم أي مهمة فعلية في متابعة الاختبارات (مسؤول مادة، أو ضمن فريق كنترول/تدقيق) بأي فترة اختبار؟
export let hasExamAssignment = false;
export let hasKontrolTeam = false;
// صلاحية قسم "ميزانية المدرسة": null (بدون صلاحية) | 'full' | 'request_only' — مستقلة عن دور المستخدم العام
export let myBudgetAccess = null;
export function setMyBudgetAccess(v) { myBudgetAccess = v; }
// هل عند المعلم صلاحية ممنوحة من المدير/الوكيل لرؤية "متابعة الخطة الأسبوعية"؟ (المدير/الوكيل يشوفونه دائمًا بحكم دورهم)
export let hasWeeklyTrackingAccess = false;
export let hasConsentAccess = false;
export let hasNoorAccess = false;
// صلاحية متابعة غياب الطلاب الممنوحة لمعلم (مثل المرشد): null | 'view' | 'send'
export let attFollowLevel = null;
export const isAdminOrDeputy = () => ['admin','deputy'].includes(currentProfile.role);
export const isStaff = () => ['admin','deputy','teacher'].includes(currentProfile.role);
export function setupCollapsible(toggleId, bodyId, chevronId) {
  const toggle = document.getElementById(toggleId);
  const body = document.getElementById(bodyId);
  const chevron = document.getElementById(chevronId);
  // لو أي عنصر من الثلاثة مو موجود بالصفحة (مثلًا نسخة index.html قديمة ما تحدّثت مع ملف الجافاسكربت)
  // نتجاهل الإعداد بهدوء بدل ما نرمي خطأ يوقف تحميل باقي الوحدة (module) كاملة ويسبب صفحة فاضية.
  if (!toggle || !body || !chevron) { console.warn('setupCollapsible: عنصر مفقود بالصفحة', { toggleId, bodyId, chevronId }); return; }
  toggle.addEventListener('click', () => {
    const isHidden = body.classList.contains('hidden');
    body.classList.toggle('hidden');
    chevron.style.transform = isHidden ? 'rotate(180deg)' : 'rotate(0deg)';
    const label = toggle.querySelector('span');
    label.textContent = label.textContent.replace(/^[+−]/, isHidden ? '−' : '+');
  });
}

const icons = {
  settings: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>',
  home: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/></svg>',
  plan: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 3v3M16 3v3"/></svg>',
  notes: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 4h13l3 3v13H4z"/><path d="M8 10h8M8 14h6"/></svg>',
  portal: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="3.2"/><path d="M5 20c1.5-4 5-5.5 7-5.5s5.5 1.5 7 5.5"/></svg>',
  perms: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>',
  more: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 5v14M5 12h14"/></svg>',
  weekly: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M8 14h3M13 14h3M8 17.5h3"/></svg>',
  duty: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  exams: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>',
  tracking: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  schedule: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 10h18"/><path d="M7.5 14.5h2M7.5 17.5h2M12 14.5h2M12 17.5h2M16.5 14.5h1M16.5 17.5h1"/></svg>',
  studentData: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="10" r="2.2"/><path d="M5.2 16.5c.7-1.8 2-2.7 3.3-2.7s2.6.9 3.3 2.7M14 9h4.5M14 12.5h4.5"/></svg>',
  accreditation: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.9 4.3-1.5 7.5-5.3 7.5-9.9V6z"/><path d="m8.8 12 2.2 2.2 4.4-4.6"/></svg>',
  circulars: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 11h6M9 14.5h4"/><path d="M9 18.5c.9-1.3 1.6-1.3 2-.2.4 1 1 1 2.1-.3"/></svg>',
  consents: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M9.5 14.5c1-1.6 1.8-1.6 2.3-.2.5 1.3 1.2 1.3 2.4-.3"/><path d="M9.5 18h6"/></svg>',
  attendance: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 3v2h6V3"/><path d="m8.5 12 2 2 4-4.5"/><path d="M8.5 17.5h7"/></svg>',
  studentProfile: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="7.5" r="3.2"/><path d="M3 19.5c1-3.3 3.3-5 6-5 1.4 0 2.6.4 3.6 1.2"/><path d="M15 20v-4M18 20v-7M21 20v-9"/></svg>',
  followups: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="7" r="3.2"/><path d="M3.5 20c1.2-3.6 4-5.3 5.5-5.3s4.3 1.7 5.5 5.3"/><path d="M16 5h5M16 9h5M15 13.5h6M15 17.5h6"/></svg>',
  budget: '<div class="ic riyal-icon" style="width:18px; height:18px;"></div>',
  visits: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/><path d="M9 3h6v4H9z"/><path d="m14 9 6-6M17 3h3v3"/><path d="M7 13h6M7 17h4"/></svg>',
  substitutes: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h13l-3-3"/><path d="M20 17H7l3 3"/></svg>',
  absence: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5 1.6 0 3 .5 4.2 1.5"/><rect x="14" y="13" width="8" height="8" rx="1.5"/><path d="M14 16h8M17 11.5v3M19 11.5v3"/></svg>',
  computerlab: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  lessonPrep: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/><path d="m8.5 14.5 2 2 4-4"/></svg>',
  drop: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="8" height="13" rx="1.8"/><rect x="14" y="4" width="8" height="11" rx="1.5"/><path d="M11 9h3m-1.5-1.5L14 9l-1.5 1.5M13 14h-3m1.5 1.5L10 14l1.5-1.5"/></svg>',
  files: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/></svg>',
  examprep: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><circle cx="9.5" cy="12.5" r="1.2"/><circle cx="9.5" cy="16.5" r="1.2"/><path d="M12.5 12.5h3M12.5 16.5h3"/></svg>',
  examgrade: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 12 2.5 2.5L16 9"/></svg>',
  examreports: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h5"/><path d="M8 16.5h3l1.2 2.4 1.3-4.8 1 2.4h2"/></svg>',
  admintasks: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m8 14.5 2 2 4-4.5"/></svg>',
  exttool: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4a2 2 0 1 1 4 0v2h4a1 1 0 0 1 1 1v4h-2a2 2 0 1 0 0 4h2v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-4h2a2 2 0 1 0 0-4H5V7a1 1 0 0 1 1-1h4z"/></svg>',
  contacts: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.362 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.338 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
};

// مساحات العمل: كل قسم ينتمي لمساحة وحدة، وترتيب الأقسام داخلها بحسب keys (القائمة الجانبية،
// بطاقات مساحات العمل بالرئيسية، ومسار التنقل أعلى كل قسم). "الرئيسية" مو منها - هي عنصر مستقل.
export const GROUPS = [
  { key: 'students', title: 'الطلاب', keys: ['attendance', 'student-data', 'student-profile', 'weekly', 'schedule', 'student-lists', 'consents', 'followups'],
    icon: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>' },
  { key: 'teachers', title: 'المعلمين', keys: ['circulars', 'notes', 'visits', 'achievements', 'lesson-prep', 'weekly-tracking', 'duty', 'substitutes', 'teacher-absence', 'portal'],
    icon: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.5c2.3 0 3.9 1.6 4.5 4"/></svg>' },
  { key: 'exams', title: 'الاختبارات', keys: ['exam-prep', 'exam-grading', 'exam-reports', 'grade-gaps', 'final-exams'],
    icon: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>' },
  { key: 'admin', title: 'الإدارة', keys: ['accreditation', 'plan', 'admin-tasks', 'noor-grades', 'drop', 'budget', 'computerlab', 'ext-tools', 'schools-admin', 'more'],
    icon: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 20V9"/></svg>' },
];

export const tiles = [
  { key: 'weekly', icon: icons.weekly, title: 'الخطة الأسبوعية',    desc: 'الدروس والمهام والواجبات لكل مرحلة', roles: ['admin','deputy','teacher','parent'], color: 'diamond-teal', group: 'students' },
  { key: 'schedule', icon: icons.schedule, title: 'الجدول الدراسي', desc: 'جدول الحصص لكل فصل',            roles: ['admin','deputy','teacher'], color: 'diamond-teal', group: 'admin' },
  { key: 'student-data', icon: icons.studentData, title: 'بيانات الطلاب', desc: 'ابحث عن طالب في المدرسة أو مرحلة أو فصل', roles: ['admin','deputy'], staff: ['counselor'], color: 'diamond-navy', group: 'students' },
  { key: 'accreditation', icon: icons.accreditation, title: 'الاعتماد المدرسي', desc: 'شواهد مؤشرات التقويم المدرسي وجاهزية الزيارة', roles: ['admin','deputy','teacher'], color: 'diamond-navy', group: 'admin' },
  { key: 'attendance', icon: icons.attendance, title: 'تحضير الطلاب', desc: 'تحضير الحصة وغياب الطلاب ورسائل أولياء الأمور', roles: ['admin','deputy','teacher'], color: 'diamond-teal', group: 'students' },
  { key: 'student-profile', icon: icons.studentProfile, title: 'ملف الطالب', desc: 'المستوى الدراسي لكل طالب ومقارنته بأقرانه ومواطن إخفاقه', roles: ['admin','deputy'], staff: ['counselor'], color: 'diamond-navy', group: 'students' },
  { key: 'circulars', icon: icons.circulars, title: 'التعاميم', desc: 'تعاميم الإدارة للموافقة أو الاطلاع والتوقيع الإلكتروني', roles: ['admin','deputy','teacher'], color: 'diamond-navy', group: 'teachers' },
  { key: 'consents', icon: icons.consents, title: 'الموافقات الإلكترونية', desc: 'موافقة ولي الأمر على الرحلات والتدريب والظهور الإعلامي برسالة نصية وتوقيع', roles: ['admin','deputy','teacher'], color: 'diamond-navy', group: 'students' },
  { key: 'student-lists', icon: icons.followups, title: 'كشوف الطلاب', desc: 'صمّم كشف رصد أو حضور أو متابعة واطبعه', roles: ['admin','deputy','teacher'], color: 'diamond-teal', group: 'students' },
  { key: 'followups', icon: icons.followups, title: 'كشوف متابعة الطلاب', desc: 'ملاحظات وسلوك ودرجات مشاركة/اختبارات لكل فصل', roles: ['admin','deputy'], color: 'diamond-gold', group: 'students' },
  { key: 'weekly-tracking', icon: icons.weekly, title: 'متابعة الخطة الأسبوعية', desc: 'المواد الناقصة كل أسبوع',   roles: ['admin','deputy','teacher'], color: 'diamond-navy', group: 'teachers' },
  { key: 'plan',   icon: icons.plan,   title: 'الخطة التشغيلية',    desc: 'المهام الأسبوعية والمتابعة',   roles: ['admin','deputy','teacher'], color: 'diamond-gold', group: 'admin' },
  { key: 'notes',  icon: icons.notes,  title: 'متابعة أداء الموظفين', desc: 'ملاحظات ومؤشرات وتقييم',       roles: ['admin','deputy'], color: 'diamond-purple', group: 'teachers' },
  { key: 'portal', icon: icons.portal, title: 'بوابة الموظفين',      desc: 'بيانات وملفات الموظفين',       roles: ['admin','deputy'], color: 'diamond-purple', group: 'teachers' },
  { key: 'perms',  icon: icons.perms,  title: 'إدارة الصلاحيات',     desc: 'إضافة مستخدمين وأدوار',        roles: ['admin'], color: 'diamond-navy', group: 'admin' },
  { key: 'duty',   icon: icons.duty,   title: 'المناوبات',   desc: 'توزيع المناوبات الأسبوعي والحضور',      roles: ['admin','deputy','teacher'], color: 'diamond-navy', group: 'teachers' },
  { key: 'final-hub', icon: icons.exams, title: 'لوحة الاختبارات النهائية', desc: 'حالة اليوم وروابط شاشات اللجان والمراقبين والكنترول، وإدارة الفترة والنماذج', inGroup: 'exams', roles: ['admin','deputy','teacher'], color: 'diamond-navy', group: 'students', mod: 'exams' },
  { key: 'exam-forms', icon: icons.exams, title: 'المحاضر والتعهدات', desc: 'تعهدات تصوير الأسئلة ومحاضر الاختبارات وحفظها وطباعتها وتوقيعها إلكترونيًا', inGroup: 'exams', roles: ['admin','deputy'], color: 'diamond-navy', group: 'students', mod: 'exams' },
  { key: 'exam-setup', icon: icons.exams, title: 'إعداد فترة الاختبارات', desc: 'التاريخ واليوم الاختباري ولجان العمل والمهام والمناوبات ونشرة الاختبارات', inGroup: 'exams', roles: ['admin','deputy'], color: 'diamond-navy', group: 'students', mod: 'exams' },
  { key: 'exams',  icon: icons.exams,  title: 'اللجان وتسكين الطلاب', desc: 'الاختبارات النهائية: تسكين الطلاب والتوزيع على اللجان', inGroup: 'exams', roles: ['admin','deputy'], color: 'diamond-purple', group: 'students' },
  { key: 'tracking', icon: icons.tracking, title: 'متابعة سير الاختبارات', desc: 'الاختبارات النهائية: سير ورقة الإجابة وغياب الطلاب', inGroup: 'exams', roles: ['admin','deputy','teacher'], color: 'diamond-navy', group: 'students' },
  { key: 'exam-prep', icon: icons.examprep, title: 'إعداد الاختبار', desc: 'الأسئلة ونموذج الإجابة والمهارات، وطباعة أوراق الإجابة والأسئلة', roles: ['admin','deputy','teacher'], color: 'diamond-purple', group: 'students', mod: 'exam-reports', step: 1 },
  { key: 'exam-grading', icon: icons.examgrade, title: 'التصحيح', desc: 'بالجوال، أو برفع ملف Remark، أو بإدخال الإجابات يدويًا', roles: ['admin','deputy','teacher'], color: 'diamond-purple', group: 'students', mod: 'exam-reports', step: 2 },
  { key: 'grade-gaps', icon: icons.examgrade, title: 'نواقص الرصد', desc: 'الخانات غير المرصودة في نور يعبّئها معلمو المواد ثم تُرصد بالأداة', roles: ['admin','deputy','teacher'], color: 'diamond-navy', group: 'students' },
  { key: 'exam-reports', icon: icons.examreports, title: 'النتائج والتقارير', desc: 'درجات الطلاب وتحليل الأسئلة والمهارات والنشر لأولياء الأمور', roles: ['admin','deputy','teacher'], color: 'diamond-purple', group: 'students', step: 3 },
  { key: 'final-exams', icon: icons.exams, title: 'الاختبارات النهائية', desc: 'اللجان وتسكين الطلاب ومتابعة سير الاختبارات', roles: ['admin','deputy','teacher'], color: 'diamond-navy', group: 'students', virtual: true },
  { key: 'budget', icon: icons.budget, title: 'ميزانية المدرسة',     desc: 'الإيرادات والمصروفات وطلبات الصرف', roles: ['admin','deputy','teacher'], color: 'diamond-green', group: 'admin' },
  { key: 'lesson-prep', icon: icons.lessonPrep, title: 'متابعة التحضير', desc: 'تحضير الحصص في منصة مدرستي لكل معلم يوميًا وأسبوعيًا', roles: ['admin','deputy'], color: 'diamond-teal', group: 'teachers' },
  { key: 'drop', icon: icons.drop, title: 'المشاركة المؤقتة', desc: 'انقل نصًا أو ملفًا بين جوالك وكمبيوترك أو لزميل، ويُحذف تلقائيًا', roles: ['admin','deputy','teacher'], color: 'diamond-teal', group: 'admin' },
  { key: 'achievements', icon: icons.files, title: 'ملفات الإنجاز', desc: 'اكتمال ملفات إنجاز المعلمين في ون درايف', roles: ['admin','deputy','teacher'], color: 'diamond-gold', group: 'teachers' },
  { key: 'visits', icon: icons.visits, title: 'الزيارات الصفية',     desc: 'زيارة حصص المعلمين وتقييمها',   roles: ['admin','deputy','teacher'], color: 'diamond-teal', group: 'teachers' },
  { key: 'teacher-absence', icon: icons.absence, title: 'غياب وإشغال المعلمين', desc: 'أيام الغياب وحصص الإشغال لكل معلم من ملف الجداول أو يدويًا', roles: ['admin','deputy'], color: 'diamond-purple', group: 'teachers' },
  { key: 'substitutes', icon: icons.substitutes, title: 'جدول اليوم والبدلاء', desc: 'الغياب والاستئذان وتحريك الحصص والبدلاء', roles: ['admin','deputy','teacher'], color: 'diamond-gold', group: 'teachers' },
  { key: 'computerlab', icon: icons.computerlab, title: 'معمل الحاسب الآلي', desc: 'توزيع الطلاب على أجهزة المعمل وطباعة الملصقات', roles: ['admin','deputy'], color: 'diamond-teal', group: 'extra' },
  { key: 'more',   icon: icons.more,   title: 'إضافة قسم جديد',      desc: 'خدمات مستقبلية',               roles: ['admin'], color: 'diamond-gold', group: 'extra' },
  { key: 'schools-admin', icon: icons.perms, title: 'إدارة المدارس والخدمات', desc: 'إضافة مدرسة جديدة وتفعيل خدماتها', roles: ['owner'], color: 'diamond-navy', group: 'admin' },
  { key: 'admin-tasks', icon: icons.admintasks, title: 'المهام الإدارية', desc: 'مهام كل أسبوع ومسؤول تنفيذها وحالتها', roles: ['admin','deputy'], color: 'diamond-purple', group: 'admin' },
  { key: 'noor-grades', icon: icons.examreports, title: 'نور', desc: 'درجات نور كما سحبتها الأداة: تحليل المواد والمعلمين، كشوف الفصول، المتعثرون، مقارنة الفترات', roles: ['admin','deputy','teacher'], color: 'diamond-teal', group: 'admin' },
  { key: 'ext-tools', icon: icons.exttool, title: 'أداة مُدار', desc: 'تنزيل آخر إصدار من إضافة كروم لمنصة مدرستي ونور', roles: ['admin','deputy'], color: 'diamond-navy', group: 'admin' },
  { key: 'school-contacts', icon: icons.contacts, title: 'بيانات التواصل', desc: 'أرقام تواصل المدرسة التي تظهر لولي الأمر', roles: ['admin','deputy'], color: 'diamond-green', group: 'admin' },
  { key: 'settings', icon: icons.settings, title: 'الإعدادات', desc: 'بيانات المدرسة والطلاب والتقويم والحسابات', roles: ['admin','deputy'], color: 'diamond-navy' },
];
// مساحة العمل لكل قسم تُستمد من GROUPS (مصدر واحد للترتيب والتجميع)
tiles.forEach(t => { const g = GROUPS.find(x => x.keys.includes(t.key)); t.group = g ? g.key : t.inGroup || (t.key === 'settings' ? null : 'admin'); });
export function groupTilesFor(groupKey) {
  const g = GROUPS.find(x => x.key === groupKey);
  return g ? g.keys.map(k => tiles.find(t => t.key === k)).filter(t => t && isTileAllowed(t)) : [];
}
export function tileTitle(t) { if (t.key === 'substitutes' && currentProfile && currentProfile.role === 'teacher') return 'جدول يومي'; return t.key === 'budget' ? budgetTileTitle() : t.title; }
export function tileDesc(t) { if (t.key === 'substitutes' && currentProfile && currentProfile.role === 'teacher') return 'حصصي اليوم وحصص الإشغال'; if (t.key === 'exam-reports' && currentProfile && currentProfile.role === 'teacher') return 'نتائج اختباراتي وتحليلها'; if (t.key === 'exam-grading' && currentProfile && currentProfile.role === 'teacher') return 'بالجوال، أو بإدخال إجابات الطالب يدويًا'; return t.key === 'budget' ? budgetTileDesc() : t.desc; }

/* شاشة الدخول: تاريخ اليوم بالهجري والميلادي + إظهار كلمة المرور + الدخول بزر Enter */
(function initLoginExtras() {
  const today = document.getElementById('lg-today');
  if (today) {
    const d = new Date();
    try {
      const day = d.toLocaleDateString('ar-SA-u-nu-latn', { weekday: 'long' });
      const hij = d.toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
      const greg = d.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
      today.innerHTML = `<b>${day}</b><span>${hij}</span><span>${greg}</span>`;
    } catch (e) { today.remove(); }
  }
  const eye = document.getElementById('lg-eye');
  const pass = document.getElementById('login-password');
  if (eye && pass) eye.addEventListener('click', () => {
    const show = pass.type === 'password';
    pass.type = show ? 'text' : 'password';
    eye.setAttribute('aria-pressed', String(show));
    eye.setAttribute('aria-label', show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
    pass.focus();
  });
  const form = document.getElementById('login-card');
  if (form && form.tagName === 'FORM') form.addEventListener('submit', (e) => e.preventDefault());
})();

document.getElementById('login-btn').addEventListener('click', async () => {
  const btn = document.getElementById('login-btn');
  if (btn.disabled) return;
  const rawInput = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  errEl.style.display = 'none';
  if (!rawInput || !password) {
    errEl.textContent = 'أدخل البريد الإلكتروني أو الرقم الوظيفي وكلمة المرور';
    errEl.style.display = 'block';
    return;
  }
  btn.disabled = true; btn.textContent = 'جارٍ الدخول...';
  const { data, error } = await sb.auth.signInWithPassword({ email: toLoginEmail(rawInput), password });
  btn.disabled = false; btn.textContent = 'دخول';
  if (error) {
    errEl.textContent = 'البريد أو الرقم الوظيفي أو كلمة المرور غير صحيحة';
    errEl.style.display = 'block';
    return;
  }
  await loadProfileAndShowDashboard(data.user.id);
});

/* ===== تغيير كلمة المرور من شاشة تسجيل الدخول ===== */
document.getElementById('show-reset-link').addEventListener('click', () => {
  document.getElementById('login-card').classList.add('hidden');
  document.getElementById('reset-password-card').classList.remove('hidden');
  document.getElementById('reset-error').style.display = 'none';
  document.getElementById('reset-success').style.display = 'none';
  document.getElementById('reset-email').value = document.getElementById('login-email').value;
  document.getElementById('reset-old-password').value = '';
  document.getElementById('reset-new-password').value = '';
  document.getElementById('reset-new-password-confirm').value = '';
});
document.getElementById('hide-reset-link').addEventListener('click', () => {
  document.getElementById('reset-password-card').classList.add('hidden');
  document.getElementById('login-card').classList.remove('hidden');
});

document.getElementById('reset-submit-btn').addEventListener('click', async () => {
  const rawInput = document.getElementById('reset-email').value.trim();
  const oldPassword = document.getElementById('reset-old-password').value;
  const newPassword = document.getElementById('reset-new-password').value;
  const newPasswordConfirm = document.getElementById('reset-new-password-confirm').value;
  const errEl = document.getElementById('reset-error');
  const successEl = document.getElementById('reset-success');
  errEl.style.display = 'none';
  successEl.style.display = 'none';

  if (!rawInput || !oldPassword || !newPassword || !newPasswordConfirm) {
    errEl.textContent = 'عبّئ جميع الحقول أولًا';
    errEl.style.display = 'block';
    return;
  }
  if (newPassword.length < 6) {
    errEl.textContent = 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل';
    errEl.style.display = 'block';
    return;
  }
  if (newPassword !== newPasswordConfirm) {
    errEl.textContent = 'كلمة المرور الجديدة وتأكيدها غير متطابقين';
    errEl.style.display = 'block';
    return;
  }
  if (newPassword === oldPassword) {
    errEl.textContent = 'يجب أن تختلف كلمة المرور الجديدة عن الحالية';
    errEl.style.display = 'block';
    return;
  }

  const btn = document.getElementById('reset-submit-btn');
  btn.disabled = true;
  btn.textContent = 'جاري التحقق...';

  const { data: signInData, error: signInError } = await sb.auth.signInWithPassword({ email: toLoginEmail(rawInput), password: oldPassword });
  if (signInError) {
    errEl.textContent = 'كلمة المرور الحالية أو البريد/الرقم الوظيفي غير صحيح';
    errEl.style.display = 'block';
    btn.disabled = false;
    btn.textContent = 'تغيير كلمة المرور';
    return;
  }

  const { error: updateError } = await sb.auth.updateUser({ password: newPassword });
  btn.disabled = false;
  btn.textContent = 'تغيير كلمة المرور';
  if (updateError) {
    errEl.textContent = 'تعذر تغيير كلمة المرور: ' + updateError.message;
    errEl.style.display = 'block';
    return;
  }

  successEl.textContent = 'تم تغيير كلمة المرور بنجاح، جاري الدخول...';
  successEl.style.display = 'block';
  setTimeout(async () => {
    document.getElementById('reset-password-card').classList.add('hidden');
    document.getElementById('login-card').classList.remove('hidden');
    await loadProfileAndShowDashboard(signInData.user.id);
  }, 1200);
});

/* ===== المرحلة الأولى من دعم تعدد المدارس (Multi-tenant) =====
 * حساب دوره "owner" (مالك) ما يرتبط بمدرسة معينة - يشوف شاشة اختيار مدرسة، ويفتح لوحة تحكم
 * المدرسة اللي يختارها (بصلاحيات "مدير" بالتبويبات). كل مدرسة عندها قائمة خدمات مفعّلة
 * بجدول school_modules، فتختفي تبويبات الخدمات الغير مشترك فيها المدرسة تلقائيًا.
 * ملاحظة مهمة: هذي المرحلة توفر التنقل بين المدارس وتفعيل/تعطيل الخدمات بس - بيانات كل قسم
 * (الطلاب، الاختبارات، الميزانية...) لسا غير معزولة فعليًا بين المدارس (يحتاج مرحلة ثانية منفصلة). */
export let currentSchoolId = null;
export let currentSchoolModules = null; // null = بدون قيد (توافق خلفي لحساب مربوط بمدرسة وحدة أو قبل تنفيذ SQL الترقية)
// الدور الحقيقي المخزّن بقاعدة البيانات - يبقى true دايمًا لحساب "المالك" حتى بعد ما ندخل مدرسة
// (نغيّر currentProfile.role إلى 'admin' عشان كل شاشات المنصة تعامله كمدير كامل الصلاحيات داخل
// المدرسة اللي دخلها - بدون هذا العلم كنا بنفقد التمييز عن "مدير" حقيقي بمكانين محددين بس:
// تبويب "إدارة المدارس والخدمات" وزر "تبديل المدرسة")
export let isOwnerAccount = false;

/* ===== هوية المدرسة (الاسم والشعارات) =====
 * كل مدرسة لها هويتها بعمود schools.branding: الاسم المختصر، شعار المدرسة، والجهة التابعة لها
 * (الهيئة الملكية أو جهة ثانية بشعارها أو بدون). المطبوعات والشريط العلوي تاخذ منها بدل الأسماء الثابتة.
 * قبل الدخول ما نعرف المدرسة، فنعرض اسم المنصة نفسها. */
export const PLATFORM_NAME = 'مُدار';
// رقم إصدار للملفات اللي تنحمّل لاحقًا - غيّره مع كل تحديث عشان المتصفح ما يستخدم نسخة قديمة
export const ASSET_VERSION = '2026-12-30e';
// ملف التنسيق يُحمَّل بإصدار الأصول حتى لا يبقى المتصفح (خاصة سفاري في الجوال) على نسخة قديمة منه
try { const l = document.querySelector('link[rel="stylesheet"][href^="styles.css"]'); if (l && !l.getAttribute('href').includes('v=' + ASSET_VERSION)) l.setAttribute('href', 'styles.css?v=' + ASSET_VERSION); } catch (e) {}

/* ===== شريط «إغلاق / طباعة» لنوافذ الطباعة =====
 * التطبيق المثبّت على الجوال يفتح نافذة الطباعة بلا أزرار للمتصفح، فلا يستطيع المستخدم إغلاقها.
 * كل نافذة تُفتح فارغة (window.open('', '_blank')) ثم يُكتب فيها التقرير تأخذ هذا الشريط تلقائيًا،
 * ويختفي عند الطباعة. يُعاد إدراجه إذا أُعيدت كتابة محتوى النافذة. */
(function addPrintWindowCloseBar() {
  if (window.__mudarOpenPatched) return;
  window.__mudarOpenPatched = true;
  const nativeOpen = window.open.bind(window);
  const BAR_ID = 'mudar-print-bar';
  const inject = w => {
    const d = w.document;
    const bar = d.createElement('div');
    bar.id = BAR_ID;
    bar.setAttribute('dir', 'rtl');
    bar.innerHTML = `<style>
      #${BAR_ID}{position:fixed;top:0;left:0;right:0;z-index:2147483647;display:flex;gap:8px;justify-content:space-between;align-items:center;
        padding:calc(8px + env(safe-area-inset-top)) 12px 8px;background:#0F2447;color:#fff;font:600 14px Tahoma,Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.18)}
      #${BAR_ID} button{font:inherit;border:0;border-radius:9px;padding:9px 16px;cursor:pointer}
      #${BAR_ID} .c{background:#fff;color:#0F2447} #${BAR_ID} .p{background:#0E93A8;color:#fff}
      #${BAR_ID}-sp{height:calc(56px + env(safe-area-inset-top))}
      @media print{#${BAR_ID},#${BAR_ID}-sp{display:none!important}}
    </style><button type="button" class="c">✕ إغلاق</button><span style="flex:1"></span><button type="button" class="p">طباعة</button>`;
    const sp = d.createElement('div');
    sp.id = BAR_ID + '-sp';
    d.body.insertBefore(sp, d.body.firstChild);
    d.body.insertBefore(bar, d.body.firstChild);
    bar.querySelector('.p').onclick = () => w.print();
    bar.querySelector('.c').onclick = () => {
      try { w.close(); } catch { /* تجاهل */ }
      setTimeout(() => { try { if (!w.closed) w.location.replace(window.location.href); } catch { /* تجاهل */ } }, 300);
    };
  };
  window.open = function (url, target, features) {
    const w = nativeOpen(url, target, features);
    if (w && (!url || url === 'about:blank')) {
      let ticks = 0;
      const timer = setInterval(() => {
        ticks++;
        try {
          if (w.closed || ticks > 6000) { clearInterval(timer); return; }   // حتى 30 دقيقة
          const d = w.document;
          if (d.readyState === 'complete' && d.body && d.body.childElementCount && !d.getElementById(BAR_ID)) inject(w);
        } catch { clearInterval(timer); }
      }, 300);
    }
    return w;
  };
})();
export const RC_AUTHORITY_NAME = 'الهيئة الملكية للجبيل وينبع';
const RC_LOGO_URL = new URL('logo-rc.png', window.location.href).href;
export let schoolBrand = { id: null, slug: null, name: '', principal: '', short: PLATFORM_NAME, logo: null, authority: 'none', authorityName: '', authorityLogo: null, raw: {}, hasColumn: false };

function brandFromRow(s) {
  const hasColumn = !!(s && Object.prototype.hasOwnProperty.call(s, 'branding'));
  const b = (s && s.branding) || {};
  // قبل تشغيل ملف SQL الهوية (العمود غير موجود) نحافظ على السلوك القديم: شعار الهيئة الملكية
  const authority = b.authority || (hasColumn ? 'none' : 'rc');
  return {
    id: s ? s.id : null, slug: s ? s.slug : null, raw: b, hasColumn,
    name: (s && s.name) || '',
    // اسم مدير المدرسة (توقيع سند الصرف) - قبل ملف SQL الهوية نحافظ على الاسم السابق
    principal: b.principal_name || (hasColumn ? '' : 'منيف بن محمد النفيعي'),
    short: b.short_name || (s && s.name) || PLATFORM_NAME,
    logo: b.school_logo || null,
    authority,
    authorityName: authority === 'rc' ? RC_AUTHORITY_NAME : authority === 'custom' ? (b.authority_name || '') : '',
    authorityLogo: authority === 'rc' ? RC_LOGO_URL : authority === 'custom' ? (b.authority_logo || null) : null,
  };
}

export async function loadSchoolBrand() {
  let row = null;
  if (currentSchoolId) {
    let r = await sb.from('schools').select('id, name, slug, branding').eq('id', currentSchoolId).maybeSingle();
    if (r.error) r = await sb.from('schools').select('id, name, slug').eq('id', currentSchoolId).maybeSingle();
    row = r.data || null;
  }
  schoolBrand = brandFromRow(row);
  applyBrandToShell();
  return schoolBrand;
}
export function setSchoolBrandFromRow(row) { schoolBrand = brandFromRow(row); applyBrandToShell(); }

export function applyBrandToShell() {
  const img = document.querySelector('#tn-brand img');
  const span = document.querySelector('#tn-brand span');
  // الشريط العلوي كحلي: شعار المنصة الأبيض، وشعار المدرسة (لو مرفوع) داخل خلفية بيضاء صغيرة
  if (img) {
    img.src = schoolBrand.logo || 'mark-white.svg';
    img.classList.toggle('on-chip', !!schoolBrand.logo);
    img.alt = schoolBrand.logo ? 'شعار ' + (schoolBrand.name || schoolBrand.short) : PLATFORM_NAME;
  }
  if (span) span.textContent = schoolBrand.short;
  document.title = pageTitle(lastPageTitle);
  // التطبيق المثبّت يحمل اسم المدرسة تحت الأيقونة (ملف التطبيق يتولّد حسب المدرسة)
  if (schoolBrand.slug) {
    const mf = document.getElementById('app-manifest');
    if (mf) mf.href = '/api/manifest?app=staff&school=' + encodeURIComponent(schoolBrand.slug);
    const at = document.getElementById('apple-title');
    if (at) at.setAttribute('content', schoolBrand.short || PLATFORM_NAME);
    const il = document.getElementById('um-install-link');
    if (il) il.href = 'install.html?school=' + encodeURIComponent(schoolBrand.slug);
  }
}
// عنوان تبويب المتصفح: الصفحة الحالية - اسم المدرسة المختصر (أو اسم المنصة)
let lastPageTitle = '';
export function pageTitle(page) {
  lastPageTitle = page || '';
  const tail = schoolBrand.short || PLATFORM_NAME;
  return lastPageTitle ? `${lastPageTitle} - ${tail}` : tail;
}
// اسم المدرسة بالمطبوعات، وشعار ترويستها (شعار الجهة التابعة لها، وإلا شعار المدرسة، وإلا بدون)
// الرابط الرسمي للمنصة في الروابط التي تُرسل (أولياء الأمور، المعلمون): الدومين الجديد دائمًا،
// حتى لو فُتحت المنصة من الرابط القديم على Vercel. محليًا يبقى رابط الجهاز.
export const CANONICAL_ORIGIN = 'https://www.mudaar.online';
export function siteBase() {
  const h = location.hostname;
  if (/(^|\.)mudaar\.online$/.test(h) || /\.vercel\.app$/.test(h)) return CANONICAL_ORIGIN + '/';
  return location.origin + location.pathname.replace(/index\.html$/, '').replace(/\/[^/]*$/, '/');
}
// الاسم الأول للمخاطبة: يحفظ الأسماء المركبة كاملة إذا كُتبت بمسافة (عبد الرحمن، أبو بكر، نور الدين، عطا الله)
const NAME_PREFIX = /^(عبد|ابو|أبو|اَبو)$/;
const NAME_SUFFIX = /^(الله|الدين|الرحمن|الرحيم|الإسلام|الاسلام|العزيز)$/;
export function firstName(full) {
  const t = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (!t.length) return '';
  if (t.length > 1 && (NAME_PREFIX.test(t[0]) || NAME_SUFFIX.test(t[1]))) return t[0] + ' ' + t[1];
  return t[0];
}
export function printOrgName() { return schoolBrand.name || schoolBrand.short || ''; }
// ترويسة رسمية للمطبوعات: شعار الجهة يمينًا، وبيانات المستند يسارًا (محاذاتها من اليمين).
// تُوضع في <thead> جدول يلف المستند (officialFrame) فتتكرر أعلى كل صفحة مطبوعة.
export function officialHeadHtml(leftLines = []) {
  const b = schoolBrand, logo = b.authorityLogo || b.logo;
  return `<div class="ofh"><div class="ofh-c">${logo ? `<img src="${escH(logo)}" alt="">` : ''}</div>
    <div class="ofh-l">${leftLines.filter(Boolean).map(x => `<div>${escH(x)}</div>`).join('')}</div></div>`;
}
export function officialFrame(body, leftLines = []) {
  return `<table class="off-frame"><thead><tr><td>${officialHeadHtml(leftLines)}</td></tr></thead><tbody><tr><td>${body}</td></tr></tbody></table>`;
}
export const OFFICIAL_CSS = `
  table.off-frame{ width:100%; border-collapse:collapse; margin:0; } table.off-frame > thead > tr > td, table.off-frame > tbody > tr > td{ border:0; padding:0; text-align:inherit; vertical-align:top; background:none !important; }
  table.off-frame > thead{ display:table-header-group; }
  .ofh{ display:flex; justify-content:space-between; align-items:center; gap:12px; border-bottom:2.5px solid #13233F; padding:0 0 7px; margin-bottom:12px; font-family:Calibri, Tahoma, Arial, sans-serif; }
  table.off-frame > tbody > tr, table.off-frame > thead > tr{ break-inside:auto !important; page-break-inside:auto !important; }
  .ofh-c img{ height:62px !important; max-height:none !important; max-width:none !important; display:block; margin:0 !important; } .ofh-l{ text-align:right; font-size:11px; line-height:1.75; color:#13233F; font-weight:700; }
  .ofh-l div{ direction:rtl; }`;
function escH(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
export function printLogo() { return schoolBrand.authorityLogo || schoolBrand.logo || null; }

export function effectiveRoleForTiles() {
  return currentProfile.role === 'owner' ? 'admin' : currentProfile.role;
}

export async function loadSchoolModulesForCurrent() {
  if (!currentSchoolId) { currentSchoolModules = null; return; }
  const { data, error } = await sb.from('school_modules').select('module_key, enabled').eq('school_id', currentSchoolId);
  currentSchoolModules = (error || !data) ? null : data.filter(r => r.enabled).map(r => r.module_key);
}

function escHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

async function showSchoolPicker() {
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('dashboard-screen').classList.add('hidden');
  document.getElementById('school-picker-screen').classList.remove('hidden');
  const list = document.getElementById('school-picker-list');
  list.innerHTML = '<p style="text-align:center; color:var(--slate); grid-column:1/-1;">جارٍ التحميل...</p>';

  const { data: schools, error } = await sb.from('schools').select('id, name').order('name');
  if (error) {
    list.innerHTML = `<p style="color:var(--danger); text-align:center; grid-column:1/-1;">تعذر تحميل قائمة المدارس: ${escHtml(error.message)}</p>`;
    return;
  }
  if (!schools || !schools.length) {
    list.innerHTML = '<p style="text-align:center; color:var(--slate); grid-column:1/-1;">لا توجد أي مدرسة مضافة بعد.</p>';
    return;
  }
  list.innerHTML = schools.map(s => `
    <div class="form-card school-picker-card" data-id="${s.id}" style="text-align:center; cursor:pointer; margin:0;">
      <div style="font-weight:700; font-size:14px; margin-bottom:10px;">${escHtml(s.name)}</div>
      <button type="button" class="btn-primary" style="width:auto; padding:8px 20px; pointer-events:none;">دخول</button>
    </div>`).join('');
  list.querySelectorAll('.school-picker-card').forEach(card => {
    card.addEventListener('click', () => enterSchool(card.dataset.id, schools.find(s => s.id === card.dataset.id)));
  });
}

async function enterSchool(schoolId, school) {
  currentSchoolId = schoolId;
  // المالك يشتغل داخل المدرسة اللي دخلها بكل صلاحيات "مدير" (isAdminOrDeputy/isStaff وكل الفحوصات
  // المشابهة بباقي الأقسام تتحقق من currentProfile.role مباشرة) - isOwnerAccount يبقى العلم الوحيد
  // اللي يميّزه كمالك حقيقي لتبويب "إدارة المدارس والخدمات" وزر "تبديل المدرسة" بس
  currentProfile = { ...currentProfile, role: 'admin' };
  document.getElementById('school-picker-screen').classList.add('hidden');
  await Promise.all([loadSchoolModulesForCurrent(), loadAcademicCalendar(), loadSchoolBrand()]);
  finishShowingDashboard(school ? school.name : null);
  const { renderMyDutyBanner } = await import('./duty-board.js?v=' + ASSET_VERSION);
  renderMyDutyBanner();
}

document.getElementById('school-picker-logout-btn').addEventListener('click', () => doLogout());
document.getElementById('switch-school-btn').addEventListener('click', () => { showSchoolPicker(); });

function finishShowingDashboard(schoolNameOverride) {
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('school-picker-screen').classList.add('hidden');
  document.getElementById('dashboard-screen').classList.remove('hidden');
  document.getElementById('user-name').textContent = currentProfile.full_name;
  document.getElementById('user-role-badge').textContent = isOwnerAccount ? 'مالك النظام' : roleLabelOf(currentProfile);
  document.getElementById('user-avatar').textContent = (currentProfile.full_name || '؟').trim().charAt(0);
  document.getElementById('switch-school-btn').classList.toggle('hidden', !isOwnerAccount);
  applyBrandToShell();
  const gear = document.getElementById('settings-open-btn');
  const st = tiles.find(x => x.key === 'settings');
  gear.classList.toggle('hidden', !(st && isTileAllowed(st)));
  renderNav();
  renderDashboard();
  import('./search.js').then(m => m.initGlobalSearch()).catch(err => console.warn('search init failed', err));
  import('./notices.js?v=' + ASSET_VERSION).then(m => m.initNotices()).catch(err => console.warn('notices init failed', err));
  if (['admin', 'deputy', 'teacher', 'owner'].includes(currentProfile.role)) import('./drop.js?v=' + ASSET_VERSION).then(m => m.initDropBadge(openTile)).catch(err => console.warn('drop init failed', err));
  routeFromHash(true);
}

export async function loadProfileAndShowDashboard(userId) {
  // نحاول نجيب school_id واسم المدرسة (موجودين بس بعد تنفيذ SQL ترقية تعدد المدارس) - ولو فشل
  // (عمود/جدول لسا ما انضاف) نرجع تلقائيًا لنفس الاستعلام القديم عشان تسجيل الدخول يستمر يشتغل عادي
  let profile, error;
  ({ data: profile, error } = await sb.from('profiles').select('full_name, role, school_id, staff_role, schools(name)').eq('id', userId).single());
  if (error) {
    ({ data: profile, error } = await sb.from('profiles').select('full_name, role').eq('id', userId).single());
  }
  if (error || !profile) {
    document.getElementById('login-error').textContent = 'تم الدخول لكن حسابك غير مربوط بدور بعد.';
    document.getElementById('login-error').style.display = 'block';
    return;
  }
  currentProfile = profile;
  currentUserId = userId;
  isOwnerAccount = profile.role === 'owner';

  if (profile.role === 'owner') {
    await showSchoolPicker();
    return;
  }

  currentSchoolId = profile.school_id || null;

  // كل فحوصات الصلاحيات بالتوازي: الخادم بعيد، فكل طلب متتابع يضيف نحو نصف ثانية للدخول
  const safe = (q, f = null) => Promise.resolve(q).then(r => r, () => ({ data: f }));
  const isTeacher = profile.role === 'teacher';
  const needBudget = profile.role !== 'admin' && profile.role !== 'parent';
  const [, opM, accHas, subjA, teamA, wtP, cnP, afL, bud, nrV] = await Promise.all([
    Promise.all([loadSchoolModulesForCurrent(), loadAcademicCalendar(), loadSchoolBrand()]),
    isTeacher ? safe(sb.from('operational_plan_members').select('id').eq('profile_id', userId).maybeSingle()) : null,
    isTeacher ? safe(sb.rpc('acc_has_assignment')) : null,
    isTeacher ? safe(sb.from('exam_subject_assignments').select('id').eq('responsible_teacher_id', userId).limit(1)) : null,
    isTeacher ? safe(sb.from('exam_period_teams').select('team_type').eq('member_id', userId).in('team_type', ['kontrol', 'tadqeeq']).limit(20)) : null,
    isTeacher ? safe(sb.from('weekly_tracking_permissions').select('id').eq('profile_id', userId).maybeSingle()) : null,
    isTeacher ? safe(sb.from('consent_managers').select('id').eq('profile_id', userId).maybeSingle()) : null,
    isTeacher ? safe(sb.rpc('att_follow_level', { p_school: currentSchoolId })) : null,
    needBudget ? safe(sb.from('budget_permissions').select('level').eq('profile_id', userId).maybeSingle()) : null,
    isTeacher ? safe(sb.from('noor_viewers').select('id').eq('profile_id', userId).eq('school_id', currentSchoolId).maybeSingle()) : null,
  ]);
  if (isTeacher) {
    isOpPlanMember = !!(opM && opM.data);
    hasAccAssignment = !!(accHas && accHas.data);
    hasExamAssignment = !!(subjA && subjA.data && subjA.data.length) || !!(teamA && teamA.data && teamA.data.length);
    hasKontrolTeam = !!(teamA && teamA.data && teamA.data.some(x => x.team_type === 'kontrol'));
    hasWeeklyTrackingAccess = !!(wtP && wtP.data);
    hasConsentAccess = !!(cnP && cnP.data);
    hasNoorAccess = !!(nrV && nrV.data);
    attFollowLevel = (afL && afL.data) || null;
  }
  if (needBudget) myBudgetAccess = bud && bud.data ? bud.data.level : null;

  finishShowingDashboard(profile.schools ? profile.schools.name : null);
  const { renderMyDutyBanner } = await import('./duty-board.js?v=' + ASSET_VERSION);
  renderMyDutyBanner();
}

// تسجيل الخروج: يُنهي جلسة هذا الجهاز فقط، ولا يتوقف على الشبكة.
// (الخروج العام كان يُسقط جلسات الأجهزة الأخرى، وإذا تعذّر الاتصال يبقى المستخدم داخلًا)
let loggingOut = false;
async function doLogout() {
  if (loggingOut) return; loggingOut = true;
  const btn = document.getElementById('logout-btn');
  if (btn) { btn.disabled = true; btn.lastChild.textContent = ' جارٍ تسجيل الخروج...'; }
  try { await Promise.race([sb.auth.signOut({ scope: 'local' }), new Promise(r => setTimeout(r, 3500))]); } catch (e) { console.warn('signOut', e); }
  try { Object.keys(localStorage).filter(k => /^sb-.*-auth-token/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) { /* التخزين ممنوع */ }
  try { sessionStorage.clear(); } catch (e) { /* التخزين ممنوع */ }
  location.replace(location.pathname);
}
document.getElementById('logout-btn').addEventListener('click', () => doLogout());
const bootDone = () => document.documentElement.classList.remove('booting');

sb.auth.getSession().then(({ data }) => { if (data.session) return loadProfileAndShowDashboard(data.session.user.id); }).catch(e => console.error('boot', e)).finally(bootDone);

// حماية: إذا سقطت جلسة الدخول على هذا الجهاز والمنصة مفتوحة (من تبويب آخر أو بانتهاء الجلسة)،
// لا نترك المستخدم يرى صفحات فارغة كأن البيانات حُذفت، بل نعيده لشاشة الدخول.
let sessionLostShown = false;
function sessionLost() {
  if (sessionLostShown || loggingOut || !currentUserId) return;
  sessionLostShown = true;
  const n = document.createElement('div');
  n.setAttribute('role', 'alert');
  n.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,36,71,.55);display:flex;align-items:center;justify-content:center;padding:20px;font-family:inherit';
  n.innerHTML = '<div style="background:#fff;border-radius:18px;padding:26px 28px;max-width:420px;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.2)"><b style="display:block;font-size:19px;margin-bottom:8px;color:#0F2447">انتهت جلسة الدخول</b><p style="margin:0 0 16px;color:#475569;line-height:1.8">انتهت جلسة الدخول على هذا الجهاز، وبياناتك محفوظة. سجّل الدخول مرة أخرى لمتابعة العمل.</p><button type="button" style="border:0;border-radius:12px;background:#2455A4;color:#fff;font:inherit;font-weight:700;padding:11px 26px;cursor:pointer">تسجيل الدخول</button></div>';
  n.querySelector('button').onclick = () => location.replace(location.pathname);
  document.body.appendChild(n);
}
sb.auth.onAuthStateChange((event, session) => { if (event === 'SIGNED_OUT' || (event === 'TOKEN_REFRESHED' && !session)) sessionLost(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !currentUserId) return;
  sb.auth.getSession().then(({ data }) => { if (!data.session) sessionLost(); }).catch(() => {});
});

/* ===== أدوات مشتركة لعزل بيانات كل مدرسة (المرحلة الثانية) =====
 * تُستخدم بكل الملفات اللي تحتاج تفلتر قراءة/كتابة جدول بعمود school_id، مع نفس منطق التوافق
 * الخلفي: لو الفلترة فشلت (عمود school_id لسا ما انضاف بقاعدة البيانات) نعيد المحاولة بدونها
 * عشان القسم يستمر يشتغل بمدرسة وحدة قبل تنفيذ SQL الترقية. */
const isMissingSchoolCol = e => e && (e.code === '42703' || e.code === 'PGRST204' || /school_id/i.test(e.message || ''));
export async function readScopedBySchool(factory) {
  let res = await factory(true);
  // نرجع بدون فلتر المدرسة بس لو الجدول ما فيه عمود school_id (مو لأي خطأ: شبكة/صلاحية)
  if (res.error && currentSchoolId && isMissingSchoolCol(res.error)) res = await factory(false);
  return res;
}
/* upsert بمفتاح تعارض يشمل المدرسة (عشان مدرستين ما تتصادم بياناتهم)، ولو قاعدة البيانات لسا على
 * القيد القديم (sql/school_unique_keys.sql ما نُفذ) نرجع للمفتاح القديم بدل ما يفشل الحفظ */
export async function upsertSchoolKey(run, newKey, oldKey) {
  const res = await run(newKey);
  const msg = (res.error && res.error.message) || '';
  if (res.error && (res.error.code === '42P10' || /no unique or exclusion constraint/i.test(msg))) return run(oldKey);
  return res;
}
export const conflictOpt = key => (key ? { onConflict: key } : undefined);

export async function writeWithSchool(factory) {
  const extra = currentSchoolId ? { school_id: currentSchoolId } : {};
  let res = await factory(extra);
  if (res.error && currentSchoolId && isMissingSchoolCol(res.error)) res = await factory({});
  return res;
}

/* ===== التقويم الدراسي: ترقيم أسابيع الخطة حسب التاريخ =====
 * الأسبوع الأول يبدأ يوم الأحد المحدد (start)، وأسابيع الإجازة (breaks: تواريخ آحادها) ما تنحسب.
 * يُحفظ بجدول school_settings (المفتاح academic_calendar)؛ لو الجدول أو الإعداد غير موجود نستخدم
 * الافتراضي: بداية العام الدراسي ١٤٤٨هـ يوم الأحد ٢٣ أغسطس ٢٠٢٦. */
/* ===== أوقات الحصص (اليوم الدراسي) =====
 * ١-٣ من 7:30 (45 دقيقة)، فسحة 9:45-10:15، ٤-٥، ثم الصلاة: أول وثاني بعد الخامسة (11:45-12:15)،
 * وثالث بعد السادسة (12:30-1:00)، والسابعة للكل 1:00-1:45. المدرسة تقدر تغيّرها بـ school_settings (period_times). */
const DEFAULT_PERIOD_TIMES = {
  default: ['07:30-08:15', '08:15-09:00', '09:00-09:45', '10:15-11:00', '11:00-11:45', '12:15-13:00', '13:00-13:45'],
  third_intermediate: ['07:30-08:15', '08:15-09:00', '09:00-09:45', '10:15-11:00', '11:00-11:45', '11:45-12:30', '13:00-13:45'],
};
let periodTimesCfg = DEFAULT_PERIOD_TIMES;
let periodTimesLoaded = false;
export async function loadPeriodTimes() {
  if (periodTimesLoaded) return periodTimesCfg;
  periodTimesLoaded = true;
  try {
    const { data } = await readScopedBySchool(sc => {
      let q = sb.from('school_settings').select('value').eq('key', 'period_times');
      if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q.maybeSingle();
    });
    if (data && data.value && Array.isArray(data.value.default)) periodTimesCfg = data.value;
  } catch (e) { /* الافتراضي */ }
  return periodTimesCfg;
}
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
// وقت الحصة: { start, end } بالدقائق من منتصف الليل، أو null
export function periodTime(grade, period) {
  const list = (grade && periodTimesCfg[grade]) || periodTimesCfg.default || [];
  const s = list[period - 1];
  if (!s) return null;
  const [a, b] = s.split('-');
  return { start: toMin(a), end: toMin(b), label: '\u2066' + fmtClock(toMin(a)) + ' - ' + fmtClock(toMin(b)) + '\u2069' };
}
export function fmtClock(min) { const h = Math.floor(min / 60), m = min % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`; }

export const DEFAULT_ACADEMIC_START = '2026-08-23';
// noPlanWeeks: أسابيع دراسة ما فيها خطة أسبوعية (مثل الأسبوع الأول) - ما تنحسب كخطط ناقصة
export let academicCalendar = { start: DEFAULT_ACADEMIC_START, breaks: [], noPlanWeeks: [1], saved: false };
const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseIso = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
export function sundayOf(date = new Date()) { const d = new Date(date.getFullYear(), date.getMonth(), date.getDate()); d.setDate(d.getDate() - d.getDay()); return d; }

export async function loadAcademicCalendar() {
  try {
    const { data, error } = await readScopedBySchool(sc => {
      let q = sb.from('school_settings').select('value').eq('key', 'academic_calendar');
      if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q.maybeSingle();
    });
    if (!error && data && data.value && data.value.start) {
      academicCalendar = { start: data.value.start, breaks: Array.isArray(data.value.breaks) ? data.value.breaks : [],
        noPlanWeeks: Array.isArray(data.value.noPlanWeeks) ? data.value.noPlanWeeks : [1], saved: true };
    }
  } catch (e) { /* نبقى على الافتراضي */ }
  return academicCalendar;
}
export async function saveAcademicCalendar(start, breaks, noPlanWeeks = academicCalendar.noPlanWeeks || []) {
  const value = { start, breaks: [...new Set(breaks)].sort(), noPlanWeeks: [...new Set(noPlanWeeks.map(Number))].filter(n => n >= 1 && n <= 40).sort((a, b) => a - b) };
  const res = await writeWithSchool(extra => sb.from('school_settings').upsert(
    { key: 'academic_calendar', value, updated_at: new Date().toISOString(), ...extra },
    { onConflict: 'school_id,key' }));
  if (!res.error) academicCalendar = { ...value, saved: true };
  return res;
}
// يرجّع { current: رقم أسبوع الدراسة الحالي أو null لو إجازة/قبل بداية العام، next: رقم الأسبوع القادم، isBreak }
export function academicWeekInfo(date = new Date()) {
  const start = parseIso(academicCalendar.start);
  const sun = sundayOf(date);
  const breaks = new Set(academicCalendar.breaks || []);
  if (sun < start) return { current: null, next: 1, isBreak: false, beforeStart: true };
  let n = 0;
  for (let d = new Date(start); d <= sun; d.setDate(d.getDate() + 7)) if (!breaks.has(isoDate(d))) n++;
  const isBreak = breaks.has(isoDate(sun));
  return { current: isBreak ? null : n, next: n + 1, isBreak, beforeStart: false };
}
// تاريخ الأحد اللي يبدأ فيه أسبوع الدراسة رقم k (بتخطي أسابيع الإجازة)
export function studyWeekStart(k) {
  const breaks = new Set(academicCalendar.breaks || []);
  const d = parseIso(academicCalendar.start);
  let n = 0;
  for (let guard = 0; guard < 80; guard++, d.setDate(d.getDate() + 7)) {
    if (breaks.has(isoDate(d))) continue;
    if (++n === k) return new Date(d);
  }
  return null;
}
export function isNoPlanWeek(k) { return (academicCalendar.noPlanWeeks || []).includes(Number(k)); }
export function weekLabel(k, withDate = true) {
  const info = academicWeekInfo();
  const tag = k === info.current ? ' (الحالي)' : k === info.next ? ' (القادم)' : '';
  const ds = studyWeekStart(k);
  const dateTxt = withDate && ds ? ` · يبدأ ${ds.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })}` : '';
  return `الأسبوع ${k}${tag}${dateTxt}`;
}
export { isoDate as toIsoDate };

// «الاختبارات النهائية»: تبويبا اللجان والتسكين ومتابعة سير الاختبارات (كل منهما بصلاحيته)
export function finalExamTabs() {
  return [['final-hub', 'لوحة الاختبارات'], ['exam-setup', 'إعداد الفترة'], ['exams', 'اللجان وتسكين الطلاب'], ['tracking', 'متابعة سير الاختبارات'], ['exam-forms', 'المحاضر والتعهدات']]
    .map(([key, title]) => ({ key, title, t: tiles.find(x => x.key === key) })).filter(x => x.t && isTileAllowed(x.t));
}
function renderFinalExamTabs(moduleId, active) {
  const mod = document.getElementById(moduleId); if (!mod) return;
  let bar = mod.querySelector(':scope > .fx-tabs');
  if (!bar) { bar = document.createElement('div'); bar.className = 'fx-tabs'; const back = mod.querySelector(':scope > .back-link'); if (back) back.after(bar); else mod.prepend(bar); }
  const list = finalExamTabs();
  bar.innerHTML = `<div class="fx-title"><b>الاختبارات النهائية</b></div>${list.length > 1 ? `<div class="seg-tabs" role="tablist">${list.map(x => `<button type="button" role="tab" data-fx="${x.key}" class="${x.key === active ? 'active' : ''}">${x.title}</button>`).join('')}</div>` : ''}`;
  bar.querySelectorAll('[data-fx]').forEach(b => b.onclick = () => { if (b.dataset.fx !== active) openTile(b.dataset.fx); });
}

export function isTileAllowed(t) {
  // تبويب "إدارة المدارس والخدمات" خاص بالدور الحقيقي "owner" بس (بدون تحويله لـ"admin")
  if (t.key === 'schools-admin') return isOwnerAccount;
  const role = effectiveRoleForTiles();
  if (!t.roles.includes(role) && !(t.staff && myStaffRole() && t.staff.includes(myStaffRole()))) return false;
  if (t.key === 'plan' && role === 'teacher' && !isOpPlanMember) return false;
  if (t.key === 'accreditation' && role === 'teacher' && !hasAccAssignment) return false;
  if (t.key === 'tracking' && role === 'teacher' && !hasExamAssignment) return false;
  if (t.key === 'exam-forms' && role === 'teacher' && !hasKontrolTeam) return false;
  // «الاختبارات النهائية» يجمع اللجان والتسكين ومتابعة السير: يظهر إذا سُمح بأحدهما
  if (t.key === 'final-exams') return finalExamTabs().length > 0;
  if (t.key === 'weekly-tracking' && role === 'teacher' && !hasWeeklyTrackingAccess) return false;
  if (t.key === 'consents' && role === 'teacher' && !hasConsentAccess) return false;
  if (t.key === 'noor-grades' && role === 'teacher' && !hasNoorAccess) return false;
  // فلترة حسب الخدمات المفعّلة لهذي المدرسة (المرحلة الأولى من دعم تعدد المدارس) - لو ما فيه
  // قائمة خدمات محمّلة (توافق خلفي، أو قبل تنفيذ SQL الترقية) نسمح بعرض كل شي زي ما هو
  // الإعدادات أساسية لكل مدرسة، ما تنطفي من قائمة الخدمات
  if (t.key !== 'settings' && t.key !== 'student-data' && t.key !== 'drop' && t.key !== 'ext-tools' && t.key !== 'grade-gaps' && t.key !== 'noor-grades' && t.key !== 'circulars' && Array.isArray(currentSchoolModules) && !currentSchoolModules.includes(t.mod || t.key)) return false;
  return true;
}

// ميزانية المدرسة/طلب صرف فاتورة: العنوان يختلف حسب الصلاحية - المدير وصاحب الصلاحية "الكاملة" يشوفون
// "ميزانية المدرسة" (اللوحة الكاملة)، وباقي الموظفين يشوفون "طلب صرف فاتورة" (نموذج تقديم طلب باسمهم فقط)
export function budgetTileTitle() {
  const isFullBudget = currentProfile.role === 'admin' || myBudgetAccess === 'full';
  return isFullBudget ? 'ميزانية المدرسة' : 'طلب صرف فاتورة';
}
export function budgetTileDesc() {
  const isFullBudget = currentProfile.role === 'admin' || myBudgetAccess === 'full';
  return isFullBudget ? 'الإيرادات والمصروفات وطلبات الصرف' : 'تقديم طلب صرف فاتورة باسمك';
}

/* ===== الشريط العلوي: الرئيسية + أزرار مساحات العمل (اتجاه «مساحات العمل») ===== */
export function renderNav(){
  const nav = document.getElementById('nav-list');
  let html = `<a href="#/" class="tn-pill" data-nav="home">الرئيسية</a>`;
  GROUPS.forEach(g => {
    if (!groupTilesFor(g.key).length) return;
    html += `<a href="#/ws/${g.key}" class="tn-pill" data-nav="ws/${g.key}">${g.title}</a>`;
    // «الاختبارات النهائية» زر مستقل بعد «الاختبارات» يفتح لوحتها مباشرة
    if (g.key === 'exams' && finalExamTabs().length) html += `<a href="#/final-exams" class="tn-pill" data-nav="final">الاختبارات النهائية</a>`;
  });
  nav.innerHTML = html;
  nav.querySelectorAll('.tn-pill').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const k = el.dataset.nav;
      if (k === 'home') backToTiles(); else if (k === 'final') openTile('final-exams'); else openWorkspace(k.slice(3));
    });
  });
  setActiveNavByKey(activeRouteKey || 'home');
}
// الزر النشط: الرئيسية، أو مساحة العمل نفسها، أو مساحة العمل اللي ينتمي لها القسم المفتوح
export function setActiveNavByKey(key){
  let navKey = 'home';
  if (key && key.startsWith('ws/')) navKey = key;
  else if (key && key !== 'home') {
    const base = String(key).split('/')[0];
    if (base === 'final-exams' || finalExamTabs().some(x => x.key === base)) navKey = 'final';
    else { const t = tiles.find(x => x.key === base); navKey = t && t.group ? 'ws/' + t.group : 'none'; }
  }
  document.querySelectorAll('#nav-list .tn-pill').forEach(n => {
    const on = n.dataset.nav === navKey;
    n.classList.toggle('active', on);
    if (on) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current');
  });
  const act = document.querySelector('#nav-list .tn-pill.active');
  if (act && act.scrollIntoView && window.innerWidth < 900) act.scrollIntoView({ block: 'nearest', inline: 'center' });
}

/* ===== روابط الأقسام (#/exams ، #/ws/exams ...) - التحديث يرجعك لنفس الصفحة، وزر الرجوع بالمتصفح يشتغل ===== */
let activeRouteKey = 'home';
let routingFromHistory = false;
function routeKeyFromHash() {
  const m = (location.hash || '').match(/^#\/([\w\/-]*)/);
  return m && m[1] ? m[1].replace(/\/+$/, '') : 'home';
}
function pushRoute(key) {
  activeRouteKey = key;
  if (routingFromHistory) return;
  const h = key === 'home' ? '#/' : '#/' + key;
  if (location.hash !== h) history.pushState({ key }, '', h);
}
function routeFromHash(initial = false) {
  const key = routeKeyFromHash();
  const wsKey = key.startsWith('ws/') ? key.slice(3) : null;
  // مسار فرعي داخل قسم: #/exams/<id> ← القسم exams مع sub=<id>
  const [base, ...rest] = wsKey ? [key] : key.split('/');
  const sub = rest.join('/') || null;
  const t = wsKey ? null : tiles.find(x => x.key === base);
  const wsOk = wsKey && groupTilesFor(wsKey).length > 0;
  routingFromHistory = true;
  try {
    if (t && isTileAllowed(t)) openTile(base, tileTitle(t), sub);
    else if (wsOk) openWorkspace(wsKey);
    else if (!initial || key !== 'home') { if (key !== 'home') history.replaceState({ key: 'home' }, '', '#/'); if (!initial) backToTiles(); }
  } finally { routingFromHistory = false; }
  if (!(t && isTileAllowed(t)) && !wsOk) { activeRouteKey = 'home'; setActiveNavByKey('home'); }
}
// الأقسام تستخدمها لتحديث المسار الفرعي (مثلاً فتح فترة اختبار) بدون إعادة فتح القسم
export function setSubRoute(sub, replace = false) {
  if (routingFromHistory) return;
  const base = String(activeRouteKey || 'home').split('/')[0];
  if (base === 'home' || base === 'ws') return;
  const key = sub ? base + '/' + sub : base;
  activeRouteKey = key;
  const h = '#/' + key;
  if (location.hash === h) return;
  if (replace) history.replaceState({ key }, '', h); else history.pushState({ key }, '', h);
}
window.addEventListener('popstate', () => { if (currentProfile && !document.getElementById('dashboard-screen').classList.contains('hidden')) routeFromHash(false); });

/* ===== صفحة مساحة العمل: أقسامها كبطاقات + سطر حالة ===== */
export function openWorkspace(groupKey) {
  const g = GROUPS.find(x => x.key === groupKey);
  if (!g || !groupTilesFor(groupKey).length) { backToTiles(); return; }
  hideAllModules();
  document.getElementById('module-header').classList.add('hidden');
  pushRoute('ws/' + groupKey);
  setActiveNavByKey('ws/' + groupKey);
  document.title = pageTitle(g.title);
  window.scrollTo(0, 0);
  const view = document.getElementById('ws-view');
  view.classList.remove('hidden');
  renderWorkspacePage(groupKey, view);
}

/* ===== قائمة الحساب (الاسم، تبديل المدرسة، الخروج) ===== */
function closeUserMenu() {
  document.getElementById('user-menu').classList.add('hidden');
  const bd = document.getElementById('um-backdrop'); if (bd) bd.classList.add('hidden');
  document.getElementById('user-menu-btn').setAttribute('aria-expanded', 'false');
}
document.getElementById('settings-open-btn').addEventListener('click', () => { closeUserMenu(); openTile('settings'); });
document.getElementById('user-menu-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  const m = document.getElementById('user-menu');
  const open = m.classList.toggle('hidden') === false;
  const bd = document.getElementById('um-backdrop'); if (bd) bd.classList.toggle('hidden', !open);
  document.getElementById('user-menu-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
});
document.addEventListener('click', (e) => { if (!e.target.closest('.tn-user') || e.target.id === 'um-backdrop') closeUserMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeUserMenu(); });
document.getElementById('tn-brand').addEventListener('click', (e) => { e.preventDefault(); backToTiles(); });

export function hideAllModules() {
  document.getElementById('tiles-view').classList.add('hidden');
  document.getElementById('ws-view').classList.add('hidden');
  document.getElementById('notes-module').classList.add('hidden');
  document.getElementById('weekly-module').classList.add('hidden');
  document.getElementById('weekly-tracking-module').classList.add('hidden');
  document.getElementById('perms-module').classList.add('hidden');
  document.getElementById('portal-module').classList.add('hidden');
  document.getElementById('opplan-module').classList.add('hidden');
  document.getElementById('duty-module').classList.add('hidden');
  document.getElementById('exams-module').classList.add('hidden');
  { const fh = document.getElementById('final-hub-module'); if (fh) fh.classList.add('hidden'); }
  const xsm = document.getElementById('exam-setup-module'); if (xsm) xsm.classList.add('hidden');
  const xfm = document.getElementById('exam-forms-module'); if (xfm) xfm.classList.add('hidden');
  document.getElementById('exam-tracking-module').classList.add('hidden');
  document.getElementById('exam-reports-module').classList.add('hidden');
  document.getElementById('schedule-module').classList.add('hidden');
  document.getElementById('followups-module').classList.add('hidden');
  document.getElementById('budget-module').classList.add('hidden');
  document.getElementById('visits-module').classList.add('hidden');
  document.getElementById('substitutes-module').classList.add('hidden');
  const tam = document.getElementById('teacher-absence-module'); if (tam) tam.classList.add('hidden');
  const spm = document.getElementById('student-profile-module'); if (spm) spm.classList.add('hidden');
  const atm = document.getElementById('attendance-module'); if (atm) atm.classList.add('hidden');
  const acm = document.getElementById('accreditation-module'); if (acm) acm.classList.add('hidden');
  document.getElementById('computerlab-module').classList.add('hidden');
  document.getElementById('schools-admin-module').classList.add('hidden');
  document.getElementById('admin-tasks-module').classList.add('hidden');
  document.getElementById('school-contacts-module').classList.add('hidden');
  document.getElementById('settings-module').classList.add('hidden');
  const achv = document.getElementById('achv-module'); if (achv) achv.classList.add('hidden');
  const dpm = document.getElementById('drop-module'); if (dpm) dpm.classList.add('hidden');
  const lpm = document.getElementById('lp-module'); if (lpm) lpm.classList.add('hidden');
  const xtm = document.getElementById('xt-module'); if (xtm) xtm.classList.add('hidden');
  const ggm = document.getElementById('gg-module'); if (ggm) ggm.classList.add('hidden');
  const ngm = document.getElementById('ng-module'); if (ngm) ngm.classList.add('hidden');
  const slm = document.getElementById('sl-module'); if (slm) slm.classList.add('hidden');
  const cnm = document.getElementById('cn-module'); if (cnm) cnm.classList.add('hidden');
  const cim = document.getElementById('ci-module'); if (cim) cim.classList.add('hidden');
  const sdm = document.getElementById('sd-module'); if (sdm) sdm.classList.add('hidden');
  document.getElementById('settings-open-btn').classList.remove('active');
  document.getElementById('placeholder-module').classList.add('hidden');
}

function renderModuleHeader(key) {
  const header = document.getElementById('module-header');
  const t = tiles.find(x => x.key === key);
  if (!t) { header.classList.add('hidden'); return; }
  let title = t.title;
  let desc = t.desc;
  if (key === 'duty' && currentProfile.role === 'teacher') desc = 'المناوبة المسندة لي';
  if (key === 'achievements' && currentProfile.role === 'teacher') desc = 'بنود ملف إنجازي واكتمالها';
  if (key === 'exam-reports' && currentProfile.role === 'teacher') desc = 'نتائج اختباراتي وتحليلها';
  if (key === 'exam-grading' && currentProfile.role === 'teacher') desc = 'بالجوال، أو بإدخال إجابات الطالب يدويًا';
  if (key === 'substitutes' && currentProfile.role === 'teacher') { title = 'جدول يومي'; desc = 'حصصي اليوم وحصص الإشغال'; }
  if (key === 'budget') { title = budgetTileTitle(); desc = budgetTileDesc(); }
  const g = GROUPS.find(x => x.key === t.group);
  header.innerHTML = `<div class="ic-diamond ${t.color}">${t.icon}</div><div>${g ? `<div class="crumb"><a href="#/" data-crumb="home">الرئيسية</a> / <a href="#/ws/${g.key}" data-crumb="${g.key}">${g.title}</a></div>` : ''}<h2>${title}</h2><p>${desc}</p></div>`;
  header.querySelectorAll('.crumb a').forEach(a => a.addEventListener('click', (e) => {
    e.preventDefault();
    if (a.dataset.crumb === 'home') backToTiles(); else openWorkspace(a.dataset.crumb);
  }));
  header.classList.remove('hidden');
}

export async function openTile(key, title, sub = null) {
  // الصلاحيات وبيانات التواصل انتقلت لصفحة الإعدادات
  if (key === 'perms' || key === 'school-contacts') {
    const sec = key === 'perms' ? 'users' : 'contacts';
    history.replaceState({ key: 'settings/' + sec }, '', '#/settings/' + sec);
    return openTile('settings', null, sec);
  }
  hideAllModules();
  renderModuleHeader(key);
  pushRoute(sub ? key + '/' + sub : key);
  setActiveNavByKey(key);
  const tt = tiles.find(x => x.key === key);
  document.title = pageTitle(tt ? tileTitle(tt) : (title || 'القسم'));
  window.scrollTo(0, 0);
  if (key === 'notes') {
    document.getElementById('notes-module').classList.remove('hidden');
    const { loadNotesModule } = await import('./evaluation.js');
    loadNotesModule();
  } else if (key === 'weekly') {
    document.getElementById('weekly-module').classList.remove('hidden');
    const { loadWeeklyModule } = await import('./weekly-plan.js');
    loadWeeklyModule();
  } else if (key === 'weekly-tracking') {
    document.getElementById('weekly-tracking-module').classList.remove('hidden');
    const { loadWeeklyTrackingModule } = await import('./weekly-tracking.js');
    loadWeeklyTrackingModule();
  } else if (key === 'perms') {
    document.getElementById('perms-module').classList.remove('hidden');
    const { loadPermsModule } = await import('./employees-admin.js');
    loadPermsModule();
  } else if (key === 'portal') {
    document.getElementById('portal-module').classList.remove('hidden');
    const { loadPortalModule } = await import('./employees-admin.js');
    loadPortalModule();
  } else if (key === 'plan') {
    document.getElementById('opplan-module').classList.remove('hidden');
    const { loadOpPlanModule } = await import('./operational-plan.js');
    loadOpPlanModule();
  } else if (key === 'duty') {
    document.getElementById('duty-module').classList.remove('hidden');
    const { loadDutyBoardModule } = await import('./duty-board.js?v=' + ASSET_VERSION);
    loadDutyBoardModule();
  } else if (key === 'final-exams') {
    const first = finalExamTabs()[0];
    if (first) { history.replaceState({ key: first.key }, '', '#/' + first.key); return openTile(first.key, null, sub); }
  } else if (key === 'final-hub') {
    renderFinalExamTabs('final-hub-module', 'final-hub');
    document.getElementById('final-hub-module').classList.remove('hidden');
    const { loadFinalHubModule } = await import('./final-hub.js?v=' + ASSET_VERSION);
    loadFinalHubModule();
  } else if (key === 'exam-forms') {
    renderFinalExamTabs('exam-forms-module', 'exam-forms');
    document.getElementById('exam-forms-module').classList.remove('hidden');
    const { loadExamFormsModule } = await import('./exam-forms.js?v=' + ASSET_VERSION);
    loadExamFormsModule(sub);
  } else if (key === 'exam-setup') {
    renderFinalExamTabs('exam-setup-module', 'exam-setup');
    document.getElementById('exam-setup-module').classList.remove('hidden');
    const { loadExamSetupModule } = await import('./exam-setup.js?v=' + ASSET_VERSION);
    loadExamSetupModule(sub);
  } else if (key === 'exams') {
    renderFinalExamTabs('exams-module', 'exams');
    document.getElementById('exams-module').classList.remove('hidden');
    const { loadExamsModule } = await import('./exams.js');
    loadExamsModule(sub);
  } else if (key === 'tracking') {
    renderFinalExamTabs('exam-tracking-module', 'tracking');
    document.getElementById('exam-tracking-module').classList.remove('hidden');
    const { loadExamTrackingTile } = await import('./exam-tracking.js');
    loadExamTrackingTile(sub);
  } else if (key === 'exam-reports' || key === 'exam-prep' || key === 'exam-grading') {
    document.getElementById('exam-reports-module').classList.remove('hidden');
    const { loadExamReportsModule } = await import('./exam-reports.js');
    loadExamReportsModule(sub, key === 'exam-prep' ? 'prep' : key === 'exam-grading' ? 'grade' : 'results');
  } else if (key === 'schedule') {
    document.getElementById('schedule-module').classList.remove('hidden');
    const [{ loadScheduleModule }] = await Promise.all([import('./schedule.js'), import('./schedule-pdf.js')]);
    loadScheduleModule();
  } else if (key === 'followups') {
    document.getElementById('followups-module').classList.remove('hidden');
    const { loadStudentFollowupsModule } = await import('./student-followups.js');
    loadStudentFollowupsModule();
  } else if (key === 'budget') {
    document.getElementById('budget-module').classList.remove('hidden');
    const { loadBudgetModule } = await import('./budget.js');
    loadBudgetModule();
  } else if (key === 'visits') {
    document.getElementById('visits-module').classList.remove('hidden');
    const { loadClassroomVisitsModule } = await import('./classroom-visits.js');
    loadClassroomVisitsModule();
  } else if (key === 'substitutes') {
    document.getElementById('substitutes-module').classList.remove('hidden');
    const { loadSubstitutionsModule } = await import('./substitutions.js');
    loadSubstitutionsModule();
  } else if (key === 'accreditation') {
    document.getElementById('accreditation-module').classList.remove('hidden');
    const { loadAccreditationModule } = await import('./accreditation.js?v=' + ASSET_VERSION);
    loadAccreditationModule();
  } else if (key === 'attendance') {
    document.getElementById('attendance-module').classList.remove('hidden');
    const { loadAttendanceModule } = await import('./attendance.js?v=' + ASSET_VERSION);
    loadAttendanceModule();
  } else if (key === 'student-profile') {
    document.getElementById('student-profile-module').classList.remove('hidden');
    const { loadStudentProfileModule } = await import('./student-profile.js?v=' + ASSET_VERSION);
    loadStudentProfileModule();
  } else if (key === 'teacher-absence') {
    document.getElementById('teacher-absence-module').classList.remove('hidden');
    const { loadTeacherAbsenceModule } = await import('./teacher-absence.js?v=' + ASSET_VERSION);
    loadTeacherAbsenceModule();
  } else if (key === 'computerlab') {
    document.getElementById('computerlab-module').classList.remove('hidden');
    const { loadComputerLabModule } = await import('./computer-lab.js');
    loadComputerLabModule();
  } else if (key === 'schools-admin') {
    document.getElementById('schools-admin-module').classList.remove('hidden');
    const { loadSchoolAdminModule } = await import('./school-admin.js');
    loadSchoolAdminModule();
  } else if (key === 'admin-tasks') {
    document.getElementById('admin-tasks-module').classList.remove('hidden');
    const { loadAdminTasksModule } = await import('./admin-tasks.js');
    loadAdminTasksModule();
  } else if (key === 'student-data') {
    document.getElementById('sd-module').classList.remove('hidden');
    const { loadStudentDataModule } = await import('./student-data.js?v=' + ASSET_VERSION);
    loadStudentDataModule();
  } else if (key === 'circulars') {
    document.getElementById('ci-module').classList.remove('hidden');
    const { loadCircularsModule } = await import('./circulars.js?v=' + ASSET_VERSION);
    loadCircularsModule(sub);
  } else if (key === 'consents') {
    document.getElementById('cn-module').classList.remove('hidden');
    const { loadConsentsModule } = await import('./consents.js?v=' + ASSET_VERSION);
    loadConsentsModule();
  } else if (key === 'student-lists') {
    document.getElementById('sl-module').classList.remove('hidden');
    const { loadStudentListsModule } = await import('./student-lists.js?v=' + ASSET_VERSION);
    loadStudentListsModule();
  } else if (key === 'lesson-prep') {
    document.getElementById('lp-module').classList.remove('hidden');
    const { loadLessonPrepModule } = await import('./lesson-prep.js?v=' + ASSET_VERSION);
    loadLessonPrepModule();
  } else if (key === 'noor-grades') {
    document.getElementById('ng-module').classList.remove('hidden');
    const { loadNoorGradesModule } = await import('./noor-grades.js?v=' + ASSET_VERSION);
    loadNoorGradesModule();
  } else if (key === 'grade-gaps') {
    document.getElementById('gg-module').classList.remove('hidden');
    const { loadGradeGapsModule } = await import('./grade-gaps.js?v=' + ASSET_VERSION);
    loadGradeGapsModule();
  } else if (key === 'ext-tools') {
    document.getElementById('xt-module').classList.remove('hidden');
    const { loadExtToolsModule } = await import('./ext-tools.js?v=' + ASSET_VERSION);
    loadExtToolsModule();
  } else if (key === 'drop') {
    document.getElementById('drop-module').classList.remove('hidden');
    const { loadDropModule } = await import('./drop.js?v=' + ASSET_VERSION);
    loadDropModule(sub);
  } else if (key === 'achievements') {
    document.getElementById('achv-module').classList.remove('hidden');
    const { loadAchievementsModule } = await import('./achievements.js?v=' + ASSET_VERSION);
    loadAchievementsModule();
  } else if (key === 'settings') {
    document.getElementById('settings-module').classList.remove('hidden');
    document.getElementById('settings-open-btn').classList.add('active');
    const { loadSettingsModule } = await import('./settings.js');
    loadSettingsModule(sub);
  } else if (key === 'school-contacts') {
    document.getElementById('school-contacts-module').classList.remove('hidden');
    const { loadSchoolContactsModule } = await import('./school-contacts.js');
    loadSchoolContactsModule();
  } else {
    document.getElementById('placeholder-module').classList.remove('hidden');
    document.getElementById('placeholder-text').textContent = `قسم "${title}" قيد التطوير حاليًا`;
  }
}
export async function backToTiles() {
  pushRoute('home');
  setActiveNavByKey('home');
  document.title = pageTitle('الرئيسية');
  window.scrollTo(0, 0);
  hideAllModules();
  document.getElementById('module-header').classList.add('hidden');
  document.getElementById('tiles-view').classList.remove('hidden');
  renderDashboard();
  const { renderMyDutyBanner } = await import('./duty-board.js?v=' + ASSET_VERSION);
  renderMyDutyBanner();
}
document.getElementById('back-to-tiles').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-2').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-ta').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-sp').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-att').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-cn').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-ci').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-acc').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-3').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-4').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-5').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-7').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-6').addEventListener('click', backToTiles);
document.getElementById('back-to-tiles-19').addEventListener('click', backToTiles);
