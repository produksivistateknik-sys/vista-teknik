-- =====================================================================================================
-- DRAFT INVESTIGASI BUSBAR "TIDAK DIPERLUKAN" (21 Des 2026) - HANYA SELECT, BELUM PERNAH DIJALANKAN.
-- Ditulis dari pembacaan kode, bukan dari hasil DB. Ditinjau data-migrasi-reviewer (read-only: lulus; penjaga
-- cast/jsonb, beban, ambiguitas panel sudah diperbaiki di versi ini).
--
-- CARA MENJALANKAN (per blok, satu per satu di SQL Editor). Bungkus tiap blok supaya pasti read-only & berbatas waktu:
--     begin; set transaction read only; set local statement_timeout = '60s';
--     <tempel satu blok>
--     rollback;
-- Urutan: (0) pra-cek -> (a0) -> ganti angka 0 di CTE target (a1)-(a9) dengan id panel hasil (a0) -> (a1)..(a9)
--         -> (b2) total -> (b1) -> (c). Blok (b)/(c) memindai semua panel live: jalankan di luar jam sibuk.
--
-- Rumus yang ditiru (src/lib/panelHelpers.ts):
--   persen kode  = getBusbarProgress: getBestProgress(checklist[kode],'BUSBAR') = MAX(pct entri history terbaru
--                  menurut ts/tanggal [-1 bila history kosong], nilai progressByDate tanggal terakhir ATAU progress.BUSBAR
--                  bila progressByDate kosong); bila hasilnya 0 -> busbar_progress[kode] (legacy) bila > 0, selain itu 0.
--   punya data   = komponenBusbarPunyaData: history.BUSBAR tidak kosong ATAU progressByDate.BUSBAR tidak kosong ATAU
--                  progress.BUSBAR > 0. Entri history/byDate bernilai 0 TETAP dihitung "punya data".
--   daftar admin = getPanelBusbarKomponen: terjadwal (busbar_schedule SEMUA tanggal, baris BUSBAR tidak terhapus)
--                  UNION (kode master tipe yang punya data) UNION (legacy busbar_progress > 0).
--   master tipe  = BUSBAR_KOMPONEN (constants/panelTypes.ts:195); tipe tak dikenal -> daftar FS.
-- Perbedaan kecil yang diketahui vs JS (tidak memengaruhi temuan utama): entri history terbaru tanpa pct dianggap NULL
-- (JS: 0); nilai byDate terakhir null jatuh ke progress.BUSBAR (JS: 0); ts "" tidak dilompati saat mengurutkan.
-- Nilai jsonb non-angka diperlakukan NULL lewat penjaga regex (JS memperlakukannya longgar), bukan membuat blok error.
-- Blok (b)/(c) hanya memeriksa 9 kode busbar resmi; blok (0.6) menunjukkan kode di luar itu bila ada.
-- =====================================================================================================


-- =====================================================================================================
-- (0) PRA-CEK - jalankan dulu. Semua seharusnya cepat.
-- =====================================================================================================
-- (0.1) kolom fcs_timer_kerja.progress ada? (dipakai a4). Harapan: 1 baris.
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'fcs_timer_kerja' and column_name = 'progress';

-- (0.2) indeks yang ada di raw_schedule / renhar (menilai beban (b)/(c)).
select tablename, indexdef from pg_indexes where schemaname = 'public' and tablename in ('raw_schedule', 'renhar');

-- (0.3) ukuran.
select (select count(*) from panels where deleted_at is null) as panel_live,
       (select count(*) from raw_schedule where proses = 'BUSBAR') as raw_busbar,
       (select count(*) from renhar where proses = 'BUSBAR') as renhar_busbar;

-- (0.4) busbar_schedule / busbar_progress yang bukan objek JSON (sudah dijaga di blok lain; ini untuk diketahui).
select 'raw_schedule' as tabel, id, jsonb_typeof(busbar_schedule::jsonb) as tipe from raw_schedule
where busbar_schedule is not null and jsonb_typeof(busbar_schedule::jsonb) <> 'object'
union all
select 'panels', id, jsonb_typeof(busbar_progress::jsonb) from panels
where busbar_progress is not null and jsonb_typeof(busbar_progress::jsonb) <> 'object';

