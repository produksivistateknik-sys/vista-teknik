-- HAPUS WO & HAPUS PANEL: tolak "pekerjaan sudah dikerjakan", dokumen gambar WO Digital tidak lagi menghalangi (12 Des 2026).
-- Keputusan user 12 Des 2026:
--  1. hapus_wo_aman: dokumen gambar WO Digital TIDAK lagi menolak penghapusan. Dokumen + revisi ikut terhapus, berkas PDF di R2
--     DIBIARKAN (opsi ii) dan semua URL-nya dicatat di activity_log 'HAPUS WO' (jalan pulih bila salah hapus).
--  2. hapus_wo_aman & hapus_panel_aman: TOLAK bila ada panel yang sudah dikerjakan (definisi di panel_tanda_pekerjaan).
--  3. Penolakan permintaan barang (semua status, lewat wo_id / panel_id / panel_id_arsip) TETAP.
--  4. hapus_wo_aman: TOLAK bila WO ini masih memegang dokumen gambar milik panel yang sekarang ada di WO lain
--     (sisa split sebelum 12 Okt 2026) - dokumen itu tidak boleh ikut terhapus. Pesan menyebut panel & WO tujuannya.
--  Definisi "sudah dikerjakan" (revisi keputusan 12 Des): + qtyProses > 0 & packing_done_at; "pasang komponen" juga membaca
--  progres per tahap checklist[kode].pasangKomponenTahap (WIRING/ASSEMBLING). TIDAK termasuk kendala,
--  catatan Warehouse (fcs_tracking_komponen), dan arsip seksi (panel_seksi_archived: artinya tidak seragam).
-- Tanda tangan hapus_wo_aman(bigint,text,text) & hapus_panel_aman(bigint[],text,text,text) TIDAK berubah.
-- Hak akses (keputusan user 12 Des): hak akses hapus_wo_aman & hapus_panel_aman yang berlaku sekarang TIDAK diubah - berkas ini
-- tidak memuat GRANT/REVOKE untuk keduanya (CREATE OR REPLACE mempertahankan hak akses yang ada). Fungsi baru mengikuti pola
-- fungsi serupa di repo: pembungkus yang dipanggil aplikasi = revoke public + grant anon, authenticated; fungsi bantu internal =
-- revoke public, anon, authenticated. Semua SECURITY DEFINER + search_path=public.
-- Perubahan kecil lain: p_user kosong/spasi dicatat 'Admin'; nomor WO/proyek NULL tidak membuat deskripsi log NULL. Rollback: supabase/rollback/20261212010000_hapus_wo_dokumen_tolak_pekerjaan_rollback.sql

begin;
set local lock_timeout = '5s';

