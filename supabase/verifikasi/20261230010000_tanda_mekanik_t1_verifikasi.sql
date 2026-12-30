-- VERIFIKASI 20261230010000_komponen_status_tanda_mekanik.sql (T1) - DRAF. Jalankan SESUDAH migrasi, per blok (satu kotak).
-- Blok biasa = HANYA SELECT (pratinjau_tandai_komponen & _pks_cek = STABLE, hanya membaca).
-- Blok bertanda [SENGAJA GALAT] = HARUS berakhir galat merah; teks galat yang diharapkan ditulis di atasnya. Jalankan SENDIRI
--   (satu blok saja di kotak). Blok 8 & 10 menulis data uji SEMENTARA (tabel temp + baris tanda panel fiktif -990001/-990002)
--   lalu SELALU diakhiri RAISE EXCEPTION, sehingga seluruh isinya DIBATALKAN otomatis - tidak ada yang tersimpan.
-- Blok yang butuh contoh mengeluarkan 'TIDAK ADA PANEL CONTOH' bila data tidak punya contoh = BELUM terverifikasi, bukan lulus.
-- "Panel contoh" = panel AKTIF, jenis bukan BUSBAR, id terbesar yang punya komponen BOM live ber-qty > 0 dgn baris
--   bom_proses_relevan proses itu. Akun pratinjau = admin aktif pertama (subquery, tanpa membaca kolom lain admins).

-- (0) Definisi terpasang. Harapan: pks_t1 = true, pks_a3a = true, trigger_t1 = true, trigger_lama_tetap = true, trigger_definer = false,
--     trigger_config = null, trigger_aktif = true, k17_t1 = true, k18_t1 = true, lapisan_t1 = true, pks_definer = false,
--     pks_anon = false, pks_authenticated = false.
select
  pg_get_functiondef(p.oid) ilike '%c_map_rakit%' as pks_t1,
  pg_get_functiondef(p.oid) ilike '%c_map_wiring_control%' as pks_a3a,
  pg_get_functiondef('public.panels_validate_urutan_progres()'::regprocedure) ilike '%panel_komponen_status%' as trigger_t1,
  pg_get_functiondef('public.panels_validate_urutan_progres()'::regprocedure) ilike '%data lama terbalik%' as trigger_lama_tetap,
  (select t.prosecdef from pg_proc t where t.oid = 'public.panels_validate_urutan_progres()'::regprocedure) as trigger_definer,
  (select t.proconfig from pg_proc t where t.oid = 'public.panels_validate_urutan_progres()'::regprocedure) as trigger_config,
  exists (select 1 from pg_trigger g where g.tgname = 'trg_panels_validate_urutan_progres' and g.tgrelid = 'public.panels'::regclass
           and g.tgenabled <> 'D' and g.tgfoid = 'public.panels_validate_urutan_progres()'::regprocedure) as trigger_aktif,
  public._sql_cek_kesehatan('K17') ilike '%panel_komponen_status%' as k17_t1,
  public._sql_cek_kesehatan('K18') ilike '%panel_komponen_status%' as k18_t1,
  to_regprocedure('public._sql_cek_kesehatan_k1_k27b(text)') is not null as lapisan_t1,
  p.prosecdef as pks_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE') as pks_anon,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as pks_authenticated
from pg_proc p where p.oid = 'public._pks_cek(bigint, text, text, boolean)'::regprocedure;

-- (1) [SENGAJA GALAT] Kode kosong utk proses mekanik.
--     Harapan: GALAT 22023 "Kode komponen kosong untuk POTONG: pilih satu komponen (proses ini tidak bisa ditandai seluruhnya)."
select * from public._pks_cek(-1, '  ', 'POTONG', false);

-- (2) [SENGAJA GALAT] Proses di luar daftar (PASANG KOMPONEN belum ikut T1).
--     Harapan: GALAT 22023 "Proses PASANG KOMPONEN tidak didukung untuk tanda komponen (didukung: BUSBAR, WIRING CONTROL, WIRING POWER,
--     POTONG, BENDING, STEL, FINISHING, RENDAM, PAINTING, RAKIT)."
select * from public._pks_cek(-1, 'FS.1', 'PASANG KOMPONEN', false);

