-- TANDA PER KOMPONEN UNTUK 7 PROSES MEKANIK (30 Des 2026, T1). DRAF - BELUM dijalankan.
-- Proses: POTONG, BENDING, STEL, FINISHING, RENDAM, PAINTING, RAKIT (per kode saja). TIDAK termasuk PASANG KOMPONEN dan
--   proses tingkat panel (QC TEST, PACKING, NAMEPLATE, YELLOWMARK). CHECK '*' (20261223020000) TIDAK diubah: '*' tetap
--   hanya BUSBAR / WIRING CONTROL / WIRING POWER.
-- Prasyarat: 20261221010000, 20261221020000, 20261223020000, 20261229010000 (A3a), 20261022010000 (trigger urutan),
--   20261022020000 (K17/K18) dan lapisan kesehatan terakhir 20261126030000 (_sql_cek_kesehatan_k1_k27) sudah terpasang.
-- Yang diganti (3 hal, satu transaksi):
--   (1) public._pks_cek(bigint, text, text, boolean): cabang per kode baru utk 7 proses mekanik, syarat SAMA dgn cabang
--       WIRING 20261229010000 (jenis bukan BUSBAR; kode BOM live bom_master + panel_wp_meta; relevan menurut
--       bom_proses_relevan, kode tanpa baris sama sekali -> cadangan KOMPONEN_PROSES_MAP (salinan di bawah, dicek sama oleh
--       scripts/uji-tanda-wiring-a3a.mjs bagian f2); qty > 0). Proses di luar daftar didukung -> galat jelas 22023.
--       Batal (p_boleh_arsip = true): hanya panel aktif/arsip, tanpa syarat relevansi/qty (RPC menjawab tidak_ada_tanda_aktif).
--       Cabang '*', BUSBAR, dan WIRING: kalimat galat & aturan SAMA PERSIS dgn 20261229010000. Tanda tangan, kolom OUT,
--       STABLE, SECURITY INVOKER, search_path, hak akses: sama.
--   (2) public.panels_validate_urutan_progres() (trigger trg_panels_validate_urutan_progres, 20261022010000): proses mekanik
--       yang BERTANDA AKTIF utk kode itu (per kode atau '*', panel_komponen_status, indeks unik panel_komponen_status_aktif_unik)
--       dilewati - sebagai pendahulu (diambil kandidat relevan berikutnya) maupun sebagai proses yang dicek. Aturan "data
--       lama terbalik tidak diperlebar" & jalur koreksi admin tidak berubah. Atribut fungsi SAMA dgn aslinya (plpgsql,
--       SECURITY INVOKER, tanpa search_path). Tanda pada proses selain 7 itu (BUSBAR/WIRING) TIDAK mempengaruhi trigger.
--   (3) Kesehatan K17 (urutan jadwal) & K18 (urutan progres): lapisan baru (pola K19+): lapisan sekarang di-rename
--       _sql_cek_kesehatan_k1_k27b; lapisan baru menjawab K17/K18 dgn aturan yang sama + proses mekanik bertanda dilewati,
--       kode lain diteruskan tanpa perubahan. Cermin aplikasi: src/lib/urutanProses.ts (KonteksUrutan.bertanda).
-- Tanpa satu pun tanda aktif pada 7 proses itu (dipastikan pra-cek di bawah), perilaku database IDENTIK dgn sekarang:
--   trigger & K17/K18 menghasilkan keputusan yang sama; _pks_cek hanya berubah utk pemanggilan 7 proses mekanik per kode
--   (dulu selalu ditolak "Proses % belum didukung") dan pesan proses tak didukung (dulu kalimat _pks_kode_resmi).
-- RISIKO YANG DITERIMA (tinjauan keamanan T1): tanda mekanik kini MELONGGARKAN kunci urutan progres (trigger) per panel x kode.
--   Tanda hanya bisa dibuat lewat RPC (anon tidak punya INSERT/UPDATE ke panel_komponen_status), tetapi _pks_aktor
--   (20261221020000) hanya mencocokkan username admin tanpa token sesi - sama dgn semua RPC admin lain. Jejak oleh/waktu tetap
--   tercatat & tanda bisa dibatalkan. Keputusan user diperlukan sebelum dijalankan (lihat laporan T1).
-- Tidak ada data yang ditulis oleh berkas ini.
-- Pra-cek data : supabase/verifikasi/20261230010000_tanda_mekanik_t1_pracek.sql (SEBELUM)
-- Verifikasi   : supabase/verifikasi/20261230010000_tanda_mekanik_t1_verifikasi.sql (SESUDAH)
-- Rollback     : supabase/rollback/20261230010000_tanda_mekanik_t1_rollback.sql
-- Jalankan di LUAR jam kerja (trigger panels diganti).

begin;
set local lock_timeout = '5s';
set local statement_timeout = '300s'; -- pasca-cek menjalankan K17/K18 lama & baru (except all dua arah) - ukur dulu: pra-cek P8

