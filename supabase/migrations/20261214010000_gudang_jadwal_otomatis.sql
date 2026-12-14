-- BUKA/TUTUP GUDANG OTOMATIS - TAHAP 1: skema + fungsi (14 Des 2026). DRAFT, dijalankan user.
-- Keputusan user 14 Des 2026:
--  1. Jadwal PER HARI (ISO: Senin=1 ... Minggu=7). Tiap hari berisi daftar rentang BUKA dalam jam
--     kalender WIB, disimpan dalam MENIT sejak tengah malam (0-1440; 1440 = pukul 24.00).
--     Tidak ada rentang lintas tengah malam: buka malam dipecah 17.00-24.00 + 00.00-08.00 hari
--     berikutnya. Rentang yang menyambung (24.00 -> 00.00 hari berikutnya, atau 10.00-11.00 +
--     11.00-12.00) DIGABUNG saat menghitung status: tidak ada perubahan palsu buka -> buka.
--  2. gudang_lock_status.mode: 'manual' (default = perilaku sekarang, membaca is_locked) atau
--     'otomatis' (mengikuti jadwal). is_locked tetap menjadi status manual.
--  3. Pindah otomatis -> manual: is_locked disamakan dengan status efektif saat itu, di transaksi
--     yang sama, sesudah baris pengaturan dikunci. Pindah manual -> otomatis: is_locked tetap.
--  4. Trigger penolak INSERT permintaan BELUM dibuat (tahap 3, berkas terpisah).
-- Bentuk penyimpanan: tabel gudang_jadwal, satu baris per rentang (bukan jsonb). Alasannya: setiap
-- aturan dijaga database sendiri, juga untuk penulisan di luar RPC: CHECK hari 1-7, CHECK
-- 0 <= mulai < selesai <= 1440, dan EXCLUDE gist int4range "menit dalam minggu" yang menolak
-- rentang bertumpuk dalam satu hari (tipe range bawaan Postgres, tanpa ekstensi). Kolom jsonb
-- hanya bisa dijaga lewat fungsi/trigger validasi buatan sendiri.
-- Hak akses (pola repo, mis. urutan_proses & kendala_produksi): tabel baru RLS aktif + policy baca
-- untuk anon/authenticated, tanpa policy tulis (tulis HANYA lewat RPC security definer).
-- Pembungkus yang dipanggil aplikasi: revoke public, grant anon + authenticated. Helper internal
-- status_gudang_pada: revoke public, anon, authenticated.
-- GRANT/REVOKE/RLS gudang_lock_status TIDAK diubah. Celah lama tetap ada (backlog keamanan): anon
-- bisa menulis gudang_lock_status langsung, termasuk kolom mode yang baru.
-- Mode awal 'manual' -> perilaku aplikasi sekarang tidak berubah. Aman dijalankan ulang (jadwal
-- awal hanya disisipkan bila tabel jadwal masih kosong).

begin;
set local lock_timeout = '5s';

-- (1) mode buka/tutup
alter table public.gudang_lock_status
  add column if not exists mode text not null default 'manual'
  constraint gudang_lock_status_mode_cek check (mode in ('manual', 'otomatis'));

-- (2) jadwal buka per hari
create table if not exists public.gudang_jadwal (
  id bigint generated always as identity primary key,
  hari smallint not null,
  mulai_menit smallint not null,
  selesai_menit smallint not null,
  constraint gudang_jadwal_hari_cek check (hari between 1 and 7),
  constraint gudang_jadwal_menit_cek
    check (mulai_menit >= 0 and mulai_menit < selesai_menit and selesai_menit <= 1440),
  constraint gudang_jadwal_tidak_bertumpuk exclude using gist (
    int4range((hari - 1) * 1440 + mulai_menit, (hari - 1) * 1440 + selesai_menit) with &&)
);
alter table public.gudang_jadwal enable row level security;
drop policy if exists baca_gudang_jadwal on public.gudang_jadwal;
create policy baca_gudang_jadwal on public.gudang_jadwal
  for select to anon, authenticated using (true);
-- tidak ada policy insert/update/delete: tulis HANYA lewat atur_jadwal_gudang.

