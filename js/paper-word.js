/* =========================================================================
 * تصدير ورقة الأسئلة ونموذج الإجابة إلى Word (.docx) للتعديل
 * - النص والخيارات قابلة للتعديل، والمعادلات تُكتب معادلات Word حقيقية (OMML)
 * - الصور تُضمَّن بمقاسها في الورقة
 * - الباركود وشبكة التظليل وترتيب النماذج لا تُصدَّر (مرتبطة بكل طالب)
 * المكتبة: docx (MIT) محمّلة عند الطلب من /vendor/docx
 * ========================================================================= */
const LIB = '/vendor/docx/docx.iife.js';
let libP = null;
export function loadDocx() {
  if (window.docx) return Promise.resolve(window.docx);
  if (!libP) {
    libP = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = LIB; s.async = true;
      s.onload = () => (window.docx ? res(window.docx) : rej(new Error('docx')));
      s.onerror = () => { libP = null; rej(new Error('تعذّر تحميل مكتبة Word')); };
      (document.head || document.documentElement).appendChild(s);
    });
  }
  return libP;
}

/* ---------- LaTeX مبسّط ← معادلة Word ---------- */
const SYM = { times: '×', div: '÷', pm: '±', mp: '∓', ne: '≠', neq: '≠', approx: '≈', le: '≤', leq: '≤', ge: '≥', geq: '≥', pi: 'π', infty: '∞', circ: '°', degree: '°', cdot: '·',
  alpha: 'α', beta: 'β', theta: 'θ', lambda: 'λ', mu: 'μ', sigma: 'σ', Delta: 'Δ', delta: 'δ', angle: '∠', triangle: '△', perp: '⊥', parallel: '∥', to: '→', rightarrow: '→', leftarrow: '←',
  in: '∈', notin: '∉', subset: '⊂', cup: '∪', cap: '∩', emptyset: '∅', therefore: '∴', percent: '%', '%': '%', '{': '{', '}': '}', ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ', quad: '  ', qquad: '    ' };
function parseLatex(src) {
  const s = String(src || ''); let i = 0;
  const node = () => {
    // يعيد عقدة واحدة: {g:[...]} مجموعة، {c:'frac',a:[],b:[]}، {t:'x'}
    const ch = s[i];
    if (ch === '{') { i++; const g = seq('}'); i++; return { g }; }
    if (ch === '\\') {
      i++; let name = '';
      if (/[A-Za-z]/.test(s[i] || '')) { while (/[A-Za-z]/.test(s[i] || '')) name += s[i++]; } else name = s[i++] || '';
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') { skipWs(); const a = arg(); skipWs(); const b = arg(); return { c: 'frac', a, b }; }
      if (name === 'sqrt') { skipWs(); let deg = null; if (s[i] === '[') { i++; deg = seq(']'); i++; } skipWs(); return { c: 'sqrt', a: arg(), deg }; }
      if (name === 'text' || name === 'mathrm' || name === 'textbf' || name === 'operatorname') { skipWs(); return { g: arg(), plain: true }; }
      if (name === 'left' || name === 'right' || name === 'big' || name === 'Big' || name === 'bigl' || name === 'bigr') { const d = s[i] === '\\' ? (i++, s[i++]) : s[i++]; return { t: d === '.' ? '' : d || '' }; }
      if (name === 'overline' || name === 'vec' || name === 'overrightarrow') { skipWs(); return { g: arg() }; }
      if (SYM[name] != null) return { t: SYM[name] };
      return { t: name };
    }
    i++; return { t: ch };
  };
  const skipWs = () => { while (s[i] === ' ') i++; };
  const arg = () => { skipWs(); const n = node(); return n.g ? n.g : [n]; };
  const seq = (end) => {
    const out = [];
    while (i < s.length && s[i] !== end) {
      if (s[i] === '^' || s[i] === '_') {
        const kind = s[i++]; const a = arg(); const base = out.length ? out.pop() : { t: '' };
        if (base.c === 'scr') { base[kind === '^' ? 'sup' : 'sub'] = a; out.push(base); }
        else out.push({ c: 'scr', base: [base], [kind === '^' ? 'sup' : 'sub']: a });
        continue;
      }
      out.push(node());
    }
    return out;
  };
  return seq(null);
}
function mathKids(D, nodes, dg = x => x) {
  const out = []; let buf = '';
  const flush = () => { if (buf) { out.push(new D.MathRun(dg(buf))); buf = ''; } };
  for (const n of nodes) {
    if (n.t != null) { buf += n.t; continue; }
    if (n.g) { if (n.plain) buf += flat(n.g); else { flush(); out.push(...mathKids(D, n.g, dg)); } continue; }
    flush();
    if (n.c === 'frac') out.push(new D.MathFraction({ numerator: mathKids(D, n.a, dg), denominator: mathKids(D, n.b, dg) }));
    else if (n.c === 'sqrt') out.push(new D.MathRadical({ children: mathKids(D, n.a, dg), ...(n.deg ? { degree: mathKids(D, n.deg, dg) } : {}) }));
    else if (n.c === 'scr') {
      const base = mathKids(D, n.base, dg);
      if (n.sup && n.sub) out.push(new D.MathSubSuperScript({ children: base, subScript: mathKids(D, n.sub, dg), superScript: mathKids(D, n.sup, dg) }));
      else if (n.sup) out.push(new D.MathSuperScript({ children: base, superScript: mathKids(D, n.sup, dg) }));
      else out.push(new D.MathSubScript({ children: base, subScript: mathKids(D, n.sub, dg) }));
    }
  }
  flush();
  return out.length ? out : [new D.MathRun('')];
}
const flat = nodes => nodes.map(n => (n.t != null ? n.t : n.g ? flat(n.g) : n.c === 'frac' ? `(${flat(n.a)})/(${flat(n.b)})` : n.c === 'sqrt' ? `√(${flat(n.a)})` : n.c === 'scr' ? flat(n.base) + (n.sub ? '_' + flat(n.sub) : '') + (n.sup ? '^' + flat(n.sup) : '') : '')).join('');

// الصيغة القديمة بين علامتي $: {أ}/{ب} أو 3/4 كسر، س^2 أس، س_1 دليل، √{…} جذر ← LaTeX
function oldToLatex(seg) {
  return String(seg)
    .replace(/√\{([^{}]*)\}|√\(([^()]*)\)/g, (_, a, b) => `\\sqrt{${a != null ? a : b}}`)
    .replace(/\{([^{}]*)\}\s*\/\s*\{([^{}]*)\}/g, '\\frac{$1}{$2}')
    .replace(/([0-9A-Za-z\u0660-\u0669\u0621-\u064A.]+)\/([0-9A-Za-z\u0660-\u0669\u0621-\u064A.]+)/g, '\\frac{$1}{$2}');
}
// نص فيه معادلات ← أجزاء: نص عادي أو معادلة
function segments(text) {
  const str = String(text == null ? '' : text);
  if (/\\\(/.test(str)) {
    const out = [], re = /\\\(([\s\S]*?)\\\)/g; let last = 0, m;
    while ((m = re.exec(str))) { if (m.index > last) out.push({ t: str.slice(last, m.index) }); out.push({ eq: m[1] }); last = re.lastIndex; }
    if (last < str.length) out.push({ t: str.slice(last) });
    return out;
  }
  const parts = str.split('$');
  if (parts.length >= 3 && parts.length % 2 === 1) return parts.map((x, k) => (k % 2 ? { eq: oldToLatex(x) } : { t: x })).filter(x => x.eq != null || x.t);
  return [{ t: str }];
}

/* ---------- الصور ---------- */
async function toPng(src) {
  // كل الصور (حتى JPEG والشعار) تمر بلوحة رسم فتصبح PNG بأبعاد معروفة
  const im = new Image(); im.crossOrigin = 'anonymous';
  await new Promise((res, rej) => { im.onload = res; im.onerror = () => rej(new Error('img')); im.src = src; });
  const c = document.createElement('canvas'); c.width = im.naturalWidth || 1; c.height = im.naturalHeight || 1;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0);
  const b64 = c.toDataURL('image/png').split(',')[1];
  const bin = atob(b64), u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
  return { data: u, w: c.width, h: c.height };
}
export async function prepareImages(model) {
  const srcs = new Set();
  if (model.logo) srcs.add(model.logo);
  model.blocks.forEach(b => { if (b.img && b.img.src) srcs.add(b.img.src); });
  const map = new Map();
  await Promise.all([...srcs].map(s => toPng(s).then(r => map.set(s, r)).catch(() => {})));
  return map;
}

/* ---------- بناء المستند ---------- */
const MM = 3.7795; // بكسل لكل مليمتر (96 نقطة/بوصة)
const IMG_W = { s: 34, m: 52, l: 76 };
export function buildDoc(D, model, imgs = new Map()) {
  const rtl = model.lang !== 'en';
  const FONT = { ascii: 'Calibri', hAnsi: 'Calibri', cs: 'Calibri' };
  const SZ = { s: 22, m: 24, l: 28 }[model.size] || 24; // نصف نقطة
  const START = D.AlignmentType.START, CENTER = D.AlignmentType.CENTER, END = D.AlignmentType.END;
  const dg = t => (model.hindi ? String(t).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[d]) : t);
  const run = (text, o = {}) => new D.TextRun({ text: dg(text), font: FONT, size: o.size || SZ, sizeComplexScript: o.size || SZ, bold: !!o.bold, boldComplexScript: !!o.bold, rightToLeft: rtl, color: o.color, highlight: o.highlight });
  const rich = (text, o = {}) => segments(text).flatMap(sg => (sg.eq != null ? [new D.Math({ children: mathKids(D, parseLatex(sg.eq), dg) })] : sg.t ? [run(sg.t, o)] : []));
  const para = (children, o = {}) => new D.Paragraph({ children, bidirectional: rtl, alignment: o.align || START, spacing: { before: o.before || 0, after: o.after == null ? 80 : o.after, line: o.line || 300, lineRule: D.LineRuleType ? D.LineRuleType.AUTO : 'auto' }, keepNext: !!o.keepNext, keepLines: true, indent: o.indent, border: o.border, shading: o.shading });
  const NONE = { style: D.BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noB = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };
  const LINE = { style: D.BorderStyle.SINGLE, size: 6, color: '7A869A' };
  const allB = { top: LINE, bottom: LINE, left: LINE, right: LINE, insideHorizontal: LINE, insideVertical: LINE };
  const W = 10466; // عرض المحتوى (A4 وهوامش 1.27 سم)
  const cell = (children, w, o = {}) => new D.TableCell({ children, width: { size: w, type: D.WidthType.DXA }, verticalAlign: o.v || D.VerticalAlign.CENTER, shading: o.fill ? { fill: o.fill, type: D.ShadingType.CLEAR, color: 'auto' } : undefined, margins: { top: 50, bottom: 50, left: 90, right: 90 }, borders: o.borders, columnSpan: o.span });
  const table = (rows, widths, borders) => new D.Table({ rows, width: { size: W, type: D.WidthType.DXA }, columnWidths: widths, borders, visuallyRightToLeft: rtl, layout: D.TableLayoutType ? D.TableLayoutType.FIXED : undefined });
  const imgRun = (src, wmm, maxHmm = 75) => {
    const im = imgs.get(src); if (!im) return null;
    let w = wmm, h = w * (im.h / im.w); if (h > maxHmm) { h = maxHmm; w = h * (im.w / im.h); }
    return new D.ImageRun({ type: 'png', data: im.data, transformation: { width: Math.round(w * MM), height: Math.round(h * MM) } });
  };
  const L = model.L;
  const kids = [];

  // الترويسة: الشعار | العنوان | الدرجة
  const logoRun = model.logo ? imgRun(model.logo, 30, 20) : null;
  const w3 = [2700, W - 5400, 2700];
  kids.push(table([new D.TableRow({ children: [
    cell([para(logoRun ? [logoRun] : [run(model.school || '', { bold: true })], { align: CENTER, after: 0 }), ...(logoRun && model.school ? [para([run(model.school, { size: SZ - 4 })], { align: CENTER, after: 0 })] : [])], w3[0]),
    cell([para([run(model.title, { bold: true, size: SZ + 8 })], { align: CENTER, after: 40 }), para([run(model.subtitle, { size: SZ - 2 })], { align: CENTER, after: 0 }),
      ...(model.key ? [para([run(L.keyCopy, { bold: true, color: 'B00020', size: SZ - 2 })], { align: CENTER, after: 0, before: 40 })] : [])], w3[1]),
    cell([...(model.total ? [para([run(L.score, { bold: true })], { align: CENTER, after: 40 }), para([run(`......... ${L.outOf} ${model.total}`)], { align: CENTER, after: 0 })] : []),
      ...(model.time ? [para([run(`${L.time}: ${model.time}`, { size: SZ - 2 })], { align: CENTER, after: 0, before: 60 })] : [])], w3[2]),
  ] })], w3, noB));
  // بيانات الطالب
  const wi = [1500, W - 1500 - 1100 - 1500 - 900 - 1200, 1100, 1500, 900, 1200];
  const lab = (t, w) => cell([para([run(t, { bold: true, size: SZ - 2 })], { align: CENTER, after: 0 })], w, { fill: 'E4E9F3' });
  const val = (t, w) => cell([para([run(t || '', { size: SZ - 2 })], { align: CENTER, after: 0 })], w);
  kids.push(para([], { after: 60 }));
  kids.push(table([new D.TableRow({ children: [lab(L.name, wi[0]), val('', wi[1]), lab(L.grade, wi[2]), val(model.grade, wi[3]), lab(L.cls, wi[4]), val('', wi[5])] })], wi, allB));
  if (model.instr) kids.push(para([run(model.instr, { size: SZ - 2 })], { before: 100, after: 60, border: { bottom: { style: D.BorderStyle.SINGLE, size: 8, color: '2E4A7D', space: 4 } } }));

  // الأسئلة
  const LT = model.letters;
  model.blocks.forEach(b => {
    if (b.k === 'head') {
      kids.push(para([run(b.text, { bold: true }), ...(b.marks ? [run('  (' + b.marks + ')', { bold: true, color: '2E4A7D' })] : [])],
        { before: 200, after: 100, keepNext: true, shading: { fill: 'E4E9F3', type: D.ShadingType.CLEAR, color: 'auto' } }));
      return;
    }
    if (b.k === 'psg') {
      kids.push(para([run(b.lead, { bold: true })], { before: 120, keepNext: true }));
      if (b.title) kids.push(para(rich(b.title, { bold: true }), { align: CENTER, keepNext: true }));
      String(b.text || '').split(/\n+/).forEach(line => kids.push(para(rich(line), { after: 60, line: 330 })));
      const ir = b.img && b.img.src ? imgRun(b.img.src, IMG_W[b.img.size] || IMG_W.m) : null;
      if (ir) kids.push(para([ir], { align: CENTER, line: 240 }));
      return;
    }
    if (b.k === 'ref') { kids.push(para([run(b.text, { bold: true, color: '475569' })], { before: 80, keepNext: true })); return; }
    const head = [run(b.n + '- ', { bold: true }), ...rich(b.text), ...(b.marks ? [run('  (' + b.marks + ')', { size: SZ - 4, color: '64748B' })] : [])];
    kids.push(para(head, { before: 120, keepNext: true, after: 60 }));
    const ir = b.img && b.img.src ? imgRun(b.img.src, IMG_W[b.img.size] || IMG_W.m) : null;
    if (ir) kids.push(para([ir], { align: CENTER, keepNext: true, line: 240 }));
    if (b.k === 'q') {
      const opts = b.opts.map((o, s) => ({ ...o, l: b.tf ? (s === 0 ? '✓' : '✗') : LT[s] }));
      const max = Math.max(0, ...opts.map(o => String(o.text || '').length));
      const per = b.tf ? 2 : opts.length === 4 ? (max <= 22 ? 4 : max <= 50 ? 2 : 1) : opts.length === 2 ? (max <= 60 ? 2 : 1) : (max <= 30 ? opts.length : 1);
      const cw = Math.floor((W - 400) / per), widths = [400, ...Array(per).fill(cw)];
      const rows = [];
      for (let r = 0; r < opts.length; r += per) {
        const cells = [cell([para([run('')], { after: 0 })], 400)];
        for (let c = 0; c < per; c++) {
          const o = opts[r + c];
          if (!o) { cells.push(cell([para([run('')], { after: 0 })], cw)); continue; }
          const on = model.key && o.ok;
          cells.push(cell([para([run(o.l + ') ', { bold: true, color: on ? '1E7B45' : '2E4A7D' }), ...rich(o.text, { bold: on, color: on ? '1E7B45' : undefined }), ...(on ? [run('  ✔', { bold: true, color: '1E7B45' })] : [])], { after: 0 })], cw, { fill: on ? 'DFF3E6' : undefined }));
        }
        rows.push(new D.TableRow({ children: cells, cantSplit: true }));
      }
      kids.push(table(rows, widths, noB));
    } else if (b.k === 'es') {
      if (model.key && b.model) String(b.model).split(/\n+/).forEach(line => kids.push(para(rich(line, { color: '1E7B45' }), { indent: rtl ? { right: 400 } : { left: 400 }, shading: { fill: 'DFF3E6', type: D.ShadingType.CLEAR, color: 'auto' } })));
      else {
        const DOT = { style: D.BorderStyle.DOTTED, size: 6, color: '9AA3B2' };
        kids.push(table(Array.from({ length: b.lines }, () => new D.TableRow({ height: { value: 480, rule: D.HeightRule ? D.HeightRule.ATLEAST : 'atLeast' }, cantSplit: true,
          children: [cell([para([run('')], { after: 0 })], W, { v: D.VerticalAlign.BOTTOM, borders: { top: NONE, left: NONE, right: NONE, bottom: DOT } })] })), [W], noB));
      }
      kids.push(para([run(L.esScore(b.markNum), { size: SZ - 4, color: '475569' })], { align: END }));
    }
  });
  kids.push(para([run(L.end, { bold: true })], { align: CENTER, before: 300 }));

  return new D.Document({
    creator: 'مُدار', title: model.title,
    styles: { default: { document: { run: { font: FONT, size: SZ, rightToLeft: rtl } } } },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 720, bottom: 720, left: 720, right: 720 } } }, children: kids }],
  });
}

export async function downloadWord(model, filename) {
  const D = await loadDocx();
  const imgs = await prepareImages(model);
  const doc = buildDoc(D, model, imgs);
  const blob = await D.Packer.toBlob(doc);
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.docx';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
