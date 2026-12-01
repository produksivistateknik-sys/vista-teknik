-- ============================================================================================
-- MERK DI PERMINTAAN BARANG - bagian 1 (SQL) (1 Des 2026, v2 sesudah tinjauan data-migrasi-reviewer + security-reviewer).
-- Dijalankan USER di Supabase SQL Editor, luar jam kerja.
--
-- Keputusan user (opsi B): merk DISALIN ke permintaan_item saat item dibuat (riwayat tidak ikut berubah bila merk di
-- master diubah belakangan). Alur/form/RPC TIDAK diubah - pengisian lewat trigger BEFORE INSERT.
--
-- YANG DITAMBAHKAN:
--   1. permintaan_item.merk text               - salinan komponen_master.merk (kosong/spasi -> null; layar tampil "-").
--   2. permintaan_item.merk_belum_dipilih bool - true = barang dipilih lewat daftar LAMA (hanya nama) padahal nama itu
--      punya >1 merk di master -> merk belum tentu pilihan operator (penanda kuning). Form baru (bagian 2) mengirim false.
--      JANGAN PERNAH beri kolom ini DEFAULT atau NOT NULL: default diterapkan sebelum trigger, trigger lalu melihat
--      false (bukan null) dan tidak pernah menghitung keambiguan.
--   3. Trigger isi_merk_permintaan_item (BEFORE INSERT, security invoker): hanya mengisi kolom yang dikirim null.
--      Sumber (urutan): (a) induk_item_id bila ada (baris hutang); (b) baris hutang tanpa induk = cabang "dipenuhi 0"
--      RPC proses_pemenuhan_permintaan - item asal (biasa/hutang) masih ada & pending saat hutang dibuat -> ikut item
--      asal (permintaan & barang sama, pending didahulukan, id terbesar); (c) selain itu: merk dari komponen_master,
--      penanda = nama ambigu di master.
--      GAGAL LOOKUP TIDAK PERNAH MENGGAGALKAN INSERT: galat apa pun -> nilai kiriman pemanggil dikembalikan (merk null
--      bila tak dikirim), raise warning saja (hanya ke log server), item tetap tersimpan. Jalur galat ini dijamin lewat
--      baca kode (tidak praktis diuji); pembatalan statement_timeout tetap membatalkan insert (sifat Postgres).
--   4. Isi ulang data lama (satu UPDATE): merk dari master (NILAI MASTER HARI INI - merk saat permintaan dibuat tidak
--      tercatat di mana pun), merk_belum_dipilih = nama ambigu di master (386 item per 1 Des 16.26 WIB).
--
-- TIDAK DISENTUH: updated_at/updated_by (milik Gudang), status, qty, RPC, tabel lain. Tidak ada tabel arsip yang menyalin
--   kolom permintaan_item (dicek 1 Des: arsip_panel_aman hanya memindah permintaan.panel_id; reset-permintaan-bulanan
--   [MATI] mencadangkan select '*' ke R2 sehingga kolom baru ikut otomatis). RPC yang memakai permintaan_item%rowtype
--   (proses_pemenuhan_permintaan, koreksi_qty_sebelum_disiapkan, setujui_permintaan_dengan_koreksi) mengikuti kolom baru
--   (PG >= 11); dibuktikan dengan menjalankan ulang 3 file supabase/verifikasi/202611260[234]0000_*_verifikasi.sql.
--
-- SYARAT JALAN:
--   * Jam: setelah 23.30 WIB atau sebelum 06.00 WIB.
--   * Halaman Permintaan Barang (admin) dan tab Gudang sebaiknya tertutup: isi ulang ±3.400 baris memicu event realtime
--     UPDATE ke layar yang terbuka (masing-masing memuat ulang daftar).
--   * Selama kunci tabel (paling lama 5 dtk menunggu + ±1-2 dtk kerja) layar yang membaca permintaan_item ikut menunggu.
--   * Run SEKALI seluruh file. Satu blok DO = satu transaksi: cek apa pun gagal -> raise exception -> SEMUA batal
--     (kolom, trigger, isi ulang). Tabel dikunci di awal (insert operator menunggu beberapa detik). Uji insert memakai
--     sub-transaksi yang dibatalkan (tidak ada baris uji tersimpan; beberapa nomor id terlewati).
-- HASIL YANG DIHARAPKAN (angka 1 Des 16.26 WIB, bisa bertambah sedikit): query terakhir 1 baris:
--   item_total ±3.420, item_merk_terisi ±3.109, item_merk_kosong ±311, item_belum_dipilih ±386, trigger_ada = true.
-- ROLLBACK: di bagian bawah (dikomentari), dengan cadangan kolom sebelum dibuang.
-- ============================================================================================
do $$
declare
  v_lain text; v_n int; v_total int; v_harap_merk int; v_harap_ambigu int; v_terisi int; v_ambigu int;
  v_id_ambigu bigint; v_id_biasa bigint; v_merk_master text;
  u_merk text; u_flag boolean; u2_merk text; u2_flag boolean; u3_merk text; u3_flag boolean;
  u4_merk text; u4_flag boolean; u5_merk text; u5_flag boolean; u6_merk text; u6_flag boolean;
  u7_merk text; u7_flag boolean; v_src bigint;
