-- VERIFIKASI 20261223030000_pengingat_wiring_tidak_diperlukan.sql - HANYA SELECT (DRAF). Jalankan per blok.

-- (0) PRA-CEK. Harapan: tabel_status terisi; jumlah pengingat tampil dicatat utk dibandingkan dgn blok (3).
select to_regclass('public.panel_komponen_status') as tabel_status,
       (select count(*) from public.wiring_pengingat_v) as pengingat_tampil,
       (select count(*) from public.wiring_pengingat) as pengingat_semua;

-- (1) Tanda '*' WIRING aktif saat ini (tanpa tanda = migrasi tidak mengubah hasil apa pun).
select s.panel_id, s.proses, s.status, s.oleh, s.waktu
from public.panel_komponen_status s
where s.kode_komponen = '*' and s.proses in ('WIRING CONTROL', 'WIRING POWER') and s.dibatalkan_waktu is null
order by s.panel_id, s.proses;

-- (2) Pengingat yang akan DISEMBUNYIKAN view baru (panel bertanda '*' tanpa sisa proses wiring tak bertanda). Harapan tanpa tanda: 0.
select g.id, g.panel_id, g.kode_komponen, g.jenis, g.nama_panel, g.proyek
from public.wiring_pengingat g
join public.panels p on p.id = g.panel_id
where not g.baseline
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

-- (3) PASCA. Harapan: definisi baru terpasang (true, true); pengingat_tampil = blok (0) dikurangi jumlah blok (2).
select pg_get_functiondef('public.wiring_pengingat_pindai(boolean)'::regprocedure) ilike '%panel_komponen_status%' as fungsi_baru,
       pg_get_viewdef('public.wiring_pengingat_v'::regclass) ilike '%panel_komponen_status%' as view_baru,
       (select count(*) from public.wiring_pengingat_v) as pengingat_tampil;

-- (4) Jadwal pg_cron pemindai tidak berubah (berkas ini tidak menyentuh cron). Harapan: 1 baris aktif seperti sebelumnya.
select jobid, jobname, schedule, active from cron.job where command ilike '%wiring_pengingat_pindai%';
