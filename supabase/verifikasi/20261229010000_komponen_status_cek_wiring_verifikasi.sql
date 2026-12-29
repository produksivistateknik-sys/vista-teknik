-- VERIFIKASI 20261229010000_komponen_status_cek_wiring.sql (A3a.1) - HANYA SELECT (DRAF). Jalankan per blok (satu blok = satu pernyataan).
-- Tidak ada blok yang menulis data (pratinjau_tandai_komponen = fungsi STABLE; _pks_cek / _pks_jejak = STABLE, hanya membaca).
-- Panel arsip TIDAK dipakai. Blok yang butuh contoh mengeluarkan baris penanda 'TIDAK ADA PANEL CONTOH' bila data tidak punya
--   contoh - itu artinya BELUM terverifikasi, bukan lulus.
-- "Panel contoh" = panel AKTIF (panels.deleted_at null, WO tidak dihapus/diarsip), jenis bukan BUSBAR, dgn id terbesar yang punya
--   komponen BOM live (bom_master + panel_wp_meta) ber-qty > 0 dan baris bom_proses_relevan WIRING CONTROL.
-- Urutan: P1-P5 SEBELUM migrasi (pra-cek data); 0 sebelum & sesudah; 1-7 SESUDAH migrasi.

-- ═══ PRA-CEK DATA (jalankan SEBELUM migrasi) ═══════════════════════════════════════════════════════

-- (P1) Jumlah baris bom_proses_relevan WIRING per jenis panel. Harapan: jenis panel yang memakai wiring muncul dgn jumlah > 0 utk
--      WIRING CONTROL dan/atau WIRING POWER. Jenis yang TIDAK muncul memakai cadangan KOMPONEN_PROSES_MAP (lihat P2).
--      Bila tabel tidak punya baris WIRING sama sekali: 1 baris '(TIDAK ADA BARIS WIRING)'.
select r.tipe_panel, r.jenis_pekerjaan, count(*) as baris
from public.bom_proses_relevan r
where r.jenis_pekerjaan in ('WIRING CONTROL', 'WIRING POWER')
group by r.tipe_panel, r.jenis_pekerjaan
union all
select '(TIDAK ADA BARIS WIRING)', null, 0
where not exists (select 1 from public.bom_proses_relevan r where r.jenis_pekerjaan in ('WIRING CONTROL', 'WIRING POWER'))
order by 1, 2;

-- (P2) Komponen BOM live ber-qty > 0 di panel aktif yang kodenya TIDAK punya ejaan persis di bom_proses_relevan utk jenisnya.
--      Kolom ejaan_mirip = kode bom_proses_relevan yang sama bila huruf besar/kecil & spasi diabaikan.
--      Harapan: TIDAK ada baris dgn ejaan_mirip terisi (ejaan beda = aplikasi & server memakai cadangan KOMPONEN_PROSES_MAP,
--      bukan baris bom yang dimaksud - perbaiki datanya dulu). Baris dgn ejaan_mirip kosong = memang tanpa baris bom (cadangan
--      dipakai, sama di aplikasi & server). Tanpa selisih sama sekali: 1 baris '(TIDAK ADA SELISIH EJAAN)'.
with komp as (
  select p.tipe, k.kode, count(distinct p.id) as panel
  from public.panels p
  left join public.work_orders w on w.id = p.wo_id
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
  where p.deleted_at is null and (w.id is null or w.deleted_at is null) and p.tipe <> 'BUSBAR'
    and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
    and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                 where b.tipe_panel = p.tipe and b.kode_komponen = k.kode)
    and not exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode)
  group by p.tipe, k.kode)
select c.tipe, c.kode, c.panel,
       (select string_agg(distinct r.kode_komponen, ', ') from public.bom_proses_relevan r
         where r.tipe_panel = c.tipe and upper(replace(r.kode_komponen, ' ', '')) = upper(replace(c.kode, ' ', ''))) as ejaan_mirip
from komp c
union all
select '(TIDAK ADA SELISIH EJAAN)', null, 0, null where not exists (select 1 from komp)
order by 1, 2;