begin
  perform set_config('lock_timeout', '5s', true);
  -- kunci dulu: hitungan harapan, ALTER, dan isi ulang melihat data yang sama (tidak ada insert/edit master menyelip)
  lock table public.permintaan_item in access exclusive mode;
  lock table public.komponen_master in share mode;

  -- PRA-CEK
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'permintaan_item'
             and column_name in ('merk', 'merk_belum_dipilih')) then
    raise exception 'Kolom merk/merk_belum_dipilih sudah ada (sudah pernah dijalankan?) - batal';
  end if;
  -- trigger lain yang ikut terpicu UPDATE isi ulang (mis. webhook) -> hentikan dulu, laporkan namanya
  select string_agg(tgname, ', ') into v_lain from pg_trigger
   where tgrelid = 'public.permintaan_item'::regclass and not tgisinternal and (tgtype & 16) <> 0;
  if v_lain is not null then
    raise exception 'Ada trigger UPDATE lain di permintaan_item (%) - isi ulang akan memicunya. Batal, kirim pesan ini ke Claude', v_lain;
  end if;
  select string_agg(tgname, ', ') into v_lain from pg_trigger
   where tgrelid = 'public.permintaan_item'::regclass and not tgisinternal;
  if v_lain is not null then raise notice 'Info: trigger lain (INSERT/DELETE) di permintaan_item: %', v_lain; end if;

  select count(*) into v_total from public.permintaan_item;
  select count(*) into v_harap_merk from public.permintaan_item i join public.komponen_master m on m.id = i.komponen_master_id
   where nullif(btrim(m.merk), '') is not null;
  select count(*) into v_harap_ambigu from public.permintaan_item i
   where exists (select 1 from public.komponen_master m join public.komponen_master o
                   on o.kategori = m.kategori and upper(btrim(o.nama)) = upper(btrim(m.nama)) and o.id <> m.id
                  and upper(btrim(coalesce(o.merk, ''))) <> upper(btrim(coalesce(m.merk, '')))
                 where m.id = i.komponen_master_id);

  -- 1-2. KOLOM (nullable, TANPA default - lihat catatan di atas)
  alter table public.permintaan_item add column merk text;
  alter table public.permintaan_item add column merk_belum_dipilih boolean;
  comment on column public.permintaan_item.merk is
    'Salinan komponen_master.merk saat item dibuat (trigger isi_merk_permintaan_item). Data sebelum 1 Des 2026 = nilai master per 1 Des. null = tidak bermerk.';
  comment on column public.permintaan_item.merk_belum_dipilih is
    'true = dipilih lewat daftar lama (hanya nama) padahal nama itu punya >1 merk di master; merk belum tentu pilihan operator. JANGAN beri default/not null (merusak trigger).';

  -- 4. ISI ULANG DATA LAMA - satu UPDATE (sebelum trigger dibuat; trigger hanya BEFORE INSERT)
  update public.permintaan_item i set
    merk = (select nullif(btrim(m.merk), '') from public.komponen_master m where m.id = i.komponen_master_id),
    merk_belum_dipilih = exists (select 1 from public.komponen_master m join public.komponen_master o
                                   on o.kategori = m.kategori and upper(btrim(o.nama)) = upper(btrim(m.nama)) and o.id <> m.id
                                  and upper(btrim(coalesce(o.merk, ''))) <> upper(btrim(coalesce(m.merk, '')))
                                 where m.id = i.komponen_master_id);
  get diagnostics v_n = row_count;
  if v_n <> v_total then raise exception 'Isi ulang mengenai % baris (harap %) - batal', v_n, v_total; end if;

  select count(*) filter (where merk is not null), count(*) filter (where merk_belum_dipilih) into v_terisi, v_ambigu
    from public.permintaan_item;
  if v_terisi <> v_harap_merk then raise exception 'Merk terisi % (harap %) - batal', v_terisi, v_harap_merk; end if;
  if v_ambigu <> v_harap_ambigu then raise exception 'Belum dipilih % (harap %) - batal', v_ambigu, v_harap_ambigu; end if;
  select count(*) into v_n from public.permintaan_item where merk_belum_dipilih is null;
  if v_n <> 0 then raise exception '% item merk_belum_dipilih masih null - batal', v_n; end if;
  select count(*) into v_n from public.permintaan_item where merk is not null and btrim(merk) = '';
  if v_n <> 0 then raise exception '% item merk berisi spasi kosong - batal', v_n; end if;

  -- 3. FUNGSI + TRIGGER (security invoker: anon sudah bisa membaca kedua tabel; tidak memberi hak baru)
  execute $fn$
