-- KEAMANAN S1b - kolom pekerja.password tidak terbaca anon/authenticated (DRAF, BELUM DIJALANKAN).
--
-- Fakta (dari user, 23 Des 2026): pekerja.password (text) terisi di 4 dari 50 baris, tidak ada yang bcrypt, dan
-- terbaca anon. Pemakai di kode: TIDAK ADA di vista-teknik maupun vista-pekerja (login operator memakai
-- operator_users / password bersama sub-bagian; riwayat git sejak commit pertama tidak pernah membaca kolom ini).
--
-- Isi: cabut SELECT tingkat-tabel pekerja dari anon & authenticated, lalu beri SELECT per-kolom HANYA untuk daftar
-- putih (= src/lib/kolomAkun.ts KOLOM_PEKERJA). INSERT/UPDATE/DELETE TIDAK disentuh. Isi kolom TIDAK dihapus/dikosongkan.
-- Hak yang dicabut/diberi dicatat di keamanan_cadangan.hak_s1b -> rollback persis satu kali tempel.
-- Tidak bergantung pada S1 (20261221050000): urutan bebas; keduanya berbagi schema keamanan_cadangan.
--
-- WAKTU: setelah 22:00 WIB (mis. 22:15-23:00), satu orang siap menguji login operator & Master Pekerja, berkas
-- rollback sudah terbuka. Bila muncul galat di tengah: jalankan "rollback;" lalu verifikasi 0h (cadangan_s1b = null).
-- ROLLBACK S1/S1b: urutan TERBALIK dari urutan jalan (yang terakhir dijalankan di-rollback lebih dulu).
-- SYARAT: kode vista-teknik cabang keamanan-s1b (payload realtime disaring, simpan tanpa RETURNING) SUDAH live;
-- pra-cek blok 0 di supabase/verifikasi/20261223010000_keamanan_s1b_pekerja_password_verifikasi.sql sudah dibaca.
--
-- Dampak yang diketahui:
--  - select('*') / embed pekerja(*) ke pekerja akan DITOLAK. Pembaca pekerja di kedua repo memakai kolom eksplisit
--    (termasuk RecycleBinTab - dulu select('*') dgn nama tabel dinamis, diperbaiki di cabang keamanan-s1b) dan embed
--    pekerja(nama) / pekerja:pekerja_id(nama) - tetap jalan.
--  - Realtime postgres_changes pekerja (vista-teknik usePekerja): perilaku setelah hak per-kolom BELUM pasti (tetap
--    jalan tanpa kolom password, atau berhenti). Simpan dari aplikasi ini sudah memuat ulang daftar sendiri.
--  - Kolom baru di pekerja kelak TIDAK otomatis terbaca anon -> perlu GRANT eksplisit (dan tambah ke daftar putih).

begin;
set local lock_timeout = '5s';