-- (3) [SENGAJA GALAT] '*' tetap ditolak utk proses mekanik (CHECK '*' tidak diubah).
--     Harapan: GALAT 22023 "Proses POTONG tidak bisa ditandai seluruhnya (tahap ini: BUSBAR, WIRING CONTROL, WIRING POWER)."
select * from public._pks_cek(-1, '*', 'POTONG', false);

-- (4) Pratinjau MENERIMA kode relevan utk tiap proses mekanik. Harapan: 7 baris, hasil = 'akan_ditandai' (atau 'sudah_ditandai'),
--     panel terisi, tanpa galat. Proses tanpa contoh -> 'TIDAK ADA PANEL CONTOH'. SEBELUM migrasi: galat 22023 "Proses ... belum didukung".
with proses(pr, n) as (values ('POTONG', 1), ('BENDING', 2), ('STEL', 3), ('FINISHING', 4), ('RENDAM', 5), ('PAINTING', 6), ('RAKIT', 7)),
contoh as (
  select pr.pr, pr.n, x.id, x.kode from proses pr
  left join lateral (
    select p.id, k.kode from public.panels p
    left join public.work_orders w on w.id = p.wo_id
    cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
    where p.deleted_at is null and (w.id is null or w.deleted_at is null) and p.tipe <> 'BUSBAR'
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
order by c.n;

-- (5) [SENGAJA GALAT] Pratinjau MENOLAK kode TIDAK relevan: komponen BOM live ber-qty > 0 yang punya baris bom_proses_relevan
--     tetapi bukan STEL. Harapan: GALAT 22023 "Komponen <kode> tidak relevan untuk STEL pada panel <nama> (jenis <tipe>)."
--     Baris 'TIDAK ADA PANEL CONTOH' = belum terverifikasi. Baris 'GAGAL - tidak ditolak' = GAGAL.
with kandidat as (
  select p.id, k.kode from public.panels p
  left join public.work_orders w on w.id = p.wo_id
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
  where p.deleted_at is null and (w.id is null or w.deleted_at is null) and p.tipe <> 'BUSBAR'
    and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
    and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                 where b.tipe_panel = p.tipe and b.kode_komponen = k.kode)
    and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode)
    and not exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'STEL')
  order by p.id desc, k.kode limit 1)
select 'GAGAL - tidak ditolak' as keadaan, public.pratinjau_tandai_komponen(
  jsonb_build_object('admin', (select a.username from public.admins a
     where a.is_active is true and a.divisi = 'admin' and nullif(btrim(a.username), '') is not null order by a.id limit 1)),
  c.id, c.kode, 'STEL')::text as hasil
from kandidat c
union all
select 'TIDAK ADA PANEL CONTOH', null where not exists (select 1 from kandidat);

-- (6) [SENGAJA GALAT] Pratinjau MENOLAK komponen qty 0: komponen BOM live relevan RENDAM (baris bom) yang di checklist panel
--     ber-qty 0 / tidak ada. Harapan: GALAT 22023 "Komponen <kode> tidak dipakai di panel <nama> (qty 0 / tidak ada di checklist) ...".
with kandidat as (
  select p.id, b.kode_komponen as kode from public.panels p
  left join public.work_orders w on w.id = p.wo_id
  join public.bom_master b on b.tipe_panel = p.tipe
  join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
  where p.deleted_at is null and (w.id is null or w.deleted_at is null) and p.tipe <> 'BUSBAR'
    and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = b.kode_komponen and r.jenis_pekerjaan = 'RENDAM')
    and coalesce(case when jsonb_typeof(p.checklist::jsonb -> b.kode_komponen) = 'object'
                      then public._angka_progres(p.checklist::jsonb -> b.kode_komponen ->> 'qty') end, 0) <= 0
  order by p.id desc, b.kode_komponen limit 1)
select 'GAGAL - tidak ditolak' as keadaan, public.pratinjau_tandai_komponen(
  jsonb_build_object('admin', (select a.username from public.admins a
     where a.is_active is true and a.divisi = 'admin' and nullif(btrim(a.username), '') is not null order by a.id limit 1)),
  c.id, c.kode, 'RENDAM')::text as hasil
