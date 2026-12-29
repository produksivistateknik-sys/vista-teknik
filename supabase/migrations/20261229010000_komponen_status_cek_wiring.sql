-- TANDA PER KOMPONEN WIRING CONTROL / WIRING POWER (29 Des 2026, A3a). DRAF - BELUM dijalankan.
-- Prasyarat: 20261221010000 (tabel), 20261221020000 (RPC), 20261223020000 (CHECK '*') sudah terpasang.
-- Yang diganti: HANYA public._pks_cek(bigint, text, text, boolean) (CREATE OR REPLACE - tanda tangan, kolom OUT, STABLE,
--   SECURITY INVOKER, search_path, dan hak akses SAMA dgn 20261221020000). RPC publik tidak diubah.
-- Aturan baru (cabang BUSBAR dan '*' TIDAK berubah, kalimat galatnya sama persis):
--   WIRING CONTROL / WIRING POWER dgn kode komponen (bukan '*'):
--   - pratinjau & tandai (p_boleh_arsip = false): kode diterima bila ada baris bom_proses_relevan dgn tipe_panel = tipe panel
--     dan jenis_pekerjaan = proses, DAN panels.checklist[kode].qty > 0. Panel arsip tetap ditolak (seperti sebelumnya).
--   - batal (p_boleh_arsip = true, satu-satunya pemanggil = batalkan_tanda_komponen): ADA tanda aktif panel x kode x proses
--     sudah cukup (tanda lama tetap bisa dibatalkan walau relevansi/qty berubah). Tanpa tanda aktif -> aturan relevansi di atas
--     (tipe & checklist dari panels, atau panels_archived bila panel sudah diarsip); lolos -> RPC menjawab tidak_ada_tanda_aktif.
--   Kode kosong/null utk WIRING -> galat lama ("Kode (kosong) bukan kode ... resmi ...") - konfirmasi_daftar_busbar utk WIRING tetap
--   ditolak seperti sebelumnya.
--   Semua galat baru: errcode 22023.
-- Tanpa baris tanda WIRING per kode, tidak ada perilaku yang berubah selain: kode WIRING yang relevan kini LOLOS validasi
--   (dulu selalu ditolak). Tidak ada data yang ditulis oleh berkas ini.
-- Rollback  : supabase/rollback/20261229010000_komponen_status_cek_wiring_rollback.sql
-- Verifikasi: supabase/verifikasi/20261229010000_komponen_status_cek_wiring_verifikasi.sql

begin;
set local lock_timeout = '5s';

-- pra-cek: prasyarat ada & definisi live = 20261221020000 (berkas ini belum pernah dijalankan)
do $$ begin
  if to_regprocedure('public._pks_cek(bigint, text, text, boolean)') is null
     or to_regclass('public.panel_komponen_status') is null or to_regclass('public.bom_proses_relevan') is null
     or to_regclass('public.panels_archived') is null or to_regprocedure('public._angka_progres(text)') is null
     or to_regprocedure('public._pks_kode_resmi(text)') is null or to_regprocedure('public._pks_boleh_semua(text)') is null then
    raise exception 'Prasyarat belum ada (_pks_cek / panel_komponen_status / bom_proses_relevan / panels_archived / _angka_progres / _pks_kode_resmi / _pks_boleh_semua).';
  end if;
  if pg_get_functiondef('public._pks_cek(bigint, text, text, boolean)'::regprocedure) ilike '%bom_proses_relevan%'
     or pg_get_functiondef('public._pks_cek(bigint, text, text, boolean)'::regprocedure) not ilike '%hanya bisa ditandai seluruhnya%' then
    raise exception 'Definisi live _pks_cek bukan 20261221020000 / berkas ini sudah pernah dijalankan - tinjau dulu (verifikasi blok 0).';
  end if;
end $$;

-- Validasi panel + kode. p_boleh_arsip: batal tanda boleh untuk panel yang sudah diarsip (id sama di panels_archived).
-- (A3a) WIRING CONTROL/POWER per kode: lihat kepala berkas.
create or replace function public._pks_cek(p_panel_id bigint, p_kode text, p_proses text, p_boleh_arsip boolean default false,
  out panel_nama text, out proyek text, out wo_number text)
language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare
  v_wiring boolean := p_proses in ('WIRING CONTROL', 'WIRING POWER') and p_kode is not null and p_kode <> '*' and btrim(p_kode) <> '';
  v_tipe text; v_checklist jsonb;
