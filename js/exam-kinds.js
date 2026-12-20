/* أنواع الاختبارات المشتركة بين أوراق الأسئلة ومفاتيح أوراق الإجابة والتصحيح */
export const EXAM_KINDS = [
  ['period1', 'الفترة الأولى'],
  ['period2', 'الفترة الثانية'],
  ['final', 'الاختبار النهائي'],
  ['quiz', 'اختبار قصير'],
  ['diagnostic', 'تشخيصي'],
  ['simulator', 'اختبار المحاكي'],
];
const LABELS = Object.fromEntries([...EXAM_KINDS, ['nafes', 'نافس']]);
export const kindLabel = k => LABELS[k] || '';
// نوع تقرير النتائج المقابل: الفترات والنهائي «فتري» (تصدير النتائج والغياب)
export const reportTypeOf = k => (k === 'nafes' ? 'nafes' : ['period1', 'period2', 'final'].includes(k) ? 'periodic' : k === 'diagnostic' ? 'diagnostic' : k === 'simulator' ? 'simulator' : null);
export const kindOptions = (cur, placeholder = '— اختر نوع الاختبار —') =>
  `<option value="">${placeholder}</option>` + EXAM_KINDS.map(([v, t]) => `<option value="${v}"${cur === v ? ' selected' : ''}>${t}</option>`).join('');

// تاريخ النموذج بالميلادي: تاريخ الإنشاء، ويُضاف تاريخ آخر تعديل إذا اختلف يومه
const gDate = d => { try { return new Date(d).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };
const dayOf = d => { try { return new Date(d).toISOString().slice(0, 10); } catch (e) { return ''; } };
export function dateLine(created, updated) {
  const c = created ? gDate(created) : '', u = updated ? gDate(updated) : '';
  if (c && u && dayOf(created) !== dayOf(updated)) return `أُنشئ ${c} · عُدّل ${u}`;
  return c ? `أُنشئ ${c}` : (u ? `عُدّل ${u}` : '');
}

// أنواع الاختبارات المفتوحة لتصحيح المعلمين (إعداد من الإدارة). بلا إعداد = الكل مفتوح
import { sb, currentSchoolId, readScopedBySchool, writeWithSchool } from './core.js';
const GO_KEY = 'grading_open_kinds';
export async function loadGradingOpen() {
  try {
    const { data } = await readScopedBySchool(sc => { let q = sb.from('school_settings').select('value').eq('key', GO_KEY); if (sc && currentSchoolId) q = q.eq('school_id', currentSchoolId); return q.maybeSingle(); });
    const v = data && data.value;
    return v && Array.isArray(v.open) ? new Set(v.open) : new Set(EXAM_KINDS.map(k => k[0]));
  } catch (e) { return new Set(EXAM_KINDS.map(k => k[0])); }
}
export function saveGradingOpen(set) {
  return writeWithSchool(extra => sb.from('school_settings').upsert({ key: GO_KEY, value: { open: [...set] }, updated_at: new Date().toISOString(), ...extra }, { onConflict: 'school_id,key' }));
}
// اختبار بلا نوع يبقى متاحًا دائمًا
export const isGradingOpen = (kind, open) => !kind || kind === 'nafes' || open.has(kind);
