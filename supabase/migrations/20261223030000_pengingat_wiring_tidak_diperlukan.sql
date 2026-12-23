-- PENGINGAT WIRING: panel yang SELURUH wiring-nya ditandai "tidak diperlukan" tidak memicu pengingat (23 Des 2026, A1.1).
-- DRAF - BELUM dijalankan. JANGAN jalankan sebelum: tabel panel_komponen_status ada (20261221010000) DAN RPC '*' (20261221020000)
--   + CHECK (20261223020000) dijalankan, dan sisi baca vista-teknik A1.1 sudah dirilis.
-- Latar: wiring_pengingat_pindai (pg_cron, 20261106040000) memicu kartu "Siapkan permintaan komponen ke gudang" untuk operator
--   Wiring Control & Wiring Power bila panel punya komponen relevan WIRING (per JENIS panel, bom_proses_relevan). Panel MBS yang
--   wiring-nya tidak diperlukan tetap memicu. Aturan baru (cermin src/lib/kodeDikecualikan.ts, '*' = seluruh proses):
--   panel memicu HANYA bila ada komponen relevan untuk proses WIRING yang TIDAK bertanda '*' aktif di panel itu.
--   Bila hanya WIRING POWER yang '*', komponen relevan WIRING CONTROL tetap memicu (dan sebaliknya).
-- Perubahan dibanding 20261106040000: HANYA klausa "panel tanpa pekerjaan wiring" di fungsi + klausa yang sama di view
--   (pengingat yang sudah tercatat sebelum panel ditandai ikut tersembunyi; baris TIDAK dihapus - batal tanda = tampil lagi).
--   Selebihnya disalin APA ADANYA (aturan komponen, jenis, kembar, baseline, on conflict).
-- Tanpa baris tanda = hasil identik dgn versi lama (pra/pasca-cek di bawah membandingkan jumlah baris view).
-- Rollback : supabase/rollback/20261223030000_pengingat_wiring_tidak_diperlukan_rollback.sql
-- Verifikasi: supabase/verifikasi/20261223030000_pengingat_wiring_tidak_diperlukan_verifikasi.sql

begin;
set local lock_timeout = '5s';

do $$ begin
  if to_regclass('public.panel_komponen_status') is null or to_regclass('public.wiring_pengingat') is null
     or to_regprocedure('public.wiring_pengingat_pindai(boolean)') is null then
    raise exception 'Prasyarat belum ada (panel_komponen_status / wiring_pengingat / wiring_pengingat_pindai).';
  end if;
end $$;

-- pra-cek: jumlah baris view sebelum (dibandingkan pasca-cek bila belum ada tanda '*' WIRING)
create temp table _pw_sebelum on commit drop as select count(*) as n from public.wiring_pengingat_v;