create or replace function public.isi_merk_permintaan_item() returns trigger
language plpgsql security invoker set search_path = public, pg_temp as $f$
declare
  v_merk_awal text := new.merk; v_flag_awal boolean := new.merk_belum_dipilih;
  v_sumber_merk text; v_sumber_flag boolean; v_ada_sumber boolean := false;
begin
  begin
    if new.merk is not null then new.merk := nullif(btrim(new.merk), ''); end if;
    -- (a) induk (baris hutang)
    if new.induk_item_id is not null then
      select i.merk, i.merk_belum_dipilih, true into v_sumber_merk, v_sumber_flag, v_ada_sumber
        from public.permintaan_item i where i.id = new.induk_item_id;
    -- (b) hutang tanpa induk: item yang sedang diproses RPC (cabang "dipenuhi 0" - item asal, biasa ATAU hutang,
    --     masih ada & berstatus pending; dihapus SESUDAH hutang baru dibuat). Rantai 0 lalu 0 tetap ikut item asal.
    elsif coalesce(new.is_hutang, false) and new.komponen_master_id is not null then
      select i.merk, i.merk_belum_dipilih, true into v_sumber_merk, v_sumber_flag, v_ada_sumber
        from public.permintaan_item i
       where i.permintaan_id = new.permintaan_id and i.komponen_master_id = new.komponen_master_id
       order by (i.status = 'pending') desc, i.id desc limit 1;
    end if;
    v_ada_sumber := coalesce(v_ada_sumber, false);
    if new.merk is null then   -- tidak dikirim, atau dikirim kosong/spasi
      if v_ada_sumber then new.merk := v_sumber_merk;
      elsif new.komponen_master_id is not null then
        select nullif(btrim(m.merk), '') into new.merk from public.komponen_master m where m.id = new.komponen_master_id;
      end if;
    end if;
    -- (c) penanda
    if new.merk_belum_dipilih is null then
      if v_ada_sumber then new.merk_belum_dipilih := coalesce(v_sumber_flag, false);
      elsif new.komponen_master_id is null then new.merk_belum_dipilih := false;
      else
        select exists (select 1 from public.komponen_master m join public.komponen_master o
                         on o.kategori = m.kategori and upper(btrim(o.nama)) = upper(btrim(m.nama)) and o.id <> m.id
                        and upper(btrim(coalesce(o.merk, ''))) <> upper(btrim(coalesce(m.merk, '')))
                       where m.id = new.komponen_master_id) into new.merk_belum_dipilih;
      end if;
    end if;
  exception when others then
    new.merk := nullif(btrim(v_merk_awal), ''); new.merk_belum_dipilih := coalesce(v_flag_awal, false);
    raise warning 'isi_merk_permintaan_item gagal (item tetap disimpan): % %', sqlstate, sqlerrm;
  end;
  return new;
