-- TANDA PER KOMPONEN WIRING CONTROL / WIRING POWER (29 Des 2026, A3a; revisi A3a.1). DRAF - BELUM dijalankan.
-- Prasyarat: 20261221010000 (tabel), 20261221020000 (RPC), 20261223020000 (CHECK '*') sudah terpasang.
-- Yang diganti: HANYA public._pks_cek(bigint, text, text, boolean) (CREATE OR REPLACE - tanda tangan, kolom OUT, STABLE,
--   SECURITY INVOKER, search_path, dan hak akses SAMA dgn 20261221020000). RPC publik & helper lain tidak diubah (tetap 7 helper).
-- Aturan baru (cabang BUSBAR dan '*' TIDAK berubah, kalimat galatnya sama persis):
--   WIRING CONTROL / WIRING POWER dgn kode komponen (bukan '*'):
--   - kode null / kosong / hanya spasi -> galat jelas "Kode komponen kosong ..." (22023), utk semua pemanggil.
--   - pratinjau & tandai (p_boleh_arsip = false), panel aktif saja (arsip tetap ditolak seperti sebelumnya). Kode diterima bila
--     SAMA dgn aplikasi (komponen aktif calcPanelProgress + isKomponenRelevant, src/lib/panelHelpers.ts):
--       1. jenis panel bukan 'BUSBAR' (TIPE_PANEL_BUSBAR_SAJA);
--       2. kode = komponen BOM live jenis itu: bom_master (tipe_panel, kode_komponen) dgn wp terdaftar di panel_wp_meta
--          (= buildPanelTypesFromBom / getEffCfgGlobal). Jenis tanpa BOM live -> ditolak (aplikasi juga tidak menawarkan);
--       3. relevan: ada baris bom_proses_relevan utk kode|jenis -> wajib baris dgn jenis_pekerjaan = proses; TIDAK ada baris sama
--          sekali -> cadangan KOMPONEN_PROSES_MAP (src/constants/panelTypes.ts; salinan di bawah, dicek sama oleh
--          scripts/uji-tanda-wiring-a3a.mjs): kode terdaftar -> proses harus ada di daftarnya; kode tidak terdaftar -> relevan;
--       4. panels.checklist[kode].qty > 0 (_angka_progres).
--   - batal (p_boleh_arsip = true, satu-satunya pemanggil = batalkan_tanda_komponen): TANPA syarat relevansi/qty, panel aktif
--     maupun arsip. Ada tanda aktif -> dibatalkan; tidak ada -> RPC menjawab {"hasil":"tidak_ada_tanda_aktif"} (bukan galat).
--   Semua galat baru: errcode 22023.
-- Tanpa baris tanda WIRING per kode, tidak ada perilaku aplikasi yang berubah selain: kode WIRING yang relevan kini LOLOS validasi
--   (dulu selalu ditolak). Tidak ada data yang ditulis oleh berkas ini.
-- Rollback  : supabase/rollback/20261229010000_komponen_status_cek_wiring_rollback.sql
-- Verifikasi: supabase/verifikasi/20261229010000_komponen_status_cek_wiring_verifikasi.sql (jalankan blok P1-P5 SEBELUM berkas ini)

begin;
set local lock_timeout = '5s';

-- pra-cek: prasyarat ada & definisi live = 20261221020000 (berkas ini belum pernah dijalankan)
do $$ begin
  if to_regprocedure('public._pks_cek(bigint, text, text, boolean)') is null
     or to_regclass('public.panel_komponen_status') is null or to_regclass('public.bom_proses_relevan') is null
     or to_regclass('public.bom_master') is null or to_regclass('public.panel_wp_meta') is null
     or to_regclass('public.panels_archived') is null or to_regprocedure('public._angka_progres(text)') is null
     or to_regprocedure('public._pks_kode_resmi(text)') is null or to_regprocedure('public._pks_boleh_semua(text)') is null then
    raise exception 'Prasyarat belum ada (_pks_cek / panel_komponen_status / bom_proses_relevan / bom_master / panel_wp_meta / panels_archived / _angka_progres / _pks_kode_resmi / _pks_boleh_semua).';
  end if;
  if pg_get_functiondef('public._pks_cek(bigint, text, text, boolean)'::regprocedure) ilike '%bom_proses_relevan%'
     or pg_get_functiondef('public._pks_cek(bigint, text, text, boolean)'::regprocedure) not ilike '%hanya bisa ditandai seluruhnya%' then
    raise exception 'Definisi live _pks_cek bukan 20261221020000 / berkas ini sudah pernah dijalankan - tinjau dulu (verifikasi blok 0).';
  end if;
