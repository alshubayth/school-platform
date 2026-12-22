-- نواقص الرصد: خانات نور غير المرصودة (فارغة/غائب/غاش/صفر) يعبّئها المعلمون في مُدار ثم تُرصد في نور
create table if not exists public.grade_gaps (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  year_label text not null default '',
  sem_label text not null default '',
  period text not null,
  grade_level text not null,
  class_section int,
  subject text not null,
  student_nid text not null,
  student_name text,
  cols jsonb not null default '[]',      -- [{k,n,max,v,a,gap}] كما في نور وقت الإرسال
  fills jsonb not null default '{}',     -- {k:{v:'12'|'confirm', by, by_name, at}}
  posted jsonb not null default '{}',    -- {k: at} ما رُصد في نور
  resolved_at timestamptz,               -- لم يعد ناقصًا في آخر إرسال
  pushed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, year_label, sem_label, period, subject, grade_level, student_nid)
);
create index if not exists grade_gaps_scope on public.grade_gaps (school_id, period, grade_level, class_section);
alter table public.grade_gaps enable row level security;
drop policy if exists grade_gaps_read on public.grade_gaps;
create policy grade_gaps_read on public.grade_gaps for select using (public.is_staff_of(school_id));

create or replace function public.subj_norm(t text) returns text language sql immutable as $$
  select trim(regexp_replace(regexp_replace(regexp_replace(translate(lower(coalesce(t,'')), 'أإآةىًٌٍَُِّْـ', 'اااهي'),
         '(^|\s)(وال|بال|لل|ال)', '\1', 'g'), '\s+', ' ', 'g'), '^\s+|\s+$', '', 'g'))
$$;
create or replace function public.subj_match(a text, b text) returns boolean language plpgsql immutable as $$
declare x text := public.subj_norm(a); y text := public.subj_norm(b); w text;
  generic text[] := array['لغه','دراسات','مهارات','تربيه','ماده','مقرر'];
  groups text[][] := array[['رقميه','حاسب','حاسوب','تقنيه','',''],['اسلاميه','قران','توحيد','فقه','حديث','تجويد'],['لغتي','عربيه','','','',''],['انجليزي','انجليزيه','english','','',''],['اجتماعيات','اجتماعيه','','','',''],['بدنيه','رياضه بدنيه','','','',''],['فنيه','تربيه فنيه','','','',''],['حياتيه','اسريه','','','','']];
  i int; j int; hx boolean; hy boolean;
begin
  if x = '' or y = '' then return false; end if;
  foreach w in array string_to_array(x, ' ') loop
    if length(w) >= 3 and not (w = any(generic)) and position(w in y) > 0 then return true; end if; end loop;
  foreach w in array string_to_array(y, ' ') loop
    if length(w) >= 3 and not (w = any(generic)) and position(w in x) > 0 then return true; end if; end loop;
  for i in 1..array_length(groups,1) loop
    hx := false; hy := false;
    for j in 1..6 loop
      if groups[i][j] <> '' then
        if position(groups[i][j] in x) > 0 then hx := true; end if;
        if position(groups[i][j] in y) > 0 then hy := true; end if;
      end if;
    end loop;
    if hx and hy then return true; end if;
  end loop;
  return false;
end $$;

-- هل يحق للمستخدم تعبئة هذا الصف: الإدارة، أو معلم المادة في هذا الفصل حسب الجدول
create or replace function public.grade_gap_can_edit(g public.grade_gaps) returns boolean
language sql stable security definer set search_path = public as $$
  select public.notice_can_manage(g.school_id) or exists (
    select 1 from public.class_schedules cs
     where cs.school_id = g.school_id and cs.grade_level = g.grade_level and cs.class_section = g.class_section
       and (cs.teacher_id = auth.uid() or cs.teacher_name = (select p.full_name from public.profiles p where p.id = auth.uid()))
       and public.subj_match(cs.subject_name, g.subject))
$$;

