/* غرفة المراجعة: شواهد الدرايف تُعرض واحدًا واحدًا، والقرار بضغطة (أو بلوحة المفاتيح) ثم ينتقل للتالي.
 * اعتماد قائد المجال أو المنسق نهائي لشواهد الدرايف. */
import { sb } from './core.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fileId = e => String(e.drive_id || '').split(':')[0];
const extOf = e => ((e.file_name || '').match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
const ICON = { pdf: 'PDF', doc: 'W', docx: 'W', xls: 'X', xlsx: 'X', ppt: 'P', pptx: 'P', jpg: '🖼', jpeg: '🖼', png: '🖼', mp4: '▶' };

export function openReviewRoom({ D, inds, cardOf, DCOL, DOMAINS, onClose }) {
  const indIds = new Set(inds.map(i => i.id));
  const domains = [...new Set(inds.map(i => i.domain_no))].sort();
  const st = { dom: 0, ind: '', mode: 'pending', pos: 0, done: 0, label: null };
  const pool = () => D.evs.filter(e => e.kind === 'drive' && indIds.has(e.indicator_id));
  const queue = () => {
    const order = new Map(inds.map((i, k) => [i.id, k]));
    return pool().filter(e => (st.mode === 'pending' ? e.status === 'submitted' : st.mode === 'returned' ? e.status === 'returned' : true)
      && (!st.dom || (D.inds.find(i => i.id === e.indicator_id) || {}).domain_no === st.dom) && (!st.ind || e.indicator_id === st.ind))
      .sort((a, b) => order.get(a.indicator_id) - order.get(b.indicator_id) || String(a.file_name).localeCompare(String(b.file_name), 'ar'));
  };
  const ov = document.createElement('div');
  ov.className = 'rr';
  document.body.appendChild(ov);
  document.body.style.overflow = 'hidden';
  const close = () => { document.removeEventListener('keydown', keys); ov.remove(); document.body.style.overflow = ''; onClose && onClose(); };

  function draw() {
    const q = queue();
    if (st.pos >= q.length) st.pos = Math.max(0, q.length - 1);
    const e = q[st.pos];
    const all = pool(), pend = all.filter(x => x.status === 'submitted').length, revd = all.length - pend;
    const i = e && D.inds.find(x => x.id === e.indicator_id);
    const card = i ? cardOf(i) : {};
    const reqs = card.ev || [];
    const approvedOf = (ind, t) => D.evs.filter(x => (x.indicator_id === ind.id || (x.linked_ids || []).includes(ind.id)) && x.status === 'approved' && (x.ev_label || '') === t).length;
    const indPend = i ? all.filter(x => x.indicator_id === i.id && x.status === 'submitted').length : 0;
    const indOk = i ? D.evs.filter(x => x.indicator_id === i.id && x.status === 'approved').length : 0;
    if (e && st.label === null) st.label = e.ev_label || '';
    ov.innerHTML = `
      <header class="rr-top">
        <div class="rr-ttl"><b>غرفة المراجعة</b><span>${revd} من ${all.length} شاهدًا تمت مراجعتها${st.done ? ` · راجعت الآن ${st.done}` : ''}</span></div>
        <button type="button" class="rr-x" id="rr-x" title="إغلاق (Esc)">✕</button>
        <div class="rr-prog"><i style="width:${all.length ? (100 * revd / all.length).toFixed(1) : 0}%"></i></div>
        <div class="rr-flt">
          <div class="rr-seg">${[['pending', `بانتظار المراجعة (${pend})`], ['returned', 'المعادة'], ['all', 'الكل']].map(([k, t]) => `<button type="button" data-mode="${k}" class="${st.mode === k ? 'on' : ''}">${t}</button>`).join('')}</div>
          ${domains.length > 1 ? `<div class="rr-seg">${[0, ...domains].map(d => `<button type="button" data-dom="${d}" class="${st.dom === d ? 'on' : ''}" ${d ? `style="--dc:${DCOL[d]}"` : ''}>${d ? 'المجال ' + d : 'كل المجالات'}</button>`).join('')}</div>` : ''}
          <select id="rr-ind"><option value="">كل المؤشرات</option>${inds.filter(x => !st.dom || x.domain_no === st.dom).map(x => { const n = all.filter(y => y.indicator_id === x.id && y.status === 'submitted').length; return `<option value="${x.id}" ${st.ind === x.id ? 'selected' : ''}>${esc(x.code)} · ${esc(x.text.slice(0, 50))}${n ? ` (${n})` : ''}</option>`; }).join('')}</select>
        </div>
      </header>
      ${!e ? `<div class="rr-empty"><div class="rr-done">✓</div><h3>${st.mode === 'pending' ? 'لا توجد شواهد بانتظار المراجعة هنا' : 'لا توجد شواهد في هذا التصنيف'}</h3><p>${pend ? `بقي ${pend} شاهدًا في مؤشرات أو مجالات أخرى.` : 'أنهيت مراجعة جميع شواهد الدرايف 🎉'}</p></div>` : `
      <div class="rr-body">
        <section class="rr-view">
          <div class="rr-file"><span class="rr-ext">${ICON[extOf(e)] || extOf(e).toUpperCase() || '📄'}</span><div><b>${esc(e.file_name)}</b><small>${esc(e.drive_path || '')}</small></div>
            <a href="https://drive.google.com/file/d/${encodeURIComponent(fileId(e))}/view" target="_blank" rel="noopener" title="فتح في الدرايف">↗</a></div>
          <iframe src="https://drive.google.com/file/d/${encodeURIComponent(fileId(e))}/preview" allow="autoplay"></iframe>
        </section>
        <aside class="rr-side">
          <div class="rr-ind" style="--dc:${DCOL[i.domain_no]}"><span class="rr-code">${esc(i.code)}</span><small>${esc(DOMAINS[i.domain_no])}</small><p>${esc(i.text)}</p>
            <div class="rr-indst"><span class="ok">${indOk} معتمد</span><span>${indPend} بانتظار</span></div>
            ${i.guide_drive_id ? `<a class="rr-guide" href="https://drive.google.com/file/d/${encodeURIComponent(i.guide_drive_id)}/view" target="_blank" rel="noopener">📘 ما يوضع في هذا المؤشر للتميز ↗</a>` : ''}</div>
          ${e.status !== 'submitted' ? `<div class="rr-cur st-${e.status}">الحالة الحالية: ${{ approved: 'معتمد', returned: 'معاد للتعديل', excluded: 'مستبعد' }[e.status] || e.status}${e.review_note ? ` — ${esc(e.review_note)}` : ''}</div>` : ''}
          ${reqs.length ? `<div class="rr-reqs"><h4>يغطي أي شاهد مطلوب؟ <span>اختياري</span></h4>${reqs.map(t => { const n = approvedOf(i, t); return `<button type="button" class="rr-req${st.label === t ? ' on' : ''}" data-req="${esc(t)}"><i>${n ? '✓' : ''}</i><span>${esc(t)}</span>${n ? `<em>${n}</em>` : ''}</button>`; }).join('')}</div>` : ''}
          <div class="rr-acts">
            <button type="button" class="rr-a ok" data-act="approve"><b>اعتماد</b></button>
            <button type="button" class="rr-a ret" data-act="return"><b>يحتاج تعديل</b></button>
            <button type="button" class="rr-a ex" data-act="exclude"><b>ليس شاهدًا / مكرر</b></button>
            <button type="button" class="rr-a mv" data-act="move"><b>نقل لمؤشر آخر</b></button>
          </div>
          <div class="rr-nav"><button type="button" id="rr-prev" ${st.pos ? '' : 'disabled'}>→ السابق</button><span>${st.pos + 1} / ${q.length}</span><button type="button" id="rr-next" ${st.pos < q.length - 1 ? '' : 'disabled'}>التالي ←</button></div>
          <p class="rr-hint">الاختصارات: A اعتماد · R تعديل · X استبعاد · M نقل · الأسهم للتنقل</p>
        </aside>
      </div>`}`;
    ov.querySelector('#rr-x').onclick = close;
    ov.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { st.mode = b.dataset.mode; st.pos = 0; st.label = null; draw(); });
    ov.querySelectorAll('[data-dom]').forEach(b => b.onclick = () => { st.dom = +b.dataset.dom; st.ind = ''; st.pos = 0; st.label = null; draw(); });
    const sel = ov.querySelector('#rr-ind'); if (sel) sel.onchange = () => { st.ind = sel.value; st.pos = 0; st.label = null; draw(); };
    if (!e) return;
    ov.querySelectorAll('[data-req]').forEach(b => b.onclick = () => { st.label = st.label === b.dataset.req ? '' : b.dataset.req; draw(); });
    ov.querySelectorAll('[data-act]').forEach(b => b.onclick = () => act(e, b.dataset.act));
    ov.querySelector('#rr-prev').onclick = () => { st.pos--; st.label = null; draw(); };
    ov.querySelector('#rr-next').onclick = () => { st.pos++; st.label = null; draw(); };
  }

  async function act(e, a, extra = {}) {
    if (a === 'return' && !extra.note) return ask('ما المطلوب تعديله؟', 'مثال: الشاهد بلا تاريخ أو توقيع، أضفه وأعد الرفع في الدرايف', note => act(e, 'return', { note }));
    if (a === 'move' && !extra.target) return pickInd(e, target => act(e, 'move', { target }));
    const btn = ov.querySelector(`[data-act="${a}"]`); if (btn) btn.classList.add('busy');
    const { data, error } = await sb.rpc('acc_drive_decide', { p_ev: e.id, p_action: a, p_note: extra.note || null, p_target: extra.target || null, p_label: a === 'approve' && st.label ? st.label : null });
    if (error) { if (btn) btn.classList.remove('busy'); flash(error.message, true); return; }
    if (a === 'exclude') { D.evs = D.evs.filter(x => x.id !== e.id); (D.excluded = D.excluded || []).push(data); }
    else Object.assign(e, data || {});
    st.done++; st.label = null;
    flash({ approve: 'اعتُمد ✓', return: 'أُعيد للتعديل', exclude: 'استُبعد', move: 'نُقل للمؤشر الجديد' }[a]);
    if (st.mode === 'all') st.pos++;
    draw();
  }

  function ask(title, ph, done) {
    const m = document.createElement('div'); m.className = 'rr-dlg';
    m.innerHTML = `<div><b>${esc(title)}</b><textarea rows="3" placeholder="${esc(ph)}"></textarea><footer><button type="button" class="x">إلغاء</button><button type="button" class="go">إرجاع بالملاحظة</button></footer></div>`;
    ov.appendChild(m);
    const ta = m.querySelector('textarea'); ta.focus();
    m.querySelector('.x').onclick = () => m.remove();
    m.querySelector('.go').onclick = () => { if (!ta.value.trim()) { ta.focus(); return; } m.remove(); done(ta.value.trim()); };
    ta.onkeydown = ev => { ev.stopPropagation(); if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) m.querySelector('.go').click(); if (ev.key === 'Escape') m.remove(); };
  }
  function pickInd(e, done) {
    const m = document.createElement('div'); m.className = 'rr-dlg';
    m.innerHTML = `<div><b>نقل الشاهد إلى مؤشر</b><input type="search" placeholder="ابحث برمز المؤشر أو نصه"><div class="rr-list">${D.inds.filter(x => x.id !== e.indicator_id && !x.not_applicable).map(x => `<button type="button" data-to="${x.id}" data-s="${esc(x.code + ' ' + x.text)}"><span class="rr-code" style="--dc:${DCOL[x.domain_no]}">${esc(x.code)}</span>${esc(x.text)}</button>`).join('')}</div><footer><button type="button" class="x">إلغاء</button></footer></div>`;
    ov.appendChild(m);
    const inp = m.querySelector('input'); inp.focus();
    inp.oninput = () => m.querySelectorAll('[data-to]').forEach(b => { b.style.display = b.dataset.s.includes(inp.value.trim()) ? '' : 'none'; });
    inp.onkeydown = ev => { ev.stopPropagation(); if (ev.key === 'Escape') m.remove(); };
    m.querySelector('.x').onclick = () => m.remove();
    m.querySelectorAll('[data-to]').forEach(b => b.onclick = () => { m.remove(); done(b.dataset.to); });
  }
  function flash(msg, bad) {
    const t = document.createElement('div'); t.className = 'rr-flash' + (bad ? ' bad' : ''); t.textContent = msg;
    ov.appendChild(t); setTimeout(() => t.remove(), 1400);
  }
  function keys(ev) {
    if (ov.querySelector('.rr-dlg') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    const k = ev.key.toLowerCase(), q = queue(), e = q[st.pos];
    if (k === 'escape') return close();
    if (!e) return;
    const map = { a: 'approve', 'ش': 'approve', r: 'return', 'ق': 'return', x: 'exclude', 'ء': 'exclude', m: 'move', 'ة': 'move' };
    if (map[k]) { ev.preventDefault(); act(e, map[k]); }
    else if (k === 'arrowleft' && st.pos < q.length - 1) { st.pos++; st.label = null; draw(); }
    else if (k === 'arrowright' && st.pos > 0) { st.pos--; st.label = null; draw(); }
  }
  document.addEventListener('keydown', keys);
  draw();
}