-- (3) jadwal awal (keputusan user): menit 480 = 08.00, 600 = 10.00, 720 = 12.00, 840 = 14.00,
--     900 = 15.00, 1020 = 17.00, 1440 = 24.00
insert into public.gudang_jadwal (hari, mulai_menit, selesai_menit)
select v.hari, v.mulai, v.selesai
from (values
  (1, 0, 480), (1, 600, 900), (1, 1020, 1440),
  (2, 0, 480), (2, 600, 900), (2, 1020, 1440),
  (3, 0, 480), (3, 600, 900), (3, 1020, 1440),
  (4, 0, 480), (4, 600, 900), (4, 1020, 1440),
  (5, 0, 480), (5, 600, 900), (5, 1020, 1440),
  (6, 0, 480), (6, 600, 720), (6, 840, 1440),
  (7, 0, 480), (7, 1020, 1440)
) as v(hari, mulai, selesai)
where not exists (select 1 from public.gudang_jadwal);

-- (4) helper internal: status gudang pada waktu tertentu (dipakai pembungkus & berkas verifikasi)
-- berubah_pada = waktu perubahan status NYATA berikutnya (rentang yang menyambung digabung dulu);
-- null bila mode manual atau tidak ada perubahan dalam 8 hari. waktu_server = p_waktu.
create or replace function public.status_gudang_pada(p_waktu timestamptz)
returns table (terbuka boolean, mode text, sebab text, berubah_pada timestamptz,
  waktu_server timestamptz)
language plpgsql
stable
set search_path = public
as $$
#variable_conflict use_column
declare
  v_mode text;
  v_terkunci boolean;
  v_tgl date;
  v_buka boolean;
  v_akhir timestamptz;
  v_berikut timestamptz;
begin
  if p_waktu is null then
    raise exception 'Waktu wajib diisi untuk menghitung status gudang' using errcode = 'P0001';
  end if;
  select g.mode, g.is_locked into v_mode, v_terkunci
  from public.gudang_lock_status g
  where g.id = 1;
  if not found then
    raise exception 'Baris pengaturan gudang (gudang_lock_status id = 1) tidak ada'
      using errcode = 'P0001';
  end if;

  waktu_server := p_waktu;
  if v_mode is distinct from 'otomatis' then
    terbuka := not coalesce(v_terkunci, false);
    mode := 'manual';
    sebab := 'manual';
    berubah_pada := null;
    return next;
    return;
  end if;

  -- Tanggal kalender WIB; rentang dibentuk dari 1 hari sebelum s.d. 8 hari sesudahnya
  -- (jendela berakhir hari+9 pukul 00.00 WIB, selalu lebih dari p_waktu + 8 hari).
  v_tgl := (p_waktu at time zone 'Asia/Jakarta')::date;
  with rentang as (
    select ((d.tgl + make_interval(mins => j.mulai_menit::int)) at time zone 'Asia/Jakarta')
             as t_mulai,
           ((d.tgl + make_interval(mins => j.selesai_menit::int)) at time zone 'Asia/Jakarta')
             as t_selesai
    from (select v_tgl - 1 + s.n as tgl from generate_series(0, 9) as s(n)) d
    join public.gudang_jadwal j on j.hari = extract(isodow from d.tgl)::int
  ),
  urut as (
    select r.t_mulai, r.t_selesai,
      case when r.t_mulai <= max(r.t_selesai) over (order by r.t_mulai, r.t_selesai
                 rows between unbounded preceding and 1 preceding)
           then 0 else 1 end as baru
    from rentang r
  ),
  pulau as (
    select u.t_mulai, u.t_selesai,
      sum(u.baru) over (order by u.t_mulai, u.t_selesai rows unbounded preceding) as no_pulau
    from urut u
  ),
  gabung as (
    select min(pl.t_mulai) as g_mulai, max(pl.t_selesai) as g_selesai
    from pulau pl
    group by pl.no_pulau
  )
  select bool_or(g.g_mulai <= p_waktu and p_waktu < g.g_selesai),
         max(g.g_selesai) filter (where g.g_mulai <= p_waktu and p_waktu < g.g_selesai),
         min(g.g_mulai) filter (where g.g_mulai > p_waktu)
    into v_buka, v_akhir, v_berikut
  from gabung g;

  terbuka := coalesce(v_buka, false);
  mode := 'otomatis';
  sebab := case when terbuka then 'jadwal' else 'di luar jadwal' end;
  berubah_pada := case when terbuka then v_akhir else v_berikut end;
  -- 192 jam (bukan '8 days'): '8 days' dihitung menurut kalender zona waktu sesi (bisa DST).
  if berubah_pada > p_waktu + interval '192 hours' then
    berubah_pada := null;
  end if;
  return next;
end;
$$;
revoke all on function public.status_gudang_pada(timestamptz) from public, anon, authenticated;