begin
  if p_kode = '*' then
    if not public._pks_boleh_semua(p_proses) then
      raise exception 'Proses % tidak bisa ditandai seluruhnya (tahap ini: BUSBAR, WIRING CONTROL, WIRING POWER).', coalesce(p_proses, '(kosong)') using errcode = '22023';
    end if;
  elsif v_wiring then
    null; -- (A3a) diperiksa SETELAH panel ditemukan (butuh tipe & checklist panel)
  elsif p_kode is null or not (p_kode = any(public._pks_kode_resmi(p_proses))) then
    raise exception 'Kode % bukan kode % resmi%.', coalesce(p_kode, '(kosong)'), p_proses,
      case when cardinality(public._pks_kode_resmi(p_proses)) = 0 then ' (proses ini hanya bisa ditandai seluruhnya)' else '' end
      using errcode = '22023';
  end if;
  select btrim(p.nama), w.proyek, w.wo, p.tipe, p.checklist::jsonb into panel_nama, proyek, wo_number, v_tipe, v_checklist
    from public.panels p left join public.work_orders w on w.id = p.wo_id
   where p.id = p_panel_id and p.deleted_at is null and (w.id is null or w.deleted_at is null);
  if panel_nama is null and p_boleh_arsip then
    select btrim(pa.nama), pa.proyek_snapshot, pa.wo_number_snapshot, pa.tipe, pa.checklist::jsonb into panel_nama, proyek, wo_number, v_tipe, v_checklist
      from public.panels_archived pa where pa.id = p_panel_id;
  end if;
  if panel_nama is null then raise exception 'Panel % tidak ada / sudah dihapus / sudah diarsip.', p_panel_id using errcode = '22023'; end if;

  if v_wiring then
    -- batal: tanda aktif panel x kode x proses sudah cukup
    if p_boleh_arsip and exists (select 1 from public.panel_komponen_status s where s.panel_id = p_panel_id and s.kode_komponen = p_kode
                                   and s.proses = p_proses and s.dibatalkan_waktu is null) then
      return;
    end if;
    if not exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = v_tipe and r.kode_komponen = p_kode
                     and r.jenis_pekerjaan = p_proses) then
      raise exception 'Komponen % tidak relevan untuk % pada panel % (jenis %): tidak ada di bom_proses_relevan.',
        p_kode, p_proses, panel_nama, coalesce(v_tipe, '(kosong)') using errcode = '22023';
    end if;
    if coalesce(case when jsonb_typeof(v_checklist -> p_kode) = 'object' then public._angka_progres(v_checklist -> p_kode ->> 'qty') end, 0) <= 0 then
      raise exception 'Komponen % tidak dipakai di panel % (qty 0 / tidak ada di checklist) - tidak perlu ditandai.',
        p_kode, panel_nama using errcode = '22023';
    end if;
  end if;
end $$;

-- hak akses SAMA dgn 20261221020000 (CREATE OR REPLACE mempertahankan ACL; diulang supaya pasti)
revoke all on function public._pks_cek(bigint, text, text, boolean) from public, anon, authenticated;

-- ── pasca-cek dalam transaksi yang sama: gagal -> seluruh berkas batal ──────────────────────────────
do $$
declare v_n int; v_salah text; v_f oid := to_regprocedure('public._pks_cek(bigint, text, text, boolean)');
begin
  if v_f is null then raise exception 'Pasca-cek: _pks_cek(bigint, text, text, boolean) tidak ada.'; end if;
  if (select prosecdef from pg_proc where oid = v_f) then raise exception 'Pasca-cek: _pks_cek menjadi SECURITY DEFINER.'; end if;
  if (select provolatile from pg_proc where oid = v_f) <> 's' then raise exception 'Pasca-cek: _pks_cek bukan STABLE.'; end if;
  if not coalesce((select proconfig from pg_proc where oid = v_f) @> array['search_path=pg_catalog, public'], false) then
    raise exception 'Pasca-cek: search_path _pks_cek berubah.';
  end if;
  if pg_get_functiondef(v_f) not ilike '%bom_proses_relevan%' then raise exception 'Pasca-cek: definisi baru _pks_cek tidak terpasang.'; end if;
  -- 12 = 5 RPC + 7 helper (sama dgn 20261221020000); overload / nama ganda / hilang -> batal
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('pratinjau_tandai_komponen', 'tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen', 'atur_daftar_busbar',
         'konfirmasi_daftar_busbar', '_pks_aktor', '_pks_kode_resmi', '_pks_boleh_semua', '_pks_cek', '_pks_jejak', '_pks_kunci', '_pks_tutup_timer');
  if v_n <> 12 then raise exception 'Pasca-cek: % fungsi (harus 12) - ada overload/nama ganda/hilang, transaksi dibatalkan.', v_n; end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like '\_pks\_%';
  if v_n <> 7 then raise exception 'Pasca-cek: % helper _pks_* (harus 7).', v_n; end if;
  -- helper: tidak bisa dipanggil klien, tetap INVOKER
  select string_agg(p.proname, ', ') into v_salah from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like '\_pks\_%'
     and (p.prosecdef or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE')
          or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0 and x.privilege_type = 'EXECUTE'));
  if v_salah is not null then raise exception 'Pasca-cek: helper DEFINER / bisa dipanggil klien (anon/authenticated/PUBLIC): %', v_salah; end if;
  -- 5 RPC publik: tetap DEFINER, EXECUTE anon & authenticated, tanpa PUBLIC
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('pratinjau_tandai_komponen', 'tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen', 'atur_daftar_busbar', 'konfirmasi_daftar_busbar')
     and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE') and has_function_privilege('authenticated', p.oid, 'EXECUTE')
     and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0 and x.privilege_type = 'EXECUTE');
  if v_n <> 5 then raise exception 'Pasca-cek: hanya % dari 5 RPC publik yang DEFINER + EXECUTE anon/authenticated tanpa PUBLIC.', v_n; end if;
  -- uji fungsional tanpa tulis: panel tidak ada -> 22023 (cabang WIRING & BUSBAR); proses tak didukung -> 22023
  begin perform public._pks_cek(-1, 'X-TIDAK-ADA', 'WIRING CONTROL', false); raise exception 'Pasca-cek: _pks_cek WIRING tidak menolak panel tak ada.';
  exception when sqlstate '22023' then null; end;
  begin perform public._pks_cek(-1, 'GROUND', 'BUSBAR', false); raise exception 'Pasca-cek: _pks_cek BUSBAR tidak menolak panel tak ada.';
  exception when sqlstate '22023' then null; end;
  begin perform public._pks_cek(-1, 'X', 'POTONG', false); raise exception 'Pasca-cek: _pks_cek tidak menolak proses tak didukung.';
  exception when sqlstate '22023' then null; end;
end $$;

commit;