-- ── pra-cek: prasyarat ada, definisi live = versi yang diharapkan, belum pernah dijalankan, tanpa tanda mekanik ──
do $$
declare v_def text; v_n int;
begin
  if to_regprocedure('public._pks_cek(bigint, text, text, boolean)') is null
     or to_regclass('public.panel_komponen_status') is null or to_regclass('public.bom_proses_relevan') is null
     or to_regclass('public.bom_master') is null or to_regclass('public.panel_wp_meta') is null
     or to_regclass('public.panels_archived') is null or to_regprocedure('public._angka_progres(text)') is null
     or to_regprocedure('public._pks_kode_resmi(text)') is null or to_regprocedure('public._pks_boleh_semua(text)') is null
     or to_regclass('public.urutan_proses') is null or to_regprocedure('public.panels_validate_urutan_progres()') is null
     or to_regprocedure('public._sql_cek_kesehatan(text)') is null or to_regprocedure('public._sql_cek_kesehatan_k1_k27(text)') is null
     or to_regclass('public.kesehatan_cek') is null or to_regclass('public.panel_komponen_status_aktif_unik') is null then
    raise exception 'Prasyarat belum ada (lihat kepala berkas; pra-cek blok P0).';
  end if;
  if to_regprocedure('public._sql_cek_kesehatan_k1_k27b(text)') is not null then
    raise exception 'Berkas ini sudah pernah dijalankan (_sql_cek_kesehatan_k1_k27b ada) - tinjau dulu (pra-cek blok P0).';
  end if;
  v_def := pg_get_functiondef('public._pks_cek(bigint, text, text, boolean)'::regprocedure);
  if v_def not ilike '%c_map_wiring_control%' then
    raise exception 'Definisi live _pks_cek belum versi A3a (20261229010000) - jalankan 20261229010000 dulu.';
  end if;
  if v_def ilike '%c_map_rakit%' then raise exception 'Definisi live _pks_cek sudah versi T1 - berkas ini sudah pernah dijalankan.'; end if;
  v_def := pg_get_functiondef('public.panels_validate_urutan_progres()'::regprocedure);
  if v_def ilike '%panel_komponen_status%' or v_def not ilike '%data lama terbalik%' or v_def not ilike '%vista.koreksi_progres%' then
    raise exception 'Definisi live panels_validate_urutan_progres bukan versi 20261022010000 - tinjau dulu (pra-cek blok P0).';
  end if;
  if not exists (select 1 from pg_trigger t where t.tgname = 'trg_panels_validate_urutan_progres'
                  and t.tgrelid = 'public.panels'::regclass and t.tgenabled <> 'D' and not t.tgisinternal) then
    raise exception 'Trigger trg_panels_validate_urutan_progres tidak terpasang / nonaktif di public.panels.';
  end if;
  if public._sql_cek_kesehatan('K17') not ilike '%from public.urutan_proses where cardinality(pendahulu) > 0%'
     or public._sql_cek_kesehatan('K18') not ilike '%cross join public.urutan_proses u%'
     or public._sql_cek_kesehatan('K17') ilike '%panel_komponen_status%' or public._sql_cek_kesehatan('K18') ilike '%panel_komponen_status%' then
    raise exception 'Query K17/K18 live bukan versi 20261022020000 - tinjau dulu (pra-cek blok P0).';
  end if;
  -- aturan 'kunci' hanya menyangkut 7 proses mekanik (trigger baru hanya membaca tanda 7 proses itu)
  select count(*) into v_n from public.urutan_proses u
   where u.mode = 'kunci' and cardinality(u.pendahulu) > 0
     and (not (u.proses = any(array['POTONG','BENDING','STEL','FINISHING','RENDAM','PAINTING','RAKIT']))
          or not (u.pendahulu <@ array['POTONG','BENDING','STEL','FINISHING','RENDAM','PAINTING','RAKIT']));
  if v_n > 0 then raise exception 'urutan_proses: % aturan kunci di luar 7 proses mekanik - tinjau dulu (pra-cek blok P0).', v_n; end if;
  -- identik: belum ada tanda aktif pada 7 proses (server dulu menolaknya; ada = ditulis di luar RPC)
  select count(*) into v_n from public.panel_komponen_status s
   where s.dibatalkan_waktu is null and s.proses = any(array['POTONG','BENDING','STEL','FINISHING','RENDAM','PAINTING','RAKIT']);
  if v_n > 0 then raise exception 'Sudah ada % tanda aktif pada proses mekanik (ditulis di luar RPC) - tinjau dulu (pra-cek blok P4).', v_n; end if;
end $$;

-- ── (1) Validasi panel + kode ────────────────────────────────────────────────────────────────────
-- Validasi panel + kode. p_boleh_arsip: batal tanda boleh untuk panel yang sudah diarsip (id sama di panels_archived).
-- (A3a/A3a.1) WIRING CONTROL/POWER per kode; (T1) 7 proses mekanik per kode: lihat kepala berkas.
create or replace function public._pks_cek(p_panel_id bigint, p_kode text, p_proses text, p_boleh_arsip boolean default false,
  out panel_nama text, out proyek text, out wo_number text)
