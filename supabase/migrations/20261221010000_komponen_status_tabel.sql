-- KOMPONEN "TIDAK DIPAKAI / TIDAK DIPERLUKAN" PER PANEL - TABEL (21 Des 2026, tahap 1, DRAF - belum dijalankan).
-- Latar: tidak ada konsep "panel ini butuh kode busbar ini atau tidak". Template mengisi seluruh master
--   (fcsService.ts:1753), progres yang tertinggal menempel selamanya lewat "punya data" (getPanelBusbarKomponen,
--   panelHelpers.ts:65). Kasus nyata PP-ESC.P1 (panel 634) & P2 (635), LINE 25%.
--   Investigasi: supabase/verifikasi/20261221_investigasi_busbar_tidak_diperlukan.sql.
-- Keputusan user 21 Des 2026 (Opsi 1):
--  1. Tabel JARANG TERISI: TANPA baris = kode itu "dipakai" seperti sekarang. Migrasi data lama NOL.
--  2. Aturan hanya MENGURANGI penyebut progres (penyaringan saat MEMBACA, tahap 2) - tidak ada yang ditambah.
--  3. Generik (panel x kode x proses), tetapi tahap 1 RPC hanya menerima proses 'BUSBAR'. Daftar proses/kode
--     divalidasi di RPC (20261221020000), BUKAN CHECK tabel, supaya mudah diperluas (groundplate/pintu).
--  4. Riwayat tanda/batal disimpan sebagai baris (tidak pernah dihapus/ditimpa). Unik hanya untuk baris AKTIF.
--  5. Tulis HANYA lewat RPC SECURITY DEFINER khusus admin. anon/authenticated hanya SELECT (lihat bagian RLS).
-- panel_id TANPA FK (pola panel_catatan 8 Nov & kendala_produksi 23 Okt): panel diarsip/dihapus -> baris tetap,
--   panel arsip memakai id yang sama di panels_archived. Arsip_panel() TIDAK terpengaruh berkas ini.
-- Rollback : supabase/rollback/20261221010000_komponen_status_tabel_rollback.sql
-- Verifikasi: supabase/verifikasi/20261221010000_komponen_status_tabel_verifikasi.sql

begin;
set local lock_timeout = '5s';

-- (0) DRY-RUN (baca saja) - harapan: kedua tabel belum ada (null, null).
select to_regclass('public.panel_komponen_status') as tabel_status, to_regclass('public.panel_daftar_konfirmasi') as tabel_konfirmasi;

-- ── (A) status komponen per panel ─────────────────────────────────────────────────────────────────
create table public.panel_komponen_status (
  id                     bigint generated always as identity primary key,
  panel_id               bigint not null,              -- TANPA FK (lihat kepala berkas)
  kode_komponen          text   not null check (btrim(kode_komponen) <> ''),
  proses                 text   not null check (btrim(proses) <> ''),
  status                 text   not null check (status in ('tidak_dipakai', 'tidak_diperlukan')),
                         -- tidak_dipakai    = dicabut dari daftar (matriks) saat BELUM ada jejak kerja
                         -- tidak_diperlukan = ditandai padahal SUDAH ada jejak kerja (progres/timer/log)
  alasan                 text   not null check (length(btrim(alasan)) between 5 and 500),
  catatan                text   check (catatan is null or length(catatan) <= 2000),
  progres_saat_ditandai  numeric(5,1),                 -- persen gabungan saat ditandai (informasi, bukan sumber)
  jejak_saat_ditandai    jsonb  not null default '{}'::jsonb, -- bukti yang dilihat RPC (checklist, timer, log)
  timer_dihentikan       bigint[] not null default '{}', -- id fcs_timer_kerja yang ditutup RPC saat menandai
  oleh                   text   not null check (btrim(oleh) <> ''),
  oleh_username          text,
  waktu                  timestamptz not null default now(),
  dibatalkan_oleh        text,
  dibatalkan_username    text,
  dibatalkan_waktu       timestamptz,
  alasan_batal           text,
  constraint panel_komponen_status_batal_lengkap check (
    (dibatalkan_waktu is null and dibatalkan_oleh is null and alasan_batal is null)
    or (dibatalkan_waktu is not null and btrim(coalesce(dibatalkan_oleh, '')) <> '' and length(btrim(coalesce(alasan_batal, ''))) between 5 and 500)
  )
);
-- Unik hanya baris AKTIF; baris yang sudah dibatalkan tetap tersimpan sebagai riwayat.
create unique index panel_komponen_status_aktif_unik
  on public.panel_komponen_status (panel_id, kode_komponen, proses) where dibatalkan_waktu is null;
create index panel_komponen_status_panel on public.panel_komponen_status (panel_id);

comment on table public.panel_komponen_status is
  'Komponen yang TIDAK dipakai / TIDAK diperlukan per panel x proses (21 Des 2026). Tanpa baris = dipakai. Hanya
  mengurangi penyebut progres saat dibaca (tahap 2); riwayat progres/timer/jadwal tidak pernah dihapus. Tulis hanya
  lewat RPC tandai_komponen_tidak_diperlukan / batalkan_tanda_komponen / atur_daftar_busbar. Tahap 1: proses BUSBAR.';

