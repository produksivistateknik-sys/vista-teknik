-- PRA-CEK 20261230010000_komponen_status_tanda_mekanik.sql (T1) - HANYA SELECT (DRAF). Jalankan SEBELUM migrasi.
-- Satu blok = satu pernyataan; jalankan per kotak di Supabase SQL Editor. Tidak ada blok yang menulis data.
-- "Panel aktif" = panels.deleted_at null dan WO tidak dihapus (sama dgn _pks_cek).
-- 7 proses mekanik = POTONG, BENDING, STEL, FINISHING, RENDAM, PAINTING, RAKIT.

-- (P0) Keadaan definisi live. Harapan SEBELUM migrasi (semua harus sesuai, selain itu JANGAN jalankan migrasi - laporkan dulu):
--      pks_a3a = true, pks_t1 = false, trigger_lama = true, trigger_t1 = false, trigger_aktif = true, k17_k18_lama = true,
--      lapisan_k1_k27 = true, lapisan_t1 = false, indeks_unik = true, aturan_kunci_di_luar_7 = 0.
select
  pg_get_functiondef('public._pks_cek(bigint, text, text, boolean)'::regprocedure) ilike '%c_map_wiring_control%' as pks_a3a,
  pg_get_functiondef('public._pks_cek(bigint, text, text, boolean)'::regprocedure) ilike '%c_map_rakit%' as pks_t1,
  pg_get_functiondef('public.panels_validate_urutan_progres()'::regprocedure) ilike '%data lama terbalik%' as trigger_lama,
  pg_get_functiondef('public.panels_validate_urutan_progres()'::regprocedure) ilike '%panel_komponen_status%' as trigger_t1,
  exists (select 1 from pg_trigger t where t.tgname = 'trg_panels_validate_urutan_progres' and t.tgrelid = 'public.panels'::regclass
           and t.tgenabled <> 'D' and not t.tgisinternal) as trigger_aktif,
  (public._sql_cek_kesehatan('K17') ilike '%from public.urutan_proses where cardinality(pendahulu) > 0%'
   and public._sql_cek_kesehatan('K18') ilike '%cross join public.urutan_proses u%'
   and public._sql_cek_kesehatan('K17') not ilike '%panel_komponen_status%'
   and public._sql_cek_kesehatan('K18') not ilike '%panel_komponen_status%') as k17_k18_lama,
  to_regprocedure('public._sql_cek_kesehatan_k1_k27(text)') is not null as lapisan_k1_k27,
  to_regprocedure('public._sql_cek_kesehatan_k1_k27b(text)') is not null as lapisan_t1,
  to_regclass('public.panel_komponen_status_aktif_unik') is not null as indeks_unik,
  (select count(*) from public.urutan_proses u where u.mode = 'kunci' and cardinality(u.pendahulu) > 0
     and (not (u.proses = any(array['POTONG','BENDING','STEL','FINISHING','RENDAM','PAINTING','RAKIT']))
          or not (u.pendahulu <@ array['POTONG','BENDING','STEL','FINISHING','RENDAM','PAINTING','RAKIT']))) as aturan_kunci_di_luar_7;

-- (P1) Kode komponen BOM live per jenis panel yang TIDAK punya baris bom_proses_relevan sama sekali (relevansinya memakai
--      cadangan). kode_bom = jumlah kode BOM live (bom_master + panel_wp_meta) jenis itu; tanpa_mapping = tanpa baris bom;
--      di_peta_cadangan = dari tanpa_mapping yang ada di KOMPONEN_PROSES_MAP (relevansi = daftar proses peta);
--      relevan_semua = dari tanpa_mapping yang TIDAK ada di peta (dianggap relevan ke SEMUA proses - aplikasi & server sama).
--      Jenis 'BUSBAR' tidak dihitung (tidak bisa ditandai per komponen).
with bom as (
  select distinct b.tipe_panel, b.kode_komponen
  from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
  where b.tipe_panel <> 'BUSBAR'),
