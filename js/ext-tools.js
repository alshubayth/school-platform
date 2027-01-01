import { backToTiles } from './core.js';

/* =========================================================================
 * أداة مُدار (إضافة كروم): تنزيل آخر إصدار وخطوات التثبيت.
 * بيانات الإصدار في downloads/extension.json — عند إصدار جديد يُرفع الملف ويُحدَّث هذا الملف فقط.
 * الصفحة تعرف الإصدار المثبّت في المتصفح من جسر mudaar-site.js (السمة data-mudaar-ext أو رسالة ping).
 * ========================================================================= */

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cmpVer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; } return 0; };
const sizeTxt = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' م.ب' : Math.round(b / 1024) + ' ك.ب';
const dateTxt = iso => { try { return new Date(iso + 'T00:00:00').toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return iso; } };

const FEATURES = [
  { where: 'منصة مدرستي', items: ['فحص الجداول ومطابقتها مع مُدار', 'تسكين الطلاب في فصولهم', 'إسناد المواد للمعلمين', 'الطلاب غير النشطين', 'سجل دخول الطلاب', 'متابعة تحضير الحصص'] },
  { where: 'نظام نور', items: ['رصد الدرجات من Excel أو من مُدار',
    'رصد الاختبار النهائي من ملف المصحح الآلي مع تعبئة اللجنة الخاصة والغياب', 'نسخ عمود درجات من فترة إلى أخرى', 'إرسال نواقص الرصد إلى مُدار ورصدها بعد تعبئتها', 'بونص يُضاف للطلاب دون تجاوز حد العمود', 'حفظ كل درجات نور في قسم «نور» للتقارير', 'تصدير كشوف رصد المواد من نور في ملف PDF واحد', 'تعديل التقارير'] },
  { where: 'ون درايف', items: ['قراءة ملفات إنجاز المعلمين إلى مُدار'] },
];

const IC = {
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>',
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
};

let installed = null;
function listen() {
  window.addEventListener('message', e => {
    const d = e.data;
    if (e.source !== window || !d || d.from !== 'mudaar-ext' || d.type !== 'hello') return;
    if (installed !== d.version) { installed = d.version; paintStatus(); }
  });
  window.postMessage({ to: 'mudaar-ext', type: 'ping' }, location.origin);
}

let info = null;
function paintStatus() {
  const box = $('xt-status'); if (!box || !info) return;
  let cls, title, sub;
  if (!installed) { cls = 'none'; title = 'الأداة غير مثبّتة في هذا المتصفح'; sub = 'نزّل الملف واتبع خطوات التثبيت أدناه.'; }
  else if (cmpVer(installed, info.version) < 0) { cls = 'old'; title = `المثبّت لديك الإصدار ${esc(installed)}`; sub = `يتوفر إصدار أحدث (${esc(info.version)}). نزّله واستبدل به ملفات المجلد القديم، ثم اضغط «إعادة تحميل» على الإضافة.`; }
  else { cls = 'ok'; title = `المثبّت لديك هو آخر إصدار (${esc(installed)})`; sub = 'لا يلزمك أي تحديث.'; }
  box.className = 'xt-status xt-' + cls;
  box.innerHTML = `<span class="xt-dot"></span><div><b>${title}</b><small>${sub}</small></div>`;
}

export async function loadExtToolsModule() {
  const root = $('xt-root');
  const back = $('back-to-tiles-xt'); if (back) back.onclick = () => backToTiles();
  root.innerHTML = '<div class="xt-loading">جارٍ التحميل…</div>';
  try {
    const r = await fetch('downloads/extension.json?t=' + Date.now(), { cache: 'no-store' });
    info = await r.json();
  } catch (e) { root.innerHTML = '<div class="xt-loading">تعذّر قراءة بيانات الإصدار.</div>'; return; }
  const fileName = info.file.split('/').pop();
  root.innerHTML = `<div class="xt">
    <section class="xt-hero">
      <div class="xt-pack" aria-hidden="true">
        <div class="xt-pack-face"><span class="xt-pack-mark">مُدار</span><span class="xt-pack-ver">v${esc(info.version)}</span></div>
      </div>
      <div class="xt-hero-t">
        <span class="xt-kicker">إضافة متصفح كروم</span>
        <h3>أدوات مُدار</h3>
        <p>تعمل داخل منصة مدرستي ونظام نور، وتقرأ البيانات وترسلها إلى مُدار دون أن تعدّل شيئًا في المنصتين إلا بطلب منك.</p>
        <div class="xt-meta"><span>الإصدار <b>${esc(info.version)}</b></span><span>${dateTxt(info.date)}</span><span>${sizeTxt(info.size)}</span></div>
        <a class="xt-dl" href="${esc(info.file)}" download="${esc(fileName)}">${IC.down}<span>تنزيل آخر إصدار</span></a>
      </div>
    </section>
    <div id="xt-status" class="xt-status"></div>
    <div class="xt-cols">
      <section class="xt-card">
        <h4>التثبيت أول مرة</h4>
        <ol class="xt-steps">
          <li><b>فك ضغط الملف</b><span>في مجلد ثابت لا تحذفه، مثل «المستندات»؛ فالإضافة تعمل من هذا المجلد.</span></li>
          <li><b>افتح صفحة الإضافات</b><span>اكتب في شريط العنوان <code>chrome://extensions</code> <button type="button" class="xt-copy" data-copy="chrome://extensions" title="نسخ">${IC.copy}</button></span></li>
          <li><b>فعّل «وضع المطوّر»</b><span>من الزاوية العليا في صفحة الإضافات.</span></li>
          <li><b>«تحميل إضافة غير مضغوطة»</b><span>واختر المجلد الذي فككت فيه الملف، ثم ثبّت أيقونة مُدار في شريط الأدوات.</span></li>
        </ol>
      </section>
      <section class="xt-card">
        <h4>التحديث إلى إصدار أحدث</h4>
        <ol class="xt-steps xt-steps-alt">
          <li><b>نزّل الإصدار الجديد</b><span>من الزر أعلى الصفحة.</span></li>
          <li><b>استبدل الملفات</b><span>فك الضغط في المجلد القديم نفسه واستبدل ملفاته.</span></li>
          <li><b>أعد تحميل الإضافة</b><span>من صفحة الإضافات اضغط زر التحديث الدائري على أداة مُدار، ثم حدّث صفحات مدرستي ونور ومُدار المفتوحة.</span></li>
        </ol>
      </section>
    </div>
    <section class="xt-card xt-feat">
      <h4>ماذا تقدّم الأداة؟</h4>
      <div class="xt-feat-grid">${FEATURES.map(f => `<div class="xt-feat-col"><span class="xt-where">${esc(f.where)}</span>${f.items.map(i => `<span class="xt-chip">${IC.ok}${esc(i)}</span>`).join('')}</div>`).join('')}</div>
    </section>
  </div>`;
  root.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.classList.add('done'); setTimeout(() => b.classList.remove('done'), 1400); } catch (e) {}
  });
  const attr = document.documentElement.getAttribute('data-mudaar-ext');
  if (attr) installed = attr;
  paintStatus();
  listen();
}
