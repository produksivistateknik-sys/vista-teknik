-- KEAMANAN S1 - cabut hak berlebih anon/authenticated (DRAF, BELUM DIJALANKAN).
--
-- Isi:
--  (1) Cabut TRUNCATE, TRIGGER, REFERENCES (+ MAINTAIN di PG17) dari anon & authenticated di SEMUA tabel/view schema public
--      yang mereka punya (objek milik extension dilewati). Tidak ada klien yang memakai hak ini.
--  (2) admins & operator_users: cabut SELECT tingkat-tabel dari anon & authenticated, lalu beri SELECT
--      per-kolom HANYA untuk daftar putih (= src/lib/kolomAkun.ts KOLOM_ADMIN / KOLOM_OPERATOR). Kolom lain
--      (password, dan kolom tak dikenal bila ada) tidak terbaca. Kolom baru kelak perlu GRANT eksplisit. INSERT/UPDATE/DELETE TIDAK disentuh (UPDATE
--      last_login dari Login.tsx tetap jalan; WHERE id=... butuh SELECT kolom id -> ikut diberi).
--  Semua hak yang dicabut/diberi dicatat di keamanan_cadangan.hak_s1 (schema tidak diekspos API) supaya
--  rollback mengembalikan PERSIS (kecuali kolom grantor: hak dikembalikan atas nama pemilik/postgres).
--
-- SYARAT SEBELUM MENJALANKAN:
--  a. Kode vista-teknik cabang keamanan-s1 (select kolom eksplisit, tanpa RETURNING *) SUDAH live,
--     dan layar Master User / Master Pekerja / Login / System sudah diuji di Preview.
--  b. Pra-cek (blok 0) di supabase/verifikasi/20261221050000_keamanan_s1_cabut_hak_verifikasi.sql sudah
--     dijalankan & hasilnya dibaca.
--  c. Jalankan di luar jam login ramai (06:00-07:30 WIB) - salah langkah = login gagal; rollback siap.
--
-- Dampak yang DIKETAHUI:
--  - Realtime postgres_changes pada admins/operator_users: perilaku pasti BELUM diketahui - bisa tetap jalan
--    dengan payload tanpa kolom password, atau berhenti (uji setelah S1). vista-teknik sudah memuat ulang setelah tiap perubahan. vista-pekerja
--    App.tsx (penyegaran divisi/nama operator secara live) ikut berhenti: operator perlu logout-login
--    untuk melihat perubahan divisi - tidak merusak login.
--  - select('*') ke admins/operator_users dari klien mana pun akan DITOLAK (vista-pekerja hanya memakai
--    kolom eksplisit: Login.tsx:30).

begin;
set local lock_timeout = '5s';

