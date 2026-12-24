-- KOMPONEN "TIDAK DIPAKAI / TIDAK DIPERLUKAN" - RPC (21 Des 2026, tahap 1, DRAF - belum dijalankan).
-- Prasyarat: 20261221010000_komponen_status_tabel.sql, lalu CHECK 20261223020000_komponen_status_cek_semua.sql (diperiksa di blok 0).
-- Satu jalur: matriks Manajemen WO (atur_daftar_busbar) + menu "Tidak diperlukan" Detail Progress
--   (tandai_komponen_tidak_diperlukan / batalkan_tanda_komponen) + konfirmasi_daftar_busbar - semua tulis HANYA di sini.
-- Aturan (keputusan user 21 Des 2026):
--  - Tahap 1 hanya proses 'BUSBAR' dan 9 kode resmi (BUSBAR_KOMPONEN gabungan, constants/panelTypes.ts:195).
--  - (23 Des 2026, A1.1 keputusan user) kode_komponen = '*' berarti SELURUH PROSES itu tidak diperlukan di panel ini.
--    '*' hanya untuk BUSBAR, WIRING CONTROL, WIRING POWER (_pks_boleh_semua; SAMA dgn CHECK 20261223020000).
--    WIRING belum bisa per kode (hanya '*'). PASANG KOMPONEN / QC TEST / PACKING = tahap berikutnya.
--    '*' MENANG: tanda per kode yang masih aktif tetap tersimpan (riwayat) tetapi tertutup '*'; tanda per kode baru saat
--    '*' aktif = tidak ada perubahan ('tercakup_seluruh_proses'). Membatalkan '*' membuat tanda per kode berlaku lagi.
--    atur_daftar_busbar & konfirmasi_daftar_busbar tetap HANYA kode BUSBAR resmi ('*' ditolak di sana).
--  - "Ada jejak kerja" = progres checklist (history/progressByDate/progress/busbarTahap > 0, sama dgn
--    komponenBusbarPunyaData) ATAU legacy busbar_progress > 0 ATAU pernah ada timer ATAU ada progress_checkpoint_log.
--    Ada jejak -> status 'tidak_diperlukan'; tanpa jejak -> 'tidak_dipakai'.
--  - Tidak ada RPC yang menghapus/mengubah progres, riwayat, jadwal, atau baris timer. Satu-satunya tulisan ke tabel
--    lain: timer yang MASIH JALAN untuk panel/kode/proses itu ditutup (kolom selesai diisi; aturan sama dengan
--    vista-pekerja lib/tutupTimerKomponen.ts: timer bertanggal sebelum hari ini WIB -> selesai = mulai, selain itu now()).
--  - Semua aksi dicatat ke activity_log.
--  - (24 Des 2026, peninjau P1 + keputusan user) GUARD TIMER BERBASIS ID: tanda '*' bisa menutup banyak timer sekaligus.
--    Alur wajib aplikasi: pratinjau_tandai_komponen (baca saja: jejak, timer_ids yang akan ditutup, pekerja terdampak,
--    status, tercakup '*') -> admin melihat daftarnya -> tandai_komponen_tidak_diperlukan(..., p_timer_ids_diharapkan =
--    timer_ids pratinjau). '*' tanpa daftar (null) DITOLAK ('{}' = "tidak ada timer" sah). Setelah kunci dipegang: ada timer
--    berjalan di panel/kode/proses itu yang TIDAK ada di daftar -> DITOLAK tanpa menulis apa pun (timer yang sudah berhenti
--    sendiri boleh). Hasil penutupan diperiksa ulang (subset daftar). Kode tunggal: daftar boleh null (perilaku lama).
--    Menggantikan p_timer_diharapkan (jumlah) - jumlah sama dgn timer berbeda lolos (peninjau 24 Des PENTING 2).
--  - (24 Des 2026, keputusan user) _pks_aktor FAIL-CLOSED: akun harus ada tepat satu, is_active = true, divisi = 'admin'.
--  - (24 Des 2026, peninjau S8) keempat RPC tulis punya klausa fungsi lock_timeout = '1s' (user 24 Des: < statement_timeout anon 3 dtk): kunci advisory panel x
--    proses / baris yang ditahan admin lain > 1 dtk -> galat "lock timeout" (coba lagi), bukan menggantung.
--  - (24 Des 2026, peninjau S4) atur_daftar_busbar: panel_id ganda di satu daftar ditolak utuh sebelum diproses;
--    maksimal 20 panel per panggilan.
-- Hak akses: pola catatan_aktor (20261108010000) - p_aktor {"admin": username} dicocokkan ke tabel admins (tepat satu akun,
--   is_active = true, divisi = 'admin'; fail-closed 24 Des). LEBIH KUAT dari koreksi_progres_admin (yang mempercayai p_divisi kiriman klien), tetapi SAMA
--   LEMAHNYA dgn seluruh RPC admin lain: belum ada token sesi, jadi pemegang anon key yang tahu username admin bisa
--   memanggilnya. Satu titik ganti: _pks_aktor (nanti cek token sesi).
-- WAJIB SEBELUM RUN: jalankan verifikasi blok (0c) dan putuskan akun admin aktif yang akan DITOLAK aturan fail-closed
--   (divisi kosong/spasi/beda huruf - padahal Login.tsx menganggap divisi kosong = admin): isi divisi 'admin' utk akun itu,
--   atau terima bahwa akun itu tidak bisa memakai fitur ini. NOTICE di bawah belum tentu tampil di SQL Editor.
-- Rollback : supabase/rollback/20261221020000_komponen_status_rpc_rollback.sql
-- Verifikasi: supabase/verifikasi/20261221020000_komponen_status_rpc_verifikasi.sql

begin;
set local lock_timeout = '5s';

-- (0) Prasyarat - gagal di sini bila berkas tabel 20261221010000 / _angka_progres belum ada (isi plpgsql tidak divalidasi saat CREATE).
do $$ begin
  if to_regclass('public.panel_komponen_status') is null or to_regclass('public.panel_daftar_konfirmasi') is null
     or to_regprocedure('public._angka_progres(text)') is null then
    raise exception 'Prasyarat belum ada: jalankan 20261221010000_komponen_status_tabel.sql dulu (dan _angka_progres dari 20261022010000).';
  end if;
  -- (peninjau 24 Des, PENTING 1) urutan CHECK -> RPC: lapis kedua '*' hanya utk BUSBAR/WIRING harus sudah terpasang
  if not exists (select 1 from pg_constraint where conrelid = 'public.panel_komponen_status'::regclass
                   and conname = 'panel_komponen_status_semua_proses' and convalidated) then
    raise exception 'Prasyarat belum ada: jalankan 20261223020000_komponen_status_cek_semua.sql dulu.';
  end if;
