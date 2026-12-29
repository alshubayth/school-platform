-- لوحة الكنترول وقسم الاختبارات النهائية
alter table exam_live_tokens drop constraint if exists exam_live_tokens_kind_check;
alter table exam_live_tokens add constraint exam_live_tokens_kind_check check (kind in ('proctor','supervisor','control'));

-- اختيار جلسة اليوم (الجارية أو الأقرب)
create or replace function exam_day_session(p_school uuid, p_day date) returns uuid
language sql stable security definer set search_path = public as $$
  select s.id from exam_sessions s where s.school_id = p_school and s.exam_date = p_day
  order by ((select ends from exam_session_window(s.id)) + interval '45 minutes' < now()), s.slot limit 1
$$;

-- البيانات الكاملة لجلسة: اللجان، الطلبات، المراقبون، الغياب والتأخر
create or replace function exam_control_json(p_session uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s exam_sessions; res jsonb;
begin
  select * into s from exam_sessions where id = p_session;
  if s.id is null then return null; end if;
  with sup as (
    select t.member_id, p.full_name, t.scope, t.sort_order,
      nullif(substring(t.scope from '(\d+)'),'')::int a,
      coalesce(nullif(substring(t.scope from '\d+\D+(\d+)'),'')::int, nullif(substring(t.scope from '(\d+)'),'')::int) b
    from exam_period_teams t join profiles p on p.id = t.member_id
    where t.period_id = s.period_id and t.team_type = 'supervision'
  )
  select jsonb_build_object(
    'session', exam_live_session_info(s.id),
    'committees', (select coalesce(jsonb_agg(q order by (q->>'special')::boolean, (q->>'committee')::int), '[]') from (
        select jsonb_build_object('committee', k.committee_number, 'special', k.is_special,
          'supervisor', (select full_name from sup where sup.a is not null and not k.is_special and k.committee_number between sup.a and sup.b order by sort_order limit 1),
          'proctors', (select coalesce(jsonb_agg(p.full_name), '[]') from exam_proctors x join profiles p on p.id = x.profile_id
              where x.session_id = s.id and x.role = 'main' and x.is_special = k.is_special and coalesce(x.committee_number,0) = coalesce(k.committee_number,0)),
          'total', k.total,
          'absent', (select count(*) from exam_committee_absences b join exam_committee_assignments a on a.student_id = b.student_id and a.period_id = s.period_id
              where b.session_id = s.id and a.is_special = k.is_special and (k.is_special or a.committee_number = k.committee_number)),
          'late', (select count(*) from exam_live_marks m join exam_committee_assignments a on a.student_id = m.student_id and a.period_id = s.period_id
              where m.session_id = s.id and m.status = 'late' and a.is_special = k.is_special and (k.is_special or a.committee_number = k.committee_number)),
          'pending', (select count(*) from exam_live_requests r where r.session_id = s.id and r.status = 'pending' and r.is_special = k.is_special and coalesce(r.committee_number,0) = coalesce(k.committee_number,0)),
          'pending_kind', (select r.kind from exam_live_requests r where r.session_id = s.id and r.status = 'pending' and r.is_special = k.is_special and coalesce(r.committee_number,0) = coalesce(k.committee_number,0) order by r.created_at limit 1),
          'checkin_at', (select submitted_at from exam_committee_checkins ck where ck.session_id = s.id and ck.is_special = k.is_special and coalesce(ck.committee_number,0) = coalesce(k.committee_number,0)),
          'ended_at', lc.ended_at, 'expected', lc.expected, 'received_at', lc.received_at, 'received_count', lc.received_count) q
        from (select a.committee_number, a.is_special, count(*) total from exam_committee_assignments a where a.period_id = s.period_id group by 1, 2) k
        left join exam_live_committees lc on lc.session_id = s.id and lc.is_special = k.is_special and lc.committee_number = case when k.is_special then 0 else k.committee_number end) z),
    'requests', (select coalesce(jsonb_agg(exam_live_req_json(r) || jsonb_build_object('supervisor',
          (select full_name from sup where sup.a is not null and not r.is_special and r.committee_number between sup.a and sup.b order by sort_order limit 1)) order by r.created_at), '[]')
        from exam_live_requests r where r.session_id = s.id and r.status = 'pending'),
    'supervisors', (select coalesce(jsonb_agg(jsonb_build_object('name', sup.full_name, 'scope', sup.scope, 'from', sup.a, 'to', sup.b,
          'sent_at', rp.sent_at, 'notes', rp.notes) order by sup.a nulls last, sup.sort_order), '[]')
        from sup left join exam_live_reports rp on rp.session_id = s.id and rp.supervisor_id = sup.member_id),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('name', st.full_name, 'grade', st.grade_level, 'committee', a.committee_number,
          'special', a.is_special, 'seat', a.seat_number, 'status', x.status) order by (x.status = 'late'), a.is_special, a.committee_number, a.seat_number), '[]')
        from (select b.student_id, 'absent'::text status from exam_committee_absences b where b.session_id = s.id
              union select m.student_id, 'late' from exam_live_marks m where m.session_id = s.id and m.status = 'late'
                and not exists (select 1 from exam_committee_absences b where b.session_id = s.id and b.student_id = m.student_id)) x
        join students st on st.id = x.student_id
        join exam_committee_assignments a on a.student_id = x.student_id and a.period_id = s.period_id)
  ) into res;
  return res;
