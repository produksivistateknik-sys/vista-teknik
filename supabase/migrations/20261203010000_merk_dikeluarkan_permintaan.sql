-- ============================================================================================
-- MERK DIKELUARKAN GUDANG - Permintaan Barang v2 (3 Des 2026, permintaan Gudang lewat user; sesudah tinjauan data-migrasi +
-- security-reviewer). Dijalankan USER di Supabase SQL Editor,
-- di luar jam kerja. (SQL merk 20261201010000 SUDAH jalan 1 Des - ini migration lanjutan, bukan revisi draf itu.)
--
-- KEBUTUHAN: saat memproses permintaan, Gudang boleh mengeluarkan MERK lain bila merk yang diminta kosong/habis, tanpa menunggu
-- Produksi. Merk yang diminta TETAP (kolom permintaan_item.merk = merk diminta, salinan master saat item dibuat); merk yang benar-benar
-- dikeluarkan dicatat terpisah + alasan WAJIB.
--
-- YANG DITAMBAHKAN:
--   1. Kolom permintaan_item (tanpa default; data lama tetap kosong = tidak diganti):
--      merk_dikeluarkan text, komponen_master_id_dikeluarkan bigint (FK komponen_master, on delete set null - menghapus master tidak
--      gagal krn kolom ini; teks merk tetap tersimpan), alasan_revisi_merk text, merk_diganti_oleh text, merk_diganti_pada timestamptz.
--      CHECK (berlaku juga utk tulis langsung REST, bukan hanya RPC): bila merk_diganti_pada terisi, alasan wajib >= 3 huruf;
--      kolom merk_dikeluarkan / master pengganti / alasan HANYA boleh terisi bila merk_diganti_pada terisi; merk <= 100, alasan <= 500.
--   2. RPC proses_pemenuhan_permintaan 7 argumen (+ p_merk_dikeluarkan, p_master_dikeluarkan, p_alasan_merk). Qty TIDAK disentuh:
--      memanggil versi 4 argumen (p_qty_dilihat) APA ADANYA di transaksi yang sama, lalu mencatat merk pada baris yang dikeluarkan.
--      Ditolak (22023, tidak ada yang berubah): ganti merk tanpa alasan >= 3 huruf; master pengganti tidak ada / nama beda / kategori
--      (BBMB/BBMU) beda; merk pengganti kosong; ganti merk padahal qty dikeluarkan 0; merk > 100 / alasan > 500 / nama petugas > 100.
--      TIDAK diganti: merk sama dgn yang diminta (beda huruf besar/kecil saja), atau master = master asal item (walau merk master
--      sudah diedit sejak item dibuat). TIPE tidak dibandingkan: dicek live 3 Des, 104 dari 124 nama bermerk ganda punya tipe beda
--      yang berisi KODE PRODUK per merk (spesifikasi ada di nama barang) - mewajibkan tipe sama = hampir semua penggantian tertolak.
--      Item yang sudah diproses / layar basi -> pesan baku versi 4 argumen (P0001 "muat ulang") sebelum validasi merk.
--      Argumen baru TANPA default (tidak bentrok dgn versi 3/4 argumen di PostgREST). APLIKASI WAJIB mengirim ketujuh kunci (nilai null
--      eksplisit) - kunci undefined dibuang JSON sehingga PostgREST mencari fungsi 6 argumen (PGRST202).
--      Baris hutang (sisa) dibuat versi 3 argumen tanpa menyalin merk -> trigger isi_merk_permintaan_item mengisinya dari induk =
--      merk DIMINTA (sisa belum dikeluarkan); kolom dikeluarkan baris hutang kosong.
--   TIDAK DIUBAH: versi 3 & 4 argumen (HP Gudang lama tetap jalan), koreksi qty (sebelum disiapkan / sesudah disiapkan / setuju dgn
--   koreksi - hanya qty di baris yang sama), trigger merk (hanya INSERT), notifikasi, tabel lain. Tidak ada tabel arsip permintaan_item.
--
-- SYARAT JALAN: setelah 23.30 atau sebelum 06.00 WIB; tab Gudang sebaiknya tertutup. Run SEKALI seluruh file. Satu transaksi: cek apa
--   pun gagal -> raise -> TIDAK ada yang berubah (kirim pesan error ke Claude). Uji RPC di sub-transaksi yang dibatalkan (tidak ada
--   baris uji tersimpan; beberapa nomor id terlewati). BILA ERROR "could not obtain lock": ada simpan yang sedang berjalan - Run ulang.
-- HASIL YANG DIHARAPKAN: query terakhir 1 baris - kolom_baru = 5, fungsi_7 = true, anon_boleh = true, versi_lama_ada = true,
--   item_diganti = 0.
-- ROLLBACK: di bagian bawah (dikomentari) - kembalikan aplikasi Gudang ke versi tanpa pilihan merk DULU.
-- ============================================================================================
begin;
set local lock_timeout = '5s';
-- kunci dulu (urutan tetap): tidak ada tulisan yang menyelip antara snapshot md5 dan ALTER
lock table public.permintaan_item in access exclusive mode;
lock table public.komponen_master in share row exclusive mode;