end $$;

-- (24 Des 2026) dampak _pks_aktor fail-closed - INFO saja, tidak membatalkan. Login (Login.tsx) menganggap divisi null = admin,
-- RPC ini TIDAK: akun berikut bisa login sbg admin tetapi ditolak RPC ini (pesan 'akun ini berdivisi kosong'). Lihat verifikasi (3).
do $$
declare v_null int; v_ganda int;
begin
  select count(*) into v_null from public.admins where is_active is true and divisi is distinct from 'admin'
     and (nullif(btrim(divisi), '') is null or lower(btrim(divisi)) = 'admin');
  select count(*) into v_ganda from (select username from public.admins group by username having count(*) > 1) g;
  raise notice 'Info fail-closed: % admin aktif berdivisi kosong/spasi/beda huruf (akan ditolak RPC ini), % username dipakai lebih dari satu akun (ditolak: ambigu).', v_null, v_ganda;
end $$;

-- ── helper (internal, tidak bisa dipanggil klien) ───────────────────────────────────────────────────
create or replace function public._pks_aktor(p_aktor jsonb, out nama text, out username text)
language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare v_n int; v_aktif boolean; v_divisi text;
begin
  if p_aktor is null or jsonb_typeof(p_aktor) <> 'object' or coalesce(p_aktor->>'admin', '') = '' then
    raise exception 'Identitas pengguna tidak dikirim' using errcode = '28000';
  end if;
  -- (24 Des 2026, keputusan user) FAIL-CLOSED: dulu is_active null = aktif & divisi null = admin. Sekarang SETIAP kondisi
  -- harus terbukti; ragu = tolak. Username dicocokkan persis (sama dgn sesi aplikasi). Urutan pesan: ambigu -> tidak ada ->
  -- tidak aktif -> bukan divisi admin. (Pesan berbeda tidak membocorkan hal baru: tabel admins memang terbaca anon - lihat desain.)
  select count(*) into v_n from public.admins a where a.username = p_aktor->>'admin';
  if v_n > 1 then
    raise exception 'Akun admin ambigu: % akun memakai username yang sama - hubungi pengelola sistem.', v_n using errcode = '42501';
  end if;
  if v_n = 0 then raise exception 'Akun admin tidak ditemukan.' using errcode = '42501'; end if;
  select a.nama, a.username, a.is_active, a.divisi into nama, username, v_aktif, v_divisi
    from public.admins a where a.username = p_aktor->>'admin';
  if v_aktif is not true then raise exception 'Akun admin tidak aktif.' using errcode = '42501'; end if;
  if v_divisi is distinct from 'admin' then
    raise exception 'Hanya untuk Admin Produksi (akun ini berdivisi %).', coalesce(nullif(btrim(v_divisi), ''), 'kosong') using errcode = '42501';
  end if;
  if coalesce(btrim(nama), '') = '' then nama := username; end if;
end $$;

-- Daftar kode resmi (per kode, TANPA '*') per proses. Diperluas di sini (satu tempat) untuk proses lain kelak.
-- WIRING CONTROL/POWER: daftar kosong = belum bisa ditandai per kode, hanya seluruh proses ('*').
create or replace function public._pks_kode_resmi(p_proses text) returns text[]
language plpgsql immutable set search_path = pg_catalog, public as $$
begin
  if p_proses = 'BUSBAR' then
    return array['H-BUS','LINE','INCOMING','OUTGOING','NETRAL','GROUND','COUPLER','BUSDUCT','COUPLE-AN'];
  end if;
  if p_proses in ('WIRING CONTROL', 'WIRING POWER') then return '{}'::text[]; end if;
  raise exception 'Proses % belum didukung (tahap ini: BUSBAR, WIRING CONTROL, WIRING POWER).', coalesce(p_proses, '(kosong)') using errcode = '22023';
end $$;

-- Proses yang boleh ditandai SELURUHNYA (kode '*'). WAJIB sama dgn CHECK panel_komponen_status_semua_proses
-- (migrations/20261223020000_komponen_status_cek_semua.sql) dan PROSES_BOLEH_SEMUA di src/lib/kodeDikecualikan.ts.
create or replace function public._pks_boleh_semua(p_proses text) returns boolean
language sql immutable set search_path = pg_catalog, public as $$
  select coalesce(p_proses in ('BUSBAR', 'WIRING CONTROL', 'WIRING POWER'), false);
$$;

-- Validasi panel + kode. p_boleh_arsip: batal tanda boleh untuk panel yang sudah diarsip (id sama di panels_archived).
create or replace function public._pks_cek(p_panel_id bigint, p_kode text, p_proses text, p_boleh_arsip boolean default false,
  out panel_nama text, out proyek text, out wo_number text)
language plpgsql stable security invoker set search_path = pg_catalog, public as $$
begin
  if p_kode = '*' then
    if not public._pks_boleh_semua(p_proses) then
      raise exception 'Proses % tidak bisa ditandai seluruhnya (tahap ini: BUSBAR, WIRING CONTROL, WIRING POWER).', coalesce(p_proses, '(kosong)') using errcode = '22023';
    end if;
  elsif p_kode is null or not (p_kode = any(public._pks_kode_resmi(p_proses))) then
    raise exception 'Kode % bukan kode % resmi%.', coalesce(p_kode, '(kosong)'), p_proses,
      case when cardinality(public._pks_kode_resmi(p_proses)) = 0 then ' (proses ini hanya bisa ditandai seluruhnya)' else '' end
      using errcode = '22023';
  end if;
  select btrim(p.nama), w.proyek, w.wo into panel_nama, proyek, wo_number
    from public.panels p left join public.work_orders w on w.id = p.wo_id
   where p.id = p_panel_id and p.deleted_at is null and (w.id is null or w.deleted_at is null);
  if panel_nama is null and p_boleh_arsip then
    select btrim(pa.nama), pa.proyek_snapshot, pa.wo_number_snapshot into panel_nama, proyek, wo_number
      from public.panels_archived pa where pa.id = p_panel_id;
  end if;
  if panel_nama is null then raise exception 'Panel % tidak ada / sudah dihapus / sudah diarsip.', p_panel_id using errcode = '22023'; end if;
end $$;