from kandidat c
union all
select 'TIDAK ADA PANEL CONTOH', null where not exists (select 1 from kandidat);

-- (7) Cabang lama TIDAK berubah + batal mekanik tanpa syarat relevansi (langsung ke helper; jalankan sebagai pemilik di SQL Editor).
--     Harapan: 5 baris, kolom panel terisi nama panel contoh: 'seluruh WIRING CONTROL', 'BUSBAR GROUND', 'WIRING CONTROL kode relevan'
--     (bila panel contoh relevan WIRING CONTROL; bila tidak, baris ini GALAT "tidak relevan" - pakai blok 2 verifikasi A3a),
--     'batal RAKIT kode asing tanpa tanda', 'batal POTONG kode contoh WIRING CONTROL tanpa tanda'. (kode dipilih menurut WIRING CONTROL; relevansi POTONG-nya tidak diperiksa - batal memang tanpa syarat relevansi).
--     Tanpa contoh: 'TIDAK ADA PANEL CONTOH'.
with contoh as (
  select p.id, k.kode from public.panels p
  left join public.work_orders w on w.id = p.wo_id
  cross join lateral jsonb_each(case when jsonb_typeof(p.checklist::jsonb) = 'object' then p.checklist::jsonb else '{}'::jsonb end) k(kode, isi)
  where p.deleted_at is null and (w.id is null or w.deleted_at is null) and p.tipe <> 'BUSBAR'
    and jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
    and exists (select 1 from public.bom_master b join public.panel_wp_meta m on m.tipe_panel = b.tipe_panel and m.wp = b.wp
                 where b.tipe_panel = p.tipe and b.kode_komponen = k.kode)
    and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = k.kode and r.jenis_pekerjaan = 'WIRING CONTROL')
  order by p.id desc, k.kode limit 1)
select 'seluruh WIRING CONTROL' as kasus, (public._pks_cek(c.id, '*', 'WIRING CONTROL', false)).panel_nama as panel from contoh c
union all
select 'BUSBAR GROUND', (public._pks_cek(c.id, 'GROUND', 'BUSBAR', false)).panel_nama from contoh c
union all
select 'WIRING CONTROL kode relevan', (public._pks_cek(c.id, c.kode, 'WIRING CONTROL', false)).panel_nama from contoh c
union all
select 'batal RAKIT kode asing tanpa tanda', (public._pks_cek(c.id, '__T1_TIDAK_ADA__', 'RAKIT', true)).panel_nama from contoh c
union all
select 'batal POTONG kode contoh WIRING CONTROL tanpa tanda', (public._pks_cek(c.id, c.kode, 'POTONG', true)).panel_nama from contoh c
union all
select 'TIDAK ADA PANEL CONTOH', null where not exists (select 1 from contoh);

-- (8) [SENGAJA GALAT - SEMUA DIBATALKAN OTOMATIS] Uji trigger urutan & K18/K17 DENGAN tanda pada panel FIKTIF.
--     Isi: tabel temp pg_temp.vt1_panels (trigger yang SAMA dipasang di situ) + baris tanda panel_id -990001/-990002 di
--     panel_komponen_status; diakhiri RAISE EXCEPTION -> semuanya batal (hanya nomor urut id tanda yang terpakai).
--     Harapan: GALAT P0001 yang diawali "HASIL UJI T1 (dibatalkan otomatis): SEMUA LULUS" diikuti jumlah kasus.
--     Bila "ADA GAGAL", rinciannya ada di teks galat. "K17 ... TIDAK ADA KODE CONTOH" = bagian K17 belum terverifikasi.
do $$
declare
  v_ok int := 0; v_gagal int := 0; v_catat text := ''; v_q text; v_n int; v_refs text; v_harap text;
  v_kode text; v_tipe text; v_h0 text; v_h1 text; v_h3 text;
  c_cl jsonb := '{"__T1_UJI__": {"qty": "2", "progress": {"POTONG": 100, "BENDING": 100, "STEL": 0, "FINISHING": 0, "RENDAM": 0, "PAINTING": 0, "RAKIT": 0}}}';
