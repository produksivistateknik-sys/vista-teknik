-- ROLLBACK 20261221010000_komponen_status_tabel.sql (DRAF - belum dijalankan).
-- Jalankan SETELAH rollback RPC (20261221020000_komponen_status_rpc_rollback.sql).
-- PENJAGA: menolak bila kedua tabel sudah berisi - riwayat tanda/konfirmasi akan hilang. Bila memang ingin dibuang,
-- cadangkan dulu (mis. Export CSV di Table Editor kedua tabel), lalu jalankan blok "PAKSA" di bawah secara sadar.

begin;
set local lock_timeout = '5s';

do $$
declare n1 bigint := 0; n2 bigint := 0;
begin
  if to_regprocedure('public.tandai_komponen_tidak_diperlukan(jsonb,bigint,text,text,text,text)') is not null then
    raise exception 'Jalankan rollback RPC (20261221020000_komponen_status_rpc_rollback.sql) dulu.';
  end if;
  if to_regclass('public.panel_komponen_status') is not null then select count(*) into n1 from public.panel_komponen_status; end if;
  if to_regclass('public.panel_daftar_konfirmasi') is not null then select count(*) into n2 from public.panel_daftar_konfirmasi; end if;
  if n1 + n2 > 0 then
    raise exception 'Rollback ditolak: panel_komponen_status % baris, panel_daftar_konfirmasi % baris. Cadangkan dulu, lalu pakai blok PAKSA.', n1, n2;
  end if;
end $$;

drop function if exists public.komponen_dikecualikan_aktif(bigint[], text);
drop view if exists public.v_komponen_dikecualikan_aktif;
drop table if exists public.panel_daftar_konfirmasi;
drop table if exists public.panel_komponen_status;

-- Harapan: null, null.
select to_regclass('public.panel_komponen_status') as tabel_status, to_regclass('public.panel_daftar_konfirmasi') as tabel_konfirmasi;

commit;

-- ── PAKSA (hanya setelah cadangan dibuat; hapus tanda komentar baris di bawah) ──
-- begin;
-- do $$ begin if to_regprocedure('public.tandai_komponen_tidak_diperlukan(jsonb,bigint,text,text,text,text)') is not null then
--   raise exception 'Jalankan rollback RPC dulu.'; end if; end $$;
-- drop function if exists public.komponen_dikecualikan_aktif(bigint[], text);
-- drop view if exists public.v_komponen_dikecualikan_aktif;
-- drop table if exists public.panel_daftar_konfirmasi;
-- drop table if exists public.panel_komponen_status;
-- commit;
