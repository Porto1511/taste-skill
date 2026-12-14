-- Newby: each job's client is whoever Newby are working for on that job
-- (kept in jobs.main_contractor), plus an email for sending them paperwork.
alter table public.jobs add column if not exists client_email text
  check (client_email is null or (length(client_email) <= 200 and client_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'));
