// نماذج الاختبارات النهائية: التعريفات ونصوص الطباعة (مشتركة بين المنصة وشاشة المراقب)
// كل نموذج يُطبع من «سياق» يعيده الخادم (exam_form_ctx): بيانات الطالب واللجنة والجلسة والملاحظين والمراقب.

export const FORM_KINDS = {
  absence:        { t: 'محضر غياب طالب', g: 'record', who: 'committee' },
  cheating:       { t: 'محضر غش', g: 'record', who: 'committee' },
  scribe:         { t: 'محضر كتابة عن طالب', g: 'record', who: 'committee' },
  late_pledge:    { t: 'تعهد بعدم التأخر عن الحضور لأداء الاختبارات', s: 'تعهد بعدم التأخر', g: 'pledge', who: 'committee' },
  tamper_pledge:  { t: 'تعهد بعدم العبث بورقة الإجابة', g: 'pledge', who: 'committee' },
  conduct_pledge: { t: 'تعهد بالالتزام بالنظام', g: 'pledge', who: 'committee' },
  cheat_pledge:   { t: 'تعهد خطي بعدم تكرار الغش', s: 'تعهد بعدم تكرار الغش', g: 'pledge', who: 'committee' },
  grade_change:   { t: 'نموذج تعديل درجة طالب', g: 'sheet', who: 'control' },
  random_check:   { t: 'كشف التصحيح العشوائي', g: 'sheet', who: 'control' },
};
export const COMMITTEE_KINDS = ['absence', 'cheating', 'scribe', 'late_pledge', 'tamper_pledge', 'conduct_pledge', 'cheat_pledge'];

export const CHEAT_METHODS = ['ورقة مكتوبة', 'الكتابة على الجسم أو الأدوات', 'جوال أو جهاز إلكتروني', 'النقل من زميل', 'تبادل الإجابة مع زميل', 'أخرى'];
export const CHEAT_ACTIONS = ['سحب المضبوطات وإرفاقها بالمحضر', 'إكمال الطالب اختباره', 'أخذ تعهد خطي على الطالب', 'إبلاغ ولي الأمر', 'إحالة الحالة للجنة الاختبارات', 'إبلاغ الموجه الطلابي'];
export const ABSENCE_ACTIONS = ['كتابة «غائب» على ورقة الإجابة وكشف المناداة', 'تعبئة إشعار الغياب', 'إبلاغ الكنترول', 'التواصل مع ولي الأمر', 'إبلاغ الموجه الطلابي'];
export const SCRIBE_REASONS = ['إصابة في اليد', 'حالة صحية', 'إعاقة مؤقتة', 'أخرى'];

const GL = { first_intermediate: 'الأول المتوسط', second_intermediate: 'الثاني المتوسط', third_intermediate: 'الثالث المتوسط' };
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayName = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('ar-SA', { weekday: 'long' }); } catch (e) { return ''; } };
const hij = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return d || ''; } };
const DOTS = '<i class="dl"></i>';

export function subjectOf(f) {
  const sj = (f.session && f.session.subjects) || {};
  const g = f.student && f.student.grade;
  return (g && sj[g]) || (f.data && f.data.subject) || [...new Set(Object.values(sj).filter(Boolean))].join('، ');
}
const comTxt = f => f.special ? 'الخاصة' : (f.committee != null ? String(f.committee) : '');

