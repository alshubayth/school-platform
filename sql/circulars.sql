-- =====================================================================
-- التعاميم: تعميم من الإدارة للموظفين، للموافقة أو للاطلاع، ويوقّع المستلم إلكترونيًا
-- يُستخدم أيضًا لتوقيع لجان الاختبارات (كل لجنة تعميم مستقل بمفتاح مصدر ثابت)
-- الكتابة عبر دوال محمية، والقراءة: المستلم تعاميمه، والإدارة تعاميم مدرستها
-- =====================================================================
create table if not exists public.circulars (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  title text not null check (length(title) between 1 and 200),
  body text not null default '' check (length(body) <= 8000),
  mode text not null default 'approve' check (mode in ('approve', 'ack')),
  attachment_path text,
  attachment_name text,
  attachment_type text,
  due_at timestamptz,
  source text not null default 'manual',
  source_key text,
  meta jsonb not null default '{}'::jsonb,
  audience text,
  closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, source_key)
);
create index if not exists circulars_school_idx on public.circulars (school_id, created_at desc);

create table if not exists public.circular_recipients (
  circular_id uuid not null references public.circulars(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz,
  signed_at timestamptz,
  signature text check (signature is null or (signature like 'data:image/png;base64,%' and length(signature) <= 300000)),
  note text check (length(note) <= 1000),
  primary key (circular_id, profile_id)
);
create index if not exists circular_recipients_profile_idx on public.circular_recipients (profile_id);

alter table public.circulars enable row level security;
alter table public.circular_recipients enable row level security;

create or replace function public.is_circular_recipient(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.circular_recipients where circular_id = p_id and profile_id = auth.uid())
$$;
create or replace function public.circular_school(p_id uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select school_id from public.circulars where id = p_id
$$;
grant execute on function public.is_circular_recipient(uuid) to authenticated;
grant execute on function public.circular_school(uuid) to authenticated;

drop policy if exists circulars_read on public.circulars;
create policy circulars_read on public.circulars for select to authenticated
  using (public.is_school_staff(school_id) or public.is_circular_recipient(id));
drop policy if exists circulars_delete on public.circulars;
create policy circulars_delete on public.circulars for delete to authenticated
  using (public.is_school_staff(school_id));
drop policy if exists circular_recipients_read on public.circular_recipients;
create policy circular_recipients_read on public.circular_recipients for select to authenticated
  using (profile_id = auth.uid() or public.is_school_staff(public.circular_school(circular_id)));

-- ---------- إرسال أو تحديث (بمفتاح المصدر للتعاميم المولّدة مثل لجان الاختبارات) ----------
create or replace function public.circular_save(p_school uuid, p_id uuid, p_title text, p_body text, p_mode text,
  p_att_path text, p_att_name text, p_att_type text, p_due_at timestamptz, p_recipients uuid[],
  p_source text default 'manual', p_source_key text default null, p_meta jsonb default '{}'::jsonb,
  p_audience text default null, p_reset boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_id; v_new boolean := false; v_added uuid[];
begin
  if auth.uid() is null or p_school is null or not public.is_school_staff(p_school) then raise exception 'not allowed'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'title required'; end if;
  if p_mode not in ('approve', 'ack') then raise exception 'bad mode'; end if;
  if v_id is null and p_source_key is not null then
    select id into v_id from public.circulars where school_id = p_school and source_key = p_source_key;
  end if;
  if v_id is null then
    insert into public.circulars (school_id, sender_id, title, body, mode, attachment_path, attachment_name, attachment_type,
      due_at, source, source_key, meta, audience)
    values (p_school, auth.uid(), left(trim(p_title), 200), left(coalesce(p_body, ''), 8000), p_mode, p_att_path, p_att_name,
      p_att_type, p_due_at, coalesce(p_source, 'manual'), p_source_key, coalesce(p_meta, '{}'::jsonb), p_audience)
    returning id into v_id;
    v_new := true;
  else
    update public.circulars set title = left(trim(p_title), 200), body = left(coalesce(p_body, ''), 8000), mode = p_mode,
      attachment_path = p_att_path, attachment_name = p_att_name, attachment_type = p_att_type, due_at = p_due_at,
      meta = coalesce(p_meta, '{}'::jsonb), audience = p_audience, closed = false, updated_at = now()
     where id = v_id and school_id = p_school;
    if not found then raise exception 'not found'; end if;
    -- من خرج من المستلمين يُحذف، وإعادة التوقيع عند تغيّر المحتوى جوهريًا
    delete from public.circular_recipients where circular_id = v_id and not (profile_id = any(coalesce(p_recipients, '{}')));
    if p_reset then update public.circular_recipients set signed_at = null, signature = null, note = null where circular_id = v_id; end if;
  end if;
  with ins as (
    insert into public.circular_recipients (circular_id, profile_id)
    select v_id, p.id from public.profiles p
     where p.id = any(coalesce(p_recipients, '{}')) and (p.school_id = p_school or p.role::text = 'owner')
       and p.role::text in ('admin', 'deputy', 'teacher', 'owner')
    on conflict do nothing returning profile_id)
  select array_agg(profile_id) into v_added from ins;
  if not exists (select 1 from public.circular_recipients where circular_id = v_id) then raise exception 'no recipients'; end if;
  if v_added is not null and to_regprocedure('public.push_emit(jsonb, text, interval)') is not null then
    perform public.push_emit(jsonb_build_object('type', 'circular', 'school_id', p_school, 'circular_id', v_id,
      'profile_ids', to_jsonb(v_added)));
  end if;
  return v_id;
end $$;

create or replace function public.circular_mark_read(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update public.circular_recipients set read_at = coalesce(read_at, now()) where circular_id = p_id and profile_id = auth.uid()
$$;

create or replace function public.circular_sign(p_id uuid, p_signature text, p_note text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare c public.circulars; v_at timestamptz := now();
begin
  select * into c from public.circulars where id = p_id;
  if c.id is null then raise exception 'not found'; end if;
  if c.closed then raise exception 'closed'; end if;
  if p_signature is null or p_signature not like 'data:image/png;base64,%' or length(p_signature) < 200 then raise exception 'signature required'; end if;
  update public.circular_recipients set signature = p_signature, signed_at = v_at, read_at = coalesce(read_at, v_at),
      note = nullif(left(trim(coalesce(p_note, '')), 1000), '')
   where circular_id = p_id and profile_id = auth.uid();
  if not found then raise exception 'not a recipient'; end if;
  return v_at;
end $$;

create or replace function public.circular_remind(p_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare c public.circulars; v_ids uuid[];
begin
  select * into c from public.circulars where id = p_id;
  if c.id is null or not public.is_school_staff(c.school_id) then return -1; end if;
  select array_agg(profile_id) into v_ids from public.circular_recipients where circular_id = p_id and signed_at is null;
  if v_ids is null then return 0; end if;
  if to_regprocedure('public.push_emit(jsonb, text, interval)') is not null then
    perform public.push_emit(jsonb_build_object('type', 'circular', 'school_id', c.school_id, 'circular_id', c.id,
      'reminder', true, 'profile_ids', to_jsonb(v_ids)), 'cremind:' || c.id, interval '10 minutes');
  end if;
  return array_length(v_ids, 1);
end $$;

create or replace function public.circular_set_closed(p_id uuid, p_closed boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.circulars set closed = p_closed, updated_at = now() where id = p_id and public.is_school_staff(school_id);
end $$;

revoke all on function public.circular_save(uuid, uuid, text, text, text, text, text, text, timestamptz, uuid[], text, text, jsonb, text, boolean) from public, anon;
revoke all on function public.circular_mark_read(uuid) from public, anon;
revoke all on function public.circular_sign(uuid, text, text) from public, anon;
revoke all on function public.circular_remind(uuid) from public, anon;
revoke all on function public.circular_set_closed(uuid, boolean) from public, anon;
grant execute on function public.circular_save(uuid, uuid, text, text, text, text, text, text, timestamptz, uuid[], text, text, jsonb, text, boolean) to authenticated;
grant execute on function public.circular_mark_read(uuid) to authenticated;
grant execute on function public.circular_sign(uuid, text, text) to authenticated;
grant execute on function public.circular_remind(uuid) to authenticated;
grant execute on function public.circular_set_closed(uuid, boolean) to authenticated;

-- ---------- المرفقات: مجلد المدرسة في حاوية circulars ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('circulars', 'circulars', false, 15728640, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists circulars_files_insert on storage.objects;
create policy circulars_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'circulars' and public.is_school_staff(((storage.foldername(name))[1])::uuid));
drop policy if exists circulars_files_delete on storage.objects;
create policy circulars_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'circulars' and public.is_school_staff(((storage.foldername(name))[1])::uuid));
drop policy if exists circulars_files_read on storage.objects;
create policy circulars_files_read on storage.objects for select to authenticated
  using (bucket_id = 'circulars' and (public.is_school_staff(((storage.foldername(name))[1])::uuid)
    or exists (select 1 from public.circulars c join public.circular_recipients r on r.circular_id = c.id
               where c.attachment_path = storage.objects.name and r.profile_id = auth.uid())));
