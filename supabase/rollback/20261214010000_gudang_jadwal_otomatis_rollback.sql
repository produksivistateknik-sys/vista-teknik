-- ROLLBACK migration 20261214010000_gudang_jadwal_otomatis.sql
-- Mengembalikan keadaan sebelum migrasi: membuang 4 fungsi baru, tabel gudang_jadwal, dan kolom
-- gudang_lock_status.mode. Tabel permintaan / permintaan_item TIDAK disentuh.
-- Bila saat rollback mode = 'otomatis', is_locked lebih dulu disamakan dengan status jadwal saat
-- itu (aturan yang sama dgn pindah otomatis -> manual), supaya aplikasi lama yang hanya membaca
-- is_locked melanjutkan status yang sedang berlaku. Status ini tercatat updated_by =
-- 'rollback jadwal otomatis'.
-- PERHATIAN: jadwal yang tersimpan di gudang_jadwal ikut terbuang (nilai awal ada di berkas
-- migrasi); isinya dicetak dulu sebagai NOTICE 'Jadwal yang dibuang: ...' (hari:menit-menit).
-- Aplikasi versi tahap 2 (memanggil status_gudang_efektif / atur_*_gudang) harus dikembalikan
-- dulu. Bila ada fungsi/trigger lain (mis. trigger tahap 3) yang memakai jadwal gudang, rollback
-- BERHENTI tanpa mengubah apa pun: lepas dulu fungsi/trigger itu.
-- GRANT/REVOKE/RLS gudang_lock_status tidak disentuh (sama dgn migrasi).
-- Aman dijalankan ulang.

begin;
set local lock_timeout = '5s';

do $$
declare
  v_mode text;
  v_buka boolean;
  v_lain text;
  v_jadwal text;
begin
  select string_agg(n.nspname || '.' || p.proname, ', ') into v_lain
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname not in ('pg_catalog', 'information_schema')
    and not (n.nspname = 'public'
             and p.proname in ('status_gudang_pada', 'status_gudang_efektif',
                               'atur_mode_gudang', 'atur_jadwal_gudang'))
    and (p.prosrc ilike '%status_gudang_%' or p.prosrc ilike '%atur_mode_gudang%'
         or p.prosrc ilike '%atur_jadwal_gudang%' or p.prosrc ilike '%gudang_jadwal%');
  if v_lain is not null then
    raise exception 'BERHENTI: fungsi/trigger lain masih memakai jadwal gudang: % - lepas dulu '
      'sebelum rollback', v_lain;
  end if;
  if to_regclass('public.gudang_jadwal') is not null then
    execute 'select string_agg(format(''%s:%s-%s'', j.hari, j.mulai_menit, j.selesai_menit), '
      || ''','' order by j.hari, j.mulai_menit) from public.gudang_jadwal j'
      into v_jadwal;
    raise notice 'Jadwal yang dibuang: %', coalesce(v_jadwal, '(kosong)');
  end if;

  if to_regprocedure('public.status_gudang_pada(timestamptz)') is null
     or not exists (select 1 from information_schema.columns c
                    where c.table_schema = 'public' and c.table_name = 'gudang_lock_status'
                      and c.column_name = 'mode') then
    raise notice 'Fungsi/kolom jadwal tidak lengkap - status is_locked tidak diubah';
    return;
  end if;
  execute 'select g.mode from public.gudang_lock_status g where g.id = 1 for update'
    into v_mode;
  if v_mode = 'otomatis' then
    select s.terbuka into v_buka from public.status_gudang_pada(now()) s;
    update public.gudang_lock_status g
       set is_locked = not v_buka, updated_by = 'rollback jadwal otomatis', updated_at = now()
     where g.id = 1;
    raise notice 'Mode otomatis -> is_locked = % (gudang %)', not v_buka,
      case when v_buka then 'BUKA' else 'TUTUP' end;
  else
    raise notice 'Mode manual - is_locked tidak diubah';
  end if;
end $$;

drop function if exists public.atur_jadwal_gudang(jsonb, text);
drop function if exists public.atur_mode_gudang(text, text);
drop function if exists public.status_gudang_efektif();
drop function if exists public.status_gudang_pada(timestamptz);
drop table if exists public.gudang_jadwal;
alter table public.gudang_lock_status drop column if exists mode;

notify pgrst, 'reload schema';
commit;