-- (P3) Selisih "dianggap komponen/relevan oleh aplikasi tapi DITOLAK server" pada panel aktif. Aturan server meniru aplikasi;
--      sisa selisih yang mungkin hanya dua: (a) jenis panel tanpa BOM live (aplikasi memakai PANEL_TYPES bawaan, server menolak);
--      (b) qty yang aplikasi baca > 0 tetapi bukan angka murni bagi server (spasi, "true", dst.).
--      Harapan: 2 baris, jumlah = 0 di keduanya. Jumlah > 0 = kode itu tidak bisa ditandai per komponen (galat 22023 yang jelas).
select 'jenis panel tanpa BOM live (panel aktif)' as selisih, count(*) as jumlah
from public.panels p left join public.work_orders w on w.id = p.wo_id
where p.deleted_at is null and (w.id is null or w.deleted_at is null) and p.tipe <> 'BUSBAR'
  and not exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                   where b.tipe_panel = p.tipe)
union all
select 'qty > 0 di aplikasi tetapi bukan angka murni (komponen BOM live)', count(*)
from public.panels p left join public.work_orders w on w.id = p.wo_id
cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
where p.deleted_at is null and (w.id is null or w.deleted_at is null)
  and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') <= 0
  and ((btrim(k.isi->>'qty') ~ '^[0-9]+(\.[0-9]+)?$' and btrim(k.isi->>'qty')::numeric > 0)
       or (jsonb_typeof(k.isi->'qty') = 'boolean' and k.isi->>'qty' = 'true'))
  and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
               where b.tipe_panel = p.tipe and b.kode_komponen = k.kode);

-- (P4) RLS dipaksa (FORCE) pada tabel yang dibaca _pks_cek? (FORCE membuat pembacaan di dalam RPC DEFINER kena RLS -> semua kode
--      WIRING ditolak / panel "tidak ada"). Harapan: 7 baris, paksa_rls = false di semua.
select c.relname as tabel, c.relrowsecurity as rls_aktif, c.relforcerowsecurity as paksa_rls
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('panels', 'panels_archived', 'work_orders', 'panel_komponen_status', 'bom_proses_relevan', 'bom_master', 'panel_wp_meta')
order by c.relname;

-- (P5) Timer WIRING di fcs_timer_kerja (panel aktif): kode_komponen cocok dgn kunci checklist panel? (tandai per kode menutup /
--      menampilkan timer dgn panel x kode x proses yang SAMA; kode lain/token tidak akan ditemukan.)
--      Harapan: tidak_cocok = 0 per proses; bila > 0, contoh_tidak_cocok menunjukkan kode yang dipakai (mis. token) - timer itu
--      tidak ikut tertutup saat kode ditandai. Tanpa timer WIRING: 1 baris '(TIDAK ADA TIMER WIRING)'.
with t as (
  select t.proses, t.kode_komponen,
         (jsonb_typeof(p.checklist::jsonb) = 'object' and jsonb_typeof(p.checklist::jsonb -> t.kode_komponen) = 'object') as cocok
  from public.fcs_timer_kerja t join public.panels p on p.id = t.panel_id and p.deleted_at is null
  where t.proses in ('WIRING CONTROL', 'WIRING POWER'))
select t.proses, count(*) as timer, count(*) filter (where t.cocok) as cocok, count(*) filter (where not t.cocok) as tidak_cocok,
       (select string_agg(distinct x.kode_komponen, ', ') from (select t2.kode_komponen from t t2 where t2.proses = t.proses and not t2.cocok
         limit 20) x) as contoh_tidak_cocok
from t group by t.proses
union all
select '(TIDAK ADA TIMER WIRING)', 0, 0, 0, null where not exists (select 1 from t)
order by 1;

-- ═══ DEFINISI ════════════════════════════════════════════════════════════════════════════════════

-- (0) Definisi & hak akses _pks_cek. Harapan SEBELUM migrasi: versi_a3a = false, tahap1 = true.
--     SESUDAH: versi_a3a = true, tahap1 = true (cabang lama tetap memuat kalimat lama), definer = false, stabil = 's',
--     anon = false, authenticated = false.
select pg_get_functiondef(p.oid) ilike '%bom_proses_relevan%' as versi_a3a,
       pg_get_functiondef(p.oid) ilike '%hanya bisa ditandai seluruhnya%' as tahap1,
       p.prosecdef as definer, p.provolatile as stabil, p.proconfig,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated
from pg_proc p where p.oid = 'public._pks_cek(bigint, text, text, boolean)'::regprocedure;

