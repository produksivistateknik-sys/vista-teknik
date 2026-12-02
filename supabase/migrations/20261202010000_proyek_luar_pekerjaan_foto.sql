-- ============================================================================================
-- PROYEK LUAR - PEKERJAAN SATU LANGKAH v2 (2 Des 2026, permintaan user; sesudah tinjauan data-migrasi + security):
-- pekerjaan baru WAJIB berfoto, dibuat bersama fotonya.
-- Dijalankan USER di Supabase SQL Editor, di luar jam kerja, SEBELUM aplikasi HP versi "pekerjaan satu langkah" dirilis.
-- Istilah tampilan "pekerjaan" = baris tabel proyek_luar_kalimat (nama tabel/kolom/RPC lama TIDAK diganti).
--
-- YANG DITAMBAHKAN / DIUBAH
--   A. RPC BARU tambah_pekerjaan_proyek_luar(p_entri_id, p_teks, p_foto, p_oleh, p_pekerja_id, p_admin, p_kunci_klien):
--      SATU panggilan atomik = satu pekerjaan (teks banyak baris digabung jadi satu baris) + foto-fotonya (kalimat_id terisi).
--      Tanpa foto -> ditolak ("Tambahkan minimal 1 foto dokumentasi."). Teks kosong -> ditolak ("Tulis pekerjaannya dulu.").
--      Kirim ulang / foto antrean offline berikutnya dgn p_kunci_klien SAMA -> foto ditempel ke pekerjaan yang sudah dibuat
--      (tidak dobel; status proyek tidak dicek lagi supaya foto antrean tidak hilang - sama dgn tambah_foto_dokumentasi).
--      Pekerjaan BARU hanya bila operator = penulis entri & proyek Berlangsung (aturan pl_akses_entri). keluar_word dari klien dibuang.
--      Foto yang URL-nya sudah ada di entri tidak dihitung; pekerjaan baru yang semua fotonya sudah terpakai -> ditolak (tidak pernah
--      ada pekerjaan tanpa foto). Operator WAJIB mengirim p_kunci_klien.
--      Objek foto DISUSUN ULANG di server (hanya url, thumb http(s), mime/name dipotong, uploaded_at sah / now(), oleh = p_oleh,
--      kalimat_id dari server) - kunci lain dari klien tidak tersimpan.
--      Antrean HP: foto yang DIPILIH sebelum proyek ditandai Selesai (uploaded_at <= selesai_pada) tetap membuat pekerjaannya walau
--      tiba sesudah Selesai (foto tidak terbuang); pekerjaan baru lain di proyek Selesai tetap ditolak. Foto susulan (kunci sama)
--      menempel walau entri sudah dihapus lunak (admin bisa memulihkan entri; foto tidak terbuang).
--   B. hapus_foto_entri_proyek_luar: isi SAMA + operator tidak bisa menghapus FOTO TERAKHIR sebuah pekerjaan aktif.
--   C. pindahkan_foto_proyek_luar: isi SAMA + operator tidak bisa memindah foto terakhir sebuah pekerjaan aktif ke tempat lain.
--      Admin tidak dibatasi (B & C). Pekerjaan lama yang memang tanpa foto (data sebelum aturan ini) tidak terpengaruh.
-- TIDAK DIUBAH: tambah_kalimat_proyek_luar (aplikasi versi lama, draf lama & admin "+ Tambah pekerjaan"), tambah_foto_dokumentasi
--   (antrean offline aplikasi lama), tabel & data. Tidak ada data yang diubah oleh file ini (dicek md5 foto & kalimat).
--
-- SYARAT JALAN: setelah 23.30 atau sebelum 06.00 WIB; Run SEKALI seluruh file. Satu transaksi: cek apa pun gagal -> raise ->
--   tidak ada yang berubah (kirim pesan error ke Claude). Uji RPC di dalam sub-transaksi yang dibatalkan.
-- HASIL YANG DIHARAPKAN: query terakhir 1 baris - fungsi_baru = 1, anon_boleh = true, aturan_foto_terakhir = 2.
-- BILA BATAL karena "could not obtain lock" atau "berubah": ada simpan operator yang sedang berjalan - tunggu sebentar, Run ulang.
-- CATATAN: aturan foto terakhir (B & C) langsung berlaku juga utk HP versi yang sedang live (pesan jelas, data aman).
-- ROLLBACK: di bagian bawah (dikomentari), lengkap dgn definisi asli B & C.
-- ============================================================================================
begin isolation level repeatable read;   -- md5 sebelum/sesudah dibanding dalam snapshot yang sama
set local lock_timeout = '5s';