-- (5) pembungkus untuk aplikasi: status sekarang (now() server)
create or replace function public.status_gudang_efektif()
returns table (terbuka boolean, mode text, sebab text, berubah_pada timestamptz,
  waktu_server timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select s.terbuka, s.mode, s.sebab, s.berubah_pada, s.waktu_server
  from public.status_gudang_pada(now()) s;
$$;
revoke all on function public.status_gudang_efektif() from public;
grant execute on function public.status_gudang_efektif() to anon, authenticated;

-- (6) RPC ganti mode. Mode sama dengan sekarang -> tidak menulis apa pun.
create or replace function public.atur_mode_gudang(p_mode text, p_oleh text)
returns table (terbuka boolean, mode text, sebab text, berubah_pada timestamptz,
  waktu_server timestamptz)
language plpgsql
volatile
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_oleh text := nullif(btrim(coalesce(p_oleh, '')), '');
  v_lama text;
  v_buka boolean;
begin
  if p_mode is null or p_mode not in ('manual', 'otomatis') then
    raise exception 'Mode gudang harus manual atau otomatis (diterima: %)',
      coalesce(p_mode, 'kosong') using errcode = 'P0001';
  end if;
  if v_oleh is null or length(v_oleh) > 100 then
    raise exception 'Nama pengubah wajib diisi (maksimal 100 huruf)' using errcode = 'P0001';
  end if;

  select g.mode into v_lama
  from public.gudang_lock_status g
  where g.id = 1
  for update;
  if not found then
    raise exception 'Baris pengaturan gudang (gudang_lock_status id = 1) tidak ada'
      using errcode = 'P0001';
  end if;

  if v_lama = 'otomatis' and p_mode = 'manual' then
    -- dihitung SEBELUM mode diubah (baris sudah dikunci): status jadwal saat ini
    select s.terbuka into v_buka from public.status_gudang_pada(now()) s;
    update public.gudang_lock_status g
       set mode = 'manual', is_locked = not v_buka, updated_by = v_oleh, updated_at = now()
     where g.id = 1;
  elsif v_lama is distinct from p_mode then
    update public.gudang_lock_status g
       set mode = p_mode, updated_by = v_oleh, updated_at = now()
     where g.id = 1;
  end if;

  return query
    select s.terbuka, s.mode, s.sebab, s.berubah_pada, s.waktu_server
    from public.status_gudang_pada(now()) s;
end;
$$;
revoke all on function public.atur_mode_gudang(text, text) from public;
grant execute on function public.atur_mode_gudang(text, text) to anon, authenticated;

-- (7) RPC simpan jadwal: MENGGANTI seluruh jadwal. p_jadwal = array objek
--     {"hari": 1-7, "mulai": menit, "selesai": menit}, minimal 1 rentang, maksimal 6 per hari.
--     Rentang yang bersentuhan (selesai = mulai berikutnya) boleh; yang bertumpuk ditolak.
--     Jadwal yang sama persis dengan yang tersimpan tidak ditulis ulang.
--     Menyentuh gudang_lock_status.updated_by/updated_at supaya aplikasi yang memantau realtime
--     tabel itu ikut membaca ulang status.
create or replace function public.atur_jadwal_gudang(p_jadwal jsonb, p_oleh text)
returns table (terbuka boolean, mode text, sebab text, berubah_pada timestamptz,
  waktu_server timestamptz)
language plpgsql
volatile
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_oleh text := nullif(btrim(coalesce(p_oleh, '')), '');
  v_el jsonb;
  v_no int := 0;
  v_hari numeric;
  v_mulai numeric;
  v_selesai numeric;
  r record;
begin
  if v_oleh is null or length(v_oleh) > 100 then
    raise exception 'Nama pengubah wajib diisi (maksimal 100 huruf)' using errcode = 'P0001';
  end if;
  if p_jadwal is null or jsonb_typeof(p_jadwal) <> 'array' then
    raise exception 'Jadwal harus berupa daftar rentang' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_jadwal) = 0 then
    raise exception 'Jadwal minimal berisi 1 rentang buka (untuk menutup gudang terus-menerus, '
      'pakai mode manual)' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_jadwal) > 42 then
    raise exception 'Jadwal terlalu banyak rentang (maksimal 6 per hari, 42 seluruhnya)'
      using errcode = 'P0001';
  end if;

  for v_el in select t.x from jsonb_array_elements(p_jadwal) as t(x) loop
    v_no := v_no + 1;
    if jsonb_typeof(v_el) <> 'object' then
      raise exception 'Rentang ke-%: harus berisi hari, mulai, selesai', v_no
        using errcode = 'P0001';
    end if;
    if jsonb_typeof(v_el->'hari') is distinct from 'number'
       or jsonb_typeof(v_el->'mulai') is distinct from 'number'
       or jsonb_typeof(v_el->'selesai') is distinct from 'number' then
      raise exception 'Rentang ke-%: hari, mulai, selesai wajib berupa angka', v_no
        using errcode = 'P0001';
    end if;
    v_hari := (v_el->>'hari')::numeric;
    v_mulai := (v_el->>'mulai')::numeric;
    v_selesai := (v_el->>'selesai')::numeric;
    if v_hari <> trunc(v_hari) or v_mulai <> trunc(v_mulai) or v_selesai <> trunc(v_selesai) then
      raise exception 'Rentang ke-%: hari dan menit harus bilangan bulat', v_no
        using errcode = 'P0001';
    end if;
    if v_hari < 1 or v_hari > 7 then
      raise exception 'Rentang ke-%: hari % tidak valid (1 = Senin ... 7 = Minggu)', v_no, v_hari
        using errcode = 'P0001';
    end if;
    if v_mulai < 0 or v_selesai > 1440 then
      raise exception 'Rentang ke-%: jam harus di antara 00.00 dan 24.00 (0-1440 menit)', v_no
        using errcode = 'P0001';
    end if;
    if v_selesai <= v_mulai then
      raise exception 'Rentang ke-%: jam selesai harus setelah jam mulai', v_no
        using errcode = 'P0001';
    end if;
  end loop;

  select x.hari, count(*) as n into r
  from (select (t.x->>'hari')::numeric::int as hari
        from jsonb_array_elements(p_jadwal) as t(x)) x
  group by x.hari
  having count(*) > 6
  limit 1;
  if found then
    raise exception 'Hari % punya % rentang (maksimal 6 per hari)', r.hari, r.n
      using errcode = 'P0001';
  end if;

  with x as (
    select t.urut,
           (t.x->>'hari')::numeric::int as hari,
           (t.x->>'mulai')::numeric::int as mulai,
           (t.x->>'selesai')::numeric::int as selesai
    from jsonb_array_elements(p_jadwal) with ordinality as t(x, urut)
  )
  select a.hari, a.urut as urut_a, b.urut as urut_b into r
  from x a
  join x b on b.hari = a.hari and b.urut > a.urut
          and a.mulai < b.selesai and b.mulai < a.selesai
  order by a.urut, b.urut
  limit 1;
  if found then
    raise exception 'Rentang ke-% dan ke-% bertumpuk pada hari %', r.urut_a, r.urut_b, r.hari
      using errcode = 'P0001';
  end if;

  perform 1 from public.gudang_lock_status g where g.id = 1 for update;
  if not found then
    raise exception 'Baris pengaturan gudang (gudang_lock_status id = 1) tidak ada'
      using errcode = 'P0001';
  end if;

  -- Jadwal sama persis dengan yang tersimpan -> tidak menulis apa pun (tanpa sinyal realtime).
  if (select string_agg(format('%s:%s-%s', j.hari, j.mulai_menit, j.selesai_menit), ','
                        order by j.hari, j.mulai_menit)
      from public.gudang_jadwal j)
     is not distinct from
     (select string_agg(format('%s:%s-%s', x.hari, x.mulai, x.selesai), ','
                        order by x.hari, x.mulai)
      from (select (t.x->>'hari')::numeric::int as hari,
                   (t.x->>'mulai')::numeric::int as mulai,
                   (t.x->>'selesai')::numeric::int as selesai
            from jsonb_array_elements(p_jadwal) as t(x)) x) then
    return query
      select s.terbuka, s.mode, s.sebab, s.berubah_pada, s.waktu_server
      from public.status_gudang_pada(now()) s;
    return;
  end if;

  delete from public.gudang_jadwal j where j.id is not null;
  insert into public.gudang_jadwal (hari, mulai_menit, selesai_menit)
  select (t.x->>'hari')::numeric::smallint,
         (t.x->>'mulai')::numeric::smallint,
         (t.x->>'selesai')::numeric::smallint
  from jsonb_array_elements(p_jadwal) as t(x);

  update public.gudang_lock_status g
     set updated_by = v_oleh, updated_at = now()
   where g.id = 1;

  return query
    select s.terbuka, s.mode, s.sebab, s.berubah_pada, s.waktu_server
    from public.status_gudang_pada(now()) s;
end;
$$;
revoke all on function public.atur_jadwal_gudang(jsonb, text) from public;
grant execute on function public.atur_jadwal_gudang(jsonb, text) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
