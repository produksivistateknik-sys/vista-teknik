-- VERIFIKASI KEAMANAN S1 - HANYA SELECT (DRAF). Jalankan per blok. Pembungkus aman: set statement_timeout = '60s';
-- Blok 0 = PRA-CEK sebelum migrasi. Blok 1-4 = sesudah migrasi. Blok 5 = sesudah rollback (bila dipakai).

-- ═══ (0) PRA-CEK ══════════════════════════════════════════════════════════════════════════════════

-- (0a) Fungsi login. Harapan: 2 baris, prosecdef = true. Catat juga hasil (result): bila memuat kolom password,
--      hash ikut terkirim ke browser (klien membuangnya) - catatan untuk S2, bukan penghalang S1.
select p.oid::regprocedure as fungsi, p.prosecdef, pg_get_userbyid(p.proowner) as pemilik,
       pg_get_function_result(p.oid) as hasil, p.proconfig
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('verify_admin_login', 'verify_operator_login');

-- (0b) Hak tabel & kolom sekarang pada admins/operator_users (anon, authenticated, PUBLIC=grantee 0).
--      Harapan: anon & authenticated punya SELECT tabel; PUBLIC tidak punya apa-apa.
select c.relname, coalesce(pg_get_userbyid(nullif(x.grantee, 0)), 'PUBLIC') as peran, x.privilege_type, x.is_grantable,
       pg_get_userbyid(x.grantor) as grantor
from pg_class c cross join lateral aclexplode(c.relacl) x
where c.oid in ('public.admins'::regclass, 'public.operator_users'::regclass)
  and (x.grantee = 0 or pg_get_userbyid(x.grantee) in ('anon', 'authenticated'))
order by 1, 2, 3;
select c.relname, a.attname, pg_get_userbyid(x.grantee) as peran, x.privilege_type
from pg_attribute a join pg_class c on c.oid = a.attrelid cross join lateral aclexplode(a.attacl) x
where c.oid in ('public.admins'::regclass, 'public.operator_users'::regclass) and a.attnum > 0
order by 1, 2, 3;

-- (0c) View yang bergantung pada admins/operator_users. Perhatikan: view BIASA (bukan security_invoker) yang
--      memuat kolom password tetap membocorkan password ke anon walau S1 jalan -> laporkan.
select distinct v.oid::regclass as view, v.reloptions,
       exists (select 1 from pg_depend d2 join pg_attribute a2 on a2.attrelid = d2.refobjid and a2.attnum = d2.refobjsubid
                where d2.objid = r.oid and a2.attname = 'password') as memuat_password
from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
where d.classid = 'pg_rewrite'::regclass
  and d.refobjid in ('public.admins'::regclass, 'public.operator_users'::regclass) and v.oid <> d.refobjid;

-- (0d) SEMUA fungsi (termasuk trigger) yang menyebut admins/operator_users. Tinjau manual: fungsi prosecdef = false
--      yang membaca password / select * dari tabel ini akan GAGAL untuk anon setelah S1 (mis. trigger hash password).
select p.oid::regprocedure as fungsi, p.prosecdef, format_type(p.prorettype, null) as kembalian,
       p.prosrc ~* 'password' as sebut_password, p.prosrc ~* 'select\s+\*' as ada_select_bintang
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosrc ~* '(admins|operator_users)'
order by 2, 1;

-- (0d2) Trigger pada tabel akun.
select tgrelid::regclass as tabel, tgname, tgfoid::regprocedure as fungsi, p.prosecdef
from pg_trigger t join pg_proc p on p.oid = t.tgfoid
where tgrelid in ('public.admins'::regclass, 'public.operator_users'::regclass, 'public.pekerja'::regclass) and not tgisinternal;

-- (0d3) Fungsi yang mengembalikan baris utuh tabel akun (ikut membawa password). Catatan untuk S2.
select p.oid::regprocedure as fungsi, p.prosecdef, format_type(p.prorettype, null) as kembalian,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec
from pg_proc p
where p.prorettype in (select reltype from pg_class
                        where oid in ('public.admins'::regclass, 'public.operator_users'::regclass, 'public.pekerja'::regclass));

-- (0d4) Semua kolom tabel akun. Kolom di luar daftar putih (src/lib/kolomAkun.ts) TIDAK akan terbaca anon setelah S1.
select attrelid::regclass as tabel, attname, format_type(atttypid, atttypmod) as tipe
from pg_attribute
where attrelid in ('public.admins'::regclass, 'public.operator_users'::regclass, 'public.pekerja'::regclass)
  and attnum > 0 and not attisdropped order by 1, attnum;

-- (0d5) pekerja.password (hitungan saja, nilai TIDAK ditampilkan) + realtime pekerja + default ACL + versi server.
select count(*) filter (where password is not null) as terisi, count(*) filter (where password like '$2%') as mirip_bcrypt
from public.pekerja;
select pubname, tablename from pg_publication_tables where tablename = 'pekerja';
select pg_get_userbyid(defaclrole) as peran, defaclnamespace::regnamespace as schema, defaclobjtype, defaclacl from pg_default_acl;
select current_setting('server_version_num') as versi;

