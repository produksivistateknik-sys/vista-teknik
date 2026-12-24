-- VERIFIKASI 20261221020000_komponen_status_rpc.sql - HANYA SELECT (DRAF). Jalankan per blok setelah migrasi.
-- TIDAK memanggil RPC tulis (tandai/batalkan/atur/konfirmasi). Blok (9) memanggil pratinjau_tandai_komponen (STABLE, baca saja).
-- Uji fungsional dilakukan dari aplikasi di tahap 2,
-- pada panel uji yang disepakati, bukan dari berkas ini.
-- Pembungkus aman per blok:  set statement_timeout = '60s';

-- (0) PRA-CEK sebelum migrasi RPC (temuan peninjau F6/F7): indeks yang dipakai _pks_jejak, ukuran tabel, batas waktu
--     role anon, tipe kolom tanggal timer. Bila tidak ada indeks berawalan panel_id di fcs_timer_kerja /
--     progress_checkpoint_log, laporkan dulu - indeks baru perlu berkas terpisah (create index concurrently).
select indrelid::regclass as tabel, indexrelid::regclass as indeks, pg_get_indexdef(indexrelid) as definisi
from pg_index where indrelid in ('public.fcs_timer_kerja'::regclass, 'public.progress_checkpoint_log'::regclass);
select relname, n_live_tup from pg_stat_user_tables where relname in ('fcs_timer_kerja', 'progress_checkpoint_log', 'activity_log');
select rolname, rolconfig from pg_roles where rolname in ('anon', 'authenticated');
select column_name, data_type, is_generated from information_schema.columns
where table_schema = 'public' and table_name = 'fcs_timer_kerja' and column_name in ('tanggal', 'mulai', 'durasi_menit');
select tgrelid::regclass as tabel, tgname, pg_get_triggerdef(oid) as definisi from pg_trigger
where not tgisinternal and tgrelid in ('public.fcs_timer_kerja'::regclass, 'public.activity_log'::regclass);

-- (0b) PRA-CEK '*' (23 Des 2026, peninjau data-migrasi P1/P3). Baca saja.
--   - ejaan proses di timer/checkpoint harus persis 'BUSBAR' / 'WIRING CONTROL' / 'WIRING POWER'
select 'timer' as sumber, proses, count(*) from public.fcs_timer_kerja where proses ilike '%wiring%' or proses ilike '%busbar%' group by 2
union all
select 'checkpoint', proses, count(*) from public.progress_checkpoint_log where proses ilike '%wiring%' or proses ilike '%busbar%' group by 2;
--   - besaran dampak '*': timer jalan per panel x proses (basi = tanggal sebelum hari ini WIB -> ditutup dgn durasi 0)
select panel_id, proses, count(*) as jalan,
       count(*) filter (where tanggal::date < (now() at time zone 'Asia/Jakarta')::date) as basi, count(distinct pekerja_id) as pekerja
from public.fcs_timer_kerja where selesai is null and proses in ('BUSBAR', 'WIRING CONTROL', 'WIRING POWER')
group by 1, 2 order by jalan desc limit 20;
--   - jumlah key checklist terbesar (biaya loop _pks_jejak('*') WIRING)
select max((select count(*) from jsonb_object_keys(checklist::jsonb))) as key_maks
from public.panels where deleted_at is null and jsonb_typeof(checklist::jsonb) = 'object';