begin
  create temp table vt1_panels (id bigint primary key, nama text, tipe text, checklist jsonb, deleted_at timestamptz) on commit drop;
  create trigger vt1_trg before update of checklist on pg_temp.vt1_panels
    for each row when (NEW.checklist is distinct from OLD.checklist) execute function public.panels_validate_urutan_progres();
  insert into pg_temp.vt1_panels values (-990001, 'UJI T1', 'FS', c_cl, null);
  if exists (select 1 from public.bom_proses_relevan where kode_komponen = '__T1_UJI__') then
    raise exception 'HASIL UJI T1: kode uji __T1_UJI__ ternyata punya baris bom_proses_relevan - uji tidak sah.';
  end if;

  -- A. tanpa tanda: RENDAM 50 > FINISHING 0 -> ditolak (perilaku lama)
  begin
    update pg_temp.vt1_panels set checklist = jsonb_set(checklist, '{__T1_UJI__,progress,RENDAM}', '50') where id = -990001;
    v_gagal := v_gagal + 1; v_catat := v_catat || ' [A tidak ditolak]';
  exception when sqlstate 'P0001' then
    if sqlerrm like 'Urutan proses: RENDAM (50%) tidak boleh melebihi FINISHING (0%)%' then v_ok := v_ok + 1;
    else v_gagal := v_gagal + 1; v_catat := v_catat || ' [A pesan: ' || sqlerrm || ']'; end if;
  end;
  -- B. FINISHING bertanda -> pendahulu RENDAM = STEL (0) -> tetap ditolak, pesan menyebut STEL
  insert into public.panel_komponen_status (panel_id, kode_komponen, proses, status, alasan, oleh)
    values (-990001, '__T1_UJI__', 'FINISHING', 'tidak_dipakai', 'uji T1 verifikasi', 'uji T1');
  begin
    update pg_temp.vt1_panels set checklist = jsonb_set(checklist, '{__T1_UJI__,progress,RENDAM}', '50') where id = -990001;
    v_gagal := v_gagal + 1; v_catat := v_catat || ' [B tidak ditolak]';
  exception when sqlstate 'P0001' then
    if sqlerrm like 'Urutan proses: RENDAM (50%) tidak boleh melebihi STEL (0%)%' then v_ok := v_ok + 1;
    else v_gagal := v_gagal + 1; v_catat := v_catat || ' [B pesan: ' || sqlerrm || ']'; end if;
  end;
  -- C. STEL juga bertanda -> pendahulu = BENDING (100) -> diterima
  insert into public.panel_komponen_status (panel_id, kode_komponen, proses, status, alasan, oleh)
    values (-990001, '__T1_UJI__', 'STEL', 'tidak_dipakai', 'uji T1 verifikasi', 'uji T1');
  begin
    update pg_temp.vt1_panels set checklist = jsonb_set(checklist, '{__T1_UJI__,progress,RENDAM}', '50') where id = -990001;
    v_ok := v_ok + 1;
  exception when others then v_gagal := v_gagal + 1; v_catat := v_catat || ' [C ditolak: ' || sqlerrm || ']'; end;
  -- D. proses yang dicek sendiri bertanda (PAINTING) -> PAINTING 80 > RENDAM 50 diterima
  insert into public.panel_komponen_status (panel_id, kode_komponen, proses, status, alasan, oleh)
    values (-990001, '__T1_UJI__', 'PAINTING', 'tidak_dipakai', 'uji T1 verifikasi', 'uji T1');
  begin
    update pg_temp.vt1_panels set checklist = jsonb_set(checklist, '{__T1_UJI__,progress,PAINTING}', '80') where id = -990001;
    v_ok := v_ok + 1;
  exception when others then v_gagal := v_gagal + 1; v_catat := v_catat || ' [D ditolak: ' || sqlerrm || ']'; end;
  -- E. RAKIT 60: pendahulu PAINTING bertanda -> RENDAM (50) -> ditolak, pesan menyebut RENDAM
  begin
    update pg_temp.vt1_panels set checklist = jsonb_set(checklist, '{__T1_UJI__,progress,RAKIT}', '60') where id = -990001;
    v_gagal := v_gagal + 1; v_catat := v_catat || ' [E tidak ditolak]';
  exception when sqlstate 'P0001' then
    if sqlerrm like 'Urutan proses: RAKIT (60%) tidak boleh melebihi RENDAM (50%)%' then v_ok := v_ok + 1;
    else v_gagal := v_gagal + 1; v_catat := v_catat || ' [E pesan: ' || sqlerrm || ']'; end if;
  end;
  -- F. tanda FINISHING dibatalkan -> pasangan lama RENDAM 50 > FINISHING 0 terbalik: diperlebar (55) ditolak, dipersempit (40) diterima
  update public.panel_komponen_status set dibatalkan_waktu = now(), dibatalkan_oleh = 'uji T1', alasan_batal = 'uji T1 batal'
   where panel_id = -990001 and proses = 'FINISHING' and dibatalkan_waktu is null;
  begin
    update pg_temp.vt1_panels set checklist = jsonb_set(checklist, '{__T1_UJI__,progress,RENDAM}', '55') where id = -990001;
    v_gagal := v_gagal + 1; v_catat := v_catat || ' [F1 tidak ditolak]';
  exception when sqlstate 'P0001' then
    if sqlerrm like 'Urutan proses: RENDAM (55%) tidak boleh melebihi FINISHING (0%)%' then v_ok := v_ok + 1;
    else v_gagal := v_gagal + 1; v_catat := v_catat || ' [F1 pesan: ' || sqlerrm || ']'; end if;
  end;
  begin
    update pg_temp.vt1_panels set checklist = jsonb_set(checklist, '{__T1_UJI__,progress,RENDAM}', '40') where id = -990001;
    v_ok := v_ok + 1;
  exception when others then v_gagal := v_gagal + 1; v_catat := v_catat || ' [F2 ditolak: ' || sqlerrm || ']'; end;
  -- G. jalur koreksi admin tetap melewati kunci: RAKIT 100
  perform set_config('vista.koreksi_progres', 'on', true);
  begin
    update pg_temp.vt1_panels set checklist = jsonb_set(checklist, '{__T1_UJI__,progress,RAKIT}', '100') where id = -990001;
    v_ok := v_ok + 1;
  exception when others then v_gagal := v_gagal + 1; v_catat := v_catat || ' [G ditolak: ' || sqlerrm || ']'; end;
  perform set_config('vista.koreksi_progres', '', true);

  -- H. K18 di panel fiktif (progres: POTONG 100, BENDING 100, STEL 0, FINISHING 0, RENDAM 40, PAINTING 80, RAKIT 100;
  --    bertanda: STEL, PAINTING). Baru: FINISHING 0 vs BENDING 100 (STEL dilewati) tidak; RENDAM 40 > FINISHING 0 ya;
  --    RAKIT 100 > RENDAM 40 (PAINTING dilewati) ya. Lama: RENDAM>FINISHING, PAINTING>RENDAM, RAKIT>PAINTING.
  v_harap := '-990001:__T1_UJI__:FINISHING:RENDAM,-990001:__T1_UJI__:RENDAM:RAKIT';
  v_q := replace(public._sql_cek_kesehatan('K18'), 'from public.panels p', 'from pg_temp.vt1_panels p');
  execute format('select string_agg(ref, '','' order by ref) from (%s) x where x.panel_id = -990001', v_q) into v_refs;
  if v_refs is not distinct from v_harap then v_ok := v_ok + 1; else v_gagal := v_gagal + 1; v_catat := v_catat || ' [H K18 baru: ' || coalesce(v_refs, '(kosong)') || ']'; end if;
  v_q := replace(public._sql_cek_kesehatan_k1_k27b('K18'), 'from public.panels p', 'from pg_temp.vt1_panels p');
  execute format('select string_agg(ref, '','' order by ref) from (%s) x where x.panel_id = -990001', v_q) into v_refs;
  if v_refs is not distinct from '-990001:__T1_UJI__:FINISHING:RENDAM,-990001:__T1_UJI__:PAINTING:RAKIT,-990001:__T1_UJI__:RENDAM:PAINTING' then v_ok := v_ok + 1;
  else v_gagal := v_gagal + 1; v_catat := v_catat || ' [H K18 lama (pembanding): ' || coalesce(v_refs, '(kosong)') || ']'; end if;

  -- I. K17 (jadwal) di panel & raw_schedule fiktif: kode nyata yang punya baris bom STEL, FINISHING, RENDAM utk jenisnya.
  select r.tipe_panel, r.kode_komponen into v_tipe, v_kode from public.bom_proses_relevan r
   where r.tipe_panel <> 'BUSBAR' group by r.tipe_panel, r.kode_komponen
  having bool_or(r.jenis_pekerjaan = 'STEL') and bool_or(r.jenis_pekerjaan = 'FINISHING') and bool_or(r.jenis_pekerjaan = 'RENDAM')
   order by r.tipe_panel, r.kode_komponen limit 1;
  if v_kode is null then
    v_catat := v_catat || ' [K17 dgn tanda: TIDAK ADA KODE CONTOH - belum terverifikasi]';
  else
    v_h0 := ((now() at time zone 'Asia/Jakarta')::date)::text;
    v_h1 := ((now() at time zone 'Asia/Jakarta')::date + 1)::text;
    v_h3 := ((now() at time zone 'Asia/Jakarta')::date + 3)::text;
    insert into pg_temp.vt1_panels values (-990002, 'UJI T1 K17', v_tipe,
      jsonb_build_object(v_kode, jsonb_build_object('qty', '1', 'progress', '{}'::jsonb)), null);
    create temp table vt1_raw (panel_id bigint, proses text, schedule jsonb, deleted_at timestamptz) on commit drop;
    insert into pg_temp.vt1_raw values
      (-990002, 'STEL', jsonb_build_object(v_h0, jsonb_build_array(jsonb_build_object('wp', 'UJI', 'komponen', jsonb_build_array(v_kode)))), null),
      (-990002, 'FINISHING', jsonb_build_object(v_h3, jsonb_build_array(jsonb_build_object('wp', 'UJI', 'komponen', jsonb_build_array(v_kode)))), null),
      (-990002, 'RENDAM', jsonb_build_object(v_h1, jsonb_build_array(jsonb_build_object('wp', 'UJI', 'komponen', jsonb_build_array(v_kode)))), null);
    -- I1 tanpa tanda: baru = lama dan memuat FINISHING>RENDAM (RENDAM dijadwalkan sebelum FINISHING)
    v_q := replace(replace(public._sql_cek_kesehatan('K17'), 'from public.raw_schedule r', 'from pg_temp.vt1_raw r'), 'join public.panels p', 'join pg_temp.vt1_panels p');
    execute format('select string_agg(ref, '','' order by ref) from (%s) x where x.panel_id = -990002', v_q) into v_refs;
    if v_refs is not distinct from ('-990002:' || v_kode || ':FINISHING:RENDAM') then v_ok := v_ok + 1;
    else v_gagal := v_gagal + 1; v_catat := v_catat || ' [I1 K17 tanpa tanda: ' || coalesce(v_refs, '(kosong)') || ']'; end if;
    -- I2 FINISHING bertanda: RENDAM dibandingkan ke STEL (hari ini) -> bukan pelanggaran
    insert into public.panel_komponen_status (panel_id, kode_komponen, proses, status, alasan, oleh)
      values (-990002, v_kode, 'FINISHING', 'tidak_dipakai', 'uji T1 verifikasi', 'uji T1');
    execute format('select count(*) from (%s) x where x.panel_id = -990002', v_q) into v_n;
    if v_n = 0 then v_ok := v_ok + 1; else v_gagal := v_gagal + 1; v_catat := v_catat || ' [I2 K17 FINISHING bertanda masih ' || v_n || ' baris]'; end if;
    -- I3 lapisan lama (pembanding) tetap melaporkan -> uji tidak hampa
    v_q := replace(replace(public._sql_cek_kesehatan_k1_k27b('K17'), 'from public.raw_schedule r', 'from pg_temp.vt1_raw r'), 'join public.panels p', 'join pg_temp.vt1_panels p');
    execute format('select count(*) from (%s) x where x.panel_id = -990002', v_q) into v_n;
    if v_n = 1 then v_ok := v_ok + 1; else v_gagal := v_gagal + 1; v_catat := v_catat || ' [I3 K17 lama ' || v_n || ' baris, harus 1]'; end if;
  end if;

  raise exception 'HASIL UJI T1 (dibatalkan otomatis): % - % lulus, % gagal.%',
    case when v_gagal = 0 then 'SEMUA LULUS' else 'ADA GAGAL' end, v_ok, v_gagal, v_catat;