do $$ begin
  if to_regprocedure('public.tambah_pekerjaan_proyek_luar(bigint,text,jsonb,text,bigint,boolean,text)') is not null then
    raise exception 'tambah_pekerjaan_proyek_luar sudah ada (sudah pernah dijalankan?) - batal'; end if;
  if to_regclass('public.proyek_luar_kalimat') is null or to_regprocedure('public.pl_akses_entri(bigint,bigint,boolean,text)') is null then
    raise exception 'Tahap 1 kalimat (20261201020000) belum ada - batal'; end if;
  -- definisi live B & C masih versi yang diharapkan (yang disalin ke ROLLBACK)
  if (select prosrc from pg_proc where oid = 'public.hapus_foto_entri_proyek_luar(bigint,text,text,bigint,boolean)'::regprocedure) not like '%Hanya penulis entri ini yang boleh menghapus fotonya%'
     or (select prosrc from pg_proc where oid = 'public.hapus_foto_entri_proyek_luar(bigint,text,text,bigint,boolean)'::regprocedure) like '%Foto terakhir%' then
    raise exception 'Definisi hapus_foto_entri_proyek_luar live berbeda dari yang diharapkan - batal (kirim pesan ini ke Claude)'; end if;
  if (select prosrc from pg_proc where oid = 'public.pindahkan_foto_proyek_luar(bigint,text[],bigint,text,bigint,boolean)'::regprocedure) not like '%Kalimat tujuan tidak ada di laporan ini%'
     or (select prosrc from pg_proc where oid = 'public.pindahkan_foto_proyek_luar(bigint,text[],bigint,text,bigint,boolean)'::regprocedure) like '%foto terakhirnya%' then
    raise exception 'Definisi pindahkan_foto_proyek_luar live berbeda dari yang diharapkan - batal (kirim pesan ini ke Claude)'; end if;
end $$;

create temp table _plp_sebelum on commit drop as
select (select md5(coalesce(string_agg(id || ':' || foto::text, '|' order by id), '')) from public.proyek_luar_entri) as md5_foto,
       (select md5(coalesce(string_agg(id || ':' || teks || ':' || coalesce(dihapus_pada::text, ''), '|' order by id), '')) from public.proyek_luar_kalimat) as md5_kalimat;

-- ── A. tambah pekerjaan + foto (atomik) ──
create function public.tambah_pekerjaan_proyek_luar(p_entri_id bigint, p_teks text, p_foto jsonb, p_oleh text,
  p_pekerja_id bigint default null, p_admin boolean default false, p_kunci_klien text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.proyek_luar_entri; p public.proyek_luar; k public.proyek_luar_kalimat; v_teks text; v_max int; v_aktif int; v_baru jsonb; v_tambah jsonb;
        v_n int; v_ulang boolean := false; v_kunci text := nullif(btrim(coalesce(p_kunci_klien, '')), '');
        v_peran text := case when coalesce(p_admin, false) then 'admin' else 'operator' end;
begin
  perform public.pl_cek_oleh(p_oleh);
  if length(coalesce(v_kunci, '')) > 100 then raise exception 'Kunci kirim terlalu panjang' using errcode = '22023'; end if;
  if v_kunci is null and not coalesce(p_admin, false) then raise exception 'Kunci kirim wajib diisi (muat ulang aplikasi)' using errcode = '22023'; end if;
  -- foto: aturan sama dgn tambah_foto_dokumentasi (1-80 objek dgn url http(s) <= 1000 huruf)
  if p_foto is null or jsonb_typeof(p_foto) <> 'array' or jsonb_array_length(p_foto) = 0 then
    raise exception 'Tambahkan minimal 1 foto dokumentasi.' using errcode = '22023'; end if;
  if jsonb_array_length(p_foto) > 80 then
    raise exception 'Terlalu banyak foto dalam satu kali simpan: % foto, maksimal 80.', jsonb_array_length(p_foto) using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(p_foto) f where jsonb_typeof(f) <> 'object' or coalesce(f->>'url', '') !~ '^https?://' or length(f->>'url') > 1000) then
    raise exception 'Alamat foto tidak sah' using errcode = '22023'; end if;
  -- teks: banyak baris = SATU pekerjaan (baris digabung spasi), pangkas spasi/NBSP/BOM/ZWSP di ujung
  if length(coalesce(p_teks, '')) > 10000 then raise exception 'Tulisan pekerjaan terlalu panjang' using errcode = '22023'; end if;
  v_teks := regexp_replace(regexp_replace(coalesce(p_teks, ''), '[\r\n]+', ' ', 'g'), '^[\s\u00a0\ufeff\u200b]+|[\s\u00a0\ufeff\u200b]+$', '', 'g');
  if v_teks = '' then raise exception 'Tulis pekerjaannya dulu.' using errcode = '22023'; end if;
  if length(v_teks) > 2000 then raise exception 'Pekerjaan terlalu panjang (maksimal 2000 huruf)' using errcode = '22023'; end if;

  -- kunci baris entri; penulis selalu dicek
  select * into e from public.proyek_luar_entri where id = p_entri_id for update;
  if e.id is null then raise exception 'Entri Proyek Luar % tidak ada', p_entri_id using errcode = 'P0002'; end if;
  if not coalesce(p_admin, false) and (p_pekerja_id is null or e.pekerja_id is distinct from p_pekerja_id) then
    raise exception 'Hanya penulis entri ini yang boleh menambah pekerjaan' using errcode = '42501'; end if;
  select * into p from public.proyek_luar where id = e.proyek_id;

  -- foto yang URL-nya belum ada di entri (dobel di p_foto sendiri juga dibuang), urutan kiriman dipertahankan
  select coalesce(jsonb_agg(d.f order by d.o), '[]'::jsonb) into v_baru
  from (select distinct on (f->>'url') f, o from jsonb_array_elements(p_foto) with ordinality x(f, o) order by f->>'url', o) d
  where not exists (select 1 from jsonb_array_elements(coalesce(e.foto, '[]'::jsonb)) l where l->>'url' = d.f->>'url');

  if v_kunci is not null then
    select * into k from public.proyek_luar_kalimat where entri_id = e.id and kunci_klien = v_kunci order by id limit 1;
  end if;
  if k.id is not null then
    v_ulang := true;   -- kirim ulang / foto antrean berikutnya: tempel ke pekerjaan yang sudah ada (terhapus -> "Foto lainnya")
  else
    if jsonb_array_length(v_baru) = 0 then
      raise exception 'Foto dokumentasi ini sudah tersimpan di pekerjaan lain - pilih foto lain.' using errcode = '22023'; end if;
    if e.dihapus_pada is not null then raise exception 'Entri ini sudah dihapus' using errcode = '42501'; end if;
    -- operator: proyek wajib Berlangsung, KECUALI foto antrean yang dipilih sebelum proyek ditandai Selesai (tidak terbuang)
    if coalesce(p_admin, false) or p.status = 'berlangsung' or p.dihapus_pada is not null or p.selesai_pada is null
       or not exists (select 1 from jsonb_array_elements(v_baru) f where public.pl_ts(f->>'uploaded_at') <= p.selesai_pada) then
      e := public.pl_akses_entri(e.id, p_pekerja_id, p_admin, 'menambah pekerjaan');
    end if;
    select count(*) into v_aktif from public.proyek_luar_kalimat where entri_id = e.id and dihapus_pada is null;
    if v_aktif + 1 > 1000 then raise exception 'Laporan ini sudah % pekerjaan (maksimal 1000 per hari)', v_aktif using errcode = '22023'; end if;
    select coalesce(max(urutan), 0) into v_max from public.proyek_luar_kalimat where entri_id = e.id;
    insert into public.proyek_luar_kalimat (entri_id, urutan, teks, dibuat_oleh, kunci_klien)
    values (e.id, v_max + 1, v_teks, btrim(p_oleh), v_kunci) returning * into k;
    insert into public.proyek_luar_catatan_log (proyek_luar_id, entri_id, kalimat_id, catatan_lama, catatan_baru, oleh, peran)
    values (e.proyek_id, e.id, k.id, null, k.teks, btrim(p_oleh), v_peran);
  end if;

  -- objek foto disusun ulang (hanya kunci yang dikenal; nilai dibatasi)
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'url', f->>'url',
           'thumb', case when coalesce(f->>'thumb', '') ~ '^https?://' and length(f->>'thumb') <= 1000 then f->>'thumb' end,
           'mime', left(nullif(f->>'mime', ''), 100),
           'name', left(nullif(f->>'name', ''), 200),
           'uploaded_at', coalesce(public.pl_ts(f->>'uploaded_at'), now()),
           'oleh', btrim(p_oleh),
           'kalimat_id', case when k.dihapus_pada is null then k.id end))
         order by o), '[]'::jsonb) into v_tambah
  from jsonb_array_elements(v_baru) with ordinality x(f, o);
  v_n := jsonb_array_length(v_tambah);
  if v_n > 0 then
    update public.proyek_luar_entri set foto = coalesce(foto, '[]'::jsonb) || v_tambah where id = e.id returning * into e;
  end if;
  if not v_ulang then perform public.pl_cermin_catatan(e.id, p_oleh); select * into e from public.proyek_luar_entri where id = e.id; end if;
  return jsonb_build_object('entri', to_jsonb(e), 'ulang', v_ulang, 'kalimat', to_jsonb(k), 'foto_ditambah', v_n);
