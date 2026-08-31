-- Make overlapping pieces impossible.
--
-- The primary key on `pieces` guards the ANCHOR cell. Two pieces at different
-- anchors that overlap are two perfectly valid rows: a desk anchored at (2,0,2)
-- covering (2,2)+(3,2) and a sofa anchored at (3,0,2) covering (3,2)+(4,2) both
-- insert happily, both render forever, and reindex() silently picks one owner
-- for the shared cell. Nothing self-corrects, because both rows are real.
--
-- canPlace() catches this on the client, but only against state that client has
-- actually received — and Broadcast is best-effort. A dropped message means the
-- check passes against an occupancy map that never heard of the other piece.
--
-- So the covered cells go in the database, with a primary key on the CELL.
-- Overlap becomes a unique violation, refused no matter how stale any client is.

create table piece_cells (
  zone_id text not null,
  -- a covered cell
  x smallint not null, y smallint not null, z smallint not null,
  -- the piece that covers it
  anchor_x smallint not null, anchor_y smallint not null, anchor_z smallint not null,

  primary key (zone_id, x, y, z),
  foreign key (zone_id, anchor_x, anchor_y, anchor_z)
    references pieces (zone_id, x, y, z) on delete cascade
);

create index piece_cells_anchor_idx
  on piece_cells (zone_id, anchor_x, anchor_y, anchor_z);

alter table piece_cells enable row level security;

create policy "anyone can read piece cells" on piece_cells for select using (true);

-- Bounds are already enforced on `pieces`, and a cell row cannot exist without
-- its piece (the foreign key), so this only needs the access half.
create policy "cells follow the piece" on piece_cells
  for all using (
    exists (
      select 1 from zones z
      where z.id = piece_cells.zone_id
        and (
          z.shared
          or z.owner = auth.uid()
          or exists (
            select 1 from room_access a
            where a.zone_id = z.id and a.user_id = auth.uid()
          )
        )
    )
  );

/* ------------------------------------------------------- apply_edits, v2 */

-- Now returns the number of edits that were REFUSED, so the client knows its
-- optimistic local state has drifted and can reload.
--
-- Each edit gets its own BEGIN/EXCEPTION block, which in plpgsql is a savepoint.
-- Without it, one overlapping piece would abort the other 199 in the batch.
--
-- DROP first: 001 declared this as `returns void`, and Postgres refuses to
-- change a function's return type through `create or replace`.
drop function if exists apply_edits(jsonb);

create function apply_edits(p_edits jsonb)
returns int
language plpgsql
security invoker
as $$
declare
  e       jsonb;
  skipped int := 0;
begin
  for e in select value from jsonb_array_elements(p_edits) loop
    begin
      -- Delete first either way. For a replace-in-place (a rotation) the old
      -- cell coverage differs from the new, and the cascade clears it for us.
      delete from pieces
       where zone_id = e->>'zone'
         and x = (e->>'x')::smallint
         and y = (e->>'y')::smallint
         and z = (e->>'z')::smallint;

      if e->>'kind' = 'place' then
        insert into pieces (zone_id, x, y, z, component_id, rot, placed_by)
        values (e->>'zone',
                (e->>'x')::smallint, (e->>'y')::smallint, (e->>'z')::smallint,
                e->>'component',
                coalesce((e->>'rot')::smallint, 0),
                auth.uid());

        insert into piece_cells (zone_id, x, y, z, anchor_x, anchor_y, anchor_z)
        select e->>'zone',
               (t.cell->>'x')::smallint, (t.cell->>'y')::smallint, (t.cell->>'z')::smallint,
               (e->>'x')::smallint, (e->>'y')::smallint, (e->>'z')::smallint
        from jsonb_array_elements(e->'cells') as t(cell);
      end if;

    exception when unique_violation then
      -- Something else already owns one of these cells. Roll this edit back and
      -- keep going; the client reloads when skipped > 0.
      skipped := skipped + 1;
    end;
  end loop;

  return skipped;
end;
$$;

/* ---------------------------------------------------------------- backfill */

-- Existing pieces have no cell rows. Anchors are a subset of covered cells, so
-- this is correct but incomplete: a 3x2 table gets one row, not six. Footprints
-- live in src/components/packs, not in SQL, so a full backfill has to be driven
-- from the client. Fine while the world is small.
insert into piece_cells (zone_id, x, y, z, anchor_x, anchor_y, anchor_z)
select zone_id, x, y, z, x, y, z from pieces
on conflict do nothing;