end $$;

-- دخول شاشة الكنترول بالرقم الوظيفي: الإدارة أو أعضاء لجنة الكنترول
create or replace function exam_control_login(p_emp text, p_school text default null, p_date date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_p profiles; v_n int; v_day date := coalesce(p_date, (now() at time zone 'Asia/Riyadh')::date); v_ses uuid; v_period uuid; v_tok text;
begin
  p_emp := regexp_replace(coalesce(p_emp,''), '\D', '', 'g');
  if length(p_emp) < 3 then raise exception 'أدخل الرقم الوظيفي'; end if;
  select count(*) into v_n from profiles p left join schools sc on sc.id = p.school_id
    where split_part(p.login_email,'@',1) = p_emp and (p_school is null or sc.slug = p_school);
  if v_n = 0 then raise exception 'الرقم الوظيفي غير مسجل في المنصة'; end if;
  if v_n > 1 then raise exception 'الرقم مسجل في أكثر من مدرسة، استخدم رابط مدرستك'; end if;
  select p.* into v_p from profiles p left join schools sc on sc.id = p.school_id
    where split_part(p.login_email,'@',1) = p_emp and (p_school is null or sc.slug = p_school);
  v_ses := exam_day_session(v_p.school_id, v_day);
  if v_ses is null then raise exception 'لا توجد جلسة اختبار اليوم'; end if;
  select period_id into v_period from exam_sessions where id = v_ses;
  if not (v_p.role::text in ('admin','deputy','owner') or exists (select 1 from exam_period_teams t where t.period_id = v_period and t.member_id = v_p.id and t.team_type = 'kontrol')) then
    raise exception 'لوحة الكنترول متاحة للإدارة وأعضاء لجنة الكنترول فقط';
  end if;
  insert into exam_live_tokens(school_id, profile_id, kind, session_id, expires_at)
    values (v_p.school_id, v_p.id, 'control', v_ses, now() + interval '14 hours') returning token into v_tok;
  return jsonb_build_object('token', v_tok, 'kind', 'control', 'name', v_p.full_name);
end $$;

create or replace function exam_control_state(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t exam_live_tokens := exam_live_tok(p_token);
begin
  if t.kind <> 'control' then raise exception 'انتهت الجلسة، أعد إدخال الرقم الوظيفي' using errcode = 'P0001'; end if;
  return exam_control_json(t.session_id);
end $$;

-- قسم الاختبارات النهائية داخل المنصة (للإدارة المسجلة دخولها)
create or replace function exam_hub_state(p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_p profiles; v_day date := coalesce(p_date, (now() at time zone 'Asia/Riyadh')::date); v_ses uuid; v_next exam_sessions; v_period exam_periods;
begin
  select * into v_p from profiles where id = auth.uid();
  if v_p.id is null or v_p.role::text not in ('admin','deputy','owner') then raise exception 'غير مصرح'; end if;
  v_ses := exam_day_session(v_p.school_id, v_day);
  select s.* into v_next from exam_sessions s where s.school_id = v_p.school_id and s.exam_date > v_day order by s.exam_date, s.slot limit 1;
  select p.* into v_period from exam_periods p where p.id = coalesce((select period_id from exam_sessions where id = v_ses), v_next.period_id,
    (select id from exam_periods where school_id = v_p.school_id order by created_at desc limit 1));
  return jsonb_build_object(
    'day', v_day,
    'period', case when v_period.id is null then null else jsonb_build_object('id', v_period.id, 'name', v_period.name, 'year', v_period.academic_year, 'semester', v_period.semester,
        'committees', (select count(distinct (committee_number, is_special)) from exam_committee_assignments where period_id = v_period.id),
        'students', (select count(*) from exam_committee_assignments where period_id = v_period.id),
        'days', (select count(distinct exam_date) from exam_sessions where period_id = v_period.id),
        'proctors', (select count(distinct x.profile_id) from exam_proctors x join exam_sessions s on s.id = x.session_id where s.period_id = v_period.id),
        'supervisors', (select count(*) from exam_period_teams where period_id = v_period.id and team_type = 'supervision'),
        'kontrol', (select count(*) from exam_period_teams where period_id = v_period.id and team_type = 'kontrol')) end,
    'today', case when v_ses is null then null else exam_control_json(v_ses) end,
    'next', case when v_next.id is null then null else exam_live_session_info(v_next.id) end,
    'feed', case when v_ses is null then '[]'::jsonb else (select coalesce(jsonb_agg(e order by (e->>'at') desc), '[]') from (select e from (
        select jsonb_build_object('at', r.created_at, 'type', 'request', 'kind', r.kind, 'committee', r.committee_number, 'special', r.is_special, 'status', r.status,
               'student', (select full_name from students where id = r.student_id)) e
          from exam_live_requests r where r.session_id = v_ses and r.status <> 'cancelled'
        union all select jsonb_build_object('at', r.decided_at, 'type', 'decision', 'kind', r.kind, 'committee', r.committee_number, 'special', r.is_special, 'status', r.status,
               'by', (select full_name from profiles where id = r.decided_by))
          from exam_live_requests r where r.session_id = v_ses and r.decided_at is not null and r.status in ('approved','rejected','done','returned')
        union all select jsonb_build_object('at', ck.submitted_at, 'type', 'checkin', 'committee', ck.committee_number, 'special', ck.is_special)
          from exam_committee_checkins ck where ck.session_id = v_ses and ck.submitted_at is not null
        union all select jsonb_build_object('at', lc.ended_at, 'type', 'ended', 'committee', lc.committee_number, 'special', lc.is_special)
          from exam_live_committees lc where lc.session_id = v_ses and lc.ended_at is not null
        union all select jsonb_build_object('at', lc.received_at, 'type', 'received', 'committee', lc.committee_number, 'special', lc.is_special, 'count', lc.received_count)
          from exam_live_committees lc where lc.session_id = v_ses and lc.received_at is not null
        union all select jsonb_build_object('at', rp.sent_at, 'type', 'report', 'by', (select full_name from profiles where id = rp.supervisor_id))
          from exam_live_reports rp where rp.session_id = v_ses and rp.sent_at is not null
        ) u order by (e->>'at') desc limit 40) z) end);
end $$;

grant execute on function exam_control_login(text, text, date) to anon, authenticated;
grant execute on function exam_control_state(text) to anon, authenticated;
grant execute on function exam_hub_state(date) to authenticated;
revoke execute on function exam_control_json(uuid) from public, anon;
revoke execute on function exam_day_session(uuid, date) from public, anon;
