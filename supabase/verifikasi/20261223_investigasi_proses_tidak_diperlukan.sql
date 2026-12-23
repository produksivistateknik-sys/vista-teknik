-- INVESTIGASI BACA-SAJA: "PROSES TIDAK DIPERLUKAN PER PANEL" (23 Des 2026) - DRAF, BELUM DIJALANKAN.
-- Semua blok SELECT saja (tanpa INSERT/UPDATE/DELETE/DDL). Jalankan per blok di SQL Editor.
-- Penanda proyek MBS: ganti pola '%MBS%' bila nama proyek/WO berbeda (cek blok 0 dulu).
-- Kolom: panels(id,nama,tipe,wo_id,checklist,deleted_at), work_orders(id,wo,proyek,deleted_at),
--   raw_schedule(panel_id,proses,schedule,bobot_komponen,deleted_at), renhar(panel_id,proses,tanggal,komponen,deleted_at),
--   bom_proses_relevan(tipe_panel,kode_komponen,jenis_pekerjaan), fcs_timer_kerja(panel_id,kode_komponen,proses,mulai,selesai),
--   component_process_progress(panel_id,kode_komponen,proses,status,progress_pct).

-- (0) WO/proyek yang cocok pola MBS (pastikan pola benar sebelum blok lain).
select w.id as wo_id, w.wo, w.proyek, w.target, w.is_archived, w.deleted_at,
       (select count(*) from public.panels p where p.wo_id = w.id and p.deleted_at is null) as jumlah_panel
from public.work_orders w
where (w.proyek ilike '%MBS%' or w.wo ilike '%MBS%')
order by w.id;

-- (1) Panel MBS: jenis panel, komponen aktif (qty>0), dan berapa yang RELEVAN ke WIRING menurut bom_proses_relevan (per JENIS, bukan per panel).
with pm as (
  select p.id, p.nama, p.tipe, w.wo, w.proyek, p.checklist::jsonb as cl
  from public.panels p join public.work_orders w on w.id = p.wo_id
  where p.deleted_at is null and w.deleted_at is null and (w.proyek ilike '%MBS%' or w.wo ilike '%MBS%')
), aktif as (
  select pm.id, c.key as kode from pm, jsonb_each(pm.cl) c
  where jsonb_typeof(c.value) = 'object' and coalesce((c.value->>'qty')::numeric, 0) > 0
)
select pm.id, pm.nama, pm.tipe, pm.wo, pm.proyek,
       (select count(*) from aktif a where a.id = pm.id) as komponen_aktif,
       (select count(*) from aktif a where a.id = pm.id and exists (select 1 from public.bom_proses_relevan r
           where r.tipe_panel = pm.tipe and r.kode_komponen = a.kode and r.jenis_pekerjaan = 'WIRING CONTROL')) as relevan_wiring_control,
       (select count(*) from aktif a where a.id = pm.id and exists (select 1 from public.bom_proses_relevan r
           where r.tipe_panel = pm.tipe and r.kode_komponen = a.kode and r.jenis_pekerjaan = 'WIRING POWER')) as relevan_wiring_power,
       (select count(*) from aktif a where a.id = pm.id and not exists (select 1 from public.bom_proses_relevan r
           where r.tipe_panel = pm.tipe and r.kode_komponen = a.kode)) as aktif_tanpa_mapping   -- jatuh ke KOMPONEN_PROSES_MAP di admin
from pm order by pm.proyek, pm.id;

-- (2) Progres WIRING per kode panel MBS (checklist[kode].progress) + baris ccp (sumber realtime) - satu baris per panel x kode x proses.
with pm as (
  select p.id, p.nama, p.tipe, p.checklist::jsonb as cl
  from public.panels p join public.work_orders w on w.id = p.wo_id
  where p.deleted_at is null and w.deleted_at is null and (w.proyek ilike '%MBS%' or w.wo ilike '%MBS%')
)
select pm.id, pm.nama, pm.tipe, c.key as kode, pr.proses,
       (c.value->>'qty') as qty,
       c.value->'progress'->>pr.proses as progres_checklist,
       jsonb_typeof(c.value->'progressByDate'->pr.proses) is not null as ada_progress_by_date,
       ccp.status as ccp_status, ccp.progress_pct as ccp_pct
from pm cross join jsonb_each(pm.cl) c
cross join (values ('WIRING CONTROL'), ('WIRING POWER')) pr(proses)
left join public.component_process_progress ccp
  on ccp.panel_id = pm.id and ccp.kode_komponen = c.key and ccp.proses = pr.proses and ccp.tahap is null
where jsonb_typeof(c.value) = 'object'
  and (c.value->'progress' ? pr.proses or ccp.panel_id is not null)
order by pm.id, c.key, pr.proses;

-- (3) Jadwal WIRING panel MBS di raw_schedule: rentang tanggal, jumlah kode live (tanpa token __wiring_ & jejak digeserKe), bobot.
with pm as (
  select p.id, p.nama from public.panels p join public.work_orders w on w.id = p.wo_id
  where p.deleted_at is null and w.deleted_at is null and (w.proyek ilike '%MBS%' or w.wo ilike '%MBS%')
), sel as (
  select r.id as raw_id, r.panel_id, r.proses, d.key as tanggal, e.value as entri
  from public.raw_schedule r join pm on pm.id = r.panel_id
  cross join jsonb_each(coalesce(r.schedule::jsonb, '{}'::jsonb)) d
  cross join jsonb_array_elements(case when jsonb_typeof(d.value) = 'array' then d.value else '[]'::jsonb end) e
  where r.deleted_at is null and r.proses in ('WIRING CONTROL', 'WIRING POWER')
)
select s.panel_id, pm.nama, s.proses, s.raw_id, min(s.tanggal) as tgl_awal, max(s.tanggal) as tgl_akhir,
       count(distinct s.tanggal) as jumlah_tanggal,
       count(distinct k.kode) filter (where k.kode not like '\_\_wiring\_%' and not coalesce((s.entri->'digeserKe') ? k.kode, false)) as kode_live
