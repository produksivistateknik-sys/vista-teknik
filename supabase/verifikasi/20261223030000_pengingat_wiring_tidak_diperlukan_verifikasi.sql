-- VERIFIKASI 20261223030000_pengingat_wiring_tidak_diperlukan.sql - HANYA SELECT (DRAF). Jalankan per blok.

-- (0) PRA-CEK. Harapan: tabel_status terisi; v_rakit & f_rakit true; v_baru & f_baru false; v_opsi null; prasyarat RPC/CHECK true.
-- Jumlah pengingat tampil dicatat utk dibandingkan dgn blok (3).
select pg_get_viewdef('public.wiring_pengingat_v'::regclass) ilike '%masuk_rakit%' as v_rakit,
       pg_get_viewdef('public.wiring_pengingat_v'::regclass) ilike '%panel_komponen_status%' as v_baru,
       pg_get_functiondef('public.wiring_pengingat_pindai(boolean)'::regprocedure) ilike '%masuk_rakit%' as f_rakit,
       pg_get_functiondef('public.wiring_pengingat_pindai(boolean)'::regprocedure) ilike '%panel_komponen_status%' as f_baru,
       (select reloptions from pg_class where oid = 'public.wiring_pengingat_v'::regclass) as v_opsi,
       to_regprocedure('public._pks_boleh_semua(text)') is not null as rpc_bintang,
       exists (select 1 from pg_constraint where conname = 'panel_komponen_status_semua_proses') as cek_bintang;
-- grant view (harap anon & authenticated SELECT - CREATE OR REPLACE mempertahankannya)
select grantee, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name = 'wiring_pengingat_v' order by 1, 2;
select to_regclass('public.panel_komponen_status') as tabel_status,
       (select count(*) from public.wiring_pengingat_v) as pengingat_tampil,
       (select count(*) from public.wiring_pengingat) as pengingat_semua;

-- (1) Tanda '*' WIRING aktif saat ini (tanpa tanda = migrasi tidak mengubah hasil apa pun).
select s.panel_id, s.proses, s.status, s.oleh, s.waktu
from public.panel_komponen_status s
where s.kode_komponen = '*' and s.proses in ('WIRING CONTROL', 'WIRING POWER') and s.dibatalkan_waktu is null
order by s.panel_id, s.proses;

-- (2) Pengingat TAMPIL (view lama) yang akan DISEMBUNYIKAN view baru (panel bertanda '*' tanpa sisa proses wiring tak bertanda).
-- Harapan tanpa tanda: 0. Saringan WO aktif + ambang progres sama dgn view lama (peninjau P2). Hitungan tanpa limit: blok (2b).
select g.id, g.panel_id, g.kode_komponen, g.jenis, g.nama_panel, g.proyek
from public.wiring_pengingat g
join public.panels p on p.id = g.panel_id
join public.work_orders w on w.id = p.wo_id and coalesce(w.is_archived, false) = false and w.deleted_at is null
where not g.baseline
  and case g.jenis when 'selesai_finishing' then public._angka_progres(p.checklist->g.kode_komponen->'progress'->>'FINISHING') >= 100
                   when 'masuk_rakit' then public._angka_progres(p.checklist->g.kode_komponen->'progress'->>'RAKIT') > 0
                   else public._angka_progres(p.checklist->g.kode_komponen->'progress'->>'PAINTING') > 0 end
  and exists (select 1 from public.panel_komponen_status s0 where s0.panel_id = p.id and s0.kode_komponen = '*'
                and s0.proses in ('WIRING CONTROL', 'WIRING POWER') and s0.dibatalkan_waktu is null)
  and not exists (select 1 from jsonb_each(case when jsonb_typeof(p.checklist) = 'object' then p.checklist else '{}'::jsonb end) k(kode, isi)
                  join public.bom_proses_relevan r on r.tipe_panel = p.tipe and r.kode_komponen = k.kode
                       and r.jenis_pekerjaan in ('WIRING CONTROL', 'WIRING POWER')
                  where jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
                    and not exists (select 1 from public.panel_komponen_status s where s.panel_id = p.id
                                      and s.proses = r.jenis_pekerjaan and s.kode_komponen = '*' and s.dibatalkan_waktu is null))
order by g.panel_id, g.id
limit 200;
-- (2b) jumlah semua baris blok (2) tanpa limit: jalankan ulang blok (2) sebagai  select count(*) from ( <blok 2 tanpa order/limit> ) x;

-- (3) PASCA. Harapan: definisi baru terpasang (true, true); pengingat_tampil = blok (0) dikurangi jumlah blok (2b)
--     (selisih kecil wajar bila operator menyimpan progres / cron mencatat baris di antara kedua pemeriksaan).
select pg_get_functiondef('public.wiring_pengingat_pindai(boolean)'::regprocedure) ilike '%panel_komponen_status%' as fungsi_baru,
       pg_get_viewdef('public.wiring_pengingat_v'::regclass) ilike '%panel_komponen_status%' as view_baru,
       (select count(*) from public.wiring_pengingat_v) as pengingat_tampil;

-- (4) Jadwal pg_cron pemindai tidak berubah (berkas ini tidak menyentuh cron). Harapan: 1 baris aktif seperti sebelumnya.
select jobid, jobname, schedule, active from cron.job where command ilike '%wiring_pengingat_pindai%';
