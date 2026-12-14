-- VERIFIKASI 20261214010000_gudang_jadwal_otomatis.sql (jalankan SESUDAH migrasi).
-- Semua perubahan uji (nama pengubah ZZ-UJI-GUDANG...) berada di dalam BEGIN ... ROLLBACK: tidak
-- ada yang tersisa. Mode, is_locked, dan jadwal gudang kembali seperti sebelum berkas ini.
-- Baris gudang_lock_status terkunci selama berkas berjalan (hitungan detik): tombol gembok
-- aplikasi Gudang yang ditekan saat itu menunggu sebentar, lalu tersimpan seperti biasa.
-- Realtime tidak mengirim apa pun karena transaksi tidak di-commit.
-- Langkah 0 memeriksa dulu trigger di tabel uji; bila ada trigger yang bisa berefek di luar
-- transaksi (HTTP/pg_net, webhook supabase_functions, dblink, pg_notify) verifikasi BERHENTI
-- sebelum ada perubahan.
-- Semua uji status memakai status_gudang_pada dengan waktu tetap (minggu 14-21 Des 2026, ditulis
-- dengan +07 = WIB) dan zona waktu sesi sengaja diganti ke America/New_York untuk membuktikan
-- hasilnya tidak bergantung zona waktu sesi.
-- Harus berakhir dengan NOTICE 'SEMUA LULUS'. Catatan: nomor id (sequence) gudang_jadwal yang
-- terpakai tidak ikut dikembalikan.

begin;
set local lock_timeout = '5s';

do $$
declare
  r record;
  v_bahaya text := '';
begin
  if to_regprocedure('public.status_gudang_pada(timestamptz)') is null
     or to_regclass('public.gudang_jadwal') is null then
    raise exception
      'BERHENTI: migrasi 20261214010000 belum dijalankan - jalankan migrasi dulu, lalu '
      'verifikasi ini.';
  end if;
  for r in
    select c.relname as tabel, t.tgname, n.nspname as skema_fungsi, p.proname,
           pg_get_functiondef(p.oid) as src
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace cn on cn.oid = c.relnamespace and cn.nspname = 'public'
    join pg_proc p on p.oid = t.tgfoid
    join pg_namespace n on n.oid = p.pronamespace
    where not t.tgisinternal
      and c.relname in ('gudang_lock_status', 'gudang_jadwal')
  loop
    if r.skema_fungsi in ('supabase_functions', 'net', 'extensions')
       or r.src ilike '%net.http%' or r.src ilike '%http_request%' or r.src ilike '%http_post%'
       or r.src ilike '%dblink%' or r.src ilike '%pg_notify%' then
      v_bahaya := v_bahaya || format('%s.%s -> %s.%s; ', r.tabel, r.tgname, r.skema_fungsi,
        r.proname);
    end if;
    raise notice 'trigger: %.% -> %.%', r.tabel, r.tgname, r.skema_fungsi, r.proname;
  end loop;
  if v_bahaya <> '' then
    raise exception 'BERHENTI: trigger berefek di luar transaksi ditemukan: %', v_bahaya;
  end if;
  raise notice 'LULUS 0: tidak ada trigger berefek di luar transaksi pada tabel uji';
end $$;

do $$
declare
  v_awal jsonb;
  v_selalu jsonb;
  v_besok int;
  v_jadwal_sebelum text;
  v_lebih jsonb;
  v_tolak boolean;
  v_pesan text;
  v_kode text;
  v_n int;
  v_beda int;
  r record;
  s record;
