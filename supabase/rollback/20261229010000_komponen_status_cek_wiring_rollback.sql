-- ROLLBACK 20261229010000_komponen_status_cek_wiring.sql (DRAF - belum dijalankan).
-- Mengembalikan public._pks_cek PERSIS seperti 20261221020000_komponen_status_rpc.sql (disalin baris demi baris).
-- Efek: kode komponen WIRING CONTROL/POWER kembali DITOLAK pratinjau/tandai/batal (hanya '*' yang diterima).
-- PENJAGA (A3a.1): rollback BERHENTI OTOMATIS (RAISE EXCEPTION, tidak ada yang berubah) bila masih ada tanda per kode WIRING
--   yang aktif - tanda itu tetap dibaca aplikasi (mengurangi penyebut) tetapi tidak bisa lagi dibatalkan lewat RPC setelah rollback.
--   Batalkan dulu lewat aplikasi (daftar: verifikasi blok 6), lalu jalankan ulang berkas ini.
-- Tabel & data TIDAK disentuh.

begin;
set local lock_timeout = '5s';

-- penjaga: masih ada tanda per kode WIRING aktif -> batal utuh
do $$
declare v_n int;
begin
  select count(*) into v_n from public.panel_komponen_status
   where proses in ('WIRING CONTROL', 'WIRING POWER') and kode_komponen <> '*' and dibatalkan_waktu is null;
  if v_n > 0 then
    raise exception 'Rollback DIHENTIKAN: masih ada % tanda per kode WIRING aktif. Batalkan dulu lewat aplikasi (daftar: verifikasi blok 6), lalu jalankan ulang rollback ini.', v_n;
  end if;
end $$;

-- Validasi panel + kode. p_boleh_arsip: batal tanda boleh untuk panel yang sudah diarsip (id sama di panels_archived).
create or replace function public._pks_cek(p_panel_id bigint, p_kode text, p_proses text, p_boleh_arsip boolean default false,
  out panel_nama text, out proyek text, out wo_number text)
language plpgsql stable security invoker set search_path = pg_catalog, public as $$
begin
  if p_kode = '*' then
    if not public._pks_boleh_semua(p_proses) then
      raise exception 'Proses % tidak bisa ditandai seluruhnya (tahap ini: BUSBAR, WIRING CONTROL, WIRING POWER).', coalesce(p_proses, '(kosong)') using errcode = '22023';
    end if;
  elsif p_kode is null or not (p_kode = any(public._pks_kode_resmi(p_proses))) then
    raise exception 'Kode % bukan kode % resmi%.', coalesce(p_kode, '(kosong)'), p_proses,
      case when cardinality(public._pks_kode_resmi(p_proses)) = 0 then ' (proses ini hanya bisa ditandai seluruhnya)' else '' end
      using errcode = '22023';
  end if;
  select btrim(p.nama), w.proyek, w.wo into panel_nama, proyek, wo_number
    from public.panels p left join public.work_orders w on w.id = p.wo_id
   where p.id = p_panel_id and p.deleted_at is null and (w.id is null or w.deleted_at is null);
  if panel_nama is null and p_boleh_arsip then
    select btrim(pa.nama), pa.proyek_snapshot, pa.wo_number_snapshot into panel_nama, proyek, wo_number
      from public.panels_archived pa where pa.id = p_panel_id;
  end if;
  if panel_nama is null then raise exception 'Panel % tidak ada / sudah dihapus / sudah diarsip.', p_panel_id using errcode = '22023'; end if;
end $$;

revoke all on function public._pks_cek(bigint, text, text, boolean) from public, anon, authenticated;

-- pasca-cek: batal utuh bila definisi masih versi A3a / hak akses berubah
do $$ begin
  if to_regprocedure('public._pks_cek(bigint, text, text, boolean)') is null then raise exception 'Rollback: _pks_cek tidak ada - batal.'; end if;
  if pg_get_functiondef('public._pks_cek(bigint, text, text, boolean)'::regprocedure) ilike '%bom_proses_relevan%' then
    raise exception 'Rollback gagal: definisi _pks_cek masih versi A3a - batal.';
  end if;
  if (select prosecdef from pg_proc where oid = 'public._pks_cek(bigint, text, text, boolean)'::regprocedure)
     or has_function_privilege('anon', 'public._pks_cek(bigint, text, text, boolean)'::regprocedure, 'EXECUTE')
     or has_function_privilege('authenticated', 'public._pks_cek(bigint, text, text, boolean)'::regprocedure, 'EXECUTE') then
    raise exception 'Rollback: _pks_cek DEFINER / bisa dipanggil klien - batal.';
  end if;
end $$;

commit;

-- Pemeriksaan akhir (SETELAH commit supaya hasilnya tampil di Supabase SQL Editor).
-- Harapan: versi_a3a = false, tahap1 = true, definer = false, anon = false, authenticated = false.
select pg_get_functiondef(p.oid) ilike '%bom_proses_relevan%' as versi_a3a,
       pg_get_functiondef(p.oid) ilike '%hanya bisa ditandai seluruhnya%' as tahap1,
       p.prosecdef as definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated
from pg_proc p where p.oid = 'public._pks_cek(bigint, text, text, boolean)'::regprocedure;
