-- Fix: ticking a subcontractor manager onto a job their company didn't have yet
-- failed with "That record already exists". Giving the company the job adds its
-- manager automatically, and then the manager was added a second time.
create or replace function public.grant_job_access(
  p_job uuid,
  p_user_ids uuid[],
  p_all_areas boolean,
  p_area_ids uuid[] default '{}',
  p_attendance_from date default null,
  p_attendance_to date default null,
  p_note text default null,
  p_can_view_company_reports boolean default false
)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  v_user uuid;
  v_role public.app_role;
  v_assignment uuid;
  v_count integer := 0;
  v_areas uuid[] := coalesce(p_area_ids, '{}');
begin
  if not app.is_admin() then
    raise exception 'Only Newby administrators can change job access' using errcode = '42501';
  end if;
  if p_user_ids is null or cardinality(p_user_ids) = 0 then
    raise exception 'Select at least one person' using errcode = '22023';
  end if;
  if not exists (select 1 from public.jobs j where j.id = p_job) then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from unnest(v_areas) as x(area_id)
    where not exists (select 1 from public.job_areas ja where ja.id = x.area_id and ja.job_id = p_job)
  ) then
    raise exception 'Selected areas must belong to this job' using errcode = '22023';
  end if;
  if p_attendance_from is not null and p_attendance_to is not null and p_attendance_to < p_attendance_from then
    raise exception 'Attendance end date is before the start date' using errcode = '22023';
  end if;

  foreach v_user in array (select array_agg(distinct u) from unnest(p_user_ids) u) loop
    select p.role into v_role from public.profiles p where p.id = v_user and p.active;
    if v_role is null then
      raise exception 'One of the selected people is not an active account' using errcode = '22023';
    end if;
    if v_role in ('admin', 'office') then
      continue; -- Newby office users already see every job
    end if;

    -- A subcontractor person ticked straight onto a job: give their company the job first.
    -- Doing that adds the company's manager(s) automatically, so look for their row after.
    insert into public.job_companies (job_id, company_id, granted_by)
    select p_job, p.company_id, auth.uid()
    from public.profiles p join public.companies c on c.id = p.company_id and not c.is_msw
    where p.id = v_user
      and not exists (select 1 from public.job_companies jc
                      where jc.job_id = p_job and jc.company_id = p.company_id and jc.revoked_at is null);

    select a.id into v_assignment
    from public.job_assignments a
    where a.job_id = p_job and a.user_id = v_user and a.revoked_at is null;

    if v_assignment is null then
      insert into public.job_assignments (
        job_id, user_id, all_areas, attendance_from, attendance_to, note,
        can_view_company_reports, granted_by
      ) values (
        p_job, v_user, p_all_areas, p_attendance_from, p_attendance_to, nullif(trim(p_note), ''),
        coalesce(p_can_view_company_reports, false) and v_role = 'manager', auth.uid()
      )
      returning id into v_assignment;
    else
      update public.job_assignments set
        all_areas = p_all_areas,
        attendance_from = p_attendance_from,
        attendance_to = p_attendance_to,
        note = nullif(trim(p_note), ''),
        can_view_company_reports = coalesce(p_can_view_company_reports, false) and v_role = 'manager'
      where id = v_assignment;
      delete from public.assignment_areas where assignment_id = v_assignment;
    end if;

    if not p_all_areas and cardinality(v_areas) > 0 then
      insert into public.assignment_areas (assignment_id, area_id)
      select v_assignment, x from unnest(v_areas) as x group by x;
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
