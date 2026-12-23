-- VERIFIKASI KEAMANAN S1b - HANYA SELECT (DRAF). Jalankan per blok. Pembungkus aman: set statement_timeout = '60s';
-- Blok 0 = PRA-CEK sebelum migrasi. Blok 1-3 = sesudah migrasi. Blok 4 = sesudah rollback. Nilai password TIDAK dibaca.

-- ═══ (0) PRA-CEK ══════════════════════════════════════════════════════════════════════════════════

-- (0a) Semua kolom pekerja. Harapan: id, nama, divisi, username, created_at, deleted_at, deleted_by, updated_by, password.
select attname, format_type(atttypid, atttypmod) as tipe
from pg_attribute where attrelid = 'public.pekerja'::regclass and attnum > 0 and not attisdropped order by attnum;

-- (0b) Hak tabel & kolom sekarang (anon, authenticated, PUBLIC=grantee 0). Harapan: anon & authenticated punya SELECT
--      tabel; PUBLIC tidak punya apa-apa; tidak ada hak per-kolom.
select coalesce(pg_get_userbyid(nullif(x.grantee, 0)), 'PUBLIC') as peran, x.privilege_type, x.is_grantable,
       pg_get_userbyid(x.grantor) as grantor
from pg_class c cross join lateral aclexplode(c.relacl) x
where c.oid = 'public.pekerja'::regclass and (x.grantee = 0 or pg_get_userbyid(x.grantee) in ('anon', 'authenticated'))
order by 1, 2;
select a.attname, coalesce(pg_get_userbyid(nullif(x.grantee, 0)), 'PUBLIC') as peran, x.privilege_type
from pg_attribute a cross join lateral aclexplode(a.attacl) x
where a.attrelid = 'public.pekerja'::regclass and a.attnum > 0 order by 1, 2;

-- (0c) View yang memakai pekerja (memuat_password = true -> migrasi akan menolak).
select distinct v.oid::regclass as view, v.reloptions,
       exists (select 1 from pg_depend d2 join pg_attribute a2 on a2.attrelid = d2.refobjid and a2.attnum = d2.refobjsubid
                where d2.objid = r.oid and d2.refobjid = 'public.pekerja'::regclass and a2.attname = 'password') as memuat_password
from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
where d.classid = 'pg_rewrite'::regclass and d.refobjid = 'public.pekerja'::regclass and v.oid <> d.refobjid;

-- (0d) Fungsi (termasuk trigger) yang menyebut pekerja. Tinjau baris prosecdef = false yang membaca password / select *.
select p.oid::regprocedure as fungsi, p.prosecdef, format_type(p.prorettype, null) as kembalian,
       p.prosrc ~* 'password' as sebut_password, p.prosrc ~* 'select\s+\*' as ada_select_bintang
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosrc ~* '\mpekerja\M'
order by 2, 1;

-- (0e) Trigger pada pekerja & fungsi yang mengembalikan baris utuh pekerja (ikut membawa password).
select tgname, tgfoid::regprocedure as fungsi, p.prosecdef
from pg_trigger t join pg_proc p on p.oid = t.tgfoid
where tgrelid = 'public.pekerja'::regclass and not tgisinternal;
select p.oid::regprocedure as fungsi, p.prosecdef, has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec
from pg_proc p where p.prorettype = (select reltype from pg_class where oid = 'public.pekerja'::regclass);

-- (0e2) Fungsi SECURITY DEFINER yang menyebut pekerja dengan pola lebar (bisa mengembalikan baris utuh). Tinjau manual:
--       baris dengan anon_exec = true yang benar-benar mengembalikan kolom password = laporkan sebelum migrasi.
select p.oid::regprocedure as fungsi, has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
       p.prosrc ~* 'password' as sebut_password, p.prosrc ~* 'select\s+\*' as select_bintang,
       p.prosrc ~* '(to_jsonb|row_to_json)\(' as jadi_json, p.prosrc ~* '\.\*' as titik_bintang
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef and p.prosrc ~* '\mpekerja\M'
  and p.prosrc ~* '(password|select\s+\*|to_jsonb\(|row_to_json\(|\.\*)'
order by 2 desc, 1;
select extname from pg_extension where extname = 'pg_graphql';

