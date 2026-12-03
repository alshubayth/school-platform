import { sb, currentSchoolId, isAdminOrDeputy, readScopedBySchool, writeWithSchool, currentUserId } from './core.js';

/* =========================================================================
 * الإخلاء الطارئ: تبدأ الإدارة جلسة إخلاء فيتولّد رابطان بلا تسجيل دخول:
 *  - رابط المعلمين (evac.html?t=...): يدخل المعلم رقمه الوظيفي، ويختار فصله، ويحدد غير الموجودين.
 *    قائمة الفصل تستبعد تلقائيًّا من سُجّل غائبًا في آخر حصة حُضّرت اليوم.
 *  - رابط الإدارة (evac.html?a=...): لوحة حية بالمفقودين والفصول التي لم تُحضَّر.
 * الروابط تعمل ما دامت الجلسة قائمة (حد أقصى 12 ساعة للمعلمين، و24 ساعة للوحة).
 * ========================================================================= */

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const base = () => location.origin;
const tLink = s => `${base()}/evac.html?t=${s.teacher_token}`;
const aLink = s => `${base()}/evac.html?a=${s.admin_token}`;
const when = iso => new Date(iso).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

export async function activeEvac() {
  const since = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  const { data } = await readScopedBySchool(sc => { let q = sb.from('evac_sessions').select('*').is('ended_at', null).gte('started_at', since).order('started_at', { ascending: false }).limit(1); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; });
  return (data || [])[0] || null;
}

export async function evacLinks() {
  const { data } = await readScopedBySchool(sc => { let q = sb.from('evac_links').select('*'); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q.limit(1); });
  return (data || [])[0] || null;
}

export async function openEvac() {
  let ov = $('ev-ov');
  if (!ov) { ov = document.createElement('div'); ov.id = 'ev-ov'; ov.className = 'av-perm-ov'; document.body.appendChild(ov); ov.addEventListener('click', e => { if (e.target === ov) ov.classList.add('hidden'); }); }
  ov.classList.remove('hidden');
  ov.innerHTML = '<div class="av-perm ev"><div class="tx-loading"><span></span><span></span><span></span></div></div>';
  await draw(ov);
}