-- (0.5) nilai progress.BUSBAR yang bukan angka (dibaca NULL oleh blok (b)/(c)).
select p.id, k, p.checklist::jsonb -> k -> 'progress' -> 'BUSBAR' as v
from panels p cross join unnest(array['H-BUS','LINE','INCOMING','OUTGOING','NETRAL','GROUND','COUPLER','BUSDUCT','COUPLE-AN']) k
where jsonb_typeof(p.checklist::jsonb -> k -> 'progress' -> 'BUSBAR') not in ('number', 'null');

-- (0.6) kode di busbar_schedule di luar 9 kode resmi (salah ketik / kode lain). Harapan: kosong.
select distinct x as kode_tak_dikenal
from raw_schedule r
cross join lateral jsonb_each(case when jsonb_typeof(r.busbar_schedule::jsonb) = 'object' then r.busbar_schedule::jsonb else '{}'::jsonb end) d
cross join lateral jsonb_array_elements_text(case when jsonb_typeof(d.value) = 'array' then d.value else '[]'::jsonb end) x
where r.proses = 'BUSBAR'
  and x not in ('H-BUS','LINE','INCOMING','OUTGOING','NETRAL','GROUND','COUPLER','BUSDUCT','COUPLE-AN');


-- =====================================================================================================
-- (a) KASUS PP-ESC.P1 / WO 111 NOVOTEL BATAM / komponen LINE
-- =====================================================================================================
-- (a0) Identitas panel. HARAPAN: tepat 1 baris dengan cocok_nama = true. Panel lain di WO yang sama ikut tampil
--      (untuk dugaan "salah panel"). Catat id-nya untuk CTE target di bawah.
select (upper(regexp_replace(p.nama, '\s', '', 'g')) = 'PP-ESC.P1') as cocok_nama,
       p.id, p.nama, p.tipe, p.no_pnl, p.wo_id, w.wo, w.proyek, w.is_archived, p.deleted_at,
       p.created_at, p.updated_at, p.updated_by,
       (p.checklist::jsonb) ? 'LINE'      as checklist_punya_line,
       p.busbar_progress::jsonb -> 'LINE' as legacy_line,
       (select array_agg(k order by k) from jsonb_object_keys(
          case when jsonb_typeof(p.busbar_progress::jsonb) = 'object' then p.busbar_progress::jsonb else '{}'::jsonb end) k) as legacy_keys
from panels p
join work_orders w on w.id = p.wo_id
where w.wo ilike '%111%' and w.proyek ilike '%NOVOTEL%'
order by cocok_nama desc, w.wo, p.nama;

-- (a0b) Bila tidak ketemu di panels (sudah diarsip). Periksa wo_number_snapshot karena tidak difilter WO.
select pa.id, pa.nama, pa.tipe, pa.wo_id, pa.wo_number_snapshot, pa.proyek_snapshot,
       pa.checklist::jsonb -> 'LINE' as checklist_line, pa.busbar_progress::jsonb -> 'LINE' as legacy_line
from panels_archived pa
where upper(regexp_replace(pa.nama, '\s', '', 'g')) = 'PP-ESC.P1';


-- Untuk (a1)-(a7): GANTI 0 di "select 0 as id" dengan id panel dari (a0). Semua blok menampilkan panel_id.
-- (a1) Isi checklist LINE + busbarTahap per tahap.
with target as (select 0 as id)
select p.id as panel_id, p.nama, p.tipe,
       p.checklist::jsonb -> 'LINE' -> 'busbarTahap'                as busbar_tahap,
       p.checklist::jsonb -> 'LINE' -> 'progress' -> 'BUSBAR'       as progress_busbar,
       p.checklist::jsonb -> 'LINE' -> 'progressByDate' -> 'BUSBAR' as progress_by_date,
       jsonb_array_length(case when jsonb_typeof(p.checklist::jsonb -> 'LINE' -> 'history' -> 'BUSBAR') = 'array'
                               then p.checklist::jsonb -> 'LINE' -> 'history' -> 'BUSBAR' else '[]'::jsonb end) as n_history,
       p.checklist::jsonb -> 'LINE'                                 as checklist_line_utuh
from panels p where p.id in (select id from target);

-- (a2) history.BUSBAR LINE (ts, pct, shift, tanggal) - kapan persen ditulis.
with target as (select 0 as id)
select p.id as panel_id, e ->> 'ts' as ts, e ->> 'tanggal' as tanggal, e ->> 'pct' as pct, e ->> 'shift' as shift, e as entri
from panels p
cross join lateral jsonb_array_elements(case when jsonb_typeof(p.checklist::jsonb -> 'LINE' -> 'history' -> 'BUSBAR') = 'array'
                                             then p.checklist::jsonb -> 'LINE' -> 'history' -> 'BUSBAR' else '[]'::jsonb end) e