-- (0) Penjaga - gagal = tidak ada yang berubah.
do $$
declare v_daftar text;
begin
  if to_regclass('keamanan_cadangan.hak_s1b') is not null then
    raise exception 'S1b sudah pernah dijalankan (keamanan_cadangan.hak_s1b ada). Rollback dulu bila ingin mengulang.';
  end if;
  if to_regclass('public.pekerja') is null then raise exception 'Tabel pekerja tidak ditemukan.'; end if;
  if not exists (select 1 from pg_attribute where attrelid = 'public.pekerja'::regclass and attname = 'password' and not attisdropped) then
    raise exception 'Kolom pekerja.password tidak ada - tidak ada yang perlu dicabut.';
  end if;
  -- PUBLIC (grantee 0) memegang SELECT tabel / kolom -> pencabutan dari anon tidak ada artinya.
  if exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) x
              where c.oid = 'public.pekerja'::regclass and x.grantee = 0 and x.privilege_type = 'SELECT')
     or exists (select 1 from pg_attribute a cross join lateral aclexplode(a.attacl) x
              where a.attrelid = 'public.pekerja'::regclass and x.grantee = 0 and x.privilege_type = 'SELECT') then
    raise exception 'PUBLIC punya SELECT pada pekerja - tinjau dulu (di luar rancangan S1b).';
  end if;
  -- Kolom live harus = daftar putih + password. Kolom tak dikenal -> tinjau dulu (bisa dipakai pembaca yang belum diketahui).
  select string_agg(a.attname, ', ') into v_daftar from pg_attribute a
   where a.attrelid = 'public.pekerja'::regclass and a.attnum > 0 and not a.attisdropped
     and a.attname not in ('id', 'nama', 'divisi', 'username', 'created_at', 'deleted_at', 'deleted_by', 'updated_by', 'password');
  if v_daftar is not null then
    raise exception 'Kolom pekerja di luar daftar putih: % - perbarui daftar putih (dan src/lib/kolomAkun.ts) dulu.', v_daftar;
  end if;
  if (select count(*) from pg_attribute a where a.attrelid = 'public.pekerja'::regclass and a.attnum > 0 and not a.attisdropped
        and a.attname in ('id', 'nama', 'divisi', 'username', 'created_at', 'deleted_at', 'deleted_by', 'updated_by')) <> 8 then
    raise exception 'Kolom daftar putih pekerja tidak lengkap - samakan dengan src/lib/kolomAkun.ts dulu.';
  end if;
  -- View (biasa maupun security_invoker) yang memakai kolom password: biasa = tetap bocor, invoker = rusak.
  select string_agg(distinct v.oid::regclass::text, ', ') into v_daftar
    from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
    join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
   where d.classid = 'pg_rewrite'::regclass and d.refobjid = 'public.pekerja'::regclass and v.oid <> d.refobjid
     and a.attname = 'password';
  if v_daftar is not null then
    raise exception 'View memakai kolom pekerja.password: % - tinjau dulu.', v_daftar;
  end if;
  -- Fungsi NON-definer (bukan trigger) yang menyebut pekerja + password akan gagal untuk anon.
  select string_agg(p.oid::regprocedure::text, ', ') into v_daftar
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and not p.prosecdef and p.prorettype <> 'trigger'::regtype
     and p.prosrc ~* '\mpekerja\M' and p.prosrc ~* 'password';
  if v_daftar is not null then
    raise exception 'Fungsi SECURITY INVOKER menyebut pekerja + password (bisa rusak untuk anon): %', v_daftar;
  end if;
  -- Fungsi SECURITY DEFINER yang bisa dipanggil anon/authenticated dan mengembalikan baris utuh pekerja atau menyebut
  -- pekerja + password: tetap membocorkan password walau S1b jalan -> tolak. (Pola lebar select * / to_jsonb / .*
  -- ditampilkan di verifikasi 0e2 untuk ditinjau manual, tidak memblokir.)
  select string_agg(p.oid::regprocedure::text, ', ') into v_daftar
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'))
     and (p.prorettype = (select reltype from pg_class where oid = 'public.pekerja'::regclass)
          or (p.prosrc ~* '\mpekerja\M' and p.prosrc ~* 'password'));
  if v_daftar is not null then
    raise exception 'Fungsi SECURITY DEFINER (bisa dipanggil anon) mengembalikan baris pekerja / menyebut pekerja + password: % - tinjau dulu.', v_daftar;
  end if;
end $$;

-- Potret semua hak tabel anon/authenticated di public selain SELECT pekerja (harus sama persis sesudahnya).
create temp table _s1b_hak_lain on commit drop as
select c.oid as rel, r.rolname, x.privilege_type, x.is_grantable
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(c.relacl) x join pg_roles r on r.oid = x.grantee
 where n.nspname = 'public' and r.rolname in ('anon', 'authenticated')
   and not (c.oid = 'public.pekerja'::regclass and x.privilege_type = 'SELECT');

-- Cadangan (schema bersama S1; tidak diekspos PostgREST; tanpa hak anon/authenticated).
create schema if not exists keamanan_cadangan;
revoke all on schema keamanan_cadangan from public;
create table keamanan_cadangan.hak_s1b (
  id          bigint generated always as identity primary key,
  bagian      text not null check (bagian in ('select_tabel_dicabut', 'kolom_lama', 'kolom_diberi')),
  nama_objek  text not null,
  peran       text not null,
  hak         text not null,
  kolom       text,
  bisa_grant  boolean not null default false,
  grantor     text,
  dicatat     timestamptz not null default now()
);
revoke all on table keamanan_cadangan.hak_s1b from public, anon, authenticated;

-- Catat hak per-kolom lama pekerja SEBELUM REVOKE (REVOKE tabel ikut menghapus hak per-kolom sejenis).
insert into keamanan_cadangan.hak_s1b (bagian, nama_objek, peran, hak, kolom, bisa_grant, grantor)
select 'kolom_lama', 'public.pekerja', r.rolname, x.privilege_type, a.attname, x.is_grantable, pg_get_userbyid(x.grantor)
  from pg_attribute a cross join lateral aclexplode(a.attacl) x join pg_roles r on r.oid = x.grantee
 where a.attrelid = 'public.pekerja'::regclass and a.attnum > 0 and not a.attisdropped
   and r.rolname in ('anon', 'authenticated') and x.privilege_type = 'SELECT';   -- S1b hanya menyentuh SELECT