end $f$
$fn$;
  revoke all on function public.isi_merk_permintaan_item() from public, anon, authenticated;
  create trigger trg_isi_merk_permintaan_item before insert on public.permintaan_item
    for each row execute function public.isi_merk_permintaan_item();

  -- UJI INSERT (sub-transaksi, dibatalkan):
  --   (a) daftar lama, nama ambigu -> merk master, true   (b) master id null -> null, false
  --   (c) form baru kirim false -> merk master, false     (e) merk kiriman spasi -> merk master, false
  --   lalu baris SUMBER pembeda (pending, 'UJI-ASAL', false) supaya (d)/(f)/(g) benar-benar menguji jalur sumber:
  --   (f) hutang tanpa induk -> ikut item asal   (d) hutang dgn induk -> ikut induk   (g) rantai 0 lalu 0 -> ikut hutang (f)
  select i.id, nullif(btrim(m.merk), '') into v_id_ambigu, v_merk_master
    from public.permintaan_item i join public.komponen_master m on m.id = i.komponen_master_id
   where i.merk_belum_dipilih and not coalesce(i.is_hutang, false) and nullif(btrim(m.merk), '') is not null
   order by i.id desc limit 1;
  select i.id into v_id_biasa from public.permintaan_item i where not i.merk_belum_dipilih order by i.id desc limit 1;
  if v_id_ambigu is null or v_id_biasa is null then raise exception 'Tidak ada item contoh untuk uji - batal'; end if;
  select count(*) into v_total from public.permintaan_item;
  begin
    insert into public.permintaan_item (permintaan_id, komponen_master_id, nama_komponen, qty, satuan, satuan_dipilih, status)
      select permintaan_id, komponen_master_id, nama_komponen, 1, satuan, satuan_dipilih, 'menunggu_admin'
        from public.permintaan_item where id = v_id_ambigu
      returning merk, merk_belum_dipilih into u_merk, u_flag;
    insert into public.permintaan_item (permintaan_id, komponen_master_id, nama_komponen, qty, satuan, satuan_dipilih, status)
      select permintaan_id, null, nama_komponen, 1, satuan, satuan_dipilih, 'menunggu_admin'
        from public.permintaan_item where id = v_id_biasa
      returning merk, merk_belum_dipilih into u2_merk, u2_flag;
    insert into public.permintaan_item (permintaan_id, komponen_master_id, nama_komponen, qty, satuan, satuan_dipilih, status, merk_belum_dipilih)
      select permintaan_id, komponen_master_id, nama_komponen, 1, satuan, satuan_dipilih, 'menunggu_admin', false
        from public.permintaan_item where id = v_id_ambigu
      returning merk, merk_belum_dipilih into u3_merk, u3_flag;
    insert into public.permintaan_item (permintaan_id, komponen_master_id, nama_komponen, qty, satuan, satuan_dipilih, status, merk, merk_belum_dipilih)
      select permintaan_id, komponen_master_id, nama_komponen, 1, satuan, satuan_dipilih, 'menunggu_admin', '   ', false
        from public.permintaan_item where id = v_id_ambigu
      returning merk, merk_belum_dipilih into u5_merk, u5_flag;
    -- baris SUMBER pembeda (merk/penanda sengaja beda dari master) - dibuat SESUDAH a/b/c/e (mereka hanya membaca master)
    insert into public.permintaan_item (permintaan_id, komponen_master_id, nama_komponen, qty, satuan, satuan_dipilih, status, merk, merk_belum_dipilih)
      select permintaan_id, komponen_master_id, nama_komponen, 1, satuan, satuan_dipilih, 'pending', 'UJI-ASAL', false
        from public.permintaan_item where id = v_id_ambigu
      returning id into v_src;
    -- (f) hutang tanpa induk -> sumber pending terbaru = baris SUMBER
    insert into public.permintaan_item (permintaan_id, komponen_master_id, nama_komponen, qty, satuan, satuan_dipilih, status, is_hutang)
      select permintaan_id, komponen_master_id, nama_komponen, 1, satuan, satuan_dipilih, 'pending', true
        from public.permintaan_item where id = v_id_ambigu
      returning merk, merk_belum_dipilih into u6_merk, u6_flag;
    -- (d) hutang dgn induk = baris SUMBER
    insert into public.permintaan_item (permintaan_id, komponen_master_id, nama_komponen, qty, satuan, satuan_dipilih, status, is_hutang, induk_item_id)
      select permintaan_id, komponen_master_id, nama_komponen, 1, satuan, satuan_dipilih, 'pending', true, v_src
        from public.permintaan_item where id = v_id_ambigu
      returning merk, merk_belum_dipilih into u4_merk, u4_flag;
    -- (g) rantai 0 lalu 0: hutang tanpa induk lagi -> sumber pending terbaru = hutang uji (d), merk UJI-ASAL
    insert into public.permintaan_item (permintaan_id, komponen_master_id, nama_komponen, qty, satuan, satuan_dipilih, status, is_hutang)
      select permintaan_id, komponen_master_id, nama_komponen, 1, satuan, satuan_dipilih, 'pending', true
        from public.permintaan_item where id = v_id_ambigu
      returning merk, merk_belum_dipilih into u7_merk, u7_flag;
    raise exception using errcode = 'P0099', message = 'uji selesai - dibatalkan';
  exception when sqlstate 'P0099' then null;
  end;
  if u_merk is distinct from v_merk_master or u_flag is distinct from true then
    raise exception 'Uji (a) gagal: merk % flag % (harap % / true) - batal', u_merk, u_flag, v_merk_master; end if;
  if u2_merk is not null or u2_flag is distinct from false then
    raise exception 'Uji (b) gagal: merk % flag % (harap null / false) - batal', u2_merk, u2_flag; end if;
  if u3_merk is distinct from v_merk_master or u3_flag is distinct from false then
    raise exception 'Uji (c) gagal: merk % flag % (harap % / false) - batal', u3_merk, u3_flag, v_merk_master; end if;
  if u4_merk is distinct from 'UJI-ASAL' or u4_flag is distinct from false then
    raise exception 'Uji (d) gagal: merk % flag % (harap UJI-ASAL / false) - batal', u4_merk, u4_flag; end if;
  if u5_merk is distinct from v_merk_master or u5_flag is distinct from false then
    raise exception 'Uji (e) gagal: merk % flag % (harap % / false) - batal', u5_merk, u5_flag, v_merk_master; end if;
  if u6_merk is distinct from 'UJI-ASAL' or u6_flag is distinct from false then
    raise exception 'Uji (f) gagal: merk % flag % (harap UJI-ASAL / false) - batal', u6_merk, u6_flag; end if;
  if u7_merk is distinct from 'UJI-ASAL' or u7_flag is distinct from false then
    raise exception 'Uji (g) gagal: merk % flag % (harap UJI-ASAL / false) - batal', u7_merk, u7_flag; end if;
  select count(*) into v_n from public.permintaan_item;
  if v_n <> v_total then raise exception 'Baris uji tertinggal (% -> %) - batal', v_total, v_n; end if;