async function draw(ov) {
  const [cur, L] = await Promise.all([activeEvac(), evacLinks()]);
  const { data: hist } = await readScopedBySchool(sc => { let q = sb.from('evac_sessions').select('id, kind, started_at, ended_at, admin_token').order('started_at', { ascending: false }).limit(6); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q; });
  const mgr = isAdminOrDeputy();
  const past = (hist || []).filter(h => !cur || h.id !== cur.id);
  const tl = L ? tLink(L) : '', al = L ? aLink(L) : '';
  ov.innerHTML = `<div class="av-perm ev" role="dialog" aria-label="الإخلاء الطارئ">
    <div class="av-perm-h"><b>الإخلاء الطارئ</b><button type="button" class="av-perm-x" data-x aria-label="إغلاق">✕</button></div>
    ${cur ? `<div class="ev-live"><span class="ev-dot"></span><div><b>${cur.kind === 'real' ? 'إخلاء فعلي جارٍ' : 'فرضية إخلاء جارية'}</b><span>بدأ ${esc(when(cur.started_at))}${cur.note ? ' · ' + esc(cur.note) : ''}</span></div></div>`
      : '<p class="ev-p">الروابط أدناه <b>دائمة</b>؛ ثبّتها في قروب الواتساب. عند حدوث إخلاء يبدؤه أي معلم من رابط المعلمين أو الإدارة من لوحتها دون الدخول إلى المنصة، وينتهي تلقائيًّا بعد 3 ساعات إن لم يُنهَ.</p>'}
    ${L ? `
      <div class="ev-link"><div><b>رابط المعلمين (دائم)</b><span>يدخل المعلم رقمه الوظيفي، ويبدأ الإخلاء إن لم يكن بدأ، ثم يختار الفصل الذي معه ويحدد الطلاب غير الموجودين. الغائبون اليوم مستبعدون تلقائيًّا.</span></div>
        <div class="ev-acts"><button type="button" class="tx-btn sm" data-wa>إرسال لقروب المعلمين</button><button type="button" class="tx-btn ghost sm" data-copy="${esc(tl)}">نسخ الرابط</button><a class="tx-btn ghost sm" href="${esc(tl)}" target="_blank" rel="noopener">فتح</a></div></div>
      <div class="ev-link adm"><div><b>رابط لوحة الإدارة (دائم)</b><span>يعرض الطلاب المفقودين والفصول التي لم تُحضَّر لحظيًّا، ومنه يُبدأ الإخلاء ويُنهى. شاركه مع الإدارة فقط.</span></div>
        <div class="ev-acts"><a class="tx-btn sm danger" href="${esc(al)}" target="_blank" rel="noopener">فتح لوحة المفقودين</a><button type="button" class="tx-btn ghost sm" data-copy="${esc(al)}">نسخ الرابط</button></div></div>` : '<p class="ev-p">تعذّر تحميل الروابط.</p>'}
    ${mgr ? (cur ? '<button type="button" class="tx-btn ghost ev-end" data-end>إنهاء الإخلاء</button>'
      : `<div class="ev-start"><button type="button" class="ev-btn real" data-start="real"><b>بدء إخلاء فعلي</b><span>حالة طارئة حقيقية</span></button><button type="button" class="ev-btn" data-start="drill"><b>بدء فرضية إخلاء</b><span>تدريب مجدول</span></button></div>`) : ''}
    ${past.length && L ? `<div class="ev-hist"><b>عمليات سابقة</b>${past.map(h => `<a href="${esc(base() + '/evac.html?a=' + h.admin_token)}" target="_blank" rel="noopener"><span>${h.kind === 'real' ? 'إخلاء فعلي' : 'فرضية'} · ${esc(when(h.started_at))}</span><i>عرض النتيجة</i></a>`).join('')}</div>` : ''}
    ${mgr && L ? '<button type="button" class="text-action-btn danger ev-reset" data-reset>تغيير الروابط (عند تسرّبها)</button>' : ''}
  </div>`;
  ov.querySelector('[data-x]').onclick = () => ov.classList.add('hidden');
  ov.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'تم النسخ ✓'; } catch { prompt('انسخ الرابط:', b.dataset.copy); } });
  const wa = ov.querySelector('[data-wa]');
  if (wa) wa.onclick = () => window.open(`https://wa.me/?text=${encodeURIComponent(`🚨 رابط تحضير الطلاب عند الإخلاء\nعند حدوث إخلاء أو فرضية: افتح الرابط، وأدخل رقمك الوظيفي، واختر الفصل الذي معك في نقطة التجمع، وحدد الطلاب غير الموجودين ثم أرسل.\n${tl}`)}`, '_blank');
  ov.querySelectorAll('[data-start]').forEach(b => b.onclick = async () => {
    const real = b.dataset.start === 'real';
    if (!confirm(real ? 'بدء إخلاء فعلي الآن؟' : 'بدء فرضية إخلاء الآن؟')) return;
    b.disabled = true;
    const { error } = await writeWithSchool(extra => sb.from('evac_sessions').insert({ kind: real ? 'real' : 'drill', started_by: currentUserId, ...extra }));
    if (error) { alert('تعذّر بدء الإخلاء: ' + error.message); b.disabled = false; return; }
    draw(ov);
  });
  const end = ov.querySelector('[data-end]');
  if (end) end.onclick = async () => {
    if (!confirm('إنهاء الإخلاء؟ يتوقف تحضير المعلمين، وتبقى النتيجة في لوحة الإدارة.')) return;
    const { error } = await sb.from('evac_sessions').update({ ended_at: new Date().toISOString(), ended_by: currentUserId }).eq('id', cur.id);
    if (error) { alert('تعذّر الإنهاء: ' + error.message); return; }
    draw(ov);
  };
  const rs = ov.querySelector('[data-reset]');
  if (rs) rs.onclick = async () => {
    if (!confirm('تغيير الرابطين؟ ستتوقف الروابط القديمة المثبتة في القروبات، ويلزم إرسال الجديدة.')) return;
    const { error } = await sb.from('evac_links').update({ teacher_token: crypto.randomUUID(), admin_token: crypto.randomUUID() }).eq('school_id', L.school_id);
    if (error) { alert('تعذّر التغيير: ' + error.message); return; }
    draw(ov);
  };
}