-- (0) Penjaga - gagal = tidak ada yang berubah.
do $$
declare v_daftar text;
begin
  if to_regclass('keamanan_cadangan.hak_s1') is not null then
    raise exception 'S1 sudah pernah dijalankan (keamanan_cadangan.hak_s1 ada). Rollback dulu bila ingin mengulang.';
  end if;
  if to_regclass('public.admins') is null or to_regclass('public.operator_users') is null then
    raise exception 'Tabel admins / operator_users tidak ditemukan.';
  end if;
  -- Login membaca kolom password di server; WAJIB security definer, kalau tidak login akan rusak.
  select string_agg(p.oid::regprocedure::text || case when p.prosecdef then '' else ' (INVOKER)' end, ', ')
    into v_daftar
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('verify_admin_login', 'verify_operator_login');
  if v_daftar is null or v_daftar like '%(INVOKER)%'
     or (select count(distinct p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname in ('verify_admin_login', 'verify_operator_login') and p.prosecdef) < 2 then
    raise exception 'verify_admin_login & verify_operator_login harus ada dan SECURITY DEFINER. Ditemukan: %', coalesce(v_daftar, '(tidak ada)');
  end if;
  -- PUBLIC (grantee 0) memegang SELECT -> pencabutan dari anon tidak ada artinya.
  if exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) x
              where c.oid in ('public.admins'::regclass, 'public.operator_users'::regclass)
                and x.grantee = 0 and x.privilege_type = 'SELECT') then
    raise exception 'PUBLIC punya SELECT pada admins/operator_users - tinjau dulu (di luar rancangan S1).';
  end if;
  if exists (select 1 from pg_attribute a cross join lateral aclexplode(a.attacl) x
              where a.attrelid in ('public.admins'::regclass, 'public.operator_users'::regclass)
                and x.grantee = 0 and x.privilege_type = 'SELECT') then
    raise exception 'PUBLIC punya SELECT per-kolom pada admins/operator_users - tinjau dulu.';
  end if;
  -- Fungsi NON-definer (bukan fungsi trigger) yang menyebut tabel ini + password akan gagal untuk anon.
  select string_agg(p.oid::regprocedure::text, ', ') into v_daftar
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and not p.prosecdef and p.prorettype <> 'trigger'::regtype
     and p.prosrc ~* '(admins|operator_users)' and p.prosrc ~* 'password';
  if v_daftar is not null then
    raise exception 'Fungsi SECURITY INVOKER membaca password admins/operator_users (akan rusak untuk anon): %', v_daftar;
  end if;
  -- View security_invoker di atas tabel ini akan rusak untuk anon.
  select string_agg(distinct v.oid::regclass::text, ', ') into v_daftar
    from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
   where d.classid = 'pg_rewrite'::regclass
     and d.refobjid in ('public.admins'::regclass, 'public.operator_users'::regclass) and v.oid <> d.refobjid
     and coalesce(array_to_string(v.reloptions, ','), '') ~* 'security_invoker=(true|on|1|yes|y|t)';
  if v_daftar is not null then
    raise exception 'View security_invoker di atas admins/operator_users: % - tinjau dulu.', v_daftar;
  end if;
  -- View BIASA (hak pemilik) yang memuat kolom password tetap membocorkan password walau S1 jalan -> tolak.
  select string_agg(distinct v.oid::regclass::text, ', ') into v_daftar
    from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
    join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
   where d.classid = 'pg_rewrite'::regclass
     and d.refobjid in ('public.admins'::regclass, 'public.operator_users'::regclass) and v.oid <> d.refobjid
     and a.attname = 'password';
  if v_daftar is not null then
    raise exception 'View memuat kolom password admins/operator_users: % - tinjau dulu (di luar rancangan S1).', v_daftar;
  end if;
  -- Daftar putih kolom harus ada semua (kalau tidak, aplikasi akan gagal membaca).
  if exists (select 1 from (values ('public.admins', 'id'), ('public.admins', 'nama'), ('public.admins', 'username'),
               ('public.admins', 'avatar'), ('public.admins', 'is_active'), ('public.admins', 'last_login'),
               ('public.admins', 'created_at'), ('public.admins', 'divisi'),
               ('public.operator_users', 'id'), ('public.operator_users', 'nama'), ('public.operator_users', 'username'),
               ('public.operator_users', 'divisi'), ('public.operator_users', 'is_active'), ('public.operator_users', 'last_login'),
               ('public.operator_users', 'created_at')) w(t, k)
             where not exists (select 1 from pg_attribute a where a.attrelid = w.t::regclass and a.attname = w.k
                                 and a.attnum > 0 and not a.attisdropped)) then
    raise exception 'Kolom daftar putih tidak lengkap di admins/operator_users - samakan dulu dengan src/lib/kolomAkun.ts.';
  end if;
end $$;

-- Potret INSERT/UPDATE/DELETE/SELECT tabel lain (harus sama persis sesudahnya).
create temp table _s1_hak_lain on commit drop as
select c.oid as rel, r.rolname, x.privilege_type, x.is_grantable
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(c.relacl) x join pg_roles r on r.oid = x.grantee
 where n.nspname = 'public' and r.rolname in ('anon', 'authenticated')
   and x.privilege_type not in ('TRUNCATE', 'TRIGGER', 'REFERENCES', 'MAINTAIN')
   and not (c.oid in ('public.admins'::regclass, 'public.operator_users'::regclass) and x.privilege_type = 'SELECT');