-- ═══ SESUDAH MIGRASI ═════════════════════════════════════════════════════════════════════════════

-- (1) Panel contoh + komponen BOM live ber-qty > 0 dan dasar relevansi WIRING-nya. Harapan: >= 1 baris; dasar = 'bom_proses_relevan'
--     (wiring_control / wiring_power = true/false dari baris bom) atau 'cadangan KOMPONEN_PROSES_MAP' (kolom kosong; lihat
--     src/constants/panelTypes.ts). Tanpa contoh: 1 baris 'TIDAK ADA PANEL CONTOH'.
with contoh as (
  select p.id from public.panels p
  left join public.work_orders w on w.id = p.wo_id
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
  where p.deleted_at is null and (w.id is null or (w.deleted_at is null and coalesce(w.is_archived, false) = false)) and p.tipe <> 'BUSBAR'
    and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
    and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                 where b.tipe_panel = p.tipe and b.kode_komponen = k.kode)
    and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL')
  order by p.id desc, k.kode limit 1)
select p.id::text as panel_id, btrim(p.nama) as panel, p.tipe, k.kode, k.isi->>'qty' as qty,
       case when exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode)
            then 'bom_proses_relevan' else 'cadangan KOMPONEN_PROSES_MAP' end as dasar,
       case when exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode)
            then exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL') end as wiring_control,
       case when exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode)
            then exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING POWER') end as wiring_power
from contoh c join public.panels p on p.id = c.id
cross join lateral jsonb_each(p.checklist::jsonb) k(kode, isi)
where jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
  and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
               where b.tipe_panel = p.tipe and b.kode_komponen = k.kode)
union all
select 'TIDAK ADA PANEL CONTOH', null, null, null, null, null, null, null where not exists (select 1 from contoh)
order by 1, 4;

-- (2) Pratinjau MENERIMA kode relevan: satu kasus WIRING CONTROL dan satu WIRING POWER (masing-masing panel aktif terbesar yang punya
--     baris bom_proses_relevan proses itu). Harapan: 2 baris, hasil = 'akan_ditandai' (atau 'sudah_ditandai' /
--     'tercakup_seluruh_proses' bila sudah bertanda), panel terisi, tanpa galat. Proses tanpa contoh -> baris 'TIDAK ADA PANEL CONTOH'.
--     SEBELUM migrasi: galat 22023 "... (proses ini hanya bisa ditandai seluruhnya)". Akun = admin aktif pertama (subquery).
with proses(pr) as (values ('WIRING CONTROL'), ('WIRING POWER')),
contoh as (
  select pr.pr, x.id, x.kode from proses pr
  left join lateral (
    select p.id, k.kode from public.panels p
    left join public.work_orders w on w.id = p.wo_id
    cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
    where p.deleted_at is null and (w.id is null or (w.deleted_at is null and coalesce(w.is_archived, false) = false)) and p.tipe <> 'BUSBAR'
      and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
      and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                   where b.tipe_panel = p.tipe and b.kode_komponen = k.kode)
      and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = pr.pr)
    order by p.id desc, k.kode limit 1) x on true)
select c.pr as proses, coalesce(c.id::text, 'TIDAK ADA PANEL CONTOH') as panel_id, c.kode,
       h->>'hasil' as hasil, h->>'panel' as panel, h->>'status_dipakai' as status_dipakai, h->'timer_ids' as timer_ids
from contoh c
left join lateral (select public.pratinjau_tandai_komponen(
  jsonb_build_object('admin', (select a.username from public.admins a
     where a.is_active is true and a.divisi = 'admin' and nullif(btrim(a.username), '') is not null order by a.id limit 1)),
  c.id, c.kode, c.pr) as h where c.id is not null) x on true
order by 1;

-- (3) Pratinjau MENOLAK kode TIDAK relevan: komponen BOM live ber-qty > 0 yang punya baris bom_proses_relevan tetapi bukan
--     WIRING CONTROL. Harapan: GALAT 22023 "Komponen <kode> tidak relevan untuk WIRING CONTROL pada panel <nama> (jenis <tipe>)."
--     Galat merah = LULUS. Baris 'TIDAK ADA PANEL CONTOH' = belum terverifikasi. Baris lain (tanpa galat) = GAGAL.
with kandidat as (
  select p.id, k.kode from public.panels p
  left join public.work_orders w on w.id = p.wo_id
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
  where p.deleted_at is null and (w.id is null or (w.deleted_at is null and coalesce(w.is_archived, false) = false)) and p.tipe <> 'BUSBAR'
    and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
    and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                 where b.tipe_panel = p.tipe and b.kode_komponen = k.kode)
    and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode)
    and not exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL')
  order by p.id desc, k.kode limit 1)
