// مزامنة شواهد الاعتماد من مجلد Google Drive مشارك: تُربط الملفات بالمؤشر حسب رمز المجلد (1-1-1-1)،
// وتُضاف صور «أرشيف الصور» إلى مكتبة الصور. لا يُرفع أي ملف؛ يُحفظ معرّفه فقط.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const JUNK = /^(desktop\.ini|folder\.ico|thumbs\.db|\.ds_store)$|\.(lnk|url|tmp)$/i;
const dec = (s: string) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

type Entry = { id: string; name: string; folder: boolean; path: string[] };

async function listFolder(id: string): Promise<Omit<Entry, 'path'>[]> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch('https://drive.google.com/embeddedfolderview?id=' + encodeURIComponent(id), { headers: { 'Accept-Language': 'ar,en' } });
    if (r.ok) {
      const h = await r.text();
      return h.split('class="flip-entry" id="entry-').slice(1).map((chunk) => {
        const fid = chunk.slice(0, chunk.indexOf('"'));
        const href = (chunk.match(/<a href="([^"]+)"/) || [])[1] || '';
        const name = dec((chunk.match(/class="flip-entry-title">([^<]*)</) || [])[1] || '').trim();
        return { id: fid, name, folder: /\/folders\//.test(href) };
      });
    }
    await new Promise((res) => setTimeout(res, 600 * (attempt + 1)));
  }
  throw new Error('تعذر قراءة مجلد في الدرايف: ' + id);
}

async function crawl(root: string): Promise<Entry[]> {
  const out: Entry[] = [];
  const queue: { id: string; path: string[] }[] = [{ id: root, path: [] }];
  let n = 0;
  while (queue.length) {
    const batch = queue.splice(0, 8);
    const res = await Promise.all(batch.map(async (b) => ({ b, r: await listFolder(b.id) })));
    for (const { b, r } of res) for (const e of r) {
      if (e.folder) queue.push({ id: e.id, path: [...b.path, e.name] });
      out.push({ ...e, path: b.path });
    }
    if (++n > 200) break;
  }
  return out;
}