end $$;

-- Validasi panel + kode. p_boleh_arsip: batal tanda boleh untuk panel yang sudah diarsip (id sama di panels_archived).
-- (A3a/A3a.1) WIRING CONTROL/POWER per kode: lihat kepala berkas.
create or replace function public._pks_cek(p_panel_id bigint, p_kode text, p_proses text, p_boleh_arsip boolean default false,
  out panel_nama text, out proyek text, out wo_number text)
language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare
  v_wiring boolean := p_proses in ('WIRING CONTROL', 'WIRING POWER') and p_kode is distinct from '*';
  v_tipe text; v_checklist jsonb; v_relevan boolean;
  -- salinan KOMPONEN_PROSES_MAP (src/constants/panelTypes.ts) - cadangan isKomponenRelevant. WAJIB sama dgn konstanta TS
  -- (diperiksa scripts/uji-tanda-wiring-a3a.mjs); ubah konstanta TS = ubah salinan ini lewat migrasi baru.
  c_map_semua constant text[] := array['F3B.1', 'F3B.10', 'F3B.11', 'F3B.12', 'F3B.13', 'F3B.14', 'F3B.15', 'F3B.2', 'F3B.20', 'F3B.21',
    'F3B.22', 'F3B.23', 'F3B.24', 'F3B.25', 'F3B.29', 'F3B.3', 'F3B.30', 'F3B.31', 'F3B.32', 'F3B.33', 'F3B.35', 'F3B.36', 'F3B.4', 'F3B.5',
    'F3B.8', 'F3B.9', 'FS.1', 'FS.10', 'FS.11', 'FS.12', 'FS.13', 'FS.17', 'FS.19', 'FS.2', 'FS.20', 'FS.21', 'FS.22', 'FS.23', 'FS.27',
    'FS.28', 'FS.29', 'FS.3', 'FS.30', 'FS.31', 'FS.32', 'FS.33', 'FS.4', 'FS.5', 'FS.8', 'FS.9', 'WM.1', 'WM.10', 'WM.11', 'WM.2', 'WM.3',
    'WM.4', 'WM.5', 'WM.6', 'WM.7', 'WM.8', 'WM.9'];
  c_map_wiring_control constant text[] := array['F3B.10', 'F3B.13', 'F3B.15', 'F3B.2', 'F3B.8', 'F3B.9', 'FS.11', 'FS.13', 'FS.4', 'FS.5',
    'FS.8', 'WM.11', 'WM.2', 'WM.4'];
  c_map_wiring_power constant text[] := array['F3B.13', 'F3B.14', 'F3B.2', 'F3B.8', 'FS.11', 'FS.12', 'FS.4', 'WM.11', 'WM.2', 'WM.4'];
