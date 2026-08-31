-- Room passwords. The owner sets one; anyone who enters it gets edit rights.
-- Reads stay public — you can walk through any room, you just cannot change it.

-- crypt() and gen_salt() come from pgcrypto. Supabase normally has it enabled in
-- the `extensions` schema already; this is a no-op if so.
create extension if not exists pgcrypto with schema extensions;

alter table zones add column password_hash text;

-- RLS is row-level, not column-level: "anyone can read zones" would hand every
-- hash to every visitor. Column privileges are the fix, and PostgREST honours
-- them, so the column stops existing as far as the API is concerned.
revoke select (password_hash) on zones from anon, authenticated;

create table room_access (
  zone_id    text not null references zones(id) on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  granted_at timestamptz not null default now(),
  primary key (zone_id, user_id)
);

alter table room_access enable row level security;

create policy "see your own grants" on room_access
  for select using (user_id = auth.uid());
-- Deliberately NO write policy. Only unlock_room writes this table, and it runs
-- as security definer. A table with no write policy is one the client cannot write.

create table unlock_attempts (
  user_id      uuid not null references auth.users on delete cascade,
  zone_id      text not null,
  ok           boolean not null,
  attempted_at timestamptz not null default now()
);

create index unlock_attempts_recent_idx
  on unlock_attempts (user_id, zone_id, attempted_at desc);

alter table unlock_attempts enable row level security;
-- Likewise no policies: only the definer function below touches it.

/* -------------------------------------------------- owner sets the password */

-- `set search_path` is not optional on a security definer function. Without it a
-- caller who can create objects in an earlier schema can shadow crypt() or zones
-- and have this elevated function run their code instead.
create or replace function set_room_password(p_zone text, p_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not exists (select 1 from zones where id = p_zone and owner = auth.uid()) then
    raise exception 'not your room';
  end if;

  if length(p_password) < 6 then
    raise exception 'password must be at least 6 characters';
  end if;

  update zones
     set password_hash = crypt(p_password, gen_salt('bf'))
   where id = p_zone;

  -- A shared secret cannot be revoked per person, so rotation IS the revocation
  -- mechanism: everyone must re-enter. The owner is unaffected — they qualify as
  -- owner, never via a grant.
  delete from room_access where zone_id = p_zone;
end;
$$;

/* --------------------------------------------------------- entering it */

create or replace function unlock_room(p_zone text, p_password text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash  text;
  v_fails int;
begin
  if auth.uid() is null then
    raise exception 'must be signed in';
  end if;

  -- Rate limit before doing any work. A room password is a low-entropy secret
  -- behind a public API; bcrypt being slow helps but is not a rate limit.
  select count(*) into v_fails
    from unlock_attempts
   where user_id = auth.uid()
     and zone_id = p_zone
     and ok = false
     and attempted_at > now() - interval '15 minutes';

  if v_fails >= 10 then
    raise exception 'too many attempts, try again later';
  end if;

  select password_hash into v_hash from zones where id = p_zone;

  -- v_hash IS NULL collapses "no such room" and "no password set" into the same
  -- answer, so this never confirms whether a room exists.
  if v_hash is null or v_hash <> crypt(p_password, v_hash) then
    insert into unlock_attempts (user_id, zone_id, ok) values (auth.uid(), p_zone, false);
    return false;
  end if;

  insert into room_access (zone_id, user_id)
  values (p_zone, auth.uid())
  on conflict do nothing;

  insert into unlock_attempts (user_id, zone_id, ok) values (auth.uid(), p_zone, true);
  return true;
end;
$$;

/* ------------------------------------------------- the policy that uses it */

drop policy "build only in your plot, only in bounds" on pieces;

create policy "build where you have access, only in bounds" on pieces
  for all using (
    exists (
      select 1 from zones z
      where z.id = pieces.zone_id
        and (
          z.shared
          or z.owner = auth.uid()
          or exists (
            select 1 from room_access a
            where a.zone_id = z.id and a.user_id = auth.uid()
          )
        )
        and pieces.x between z.x0 and z.x1
        and pieces.z between z.z0 and z.z1
        and pieces.y >= 0 and pieces.y < z.height
    )
  );

-- unlock_attempts is the one unbounded table here — `pieces` is capped by world
-- volume, but attempts grow with every try. Prune on a schedule:
--   delete from unlock_attempts where attempted_at < now() - interval '7 days';
