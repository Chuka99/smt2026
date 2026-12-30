-- Run once in a new Supabase project, or apply through migrations.
-- The public website cannot read or directly insert into these tables.
create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  created_at timestamptz not null default now(),
  parent_name text not null check (char_length(parent_name) between 1 and 100),
  email text not null check (char_length(email) between 3 and 254),
  phone text check (phone is null or char_length(phone) <= 30),
  country text not null check (char_length(country) between 1 and 80),
  age_group text not null check (age_group in ('7-11','12-14','15-18','other')),
  curriculum text not null check (curriculum in ('Nigerian','British','American','Canadian','Other / not sure')),
  programme text not null check (programme in ('primary','secondary','exam','subject','stem','pricing','educator','other')),
  stem_interest text check (stem_interest is null or (programme='stem' and stem_interest in ('Coding','Design','Artificial Intelligence (AI)','Games Development','VR & AR','Mobile App Development'))),
  learning_format text not null check (learning_format in ('Not sure yet','Online — one-to-one','Online — group','In person — one-to-one','In person — group')),
  message text check (message is null or char_length(message) <= 800),
  consent_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new','contacted','converted','closed')),
  admin_email_status text not null default 'pending' check (admin_email_status in ('pending','sent','failed')),
  parent_email_status text not null default 'pending' check (parent_email_status in ('pending','sent','failed'))
);
create index inquiries_created_idx on public.inquiries(created_at);
create index inquiries_email_created_idx on public.inquiries(email,created_at);
alter table public.inquiries enable row level security;
revoke all on public.inquiries from anon, authenticated, public;
grant select, insert, update on public.inquiries to service_role;

-- HMAC of IP is retained briefly for abuse prevention; no raw IP stored.
create table public.inquiry_rate_events (
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index inquiry_rate_events_idx on public.inquiry_rate_events(ip_hash,created_at);
alter table public.inquiry_rate_events enable row level security;
revoke all on public.inquiry_rate_events from anon, authenticated, public;
grant select, insert, delete on public.inquiry_rate_events to service_role;

-- Atomic throttling and insert. Only the server-side service role may execute.
create function public.submit_inquiry(
  p_request_id uuid, p_parent_name text, p_email text, p_phone text,
  p_country text, p_age_group text, p_curriculum text, p_programme text,
  p_stem_interest text, p_learning_format text, p_message text, p_ip_hash text
)
returns table(inquiry_id uuid, is_new boolean, confirmation_status text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  prior public.inquiries%rowtype;
  new_id uuid;
begin
  -- Serialise this small workload so concurrent requests cannot evade quotas.
  perform pg_catalog.pg_advisory_xact_lock(974611);
  select * into prior from public.inquiries i where i.request_id = p_request_id;
  if found then
    if prior.email <> p_email then raise exception 'invalid request'; end if;
    return query select prior.id, false, prior.parent_email_status;
    return;
  end if;
  delete from public.inquiry_rate_events r where r.created_at < now() - interval '24 hours';
  if (select count(*) from public.inquiries i where i.email=p_email and i.created_at >= now()-interval '24 hours') >= 3
     or (select count(*) from public.inquiries i where i.created_at >= now()-interval '1 hour') >= 300
     or (p_ip_hash is not null and (select count(*) from public.inquiry_rate_events r where r.ip_hash=p_ip_hash and r.created_at >= now()-interval '1 hour') >= 8)
  then raise exception 'rate_limit'; end if;
  insert into public.inquiries(request_id,parent_name,email,phone,country,age_group,curriculum,programme,stem_interest,learning_format,message)
  values(p_request_id,p_parent_name,p_email,p_phone,p_country,p_age_group,p_curriculum,p_programme,p_stem_interest,p_learning_format,p_message)
  returning id into new_id;
  if p_ip_hash is not null then insert into public.inquiry_rate_events(ip_hash) values(p_ip_hash); end if;
  return query select new_id, true, 'pending'::text;
end;
$$;
revoke all on function public.submit_inquiry(uuid,text,text,text,text,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_inquiry(uuid,text,text,text,text,text,text,text,text,text,text,text) to service_role;
