-- App settings mentors can change from /admin. Exactly one row: the primary
-- key can only be true, and the row is inserted here.
--
-- auto_sign_out_at is a Pacific wall-clock time. Anyone still signed in when
-- it passes is signed out as of that time (closed_by = 'auto'). Null turns
-- auto sign-out off.
create table settings (
  id                boolean primary key default true check (id),
  auto_sign_out_at  time default '21:00',
  updated_at        timestamptz not null default now()
);

insert into settings default values;

alter table settings enable row level security;
revoke all on settings from anon, authenticated;
