/* ملصقات اعتزاز: ملصقات الطلاب بهوية حملة «يا مال العز»
   ورقة A4 مقاس 14 (97.5×40.2مم، عمودان × 7 صفوف). الأصول في مجلد etizaz/ */
import { ASSET_VERSION } from './core.js';

// أبعاد الورقة بالمليمتر: هامش يسار، هامش علوي، عرض، ارتفاع، الفراغ بين العمودين، امتداد اللون خارج الحافة
const SHEET = { left: 6.5, top: 7.8, w: 97.5, h: 40.2, gap: 2, bleed: 0.8, perPage: 14 };
const GRADES = {
  first_intermediate: ['الأول المتوسط', '#2f5496'],
  second_intermediate: ['الثاني المتوسط', '#2e7434'],
  third_intermediate: ['الثالث المتوسط', '#946400'],
};
const SPECIAL_COLOR = '#b3261e';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cleanName = s => String(s || '').trim().replace(/\s+/g, ' ');

function labelHtml(r, i, asset) {
  const [grade, color] = GRADES[r.grade_level] || [r.grade_label || '', '#143b3a'];
  const main = r.special ? SPECIAL_COLOR : color;
  // العمود الأيمن أولًا
  const left = (i % 2 === 0 ? SHEET.left + SHEET.w + SHEET.gap : SHEET.left) - SHEET.bleed;
  const top = SHEET.top + Math.floor(i / 2) * SHEET.h;
  return `<div class="l" style="left:${left.toFixed(2)}mm;top:${top.toFixed(2)}mm">
    <img class="ph" src="${asset('panorama.jpg')}" alt=""><img class="rc" src="${asset('rcjy.svg')}" alt=""><img class="ya" src="${asset('yamal.svg')}" alt="">
    <div class="bar" style="background:${main}"></div>
    <div class="t"><div class="n">${esc(cleanName(r.full_name))}</div><div class="i"><span class="g" style="background:${color}">${esc(grade)}</span><span class="d">${esc(r.national_id)}</span></div></div>
    <div class="cm"><div class="k">لجنة رقم</div><div class="v">${esc(r.committee)}</div></div>
    <div class="s" style="background:${main}"><div class="k">رقم الجلوس</div><div class="v">${esc(r.seat_number)}</div></div>
  </div>`;
}

function css(asset) {
  const faces = [500, 600, 700].map(w => ['arabic', 'latin'].map(s =>
    `@font-face{font-family:'Readex Pro';font-weight:${w};src:url('${asset(`readex-${s}-${w}.woff2`)}') format('woff2');unicode-range:${s === 'arabic' ? 'U+0600-06FF,U+200C-200F,U+FB50-FDFF,U+FE70-FEFF' : 'U+0000-00FF,U+2013'}}`).join('')).join('');
  return `${faces}
  @page{size:A4 portrait;margin:0}
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  html,body{margin:0;padding:0;background:#fff}
  body{font-family:'Readex Pro',Tahoma,Arial,sans-serif;font-weight:500}
  .pg{position:relative;width:210mm;height:297mm;margin:0 auto;overflow:hidden;color:#143b3a;break-after:page;break-inside:avoid}
  .pg:last-child{break-after:auto}
  .l{position:absolute;width:${SHEET.w + 2 * SHEET.bleed}mm;height:${SHEET.h}mm;overflow:hidden;background:#fff}
  .l>*{position:absolute}
  .ph{left:0;top:0;width:100%;height:21.8mm;object-fit:cover;object-position:50% 0}
  .rc{right:4mm;top:3.2mm;width:24mm}.ya{left:4mm;top:2.8mm;width:9.6mm}
  .bar{left:0;top:21.6mm;width:100%;height:1mm}
  .t{right:4mm;top:23.1mm;width:54mm;height:14.6mm;display:flex;flex-direction:column;justify-content:center}
  .n{font-size:13.5px;font-weight:700;line-height:20px;height:20px;white-space:nowrap;width:max-content}
  .i{display:flex;align-items:center;gap:2.2mm;margin-top:1.6mm}
  .g{color:#fff;font-size:11.5px;font-weight:600;line-height:1.3;padding:.5mm 2.2mm .8mm;border-radius:1.4mm;white-space:nowrap}
  .d{font-size:14px;font-weight:700;color:#00737f;line-height:1.3}
  .cm,.s{top:22.6mm;height:17.6mm;text-align:center;padding-top:1.1mm}
  .cm{left:24mm;width:16.4mm}.s{left:0;width:24mm;color:#fff}
  .k{font-size:11.5px;font-weight:500;line-height:1.35}.v{font-size:30px;font-weight:700;line-height:1.15}
  @media screen{body{background:#e8edec}.pg{background:#fff;margin:12px auto;box-shadow:0 1px 8px rgba(0,0,0,.18)}}`;
}

// الاسم في سطر واحد دائمًا: يصغر الخط بقدر الحاجة فقط
function fitNames(doc) {
  doc.querySelectorAll('.n').forEach(e => {
    const max = e.parentElement.clientWidth;
    let f = 13.5;
    while (e.getBoundingClientRect().width > max && f > 6) { f -= 0.1; e.style.fontSize = f.toFixed(1) + 'px'; }
  });
}

/* win: نافذة فُتحت من ضغطة المستخدم نفسها (حتى لا يمنعها المتصفح)
   rows: { full_name, national_id, grade_level, grade_label, seat_number, committee, special } مرتبة حسب اللجنة ثم الجلوس */
export async function printEtizazLabels(win, rows) {
  const asset = f => new URL(`etizaz/${f}?v=${ASSET_VERSION}`, location.href).href;
  const pages = [];
  let key = null, page = null;
  rows.forEach(r => { // كل لجنة تبدأ بورقة جديدة
    if (r.committee !== key || page.length >= SHEET.perPage) { page = []; pages.push(page); key = r.committee; }
    page.push(r);
  });
  const doc = win.document;
  doc.open();
  doc.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>ملصقات اعتزاز</title><style>${css(asset)}</style></head><body>${
    pages.map(p => `<div class="pg">${p.map((r, i) => labelHtml(r, i, asset)).join('')}</div>`).join('')}</body></html>`);
  doc.close();
  // انتظار الخط والصور، بمهلة قصوى حتى لا تتوقف الطباعة إذا تعثر التحميل
  const within = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise(r => setTimeout(r, ms))]);
  await within(Promise.all([500, 600, 700].map(w => doc.fonts.load(`${w} 14px 'Readex Pro'`, 'لجنة 25'))), 8000);
  await within(Promise.all([...doc.images].map(im => (im.complete ? null : new Promise(r => { im.onload = im.onerror = r; })))), 15000);
  if (win.closed) return;
  fitNames(doc);
  setTimeout(() => { if (!win.closed) { win.focus(); win.print(); } }, 300);
}
