-- A "Yard" tick-box on a Newby lad (Billy's yard lead).  Ticked, they run the
-- yard without the rest of the office: put any net on any job, change a net's
-- status, book stock in, do stock-takes, add stock items, deal with orders and
-- issue PPE.  They also see the job list and Newby's people for that.
-- Office staff can always do all of this.

alter table public.profiles add column yard boolean not null default false;

create or replace function app.can_run_yard()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.user_is_staff(auth.uid())
      or exists (select 1 from public.profiles p join public.companies c on c.id = p.company_id
                 where p.id = auth.uid() and p.active and c.is_msw and p.yard)
$$;
revoke execute on function app.can_run_yard() from public;
grant execute on function app.can_run_yard() to authenticated;

-- Job names for the nets and yard pages.  A yard lead gets every job (to put nets
-- on); anyone else only the jobs they're on.  A function rather than a jobs
-- policy, so a yard lead's own job list on the phone stays just their jobs.
create or replace function public.yard_jobs()
returns table (id uuid, job_number text, name text, status text)
language sql stable security definer set search_path = ''
as $$
  select j.id, j.job_number::text, j.name::text, j.status::text from public.jobs j
  where app.is_msw_member() and (app.can_run_yard() or app.has_job_access(j.id))
$$;
revoke execute on function public.yard_jobs() from public;
grant execute on function public.yard_jobs() to authenticated;

-- A yard lead sees Newby's people (to issue PPE).
create policy profiles_select_yard on public.profiles for select to authenticated
  using (app.can_run_yard() and exists (select 1 from public.companies c where c.id = company_id and c.is_msw));

-- Nets
drop policy nets_insert on public.nets;
drop policy nets_update on public.nets;
drop policy net_events_insert on public.net_events;
create policy nets_insert on public.nets for insert to authenticated with check (app.can_run_yard());
create policy nets_update on public.nets for update to authenticated using (app.can_run_yard()) with check (app.can_run_yard());
create policy net_events_insert on public.net_events for insert to authenticated with check (app.can_run_yard());

create or replace function public.move_net(p_net uuid, p_job uuid, p_note text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v public.nets;
begin
  if not app.is_msw_member() then
    raise exception 'Only Newby can move nets.' using errcode = '42501';
  end if;
  select * into v from public.nets n where n.id = p_net for update;
  if v.id is null then raise exception 'Net not found.' using errcode = '22023'; end if;
  if p_job is null then
    if v.status = 'yard' then return 'already'; end if;
    update public.nets set status = case when status = 'on_job' then 'yard' else status end, job_id = null, moved_at = app.now() where id = p_net;
    perform app.net_event(p_net, 'to_yard', v.job_id, null, p_note);
    return 'moved';
  end if;
  if not (app.can_run_yard() or app.has_job_access(p_job)) then
    raise exception 'You can only put nets on jobs you''re on.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.jobs j where j.id = p_job and j.status in ('live', 'planned')) then
    raise exception 'That job isn''t live.' using errcode = '22023';
  end if;
  if v.status in ('quarantine', 'retired') then
    raise exception 'This net is % and can''t go to a job.', case v.status when 'quarantine' then 'in quarantine' else 'retired' end using errcode = '22023';
  end if;
  if v.status = 'on_job' and v.job_id = p_job then return 'already'; end if;
  update public.nets set status = 'on_job', job_id = p_job, moved_at = app.now() where id = p_net;
  perform app.net_event(p_net, 'to_job', p_job, null, p_note);
  return 'moved';
end;
$$;

-- Stock
drop policy stock_items_write on public.stock_items;
drop policy stock_orders_select on public.stock_orders;
drop policy stock_order_lines_select on public.stock_order_lines;
create policy stock_items_write on public.stock_items for all to authenticated using (app.can_run_yard()) with check (app.can_run_yard());
create policy stock_orders_select on public.stock_orders for select to authenticated
  using (app.can_run_yard() or requested_by = auth.uid());
create policy stock_order_lines_select on public.stock_order_lines for select to authenticated
  using (exists (select 1 from public.stock_orders o where o.id = order_id and (app.can_run_yard() or o.requested_by = auth.uid())));

create or replace function public.take_stock(p_lines jsonb, p_job uuid, p_note text default null, p_return boolean default false)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  l jsonb;
begin
  if not app.is_msw_member() then raise exception 'Only Newby can take yard stock.' using errcode = '42501'; end if;
  if p_job is not null and not (app.can_run_yard() or app.has_job_access(p_job)) then
    raise exception 'You can only book stock to jobs you''re on.' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then raise exception 'Pick what you''re taking.' using errcode = '22023'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    perform app.stock_change((l->>'item')::uuid, case when p_return then 'return' else 'take' end, (l->>'qty')::int, p_job, p_note);
  end loop;
end;
$$;

create or replace function public.office_stock(p_item uuid, p_kind text, p_qty int, p_note text default null)
returns int
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.can_run_yard() then raise exception 'Office only.' using errcode = '42501'; end if;
  if p_kind not in ('delivery', 'count') then raise exception 'Unknown change.' using errcode = '22023'; end if;
  return app.stock_change(p_item, p_kind, p_qty, null, p_note);
end;
$$;

create or replace function public.handle_stock_order(p_order uuid, p_status text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v public.stock_orders;
  l record;
begin
  if not app.can_run_yard() then raise exception 'Office only.' using errcode = '42501'; end if;
  if p_status not in ('ordered', 'received', 'cancelled') then raise exception 'Unknown status.' using errcode = '22023'; end if;
  select * into v from public.stock_orders o where o.id = p_order for update;
  if v.id is null then raise exception 'Order not found.' using errcode = '22023'; end if;
  if v.status in ('received', 'cancelled') then raise exception 'That order is already closed.' using errcode = '22023'; end if;
  update public.stock_orders set status = p_status, handled_by = auth.uid(), handled_at = app.now() where id = p_order;
  if p_status = 'received' then
    for l in select * from public.stock_order_lines where order_id = p_order and item_id is not null loop
      perform app.stock_change(l.item_id, 'delivery', l.quantity, null, 'Order from ' || coalesce(v.by_name, 'site'));
    end loop;
  end if;
  if p_status in ('ordered', 'received') then
    perform app.notify(v.requested_by, 'stock.order', case p_status when 'ordered' then 'Stock ordered' else 'Stock in the yard' end,
      case p_status when 'ordered' then 'The office has ordered what you asked for.' else 'What you asked for is in the yard.' end,
      '/yard', null);
  end if;
end;
$$;

-- PPE
create or replace function app.can_see_ppe(p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select app.user_is_staff(auth.uid()) or p_user = auth.uid() or app.is_my_person(p_user) or app.can_run_yard() $$;

drop policy ppe_issues_insert on public.ppe_issues;
drop policy ppe_issue_items_insert on public.ppe_issue_items;
create policy ppe_issues_insert on public.ppe_issues for insert to authenticated
  with check (app.can_run_yard());
create policy ppe_issue_items_insert on public.ppe_issue_items for insert to authenticated
  with check (app.can_run_yard() and exists (select 1 from public.ppe_issues x where x.id = issue_id and x.status = 'awaiting'));

create or replace function public.cancel_ppe_issue(p_issue uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.can_run_yard() then
    raise exception 'Only the office or yard can cancel PPE.' using errcode = '42501';
  end if;
  update public.ppe_issues set status = 'cancelled', cancelled_at = now() where id = p_issue and status = 'awaiting';
  if not found then
    raise exception 'Already signed or cancelled.' using errcode = '22023';
  end if;
end;
$$;

-- Yard alerts (low stock, stock wanted, a failed net) go to the office and to
-- anyone who runs the yard.
create or replace function app.yard_recipients()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select app.office_recipients(null, true)
  union
  select p.id from public.profiles p join public.companies c on c.id = p.company_id
  where p.active and c.is_msw and p.yard
$$;

create or replace function public.inspect_net(p_net uuid, p_result text, p_note text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v public.nets;
  r uuid;
begin
  if not app.is_msw_member() then
    raise exception 'Only Newby can inspect nets.' using errcode = '42501';
  end if;
  if p_result not in ('pass', 'fail') then raise exception 'Pass or fail?' using errcode = '22023'; end if;
  if p_result = 'fail' and length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Say what''s wrong with it.' using errcode = '22023';
  end if;
  select * into v from public.nets n where n.id = p_net for update;
  if v.id is null then raise exception 'Net not found.' using errcode = '22023'; end if;
  update public.nets set last_inspected_at = app.now(), last_inspection = p_result,
    status = case when p_result = 'fail' and status <> 'retired' then 'quarantine' else status end,
    job_id = case when p_result = 'fail' then null else job_id end
  where id = p_net;
  perform app.net_event(p_net, 'inspected', v.job_id, p_result, p_note);
  if p_result = 'fail' then
    for r in select app.yard_recipients() loop
      perform app.notify(r, 'net.failed', 'Net failed inspection',
        'Net ' || v.scan_code || coalesce(' (' || v.size || ')', '') || ': ' || trim(p_note) || '. Taken out of use.',
        '/office/nets/' || v.id, v.job_id);
    end loop;
  end if;
end;
$$;

create or replace function app.stock_change(p_item uuid, p_kind text, p_qty int, p_job uuid, p_note text)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v public.stock_items;
  v_new int;
  r uuid;
begin
  select * into v from public.stock_items s where s.id = p_item for update;
  if v.id is null or not v.active then raise exception 'That item isn''t on the list.' using errcode = '22023'; end if;
  if p_kind = 'count' then
    if p_qty < 0 then raise exception 'A count can''t be below 0.' using errcode = '22023'; end if;
    v_new := p_qty;
  else
    if p_qty < 1 then raise exception 'How many?' using errcode = '22023'; end if;
    v_new := v.on_hand + case when p_kind = 'take' then -p_qty else p_qty end;
  end if;
  update public.stock_items set on_hand = v_new where id = p_item;
  insert into public.stock_moves (item_id, kind, change, balance, job_id, job_label, note, by_user, by_name, at)
  values (p_item, p_kind, v_new - v.on_hand, v_new, p_job,
          (select j.job_number || ' ' || j.name from public.jobs j where j.id = p_job),
          nullif(trim(coalesce(p_note, '')), ''), auth.uid(),
          (select p.full_name from public.profiles p where p.id = auth.uid()), app.now());
  if v.low_at > 0 and v_new <= v.low_at and v.on_hand > v.low_at then
    for r in select app.yard_recipients() loop
      perform app.notify(r, 'stock.low', 'Low stock: ' || v.name,
        v_new || ' ' || v.unit || ' left in the yard (low level ' || v.low_at || ').', '/office/stock', null);
    end loop;
  end if;
  return v_new;
end;
$$;

create or replace function public.request_stock(p_lines jsonb, p_note text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  l jsonb;
  n int := 0;
  v_list text;
  r uuid;
begin
  if not app.is_msw_member() then raise exception 'Only Newby can order stock.' using errcode = '42501'; end if;
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then raise exception 'Pick what''s needed.' using errcode = '22023'; end if;
  insert into public.stock_orders (id, requested_by, by_name, note, created_at)
  values (v_id, auth.uid(), (select p.full_name from public.profiles p where p.id = auth.uid()), nullif(trim(coalesce(p_note, '')), ''), app.now());
  for l in select * from jsonb_array_elements(p_lines) loop
    if (l->>'qty')::int < 1 then raise exception 'How many?' using errcode = '22023'; end if;
    insert into public.stock_order_lines (order_id, item_id, item_name, quantity, sort_order)
    select v_id, s.id, s.name, (l->>'qty')::int, n from public.stock_items s where s.id = (l->>'item')::uuid and s.active;
    if not found then raise exception 'That item isn''t on the list.' using errcode = '22023'; end if;
    n := n + 1;
  end loop;
  select string_agg(quantity || ' x ' || item_name, ', ' order by sort_order) into v_list from public.stock_order_lines where order_id = v_id;
  for r in select app.yard_recipients() loop
    perform app.notify(r, 'stock.order', 'Stock wanted',
      (select p.full_name from public.profiles p where p.id = auth.uid()) || ' asked for: ' || v_list, '/office/stock#orders', null);
  end loop;
  return v_id;
end;
$$;

