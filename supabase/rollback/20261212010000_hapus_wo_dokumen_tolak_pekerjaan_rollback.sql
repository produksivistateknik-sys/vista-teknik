-- ROLLBACK migration 20261212010000_hapus_wo_dokumen_tolak_pekerjaan.sql
-- Mengembalikan hapus_wo_aman ke versi 20261012030000 (menolak dokumen gambar WO Digital, tanpa cek
--   pekerjaan) dan
-- hapus_panel_aman ke versi 20261010010000 (tanpa cek pekerjaan), lalu membuang fungsi baru.
-- PERHATIAN: aplikasi versi branch hapus-wo-dokumen memanggil cek_tanda_pekerjaan_panel di jendela
--   konfirmasi Edit WO.
-- Bila rollback ini dijalankan tanpa mengembalikan kode aplikasi, simpan Edit WO yang menghapus
--   panel akan DIBATALKAN dengan
-- pesan galat (tidak ada data yang terhapus). Tidak ada data yang diubah oleh berkas ini.
-- WO, dokumen gambar & revisinya yang terhapus selama versi 20261212010000 berlaku TIDAK
--   dikembalikan oleh berkas ini;
-- URL PDF-nya ada di activity_log action = 'HAPUS WO' (selama log belum dibersihkan).
-- Hak akses hapus_wo_aman & hapus_panel_aman tidak disentuh (sama dgn migrasi).

begin;
set local lock_timeout = '5s';

