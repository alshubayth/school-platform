// إعادة حساب إحصاءات تقارير الاختبارات من أوراق الطلاب المحفوظة (بعد دمج تقارير، أو تعديل مباشر في قاعدة البيانات).
// تُستدعى بمفتاح تشغيل لمرة واحدة من جدول ops_tokens.
import { createClient } from 'jsr:@supabase/supabase-js@2';
// @ts-ignore: وحدة JS مشتركة مع الواجهة
import { computeExamStats } from './grading-core.js';

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  try {
    const body = await req.json().catch(() => ({}));
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: t } = await sb.from('ops_tokens').select('token, expires_at').eq('token', String(body.token || '')).eq('purpose', 'restats').maybeSingle();
    if (!t || new Date(t.expires_at) < new Date()) return json({ error: 'forbidden' }, 403);
    await sb.from('ops_tokens').delete().eq('token', t.token);
    const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
    const out: unknown[] = [];
    for (const id of ids) {
      const { data: r } = await sb.from('exam_reports').select('id, item_count, key_raw, raw_data').eq('id', id).maybeSingle();
      if (!r || !r.raw_data || !Array.isArray(r.raw_data.students)) { out.push({ id, skip: true }); continue; }
      const rd = r.raw_data;
      const stats = computeExamStats({ itemCount: r.item_count, keyRaw: r.key_raw, choiceCounts: rd.choiceCounts, students: rd.students, reversedOrder: rd.reversedOrder, itemTypes: rd.itemTypes || [], points: rd.points || null });
      const { error } = await sb.from('exam_reports').update({ stats, students_count: rd.students.length }).eq('id', id);
      out.push({ id, n: stats && stats.n, error: error ? error.message : null });
    }
    return json(out);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
