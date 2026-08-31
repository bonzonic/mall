-- World schema: zones, pieces, portals.
--
-- The unit of storage is a PIECE anchored at its minimum corner, not a cell.
-- A conference table is one row covering six cells. `occupancy` in the client
-- is derived from these rows by reindex() and is never stored.

create table zones (
  id      text primary key,
  name    text not null,
  owner   uuid references auth.users,
  shared  boolean not null default false,   -- true for the hub
  x0 smallint not null, z0 smallint not null,
  x1 smallint not null, z1 smallint not null,
  height smallint not null
);

create table pieces (
  zone_id      text not null references zones(id) on delete cascade,
  -- The ANCHOR cell. Not every cell the piece covers.
  x smallint not null, y smallint not null, z smallint not null,
  component_id text not null,
  rot          smallint not null default 0 check (rot between 0 and 3),
  placed_by    uuid references auth.users,
  placed_at    timestamptz not null default now(),

  -- Spatial key for render-distance loading later. Generated, so writers never
  -- mention it. floor(), NOT x / 16: integer division truncates toward zero, so
  -- -1 / 16 = 0 and x=-1 would share a chunk with x=+15. The hub spans -14..14,
  -- so that bug would be live on day one.
  chunk_x smallint generated always as (floor(x / 16.0)::smallint) stored,
  chunk_z smallint generated always as (floor(z / 16.0)::smallint) stored,

  primary key (zone_id, x, y, z)
);

-- Not redundant with the primary key. `where zone_id = ?` alone is served by the
-- PK's leading column, but render-distance loading ranges on chunk_x AND
-- chunk_z, and the PK has y sitting between x and z.
create index pieces_chunk_idx on pieces (zone_id, chunk_x, chunk_z);

create table portals (
  id     text primary key,
  a_zone text not null references zones(id) on delete cascade,
  a_x smallint not null, a_z smallint not null,
  b_zone text not null references zones(id) on delete cascade,
  b_x smallint not null, b_z smallint not null
);

/* ------------------------------------------------------------------ RLS */

alter table zones   enable row level security;
alter table pieces  enable row level security;
alter table portals enable row level security;

create policy "anyone can read zones"   on zones   for select using (true);
create policy "anyone can read pieces"  on pieces  for select using (true);
create policy "anyone can read portals" on portals for select using (true);

-- This is the server-side inBounds(). The client checks bounds in applyEdit,
-- but a client-side check only stops honest clients.
--
-- Superseded by 002_room_passwords.sql, which adds a third way to qualify.
create policy "build only in your plot, only in bounds" on pieces
  for all using (
    exists (
      select 1 from zones z
      where z.id = pieces.zone_id
        and (z.shared or z.owner = auth.uid())
        and pieces.x between z.x0 and z.x1
        and pieces.z between z.z0 and z.z1
        and pieces.y >= 0 and pieces.y < z.height
    )
  );

/* ----------------------------------------------------------- batch write */

-- One round trip, one transaction, for a whole flush. `security invoker` so the
-- policy above still applies — this is a convenience, not a privilege.
--
-- Remove edits arrive already resolved to their anchor by the client, because
-- the server has no occupancy map to resolve a clicked cell with.
create or replace function apply_edits(p_edits jsonb)
returns void language plpgsql security invoker as $$
begin
  insert into pieces (zone_id, x, y, z, component_id, rot, placed_by)
  select e->>'zone',
         (e->>'x')::smallint, (e->>'y')::smallint, (e->>'z')::smallint,
         e->>'component',
         coalesce((e->>'rot')::smallint, 0),
         auth.uid()
  from jsonb_array_elements(p_edits) e
  where e->>'kind' = 'place'
  on conflict (zone_id, x, y, z) do update
    set component_id = excluded.component_id,
        rot          = excluded.rot,
        placed_by    = excluded.placed_by,
        placed_at    = now();

  delete from pieces p
  using jsonb_array_elements(p_edits) e
  where e->>'kind' = 'remove'
    and p.zone_id = e->>'zone'
    and p.x = (e->>'x')::smallint
    and p.y = (e->>'y')::smallint
    and p.z = (e->>'z')::smallint;
end;
$$;

/* ------------------------------------------------------------------ seed */

insert into zones (id, name, shared, x0, z0, x1, z1, height)
values ('mall', 'Mall', true, -14, -14, 14, 14, 5);
