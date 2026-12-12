import { sb } from './core.js';

/* تحميل كل شواهد الاعتماد في ملف ZIP بتقسيم مجلدات المنصة:
 *   المجال ← المعيار ← المؤشر ← الشواهد
 * الشاهد المشترك يُنسخ في مجلد كل مؤشر مرتبط به. النماذج الإلكترونية غير الموقّعة (بلا ملف) تُسرد في ملف نصي. */

const BUCKET = 'acc-evidence';
const DOMAINS = { 1: 'الإدارة المدرسية', 2: 'التعليم والتعلم', 3: 'نواتج التعلم', 4: 'البيئة المدرسية' };
const clean = (s, n = 70) => {
  let t = String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');
  if (t.length > n) t = t.slice(0, n).trim() + '…';
  return t || 'بدون اسم';
};
const extOf = (e) => { const m = String(e.file_name || e.storage_path || '').match(/\.([A-Za-z0-9]{1,6})$/); return m ? '.' + m[1].toLowerCase() : ''; };

let jszipP = null;
const loadJSZip = () => jszipP || (jszipP = new Promise((ok, no) => {
  if (window.JSZip) return ok(window.JSZip);
  const s = document.createElement('script'); s.src = '/vendor/jszip/jszip.min.js';
  s.onload = () => ok(window.JSZip); s.onerror = () => { jszipP = null; no(new Error('تعذّر تحميل مكتبة الضغط')); };
  document.head.appendChild(s);
}));

export async function downloadAllEvidence({ inds, evs, schoolName = 'المدرسة' }) {
  const ov = document.createElement('div');
  ov.className = 'acx-dl-ov';
  ov.innerHTML = `<div class="acx-dl"><b>تجهيز الشواهد للتحميل</b><span id="acx-dl-t">جارٍ التحضير...</span><div class="acx-dl-bar"><i id="acx-dl-i"></i></div><button type="button" id="acx-dl-x">إلغاء</button></div>`;
  document.body.appendChild(ov);
  let cancelled = false;
  ov.querySelector('#acx-dl-x').onclick = () => { cancelled = true; ov.remove(); };
  const setP = (t, p) => { const a = ov.querySelector('#acx-dl-t'), b = ov.querySelector('#acx-dl-i'); if (a) a.textContent = t; if (b && p != null) b.style.width = Math.round(p * 100) + '%'; };

  try {
    const JSZip = await loadJSZip();
    const zip = new JSZip();
    const root = zip.folder(clean(`شواهد الاعتماد - ${schoolName}`, 40));
    const byId = new Map(inds.map(i => [i.id, i]));
    const folderOf = i => {
      const dom = `المجال ${i.domain_no} - ${DOMAINS[i.domain_no] || ''}`;
      const std = clean(`المعيار - ${i.standard || 'غير محدد'}`, 45);
      const ind = clean(`${i.code} ${i.text || ''}`, 55);
      return root.folder(clean(dom, 60)).folder(std).folder(ind);
    };
    const files = evs.filter(e => e.storage_path);
    const noFile = evs.filter(e => !e.storage_path);
    const used = new Map(); // اسم فريد داخل كل مجلد
    const uniq = (folderKey, name) => { const k = folderKey + '/' + name; const n = (used.get(k) || 0) + 1; used.set(k, n); if (n === 1) return name; const i = name.lastIndexOf('.'); return i > 0 ? `${name.slice(0, i)} (${n})${name.slice(i)}` : `${name} (${n})`; };
    const failed = [];
    let done = 0;
    const queue = files.slice();
    const worker = async () => {
      while (queue.length && !cancelled) {
        const e = queue.shift();
        const { data, error } = await sb.storage.from(BUCKET).download(e.storage_path);
        done++;
        setP(`تنزيل الشواهد ${done} من ${files.length}`, done / files.length * 0.9);
        const owners = [e.indicator_id, ...(e.linked_ids || [])].map(id => byId.get(id)).filter(Boolean);
        if (error || !data) { failed.push(`${owners[0] ? owners[0].code : ''} — ${e.ev_label || e.title || e.file_name}: ${error ? error.message : 'لا توجد بيانات'}`); continue; }
        const label = clean(e.ev_label || e.title || 'شاهد', 45);
        const orig = clean(String(e.file_name || '').replace(/\.[^.]+$/, ''), 35);
        const base = label === orig || !orig || orig === 'بدون اسم' ? label : `${label} - ${orig}`;
        const name = base + (extOf(e) || (e.form_no ? '.pdf' : ''));
        owners.forEach(i => { const f = folderOf(i); f.file(uniq(i.id, name), data); });
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (cancelled) return;

    const lines = [];
    if (noFile.length) {
      lines.push('شواهد بلا ملف (نماذج إلكترونية غير موقّعة أو روابط):', '');
      noFile.forEach(e => { const i = byId.get(e.indicator_id); lines.push(`- ${i ? i.code : ''} | ${e.ev_label || e.title || ''}${e.kind === 'link' && e.url ? ' | ' + e.url : e.kind === 'drive' && e.drive_id ? ' | https://drive.google.com/file/d/' + String(e.drive_id).split(':')[0] + '/view' : e.kind === 'form' ? ' | نموذج إلكتروني (افتحه من المنصة وصدّره PDF)' : ''}`); });
      lines.push('');
    }
    if (failed.length) { lines.push('شواهد تعذّر تنزيلها:', '', ...failed.map(f => '- ' + f)); }
    if (lines.length) root.file('ملاحظات التحميل.txt', '﻿' + lines.join('\r\n'));

    setP('ضغط الملف...', 0.92);
    const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' }, m => setP(`ضغط الملف ${Math.round(m.percent)}٪`, 0.92 + m.percent / 100 * 0.08));
    if (cancelled) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    a.download = `شواهد الاعتماد - ${clean(schoolName, 50)} - ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.zip`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    setP(`تم التحميل: ${files.length - failed.length} ملفًا${failed.length ? ` (تعذّر ${failed.length})` : ''}`, 1);
    const x = ov.querySelector('#acx-dl-x'); if (x) { x.textContent = 'إغلاق'; x.onclick = () => ov.remove(); }
  } catch (err) {
    setP('تعذّر التحميل: ' + (err.message || err), null);
    const x = ov.querySelector('#acx-dl-x'); if (x) { x.textContent = 'إغلاق'; x.onclick = () => ov.remove(); }
  }
}