begin
  perform set_config('TimeZone', 'America/New_York', true);

  -- Kalender uji: 14 Des 2026 Senin, 18 Jumat, 19 Sabtu, 20 Minggu, 21 Senin
  if extract(isodow from date '2026-12-14') <> 1 or extract(isodow from date '2026-12-19') <> 6
     or extract(isodow from date '2026-12-20') <> 7 then
    raise exception 'GAGAL K: kalender uji salah';
  end if;

  select jsonb_agg(jsonb_build_object('hari', v.h, 'mulai', v.m, 'selesai', v.s)
                   order by v.h, v.m)
    into v_awal
  from (values
    (1, 0, 480), (1, 600, 900), (1, 1020, 1440),
    (2, 0, 480), (2, 600, 900), (2, 1020, 1440),
    (3, 0, 480), (3, 600, 900), (3, 1020, 1440),
    (4, 0, 480), (4, 600, 900), (4, 1020, 1440),
    (5, 0, 480), (5, 600, 900), (5, 1020, 1440),
    (6, 0, 480), (6, 600, 720), (6, 840, 1440),
    (7, 0, 480), (7, 1020, 1440)
  ) as v(h, m, s);
  select jsonb_agg(jsonb_build_object('hari', g.h, 'mulai', 0, 'selesai', 1440))
    into v_selalu
  from generate_series(1, 7) as g(h);

  -- D: jadwal yang disisipkan migrasi = keputusan user (hanya PERHATIAN bila jadwal sudah diubah
  --    lewat aplikasi sesudah migrasi)
  select count(*) into v_beda
  from (
    (select (e->>'hari')::int, (e->>'mulai')::int, (e->>'selesai')::int
     from jsonb_array_elements(v_awal) as e
     except
     select j.hari, j.mulai_menit, j.selesai_menit from public.gudang_jadwal j)
    union all
    (select j.hari, j.mulai_menit, j.selesai_menit from public.gudang_jadwal j
     except
     select (e->>'hari')::int, (e->>'mulai')::int, (e->>'selesai')::int
     from jsonb_array_elements(v_awal) as e)
  ) d;
  if v_beda = 0 then
    raise notice 'LULUS D: jadwal awal di database = keputusan user (20 rentang)';
  else
    raise notice 'PERHATIAN D: jadwal di database berbeda % baris dari jadwal awal migrasi '
      '(wajar bila Gudang sudah mengubahnya); uji berikut memakai jadwal awal', v_beda;
  end if;
  if (select mode from public.gudang_lock_status where id = 1) is null then
    raise exception 'GAGAL D: kolom mode kosong';
  end if;

  -- U1: manual buka / manual tutup
  update public.gudang_lock_status
     set mode = 'manual', is_locked = false, updated_by = 'ZZ-UJI-GUDANG-AWAL'
   where id = 1;
  select * into s from public.status_gudang_pada('2026-12-14 09:00+07');
  if s.terbuka is distinct from true or s.mode <> 'manual' or s.sebab <> 'manual'
     or s.berubah_pada is not null or s.waktu_server <> '2026-12-14 09:00+07'::timestamptz then
    raise exception 'GAGAL U1a: manual buka -> %', row_to_json(s);
  end if;
  update public.gudang_lock_status set is_locked = true where id = 1;
  select * into s from public.status_gudang_pada('2026-12-14 12:00+07');
  if s.terbuka is distinct from false or s.mode <> 'manual' or s.sebab <> 'manual'
     or s.berubah_pada is not null then
    raise exception 'GAGAL U1b: manual tutup -> %', row_to_json(s);
  end if;
  select * into s from public.status_gudang_efektif();
  if s.terbuka is distinct from false or s.mode <> 'manual' then
    raise exception 'GAGAL U1c: status_gudang_efektif manual tutup -> %', row_to_json(s);
  end if;
  raise notice 'LULUS U1: manual buka/tutup mengikuti is_locked, berubah_pada null';

  -- U2: simpan jadwal awal lewat RPC, lalu manual -> otomatis (is_locked = true TIDAK berubah)
  -- (jadwal lain dulu, karena jadwal yang sama dengan isi tabel tidak ditulis ulang - lihat U6d)
  perform * from public.atur_jadwal_gudang(v_selalu, 'ZZ-UJI-GUDANG-LAIN');
  perform * from public.atur_jadwal_gudang(v_awal, 'ZZ-UJI-GUDANG');
  if (select count(*) from public.gudang_jadwal) <> 20
     or (select updated_by from public.gudang_lock_status where id = 1) <> 'ZZ-UJI-GUDANG' then
    raise exception 'GAGAL U2a: jadwal tersimpan % baris / updated_by %',
      (select count(*) from public.gudang_jadwal),
      (select updated_by from public.gudang_lock_status where id = 1);
  end if;
  perform * from public.atur_mode_gudang('otomatis', 'ZZ-UJI-GUDANG-MODE');
  if (select mode from public.gudang_lock_status where id = 1) <> 'otomatis'
     or (select is_locked from public.gudang_lock_status where id = 1) is distinct from true
     or (select updated_by from public.gudang_lock_status where id = 1)
        <> 'ZZ-UJI-GUDANG-MODE' then
    raise exception 'GAGAL U2b: manual -> otomatis mengubah is_locked atau tidak tercatat';
  end if;
  raise notice 'LULUS U2: jadwal tersimpan lewat RPC, manual -> otomatis tidak mengubah is_locked';

  -- U3: otomatis, setiap batas jadwal awal (sebab & mode ikut diperiksa)
  for r in
    select * from (values
      ('Senin 00.00', '2026-12-14 00:00+07'::timestamptz, true, '2026-12-14 08:00+07'::timestamptz),
      ('Senin 07.59', '2026-12-14 07:59+07', true, '2026-12-14 08:00+07'),
      ('Senin 07.59.59', '2026-12-14 07:59:59.999+07', true, '2026-12-14 08:00+07'),
      ('Senin 08.00', '2026-12-14 08:00+07', false, '2026-12-14 10:00+07'),
      ('Senin 09.59', '2026-12-14 09:59+07', false, '2026-12-14 10:00+07'),
      ('Senin 10.00', '2026-12-14 10:00+07', true, '2026-12-14 15:00+07'),
      ('Senin 14.59', '2026-12-14 14:59+07', true, '2026-12-14 15:00+07'),
      ('Senin 15.00', '2026-12-14 15:00+07', false, '2026-12-14 17:00+07'),
      ('Senin 16.59', '2026-12-14 16:59+07', false, '2026-12-14 17:00+07'),
      ('Senin 17.00', '2026-12-14 17:00+07', true, '2026-12-15 08:00+07'),
      ('Senin 23.59', '2026-12-14 23:59+07', true, '2026-12-15 08:00+07'),
      ('Selasa 00.00', '2026-12-15 00:00+07', true, '2026-12-15 08:00+07'),
      ('Senin 07.59 ditulis UTC', '2026-12-14 00:59+00', true, '2026-12-14 08:00+07'),
      ('Jumat 17.00', '2026-12-18 17:00+07', true, '2026-12-19 08:00+07'),
      ('Sabtu 07.59', '2026-12-19 07:59+07', true, '2026-12-19 08:00+07'),
      ('Sabtu 10.00', '2026-12-19 10:00+07', true, '2026-12-19 12:00+07'),
      ('Sabtu 11.59', '2026-12-19 11:59+07', true, '2026-12-19 12:00+07'),
      ('Sabtu 12.00', '2026-12-19 12:00+07', false, '2026-12-19 14:00+07'),
      ('Sabtu 13.59', '2026-12-19 13:59+07', false, '2026-12-19 14:00+07'),
      ('Sabtu 14.00', '2026-12-19 14:00+07', true, '2026-12-20 08:00+07'),
      ('Sabtu 23.59', '2026-12-19 23:59+07', true, '2026-12-20 08:00+07'),
      ('Minggu 00.00', '2026-12-20 00:00+07', true, '2026-12-20 08:00+07'),
      ('Minggu 07.59', '2026-12-20 07:59+07', true, '2026-12-20 08:00+07'),
      ('Minggu 08.00', '2026-12-20 08:00+07', false, '2026-12-20 17:00+07'),
      ('Minggu 12.00', '2026-12-20 12:00+07', false, '2026-12-20 17:00+07'),
      ('Minggu 16.59', '2026-12-20 16:59+07', false, '2026-12-20 17:00+07'),
      ('Minggu 17.00', '2026-12-20 17:00+07', true, '2026-12-21 08:00+07'),
      ('Minggu 23.59', '2026-12-20 23:59+07', true, '2026-12-21 08:00+07'),
      ('Senin 21 00.00', '2026-12-21 00:00+07', true, '2026-12-21 08:00+07')
    ) as k(label, waktu, buka, berubah)
  loop
    select * into s from public.status_gudang_pada(r.waktu);
    if s.terbuka is distinct from r.buka or s.berubah_pada is distinct from r.berubah
       or s.mode <> 'otomatis'
       or s.sebab <> (case when r.buka then 'jadwal' else 'di luar jadwal' end)
       or s.waktu_server <> r.waktu then
      raise exception 'GAGAL U3 %: harap buka=% berubah=% , hasil %', r.label, r.buka,
        to_char(r.berubah at time zone 'Asia/Jakarta', 'Dy DD HH24:MI'), row_to_json(s);
    end if;
    raise notice 'LULUS U3 %: % s.d. % WIB', r.label,
      case when s.terbuka then 'BUKA' else 'TUTUP' end,
      to_char(s.berubah_pada at time zone 'Asia/Jakarta', 'Dy DD HH24:MI');
  end loop;

  -- U4: penggabungan & batas 8 hari dengan jadwal khusus
  -- U4a: rentang bersentuhan 10.00-11.40 + 11.40-13.20 Senin -> satu rentang, tanpa transisi palsu
  perform * from public.atur_jadwal_gudang(
    '[{"hari":1,"mulai":600,"selesai":700},{"hari":1,"mulai":700,"selesai":800}]',
    'ZZ-UJI-GUDANG');
  select * into s from public.status_gudang_pada('2026-12-14 10:30+07');
  if s.terbuka is distinct from true
     or s.berubah_pada is distinct from '2026-12-14 13:20+07'::timestamptz then
    raise exception 'GAGAL U4a (10.30): %', row_to_json(s);
  end if;
  select * into s from public.status_gudang_pada('2026-12-14 11:40+07');
  if s.terbuka is distinct from true
     or s.berubah_pada is distinct from '2026-12-14 13:20+07'::timestamptz then
    raise exception 'GAGAL U4a (11.40): %', row_to_json(s);
  end if;
  -- U4b: tutup, buka berikutnya hampir 7 hari lagi (Senin depan 10.00) -> tetap terisi
  select * into s from public.status_gudang_pada('2026-12-14 13:20+07');
  if s.terbuka is distinct from false
     or s.berubah_pada is distinct from '2026-12-21 10:00+07'::timestamptz then
    raise exception 'GAGAL U4b: %', row_to_json(s);
  end if;
  select * into s from public.status_gudang_pada('2026-12-20 23:59+07');
  if s.terbuka is distinct from false
     or s.berubah_pada is distinct from '2026-12-21 10:00+07'::timestamptz then
    raise exception 'GAGAL U4b (Minggu 23.59): %', row_to_json(s);
  end if;
  -- U4c: buka 24 jam 7 hari -> buka, tidak ada perubahan dalam 8 hari -> berubah_pada null
  perform * from public.atur_jadwal_gudang(v_selalu, 'ZZ-UJI-GUDANG');
  select * into s from public.status_gudang_pada('2026-12-17 03:00+07');
  if s.terbuka is distinct from true or s.berubah_pada is not null or s.sebab <> 'jadwal' then
    raise exception 'GAGAL U4c: %', row_to_json(s);
  end if;
  -- U4d: sesi New York saat DST berakhir (1 Nov 2026) - batas 8 hari tetap 192 jam
  select * into s from public.status_gudang_pada('2026-10-31 23:30+07');
  if s.terbuka is distinct from true or s.berubah_pada is not null then
    raise exception 'GAGAL U4d (DST): %', row_to_json(s);
  end if;
  raise notice 'LULUS U4: rentang bersentuhan digabung, buka berikutnya > 6 hari terisi, '
    'buka terus -> berubah_pada null';

  -- U5: otomatis -> manual menyamakan is_locked dgn status saat itu (kedua hasil)
  -- U5a: jadwal buka terus, is_locked sengaja true -> sesudah pindah: is_locked = false
  update public.gudang_lock_status set is_locked = true where id = 1;
  select * into s from public.atur_mode_gudang('manual', 'ZZ-UJI-GUDANG-MANUAL');
  if (select is_locked from public.gudang_lock_status where id = 1) is distinct from false
     or (select mode from public.gudang_lock_status where id = 1) <> 'manual'
     or s.terbuka is distinct from true or s.sebab <> 'manual' then
    raise exception 'GAGAL U5a: % / is_locked %', row_to_json(s),
      (select is_locked from public.gudang_lock_status where id = 1);
  end if;
  -- U5b: jadwal hanya BESOK (WIB) sepanjang hari -> sekarang tutup -> is_locked = true
  v_besok := extract(isodow from (now() at time zone 'Asia/Jakarta')::date + 1)::int;
  perform * from public.atur_jadwal_gudang(
    jsonb_build_array(jsonb_build_object('hari', v_besok, 'mulai', 0, 'selesai', 1440)),
    'ZZ-UJI-GUDANG');
  perform * from public.atur_mode_gudang('otomatis', 'ZZ-UJI-GUDANG-MODE');
  if (select is_locked from public.gudang_lock_status where id = 1) is distinct from false then
    raise exception 'GAGAL U5b: manual -> otomatis mengubah is_locked';
  end if;
  select * into s from public.atur_mode_gudang('manual', 'ZZ-UJI-GUDANG-MANUAL');
  if (select is_locked from public.gudang_lock_status where id = 1) is distinct from true
     or s.terbuka is distinct from false then
    raise exception 'GAGAL U5b: otomatis (tutup) -> manual, is_locked %',
      (select is_locked from public.gudang_lock_status where id = 1);
  end if;
  -- U5c: mode sama -> tidak menulis apa pun
  update public.gudang_lock_status set updated_by = 'ZZ-UJI-GUDANG-SEBELUM' where id = 1;
  perform * from public.atur_mode_gudang('manual', 'ZZ-UJI-GUDANG-TIDAK-DITULIS');
  if (select updated_by from public.gudang_lock_status where id = 1) <> 'ZZ-UJI-GUDANG-SEBELUM' then
    raise exception 'GAGAL U5c: mode sama tetap menulis';
  end if;
  raise notice 'LULUS U5: otomatis -> manual menyamakan is_locked (buka & tutup), mode sama tidak '
    'menulis';

  -- U6: validasi atur_jadwal_gudang menolak (P0001) dan jadwal tidak berubah
  perform * from public.atur_jadwal_gudang(v_awal, 'ZZ-UJI-GUDANG');
  select string_agg(format('%s:%s-%s', j.hari, j.mulai_menit, j.selesai_menit), ','
                    order by j.hari, j.mulai_menit)
    into v_jadwal_sebelum
  from public.gudang_jadwal j;
  select jsonb_agg(jsonb_build_object('hari', 1 + (g.i % 7), 'mulai', g.i, 'selesai', g.i + 1))
    into v_lebih
  from generate_series(0, 42) as g(i);
  for r in
    select * from (values
      ('bertumpuk', '[{"hari":1,"mulai":600,"selesai":900},
        {"hari":1,"mulai":800,"selesai":1000}]'::jsonb,
       'bertumpuk'),
      ('bertumpuk (sama persis)', '[{"hari":3,"mulai":0,"selesai":60},
        {"hari":3,"mulai":0,"selesai":60}]',
       'bertumpuk'),
      ('selesai = mulai', '[{"hari":1,"mulai":600,"selesai":600}]', 'setelah jam mulai'),
      ('selesai < mulai', '[{"hari":1,"mulai":700,"selesai":600}]', 'setelah jam mulai'),
      ('selesai > 1440', '[{"hari":1,"mulai":0,"selesai":1441}]', '24.00'),
      ('mulai < 0', '[{"hari":1,"mulai":-1,"selesai":100}]', '24.00'),
      ('hari 0', '[{"hari":0,"mulai":0,"selesai":100}]', 'tidak valid'),
      ('hari 8', '[{"hari":8,"mulai":0,"selesai":100}]', 'tidak valid'),
      ('menit pecahan', '[{"hari":1,"mulai":10.5,"selesai":100}]', 'bilangan bulat'),
      ('hari berupa teks', '[{"hari":"1","mulai":0,"selesai":100}]', 'berupa angka'),
      ('kolom hilang', '[{"hari":1,"mulai":0}]', 'berupa angka'),
      ('elemen bukan objek', '[1]', 'harus berisi'),
      ('daftar kosong', '[]', 'minimal'),
      ('bukan daftar', '{"hari":1,"mulai":0,"selesai":100}', 'daftar rentang'),
      ('7 rentang dlm 1 hari', '[{"hari":2,"mulai":0,"selesai":10},
        {"hari":2,"mulai":20,"selesai":30},
        {"hari":2,"mulai":40,"selesai":50},{"hari":2,"mulai":60,"selesai":70},
        {"hari":2,"mulai":80,"selesai":90},{"hari":2,"mulai":100,"selesai":110},
        {"hari":2,"mulai":120,"selesai":130}]', 'maksimal 6'),
      ('43 rentang', v_lebih, 'terlalu banyak'),
      ('jadwal null', null, 'daftar rentang')
    ) as k(label, jadwal, kata)
  loop
    v_tolak := false; v_pesan := null; v_kode := null;
    begin
      perform * from public.atur_jadwal_gudang(r.jadwal, 'ZZ-UJI-GUDANG-TOLAK');
    exception when others then
      v_tolak := true; v_pesan := sqlerrm; v_kode := sqlstate;
    end;
    if not v_tolak or v_kode <> 'P0001' or v_pesan not ilike '%' || r.kata || '%' then
      raise exception 'GAGAL U6 %: kode % pesan %', r.label, v_kode,
        coalesce(v_pesan, 'tidak ditolak');
    end if;
    if (select string_agg(format('%s:%s-%s', j.hari, j.mulai_menit, j.selesai_menit), ','
                          order by j.hari, j.mulai_menit) from public.gudang_jadwal j)
       is distinct from v_jadwal_sebelum then
      raise exception 'GAGAL U6 %: jadwal berubah walau ditolak', r.label;
    end if;
    raise notice 'LULUS U6 %: %', r.label, v_pesan;
  end loop;
  -- U6b: nama pengubah & mode tidak valid
  for r in
    select * from (values
      ('jadwal tanpa nama', 'jadwal', null::text, '', 'Nama pengubah'),
      ('jadwal nama spasi', 'jadwal', null, '   ', 'Nama pengubah'),
      ('mode tanpa nama', 'mode', 'otomatis', null, 'Nama pengubah'),
      ('mode tidak dikenal', 'mode', 'auto', 'ZZ-UJI-GUDANG', 'manual atau otomatis'),
      ('mode null', 'mode', null, 'ZZ-UJI-GUDANG', 'manual atau otomatis')
    ) as k(label, rpc, p_mode, p_oleh, kata)
  loop
    v_tolak := false; v_pesan := null; v_kode := null;
    begin
      if r.rpc = 'jadwal' then
        perform * from public.atur_jadwal_gudang(v_awal, r.p_oleh);
      else
        perform * from public.atur_mode_gudang(r.p_mode, r.p_oleh);
      end if;
    exception when others then
      v_tolak := true; v_pesan := sqlerrm; v_kode := sqlstate;
    end;
    if not v_tolak or v_kode <> 'P0001' or v_pesan not ilike '%' || r.kata || '%' then
      raise exception 'GAGAL U6b %: kode % pesan %', r.label, v_kode,
        coalesce(v_pesan, 'tidak ditolak');
    end if;
    raise notice 'LULUS U6b %: %', r.label, v_pesan;
  end loop;
  -- U6c: rentang bersentuhan diterima
  perform * from public.atur_jadwal_gudang(
    '[{"hari":5,"mulai":600,"selesai":700},{"hari":5,"mulai":700,"selesai":800}]',
    'ZZ-UJI-GUDANG');
  if (select count(*) from public.gudang_jadwal) <> 2 then
    raise exception 'GAGAL U6c: rentang bersentuhan ditolak';
  end if;
  raise notice 'LULUS U6c: rentang bersentuhan diterima';
  -- U6d: jadwal sama persis (urutan elemen berbeda) -> tidak menulis apa pun
  update public.gudang_lock_status set updated_by = 'ZZ-UJI-GUDANG-SEBELUM' where id = 1;
  perform * from public.atur_jadwal_gudang(
    '[{"hari":5,"mulai":700,"selesai":800},{"hari":5,"mulai":600,"selesai":700}]',
    'ZZ-UJI-GUDANG-TIDAK-DITULIS');
  if (select updated_by from public.gudang_lock_status where id = 1) <> 'ZZ-UJI-GUDANG-SEBELUM'
     or (select count(*) from public.gudang_jadwal) <> 2 then
    raise exception 'GAGAL U6d: jadwal sama tetap ditulis';
  end if;
  raise notice 'LULUS U6d: jadwal sama tidak ditulis ulang';

  -- U7: database sendiri menolak tulis langsung yang melanggar (di luar RPC)
  v_tolak := false; v_kode := null;
  begin
    insert into public.gudang_jadwal (hari, mulai_menit, selesai_menit) values (5, 650, 750);
  exception when others then v_tolak := true; v_kode := sqlstate;
  end;
  if not v_tolak or v_kode <> '23P01' then
    raise exception 'GAGAL U7a: bertumpuk tidak ditolak tabel (kode %)', v_kode;
  end if;
  v_tolak := false; v_kode := null;
  begin
    insert into public.gudang_jadwal (hari, mulai_menit, selesai_menit) values (8, 0, 60);
  exception when others then v_tolak := true; v_kode := sqlstate;
  end;
  if not v_tolak or v_kode <> '23514' then
    raise exception 'GAGAL U7b: hari 8 tidak ditolak tabel (kode %)', v_kode;
  end if;
  v_tolak := false; v_kode := null;
  begin
    insert into public.gudang_jadwal (hari, mulai_menit, selesai_menit) values (4, 0, 1441);
  exception when others then v_tolak := true; v_kode := sqlstate;
  end;
  if not v_tolak or v_kode <> '23514' then
    raise exception 'GAGAL U7c: selesai 1441 tidak ditolak tabel (kode %)', v_kode;
  end if;
  v_tolak := false; v_kode := null;
  begin
    insert into public.gudang_jadwal (hari, mulai_menit, selesai_menit) values (4, 300, 300);
  exception when others then v_tolak := true; v_kode := sqlstate;
  end;
  if not v_tolak or v_kode <> '23514' then
    raise exception 'GAGAL U7d: selesai = mulai tidak ditolak tabel (kode %)', v_kode;
  end if;
  v_tolak := false; v_kode := null;
  begin
    update public.gudang_lock_status set mode = 'auto' where id = 1;
  exception when others then v_tolak := true; v_kode := sqlstate;
  end;
  if not v_tolak or v_kode <> '23514' then
    raise exception 'GAGAL U7e: mode tidak dikenal tidak ditolak tabel (kode %)', v_kode;
  end if;
  raise notice 'LULUS U7: tabel menolak bertumpuk (23P01), hari/menit/mode tidak valid (23514)';

  -- U8: sebagai peran anon (peran aplikasi)
  perform * from public.atur_jadwal_gudang(v_awal, 'ZZ-UJI-GUDANG');
  execute 'set local role anon';
  select count(*) into v_n from public.status_gudang_efektif();
  if v_n <> 1 then
    execute 'reset role';
    raise exception 'GAGAL U8a: anon tidak mendapat status (% baris)', v_n;
  end if;
  select count(*) into v_n from public.gudang_jadwal;
  perform * from public.atur_mode_gudang('otomatis', 'ZZ-UJI-GUDANG-ANON');
  perform * from public.atur_jadwal_gudang(v_awal, 'ZZ-UJI-GUDANG-ANON');
  v_tolak := false;
  begin
    perform * from public.status_gudang_pada(now());
  exception when insufficient_privilege then v_tolak := true;
  end;
  v_kode := null;
  begin
    insert into public.gudang_jadwal (hari, mulai_menit, selesai_menit) values (2, 500, 510);
  exception when others then v_kode := sqlstate;
  end;
  execute 'reset role';
  if v_n <> 20 or not v_tolak or v_kode is distinct from '42501'
     or (select updated_by from public.gudang_lock_status where id = 1) <> 'ZZ-UJI-GUDANG-ANON' then
    raise exception 'GAGAL U8b: anon baca jadwal=% helper_tertutup=% tulis_langsung=%',
      v_n, v_tolak, coalesce(v_kode, 'LOLOS');
  end if;
  raise notice 'LULUS U8: anon -> status & RPC jalan, baca jadwal boleh, helper tertutup, tulis '
    'langsung gudang_jadwal ditolak RLS';

  -- U9: hak akses & atribut fungsi
  if has_function_privilege('anon', 'public.status_gudang_pada(timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'public.status_gudang_pada(timestamptz)',
          'execute') then
    raise exception 'GAGAL U9: status_gudang_pada terbuka untuk aplikasi';
  end if;
  if not has_function_privilege('anon', 'public.status_gudang_efektif()', 'execute')
     or not has_function_privilege('authenticated', 'public.status_gudang_efektif()', 'execute')
     or not has_function_privilege('anon', 'public.atur_mode_gudang(text,text)', 'execute')
     or not has_function_privilege('anon', 'public.atur_jadwal_gudang(jsonb,text)', 'execute') then
    raise exception 'GAGAL U9: pembungkus tidak bisa dijalankan peran aplikasi';
  end if;
  if exists (select 1
             from pg_proc p
             join pg_namespace n on n.oid = p.pronamespace
             cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
             where n.nspname = 'public'
               and p.proname in ('status_gudang_pada', 'status_gudang_efektif',
                                 'atur_mode_gudang', 'atur_jadwal_gudang')
               and a.grantee = 0) then
    raise exception 'GAGAL U9: ada fungsi baru yang masih bisa dijalankan PUBLIC';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public'
               and p.proname in ('status_gudang_efektif', 'atur_mode_gudang', 'atur_jadwal_gudang')
               and (not p.prosecdef or p.proconfig is null
                    or not ('search_path=public' = any(p.proconfig))))
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'status_gudang_pada'
                  and (p.prosecdef or p.proconfig is null
                       or not ('search_path=public' = any(p.proconfig)))) then
    raise exception 'GAGAL U9: atribut security definer / search_path tidak sesuai';
  end if;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in ('status_gudang_pada', 'status_gudang_efektif',
                          'atur_mode_gudang', 'atur_jadwal_gudang')) <> 4 then
    raise exception 'GAGAL U9: ada tanda tangan fungsi ganda (overload)';
  end if;
  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.gudang_jadwal'::regclass)
     then
    raise exception 'GAGAL U9: RLS gudang_jadwal tidak aktif';
  end if;
  raise notice 'LULUS U9: hak akses & atribut fungsi sesuai';

  raise notice 'SEMUA LULUS';
end $$;

rollback;
