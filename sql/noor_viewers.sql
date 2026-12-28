-- صلاحية اطلاع المعلمين على قسم «نور» (يمنحها المدير أو الوكيل)
create table if not exists public.noor_viewers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  granted_by uuid,
  created_at timestamptz not null default now(),
  unique (school_id, profile_id)
);
alter table public.noor_viewers enable row level security;
drop policy if exists noor_viewers_admin on public.noor_viewers;
create policy noor_viewers_admin on public.noor_viewers for all
  using (public.notice_can_manage(school_id)) with check (public.notice_can_manage(school_id));
drop policy if exists noor_viewers_read on public.noor_viewers;
create policy noor_viewers_read on public.noor_viewers for select
  using ((select public.is_owner()) or school_id = (select public.my_school_id()));

create or replace function public.noor_can_view(p_school uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.notice_can_manage(p_school)
      or exists (select 1 from public.noor_viewers v where v.school_id = p_school and v.profile_id = auth.uid());
$$;

drop policy if exists noor_grades_read on public.noor_grades;
create policy noor_grades_read on public.noor_grades for select using (public.noor_can_view(school_id));
drop policy if exists noor_sync_log_read on public.noor_sync_log;
create policy noor_sync_log_read on public.noor_sync_log for select using (public.noor_can_view(school_id));
notify pgrst, 'reload schema';