end $$;

notify pgrst, 'reload schema';

-- HASIL (harap 1 baris; lihat HASIL YANG DIHARAPKAN di atas)
select count(*) as item_total,
       count(*) filter (where merk is not null) as item_merk_terisi,
       count(*) filter (where merk is null) as item_merk_kosong,
       count(*) filter (where merk_belum_dipilih) as item_belum_dipilih,
       exists (select 1 from pg_trigger where tgname = 'trg_isi_merk_permintaan_item'
               and tgrelid = 'public.permintaan_item'::regclass) as trigger_ada
from public.permintaan_item;

-- ROLLBACK (jalankan terpisah HANYA bila perlu). PERHATIAN: sejak bagian 2 (form operator vista-pekerja & Ajukan admin)
-- mengirim merk_belum_dipilih:false, rollback WAJIB DIDAHULUI revert kode bagian 2 di KEDUA repo - kalau tidak, insert item
-- permintaan ditolak (kolom tak dikenal) dan tertinggal header permintaan tanpa item. Merk pilihan operator dicadangkan dulu:
-- begin;
--   create table public.cadangan_merk_permintaan_item_rollback as
--     select id, merk, merk_belum_dipilih, now() as dicadangkan_pada from public.permintaan_item;
--   alter table public.cadangan_merk_permintaan_item_rollback add primary key (id);
--   alter table public.cadangan_merk_permintaan_item_rollback enable row level security;
--   revoke all on public.cadangan_merk_permintaan_item_rollback from anon, authenticated;
--   drop trigger if exists trg_isi_merk_permintaan_item on public.permintaan_item;
--   drop function if exists public.isi_merk_permintaan_item();
--   alter table public.permintaan_item drop column if exists merk_belum_dipilih;
--   alter table public.permintaan_item drop column if exists merk;
-- commit;
-- notify pgrst, 'reload schema';