-- (1) Fungsi ada, SECURITY DEFINER, search_path=pg_catalog, public, hak EXECUTE.
--     Harapan: 12 baris (lebih = overload, mis. tandai versi 6 argumen tertinggal).
--     5 RPC (pratinjau/tandai/batalkan/atur/konfirmasi): anon_exec = true, public_exec = false, prosecdef = true.
--     7 helper (_pks_*): anon_exec = false, auth_exec = false, public_exec = false, prosecdef = false (SECURITY INVOKER).
--     proconfig: 4 RPC tulis tampil sbg {"search_path=pg_catalog, public",lock_timeout=1s}; pratinjau & helper sbg {"search_path=pg_catalog, public"}.
--     volatil: pratinjau = s (STABLE, tidak bisa menulis); tandai memuat argumen terakhir p_timer_diharapkan integer.
select p.oid::regprocedure as fungsi, p.prosecdef, p.proconfig, p.provolatile as volatil,
       has_function_privilege('anon', p.oid, 'EXECUTE')          as anon_exec,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec,
       exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
               where x.grantee = 0 and x.privilege_type = 'EXECUTE')  as public_exec
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('pratinjau_tandai_komponen', 'tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen', 'atur_daftar_busbar', 'konfirmasi_daftar_busbar',
                    '_pks_aktor', '_pks_kode_resmi', '_pks_boleh_semua', '_pks_cek', '_pks_jejak', '_pks_kunci', '_pks_tutup_timer')
order by p.proname;

-- (2) Prasyarat yang dipakai RPC ada. Harapan: semua terisi / true.
select to_regprocedure('public._angka_progres(text)') as angka_progres,
       to_regclass('public.admins') as admins, to_regclass('public.fcs_timer_kerja') as timer,
       to_regclass('public.progress_checkpoint_log') as checkpoint, to_regclass('public.panels_archived') as panels_arsip,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'panels_archived'
               and column_name in ('proyek_snapshot')) as kolom_proyek_snapshot,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'activity_log'
               and column_name = 'wo_number') as kolom_log_wo_number,
       exists (select 1 from pg_constraint where conrelid = 'public.panel_komponen_status'::regclass
               and conname = 'panel_komponen_status_semua_proses' and convalidated) as check_semua_proses,
       (select provolatile from pg_proc where oid = to_regprocedure('public._angka_progres(text)')) as volatil_angka_progres; -- harap i/s

-- (3) Ada akun admin aktif divisi admin (syarat _pks_aktor). Harapan: >= 1. Username tidak ditampilkan.
select count(*) as admin_aktif from public.admins where coalesce(is_active, true) and coalesce(divisi, 'admin') = 'admin';

-- (4) Fungsi baca kode resmi (immutable, tanpa tulis). Harapan: 9 kode.
--     (fungsi ini dicabut dari anon - jalankan sebagai pemilik di SQL Editor)
select public._pks_kode_resmi('BUSBAR') as kode_resmi;
-- (4b) '*' = seluruh proses (23 Des 2026). Harapan: {} , {} lalu true, true, true, false, false, false.
select public._pks_kode_resmi('WIRING CONTROL') as wc_per_kode, public._pks_kode_resmi('WIRING POWER') as wp_per_kode;
select public._pks_boleh_semua('BUSBAR') as busbar, public._pks_boleh_semua('WIRING CONTROL') as wc,
       public._pks_boleh_semua('WIRING POWER') as wp, public._pks_boleh_semua('PASANG KOMPONEN') as pasang,
       public._pks_boleh_semua('QC TEST') as qc, public._pks_boleh_semua(null) as kosong;

-- (5) Pratinjau jejak kasus nyata TANPA menulis (fungsi stable). Harapan: LINE di 634/635 ada_jejak = true.
select x.panel_id, x.kode, public._pks_jejak(x.panel_id, x.kode, 'BUSBAR') as jejak
from (values (634::bigint, 'LINE'), (635::bigint, 'LINE')) x(panel_id, kode);
-- (5b) Pratinjau jejak SELURUH PROSES ('*') tanpa menulis. Harapan: seluruh_proses = true; utk BUSBAR 634 kode_berjejak memuat
--      LINE; WIRING = gabungan semua kode checklist panel (isi tergantung data).
select x.panel_id, x.proses, public._pks_jejak(x.panel_id, '*', x.proses) as jejak
from (values (634::bigint, 'BUSBAR'), (634::bigint, 'WIRING CONTROL'), (634::bigint, 'WIRING POWER')) x(panel_id, proses);