end $$;

-- (9) Tanda AKTIF pada 7 proses mekanik. Harapan segera setelah migrasi: 1 baris '(TIDAK ADA TANDA MEKANIK AKTIF)'.
--     Jalankan juga SEBELUM rollback: tanda yang ada harus dibatalkan dulu (rollback berhenti otomatis bila masih ada).
select s.id::text as id, s.panel_id, s.kode_komponen, s.proses, s.status, s.oleh, s.waktu
from public.panel_komponen_status s
where s.proses in ('POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT') and s.dibatalkan_waktu is null
union all
select '(TIDAK ADA TANDA MEKANIK AKTIF)', null, null, null, null, null, null
where not exists (select 1 from public.panel_komponen_status s
                   where s.proses in ('POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT') and s.dibatalkan_waktu is null)
order by 2 nulls first, 4, 3;

-- (10) [SENGAJA GALAT] Hasil K17/K18 data NYATA: lapisan baru = lapisan lama selama belum ada tanda mekanik (tidak menulis apa pun).
--      Harapan: GALAT P0001 "HASIL K17/K18: SAMA - K17 <n> baris, K18 <m> baris (tanpa tanda mekanik aktif)". Kata "BEDA" = GAGAL
--      (kecuali sudah ada tanda mekanik aktif - lihat blok 9; selisih memang diharapkan bila ada).
do $$
declare v_q1 text; v_q2 text; v_a int; v_b int; v_n17 int; v_n18 int; v_tanda int; v_beda text := '';
begin
  select count(*) into v_tanda from public.panel_komponen_status s
   where s.dibatalkan_waktu is null and s.proses in ('POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT');
  v_q1 := public._sql_cek_kesehatan('K17'); v_q2 := public._sql_cek_kesehatan_k1_k27b('K17');
  execute format('select count(*) from ((%s) except all (%s)) x', v_q1, v_q2) into v_a;
  execute format('select count(*) from ((%s) except all (%s)) x', v_q2, v_q1) into v_b;
  execute format('select count(*) from (%s) x', v_q1) into v_n17;
  if v_a + v_b > 0 then v_beda := v_beda || format(' K17 baru-lama %s, lama-baru %s;', v_a, v_b); end if;
  v_q1 := public._sql_cek_kesehatan('K18'); v_q2 := public._sql_cek_kesehatan_k1_k27b('K18');
  execute format('select count(*) from ((%s) except all (%s)) x', v_q1, v_q2) into v_a;
  execute format('select count(*) from ((%s) except all (%s)) x', v_q2, v_q1) into v_b;
  execute format('select count(*) from (%s) x', v_q1) into v_n18;
  if v_a + v_b > 0 then v_beda := v_beda || format(' K18 baru-lama %s, lama-baru %s;', v_a, v_b); end if;
  raise exception 'HASIL K17/K18: % - K17 % baris, K18 % baris (tanda mekanik aktif: %).%',
    case when v_beda = '' then 'SAMA' else 'BEDA' end, v_n17, v_n18, v_tanda, v_beda;
end $$;

-- (11) Jumlah & hak akses 5 RPC + 7 helper tidak berubah. Harapan: 12 baris; helper (_pks_*): definer = false, anon = false,
--      authenticated = false; RPC: definer = true, anon = true, authenticated = true.
select p.proname, p.prosecdef as definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('pratinjau_tandai_komponen', 'tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen', 'atur_daftar_busbar',
      'konfirmasi_daftar_busbar', '_pks_aktor', '_pks_kode_resmi', '_pks_boleh_semua', '_pks_cek', '_pks_jejak', '_pks_kunci', '_pks_tutup_timer')
order by p.proname;
