-- =============================================================================
-- Newby Site — nets register and yard stock.
--
-- Nets
--   * Every net has the number on its tag (the ON!Track "scan code"), its
--     serial number, maker and size.  The office loads them from a spreadsheet.
--   * Lads scan a tag (or type the number) to put a net on a job or bring it
--     back to the yard, and to log an inspection.  Everything is kept as history.
--   * The test certificate (a PDF) is kept on the net.  The office drops the
--     certificate PDFs in, named by serial number, and they're matched up.
--
-- Yard stock
--   * The office keeps the list (screws, shots, ENPs, studs, ferrules...) and
--     how many are in the yard.  Stock-takes set the count.
--   * Lads log what they take, and for which job.  It comes off the count.
--   * When an item drops to its low level the office gets an alert.
--   * Lads can ask for stock to be ordered, from the list.
--
-- Who: anyone at Newby sees both.  Lads move nets onto jobs they're on, log
-- inspections and take stock.  The office does everything else.
-- =============================================================================

-- ---------------------------------------------------------------- Nets -------
create table public.nets (
  id                   uuid primary key default gen_random_uuid(),
  scan_code            text not null check (length(trim(scan_code)) between 1 and 60),
  serial               text check (serial is null or length(serial) <= 60),
  inventory_no         text check (inventory_no is null or length(inventory_no) <= 60),
  manufacturer         text check (manufacturer is null or length(manufacturer) <= 80),
  model                text check (model is null or length(model) <= 120),
  size                 text check (size is null or length(size) <= 30),
  name                 text check (name is null or length(name) <= 120),
  status               text not null default 'yard' check (status in ('yard', 'on_job', 'quarantine', 'retired')),
  job_id               uuid references public.jobs (id) on delete set null,
  cert_path            text unique,
  cert_name            text,
  cert_uploaded_at     timestamptz,
  last_inspected_at    timestamptz,
  last_inspection      text check (last_inspection is null or last_inspection in ('pass', 'fail')),
  moved_at             timestamptz,
  created_at           timestamptz not null default now(),
  constraint nets_job_status check ((status = 'on_job') = (job_id is not null))
);
create unique index nets_scan_code_key on public.nets (lower(trim(scan_code)));
create index nets_serial_idx on public.nets (lower(serial));
create index nets_job_idx on public.nets (job_id) where job_id is not null;

create table public.net_events (
  id         uuid primary key default gen_random_uuid(),
  net_id     uuid not null references public.nets (id) on delete cascade,
  kind       text not null check (kind in ('added', 'to_job', 'to_yard', 'inspected', 'cert', 'quarantine', 'retired', 'note')),
  job_id     uuid references public.jobs (id) on delete set null,
  job_label  text,
  result     text check (result is null or result in ('pass', 'fail')),
  note       text check (note is null or length(note) <= 1000),
  by_user    uuid references public.profiles (id) on delete set null,
  by_name    text,
  at         timestamptz not null default now()
);
create index net_events_net_idx on public.net_events (net_id, at desc);
create index net_events_job_idx on public.net_events (job_id, at desc) where job_id is not null;

create or replace function app.net_event(p_net uuid, p_kind text, p_job uuid, p_result text, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.net_events (net_id, kind, job_id, job_label, result, note, by_user, by_name, at)
  values (p_net, p_kind, p_job,
          (select j.job_number || ' ' || j.name from public.jobs j where j.id = p_job),
          p_result, nullif(trim(coalesce(p_note, '')), ''), auth.uid(),
          (select p.full_name from public.profiles p where p.id = auth.uid()), app.now());
end;
$$;

alter table public.nets enable row level security;
create policy nets_select on public.nets for select to authenticated using (app.is_msw_member());
create policy nets_insert on public.nets for insert to authenticated with check (app.is_staff());
create policy nets_update on public.nets for update to authenticated using (app.is_staff()) with check (app.is_staff());
create policy nets_delete on public.nets for delete to authenticated using (app.is_admin());
grant select, insert, update, delete on public.nets to authenticated;

alter table public.net_events enable row level security;
create policy net_events_select on public.net_events for select to authenticated using (app.is_msw_member());
create policy net_events_insert on public.net_events for insert to authenticated with check (app.is_staff());
grant select, insert on public.net_events to authenticated;

-- Put a net on a job (p_job) or back in the yard (p_job null).
-- Lads can only move nets onto jobs they're on.  A failed or retired net can't go to a job.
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
  if not (app.is_staff() or app.has_job_access(p_job)) then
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

-- Log an inspection.  A fail takes the net out of use (quarantine) and tells the office.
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
    for r in select app.office_recipients(null, true) loop
      perform app.notify(r, 'net.failed', 'Net failed inspection',
        'Net ' || v.scan_code || coalesce(' (' || v.size || ')', '') || ': ' || trim(p_note) || '. Taken out of use.',
        '/office/nets/' || v.id, v.job_id);
    end loop;
  end if;
end;
$$;

grant execute on function public.move_net(uuid, uuid, text) to authenticated;
grant execute on function public.inspect_net(uuid, text, text) to authenticated;

-- ---------------------------------------------------------- Yard stock -------
create table public.stock_items (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 2 and 80),
  unit        text not null default 'box' check (length(trim(unit)) between 1 and 20),
  on_hand     int not null default 0,
  low_at      int not null default 0 check (low_at >= 0),
  active      boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);