select 'GAGAL - tidak ditolak' as keadaan, public.pratinjau_tandai_komponen(
  jsonb_build_object('admin', (select a.username from public.admins a
     where a.is_active is true and a.divisi = 'admin' and nullif(btrim(a.username), '') is not null order by a.id limit 1)),
  c.id, c.kode, 'WIRING CONTROL')::text as hasil
from kandidat c
union all
select 'TIDAK ADA PANEL CONTOH', null where not exists (select 1 from kandidat);

-- (3b) Pratinjau MENOLAK komponen qty 0: komponen BOM live relevan WIRING CONTROL (baris bom) yang di checklist panel ber-qty 0 /
--      tidak ada. Harapan: GALAT 22023 "Komponen <kode> tidak dipakai di panel <nama> (qty 0 / tidak ada di checklist) ...".
--      Galat merah = LULUS. 'TIDAK ADA PANEL CONTOH' = belum terverifikasi. Baris lain = GAGAL.
with kandidat as (
  select p.id, b.kode_komponen as kode from public.panels p
  left join public.work_orders w on w.id = p.wo_id
  join public.bom_master b on b.tipe_panel = p.tipe
  join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
  where p.deleted_at is null and (w.id is null or (w.deleted_at is null and coalesce(w.is_archived, false) = false)) and p.tipe <> 'BUSBAR'
    and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = b.kode_komponen and r.jenis_pekerjaan = 'WIRING CONTROL')
    and coalesce(case when jsonb_typeof(p.checklist::jsonb -> b.kode_komponen) = 'object'
                      then public._angka_progres(p.checklist::jsonb -> b.kode_komponen ->> 'qty') end, 0) <= 0
  order by p.id desc, b.kode_komponen limit 1)
select 'GAGAL - tidak ditolak' as keadaan, public.pratinjau_tandai_komponen(
  jsonb_build_object('admin', (select a.username from public.admins a
     where a.is_active is true and a.divisi = 'admin' and nullif(btrim(a.username), '') is not null order by a.id limit 1)),
  c.id, c.kode, 'WIRING CONTROL')::text as hasil
from kandidat c
union all
select 'TIDAK ADA PANEL CONTOH', null where not exists (select 1 from kandidat);

-- (3c) Kode kosong (hanya spasi) utk WIRING CONTROL pada panel contoh. Harapan: GALAT 22023
--      "Kode komponen kosong untuk WIRING CONTROL: pilih satu komponen, atau tandai seluruh proses."
--      Galat merah = LULUS. 'TIDAK ADA PANEL CONTOH' = belum terverifikasi. Baris lain = GAGAL.
with contoh as (
  select p.id from public.panels p
  left join public.work_orders w on w.id = p.wo_id
  where p.deleted_at is null and (w.id is null or (w.deleted_at is null and coalesce(w.is_archived, false) = false)) and p.tipe <> 'BUSBAR'
  order by p.id desc limit 1)
select 'GAGAL - tidak ditolak' as keadaan, (public._pks_cek(c.id, '   ', 'WIRING CONTROL', false)).panel_nama as hasil
from contoh c
union all
select 'TIDAK ADA PANEL CONTOH', null where not exists (select 1 from contoh);

-- (4) Jejak satu komponen wiring (panel contoh, kode WIRING CONTROL pertama). Harapan: 1 baris; jejak memuat progres, punya_data,
--     ada_timer, ada_timer_jalan, ada_checkpoint, seluruh_proses = false, kode_berjejak, ada_jejak. progres = progress WIRING CONTROL
--     kode itu di checklist; ada_jejak = true bila progres > 0 / ada riwayat / timer / checkpoint, selain itu false.
--     progres_legacy & tahap_maks = 0 (hanya BUSBAR). Tanpa contoh: 1 baris 'TIDAK ADA PANEL CONTOH'.
with contoh as (
  select p.id, k.kode from public.panels p
  left join public.work_orders w on w.id = p.wo_id
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
  where p.deleted_at is null and (w.id is null or (w.deleted_at is null and coalesce(w.is_archived, false) = false)) and p.tipe <> 'BUSBAR'
    and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
    and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                 where b.tipe_panel = p.tipe and b.kode_komponen = k.kode)
    and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL')
  order by p.id desc, k.kode limit 1)
