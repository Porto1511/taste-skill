-- =============================================================================
-- Newby Site — toolbox talks.
--
--   * A library of talks (25 examples to start; the office adds, edits, hides).
--   * A talk is given on a job in one of two ways:
--       in_person — whoever gives it reads it out, then passes their phone round:
--                   each lad picks his name (or types it, if he has no login) and signs.
--       sent      — the office (any job) or a company's manager (their own gang)
--                   sends it to a job; each lad gets an alert and signs on his own phone.
--   * "Write your own": a talk written on site for that job, signed the same way.
--   * The words signed are copied onto the session, so later edits to the
--     library never change what someone signed.
--   * Who sees what: the office sees everything.  Everyone else sees talks for
--     their own jobs, and only their own company's signatures.
-- =============================================================================

create table public.toolbox_talks (
  id          uuid primary key default gen_random_uuid(),
  number      int,
  title       text not null check (length(trim(title)) between 3 and 150),
  category    text not null default 'General site' check (length(trim(category)) between 2 and 60),
  body        text not null check (length(trim(body)) between 20 and 20000),
  active      boolean not null default true,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index toolbox_talks_order_idx on public.toolbox_talks (category, number, title);

create table public.toolbox_sessions (
  id              uuid primary key default gen_random_uuid(),
  talk_id         uuid references public.toolbox_talks (id) on delete set null,
  job_id          uuid not null references public.jobs (id) on delete cascade,
  -- Whose gang it's for; null = everyone on the job (office only).
  company_id      uuid references public.companies (id) on delete cascade,
  mode            text not null check (mode in ('in_person', 'sent')),
  title           text not null check (length(trim(title)) between 3 and 150),
  body            text not null check (length(trim(body)) between 10 and 20000),
  site_note       text check (site_note is null or length(site_note) <= 2000),
  custom          boolean not null default false,
  given_by        uuid references public.profiles (id) on delete set null,
  given_by_name   text,
  given_on        date not null default current_date,
  created_at      timestamptz not null default now()
);
create index toolbox_sessions_job_idx on public.toolbox_sessions (job_id, given_on desc);

create table public.toolbox_signatures (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.toolbox_sessions (id) on delete cascade,
  user_id         uuid references public.profiles (id) on delete set null,
  name            text not null check (length(trim(name)) between 2 and 120),
  company_id      uuid references public.companies (id) on delete set null,
  company_name    text check (company_name is null or length(company_name) <= 120),
  signature_path  text not null unique,
  recorded_by     uuid references public.profiles (id) on delete set null,
  signed_at       timestamptz not null default now()
);
create unique index toolbox_signatures_once on public.toolbox_signatures (session_id, user_id) where user_id is not null;
create index toolbox_signatures_session_idx on public.toolbox_signatures (session_id, signed_at);

-- Can the caller see talks given on this job for this company (null = everyone)?
create or replace function app.can_see_toolbox(p_job uuid, p_company uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.user_is_staff(auth.uid())
      or (app.user_has_job_access(auth.uid(), p_job) and (p_company is null or p_company = app.my_company_id()))
$$;

-- Is p_user someone this talk is for (on the job, and in the right company)?
create or replace function app.toolbox_person_ok(p_session uuid, p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.toolbox_sessions t join public.profiles p on p.id = p_user
    where t.id = p_session and p.active and p.role in ('operative', 'manager')
      and app.user_has_job_access(p_user, t.job_id)
      and (t.company_id is null or p.company_id = t.company_id)
  )
$$;

-- ---------------------------------------------------------------------------
-- Sessions
-- ---------------------------------------------------------------------------
create or replace function app.toolbox_sessions_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if app.is_api_context() then
    new.given_by := auth.uid();
    new.created_at := now();
    if not app.user_is_staff(auth.uid()) then
      new.company_id := app.my_company_id();   -- a gang's own talk
    end if;
  end if;
  select p.full_name into new.given_by_name from public.profiles p where p.id = new.given_by;
  return new;
end;
$$;
create trigger toolbox_sessions_before_insert before insert on public.toolbox_sessions
  for each row execute function app.toolbox_sessions_before_insert();

create or replace function app.audit_toolbox_sessions()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid;
  v_job public.jobs;
begin
  select * into v_job from public.jobs j where j.id = new.job_id;
  perform app.write_activity(new.job_id, 'toolbox.' || new.mode, 'toolbox', new.id,
    'Toolbox talk "' || new.title || '" ' || case when new.mode = 'sent' then 'sent out' else 'given' end
    || ' by ' || coalesce(new.given_by_name, 'someone'));
  if new.mode = 'sent' then
    for v_user in
      select p.id from public.profiles p
      where p.active and p.role in ('operative', 'manager')
        and app.user_has_job_access(p.id, new.job_id)
        and (new.company_id is null or p.company_id = new.company_id)
    loop
      perform app.notify(v_user, 'toolbox.sent', 'Toolbox talk to sign — ' || v_job.job_number,
        new.title || '. Read it and sign to say you''ve had it.', '/jobs/' || new.job_id || '/toolbox/' || new.id, new.job_id);
    end loop;
  end if;
  return null;
end;
$$;
create trigger toolbox_sessions_audit after insert on public.toolbox_sessions
  for each row execute function app.audit_toolbox_sessions();

alter table public.toolbox_sessions enable row level security;
create policy toolbox_sessions_select on public.toolbox_sessions for select to authenticated
  using (app.can_see_toolbox(job_id, company_id));
create policy toolbox_sessions_insert on public.toolbox_sessions for insert to authenticated
  with check (
    app.has_job_access(job_id) and (
      app.is_staff()
      or (company_id = app.my_company_id() and (mode = 'in_person' or app.is_company_boss()))
    )
  );
create policy toolbox_sessions_delete on public.toolbox_sessions for delete to authenticated
  using (app.is_staff());
grant select, insert, delete on public.toolbox_sessions to authenticated;

-- ---------------------------------------------------------------------------
-- Signatures
-- ---------------------------------------------------------------------------
create or replace function app.toolbox_signatures_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_session public.toolbox_sessions;
begin
  select * into v_session from public.toolbox_sessions t where t.id = new.session_id;
  if app.is_api_context() then
    new.recorded_by := auth.uid();
    new.signed_at := now();
  end if;
  if new.user_id is not null then
    select p.full_name, p.company_id, c.name into new.name, new.company_id, new.company_name
    from public.profiles p join public.companies c on c.id = p.company_id where p.id = new.user_id;
  else
    -- A name typed on the giver's phone (no login): counts as the giver's gang.
    new.company_id := coalesce(v_session.company_id, (select p.company_id from public.profiles p where p.id = new.recorded_by));
    new.company_name := coalesce(nullif(trim(new.company_name), ''), (select c.name from public.companies c where c.id = new.company_id));
  end if;
  return new;
end;
$$;
create trigger toolbox_signatures_before_insert before insert on public.toolbox_signatures
  for each row execute function app.toolbox_signatures_before_insert();

alter table public.toolbox_signatures enable row level security;
create policy toolbox_signatures_select on public.toolbox_signatures for select to authenticated
  using (
    exists (select 1 from public.toolbox_sessions t where t.id = session_id and app.can_see_toolbox(t.job_id, t.company_id))
    and (app.is_staff() or company_id = app.my_company_id() or user_id = auth.uid())
  );
create policy toolbox_signatures_insert on public.toolbox_signatures for insert to authenticated
  with check (
    exists (
      select 1 from public.toolbox_sessions t
      where t.id = session_id and app.can_see_toolbox(t.job_id, t.company_id)
        and (
          -- signing for yourself, on your own phone
          (user_id = auth.uid() and app.toolbox_person_ok(t.id, auth.uid()))
          -- or the phone being passed round at a talk you're giving
          or (t.mode = 'in_person' and t.given_by = auth.uid() and (user_id is null or app.toolbox_person_ok(t.id, user_id)))
        )
    )
  );
create policy toolbox_signatures_delete on public.toolbox_signatures for delete to authenticated
  using (app.is_staff());
grant select, insert, delete on public.toolbox_signatures to authenticated;

-- Who a talk is for, and whether they've signed.  Staff see everyone; others
-- only their own company.  Nothing at all if the caller can't see the talk.
create or replace function public.toolbox_people(p_session uuid)
returns table (user_id uuid, full_name text, company_name text, signed boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name, c.name,
         exists (select 1 from public.toolbox_signatures s where s.session_id = t.id and s.user_id = p.id)
  from public.toolbox_sessions t
  join public.profiles p on p.active and p.role in ('operative', 'manager')
  join public.companies c on c.id = p.company_id
  where t.id = p_session
    and app.can_see_toolbox(t.job_id, t.company_id)
    and app.user_has_job_access(p.id, t.job_id)
    and (t.company_id is null or p.company_id = t.company_id)
    and (app.user_is_staff(auth.uid()) or p.company_id = app.my_company_id())
  order by c.name, p.full_name
$$;
revoke execute on function public.toolbox_people(uuid) from public, anon;
grant execute on function public.toolbox_people(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Library
-- ---------------------------------------------------------------------------
create or replace function app.toolbox_talks_before_write()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if app.is_api_context() then
    if tg_op = 'INSERT' then new.created_by := auth.uid(); new.created_at := now(); end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;
create trigger toolbox_talks_before_write before insert or update on public.toolbox_talks
  for each row execute function app.toolbox_talks_before_write();

alter table public.toolbox_talks enable row level security;
create policy toolbox_talks_select on public.toolbox_talks for select to authenticated
  using (active or app.is_staff());
create policy toolbox_talks_insert on public.toolbox_talks for insert to authenticated
  with check (app.is_staff());
create policy toolbox_talks_update on public.toolbox_talks for update to authenticated
  using (app.is_staff()) with check (app.is_staff());
grant select, insert, update on public.toolbox_talks to authenticated;

-- Signature images: whoever can see the signature row.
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
    or exists (select 1 from public.toolbox_signatures ts join public.toolbox_sessions tt on tt.id = ts.session_id
               where ts.signature_path = p_name and app.can_see_toolbox(tt.job_id, tt.company_id)
                 and (app.user_is_staff(auth.uid()) or ts.company_id = app.my_company_id() or ts.user_id = auth.uid()))
  )
$$;

revoke execute on all functions in schema app from public;
grant execute on function
  app.is_api_context(), app.now(), app.current_role(), app.is_staff(), app.is_admin(), app.my_company_id(),
  app.has_job_access(uuid), app.has_area_access(uuid, uuid), app.can_see_document(uuid), app.can_see_revision(uuid),
  app.can_see_report(uuid), app.can_see_report_row(uuid, uuid, uuid, uuid, boolean), app.is_my_assignment(uuid),
  app.minutes_between(time, time), app.can_keep_timesheet(), app.can_see_handover(uuid), app.can_see_daywork(uuid), app.can_see_delivery(uuid),
  app.can_read_storage_object(text), app.is_msw_member(), app.delivery_jobs(), app.can_manage_certificates(uuid), app.can_do_site_visits(),
  app.is_company_boss(), app.is_my_person(uuid), app.can_see_cards(uuid), app.can_manage_cards(uuid), app.can_edit_certificates(uuid),
  app.can_see_variation(uuid), app.can_see_invoices(uuid), app.can_see_diary(uuid, uuid),
  app.can_see_toolbox(uuid, uuid), app.toolbox_person_ok(uuid, uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- The 25 starting talks.  Examples: check them against your RAMS.
-- ---------------------------------------------------------------------------
insert into public.toolbox_talks (number, title, category, body) values
  (1, $t$Working at height and edge protection$t$, $t$Decking & netting$t$, $t$## Why it matters
Falls from height are one of the biggest causes of deaths and serious injuries in construction. On decking work, the edge and the open bays are right next to you all day.

## Key points
- Never work at an open edge unless it's protected: edge protection, safety nets, or a harness clipped to a proper anchor, as set out in the RAMS.
- Check the edge protection before you start each day. If a barrier is missing, damaged or has been moved, stop and report it.
- Never take down or move edge protection to make your job easier. If it has to come down for a lift or delivery, it must be agreed and put back straight after.
- If another trade has removed protection, don't carry on. Make the area safe, tape it off and tell your supervisor.
- Keep the area near edges clear of offcuts, bands and packaging. They're trip hazards and can go over the edge.

## Ask the gang
- What do you do if you find a barrier missing first thing?
- Who can agree to edge protection being taken down?$t$),
  (2, $t$Laying deck at the leading edge$t$, $t$Decking & netting$t$, $t$## Why it matters
The leading edge (the edge of the deck you're laying) moves as you work. There is always an open edge, so the method has to be followed exactly.

## Key points
- Work only in the sequence in the method statement, and only once the fall protection for that bay (nets, or a harness on a running line) is in place and checked.
- Don't step onto a sheet until it's in position and fixed as the method statement says. An unfixed sheet can slide or tip.
- Never stand on the open bay side of a sheet you're placing.
- Keep the number of loose sheets out on the steel to what's needed. Band bundles back up if you stop work.
- If the steel or the bay doesn't match the drawing, stop and ask. Don't make it fit.

## Ask the gang
- What has to be in place before we start a new bay?
- What do we do with loose sheets at break time?$t$),
  (3, $t$Safety nets: what they're for and why you leave them alone$t$, $t$Decking & netting$t$, $t$## Why it matters
Nets catch people who fall, but only if they're rigged right and left alone. A net that's been cut, overloaded or had its ties undone may not hold.

## Key points
- Nets are rigged and checked by trained riggers only. Nobody else moves, unties or adjusts them.
- Never throw materials, offcuts or tools into a net. Debris in a net can injure someone who falls into it and damages the mesh.
- If you see a net that's damaged, sagging, has a gap at the edge or has rubbish in it, report it straight away.
- A net that has caught a person, or a heavy object, must be checked before it's used again.
- Don't work over a net that hasn't been handed over as ready to use.

## Ask the gang
- What do you do if you drop something into a net?
- Who are you allowed to ask to adjust a net?$t$),
  (4, $t$Harnesses and lanyards: check before you clip on$t$, $t$Decking & netting$t$, $t$## Why it matters
A harness only works if it's in good condition, fitted properly and clipped to something that will hold you.

## Key points
- Check your harness and lanyard before every use: webbing, stitching, buckles, the shock absorber pack and the connectors. Look for cuts, fraying, burns, rust or stiffness.
- Check the inspection tag is in date. If it's out of date, or there's no tag, don't use it.
- Fit it snug: you should get a flat hand under the leg straps, not a fist.
- Clip only to anchor points or lines that are set out in the RAMS. Never clip to edge protection, handrails or services unless they're designed for it.
- Anyone who falls and is left hanging in a harness needs rescuing fast. Know the rescue plan before you go up.
- Any harness that has stopped a fall is taken out of use.

## Ask the gang
- Show me how you check your lanyard.
- What's our rescue plan if someone is left hanging?$t$),
  (5, $t$MEWPs (cherry pickers and scissor lifts)$t$, $t$Decking & netting$t$, $t$## Why it matters
MEWPs can overturn, trap you against steel or throw you out if they're used wrongly.

## Key points
- Only operate a MEWP if you're trained for that type (for example, an IPAF card) and you've been authorised on this site.
- Do the pre-use checks every shift, including the emergency lowering, and know where the ground controls are.
- Check the ground: soft ground, holes, covers and slopes can tip a machine.
- In a boom type, wear a harness with a short restraint lanyard clipped to the basket anchor point.
- Watch for trapping hazards overhead. Steel beams are the main risk on our jobs.
- Never climb out of the basket onto the steel unless the method statement allows it.
- Someone on the ground must know how to bring the basket down in an emergency.

## Ask the gang
- Who on the ground today can lower the basket in an emergency?
- What do you check before you drive onto a new area?$t$),
  (6, $t$Holes, voids and openings$t$, $t$Decking & netting$t$, $t$## Why it matters
People fall through unprotected holes, and things fall through them onto people below.

## Key points
- Every hole or opening must be protected straight away, with a fixed, marked cover strong enough to stand on, or with barriers around it.
- Covers must be fixed so they can't slide, and marked (for example "HOLE BELOW, DO NOT REMOVE").
- Never lift a cover without permission. If you have to, guard the hole while it's open and put the cover back.
- If you see an open hole or an unfixed cover, make it safe if you can and report it.
- Watch for openings left for services in the deck. Check the drawings before you cut.

## Ask the gang
- What makes a hole cover acceptable?
- What do you do if you need to take a cover off?$t$),
  (7, $t$Landing and lifting deck bundles$t$, $t$Decking & netting$t$, $t$## Why it matters
Bundles are heavy and awkward. Dropped or swinging loads can kill.

## Key points
- All lifts follow the lift plan. Only the trained slinger or signaller gives signals to the crane driver.
- Never stand under a suspended load, and never walk under one.
- Land bundles only where the drawing or lift plan says, and spread them over the steel as agreed. Don't overload one area.
- Check the bundle is banded and stable before it's lifted, and check the bearers or packers under it when it's landed.
- Stop lifting if the wind picks up past the limit set for the job.
- Never cut the bands until the bundle is in its final position and secured.

## Ask the gang
- Who is giving signals today?
- Where are we allowed to land bundles on this job?$t$),
  (8, $t$Handling sheets and sharp edges$t$, $t$Decking & netting$t$, $t$## Why it matters
Deck sheets are long, heavy and sharp. Cuts to hands and back injuries are common.

## Key points
- Wear cut-resistant gloves when handling sheets, flashings and offcuts.
- Use two people for long sheets. Plan where you're carrying them to before you lift.
- Lift with your legs, keep the load close and don't twist.
- Don't carry sheets near open edges in the wind.
- Bin offcuts as you go. Don't leave them lying on the deck.
- Report any cut, however small. Small cuts get infected.

## Ask the gang
- What gloves are you wearing today, and are they the right ones?
- Which loads today need two people?$t$),
  (9, $t$Wind and weather$t$, $t$Decking & netting$t$, $t$## Why it matters
A deck sheet in a gust acts like a sail. It can throw you off balance or fly off the building.

## Key points
- Check the forecast before starting. The supervisor decides when it's too windy to lay sheets or lift.
- Never leave loose sheets unfixed or unbanded at the end of the shift or when you stop for weather.
- In rain, ice or frost, the deck and steel are slippery. Slow down, and don't work on ice.
- In the cold, wear layers and take warm breaks. In the heat, drink water and use sun cream.
- If lightning is close, come down off the steel.

## Ask the gang
- What do we do with loose sheets if the wind picks up?
- Who decides when we stop for weather?$t$),
  (10, $t$Cartridge (shot-fired) tools$t$, $t$Decking & netting$t$, $t$## Why it matters
Shot-fired tools are in effect guns. Misuse can send a nail or a fragment through someone.

## Key points
- Only trained, authorised people use these tools.
- Check the tool before use, and use the right cartridges and pins for the job and the steel.
- Never point the tool at anyone, loaded or not.
- Fire only with the tool pressed square to the work. Check there's no one behind or below.
- If it misfires, keep it pressed in place for the time in the maker's instructions, then follow the misfire procedure.
- Store and carry cartridges in their locked box. Never leave them lying around, and take spent cartridges away.
- Wear eye and hearing protection.

## Ask the gang
- What do you do if it misfires?
- Where are the cartridges kept on this job?$t$),
  (11, $t$Stud welding and hot works$t$, $t$Decking & netting$t$, $t$## Why it matters
Stud welding produces sparks, heat and molten metal. It can start fires and cause burns, and the electrics can kill.

## Key points
- Hot works need a permit if the site requires one. Check before you start.
- Clear or cover anything that can burn around and below the welding area.
- Keep a suitable fire extinguisher close.
- Do a fire check after you finish, at the time set by the permit or site rules (often at least an hour after).
- Check cables and earth clamps for damage before use. Keep cables tidy and out of standing water.
- Wear proper welding PPE: gloves, face or eye protection and flame-resistant clothing.
- Keep others clear of the arc and the sparks.

## Ask the gang
- Where's the nearest extinguisher?
- When is the fire check due after we finish?$t$),
  (12, $t$Cutting and grinding$t$, $t$Decking & netting$t$, $t$## Why it matters
Disc cutters and grinders can kick back, shatter discs and throw sparks. Cutting galvanised steel also gives off fumes.

## Key points
- Use the right disc for the tool and material, and check it's in date and not damaged. Never use a disc with a speed rating lower than the tool's.
- Keep the guard on and set correctly.
- Wear eye protection (or a face shield), gloves and hearing protection.
- Watch where the sparks go: away from people, nets, gas bottles and anything that can burn.
- Keep both hands on the tool, and let it stop before you put it down.
- Use 110V or battery tools on site.
- Cut in a well-ventilated spot, and use dust or fume protection where the RAMS says so.

## Ask the gang
- How do you check a disc before fitting it?
- Where are your sparks going to land?$t$),
  (13, $t$Noise and vibration$t$, $t$Decking & netting$t$, $t$## Why it matters
Hearing damage is permanent. Vibration from tools can cause hand-arm vibration syndrome (white finger), which also doesn't get better.

## Key points
- If you have to shout to be heard by someone two metres away, the noise is likely high enough to need hearing protection.
- Wear hearing protection where it's signed, and when using loud tools, and wear it properly: fitted, not half in.
- Use the lowest-vibration tool that does the job, and keep it maintained. Blunt bits and worn discs vibrate more.
- Keep to any trigger-time limits set for the tool.
- Keep warm. Cold hands are more at risk.
- Report tingling, numbness or white fingers to your supervisor early.

## Ask the gang
- Which tools today need hearing protection?
- What are the early signs of vibration damage?$t$),
  (14, $t$Housekeeping and dropped objects$t$, $t$Decking & netting$t$, $t$## Why it matters
Untidy decks cause trips and falls. Anything dropped from height can kill someone below.

## Key points
- Clear as you go: offcuts, bands, fixings and packaging go in the bin or the skip, not on the deck.
- Keep tools tethered where the RAMS says so, especially at edges and over open areas.
- Never throw anything down. Use the agreed way to get materials and waste down.
- Keep the area below you clear or barriered off when working over it.
- Store materials flat and secure, and band them back up so they can't blow away.
- Leave every area tidier than you found it at the end of each shift.

## Ask the gang
- What's below us today, and is it barriered off?
- Where does our waste go on this job?$t$),
  (15, $t$Accidents, near misses and emergencies$t$, $t$Decking & netting$t$, $t$## Why it matters
Reporting near misses stops the next one being an injury. Everyone needs to know what to do if something goes wrong.

## Key points
- Report every accident and near miss, however small, to your supervisor the same day. You can also use "Report issue" in the app.
- Know where the first aid kit is and who the first aiders are on this site.
- Know the fire alarm, the escape route and the assembly point.
- Know the rescue plan for someone stuck in a harness or in a net. Rescue needs to happen fast.
- Don't move an injured person unless they're in danger where they are. Call for help and follow the first aider.
- If you're not sure something is safe, stop and ask. Nobody will be told off for stopping a job to ask.

## Ask the gang
- Where is the assembly point on this site?
- Who are today's first aiders?$t$),
  (16, $t$Site rules, inductions and PPE$t$, $t$General site$t$, $t$## Why it matters
Every site has its own hazards and rules. The induction is where you find out what they are.

## Key points
- Nobody starts work until they've done the site induction, on paper, online or in person.
- Sign in and out every day, so the site knows who's on it if there's a fire or an emergency.
- Wear the site's minimum PPE at all times: usually hard hat, hi-vis, safety boots, gloves and eye protection. Check this site's rules.
- Look after your PPE. Report and replace anything damaged.
- Follow the site's traffic routes, smoking areas and welfare rules.
- If you don't understand a rule, ask. Don't guess.

## Ask the gang
- What's this site's minimum PPE?
- Where do we sign in and out?$t$),
  (17, $t$Ladders and stepladders$t$, $t$General site$t$, $t$## Why it matters
Falls from ladders are among the most common accidents on site, and many happen from low heights.

## Key points
- Ladders are for short jobs and light work only. If the job is longer or heavier, use a podium, tower or MEWP.
- Check the ladder before use: feet, stiles, rungs and locking bars. Don't use a damaged ladder.
- Set leaning ladders at the right angle (about 1 out for every 4 up) on firm, level ground, and tie them or have them footed.
- A leaning ladder used for access should stick up about 1 metre above where you step off.
- Keep three points of contact, and don't overreach. Keep your belt buckle inside the stiles.
- Don't stand on the top three rungs of a leaning ladder, or the top of a stepladder, unless it's designed for it.

## Ask the gang
- When should we use something other than a ladder?
- What do you check before you climb?$t$),
  (18, $t$Scaffolds$t$, $t$General site$t$, $t$## Why it matters
A scaffold that has been altered or isn't finished can collapse or leave a fall hazard.

## Key points
- Only use a scaffold that has been inspected and has a current tag (or handover certificate) showing it's safe to use.
- A red tag or no tag means don't use it.
- Never remove or move boards, ties, guard rails or toe boards. Only scaffolders alter scaffolds.
- If something is missing or damaged, don't use it. Report it.
- Don't overload a scaffold with materials. Keep loads spread and within what the tag says.
- Keep the boards clear of rubbish and tools.

## Ask the gang
- What does a red tag or no tag mean?
- Who can alter the scaffold?$t$),
  (19, $t$Dust and silica$t$, $t$General site$t$, $t$## Why it matters
Cutting, drilling and sweeping concrete, block, brick and stone releases silica dust. Breathing it in over time causes lung disease that can't be cured.

## Key points
- Stop the dust at source: use on-tool extraction or water suppression where the RAMS says so.
- Wear the right mask for the job (usually FFP3 for silica dust), and make sure it's been face-fit tested for you.
- Masks only work clean-shaven where the seal sits.
- Don't dry sweep. Use a vacuum with the right filter, or damp down.
- Keep others out of the dust while you're cutting.
- Change filters and masks as the instructions say.

## Ask the gang
- What dust-making jobs are we doing today?
- When were you last face-fit tested?$t$),
  (20, $t$Asbestos awareness$t$, $t$General site$t$, $t$## Why it matters
Asbestos can still be found in buildings built or refurbished before 2000. Disturbing it releases fibres that cause cancer, often many years later.

## Key points
- On refurbishment or older buildings, ask to see the asbestos survey before you start.
- Asbestos can be in ceiling tiles, pipe lagging, boards, floor tiles, textured coatings, roof sheets and more.
- If you find something you think could be asbestos, stop work straight away. Don't touch, cut or sweep it.
- Keep others away and tell your supervisor. Nobody works there until it's been checked.
- Only licensed or trained people deal with asbestos.

## Ask the gang
- Is there an asbestos survey for this site?
- What do you do if you uncover something suspicious?$t$),
  (21, $t$Electrical safety on site$t$, $t$General site$t$, $t$## Why it matters
Electric shocks can kill, and damaged cables and tools can start fires.

## Key points
- Use 110V (yellow) or battery tools on site, not 230V, unless the site allows it with protection.
- Check tools, leads and plugs before use. Don't use anything with damaged cables or casings, or that's out of its test date.
- Keep leads off the floor where you can, and out of water and walkways.
- Don't overload extension leads or daisy-chain them.
- Never work on, or near, live electrics unless you're qualified and authorised.
- Before drilling or fixing into walls, floors or ceilings, check for hidden cables and services.

## Ask the gang
- What voltage are we using on this site?
- What do you do with a damaged lead?$t$),
  (22, $t$Plant and vehicles on site$t$, $t$General site$t$, $t$## Why it matters
People are hit by reversing vehicles and moving plant on site every year.

## Key points
- Always use the pedestrian routes. Keep out of plant working areas.
- Never walk behind a reversing vehicle or plant. Make eye contact with the driver before you go near.
- Only trained, authorised people drive or operate plant.
- Reversing should be done with a trained banksman where the site requires it.
- Wear your hi-vis at all times so drivers can see you.
- Never ride on plant unless there's a proper seat for you.

## Ask the gang
- Where are the pedestrian routes on this site?
- What do you do before walking past working plant?$t$),
  (23, $t$Hazardous substances (COSHH)$t$, $t$General site$t$, $t$## Why it matters
Paints, sealants, fuels, resins, cleaners and dusts can harm your skin, lungs and eyes.

## Key points
- Check the COSHH assessment or the safety data sheet before using a product. It tells you the PPE and the precautions.
- Wear the gloves, eye protection and mask it says to.
- Use products in well-ventilated areas.
- Keep products in their labelled containers. Never decant into drinks bottles.
- Wash your hands before eating, drinking or smoking.
- Know what to do if you get something on your skin or in your eyes.
- Report any rashes, coughing or breathing problems.

## Ask the gang
- What substances are we using today, and what PPE do they need?
- Where are the COSHH sheets kept?$t$),
  (24, $t$Mental health and wellbeing$t$, $t$General site$t$, $t$## Why it matters
Construction workers are at higher risk of stress, depression and suicide than many other jobs. Talking about it saves lives.

## Key points
- It's normal to struggle sometimes. Long hours, time away from home, money worries and pressure all add up.
- Look out for each other: someone who's quieter than usual, short-tempered, drinking more, or not themselves.
- Ask "Are you alright?", and ask twice. Listen without judging.
- If you're struggling, talk to someone: a mate, your supervisor, your GP.
- The Construction Industry Helpline (run by the Lighthouse charity) and the Samaritans (116 123, free, 24 hours) are there to talk to.
- If someone is in immediate danger, call 999.

## Ask the gang
- Who would you talk to if you were struggling?
- What signs might show a mate isn't alright?$t$),
  (25, $t$Drugs, alcohol and fitness for work$t$, $t$General site$t$, $t$## Why it matters
Working at height or with tools while not fit (through drink, drugs, medication or tiredness) puts you and everyone around you at risk.

## Key points
- Don't come to work under the influence of alcohol or drugs, including the morning after a heavy night.
- Many sites carry out drug and alcohol testing.
- Some prescription and over-the-counter medicines cause drowsiness. Tell your supervisor if you're taking something that could affect you.
- Tiredness is a hazard too. Get proper rest, and speak up if you're not fit to work at height that day.
- If you think a workmate isn't fit to work, tell your supervisor. It could save their life.

## Ask the gang
- What would you do if a workmate turned up unfit to work?
- Do any medicines you're taking affect your work?$t$);