do $$ begin
  if to_regprocedure('public.proses_pemenuhan_permintaan(bigint,numeric,text,numeric)') is null then
    raise exception 'proses_pemenuhan_permintaan 4 argumen tidak ada (migration 20261126020000 belum jalan?) - batal'; end if;
  if to_regprocedure('public.proses_pemenuhan_permintaan(bigint,numeric,text,numeric,text,bigint,text)') is not null then
    raise exception 'proses_pemenuhan_permintaan 7 argumen sudah ada (sudah pernah dijalankan?) - batal'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'permintaan_item' and column_name = 'merk') then
    raise exception 'Kolom permintaan_item.merk belum ada (migration 20261201010000 belum jalan?) - batal'; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'permintaan_item'
             and column_name in ('merk_dikeluarkan', 'komponen_master_id_dikeluarkan', 'alasan_revisi_merk', 'merk_diganti_oleh', 'merk_diganti_pada')) then
    raise exception 'Kolom merk dikeluarkan sudah ada (sudah pernah dijalankan?) - batal'; end if;
end $$;

create temp table _md_sebelum on commit drop as
select md5(coalesce(string_agg(id || ':' || coalesce(status, '') || ':' || coalesce(qty::text, '') || ':' || coalesce(merk, '<null>'), '|' order by id), '')) as md5_item,
       count(*) as n from public.permintaan_item;

-- ── 1. kolom ──
alter table public.permintaan_item
  add column merk_dikeluarkan text,
  add column komponen_master_id_dikeluarkan bigint references public.komponen_master(id) on delete set null,
  add column alasan_revisi_merk text,
  add column merk_diganti_oleh text,
  add column merk_diganti_pada timestamptz,
  add constraint permintaan_item_alasan_revisi_merk_wajib
    check (merk_diganti_pada is null or length(btrim(coalesce(alasan_revisi_merk, ''))) >= 3),
  add constraint permintaan_item_merk_dikeluarkan_lengkap
    check (merk_diganti_pada is not null or (merk_dikeluarkan is null and komponen_master_id_dikeluarkan is null and alasan_revisi_merk is null)),
  add constraint permintaan_item_merk_dikeluarkan_panjang
    check (length(coalesce(merk_dikeluarkan, '')) <= 100 and length(coalesce(alasan_revisi_merk, '')) <= 500 and length(coalesce(merk_diganti_oleh, '')) <= 100);