-- Jejak kerja satu panel x kode x proses. Dipakai menentukan status & disimpan sebagai bukti.
-- p_kode = '*' (seluruh proses): jejak digabung atas kode-kode proses itu - BUSBAR: 9 kode resmi; WIRING: semua kode
--   checklist panel. progres/progres_legacy/tahap_maks = MAKSIMUM antar kode; kode_berjejak = kode yang punya jejak
--   progres; timer & checkpoint = kode apa pun utk proses itu. Untuk satu kode hasilnya sama dgn draf 21 Des
--   (busbarTahap & legacy busbar_progress hanya dibaca utk BUSBAR - tahap 1 memang hanya BUSBAR).
create or replace function public._pks_jejak(p_panel_id bigint, p_kode text, p_proses text) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare
  v_checklist jsonb; v_legacy jsonb; v_kodes text[]; k text; v_cl jsonb; v_hist jsonb; v_bydate jsonb; v_bt jsonb;
  v_p numeric; v_t numeric; v_l numeric;
  v_prog numeric := 0; v_leg numeric := 0; v_tahap numeric := 0; v_punya boolean := false; v_berjejak text[] := '{}';
  v_timer boolean := false; v_jalan boolean := false; v_cp boolean := false; v_semua boolean := coalesce(p_kode = '*', false);
begin
  if p_kode is null or p_proses is null then raise exception 'Kode/proses kosong.' using errcode = '22023'; end if;
  select p.checklist::jsonb, p.busbar_progress::jsonb into v_checklist, v_legacy from public.panels p where p.id = p_panel_id;
  if not v_semua then v_kodes := array[p_kode];
  elsif p_proses = 'BUSBAR' then v_kodes := public._pks_kode_resmi('BUSBAR');
  elsif jsonb_typeof(v_checklist) = 'object' then
    select coalesce(array_agg(x order by x), '{}') into v_kodes from jsonb_object_keys(v_checklist) x;
  else v_kodes := '{}'; end if;

  foreach k in array v_kodes loop
    v_p := 0; v_t := 0; v_l := 0;
    v_cl := case when jsonb_typeof(v_checklist) = 'object' then v_checklist -> k end;
    if jsonb_typeof(v_cl) = 'object' then
      v_hist   := case when jsonb_typeof(v_cl->'history'->p_proses) = 'array' then v_cl->'history'->p_proses else '[]'::jsonb end;
      v_bydate := case when jsonb_typeof(v_cl->'progressByDate'->p_proses) = 'object' then v_cl->'progressByDate'->p_proses else '{}'::jsonb end;
      v_p      := public._angka_progres(v_cl->'progress'->>p_proses);
      if jsonb_array_length(v_hist) > 0 or v_bydate <> '{}'::jsonb or v_p > 0 then v_punya := true; v_berjejak := v_berjejak || k; end if;
      if p_proses = 'BUSBAR' then
        v_bt := case when jsonb_typeof(v_cl->'busbarTahap') = 'object' then v_cl->'busbarTahap' else '{}'::jsonb end;
        select coalesce(max(public._angka_progres(t.value->>'progress')), 0) into v_t
          from jsonb_each(v_bt) t where jsonb_typeof(t.value) = 'object';
      end if;
    end if;
    if p_proses = 'BUSBAR' and jsonb_typeof(v_legacy) = 'object' then v_l := public._angka_progres(v_legacy->>k); end if;
    if (v_t > 0 or v_l > 0) and not (k = any(v_berjejak)) then v_berjejak := v_berjejak || k; end if;
    v_prog := greatest(v_prog, v_p); v_tahap := greatest(v_tahap, v_t); v_leg := greatest(v_leg, v_l);
  end loop;

  -- exists (bukan count): cukup tahu ada/tidak; lihat pra-cek indeks di verifikasi.
  v_timer := exists (select 1 from public.fcs_timer_kerja t where t.panel_id = p_panel_id and t.proses = p_proses
                       and (v_semua or t.kode_komponen = p_kode));
  v_jalan := v_timer and exists (select 1 from public.fcs_timer_kerja t where t.panel_id = p_panel_id and t.proses = p_proses
                                   and (v_semua or t.kode_komponen = p_kode) and t.selesai is null);
  v_cp := exists (select 1 from public.progress_checkpoint_log l where l.panel_id = p_panel_id and l.proses = p_proses
                    and (v_semua or l.kode_komponen = p_kode));
  return jsonb_build_object(
    'progres', v_prog, 'progres_legacy', v_leg, 'tahap_maks', v_tahap, 'punya_data', v_punya,
    'ada_timer', v_timer, 'ada_timer_jalan', v_jalan, 'ada_checkpoint', v_cp,
    'seluruh_proses', v_semua, 'kode_berjejak', to_jsonb(v_berjejak),
    'ada_jejak', (v_punya or v_leg > 0 or v_tahap > 0 or v_timer or v_cp));
end $$;

-- Kunci per PANEL x PROSES selama transaksi (semua RPC memakai kunci yang sama -> antre, tanpa deadlock antar kode;
-- tidak mengunci baris panels sehingga simpanan operator tidak tertahan). Dipanggil dgn p_kode = '*'.
create or replace function public._pks_kunci(p_panel_id bigint, p_kode text, p_proses text) returns void
language sql volatile set search_path = pg_catalog, public as $$
  select pg_advisory_xact_lock(hashtextextended(format('pks|%s|%s|%s', p_panel_id, p_kode, p_proses), 0));
$$;

-- Tutup timer yang masih jalan (tidak menghapus baris). Aturan = vista-pekerja tutupTimerKomponenSelesai.
-- p_kode = '*': semua timer proses itu di panel ini (kode apa pun).
create or replace function public._pks_tutup_timer(p_panel_id bigint, p_kode text, p_proses text) returns bigint[]
language plpgsql volatile security invoker set search_path = pg_catalog, public as $$
declare v_hari date := (now() at time zone 'Asia/Jakarta')::date; v_ids bigint[];
begin
  with t as (
    update public.fcs_timer_kerja k
       set selesai = case when k.tanggal::date < v_hari then k.mulai else now() end
     where k.panel_id = p_panel_id and (p_kode = '*' or k.kode_komponen = p_kode) and k.proses = p_proses and k.selesai is null
    returning k.id)
  select coalesce(array_agg(id order by id), '{}') into v_ids from t;
  return v_ids;
end $$;

