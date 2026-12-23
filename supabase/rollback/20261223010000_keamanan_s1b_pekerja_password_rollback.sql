-- ROLLBACK KEAMANAN S1b (DRAF). Satu kali tempel, satu transaksi: gagal di mana pun = tidak ada yang berubah.
-- Mengembalikan PERSIS hak SELECT pekerja yang tercatat di keamanan_cadangan.hak_s1b (migrasi 20261223010000),
-- lalu menghapus cadangan itu (schema keamanan_cadangan dihapus hanya bila kosong - dipakai bersama S1).
-- Grantor hak yang dikembalikan = pengguna yang menjalankan (postgres), bukan grantor lama.
-- Kode aplikasi cabang keamanan-s1b TETAP berfungsi setelah rollback.
-- PERINGATAN: rollback ini membuat pekerja.password terbaca anon lagi. Penjaga menolak bila cadangan > 14 hari;
-- rollback sah setelah itu: tinjau isi hak_s1b & keadaan hak saat itu, lalu ubah interval secara sadar.
-- Urutan bila S1 juga aktif: rollback yang terakhir dijalankan lebih dulu. Bila galat: "rollback;" lalu ulangi setelah ditinjau.

begin;
set local lock_timeout = '5s';

do $$
declare r record; v_kolom text; v_lewat int := 0;
begin
  if to_regclass('keamanan_cadangan.hak_s1b') is null then
    raise exception 'Cadangan S1b tidak ada - S1b belum dijalankan atau sudah di-rollback. Tidak ada yang diubah.';
  end if;
  if (select min(dicatat) from keamanan_cadangan.hak_s1b) < now() - interval '14 days' then
    raise exception 'Cadangan S1b lebih tua dari 14 hari - tinjau manual, jangan rollback buta.';
  end if;
  if to_regclass('public.pekerja') is null then raise exception 'Tabel pekerja tidak ada.'; end if;

  -- cabut SELECT per-kolom yang diberi S1b
  for r in select distinct peran from keamanan_cadangan.hak_s1b where bagian = 'kolom_diberi' order by 1 loop
    select string_agg(quote_ident(h.kolom), ', ' order by h.kolom) into v_kolom
      from keamanan_cadangan.hak_s1b h
     where h.bagian = 'kolom_diberi' and h.peran = r.peran
       and exists (select 1 from pg_attribute a where a.attrelid = 'public.pekerja'::regclass and a.attname = h.kolom and not a.attisdropped);
    if v_kolom is not null then
      execute format('revoke select (%s) on table public.pekerja from %I', v_kolom, r.peran);
    end if;
  end loop;
  -- kembalikan hak per-kolom lama
  for r in select distinct peran, hak, kolom, bisa_grant from keamanan_cadangan.hak_s1b where bagian = 'kolom_lama' loop
    if not exists (select 1 from pg_attribute a where a.attrelid = 'public.pekerja'::regclass and a.attname = r.kolom and not a.attisdropped) then
      v_lewat := v_lewat + 1; raise notice 'Lewati (kolom hilang): %', r.kolom; continue;
    end if;
    execute format('grant %s (%I) on table public.pekerja to %I%s', r.hak, r.kolom, r.peran,
                   case when r.bisa_grant then ' with grant option' else '' end);
  end loop;
  -- kembalikan SELECT tingkat-tabel
  for r in select distinct peran, bisa_grant from keamanan_cadangan.hak_s1b where bagian = 'select_tabel_dicabut' loop
    execute format('grant select on table public.pekerja to %I%s', r.peran,
                   case when r.bisa_grant then ' with grant option' else '' end);
  end loop;

  if exists (select 1 from keamanan_cadangan.hak_s1b h where h.bagian = 'select_tabel_dicabut'
              and not has_table_privilege(h.peran, 'public.pekerja', 'SELECT')) then
    raise exception 'SELECT tabel pekerja tidak kembali. Dibatalkan.';
  end if;
  if exists (select 1 from keamanan_cadangan.hak_s1b h where h.bagian = 'kolom_lama'
              and exists (select 1 from pg_attribute a where a.attrelid = 'public.pekerja'::regclass and a.attname = h.kolom and not a.attisdropped)
              and not has_column_privilege(h.peran, 'public.pekerja', h.kolom, h.hak)) then
    raise exception 'Ada hak kolom pekerja yang tidak kembali. Dibatalkan.';
  end if;
  raise notice 'Rollback S1b OK (% butir dilewati).', v_lewat;
end $$;

drop table keamanan_cadangan.hak_s1b;
do $$ begin
  if not exists (select 1 from pg_class c where c.relnamespace = 'keamanan_cadangan'::regnamespace) then
    execute 'drop schema keamanan_cadangan';
  end if;
end $$;

commit;

-- Harapan: cadangan_s1b = null, anon_select_tabel = true (keadaan sebelum S1b).
select to_regclass('keamanan_cadangan.hak_s1b') as cadangan_s1b,
       has_table_privilege('anon', 'public.pekerja', 'SELECT') as anon_select_tabel;