where p.id in (select id from target)
order by coalesce(e ->> 'ts', e ->> 'tanggal');

-- (a3) progress_checkpoint_log (siapa = pekerja_nama, kapan = ts/tanggal). Ditulis aplikasi operator saat klik
--      persen / Simpan tahap BUSBAR. Lalu versi arsipnya.
with target as (select 0 as id)
select l.* from progress_checkpoint_log l
where l.panel_id in (select id from target) and l.proses = 'BUSBAR' and l.kode_komponen = 'LINE'
order by l.ts;

with target as (select 0 as id)
select l.* from progress_checkpoint_log_archived l
where l.panel_id in (select id from target) and l.proses = 'BUSBAR' and l.kode_komponen = 'LINE'
order by l.ts;

-- (a4) Timer BUSBAR LINE: live, arsip, dibatalkan (+ nama pekerja). Kolom t.progress butuh (0.1) = 1 baris;
--      bila tidak ada, hapus t.progress dari daftar kolom.
with target as (select 0 as id)
select t.panel_id, t.id, t.tanggal, t.tahap, t.mulai, t.selesai, t.durasi_menit, t.progress, t.created_at,
       t.pekerja_id, pk.nama as pekerja, pk.divisi
from fcs_timer_kerja t left join pekerja pk on pk.id = t.pekerja_id
where t.panel_id in (select id from target) and t.proses = 'BUSBAR' and t.kode_komponen = 'LINE'
order by t.mulai;

with target as (select 0 as id)
select t.*, pk.nama as pekerja
from fcs_timer_kerja_archived t left join pekerja pk on pk.id = t.pekerja_id
where t.panel_id in (select id from target) and t.proses = 'BUSBAR' and t.kode_komponen = 'LINE'
order by t.mulai;

with target as (select 0 as id)
select b.*, pk.nama as pekerja
from fcs_timer_kerja_batal b left join pekerja pk on pk.id = b.pekerja_id
where b.panel_id in (select id from target) and b.proses = 'BUSBAR' and b.kode_komponen = 'LINE'
order by b.mulai;

-- (a5) component_process_progress BUSBAR (dual-write per tahap; updated_by/last_operator_nama = siapa terakhir).
with target as (select 0 as id)
select c.* from component_process_progress c
where c.panel_id in (select id from target) and c.proses = 'BUSBAR'
order by c.kode_komponen, c.tahap;

-- (a6) Jadwal BUSBAR di raw_schedule (TERMASUK baris terhapus): per tanggal, kode, jejak geser, pin manual.
with target as (select 0 as id)
select r.panel_id, r.id as raw_id, r.deleted_at, r.deleted_by, r.created_at, r.updated_at, r.updated_by,
       d.key as tanggal, d.value as kode_di_tanggal, (d.value ? 'LINE') as ada_line,
       r.busbar_jejak::jsonb -> d.key as jejak_tanggal_ini
from raw_schedule r
cross join lateral jsonb_each(case when jsonb_typeof(r.busbar_schedule::jsonb) = 'object' then r.busbar_schedule::jsonb else '{}'::jsonb end) d
where r.panel_id in (select id from target) and r.proses = 'BUSBAR'
order by r.id, d.key;

-- (a7) Tugas Rencana Harian (renhar) BUSBAR panel ini (termasuk bertanda terhapus). Catatan: hooks/useRenhar.ts
--      menghapus renhar PERMANEN, jadi tugas lama bisa sudah hilang dan tidak terlihat di sini.
with target as (select 0 as id)
select h.panel_id, h.id, h.tanggal, h.divisi, h.wp, h.komponen, h.komponen_released,
       h.pekerja_per_komponen::jsonb -> 'LINE' as pekerja_line,
       (jsonb_typeof(h.komponen::jsonb) = 'array' and h.komponen::jsonb ? 'LINE') as memuat_line,
       h.raw_id, h.created_at, h.updated_at, h.updated_by, h.deleted_at, h.deleted_by
from renhar h
where h.panel_id in (select id from target) and h.proses = 'BUSBAR'
order by h.tanggal, h.id;