create or replace function public.wiring_pengingat_pindai(p_baseline boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  with panel_aktif as (
    select p.id, p.tipe, p.checklist, btrim(p.nama) as nama, w.proyek,
           p.tipe in ('FS_SS', 'WM_SS') as stainless,
           count(*) over (partition by w.proyek, btrim(p.nama)) as kembar,
           row_number() over (partition by w.proyek, btrim(p.nama) order by p.id) as urut
    from public.panels p
    join public.work_orders w on w.id = p.wo_id and coalesce(w.is_archived, false) = false and w.deleted_at is null
    where jsonb_typeof(p.checklist) = 'object'
  )
  insert into public.wiring_pengingat (panel_id, kode_komponen, jenis, label, nama_panel, proyek, penanda, baseline)
  select p.id, c.kode, t.jenis, a.label, p.nama,
         nullif(btrim(p.proyek), ''), case when p.kembar > 1 then p.urut || ' dari ' || p.kembar end, p_baseline
  from panel_aktif p
  cross join lateral jsonb_each(p.checklist) c(kode, isi)
  join public.bom_master b on b.tipe_panel = p.tipe and b.kode_komponen = c.kode
  join public.wiring_pengingat_aturan a on a.aktif and a.nama_komponen = btrim(b.nama_komponen)
       and (a.tipe_panel is null or a.tipe_panel = p.tipe)
  cross join lateral (select * from (values
    (p.tipe = 'FS_SS' and a.nama_komponen = 'Groundplate', 'RAKIT', 'masuk_rakit'),
    (p.stainless and not (p.tipe = 'FS_SS' and a.nama_komponen = 'Groundplate'), 'FINISHING', 'selesai_finishing'),
    (not p.stainless, 'PAINTING', 'masuk_painting')) v(berlaku, proses, jenis) where v.berlaku) t
  where jsonb_typeof(c.isi) = 'object'
    and public._angka_progres(c.isi->>'qty') > 0
    and case when t.proses = 'FINISHING' then public._angka_progres(c.isi->'progress'->>t.proses) >= 100
             else public._angka_progres(c.isi->'progress'->>t.proses) > 0 end
    and exists (select 1 from public.bom_proses_relevan r where r.tipe_panel = p.tipe and r.kode_komponen = c.kode
                and r.jenis_pekerjaan = t.proses)
    -- panel tanpa pekerjaan wiring (mis. BOX_KOSONG WM) tidak memicu; (A1.1) proses WIRING bertanda '*' aktif tidak dihitung
    and exists (select 1 from jsonb_each(p.checklist) k(kode, isi)
                join public.bom_proses_relevan r on r.tipe_panel = p.tipe and r.kode_komponen = k.kode
                     and r.jenis_pekerjaan in ('WIRING CONTROL', 'WIRING POWER')
                where jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
                  and not exists (select 1 from public.panel_komponen_status s where s.panel_id = p.id
                                    and s.proses = r.jenis_pekerjaan and s.kode_komponen = '*' and s.dibatalkan_waktu is null))
  on conflict (panel_id, kode_komponen, jenis) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.wiring_pengingat_pindai(boolean) from public, anon, authenticated;

create or replace view public.wiring_pengingat_v as
select g.id, g.panel_id, g.kode_komponen, g.jenis, g.label, g.nama_panel, g.proyek, g.penanda, g.dibuat_pada
from public.wiring_pengingat g
join public.panels p on p.id = g.panel_id
join public.work_orders w on w.id = p.wo_id and coalesce(w.is_archived, false) = false and w.deleted_at is null
where not g.baseline
  and case g.jenis when 'selesai_finishing' then public._angka_progres(p.checklist->g.kode_komponen->'progress'->>'FINISHING') >= 100
                   when 'masuk_rakit' then public._angka_progres(p.checklist->g.kode_komponen->'progress'->>'RAKIT') > 0
                   else public._angka_progres(p.checklist->g.kode_komponen->'progress'->>'PAINTING') > 0 end
  -- (A1.1) HANYA panel yang punya tanda '*' WIRING aktif: disembunyikan bila tidak ada lagi komponen relevan utk proses wiring
  -- yang TIDAK bertanda (baris tetap ada; batal tanda = tampil lagi). Panel tanpa tanda '*' -> klausa selalu lolos (identik lama).
  and not (
    exists (select 1 from public.panel_komponen_status s0 where s0.panel_id = p.id and s0.kode_komponen = '*'
              and s0.proses in ('WIRING CONTROL', 'WIRING POWER') and s0.dibatalkan_waktu is null)
    and not exists (select 1 from jsonb_each(case when jsonb_typeof(p.checklist) = 'object' then p.checklist else '{}'::jsonb end) k(kode, isi)
                    join public.bom_proses_relevan r on r.tipe_panel = p.tipe and r.kode_komponen = k.kode
                         and r.jenis_pekerjaan in ('WIRING CONTROL', 'WIRING POWER')
                    where jsonb_typeof(k.isi) = 'object' and public._angka_progres(k.isi->>'qty') > 0
                      and not exists (select 1 from public.panel_komponen_status s where s.panel_id = p.id
                                        and s.proses = r.jenis_pekerjaan and s.kode_komponen = '*' and s.dibatalkan_waktu is null)));

-- pasca-cek: tanpa tanda '*' WIRING aktif, view WAJIB sama jumlahnya (klausa baru hanya berlaku utk panel bertanda).
do $$
declare v_sebelum bigint; v_sesudah bigint; v_tanda bigint;
begin
  select n into v_sebelum from _pw_sebelum;
  select count(*) into v_sesudah from public.wiring_pengingat_v;
  select count(*) into v_tanda from public.panel_komponen_status
   where kode_komponen = '*' and proses in ('WIRING CONTROL', 'WIRING POWER') and dibatalkan_waktu is null;
  if v_tanda = 0 and v_sesudah <> v_sebelum then
    raise exception 'Tanpa tanda * WIRING, view berubah (% -> %) - batal.', v_sebelum, v_sesudah;
  end if;
  if v_sesudah > v_sebelum then raise exception 'View bertambah (% -> %) padahal klausa hanya menyaring - batal.', v_sebelum, v_sesudah; end if;
  raise notice 'Pengingat tampil: % -> % (tanda * WIRING aktif: %).', v_sebelum, v_sesudah, v_tanda;
end $$;

commit;