-- الإرسال من الأداة: p_scopes = [{year_label, sem_label, period, grade_level, subject}] ما قُرئ في التقرير،
-- p_rows = صفوف الطلاب الناقصين. ما كان في نطاق مقروء ولم يُرسل يُعلَّم «لم يعد ناقصًا».
create or replace function public.grade_gaps_push(p_school uuid, p_scopes jsonb, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_new int := 0; n_upd int := 0; n_res int := 0; r jsonb; ex public.grade_gaps;
begin
  if not public.notice_can_manage(p_school) then raise exception 'لا تملك صلاحية إرسال نواقص الرصد'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
    select * into ex from public.grade_gaps where school_id = p_school and year_label = coalesce(r->>'year_label','') and sem_label = coalesce(r->>'sem_label','')
      and period = r->>'period' and subject = r->>'subject' and grade_level = r->>'grade_level' and student_nid = r->>'student_nid';
    if found then
      update public.grade_gaps set class_section = nullif(r->>'class_section','')::int, student_name = r->>'student_name', cols = r->'cols',
        resolved_at = null, pushed_at = now(), updated_at = now() where id = ex.id;
      n_upd := n_upd + 1;
    else
      insert into public.grade_gaps (school_id, year_label, sem_label, period, grade_level, class_section, subject, student_nid, student_name, cols)
      values (p_school, coalesce(r->>'year_label',''), coalesce(r->>'sem_label',''), r->>'period', r->>'grade_level', nullif(r->>'class_section','')::int,
              r->>'subject', r->>'student_nid', r->>'student_name', r->'cols');
      n_new := n_new + 1;
    end if;
  end loop;
  with s as (select x->>'year_label' y, x->>'sem_label' sm, x->>'period' p, x->>'grade_level' g, x->>'subject' sj from jsonb_array_elements(coalesce(p_scopes,'[]')) x),
  u as (update public.grade_gaps gg set resolved_at = now(), updated_at = now()
     from s where gg.school_id = p_school and gg.resolved_at is null and gg.year_label = coalesce(s.y,'') and gg.sem_label = coalesce(s.sm,'')
      and gg.period = s.p and gg.grade_level = s.g and gg.subject = s.sj
      and not exists (select 1 from jsonb_array_elements(coalesce(p_rows,'[]')) r2 where r2->>'student_nid' = gg.student_nid and r2->>'subject' = gg.subject and r2->>'period' = gg.period
                      and r2->>'grade_level' = gg.grade_level and coalesce(r2->>'year_label','') = gg.year_label and coalesce(r2->>'sem_label','') = gg.sem_label)
     returning 1)
  select count(*) into n_res from u;
  return jsonb_build_object('new', n_new, 'updated', n_upd, 'resolved', n_res);
end $$;

-- تعبئة خانة: p_value رقم، أو 'confirm' لتأكيد الحالة، أو '' للمسح
create or replace function public.grade_gaps_fill(p_id uuid, p_key text, p_value text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g public.grade_gaps; c jsonb; v text := trim(coalesce(p_value,'')); num numeric; nm text;
begin
  select * into g from public.grade_gaps where id = p_id;
  if not found then raise exception 'الطالب غير موجود في النواقص'; end if;
  if not public.grade_gap_can_edit(g) then raise exception 'لا تملك صلاحية الرصد لهذا الفصل'; end if;
  select x into c from jsonb_array_elements(g.cols) x where x->>'k' = p_key;
  if c is null or not coalesce((c->>'gap')::boolean, false) then raise exception 'هذه الخانة ليست من النواقص'; end if;
  if g.posted ? p_key then raise exception 'رُصدت هذه الخانة في نور'; end if;
  if v = '' then
    update public.grade_gaps set fills = fills - p_key, updated_at = now() where id = p_id returning * into g;
    return g.fills;
  end if;
  v := translate(v, '٠١٢٣٤٥٦٧٨٩٫', '0123456789.');
  if v = 'confirm' then
    if coalesce(c->>'a','1') in ('1','-99','') then raise exception 'لا توجد حالة لتأكيدها؛ اكتب درجة'; end if;
  else
    if v !~ '^\d+(\.\d{1,2})?$' then raise exception 'الدرجة غير صالحة'; end if;
    num := v::numeric;
    if num < 0 or num > (c->>'max')::numeric then raise exception 'الدرجة يجب أن تكون من 0 إلى %', c->>'max'; end if;
    v := num::text;
  end if;
  select full_name into nm from public.profiles where id = auth.uid();
  update public.grade_gaps set fills = fills || jsonb_build_object(p_key, jsonb_build_object('v', v, 'by', auth.uid(), 'by_name', nm, 'at', now())), updated_at = now()
   where id = p_id returning * into g;
  return g.fills;
end $$;

-- بعد الرصد في نور: p_items = [{id, k}]
create or replace function public.grade_gaps_posted(p_school uuid, p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.notice_can_manage(p_school) then raise exception 'لا تملك الصلاحية'; end if;
  with it as (select (x->>'id')::uuid id, x->>'k' k from jsonb_array_elements(coalesce(p_items,'[]')) x),
  agg as (select id, jsonb_object_agg(k, now()) o from it group by id),
  u as (update public.grade_gaps gg set posted = posted || agg.o, updated_at = now() from agg where gg.id = agg.id and gg.school_id = p_school returning 1)
  select count(*) into n from u;
  return n;
end $$;

revoke all on function public.grade_gaps_push(uuid, jsonb, jsonb) from public;
revoke all on function public.grade_gaps_fill(uuid, text, text) from public;
revoke all on function public.grade_gaps_posted(uuid, jsonb) from public;
grant execute on function public.grade_gaps_push(uuid, jsonb, jsonb), public.grade_gaps_fill(uuid, text, text), public.grade_gaps_posted(uuid, jsonb) to authenticated;
grant select on public.grade_gaps to authenticated;
