-- Office alerts: until now a job's alerts went only to its contracts manager
-- (or to admins when the job had none), so an administrator heard nothing about
-- jobs run by someone else.  Each office person now chooses: every job, or only
-- the jobs they manage.  Administrators get every job unless they switch it off.
alter table public.profiles add column alerts_all_jobs boolean;

create or replace function app.office_recipients(p_job uuid, p_all_staff boolean)
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select p.id
  from public.profiles p
  where p.active
    and p.role in ('admin', 'office')
    and (
      p_all_staff
      or coalesce(p.alerts_all_jobs, p.role = 'admin')
      or p.id = (select j.contracts_manager_id from public.jobs j where j.id = p_job)
      or (
        p.role = 'admin'
        and not exists (
          select 1 from public.jobs j
          join public.profiles cm on cm.id = j.contracts_manager_id and cm.active
          where j.id = p_job
        )
      )
    )
$$;

-- An office person sets their own choice (nobody else's).
create or replace function public.set_my_alert_scope(p_all_jobs boolean)
returns void
language sql volatile security definer set search_path = ''
as $$
  update public.profiles set alerts_all_jobs = p_all_jobs
  where id = auth.uid() and role in ('admin', 'office')
$$;
revoke execute on function public.set_my_alert_scope(boolean) from public;
grant execute on function public.set_my_alert_scope(boolean) to authenticated;