-- 1. SATU definisi "pekerjaan sudah dikerjakan" (internal, dipakai fungsi lain di bawah)
create or replace function public.panel_tanda_pekerjaan(p_panel_ids bigint[])
returns table(panel_id bigint, nama text, tanda text[])
language sql
stable
security definer
set search_path = public
as $$
  select p.id, trim(p.nama), t.tanda
  from public.panels p
  cross join lateral (
    select array_remove(array[
      case when exists (select 1 from public.fcs_timer_kerja x where x.panel_id = p.id)
        then 'timer kerja' end,
      case when exists (
          select 1
          from jsonb_each(case when jsonb_typeof(p.checklist) = 'object' then p.checklist else '{}'::jsonb end) k(kode, v),
               unnest(array['progress', 'qtyProses']) f(bidang),
               jsonb_each(case when jsonb_typeof(k.v -> f.bidang) = 'object' then k.v -> f.bidang else '{}'::jsonb end) g(proses, n)
          where jsonb_typeof(g.n) in ('number', 'string')
            and (g.n #>> '{}') ~ '^[0-9]+(\.[0-9]+)?$'
            and (g.n #>> '{}')::numeric > 0)
        then 'progres komponen' end,
      case when exists (select 1 from public.component_process_progress c
                        where c.panel_id = p.id and (c.progress_pct > 0 or coalesce(c.qty_done, 0) > 0 or c.sudah_disimpan_100))
             or exists (
               select 1
               from jsonb_each(case when jsonb_typeof(p.checklist) = 'object' then p.checklist else '{}'::jsonb end) k(kode, v),
                    jsonb_each(case when jsonb_typeof(k.v -> 'pasangKomponenTahap') = 'object' then k.v -> 'pasangKomponenTahap' else '{}'::jsonb end) t(tahap, tv)
               where jsonb_typeof(t.tv) = 'object'
                 and (((t.tv ->> 'progress') ~ '^[0-9]+(\.[0-9]+)?$' and (t.tv ->> 'progress')::numeric > 0)
                      or (t.tv ->> 'sudahDisimpan100') = 'true'))
        then 'pasang komponen' end,
      case when coalesce(p.nameplate_progress, 0) > 0 or coalesce(p.yellowmark_progress, 0) > 0
             or coalesce(p.warehouse_progress, 0) > 0 or coalesce(p.qs_progress, 0) > 0
        then 'nameplate/yellowmark/warehouse/QS' end,
      case when coalesce(p.qc_checklist -> '_global' ->> 'status', 'to_do') in ('in_progress', 'complete')
             or coalesce(p.packing_done, false) or p.packing_done_at is not null
        then 'QC/packing' end,
      case when exists (select 1 from public.progress_checkpoint_log c where c.panel_id = p.id)
        then 'riwayat simpan progres' end
    ], null) as tanda
  ) t
  where p.id = any(coalesce(p_panel_ids, '{}'::bigint[]))
    and cardinality(t.tanda) > 0
  order by p.id
$$;

revoke all on function public.panel_tanda_pekerjaan(bigint[]) from public, anon, authenticated;

-- 2. Pembungkus BACA-SAJA untuk jendela konfirmasi Edit WO (aplikasi): hasil sama persis dgn penolakan di server
create or replace function public.cek_tanda_pekerjaan_panel(p_panel_ids bigint[])
returns table(panel_id bigint, nama text, tanda text[])
language sql
stable
security definer
set search_path = public
as $$
  select t.panel_id, t.nama, t.tanda from public.panel_tanda_pekerjaan(p_panel_ids) t
$$;

revoke all on function public.cek_tanda_pekerjaan_panel(bigint[]) from public;
grant execute on function public.cek_tanda_pekerjaan_panel(bigint[]) to anon, authenticated;

-- 3. HAPUS WO
create or replace function public.hapus_wo_aman(p_wo_id bigint, p_user text, p_halaman text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wo record; v_panel_ids bigint[]; v_perm int; v_nk int; v_kerja text; v_nl int; v_lain text;
  v_dok int; v_rev int; v_url jsonb; v_n jsonb := '{}'::jsonb; v_c int;
begin
  select id, wo, proyek into v_wo from public.work_orders where id = p_wo_id for update;
  if not found then
    raise exception 'WO % tidak ditemukan (mungkin sudah dihapus).', p_wo_id using errcode = 'P0001';
  end if;
  select coalesce(array_agg(id), '{}') into v_panel_ids from (select id from public.panels where wo_id = p_wo_id for update) s;

  select count(*) into v_perm from public.permintaan
   where wo_id = p_wo_id or panel_id = any(v_panel_ids) or panel_id_arsip = any(v_panel_ids);
  if v_perm > 0 then
    raise exception 'WO % - % tidak bisa dihapus karena masih punya % permintaan barang. Tidak ada data yang dihapus.',
      v_wo.wo, v_wo.proyek, v_perm using errcode = 'P0001';
  end if;

  select count(*), string_agg(format('%s (%s)', t.nama, array_to_string(t.tanda, ', ')), '; ' order by t.panel_id)
    into v_nk, v_kerja
    from public.panel_tanda_pekerjaan(v_panel_ids) t;
  if v_nk > 0 then
    raise exception 'WO % - % tidak bisa dihapus karena pekerjaan sudah dikerjakan pada % panel: %. Arsipkan panelnya lewat tombol "Arsip" pada kartu WO di Manajemen WO (akun Admin). Tidak ada data yang dihapus.',
      v_wo.wo, v_wo.proyek, v_nk, v_kerja using errcode = 'P0001';
  end if;

  -- dokumen gambar milik panel yang sekarang ada di WO lain (sisa split lama) -> TOLAK, jangan ikut terhapus
  select count(*), string_agg(format('"%s" (panel %s %s)', i.judul, trim(p.nama), coalesce('di WO ' || w.wo, 'tanpa WO')), '; ' order by i.id)
    into v_nl, v_lain
    from public.work_instructions i
    join public.panels p on p.id = i.panel_id
    left join public.work_orders w on w.id = p.wo_id
   where i.wo_id = p_wo_id and p.wo_id is distinct from p_wo_id;
  if v_nl > 0 then
    raise exception 'WO % - % tidak bisa dihapus karena memegang % dokumen gambar WO Digital milik panel yang sekarang ada di WO lain: %. Pindahkan dokumen tersebut ke WO panelnya dulu. Tidak ada data yang dihapus.',
      v_wo.wo, v_wo.proyek, v_nl, v_lain using errcode = 'P0001';
  end if;

  -- dokumen gambar WO Digital ikut terhapus; berkas PDF di R2 dibiarkan, URL dicatat (opsi ii).
  -- Kunci dulu baris dokumen supaya revisi yang masuk bersamaan tidak terhapus tanpa URL tercatat.
  perform 1 from public.work_instructions where wo_id = p_wo_id for update;
  select count(distinct i.id), count(r.id), coalesce(jsonb_agg(r.file_url order by r.id) filter (where r.id is not null), '[]'::jsonb)
    into v_dok, v_rev, v_url
    from public.work_instructions i
    left join public.wi_revisions r on r.work_instruction_id = i.id
   where i.wo_id = p_wo_id;

  if coalesce(array_length(v_panel_ids, 1), 0) > 0 then
    delete from public.fcs_timer_kerja where panel_id = any(v_panel_ids);
    get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('fcs_timer_kerja', v_c);
    delete from public.progress_checkpoint_log where panel_id = any(v_panel_ids);
    get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('progress_checkpoint_log', v_c);
    delete from public.kendala where panel_id = any(v_panel_ids);
    get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('kendala', v_c);
  end if;
  delete from public.fcs_tracking_komponen where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('fcs_tracking_komponen', v_c);
  delete from public.renhar where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('renhar', v_c);
  delete from public.raw_schedule where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('raw_schedule', v_c);
  delete from public.work_instructions where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('dokumen_gambar', v_c, 'revisi_gambar', v_rev);
  delete from public.panels where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('panel', v_c);
  delete from public.work_orders where id = p_wo_id;

  insert into public.activity_log (user_name, action, description, module, halaman, proyek, wo_number)
  values (coalesce(nullif(trim(p_user), ''), 'Admin'), 'HAPUS WO',
          'Hapus WO ' || coalesce(v_wo.wo, '-') || ' - ' || coalesce(v_wo.proyek, '-') || ' beserta semua data terkait ' || v_n::text
          || case when v_dok > 0
               then '. Dokumen gambar WO Digital ikut terhapus: ' || v_dok || ' dokumen, ' || v_rev
                    || ' revisi. Berkas PDF tetap tersimpan di R2: ' || v_url::text
               else '' end,
          'wo', p_halaman, v_wo.proyek, v_wo.wo);
  return v_n || jsonb_build_object('berkas_r2', v_url);
end $$;

-- hak akses hapus_wo_aman TIDAK diubah (lihat header)

-- 4. HAPUS PANEL (Edit WO): sama dgn 20261010010000 + tolak panel yang sudah dikerjakan
create or replace function public.hapus_panel_aman(p_panel_ids bigint[], p_user text, p_wo text default null, p_proyek text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids bigint[]; v_tolak text; v_kerja text; v_nama text;
  v_rh int := 0; v_raw int := 0; v_tm int := 0; v_ck int := 0; v_kd int := 0; v_ftk int := 0; v_pn int := 0;
begin
  v_ids := array(select distinct x from unnest(coalesce(p_panel_ids, '{}'::bigint[])) as x where x is not null);
  if cardinality(v_ids) = 0 then
    return jsonb_build_object('panel', 0);
  end if;

  perform 1 from public.panels where id = any(v_ids) for update;

  select string_agg(format('%s (%s permintaan)', trim(p.nama), c.n), ', ' order by p.id) into v_tolak
    from public.panels p
    join (select panel_id, count(*) as n from public.permintaan where panel_id = any(v_ids) group by panel_id) c on c.panel_id = p.id;
  if v_tolak is not null then
    raise exception 'Panel tidak bisa dihapus karena masih punya permintaan barang: %. Tidak ada data yang dihapus.', v_tolak
      using errcode = 'P0001';
  end if;

  select string_agg(format('%s (%s)', t.nama, array_to_string(t.tanda, ', ')), '; ' order by t.panel_id) into v_kerja
    from public.panel_tanda_pekerjaan(v_ids) t;
  if v_kerja is not null then
    raise exception 'Panel tidak bisa dihapus karena pekerjaan sudah dikerjakan: %. Arsipkan lewat tombol "Arsip" pada kartu WO di Manajemen WO (akun Admin) agar riwayatnya tersimpan. Tidak ada data yang dihapus.', v_kerja
      using errcode = 'P0001';
  end if;

  select string_agg(trim(nama), ', ' order by id) into v_nama from public.panels where id = any(v_ids);

  delete from public.renhar where panel_id = any(v_ids);                    get diagnostics v_rh = row_count;
  delete from public.raw_schedule where panel_id = any(v_ids);              get diagnostics v_raw = row_count;
  delete from public.fcs_timer_kerja where panel_id = any(v_ids);           get diagnostics v_tm = row_count;
  delete from public.progress_checkpoint_log where panel_id = any(v_ids);   get diagnostics v_ck = row_count;
  delete from public.kendala where panel_id = any(v_ids);                   get diagnostics v_kd = row_count;
  delete from public.fcs_tracking_komponen where panel_id = any(v_ids);     get diagnostics v_ftk = row_count;
  delete from public.panels where id = any(v_ids);                          get diagnostics v_pn = row_count;

  insert into public.activity_log (user_name, action, description, module, halaman, proyek, wo_number)
  values (coalesce(nullif(p_user, ''), 'Unknown User'), 'HAPUS PANEL (EDIT WO)',
    format('Hapus %s panel dari WO %s - %s: %s. Ikut terhapus: %s renhar, %s raw_schedule, %s fcs_timer_kerja, %s progress_checkpoint_log, %s kendala, %s fcs_tracking_komponen.',
      v_pn, coalesce(p_wo, '-'), coalesce(p_proyek, '-'), coalesce(v_nama, '-'), v_rh, v_raw, v_tm, v_ck, v_kd, v_ftk),
    'wo', 'Manajemen WO', coalesce(p_proyek, ''), coalesce(p_wo, ''));

  return jsonb_build_object('panel', v_pn, 'renhar', v_rh, 'raw_schedule', v_raw, 'fcs_timer_kerja', v_tm,
    'progress_checkpoint_log', v_ck, 'kendala', v_kd, 'fcs_tracking_komponen', v_ftk);
end;
$$;

-- hak akses hapus_panel_aman TIDAK diubah (lihat header)

commit;
 and (t.tv ->> 'progress')::numeric > 0)
                      or (t.tv ->> 'sudahDisimpan100') = 'true'))
        then 'pasang komponen' end,
      case when coalesce(p.nameplate_progress, 0) > 0 or coalesce(p.yellowmark_progress, 0) > 0
             or coalesce(p.warehouse_progress, 0) > 0 or coalesce(p.qs_progress, 0) > 0
        then 'nameplate/yellowmark/warehouse/QS' end,
      case when coalesce(p.qc_checklist -> '_global' ->> 'status', 'to_do') in ('in_progress', 'complete')
             or coalesce(p.packing_done, false) or p.packing_done_at is not null
        then 'QC/packing' end,
      case when exists (select 1 from public.progress_checkpoint_log c where c.panel_id = p.id)
        then 'riwayat simpan progres' end
    ], null) as tanda
  ) t
  where p.id = any(coalesce(p_panel_ids, '{}'::bigint[]))
    and cardinality(t.tanda) > 0
  order by p.id
