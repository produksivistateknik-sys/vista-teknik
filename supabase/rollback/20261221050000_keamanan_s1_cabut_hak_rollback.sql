-- ROLLBACK KEAMANAN S1 (DRAF). Satu kali tempel, satu transaksi: gagal di mana pun = tidak ada yang berubah.
-- Mengembalikan PERSIS hak yang tercatat di keamanan_cadangan.hak_s1 (dibuat migrasi 20261221050000), lalu
-- menghapus cadangan itu. Grantor hak yang dikembalikan = pengguna yang menjalankan (postgres), bukan grantor lama.
-- Kode aplikasi cabang keamanan-s1 TETAP berfungsi setelah rollback (kolom eksplisit juga sah dengan SELECT tabel).
-- PERINGATAN: JANGAN dipakai setelah tahap S2/S3/S4 dijalankan - rollback ini mengembalikan SELECT tabel (termasuk
-- password) dan TRUNCATE/TRIGGER/REFERENCES/MAINTAIN. Penjaga di bawah menolak bila cadangan lebih tua dari 14 hari.
-- Rollback sah setelah 14 hari: tinjau isi keamanan_cadangan.hak_s1 dan keadaan hak saat itu, lalu ubah interval di
-- penjaga secara sadar (catat alasannya di activity_log). Hak per-kolom yang DIBERIKAN SETELAH S1 tidak dicabut di sini.

begin;
set local lock_timeout = '5s';

do $$
declare r record; v_kolom text; v_lewat int := 0;
begin
  if to_regclass('keamanan_cadangan.hak_s1') is null then
    raise exception 'Cadangan S1 tidak ada - S1 belum dijalankan atau sudah di-rollback. Tidak ada yang diubah.';
  end if;
  if (select min(dicatat) from keamanan_cadangan.hak_s1) < now() - interval '14 days' then
    raise exception 'Cadangan S1 lebih tua dari 14 hari - kemungkinan tahap lanjut sudah berjalan. Tinjau manual, jangan rollback buta.';
  end if;

  -- (2) admins & operator_users: cabut SELECT per-kolom yang diberi S1, kembalikan hak kolom lama & SELECT tabel.
  for r in select distinct nama_objek, peran from keamanan_cadangan.hak_s1 where bagian = 'kolom_diberi' order by 1, 2 loop
    if to_regclass(r.nama_objek) is null then v_lewat := v_lewat + 1; raise notice 'Lewati (objek hilang): %', r.nama_objek; continue; end if;
    select string_agg(quote_ident(kolom), ', ' order by kolom) into v_kolom
      from keamanan_cadangan.hak_s1 h
     where h.bagian = 'kolom_diberi' and h.nama_objek = r.nama_objek and h.peran = r.peran
       and exists (select 1 from pg_attribute a where a.attrelid = r.nama_objek::regclass and a.attname = h.kolom and not a.attisdropped);
    if v_kolom is not null then
      execute format('revoke select (%s) on table %s from %I', v_kolom, r.nama_objek, r.peran);
    end if;
  end loop;
  for r in select distinct nama_objek, peran, hak, kolom, bisa_grant from keamanan_cadangan.hak_s1 where bagian = 'kolom_lama' loop
    if to_regclass(r.nama_objek) is null
       or not exists (select 1 from pg_attribute a where a.attrelid = r.nama_objek::regclass and a.attname = r.kolom and not a.attisdropped) then
      v_lewat := v_lewat + 1; raise notice 'Lewati (objek/kolom hilang): %.%', r.nama_objek, r.kolom; continue;
    end if;
    execute format('grant %s (%I) on table %s to %I%s', r.hak, r.kolom, r.nama_objek, r.peran,
                   case when r.bisa_grant then ' with grant option' else '' end);
  end loop;
  for r in select distinct nama_objek, peran, bisa_grant from keamanan_cadangan.hak_s1 where bagian = 'select_tabel_dicabut' loop
    if to_regclass(r.nama_objek) is null then v_lewat := v_lewat + 1; continue; end if;
    execute format('grant select on table %s to %I%s', r.nama_objek, r.peran,
                   case when r.bisa_grant then ' with grant option' else '' end);
  end loop;

  -- (1) TRUNCATE / TRIGGER / REFERENCES
  for r in select distinct nama_objek, peran, hak, bisa_grant from keamanan_cadangan.hak_s1 where bagian = 'tabel_dicabut' order by 1, 2, 3 loop
    if to_regclass(r.nama_objek) is null then v_lewat := v_lewat + 1; raise notice 'Lewati (objek hilang): %', r.nama_objek; continue; end if;
    execute format('grant %s on table %s to %I%s', r.hak, r.nama_objek, r.peran,
                   case when r.bisa_grant then ' with grant option' else '' end);
  end loop;

  -- Pemeriksaan: setiap hak tercatat kembali ada.
  if exists (select 1 from keamanan_cadangan.hak_s1 h
              where h.bagian in ('tabel_dicabut', 'select_tabel_dicabut') and to_regclass(h.nama_objek) is not null
                and not has_table_privilege(h.peran, h.nama_objek, h.hak)) then
    raise exception 'Ada hak tabel yang tidak kembali. Dibatalkan.';
  end if;
  if exists (select 1 from keamanan_cadangan.hak_s1 h
              where h.bagian = 'kolom_lama' and to_regclass(h.nama_objek) is not null
                and exists (select 1 from pg_attribute a where a.attrelid = h.nama_objek::regclass and a.attname = h.kolom and not a.attisdropped)
                and not has_column_privilege(h.peran, h.nama_objek, h.kolom, h.hak)) then
    raise exception 'Ada hak kolom yang tidak kembali. Dibatalkan.';
  end if;
  raise notice 'Rollback S1 OK (% butir dilewati karena objek sudah tidak ada).', v_lewat;
end $$;

drop table keamanan_cadangan.hak_s1;
-- schema dipakai bersama S1b: hapus hanya bila sudah kosong
do $$ begin
  if not exists (select 1 from pg_class c where c.relnamespace = 'keamanan_cadangan'::regnamespace) then
    execute 'drop schema keamanan_cadangan';
  end if;
end $$;

-- Harapan: null (cadangan sudah dihapus).
select to_regclass('keamanan_cadangan.hak_s1') as cadangan;

commit;
