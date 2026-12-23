-- VERIFIKASI 20261223020000_komponen_status_cek_semua.sql - HANYA SELECT (DRAF). Jalankan per blok.

-- (0) PRA-CEK (sebelum migrasi). Harapan: tabel ada; baris_semua = 0; langgar = 0; blok (1) = 0 baris.
select to_regclass('public.panel_komponen_status') as tabel,
       (select count(*) from public.panel_komponen_status) as baris_semua,
       (select count(*) from public.panel_komponen_status
         where kode_komponen = '*' and proses not in ('BUSBAR', 'WIRING CONTROL', 'WIRING POWER')) as langgar;

-- (1) Constraint '*' saja (tabel punya CHECK lain - disaring nama, peninjau P2).
--     Harapan sebelum migrasi: 0 baris. Sesudah: 1 baris, convalidated = true, definisi memuat 3 proses.
select conname, convalidated, pg_get_constraintdef(oid) as definisi
from pg_constraint
where conrelid = 'public.panel_komponen_status'::regclass and conname = 'panel_komponen_status_semua_proses';

-- (2) Komentar tabel menyebut '*'. Harapan: true.
select obj_description('public.panel_komponen_status'::regclass, 'pg_class') ilike '%seluruh proses%' as komentar_baru;

-- (3) Daftar proses CHECK sama dgn _pks_boleh_semua (bila RPC sudah dijalankan). Harapan: 0 baris berbeda.
--     (fungsi dicabut dari anon - jalankan sebagai pemilik di SQL Editor; lewati bila RPC belum ada)
select x.proses, public._pks_boleh_semua(x.proses) as rpc_boleh,
       x.proses in ('BUSBAR', 'WIRING CONTROL', 'WIRING POWER') as check_boleh
from (values ('POTONG'), ('BENDING'), ('STEL'), ('FINISHING'), ('RENDAM'), ('PAINTING'), ('RAKIT'), ('PASANG KOMPONEN'),
             ('BUSBAR'), ('WIRING CONTROL'), ('WIRING POWER'), ('QC TEST'), ('PACKING'), ('NAMEPLATE'), ('YELLOWMARK')) x(proses)
where public._pks_boleh_semua(x.proses) is distinct from (x.proses in ('BUSBAR', 'WIRING CONTROL', 'WIRING POWER'));