select c.id::text as panel_id, c.kode, (select p.checklist::jsonb -> c.kode -> 'progress' ->> 'WIRING CONTROL' from public.panels p where p.id = c.id) as progres_checklist,
       public._pks_jejak(c.id, c.kode, 'WIRING CONTROL') as jejak
from contoh c
union all
select 'TIDAK ADA PANEL CONTOH', null, null, null where not exists (select 1 from contoh);

-- (5) Cabang lama TIDAK berubah + jalur batal tanpa syarat relevansi (langsung ke helper; jalankan sebagai pemilik di SQL Editor).
--     Harapan: 4 baris, kolom panel terisi nama panel contoh di keempatnya:
--       'seluruh WIRING CONTROL' ('*' diterima seperti sebelumnya), 'BUSBAR GROUND' (kode resmi BUSBAR diterima),
--       'batal kode relevan tanpa tanda' & 'batal kode asing tanpa tanda' (p_boleh_arsip = true: tanpa syarat relevansi -> RPC batal
--       menjawab tidak_ada_tanda_aktif). Tanpa contoh: 1 baris 'TIDAK ADA PANEL CONTOH'.
with contoh as (
  select p.id, k.kode from public.panels p
  left join public.work_orders w on w.id = p.wo_id
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
  where p.deleted_at is null and (w.id is null or (w.deleted_at is null and coalesce(w.is_archived, false) = false)) and p.tipe <> 'BUSBAR'
    and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
    and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                 where b.tipe_panel = p.tipe and b.kode_komponen = k.kode)
    and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL')
  order by p.id desc, k.kode limit 1)
select 'seluruh WIRING CONTROL' as kasus, (public._pks_cek(c.id, '*', 'WIRING CONTROL', false)).panel_nama as panel from contoh c
union all
select 'BUSBAR GROUND', (public._pks_cek(c.id, 'GROUND', 'BUSBAR', false)).panel_nama from contoh c
union all
select 'batal kode relevan tanpa tanda', (public._pks_cek(c.id, c.kode, 'WIRING CONTROL', true)).panel_nama from contoh c
union all
select 'batal kode asing tanpa tanda', (public._pks_cek(c.id, '__A3A_TIDAK_ADA__', 'WIRING CONTROL', true)).panel_nama from contoh c
union all
select 'TIDAK ADA PANEL CONTOH', null where not exists (select 1 from contoh);

-- (6) Tanda per kode WIRING yang AKTIF (bukan '*'). Harapan segera setelah migrasi: 1 baris '(TIDAK ADA TANDA PER KODE WIRING AKTIF)'.
--     Jalankan juga SEBELUM rollback: baris tanda yang ada harus dibatalkan dulu (rollback berhenti otomatis bila masih ada).
select s.id::text as id, s.panel_id, s.kode_komponen, s.proses, s.status, s.oleh, s.waktu
from public.panel_komponen_status s
where s.proses in ('WIRING CONTROL', 'WIRING POWER') and s.kode_komponen <> '*' and s.dibatalkan_waktu is null
union all
select '(TIDAK ADA TANDA PER KODE WIRING AKTIF)', null, null, null, null, null, null
where not exists (select 1 from public.panel_komponen_status s
                   where s.proses in ('WIRING CONTROL', 'WIRING POWER') and s.kode_komponen <> '*' and s.dibatalkan_waktu is null)
order by 2 nulls first, 4, 3;

-- (7) Jumlah & hak akses 5 RPC + 7 helper tidak berubah. Harapan: 12 baris; helper (_pks_*): definer = false, anon = false,
--     authenticated = false; RPC: definer = true, anon = true, authenticated = true.
select p.proname, p.prosecdef as definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('pratinjau_tandai_komponen', 'tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen', 'atur_daftar_busbar',
      'konfirmasi_daftar_busbar', '_pks_aktor', '_pks_kode_resmi', '_pks_boleh_semua', '_pks_cek', '_pks_jejak', '_pks_kunci', '_pks_tutup_timer')
order by p.proname;