-- ── RPC 0: PRATINJAU tandai (baca saja, peninjau P1) ────────────────────────────────────────────────
-- STABLE: PostgreSQL menolak INSERT/UPDATE/DELETE yang ditulis langsung di fungsi stable -> tanpa tulis SELAMA pratinjau hanya
-- memanggil fungsi STABLE/IMMUTABLE (_pks_aktor, _pks_cek, _pks_jejak; fungsi VOLATILE yang dipanggil tetap bisa menulis -
-- pasca-cek memeriksa volatilitas ketiganya). Tanpa kunci (angka bisa berubah
-- sebelum tandai dijalankan; itulah gunanya p_timer_ids_diharapkan). Hasil:
--   {hasil: 'akan_ditandai' | 'sudah_ditandai' | 'tercakup_seluruh_proses', status_dipakai, status_aktif, jejak,
--    timer_jalan, pekerja_terdampak, timer_ids, pekerja_ids, tercakup_seluruh_proses, panel, proyek, wo_number}
create or replace function public.pratinjau_tandai_komponen(p_aktor jsonb, p_panel_id bigint, p_kode text, p_proses text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare a record; c record; v_j jsonb; v_n int; v_pk int; v_ids bigint[]; v_pids bigint[]; v_ada record; v_semua record; v_hasil text;
begin
  select * into a from public._pks_aktor(p_aktor);
  select * into c from public._pks_cek(p_panel_id, p_kode, p_proses, false);
  select s.id, s.status into v_ada from public.panel_komponen_status s
   where s.panel_id = p_panel_id and s.kode_komponen = p_kode and s.proses = p_proses and s.dibatalkan_waktu is null;
  select s.id, s.status into v_semua from public.panel_komponen_status s
   where p_kode <> '*' and s.panel_id = p_panel_id and s.kode_komponen = '*' and s.proses = p_proses and s.dibatalkan_waktu is null;
  v_hasil := case when v_ada.id is not null then 'sudah_ditandai' when v_semua.id is not null then 'tercakup_seluruh_proses' else 'akan_ditandai' end;
  v_j := public._pks_jejak(p_panel_id, p_kode, p_proses);
  -- filter timer SAMA PERSIS dgn _pks_tutup_timer & guard di tandai_komponen_tidak_diperlukan (ubah ketiganya bersamaan)
  select count(*)::int, count(distinct k.pekerja_id)::int, coalesce(array_agg(k.id order by k.id), '{}'),
         coalesce(array_agg(distinct k.pekerja_id::bigint) filter (where k.pekerja_id is not null), '{}')
    into v_n, v_pk, v_ids, v_pids from public.fcs_timer_kerja k
   where k.panel_id = p_panel_id and (p_kode = '*' or k.kode_komponen = p_kode) and k.proses = p_proses and k.selesai is null;
  return jsonb_build_object(
    'hasil', v_hasil,
    'status_dipakai', case when v_hasil <> 'akan_ditandai' then null
                           when (v_j->>'ada_jejak')::boolean then 'tidak_diperlukan' else 'tidak_dipakai' end,
    'status_aktif', coalesce(v_ada.status, v_semua.status),
    'jejak', v_j,
    -- timer hanya ditutup bila tanda BARU dibuat; sudah/tercakup = 0 yang akan ditutup
    'timer_jalan', case when v_hasil = 'akan_ditandai' then v_n else 0 end,
    'pekerja_terdampak', case when v_hasil = 'akan_ditandai' then v_pk else 0 end,
    -- timer_ids = daftar yang WAJIB dikirim balik ke tandai (p_timer_ids_diharapkan); pekerja_ids utk ditampilkan UI
    'timer_ids', to_jsonb(case when v_hasil = 'akan_ditandai' then v_ids else '{}'::bigint[] end),
    'pekerja_ids', to_jsonb(case when v_hasil = 'akan_ditandai' then v_pids else '{}'::bigint[] end),
    'tercakup_seluruh_proses', v_semua.id is not null,
    'panel', c.panel_nama, 'proyek', c.proyek, 'wo_number', c.wo_number);
end $$;

-- ── RPC 1: tandai satu kode tidak diperlukan / tidak dipakai (Detail Progress) ─────────────────────
-- (24 Des 2026) tanda tangan draf lama (6 argumen; 7 argumen dgn p_timer_diharapkan int) dibuang bila pernah terpasang di
-- lingkungan uji -> tidak ada overload.
drop function if exists public.tandai_komponen_tidak_diperlukan(jsonb, bigint, text, text, text, text);
drop function if exists public.tandai_komponen_tidak_diperlukan(jsonb, bigint, text, text, text, text, int);
create or replace function public.tandai_komponen_tidak_diperlukan(p_aktor jsonb, p_panel_id bigint, p_kode text, p_proses text,
  p_alasan text, p_catatan text default null, p_timer_ids_diharapkan bigint[] default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public set lock_timeout = '1s' as $$
declare a record; c record; v_j jsonb; v_timer bigint[]; v_ada record; v_status text; v_id bigint; v_obj text; v_luar bigint[]; v_pk int;
begin
  select * into a from public._pks_aktor(p_aktor);
  if coalesce(length(btrim(p_alasan)), 0) not between 5 and 500 then raise exception 'Alasan wajib 5-500 huruf.' using errcode = '22023'; end if;
  if length(coalesce(p_catatan, '')) > 2000 then raise exception 'Catatan maksimal 2000 huruf.' using errcode = '22023'; end if;
  -- guard P1 (berbasis id): '*' wajib membawa daftar timer_ids hasil pratinjau ('{}' = pratinjau tanpa timer, sah)
  if p_kode = '*' and p_timer_ids_diharapkan is null then
    raise exception 'Tanda seluruh proses wajib menyertakan daftar timer berjalan dari pratinjau (p_timer_ids_diharapkan, boleh kosong).' using errcode = '22023';
  end if;
  -- null di dalam daftar membuat "id = any(daftar)" bernilai null (bukan false) -> timer di luar daftar bisa lolos; tolak.
  if cardinality(p_timer_ids_diharapkan) > 1000 then
    raise exception 'Daftar timer dari pratinjau terlalu panjang (maks 1000).' using errcode = '22023';
  end if;
  if array_ndims(p_timer_ids_diharapkan) > 1 then
    raise exception 'Daftar timer dari pratinjau harus satu dimensi.' using errcode = '22023';
  end if;
  if array_position(p_timer_ids_diharapkan, null) is not null then
    raise exception 'Daftar timer dari pratinjau tidak boleh memuat nilai kosong.' using errcode = '22023';
  end if;
  select * into c from public._pks_cek(p_panel_id, p_kode, p_proses, false);
  perform public._pks_kunci(p_panel_id, '*', p_proses);
  v_obj := case when p_kode = '*' then 'seluruh proses ' || p_proses else p_kode || ' ' || p_proses end;

  select s.id, s.status into v_ada from public.panel_komponen_status s
   where s.panel_id = p_panel_id and s.kode_komponen = p_kode and s.proses = p_proses and s.dibatalkan_waktu is null for update;
  if found then                     -- idempoten: tanda aktif tetap, tidak ditimpa, timer TIDAK ditutup lagi (peninjau keamanan T3)
    return jsonb_build_object('hasil', 'sudah_ditandai', 'id', v_ada.id, 'status', v_ada.status, 'timer_dihentikan', '[]'::jsonb);
  end if;
  -- '*' MENANG: seluruh proses sudah ditandai -> tanda per kode tidak mengubah apa pun (timer juga tidak disentuh).
  if p_kode <> '*' then
    select s.id, s.status into v_ada from public.panel_komponen_status s
     where s.panel_id = p_panel_id and s.kode_komponen = '*' and s.proses = p_proses and s.dibatalkan_waktu is null;
    if found then
      return jsonb_build_object('hasil', 'tercakup_seluruh_proses', 'id', v_ada.id, 'status', v_ada.status, 'timer_dihentikan', '[]'::jsonb);
    end if;
  end if;

  -- guard P1: SETELAH kunci dipegang, timer berjalan yang TIDAK ada di daftar pratinjau -> tolak, tanpa tulis. Timer di daftar
  -- yang sudah berhenti sendiri boleh (tidak ikut ditutup).
  --   (filter SAMA PERSIS dgn _pks_tutup_timer & pratinjau_tandai_komponen - ubah ketiganya bersamaan)
  if p_timer_ids_diharapkan is not null then
    select coalesce(array_agg(k.id order by k.id), '{}'), count(distinct k.pekerja_id)::int into v_luar, v_pk from public.fcs_timer_kerja k
     where k.panel_id = p_panel_id and (p_kode = '*' or k.kode_komponen = p_kode) and k.proses = p_proses and k.selesai is null
       and not (k.id = any(p_timer_ids_diharapkan));
    if cardinality(v_luar) > 0 then
      raise exception 'Ada % timer berjalan (% pekerja) untuk % yang tidak ada di pratinjau (id: %). Tidak ada yang diubah - buka pratinjau lagi.',
        cardinality(v_luar), v_pk, v_obj, left(array_to_string(v_luar, ', '), 200)
        using errcode = '55000'; -- bukan 40001 (serialization_failure bisa diulang otomatis oleh klien/pooler)
    end if;
  end if;

  v_j := public._pks_jejak(p_panel_id, p_kode, p_proses);
  v_timer := public._pks_tutup_timer(p_panel_id, p_kode, p_proses); -- hanya saat tanda BARU dibuat
  -- timer yang dimulai operator di antara pemeriksaan & update (kunci advisory tidak menahan operator): yang BENAR-BENAR
  -- ditutup harus subset daftar pratinjau; raise membatalkan update timer di atas -> tetap tanpa tulis.
  if p_timer_ids_diharapkan is not null and not (v_timer <@ p_timer_ids_diharapkan) then
    raise exception 'Timer berjalan bertambah saat menyimpan (id di luar pratinjau: %). Tidak ada yang diubah - buka pratinjau lagi.',
      left(array_to_string(array(select unnest(v_timer) except select unnest(p_timer_ids_diharapkan)), ', '), 200)
      using errcode = '55000'; -- bukan 40001 (serialization_failure bisa diulang otomatis oleh klien/pooler)
  end if;

  v_status := case when (v_j->>'ada_jejak')::boolean then 'tidak_diperlukan' else 'tidak_dipakai' end;
  insert into public.panel_komponen_status (panel_id, kode_komponen, proses, status, alasan, catatan, progres_saat_ditandai,
      jejak_saat_ditandai, timer_dihentikan, oleh, oleh_username)
  values (p_panel_id, p_kode, p_proses, v_status, btrim(p_alasan), nullif(btrim(coalesce(p_catatan, '')), ''),
      least(100, greatest((v_j->>'progres')::numeric, (v_j->>'progres_legacy')::numeric)), v_j, v_timer, a.nama, a.username)
  returning id into v_id;

  insert into public.activity_log (user_name, action, description, module, halaman, panel, proyek, wo_number)
  values (a.nama, case when v_status = 'tidak_diperlukan' then 'KOMPONEN TIDAK DIPERLUKAN' else 'KOMPONEN TIDAK DIPAKAI' end,
          format('%s %s ditandai %s (progres%s %s%%, pernah ada timer %s, timer dihentikan %s). Alasan: %s',
                 c.panel_nama, v_obj, v_status, case when p_kode = '*' then ' tertinggi' else '' end, v_j->>'progres',
                 v_j->>'ada_timer', cardinality(v_timer), btrim(p_alasan)),
          'wo', 'Detail Progres', c.panel_nama, c.proyek, c.wo_number);
  return jsonb_build_object('hasil', 'ditandai', 'id', v_id, 'status', v_status, 'jejak', v_j, 'timer_dihentikan', to_jsonb(v_timer),
                            'timer_ids_diharapkan', to_jsonb(p_timer_ids_diharapkan));
end $$;

-- ── RPC 2: batalkan tanda aktif (riwayat tetap; timer yang dihentikan TIDAK dijalankan ulang) ──────
create or replace function public.batalkan_tanda_komponen(p_aktor jsonb, p_panel_id bigint, p_kode text, p_proses text, p_alasan text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public set lock_timeout = '1s' as $$
declare a record; c record; v_ada record;
begin
  select * into a from public._pks_aktor(p_aktor);
  if coalesce(length(btrim(p_alasan)), 0) not between 5 and 500 then raise exception 'Alasan pembatalan wajib 5-500 huruf.' using errcode = '22023'; end if;
  select * into c from public._pks_cek(p_panel_id, p_kode, p_proses, true);
  perform public._pks_kunci(p_panel_id, '*', p_proses);
  select s.id, s.status into v_ada from public.panel_komponen_status s
   where s.panel_id = p_panel_id and s.kode_komponen = p_kode and s.proses = p_proses and s.dibatalkan_waktu is null for update;
  if not found then return jsonb_build_object('hasil', 'tidak_ada_tanda_aktif'); end if;
  update public.panel_komponen_status
     set dibatalkan_waktu = now(), dibatalkan_oleh = a.nama, dibatalkan_username = a.username, alasan_batal = btrim(p_alasan)
   where id = v_ada.id;
  insert into public.activity_log (user_name, action, description, module, halaman, panel, proyek, wo_number)
  values (a.nama, 'BATAL TANDA KOMPONEN', case when p_kode = '*'
            then format('Tanda %s %s seluruh proses %s dibatalkan - proses kembali dihitung (tanda per kode yang masih aktif berlaku lagi). Alasan: %s',
                        v_ada.status, c.panel_nama, p_proses, btrim(p_alasan))
            else format('Tanda %s %s %s %s dibatalkan - kode kembali dihitung. Alasan: %s',
                        v_ada.status, c.panel_nama, p_kode, p_proses, btrim(p_alasan)) end,
          'wo', 'Detail Progres', c.panel_nama, c.proyek, c.wo_number);
  return jsonb_build_object('hasil', 'dibatalkan', 'id', v_ada.id, 'status', v_ada.status);
end $$;

-- ── RPC 3: matriks daftar busbar beberapa panel sekaligus (Manajemen WO) ───────────────────────────
-- p_daftar = [{"panel_id": 634, "cabut": ["LINE"], "pasang": ["INCOMING"]}, ...]   (maks 20 panel; panel_id unik; diproses urut panel_id)
--   cabut  : kode dicabut dari daftar -> baris 'tidak_dipakai'. DITOLAK bila kode sudah punya jejak kerja
--            (harus lewat tandai_komponen_tidak_diperlukan, dengan alasan per kode).
--   pasang : kode dikembalikan ke daftar -> tanda 'tidak_dipakai' aktif dibatalkan. Tanda 'tidak_diperlukan'
--            DITOLAK di sini (harus lewat batalkan_tanda_komponen).
-- Atomik PER PANEL: satu kode ditolak -> seluruh perubahan panel itu tidak ditulis; panel lain tetap diproses.
-- Hasil: [{"panel_id", "hasil": ok|ditolak|gagal, "dicabut", "dipasang", "tidak_berubah", "ditolak": [{kode, alasan}], "pesan"}]
create or replace function public.atur_daftar_busbar(p_aktor jsonb, p_daftar jsonb, p_alasan text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public set lock_timeout = '1s' as $$
declare
  a record; c record; it jsonb; v_panel bigint; v_cabut text[]; v_pasang text[]; k text; v_j jsonb; v_ada record;
  v_dicabut text[]; v_dipasang text[]; v_tetap text[]; v_tolak jsonb; v_jejak jsonb; v_hasil jsonb := '[]'::jsonb;
  v_resmi text[] := public._pks_kode_resmi('BUSBAR'); v_ganda text;
begin
  select * into a from public._pks_aktor(p_aktor);
  if coalesce(length(btrim(p_alasan)), 0) not between 5 and 500 then raise exception 'Alasan wajib 5-500 huruf.' using errcode = '22023'; end if;
  if p_daftar is null or jsonb_typeof(p_daftar) <> 'array' or jsonb_array_length(p_daftar) = 0 then
    raise exception 'Daftar panel kosong / bukan array.' using errcode = '22023'; end if;
  if jsonb_array_length(p_daftar) > 20 then raise exception 'Maksimal 20 panel per simpan.' using errcode = '22023'; end if;
  -- (peninjau S4) panel_id ganda -> seluruh daftar ditolak SEBELUM apa pun diproses (dibanding sbg angka: "0634" = "634").
  select string_agg(g.id::text, ', ' order by g.id) into v_ganda
    from (select x.id from (select (value->>'panel_id')::numeric as id from jsonb_array_elements(p_daftar)
                             where jsonb_typeof(value) = 'object' and coalesce(value->>'panel_id', '') ~ '^[0-9]+$') x
           group by x.id having count(*) > 1) g;
  if v_ganda is not null then raise exception 'panel_id ganda di daftar: % - gabungkan dulu per panel.', v_ganda using errcode = '22023'; end if;

  -- urut panel_id (angka) supaya dua admin yang menyimpan bersamaan mengunci dalam urutan yang sama
  for it in select value from jsonb_array_elements(p_daftar)
            order by case when coalesce(value->>'panel_id', '') ~ '^[0-9]+$' then (value->>'panel_id')::numeric end nulls first loop
    v_panel := null; v_dicabut := '{}'; v_dipasang := '{}'; v_tetap := '{}'; v_tolak := '[]'::jsonb; v_jejak := '{}'::jsonb;
    begin                                                            -- subtransaksi = atomik per panel
      if jsonb_typeof(it) <> 'object' or coalesce(it->>'panel_id', '') !~ '^[0-9]+$' then
        raise exception 'Butir daftar tanpa panel_id angka: %', left(it::text, 200) using errcode = '22023'; end if;
      v_panel := (it->>'panel_id')::bigint;
      if (it ? 'cabut' and jsonb_typeof(it->'cabut') <> 'array') or (it ? 'pasang' and jsonb_typeof(it->'pasang') <> 'array') then
        raise exception 'cabut/pasang harus array kode.' using errcode = '22023'; end if;
      if jsonb_array_length(coalesce(it->'cabut', '[]')) > 9 or jsonb_array_length(coalesce(it->'pasang', '[]')) > 9 then
        raise exception 'cabut/pasang maksimal 9 kode per panel.' using errcode = '22023'; end if;
      select coalesce(array_agg(distinct x order by x), '{}') into v_cabut  from jsonb_array_elements_text(coalesce(it->'cabut',  '[]')) x;
      select coalesce(array_agg(distinct x order by x), '{}') into v_pasang from jsonb_array_elements_text(coalesce(it->'pasang', '[]')) x;
      if v_cabut && v_pasang then raise exception 'Kode sama di cabut & pasang: %', array_to_string(array(select unnest(v_cabut) intersect select unnest(v_pasang)), ', ') using errcode = '22023'; end if;
      select * into c from public._pks_cek(v_panel, 'LINE', 'BUSBAR', false); -- cek panel saja; kode diperiksa per butir di bawah
      perform public._pks_kunci(v_panel, '*', 'BUSBAR');               -- satu kunci per panel

      -- 0) seluruh proses BUSBAR sudah ditandai ('*' menang) -> matriks per kode tidak berarti; panel ini ditolak utuh.
      --    Butir tanpa perubahan (cabut & pasang kosong) tidak ditolak (peninjau S1).
      if cardinality(v_cabut || v_pasang) > 0
         and exists (select 1 from public.panel_komponen_status s where s.panel_id = v_panel and s.proses = 'BUSBAR'
                   and s.kode_komponen = '*' and s.dibatalkan_waktu is null) then
        v_tolak := v_tolak || jsonb_build_object('kode', '*', 'alasan',
          'seluruh proses BUSBAR panel ini ditandai tidak diperlukan - batalkan tanda seluruh proses dulu di Detail Progress');
      end if;

      -- 1) periksa semua kode dulu (urut, kunci dipegang sampai akhir transaksi). '*' bukan kode resmi -> ditolak di sini.
      foreach k in array (case when jsonb_array_length(v_tolak) = 0 then v_cabut || v_pasang else '{}'::text[] end) loop
        if k is null or not (k = any(v_resmi)) then v_tolak := v_tolak || jsonb_build_object('kode', k, 'alasan', 'kode kosong / bukan kode BUSBAR resmi'); continue; end if;
        select s.id, s.status into v_ada from public.panel_komponen_status s
         where s.panel_id = v_panel and s.kode_komponen = k and s.proses = 'BUSBAR' and s.dibatalkan_waktu is null;
        if k = any(v_cabut) then
          if v_ada.id is not null then v_tetap := v_tetap || k; continue; end if;
          v_j := public._pks_jejak(v_panel, k, 'BUSBAR');
          if (v_j->>'ada_jejak')::boolean then
            v_tolak := v_tolak || jsonb_build_object('kode', k, 'alasan', format(
              'sudah ada jejak kerja (progres %s%%, timer %s, log %s) - pakai "Tidak diperlukan" di Detail Progress',
              v_j->>'progres', v_j->>'ada_timer', v_j->>'ada_checkpoint'));
          else v_dicabut := v_dicabut || k; v_jejak := v_jejak || jsonb_build_object(k, v_j); end if;
        else
          if v_ada.id is null then v_tetap := v_tetap || k;
          elsif v_ada.status = 'tidak_diperlukan' then
            v_tolak := v_tolak || jsonb_build_object('kode', k, 'alasan', 'ditandai "tidak diperlukan" - batalkan lewat Batalkan tanda di Detail Progress');
          else v_dipasang := v_dipasang || k; end if;
        end if;
      end loop;

      if jsonb_array_length(v_tolak) > 0 then                       -- atomik: tidak ada yang ditulis utk panel ini
        v_hasil := v_hasil || jsonb_build_object('panel_id', v_panel, 'hasil', 'ditolak', 'dicabut', '[]'::jsonb, 'dipasang', '[]'::jsonb,
                     'tidak_berubah', to_jsonb(v_tetap), 'ditolak', v_tolak);
        continue;
      end if;

      -- 2) tulis
      foreach k in array v_dicabut loop
        insert into public.panel_komponen_status (panel_id, kode_komponen, proses, status, alasan, progres_saat_ditandai,
            jejak_saat_ditandai, oleh, oleh_username)
        values (v_panel, k, 'BUSBAR', 'tidak_dipakai', btrim(p_alasan), 0, v_jejak -> k, a.nama, a.username);
      end loop;
      update public.panel_komponen_status
         set dibatalkan_waktu = now(), dibatalkan_oleh = a.nama, dibatalkan_username = a.username, alasan_batal = btrim(p_alasan)
       where panel_id = v_panel and proses = 'BUSBAR' and dibatalkan_waktu is null and status = 'tidak_dipakai' and kode_komponen = any(v_dipasang);

      if cardinality(v_dicabut) + cardinality(v_dipasang) > 0 then
        insert into public.activity_log (user_name, action, description, module, halaman, panel, proyek, wo_number)
        values (a.nama, 'ATUR DAFTAR BUSBAR', format('%s: dicabut [%s], dikembalikan [%s]. Alasan: %s', c.panel_nama,
                array_to_string(v_dicabut, ', '), array_to_string(v_dipasang, ', '), btrim(p_alasan)),
                'wo', 'Manajemen WO', c.panel_nama, c.proyek, c.wo_number);
      end if;
      v_hasil := v_hasil || jsonb_build_object('panel_id', v_panel, 'hasil', 'ok', 'dicabut', to_jsonb(v_dicabut),
                   'dipasang', to_jsonb(v_dipasang), 'tidak_berubah', to_jsonb(v_tetap), 'ditolak', '[]'::jsonb);
    exception when others then                                       -- panel ini dibatalkan, panel lain jalan terus
      v_hasil := v_hasil || jsonb_build_object('panel_id', v_panel, 'hasil', 'gagal', 'pesan', sqlerrm);
    end;
  end loop;
  return v_hasil;
end $$;

-- ── RPC 4: konfirmasi daftar per panel x proses ────────────────────────────────────────────────────
create or replace function public.konfirmasi_daftar_busbar(p_aktor jsonb, p_panel_id bigint, p_proses text default 'BUSBAR')
returns jsonb language plpgsql security definer set search_path = pg_catalog, public set lock_timeout = '1s' as $$
declare a record; c record; v_waktu timestamptz; v_n int; v_semua boolean;
begin
  select * into a from public._pks_aktor(p_aktor);
  -- (23 Des 2026) konfirmasi daftar = daftar kode BUSBAR saja; WIRING hanya punya tanda seluruh proses ('*').
  if p_proses is distinct from 'BUSBAR' then raise exception 'Konfirmasi daftar hanya untuk BUSBAR.' using errcode = '22023'; end if;
  select * into c from public._pks_cek(p_panel_id, (public._pks_kode_resmi(p_proses))[1], p_proses, false);
  insert into public.panel_daftar_konfirmasi (panel_id, proses, dikonfirmasi_oleh, dikonfirmasi_username, dikonfirmasi_waktu)
  values (p_panel_id, p_proses, a.nama, a.username, now())
  on conflict (panel_id, proses) do update set dikonfirmasi_oleh = excluded.dikonfirmasi_oleh,
      dikonfirmasi_username = excluded.dikonfirmasi_username, dikonfirmasi_waktu = excluded.dikonfirmasi_waktu
  returning dikonfirmasi_waktu into v_waktu;
  -- '*' bukan "kode" - dihitung terpisah (peninjau S2).
  select count(*) filter (where kode_komponen <> '*'), coalesce(bool_or(kode_komponen = '*'), false) into v_n, v_semua
    from public.panel_komponen_status where panel_id = p_panel_id and proses = p_proses and dibatalkan_waktu is null;
  insert into public.activity_log (user_name, action, description, module, halaman, panel, proyek, wo_number)
  values (a.nama, 'KONFIRMASI DAFTAR BUSBAR', format('Daftar %s %s dikonfirmasi (%s kode dikecualikan%s).', p_proses, c.panel_nama, v_n,
          case when v_semua then '; seluruh proses ditandai tidak diperlukan' else '' end),
          'wo', 'Manajemen WO', c.panel_nama, c.proyek, c.wo_number);
  return jsonb_build_object('panel_id', p_panel_id, 'proses', p_proses, 'dikonfirmasi_waktu', v_waktu, 'jumlah_dikecualikan', v_n,
                            'seluruh_proses', v_semua);
end $$;

-- ── hak akses ───────────────────────────────────────────────────────────────────────────────────────
-- helper internal: tidak bisa dipanggil klien
revoke all on function public._pks_aktor(jsonb), public._pks_kode_resmi(text), public._pks_boleh_semua(text), public._pks_cek(bigint, text, text, boolean),
  public._pks_jejak(bigint, text, text), public._pks_kunci(bigint, text, text), public._pks_tutup_timer(bigint, text, text)
  from public, anon, authenticated;
-- RPC yang dipanggil aplikasi admin (anon key): revoke public + grant anon, authenticated (pola repo)
revoke all on function public.pratinjau_tandai_komponen(jsonb, bigint, text, text),
  public.tandai_komponen_tidak_diperlukan(jsonb, bigint, text, text, text, text, bigint[]), public.batalkan_tanda_komponen(jsonb, bigint, text, text, text),
  public.atur_daftar_busbar(jsonb, jsonb, text), public.konfirmasi_daftar_busbar(jsonb, bigint, text) from public;
grant execute on function public.pratinjau_tandai_komponen(jsonb, bigint, text, text),
  public.tandai_komponen_tidak_diperlukan(jsonb, bigint, text, text, text, text, bigint[]), public.batalkan_tanda_komponen(jsonb, bigint, text, text, text),
  public.atur_daftar_busbar(jsonb, jsonb, text), public.konfirmasi_daftar_busbar(jsonb, bigint, text) to anon, authenticated;

-- ── pasca-cek dalam transaksi yang sama (peninjau S5): gagal -> seluruh berkas batal ─────────────────
do $$
declare v_n int; v_salah text;
begin
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('pratinjau_tandai_komponen', 'tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen', 'atur_daftar_busbar',
         'konfirmasi_daftar_busbar', '_pks_aktor', '_pks_kode_resmi', '_pks_boleh_semua', '_pks_cek', '_pks_jejak', '_pks_kunci', '_pks_tutup_timer');
  -- 12 = 5 RPC + 7 helper; overload (mis. tandai versi 6 argumen / 7 argumen int yang tertinggal) membuat angka > 12
  if v_n <> 12 then raise exception 'Pasca-cek: % fungsi (harus 12) - ada overload/nama ganda/hilang, transaksi dibatalkan.', v_n; end if;
  select string_agg(p.proname, ', ') into v_salah from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like '\_pks\_%'
     and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  if v_salah is not null then raise exception 'Pasca-cek: helper bisa dipanggil klien: %', v_salah; end if;
  -- (peninjau keamanan S-4) helper tetap INVOKER & semua fungsi memakai search_path pg_catalog, public
  select string_agg(p.proname, ', ') into v_salah from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and (p.proname like '\_pks\_%' or p.proname in ('pratinjau_tandai_komponen', 'tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen',
         'atur_daftar_busbar', 'konfirmasi_daftar_busbar'))
     and ((p.proname like '\_pks\_%' and p.prosecdef) or not coalesce(p.proconfig @> array['search_path=pg_catalog, public'], false));
  if v_salah is not null then raise exception 'Pasca-cek: helper DEFINER / search_path salah: %', v_salah; end if;
  select string_agg(p.proname, ', ') into v_salah from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('pratinjau_tandai_komponen', 'tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen', 'atur_daftar_busbar', 'konfirmasi_daftar_busbar')
     and (not p.prosecdef or not has_function_privilege('anon', p.oid, 'EXECUTE'));
  if v_salah is not null then raise exception 'Pasca-cek: RPC bukan SECURITY DEFINER / tanpa EXECUTE anon: %', v_salah; end if;
  -- (peninjau S8) 4 RPC tulis: klausa lock_timeout=1s (di samping search_path); pratinjau = STABLE (dijamin tanpa tulis)
  select string_agg(p.proname, ', ') into v_salah from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen', 'atur_daftar_busbar', 'konfirmasi_daftar_busbar')
     and not coalesce(p.proconfig @> array['lock_timeout=1s'], false);
  if v_salah is not null then raise exception 'Pasca-cek: RPC tulis tanpa lock_timeout=1s: %', v_salah; end if;
  if exists (select 1 from pg_proc where oid = to_regprocedure('public.pratinjau_tandai_komponen(jsonb, bigint, text, text)') and provolatile <> 's')
     or to_regprocedure('public.tandai_komponen_tidak_diperlukan(jsonb, bigint, text, text, text, text, bigint[])') is null then
    raise exception 'Pasca-cek: pratinjau bukan STABLE / tandai tanpa p_timer_ids_diharapkan bigint[].';
  end if;
  -- (peninjau SARAN 2) helper yang dipanggil pratinjau harus STABLE/IMMUTABLE (fungsi volatile bisa menulis meski pemanggil stable)
  select string_agg(p.proname, ', ') into v_salah from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('_pks_aktor', '_pks_cek', '_pks_jejak', '_pks_kode_resmi', '_pks_boleh_semua', '_angka_progres')
     and p.provolatile not in ('s', 'i');
  if v_salah is not null then raise exception 'Pasca-cek: fungsi yang dipanggil pratinjau bukan STABLE/IMMUTABLE: %', v_salah; end if;
  -- (24 Des 2026) _pks_aktor fail-closed - uji FUNGSIONAL tanpa tulis (bukan cocok teks): akun tak dikenal & akun yang tidak
  -- lolos syarat (bila ada di data; username diambil lewat subquery, tidak ditulis di berkas) WAJIB ditolak 42501.
  begin
    perform public._pks_aktor('{"admin":"__tidak_ada_pks_24des__"}'::jsonb);
    raise exception 'Pasca-cek: _pks_aktor tidak menolak akun tak dikenal.';
  exception when sqlstate '42501' then null;
  end;
  -- filter SAMA dgn subquery di bawah (username null/kosong -> _pks_aktor 28000, bukan 42501)
  if exists (select 1 from public.admins where (is_active is not true or divisi is distinct from 'admin') and nullif(btrim(username), '') is not null) then
    begin
      perform public._pks_aktor(jsonb_build_object('admin', (select a.username from public.admins a
        where (a.is_active is not true or a.divisi is distinct from 'admin') and nullif(btrim(a.username), '') is not null limit 1)));
      raise exception 'Pasca-cek: _pks_aktor tidak menolak akun tidak aktif / bukan divisi admin.';
    exception when sqlstate '42501' then null;
    end;
  end if;
  -- (peninjau SARAN 7) PUBLIC tidak memegang EXECUTE pada 5 RPC (hanya anon/authenticated lewat grant)
  select string_agg(p.proname, ', ') into v_salah from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('pratinjau_tandai_komponen', 'tandai_komponen_tidak_diperlukan', 'batalkan_tanda_komponen', 'atur_daftar_busbar', 'konfirmasi_daftar_busbar')
     and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0 and x.privilege_type = 'EXECUTE');
  if v_salah is not null then raise exception 'Pasca-cek: PUBLIC masih punya EXECUTE: %', v_salah; end if;
end $$;

-- (peninjau SARAN 5) tanda tangan tandai berubah -> minta PostgREST memuat ulang cache skema (aman bila sudah otomatis)
notify pgrst, 'reload schema';

commit;
