-- =============================================================================
-- Newby Site — phone notifications and the site diary.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Phone notifications.  Every alert already lands in public.notifications;
--    the app pushes each new one to the person's phones/computers that have
--    notifications switched on, then marks it sent.
-- ---------------------------------------------------------------------------
create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  endpoint    text not null unique check (endpoint ~* '^https://' and length(endpoint) <= 1000),
  p256dh      text not null check (length(p256dh) <= 200),
  auth        text not null check (length(auth) <= 100),
  user_agent  text check (user_agent is null or length(user_agent) <= 300),
  created_at  timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, delete on public.push_subscriptions to authenticated;

-- One device belongs to whoever switched notifications on last (e.g. a shared phone).
create or replace function public.claim_push_endpoint(p_endpoint text)
returns void
language sql security definer set search_path = ''
as $$ delete from public.push_subscriptions where endpoint = p_endpoint and auth.uid() is not null $$;
revoke execute on function public.claim_push_endpoint(text) from public, anon;
grant execute on function public.claim_push_endpoint(text) to authenticated;

alter table public.notifications add column pushed_at timestamptz;
-- Nothing already in the bell gets sent to phones when this goes live.
update public.notifications set pushed_at = now() where pushed_at is null;
create index notifications_unpushed_idx on public.notifications (created_at) where pushed_at is null;

-- ---------------------------------------------------------------------------
-- 2. Site diary: one entry per job per day for each gang (company), written
--    on site and editable afterwards.  Seen by the Newby office and by people
--    from the same company on that job — never by another company.
-- ---------------------------------------------------------------------------
create table public.site_diaries (
  id                   uuid primary key default gen_random_uuid(),
  job_id               uuid not null references public.jobs (id) on delete cascade,
  company_id           uuid not null references public.companies (id) on delete cascade,
  diary_date           date not null,
  work_done            text not null check (length(trim(work_done)) between 2 and 6000),
  on_site              text check (on_site is null or length(on_site) <= 1000),
  held_up              text check (held_up is null or length(held_up) <= 3000),
  created_by           uuid references public.profiles (id) on delete set null,
  created_by_name      text,
  updated_by           uuid references public.profiles (id) on delete set null,
  updated_by_name      text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint site_diaries_not_future check (diary_date <= current_date + 1)
);
create unique index site_diaries_day_key on public.site_diaries (job_id, company_id, diary_date);
create index site_diaries_job_idx on public.site_diaries (job_id, diary_date desc);