comment on column public.permintaan_item.merk_dikeluarkan is 'Merk yang benar-benar dikeluarkan Gudang bila beda dari yang diminta (kolom merk). null = tidak diganti.';
comment on column public.permintaan_item.komponen_master_id_dikeluarkan is 'Baris komponen_master (nama sama, merk lain) yang dikeluarkan Gudang. null = tidak diganti / merk diketik bebas.';
comment on column public.permintaan_item.alasan_revisi_merk is 'Alasan Gudang mengganti merk (wajib >= 3 huruf bila diganti).';

-- ── 2. RPC 7 argumen ──
create function public.proses_pemenuhan_permintaan(p_item_id bigint, p_qty_dipenuhi numeric, p_oleh text, p_qty_dilihat numeric,
  p_merk_dikeluarkan text, p_master_dikeluarkan bigint, p_alasan_merk text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_it public.permintaan_item%rowtype; v_m public.komponen_master%rowtype; v_asal public.komponen_master%rowtype; j jsonb; v_ganti boolean;
        v_minta text; v_merk text := nullif(btrim(coalesce(p_merk_dikeluarkan, '')), ''); v_alasan text := nullif(btrim(coalesce(p_alasan_merk, '')), '');
begin
  -- kunci baris dulu (versi 4/3 argumen mengunci baris yang sama lagi - tidak menunggu di transaksi yang sama)
  select * into v_it from public.permintaan_item where id = p_item_id for update;
  -- tidak ada / sudah diproses / layar basi -> pesan baku versi 4 argumen (P0001 "muat ulang") lebih dulu
  if not found or v_it.status is distinct from 'pending' or v_it.qty is distinct from p_qty_dilihat then
    return public.proses_pemenuhan_permintaan(p_item_id, p_qty_dipenuhi, p_oleh, p_qty_dilihat);
  end if;
  if length(btrim(coalesce(p_oleh, ''))) > 100 then raise exception 'Nama petugas terlalu panjang (maksimal 100 huruf).' using errcode = '22023'; end if;
  v_minta := nullif(btrim(coalesce(v_it.merk, '')), '');
  if p_master_dikeluarkan is not null and p_master_dikeluarkan is not distinct from v_it.komponen_master_id then
    v_merk := null;   -- master asal sendiri = tidak diganti (walau merk master sudah diedit sejak item dibuat)
  elsif p_master_dikeluarkan is not null then
    select * into v_m from public.komponen_master where id = p_master_dikeluarkan;
    if not found then raise exception 'Barang pengganti tidak ada di master - muat ulang daftar.' using errcode = '22023'; end if;
    if lower(btrim(coalesce(v_m.nama, ''))) <> lower(btrim(coalesce(v_it.nama_komponen, ''))) then
      raise exception 'Barang pengganti harus bernama sama dengan yang diminta ("%").', v_it.nama_komponen using errcode = '22023'; end if;
    select * into v_asal from public.komponen_master where id = v_it.komponen_master_id;
    if v_asal.id is not null and v_m.kategori is distinct from v_asal.kategori then
      raise exception 'Barang pengganti harus berkategori sama (%).', v_asal.kategori using errcode = '22023'; end if;
    v_merk := nullif(btrim(coalesce(v_m.merk, '')), '');   -- merk = merk baris master itu
    if v_merk is null then raise exception 'Barang pengganti tidak punya merk di master - pilih merk lain atau ketik merknya.' using errcode = '22023'; end if;
  end if;
  v_ganti := (p_master_dikeluarkan is not null and p_master_dikeluarkan is distinct from v_it.komponen_master_id)
          or (v_merk is not null and lower(v_merk) is distinct from lower(coalesce(v_minta, '')));
  if v_ganti then
    if coalesce(length(v_alasan), 0) < 3 then raise exception 'Alasan penggantian merk wajib diisi.' using errcode = '22023'; end if;
    if length(coalesce(v_merk, '')) > 100 then raise exception 'Merk terlalu panjang (maksimal 100 huruf).' using errcode = '22023'; end if;
    if length(v_alasan) > 500 then raise exception 'Alasan terlalu panjang (maksimal 500 huruf).' using errcode = '22023'; end if;
    if p_qty_dipenuhi = 0 then raise exception 'Tidak ada barang yang dikeluarkan - merk pengganti tidak bisa dicatat.' using errcode = '22023'; end if;
  end if;
  -- qty / hutang / koreksi: versi 4 argumen APA ADANYA
  j := public.proses_pemenuhan_permintaan(p_item_id, p_qty_dipenuhi, p_oleh, p_qty_dilihat);
  if v_ganti then
    update public.permintaan_item
       set merk_dikeluarkan = v_merk, komponen_master_id_dikeluarkan = p_master_dikeluarkan, alasan_revisi_merk = v_alasan,
           merk_diganti_oleh = btrim(p_oleh), merk_diganti_pada = now()
     where id = p_item_id;
    j := j || jsonb_build_object('merk_diganti', true, 'merk_dikeluarkan', v_merk, 'merk_diminta', v_minta);
  end if;
  return j;
end $$;
revoke all on function public.proses_pemenuhan_permintaan(bigint, numeric, text, numeric, text, bigint, text) from public;
grant execute on function public.proses_pemenuhan_permintaan(bigint, numeric, text, numeric, text, bigint, text) to anon, authenticated;

-- ── CEK OTOMATIS + UJI (sub-transaksi dibatalkan) ──
do $$
declare s record; v_perm bigint; v_a bigint; v_b bigint; v_h bigint; j jsonb; v_ok boolean; m1 record; m2 record; v_lain bigint;
begin
  if not has_function_privilege('anon', 'public.proses_pemenuhan_permintaan(bigint,numeric,text,numeric,text,bigint,text)', 'execute') then
    raise exception 'anon tidak bisa execute 7 argumen - batal'; end if;
  if not has_function_privilege('anon', 'public.proses_pemenuhan_permintaan(bigint,numeric,text,numeric)', 'execute')
     or not has_function_privilege('anon', 'public.proses_pemenuhan_permintaan(bigint,numeric,text)', 'execute') then
    raise exception 'versi 3/4 argumen kehilangan execute - batal'; end if;
  -- dua baris master bernama sama, merk beda (uji pengganti); satu master nama lain
  select k.id, k.nama, k.merk into m1 from public.komponen_master k
   where exists (select 1 from public.komponen_master x where lower(btrim(x.nama)) = lower(btrim(k.nama)) and x.id <> k.id
                 and lower(coalesce(btrim(x.merk), '')) <> lower(coalesce(btrim(k.merk), '')) and nullif(btrim(x.merk), '') is not null)
     and nullif(btrim(k.merk), '') is not null order by k.id limit 1;
  if m1.id is null then raise exception 'Tidak ada nama master dgn 2 merk utk uji - batal (kirim pesan ini ke Claude)'; end if;
  select x.id, x.nama, x.merk into m2 from public.komponen_master x where lower(btrim(x.nama)) = lower(btrim(m1.nama)) and x.id <> m1.id
     and lower(coalesce(btrim(x.merk), '')) <> lower(btrim(m1.merk)) and nullif(btrim(x.merk), '') is not null order by x.id limit 1;
  select id into v_lain from public.komponen_master where lower(btrim(nama)) <> lower(btrim(m1.nama)) order by id limit 1;
  select id into v_perm from public.permintaan order by id desc limit 1;
  begin
    -- A. tanpa ganti (merk sama, beda huruf besar/kecil) -> sama dgn versi 4 argumen, kolom dikeluarkan kosong
    insert into public.permintaan_item (permintaan_id, komponen_master_id, nama_komponen, qty, status, disetujui_admin_at, disetujui_admin_oleh)
      values (v_perm, m1.id, m1.nama, 10, 'pending', now(), 'UJI-MD-20261203') returning id into v_a;
    if nullif(btrim(coalesce((select merk from public.permintaan_item where id = v_a), '')), '') is distinct from nullif(btrim(m1.merk), '') then raise exception 'Uji: trigger merk tidak mengisi merk diminta'; end if;
    j := public.proses_pemenuhan_permintaan(v_a, 10, 'UJI-MD-20261203', 10, upper(m1.merk), null, null);
    if (select status || '/' || qty || '/' || coalesce(merk_dikeluarkan, '-') || '/' || coalesce(merk_diganti_oleh, '-') from public.permintaan_item where id = v_a) <> 'submit/10/-/-' then
      raise exception 'Uji A (tanpa ganti) salah'; end if;
    -- B. ganti tanpa alasan -> ditolak, item tetap pending
    insert into public.permintaan_item (permintaan_id, komponen_master_id, nama_komponen, qty, status, disetujui_admin_at, disetujui_admin_oleh)
      values (v_perm, m1.id, m1.nama, 10, 'pending', now(), 'UJI-MD-20261203') returning id into v_b;
    v_ok := false; begin j := public.proses_pemenuhan_permintaan(v_b, 10, 'UJI-MD-20261203', 10, 'MERK LAIN', null, ' '); exception when sqlstate '22023' then v_ok := true; end;
    if not v_ok or (select status from public.permintaan_item where id = v_b) <> 'pending' then raise exception 'Uji B (tanpa alasan) tidak ditolak'; end if;
    -- C. ganti + qty 0 -> ditolak
    v_ok := false; begin j := public.proses_pemenuhan_permintaan(v_b, 0, 'UJI-MD-20261203', 10, 'MERK LAIN', null, 'stok kosong'); exception when sqlstate '22023' then v_ok := true; end;
    if not v_ok then raise exception 'Uji C (ganti, qty 0) tidak ditolak'; end if;
    -- D. master pengganti nama lain -> ditolak
    v_ok := false; begin j := public.proses_pemenuhan_permintaan(v_b, 10, 'UJI-MD-20261203', 10, null, v_lain, 'stok kosong'); exception when sqlstate '22023' then v_ok := true; end;
    if not v_ok then raise exception 'Uji D (master nama lain) tidak ditolak'; end if;
    -- E. layar basi (qty dilihat beda) + ganti -> ditolak P0001 dari versi 4 argumen, tidak ada yang berubah
    v_ok := false; begin j := public.proses_pemenuhan_permintaan(v_b, 5, 'UJI-MD-20261203', 5, null, m2.id, 'stok kosong'); exception when sqlstate 'P0001' then v_ok := true; end;
    if not v_ok or (select status || coalesce(merk_dikeluarkan, '-') from public.permintaan_item where id = v_b) <> 'pending-' then raise exception 'Uji E (layar basi) salah'; end if;
    -- F. master pengganti (nama sama, merk lain) sebagian 4 dari 10 -> baris dikeluarkan tercatat, hutang 6 = merk diminta
    j := public.proses_pemenuhan_permintaan(v_b, 4, 'UJI-MD-20261203', 10, null, m2.id, '  Stok merk kosong  ');
    if not coalesce((j->>'merk_diganti')::boolean, false) then raise exception 'Uji F: merk_diganti tidak dilaporkan'; end if;
    if (select status || '/' || qty || '/' || merk_dikeluarkan || '/' || komponen_master_id_dikeluarkan || '/' || alasan_revisi_merk || '/' || merk_diganti_oleh
          from public.permintaan_item where id = v_b) is distinct from ('submit/4/' || btrim(m2.merk) || '/' || m2.id || '/Stok merk kosong/UJI-MD-20261203') then
      raise exception 'Uji F: baris dikeluarkan salah'; end if;
    v_h := (j->>'hutang_id')::bigint;
    if (select qty || '/' || coalesce(btrim(merk), '-') || '/' || coalesce(merk_dikeluarkan, '-') || '/' || coalesce(alasan_revisi_merk, '-') from public.permintaan_item where id = v_h)
       is distinct from ('6/' || btrim(m1.merk) || '/-/-') then raise exception 'Uji F: baris hutang tidak membawa merk diminta'; end if;
    -- G. merk diketik bebas + alasan -> tercatat tanpa master
    j := public.proses_pemenuhan_permintaan(v_h, 6, 'UJI-MD-20261203', 6, '  Merk Ketik  ', null, 'Merk pengganti setara');
    if (select merk_dikeluarkan || '/' || coalesce(komponen_master_id_dikeluarkan::text, '-') from public.permintaan_item where id = v_h) <> 'Merk Ketik/-' then
      raise exception 'Uji G (merk diketik) salah'; end if;
    -- H. CHECK constraint: diganti tanpa alasan / merk dikeluarkan tanpa waktu ganti lewat UPDATE langsung -> ditolak
    v_ok := false; begin update public.permintaan_item set alasan_revisi_merk = null where id = v_h; exception when check_violation then v_ok := true; end;
    if not v_ok then raise exception 'Uji H (constraint alasan) tidak menolak'; end if;
    v_ok := false; begin update public.permintaan_item set merk_dikeluarkan = 'X' where id = v_a; exception when check_violation then v_ok := true; end;
    if not v_ok then raise exception 'Uji H2 (constraint lengkap) tidak menolak'; end if;
    -- I. master asal sendiri (bukan pengganti) -> tidak diganti, tanpa alasan
    insert into public.permintaan_item (permintaan_id, komponen_master_id, nama_komponen, qty, status, disetujui_admin_at, disetujui_admin_oleh)
      values (v_perm, m1.id, m1.nama, 2, 'pending', now(), 'UJI-MD-20261203') returning id into v_b;
    j := public.proses_pemenuhan_permintaan(v_b, 2, 'UJI-MD-20261203', 2, null, m1.id, null);
    if (select coalesce(merk_dikeluarkan, '-') || coalesce(merk_diganti_pada::text, '-') from public.permintaan_item where id = v_b) <> '--' then raise exception 'Uji I (master asal) salah'; end if;
    raise exception using errcode = 'P0099', message = 'uji selesai';
  exception when sqlstate 'P0099' then null;
  end;
  if exists (select 1 from public.permintaan_item where merk_diganti_oleh = 'UJI-MD-20261203' or disetujui_admin_oleh = 'UJI-MD-20261203') then raise exception 'Data uji tertinggal - batal'; end if;
  select * into s from _md_sebelum;
  if s.n <> (select count(*) from public.permintaan_item)
     or s.md5_item <> (select md5(coalesce(string_agg(id || ':' || coalesce(status, '') || ':' || coalesce(qty::text, '') || ':' || coalesce(merk, '<null>'), '|' order by id), '')) from public.permintaan_item) then
    raise exception 'Data permintaan_item berubah selama migrasi (ada simpan yang masuk?) - batal, Run ulang'; end if;
end $$;

notify pgrst, 'reload schema';
commit;

-- HASIL (harap 1 baris: kolom_baru = 5, fungsi_7 = true, anon_boleh = true, versi_lama_ada = true, item_diganti = 0)
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'permintaan_item'
          and column_name in ('merk_dikeluarkan', 'komponen_master_id_dikeluarkan', 'alasan_revisi_merk', 'merk_diganti_oleh', 'merk_diganti_pada')) as kolom_baru,
       to_regprocedure('public.proses_pemenuhan_permintaan(bigint,numeric,text,numeric,text,bigint,text)') is not null as fungsi_7,
       has_function_privilege('anon', 'public.proses_pemenuhan_permintaan(bigint,numeric,text,numeric,text,bigint,text)', 'execute') as anon_boleh,
       (to_regprocedure('public.proses_pemenuhan_permintaan(bigint,numeric,text,numeric)') is not null
        and to_regprocedure('public.proses_pemenuhan_permintaan(bigint,numeric,text)') is not null) as versi_lama_ada,
       (select count(*) from public.permintaan_item where merk_diganti_pada is not null) as item_diganti;