-- (a8) activity_log yang menyebut panel ini (Raw Schedule, Distribusi, Penyesuaian Busbar, dsb), TERBARU dulu.
--      Catatan: ada fungsi delete_old_activity_logs - log lama bisa sudah terhapus.
select a.created_at, a.user_name, a.action, a.module, a.halaman, a.wo_number, a.proyek, a.panel, a.description
from activity_log a
where (a.panel ilike '%PP-ESC%' or a.description ilike '%PP-ESC%')
  and (a.proyek ilike '%NOVOTEL%' or a.wo_number ilike '%111%' or a.description ilike '%NOVOTEL%')
order by a.created_at desc
limit 300;

-- (a9) Dugaan "salah panel": panel lain di WO yang sama yang punya LINE (jadwal / progres) - cocokkan tanggalnya
--      dengan tanggal di (a2)-(a4). Ganti 0 dengan wo_id dari (a0).
with wo_target as (select 0 as wo_id)
select p.id, p.nama, p.tipe,
       p.checklist::jsonb -> 'LINE' -> 'busbarTahap'                as busbar_tahap_line,
       p.checklist::jsonb -> 'LINE' -> 'progressByDate' -> 'BUSBAR' as by_date_line,
       (select string_agg(d.key, ', ' order by d.key)
          from raw_schedule r
          cross join lateral jsonb_each(case when jsonb_typeof(r.busbar_schedule::jsonb) = 'object' then r.busbar_schedule::jsonb else '{}'::jsonb end) d
         where r.panel_id = p.id and r.proses = 'BUSBAR' and r.deleted_at is null
           and jsonb_typeof(d.value) = 'array' and d.value ? 'LINE') as tanggal_jadwal_line
from panels p
where p.wo_id in (select wo_id from wo_target) and p.deleted_at is null
order by p.nama;


-- =====================================================================================================
-- (b) POLA UMUM: kode BUSBAR yang punya progres/data TANPA jadwal (panel & WO live).
--     terjadwal = ada di busbar_schedule tanggal mana pun pada baris raw_schedule BUSBAR yang tidak terhapus.
--     di_renhar = pernah ada di renhar BUSBAR panel ini (termasuk bertanda terhapus; yang dihapus permanen tak terlihat).
--     di_master = kode ada di daftar master tipe (BUSBAR_KOMPONEN). false = tidak mungkin berasal dari template.
-- (b2) TOTAL dulu: ganti SELECT terakhir dengan blok "(b2)" di komentar paling bawah.
-- =====================================================================================================
with panel_live as materialized (
  select p.id, p.nama, p.tipe, p.checklist::jsonb as cl,
         case when jsonb_typeof(p.busbar_progress::jsonb) = 'object' then p.busbar_progress::jsonb else '{}'::jsonb end as legacy,
         w.wo, w.proyek
  from panels p join work_orders w on w.id = p.wo_id
  where p.deleted_at is null and w.deleted_at is null and coalesce(w.is_archived, false) = false
),
jadwal as materialized (
  select distinct r.panel_id, x as k
  from raw_schedule r
  cross join lateral jsonb_each(case when jsonb_typeof(r.busbar_schedule::jsonb) = 'object' then r.busbar_schedule::jsonb else '{}'::jsonb end) d
  cross join lateral jsonb_array_elements_text(case when jsonb_typeof(d.value) = 'array' then d.value else '[]'::jsonb end) x
  where r.proses = 'BUSBAR' and r.deleted_at is null
),
di_renhar as materialized (
  select distinct h.panel_id, x as k
  from renhar h
  cross join lateral jsonb_array_elements_text(case when jsonb_typeof(h.komponen::jsonb) = 'array' then h.komponen::jsonb else '[]'::jsonb end) x
  where h.proses = 'BUSBAR'
),
sel as materialized (
  select pl.id, pl.nama, pl.tipe, pl.wo, pl.proyek, kd.k, pl.cl -> kd.k as c, pl.legacy ->> kd.k as legacy_txt,
         kd.k = any(case when pl.tipe in ('WM_MS','WM_POLY') then array['LINE','INCOMING','OUTGOING','NETRAL','GROUND']
                         else array['H-BUS','INCOMING','OUTGOING','NETRAL','GROUND','COUPLER','BUSDUCT','COUPLE-AN'] end) as di_master
  from panel_live pl
  cross join unnest(array['H-BUS','LINE','INCOMING','OUTGOING','NETRAL','GROUND','COUPLER','BUSDUCT','COUPLE-AN']) kd(k)
),
nilai as (
  select s.*,
    case when jsonb_typeof(s.c -> 'history' -> 'BUSBAR') = 'array' then s.c -> 'history' -> 'BUSBAR' else '[]'::jsonb end as hist,
    case when jsonb_typeof(s.c -> 'progressByDate' -> 'BUSBAR') = 'object' then s.c -> 'progressByDate' -> 'BUSBAR' else '{}'::jsonb end as bydate,
    case when (s.c -> 'progress' ->> 'BUSBAR') ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' then (s.c -> 'progress' ->> 'BUSBAR')::numeric end as prog,
    case when s.legacy_txt ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' then s.legacy_txt::numeric end as legacy_num
  from sel s
),
hitung as (
  select n.*,
    (jsonb_array_length(n.hist) > 0 or n.bydate <> '{}'::jsonb or coalesce(n.prog, 0) > 0) as punya_data,
    greatest(
      coalesce((select case when (e ->> 'pct') ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' then (e ->> 'pct')::numeric end
                  from jsonb_array_elements(n.hist) e order by coalesce(e ->> 'ts', e ->> 'tanggal', '') desc limit 1), -1),
      coalesce((select case when d.value ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' then d.value::numeric end
                  from jsonb_each_text(n.bydate) d order by d.key desc limit 1), n.prog, 0)) as pct_checklist
  from nilai n
),
temuan as (
  select h.*,
         case when h.pct_checklist > 0 then h.pct_checklist when coalesce(h.legacy_num, 0) > 0 then h.legacy_num else 0 end as pct,
         (r.panel_id is not null) as pernah_renhar
  from hitung h
  left join jadwal j on j.panel_id = h.id and j.k = h.k
  left join di_renhar r on r.panel_id = h.id and r.k = h.k
  where (h.punya_data or coalesce(h.legacy_num, 0) > 0) and j.panel_id is null
)
-- (b1) per WO/panel
select wo, proyek, nama as panel, id as panel_id, tipe,
       count(*) as jumlah_kode_tanpa_jadwal,
       string_agg(k || ' ' || round(pct) || '%'
                    || case when not di_master then ' [bukan master]' else '' end
                    || case when pernah_renhar then ' [pernah di renhar]' else ' [tak ada di renhar]' end, ', ' order by k) as contoh