create or replace function public.hapus_wo_aman(p_wo_id bigint, p_user text, p_halaman text default
    null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wo record; v_panel_ids bigint[]; v_perm int; v_gambar int; v_n jsonb := '{}'::jsonb; v_c int;
begin
  select id, wo, proyek into v_wo from public.work_orders where id = p_wo_id for update;
  if not found then
    raise exception 'WO % tidak ditemukan (mungkin sudah dihapus).', p_wo_id using errcode =
        'P0001';
  end if;
  select coalesce(array_agg(id), '{}') into v_panel_ids from (select id from public.panels where
      wo_id = p_wo_id for update) s;

  select count(*) into v_perm from public.permintaan
   where wo_id = p_wo_id or panel_id = any(v_panel_ids) or panel_id_arsip = any(v_panel_ids);
  if v_perm > 0 then
    raise exception
        'WO % - % tidak bisa dihapus karena masih punya % permintaan barang. Tidak ada data yang '
        'dihapus.',
      v_wo.wo, v_wo.proyek, v_perm using errcode = 'P0001';
  end if;

  -- (12 Okt 2026, keputusan user) dokumen gambar WO Digital ikut terhapus permanen lewat FK cascade
  --   -> TOLAK.
  select count(*) into v_gambar from public.work_instructions where wo_id = p_wo_id;
  if v_gambar > 0 then
    raise exception
        'WO % - % tidak bisa dihapus karena masih punya % dokumen gambar WO Digital. Tidak ada '
        'data yang dihapus.',
      v_wo.wo, v_wo.proyek, v_gambar using errcode = 'P0001';
  end if;

  if coalesce(array_length(v_panel_ids, 1), 0) > 0 then
    delete from public.fcs_timer_kerja where panel_id = any(v_panel_ids);
    get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('fcs_timer_kerja', v_c);
    delete from public.progress_checkpoint_log where panel_id = any(v_panel_ids);
    get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('progress_checkpoint_log',
        v_c);
    delete from public.kendala where panel_id = any(v_panel_ids);
    get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('kendala', v_c);
  end if;
  delete from public.fcs_tracking_komponen where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('fcs_tracking_komponen', v_c);
  delete from public.renhar where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('renhar', v_c);
  delete from public.raw_schedule where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('raw_schedule', v_c);
  delete from public.panels where wo_id = p_wo_id;
  get diagnostics v_c = row_count; v_n := v_n || jsonb_build_object('panel', v_c);
  delete from public.work_orders where id = p_wo_id;

  insert into public.activity_log (user_name, action, description, module, halaman, proyek,
      wo_number)
  values (coalesce(p_user, 'Admin'), 'HAPUS WO',
          'Hapus WO ' || v_wo.wo || ' - ' || v_wo.proyek || ' beserta semua data terkait ' ||
              v_n::text,
          'wo', p_halaman, v_wo.proyek, v_wo.wo);
  return v_n;
end $$;

-- hak akses hapus_wo_aman TIDAK diubah (CREATE OR REPLACE mempertahankan hak akses yang ada)

create or replace function public.hapus_panel_aman(p_panel_ids bigint[], p_user text, p_wo text
    default null, p_proyek text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids bigint[]; v_tolak text; v_nama text;
  v_rh int := 0; v_raw int := 0; v_tm int := 0; v_ck int := 0; v_kd int := 0; v_ftk int := 0; v_pn
      int := 0;
begin
  v_ids := array(select distinct x from unnest(coalesce(p_panel_ids, '{}'::bigint[])) as x where x
      is not null);
  if cardinality(v_ids) = 0 then
    return jsonb_build_object('panel', 0);
  end if;

  -- kunci baris panel (cegah simpan paralel / operator menulis bersamaan)
  perform 1 from public.panels where id = any(v_ids) for update;

  -- TOLAK: masih punya permintaan barang
  select string_agg(format('%s (%s permintaan)', trim(p.nama), c.n), ', ' order by p.id) into
      v_tolak
    from public.panels p
    join (select panel_id, count(*) as n from public.permintaan where panel_id = any(v_ids) group by
        panel_id) c on c.panel_id = p.id;
  if v_tolak is not null then
    raise exception
        'Panel tidak bisa dihapus karena masih punya permintaan barang: %. Tidak ada data yang '
        'dihapus.', v_tolak
      using errcode = 'P0001';
  end if;

  select string_agg(trim(nama), ', ' order by id) into v_nama from public.panels where id =
      any(v_ids);

  delete from public.renhar where panel_id = any(v_ids);                    get diagnostics v_rh =
      row_count;
  delete from public.raw_schedule where panel_id = any(v_ids);              get diagnostics v_raw =
      row_count;
  delete from public.fcs_timer_kerja where panel_id = any(v_ids);           get diagnostics v_tm =
      row_count;
  delete from public.progress_checkpoint_log where panel_id = any(v_ids);   get diagnostics v_ck =
      row_count;
  delete from public.kendala where panel_id = any(v_ids);                   get diagnostics v_kd =
      row_count;
  delete from public.fcs_tracking_komponen where panel_id = any(v_ids);     get diagnostics v_ftk =
      row_count;
  delete from public.panels where id = any(v_ids);                          get diagnostics v_pn =
      row_count;

  insert into public.activity_log (user_name, action, description, module, halaman, proyek,
      wo_number)
  values (coalesce(nullif(p_user, ''), 'Unknown User'), 'HAPUS PANEL (EDIT WO)',
    format('Hapus %s panel dari WO %s - %s: %s. Ikut terhapus: %s renhar, %s raw_schedule, %s '
        'fcs_timer_kerja, %s progress_checkpoint_log, %s kendala, %s fcs_tracking_komponen.',
      v_pn, coalesce(p_wo, '-'), coalesce(p_proyek, '-'), coalesce(v_nama, '-'), v_rh, v_raw, v_tm,
          v_ck, v_kd, v_ftk),
    'wo', 'Manajemen WO', coalesce(p_proyek, ''), coalesce(p_wo, ''));

  return jsonb_build_object('panel', v_pn, 'renhar', v_rh, 'raw_schedule', v_raw, 'fcs_timer_kerja',
      v_tm,
    'progress_checkpoint_log', v_ck, 'kendala', v_kd, 'fcs_tracking_komponen', v_ftk);
end;
$$;

-- hak akses hapus_panel_aman TIDAK diubah

drop function if exists public.cek_tanda_pekerjaan_panel(bigint[]);
drop function if exists public.panel_tanda_pekerjaan(bigint[]);

commit;
