-- VERIFIKASI 20261212010000_hapus_wo_dokumen_tolak_pekerjaan.sql (jalankan SESUDAH migration).
-- Seluruh data uji bernama ZZ-UJI-HAPUS dan berada di dalam BEGIN ... ROLLBACK: tidak ada yang
--   tersisa.
-- Langkah 0 memeriksa dulu trigger di tabel uji; bila ada trigger yang bisa berefek di luar
--   transaksi (HTTP/pg_net,
-- webhook supabase_functions, dblink, pg_notify) verifikasi BERHENTI sebelum data uji dibuat.
-- Harus berakhir dengan NOTICE 'SEMUA LULUS'. Catatan: nomor id (sequence) yang terpakai tidak ikut
--   dikembalikan.

begin;

do $$
declare
  r record; v_bahaya text := '';
begin
  if to_regprocedure('public.panel_tanda_pekerjaan(bigint[])') is null then
    raise exception
        'BERHENTI: migrasi 20261212010000 belum dijalankan - jalankan migrasi dulu, lalu '
        'verifikasi ini.';
  end if;
  for r in
    select c.relname as tabel, t.tgname, n.nspname as skema_fungsi, p.proname,
        pg_get_functiondef(p.oid) as src
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace cn on cn.oid = c.relnamespace and cn.nspname = 'public'
    join pg_proc p on p.oid = t.tgfoid
    join pg_namespace n on n.oid = p.pronamespace
    where not t.tgisinternal
      and (c.relname in ('work_orders', 'panels', 'permintaan', 'permintaan_item', 'raw_schedule',
          'renhar', 'fcs_timer_kerja',
                         'progress_checkpoint_log', 'component_process_progress',
                             'work_instructions', 'wi_revisions',
                         'fcs_tracking_komponen', 'kendala', 'activity_log', 'wo_dilihat_admin',
                             'raw_schedule_panel_order', 'panels_archived')
           -- plus semua tabel yang punya FK ke work_orders / panels / work_instructions (ikut
           --   tersentuh cascade / set null)
           or c.oid in (select f.conrelid from pg_constraint f where f.contype = 'f'
                        and f.confrelid in ('public.work_orders'::regclass,
                            'public.panels'::regclass, 'public.work_instructions'::regclass)))
  loop
    if r.skema_fungsi in ('supabase_functions', 'net', 'extensions')
       or r.src ilike '%net.http%' or r.src ilike '%http_request%' or r.src ilike '%http_post%'
       or r.src ilike '%dblink%' or r.src ilike '%pg_notify%' then
      v_bahaya := v_bahaya || format('%s.%s -> %s.%s; ', r.tabel, r.tgname, r.skema_fungsi,
          r.proname);
    end if;
    raise notice 'trigger: %.% -> %.%', r.tabel, r.tgname, r.skema_fungsi, r.proname;
  end loop;
  if v_bahaya <> '' then
    raise exception 'BERHENTI: trigger berefek di luar transaksi ditemukan: %', v_bahaya;
  end if;
  raise notice 'LULUS 0: tidak ada trigger berefek di luar transaksi pada tabel uji';
end $$;

do $$
declare
  v_pk bigint; v_wo bigint; v_wo2 bigint; v_p bigint; v_p2 bigint; v_wi bigint; v_raw bigint;
      v_hasil jsonb; v_tolak boolean; v_pesan text;
  v_kasus text; v_label text; v_n int;
  v_daftar text[] := array['timer', 'checklist', 'busbar', 'qtyproses', 'cpp', 'tahap_wiring',
      'nameplate', 'yellowmark', 'warehouse', 'qs', 'qc_proses', 'qc_selesai', 'packing',
      'packing_at', 'checkpoint'];
