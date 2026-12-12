/* مكتبة الصور: أرشيف الصور في الدرايف مرتب حسب الفعالية، ويمكن تحويل أي صورة (أو عدة صور) إلى شاهد لمؤشر */
import { sb, currentSchoolId, readScopedBySchool } from './core.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const thumb = (id, w = 400) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${w}`;
const isVideo = m => /^(mp4|mov|avi|m4v|3gp|wmv|mkv)$/i.test(m.ext || '');

export async function openMediaLibrary({ D, cardOf, DCOL, canUse, onClose }) {
  const ov = document.createElement('div');
  ov.className = 'ml';
  ov.innerHTML = '<div class="tx-loading" style="margin:auto"><span></span><span></span><span></span></div>';
  document.body.appendChild(ov);
  document.body.style.overflow = 'hidden';
  let changed = false;
  const close = () => { document.removeEventListener('keydown', esc_); ov.remove(); document.body.style.overflow = ''; if (changed && onClose) onClose(); };
  const esc_ = ev => { if (ev.key === 'Escape' && !ov.querySelector('.ml-lb')) close(); };
  document.addEventListener('keydown', esc_);
  const { data, error } = await readScopedBySchool(sc => { let q = sb.from('acc_media').select('id, drive_id, name, folder, ext, missing').eq('missing', false); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q.order('folder').order('name').limit(5000); });
  if (error) { ov.innerHTML = `<div class="ml-empty"><b>تعذر التحميل</b><span>${esc(error.message)}</span><button type="button" class="acx-btn" id="ml-x">إغلاق</button></div>`; ov.querySelector('#ml-x').onclick = close; return; }
  const items = data || [];
  const top = m => String(m.folder || 'عام').split(' / ')[0];
  const events = [...new Set(items.map(top))];
  const usable = D.inds.filter(i => !i.not_applicable && canUse(i));
  const usedIn = m => D.evs.filter(e => String(e.drive_id || '').startsWith(m.drive_id + ':')).map(e => (D.inds.find(i => i.id === e.indicator_id) || {}).code).filter(Boolean);
  const st = { ev: '', q: '', sel: new Set() };

  function draw() {
    const list = items.filter(m => (!st.ev || top(m) === st.ev) && (!st.q || (m.name + ' ' + m.folder).includes(st.q)));
    const scroll = ov.querySelector('.ml-grid') ? ov.querySelector('.ml-grid').scrollTop : 0;
    ov.innerHTML = `
      <header class="ml-top"><div><b>مكتبة الصور</b><span>${items.length} صورة ومقطعًا من أرشيف الدرايف · اختر صورة واجعلها شاهدًا لأي مؤشر</span></div>
        <input type="search" id="ml-q" placeholder="ابحث باسم الصورة أو الفعالية" value="${esc(st.q)}">
        <button type="button" class="rr-x" id="ml-x">✕</button></header>
      <div class="ml-body">
        <nav class="ml-evs"><button type="button" data-ev="" class="${!st.ev ? 'on' : ''}"><span>كل الفعاليات</span><em>${items.length}</em></button>
          ${events.map(e => `<button type="button" data-ev="${esc(e)}" class="${st.ev === e ? 'on' : ''}"><span>${esc(e)}</span><em>${items.filter(m => top(m) === e).length}</em></button>`).join('')}</nav>
        <div class="ml-grid">${list.length ? list.map(m => { const u = usedIn(m); return `<div class="ml-it${st.sel.has(m.id) ? ' sel' : ''}" data-id="${m.id}">
          <img loading="lazy" src="${thumb(m.drive_id)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ml-ph',textContent:'${isVideo(m) ? '▶' : '🖼'}'}))">
          ${isVideo(m) ? '<i class="ml-vid">▶</i>' : ''}
          <button type="button" class="ml-ck" data-ck="${m.id}" title="تحديد">${st.sel.has(m.id) ? '✓' : ''}</button>
          ${u.length ? `<span class="ml-used" title="مستخدمة في: ${esc(u.join('، '))}">شاهد في ${esc(u.join('، '))}</span>` : ''}
          <small>${esc(m.folder.split(' / ').slice(1).join(' / ') || m.name)}</small></div>`; }).join('') : '<div class="ml-empty"><b>لا توجد صور</b><span>شغّل «مزامنة الدرايف» لجلب أرشيف الصور.</span></div>'}</div>
      </div>
      ${st.sel.size ? `<div class="ml-bar"><b>${st.sel.size} محددة</b><button type="button" class="acx-btn" id="ml-use">استخدامها شاهدًا لمؤشر</button><button type="button" class="ml-link" id="ml-clr">إلغاء التحديد</button></div>` : ''}`;
    const g = ov.querySelector('.ml-grid'); if (g) g.scrollTop = scroll;
    ov.querySelector('#ml-x').onclick = close;
    const qi = ov.querySelector('#ml-q');
    qi.oninput = () => { st.q = qi.value.trim(); const pos = qi.selectionStart; draw(); const n = ov.querySelector('#ml-q'); n.focus(); n.setSelectionRange(pos, pos); };
    ov.querySelectorAll('[data-ev]').forEach(b => b.onclick = () => { st.ev = b.dataset.ev; draw(); ov.querySelector('.ml-grid').scrollTop = 0; });
    ov.querySelectorAll('[data-ck]').forEach(b => b.onclick = ev => { ev.stopPropagation(); const id = b.dataset.ck; if (st.sel.has(id)) st.sel.delete(id); else st.sel.add(id); draw(); });
    ov.querySelectorAll('.ml-it').forEach(b => b.onclick = () => light(items.find(m => m.id === b.dataset.id), list));
    const use = ov.querySelector('#ml-use'); if (use) use.onclick = () => useDlg(items.filter(m => st.sel.has(m.id)));
    const clr = ov.querySelector('#ml-clr'); if (clr) clr.onclick = () => { st.sel.clear(); draw(); };
  }

  function light(m, list) {
    ov.querySelector('.ml-lb')?.remove();
    const k = list.indexOf(m);
    const lb = document.createElement('div'); lb.className = 'ml-lb';
    lb.innerHTML = `<div class="ml-lb-in">
      <div class="ml-lb-v">${isVideo(m) ? `<iframe src="https://drive.google.com/file/d/${encodeURIComponent(m.drive_id)}/preview" allow="autoplay"></iframe>` : `<img src="${thumb(m.drive_id, 1600)}" alt="">`}</div>
      <aside><b>${esc(m.name)}</b><small>${esc(m.folder)}</small>
        ${usedIn(m).length ? `<p class="ml-u">شاهد في: ${esc(usedIn(m).join('، '))}</p>` : ''}
        <button type="button" class="acx-btn" id="lb-use">استخدامها شاهدًا لمؤشر</button>
        <a class="ml-link" href="https://drive.google.com/file/d/${encodeURIComponent(m.drive_id)}/view" target="_blank" rel="noopener">فتح في الدرايف ↗</a>
        <div class="ml-lb-nav"><button type="button" id="lb-p" ${k > 0 ? '' : 'disabled'}>→</button><span>${k + 1} / ${list.length}</span><button type="button" id="lb-n" ${k < list.length - 1 ? '' : 'disabled'}>←</button></div>
      </aside><button type="button" class="rr-x" id="lb-x">✕</button></div>`;
    ov.appendChild(lb);
    const go = d => { const n = list[k + d]; if (n) light(n, list); };
    const kh = ev => { if (ev.key === 'Escape') { done(); } else if (ev.key === 'ArrowLeft') go(1); else if (ev.key === 'ArrowRight') go(-1); };
    const done = () => { document.removeEventListener('keydown', kh); lb.remove(); };
    document.addEventListener('keydown', kh);
    lb.querySelector('#lb-x').onclick = done;
    lb.onclick = ev => { if (ev.target === lb) done(); };
    lb.querySelector('#lb-p').onclick = () => { done(); go(-1); };
    lb.querySelector('#lb-n').onclick = () => { done(); go(1); };
    lb.querySelector('#lb-use').onclick = () => { done(); useDlg([m]); };
  }

  function useDlg(ms) {
    const dlg = document.createElement('div'); dlg.className = 'rr-dlg';
    dlg.innerHTML = `<div><b>${ms.length === 1 ? 'استخدام الصورة شاهدًا' : `استخدام ${ms.length} صور شاهدًا`}</b>
      <input type="search" placeholder="ابحث برمز المؤشر أو نصه">
      <div class="rr-list">${usable.map(i => `<button type="button" data-to="${i.id}" data-s="${esc(i.code + ' ' + i.text)}"><span class="rr-code" style="--dc:${DCOL[i.domain_no]}">${esc(i.code)}</span>${esc(i.text)}</button>`).join('') || '<p>لا توجد مؤشرات مسندة إليك</p>'}</div>
      <footer><button type="button" class="x">إلغاء</button></footer></div>`;
    ov.appendChild(dlg);
    const inp = dlg.querySelector('input'); inp.focus();
    inp.oninput = () => dlg.querySelectorAll('[data-to]').forEach(b => { b.style.display = b.dataset.s.includes(inp.value.trim()) ? '' : 'none'; });
    dlg.querySelector('.x').onclick = () => dlg.remove();
    dlg.querySelectorAll('[data-to]').forEach(b => b.onclick = () => {
      const ind = D.inds.find(i => i.id === b.dataset.to), reqs = (cardOf(ind).ev || []);
      dlg.firstElementChild.innerHTML = `<b><span class="rr-code" style="--dc:${DCOL[ind.domain_no]}">${esc(ind.code)}</span> أي شاهد مطلوب تغطيه؟</b>
        <div class="rr-list">${reqs.map((t, k) => `<button type="button" data-l="${k}">${esc(t)}</button>`).join('')}<button type="button" data-l="-1"><i>بدون تحديد</i></button></div>
        <footer><span class="ml-err"></span><button type="button" class="x">إلغاء</button></footer>`;
      dlg.querySelector('.x').onclick = () => dlg.remove();
      dlg.querySelectorAll('[data-l]').forEach(x => x.onclick = async () => {
        const label = +x.dataset.l >= 0 ? reqs[+x.dataset.l] : null;
        dlg.querySelectorAll('button').forEach(y => { y.disabled = true; });
        for (const m of ms) {
          const { data: ev, error } = await sb.rpc('acc_media_use', { p_media: m.id, p_ind: ind.id, p_label: label });
          if (error) { dlg.querySelector('.ml-err').textContent = error.message; return; }
          D.evs.push(ev); changed = true;
        }
        dlg.remove(); st.sel.clear(); draw();
        const t = document.createElement('div'); t.className = 'rr-flash'; t.textContent = `أُضيف ${ms.length === 1 ? 'شاهد' : ms.length + ' شواهد'} إلى ${ind.code} ✓`; ov.appendChild(t); setTimeout(() => t.remove(), 1800);
      });
    });
  }
  draw();
}
