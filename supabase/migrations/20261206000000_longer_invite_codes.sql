-- Invitation codes harder to guess (issue #54): three words and four digits,
-- about 420 million codes instead of 1.2 million, drawn from a secure random
-- source (gen_random_uuid) instead of random(). Codes already sent in the
-- shorter form stay valid until they expire.

-- A readable single-use code such as "acorn-maple-fern-4172", valid 48 hours.
-- Creating one revokes the household's previous unused codes.
create or replace function public.create_invite()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_household uuid := private.my_household();
  v_words text[] := array[
    'acorn', 'alder', 'aspen', 'beech', 'birch', 'bramble', 'cedar', 'chestnut',
    'clover', 'cone', 'elder', 'elm', 'fern', 'fig', 'hazel', 'heather', 'holly',
    'ivy', 'juniper', 'larch', 'laurel', 'linden', 'maple', 'meadow', 'moss',
    'oak', 'olive', 'pine', 'poplar', 'reed', 'rowan', 'sage', 'spruce', 'thyme',
    'walnut', 'willow'
  ];
  v_bytes bytea;
  v_code text;
begin
  if v_household is null then
    raise exception 'Not a member of a household' using errcode = '42501';
  end if;
  if (select count(*) from public.household_members where household_id = v_household) >= 2 then
    raise exception 'The household is full' using errcode = 'P0001', hint = 'household_full';
  end if;

  delete from public.invites where household_id = v_household and used_at is null;

  loop
    -- A version 4 UUID: bytes 0 to 5 and 9 to 15 are random.
    v_bytes := uuid_send(gen_random_uuid());
    v_code := v_words[1 + (get_byte(v_bytes, 0) * 256 + get_byte(v_bytes, 1)) % array_length(v_words, 1)]
      || '-' || v_words[1 + (get_byte(v_bytes, 2) * 256 + get_byte(v_bytes, 3)) % array_length(v_words, 1)]
      || '-' || v_words[1 + (get_byte(v_bytes, 4) * 256 + get_byte(v_bytes, 5)) % array_length(v_words, 1)]
      || '-' || (1000 + (get_byte(v_bytes, 10) * 256 + get_byte(v_bytes, 11)) % 9000);
    exit when not exists (select 1 from public.invites where code = v_code);
  end loop;

  insert into public.invites (code, household_id, created_by, expires_at)
  values (v_code, v_household, v_user, now() + interval '48 hours');
  return v_code;
end;
$$;