language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare
  -- (T1) 7 proses mekanik yang bisa ditandai PER KODE. WAJIB sama dgn PROSES_MEKANIK_TANDA (src/lib/kodeDikecualikan.ts).
  c_mekanik constant text[] := array['POTONG','BENDING','STEL','FINISHING','RENDAM','PAINTING','RAKIT'];
  v_wiring boolean := p_proses in ('WIRING CONTROL', 'WIRING POWER') and p_kode is distinct from '*';
  v_mekanik boolean := p_proses = any(c_mekanik) and p_kode is distinct from '*';
  v_tipe text; v_checklist jsonb; v_relevan boolean; v_map text[];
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
  -- (T1) 7 proses mekanik: kode (kunci KOMPONEN_PROSES_MAP) yang daftar prosesnya memuat proses itu
  c_map_potong constant text[] := array['F3B.1', 'F3B.10', 'F3B.11', 'F3B.12', 'F3B.13', 'F3B.14', 'F3B.15', 'F3B.2', 'F3B.20',
    'F3B.21', 'F3B.22', 'F3B.23', 'F3B.24', 'F3B.25', 'F3B.29', 'F3B.3', 'F3B.30', 'F3B.31', 'F3B.32', 'F3B.33', 'F3B.35', 'F3B.36',
    'F3B.4', 'F3B.5', 'F3B.8', 'F3B.9', 'FS.1', 'FS.10', 'FS.11', 'FS.12', 'FS.13', 'FS.17', 'FS.19', 'FS.2', 'FS.20', 'FS.21',
    'FS.22', 'FS.23', 'FS.27', 'FS.28', 'FS.29', 'FS.3', 'FS.30', 'FS.31', 'FS.32', 'FS.33', 'FS.4', 'FS.5', 'FS.8', 'FS.9', 'WM.1',
    'WM.10', 'WM.11', 'WM.2', 'WM.3', 'WM.4', 'WM.5', 'WM.6', 'WM.7', 'WM.8', 'WM.9'];
  c_map_bending constant text[] := array['F3B.1', 'F3B.10', 'F3B.11', 'F3B.13', 'F3B.14', 'F3B.15', 'F3B.2', 'F3B.20', 'F3B.23',
    'F3B.24', 'F3B.25', 'F3B.29', 'F3B.3', 'F3B.30', 'F3B.31', 'F3B.32', 'F3B.33', 'F3B.35', 'F3B.36', 'F3B.4', 'F3B.5', 'F3B.8',
    'F3B.9', 'FS.1', 'FS.11', 'FS.12', 'FS.13', 'FS.17', 'FS.2', 'FS.21', 'FS.22', 'FS.23', 'FS.27', 'FS.28', 'FS.29', 'FS.3',
    'FS.30', 'FS.31', 'FS.32', 'FS.33', 'FS.4', 'FS.5', 'FS.8', 'FS.9', 'WM.1', 'WM.10', 'WM.11', 'WM.2', 'WM.3', 'WM.4', 'WM.5',
    'WM.6', 'WM.7', 'WM.9'];
  c_map_stel constant text[] := array['F3B.1', 'F3B.10', 'F3B.12', 'F3B.15', 'F3B.23', 'F3B.31', 'F3B.32', 'F3B.9', 'FS.1', 'FS.10',
    'FS.13', 'FS.21', 'FS.29', 'FS.30', 'FS.5', 'FS.8', 'WM.11', 'WM.3', 'WM.4'];
  c_map_finishing constant text[] := array['F3B.1', 'F3B.10', 'F3B.12', 'F3B.15', 'F3B.23', 'F3B.31', 'F3B.32', 'FS.1', 'FS.10',
    'FS.13', 'FS.21', 'FS.29', 'FS.30', 'FS.5', 'FS.8', 'WM.11', 'WM.3', 'WM.4'];
  c_map_rendam constant text[] := array['F3B.1', 'F3B.10', 'F3B.11', 'F3B.13', 'F3B.14', 'F3B.15', 'F3B.2', 'F3B.20', 'F3B.22',
    'F3B.23', 'F3B.24', 'F3B.25', 'F3B.29', 'F3B.3', 'F3B.30', 'F3B.31', 'F3B.32', 'F3B.35', 'F3B.36', 'F3B.4', 'F3B.5', 'F3B.8',
    'F3B.9', 'FS.1', 'FS.10', 'FS.11', 'FS.12', 'FS.13', 'FS.17', 'FS.2', 'FS.20', 'FS.21', 'FS.22', 'FS.23', 'FS.27', 'FS.28',
    'FS.29', 'FS.3', 'FS.30', 'FS.32', 'FS.33', 'FS.4', 'FS.5', 'FS.8', 'FS.9', 'WM.1', 'WM.10', 'WM.11', 'WM.2', 'WM.3', 'WM.4',
    'WM.5', 'WM.6', 'WM.7', 'WM.8', 'WM.9'];
  c_map_painting constant text[] := array['F3B.1', 'F3B.10', 'F3B.11', 'F3B.12', 'F3B.13', 'F3B.14', 'F3B.15', 'F3B.2', 'F3B.20',
    'F3B.21', 'F3B.22', 'F3B.23', 'F3B.24', 'F3B.25', 'F3B.29', 'F3B.3', 'F3B.30', 'F3B.31', 'F3B.32', 'F3B.33', 'F3B.35', 'F3B.36',
    'F3B.4', 'F3B.5', 'F3B.8', 'F3B.9', 'FS.1', 'FS.10', 'FS.11', 'FS.12', 'FS.13', 'FS.17', 'FS.19', 'FS.2', 'FS.20', 'FS.21',
    'FS.22', 'FS.23', 'FS.27', 'FS.28', 'FS.29', 'FS.3', 'FS.30', 'FS.31', 'FS.32', 'FS.33', 'FS.4', 'FS.5', 'FS.8', 'FS.9', 'WM.1',
    'WM.10', 'WM.11', 'WM.2', 'WM.3', 'WM.4', 'WM.5', 'WM.6', 'WM.7', 'WM.8', 'WM.9'];
  c_map_rakit constant text[] := array['F3B.1', 'F3B.10', 'F3B.11', 'F3B.12', 'F3B.13', 'F3B.14', 'F3B.15', 'F3B.2', 'F3B.20',
    'F3B.21', 'F3B.22', 'F3B.23', 'F3B.24', 'F3B.25', 'F3B.29', 'F3B.3', 'F3B.30', 'F3B.31', 'F3B.32', 'F3B.33', 'F3B.35', 'F3B.36',
    'F3B.4', 'F3B.5', 'F3B.8', 'F3B.9', 'FS.1', 'FS.10', 'FS.11', 'FS.12', 'FS.13', 'FS.17', 'FS.19', 'FS.2', 'FS.20', 'FS.21',
    'FS.22', 'FS.23', 'FS.27', 'FS.28', 'FS.29', 'FS.3', 'FS.30', 'FS.31', 'FS.32', 'FS.33', 'FS.4', 'FS.5', 'FS.8', 'FS.9', 'WM.1',
    'WM.10', 'WM.11', 'WM.2', 'WM.3', 'WM.4', 'WM.5', 'WM.6', 'WM.7', 'WM.8', 'WM.9'];