begin
  select id into v_pk from public.pekerja order by id limit 1;

  -- U1: WO dgn permintaan barang (lewat panel_id) -> DITOLAK, data utuh
  insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-1', 'ZZ-UJI-HAPUS',
      current_date + 30) returning id into v_wo;
  insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist) values (v_wo, 1,
      'ZZ-UJI-HAPUS P1', 'FS', 1, '{}'::jsonb) returning id into v_p;
  insert into public.permintaan (jenis, operator_nama, divisi, wo_id, panel_id, status) values
      ('BBMB', 'ZZ-UJI-HAPUS', 'mekanik', v_wo, v_p, 'pending');
  v_tolak := false;
  begin perform public.hapus_wo_aman(v_wo, 'ZZ-UJI-HAPUS', 'Verifikasi');
  exception when sqlstate 'P0001' then v_tolak := true; v_pesan := sqlerrm; end;
  if not v_tolak or v_pesan not ilike '%permintaan barang%' then raise exception 'GAGAL U1: %',
      coalesce(v_pesan, 'tidak ditolak'); end if;
  if not exists (select 1 from public.work_orders where id = v_wo) or not exists (select 1 from
      public.panels where id = v_p) then
    raise exception 'GAGAL U1: ada data yang terhapus'; end if;
  raise notice 'LULUS U1: %', v_pesan;

  -- U1b: permintaan hanya lewat wo_id (panel_id kosong) -> DITOLAK
  insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-1B', 'ZZ-UJI-HAPUS',
      current_date + 30) returning id into v_wo;
  insert into public.permintaan (jenis, operator_nama, divisi, wo_id) values ('BBMU',
      'ZZ-UJI-HAPUS', 'mekanik', v_wo);
  v_tolak := false; v_pesan := null;
  begin perform public.hapus_wo_aman(v_wo, 'ZZ-UJI-HAPUS', 'Verifikasi');
  exception when sqlstate 'P0001' then v_tolak := true; v_pesan := sqlerrm; end;
  if not v_tolak or v_pesan not ilike '%permintaan barang%' then raise exception 'GAGAL U1b: %',
      coalesce(v_pesan, 'tidak ditolak'); end if;
  raise notice 'LULUS U1b: permintaan lewat wo_id ditolak';

  -- U1c: permintaan hanya lewat panel_id_arsip -> DITOLAK
  insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-1C', 'ZZ-UJI-HAPUS',
      current_date + 30) returning id into v_wo;
  insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist) values (v_wo, 1,
      'ZZ-UJI-HAPUS P1C', 'FS', 1, '{}'::jsonb) returning id into v_p;
  insert into public.permintaan (jenis, operator_nama, divisi, panel_id_arsip) values ('BBMU',
      'ZZ-UJI-HAPUS', 'mekanik', v_p);
  v_tolak := false; v_pesan := null;
  begin perform public.hapus_wo_aman(v_wo, 'ZZ-UJI-HAPUS', 'Verifikasi');
  exception when sqlstate 'P0001' then v_tolak := true; v_pesan := sqlerrm; end;
  if not v_tolak or v_pesan not ilike '%permintaan barang%' then raise exception 'GAGAL U1c: %',
      coalesce(v_pesan, 'tidak ditolak'); end if;
  raise notice 'LULUS U1c: permintaan lewat panel_id_arsip ditolak';

  -- U2: WO dgn dokumen gambar saja (1 dokumen level WO + 1 dokumen panel, 3 revisi) & panel belum
  --   dikerjakan -> TERHAPUS
  insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-2', 'ZZ-UJI-HAPUS',
      current_date + 30) returning id into v_wo;
  insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist) values (v_wo, 1,
      'ZZ-UJI-HAPUS P2', 'FS', 1, '{"FS.1":{"progress":{"POTONG":0}}}'::jsonb) returning id into
      v_p;
  insert into public.work_instructions (wo_id, panel_id, judul) values (v_wo, null,
      'ZZ-UJI-HAPUS GAMBAR WO') returning id into v_wi;
  insert into public.wi_revisions (work_instruction_id, revision_number, file_url, is_current)
      values (v_wi, 1, 'uji://zz-uji-hapus-wo.pdf', true);
  insert into public.work_instructions (wo_id, panel_id, judul) values (v_wo, v_p,
      'ZZ-UJI-HAPUS GAMBAR PANEL') returning id into v_wi;
  insert into public.wi_revisions (work_instruction_id, revision_number, file_url, is_current)
      values (v_wi, 1, 'uji://zz-uji-hapus-p1.pdf', false);
  insert into public.wi_revisions (work_instruction_id, revision_number, file_url, is_current)
      values (v_wi, 2, 'uji://zz-uji-hapus-p2.pdf', true);
  v_hasil := public.hapus_wo_aman(v_wo, 'ZZ-UJI-HAPUS', 'Verifikasi');
  if (v_hasil->>'dokumen_gambar')::int <> 2 or (v_hasil->>'revisi_gambar')::int <> 3 or
      (v_hasil->>'panel')::int <> 1
     or jsonb_array_length(v_hasil->'berkas_r2') <> 3 then
    raise exception 'GAGAL U2: hasil %', v_hasil; end if;
  if exists (select 1 from public.work_orders where id = v_wo) or exists (select 1 from
      public.work_instructions where wo_id = v_wo)
     or exists (select 1 from public.wi_revisions where work_instruction_id = v_wi) then
    raise exception 'GAGAL U2: WO/dokumen/revisi masih ada'; end if;
  if not exists (select 1 from public.activity_log where action = 'HAPUS WO' and wo_number =
      'ZZ-UJI-HAPUS-2'
                 and description like '%uji://zz-uji-hapus-wo.pdf%' and description like
                     '%uji://zz-uji-hapus-p2.pdf%') then
    raise exception 'GAGAL U2: URL berkas tidak tercatat di activity_log'; end if;
  raise notice 'LULUS U2: WO bergambar terhapus, URL tercatat, hasil %', v_hasil;

  -- U2b: WO memegang dokumen milik panel yang sekarang di WO lain -> DITOLAK, sebut panel & WO
  --   tujuan, dokumen utuh
  insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-2B-LAMA',
      'ZZ-UJI-HAPUS', current_date + 30) returning id into v_wo;
  insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-2B-BARU',
      'ZZ-UJI-HAPUS', current_date + 30) returning id into v_wo2;
  insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist) values (v_wo2, 1,
      'ZZ-UJI-HAPUS P2B', 'FS', 1, '{}'::jsonb) returning id into v_p;
  insert into public.work_instructions (wo_id, panel_id, judul) values (v_wo, v_p,
      'ZZ-UJI-HAPUS GAMBAR PINDAH') returning id into v_wi;
  v_tolak := false; v_pesan := null;
  begin perform public.hapus_wo_aman(v_wo, 'ZZ-UJI-HAPUS', 'Verifikasi');
  exception when sqlstate 'P0001' then v_tolak := true; v_pesan := sqlerrm; end;
  if not v_tolak or position('ZZ-UJI-HAPUS-2B-BARU' in v_pesan) = 0 or position('ZZ-UJI-HAPUS P2B'
      in v_pesan) = 0 then
    raise exception 'GAGAL U2b: %', coalesce(v_pesan, 'tidak ditolak'); end if;
  if not exists (select 1 from public.work_instructions where id = v_wi) or not exists (select 1
      from public.work_orders where id = v_wo) then
    raise exception 'GAGAL U2b: ada data yang terhapus'; end if;
  raise notice 'LULUS U2b: %', v_pesan;

  -- U2c: WO masih punya panel di arsip -> hapus WO DITOLAK, pesan sebut nama panel arsip, data
  --   utuh.
  --      hapus_panel_aman & cek_tanda_pekerjaan_panel utk panel AKTIF bersih di WO yang sama TIDAK
  --   terpengaruh.
  insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-2C', 'ZZ-UJI-HAPUS',
      current_date + 30) returning id into v_wo;
  insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist) values (v_wo, 1,
      'ZZ-UJI-HAPUS P2C-ARSIP', 'FS', 1, '{}'::jsonb) returning id into v_p;
  -- jalur arsip asli (sama dgn tombol Arsip)
  perform public.arsip_panel_aman(v_p, 'ZZ-UJI-HAPUS', 0);
  if exists (select 1 from public.panels where id = v_p) or not exists (select 1 from
      public.panels_archived where id = v_p and wo_id = v_wo) then
    raise exception
        'GAGAL U2c: arsip_panel_aman tidak memindah panel ke panels_archived dgn wo_id WO ini'; end
        if;
  insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist) values (v_wo, 2,
      'ZZ-UJI-HAPUS P2C-AKTIF', 'FS', 1, '{}'::jsonb) returning id into v_p2;
  insert into public.work_instructions (wo_id, panel_id, judul) values (v_wo, null,
      'ZZ-UJI-HAPUS GAMBAR PANEL ARSIP') returning id into v_wi;
  v_tolak := false; v_pesan := null;
  begin perform public.hapus_wo_aman(v_wo, 'ZZ-UJI-HAPUS', 'Verifikasi');
  exception when sqlstate 'P0001' then v_tolak := true; v_pesan := sqlerrm; end;
  if not v_tolak or v_pesan not ilike '%panel di arsip%' or position('ZZ-UJI-HAPUS P2C-ARSIP' in
      v_pesan) = 0 then
    raise exception 'GAGAL U2c: %', coalesce(v_pesan, 'tidak ditolak'); end if;
  if not exists (select 1 from public.work_orders where id = v_wo) or not exists (select 1 from
      public.panels_archived where id = v_p)
     or not exists (select 1 from public.work_instructions where id = v_wi) or not exists (select 1
         from public.panels where id = v_p2) then
    raise exception 'GAGAL U2c: ada data yang terhapus'; end if;
  if (select count(*) from public.cek_tanda_pekerjaan_panel(array[v_p2])) <> 0 then
    raise exception 'GAGAL U2c: cek_tanda_pekerjaan_panel terpengaruh panel arsip'; end if;
  v_hasil := public.hapus_panel_aman(array[v_p2], 'ZZ-UJI-HAPUS', 'ZZ-UJI-HAPUS-2C',
      'ZZ-UJI-HAPUS');
  if (v_hasil->>'panel')::int <> 1 or exists (select 1 from public.panels where id = v_p2) then
    raise exception 'GAGAL U2c: hapus_panel_aman terpengaruh panel arsip, hasil %', v_hasil; end if;
  raise notice 'LULUS U2c: % | hapus_panel_aman & cek_tanda_pekerjaan_panel tidak terpengaruh',
      v_pesan;

  -- U3: tiap tanda pekerjaan -> hapus_wo_aman & hapus_panel_aman DITOLAK, data utuh,
  --   cek_tanda_pekerjaan_panel melaporkan
  foreach v_kasus in array v_daftar loop
    if v_kasus = 'timer' and v_pk is null then raise notice
        'DILEWATI U3 timer: tabel pekerja kosong'; continue; end if;
    insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-3-' || v_kasus,
        'ZZ-UJI-HAPUS', current_date + 30) returning id into v_wo;
    insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist, nameplate_progress,
        yellowmark_progress, warehouse_progress, qs_progress, packing_done, packing_done_at,
        qc_checklist)
      values (v_wo, 1, 'ZZ-UJI-HAPUS P3 ' || v_kasus, 'FS', 1,
        case v_kasus when 'checklist' then '{"FS.1":{"progress":{"POTONG":40}}}'::jsonb
                     when 'busbar' then '{"LINE":{"progress":{"BUSBAR":25}}}'::jsonb
                     when 'qtyproses' then
                         '{"FS.1":{"qtyProses":{"POTONG":1},"progress":{"POTONG":0}}}'::jsonb
                     when 'tahap_wiring' then
                         '{"MCB.1":{"pasangKomponenTahap":{"WIRING":{"progress":20}}}}'::jsonb
                     else '{"FS.1":{"progress":{"POTONG":0}}}'::jsonb end,
        case when v_kasus = 'nameplate' then 10 else 0 end,
        case when v_kasus = 'yellowmark' then 10 else 0 end,
        case when v_kasus = 'warehouse' then 10 else 0 end,
        case when v_kasus = 'qs' then 10 else 0 end,
        v_kasus = 'packing',
        case when v_kasus = 'packing_at' then now() end,
        case v_kasus when 'qc_proses' then '{"_global":{"status":"in_progress"}}'::jsonb
                     when 'qc_selesai' then '{"_global":{"status":"complete"}}'::jsonb
                     else '{"_global":{"status":"to_do"}}'::jsonb end)
      returning id into v_p;
    if v_kasus = 'timer' then
      insert into public.fcs_timer_kerja (pekerja_id, panel_id, kode_komponen, proses, tanggal,
          mulai, selesai)
        values (v_pk, v_p, 'FS.1', 'POTONG', current_date, now() - interval '1 hour', now());
    elsif v_kasus = 'cpp' then
      insert into public.component_process_progress (panel_id, kode_komponen, proses, status,
          progress_pct, qty_done, qty_total)
        values (v_p, 'FS.1', 'PASANG KOMPONEN', 'in_progress', 30, 0, 1);
    elsif v_kasus = 'checkpoint' then
      insert into public.progress_checkpoint_log (panel_id, kode_komponen, proses, checkpoint,
          pekerja_nama, tanggal, ts)
        values (v_p, 'FS.1', 'POTONG', 50, 'ZZ-UJI-HAPUS', current_date, now());
    end if;
    v_label := case v_kasus when 'timer' then 'timer kerja' when 'checklist' then 'progres komponen'
        when 'busbar' then 'progres komponen' when 'qtyproses' then 'progres komponen'
                 when 'cpp' then 'pasang komponen' when 'tahap_wiring' then 'pasang komponen' when
                     'checkpoint' then 'riwayat simpan progres'
                 when 'nameplate' then 'nameplate/yellowmark/warehouse/QS' when 'yellowmark' then
                     'nameplate/yellowmark/warehouse/QS'
                 when 'warehouse' then 'nameplate/yellowmark/warehouse/QS' when 'qs' then
                     'nameplate/yellowmark/warehouse/QS'
                 else 'QC/packing' end;
    v_tolak := false; v_pesan := null;
    begin perform public.hapus_wo_aman(v_wo, 'ZZ-UJI-HAPUS', 'Verifikasi');
    exception when sqlstate 'P0001' then v_tolak := true; v_pesan := sqlerrm; end;
    if not v_tolak or v_pesan not ilike '%pekerjaan sudah dikerjakan%' or position(v_label in
        v_pesan) = 0 then
      raise exception 'GAGAL U3 % (hapus WO): %', v_kasus, coalesce(v_pesan, 'tidak ditolak'); end
          if;
    v_tolak := false; v_pesan := null;
    begin perform public.hapus_panel_aman(array[v_p], 'ZZ-UJI-HAPUS', 'ZZ-UJI-HAPUS-3',
        'ZZ-UJI-HAPUS');
    exception when sqlstate 'P0001' then v_tolak := true; v_pesan := sqlerrm; end;
    if not v_tolak or v_pesan not ilike '%pekerjaan sudah dikerjakan%' or v_pesan not ilike
        '%tombol "Arsip"%' then
      raise exception 'GAGAL U3 % (hapus panel): %', v_kasus, coalesce(v_pesan, 'tidak ditolak');
          end if;
    if not exists (select 1 from public.panels where id = v_p) or not exists (select 1 from
        public.work_orders where id = v_wo) then
      raise exception 'GAGAL U3 %: ada data yang terhapus', v_kasus; end if;
    select count(*) into v_n from public.cek_tanda_pekerjaan_panel(array[v_p]) where
        position(v_label in array_to_string(tanda, ', ')) > 0;
    if v_n <> 1 then raise exception 'GAGAL U3 %: cek_tanda_pekerjaan_panel tidak melaporkan "%"',
        v_kasus, v_label; end if;
    raise notice 'LULUS U3 %: ditolak (%)', v_kasus, v_label;
  end loop;

  -- U3b: progres tersimpan sebagai teks "40" -> tertangkap
  insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-3B', 'ZZ-UJI-HAPUS',
      current_date + 30) returning id into v_wo;
  insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist) values (v_wo, 1,
      'ZZ-UJI-HAPUS P3B', 'FS', 1, '{"FS.1":{"progress":{"POTONG":"40"}}}'::jsonb) returning id into
      v_p;
  if (select count(*) from public.cek_tanda_pekerjaan_panel(array[v_p])) <> 1 then raise exception
      'GAGAL U3b: progres teks tidak tertangkap'; end if;
  raise notice 'LULUS U3b: progres teks "40" tertangkap';

  -- U3c: WO berisi 2 panel, hanya 1 dikerjakan -> seluruh WO DITOLAK, kedua panel utuh
  insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-3C', 'ZZ-UJI-HAPUS',
      current_date + 30) returning id into v_wo;
  insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist) values (v_wo, 1,
      'ZZ-UJI-HAPUS P3C-A', 'FS', 1, '{}'::jsonb) returning id into v_p;
  insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist) values (v_wo, 2,
      'ZZ-UJI-HAPUS P3C-B', 'FS', 1, '{"FS.1":{"progress":{"STEL":10}}}'::jsonb) returning id into
      v_p2;
  v_tolak := false; v_pesan := null;
  begin perform public.hapus_wo_aman(v_wo, 'ZZ-UJI-HAPUS', 'Verifikasi');
  exception when sqlstate 'P0001' then v_tolak := true; v_pesan := sqlerrm; end;
  if not v_tolak or position('P3C-B' in v_pesan) = 0 or position('P3C-A' in v_pesan) > 0
     or (select count(*) from public.panels where id in (v_p, v_p2)) <> 2 then
    raise exception 'GAGAL U3c: %', coalesce(v_pesan, 'tidak ditolak'); end if;
  raise notice 'LULUS U3c: %', v_pesan;

  -- U3d: dipanggil sebagai peran anon (peran aplikasi admin): pembungkus bisa membaca fungsi
  --   internal, fungsi internal tertutup
  execute 'set local role anon';
  select count(*) into v_n from public.cek_tanda_pekerjaan_panel(array[v_p, v_p2]);
  v_tolak := false;
  begin perform * from public.panel_tanda_pekerjaan(array[v_p2]);
  exception when insufficient_privilege then v_tolak := true; end;
  execute 'reset role';
  if v_n <> 1 or not v_tolak then raise exception 'GAGAL U3d: anon baris=% internal_tertutup=%',
      v_n, v_tolak; end if;
  raise notice 'LULUS U3d: anon -> cek_tanda_pekerjaan_panel jalan, panel_tanda_pekerjaan tertutup';

  -- U4: WO dgn jadwal & rencana harian saja (belum dikerjakan) -> TERHAPUS
  insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-4', 'ZZ-UJI-HAPUS',
      current_date + 30) returning id into v_wo;
  insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist) values (v_wo, 1,
      'ZZ-UJI-HAPUS P4', 'FS', 1, '{"FS.1":{"progress":{"POTONG":0}}}'::jsonb) returning id into
      v_p;
  insert into public.raw_schedule (wo_id, panel_id, proyek, panel, proses, prioritas, schedule)
    values (v_wo, v_p, 'ZZ-UJI-HAPUS', 'ZZ-UJI-HAPUS P4', 'POTONG', 'Sedang',
        '{"2030-01-02":[{"wp":"WP1","komponen":["FS.1"]}]}'::jsonb) returning id into v_raw;
  insert into public.renhar (raw_id, wo_id, panel_id, proyek, panel, proses, prioritas, wp,
      komponen, tanggal, divisi)
    values (v_raw, v_wo, v_p, 'ZZ-UJI-HAPUS', 'ZZ-UJI-HAPUS P4', 'POTONG', 'Sedang', 'WP1',
        '["FS.1"]'::jsonb, '2030-01-02', 'mekanik');
  v_hasil := public.hapus_wo_aman(v_wo, 'ZZ-UJI-HAPUS', 'Verifikasi');
  if (v_hasil->>'panel')::int <> 1 or (v_hasil->>'raw_schedule')::int <> 1 or
      (v_hasil->>'renhar')::int <> 1
     or exists (select 1 from public.work_orders where id = v_wo) then
    raise exception 'GAGAL U4: hasil %', v_hasil; end if;
  raise notice 'LULUS U4: WO berjadwal tanpa pekerjaan terhapus, hasil %', v_hasil;

  -- U5: WO kosong (tanpa panel, tanpa panel arsip) -> TERHAPUS; panel arsip milik WO LAIN (U2c)
  --   tidak berpengaruh
  insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-5', 'ZZ-UJI-HAPUS',
      current_date + 30) returning id into v_wo;
  v_hasil := public.hapus_wo_aman(v_wo, 'ZZ-UJI-HAPUS', 'Verifikasi');
  if exists (select 1 from public.work_orders where id = v_wo) or (v_hasil->>'dokumen_gambar')::int
      <> 0 then
    raise exception 'GAGAL U5: hasil %', v_hasil; end if;
  raise notice 'LULUS U5: WO kosong terhapus';

  -- U6: WO yang sudah tidak ada -> DITOLAK
  v_tolak := false;
  begin perform public.hapus_wo_aman(v_wo, 'ZZ-UJI-HAPUS');
  exception when sqlstate 'P0001' then v_tolak := true; end;
  if not v_tolak then raise exception 'GAGAL U6: WO yang tidak ada tidak ditolak'; end if;
  raise notice 'LULUS U6: WO yang tidak ada ditolak';

  -- U7: hapus_panel_aman - panel belum dikerjakan TERHAPUS; panel ber-permintaan DITOLAK; panel
  --   lain di WO yang sama utuh
  insert into public.work_orders (wo, proyek, target) values ('ZZ-UJI-HAPUS-7', 'ZZ-UJI-HAPUS',
      current_date + 30) returning id into v_wo;
  insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist) values (v_wo, 1,
      'ZZ-UJI-HAPUS P7A', 'FS', 1, '{}'::jsonb) returning id into v_p;
  insert into public.panels (wo_id, no_pnl, nama, tipe, qty, checklist) values (v_wo, 2,
      'ZZ-UJI-HAPUS P7B', 'FS', 1, '{}'::jsonb) returning id into v_p2;
  insert into public.permintaan (jenis, operator_nama, divisi, wo_id, panel_id) values ('BBMU',
      'ZZ-UJI-HAPUS', 'mekanik', v_wo, v_p2);
  v_hasil := public.hapus_panel_aman(array[v_p], 'ZZ-UJI-HAPUS', 'ZZ-UJI-HAPUS-7', 'ZZ-UJI-HAPUS');
  if (v_hasil->>'panel')::int <> 1 or exists (select 1 from public.panels where id = v_p) or not
      exists (select 1 from public.panels where id = v_p2) then
    raise exception 'GAGAL U7a: hasil %', v_hasil; end if;
  v_tolak := false; v_pesan := null;
  begin perform public.hapus_panel_aman(array[v_p2], 'ZZ-UJI-HAPUS', 'ZZ-UJI-HAPUS-7',
      'ZZ-UJI-HAPUS');
  exception when sqlstate 'P0001' then v_tolak := true; v_pesan := sqlerrm; end;
  if not v_tolak or v_pesan not ilike '%permintaan barang%' then raise exception 'GAGAL U7b: %',
      coalesce(v_pesan, 'tidak ditolak'); end if;
  if (select count(*) from public.cek_tanda_pekerjaan_panel(array[v_p2])) <> 0 then raise exception
      'GAGAL U7c: panel bersih dilaporkan dikerjakan'; end if;
  raise notice 'LULUS U7: hapus panel bersih ok, panel ber-permintaan ditolak (%), panel bersih '
      'tidak dilaporkan', v_pesan;

  -- U8: hak akses & atribut fungsi
  if has_function_privilege('anon', 'public.panel_tanda_pekerjaan(bigint[])', 'execute')
     or has_function_privilege('authenticated', 'public.panel_tanda_pekerjaan(bigint[])', 'execute')
         then
    raise exception 'GAGAL U8: panel_tanda_pekerjaan terbuka untuk aplikasi'; end if;
  if not has_function_privilege('anon', 'public.hapus_wo_aman(bigint,text,text)', 'execute')
     or not has_function_privilege('anon', 'public.hapus_panel_aman(bigint[],text,text,text)',
         'execute')
     or not has_function_privilege('anon', 'public.cek_tanda_pekerjaan_panel(bigint[])', 'execute')
         then
    raise exception 'GAGAL U8: fungsi yang dipanggil aplikasi tidak bisa dijalankan peran anon'; end
        if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname in ('panel_tanda_pekerjaan',
                 'cek_tanda_pekerjaan_panel', 'hapus_wo_aman', 'hapus_panel_aman')
               and (not p.prosecdef or p.proconfig is null or not ('search_path=public' =
                   any(p.proconfig)))) then
    raise exception 'GAGAL U8: ada fungsi tanpa security definer / search_path=public'; end if;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('hapus_wo_aman', 'hapus_panel_aman')) <> 2 then
    raise exception 'GAGAL U8: tanda tangan hapus_wo_aman / hapus_panel_aman bertambah (overload)';
        end if;
  raise notice 'LULUS U8: hak akses & atribut fungsi sesuai';

  raise notice 'SEMUA LULUS';
end $$;

rollback;