$$;

revoke all on function public.panel_tanda_pekerjaan(bigint[]) from public, anon, authenticated;

-- 2. Pembungkus BACA-SAJA untuk jendela konfirmasi Edit WO (aplikasi): hasil sama persis dgn penolakan di server
create or replace function public.cek_tanda_pekerjaan_panel(p_panel_ids bigint[])
returns table(panel_id bigint, nama text, tanda text[])
language sql
stable
security definer
set search_path = public
as $$
  select t.panel_id, t.nama, t.tanda from public.panel_tanda_pekerjaan(p_panel_ids) t
$$;

revoke all on function public.cek_tanda_pekerjaan_panel(bigint[]) from public;
grant execute on function public.cek_tanda_pekerjaan_panel(bigint[]) to anon, authenticated;

-- 3. HAPUS WO
create or replace function public.hapus_wo_aman(p_wo_id bigint, p_user text, p_halaman text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wo record; v_panel_ids bigint[]; v_perm int; v_nk int; v_kerja text; v_nl int; v_lain text;
  v_dok int; v_rev int; v_url jsonb; v_n jsonb := '{}'::jsonb; v_c int;
begin
  select id, wo, proyek into v_wo from public.work_orders where id = p_wo_id for update;
  if not found then
    raise exception 'WO % tidak ditemukan (mungkin sudah dihapus).', p_wo_id using errcode = 'P0001';
  end if;
  select coalesce(array_agg(id), '{}') into v_panel_ids from (select id from public.panels where wo_id = p_wo_id for update) s;

  select count(*) into v_perm from public.permintaan
   where wo_id = p_wo_id or panel_id = any(v_panel_ids) or panel_id_arsip = any(v_panel_ids);
  if v_perm > 0 then
    raise exception 'WO % - % tidak bisa dihapus karena masih punya % permintaan barang. Tidak ada data yang dihapus.',
      v_wo.wo, v_wo.proyek, v_perm using errcode = 'P0001';
  end if;

  select count(*), string_agg(format('%s (%s)', t.nama, array_to_string(t.tanda, ', ')), '; ' order by t.panel_id)
    into v_nk, v_kerja
    from public.panel_tanda_pekerjaan(v_panel_ids) t;
  if v_nk > 0 then
    raise exception 'WO % - % tidak bisa dihapus karena pekerjaan sudah dikerjakan pada % panel: %. Arsipkan panelnya lewat tombol "Arsip" pada kartu WO di Manajemen WO (akun Admin). Tidak ada data yang dihapus.',
      v_wo.wo, v_wo.proyek, v_nk, v_kerja using errcode = 'P0001';
  end if;

  -- dokumen gambar milik panel yang sekarang ada di WO lain (sisa split lama) -> TOLAK, jangan ikut terhapus
  select count(*), string_agg(format('"%s" (panel %s %s)', i.judul, trim(p.nama), coalesce('di WO ' || w.wo, 'tanpa WO')), '; ' order by i.id)
    into v_nl, v_lain
    from public.work_instructions i
    join public.panels p on p.id = i.panel_id
    left join public.work_orders w on w.id = p.wo_id
   where i.wo_id = p_wo_id and p.wo_id is distinct from p_wo_id;
  if v_nl > 0 then
    raise exception 'WO % - % tidak bisa dihapus karena memegang % dokumen gambar WO Digital milik panel yang sekarang ada di WO lain: %. Pindahkan dokumen tersebut ke WO panelnya dulu. Tidak ada data yang dihapus.',
      v_wo.wo, v_wo.proyek, v_nl, v_lain using errcode = 'P0001';
  end if;

  -- dokumen gambar WO Digital ikut terhapus; berkas PDF di R2 dibiarkan, URL dicatat (opsi ii).
  -- Kunci dulu baris dokumen supaya revisi yang masuk bersamaan tidak terhapus tanpa URL tercatat.
  perform 1 from public.work_instructions where wo_id = p_wo_id for update;
  select count(distinct i.id), count(r.id), coalesce(jsonb_agg(r.file_url order by r.id) filter (where r.id is not null), '[]'::jsonb)
    into v_dok, v_rev, v_url
    from public.work_instructions i
    left join public.wi_revisions r on r.work_instruction_id = i.id
   where i.wo_id = p_wo_id;

  if coalesce(array_length(v_panel_ids, 1), 0) > 0 then
    delete from public.fcs_timer_kerja where panel_id = any(v_panel_ids);
    get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('fcs_timer_kerja', v_c);
    delete from public.progress_checkpoint_log where panel_id = any(v_panel_ids);
    get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('progress_checkpoint_log', v_c);
    delete from public.kendala where panel_id = any(v_panel_ids);
    get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('kendala', v_c);
  end if;
  delete from public.fcs_tracking_komponen where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('fcs_tracking_komponen', v_c);
  delete from public.renhar where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('renhar', v_c);
  delete from public.raw_schedule where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('raw_schedule', v_c);
  delete from public.work_instructions where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('dokumen_gambar', v_c, 'revisi_gambar', v_rev);
  delete from public.panels where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('panel', v_c);
  delete from public.work_orders where id = p_wo_id;

  insert into public.activity_log (user_name, action, description, module, halaman, proyek, wo_number)
  values (coalesce(nullif(trim(p_user), ''), 'Admin'), 'HAPUS WO',
          'Hapus WO ' || coalesce(v_wo.wo, '-') || ' - ' || coalesce(v_wo.proyek, '-') || ' beserta semua data terkait ' || v_n::text
          || case when v_dok > 0
               then '. Dokumen gambar WO Digital ikut terhapus: ' || v_dok || ' dokumen, ' || v_rev
                    || ' revisi. Berkas PDF tetap tersimpan di R2: ' || v_url::text
               else '' end,
          'wo', p_halaman, v_wo.proyek, v_wo.wo);
  return v_n || jsonb_build_object('berkas_r2', v_url);
end $$;

-- hak akses hapus_wo_aman TIDAK diubah (lihat header)

-- 4. HAPUS PANEL (Edit WO): sama dgn 20261010010000 + tolak panel yang sudah dikerjakan
create or replace function public.hapus_panel_aman(p_panel_ids bigint[], p_user text, p_wo text default null, p_proyek text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids bigint[]; v_tolak text; v_kerja text; v_nama text;
  v_rh int := 0; v_raw int := 0; v_tm int := 0; v_ck int := 0; v_kd int := 0; v_ftk int := 0; v_pn int := 0;
begin
  v_ids := array(select distinct x from unnest(coalesce(p_panel_ids, '{}'::bigint[])) as x where x is not null);
  if cardinality(v_ids) = 0 then
    return jsonb_build_object('panel', 0);
  end if;

  perform 1 from public.panels where id = any(v_ids) for update;

  select string_agg(format('%s (%s permintaan)', trim(p.nama), c.n), ', ' order by p.id) into v_tolak
    from public.panels p
    join (select panel_id, count(*) as n from public.permintaan where panel_id = any(v_ids) group by panel_id) c on c.panel_id = p.id;
  if v_tolak is not null then
    raise exception 'Panel tidak bisa dihapus karena masih punya permintaan barang: %. Tidak ada data yang dihapus.', v_tolak
      using errcode = 'P0001';
  end if;

  select string_agg(format('%s (%s)', t.nama, array_to_string(t.tanda, ', ')), '; ' order by t.panel_id) into v_kerja
    from public.panel_tanda_pekerjaan(v_ids) t;
  if v_kerja is not null then
    raise exception 'Panel tidak bisa dihapus karena pekerjaan sudah dikerjakan: %. Arsipkan lewat tombol "Arsip" pada kartu WO di Manajemen WO (akun Admin) agar riwayatnya tersimpan. Tidak ada data yang dihapus.', v_kerja
      using errcode = 'P0001';
  end if;

  select string_agg(trim(nama), ', ' order by id) into v_nama from public.panels where id = any(v_ids);

  delete from public.renhar where panel_id = any(v_ids);                    get diagnostics v_rh = row_count;
  delete from public.raw_schedule where panel_id = any(v_ids);              get diagnostics v_raw = row_count;
  delete from public.fcs_timer_kerja where panel_id = any(v_ids);           get diagnostics v_tm = row_count;
  delete from public.progress_checkpoint_log where panel_id = any(v_ids);   get diagnostics v_ck = row_count;
  delete from public.kendala where panel_id = any(v_ids);                   get diagnostics v_kd = row_count;
  delete from public.fcs_tracking_komponen where panel_id = any(v_ids);     get diagnostics v_ftk = row_count;
  delete from public.panels where id = any(v_ids);                          get diagnostics v_pn = row_count;

  insert into public.activity_log (user_name, action, description, module, halaman, proyek, wo_number)
  values (coalesce(nullif(p_user, ''), 'Unknown User'), 'HAPUS PANEL (EDIT WO)',
    format('Hapus %s panel dari WO %s - %s: %s. Ikut terhapus: %s renhar, %s raw_schedule, %s fcs_timer_kerja, %s progress_checkpoint_log, %s kendala, %s fcs_tracking_komponen.',
      v_pn, coalesce(p_wo, '-'), coalesce(p_proyek, '-'), coalesce(v_nama, '-'), v_rh, v_raw, v_tm, v_ck, v_kd, v_ftk),
    'wo', 'Manajemen WO', coalesce(p_proyek, ''), coalesce(p_wo, ''));

  return jsonb_build_object('panel', v_pn, 'renhar', v_rh, 'raw_schedule', v_raw, 'fcs_timer_kerja', v_tm,
    'progress_checkpoint_log', v_ck, 'kendala', v_kd, 'fcs_tracking_komponen', v_ftk);
end;
$$;

-- hak akses hapus_panel_aman TIDAK diubah (lihat header)

commit;
