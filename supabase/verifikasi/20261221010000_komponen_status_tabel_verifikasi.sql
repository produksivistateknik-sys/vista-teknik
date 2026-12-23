-- VERIFIKASI 20261221010000_komponen_status_tabel.sql - HANYA SELECT (DRAF). Jalankan per blok setelah migrasi.
-- Pembungkus aman per blok:  set statement_timeout = '60s';

-- (1) Tabel & view ada. Harapan: 3 nama terisi.
select to_regclass('public.panel_komponen_status') as tabel_status,
       to_regclass('public.panel_daftar_konfirmasi') as tabel_konfirmasi,
       to_regclass('public.v_komponen_dikecualikan_aktif') as view_aktif;

-- (2) Kolom. Harapan: panel_komponen_status 17 kolom, panel_daftar_konfirmasi 5 kolom.
select table_name, count(*) as jumlah_kolom, string_agg(column_name, ', ' order by ordinal_position) as kolom
from information_schema.columns
where table_schema = 'public' and table_name in ('panel_komponen_status', 'panel_daftar_konfirmasi')
group by table_name;

-- (3) Indeks. Harapan: pkey + panel_komponen_status_aktif_unik (WHERE dibatalkan_waktu IS NULL) + panel_komponen_status_panel
--     + panel_daftar_konfirmasi_pkey (panel_id, proses).
select tablename, indexname, indexdef from pg_indexes
where schemaname = 'public' and tablename in ('panel_komponen_status', 'panel_daftar_konfirmasi') order by tablename, indexname;

-- (4) RLS aktif. Harapan: relrowsecurity = true untuk keduanya.
select relname, relrowsecurity from pg_class
where oid in ('public.panel_komponen_status'::regclass, 'public.panel_daftar_konfirmasi'::regclass);

-- (5) Kebijakan. Harapan: tepat 1 per tabel, cmd = SELECT, roles {anon,authenticated}. TIDAK ada INSERT/UPDATE/DELETE/ALL.
select tablename, policyname, cmd, roles, qual from pg_policies
where schemaname = 'public' and tablename in ('panel_komponen_status', 'panel_daftar_konfirmasi') order by tablename;

-- (6) Hak tabel anon/authenticated. Harapan: tulis (insert/update/delete) = false di ketiganya; baca level TABEL = false untuk
--     kedua tabel (SELECT diberikan per kolom) dan true untuk view. Lihat (6b) untuk hak per kolom.
select r.rolname, t.tabel,
       has_table_privilege(r.rolname, t.tabel, 'SELECT') as baca,
       has_table_privilege(r.rolname, t.tabel, 'INSERT') as insert_,
       has_table_privilege(r.rolname, t.tabel, 'UPDATE') as update_,
       has_table_privilege(r.rolname, t.tabel, 'DELETE') as delete_
from (values ('anon'), ('authenticated')) r(rolname)
cross join (values ('public.panel_komponen_status'), ('public.panel_daftar_konfirmasi'), ('public.v_komponen_dikecualikan_aktif')) t(tabel);

-- (6b) Hak per kolom anon. Harapan: kolom *_username = false, kolom lain = true.
select c.table_name, c.column_name, has_column_privilege('anon', 'public.' || c.table_name, c.column_name, 'SELECT') as anon_baca
from information_schema.columns c
where c.table_schema = 'public' and c.table_name in ('panel_komponen_status', 'panel_daftar_konfirmasi')
order by c.table_name, c.ordinal_position;

-- (7) View memakai security_invoker. Harapan: reloptions memuat security_invoker=true.
select relname, reloptions from pg_class where oid = 'public.v_komponen_dikecualikan_aktif'::regclass;

-- (8) Fungsi baca: ada, SECURITY INVOKER, anon boleh EXECUTE. Harapan: 1 baris, prosecdef = false, anon_exec = true.
select p.oid::regprocedure as fungsi, p.prosecdef, p.proconfig, has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'komponen_dikecualikan_aktif';

-- (9) Belum ada baris. Harapan: 0, 0, 0.
select (select count(*) from public.panel_komponen_status) as status_semua,
       (select count(*) from public.v_komponen_dikecualikan_aktif) as status_aktif,
       (select count(*) from public.panel_daftar_konfirmasi) as konfirmasi;

-- (10) Fungsi baca bekerja tanpa data. Harapan: 0 baris, tanpa galat.
select * from public.komponen_dikecualikan_aktif(array[634, 635]::bigint[], 'BUSBAR');

-- (11) Tidak ada pasangan _archived baru (desain tanpa pemindahan arsip). Harapan: 0 baris.
select table_name from information_schema.tables
where table_schema = 'public' and table_name in ('panel_komponen_status_archived', 'panel_daftar_konfirmasi_archived');