-- (0e) Pemilik objek public (REVOKE oleh postgres hanya efektif pada objek milik postgres / grantor postgres).
--      Harapan: semua pemilik = postgres. Selain itu -> laporkan sebelum menjalankan.
select pg_get_userbyid(c.relowner) as pemilik, count(*) as jumlah
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
group by 1 order by 2 desc;

-- (0f) Pratinjau yang akan dicabut di bagian (1): jumlah per peran x hak, dan grantor-nya.
select pg_get_userbyid(x.grantee) as peran, x.privilege_type, pg_get_userbyid(x.grantor) as grantor, count(*) as jumlah_objek
from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join lateral aclexplode(c.relacl) x
where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
  and pg_get_userbyid(x.grantee) in ('anon', 'authenticated')
  and x.privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES', 'MAINTAIN')
  and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
group by 1, 2, 3 order by 1, 2;

-- (0g) Objek extension di public (DILEWATI oleh S1).
select c.oid::regclass as objek, e.extname
from pg_class c join pg_namespace n on n.oid = c.relnamespace
join pg_depend d on d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e'
join pg_extension e on e.oid = d.refobjid
where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f');

-- (0h) Realtime: apakah admins/operator_users ada di publikasi supabase_realtime (realtime bisa berhenti setelah S1).
select pubname, schemaname, tablename from pg_publication_tables
where tablename in ('admins', 'operator_users') order by 1, 3;

-- (0h2) Hak per-kolom anon/authenticated di SELURUH public (dicatat & dipulihkan rollback) + kebijakan RLS tabel akun.
select c.oid::regclass as objek, a.attname, pg_get_userbyid(x.grantee) as peran, x.privilege_type
from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(a.attacl) x
where n.nspname = 'public' and pg_get_userbyid(x.grantee) in ('anon', 'authenticated') order by 1, 2;
select tablename, policyname, cmd, roles from pg_policies where tablename in ('admins', 'operator_users', 'pekerja');

-- (0i) Schema cadangan. Harapan: null, ATAU sudah ada bila S1b dijalankan lebih dulu (hak_s1 tetap harus belum ada).
select to_regnamespace('keamanan_cadangan') as schema_cadangan, to_regclass('keamanan_cadangan.hak_s1') as cadangan_s1;

-- ═══ (1)-(4) SESUDAH MIGRASI ═══════════════════════════════════════════════════════════════════

-- (1) Sisa TRUNCATE/TRIGGER/REFERENCES anon/authenticated di public (non-extension). Harapan: 0.
select count(*) as sisa
from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join lateral aclexplode(c.relacl) x
where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
  and pg_get_userbyid(x.grantee) in ('anon', 'authenticated')
  and x.privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES', 'MAINTAIN')
  and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e');

-- (2) Hak per kolom admins/operator_users. Harapan: password -> baca = false; kolom lain -> baca = true.
select c.relname, a.attname, rl.peran,
       has_column_privilege(rl.peran, c.oid, a.attname, 'SELECT') as baca,
       has_column_privilege(rl.peran, c.oid, a.attname, 'UPDATE') as ubah
from pg_attribute a join pg_class c on c.oid = a.attrelid
cross join (values ('anon'), ('authenticated')) rl(peran)
where c.oid in ('public.admins'::regclass, 'public.operator_users'::regclass) and a.attnum > 0 and not a.attisdropped
order by 1, 3, 2;

-- (3) Hak tingkat-tabel admins/operator_users. Harapan: select = false; insert/update/delete = SAMA dengan sebelum S1
--     (lihat 0b; S1 tidak menyentuhnya).
select t.tabel, rl.peran,
       has_table_privilege(rl.peran, t.tabel, 'SELECT') as select_tabel,
       has_table_privilege(rl.peran, t.tabel, 'INSERT') as insert_,
       has_table_privilege(rl.peran, t.tabel, 'UPDATE') as update_,
       has_table_privilege(rl.peran, t.tabel, 'DELETE') as delete_
from (values ('public.admins'), ('public.operator_users')) t(tabel)
cross join (values ('anon'), ('authenticated')) rl(peran);

-- (4) Cadangan tercatat & tertutup. Harapan: jumlah per bagian > 0 (kolom_lama boleh 0); anon_usage = false.
select bagian, count(*) from keamanan_cadangan.hak_s1 group by 1 order by 1;
select has_schema_privilege('anon', 'keamanan_cadangan', 'USAGE') as anon_usage,
       has_schema_privilege('authenticated', 'keamanan_cadangan', 'USAGE') as auth_usage;

-- ═══ (5) SESUDAH ROLLBACK (bila dipakai) ═══════════════════════════════════════════════════════
-- Jalankan ulang (0b) dan (0f): hasil harus sama dengan sebelum S1. Lalu:
select to_regclass('keamanan_cadangan.hak_s1') as cadangan_s1, to_regnamespace('keamanan_cadangan') as schema_cadangan; -- Harapan: null, null (schema tetap ada bila S1b masih aktif)