from sel s join pm on pm.id = s.panel_id
cross join lateral jsonb_array_elements_text(coalesce(s.entri->'komponen', '[]'::jsonb)) k(kode)
group by s.panel_id, pm.nama, s.proses, s.raw_id
order by s.panel_id, s.proses;

-- (3b) Baris raw_schedule WIRING panel MBS yang kosong (skeleton saja / tidak pernah dijadwal).
select r.id, r.panel_id, r.proses, r.schedule::text = '{}' as schedule_kosong, r.bobot_komponen
from public.raw_schedule r
join public.panels p on p.id = r.panel_id join public.work_orders w on w.id = p.wo_id
where r.deleted_at is null and p.deleted_at is null and r.proses in ('WIRING CONTROL', 'WIRING POWER')
  and (w.proyek ilike '%MBS%' or w.wo ilike '%MBS%')
order by r.panel_id, r.proses;

-- (4) Renhar WIRING panel MBS (tugas yang pernah/akan terbit ke HP operator).
select h.tanggal, h.panel_id, h.panel, h.proses, h.komponen, h.komponen_released, h.carry_over
from public.renhar h
join public.panels p on p.id = h.panel_id join public.work_orders w on w.id = p.wo_id
where h.deleted_at is null and h.proses in ('WIRING CONTROL', 'WIRING POWER')
  and (w.proyek ilike '%MBS%' or w.wo ilike '%MBS%')
order by h.tanggal desc, h.panel_id
limit 500;

-- (5) Timer WIRING panel MBS (pernah dikerjakan? masih jalan?).
select t.panel_id, t.kode_komponen, t.proses, count(*) as jumlah_timer, count(*) filter (where t.selesai is null) as masih_jalan,
       min(t.mulai) as pertama, max(t.mulai) as terakhir
from public.fcs_timer_kerja t
join public.panels p on p.id = t.panel_id join public.work_orders w on w.id = p.wo_id
where t.proses in ('WIRING CONTROL', 'WIRING POWER') and (w.proyek ilike '%MBS%' or w.wo ilike '%MBS%')
group by t.panel_id, t.kode_komponen, t.proses
order by t.panel_id, t.kode_komponen;

-- (6) Jejak "akal-akalan" yang mungkin dipakai sekarang utk panel tanpa wiring: koreksi progres / aktivitas wiring manual.
select a.created_at, a.user_name, a.action, a.panel, a.proyek, left(a.description, 300) as deskripsi
from public.activity_log a
where (a.proyek ilike '%MBS%' or a.wo_number ilike '%MBS%')
  and (a.description ilike '%WIRING%' or a.action ilike '%KOREKSI%' or a.description ilike '%qty%')
order by a.created_at desc
limit 300;

-- (7) BUSBAR panel MBS: kode di jadwal busbar & kode yang punya progres (untuk kasus "hanya GROUND/NETRAL").
select r.panel_id, p.nama, p.tipe, d.key as tanggal, d.value as kode_dijadwal
from public.raw_schedule r join public.panels p on p.id = r.panel_id join public.work_orders w on w.id = p.wo_id
cross join jsonb_each(coalesce(r.busbar_schedule::jsonb, '{}'::jsonb)) d
where r.deleted_at is null and p.deleted_at is null and r.proses = 'BUSBAR' and (w.proyek ilike '%MBS%' or w.wo ilike '%MBS%')
order by r.panel_id, d.key;

-- (8) Gambaran umum: per JENIS panel, apakah bom_proses_relevan punya baris WIRING sama sekali (wiring "tidak berlaku" per jenis).
select m.tipe_panel, m.label,
       count(*) filter (where r.jenis_pekerjaan = 'WIRING CONTROL') as baris_wc,
       count(*) filter (where r.jenis_pekerjaan = 'WIRING POWER')   as baris_wp,
       (select count(*) from public.panels p where p.tipe = m.tipe_panel and p.deleted_at is null) as panel_aktif
from public.panel_type_meta m left join public.bom_proses_relevan r on r.tipe_panel = m.tipe_panel
group by m.tipe_panel, m.label order by m.tipe_panel;

-- (9) Kondisi tabel tahap 1 & kolom lama: panel_komponen_status harus kosong; panels.komponen_status (kolom lama) dipakai?
select to_regclass('public.panel_komponen_status') as tabel_status,
       to_regprocedure('public.tandai_komponen_tidak_diperlukan(jsonb,bigint,text,text,text,text)') as rpc_tandai;
-- Jalankan baris di bawah HANYA bila tabel_status di atas tidak null:
-- select count(*) as baris_status from public.panel_komponen_status;
select count(*) filter (where komponen_status is not null and komponen_status::text not in ('{}', 'null', '[]')) as panel_berisi_komponen_status
from public.panels;