x as (
  select o.tipe_panel, o.kode_komponen,
         exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = o.tipe_panel and r.kode_komponen = o.kode_komponen) as ada_mapping,
         o.kode_komponen = any(array['F3B.1', 'F3B.10', 'F3B.11', 'F3B.12', 'F3B.13', 'F3B.14', 'F3B.15', 'F3B.2', 'F3B.20', 'F3B.21',
           'F3B.22', 'F3B.23', 'F3B.24', 'F3B.25', 'F3B.29', 'F3B.3', 'F3B.30', 'F3B.31', 'F3B.32', 'F3B.33', 'F3B.35', 'F3B.36', 'F3B.4', 'F3B.5',
           'F3B.8', 'F3B.9', 'FS.1', 'FS.10', 'FS.11', 'FS.12', 'FS.13', 'FS.17', 'FS.19', 'FS.2', 'FS.20', 'FS.21', 'FS.22', 'FS.23', 'FS.27',
           'FS.28', 'FS.29', 'FS.3', 'FS.30', 'FS.31', 'FS.32', 'FS.33', 'FS.4', 'FS.5', 'FS.8', 'FS.9', 'WM.1', 'WM.10', 'WM.11', 'WM.2', 'WM.3',
           'WM.4', 'WM.5', 'WM.6', 'WM.7', 'WM.8', 'WM.9']) as di_peta
  from bom o)
select tipe_panel, count(*) as kode_bom,
       count(*) filter (where not ada_mapping) as tanpa_mapping,
       count(*) filter (where not ada_mapping and di_peta) as di_peta_cadangan,
       count(*) filter (where not ada_mapping and not di_peta) as relevan_semua,
       string_agg(kode_komponen, ', ' order by kode_komponen) filter (where not ada_mapping) as daftar_tanpa_mapping
from x group by tipe_panel
order by tipe_panel;

-- (P2) Data urutan PROGRES yang SUDAH terbalik (aturan sekarang, tanpa tanda) pada panel aktif, per pasangan proses.
--      Harapan: hanya data lama (mode 'kunci' seharusnya kecil). Baris ini tidak memblokir apa pun (trigger hanya menolak yang
--      MEMPERLEBAR selisih), tetapi menjadi pembanding: setelah T1 tanpa tanda, angka K18 harus SAMA.
with k as (
  select p.id as panel_id, p.tipe, e.key as kode, e.value as cl,
         exists (select 1 from public.bom_proses_relevan b where b.kode_komponen = e.key and b.tipe_panel = p.tipe) as ada_mapping
  from public.panels p
  left join public.work_orders w on w.id = p.wo_id
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) e
  where p.deleted_at is null and (w.id is null or w.deleted_at is null)
    and jsonb_typeof(e.value) = 'object' and jsonb_typeof(e.value->'progress') = 'object'
    and public._angka_progres(e.value->>'qty') > 0)
select u.mode, x.awal as proses_awal, u.proses as proses_sesudah, count(*) as komponen, count(distinct k.panel_id) as panel
from k
cross join public.urutan_proses u
cross join lateral (select q.p as awal from unnest(u.pendahulu) with ordinality q(p, n)
    where not k.ada_mapping or exists (select 1 from public.bom_proses_relevan b where b.kode_komponen = k.kode and b.tipe_panel = k.tipe and b.jenis_pekerjaan = q.p)
    order by q.n limit 1) x
where cardinality(u.pendahulu) > 0
  and (not k.ada_mapping or exists (select 1 from public.bom_proses_relevan b where b.kode_komponen = k.kode and b.tipe_panel = k.tipe and b.jenis_pekerjaan = u.proses))
  and public._angka_progres(k.cl->'progress'->>u.proses) > public._angka_progres(k.cl->'progress'->>x.awal)
group by u.mode, x.awal, u.proses
order by (u.mode = 'kunci') desc, 4 desc;

-- (P3) Komponen panel aktif (qty > 0) dgn progres > 0 pada 7 proses mekanik. Kode seperti ini, bila nanti ditandai, tercatat
--      'tidak_diperlukan' (ada jejak kerja), bukan 'tidak_dipakai'. selesai_100 = sudah 100%.
select pr.proses,
       count(*) filter (where public._angka_progres(e.value->'progress'->>pr.proses) > 0) as komponen_progres_lebih_0,
       count(*) filter (where public._angka_progres(e.value->'progress'->>pr.proses) >= 100) as selesai_100,
       count(distinct p.id) filter (where public._angka_progres(e.value->'progress'->>pr.proses) > 0) as panel
from public.panels p
left join public.work_orders w on w.id = p.wo_id
cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) e
cross join unnest(array['POTONG','BENDING','STEL','FINISHING','RENDAM','PAINTING','RAKIT']) with ordinality pr(proses, n)
where p.deleted_at is null and (w.id is null or w.deleted_at is null) and p.tipe <> 'BUSBAR'
  and jsonb_typeof(e.value) = 'object' and public._angka_progres(e.value->>'qty') > 0
