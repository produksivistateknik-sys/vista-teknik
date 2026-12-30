-- ROLLBACK 20261230010000_komponen_status_tanda_mekanik.sql (T1, DRAF - belum dijalankan).
-- Mengembalikan 3 hal PERSIS seperti sebelum T1 (disalin baris demi baris, dicek sama oleh scripts/uji-tanda-mekanik-t1.mjs):
--   (1) public._pks_cek = versi A3a (20261229010000_komponen_status_cek_wiring.sql);
--   (2) public.panels_validate_urutan_progres() = versi 20261022010000_kunci_urutan_progres.sql;
--   (3) lapisan kesehatan: fungsi _sql_cek_kesehatan baru (K17/K18 T1) dihapus, _sql_cek_kesehatan_k1_k27b dinamai kembali
--       _sql_cek_kesehatan (pola rollback K25).
-- Efek: kode komponen 7 proses mekanik kembali DITOLAK pratinjau/tandai/batal; trigger & K17/K18 kembali tidak membaca tanda.
-- PENJAGA: rollback BERHENTI OTOMATIS (RAISE EXCEPTION, tidak ada yang berubah) bila masih ada tanda AKTIF pada 7 proses mekanik -
--   setelah rollback tanda itu tetap dibaca aplikasi (mengurangi penyebut) tetapi tidak bisa lagi dibatalkan lewat RPC, dan
--   trigger lama akan menolak simpanan proses sesudahnya. Batalkan dulu lewat aplikasi (daftar: verifikasi blok 9), lalu ulangi.
-- Tabel & data TIDAK disentuh.

begin;
set local lock_timeout = '5s';
-- tahan tulisan tanda baru (RPC tandai) sampai commit, supaya tidak ada tanda mekanik yang lolos di antara penjaga & commit;
-- EXCLUSIVE tetap mengizinkan SELECT (trigger simpan progres operator tetap jalan).
lock table public.panel_komponen_status in exclusive mode;

-- penjaga: berkas T1 memang terpasang & belum ada tanda mekanik aktif -> selain itu batal utuh
do $$
declare v_n int;
begin
  if to_regprocedure('public._sql_cek_kesehatan_k1_k27b(text)') is null
     or pg_get_functiondef('public._pks_cek(bigint, text, text, boolean)'::regprocedure) not ilike '%c_map_rakit%' then
    raise exception 'Rollback DIHENTIKAN: T1 (20261230010000) tidak terpasang / sudah di-rollback - tidak ada yang diubah.';
  end if;
  select count(*) into v_n from public.panel_komponen_status
   where proses in ('POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT') and dibatalkan_waktu is null;
  if v_n > 0 then
    raise exception 'Rollback DIHENTIKAN: masih ada % tanda aktif pada proses mekanik. Batalkan dulu lewat aplikasi (daftar: verifikasi blok 9), lalu jalankan ulang rollback ini.', v_n;
  end if;
end $$;

-- (1) _pks_cek versi A3a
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

revoke all on function public._pks_cek(bigint, text, text, boolean) from public, anon, authenticated;

-- (2) trigger kunci urutan versi 20261022010000
create or replace function public.panels_validate_urutan_progres()
returns trigger language plpgsql as $$
declare
  v_kode text; v_baru jsonb; v_lama jsonb; v_ada_mapping boolean; r record; v_awal text;
  v_bc numeric; v_bp numeric; v_lc numeric; v_lp numeric; v_qty text;
