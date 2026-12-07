import { sb, currentSchoolId, gradeLabels, studyWeekStart, printLogo, printOrgName, schoolBrand } from './core.js';

/* طباعة الخطة الأسبوعية من جهة الإدارة لأي أسبوع (منشورًا كان أو مسودة) بنفس شكل ملف ولي الأمر.
 * صفحة لكل صف، والاختبارات تُعرض بفصولها. */

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isBlank = v => v == null || !String(v).trim() || String(v).trim() === '-';
const WEEK_NAMES_AR = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر',
  'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر', 'التاسع عشر', 'العشرون'];
const weekName = n => 'الأسبوع ' + (WEEK_NAMES_AR[n - 1] || n);
function weekRangeLabel(k) {
  const a = studyWeekStart(k); if (!a) return '';
  const b = new Date(a); b.setDate(b.getDate() + 4);
  const mon = d => d.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { month: 'long' });
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${mon(b)}` : `${a.getDate()} ${mon(a)} – ${b.getDate()} ${mon(b)}`;
}
const ICONS = {
  math: '<path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h5M8 17h3"/>',
  sci: '<path d="M9 3v6l-5 9a2 2 0 002 3h12a2 2 0 002-3l-5-9V3"/><path d="M9 3h6"/>',
  ar: '<path d="M4 19V6a2 2 0 012-2h8l6 6v9a2 2 0 01-2 2H6a2 2 0 01-2-2z"/><path d="M8 12h8M8 16h5"/>',
  en: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 2.5 15.5 0 18M12 3c-2.5 2.5-2.5 15.5 0 18"/>',
  isl: '<path d="M12 3a9 9 0 109 9 7 7 0 01-9-9z"/>',
  pc: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
  soc: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
  art: '<path d="M12 3a9 9 0 000 18c1.5 0 2-1 2-2s-.5-1.5-.5-2 1-1 2-1a3 3 0 003-3 7 7 0 00-6.5-10z"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="8" r="1"/><circle cx="16" cy="10" r="1"/>',
  pe: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M6 6l12 12M18 6L6 18"/>',
  think: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 00-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0012 3z"/>',
  life: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
};
const ICON_RULES = [
  [/حاسب|رقمي|تقني/, 'pc'], [/رياضيات/, 'math'], [/علوم|كيمياء|فيزياء|أحياء/, 'sci'],
  [/لغتي|عربي|نحو|أدب|بلاغ/, 'ar'], [/إنجليز|انجليز/, 'en'],
  [/إسلامي|اسلامي|توحيد|فقه|حديث|تفسير|قرآن|قران|تجويد/, 'isl'],
  [/اجتماع|تاريخ|جغراف|وطني/, 'soc'], [/فني/, 'art'], [/بدني|صحي|التربية الرياضية/, 'pe'],
  [/تفكير|ناقد|فلسف|منطق/, 'think'], [/حياتي|أسري|اسري/, 'life'],
];
const defaultIcon = '<path d="M4 4h13l3 3v13H4z"/><path d="M8 10h8M8 14h6"/>';
const iconFor = name => { const r = ICON_RULES.find(([re]) => re.test(name || '')); return r ? ICONS[r[1]] : defaultIcon; };
const accentCycle = ['#2455A4', '#0E93A8', '#E07A34', '#6249A6'];
const accentLightCycle = ['#EAF1FC', '#E3F4F7', '#FDEFE3', '#EFEBFB'];
const secLabel = s => (s && s.length ? `الفصل ${s.join('، الفصل ')}` : 'كل الفصول');

const STYLES = `
  @page{ size: A4; margin: 12mm; }
  *{ box-sizing:border-box; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  body{ font-family:'IBM Plex Sans Arabic', Arial, sans-serif; margin:0; padding:0; color:#152238; background:#fff; }
  .page{ break-after:page; page-break-after:always; } .page:last-child{ break-after:auto; page-break-after:auto; }
  .print-header{ display:flex; align-items:center; gap:14px; background:#fff; border:1px solid #E7E8EC; border-inline-start:4px solid #2455A4; border-radius:14px; padding:12px 18px; margin-bottom:14px; }
  .print-header img{ height:42px; background:#fff; border-radius:8px; padding:4px 6px; flex-shrink:0; }
  .print-header .title{ flex:1; }
  .print-header h1{ font-size:16.5px; margin:0 0 3px; color:#152238; font-weight:800; }
  .print-header p{ font-size:12px; margin:0; color:#6B7684; font-weight:600; }
  .print-header .date{ font-size:10.5px; color:#6B7684; text-align:left; white-space:nowrap; }
  .plan-note, .plan-test-summary{ display:flex; align-items:flex-start; gap:10px; border-radius:12px; padding:10px 14px; margin-bottom:12px; font-size:12px; }
  .plan-note{ background:#FDEFE3; border:1px solid #E07A34; white-space:pre-line; } .plan-note b{ color:#8A4A1F; }
  .plan-test-summary{ background:#FBEAE9; border:1px solid #C0453D; } .plan-test-summary b{ color:#C0453D; }
  .ic-em{ font-size:16px; line-height:1; flex-shrink:0; }
  .cards-grid{ display:grid; grid-template-columns:1fr 1fr; gap:10px; }
  .p-card{ background:#fff; border-radius:14px; overflow:hidden; box-shadow:0 2px 6px rgba(16,23,40,0.08); border:1px solid #EEF0F4; break-inside:avoid; page-break-inside:avoid; }
  .p-card .p-top{ padding:9px 10px; display:flex; align-items:center; gap:8px; }
  .p-card .p-icon{ display:inline-flex; align-items:center; justify-content:center; width:24px; height:24px; border-radius:8px; background:#fff; flex-shrink:0; box-shadow:0 1px 4px rgba(16,23,40,0.12); }
  .p-card h3{ font-size:13.5px; font-weight:800; margin:0; flex:1; min-width:0; }
  .p-card.has-test .p-top::after{ content:'📝 اختبار'; flex-shrink:0; background:#C0453D; color:#fff; font-size:9px; font-weight:800; padding:2px 7px; border-radius:20px; }
  .p-card .p-body{ padding:8px 12px 10px; }
  .p-row{ display:flex; gap:6px; margin-bottom:5px; font-size:10.5px; line-height:1.5; } .p-row:last-child{ margin-bottom:0; }
  .p-row b{ color:#152238; font-weight:700; white-space:nowrap; } .p-row span{ color:#6B7684; }
  .empty{ border:1px dashed #C9D2DF; border-radius:12px; padding:22px; text-align:center; color:#6B7684; font-size:13px; }
  .print-footer{ margin-top:14px; font-size:10px; color:#8890A0; text-align:center; }
`;

async function loadGrade(week, grade) {
  const sc = q => (currentSchoolId ? q.eq('school_id', currentSchoolId) : q);
  const [{ data: note }, { data: plans, error }] = await Promise.all([
    sc(sb.from('weekly_admin_notes').select('note').eq('grade_level', grade).eq('week_number', week)).maybeSingle(),
    sc(sb.from('weekly_plans').select('lessons, performance_tasks, homework, no_homework, has_test, test_sections, test_note, subjects(name)').eq('grade_level', grade).eq('week_number', week)),
  ]);
  if (error) throw error;
  const seen = new Set();
  const list = (plans || []).filter(p => { const k = p.subjects ? p.subjects.name : ''; if (seen.has(k)) return false; seen.add(k); return true; });
  return { note: note && note.note ? String(note.note) : '', plans: list };
}

function pageHtml(week, grade, { note, plans }, school, logo, printDate) {
  const range = weekRangeLabel(week);
  const wl = weekName(week) + (range ? ' (' + range + ')' : '');
  const tests = plans.filter(p => p.has_test).map(p => `${p.subjects ? p.subjects.name : ''} (${secLabel(p.test_sections)})`);
  const cards = plans.map((p, idx) => {
    const name = p.subjects ? p.subjects.name : '-';
    const lessons = (p.lessons || []).filter(l => !isBlank(l)).join('، ');
    const rows = [];
    if (lessons) rows.push(`<div class="p-row"><span>📖</span><b>الدرس:</b><span>${esc(lessons)}</span></div>`);
    if (!isBlank(p.performance_tasks)) rows.push(`<div class="p-row"><span>✅</span><b>المهام:</b><span>${esc(p.performance_tasks)}</span></div>`);
    if (p.no_homework) rows.push(`<div class="p-row"><span>📝</span><b>الواجب:</b><span>لا يوجد واجب</span></div>`);
    else if (!isBlank(p.homework)) rows.push(`<div class="p-row"><span>📝</span><b>الواجب:</b><span>${esc(p.homework)}</span></div>`);
    if (p.has_test) rows.push(`<div class="p-row"><span>⚠️</span><b>الاختبار:</b><span>${esc(secLabel(p.test_sections))}</span></div>`);
    if (p.has_test && !isBlank(p.test_note)) rows.push(`<div class="p-row"><span>📌</span><b>ملاحظة:</b><span>${esc(p.test_note)}</span></div>`);
    if (!rows.length) rows.push('<div class="p-row"><span>لا توجد تفاصيل مدخلة</span></div>');
    return `<div class="p-card${p.has_test ? ' has-test' : ''}"><div class="p-top" style="background:${accentLightCycle[idx % 4]};"><span class="p-icon" style="color:${accentCycle[idx % 4]};"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${iconFor(name)}</svg></span><h3>${esc(name)}</h3></div><div class="p-body">${rows.join('')}</div></div>`;
  }).join('');
  return `<section class="page">
    <div class="print-header">${logo ? `<img src="${esc(logo)}">` : ''}
      <div class="title"><h1>الخطة الأسبوعية</h1><p>${esc(school)} — ${esc(gradeLabels[grade] || grade)} — ${esc(wl)}</p></div>
      <div class="date">تاريخ الطباعة<br>${printDate}</div></div>
    ${note.trim() ? `<div class="plan-note"><span class="ic-em">🔔</span><div><b>تعليمات الإدارة:</b> ${esc(note)}</div></div>` : ''}
    ${tests.length ? `<div class="plan-test-summary"><span class="ic-em">⚠️</span><div><b>تذكير مهم:</b> يوجد اختبار في ${esc(tests.join('، '))}</div></div>` : ''}
    ${plans.length ? `<div class="cards-grid">${cards}</div>` : '<div class="empty">لا توجد خطة مُدخلة لهذا الصف في هذا الأسبوع</div>'}
    <p class="print-footer">${esc(school)} — نظام إدارة المدرسة</p></section>`;
}

export async function printWeeklyPlan(week, grades) {
  const win = window.open('', '_blank');
  if (win) win.document.write('<html dir="rtl"><body style="font-family:sans-serif;padding:30px;color:#555">جارٍ تجهيز الخطة للطباعة...</body></html>');
  try {
    const data = await Promise.all(grades.map(g => loadGrade(week, g)));
    const school = schoolBrand.name || printOrgName() || schoolBrand.short || '';
    const logo = printLogo();
    const printDate = new Date().toLocaleDateString('ar-SA-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' });
    const body = grades.map((g, i) => pageHtml(week, g, data[i], school, logo, printDate)).join('');
    const html = `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>الخطة الأسبوعية - ${esc(weekName(week))}</title>
      <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700;800&display=swap" rel="stylesheet"><style>${STYLES}</style></head><body>${body}
      <script>window.onload=()=>{const go=()=>setTimeout(()=>{window.focus();window.print();},300);(document.fonts&&document.fonts.ready?document.fonts.ready.then(go):go());};<\/script></body></html>`;
    if (win) { win.document.open(); win.document.write(html); win.document.close(); return; }
    const fr = document.createElement('iframe');
    fr.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px;';
    document.body.appendChild(fr);
    fr.contentDocument.open(); fr.contentDocument.write(html); fr.contentDocument.close();
    setTimeout(() => fr.remove(), 60000);
  } catch (e) {
    if (win) win.close();
    alert('تعذّر تجهيز الخطة للطباعة: ' + (e.message || e));
  }
}