create unique index stock_items_name_key on public.stock_items (lower(trim(name)));

create table public.stock_moves (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references public.stock_items (id) on delete cascade,
  kind        text not null check (kind in ('take', 'delivery', 'count', 'return')),
  change      int not null,
  balance     int not null,
  job_id      uuid references public.jobs (id) on delete set null,
  job_label   text,
  note        text check (note is null or length(note) <= 500),
  by_user     uuid references public.profiles (id) on delete set null,
  by_name     text,
  at          timestamptz not null default now()
);
create index stock_moves_item_idx on public.stock_moves (item_id, at desc);
create index stock_moves_at_idx on public.stock_moves (at desc);

create table public.stock_orders (
  id            uuid primary key default gen_random_uuid(),
  requested_by  uuid references public.profiles (id) on delete set null,
  by_name       text,
  note          text check (note is null or length(note) <= 500),
  status        text not null default 'open' check (status in ('open', 'ordered', 'received', 'cancelled')),
  created_at    timestamptz not null default now(),
  handled_by    uuid references public.profiles (id) on delete set null,
  handled_at    timestamptz
);
create index stock_orders_status_idx on public.stock_orders (status, created_at desc);

create table public.stock_order_lines (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.stock_orders (id) on delete cascade,
  item_id    uuid references public.stock_items (id) on delete set null,
  item_name  text not null,
  quantity   int not null check (quantity between 1 and 9999),
  sort_order int not null default 0
);
create index stock_order_lines_order_idx on public.stock_order_lines (order_id, sort_order);

alter table public.stock_items enable row level security;
create policy stock_items_select on public.stock_items for select to authenticated using (app.is_msw_member());
create policy stock_items_write on public.stock_items for all to authenticated using (app.is_staff()) with check (app.is_staff());
grant select, insert, update, delete on public.stock_items to authenticated;

alter table public.stock_moves enable row level security;
create policy stock_moves_select on public.stock_moves for select to authenticated using (app.is_msw_member());
grant select on public.stock_moves to authenticated;

alter table public.stock_orders enable row level security;
create policy stock_orders_select on public.stock_orders for select to authenticated
  using (app.is_staff() or requested_by = auth.uid());
grant select on public.stock_orders to authenticated;

alter table public.stock_order_lines enable row level security;
create policy stock_order_lines_select on public.stock_order_lines for select to authenticated
  using (exists (select 1 from public.stock_orders o where o.id = order_id and (app.is_staff() or o.requested_by = auth.uid())));
grant select on public.stock_order_lines to authenticated;

-- One stock change.  Kinds: take (lad takes it), return (brings it back),
-- delivery (office books stock in), count (stock-take: sets the number).
-- Tells the office when an item first drops to its low level.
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
    for r in select app.office_recipients(null, true) loop
      perform app.notify(r, 'stock.low', 'Low stock: ' || v.name,
        v_new || ' ' || v.unit || ' left in the yard (low level ' || v.low_at || ').', '/office/stock', null);
    end loop;
  end if;
  return v_new;
end;
$$;

-- A lad takes (or returns) several items in one go.  p_lines: [{"item": uuid, "qty": int}, ...]
create or replace function public.take_stock(p_lines jsonb, p_job uuid, p_note text default null, p_return boolean default false)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  l jsonb;
begin
  if not app.is_msw_member() then raise exception 'Only Newby can take yard stock.' using errcode = '42501'; end if;
  if p_job is not null and not (app.is_staff() or app.has_job_access(p_job)) then
    raise exception 'You can only book stock to jobs you''re on.' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then raise exception 'Pick what you''re taking.' using errcode = '22023'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    perform app.stock_change((l->>'item')::uuid, case when p_return then 'return' else 'take' end, (l->>'qty')::int, p_job, p_note);
  end loop;
end;
$$;

-- Office: book a delivery in, or set the count after a stock-take.
create or replace function public.office_stock(p_item uuid, p_kind text, p_qty int, p_note text default null)
returns int
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_staff() then raise exception 'Office only.' using errcode = '42501'; end if;
  if p_kind not in ('delivery', 'count') then raise exception 'Unknown change.' using errcode = '22023'; end if;
  return app.stock_change(p_item, p_kind, p_qty, null, p_note);
end;
$$;

-- A lad asks for stock to be ordered.  p_lines: [{"item": uuid, "qty": int}, ...]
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
  for r in select app.office_recipients(null, true) loop
    perform app.notify(r, 'stock.order', 'Stock wanted',
      (select p.full_name from public.profiles p where p.id = auth.uid()) || ' asked for: ' || v_list, '/office/stock#orders', null);
  end loop;
  return v_id;
end;
$$;

-- Office marks an order ordered / received / cancelled.  Received books the stock in.
create or replace function public.handle_stock_order(p_order uuid, p_status text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v public.stock_orders;
  l record;
begin
  if not app.is_staff() then raise exception 'Office only.' using errcode = '42501'; end if;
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

grant execute on function public.take_stock(jsonb, uuid, text, boolean) to authenticated;
grant execute on function public.office_stock(uuid, text, int, text) to authenticated;
grant execute on function public.request_stock(jsonb, text) to authenticated;
grant execute on function public.handle_stock_order(uuid, text) to authenticated;