end $$;
revoke all on function public.tambah_pekerjaan_proyek_luar(bigint, text, jsonb, text, bigint, boolean, text) from public;
grant execute on function public.tambah_pekerjaan_proyek_luar(bigint, text, jsonb, text, bigint, boolean, text) to anon, authenticated;

-- ── B. hapus foto: isi sama + foto terakhir pekerjaan (operator) ──
create or replace function public.hapus_foto_entri_proyek_luar(p_entri_id bigint, p_url text, p_oleh text, p_pekerja_id bigint default null, p_admin boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.proyek_luar_entri; p public.proyek_luar; v_foto jsonb;
begin
  if coalesce(btrim(p_oleh), '') = '' then raise exception 'Nama pengubah wajib diisi' using errcode = '22023'; end if;
  select * into e from public.proyek_luar_entri where id = p_entri_id for update;
  if e.id is null then raise exception 'Entri Proyek Luar % tidak ada', p_entri_id using errcode = 'P0002'; end if;
  select * into p from public.proyek_luar where id = e.proyek_id;
  if not coalesce(p_admin, false) then
    if p_pekerja_id is null or e.pekerja_id is distinct from p_pekerja_id then
      raise exception 'Hanya penulis entri ini yang boleh menghapus fotonya' using errcode = '42501'; end if;
    if p.status <> 'berlangsung' or p.dihapus_pada is not null or e.dihapus_pada is not null then
      raise exception 'Proyek sudah Selesai - foto tidak bisa dihapus dari aplikasi operator' using errcode = '42501'; end if;
  end if;
  select f into v_foto from jsonb_array_elements(e.foto) f where f->>'url' = p_url limit 1;
  if v_foto is null then return to_jsonb(e) || jsonb_build_object('dihapus', 0); end if;
  -- (2 Des 2026) operator: foto terakhir sebuah pekerjaan aktif tidak bisa dihapus (pekerjaan wajib berfoto)
  if not coalesce(p_admin, false) and coalesce(v_foto->>'kalimat_id', '') <> ''
     and exists (select 1 from public.proyek_luar_kalimat k where k.id::text = v_foto->>'kalimat_id' and k.entri_id = e.id and k.dihapus_pada is null)
     and (select count(*) from jsonb_array_elements(e.foto) f where f->>'kalimat_id' = v_foto->>'kalimat_id') <= 1 then
    raise exception 'Foto terakhir sebuah pekerjaan tidak bisa dihapus. Tambahkan foto lain dulu, atau hapus pekerjaannya.' using errcode = '22023';
  end if;
  insert into public.proyek_luar_foto_log (proyek_luar_id, entri_id, aksi, foto, oleh, peran)
  values (e.proyek_id, e.id, 'hapus', v_foto, btrim(p_oleh), case when coalesce(p_admin, false) then 'admin' else 'operator' end);
  update public.proyek_luar_entri set foto = coalesce((select jsonb_agg(f order by o) from jsonb_array_elements(e.foto) with ordinality x(f, o) where f->>'url' <> p_url), '[]'::jsonb)
   where id = e.id returning * into e;
  return to_jsonb(e) || jsonb_build_object('dihapus', 1);
end $$;

-- ── C. pindahkan foto: isi sama + foto terakhir pekerjaan (operator) ──
create or replace function public.pindahkan_foto_proyek_luar(p_entri_id bigint, p_urls text[], p_kalimat_id bigint, p_oleh text,
  p_pekerja_id bigint default null, p_admin boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.proyek_luar_entri; v_cocok text[]; v_sisa text;
begin
  perform public.pl_cek_oleh(p_oleh);
  if coalesce(array_length(p_urls, 1), 0) = 0 then raise exception 'Pilih foto dulu' using errcode = '22023'; end if;
  if array_length(p_urls, 1) > 500 then raise exception 'Terlalu banyak foto sekali pindah (maksimal 500)' using errcode = '22023'; end if;
  if exists (select 1 from unnest(p_urls) u where length(u) > 1000) then raise exception 'Alamat foto tidak sah' using errcode = '22023'; end if;
  e := public.pl_akses_entri(p_entri_id, p_pekerja_id, p_admin, 'memindah foto');
  if p_kalimat_id is not null and not exists (select 1 from public.proyek_luar_kalimat where id = p_kalimat_id and entri_id = e.id and dihapus_pada is null) then
    raise exception 'Kalimat tujuan tidak ada di laporan ini (mungkin sudah dihapus) - muat ulang' using errcode = 'PT409'; end if;
  select coalesce(array_agg(f->>'url'), '{}') into v_cocok from jsonb_array_elements(e.foto) f
   where f->>'url' = any(p_urls) and (f->>'kalimat_id') is distinct from p_kalimat_id::text;
  if coalesce(array_length(v_cocok, 1), 0) = 0 then return jsonb_build_object('entri', to_jsonb(e), 'dipindah', 0); end if;
  -- (2 Des 2026) operator: pekerjaan aktif yang akan kehilangan SEMUA fotonya -> ditolak (pekerjaan wajib berfoto)
  if not coalesce(p_admin, false) then
    select k.teks into v_sisa from public.proyek_luar_kalimat k
     where k.entri_id = e.id and k.dihapus_pada is null
       and exists (select 1 from jsonb_array_elements(e.foto) f where f->>'kalimat_id' = k.id::text and f->>'url' = any(v_cocok))
       and not exists (select 1 from jsonb_array_elements(e.foto) f where f->>'kalimat_id' = k.id::text and not (f->>'url' = any(v_cocok)))
     order by k.urutan limit 1;
    if v_sisa is not null then
      raise exception 'Pekerjaan "%" akan kehilangan foto terakhirnya - sisakan minimal 1 foto di pekerjaan itu.', left(v_sisa, 60) using errcode = '22023';
    end if;
  end if;
  update public.proyek_luar_entri set foto = (select jsonb_agg(case when f->>'url' = any(v_cocok)
             then (case when p_kalimat_id is null then f - 'kalimat_id' else f || jsonb_build_object('kalimat_id', p_kalimat_id) end) else f end order by o)
           from jsonb_array_elements(e.foto) with ordinality x(f, o)) where id = e.id returning * into e;
  insert into public.proyek_luar_aksi_log (proyek_id, entri_id, aksi, oleh, peran, data)
  values (e.proyek_id, e.id, 'pindah_foto', btrim(p_oleh), case when coalesce(p_admin, false) then 'admin' else 'operator' end,
          jsonb_build_object('kalimat_id', p_kalimat_id, 'jumlah', array_length(v_cocok, 1), 'url', to_jsonb(v_cocok)));
  return jsonb_build_object('entri', to_jsonb(e), 'dipindah', array_length(v_cocok, 1));
end $$;

-- ── CEK OTOMATIS + UJI (sub-transaksi dibatalkan) ──
do $$
declare s record; v_p bigint; v_e bigint; v_pk bigint; v_lain bigint; v_k1 bigint; v_k2 bigint; v_j jsonb; v_n int; v_ok boolean;
  f1 jsonb := jsonb_build_array(jsonb_build_object('url', 'https://uji.invalid/p1.jpg', 'mime', 'image/jpeg', 'keluar_word', true),
                                jsonb_build_object('url', 'https://uji.invalid/p2.jpg', 'mime', 'image/jpeg'));
begin
  -- hak: anon boleh RPC baru
  if not has_function_privilege('anon', 'public.tambah_pekerjaan_proyek_luar(bigint,text,jsonb,text,bigint,boolean,text)', 'EXECUTE') then
    raise exception 'RPC tambah_pekerjaan tidak bisa dipanggil anon - batal'; end if;
  if has_function_privilege('anon', 'public.pl_akses_entri(bigint,bigint,boolean,text)', 'EXECUTE') then
    raise exception 'Fungsi internal pl_akses_entri terbuka utk anon - batal'; end if;
  select min(id) into v_pk from public.pekerja;
  select min(id) into v_lain from public.pekerja where id <> v_pk;
  begin
    perform set_config('vista.proyek_baru', '1', true);
    insert into public.proyek_luar (nama_lokasi, lokasi, tanggal, status, pekerja_id, operator_nama, divisi, dibuat_pekerja_id, dibuat_oleh)
    values ('UJI PEKERJAAN', 'UJI', public.pl_hari_kerja(), 'berlangsung', v_pk, 'OPUJI', 'qc', v_pk, 'OPUJI') returning id into v_p;
    perform set_config('vista.proyek_baru', '', true);
    insert into public.proyek_luar_entri (proyek_id, tanggal, pekerja_id, operator_nama, divisi) values (v_p, public.pl_hari_kerja(), v_pk, 'OPUJI', 'qc') returning id into v_e;
    -- 1) tanpa foto / teks kosong / foto tidak sah -> ditolak
    v_ok := false; begin perform public.tambah_pekerjaan_proyek_luar(v_e, 'ada teks', '[]'::jsonb, 'OPUJI', v_pk, false, 'u0'); exception when sqlstate '22023' then v_ok := true; end;
    if not v_ok then raise exception 'Uji tanpa foto tidak ditolak'; end if;
    v_ok := false; begin perform public.tambah_pekerjaan_proyek_luar(v_e, E' \n ', f1, 'OPUJI', v_pk, false, 'u0'); exception when sqlstate '22023' then v_ok := true; end;
    if not v_ok then raise exception 'Uji teks kosong tidak ditolak'; end if;
    v_ok := false; begin perform public.tambah_pekerjaan_proyek_luar(v_e, 'x', '[{"url":"javascript:1"}]'::jsonb, 'OPUJI', v_pk, false, 'u0'); exception when sqlstate '22023' then v_ok := true; end;
    if not v_ok then raise exception 'Uji url tidak sah tidak ditolak'; end if;
    if exists (select 1 from public.proyek_luar_kalimat where entri_id = v_e) then raise exception 'Uji: pekerjaan tanpa foto sempat dibuat'; end if;
    -- 2) tambah: banyak baris = SATU pekerjaan, 2 foto terikat, keluar_word dibuang, oleh terisi, cermin catatan
    v_j := public.tambah_pekerjaan_proyek_luar(v_e, E'pasang panel\nbaris dua  ', f1, 'OPUJI', v_pk, false, 'u1');
    v_k1 := (v_j->'kalimat'->>'id')::bigint;
    if (select count(*) from public.proyek_luar_kalimat where entri_id = v_e) <> 1 then raise exception 'Uji: banyak baris jadi lebih dari 1 pekerjaan'; end if;
    if (select teks from public.proyek_luar_kalimat where id = v_k1) <> 'pasang panel baris dua' then raise exception 'Uji teks gabung: %', (select teks from public.proyek_luar_kalimat where id = v_k1); end if;
    if (select count(*) from public.proyek_luar_entri e, jsonb_array_elements(e.foto) f where e.id = v_e and f->>'kalimat_id' = v_k1::text and f->>'oleh' = 'OPUJI' and not f ? 'keluar_word' and f ? 'uploaded_at') <> 2 then
      raise exception 'Uji foto terikat pekerjaan gagal'; end if;
    if (select catatan from public.proyek_luar_entri where id = v_e) <> 'pasang panel baris dua' then raise exception 'Uji cermin catatan gagal'; end if;
    if exists (select 1 from public.proyek_luar_entri e, jsonb_array_elements(e.foto) f where e.id = v_e and (f ? 'keluar_word' or f->>'oleh' <> 'OPUJI')) then
      raise exception 'Uji susun ulang objek foto gagal'; end if;
    -- karakter tak terlihat di ujung dipangkas (NBSP/ZWSP/BOM), kunci wajib utk operator
    v_j := public.tambah_pekerjaan_proyek_luar(v_e, E'\u00a0\u200b x \ufeff', '[{"url":"https://uji.invalid/nb.jpg"}]'::jsonb, 'OPUJI', v_pk, false, 'u-nb');
    if (v_j->'kalimat'->>'teks') <> 'x' then raise exception 'Uji pangkas karakter tak terlihat: "%"', v_j->'kalimat'->>'teks'; end if;
    perform public.hapus_kalimat_proyek_luar((v_j->'kalimat'->>'id')::bigint, 'hapus_semua', 'OPUJI', v_pk, false);
    v_ok := false; begin perform public.tambah_pekerjaan_proyek_luar(v_e, 'tanpa kunci', '[{"url":"https://uji.invalid/tk.jpg"}]'::jsonb, 'OPUJI', v_pk, false, null); exception when sqlstate '22023' then v_ok := true; end;
    if not v_ok then raise exception 'Uji kunci wajib tidak ditolak'; end if;
    -- 3) kirim ulang kunci sama (foto antrean berikutnya) -> tidak dobel, foto baru menempel
    v_j := public.tambah_pekerjaan_proyek_luar(v_e, 'pasang panel', f1 || '[{"url":"https://uji.invalid/p3.jpg"}]'::jsonb, 'OPUJI', v_pk, false, 'u1');
    if not (v_j->>'ulang')::boolean or (v_j->>'foto_ditambah')::int <> 1 then raise exception 'Uji kirim ulang: %', v_j - 'entri'; end if;
    if (select count(*) from public.proyek_luar_kalimat where entri_id = v_e and kunci_klien = 'u1') <> 1 then raise exception 'Uji kirim ulang membuat pekerjaan dobel'; end if;
    -- 4) foto yang sudah terpakai utk pekerjaan baru -> ditolak; operator lain -> ditolak
    v_ok := false; begin perform public.tambah_pekerjaan_proyek_luar(v_e, 'lain', '[{"url":"https://uji.invalid/p1.jpg"}]'::jsonb, 'OPUJI', v_pk, false, 'u2'); exception when sqlstate '22023' then v_ok := true; end;
    if not v_ok then raise exception 'Uji foto terpakai tidak ditolak'; end if;
    v_ok := false; begin perform public.tambah_pekerjaan_proyek_luar(v_e, 'curang', '[{"url":"https://uji.invalid/z.jpg"}]'::jsonb, 'LAIN', coalesce(v_lain, v_pk + 999999), false, 'u9'); exception when sqlstate '42501' then v_ok := true; end;
    if not v_ok then raise exception 'Uji operator lain tidak ditolak'; end if;
    -- 5) hapus foto: boleh sampai sisa 1, foto terakhir ditolak (operator), admin boleh
    perform public.hapus_foto_entri_proyek_luar(v_e, 'https://uji.invalid/p1.jpg', 'OPUJI', v_pk, false);
    perform public.hapus_foto_entri_proyek_luar(v_e, 'https://uji.invalid/p2.jpg', 'OPUJI', v_pk, false);
    v_ok := false; begin perform public.hapus_foto_entri_proyek_luar(v_e, 'https://uji.invalid/p3.jpg', 'OPUJI', v_pk, false); exception when sqlstate '22023' then v_ok := true; end;
    if not v_ok then raise exception 'Uji foto terakhir (hapus) tidak ditolak'; end if;
    -- 6) pindah: foto terakhir pekerjaan 1 ke pekerjaan 2 ditolak (operator), foto lama tanpa pekerjaan bebas, admin boleh
    v_j := public.tambah_pekerjaan_proyek_luar(v_e, 'kedua', '[{"url":"https://uji.invalid/q1.jpg"}]'::jsonb, 'OPUJI', v_pk, false, 'u3');
    v_k2 := (v_j->'kalimat'->>'id')::bigint;
    v_ok := false; begin perform public.pindahkan_foto_proyek_luar(v_e, array['https://uji.invalid/p3.jpg'], v_k2, 'OPUJI', v_pk, false); exception when sqlstate '22023' then v_ok := true; end;
    if not v_ok then raise exception 'Uji foto terakhir (pindah) tidak ditolak'; end if;
    perform public.tambah_foto_dokumentasi('proyek_luar_entri', v_e, null, '[{"url":"https://uji.invalid/lama.jpg"}]'::jsonb);
    v_j := public.pindahkan_foto_proyek_luar(v_e, array['https://uji.invalid/lama.jpg'], v_k1, 'OPUJI', v_pk, false);
    if (v_j->>'dipindah')::int <> 1 then raise exception 'Uji pindah foto lama gagal'; end if;
    v_j := public.pindahkan_foto_proyek_luar(v_e, array['https://uji.invalid/q1.jpg'], v_k1, 'ADMINUJI', null, true);
    if (v_j->>'dipindah')::int <> 1 then raise exception 'Uji pindah admin gagal'; end if;
    perform public.hapus_foto_entri_proyek_luar(v_e, 'https://uji.invalid/p3.jpg', 'ADMINUJI', null, true);
    -- 7) proyek Selesai: pekerjaan BARU ditolak (foto dipilih sesudah Selesai), foto antrean yang dipilih SEBELUM Selesai tetap jadi
    --    pekerjaan, foto susulan utk pekerjaan yang sudah ada tetap menempel
    update public.proyek_luar set status = 'selesai', selesai_pada = now() where id = v_p;
    v_ok := false; begin perform public.tambah_pekerjaan_proyek_luar(v_e, 'telat', jsonb_build_array(jsonb_build_object('url', 'https://uji.invalid/s1.jpg', 'uploaded_at', now() + interval '1 minute')), 'OPUJI', v_pk, false, 'u4'); exception when sqlstate '42501' then v_ok := true; end;
    if not v_ok then raise exception 'Uji proyek Selesai: pekerjaan baru tidak ditolak'; end if;
    v_j := public.tambah_pekerjaan_proyek_luar(v_e, 'dari antrean', jsonb_build_array(jsonb_build_object('url', 'https://uji.invalid/s0.jpg', 'uploaded_at', now() - interval '1 hour')), 'OPUJI', v_pk, false, 'u5');
    if (v_j->>'foto_ditambah')::int <> 1 or (v_j->>'ulang')::boolean then raise exception 'Uji antrean dipilih sebelum Selesai gagal'; end if;
    v_j := public.tambah_pekerjaan_proyek_luar(v_e, 'pasang panel', '[{"url":"https://uji.invalid/s2.jpg"}]'::jsonb, 'OPUJI', v_pk, false, 'u1');
    if (v_j->>'foto_ditambah')::int <> 1 then raise exception 'Uji antrean sesudah Selesai: foto tidak menempel'; end if;
    -- 8) setiap pekerjaan buatan RPC baru berfoto
    select count(*) into v_n from public.proyek_luar_kalimat k where k.entri_id = v_e and k.dihapus_pada is null
      and not exists (select 1 from public.proyek_luar_entri e, jsonb_array_elements(e.foto) f where e.id = v_e and f->>'kalimat_id' = k.id::text);
    if v_n <> 1 then raise exception 'Uji: % pekerjaan tanpa foto (harap 1 = "kedua" yang fotonya dipindah ADMIN)', v_n; end if;
    -- 9) foto susulan menempel walau entri sudah dihapus lunak (tidak terbuang)
    update public.proyek_luar_entri set dihapus_pada = now(), dihapus_oleh = 'ADMINUJI' where id = v_e;
    v_j := public.tambah_pekerjaan_proyek_luar(v_e, 'pasang panel', '[{"url":"https://uji.invalid/s3.jpg"}]'::jsonb, 'OPUJI', v_pk, false, 'u1');
    if (v_j->>'foto_ditambah')::int <> 1 then raise exception 'Uji foto susulan ke entri terhapus gagal'; end if;
    raise exception using errcode = 'P0099', message = 'uji selesai';
  exception when sqlstate 'P0099' then null;
  end;
  if exists (select 1 from public.proyek_luar where nama_lokasi = 'UJI PEKERJAAN') then raise exception 'Data uji tertinggal - batal'; end if;
  -- data nyata tidak berubah
  select * into s from _plp_sebelum;
  if s.md5_foto <> (select md5(coalesce(string_agg(id || ':' || foto::text, '|' order by id), '')) from public.proyek_luar_entri) then raise exception 'Foto entri berubah - batal'; end if;
  if s.md5_kalimat <> (select md5(coalesce(string_agg(id || ':' || teks || ':' || coalesce(dihapus_pada::text, ''), '|' order by id), '')) from public.proyek_luar_kalimat) then raise exception 'Data pekerjaan berubah - batal'; end if;