begin
  if p_kode = '*' then
    if not public._pks_boleh_semua(p_proses) then
      raise exception 'Proses % tidak bisa ditandai seluruhnya (tahap ini: BUSBAR, WIRING CONTROL, WIRING POWER).', coalesce(p_proses, '(kosong)') using errcode = '22023';
    end if;
  elsif v_wiring then
    if p_kode is null or btrim(p_kode) = '' then
      raise exception 'Kode komponen kosong untuk %: pilih satu komponen, atau tandai seluruh proses.', p_proses using errcode = '22023';
    end if;
  elsif v_mekanik then
    if p_kode is null or btrim(p_kode) = '' then
      raise exception 'Kode komponen kosong untuk %: pilih satu komponen (proses ini tidak bisa ditandai seluruhnya).', p_proses using errcode = '22023';
    end if;
  elsif p_proses is distinct from 'BUSBAR' then
    raise exception 'Proses % tidak didukung untuk tanda komponen (didukung: BUSBAR, WIRING CONTROL, WIRING POWER, POTONG, BENDING, STEL, FINISHING, RENDAM, PAINTING, RAKIT).',
      coalesce(p_proses, '(kosong)') using errcode = '22023';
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
  if (v_wiring or v_mekanik) and not p_boleh_arsip then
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
      v_map := case p_proses
        when 'WIRING CONTROL' then c_map_wiring_control when 'WIRING POWER' then c_map_wiring_power
        when 'POTONG' then c_map_potong when 'BENDING' then c_map_bending when 'STEL' then c_map_stel
        when 'FINISHING' then c_map_finishing when 'RENDAM' then c_map_rendam when 'PAINTING' then c_map_painting
        when 'RAKIT' then c_map_rakit end;
      v_relevan := p_kode = any(coalesce(v_map, '{}'::text[]));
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

-- ── (2) trigger kunci urutan (hanya yang berubah) + proses mekanik bertanda dilewati ──────────────────
create or replace function public.panels_validate_urutan_progres()
returns trigger language plpgsql as $$
declare
  v_kode text; v_baru jsonb; v_lama jsonb; v_ada_mapping boolean; r record; v_awal text;
  v_bc numeric; v_bp numeric; v_lc numeric; v_lp numeric; v_qty text;
  -- (T1) proses mekanik bertanda aktif utk komponen ini. Daftar WAJIB sama dgn c_mekanik di _pks_cek & PROSES_MEKANIK_TANDA.
  v_tanda text[];