function infoGrid(rows) {
  return `<table class="inf">${rows.reduce((h, r, i) => h + (i % 2 === 0 ? '<tr>' : '') + `<th>${esc(r[0])}</th><td>${r[1] == null || r[1] === '' ? '' : esc(r[1])}</td>` + (i % 2 === 1 || i === rows.length - 1 ? (i % 2 === 0 ? '<th></th><td></td></tr>' : '</tr>') : ''), '')}</table>`;
}
function signRows(list) {
  return `<table class="sgt"><thead><tr><th>الصفة</th><th>الاسم</th><th>التوقيع</th></tr></thead><tbody>${list.map(([r, n]) => `<tr><td>${esc(r)}</td><td class="nm">${n ? esc(n) : ''}</td><td></td></tr>`).join('')}</tbody></table>`;
}
function committeeSigners(f, withStudent) {
  const pr = (f.proctors || []).length ? f.proctors : [''];
  const list = [];
  if (withStudent) list.push(['الطالب', f.student && f.student.name]);
  pr.forEach((p, i) => list.push([pr.length > 1 ? `الملاحظ ${i + 1}` : 'الملاحظ', p]));
  list.push(['مراقب اللجان', f.supervisor || '']);
  return signRows(list);
}
function checks(all, on) { return `<ul class="cks">${all.map(x => `<li><span class="ck">${(on || []).includes(x) ? '✓' : ''}</span>${esc(x)}</li>`).join('')}${(on || []).filter(x => !all.includes(x)).map(x => `<li><span class="ck">✓</span>${esc(x)}</li>`).join('')}</ul>`; }