from temuan
group by wo, proyek, nama, id, tipe
order by wo, nama
limit 500;
-- (b2) TOTAL - ganti SELECT (b1) di atas dengan:
--   select count(distinct id) as panel, count(*) as kode,
--          count(*) filter (where not di_master)     as kode_bukan_master,
--          count(*) filter (where not pernah_renhar) as kode_tanpa_renhar,
--          count(*) filter (where pct = 0)           as kode_data_0persen
--   from temuan;


-- =====================================================================================================
-- (c) PANEL YANG DITAHAN BUSBAR: daftar admin versi Detail Progress punya kode < 100%.
--     pct_busbar_detail  = rata-rata versi Detail Progress / Task Monitoring (pakai rawData: kode terjadwal ikut 0%).
--     pct_busbar_summary = rata-rata versi Manajemen WO / Summary / Aktivitas Panel (tanpa rawData: hanya kode ber-data).
--     Kategori kode < 100: terjadwal_belum_disentuh | data_0persen (ada entri tapi 0, mis. dibatalkan) | sebagian.
--     Urutan: panel yang QC TEST & PACKING sudah selesai (paling jelas "tertahan") di atas.
--     Kasus PP-BR (WO 26.104 FAIRFIELD MERAUKE): tambahkan sementara  and w.wo ilike '%26.104%'  di panel_live.
-- =====================================================================================================
with panel_live as materialized (
  select p.id, p.nama, p.tipe, p.checklist::jsonb as cl,
         case when jsonb_typeof(p.busbar_progress::jsonb) = 'object' then p.busbar_progress::jsonb else '{}'::jsonb end as legacy,
         coalesce(p.qc_checklist::jsonb -> '_global' ->> 'status', 'to_do') = 'complete' as qc_selesai,
         coalesce(p.packing_done, false) as packing_selesai, w.wo, w.proyek
  from panels p join work_orders w on w.id = p.wo_id
  where p.deleted_at is null and w.deleted_at is null and coalesce(w.is_archived, false) = false
),
jadwal as materialized (
  select distinct r.panel_id, x as k
  from raw_schedule r
  cross join lateral jsonb_each(case when jsonb_typeof(r.busbar_schedule::jsonb) = 'object' then r.busbar_schedule::jsonb else '{}'::jsonb end) d
  cross join lateral jsonb_array_elements_text(case when jsonb_typeof(d.value) = 'array' then d.value else '[]'::jsonb end) x
  where r.proses = 'BUSBAR' and r.deleted_at is null
),
sel as materialized (
  select pl.id, pl.nama, pl.tipe, pl.wo, pl.proyek, pl.qc_selesai, pl.packing_selesai, kd.k,
         pl.cl -> kd.k as c, pl.legacy ->> kd.k as legacy_txt,
         kd.k = any(case when pl.tipe in ('WM_MS','WM_POLY') then array['LINE','INCOMING','OUTGOING','NETRAL','GROUND']
                         else array['H-BUS','INCOMING','OUTGOING','NETRAL','GROUND','COUPLER','BUSDUCT','COUPLE-AN'] end) as di_master
  from panel_live pl
  cross join unnest(array['H-BUS','LINE','INCOMING','OUTGOING','NETRAL','GROUND','COUPLER','BUSDUCT','COUPLE-AN']) kd(k)
),
nilai as (
  select s.*,
    case when jsonb_typeof(s.c -> 'history' -> 'BUSBAR') = 'array' then s.c -> 'history' -> 'BUSBAR' else '[]'::jsonb end as hist,
    case when jsonb_typeof(s.c -> 'progressByDate' -> 'BUSBAR') = 'object' then s.c -> 'progressByDate' -> 'BUSBAR' else '{}'::jsonb end as bydate,
    case when (s.c -> 'progress' ->> 'BUSBAR') ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' then (s.c -> 'progress' ->> 'BUSBAR')::numeric end as prog,
    case when s.legacy_txt ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' then s.legacy_txt::numeric end as legacy_num
  from sel s
),
hitung as (
  select n.*,
    (jsonb_array_length(n.hist) > 0 or n.bydate <> '{}'::jsonb or coalesce(n.prog, 0) > 0) as punya_data,
    greatest(
      coalesce((select case when (e ->> 'pct') ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' then (e ->> 'pct')::numeric end
                  from jsonb_array_elements(n.hist) e order by coalesce(e ->> 'ts', e ->> 'tanggal', '') desc limit 1), -1),
      coalesce((select case when d.value ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' then d.value::numeric end
                  from jsonb_each_text(n.bydate) d order by d.key desc limit 1), n.prog, 0)) as pct_checklist
  from nilai n
),
per_kode as (
  select h.*,
    case when h.pct_checklist > 0 then h.pct_checklist when coalesce(h.legacy_num, 0) > 0 then h.legacy_num else 0 end as pct,
    (j.panel_id is not null) as terjadwal
  from hitung h
  left join jadwal j on j.panel_id = h.id and j.k = h.k
),
daftar as (
  select pk.*,
    (pk.terjadwal or (pk.di_master and pk.punya_data) or coalesce(pk.legacy_num, 0) > 0) as di_daftar_detail,
    ((pk.di_master and pk.punya_data) or coalesce(pk.legacy_num, 0) > 0)                as di_daftar_summary
  from per_kode pk
)
select wo, proyek, nama as panel, id as panel_id, tipe, qc_selesai, packing_selesai,
       round(avg(pct) filter (where di_daftar_detail))  as pct_busbar_detail,
       round(avg(pct) filter (where di_daftar_summary)) as pct_busbar_summary,
       string_agg(k || ' ' || round(pct) || '%', ', ' order by k) filter (where di_daftar_detail and pct >= 100) as kode_100,
       string_agg(k || ' ' || round(pct) || '% '
                  || case when not punya_data and coalesce(legacy_num, 0) <= 0 then 'terjadwal_belum_disentuh'
                          when pct = 0 then 'data_0persen' else 'sebagian' end
                  || case when not di_master then ' [bukan master]' else '' end, ', ' order by k)
         filter (where di_daftar_detail and pct < 100) as kode_kurang_100
from daftar
group by wo, proyek, nama, id, tipe, qc_selesai, packing_selesai
having bool_or(di_daftar_detail and pct < 100)
order by (qc_selesai and packing_selesai) desc, bool_or(di_daftar_detail and pct >= 100) desc, wo, nama
limit 500;