end $$;

commit;

notify pgrst, 'reload schema';

-- HASIL (harap 1 baris: fungsi_baru = 1, anon_boleh = true, aturan_foto_terakhir = 2)
select (select count(*) from pg_proc where oid = to_regprocedure('public.tambah_pekerjaan_proyek_luar(bigint,text,jsonb,text,bigint,boolean,text)')) as fungsi_baru,
       has_function_privilege('anon', 'public.tambah_pekerjaan_proyek_luar(bigint,text,jsonb,text,bigint,boolean,text)', 'EXECUTE') as anon_boleh,
       (select count(*) from pg_proc where proname in ('hapus_foto_entri_proyek_luar', 'pindahkan_foto_proyek_luar') and (prosrc like '%Foto terakhir%' or prosrc like '%foto terakhirnya%')) as aturan_foto_terakhir;

-- ROLLBACK (jalankan terpisah bila perlu). Data tidak disentuh; pekerjaan yang sudah dibuat lewat RPC baru tetap ada (baris biasa).
-- Aplikasi HP "pekerjaan satu langkah" memanggil RPC baru -> rollback HANYA sesudah HP dikembalikan ke versi sebelumnya.
-- PERHATIAN: B & C dikembalikan ke versi 1 Des - perubahan B/C sesudah file ini akan hilang (penjaga di bawah membatalkan bila
-- definisi live bukan versi file ini).
-- begin;
--   set local lock_timeout = '5s';
-- do $$ begin
--   if (select prosrc from pg_proc where oid = 'public.hapus_foto_entri_proyek_luar(bigint,text,text,bigint,boolean)'::regprocedure) not like '%Foto terakhir sebuah pekerjaan%'
--      or (select prosrc from pg_proc where oid = 'public.pindahkan_foto_proyek_luar(bigint,text[],bigint,text,bigint,boolean)'::regprocedure) not like '%foto terakhirnya%' then
--     raise exception 'Definisi B/C live bukan versi 20261202010000 - rollback batal'; end if;
-- end $$;
--   drop function if exists public.tambah_pekerjaan_proyek_luar(bigint, text, jsonb, text, bigint, boolean, text);
--   -- B & C kembali ke definisi asli (tanpa aturan foto terakhir):
-- create or replace function public.hapus_foto_entri_proyek_luar(p_entri_id bigint, p_url text, p_oleh text, p_pekerja_id bigint default null, p_admin boolean default false)
-- returns jsonb language plpgsql security definer set search_path = public as $$
-- declare e public.proyek_luar_entri; p public.proyek_luar; v_foto jsonb;
-- begin
--   if coalesce(btrim(p_oleh), '') = '' then raise exception 'Nama pengubah wajib diisi' using errcode = '22023'; end if;
--   select * into e from public.proyek_luar_entri where id = p_entri_id for update;
--   if e.id is null then raise exception 'Entri Proyek Luar % tidak ada', p_entri_id using errcode = 'P0002'; end if;
--   select * into p from public.proyek_luar where id = e.proyek_id;
--   if not coalesce(p_admin, false) then
--     if p_pekerja_id is null or e.pekerja_id is distinct from p_pekerja_id then
--       raise exception 'Hanya penulis entri ini yang boleh menghapus fotonya' using errcode = '42501'; end if;
--     if p.status <> 'berlangsung' or p.dihapus_pada is not null or e.dihapus_pada is not null then
--       raise exception 'Proyek sudah Selesai - foto tidak bisa dihapus dari aplikasi operator' using errcode = '42501'; end if;
--   end if;
--   select f into v_foto from jsonb_array_elements(e.foto) f where f->>'url' = p_url limit 1;
--   if v_foto is null then return to_jsonb(e) || jsonb_build_object('dihapus', 0); end if;
--   insert into public.proyek_luar_foto_log (proyek_luar_id, entri_id, aksi, foto, oleh, peran)
--   values (e.proyek_id, e.id, 'hapus', v_foto, btrim(p_oleh), case when coalesce(p_admin, false) then 'admin' else 'operator' end);
--   update public.proyek_luar_entri set foto = coalesce((select jsonb_agg(f order by o) from jsonb_array_elements(e.foto) with ordinality x(f, o) where f->>'url' <> p_url), '[]'::jsonb)
--    where id = e.id returning * into e;
--   return to_jsonb(e) || jsonb_build_object('dihapus', 1);
-- end $$;
-- create or replace function public.pindahkan_foto_proyek_luar(p_entri_id bigint, p_urls text[], p_kalimat_id bigint, p_oleh text,
--   p_pekerja_id bigint default null, p_admin boolean default false)
-- returns jsonb language plpgsql security definer set search_path = public as $$
-- declare e public.proyek_luar_entri; v_cocok text[];
-- begin
--   perform public.pl_cek_oleh(p_oleh);
--   if coalesce(array_length(p_urls, 1), 0) = 0 then raise exception 'Pilih foto dulu' using errcode = '22023'; end if;
--   if array_length(p_urls, 1) > 500 then raise exception 'Terlalu banyak foto sekali pindah (maksimal 500)' using errcode = '22023'; end if;
--   if exists (select 1 from unnest(p_urls) u where length(u) > 1000) then raise exception 'Alamat foto tidak sah' using errcode = '22023'; end if;
--   e := public.pl_akses_entri(p_entri_id, p_pekerja_id, p_admin, 'memindah foto');
--   if p_kalimat_id is not null and not exists (select 1 from public.proyek_luar_kalimat where id = p_kalimat_id and entri_id = e.id and dihapus_pada is null) then
--     raise exception 'Kalimat tujuan tidak ada di laporan ini (mungkin sudah dihapus) - muat ulang' using errcode = 'PT409'; end if;
--   select coalesce(array_agg(f->>'url'), '{}') into v_cocok from jsonb_array_elements(e.foto) f
--    where f->>'url' = any(p_urls) and (f->>'kalimat_id') is distinct from p_kalimat_id::text;
--   if coalesce(array_length(v_cocok, 1), 0) = 0 then return jsonb_build_object('entri', to_jsonb(e), 'dipindah', 0); end if;
--   update public.proyek_luar_entri set foto = (select jsonb_agg(case when f->>'url' = any(v_cocok)
--              then (case when p_kalimat_id is null then f - 'kalimat_id' else f || jsonb_build_object('kalimat_id', p_kalimat_id) end) else f end order by o)
--            from jsonb_array_elements(e.foto) with ordinality x(f, o)) where id = e.id returning * into e;
--   insert into public.proyek_luar_aksi_log (proyek_id, entri_id, aksi, oleh, peran, data)
--   values (e.proyek_id, e.id, 'pindah_foto', btrim(p_oleh), case when coalesce(p_admin, false) then 'admin' else 'operator' end,
--           jsonb_build_object('kalimat_id', p_kalimat_id, 'jumlah', array_length(v_cocok, 1), 'url', to_jsonb(v_cocok)));
--   return jsonb_build_object('entri', to_jsonb(e), 'dipindah', array_length(v_cocok, 1));
-- end $$;
-- commit;
-- notify pgrst, 'reload schema';
-- -- verifikasi rollback (harap rpc_hilang = true, aturan_foto_terakhir = 0):
-- select to_regprocedure('public.tambah_pekerjaan_proyek_luar(bigint,text,jsonb,text,bigint,boolean,text)') is null as rpc_hilang,
--        (select count(*) from pg_proc where proname in ('hapus_foto_entri_proyek_luar','pindahkan_foto_proyek_luar') and (prosrc like '%Foto terakhir%' or prosrc like '%foto terakhirnya%')) as aturan_foto_terakhir;
