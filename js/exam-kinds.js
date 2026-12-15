/* أنواع الاختبارات المشتركة بين أوراق الأسئلة ومفاتيح أوراق الإجابة والتصحيح */
export const EXAM_KINDS = [
  ['period1', 'الفترة الأولى'],
  ['period2', 'الفترة الثانية'],
  ['final', 'الاختبار النهائي'],
  ['quiz', 'اختبار قصير'],
  ['diagnostic', 'تشخيصي'],
];
const LABELS = Object.fromEntries([...EXAM_KINDS, ['nafes', 'نافس']]);
export const kindLabel = k => LABELS[k] || '';
// نوع تقرير النتائج المقابل: الفترات والنهائي «فتري» (تصدير النتائج والغياب)
export const reportTypeOf = k => (k === 'nafes' ? 'nafes' : ['period1', 'period2', 'final'].includes(k) ? 'periodic' : k === 'diagnostic' ? 'diagnostic' : null);
export const kindOptions = (cur, placeholder = '— اختر نوع الاختبار —') =>
  `<option value="">${placeholder}</option>` + EXAM_KINDS.map(([v, t]) => `<option value="${v}"${cur === v ? ' selected' : ''}>${t}</option>`).join('');
