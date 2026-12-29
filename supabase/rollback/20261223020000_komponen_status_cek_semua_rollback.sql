-- ROLLBACK 20261223020000_komponen_status_cek_semua.sql (DRAF - belum dijalankan).
-- Hanya membuang CHECK '*' dan mengembalikan komentar tabel ke teks 21 Des. Data TIDAK disentuh.
-- Catatan: bila RPC 20261221020000 masih terpasang, RPC tetap membatasi '*' lewat _pks_boleh_semua (lapis pertama).

begin;
set local lock_timeout = '5s';

alter table public.panel_komponen_status drop constraint if exists panel_komponen_status_semua_proses;

comment on table public.panel_komponen_status is
  'Komponen yang TIDAK dipakai / TIDAK diperlukan per panel x proses (21 Des 2026). Tanpa baris = dipakai. Hanya
  mengurangi penyebut progres saat dibaca (tahap 2); riwayat progres/timer/jadwal tidak pernah dihapus. Tulis hanya
  lewat RPC tandai_komponen_tidak_diperlukan / batalkan_tanda_komponen / atur_daftar_busbar. Tahap 1: proses BUSBAR.';

commit;

-- Pemeriksaan akhir (SETELAH commit supaya hasilnya tampil di Supabase SQL Editor). Harapan: 0 baris.
select conname from pg_constraint
where conrelid = 'public.panel_komponen_status'::regclass and conname = 'panel_komponen_status_semua_proses';