// الشاهد هو الملف الموضوع مباشرة في مجلد المؤشر («01 صفحات المؤشر …»)؛ المجلدات داخله («02 الشواهد الأصلية»، «03 صور التنفيذ»)
// تفصيل للشاهد لا يدخل المراجعة، وملف «ما يوضع في هذا المؤشر للتميز» إرشادات تُحفظ مرجعًا للمؤشر
const GUIDE = /ما يوضع في هذا المؤشر/;
const directCode = (path: string[]) => { const last = path[path.length - 1] || ''; const m = last.match(/^(\d+-\d+-\d+-\d+)(?:\s|$)/); return m ? m[1] : null; };
const codeOf = (path: string[]) => { for (let i = path.length - 1; i >= 0; i--) { const m = path[i].match(/^(\d+-\d+-\d+-\d+)(?:\s|$)/); if (m) return m[1]; } return null; };
const archiveIdx = (path: string[]) => path.findIndex((p) => /أرشيف الصور/.test(p));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') || '';
    const body = await req.json().catch(() => ({}));
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    let school = body.school_id as string | undefined;
    let uid: string | null = null;
    if (body.token) {
      // مفتاح استيراد لمرة واحدة (يُنشأ من قاعدة البيانات)
      const { data: t } = await sb.from('acc_sync_tokens').select('school_id, expires_at').eq('token', String(body.token)).maybeSingle();
      if (!t || new Date(t.expires_at) < new Date()) return json({ error: 'مفتاح غير صالح' }, 403);
      school = t.school_id;
      await sb.from('acc_sync_tokens').delete().eq('token', String(body.token));
    } else {
      const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
      const { data: u } = await user.auth.getUser();
      if (!u?.user) return json({ error: 'سجّل الدخول أولًا' }, 401);
      uid = u.user.id;
      if (!school) { const { data } = await user.rpc('my_school_id'); school = data as string; }
      const [{ data: coord }, { data: princ }] = await Promise.all([user.rpc('acc_is_coord', { p_school: school }), user.rpc('acc_is_principal', { p_school: school })]);
      if (!coord && !princ) return json({ error: 'المزامنة من صلاحية منسق الاعتماد أو المدير' }, 403);
    }

    const { data: set } = await sb.from('acc_settings').select('drive_folder').eq('school_id', school).maybeSingle();
    const folder = String(body.folder || set?.drive_folder || '').match(/[-\w]{20,}/)?.[0];
    if (!folder) return json({ error: 'حدد رابط مجلد الدرايف أولًا' }, 400);

    const all = await crawl(folder);
    const files = all.filter((e) => !e.folder && !JUNK.test(e.name));
    const { data: inds } = await sb.from('acc_indicators').select('id, code').eq('school_id', school);
    const indBy = new Map((inds || []).map((i) => [i.code, i.id]));

    // الشواهد
    const { data: existing } = await sb.from('acc_evidence').select('id, drive_id, drive_missing, status').eq('school_id', school).eq('kind', 'drive').not('drive_id', 'is', null);
    const have = new Map((existing || []).filter((e) => !String(e.drive_id).includes(':')).map((e) => [e.drive_id, e]));
    const seen = new Set<string>();
    const add: Record<string, unknown>[] = [];
    const unmatchedCodes = new Set<string>();
    const now = new Date().toISOString();
    const guides = new Map<string, string>();
    let details = 0;
    for (const f of files) {
      if (archiveIdx(f.path) >= 0) continue;
      const code = directCode(f.path);
      if (!code) { if (codeOf(f.path)) details++; continue; }
      const ind = indBy.get(code);
      if (!ind) { unmatchedCodes.add(code); continue; }
      if (GUIDE.test(f.name)) { guides.set(ind, f.id); continue; }
      seen.add(f.id);
      if (have.has(f.id)) continue;
      add.push({ school_id: school, indicator_id: ind, kind: 'drive', status: 'submitted', drive_id: f.id, file_name: f.name,
        title: f.name.replace(/\.[^.]+$/, ''), drive_path: f.path.slice(1).join(' / '), uploaded_by: uid,
        history: [{ to: 'submitted', by: uid, at: now, note: 'من الدرايف' }] });
    }
    for (let i = 0; i < add.length; i += 400) {
      const { error } = await sb.from('acc_evidence').insert(add.slice(i, i + 400));
      if (error) return json({ error: 'تعذر حفظ الشواهد: ' + error.message }, 500);
    }
    for (const [ind, gid] of guides) await sb.from('acc_indicators').update({ guide_drive_id: gid }).eq('id', ind);
    const gone = [...have.values()].filter((e) => !seen.has(e.drive_id) && !e.drive_missing && e.status !== 'excluded').map((e) => e.id);
    const back = [...have.values()].filter((e) => seen.has(e.drive_id) && e.drive_missing).map((e) => e.id);
    if (gone.length) await sb.from('acc_evidence').update({ drive_missing: true }).in('id', gone);
    if (back.length) await sb.from('acc_evidence').update({ drive_missing: false }).in('id', back);

    // مكتبة الصور
    const media = files.filter((f) => archiveIdx(f.path) >= 0);
    const { data: mHave } = await sb.from('acc_media').select('id, drive_id, missing').eq('school_id', school);
    const mBy = new Map((mHave || []).map((m) => [m.drive_id, m]));
    const mSeen = new Set(media.map((f) => f.id));
    const mAdd = media.filter((f) => !mBy.has(f.id)).map((f) => ({ school_id: school, drive_id: f.id, name: f.name,
      folder: f.path.slice(archiveIdx(f.path) + 1).join(' / ') || 'عام', ext: (f.name.match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase() }));
    for (let i = 0; i < mAdd.length; i += 500) {
      const { error } = await sb.from('acc_media').insert(mAdd.slice(i, i + 500));
      if (error) return json({ error: 'تعذر حفظ مكتبة الصور: ' + error.message }, 500);
    }
    const mGone = (mHave || []).filter((m) => !mSeen.has(m.drive_id) && !m.missing).map((m) => m.id);
    if (mGone.length) await sb.from('acc_media').update({ missing: true }).in('id', mGone);
    const mBack = (mHave || []).filter((m) => mSeen.has(m.drive_id) && m.missing).map((m) => m.id);
    if (mBack.length) await sb.from('acc_media').update({ missing: false }).in('id', mBack);

    const stats = { folders: all.filter((e) => e.folder).length, files: files.length, evidence_total: seen.size, evidence_added: add.length,
      evidence_missing: gone.length, details_skipped: details, guides: guides.size, media_total: media.length, media_added: mAdd.length, unmatched: [...unmatchedCodes], at: now };
    await sb.from('acc_settings').upsert({ school_id: school, drive_folder: folder, drive_synced_at: now, drive_stats: stats }, { onConflict: 'school_id' });
    return json(stats);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
