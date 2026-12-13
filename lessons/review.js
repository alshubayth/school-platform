// أزرار أوراق العمل: طباعة ورقة الطالب، تحميل PDF، إظهار نموذج الإجابة وطباعته
(function () {
  const bar = document.querySelector('.bar'); if (!bar) return;
  const keyPage = document.querySelector('.page.key');
  const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  bar.querySelector('[data-act="print"]').addEventListener('click', () => { document.body.classList.remove('print-key'); window.print(); });
  const keyBtn = bar.querySelector('[data-act="key"]');
  if (keyBtn && keyPage) {
    const printKey = document.createElement('button'); printKey.className = 'alt'; printKey.textContent = '🖨 طباعة نموذج الإجابة'; printKey.hidden = true;
    keyBtn.after(printKey);
    keyBtn.addEventListener('click', () => {
      const on = document.body.classList.toggle('show-key');
      keyBtn.classList.toggle('on', on); keyBtn.textContent = on ? 'إخفاء نموذج الإجابة' : 'نموذج الإجابة'; printKey.hidden = !on;
      if (on) keyPage.scrollIntoView({ behavior: 'smooth' });
    });
    printKey.addEventListener('click', () => { document.body.classList.add('print-key'); window.print(); setTimeout(() => document.body.classList.remove('print-key'), 500); });
  }
  const pdfBtn = bar.querySelector('[data-act="pdf"]');
  pdfBtn.addEventListener('click', async () => {
    const label = pdfBtn.textContent; pdfBtn.disabled = true; pdfBtn.textContent = 'جارٍ تجهيز الملف...';
    try {
      if (!window.html2canvas) await load('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
      if (!window.jspdf) await load('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
      const pages = [...document.querySelectorAll('.page')].filter(p => getComputedStyle(p).display !== 'none');
      document.body.classList.add('pdf-mode');
      for (let i = 0; i < pages.length; i++) {
        const c = await window.html2canvas(pages[i], { scale: 3, backgroundColor: '#ffffff', useCORS: true });
        if (i) pdf.addPage();
        pdf.addImage(c.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 210, Math.min(297, 210 * c.height / c.width));
      }
      pdf.save((document.title || 'ورقة عمل') + '.pdf');
    } catch (e) { alert('تعذّر إنشاء الملف. استخدم زر الطباعة واختر «حفظ بتنسيق PDF».'); }
    finally { document.body.classList.remove('pdf-mode'); pdfBtn.disabled = false; pdfBtn.textContent = label; }
  });
})();