-- ── (B) konfirmasi daftar per panel x proses ──────────────────────────────────────────────────────
create table public.panel_daftar_konfirmasi (
  panel_id               bigint not null,              -- TANPA FK (sama alasan dgn tabel A)
  proses                 text   not null check (btrim(proses) <> ''),
  dikonfirmasi_oleh      text   not null check (btrim(dikonfirmasi_oleh) <> ''),
  dikonfirmasi_username  text,
  dikonfirmasi_waktu     timestamptz not null default now(),
  primary key (panel_id, proses)
);
comment on table public.panel_daftar_konfirmasi is
  'Daftar komponen per panel x proses sudah dikonfirmasi admin (21 Des 2026). Tanpa baris = belum dikonfirmasi =
  kompatibel mundur: semua master dianggap dipakai. Riwayat konfirmasi ada di activity_log (KONFIRMASI DAFTAR BUSBAR).
  Tulis hanya lewat RPC konfirmasi_daftar_busbar.';

-- ── RLS & hak akses ────────────────────────────────────────────────────────────────────────────────
-- Lebih ketat dari component_process_progress (policy anon_all FOR ALL): di sini anon/authenticated HANYA
-- boleh SELECT. Tidak ada policy INSERT/UPDATE/DELETE, dan hak tabelnya dicabut juga (lapis kedua).
alter table public.panel_komponen_status   enable row level security;
alter table public.panel_daftar_konfirmasi enable row level security;
create policy panel_komponen_status_baca   on public.panel_komponen_status   for select to anon, authenticated using (true);
create policy panel_daftar_konfirmasi_baca on public.panel_daftar_konfirmasi for select to anon, authenticated using (true);
-- (hak tabel dicabut penuh lalu SELECT saja diberikan - lihat setelah view di bawah)

-- ── Baca untuk tahap 2 ─────────────────────────────────────────────────────────────────────────────
-- View: tanda AKTIF saja. security_invoker -> RLS tabel dasar berlaku untuk pemanggil (bukan hak pemilik view).
-- Klien memakai .range() seperti tabel lain (batas 1000 baris PostgREST).
create view public.v_komponen_dikecualikan_aktif with (security_invoker = true) as
  select s.panel_id, s.kode_komponen, s.proses, s.status, s.alasan, s.catatan, s.oleh, s.waktu, s.id as status_id
  from public.panel_komponen_status s
  where s.dibatalkan_waktu is null;
-- Hak bawaan Supabase memberi ALL ke anon/authenticated: cabut semua (termasuk REFERENCES/TRIGGER/MAINTAIN dan INSERT
-- lewat view yang auto-updatable), lalu beri SELECT saja.
-- Kolom *_username TIDAK dibuka ke anon/authenticated (peninjau keamanan T2): SELECT diberikan per kolom. Klien wajib
-- menyebut kolom / memakai view (select('*') ke tabel akan ditolak). Nama tampilan (oleh/dibatalkan_oleh) tetap terbaca.
revoke all on public.panel_komponen_status, public.panel_daftar_konfirmasi, public.v_komponen_dikecualikan_aktif from anon, authenticated;
grant select (id, panel_id, kode_komponen, proses, status, alasan, catatan, progres_saat_ditandai, jejak_saat_ditandai, timer_dihentikan,
              oleh, waktu, dibatalkan_oleh, dibatalkan_waktu, alasan_batal) on public.panel_komponen_status to anon, authenticated;
grant select (panel_id, proses, dikonfirmasi_oleh, dikonfirmasi_waktu) on public.panel_daftar_konfirmasi to anon, authenticated;
grant select on public.v_komponen_dikecualikan_aktif to anon, authenticated;

-- Fungsi: tanda AKTIF untuk sekumpulan panel (mis. panel yang sedang tampil). Maks 1000 panel per panggilan;
-- hasil bisa > 1000 baris -> klien WAJIB .order('panel_id').range() seperti setof lain.
create or replace function public.komponen_dikecualikan_aktif(p_panel_ids bigint[], p_proses text default null)
returns table (panel_id bigint, kode_komponen text, proses text, status text, alasan text, oleh text, waktu timestamptz)
language plpgsql stable security invoker set search_path = pg_catalog, public as $$
begin
  if p_panel_ids is null or cardinality(p_panel_ids) = 0 then return; end if;
  if cardinality(p_panel_ids) > 1000 then raise exception 'Maksimal 1000 panel per panggilan.' using errcode = '22023'; end if;
  return query
    select s.panel_id, s.kode_komponen, s.proses, s.status, s.alasan, s.oleh, s.waktu
    from public.panel_komponen_status s
    where s.dibatalkan_waktu is null and s.panel_id = any(p_panel_ids) and (p_proses is null or s.proses = p_proses)
    order by s.panel_id, s.proses, s.kode_komponen;
end $$;
revoke all on function public.komponen_dikecualikan_aktif(bigint[], text) from public;
grant execute on function public.komponen_dikecualikan_aktif(bigint[], text) to anon, authenticated;

commit;
