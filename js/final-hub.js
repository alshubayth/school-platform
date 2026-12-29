// قسم «الاختبارات النهائية»: لوحة الإدارة الرئيسية (حالة اليوم، روابط الشاشات، إدارة الفترة، النماذج، تحركات اليوم)
import { sb, currentSchoolId, openTile, backToTiles } from './core.js';

const $ = id => document.getElementById(id);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AR = n => String(n == null ? '' : n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const GS = { first_intermediate: 'أول', second_intermediate: 'ثاني', third_intermediate: 'ثالث' };
const KIND = { wc: 'خروج إلى دورة المياه', paper: 'طلب أوراق', health: 'حالة صحية', supervisor: 'استدعاء المراقب' };
const DEC = { approved: 'وافق المراقب على', rejected: 'رفض المراقب', done: 'نُفّذ', returned: 'عاد الطالب في' };
const short = n => { const p = String(n || '').split(' ').filter(Boolean); return p.length > 2 ? p[0] + ' ' + p[p.length - 1] : String(n || ''); };
const fmtT = d => { try { return AR(new Date(d).toLocaleTimeString('ar-SA-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' })); } catch (e) { return ''; } };
const hijri = iso => { try { return new Date(iso + 'T12:00:00').toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-arab', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return ''; } };

let H = null, timer = null, busy = false;

export async function loadFinalHubModule() {
  injectCss();
  const bk = $('back-to-tiles-fh'); if (bk) bk.onclick = backToTiles;
  $('fh-root').innerHTML = '<div class="fh-loading">جارٍ التحميل...</div>';
  await refresh(true);
  clearInterval(timer);
  timer = setInterval(() => {
    const mod = $('final-hub-module');
    if (!mod || mod.classList.contains('hidden')) { clearInterval(timer); return; }
    if (!document.hidden) refresh();
  }, 10000);
}

async function refresh(firstTime = false) {
  if (busy) return; busy = true;
  try {
    const { data, error } = await sb.rpc('exam_hub_state', { p_date: null, p_school: currentSchoolId || null });
    if (error) throw error;
    H = data; draw();
  } catch (e) {
    if (firstTime) $('fh-root').innerHTML = `<div class="fh-empty">تعذر التحميل: ${esc(e.message)}</div>`;
  } finally { busy = false; }
}

function subjText(sj) {
  const v = Object.entries(sj || {}).filter(([, x]) => x); const u = [...new Set(v.map(([, x]) => x))];
  return u.length === 1 ? u[0] : v.map(([g, x]) => `${GS[g]}: ${x}`).join(' · ');
}
function cState(c) { return c.received_at ? 'recv' : c.ended_at ? 'ended' : c.checkin_at ? 'live' : 'none'; }

function feedLine(e) {
  const c = e.special ? 'اللجنة الخاصة' : 'لجنة ' + AR(e.committee);
  switch (e.type) {
    case 'request': return [`${c}: ${KIND[e.kind] || 'طلب'}${e.student ? ' · ' + esc(e.student) : ''}`, e.status === 'pending' ? 'red' : 'orange'];
    case 'decision': return [`${DEC[e.status] || 'رُدّ على'} ${KIND[e.kind] || 'طلب'} · ${c}${e.by ? ' (' + esc(short(e.by)) + ')' : ''}`, e.status === 'rejected' ? 'gray' : 'blue'];
    case 'checkin': return [`${c} اعتمدت التحضير`, 'blue'];
    case 'ended': return [`${c} أنهت الاختبار · بانتظار استلام المراقب`, 'orange'];
    case 'received': return [`استُلمت أوراق ${c}${e.count ? ' (' + AR(e.count) + ' ورقة)' : ''}`, 'green'];
    case 'report': return [`${esc(short(e.by))} أرسل التقرير اليومي`, 'green'];
    default: return ['', 'gray'];
  }
}

function draw() {
  const root = $('fh-root'); if (!root || !H) return;
  const P = H.period, T = H.today, N = H.next;
  if (!P) {
    root.innerHTML = `<div class="fh-empty"><b>لا توجد فترة اختبارات نهائية</b><span>ابدأ بإنشاء الفترة وإعداد اللجان من «إعداد الفترة».</span><button type="button" class="fh-btn pri" data-go="exam-setup">إعداد الفترة</button></div>`;
    bind(root); return;
  }
  const origin = location.origin;
  const cs = T ? T.committees || [] : [];
  const total = cs.reduce((a, c) => a + (c.total || 0), 0), absent = cs.reduce((a, c) => a + (c.absent || 0), 0);
  const recv = cs.filter(c => c.received_at).length, reqs = T ? T.requests || [] : [];
  const cnt = { none: 0, live: 0, ended: 0, recv: 0 }; cs.forEach(c => cnt[cState(c)]++);

  let hero;
  if (T) {
    const ss = T.session;
    hero = `<header class="fh-hero"><div class="fh-hero-t"><span>${esc(P.name)}</span><h2>اليوم: ${esc(subjText(ss.subjects))} · ${esc(hijri(ss.date))}</h2>
        <span>${AR(ss.start_time || '')} · ${AR(cs.length)} لجنة · ${AR(total)} طالبًا · ${AR(P.proctors)} ملاحظًا · ${AR(P.supervisors)} مراقبين</span></div>
      <div class="fh-kpis">
        <div style="border-color:#2FC1B2">الحضور<b>${AR(total - absent)} <small>من ${AR(total)}</small></b></div>
        <div style="border-color:#FF8A80">الغياب<b>${AR(absent)}</b></div>
        <div style="border-color:#4FD18B">أوراق مستلمة<b>${AR(recv)} <small>من ${AR(cs.length)}</small></b></div>
        <div style="border-color:#E07A34">طلبات مفتوحة<b>${AR(reqs.length)}</b></div>
      </div>
      <a class="fh-live" href="${origin}/control" target="_blank" rel="noopener">${ICON.screen}لوحة المتابعة المباشرة</a></header>`;
  } else {
    const days = N ? Math.round((new Date(N.date + 'T00:00:00') - new Date(H.day + 'T00:00:00')) / 86400000) : null;
    hero = `<header class="fh-hero"><div class="fh-hero-t"><span>${esc(P.name)}</span>
        <h2>${N ? `الاختبار القادم: ${esc(subjText(N.subjects))} · ${esc(hijri(N.date))}` : 'لا توجد اختبارات قادمة في هذه الفترة'}</h2>
        <span>${N ? (days === 1 ? 'غدًا' : 'بعد ' + AR(days) + ' أيام') + ' · ' + AR(N.start_time || '') + ' · ' : ''}${AR(P.days)} أيام اختبار</span></div>
      <div class="fh-kpis">
        <div style="border-color:#2FC1B2">اللجان<b>${AR(P.committees)}</b></div>
        <div style="border-color:#9CC3F2">الطلاب<b>${AR(P.students)}</b></div>
        <div style="border-color:#C9B8F5">الملاحظون<b>${AR(P.proctors)}</b></div>
        <div style="border-color:#E07A34">المراقبون<b>${AR(P.supervisors)}</b></div>
      </div>
      <a class="fh-live" href="${origin}/control" target="_blank" rel="noopener">${ICON.screen}لوحة المتابعة المباشرة</a></header>`;
  }

  const links = [
    ['شاشة اللجنة', 'على شاشة الفصل · يدخل الملاحظ برقمه الوظيفي', origin + '/lajna', '#2455A4'],
    ['شاشة المراقب', 'اللجان والطلبات واستلام الأوراق · يدخل المراقب برقمه', origin + '/lajna', '#6249A6'],
    ['لوحة الكنترول', 'للعرض على شاشة الكنترول · للإدارة ولجنة الكنترول', origin + '/control', '#0F7C6E'],
  ];

  const manage = [
    ['جدول الاختبارات', 'المواد والأيام والفترات وأوقات البدء', AR(P.days) + ' أيام', '#2455A4', 'exam-setup', P.id + ':3'],
    ['اللجان والتسكين', 'توزيع الطلاب وأرقام الجلوس والكشوف والملصقات', AR(P.committees) + ' لجنة', '#0F7C6E', 'exams', P.id],
    ['الملاحظون', 'توزيع الملاحظين على اللجان وتغييرهم ليوم محدد', AR(P.proctors) + ' ملاحظًا', '#6249A6', 'exam-setup', P.id + ':4'],
    ['المناوبات', 'مناوبة الساحات والممرات ومواقعها لكل يوم', 'مع الملاحظين', '#E07A34', 'exam-setup', P.id + ':4'],
    ['المراقبون ولجان العمل', 'المراقبون ونطاق لجانهم ولجنة الكنترول', AR(P.supervisors) + ' مراقبين', '#B85E22', 'exam-setup', P.id + ':2'],
    ['متابعة سير الاختبارات', 'سير ورقة الإجابة والغياب والتصحيح والرصد', T ? AR(recv) + '/' + AR(cs.length) + ' اليوم' : '', '#2E9155', 'tracking', null],
  ];

  const forms = [
    ['تعهد تصوير الأسئلة وسريتها', 'exam-forms', P.id, false],
    ['نشرة الاختبارات', 'exam-setup', P.id + ':6', false],
    ['كشوف اللجان والملصقات', 'exams', P.id, false],
    ['التقرير اليومي للمراقبين', 'report', null, !T],
    ['محضر غش', 'exam-forms', P.id, true],
    ['محضر غياب طالب', 'exam-forms', P.id, true],
    ['محضر تأخر طالب', 'exam-forms', P.id, true],
    ['محضر تغيير ورقة إجابة', 'exam-forms', P.id, true],
  ];

  const feed = H.feed || [];
  const todayBox = T ? `<section class="fh-card"><div class="fh-h"><h3>حالة اللجان الآن</h3><span>${AR(cs.length)} لجنة</span></div>
      <div class="fh-states">
        <div class="s-none"><b>${AR(cnt.none)}</b>لم يبدأ التحضير</div><div class="s-live"><b>${AR(cnt.live)}</b>جارية</div>
        <div class="s-ended"><b>${AR(cnt.ended)}</b>بانتظار المراقب</div><div class="s-recv"><b>${AR(cnt.recv)}</b>مستلمة</div></div>
      ${reqs.length ? `<div class="fh-reqs">${reqs.slice(0, 4).map(r => `<div class="fh-req"><b>${r.special ? 'الخاصة' : 'لجنة ' + AR(r.committee)} · ${esc(KIND[r.kind] || 'طلب')}</b><span>${r.student ? esc(r.student) + ' · ' : ''}${fmtT(r.created_at)}</span></div>`).join('')}</div>` : ''}
    </section>` : '';

  root.innerHTML = `${hero}
    <section class="fh-card"><div class="fh-h"><h3>روابط المتابعة</h3><span>روابط مفتوحة للشاشات · يدخل كل مستخدم برقمه الوظيفي</span></div>
      <div class="fh-links">${links.map(([t, d, u, c]) => `<div class="fh-link"><i style="background:${c}">${ICON.screen}</i><div class="fh-link-b"><b>${t}</b><span>${d}</span><code>${esc(u.replace(/^https?:\/\//, ''))}</code></div>
        <div class="fh-link-a"><a class="fh-btn pri sm" href="${esc(u)}" target="_blank" rel="noopener">فتح</a><button type="button" class="fh-btn sm" data-copy="${esc(u)}">نسخ</button></div></div>`).join('')}</div></section>
    <div class="fh-cols"><div class="fh-main">
      ${todayBox}
      <section class="fh-card"><div class="fh-h"><h3>إدارة الفترة</h3><span>أي تعديل يظهر مباشرة في شاشات اللجان والمراقبين</span></div>
        <div class="fh-manage">${manage.map(([t, d, m, c, k, s]) => `<button type="button" class="fh-m" data-go="${k}" data-sub="${s || ''}"><span class="fh-m-top"><i style="background:${c}"></i><small>${m}</small></span><b>${t}</b><span>${d}</span></button>`).join('')}</div></section>
      <section class="fh-card"><div class="fh-h"><h3>النماذج والمحاضر</h3><span>بالترويسة الرسمية وجاهزة للطباعة</span></div>
        <div class="fh-forms">${forms.map(([t, k, s, soon]) => `<button type="button" class="fh-f${soon ? ' soon' : ''}" ${soon ? 'disabled' : `data-go="${k}" data-sub="${s || ''}"`}>${ICON.doc}<span>${t}</span>${soon ? '<em>قريبًا</em>' : ''}</button>`).join('')}</div></section>
    </div>
    <aside class="fh-card fh-feed"><div class="fh-h"><h3>تحركات اليوم</h3><span>${T ? 'تتحدث تلقائيًا' : ''}</span></div>
      ${feed.length ? feed.map(e => { const [t, c] = feedLine(e); return `<div class="fh-ev"><i class="${c}"></i><div><span>${t}</span><small>${fmtT(e.at)}</small></div></div>`; }).join('')
        : `<div class="fh-empty sm">${T ? 'لم تُسجَّل تحركات بعد اليوم' : 'تظهر هنا تحركات اللجان والمراقبين في أيام الاختبار'}</div>`}
    </aside></div>`;
  bind(root);
}

function bind(root) {
  root.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'نُسخ ✓'; setTimeout(() => { b.textContent = 'نسخ'; }, 1600); }
    catch (e) { prompt('انسخ الرابط:', b.dataset.copy); }
  });
  root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => {
    const k = b.dataset.go, s = b.dataset.sub || null;
    if (k === 'report') { printDailyReport(); return; }
    openTile(k, null, s);
  });
}

/* التقرير اليومي الشامل: كل اللجان وتقارير المراقبين */
function printDailyReport() {
  const T = H && H.today; if (!T) return;
  const ss = T.session, cs = T.committees || [], sup = T.supervisors || [];
  const w = window.open('', '_blank'); if (!w) { alert('اسمح بالنوافذ المنبثقة للطباعة'); return; }
  const rows = cs.map(c => `<tr><td>${c.special ? 'الخاصة' : c.committee}</td><td>${esc((c.proctors || []).join('، '))}</td><td>${esc(short(c.supervisor || ''))}</td><td>${c.total}</td><td>${c.total - c.absent}</td><td>${c.absent}</td><td>${c.late}</td><td>${c.received_count ?? '—'}</td><td>${c.received_at ? fmtT(c.received_at) : '—'}</td></tr>`).join('');
  const stu = (T.students || []).map(s => `<tr><td>${esc(s.name)}</td><td>${GS[s.grade] || ''}</td><td>${s.special ? 'الخاصة' : s.committee}</td><td>${s.seat || ''}</td><td>${s.status === 'absent' ? 'غائب' : 'متأخر'}</td></tr>`).join('');
  const notes = sup.map(s => `<h2>${esc(s.name)}${s.scope ? ' · اللجان ' + esc(s.scope) : ''}</h2><div class="nt">${s.sent_at ? esc(s.notes || 'لا توجد ملاحظات.') : 'لم يُرسل التقرير.'}</div>`).join('');
  w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>التقرير اليومي للجان</title><style>
    @page{size:A4;margin:12mm} body{font-family:Tahoma,Arial,sans-serif;color:#000;font-size:11pt}
    .hd{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0F2447;padding-bottom:8px;margin-bottom:10px} .hd img{height:58px} .hd div{text-align:right;line-height:1.6}
    h1{font-size:16pt;text-align:center;margin:6px 0 4px} p.s{text-align:center;margin:0 0 10px;color:#333}
    table{width:100%;border-collapse:collapse;margin:8px 0 14px} th,td{border:1px solid #777;padding:4px 5px;text-align:center;font-size:10pt} th{background:#EEF2F8}
    h2{font-size:12pt;margin:10px 0 4px} .nt{border:1px solid #777;min-height:36px;padding:6px;white-space:pre-wrap}
    .sg{display:flex;justify-content:space-between;margin-top:26px} .sg div{text-align:center;width:45%}
  </style></head><body>
  <div class="hd">${ss.authority === 'rc' ? `<img src="${location.origin}/logo-rc.png" alt="">` : '<span></span>'}<div>${esc(ss.school)}<br>${esc(ss.period || '')}<br>العام ${esc(ss.year || '')}هـ · ${esc(ss.semester || '')}</div></div>
  <h1>التقرير اليومي للجان الاختبار</h1><p class="s">${esc(hijri(ss.date))} · ${esc(subjText(ss.subjects))}</p>
  <table><thead><tr><th>اللجنة</th><th>الملاحظ</th><th>المراقب</th><th>الطلاب</th><th>حاضر</th><th>غائب</th><th>متأخر</th><th>الأوراق المستلمة</th><th>وقت الاستلام</th></tr></thead><tbody>${rows}</tbody></table>
  <h2>الطلاب الغائبون والمتأخرون</h2><table><thead><tr><th>الطالب</th><th>الصف</th><th>اللجنة</th><th>رقم الجلوس</th><th>الحالة</th></tr></thead><tbody>${stu || '<tr><td colspan="5">لا يوجد</td></tr>'}</tbody></table>
  ${notes}
  <div class="sg"><div>رئيس الكنترول<br><br>التوقيع: ..................</div><div>مدير المدرسة ورئيس لجان الاختبارات<br>${esc(ss.chair || '')}<br><br>التوقيع: ..................</div></div>
  <script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
  w.document.close();
}

const ICON = {
  screen: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
  doc: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2455A4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
};

function injectCss() {
  if ($('fh-css')) return;
  const s = document.createElement('style'); s.id = 'fh-css';
  s.textContent = `
  #fh-root{display:flex;flex-direction:column;gap:16px}
  .fh-loading,.fh-empty{padding:40px 16px;text-align:center;color:var(--slate);display:flex;flex-direction:column;gap:8px;align-items:center}
  .fh-empty b{color:var(--ink);font-size:17px} .fh-empty.sm{padding:18px 8px;font-size:14px}
  .fh-hero{background:radial-gradient(120% 90% at 85% 10%,#1E4A8E 0%,#13336A 45%,#0C2147 100%);color:#fff;border-radius:20px;padding:20px 24px;display:flex;align-items:center;gap:24px;flex-wrap:wrap}
  .fh-hero-t{flex:1 1 320px;display:flex;flex-direction:column;gap:5px;min-width:0}
  .fh-hero-t span{font-size:14px;color:#BFD3F0} .fh-hero-t h2{margin:0;font-size:26px;font-weight:800;color:#fff;font-family:'Tajawal',sans-serif}
  .fh-kpis{display:flex;gap:20px;flex-wrap:wrap}
  .fh-kpis>div{padding-inline-start:12px;border-inline-start:3px solid;font-size:13px;color:#BFD3F0;display:flex;flex-direction:column}
  .fh-kpis b{font-family:'Tajawal',sans-serif;font-size:28px;color:#fff;line-height:1.1} .fh-kpis small{font-size:14px;color:#BFD3F0}
  .fh-live{height:48px;padding:0 20px;border-radius:14px;background:#fff;color:#0F2447;font-size:15px;font-weight:800;display:inline-flex;align-items:center;gap:8px;text-decoration:none;white-space:nowrap}
  .fh-card{background:#fff;border:1px solid var(--border);border-radius:18px;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
  .fh-h{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap} .fh-h h3{margin:0;font-size:19px;font-weight:800;color:#0F2447} .fh-h span{font-size:13px;color:var(--slate)}
  .fh-links{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px}
  .fh-link{border:1px solid var(--border);border-radius:16px;padding:14px;display:flex;gap:12px;align-items:center;background:#FAFBFD}
  .fh-link>i{width:48px;height:48px;flex:none;border-radius:14px;display:flex;align-items:center;justify-content:center;color:#fff}
  .fh-link-b{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:2px} .fh-link-b b{font-size:16px} .fh-link-b span{font-size:13px;color:var(--slate)}
  .fh-link-b code{font-family:inherit;font-size:13px;color:#2455A4;font-weight:600;direction:ltr;text-align:right}
  .fh-link-a{display:flex;flex-direction:column;gap:6px}
  .fh-btn{height:38px;padding:0 16px;border-radius:10px;border:1px solid #D6DBE4;background:#fff;color:var(--ink);font:600 14px inherit;font-family:inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none}
  .fh-btn.pri{background:#2455A4;border-color:#2455A4;color:#fff} .fh-btn.sm{height:32px;padding:0 12px;font-size:13px}
  .fh-cols{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:16px;align-items:start}
  .fh-main{display:flex;flex-direction:column;gap:16px;min-width:0}
  .fh-states{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
  .fh-states>div{border-radius:12px;padding:10px;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:13px;font-weight:600}
  .fh-states b{font-family:'Tajawal',sans-serif;font-size:26px;line-height:1.1}
  .fh-states .s-none{background:#EEF0F3;color:#3D4A5C} .fh-states .s-live{background:#2455A4;color:#fff} .fh-states .s-ended{background:#E07A34;color:#fff} .fh-states .s-recv{background:#2E9155;color:#fff}
  .fh-reqs{display:flex;flex-direction:column;gap:6px}
  .fh-req{display:flex;justify-content:space-between;gap:8px;padding:8px 12px;border-radius:10px;background:#FFF8F7;border:1px solid #F3D3D0;font-size:14px} .fh-req span{color:var(--slate);font-size:13px}
  .fh-manage{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
  .fh-m{border:1px solid var(--border);border-radius:14px;padding:14px;background:#fff;display:flex;flex-direction:column;gap:5px;text-align:right;font-family:inherit;cursor:pointer;color:var(--ink)}
  .fh-m:hover{border-color:#2455A4;background:#F5F8FE}
  .fh-m-top{display:flex;align-items:center;justify-content:space-between} .fh-m-top i{width:10px;height:10px;border-radius:50%} .fh-m-top small{font-size:12.5px;color:var(--slate)}
  .fh-m b{font-size:16px} .fh-m>span:last-child{font-size:13px;color:var(--slate);line-height:1.6}
  .fh-forms{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px}
  .fh-f{min-height:58px;border-radius:12px;border:1px solid var(--border);background:#FAFBFD;display:flex;align-items:center;gap:10px;padding:8px 12px;text-align:right;font:700 14px inherit;font-family:inherit;color:var(--ink);cursor:pointer}
  .fh-f:hover:not(:disabled){border-color:#2455A4;background:#F5F8FE}
  .fh-f.soon{opacity:.6;cursor:default} .fh-f em{margin-inline-start:auto;font-style:normal;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:#EEF0F3;color:var(--slate)}
  .fh-feed{gap:10px;max-height:780px;overflow:auto}
  .fh-ev{display:flex;gap:10px;align-items:flex-start} .fh-ev>i{width:10px;height:10px;border-radius:50%;flex:none;margin-top:7px}
  .fh-ev>div{display:flex;flex-direction:column;gap:1px} .fh-ev span{font-size:14px;line-height:1.6} .fh-ev small{font-size:12px;color:var(--slate)}
  .fh-ev i.red{background:#C0453D} .fh-ev i.orange{background:#E07A34} .fh-ev i.green{background:#2E9155} .fh-ev i.blue{background:#2455A4} .fh-ev i.gray{background:#AAB3C0}
  @media (max-width:1000px){ .fh-cols{grid-template-columns:1fr} .fh-states{grid-template-columns:repeat(2,minmax(0,1fr))} }
  `;
  document.head.appendChild(s);
}