function body(f) {
  const d = f.data || {}, st = f.student || {}, ss = f.session || {}, k = FORM_KINDS[f.kind] || { t: '' };
  const sj = subjectOf(f), date = ss.date ? `${dayName(ss.date)} ${hij(ss.date)}` : '';
  const stuRows = [['اسم الطالب', st.name], ['الصف', GL[st.grade] || ''], ['رقم الجلوس', st.seat], ['اللجنة', comTxt(f)], ['المادة', sj], ['اليوم والتاريخ', date]];
  let h = `<h1 class="ft">${esc(k.t)}</h1>`;
  switch (f.kind) {
    case 'absence':
      h += infoGrid(stuRows) + `<p class="tx">تغيّب الطالب المذكور أعلاه عن أداء اختبار مادة <b>${esc(sj)}</b> يوم ${esc(date)}${d.note ? `، ${esc(d.note)}` : ''}، وقد اتُّخذت الإجراءات التالية:</p>`
        + checks(ABSENCE_ACTIONS, d.actions) + committeeSigners(f, false); break;
    case 'cheating':
      h += infoGrid([...stuRows, ['وقت الضبط', d.time || ''], ['وسيلة الغش', d.method || '']])
        + `<p class="tx">لقد تم ضبط الطالب المذكور أعلاه وهو يغش في اختبار مادة <b>${esc(sj)}</b> باستخدام <b>${esc(d.method || '')}</b>، وذلك يوم ${esc(date)}، وعلى ذلك نوقّع.</p>`
        + (d.details ? `<p class="tx"><b>وصف الواقعة والمضبوطات:</b> ${esc(d.details)}</p>` : '')
        + `<p class="tx"><b>الإجراءات المتخذة:</b></p>` + checks(CHEAT_ACTIONS, d.actions) + committeeSigners(f, false); break;
    case 'scribe':
      h += infoGrid(stuRows) + `<p class="tx">نتيجةً لـ<b>${esc(d.reason || '')}</b>${d.details ? ` (${esc(d.details)})` : ''} مما يمنع الطالب المذكور أعلاه من الكتابة، قام الملاحظ <b>${esc(d.scribe || (f.proctors || [])[0] || '')}</b> بكتابة إجابات الطالب في اختبار مادة <b>${esc(sj)}</b> بناءً على إجاباته واختياراته، وبحضور مراقب اللجان.</p>` + committeeSigners(f, false); break;
    case 'late_pledge':
      h += infoGrid([...stuRows, ['وقت الحضور', d.arrived || ''], ['مدة التأخر', d.minutes ? d.minutes + ' دقيقة' : '']])
        + `<p class="tx">أتعهد أنا الطالب <b>${esc(st.name || '')}</b> بالصف <b>${esc(GL[st.grade] || '')}</b> بعدم تكرار التأخر عن الحضور لأداء الاختبار، وفي حالة تأخري مرة أخرى يحق لإدارة المدرسة اتخاذ ما تراه مناسبًا في حقي.</p>` + committeeSigners(f, true); break;
    case 'tamper_pledge':
      h += infoGrid(stuRows) + `<p class="tx">أتعهد أنا الطالب <b>${esc(st.name || '')}</b> بالصف <b>${esc(GL[st.grade] || '')}</b> برقم الجلوس <b>${esc(st.seat || '')}</b> بعدم العبث بورقة الإجابة، والالتزام بالنظام في حل الأسئلة، وفي حال تكرار ذلك فللمدرسة الحق في اتخاذ ما تراه مناسبًا.</p>`
        + (d.details ? `<p class="tx"><b>ما حدث:</b> ${esc(d.details)}</p>` : '') + committeeSigners(f, true); break;
    case 'conduct_pledge':
      h += infoGrid(stuRows) + `<p class="tx">أتعهد أنا الطالب <b>${esc(st.name || '')}</b> بالصف <b>${esc(GL[st.grade] || '')}</b> برقم الجلوس <b>${esc(st.seat || '')}</b> بالالتزام بالنظام والمحافظة على الهدوء أثناء الاختبار، وفي حال تكرار ذلك مني فلن يُسمح لي بدخول الاختبار، وعلى ذلك أوقّع.</p>`
        + (d.details ? `<p class="tx"><b>ما حدث:</b> ${esc(d.details)}</p>` : '') + committeeSigners(f, true); break;
    case 'cheat_pledge':
      h += infoGrid(stuRows) + `<p class="tx">أتعهد أنا الطالب <b>${esc(st.name || '')}</b> بالصف <b>${esc(GL[st.grade] || '')}</b> بعدم تكرار الغش، وفي حال تكرار ذلك مستقبلًا سيتم تطبيق أنظمة وإجراءات الاختبارات، وعلى ذلك أوقّع.</p>` + committeeSigners(f, true); break;
    case 'grade_change': {
      const rows = (d.rows || []).filter(r => r.name);
      const n = Math.max(rows.length, 8);
      h += `<p class="sub">${esc(f.period && f.period.name || '')}${d.term ? ' · ' + esc(d.term) : ''}</p>
        <table class="gt"><thead><tr><th rowspan="2">م</th><th rowspan="2">اسم الطالب</th><th rowspan="2">الصف</th><th rowspan="2">المادة</th><th colspan="2">الدرجة السابقة</th><th colspan="2">الدرجة الحالية</th><th rowspan="2">سبب التعديل</th></tr>
        <tr><th>أدوات التقييم</th><th>الاختبار</th><th>أدوات التقييم</th><th>الاختبار</th></tr></thead><tbody>
        ${Array.from({ length: n }, (_, i) => { const r = rows[i] || {}; return `<tr><td>${i + 1}</td><td class="nm">${esc(r.name || '')}</td><td>${esc(GL[r.grade] || r.grade || '')}</td><td>${esc(r.subject || d.subject || '')}</td><td>${esc(r.prev_tools ?? '')}</td><td>${esc(r.prev_exam ?? '')}</td><td>${esc(r.cur_tools ?? '')}</td><td>${esc(r.cur_exam ?? '')}</td><td class="nm">${esc(r.reason || '')}</td></tr>`; }).join('')}</tbody></table>`
        + signRows([['المعلم', d.teacher || '']]); break;
    }
    case 'random_check': {
      const rows = d.rows || [];
      h += infoGrid([['المادة', d.subject || ''], ['الصف', GL[d.grade] || d.grade || '']])
        + `<table class="gt"><thead><tr><th>م</th><th>اسم الطالب</th><th>الصف</th><th>رقم الجلوس</th><th>الدرجة</th><th>ملاحظات</th></tr></thead><tbody>
        ${Array.from({ length: Math.max(rows.length, 5) }, (_, i) => { const r = rows[i] || {}; return `<tr><td>${i + 1}</td><td class="nm">${esc(r.name || '')}</td><td>${esc(GL[r.grade] || '')}</td><td>${esc(r.seat || '')}</td><td>${esc(r.score ?? '')}</td><td class="nm">${esc(r.note || '')}</td></tr>`; }).join('')}</tbody></table>`
        + signRows([['المعلم المصحح', d.teacher || ''], ['المراجع', d.reviewer || '']]); break;
    }
  }
  const chair = (f.period && f.period.chair) || '';
  h += `<div class="mgr"><b>مدير المدرسة ورئيس لجان الاختبارات</b><span>${chair ? esc(chair) : DOTS}</span><span>التوقيع: ${DOTS}</span></div>`;
  return h;
}