-- Cadangan (schema terpisah; tidak diekspos PostgREST; tanpa hak anon/authenticated).
create schema if not exists keamanan_cadangan;   -- dipakai bersama S1b (hak_s1b)
revoke all on schema keamanan_cadangan from public;
create table keamanan_cadangan.hak_s1 (
  id          bigint generated always as identity primary key,
  bagian      text not null check (bagian in ('tabel_dicabut', 'select_tabel_dicabut', 'kolom_lama', 'kolom_diberi')),
  nama_objek  text not null,          -- schema.tabel (sudah di-quote)
  peran       text not null,
  hak         text not null,
  kolom       text,
  bisa_grant  boolean not null default false,
  grantor     text,
  dicatat     timestamptz not null default now()
);
revoke all on table keamanan_cadangan.hak_s1 from public, anon, authenticated;

-- (0b) Catat SEMUA hak per-kolom anon/authenticated di public SEBELUM mencabut apa pun: REVOKE tingkat-tabel
--      (bagian 1/2) ikut menghapus hak per-kolom sejenis (mis. REFERENCES (id)) - dicatat agar rollback persis.
insert into keamanan_cadangan.hak_s1 (bagian, nama_objek, peran, hak, kolom, bisa_grant, grantor)
select 'kolom_lama', format('%I.%I', n.nspname, c.relname), r.rolname, x.privilege_type, a.attname, x.is_grantable,
       pg_get_userbyid(x.grantor)
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(a.attacl) x join pg_roles r on r.oid = x.grantee
 where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
   and a.attnum > 0 and not a.attisdropped and r.rolname in ('anon', 'authenticated')
   and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e');

-- (1) TRUNCATE / TRIGGER / REFERENCES
insert into keamanan_cadangan.hak_s1 (bagian, nama_objek, peran, hak, bisa_grant, grantor)
select distinct 'tabel_dicabut', format('%I.%I', n.nspname, c.relname), r.rolname, x.privilege_type, x.is_grantable,
       pg_get_userbyid(x.grantor)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(c.relacl) x join pg_roles r on r.oid = x.grantee
 where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
   and r.rolname in ('anon', 'authenticated')
   and x.privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES', 'MAINTAIN')
   and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e');

do $$
declare r record;
begin
  for r in select distinct nama_objek, peran, hak from keamanan_cadangan.hak_s1 where bagian = 'tabel_dicabut' order by 1, 2, 3 loop
    execute format('revoke %s on table %s from %I', r.hak, r.nama_objek, r.peran);
  end loop;
end $$;

-- (2) admins & operator_users: SELECT tabel -> SELECT per-kolom tanpa password

insert into keamanan_cadangan.hak_s1 (bagian, nama_objek, peran, hak, bisa_grant, grantor)
select distinct 'select_tabel_dicabut', format('%I.%I', n.nspname, c.relname), r.rolname, 'SELECT', x.is_grantable,
       pg_get_userbyid(x.grantor)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(c.relacl) x join pg_roles r on r.oid = x.grantee
 where c.oid in ('public.admins'::regclass, 'public.operator_users'::regclass)
   and r.rolname in ('anon', 'authenticated') and x.privilege_type = 'SELECT';

-- Daftar putih = src/lib/kolomAkun.ts (ubah keduanya bersamaan).
insert into keamanan_cadangan.hak_s1 (bagian, nama_objek, peran, hak, kolom)
select distinct 'kolom_diberi', s.nama_objek, s.peran, 'SELECT', w.k
  from keamanan_cadangan.hak_s1 s
  join (values ('public.admins', 'id'), ('public.admins', 'nama'), ('public.admins', 'username'), ('public.admins', 'avatar'),
               ('public.admins', 'is_active'), ('public.admins', 'last_login'), ('public.admins', 'created_at'), ('public.admins', 'divisi'),
               ('public.operator_users', 'id'), ('public.operator_users', 'nama'), ('public.operator_users', 'username'),
               ('public.operator_users', 'divisi'), ('public.operator_users', 'is_active'), ('public.operator_users', 'last_login'),
               ('public.operator_users', 'created_at')) w(t, k) on w.t::regclass = s.nama_objek::regclass
 where s.bagian = 'select_tabel_dicabut';