-- (6) Belum ada baris & belum ada log aksi baru. Harapan: 0, 0, 0.
select (select count(*) from public.panel_komponen_status) as status_semua,
       (select count(*) from public.panel_daftar_konfirmasi) as konfirmasi,
       (select count(*) from public.activity_log
         where action in ('KOMPONEN TIDAK DIPERLUKAN', 'KOMPONEN TIDAK DIPAKAI', 'BATAL TANDA KOMPONEN',
                          'ATUR DAFTAR BUSBAR', 'KONFIRMASI DAFTAR BUSBAR')) as log_aksi;

-- (7) PEMULIHAN (dipakai bila ada penandaan yang salah / disalahgunakan): timer yang ditutup RPC per aksi, terbaru dulu.
--     Membuka ulang timer TIDAK dilakukan otomatis; keputusan per baris.
select s.id, s.panel_id, s.kode_komponen, s.proses, s.status, s.oleh, s.waktu, s.dibatalkan_waktu, t.id as timer_id,
       t.pekerja_id, t.tanggal, t.mulai, t.selesai
from public.panel_komponen_status s
cross join lateral unnest(s.timer_dihentikan) as x(timer_id)
left join public.fcs_timer_kerja t on t.id = x.timer_id
order by s.waktu desc, t.id
limit 500;

-- (8) Hak tambahan yang disebut peninjau keamanan (baca saja). Harapan (4): false, false.
select tablename, policyname, cmd, roles from pg_policies
where schemaname = 'public' and tablename in ('admins', 'activity_log', 'fcs_timer_kerja');
select table_name, privilege_type from information_schema.role_table_grants
where grantee = 'anon' and table_schema = 'public' and table_name in ('admins', 'activity_log', 'fcs_timer_kerja') order by 1, 2;
select relname, relrowsecurity from pg_class where oid in ('public.admins'::regclass, 'public.activity_log'::regclass, 'public.fcs_timer_kerja'::regclass);
select has_schema_privilege('anon', 'public', 'CREATE') as anon_create, has_schema_privilege('authenticated', 'public', 'CREATE') as auth_create;

-- (9) PRATINJAU guard P1 (baca saja; pratinjau_tandai_komponen STABLE - PostgreSQL menolak tulisan di dalamnya).
--     Isi username admin aktif SENDIRI di tempat <USERNAME_ADMIN> (jangan simpan username di berkas ini).
--     Harapan: hasil 'akan_ditandai' (tabel kosong), timer_jalan & pekerja_terdampak = angka blok (9b) utk panel/proses yang sama,
--     status_dipakai 'tidak_diperlukan' bila jejak.ada_jejak true.
-- select x.proses, public.pratinjau_tandai_komponen('{"admin":"<USERNAME_ADMIN>"}'::jsonb, 634, '*', x.proses) as pratinjau
-- from (values ('BUSBAR'), ('WIRING CONTROL'), ('WIRING POWER')) x(proses);
-- (9b) pembanding langsung (filter = _pks_tutup_timer): timer jalan & pekerja per proses panel 634.
select proses, count(*) as timer_jalan, count(distinct pekerja_id) as pekerja
from public.fcs_timer_kerja where panel_id = 634 and selesai is null and proses in ('BUSBAR', 'WIRING CONTROL', 'WIRING POWER')
group by proses order by proses;

-- (10) Batas atur_daftar_busbar (24 Des 2026): 20 panel, panel_id ganda ditolak. Hanya membaca definisi. Harapan: true, true, false.
select pg_get_functiondef('public.atur_daftar_busbar(jsonb, jsonb, text)'::regprocedure) ilike '%Maksimal 20 panel%' as batas_20,
       pg_get_functiondef('public.atur_daftar_busbar(jsonb, jsonb, text)'::regprocedure) ilike '%panel_id ganda%' as tolak_ganda,
       pg_get_functiondef('public.atur_daftar_busbar(jsonb, jsonb, text)'::regprocedure) ilike '%Maksimal 50 panel%' as batas_lama;
