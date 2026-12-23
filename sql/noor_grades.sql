-- قسم «نور»: مرآة لدرجات نور تسحبها أداة مُدار، للتقارير (المدير والوكيل فقط)
create table if not exists public.noor_grades (
  id bigserial primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  year_label text not null default '',
  sem_label text not null default '',
  period text not null,
  grade_level text not null,
  class_section int,
  subject text not null,
  student_nid text not null,
  student_name text,
  cols jsonb not null default '[]',   -- [{n,max,v,a}] كما في نور
  synced_at timestamptz not null default now(),
  unique (school_id, year_label, sem_label, period, grade_level, subject, student_nid)
);
create index if not exists noor_grades_scope on public.noor_grades (school_id, year_label, sem_label, period, grade_level, class_section);
alter table public.noor_grades enable row level security;
drop policy if exists noor_grades_read on public.noor_grades;
create policy noor_grades_read on public.noor_grades for select using (public.notice_can_manage(school_id));
create table if not exists public.noor_sync_log (
  id bigserial primary key, school_id uuid not null references public.schools(id) on delete cascade,
  year_label text, sem_label text, period text, grades text[], rows int, by_name text, at timestamptz not null default now());
alter table public.noor_sync_log enable row level security;
drop policy if exists noor_sync_log_read on public.noor_sync_log;
create policy noor_sync_log_read on public.noor_sync_log for select using (public.notice_can_manage(school_id));

-- مادة واحدة في صف وفترة: تُستبدل صفوفها بما أُرسل (مرآة لنور)
create or replace function public.noor_grades_push(p_school uuid, p_scope jsonb, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare y text := coalesce(p_scope->>'year_label',''); sm text := coalesce(p_scope->>'sem_label',''); pr text := p_scope->>'period';
  g text := p_scope->>'grade_level'; sj text := p_scope->>'subject'; n int;
begin
  if not public.notice_can_manage(p_school) then raise exception 'لا تملك صلاحية حفظ درجات نور'; end if;
  if pr is null or g is null or sj is null then raise exception 'نطاق غير مكتمل'; end if;
  insert into public.noor_grades (school_id, year_label, sem_label, period, grade_level, class_section, subject, student_nid, student_name, cols, synced_at)
  select p_school, y, sm, pr, g, nullif(r->>'class_section','')::int, sj, r->>'student_nid', r->>'student_name', coalesce(r->'cols','[]'), now()
    from jsonb_array_elements(coalesce(p_rows,'[]')) r
  on conflict (school_id, year_label, sem_label, period, grade_level, subject, student_nid)
  do update set class_section = excluded.class_section, student_name = excluded.student_name, cols = excluded.cols, synced_at = excluded.synced_at;
  get diagnostics n = row_count;
  delete from public.noor_grades ng where ng.school_id = p_school and ng.year_label = y and ng.sem_label = sm and ng.period = pr and ng.grade_level = g and ng.subject = sj
     and not exists (select 1 from jsonb_array_elements(coalesce(p_rows,'[]')) r where r->>'student_nid' = ng.student_nid);
  return n;
end $$;
create or replace function public.noor_sync_done(p_school uuid, p_meta jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.notice_can_manage(p_school) then raise exception 'لا تملك الصلاحية'; end if;
  insert into public.noor_sync_log (school_id, year_label, sem_label, period, grades, rows, by_name)
  values (p_school, p_meta->>'year_label', p_meta->>'sem_label', p_meta->>'period', array(select jsonb_array_elements_text(coalesce(p_meta->'grades','[]'))), (p_meta->>'rows')::int,
          (select full_name from public.profiles where id = auth.uid()));
end $$;
revoke all on function public.noor_grades_push(uuid, jsonb, jsonb) from public;
revoke all on function public.noor_sync_done(uuid, jsonb) from public;
grant execute on function public.noor_grades_push(uuid, jsonb, jsonb), public.noor_sync_done(uuid, jsonb) to authenticated;
grant select on public.noor_grades, public.noor_sync_log to authenticated;