-- ROLLBACK (jalankan terpisah bila perlu, SESUDAH aplikasi Gudang dikembalikan ke versi tanpa pilihan merk).
-- Semua baris yang punya isi di salah satu kolom baru DICADANGKAN dulu ke permintaan_item_merk_dikeluarkan_cadangan (PK, RLS aktif,
-- dicabut dari anon/authenticated - tidak terbaca & tidak tersiar realtime), jumlahnya dicek, lalu kolom & fungsi dibuang.
-- Versi 3 & 4 argumen tidak disentuh.
-- begin;
--   set local lock_timeout = '5s';
--   lock table public.permintaan_item in access exclusive mode;
--   create table public.permintaan_item_merk_dikeluarkan_cadangan (permintaan_item_id bigint primary key, merk_dikeluarkan text,
--     komponen_master_id_dikeluarkan bigint, alasan_revisi_merk text, merk_diganti_oleh text, merk_diganti_pada timestamptz, dicadangkan_pada timestamptz default now());
--   alter table public.permintaan_item_merk_dikeluarkan_cadangan enable row level security;
--   revoke all on public.permintaan_item_merk_dikeluarkan_cadangan from anon, authenticated;
--   insert into public.permintaan_item_merk_dikeluarkan_cadangan (permintaan_item_id, merk_dikeluarkan, komponen_master_id_dikeluarkan, alasan_revisi_merk, merk_diganti_oleh, merk_diganti_pada)
--     select id, merk_dikeluarkan, komponen_master_id_dikeluarkan, alasan_revisi_merk, merk_diganti_oleh, merk_diganti_pada from public.permintaan_item
--      where merk_dikeluarkan is not null or komponen_master_id_dikeluarkan is not null or alasan_revisi_merk is not null or merk_diganti_oleh is not null or merk_diganti_pada is not null;
-- do $$ begin
--   if (select count(*) from public.permintaan_item_merk_dikeluarkan_cadangan) <> (select count(*) from public.permintaan_item
--       where merk_dikeluarkan is not null or komponen_master_id_dikeluarkan is not null or alasan_revisi_merk is not null or merk_diganti_oleh is not null or merk_diganti_pada is not null) then
--     raise exception 'Cadangan tidak lengkap - rollback batal'; end if;
-- end $$;
--   drop function if exists public.proses_pemenuhan_permintaan(bigint, numeric, text, numeric, text, bigint, text);
--   alter table public.permintaan_item drop constraint if exists permintaan_item_alasan_revisi_merk_wajib,
--     drop constraint if exists permintaan_item_merk_dikeluarkan_lengkap, drop constraint if exists permintaan_item_merk_dikeluarkan_panjang,
--     drop column if exists merk_dikeluarkan, drop column if exists komponen_master_id_dikeluarkan, drop column if exists alasan_revisi_merk,
--     drop column if exists merk_diganti_oleh, drop column if exists merk_diganti_pada;
--   notify pgrst, 'reload schema';
-- commit;
-- -- verifikasi rollback (harap kolom_baru = 0, fungsi_7 = false, cadangan = jumlah baris yang pernah berisi):
-- select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'permintaan_item'
--           and column_name in ('merk_dikeluarkan', 'komponen_master_id_dikeluarkan', 'alasan_revisi_merk', 'merk_diganti_oleh', 'merk_diganti_pada')) as kolom_baru,
--        to_regprocedure('public.proses_pemenuhan_permintaan(bigint,numeric,text,numeric,text,bigint,text)') is not null as fungsi_7,
--        (select count(*) from public.permintaan_item_merk_dikeluarkan_cadangan) as cadangan;
