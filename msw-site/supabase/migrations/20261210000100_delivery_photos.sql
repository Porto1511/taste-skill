-- Delivery notes: photos as proof of what arrived (up to 8).
create table public.delivery_photos (
  id            uuid primary key default gen_random_uuid(),
  delivery_id   uuid not null references public.deliveries (id) on delete cascade,
  storage_path  text not null unique,
  caption       text check (caption is null or length(caption) <= 300),
  file_size     integer,
  width         integer,
  height        integer,
  created_at    timestamptz not null default now()
);
create index delivery_photos_idx on public.delivery_photos (delivery_id);

alter table public.delivery_photos enable row level security;
-- Whoever can see the delivery note can see its photos.
create policy delivery_photos_select on public.delivery_photos for select to authenticated
  using (app.can_see_delivery(delivery_id));
-- Only the person who recorded the delivery adds its photos.
create policy delivery_photos_insert on public.delivery_photos for insert to authenticated
  with check (exists (select 1 from public.deliveries d where d.id = delivery_id and d.captured_by = auth.uid()));
-- A signed delivery note is a record: no update or delete through the API.
grant select, insert on public.delivery_photos to authenticated;

-- Files: the photo is readable by anyone who can see the delivery note.
create or replace function app.can_read_storage_object(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    exists (select 1 from public.document_revisions r
            where r.storage_path = p_name and app.user_can_see_revision(auth.uid(), r.id))
    or exists (select 1 from public.report_photos ph
               where ph.storage_path = p_name and app.user_can_see_report(auth.uid(), ph.report_id))
    or exists (select 1 from public.handovers h
               where (h.signature_path = p_name or h.msw_signature_path = p_name) and app.can_see_handover(h.id))
    or exists (select 1 from public.handover_photos hp where hp.storage_path = p_name and app.can_see_handover(hp.handover_id))
    or exists (select 1 from public.dayworks d
               where (d.client_signature_path = p_name or d.msw_signature_path = p_name) and app.can_see_daywork(d.id))
    or exists (select 1 from public.deliveries v
               where (v.receiver_signature_path = p_name or v.driver_signature_path = p_name) and app.can_see_delivery(v.id))
    or exists (select 1 from public.company_certificates c
               where c.storage_path = p_name and app.can_manage_certificates(c.company_id))
    or exists (select 1 from public.site_visit_photos sp where sp.storage_path = p_name and app.can_do_site_visits())
    or exists (select 1 from public.operative_cards oc where oc.storage_path = p_name and app.can_see_cards(oc.user_id))
    or exists (select 1 from public.variations va
               where (va.client_signature_path = p_name or va.operative_signature_path = p_name) and app.can_see_variation(va.id))
    or exists (select 1 from public.variation_photos vp where vp.storage_path = p_name and app.can_see_variation(vp.variation_id))
    or exists (select 1 from public.subcontractor_invoices si where si.storage_path = p_name and app.can_see_invoices(si.company_id))
    or exists (select 1 from public.delivery_photos dp where dp.storage_path = p_name and app.can_see_delivery(dp.delivery_id))
  )
$$;