-- (0f) Realtime pekerja, pemilik tabel, status RLS & kebijakan.
select pubname, tablename from pg_publication_tables where tablename = 'pekerja';
select pg_get_userbyid(relowner) as pemilik, relrowsecurity from pg_class where oid = 'public.pekerja'::regclass;
select policyname, cmd, roles from pg_policies where schemaname = 'public' and tablename = 'pekerja';

-- (0f2) Fungsi INVOKER (termasuk trigger) yang memakai baris utuh pekerja / password. Harapan: 0 baris (bila ada,
--       fungsi itu akan GAGAL untuk anon setelah S1b - laporkan dulu).
select p.oid::regprocedure as fungsi, format_type(p.prorettype, null) as kembalian
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and not p.prosecdef
  and (p.prorettype = (select reltype from pg_class where oid = 'public.pekerja'::regclass)
       or (p.prosrc ~* '\mpekerja\M' and p.prosrc ~* '(password|select\s+\*|\.\*|to_jsonb\(|row_to_json\()'));
-- (0f3) Hak per-kolom NON-SELECT / grant option di pekerja. Harapan: 0 baris.
select a.attname, pg_get_userbyid(x.grantee) as peran, x.privilege_type, x.is_grantable
from pg_attribute a cross join lateral aclexplode(a.attacl) x
where a.attrelid = 'public.pekerja'::regclass and not a.attisdropped and a.attnum > 0;
-- (0f4) Tepat sebelum Run: sesi yang memegang kunci pekerja (harapan: kosong / transaksi sangat singkat), trigger event,
--       replica identity (d = default, f = full).
select a.pid, l.mode, l.granted, now() - a.xact_start as lama, a.state
from pg_locks l join pg_stat_activity a on a.pid = l.pid where l.relation = 'public.pekerja'::regclass;
select evtname, evtevent, evtfoid::regprocedure as fungsi, evtenabled from pg_event_trigger;
select relreplident from pg_class where oid = 'public.pekerja'::regclass;

-- (0g) Isi kolom (hitungan saja). Harapan sesuai fakta user: terisi 4, mirip_bcrypt 0.
select count(*) as total, count(*) filter (where password is not null) as terisi,
       count(*) filter (where password like '$2%') as mirip_bcrypt
from public.pekerja;

-- (0h) Cadangan S1b belum ada (schema boleh sudah ada bila S1 sudah dijalankan). Harapan cadangan_s1b: null.
select to_regnamespace('keamanan_cadangan') as schema_cadangan, to_regclass('keamanan_cadangan.hak_s1b') as cadangan_s1b;

-- ═══ (1)-(3) SESUDAH MIGRASI ═══════════════════════════════════════════════════════════════════

-- (1) Hak per kolom. Harapan: password -> baca = false; 8 kolom lain -> baca = true.
select a.attname, rl.peran, has_column_privilege(rl.peran, 'public.pekerja', a.attname, 'SELECT') as baca
from pg_attribute a cross join (values ('anon'), ('authenticated')) rl(peran)
where a.attrelid = 'public.pekerja'::regclass and a.attnum > 0 and not a.attisdropped
order by 2, 1;

-- (2) Hak tingkat-tabel. Harapan: select = false; insert/update/delete = SAMA dengan (0b).
select rl.peran,
       has_table_privilege(rl.peran, 'public.pekerja', 'SELECT') as select_tabel,
       has_table_privilege(rl.peran, 'public.pekerja', 'INSERT') as insert_,
       has_table_privilege(rl.peran, 'public.pekerja', 'UPDATE') as update_,
       has_table_privilege(rl.peran, 'public.pekerja', 'DELETE') as delete_
from (values ('anon'), ('authenticated')) rl(peran);

-- (3) Cadangan tercatat & tertutup. Harapan: kolom_diberi = 8 x select_tabel_dicabut (umumnya 2 & 16), kolom_lama 0;
--     anon_usage = false. Isi kolom tidak berubah: ulangi (0g) -> angka sama.
select bagian, count(*) from keamanan_cadangan.hak_s1b group by 1 order by 1;
select has_schema_privilege('anon', 'keamanan_cadangan', 'USAGE') as anon_usage,
       has_schema_privilege('authenticated', 'keamanan_cadangan', 'USAGE') as auth_usage;

-- ═══ (4) SESUDAH ROLLBACK (bila dipakai) ═══════════════════════════════════════════════════════
-- Jalankan ulang (0b): hasil harus sama dengan sebelum S1b. Lalu:
select to_regclass('keamanan_cadangan.hak_s1b') as cadangan_s1b; -- Harapan: null
