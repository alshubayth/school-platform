/* خريطة الجلوس داخل اللجنة: الباب على الجدار الأيمن أمام الصف الأول، والسبورة في منتصف الجدار الأمامي،
 * وكل عمود لمرحلة (ثالث، ثاني، أول) بالتناوب بدءًا من عمود الباب. */
const GR = ['first_intermediate', 'second_intermediate', 'third_intermediate'];
const GSHORT = { first_intermediate: 'أول', second_intermediate: 'ثاني', third_intermediate: 'ثالث' };
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// كل عمود لمرحلة واحدة، بدءًا من عمود الباب: ثالث، ثاني، أول، ثم يتكرر.
// يُملأ العمود من الأمام إلى الخلف بترتيب أرقام الجلوس، والمقاعد الفارغة في العمود غير المكتمل من جهة السبورة.
const COL_ORDER = ['third_intermediate', 'second_intermediate', 'first_intermediate'];
export function seatLayout(rows, cols = 6) {
  const C = Math.max(1, Math.min(12, cols || 6));
  const pools = new Map();
  rows.slice().sort((a, b) => (a.seat_number || 0) - (b.seat_number || 0)).forEach(r => {
    const g = (r.students && r.students.grade_level) || 'x';
    if (!pools.has(g)) pools.set(g, []);
    pools.get(g).push(r);
  });
  const order = [...COL_ORDER.filter(g => pools.has(g)), ...[...pools.keys()].filter(g => !COL_ORDER.includes(g))];
  const colGrade = Array.from({ length: C }, (_, c) => order.length ? order[c % order.length] : null);
  const nCols = g => colGrade.filter(x => x === g).length || 1;
  const R0 = Math.max(1, Math.ceil(rows.length / C));
  const need = Math.max(R0, ...order.map(g => Math.ceil(pools.get(g).length / nCols(g))));
  const R = need <= Math.max(R0, 7) ? need : Math.max(R0, 7);
  const grid = Array.from({ length: R }, () => Array(C).fill(null));
  // العمود غير المكتمل تبقى مقاعده الفارغة من جهة السبورة، ويبدأ طلابه بعدها بترتيب أرقام الجلوس
  for (let c = 0; c < C; c++) {
    const g = colGrade[c]; if (!g) continue;
    const take = pools.get(g).splice(0, R), start = R - take.length;
    take.forEach((row, i) => { grid[start + i][c] = { g, row }; });
  }
  // ما تبقّى (عند زيادة مرحلة عن أعمدتها) في أول المقاعد الفارغة من الأمام
  const rest = order.flatMap(g => pools.get(g).map(row => ({ g, row })));
  for (let r = 0; r < R && rest.length; r++) for (let c = 0; c < C && rest.length; c++) if (!grid[r][c]) grid[r][c] = rest.shift();
  let clash = 0;
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const x = grid[r][c]; if (x && c > 0 && grid[r][c - 1] && grid[r][c - 1].g === x.g) clash++; }
  return { grid, R, C, clash };
}

function deskHtml(cell) {
  if (!cell) return '<div class="sm-desk empty"></div>';
  const s = cell.row.students || {}, gi = GR.indexOf(cell.g);
  return `<div class="sm-desk g${gi + 1}"><b>${esc(cell.row.seat_number ?? '')}</b><span>${esc(String(s.full_name || '').split(' ').slice(0, 3).join(' '))}</span><i>${GSHORT[cell.g] || ''}</i></div>`;
}

export function seatMapInner({ title, location, rows, cols, year = '', semester = '' }) {
  const { grid, C } = seatLayout(rows, cols);
  const byG = GR.map(g => rows.filter(r => r.students && r.students.grade_level === g).length);
  return `<section class="sm-page">
    <header class="sm-head"><div><h1>${esc(title)}</h1><p>${esc([location, year, semester].filter(Boolean).join(' · '))}</p></div>
      <div class="sm-leg">${GR.map((g, i) => byG[i] ? `<span class="g${i + 1}">${GSHORT[g]} متوسط: ${byG[i]}</span>` : '').join('')}<span class="tot">المجموع: ${rows.length}</span></div></header>
    <div class="sm-room">
      <div class="sm-board">السبورة</div>
      <div class="sm-door">الباب</div>
      <div class="sm-grid" style="grid-template-columns:repeat(${C},1fr)">${grid.map(row => row.map(deskHtml).join('')).join('')}</div>
    </div>
    <footer class="sm-foot"><span>الملاحظ: ____________________</span><span>التوقيع: ____________</span></footer>
  </section>`;
}

export const SEAT_PRINT_CSS = `
  @page{ size:A4 landscape; margin:8mm; }
  *{ box-sizing:border-box; }
  body{ margin:0; font-family:Tahoma, Arial, sans-serif; color:#13254A; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .sm-page{ page-break-after:always; padding:4mm; } .sm-page:last-child{ page-break-after:auto; }
  .sm-head{ display:flex; justify-content:space-between; align-items:flex-end; gap:10px; border-bottom:2px solid #13254A; padding-bottom:6px; }
  .sm-head h1{ margin:0; font-size:22px; } .sm-head p{ margin:2px 0 0; font-size:12px; color:#4A5872; }
  .sm-leg{ display:flex; gap:6px; flex-wrap:wrap; font-size:11px; font-weight:700; }
  .sm-leg span{ padding:3px 9px; border-radius:99px; border:1px solid #CBD3E1; } .sm-leg .tot{ background:#13254A; color:#fff; border-color:#13254A; }
  .sm-room{ position:relative; margin-top:8px; border:2px solid #13254A; border-radius:8px; padding:0 44px 10px 10px; }
  .sm-door{ position:absolute; right:-2px; top:-2px; width:40px; height:96px; background:#FAEEDA; border:2px solid #854F0B; border-radius:0 8px 0 4px; color:#633806; font-weight:800; font-size:12px; display:flex; align-items:center; justify-content:center; font-size:11px; line-height:1.2; text-align:center; }
  .sm-board{ margin:-2px auto 12px; width:45%; text-align:center; font-weight:800; font-size:12px; letter-spacing:2px; padding:5px; border-radius:0 0 6px 6px; background:#13254A; color:#fff; }
  .sm-grid{ display:grid; gap:6px; direction:rtl; }
  .sm-desk{ border:1.5px solid #13254A; border-radius:8px; padding:5px 6px 4px; min-height:54px; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; position:relative; }
  .sm-desk.empty{ border-style:dashed; border-color:#CBD3E1; }
  .sm-desk b{ font-size:17px; line-height:1.1; } .sm-desk span{ font-size:10.5px; line-height:1.3; }
  .sm-desk i{ position:absolute; top:3px; left:5px; font-style:normal; font-size:9px; font-weight:800; }
  .g1{ background:#E3F4EC; } .g2{ background:#E3ECFA; } .g3{ background:#F1E6FA; }
  .sm-foot{ display:flex; justify-content:space-between; margin-top:10px; font-size:13px; font-weight:700; }
`;

export function printSeatMaps(pages, title = 'خرائط الجلوس') {
  const w = window.open('', '_blank');
  if (!w) { alert('اسمح بالنوافذ المنبثقة للطباعة'); return; }
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${SEAT_PRINT_CSS}</style></head><body>${pages.join('')}</body></html>`);
  w.document.close();
  setTimeout(() => w.print(), 300);
}