begin
  if p_kode = '*' then
    if not public._pks_boleh_semua(p_proses) then
      raise exception 'Proses % tidak bisa ditandai seluruhnya (tahap ini: BUSBAR, WIRING CONTROL, WIRING POWER).', coalesce(p_proses, '(kosong)') using errcode = '22023';
    end if;
  elsif v_wiring then
    if p_kode is null or btrim(p_kode) = '' then
      raise exception 'Kode komponen kosong untuk %: pilih satu komponen, atau tandai seluruh proses.', p_proses using errcode = '22023';
    end if;
  elsif p_kode is null or not (p_kode = any(public._pks_kode_resmi(p_proses))) then
    raise exception 'Kode % bukan kode % resmi%.', coalesce(p_kode, '(kosong)'), p_proses,
      case when cardinality(public._pks_kode_resmi(p_proses)) = 0 then ' (proses ini hanya bisa ditandai seluruhnya)' else '' end
      using errcode = '22023';
  end if;
  select btrim(p.nama), w.proyek, w.wo, p.tipe, p.checklist::jsonb into panel_nama, proyek, wo_number, v_tipe, v_checklist
    from public.panels p left join public.work_orders w on w.id = p.wo_id
   where p.id = p_panel_id and p.deleted_at is null and (w.id is null or w.deleted_at is null);
  if panel_nama is null and p_boleh_arsip then
    select btrim(pa.nama), pa.proyek_snapshot, pa.wo_number_snapshot into panel_nama, proyek, wo_number
      from public.panels_archived pa where pa.id = p_panel_id;
  end if;
  if panel_nama is null then raise exception 'Panel % tidak ada / sudah dihapus / sudah diarsip.', p_panel_id using errcode = '22023'; end if;

  -- batal (p_boleh_arsip): tanpa syarat relevansi/qty - RPC sendiri menjawab tidak_ada_tanda_aktif bila tidak ada tanda
  if v_wiring and not p_boleh_arsip then
    if v_tipe = 'BUSBAR' then
      raise exception 'Panel % berjenis BUSBAR: tidak punya komponen %.', panel_nama, p_proses using errcode = '22023';
    end if;
    if not exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                    where b.tipe_panel = v_tipe and b.kode_komponen = p_kode) then
      raise exception 'Komponen % bukan komponen BOM jenis % (bom_master/panel_wp_meta) - tidak bisa ditandai.',
        p_kode, coalesce(v_tipe, '(kosong)') using errcode = '22023';
    end if;
    if exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = v_tipe and r.kode_komponen = p_kode) then
      v_relevan := exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = v_tipe and r.kode_komponen = p_kode
                             and r.jenis_pekerjaan = p_proses);
    elsif p_kode = any(c_map_semua) then
      v_relevan := p_kode = any(case when p_proses = 'WIRING CONTROL' then c_map_wiring_control else c_map_wiring_power end);
    else
      v_relevan := true;
    end if;
    if not v_relevan then
      raise exception 'Komponen % tidak relevan untuk % pada panel % (jenis %).', p_kode, p_proses, panel_nama, v_tipe using errcode = '22023';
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
declare
  v_n int; v_salah text; v_f oid := to_regprocedure('public._pks_cek(bigint, text, text, boolean)'); v_def text;
  v_panel bigint; v_kode text;