begin
  if NEW.checklist is null then return NEW; end if;
  -- jalur koreksi admin (RPC koreksi_progres_admin) - dicatat di koreksi_progres_log
  if coalesce(current_setting('vista.koreksi_progres', true), '') = 'on' then return NEW; end if;

  for v_kode, v_baru in select key, value from jsonb_each(NEW.checklist) loop
    if jsonb_typeof(v_baru) <> 'object' or jsonb_typeof(v_baru->'progress') is distinct from 'object' then continue; end if;
    v_lama := case when OLD.checklist is not null and jsonb_typeof(OLD.checklist->v_kode) = 'object' then OLD.checklist->v_kode else '{}'::jsonb end;
    if (v_baru->'progress') is not distinct from (v_lama->'progress') then continue; end if; -- komponen tidak berubah

    select exists (select 1 from public.bom_proses_relevan where kode_komponen = v_kode and tipe_panel = NEW.tipe) into v_ada_mapping;
    -- (T1) satu pencarian per komponen yang berubah (indeks unik panel_komponen_status_aktif_unik: panel_id, kode, proses
    --      where dibatalkan_waktu is null). Tanpa tanda -> larik kosong -> keputusan sama persis dgn versi 20261022010000.
    select coalesce(array_agg(s.proses), '{}'::text[]) into v_tanda from public.panel_komponen_status s
     where s.panel_id = NEW.id and s.kode_komponen in (v_kode, '*') and s.dibatalkan_waktu is null
       and s.proses = any(array['POTONG','BENDING','STEL','FINISHING','RENDAM','PAINTING','RAKIT']);

    for r in select * from public.urutan_proses where mode = 'kunci' and cardinality(pendahulu) > 0 loop
      if r.proses = any(v_tanda) then continue; end if;                 -- (T1) proses ini bertanda: bukan pekerjaan
      if v_ada_mapping and not exists (select 1 from public.bom_proses_relevan where kode_komponen = v_kode and tipe_panel = NEW.tipe and jenis_pekerjaan = r.proses) then continue; end if;
      select u.p into v_awal from unnest(r.pendahulu) with ordinality u(p, n)
        where (not v_ada_mapping or exists (select 1 from public.bom_proses_relevan where kode_komponen = v_kode and tipe_panel = NEW.tipe and jenis_pekerjaan = u.p))
          and not (u.p = any(v_tanda))                                   -- (T1) pendahulu bertanda dilewati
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

