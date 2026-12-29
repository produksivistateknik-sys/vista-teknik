-- VERIFIKASI 20261229010000_komponen_status_cek_wiring.sql - HANYA SELECT (DRAF). Jalankan per blok (satu blok = satu pernyataan).
-- Panel contoh = panel AKTIF (tabel panels, WO tidak diarsip/dihapus) dgn id terbesar yang punya komponen relevan WIRING CONTROL
-- (bom_proses_relevan) ber-qty > 0. Panel arsip TIDAK dipakai. Tidak ada blok yang menulis data (pratinjau = fungsi STABLE).

-- (0) Definisi & hak akses _pks_cek. Harapan SEBELUM migrasi: versi_a3a = false, tahap1 = true.
--     SESUDAH: versi_a3a = true, tahap1 = true (cabang BUSBAR tetap memuat kalimat lama), definer = false, stabil = 's',
--     anon = false, authenticated = false.
select pg_get_functiondef(p.oid) ilike '%bom_proses_relevan%' as versi_a3a,
       pg_get_functiondef(p.oid) ilike '%hanya bisa ditandai seluruhnya%' as tahap1,
       p.prosecdef as definer, p.provolatile as stabil, p.proconfig,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated
from pg_proc p where p.oid = 'public._pks_cek(bigint, text, text, boolean)'::regprocedure;

-- (1) Panel contoh + SEMUA komponen relevan WIRING CONTROL / WIRING POWER-nya. Harapan: >= 1 baris; qty > 0 di tiap baris.
--     Catat panel_id & satu kode WIRING CONTROL utk dibandingkan dgn blok (2)-(4).
with contoh as (
  select p.id from public.panels p
  join public.work_orders w on w.id = p.wo_id and coalesce(w.is_archived, false) = false and w.deleted_at is null
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
  join public.bom_proses_relevan r on r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL'
  where p.deleted_at is null and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
  order by p.id desc limit 1)
select p.id as panel_id, btrim(p.nama) as panel, p.tipe, r.jenis_pekerjaan as proses, k.kode,
       k.isi->>'qty' as qty, k.isi->'progress'->>r.jenis_pekerjaan as progres
from contoh c join public.panels p on p.id = c.id
cross join lateral jsonb_each(p.checklist::jsonb) k(kode, isi)
join public.bom_proses_relevan r on r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan in ('WIRING CONTROL', 'WIRING POWER')
where jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
order by r.jenis_pekerjaan, k.kode;

-- (2) Pratinjau MENERIMA kode relevan (SESUDAH migrasi). Harapan: 1 baris, hasil = 'akan_ditandai' (atau 'sudah_ditandai' /
--     'tercakup_seluruh_proses' bila panel itu sudah bertanda), panel = nama panel blok (1), tanpa galat.
--     SEBELUM migrasi: galat 22023 "Kode ... bukan kode WIRING CONTROL resmi (proses ini hanya bisa ditandai seluruhnya)."
--     Akun = admin aktif pertama (username diambil lewat subquery, tidak ditulis di berkas).
with contoh as (
  select p.id, k.kode from public.panels p
  join public.work_orders w on w.id = p.wo_id and coalesce(w.is_archived, false) = false and w.deleted_at is null
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
  join public.bom_proses_relevan r on r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL'
  where p.deleted_at is null and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
  order by p.id desc, k.kode limit 1)
select c.id as panel_id, c.kode,
       h->>'hasil' as hasil, h->>'panel' as panel, h->>'status_dipakai' as status_dipakai, h->'timer_ids' as timer_ids
from contoh c
cross join lateral (select public.pratinjau_tandai_komponen(
  jsonb_build_object('admin', (select a.username from public.admins a
     where a.is_active is true and a.divisi = 'admin' and nullif(btrim(a.username), '') is not null order by a.id limit 1)),
  c.id, c.kode, 'WIRING CONTROL') as h) x;

-- (3) Pratinjau MENOLAK kode yang tidak relevan WIRING CONTROL utk panel contoh (kode checklist ber-qty > 0 tanpa baris
--     bom_proses_relevan WIRING CONTROL; bila tidak ada, kode buatan '__TIDAK_RELEVAN__').
--     Harapan: GALAT 22023 "Komponen <kode> tidak relevan untuk WIRING CONTROL pada panel <nama> (jenis <tipe>): tidak ada di
--     bom_proses_relevan." - galat inilah hasil yang benar (tidak ada baris yang tampil).
with contoh as (
  select p.id, p.tipe, p.checklist::jsonb as cl from public.panels p
  join public.work_orders w on w.id = p.wo_id and coalesce(w.is_archived, false) = false and w.deleted_at is null
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
  join public.bom_proses_relevan r on r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL'
  where p.deleted_at is null and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
  order by p.id desc limit 1)