export const FORM_PRINT_CSS = `
  @page{ size:A4; margin:12mm 14mm; } *{ box-sizing:border-box; }
  body{ margin:0; font-family:Calibri, Tahoma, Arial, sans-serif; color:#13233F; font-size:13.5px; line-height:1.8; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .bar{ position:sticky; top:0; background:#13233F; padding:8px 14px; text-align:left; z-index:3; } .bar button{ font:inherit; font-weight:700; border:0; border-radius:8px; padding:6px 16px; background:#1D9E75; color:#fff; cursor:pointer; }
  .pg{ max-width:182mm; min-height:262mm; margin:0 auto; padding:10px 0 20px; display:flex; flex-direction:column; } .pg + .pg{ break-before:page; page-break-before:always; }
  .hd{ display:flex; justify-content:space-between; align-items:center; border-bottom:2.5px solid #13233F; padding-bottom:7px; margin-bottom:12px; }
  .hd img{ height:60px; } .hd div{ text-align:right; font-size:11.5px; line-height:1.75; font-weight:700; }
  h1.ft{ font-size:19px; text-align:center; margin:4px auto 14px; background:#EEF3F8; border:1.5px solid #C9D5E8; border-radius:8px; padding:6px 26px; display:table; }
  p.sub{ text-align:center; margin:-8px 0 10px; color:#4A5872; }
  table{ width:100%; border-collapse:collapse; } th, td{ border:1px solid #9AA6BA; padding:6px 9px; }
  table.inf th{ background:#F2F5FA; width:16%; text-align:right; font-weight:700; } table.inf td{ width:34%; font-weight:700; }
  p.tx{ margin:12px 0 6px; text-align:justify; } p.tx b{ font-weight:800; }
  ul.cks{ list-style:none; margin:4px 0 8px; padding:0; display:grid; grid-template-columns:1fr 1fr; gap:4px 18px; }
  .ck{ display:inline-grid; place-items:center; width:16px; height:16px; border:1.5px solid #13233F; border-radius:3px; margin-inline-end:8px; font-size:12px; font-weight:800; vertical-align:-3px; }
  table.sgt{ margin-top:16px; } table.sgt th{ background:#13233F; color:#fff; } table.sgt td{ height:34px; text-align:center; } table.sgt td.nm{ text-align:right; }
  table.gt{ margin-top:6px; font-size:12px; } table.gt th{ background:#13233F; color:#fff; text-align:center; } table.gt td{ height:28px; text-align:center; } table.gt td.nm{ text-align:right; }
  .mgr{ margin-top:40px; align-self:flex-end; width:250px; display:flex; flex-direction:column; align-items:center; gap:6px; text-align:center; }
  i.dl{ display:inline-block; width:130px; border-bottom:1.5px dotted #6B7891; height:14px; vertical-align:middle; }
  @media print{ .bar{ display:none; } .pg{ max-width:none; padding:0; } }`;

export function formsDocument(list, opts = {}) {
  const pages = list.map(f => {
    const p = f.period || {}, sc = f.school || {};
    const logo = sc.authority === 'rc' ? `<img src="${esc((opts.origin || '') + '/logo-rc.png')}" alt="">` : '<span></span>';
    return `<div class="pg"><div class="hd">${logo}<div>${esc(sc.name || '')}<br>${esc(p.name || '')}<br>${p.year ? 'العام الدراسي ' + esc(p.year) : ''}${p.semester ? ' · ' + esc(p.semester) : ''}</div></div>${body(f)}</div>`;
  }).join('');
  const title = list.length === 1 ? (FORM_KINDS[list[0].kind] || {}).t : 'نماذج الاختبارات';
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${FORM_PRINT_CSS}</style></head><body><div class="bar"><button onclick="window.print()">طباعة</button></div>${pages}</body></html>`;
}
export function printForms(list, opts = {}) {
  const w = opts.win || window.open('', '_blank'); if (!w) { alert('اسمح بالنوافذ المنبثقة للطباعة'); return; }
  w.document.write(formsDocument(list, { origin: location.origin, ...opts })); w.document.close();
}