begin
  if NEW.checklist is null then return NEW; end if;
  -- jalur koreksi admin (RPC koreksi_progres_admin) - dicatat di koreksi_progres_log
  if coalesce(current_setting('vista.koreksi_progres', true), '') = 'on' then return NEW; end if;

  for v_kode, v_baru in select key, value from jsonb_each(NEW.checklist) loop
    if jsonb_typeof(v_baru) <> 'object' or jsonb_typeof(v_baru->'progress') is distinct from 'object' then continue; end if;
    v_lama := case when OLD.checklist is not null and jsonb_typeof(OLD.checklist->v_kode) = 'object' then OLD.checklist->v_kode else '{}'::jsonb end;
    if (v_baru->'progress') is not distinct from (v_lama->'progress') then continue; end if; -- komponen tidak berubah

    select exists (select 1 from public.bom_proses_relevan where kode_komponen = v_kode and tipe_panel = NEW.tipe) into v_ada_mapping;

    for r in select * from public.urutan_proses where mode = 'kunci' and cardinality(pendahulu) > 0 loop
      if v_ada_mapping and not exists (select 1 from public.bom_proses_relevan where kode_komponen = v_kode and tipe_panel = NEW.tipe and jenis_pekerjaan = r.proses) then continue; end if;
      select u.p into v_awal from unnest(r.pendahulu) with ordinality u(p, n)
        where not v_ada_mapping or exists (select 1 from public.bom_proses_relevan where kode_komponen = v_kode and tipe_panel = NEW.tipe and jenis_pekerjaan = u.p)
        order by u.n limit 1;
      if v_awal is null then continue; end if;

      v_bc := public._angka_progres(v_baru->'progress'->>r.proses); v_bp := public._angka_progres(v_baru->'progress'->>v_awal);
      if v_bc <= v_bp then continue; end if;                           -- urutan baik
      v_lc := public._angka_progres(v_lama->'progress'->>r.proses); v_lp := public._angka_progres(v_lama->'progress'->>v_awal);
      if v_bc = v_lc and v_bp = v_lp then continue; end if;            -- pasangan ini tidak diubah
      if v_lc > v_lp and (v_bc - v_bp) <= (v_lc - v_lp) then continue; end if; -- data lama terbalik, tidak diperlebar

      v_qty := nullif(v_baru->>'qty', '');
      raise exception '%', format('Urutan proses: %s (%s) tidak boleh melebihi %s (%s) - komponen %s',
          r.proses, coalesce(nullif(v_baru->'qtyProses'->>r.proses, '') || '/' || v_qty, v_bc::text || '%'),
          v_awal, coalesce(nullif(v_baru->'qtyProses'->>v_awal, '') || '/' || v_qty, v_bp::text || '%'), v_kode)
        using errcode = 'P0001', hint = format('URUTAN_PROSES|%s|%s|%s', v_kode, r.proses, v_awal);
    end loop;
  end loop;
  return NEW;
end $$;

-- (3) lapisan kesehatan sebelum T1
drop function public._sql_cek_kesehatan(text);
alter function public._sql_cek_kesehatan_k1_k27b(text) rename to _sql_cek_kesehatan;

-- pasca-cek: batal utuh bila definisi masih versi T1 / hak akses berubah
do $$ begin
  if pg_get_functiondef('public._pks_cek(bigint, text, text, boolean)'::regprocedure) ilike '%c_map_rakit%'
     or pg_get_functiondef('public._pks_cek(bigint, text, text, boolean)'::regprocedure) not ilike '%c_map_wiring_control%' then
    raise exception 'Rollback gagal: definisi _pks_cek bukan versi A3a - batal.';
  end if;
  if (select prosecdef from pg_proc where oid = 'public._pks_cek(bigint, text, text, boolean)'::regprocedure)
     or has_function_privilege('anon', 'public._pks_cek(bigint, text, text, boolean)'::regprocedure, 'EXECUTE')
     or has_function_privilege('authenticated', 'public._pks_cek(bigint, text, text, boolean)'::regprocedure, 'EXECUTE') then
    raise exception 'Rollback: _pks_cek DEFINER / bisa dipanggil klien - batal.';
  end if;
  if pg_get_functiondef('public.panels_validate_urutan_progres()'::regprocedure) ilike '%panel_komponen_status%' then
    raise exception 'Rollback gagal: trigger masih versi T1 - batal.';
  end if;
  if to_regprocedure('public._sql_cek_kesehatan_k1_k27b(text)') is not null
     or public._sql_cek_kesehatan('K17') ilike '%panel_komponen_status%' or public._sql_cek_kesehatan('K18') ilike '%panel_komponen_status%' then
    raise exception 'Rollback gagal: lapisan kesehatan T1 masih ada - batal.';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;

-- Pemeriksaan akhir (SETELAH commit supaya hasilnya tampil di Supabase SQL Editor).
-- Harapan: pks_t1 = false, pks_a3a = true, trigger_t1 = false, k17_t1 = false, k18_t1 = false, lapisan_t1 = false,
--          definer = false, anon = false, authenticated = false.
select pg_get_functiondef(p.oid) ilike '%c_map_rakit%' as pks_t1,
       pg_get_functiondef(p.oid) ilike '%c_map_wiring_control%' as pks_a3a,
       pg_get_functiondef('public.panels_validate_urutan_progres()'::regprocedure) ilike '%panel_komponen_status%' as trigger_t1,
       public._sql_cek_kesehatan('K17') ilike '%panel_komponen_status%' as k17_t1,
       public._sql_cek_kesehatan('K18') ilike '%panel_komponen_status%' as k18_t1,
       to_regprocedure('public._sql_cek_kesehatan_k1_k27b(text)') is not null as lapisan_t1,
       p.prosecdef as definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated
from pg_proc p where p.oid = 'public._pks_cek(bigint, text, text, boolean)'::regprocedure;