select public.pratinjau_tandai_komponen(
  jsonb_build_object('admin', (select a.username from public.admins a
     where a.is_active is true and a.divisi = 'admin' and nullif(btrim(a.username), '') is not null order by a.id limit 1)),
  c.id,
  coalesce((select k.kode from jsonb_each(c.cl) k(kode, isi)
             where jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
               and not exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = c.tipe and r.kode_komponen = k.kode
                                 and r.jenis_pekerjaan = 'WIRING CONTROL')
             order by k.kode limit 1), '__TIDAK_RELEVAN__'),
  'WIRING CONTROL') as hasil
from contoh c;

-- (4) Jejak satu komponen wiring (kode blok 2). Harapan: 1 baris; jejak memuat progres, punya_data, ada_timer, ada_timer_jalan,
--     ada_checkpoint, seluruh_proses = false, kode_berjejak, ada_jejak. progres = nilai "progres" kode itu di blok (1);
--     ada_jejak = true bila progres > 0 / ada riwayat / timer / checkpoint, selain itu false. progres_legacy & tahap_maks = 0
--     (hanya BUSBAR).
with contoh as (
  select p.id, k.kode from public.panels p
  join public.work_orders w on w.id = p.wo_id and coalesce(w.is_archived, false) = false and w.deleted_at is null
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
  join public.bom_proses_relevan r on r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL'
  where p.deleted_at is null and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
  order by p.id desc, k.kode limit 1)
select c.id as panel_id, c.kode, public._pks_jejak(c.id, c.kode, 'WIRING CONTROL') as jejak
from contoh c;

-- (5) Cabang lama TIDAK berubah + jalur batal (langsung ke helper; jalankan sebagai pemilik di SQL Editor).
--     Harapan: 3 baris, kolom panel terisi nama panel contoh di ketiganya:
--       'seluruh WIRING CONTROL' ('*' diterima seperti sebelumnya), 'BUSBAR GROUND' (kode resmi BUSBAR diterima),
--       'batal kode relevan tanpa tanda' (p_boleh_arsip = true, lolos aturan relevansi -> RPC batal akan menjawab tidak_ada_tanda_aktif).
with contoh as (
  select p.id, k.kode from public.panels p
  join public.work_orders w on w.id = p.wo_id and coalesce(w.is_archived, false) = false and w.deleted_at is null
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
  join public.bom_proses_relevan r on r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL'
  where p.deleted_at is null and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
  order by p.id desc, k.kode limit 1)
select 'seluruh WIRING CONTROL' as kasus, (public._pks_cek(c.id, '*', 'WIRING CONTROL', false)).panel_nama as panel from contoh c
union all
select 'BUSBAR GROUND', (public._pks_cek(c.id, 'GROUND', 'BUSBAR', false)).panel_nama from contoh c
union all
select 'batal kode relevan tanpa tanda', (public._pks_cek(c.id, c.kode, 'WIRING CONTROL', true)).panel_nama from contoh c;

-- (6) Tanda per kode WIRING yang AKTIF (bukan '*'). Harapan segera setelah migrasi: 0 baris. Jalankan juga SEBELUM rollback:
--     baris yang ada harus dibatalkan dulu (rollback membuat kode WIRING tidak bisa dibatalkan lewat RPC).
select s.id, s.panel_id, s.kode_komponen, s.proses, s.status, s.oleh, s.waktu
from public.panel_komponen_status s
where s.proses in ('WIRING CONTROL', 'WIRING POWER') and s.kode_komponen <> '*' and s.dibatalkan_waktu is null
order by s.panel_id, s.proses, s.kode_komponen;

-- (7) Jumlah & hak akses 5 RPC + 7 helper tidak berubah. Harapan: 12 baris; helper (_pks_*): definer = false, anon = false,
--     authenticated = false; RPC: definer = true, anon = true, authenticated = true.
select p.proname, p.prosecdef as definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('pratinjau_tandai_komponen', 'tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen', 'atur_daftar_busbar',
      'konfirmasi_daftar_busbar', '_pks_aktor', '_pks_kode_resmi', '_pks_boleh_semua', '_pks_cek', '_pks_jejak', '_pks_kunci', '_pks_tutup_timer')
order by p.proname;
