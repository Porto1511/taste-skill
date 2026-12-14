-- =============================================================================
-- Newby Site — PPE issue.
--
--   * The office picks a person and the items (e.g. 2 x gloves, size L).
--   * The person gets an alert, and signs on their own phone once they have them.
--   * Everything stays on record under that person: what, when, who issued it,
--     and their signature.
--   * Who sees what: the office sees everyone's.  A person sees their own.
--     A company's manager sees their own people's.
-- =============================================================================

create table public.ppe_issues (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  note            text check (note is null or length(note) <= 1000),
  status          text not null default 'awaiting' check (status in ('awaiting', 'signed', 'cancelled')),
  issued_by       uuid references public.profiles (id) on delete set null,
  issued_by_name  text,
  issued_at       timestamptz not null default now(),
  signed_at       timestamptz,
  signature_path  text unique,
  cancelled_at    timestamptz,
  constraint ppe_signed check ((status = 'signed') = (signed_at is not null and signature_path is not null))
);
create index ppe_issues_user_idx on public.ppe_issues (user_id, issued_at desc);
create index ppe_issues_status_idx on public.ppe_issues (status, issued_at desc);

create table public.ppe_issue_items (
  id         uuid primary key default gen_random_uuid(),
  issue_id   uuid not null references public.ppe_issues (id) on delete cascade,
  item       text not null check (length(trim(item)) between 2 and 80),
  size       text check (size is null or length(size) <= 20),
  quantity   int not null default 1 check (quantity between 1 and 999),
  sort_order int not null default 0
);
create index ppe_issue_items_issue_idx on public.ppe_issue_items (issue_id, sort_order);

create or replace function app.can_see_ppe(p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select app.user_is_staff(auth.uid()) or p_user = auth.uid() or app.is_my_person(p_user) $$;

create or replace function app.ppe_issues_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if app.is_api_context() then
    new.issued_by := auth.uid();
    new.issued_at := now();
    new.status := 'awaiting';
    new.signed_at := null;
    new.signature_path := null;
    new.cancelled_at := null;
  end if;
  select p.full_name into new.issued_by_name from public.profiles p where p.id = new.issued_by;
  if not exists (select 1 from public.profiles p where p.id = new.user_id and p.active) then
    raise exception 'That person''s login is switched off.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger ppe_issues_before_insert before insert on public.ppe_issues
  for each row execute function app.ppe_issues_before_insert();

-- Tell the person once the items are in (deferred to the end of the transaction).
create or replace function app.ppe_issues_notify()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_list text;
begin
  select string_agg(i.quantity || ' x ' || i.item || coalesce(' (' || i.size || ')', ''), ', ' order by i.sort_order)
    into v_list from public.ppe_issue_items i where i.issue_id = new.id;
  if new.status <> 'awaiting' then return null; end if;
  perform app.notify(new.user_id, 'ppe.issued', 'PPE to sign for',
    coalesce(v_list, 'PPE') || '. Sign once you''ve got it.', '/ppe/' || new.id, null);
  return null;
end;
$$;
create constraint trigger ppe_issues_notify after insert on public.ppe_issues
  deferrable initially deferred
  for each row execute function app.ppe_issues_notify();

alter table public.ppe_issues enable row level security;
create policy ppe_issues_select on public.ppe_issues for select to authenticated
  using (app.can_see_ppe(user_id));
create policy ppe_issues_insert on public.ppe_issues for insert to authenticated
  with check (app.is_staff());
grant select, insert on public.ppe_issues to authenticated;

alter table public.ppe_issue_items enable row level security;
create policy ppe_issue_items_select on public.ppe_issue_items for select to authenticated
  using (exists (select 1 from public.ppe_issues x where x.id = issue_id and app.can_see_ppe(x.user_id)));
create policy ppe_issue_items_insert on public.ppe_issue_items for insert to authenticated
  with check (app.is_staff() and exists (select 1 from public.ppe_issues x where x.id = issue_id and x.status = 'awaiting'));
grant select, insert on public.ppe_issue_items to authenticated;

-- The person signs for their own PPE.  Only they can, and only once.
create or replace function public.sign_ppe_issue(p_issue uuid, p_signature_path text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v public.ppe_issues;
begin
  select * into v from public.ppe_issues x where x.id = p_issue for update;
  if v.id is null or v.user_id <> auth.uid() then
    raise exception 'You can only sign for your own PPE.' using errcode = '42501';
  end if;
  if v.status <> 'awaiting' then
    raise exception 'Already signed or cancelled.' using errcode = '22023';
  end if;
  update public.ppe_issues set status = 'signed', signed_at = now(), signature_path = p_signature_path where id = p_issue;
  perform app.notify(v.issued_by, 'ppe.signed', 'PPE signed for',
    (select p.full_name from public.profiles p where p.id = v.user_id) || ' signed for their PPE.', '/office/ppe', null);
end;
$$;

-- The office cancels an issue that hasn't been signed (e.g. issued by mistake).
create or replace function public.cancel_ppe_issue(p_issue uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_staff() then
    raise exception 'Only the office can cancel PPE.' using errcode = '42501';
  end if;
  update public.ppe_issues set status = 'cancelled', cancelled_at = now() where id = p_issue and status = 'awaiting';
  if not found then
    raise exception 'Already signed or cancelled.' using errcode = '22023';
  end if;
end;
$$;

revoke execute on function public.sign_ppe_issue(uuid, text), public.cancel_ppe_issue(uuid) from public;
grant execute on function public.sign_ppe_issue(uuid, text), public.cancel_ppe_issue(uuid) to authenticated;
revoke execute on function app.can_see_ppe(uuid) from public;
grant execute on function app.can_see_ppe(uuid) to authenticated;
