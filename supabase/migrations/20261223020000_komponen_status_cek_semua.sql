-- KOMPONEN STATUS: CHECK kode '*' (seluruh proses) hanya untuk proses tertentu (23 Des 2026, A1.1, DRAF - belum dijalankan).
-- Latar: RPC 20261221020000 menerima kode_komponen = '*' = SELURUH PROSES tidak diperlukan di panel ini, hanya untuk
--   BUSBAR, WIRING CONTROL, WIRING POWER (_pks_boleh_semua). CHECK ini lapis kedua di tabel supaya tulisan di luar RPC
--   (mis. SQL Editor) tidak bisa membuat '*' untuk proses lain. Daftar proses WAJIB sama dgn _pks_boleh_semua (RPC)
--   dan PROSES_BOLEH_SEMUA di src/lib/kodeDikecualikan.ts. Memperluas (PASANG KOMPONEN/QC TEST/PACKING, tahap berikutnya):
--   drop constraint + add constraint baru di berkas migrasi baru, bersamaan dgn RPC & helper.
-- Prasyarat: 20261221010000_komponen_status_tabel.sql sudah dijalankan. Tidak bergantung pada RPC (urutan bebas).
-- Aman: tabel masih KOSONG -> validasi CHECK seketika. ALTER mengambil kunci ACCESS EXCLUSIVE sesaat pada tabel ini saja
--   (tidak dipakai aplikasi selain SELECT view baru yang juga belum dirilis); lock_timeout 5 dtk -> gagal cepat, bukan antre.
-- Rollback : supabase/rollback/20261223020000_komponen_status_cek_semua_rollback.sql
-- Verifikasi: supabase/verifikasi/20261223020000_komponen_status_cek_semua_verifikasi.sql

begin;
set local lock_timeout = '5s';

-- (0) Prasyarat & pra-cek: tabel ada, constraint belum ada, tidak ada baris yang akan melanggar (harapan: tabel kosong).
do $$
declare v_langgar bigint;
begin
  if to_regclass('public.panel_komponen_status') is null then
    raise exception 'Prasyarat belum ada: jalankan 20261221010000_komponen_status_tabel.sql dulu.';
  end if;
  if exists (select 1 from pg_constraint where conrelid = 'public.panel_komponen_status'::regclass
               and conname = 'panel_komponen_status_semua_proses') then
    raise exception 'Constraint panel_komponen_status_semua_proses sudah ada - berkas ini sudah pernah dijalankan.';
  end if;
  select count(*) into v_langgar from public.panel_komponen_status
   where kode_komponen = '*' and proses not in ('BUSBAR', 'WIRING CONTROL', 'WIRING POWER');
  if v_langgar > 0 then
    raise exception 'Ada % baris kode ''*'' untuk proses di luar daftar - tinjau dulu, jangan dipaksa.', v_langgar;
  end if;
end $$;

alter table public.panel_komponen_status
  add constraint panel_komponen_status_semua_proses
  check (kode_komponen <> '*' or proses in ('BUSBAR', 'WIRING CONTROL', 'WIRING POWER'));

comment on table public.panel_komponen_status is
  'Komponen yang TIDAK dipakai / TIDAK diperlukan per panel x proses (21 Des 2026). Tanpa baris = dipakai. Hanya
  mengurangi penyebut progres saat dibaca; riwayat progres/timer/jadwal tidak pernah dihapus. Tulis hanya lewat RPC
  tandai_komponen_tidak_diperlukan / batalkan_tanda_komponen / atur_daftar_busbar. kode_komponen = ''*'' (23 Des 2026) =
  SELURUH PROSES tidak diperlukan; hanya BUSBAR, WIRING CONTROL, WIRING POWER (CHECK panel_komponen_status_semua_proses).
  ''*'' menang atas tanda per kode yang juga aktif.';

-- (1) Pasca-cek dalam transaksi yang sama: constraint ada & tervalidasi.
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.panel_komponen_status'::regclass
                   and conname = 'panel_komponen_status_semua_proses' and convalidated) then
    raise exception 'Constraint tidak terpasang - transaksi dibatalkan.';
  end if;
end $$;

commit;