-- ── (3) K17 / K18 (lapisan baru; kode lain diteruskan ke lapisan lama tanpa perubahan) ──────────────
alter function public._sql_cek_kesehatan(text) rename to _sql_cek_kesehatan_k1_k27b;
create or replace function public._sql_cek_kesehatan(p_kode text) returns text
language sql immutable as $f$
select case p_kode
 when 'K17' then $q$
   with hari as (select ((now() at time zone 'Asia/Jakarta')::date)::text as ini),
   urutan(proses, kandidat) as (select proses, pendahulu from public.urutan_proses where cardinality(pendahulu) > 0),
   mulai as (
     select r.panel_id, r.proses, k.kode, min(d.key) as tgl
     from public.raw_schedule r
     cross join lateral jsonb_each(case when jsonb_typeof(r.schedule) = 'object' then r.schedule else '{}'::jsonb end) d
     cross join lateral jsonb_array_elements(case when jsonb_typeof(d.value) = 'array' then d.value else '[]'::jsonb end) e
     cross join lateral jsonb_array_elements_text(case when jsonb_typeof(e->'komponen') = 'array' then e->'komponen' else '[]'::jsonb end) k(kode)
     where r.deleted_at is null
       and r.proses in (select proses from public.urutan_proses)
       and left(k.kode, 2) <> '__'
       and not coalesce((e->'digeserKe') ? k.kode, false)
       -- (T1) proses mekanik bertanda aktif utk kode ini (per kode / '*') = bukan pekerjaan: tidak dibandingkan
       and not (r.proses = any(array['POTONG','BENDING','STEL','FINISHING','RENDAM','PAINTING','RAKIT'])
                and exists (select 1 from public.panel_komponen_status s where s.panel_id = r.panel_id and s.kode_komponen in (k.kode, '*')
                              and s.proses = r.proses and s.dibatalkan_waktu is null))
     group by r.panel_id, r.proses, k.kode
   ),
   pasangan as (
     select m.panel_id, m.kode, m.proses as proses_sesudah, m.tgl as tgl_sesudah, p.tipe, trim(p.nama) as panel, p.checklist->m.kode as cl,
       (select a.proses_awal from unnest(u.kandidat) with ordinality a(proses_awal, n)
         where exists (select 1 from public.bom_proses_relevan b where b.kode_komponen = m.kode and b.tipe_panel = p.tipe and b.jenis_pekerjaan = a.proses_awal)
           and exists (select 1 from mulai m2 where m2.panel_id = m.panel_id and m2.kode = m.kode and m2.proses = a.proses_awal)
         order by a.n limit 1) as proses_awal
     from mulai m
     join urutan u on u.proses = m.proses
     join public.panels p on p.id = m.panel_id and p.deleted_at is null
     where exists (select 1 from public.bom_proses_relevan b where b.kode_komponen = m.kode and b.tipe_panel = p.tipe and b.jenis_pekerjaan = m.proses)
       and (p.checklist->m.kode->>'qty') ~ '^[0-9]+(\.[0-9]+)?$' and (p.checklist->m.kode->>'qty')::numeric > 0
   )
   select x.panel_id || ':' || x.kode || ':' || x.proses_awal || ':' || x.proses_sesudah as ref,
          x.panel, x.panel_id, x.kode as kode_komponen,
          x.proses_awal, ma.tgl as tgl_proses_awal,
          coalesce(case when (x.cl->'progress'->>x.proses_awal) ~ '^[0-9]+(\.[0-9]+)?$' then (x.cl->'progress'->>x.proses_awal)::numeric end, 0) as progres_proses_awal,
          x.proses_sesudah, x.tgl_sesudah as tgl_proses_sesudah,
          'peringatan' as tingkat
   from pasangan x
   join mulai ma on ma.panel_id = x.panel_id and ma.kode = x.kode and ma.proses = x.proses_awal
   where x.proses_awal is not null
     and x.tgl_sesudah < ma.tgl
     and ma.tgl >= (select ini from hari)
     and coalesce(case when (x.cl->'progress'->>x.proses_awal) ~ '^[0-9]+(\.[0-9]+)?$' then (x.cl->'progress'->>x.proses_awal)::numeric end, 0) < 100
   order by x.tgl_sesudah, x.panel_id, x.kode $q$
 when 'K18' then $q$
   with k as (
     select p.id as panel_id, trim(p.nama) as panel, p.tipe, e.key as kode, e.value as cl,
            exists (select 1 from public.bom_proses_relevan b where b.kode_komponen = e.key and b.tipe_panel = p.tipe) as ada_mapping,
            -- (T1) proses mekanik bertanda aktif utk kode ini (per kode / '*') - dilewati sbg pendahulu maupun proses sesudah
            array(select s.proses from public.panel_komponen_status s where s.panel_id = p.id and s.kode_komponen in (e.key, '*')
                    and s.dibatalkan_waktu is null and s.proses = any(array['POTONG','BENDING','STEL','FINISHING','RENDAM','PAINTING','RAKIT'])) as tanda
     from public.panels p
     cross join lateral jsonb_each(case when jsonb_typeof(p.checklist) = 'object' then p.checklist else '{}'::jsonb end) e
     where p.deleted_at is null and jsonb_typeof(e.value) = 'object' and jsonb_typeof(e.value->'progress') = 'object'
       and (e.value->>'qty') ~ '^[0-9]+(\.[0-9]+)?$' and (e.value->>'qty')::numeric > 0
   )
   select k.panel_id || ':' || k.kode || ':' || x.awal || ':' || u.proses as ref,
          k.panel, k.panel_id, k.kode as kode_komponen,
          x.awal as proses_awal, public._angka_progres(k.cl->'progress'->>x.awal) as pct_awal, k.cl->'qtyProses'->>x.awal as qty_awal,
          u.proses as proses_sesudah, public._angka_progres(k.cl->'progress'->>u.proses) as pct_sesudah, k.cl->'qtyProses'->>u.proses as qty_sesudah,
          k.cl->>'qty' as qty_komponen, u.mode, 'peringatan' as tingkat
   from k
   cross join public.urutan_proses u
   cross join lateral (select q.p as awal from unnest(u.pendahulu) with ordinality q(p, n)
       where (not k.ada_mapping or exists (select 1 from public.bom_proses_relevan b where b.kode_komponen = k.kode and b.tipe_panel = k.tipe and b.jenis_pekerjaan = q.p))
         and not (q.p = any(k.tanda))
       order by q.n limit 1) x
   where cardinality(u.pendahulu) > 0
     and not (u.proses = any(k.tanda))
     and (not k.ada_mapping or exists (select 1 from public.bom_proses_relevan b where b.kode_komponen = k.kode and b.tipe_panel = k.tipe and b.jenis_pekerjaan = u.proses))
     and public._angka_progres(k.cl->'progress'->>u.proses) > public._angka_progres(k.cl->'progress'->>x.awal)
   order by (u.mode = 'kunci') desc, k.panel_id, k.kode, u.proses $q$
 else public._sql_cek_kesehatan_k1_k27b(p_kode)
end
$f$;

-- ── pasca-cek dalam transaksi yang sama: gagal -> seluruh berkas batal ──────────────────────────────
do $$
declare
  v_n int; v_salah text; v_f oid := to_regprocedure('public._pks_cek(bigint, text, text, boolean)'); v_def text;
  v_t oid := to_regprocedure('public.panels_validate_urutan_progres()'); v_k oid := to_regprocedure('public._sql_cek_kesehatan(text)');
  v_panel bigint; v_kode text; v_proses text; k text; v_q1 text; v_q2 text;