begin
  if v_f is null then raise exception 'Pasca-cek: _pks_cek(bigint, text, text, boolean) tidak ada.'; end if;
  if (select prosecdef from pg_proc where oid = v_f) then raise exception 'Pasca-cek: _pks_cek menjadi SECURITY DEFINER.'; end if;
  if (select provolatile from pg_proc where oid = v_f) <> 's' then raise exception 'Pasca-cek: _pks_cek bukan STABLE.'; end if;
  if not coalesce((select proconfig from pg_proc where oid = v_f) @> array['search_path=pg_catalog, public'], false) then
    raise exception 'Pasca-cek: search_path _pks_cek berubah.';
  end if;
  -- definisi baru memuat cabang WIRING lengkap: BOM live, relevansi + cadangan, qty, kode kosong, cabang lama
  v_def := pg_get_functiondef(v_f);
  if v_def not ilike '%bom_master%' or v_def not ilike '%panel_wp_meta%' or v_def not ilike '%bom_proses_relevan%'
     or v_def not ilike '%c_map_wiring_control%' or v_def not ilike '%c_map_wiring_power%' or v_def not ilike '%_angka_progres%'
     or v_def not ilike '%Kode komponen kosong%' or v_def not ilike '%hanya bisa ditandai seluruhnya%' then
    raise exception 'Pasca-cek: definisi baru _pks_cek tidak lengkap (cabang WIRING relevansi/qty/kode kosong atau cabang lama hilang).';
  end if;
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

  -- ── uji fungsional TANPA tulis (_pks_cek STABLE, hanya membaca) ──
  -- kode kosong / spasi WIRING -> pesan baru
  begin perform public._pks_cek(-1, '  ', 'WIRING CONTROL', false); raise exception 'Pasca-cek: kode WIRING kosong tidak ditolak.';
  exception when sqlstate '22023' then
    if sqlerrm not like 'Kode komponen kosong%' then raise exception 'Pasca-cek: pesan kode kosong salah: %', sqlerrm; end if;
  end;
  -- panel tidak ada -> 22023 (WIRING & BUSBAR); proses tak didukung -> 22023
  begin perform public._pks_cek(-1, 'X-TIDAK-ADA', 'WIRING CONTROL', false); raise exception 'Pasca-cek: _pks_cek WIRING tidak menolak panel tak ada.';
  exception when sqlstate '22023' then null; end;
  begin perform public._pks_cek(-1, 'GROUND', 'BUSBAR', false); raise exception 'Pasca-cek: _pks_cek BUSBAR tidak menolak panel tak ada.';
  exception when sqlstate '22023' then null; end;
  begin perform public._pks_cek(-1, 'X', 'POTONG', false); raise exception 'Pasca-cek: _pks_cek tidak menolak proses tak didukung.';
  exception when sqlstate '22023' then null; end;

  -- kasus nyata (dilewati bila data tidak punya contoh): panel aktif + komponen BOM live ber-qty > 0 + baris bom_proses_relevan WIRING CONTROL
  select p.id, k.kode into v_panel, v_kode
    from public.panels p left join public.work_orders w on w.id = p.wo_id
    cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
   where p.deleted_at is null and (w.id is null or w.deleted_at is null) and p.tipe <> 'BUSBAR'
     and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi ->> 'qty') > 0
     and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                  where b.tipe_panel = p.tipe and b.kode_komponen = k.kode)
     and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL')
   order by p.id desc, k.kode limit 1;
  if v_panel is not null then
    perform public._pks_cek(v_panel, v_kode, 'WIRING CONTROL', false);                -- relevan -> diterima (galat = batal)
    begin perform public._pks_cek(v_panel, '__A3A_TIDAK_ADA__', 'WIRING CONTROL', false); raise exception 'Pasca-cek: kode di luar BOM diterima.';
    exception when sqlstate '22023' then
      if sqlerrm not like '%bukan komponen BOM%' then raise exception 'Pasca-cek: pesan kode di luar BOM salah: %', sqlerrm; end if;
    end;
    perform public._pks_cek(v_panel, '__A3A_TIDAK_ADA__', 'WIRING CONTROL', true);     -- batal: tanpa syarat relevansi (RPC -> tidak_ada_tanda_aktif)
  end if;
  -- tidak relevan: komponen BOM live ber-qty > 0 yang punya baris bom_proses_relevan tetapi TIDAK utk WIRING CONTROL
  v_panel := null;
  select p.id, k.kode into v_panel, v_kode
    from public.panels p left join public.work_orders w on w.id = p.wo_id
    cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
   where p.deleted_at is null and (w.id is null or w.deleted_at is null) and p.tipe <> 'BUSBAR'
     and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi ->> 'qty') > 0
     and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                  where b.tipe_panel = p.tipe and b.kode_komponen = k.kode)
     and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode)
     and not exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL')
   order by p.id desc, k.kode limit 1;
  if v_panel is not null then
    begin perform public._pks_cek(v_panel, v_kode, 'WIRING CONTROL', false); raise exception 'Pasca-cek: kode tidak relevan diterima.';
    exception when sqlstate '22023' then
      if sqlerrm not like '%tidak relevan untuk WIRING CONTROL%' then raise exception 'Pasca-cek: pesan tidak relevan salah: %', sqlerrm; end if;
    end;
  end if;
  -- qty 0: komponen BOM live + relevan WIRING CONTROL (baris bom) yang di checklist panel ber-qty 0 / tidak ada
  v_panel := null;
  select p.id, b.kode_komponen into v_panel, v_kode
    from public.panels p left join public.work_orders w on w.id = p.wo_id
    join public.bom_master b on b.tipe_panel = p.tipe
    join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
   where p.deleted_at is null and (w.id is null or w.deleted_at is null) and p.tipe <> 'BUSBAR'
     and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = b.kode_komponen and r.jenis_pekerjaan = 'WIRING CONTROL')
     and coalesce(case when jsonb_typeof(p.checklist::jsonb -> b.kode_komponen) = 'object'
                       then public._angka_progres(p.checklist::jsonb -> b.kode_komponen ->> 'qty') end, 0) <= 0
   order by p.id desc, b.kode_komponen limit 1;
  if v_panel is not null then
    begin perform public._pks_cek(v_panel, v_kode, 'WIRING CONTROL', false); raise exception 'Pasca-cek: komponen qty 0 diterima.';
    exception when sqlstate '22023' then
      if sqlerrm not like '%tidak dipakai di panel%' then raise exception 'Pasca-cek: pesan qty 0 salah: %', sqlerrm; end if;
    end;
  end if;
end $$;

commit;