insert into keamanan_cadangan.hak_s1b (bagian, nama_objek, peran, hak, bisa_grant, grantor)
select distinct 'select_tabel_dicabut', 'public.pekerja', r.rolname, 'SELECT', x.is_grantable, pg_get_userbyid(x.grantor)
  from pg_class c cross join lateral aclexplode(c.relacl) x join pg_roles r on r.oid = x.grantee
 where c.oid = 'public.pekerja'::regclass and r.rolname in ('anon', 'authenticated') and x.privilege_type = 'SELECT';

-- Daftar putih = src/lib/kolomAkun.ts KOLOM_PEKERJA (ubah keduanya bersamaan).
insert into keamanan_cadangan.hak_s1b (bagian, nama_objek, peran, hak, kolom)
select distinct 'kolom_diberi', s.nama_objek, s.peran, 'SELECT', w.k
  from keamanan_cadangan.hak_s1b s
  cross join (values ('id'), ('nama'), ('divisi'), ('username'), ('created_at'), ('deleted_at'), ('deleted_by'), ('updated_by')) w(k)
 where s.bagian = 'select_tabel_dicabut';

do $$
declare r record; v_kolom text;
begin
  for r in select distinct nama_objek, peran from keamanan_cadangan.hak_s1b where bagian = 'select_tabel_dicabut' order by 1, 2 loop
    execute format('revoke select on table %s from %I', r.nama_objek, r.peran);
    select string_agg(quote_ident(kolom), ', ' order by kolom) into v_kolom
      from keamanan_cadangan.hak_s1b where bagian = 'kolom_diberi' and nama_objek = r.nama_objek and peran = r.peran;
    execute format('grant select (%s) on table %s to %I', v_kolom, r.nama_objek, r.peran);
  end loop;
  -- SELECT per-kolom lama di luar daftar putih (mis. password) ikut dicabut.
  for r in select distinct l.nama_objek, l.peran, l.kolom from keamanan_cadangan.hak_s1b l
            where l.bagian = 'kolom_lama' and l.hak = 'SELECT'
              and l.kolom not in ('id', 'nama', 'divisi', 'username', 'created_at', 'deleted_at', 'deleted_by', 'updated_by') loop
    execute format('revoke select (%I) on table %s from %I', r.kolom, r.nama_objek, r.peran);
  end loop;
end $$;

-- Pemeriksaan akhir - gagal = seluruh transaksi batal.
do $$
declare v_beda int;
begin
  if has_column_privilege('anon', 'public.pekerja', 'password', 'SELECT')
     or has_column_privilege('authenticated', 'public.pekerja', 'password', 'SELECT') then
    raise exception 'Kolom pekerja.password masih terbaca anon/authenticated (grantor lain / pemilik bukan postgres?). Dibatalkan.';
  end if;
  if exists (select 1 from (select bagian, peran from keamanan_cadangan.hak_s1b where bagian = 'select_tabel_dicabut'
                            union select bagian, peran from keamanan_cadangan.hak_s1b where bagian = 'kolom_lama') s
              cross join unnest(array['id', 'nama', 'divisi', 'username', 'created_at', 'deleted_at', 'deleted_by', 'updated_by']) k(kol)
              where not has_column_privilege(s.peran, 'public.pekerja', k.kol, 'SELECT')) then
    raise exception 'Kolom daftar putih pekerja tidak terbaca - aplikasi/login operator akan rusak. Dibatalkan.';
  end if;
  select count(*) into v_beda from (
    select rel, rolname, privilege_type, is_grantable from _s1b_hak_lain
    except
    select c.oid, r.rolname, x.privilege_type, x.is_grantable
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      cross join lateral aclexplode(c.relacl) x join pg_roles r on r.oid = x.grantee
     where n.nspname = 'public' and r.rolname in ('anon', 'authenticated')
  ) z;
  if v_beda > 0 then raise exception 'Ada % hak lain yang ikut berubah. Dibatalkan.', v_beda; end if;
  raise notice 'S1b OK: SELECT pekerja jadi per-kolom tanpa password (% peran).',
    (select count(*) from keamanan_cadangan.hak_s1b where bagian = 'select_tabel_dicabut');
end $$;

commit;

-- Hasil (tampil di SQL Editor). Harapan: anon_baca_password = false, auth_baca_password = false, baris_cadangan > 0.
select has_column_privilege('anon', 'public.pekerja', 'password', 'SELECT') as anon_baca_password,
       has_column_privilege('authenticated', 'public.pekerja', 'password', 'SELECT') as auth_baca_password,
       (select count(*) from keamanan_cadangan.hak_s1b) as baris_cadangan;