begin
  -- _pks_cek: atribut sama
  if v_f is null then raise exception 'Pasca-cek: _pks_cek(bigint, text, text, boolean) tidak ada.'; end if;
  if (select prosecdef from pg_proc where oid = v_f) then raise exception 'Pasca-cek: _pks_cek menjadi SECURITY DEFINER.'; end if;
  if (select provolatile from pg_proc where oid = v_f) <> 's' then raise exception 'Pasca-cek: _pks_cek bukan STABLE.'; end if;
  if not coalesce((select proconfig from pg_proc where oid = v_f) @> array['search_path=pg_catalog, public'], false) then
    raise exception 'Pasca-cek: search_path _pks_cek berubah.';
  end if;
  v_def := pg_get_functiondef(v_f);
  if v_def not ilike '%c_map_wiring_control%' or v_def not ilike '%c_map_wiring_power%' or v_def not ilike '%c_map_potong%'
     or v_def not ilike '%c_map_bending%' or v_def not ilike '%c_map_stel%' or v_def not ilike '%c_map_finishing%'
     or v_def not ilike '%c_map_rendam%' or v_def not ilike '%c_map_painting%' or v_def not ilike '%c_map_rakit%'
     or v_def not ilike '%bom_proses_relevan%' or v_def not ilike '%Kode komponen kosong%' or v_def not ilike '%hanya bisa ditandai seluruhnya%' then
    raise exception 'Pasca-cek: definisi baru _pks_cek tidak lengkap.';
  end if;
  -- 12 = 5 RPC + 7 helper (sama dgn 20261221020000); overload / nama ganda / hilang -> batal
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('pratinjau_tandai_komponen', 'tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen', 'atur_daftar_busbar',
         'konfirmasi_daftar_busbar', '_pks_aktor', '_pks_kode_resmi', '_pks_boleh_semua', '_pks_cek', '_pks_jejak', '_pks_kunci', '_pks_tutup_timer');
  if v_n <> 12 then raise exception 'Pasca-cek: % fungsi (harus 12) - ada overload/nama ganda/hilang, transaksi dibatalkan.', v_n; end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like '\_pks\_%';
  if v_n <> 7 then raise exception 'Pasca-cek: % helper _pks_* (harus 7).', v_n; end if;
  select string_agg(p.proname, ', ') into v_salah from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like '\_pks\_%'
     and (p.prosecdef or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE')
          or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0 and x.privilege_type = 'EXECUTE'));
  if v_salah is not null then raise exception 'Pasca-cek: helper DEFINER / bisa dipanggil klien (anon/authenticated/PUBLIC): %', v_salah; end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('pratinjau_tandai_komponen', 'tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen', 'atur_daftar_busbar', 'konfirmasi_daftar_busbar')
     and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE') and has_function_privilege('authenticated', p.oid, 'EXECUTE')
     and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0 and x.privilege_type = 'EXECUTE');
  if v_n <> 5 then raise exception 'Pasca-cek: hanya % dari 5 RPC publik yang DEFINER + EXECUTE anon/authenticated tanpa PUBLIC.', v_n; end if;

  -- _pks_cek: uji fungsional TANPA tulis
  begin perform public._pks_cek(-1, '  ', 'POTONG', false); raise exception 'Pasca-cek: kode mekanik kosong tidak ditolak.';
  exception when sqlstate '22023' then
    if sqlerrm not like 'Kode komponen kosong untuk POTONG: pilih satu komponen (proses ini%' then raise exception 'Pasca-cek: pesan kode mekanik kosong salah: %', sqlerrm; end if;
  end;
  begin perform public._pks_cek(-1, '  ', 'WIRING CONTROL', false); raise exception 'Pasca-cek: kode WIRING kosong tidak ditolak.';
  exception when sqlstate '22023' then
    if sqlerrm not like 'Kode komponen kosong untuk WIRING CONTROL: pilih satu komponen, atau tandai seluruh proses.' then raise exception 'Pasca-cek: pesan kode WIRING kosong berubah: %', sqlerrm; end if;
  end;
  begin perform public._pks_cek(-1, '*', 'RAKIT', false); raise exception 'Pasca-cek: * RAKIT tidak ditolak.';
  exception when sqlstate '22023' then
    if sqlerrm not like 'Proses RAKIT tidak bisa ditandai seluruhnya%' then raise exception 'Pasca-cek: pesan * RAKIT salah: %', sqlerrm; end if;
  end;
  foreach v_proses in array array['PASANG KOMPONEN', 'QC TEST', 'PACKING', 'NAMEPLATE', 'YELLOWMARK', 'potong'] loop
    begin perform public._pks_cek(-1, 'X', v_proses, false); raise exception 'Pasca-cek: proses % tidak ditolak.', v_proses;
    exception when sqlstate '22023' then
      if sqlerrm not like 'Proses % tidak didukung untuk tanda komponen%' then raise exception 'Pasca-cek: pesan proses tak didukung salah (%): %', v_proses, sqlerrm; end if;
    end;
  end loop;
  begin perform public._pks_cek(-1, 'X', null, false); raise exception 'Pasca-cek: proses null tidak ditolak.';
  exception when sqlstate '22023' then null; end;
  begin perform public._pks_cek(-1, 'X-TIDAK-ADA', 'BUSBAR', false); raise exception 'Pasca-cek: kode BUSBAR tak resmi tidak ditolak.';
  exception when sqlstate '22023' then
    if sqlerrm not like 'Kode X-TIDAK-ADA bukan kode BUSBAR resmi.' then raise exception 'Pasca-cek: pesan BUSBAR berubah: %', sqlerrm; end if;
  end;
  foreach v_proses in array array['POTONG','BENDING','STEL','FINISHING','RENDAM','PAINTING','RAKIT','WIRING POWER','BUSBAR'] loop
    begin perform public._pks_cek(-1, case when v_proses = 'BUSBAR' then 'GROUND' else 'X' end, v_proses, false); raise exception 'Pasca-cek: panel tak ada diterima (%).', v_proses;
    exception when sqlstate '22023' then
      if sqlerrm not like 'Panel -1 tidak ada%' then raise exception 'Pasca-cek: pesan panel tak ada salah (%): %', v_proses, sqlerrm; end if;
    end;
  end loop;
  -- kasus nyata per proses mekanik (dilewati bila data tidak punya contoh): relevan menurut baris bom -> diterima; batal tanpa syarat
  foreach v_proses in array array['POTONG','BENDING','STEL','FINISHING','RENDAM','PAINTING','RAKIT'] loop
    v_panel := null;
    select p.id, k.kode into v_panel, v_kode
      from public.panels p left join public.work_orders w on w.id = p.wo_id
      cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
     where p.deleted_at is null and (w.id is null or w.deleted_at is null) and p.tipe <> 'BUSBAR'
       and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi ->> 'qty') > 0
       and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                    where b.tipe_panel = p.tipe and b.kode_komponen = k.kode)
       and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = v_proses)
     order by p.id desc, k.kode limit 1;
    if v_panel is not null then
      perform public._pks_cek(v_panel, v_kode, v_proses, false);   -- relevan -> diterima (galat = batal)
      begin perform public._pks_cek(v_panel, '__T1_TIDAK_ADA__', v_proses, false); raise exception 'Pasca-cek: kode di luar BOM diterima (%).', v_proses;
      exception when sqlstate '22023' then
        if sqlerrm not like '%bukan komponen BOM%' then raise exception 'Pasca-cek: pesan kode di luar BOM salah (%): %', v_proses, sqlerrm; end if;
      end;
      perform public._pks_cek(v_panel, '__T1_TIDAK_ADA__', v_proses, true); -- batal: tanpa syarat relevansi
    end if;
  end loop;

  -- trigger: atribut sama dgn aslinya (INVOKER, tanpa search_path), memuat aturan lama + tanda
  if v_t is null then raise exception 'Pasca-cek: panels_validate_urutan_progres() tidak ada.'; end if;
  if (select prosecdef from pg_proc where oid = v_t) then raise exception 'Pasca-cek: fungsi trigger menjadi SECURITY DEFINER.'; end if;
  if (select proconfig from pg_proc where oid = v_t) is not null then raise exception 'Pasca-cek: fungsi trigger mendapat konfigurasi (search_path dll) - beda dgn aslinya.'; end if;
  v_def := pg_get_functiondef(v_t);
  if v_def not ilike '%panel_komponen_status%' or v_def not ilike '%data lama terbalik%' or v_def not ilike '%vista.koreksi_progres%'
     or v_def not ilike '%URUTAN_PROSES|%' then
    raise exception 'Pasca-cek: definisi trigger baru tidak lengkap.';
  end if;
  if not exists (select 1 from pg_trigger t where t.tgname = 'trg_panels_validate_urutan_progres'
                  and t.tgrelid = 'public.panels'::regclass and t.tgenabled <> 'D' and t.tgfoid = v_t) then
    raise exception 'Pasca-cek: trigger trg_panels_validate_urutan_progres tidak lagi memakai fungsi ini.';
  end if;

  -- K17/K18: lapisan baru immutable sql; kode lain = lapisan lama persis; hasil K17/K18 = lama (belum ada tanda mekanik)
  if v_k is null or to_regprocedure('public._sql_cek_kesehatan_k1_k27b(text)') is null then raise exception 'Pasca-cek: lapisan kesehatan hilang.'; end if;
  if (select provolatile from pg_proc where oid = v_k) <> 'i' or (select prolang from pg_proc where oid = v_k) <> (select oid from pg_language where lanname = 'sql') then
    raise exception 'Pasca-cek: _sql_cek_kesehatan bukan fungsi sql immutable.';
  end if;
  for k in select c.kode from public.kesehatan_cek c where c.kode not in ('K17', 'K18') loop
    if public._sql_cek_kesehatan(k) is distinct from public._sql_cek_kesehatan_k1_k27b(k) then
      raise exception 'Pasca-cek: query % berubah.', k;
    end if;
  end loop;
  foreach k in array array['K17', 'K18'] loop
    v_q1 := public._sql_cek_kesehatan(k); v_q2 := public._sql_cek_kesehatan_k1_k27b(k);
    if v_q1 not ilike '%panel_komponen_status%' then raise exception 'Pasca-cek: % baru tidak membaca tanda.', k; end if;
    execute format('select count(*) from ((%s) except all (%s)) x', v_q1, v_q2) into v_n;
    if v_n <> 0 then raise exception 'Pasca-cek: % baru punya % baris yang tidak ada di versi lama (harus 0 tanpa tanda).', k, v_n; end if;
    execute format('select count(*) from ((%s) except all (%s)) x', v_q2, v_q1) into v_n;
    if v_n <> 0 then raise exception 'Pasca-cek: % lama punya % baris yang hilang di versi baru (harus 0 tanpa tanda).', k, v_n; end if;
  end loop;
end $$;

notify pgrst, 'reload schema'; -- sama dgn 20261126030000 (lapisan kesehatan diganti)
commit;