do $$
declare r record; v_kolom text;
begin
  for r in select distinct nama_objek, peran from keamanan_cadangan.hak_s1 where bagian = 'select_tabel_dicabut' order by 1, 2 loop
    execute format('revoke select on table %s from %I', r.nama_objek, r.peran);
    select string_agg(quote_ident(kolom), ', ' order by kolom) into v_kolom
      from keamanan_cadangan.hak_s1 where bagian = 'kolom_diberi' and nama_objek = r.nama_objek and peran = r.peran;
    execute format('grant select (%s) on table %s to %I', v_kolom, r.nama_objek, r.peran);
  end loop;
  -- SELECT per-kolom lama di luar daftar putih (mis. password) yang mungkin sudah ada ikut dicabut.
  for r in select distinct l.nama_objek, l.peran, l.kolom from keamanan_cadangan.hak_s1 l
            where l.bagian = 'kolom_lama' and l.hak = 'SELECT'
              and l.nama_objek in ('public.admins', 'public.operator_users')
              and not exists (select 1 from keamanan_cadangan.hak_s1 g where g.bagian = 'kolom_diberi'
                                and g.nama_objek = l.nama_objek and g.peran = l.peran and g.kolom = l.kolom) loop
    execute format('revoke select (%I) on table %s from %I', r.kolom, r.nama_objek, r.peran);
  end loop;
end $$;

-- (3) Pemeriksaan akhir - gagal = seluruh transaksi batal.
do $$
declare v_sisa int; v_beda int;
begin
  select count(*) into v_sisa
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(c.relacl) x join pg_roles r on r.oid = x.grantee
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f') and r.rolname in ('anon', 'authenticated')
     and x.privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES', 'MAINTAIN')
     and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e');
  if v_sisa > 0 then
    raise exception 'Masih ada % hak TRUNCATE/TRIGGER/REFERENCES/MAINTAIN (kemungkinan grantor lain / pemilik bukan postgres). Dibatalkan.', v_sisa;
  end if;
  if has_column_privilege('anon', 'public.admins', 'password', 'SELECT')
     or has_column_privilege('anon', 'public.operator_users', 'password', 'SELECT')
     or has_column_privilege('authenticated', 'public.admins', 'password', 'SELECT')
     or has_column_privilege('authenticated', 'public.operator_users', 'password', 'SELECT') then
    raise exception 'Kolom password masih terbaca anon/authenticated. Dibatalkan.';
  end if;
  if not has_column_privilege('anon', 'public.admins', 'username', 'SELECT')
     or not has_column_privilege('anon', 'public.operator_users', 'username', 'SELECT') then
    raise exception 'Kolom username tidak terbaca anon - login/Master User akan rusak. Dibatalkan.';
  end if;
  select count(*) into v_beda from (
    (select rel, rolname, privilege_type, is_grantable from _s1_hak_lain
     except
     select c.oid, r.rolname, x.privilege_type, x.is_grantable
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       cross join lateral aclexplode(c.relacl) x join pg_roles r on r.oid = x.grantee
      where n.nspname = 'public' and r.rolname in ('anon', 'authenticated'))
  ) z;
  if v_beda > 0 then raise exception 'Ada % hak lain (INSERT/UPDATE/DELETE/SELECT) yang ikut berubah. Dibatalkan.', v_beda; end if;
  raise notice 'S1 OK: % hak TRUNCATE/TRIGGER/REFERENCES dicabut; SELECT admins/operator_users jadi per-kolom tanpa password.',
    (select count(*) from keamanan_cadangan.hak_s1 where bagian = 'tabel_dicabut');
end $$;

commit;
