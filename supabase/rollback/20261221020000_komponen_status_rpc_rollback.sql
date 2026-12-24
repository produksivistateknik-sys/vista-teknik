-- ROLLBACK 20261221020000_komponen_status_rpc.sql (DRAF - belum dijalankan).
-- Menghapus 5 RPC (termasuk pratinjau_tandai_komponen, 24 Des 2026) + 7 helper (termasuk _pks_boleh_semua, 23 Des 2026).
-- Tabel & datanya TIDAK disentuh (rollback tabel = berkas 20261221010000 terpisah).
-- Efek: aplikasi yang sudah memanggil RPC ini akan mendapat galat "function does not exist" - jalankan hanya bila
-- tahap 2 (UI) belum dirilis, atau bersamaan dengan rollback UI-nya.
-- Timer yang sudah ditutup oleh RPC TIDAK dibuka ulang (id-nya tercatat di panel_komponen_status.timer_dihentikan).

begin;
set local lock_timeout = '5s';

drop function if exists public.konfirmasi_daftar_busbar(jsonb, bigint, text);
drop function if exists public.atur_daftar_busbar(jsonb, jsonb, text);
drop function if exists public.batalkan_tanda_komponen(jsonb, bigint, text, text, text);
drop function if exists public.tandai_komponen_tidak_diperlukan(jsonb, bigint, text, text, text, text, bigint[]);
drop function if exists public.tandai_komponen_tidak_diperlukan(jsonb, bigint, text, text, text, text, int); -- draf 24 Des (jumlah), bila pernah terpasang
drop function if exists public.tandai_komponen_tidak_diperlukan(jsonb, bigint, text, text, text, text); -- tanda tangan draf lama (bila pernah terpasang)
drop function if exists public.pratinjau_tandai_komponen(jsonb, bigint, text, text);
drop function if exists public._pks_tutup_timer(bigint, text, text);
drop function if exists public._pks_kunci(bigint, text, text);
drop function if exists public._pks_jejak(bigint, text, text);
drop function if exists public._pks_cek(bigint, text, text, boolean);
drop function if exists public._pks_boleh_semua(text);
drop function if exists public._pks_kode_resmi(text);
drop function if exists public._pks_aktor(jsonb);
-- CHECK panel_komponen_status_semua_proses (20261223020000) punya rollback sendiri; tidak bergantung pada fungsi di atas.

commit;

-- Pemeriksaan akhir (SETELAH commit supaya hasilnya tampil di SQL Editor). Harapan: 0 baris.
select p.oid::regprocedure as fungsi_tersisa from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('konfirmasi_daftar_busbar','atur_daftar_busbar','batalkan_tanda_komponen',
  'tandai_komponen_tidak_diperlukan','pratinjau_tandai_komponen','_pks_tutup_timer','_pks_kunci','_pks_jejak','_pks_cek',
  '_pks_kode_resmi','_pks_boleh_semua','_pks_aktor');
