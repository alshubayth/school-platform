/* =========================================================================
 * التعاميم: الإدارة (المالك والمدير والوكلاء) تُرسل تعميمًا للموظفين للموافقة أو للاطلاع،
 * والمستلم يقرأه ويوقّع إلكترونيًا برسم توقيعه في كل تعميم.
 * يُستخدم أيضًا لتوقيع لجان الاختبارات: كل لجنة تعميم مستقل يُولَّد من «إعداد فترة الاختبارات»،
 * وتُطبع التواقيع في النشرة داخل خانات أصحابها.
 * الكتابة عبر دوال قاعدة البيانات (sql/circulars.sql).
 * ========================================================================= */
import { sb, currentUserId, currentSchoolId, currentProfile, isAdminOrDeputy, isOwnerAccount, setSubRoute, officialFrame, OFFICIAL_CSS } from './core.js';

const $ = id => document.getElementById(id);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const canSend = () => isAdminOrDeputy() || isOwnerAccount;
const MODE = { approve: ['للموافقة', 'أوافق على ما ورد وأوقّع', 'وافق ووقّع'], ack: ['للاطلاع', 'اطّلعت على ما ورد وأوقّع', 'اطّلع ووقّع'] };
const GL = { first_intermediate: 'الأول المتوسط', second_intermediate: 'الثاني المتوسط', third_intermediate: 'الثالث المتوسط' };
const stamp = t => { if (!t) return ''; try { return new Date(t).toLocaleString('ar-SA-u-ca-islamic-umalqura-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } };
const short = t => { if (!t) return ''; try { return new Date(t).toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long' }); } catch (e) { return ''; } };
const overdue = c => c.due_at && new Date(c.due_at) < new Date();
const schoolId = () => currentSchoolId || (currentProfile && currentProfile.school_id);

let S = { view: 'inbox', inbox: [], sent: [], staff: null, names: new Map() };
const root = () => $('ci-root');

function toast(msg, bad = false) {
  let t = $('ci-toast'); if (!t) { t = document.createElement('div'); t.id = 'ci-toast'; document.body.appendChild(t); }
  t.className = 'ci-toast show' + (bad ? ' bad' : ''); t.textContent = msg;
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3200);
}

export async function loadCircularsModule(sub = null) {
  injectCss();
  if (sub) return openCircular(sub);
  return drawList();
}

/* ---------- القوائم ---------- */
async function loadInbox() {
  const { data, error } = await sb.from('circular_recipients')
    .select('read_at, signed_at, circulars(id, title, mode, due_at, created_at, sender_id, closed, source, attachment_name)')
    .eq('profile_id', currentUserId);
  if (error) throw error;
  S.inbox = (data || []).filter(r => r.circulars).map(r => ({ ...r.circulars, read_at: r.read_at, signed_at: r.signed_at }))
    .sort((a, b) => (!!a.signed_at - !!b.signed_at) || (b.created_at || '').localeCompare(a.created_at || ''));
}
async function loadSent() {
  let q = sb.from('circulars').select('id, title, mode, due_at, created_at, closed, source, source_key, audience, circular_recipients(signed_at, read_at)').order('created_at', { ascending: false }).limit(300);
  if (schoolId()) q = q.eq('school_id', schoolId());
  const { data, error } = await q;
  if (error) throw error;
  S.sent = data || [];
}
async function loadNames(ids) {
  const miss = [...new Set(ids.filter(id => id && !S.names.has(id)))];
  if (!miss.length) return;
  const { data } = await sb.from('profiles').select('id, full_name, role').in('id', miss);
  (data || []).forEach(p => S.names.set(p.id, p.full_name));
}
const nameOf = id => S.names.get(id) || '—';

async function drawList() {
  setSubRoute(null, true);
  const r = root();
  r.innerHTML = '<div class="ci-loading">جارٍ التحميل...</div>';
  try { await loadInbox(); if (canSend()) await loadSent(); }
  catch (e) { r.innerHTML = `<div class="ci-empty">تعذر تحميل التعاميم: ${esc(e.message)}</div>`; return; }
  if (!canSend()) S.view = 'inbox';
  await loadNames(S.inbox.map(c => c.sender_id));
  const pend = S.inbox.filter(c => !c.signed_at && !c.closed).length;
  r.innerHTML = `
    <div class="ci-top">
      <div class="ci-tabs">
        <button type="button" data-v="inbox" class="${S.view === 'inbox' ? 'on' : ''}">تعاميمي${pend ? `<i>${pend}</i>` : ''}</button>
        ${canSend() ? `<button type="button" data-v="sent" class="${S.view === 'sent' ? 'on' : ''}">المرسلة</button>` : ''}
      </div>
      ${canSend() ? '<button type="button" class="ci-new" id="ci-new"><span>+</span> تعميم جديد</button>' : ''}
    </div>
    <div id="ci-list"></div>`;
  r.querySelectorAll('.ci-tabs button').forEach(b => b.onclick = () => { S.view = b.dataset.v; drawList(); });
  const nb = $('ci-new'); if (nb) nb.onclick = () => drawCompose();
  const L = $('ci-list');
  if (S.view === 'inbox') {
    L.innerHTML = S.inbox.length ? `<div class="ci-cards">${S.inbox.map(c => {
      const st = c.signed_at ? ['done', 'وُقّع ' + short(c.signed_at)] : c.closed ? ['off', 'أُغلق التوقيع'] : overdue(c) ? ['late', 'متأخر عن الموعد'] : ['wait', 'بانتظار توقيعك'];
      return `<button type="button" class="ci-card ${c.signed_at ? '' : 'pending'}" data-id="${c.id}">
        <div class="ci-card-h"><span class="ci-mode ${c.mode}">${MODE[c.mode][0]}</span>${/^exam/.test(c.source || '') ? '<span class="ci-src">الاختبارات</span>' : ''}<span class="ci-st ${st[0]}">${esc(st[1])}</span></div>
        <b>${esc(c.title)}</b>
        <small>${esc(nameOf(c.sender_id))} · ${esc(short(c.created_at))}${c.due_at ? ` · آخر موعد ${esc(short(c.due_at))}` : ''}${c.attachment_name ? ' · 📎' : ''}</small>
      </button>`; }).join('')}</div>` : '<div class="ci-empty"><b>لا توجد تعاميم</b><span>ستظهر هنا التعاميم المرسلة إليك للموافقة أو الاطلاع.</span></div>';
  } else {
    L.innerHTML = S.sent.length ? `<div class="ci-cards">${S.sent.map(c => {
      const R = c.circular_recipients || [], n = R.length, s = R.filter(x => x.signed_at).length, pct = n ? Math.round(s * 100 / n) : 0;
      return `<button type="button" class="ci-card" data-id="${c.id}">
        <div class="ci-card-h"><span class="ci-mode ${c.mode}">${MODE[c.mode][0]}</span>${/^exam/.test(c.source || '') ? '<span class="ci-src">الاختبارات</span>' : ''}${c.closed ? '<span class="ci-st off">مغلق</span>' : s === n ? '<span class="ci-st done">اكتمل التوقيع</span>' : overdue(c) ? '<span class="ci-st late">تجاوز الموعد</span>' : ''}</div>
        <b>${esc(c.title)}</b>
        <div class="ci-prog"><i style="width:${pct}%"></i></div>
        <small>وقّع ${s} من ${n} · ${esc(short(c.created_at))}${c.audience ? ' · ' + esc(c.audience) : ''}</small>
      </button>`; }).join('')}</div>` : '<div class="ci-empty"><b>لم تُرسل تعاميم بعد</b><span>اضغط «تعميم جديد» لإرسال أول تعميم.</span></div>';
  }
  L.querySelectorAll('.ci-card').forEach(b => b.onclick = () => openCircular(b.dataset.id));
}

/* ---------- فتح تعميم: المستلم يوقّع، والإدارة تتابع ---------- */
async function openCircular(id) {
  const r = root();
  r.innerHTML = '<div class="ci-loading">جارٍ التحميل...</div>';
  const { data: c, error } = await sb.from('circulars').select('*').eq('id', id).maybeSingle();
  if (error || !c) { r.innerHTML = `<div class="ci-empty"><b>التعميم غير متاح</b><button type="button" class="ci-link" id="ci-back">العودة للتعاميم</button></div>`; $('ci-back').onclick = () => drawList(); return; }
  setSubRoute(id, true);
  const { data: me } = await sb.from('circular_recipients').select('*').eq('circular_id', id).eq('profile_id', currentUserId).maybeSingle();
  const staff = canSend() && (c.school_id === schoolId() || isOwnerAccount);
  if (me && !me.read_at) sb.rpc('circular_mark_read', { p_id: id }).then(() => {});
  await loadNames([c.sender_id]);
  let recs = [];
  if (staff) {
    const { data } = await sb.from('circular_recipients').select('*').eq('circular_id', id);
    recs = data || []; await loadNames(recs.map(x => x.profile_id));
  }
  const tab = staff && (!me || S.view === 'sent') ? 'track' : 'read';
  drawCircular(c, me, recs, tab);
}

async function attachmentUrl(c) {
  if (!c.attachment_path) return null;
  const { data } = await sb.storage.from('circulars').createSignedUrl(c.attachment_path, 3600);
  return data && data.signedUrl;
}

// محتوى التعميم المولّد (لجان الاختبارات) بجداول منسقة، مع تمييز صف المستلم
export function metaHtml(m, myId) {
  if (!m || !m.kind) return '';
  const tag = id => id && id === myId ? ' class="me"' : '';
  if (m.kind === 'team') return `
    <table class="ci-t"><thead><tr><th>م</th><th>الاسم</th><th>الصفة</th>${m.scope ? '<th>النطاق</th>' : ''}</tr></thead><tbody>
      ${(m.members || []).map((x, i) => `<tr${tag(x.id)}><td>${i + 1}</td><td>${esc(x.name)}${x.id === myId ? ' <em>أنت</em>' : ''}</td><td>${esc(x.role || 'عضو')}</td>${m.scope ? `<td>${esc(x.scope || '—')}</td>` : ''}</tr>`).join('')}
    </tbody></table>
    ${(m.tasks || []).length ? `<h5>المهام</h5><ol class="ci-ol">${m.tasks.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : ''}`;
  if (m.kind === 'review') return `
    <table class="ci-t"><thead><tr><th>م</th><th>الصف</th><th>المصحح</th><th>المراجع</th></tr></thead><tbody>
      ${(m.rows || []).map((x, i) => `<tr${x.t === myId || x.r === myId ? ' class="me"' : ''}><td>${i + 1}</td><td>${esc(GL[x.g] || x.g || '')}</td><td>${esc(x.tn || '—')}${x.t === myId ? ' <em>أنت</em>' : ''}</td><td>${esc(x.rn || '—')}${x.r === myId ? ' <em>أنت</em>' : ''}</td></tr>`).join('')}
    </tbody></table>
    ${(m.notes || []).map(n => `<h5 class="red">${esc(n.title)}</h5><ol class="ci-ol">${(n.items || []).map(t => `<li>${esc(t)}</li>`).join('')}</ol>`).join('')}`;
  if (m.kind === 'pledge') {
    const hj = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return d || ''; } };
    return `<table class="ci-t ci-kv"><tbody>
      <tr><th>اسم المدرسة</th><td>${esc(m.school || '')}</td></tr><tr><th>اسم المعلم</th><td>${esc(m.teacher_name || '')}</td></tr>
      <tr><th>المادة الدراسية</th><td>${esc(m.subject || '')}</td></tr><tr><th>الصف الدراسي</th><td>${esc((m.grades || []).join('، '))}</td></tr>
      <tr><th>تاريخ التصوير</th><td>${esc(hj(m.date))}</td></tr><tr><th>عدد النماذج المصوّرة</th><td>${esc(m.copies || '—')}</td></tr></tbody></table>
      <h5>التعهد بالمحافظة على سرية الأسئلة</h5><p>${esc(m.intro || '')}</p><ol class="ci-ol">${(m.items || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol><p><b>${esc(m.end || '')}</b></p>`;
  }
  if (m.kind === 'proctors') {
    const n = m.notes || { items: [], tail: [] };
    const hl = x => esc(x).replace(/==(.+?)==/g, '<mark>$1</mark>');
    return `<ol class="ci-ol">${(n.items || []).map(i => `<li>${hl(i.t)}${(i.sub || []).length ? `<ul class="ci-ab">${i.sub.map((x, k) => `<li><b>${['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح'][k] || '-'}-</b> ${hl(x)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ol>${(n.tail || []).map(x => `<p class="ci-tail">${esc(x)}</p>`).join('')}`;
  }
  if (m.kind === 'duty') return `
    <table class="ci-t"><thead><tr><th>م</th><th>المناوب</th><th>${esc(m.beforeLabel || 'قبل الاختبار')}</th><th>وقت الانصراف</th></tr></thead><tbody>
      ${(m.rows || []).map((x, i) => `<tr${tag(x.t)}><td>${i + 1}</td><td>${esc(x.tn)}${x.t === myId ? ' <em>أنت</em>' : ''}</td><td>${esc(x.before || '—')}</td><td>${esc(x.after || '—')}</td></tr>${x.note ? `<tr class="nt${x.t === myId ? ' me' : ''}"><td></td><td colspan="3">ملاحظة: ${esc(x.note)}</td></tr>` : ''}`).join('')}
    </tbody></table>`;
  return '';
}

const paras = t => String(t || '').split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

async function drawCircular(c, me, recs, tab) {
  const r = root(), url = await attachmentUrl(c);
  const isImg = /^image\//.test(c.attachment_type || '');
  const docHtml = `
    <article class="ci-doc">
      <div class="ci-doc-h">
        <div><span class="ci-mode ${c.mode}">${MODE[c.mode][0]}</span>${c.closed ? '<span class="ci-st off">أُغلق التوقيع</span>' : ''}</div>
        <h3>${esc(c.title)}</h3>
        <small>من ${esc(nameOf(c.sender_id))} · ${esc(stamp(c.created_at))}${c.due_at ? ` · <b class="${overdue(c) ? 'late' : ''}">آخر موعد للتوقيع: ${esc(stamp(c.due_at))}</b>` : ''}</small>
      </div>
      ${c.body ? `<div class="ci-body">${paras(c.body)}</div>` : ''}
      ${metaHtml(c.meta, currentUserId)}
      ${url ? (isImg ? `<a class="ci-att-img" href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="${esc(c.attachment_name || 'المرفق')}"></a>`
        : `<a class="ci-att" href="${esc(url)}" target="_blank" rel="noopener"><span>PDF</span><b>${esc(c.attachment_name || 'المرفق')}</b><small>فتح المرفق</small></a>`) : ''}
    </article>`;
  const staff = recs.length > 0;
  r.innerHTML = `
    <div class="ci-bar"><button type="button" class="ci-link" id="ci-back">→ التعاميم</button>
      ${staff && me ? `<div class="ci-tabs sm"><button type="button" data-t="read" class="${tab === 'read' ? 'on' : ''}">توقيعي</button><button type="button" data-t="track" class="${tab === 'track' ? 'on' : ''}">المتابعة</button></div>` : ''}</div>
    ${tab === 'track' ? trackHtml(c, recs) + `<details class="ci-prev"><summary>نص التعميم</summary>${docHtml}</details>` : docHtml + (me ? signHtml(c, me) : '')}`;
  $('ci-back').onclick = () => drawList();
  r.querySelectorAll('.ci-bar [data-t]').forEach(b => b.onclick = () => drawCircular(c, me, recs, b.dataset.t));
  if (tab === 'track') bindTrack(c, recs, me);
  else if (me && !me.signed_at && !c.closed) bindSign(c, me, recs);
}

function signHtml(c, me) {
  if (me.signed_at) return `<section class="ci-signed"><div class="ci-ok">✓</div><div><b>${c.mode === 'ack' ? 'اطّلعت ووقّعت' : 'وافقت ووقّعت'}</b><small>${esc(stamp(me.signed_at))}</small>${me.note ? `<p>ملاحظتك: ${esc(me.note)}</p>` : ''}</div><img src="${me.signature}" alt="توقيعي"></section>`;
  if (c.closed) return '<section class="ci-signed off"><div><b>أُغلق التوقيع على هذا التعميم</b></div></section>';
  return `<section class="ci-sign">
    <h4>${esc((c.meta && c.meta.signLabel) || MODE[c.mode][1])}</h4>
    <div class="ci-pad"><canvas id="ci-sig"></canvas><div class="ci-line"></div><div class="ci-ph" id="ci-ph">ارسم توقيعك هنا</div></div>
    <div class="ci-pad-tools"><span>${esc(currentProfile.full_name || '')}</span><button type="button" id="ci-clr">مسح</button></div>
    <details class="ci-note"><summary>إضافة ملاحظة (اختياري)</summary><textarea id="ci-note" rows="2" maxlength="1000" placeholder="ملاحظة تصل للإدارة مع توقيعك"></textarea></details>
    <button type="button" class="ci-send" id="ci-send">${c.mode === 'ack' ? 'اطّلعت — اعتماد التوقيع' : 'أوافق — اعتماد التوقيع'}</button>
    <p class="ci-err" id="ci-err"></p>
  </section>`;
}

function sigPad(c) {
  const ctx = c.getContext('2d'), dpr = Math.max(1, window.devicePixelRatio || 1);
  const r = c.getBoundingClientRect(); c.width = r.width * dpr; c.height = r.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0E1F3D';
  let draw = false, last = null, ink = 0;
  const pt = e => { const b = c.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top, t: Date.now() }; };
  c.addEventListener('pointerdown', e => { draw = true; last = pt(e); c.setPointerCapture(e.pointerId); $('ci-ph').classList.add('hidden'); });
  c.addEventListener('pointermove', e => {
    if (!draw) return;
    const p = pt(e), dist = Math.hypot(p.x - last.x, p.y - last.y), v = dist / Math.max(1, p.t - last.t);
    ctx.lineWidth = Math.max(1.6, Math.min(3.4, 3.6 - v * 1.4));
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.quadraticCurveTo(last.x, last.y, (last.x + p.x) / 2, (last.y + p.y) / 2); ctx.lineTo(p.x, p.y); ctx.stroke();
    ink += dist; last = p;
  });
  const end = () => { draw = false; };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  return {
    ink: () => ink,
    clear: () => { ctx.clearRect(0, 0, c.width, c.height); ink = 0; $('ci-ph').classList.remove('hidden'); },
    // قص الفراغ حول التوقيع ليظهر بحجم مناسب في خانات الطباعة
    png: () => {
      const W = c.width, H = c.height, d = ctx.getImageData(0, 0, W, H).data;
      let x0 = W, y0 = H, x1 = 0, y1 = 0;
      for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (d[(y * W + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const pad = 8 * dpr; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W, x1 + pad); y1 = Math.min(H, y1 + pad);
      const w = x1 - x0, h = y1 - y0, sc = Math.min(1, 480 / w, 180 / h);
      const out = document.createElement('canvas'); out.width = Math.max(1, Math.round(w * sc)); out.height = Math.max(1, Math.round(h * sc));
      out.getContext('2d').drawImage(c, x0, y0, w, h, 0, 0, out.width, out.height);
      return out.toDataURL('image/png');
    },
  };
}

function bindSign(c, me, recs) {
  const pad = sigPad($('ci-sig'));
  $('ci-clr').onclick = () => pad.clear();
  $('ci-send').onclick = async () => {
    const err = $('ci-err'); err.textContent = '';
    if (pad.ink() < 40) { err.textContent = 'ارسم توقيعك أولًا'; return; }
    const btn = $('ci-send'); btn.disabled = true; btn.textContent = 'جارٍ الاعتماد...';
    const png = pad.png();
    const { data, error } = await sb.rpc('circular_sign', { p_id: c.id, p_signature: png, p_note: ($('ci-note').value || '').trim() || null });
    if (error) { err.textContent = 'تعذر اعتماد التوقيع: ' + error.message; btn.disabled = false; btn.textContent = 'إعادة المحاولة'; return; }
    toast('تم اعتماد توقيعك');
    const me2 = { ...me, signature: png, signed_at: data, note: ($('ci-note').value || '').trim() || null };
    drawCircular(c, me2, recs.map(x => x.profile_id === currentUserId ? { ...x, ...me2 } : x), 'read');
  };
}

/* ---------- متابعة الإدارة ---------- */
function trackHtml(c, recs) {
  const signed = recs.filter(x => x.signed_at), seen = recs.filter(x => !x.signed_at && x.read_at), none = recs.filter(x => !x.read_at && !x.signed_at);
  const list = [...recs].sort((a, b) => (!!b.signed_at - !!a.signed_at) || nameOf(a.profile_id).localeCompare(nameOf(b.profile_id), 'ar'));
  const pct = recs.length ? Math.round(signed.length * 100 / recs.length) : 0;
  return `<section class="ci-track">
    <div class="ci-track-h"><div><span class="ci-mode ${c.mode}">${MODE[c.mode][0]}</span><h3>${esc(c.title)}</h3><small>${esc(stamp(c.created_at))}${c.due_at ? ` · آخر موعد ${esc(stamp(c.due_at))}` : ''}</small></div>
      <div class="ci-ring" style="--p:${pct}"><b>${pct}%</b><small>وقّع</small></div></div>
    <div class="ci-kpi"><div class="g"><b>${signed.length}</b><span>${MODE[c.mode][2]}</span></div><div class="y"><b>${seen.length}</b><span>اطّلع ولم يوقّع</span></div><div class="r"><b>${none.length}</b><span>لم يطّلع</span></div></div>
    <div class="ci-actions">
      ${signed.length < recs.length && !c.closed ? '<button type="button" class="ci-btn" id="ci-remind">تذكير من لم يوقّع</button>' : ''}
      <button type="button" class="ci-btn" id="ci-print">طباعة كشف التواقيع</button>
      <button type="button" class="ci-btn ghost" id="ci-close">${c.closed ? 'إعادة فتح التوقيع' : 'إغلاق التوقيع'}</button>
      ${!/^exam/.test(c.source || '') ? '<button type="button" class="ci-btn danger" id="ci-del">حذف</button>' : ''}
    </div>
    <div class="ci-recs">${list.map(x => `<div class="ci-rec ${x.signed_at ? 'ok' : x.read_at ? 'seen' : ''}">
      <span class="ci-av">${esc((nameOf(x.profile_id) || '؟').trim().charAt(0))}</span>
      <div class="ci-rn"><b>${esc(nameOf(x.profile_id))}</b><small>${x.signed_at ? 'وقّع ' + esc(stamp(x.signed_at)) : x.read_at ? 'اطّلع ' + esc(stamp(x.read_at)) : 'لم يطّلع بعد'}</small>${x.note ? `<p>ملاحظة: ${esc(x.note)}</p>` : ''}</div>
      ${x.signature ? `<img src="${x.signature}" alt="توقيع">` : '<span class="ci-nosig"></span>'}
    </div>`).join('')}</div>
  </section>`;
}

function bindTrack(c, recs, me) {
  const rm = $('ci-remind'); if (rm) rm.onclick = async () => {
    rm.disabled = true;
    const { data, error } = await sb.rpc('circular_remind', { p_id: c.id });
    if (error) { toast('تعذر التذكير: ' + error.message, true); rm.disabled = false; return; }
    toast(data > 0 ? `أُرسل تذكير إلى ${data} ${data <= 10 ? 'موظفين' : 'موظفًا'} (للمفعّلين إشعارات الجوال)` : 'الجميع وقّعوا');
  };
  $('ci-print').onclick = () => printRecord(c, recs);
  $('ci-close').onclick = async () => {
    const { error } = await sb.rpc('circular_set_closed', { p_id: c.id, p_closed: !c.closed });
    if (error) { toast(error.message, true); return; }
    c.closed = !c.closed; drawCircular(c, me, recs, 'track');
  };
  const del = $('ci-del'); if (del) del.onclick = async () => {
    if (!confirm('حذف التعميم وجميع تواقيعه نهائيًا؟ لا يمكن التراجع.')) return;
    const { error } = await sb.from('circulars').delete().eq('id', c.id);
    if (error) { toast(error.message, true); return; }
    if (c.attachment_path) sb.storage.from('circulars').remove([c.attachment_path]).then(() => {});
    S.view = 'sent'; drawList();
  };
}

function printRecord(c, recs) {
  const list = [...recs].sort((a, b) => nameOf(a.profile_id).localeCompare(nameOf(b.profile_id), 'ar'));
  const w = window.open('', '_blank'); if (!w) { alert('اسمح بالنوافذ المنبثقة للطباعة'); return; }
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(c.title)}</title><style>
    @page{ size:A4; margin:14mm; } body{ font-family:Calibri, Tahoma, Arial, sans-serif; color:#13233F; font-size:12px; line-height:1.7; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    ${OFFICIAL_CSS} .ttl{ text-align:center; margin-bottom:10px; } h1{ font-size:18px; margin:2px 0; } .ttl div{ color:#4A5872; }
    .body p{ margin:4px 0; } table{ width:100%; border-collapse:collapse; margin-top:10px; } th,td{ border:1px solid #9AA6BA; padding:5px 7px; text-align:center; } th{ background:#13233F; color:#fff; }
    td img{ max-height:38px; max-width:150px; } td.n{ text-align:right; } .me{ background:#FFF8E6; } h5{ margin:10px 0 2px; font-size:13px; } h5.red{ color:#A11D1D; } em{ font-style:normal; } .ci-ol{ margin:2px 0; padding-right:20px; }
    .bar{ position:sticky; top:0; background:#13233F; padding:8px; text-align:left; } .bar button{ font:inherit; font-weight:700; border:0; border-radius:8px; padding:6px 16px; background:#1D9E75; color:#fff; } @media print{ .bar{ display:none; } }
  </style></head><body><div class="bar"><button onclick="window.print()">طباعة</button></div>
  ${officialFrame(`<div class="ttl"><h1>${esc(c.title)}</h1><div>${MODE[c.mode][0]} · ${esc(stamp(c.created_at))}</div></div>
  <div class="body">${paras(c.body)}${metaHtml(c.meta, null).replace(/ci-t/g, 'x')}</div>
  <h5>كشف التواقيع</h5>
  <table><thead><tr><th>م</th><th>الاسم</th><th>الحالة</th><th>التوقيع</th><th>وقت التوقيع</th><th>ملاحظة</th></tr></thead><tbody>
  ${list.map((x, i) => `<tr><td>${i + 1}</td><td class="n">${esc(nameOf(x.profile_id))}</td><td>${x.signed_at ? 'وقّع' : x.read_at ? 'اطّلع' : 'لم يطّلع'}</td><td>${x.signature ? `<img src="${x.signature}">` : ''}</td><td>${esc(stamp(x.signed_at))}</td><td>${esc(x.note || '')}</td></tr>`).join('')}
  </tbody></table>`, ['تعميم', short(c.created_at)])}</body></html>`);
  w.document.close();
}

/* ---------- تعميم جديد ---------- */
async function loadStaff() {
  if (S.staff) return S.staff;
  let q = sb.from('profiles').select('id, full_name, role, staff_role');
  if (schoolId()) q = q.eq('school_id', schoolId());
  const { data } = await q;
  S.staff = (data || []).filter(p => ['admin', 'deputy', 'teacher'].includes(p.role) && p.full_name && p.id !== currentUserId)
    .sort((a, b) => a.full_name.localeCompare(b.full_name, 'ar'));
  S.staff.forEach(p => S.names.set(p.id, p.full_name));
  return S.staff;
}

async function drawCompose() {
  const r = root();
  r.innerHTML = '<div class="ci-loading">جارٍ التحميل...</div>';
  const staff = await loadStaff();
  const picked = new Set();
  let mode = 'approve', file = null;
  r.innerHTML = `
    <div class="ci-bar"><button type="button" class="ci-link" id="ci-back">→ التعاميم</button></div>
    <form class="ci-form" id="ci-form" novalidate>
      <h3>تعميم جديد</h3>
      <label class="ci-f"><span>عنوان التعميم</span><input id="ci-title" maxlength="200" placeholder="مثال: تعميم بشأن مواعيد الاختبارات النهائية"></label>
      <div class="ci-f"><span>المطلوب من المستلم</span>
        <div class="ci-seg" id="ci-mode"><button type="button" data-m="approve" class="on"><b>الموافقة والتوقيع</b><small>يوافق على ما ورد ويوقّع</small></button><button type="button" data-m="ack"><b>الاطلاع والتوقيع</b><small>يُقرّ بالاطلاع ويوقّع</small></button></div></div>
      <label class="ci-f"><span>نص التعميم</span><textarea id="ci-body" rows="7" maxlength="8000" placeholder="اكتب نص التعميم..."></textarea></label>
      <div class="ci-f"><span>مرفق (اختياري)</span>
        <label class="ci-drop" id="ci-dropz"><input type="file" id="ci-file" accept="application/pdf,image/png,image/jpeg,image/webp" hidden><b id="ci-fname">إرفاق ملف PDF أو صورة</b><small>حتى 15 ميجابايت</small></label></div>
      <div class="ci-f"><span>المستلمون <em id="ci-cnt">0</em></span>
        <div class="ci-groups">
          <button type="button" data-g="all">كل الموظفين</button>
          <button type="button" data-g="teacher">المعلمون</button>
          <button type="button" data-g="lead">الإدارة والوكلاء</button>
          <button type="button" data-g="none">إلغاء الاختيار</button>
        </div>
        <input id="ci-q" class="ci-q" placeholder="ابحث باسم الموظف">
        <div class="ci-people" id="ci-people">${staff.map(p => `<label data-n="${esc(p.full_name)}"><input type="checkbox" value="${p.id}"><span>${esc(p.full_name)}</span><small>${p.role === 'teacher' ? 'معلم' : p.role === 'deputy' ? 'وكيل' : 'مدير'}</small></label>`).join('')}</div></div>
      <label class="ci-f half"><span>آخر موعد للتوقيع (اختياري)</span><input type="datetime-local" id="ci-due"></label>
      <p class="ci-err" id="ci-ferr"></p>
      <div class="ci-foot"><button type="button" class="ci-btn ghost" id="ci-cancel">إلغاء</button><button type="submit" class="ci-send" id="ci-go">إرسال التعميم</button></div>
    </form>`;
  $('ci-back').onclick = $('ci-cancel').onclick = () => drawList();
  const boxes = [...r.querySelectorAll('#ci-people input')];
  const sync = () => { boxes.forEach(b => { b.checked = picked.has(b.value); b.closest('label').classList.toggle('on', b.checked); }); $('ci-cnt').textContent = picked.size; };
  boxes.forEach(b => b.onchange = () => { b.checked ? picked.add(b.value) : picked.delete(b.value); sync(); });
  r.querySelectorAll('.ci-groups button').forEach(b => b.onclick = () => {
    const g = b.dataset.g;
    if (g === 'none') picked.clear();
    else staff.filter(p => g === 'all' || (g === 'teacher' ? p.role === 'teacher' : p.role !== 'teacher')).forEach(p => picked.add(p.id));
    sync();
  });
  $('ci-q').oninput = e => { const q = e.target.value.trim(); r.querySelectorAll('#ci-people label').forEach(l => l.classList.toggle('hidden', !!q && !l.dataset.n.includes(q))); };
  r.querySelectorAll('#ci-mode button').forEach(b => b.onclick = () => { mode = b.dataset.m; r.querySelectorAll('#ci-mode button').forEach(x => x.classList.toggle('on', x === b)); });
  $('ci-file').onchange = e => {
    const f = e.target.files[0]; file = null;
    if (!f) { $('ci-fname').textContent = 'إرفاق ملف PDF أو صورة'; return; }
    if (f.size > 15 * 1024 * 1024) { $('ci-fname').textContent = 'الملف أكبر من 15 ميجابايت'; return; }
    file = f; $('ci-fname').textContent = '📎 ' + f.name; $('ci-dropz').classList.add('on');
  };
  $('ci-form').onsubmit = async e => {
    e.preventDefault();
    const err = $('ci-ferr'); err.textContent = '';
    const title = $('ci-title').value.trim(), body = $('ci-body').value.trim(), due = $('ci-due').value;
    if (!title) { err.textContent = 'اكتب عنوان التعميم'; $('ci-title').focus(); return; }
    if (!body && !file) { err.textContent = 'اكتب نص التعميم أو أرفق ملفًا'; return; }
    if (!picked.size) { err.textContent = 'اختر المستلمين'; return; }
    const go = $('ci-go'); go.disabled = true; go.textContent = 'جارٍ الإرسال...';
    let path = null;
    if (file) {
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      path = `${schoolId()}/${crypto.randomUUID()}.${ext}`;
      const { error: ue } = await sb.storage.from('circulars').upload(path, file, { contentType: file.type });
      if (ue) { err.textContent = 'تعذر رفع المرفق: ' + ue.message; go.disabled = false; go.textContent = 'إرسال التعميم'; return; }
    }
    const all = staff.length === picked.size, onlyT = [...picked].every(id => (staff.find(p => p.id === id) || {}).role === 'teacher');
    const audience = all ? 'كل الموظفين' : onlyT && picked.size === staff.filter(p => p.role === 'teacher').length ? 'المعلمون' : `${picked.size} ${picked.size <= 10 ? 'موظفين' : 'موظفًا'}`;
    const { data, error } = await sb.rpc('circular_save', {
      p_school: schoolId(), p_id: null, p_title: title, p_body: body, p_mode: mode,
      p_att_path: path, p_att_name: file ? file.name : null, p_att_type: file ? file.type : null,
      p_due_at: due ? new Date(due).toISOString() : null, p_recipients: [...picked], p_audience: audience,
    });
    if (error) { err.textContent = 'تعذر الإرسال: ' + error.message; go.disabled = false; go.textContent = 'إرسال التعميم'; if (path) sb.storage.from('circulars').remove([path]); return; }
    toast('أُرسل التعميم'); S.view = 'sent'; openCircular(data);
  };
}

/* ---------- التنسيق ---------- */
function injectCss() {
  if ($('ci-css')) return;
  const s = document.createElement('style'); s.id = 'ci-css';
  s.textContent = `
#ci-root{ --ci-ink:#13233F; --ci-acc:#2C4A7C; --ci-b:#E3E9F3; --ci-g:#0F6E56; --ci-y:#9A6B12; --ci-r:#A32D2D; }
.ci-loading,.ci-empty{ padding:46px 20px; text-align:center; color:var(--slate); display:grid; gap:6px; justify-items:center; } .ci-empty b{ color:var(--ci-ink); font-size:16px; }
.ci-top,.ci-bar{ display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:14px; }
.ci-tabs{ display:inline-flex; background:#EEF2F8; border-radius:12px; padding:4px; gap:4px; }
.ci-tabs button{ width:auto; height:auto; margin:0; border:0; background:transparent; font-family:inherit; font-weight:800; font-size:14px; padding:9px 18px; border-radius:9px; cursor:pointer; color:var(--slate); display:inline-flex; gap:6px; align-items:center; }
.ci-tabs button.on{ background:#fff; color:var(--ci-acc); box-shadow:0 1px 3px rgba(19,35,63,.12); } .ci-tabs i{ font-style:normal; background:#C0392B; color:#fff; font-size:11px; border-radius:20px; padding:1px 7px; }
.ci-tabs.sm button{ padding:6px 12px; font-size:13px; }
.ci-new{ width:auto; height:auto; margin:0; border:0; border-radius:12px; padding:10px 18px; font-family:inherit; font-weight:800; font-size:14px; color:#fff; background:linear-gradient(135deg,#13233F,#2C4A7C); cursor:pointer; box-shadow:0 10px 20px -14px #13233F; } .ci-new span{ font-size:17px; }
.ci-link{ width:auto; height:auto; margin:0; border:0; background:#F1F5FB; color:var(--ci-acc); font-family:inherit; font-weight:800; font-size:13px; padding:8px 12px; border-radius:10px; cursor:pointer; }
.ci-cards{ display:grid; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); gap:12px; }
.ci-card{ text-align:right; width:auto; height:auto; margin:0; font-family:inherit; color:inherit; background:#fff; border:1.5px solid var(--ci-b); border-radius:16px; padding:14px 16px; display:grid; gap:6px; cursor:pointer; position:relative; overflow:hidden; transition:transform .15s, border-color .15s; }
.ci-card:hover{ transform:translateY(-1px); border-color:#9DB4DA; } .ci-card.pending::before{ content:''; position:absolute; inset:0 0 0 auto; width:4px; background:linear-gradient(#E0A526,#C0392B); }
.ci-card b{ font-size:15px; color:var(--ci-ink); line-height:1.5; } .ci-card small{ font-size:12px; color:var(--slate); }
.ci-card-h{ display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
.ci-mode{ font-size:11px; font-weight:800; padding:2px 9px; border-radius:20px; } .ci-mode.approve{ background:#E6EEFB; color:#1E3A6B; } .ci-mode.ack{ background:#EEE9FB; color:#4B2C86; }
.ci-src{ font-size:11px; font-weight:800; padding:2px 9px; border-radius:20px; background:#E1F5EE; color:#085041; }
.ci-st{ margin-inline-start:auto; font-size:11px; font-weight:800; padding:2px 9px; border-radius:20px; } .ci-st.done{ background:#E1F5EE; color:var(--ci-g); } .ci-st.wait{ background:#FAEEDA; color:#633806; } .ci-st.late{ background:#FCEBEB; color:var(--ci-r); } .ci-st.off{ background:#EFEFEF; color:#555; }
.ci-prog{ height:6px; border-radius:6px; background:#EEF2F8; overflow:hidden; } .ci-prog i{ display:block; height:100%; background:linear-gradient(90deg,#1D9E75,#26B58A); border-radius:6px; }
.ci-doc{ background:#fff; border:1.5px solid var(--ci-b); border-radius:18px; padding:22px 24px; max-width:860px; margin:0 auto 14px; position:relative; }
.ci-doc::before{ content:''; position:absolute; inset:0 0 auto 0; height:5px; border-radius:18px 18px 0 0; background:linear-gradient(90deg,#13233F,#2C4A7C 60%,#1D9E75); }
.ci-doc-h{ border-bottom:1px dashed var(--ci-b); padding-bottom:12px; margin-bottom:12px; display:grid; gap:6px; } .ci-doc-h > div{ display:flex; gap:6px; }
.ci-doc-h h3{ margin:0; font-size:20px; color:var(--ci-ink); } .ci-doc-h small{ color:var(--slate); font-size:12.5px; } .ci-doc-h b.late{ color:var(--ci-r); }
.ci-body p{ margin:0 0 10px; font-size:15px; line-height:1.9; color:#1D2B45; }
.ci-doc h5{ margin:14px 0 4px; font-size:14px; color:var(--ci-ink); } .ci-doc h5.red{ color:#A11D1D; }
.ci-ol{ margin:0; padding-right:22px; } .ci-ab{ list-style:none; padding-right:14px; margin:2px 0; color:#6B2A2A; } .ci-tail{ font-weight:700; margin:8px 0 0; } .ci-ol li{ margin:4px 0; font-size:14px; line-height:1.8; }
.ci-t{ width:100%; border-collapse:collapse; margin:6px 0 8px; font-size:13.5px; } .ci-t th{ background:#13233F; color:#fff; padding:7px; font-weight:700; } .ci-t td{ border-bottom:1px solid #EEF2F8; padding:8px; text-align:center; }
.ci-kv th{ background:#F2F5FA !important; color:var(--ci-ink) !important; text-align:right; width:34%; } .ci-kv td{ text-align:right !important; }
.ci-t tr.me td{ background:#FFF6E0; font-weight:700; } .ci-t em{ font-style:normal; font-size:11px; background:#E0A526; color:#fff; border-radius:20px; padding:1px 8px; margin-inline-start:4px; } .ci-t tr.nt td{ font-size:12px; color:#633806; text-align:right; border-bottom-style:dashed; }
.ci-att{ display:flex; align-items:center; gap:12px; text-decoration:none; color:inherit; border:1.5px solid var(--ci-b); border-radius:14px; padding:12px 14px; margin-top:12px; background:#FBFCFE; }
.ci-att span{ background:#C0392B; color:#fff; font-weight:800; font-size:12px; border-radius:8px; padding:8px 9px; } .ci-att b{ flex:1; color:var(--ci-ink); } .ci-att small{ color:var(--ci-acc); font-weight:800; }
.ci-att-img img{ display:block; max-width:100%; border-radius:12px; border:1px solid var(--ci-b); margin-top:12px; }
.ci-sign,.ci-signed{ max-width:860px; margin:0 auto 20px; background:#fff; border:1.5px solid var(--ci-b); border-radius:18px; padding:18px 22px; }
.ci-sign h4{ margin:0 0 10px; color:var(--ci-ink); font-size:16px; }
.ci-pad{ position:relative; border:2px dashed #C9D5E8; border-radius:14px; background:repeating-linear-gradient(0deg,#FCFDFF,#FCFDFF 22px,#F6F9FD 22px,#F6F9FD 23px); }
.ci-pad canvas{ display:block; width:100%; height:190px; touch-action:none; cursor:crosshair; }
.ci-line{ position:absolute; left:22px; right:22px; bottom:42px; border-bottom:1.5px solid #C2CDE0; pointer-events:none; }
.ci-ph{ position:absolute; inset:0; display:grid; place-items:center; color:#A4AFC2; font-size:15px; pointer-events:none; } .ci-ph.hidden{ display:none; }
.ci-pad-tools{ display:flex; justify-content:space-between; align-items:center; margin:6px 2px 10px; font-size:13px; color:var(--slate); } .ci-pad-tools button{ width:auto; height:auto; margin:0; border:0; background:none; color:var(--ci-acc); font-weight:800; cursor:pointer; font-family:inherit; }
.ci-note summary{ cursor:pointer; font-size:13px; color:var(--ci-acc); font-weight:700; margin-bottom:6px; } .ci-note textarea{ width:100%; margin:0; }
.ci-send{ width:100%; height:auto; margin:10px 0 0; border:0; border-radius:14px; padding:14px; font-family:inherit; font-weight:800; font-size:16px; color:#fff; background:linear-gradient(135deg,#0F6E56,#1D9E75); cursor:pointer; box-shadow:0 12px 22px -16px #0F6E56; } .ci-send:disabled{ opacity:.6; cursor:wait; }
.ci-err{ color:var(--ci-r); font-size:13px; min-height:16px; margin:6px 0 0; text-align:center; }
.ci-signed{ display:flex; align-items:center; gap:14px; background:linear-gradient(135deg,#F2FBF7,#fff); border-color:#BFE6D6; } .ci-signed.off{ background:#F6F6F6; border-color:#E2E2E2; }
.ci-ok{ width:42px; height:42px; border-radius:50%; background:#1D9E75; color:#fff; display:grid; place-items:center; font-size:20px; font-weight:800; flex:none; }
.ci-signed > div:nth-child(2){ flex:1; display:grid; } .ci-signed b{ color:var(--ci-g); font-size:15px; } .ci-signed small{ color:var(--slate); } .ci-signed p{ margin:4px 0 0; font-size:13px; }
.ci-signed img{ max-height:70px; max-width:200px; background:#fff; border-radius:10px; border:1px solid #DCEFE7; padding:4px; }
.ci-track{ background:#fff; border:1.5px solid var(--ci-b); border-radius:18px; padding:18px 20px; margin-bottom:12px; }
.ci-track-h{ display:flex; justify-content:space-between; gap:14px; align-items:center; } .ci-track-h h3{ margin:6px 0 2px; color:var(--ci-ink); font-size:18px; } .ci-track-h small{ color:var(--slate); }
.ci-ring{ --p:0; width:86px; height:86px; border-radius:50%; flex:none; display:grid; place-items:center; align-content:center; background:radial-gradient(closest-side,#fff 76%,transparent 77%),conic-gradient(#1D9E75 calc(var(--p)*1%),#EEF2F8 0); }
.ci-ring b{ font-size:19px; color:var(--ci-ink); line-height:1; } .ci-ring small{ font-size:11px; color:var(--slate); }
.ci-kpi{ display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin:14px 0; } .ci-kpi div{ border-radius:12px; padding:10px; text-align:center; display:grid; } .ci-kpi b{ font-size:22px; } .ci-kpi span{ font-size:12px; font-weight:700; }
.ci-kpi .g{ background:#E1F5EE; color:var(--ci-g); } .ci-kpi .y{ background:#FAEEDA; color:#633806; } .ci-kpi .r{ background:#FCEBEB; color:var(--ci-r); }
.ci-actions{ display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px; }
.ci-btn{ width:auto; height:auto; margin:0; border:1.5px solid #CFDDF1; background:#F3F7FD; color:var(--ci-acc); font-family:inherit; font-weight:800; font-size:13px; padding:9px 14px; border-radius:10px; cursor:pointer; } .ci-btn.ghost{ background:#fff; } .ci-btn.danger{ border-color:#F0CACA; background:#FDF3F3; color:var(--ci-r); }
.ci-recs{ display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:8px; }
.ci-rec{ display:flex; align-items:center; gap:10px; border:1px solid #EEF2F8; border-radius:12px; padding:8px 10px; background:#FBFCFE; } .ci-rec.ok{ background:#F4FBF8; border-color:#D5EEE4; }
.ci-av{ width:34px; height:34px; border-radius:50%; flex:none; display:grid; place-items:center; font-weight:800; background:#EEF2F8; color:var(--ci-acc); } .ci-rec.ok .ci-av{ background:#1D9E75; color:#fff; } .ci-rec.seen .ci-av{ background:#FAEEDA; color:#633806; }
.ci-rn{ flex:1; min-width:0; display:grid; } .ci-rn b{ font-size:13.5px; color:var(--ci-ink); } .ci-rn small{ font-size:11.5px; color:var(--slate); } .ci-rn p{ margin:2px 0 0; font-size:12px; color:#633806; }
.ci-rec img{ height:36px; max-width:110px; object-fit:contain; } .ci-nosig{ width:80px; border-bottom:1.5px dashed #D5DCE7; height:20px; }
.ci-prev{ max-width:860px; margin:0 auto; } .ci-prev summary{ cursor:pointer; font-weight:800; color:var(--ci-acc); padding:8px 0; }
.ci-form{ background:#fff; border:1.5px solid var(--ci-b); border-radius:18px; padding:20px 22px; max-width:860px; margin:0 auto; display:grid; gap:14px; }
.ci-form h3{ margin:0; color:var(--ci-ink); } .ci-f{ display:grid; gap:6px; } .ci-f > span{ font-size:13px; font-weight:800; color:var(--slate); } .ci-f em{ font-style:normal; background:#13233F; color:#fff; border-radius:20px; padding:0 8px; font-size:11.5px; margin-inline-start:4px; }
.ci-f input,.ci-f textarea{ margin:0; } .ci-f.half{ max-width:320px; }
.ci-seg{ display:grid; grid-template-columns:1fr 1fr; gap:8px; } .ci-seg button{ width:auto; height:auto; margin:0; text-align:right; font-family:inherit; background:#fff; border:1.5px solid var(--ci-b); border-radius:12px; padding:10px 12px; cursor:pointer; display:grid; gap:2px; color:inherit; }
.ci-seg button b{ color:var(--ci-ink); font-size:14px; } .ci-seg button small{ color:var(--slate); font-size:12px; } .ci-seg button.on{ border-color:var(--ci-acc); background:#F3F7FD; box-shadow:inset 0 0 0 1px var(--ci-acc); }
.ci-drop{ border:2px dashed #CFDDF1; border-radius:12px; padding:14px; text-align:center; cursor:pointer; display:grid; gap:2px; background:#FBFCFE; } .ci-drop b{ color:var(--ci-acc); } .ci-drop small{ color:var(--slate); font-size:12px; } .ci-drop.on{ border-style:solid; border-color:#9FD8C2; background:#F2FBF7; }
.ci-groups{ display:flex; gap:6px; flex-wrap:wrap; } .ci-groups button{ width:auto; height:auto; margin:0; border:1.5px solid #CFDDF1; background:#F3F7FD; color:var(--ci-acc); font-family:inherit; font-weight:800; font-size:12.5px; padding:6px 12px; border-radius:20px; cursor:pointer; }
.ci-q{ margin:0 !important; } .ci-people{ display:grid; grid-template-columns:repeat(auto-fill,minmax(210px,1fr)); gap:6px; max-height:280px; overflow:auto; padding:2px; }
.ci-people label{ display:flex; align-items:center; gap:8px; border:1px solid #EEF2F8; border-radius:10px; padding:7px 10px; cursor:pointer; font-size:13px; background:#FBFCFE; } .ci-people label.on{ border-color:#9DB4DA; background:#EEF4FF; } .ci-people label.hidden{ display:none; }
.ci-people input{ width:16px; height:16px; margin:0; } .ci-people span{ flex:1; } .ci-people small{ color:var(--slate); font-size:11px; }
.ci-foot{ display:flex; gap:10px; justify-content:flex-end; align-items:center; } .ci-foot .ci-send{ width:auto; margin:0; padding:12px 28px; }
.ci-toast{ position:fixed; bottom:22px; left:50%; transform:translate(-50%,20px); background:#13233F; color:#fff; padding:10px 18px; border-radius:12px; font-weight:700; opacity:0; transition:.25s; z-index:9999; pointer-events:none; } .ci-toast.show{ opacity:1; transform:translate(-50%,0); } .ci-toast.bad{ background:#A32D2D; }
@media (max-width:640px){ .ci-doc,.ci-sign,.ci-signed{ padding:16px; } .ci-seg{ grid-template-columns:1fr; } .ci-kpi b{ font-size:18px; } .ci-recs{ grid-template-columns:1fr; } }
`;
  document.head.appendChild(s);
}