create or replace function app.can_see_diary(p_job uuid, p_company uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.user_is_staff(auth.uid())
      or (app.user_has_job_access(auth.uid(), p_job) and p_company = app.my_company_id())
$$;

create or replace function app.site_diaries_before_write()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if app.is_api_context() then
    if tg_op = 'INSERT' then
      new.created_by := auth.uid();
      new.created_at := now();
      new.company_id := coalesce(app.my_company_id(), new.company_id);
    else
      -- The job, gang and day of an entry never change; only what's written.
      new.job_id := old.job_id; new.company_id := old.company_id; new.diary_date := old.diary_date;
      new.created_by := old.created_by; new.created_by_name := old.created_by_name; new.created_at := old.created_at;
    end if;
    new.updated_by := auth.uid();
    new.updated_at := now();
  end if;
  select p.full_name into new.updated_by_name from public.profiles p where p.id = new.updated_by;
  if tg_op = 'INSERT' then new.created_by_name := coalesce(new.created_by_name, new.updated_by_name); end if;
  return new;
end;
$$;
create trigger site_diaries_before_write before insert or update on public.site_diaries
  for each row execute function app.site_diaries_before_write();

-- The office hears about each day's first entry (not every edit).
create or replace function app.audit_site_diaries()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_company text;
  v_user uuid;
begin
  select * into v_job from public.jobs j where j.id = new.job_id;
  select c.name into v_company from public.companies c where c.id = new.company_id;
  if tg_op = 'INSERT' then
    perform app.write_activity(new.job_id, 'diary.written', 'diary', new.id,
      'Site diary for ' || to_char(new.diary_date, 'Dy DD Mon') || ' written by ' || coalesce(new.created_by_name, 'someone') || ' (' || v_company || ')');
    for v_user in select * from app.office_recipients(new.job_id, false) loop
      perform app.notify(v_user, 'diary.written', 'Site diary on ' || v_job.job_number || ' — ' || to_char(new.diary_date, 'Dy DD Mon'),
        left(new.work_done, 140) || ' — ' || coalesce(new.created_by_name, ''), '/office/jobs/' || new.job_id || '/diary', new.job_id);
    end loop;
  else
    perform app.write_activity(new.job_id, 'diary.updated', 'diary', new.id,
      'Site diary for ' || to_char(new.diary_date, 'Dy DD Mon') || ' updated by ' || coalesce(new.updated_by_name, 'someone'));
  end if;
  return null;
end;
$$;
create trigger site_diaries_audit after insert or update on public.site_diaries
  for each row execute function app.audit_site_diaries();

alter table public.site_diaries enable row level security;
create policy site_diaries_select on public.site_diaries for select to authenticated
  using (app.can_see_diary(job_id, company_id));
create policy site_diaries_insert on public.site_diaries for insert to authenticated
  with check (app.has_job_access(job_id) and company_id = app.my_company_id());
create policy site_diaries_update on public.site_diaries for update to authenticated
  using (app.can_see_diary(job_id, company_id) and (app.is_staff() or app.has_job_access(job_id)))
  with check (app.can_see_diary(job_id, company_id));
create policy site_diaries_delete on public.site_diaries for delete to authenticated
  using (app.is_staff());
grant select, insert, update, delete on public.site_diaries to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Timesheets: tell the office when a lad's day is in (the first entry of
--    that day), so it can be checked and approved.
-- ---------------------------------------------------------------------------
create or replace function app.notify_timesheet_in()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
  v_admin uuid;
begin
  if not app.is_api_context() then
    return null;
  end if;
  -- Only the first entry of the day; extra jobs that day don't alert again.
  if exists (select 1 from public.timesheets t where t.user_id = new.user_id and t.work_date = new.work_date and t.id <> new.id) then
    return null;
  end if;
  select p.full_name into v_name from public.profiles p where p.id = new.user_id;
  for v_admin in select * from app.admin_recipients() loop
    perform app.notify(v_admin, 'timesheet.in', 'Timesheet in: ' || v_name || ' — ' || to_char(new.work_date, 'Dy DD Mon'),
      'Waiting to be checked and approved.', '/office/timesheets/week/' || new.user_id || '?week=' || to_char(date_trunc('week', new.work_date), 'YYYY-MM-DD'), new.job_id);
  end loop;
  return null;
end;
$$;
create trigger timesheets_notify_in after insert on public.timesheets
  for each row execute function app.notify_timesheet_in();

revoke execute on all functions in schema app from public;
grant execute on function
  app.is_api_context(), app.now(), app.current_role(), app.is_staff(), app.is_admin(), app.my_company_id(),
  app.has_job_access(uuid), app.has_area_access(uuid, uuid), app.can_see_document(uuid), app.can_see_revision(uuid),
  app.can_see_report(uuid), app.can_see_report_row(uuid, uuid, uuid, uuid, boolean), app.is_my_assignment(uuid),
  app.minutes_between(time, time), app.can_keep_timesheet(), app.can_see_handover(uuid), app.can_see_daywork(uuid), app.can_see_delivery(uuid),
  app.can_read_storage_object(text), app.is_msw_member(), app.delivery_jobs(), app.can_manage_certificates(uuid), app.can_do_site_visits(),
  app.is_company_boss(), app.is_my_person(uuid), app.can_see_cards(uuid), app.can_manage_cards(uuid), app.can_edit_certificates(uuid),
  app.can_see_variation(uuid), app.can_see_invoices(uuid), app.can_see_diary(uuid, uuid)
to authenticated;