group by pr.proses, pr.n
order by pr.n;

-- (P4) Tanda AKTIF per proses (semua proses). Harapan: TIDAK ada baris utk 7 proses mekanik (bila ada, migrasi berhenti sendiri).
--      Bila tidak ada tanda sama sekali: 1 baris '(TIDAK ADA TANDA AKTIF)'.
select s.proses, count(*) filter (where s.kode_komponen <> '*') as per_kode, count(*) filter (where s.kode_komponen = '*') as seluruh_proses
from public.panel_komponen_status s where s.dibatalkan_waktu is null
group by s.proses
union all
select '(TIDAK ADA TANDA AKTIF)', 0, 0 where not exists (select 1 from public.panel_komponen_status s where s.dibatalkan_waktu is null)
order by 1;

-- (P5) Trigger baru dijalankan dgn hak PEMANGGIL (sama dgn aslinya): peran yang menyimpan progres harus bisa membaca kolom tanda.
--      Harapan: bisa_baca_kolom_tanda = true utk anon, authenticated & service_role (Edge Function); rls_aktif = true; rls_dipaksa = false; kebijakan_baca = 1.
select r.rolname as peran,
       has_column_privilege(r.rolname, 'public.panel_komponen_status', 'panel_id', 'SELECT')
         and has_column_privilege(r.rolname, 'public.panel_komponen_status', 'kode_komponen', 'SELECT')
         and has_column_privilege(r.rolname, 'public.panel_komponen_status', 'proses', 'SELECT')
         and has_column_privilege(r.rolname, 'public.panel_komponen_status', 'dibatalkan_waktu', 'SELECT') as bisa_baca_kolom_tanda,
       c.relrowsecurity as rls_aktif, c.relforcerowsecurity as rls_dipaksa,
       (select count(*) from pg_policies pl where pl.schemaname = 'public' and pl.tablename = 'panel_komponen_status' and pl.cmd = 'SELECT'
          and (pl.roles @> array[r.rolname]::name[] or pl.roles @> array['public']::name[])) as kebijakan_baca
from pg_roles r cross join pg_class c
where r.rolname in ('anon', 'authenticated', 'service_role') and c.oid = 'public.panel_komponen_status'::regclass
order by 1;

-- (P6) Beban trigger: jumlah komponen per checklist panel aktif (trigger baru menambah SATU pencarian indeks per komponen yang
--      progresnya berubah dalam satu simpanan). Informasi saja.
select count(*) as panel_aktif,
       max(jsonb_array_length(coalesce((select jsonb_agg(k) from jsonb_object_keys(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k), '[]'::jsonb))) as komponen_maks_per_panel
from public.panels p left join public.work_orders w on w.id = p.wo_id
where p.deleted_at is null and (w.id is null or w.deleted_at is null);

-- (P7) Isi tabel urutan_proses. Harapan = seed 20261022010000 (harapan kasus uji verifikasi blok 8 dihitung dari urutan ini):
--      BENDING {POTONG}; STEL {BENDING,POTONG}; FINISHING {STEL,BENDING,POTONG}; RENDAM {FINISHING,STEL,BENDING,POTONG};
--      PAINTING {RENDAM,FINISHING,STEL,BENDING,POTONG}; RAKIT {PAINTING,RENDAM,...} - mode kunci; POTONG {} kunci;
--      PASANG KOMPONEN / WIRING CONTROL / WIRING POWER mode peringatan. Bila beda: laporkan dulu sebelum migrasi.
select proses, pendahulu, mode from public.urutan_proses order by proses;

-- (P8) Lama K17 & K18 SEKARANG (pasca-cek migrasi menjalankan masing-masing 4x; batas statement_timeout migrasi 300 detik).
--      Harapan: "Execution Time" di baris terakhir hasil masing-masing jauh di bawah 60 detik. Hanya membaca.
--      Salin teks query hasil blok ini ke kotak baru dengan awalan "explain analyze select count(*) from (" dan akhiran ") x;".
select kode, public._sql_cek_kesehatan(kode) as query from unnest(array['K17', 'K18']) kode;

-- (P9) Ukuran tabel yang dibaca K17/K18 (informasi).
select (select count(*) from public.raw_schedule where deleted_at is null) as raw_schedule_aktif,
       (select count(*) from public.panels where deleted_at is null) as panel_aktif;
