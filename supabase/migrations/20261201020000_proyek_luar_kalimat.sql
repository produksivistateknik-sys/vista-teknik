-- ============================================================================================
-- PROYEK LUAR - KALIMAT BERFOTO, TAHAP 1 (SQL) v3 (1 Des 2026, sesudah tinjauan data-migrasi-reviewer + security-reviewer).
-- Dijalankan USER di Supabase SQL Editor, di luar jam kerja.
-- Keputusan user (Tahap 0): kalimat = baris data sendiri; foto tetap di jsonb entri + kunci kalimat_id / oleh / keluar_word;
-- data lama TIDAK dikaitkan otomatis (semua foto lama = "Foto lainnya"); hapus kalimat berfoto bawaan "pindahkan"; lencana
-- per admin (pembaruan oleh orang lain); proyek yang belum pernah dilihat admin hanya menghitung pembaruan sesudah rilis ini;
-- sesudah HP baru rilis, simpan catatan dari aplikasi lama ditolak ("Muat ulang aplikasi") - lewat saklar, BELUM aktif di sini.
--
-- YANG DITAMBAHKAN
--   A. proyek_luar_pengaturan (kunci/nilai): lencana_mulai = waktu Run ini (ISO UTC); tolak_catatan_lama = '0'.
--   B. proyek_luar_kalimat (id, entri_id, urutan, teks <= 5000, dibuat/diubah/dihapus oleh+pada, legacy, kunci_klien).
--      Baca: semua; tulis: hanya lewat RPC. Ikut publikasi realtime.
--   C. proyek_luar_catatan_log.kalimat_id.
--   D. ISI AWAL: tiap baris catatan entri (urut persis baris aslinya, baris kosong dilewati, teks hanya dipangkas di ujung)
--      = satu kalimat legacy. Kolom catatan & foto entri TIDAK diubah (dicek md5).
--   E. CERMIN dua arah tanpa putaran (penanda sesi vista.pl_dari_kalimat):
--      - RPC kalimat -> catatan entri disusun ulang (aplikasi lama, Word & admin lama tetap membaca catatan);
--      - catatan entri diubah jalur lama -> kalimat disinkron: baris yang TEKSNYA SAMA dipakai ulang dulu (foto tetap di
--        kalimatnya walau baris disisipkan/dihapus di tengah), sisanya dicocokkan per posisi, baris baru ditambah, kelebihan
--        dihapus lunak (foto terkait tampil di "Foto lainnya", tidak hilang).
--   F. RPC baru (aturan akses SAMA dgn RPC entri: operator = penulis entri & proyek Berlangsung; admin semua):
--      tambah_kalimat_proyek_luar, ubah_kalimat_proyek_luar (bentrok PT409), hapus_kalimat_proyek_luar ('pindahkan' |
--      'hapus_semua'), pindahkan_foto_proyek_luar (banyak foto), atur_foto_word_proyek_luar (admin; keluar_word tersimpan),
--      ringkasan_pembaruan_proyek_luar(p_admin) (lencana, satu agregat).
--   G. ubah_catatan_entri_proyek_luar & ubah_catatan_proyek_luar (jalur 24 Okt): isi SAMA + saklar tolak operator aplikasi
--      lama (errcode PT426 -> HTTP 426). Log 15 menit tidak lagi menimpa baris log kalimat.
-- FOTO: tambah_foto_dokumentasi TIDAK diubah - aplikasi baru mengirim kalimat_id & oleh DI DALAM objek foto. Foto antrean offline
--   dari aplikasi lama (tanpa kalimat_id) tetap terkirim -> "Foto lainnya". kalimat_id yang menunjuk kalimat terhapus / entri
--   lain = "Foto lainnya" di tampilan.
-- KEAMANAN: fungsi pembantu internal dicabut dari public, anon, authenticated (default privileges Supabase memberi EXECUTE ke
--   anon); tabel baru: revoke all + grant select saja.
--
-- SYARAT JALAN: setelah 23.30 atau sebelum 06.00 WIB; Run SEKALI seluruh file. Satu transaksi: cek apa pun gagal -> raise ->
--   tidak ada yang berubah (kirim pesan error ke Claude). Uji RPC di dalam sub-transaksi yang dibatalkan.
-- BILA ERROR "could not obtain lock ... nowait": ada simpan catatan yang sedang berjalan - tunggu beberapa detik, Run ulang.
-- HASIL YANG DIHARAPKAN: query terakhir 1 baris - kalimat_aktif = 365 (angka 1 Des; boleh lebih bila ada catatan baru sebelum
--   Run - yang wajib adalah sama dgn hitungan baris catatan, dicek otomatis), tolak_catatan_lama = '0'.
-- ROLLBACK: di bagian bawah (dikomentari), lengkap dgn definisi asli kedua fungsi catatan.
-- ============================================================================================
begin;
set local lock_timeout = '5s';

do $$ begin
  if to_regclass('public.proyek_luar_kalimat') is not null then raise exception 'proyek_luar_kalimat sudah ada (sudah pernah dijalankan?) - batal'; end if;
end $$;

-- kunci dulu: entri (EXCLUSIVE: SELECT biasa tetap jalan, tulis/FOR UPDATE baru tertahan; menunggu RPC yang sedang jalan selesai),
-- lalu log NOWAIT -> migrasi tidak pernah menunggu sambil memegang kunci, jadi tidak bisa ikut siklus deadlock dgn RPC catatan
-- (entri->log) maupun jalur 24 Okt (proyek->log->entri). Gagal NOWAIT = batal utuh; Run ulang beberapa detik kemudian.
lock table public.proyek_luar_entri in exclusive mode;
lock table public.proyek_luar_catatan_log in access exclusive mode nowait;
alter table public.proyek_luar_catatan_log add column kalimat_id bigint;

create temp table _pl_sebelum on commit drop as
select md5(coalesce(string_agg(id || ':' || foto::text, '|' order by id), '')) as md5_foto,
       md5(coalesce(string_agg(id || ':' || coalesce(catatan, '<null>'), '|' order by id), '')) as md5_catatan
from public.proyek_luar_entri;

-- ── A. pengaturan ──
create table public.proyek_luar_pengaturan (
  kunci text primary key,
  nilai text not null,
  diubah_pada timestamptz not null default now()
);
alter table public.proyek_luar_pengaturan enable row level security;
create policy baca_proyek_luar_pengaturan on public.proyek_luar_pengaturan for select to anon, authenticated using (true);
revoke all on public.proyek_luar_pengaturan from anon, authenticated;
grant select on public.proyek_luar_pengaturan to anon, authenticated;
insert into public.proyek_luar_pengaturan (kunci, nilai)
values ('lencana_mulai', to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')), ('tolak_catatan_lama', '0');

-- ── B. kalimat ──
create table public.proyek_luar_kalimat (
  id           bigint generated always as identity primary key,
  entri_id     bigint not null references public.proyek_luar_entri(id) on delete cascade,
  urutan       integer not null,
  teks         text not null check (length(teks) >= 1),   -- batas 2000 dijaga RPC baru; jalur lama tidak boleh gagal krn CHECK
  dibuat_oleh  text not null,
  dibuat_pada  timestamptz not null default now(),
  diubah_oleh  text,
  diubah_pada  timestamptz,
  dihapus_oleh text,
  dihapus_pada timestamptz,
  legacy       boolean not null default false,
  kunci_klien  text
);
create index proyek_luar_kalimat_entri on public.proyek_luar_kalimat (entri_id, urutan) where dihapus_pada is null;
create index proyek_luar_kalimat_klien on public.proyek_luar_kalimat (entri_id, kunci_klien) where kunci_klien is not null;
alter table public.proyek_luar_kalimat enable row level security;
create policy baca_proyek_luar_kalimat on public.proyek_luar_kalimat for select to anon, authenticated using (true);
revoke all on public.proyek_luar_kalimat from anon, authenticated;
grant select on public.proyek_luar_kalimat to anon, authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'proyek_luar_kalimat') then
    alter publication supabase_realtime add table public.proyek_luar_kalimat;
  end if;
end $$;

-- ── pembantu (internal) ──
-- Pecah catatan jadi baris (urut asli). Pangkas spasi/tab/NBSP/BOM/ZWSP di ujung. Nomor yang diketik operator ("1. ") TIDAK
-- dibuang di data (dibuang saat tampil). Aplikasi (Tahap 2/3) WAJIB memecah dgn aturan yang sama.
create function public.pl_pecah_catatan(p text) returns table(urutan int, teks text)
language sql immutable set search_path = pg_catalog, public as $$
  select (row_number() over (order by o))::int, t
  from (select o, regexp_replace(l, '^[\s ﻿​]+|[\s ﻿​]+$', '', 'g') as t
        from regexp_split_to_table(coalesce(p, ''), E'\r?\n') with ordinality x(l, o)) s
  where t <> ''
$$;
create function public.pl_ts(t text) returns timestamptz language plpgsql stable set search_path = pg_catalog, public as $$
begin return t::timestamptz; exception when others then return null; end $$;

-- ── D. isi awal (SEBELUM trigger sinkron dibuat) ──
insert into public.proyek_luar_kalimat (entri_id, urutan, teks, dibuat_oleh, dibuat_pada, legacy)
select e.id, b.urutan, b.teks, coalesce(nullif(btrim(e.operator_nama), ''), 'operator'), e.created_at, true
from public.proyek_luar_entri e cross join lateral public.pl_pecah_catatan(e.catatan) b;

-- ── E. cermin ──
create function public.pl_cermin_catatan(p_entri bigint, p_oleh text) returns void language plpgsql security definer set search_path = public as $$
declare v text;
begin
  select string_agg(teks, E'\n' order by urutan, id) into v from public.proyek_luar_kalimat where entri_id = p_entri and dihapus_pada is null;
  perform set_config('vista.pl_dari_kalimat', '1', true);
  update public.proyek_luar_entri set catatan = nullif(v, ''), catatan_diubah_oleh = btrim(p_oleh), catatan_diubah_pada = now()
   where id = p_entri and catatan is distinct from nullif(v, '');
  perform set_config('vista.pl_dari_kalimat', '', true);
end $$;

create function public.pl_sinkron_kalimat_dari_catatan() returns trigger language plpgsql security definer set search_path = public as $$
declare v_oleh text; v_id bigint[]; v_tk text[]; v_pakai boolean[]; v_baris text[]; v_peta bigint[]; n int; m int; i int; j int; p int := 1;
begin
  if current_setting('vista.pl_dari_kalimat', true) = '1' then return new; end if;
  if tg_op = 'UPDATE' and new.catatan is not distinct from old.catatan then return new; end if;
  v_oleh := coalesce(nullif(btrim(new.catatan_diubah_oleh), ''), new.operator_nama, 'operator');
  select coalesce(array_agg(id order by urutan, id), '{}'), coalesce(array_agg(teks order by urutan, id), '{}')
    into v_id, v_tk from public.proyek_luar_kalimat where entri_id = new.id and dihapus_pada is null;
  select coalesce(array_agg(teks order by urutan), '{}') into v_baris from public.pl_pecah_catatan(new.catatan);
  n := coalesce(array_length(v_id, 1), 0); m := coalesce(array_length(v_baris, 1), 0);
  v_pakai := array_fill(false, array[greatest(n, 1)]); v_peta := array_fill(null::bigint, array[greatest(m, 1)]);
  -- 1) teks sama -> kalimat yang sama (urut, satu kali pakai)
  for i in 1..m loop
    for j in 1..n loop
      if not v_pakai[j] and v_tk[j] = v_baris[i] then v_pakai[j] := true; v_peta[i] := v_id[j]; exit; end if;
    end loop;
  end loop;
  -- 2) sisanya per posisi: baris yang belum punya kalimat <- kalimat sisa berikutnya (teks diganti)
  for i in 1..m loop
    if v_peta[i] is null then
      while p <= n and v_pakai[p] loop p := p + 1; end loop;
      if p <= n then
        v_pakai[p] := true; v_peta[i] := v_id[p];
        update public.proyek_luar_kalimat set teks = v_baris[i], diubah_oleh = v_oleh, diubah_pada = now() where id = v_id[p];
      end if;
    end if;
  end loop;
  -- 3) urutan mengikuti baris; baris tanpa kalimat -> kalimat baru
  for i in 1..m loop
    if v_peta[i] is null then
      insert into public.proyek_luar_kalimat (entri_id, urutan, teks, dibuat_oleh) values (new.id, i, v_baris[i], v_oleh);
    else
      update public.proyek_luar_kalimat set urutan = i where id = v_peta[i] and urutan <> i;
    end if;
  end loop;
  -- 4) kalimat lama yang tidak terpakai -> hapus lunak (fotonya tampil di "Foto lainnya")
  for j in 1..n loop
    if not v_pakai[j] then update public.proyek_luar_kalimat set dihapus_oleh = v_oleh, dihapus_pada = now() where id = v_id[j]; end if;
  end loop;
  return new;
end $$;
create trigger proyek_luar_entri_sinkron_kalimat after insert or update of catatan on public.proyek_luar_entri
  for each row execute function public.pl_sinkron_kalimat_dari_catatan();

-- ── F. RPC ──
create function public.pl_akses_entri(p_entri_id bigint, p_pekerja_id bigint, p_admin boolean, p_aksi text) returns public.proyek_luar_entri
language plpgsql security definer set search_path = public as $$
declare e public.proyek_luar_entri; p public.proyek_luar;
begin
  select * into e from public.proyek_luar_entri where id = p_entri_id for update;
  if e.id is null then raise exception 'Entri Proyek Luar % tidak ada', p_entri_id using errcode = 'P0002'; end if;
  if e.dihapus_pada is not null then raise exception 'Entri ini sudah dihapus' using errcode = '42501'; end if;
  select * into p from public.proyek_luar where id = e.proyek_id;
  if not coalesce(p_admin, false) then
    if p_pekerja_id is null or e.pekerja_id is distinct from p_pekerja_id then
      raise exception 'Hanya penulis entri ini yang boleh %', p_aksi using errcode = '42501'; end if;
    if p.status <> 'berlangsung' or p.dihapus_pada is not null then
      raise exception 'Proyek sudah Selesai - tidak bisa % dari aplikasi operator', p_aksi using errcode = '42501'; end if;
  end if;
  return e;
end $$;

-- nama pelaku: wajib, maksimal 100 huruf
create function public.pl_cek_oleh(p_oleh text) returns void language plpgsql stable set search_path = pg_catalog, public as $$
begin
  if coalesce(btrim(p_oleh), '') = '' then raise exception 'Nama pengubah wajib diisi' using errcode = '22023'; end if;
  if length(btrim(p_oleh)) > 100 then raise exception 'Nama pengubah terlalu panjang' using errcode = '22023'; end if;
end $$;

revoke all on function public.pl_pecah_catatan(text), public.pl_ts(text), public.pl_cermin_catatan(bigint, text),
  public.pl_sinkron_kalimat_dari_catatan(), public.pl_akses_entri(bigint, bigint, boolean, text), public.pl_cek_oleh(text)
  from public, anon, authenticated;

create function public.tambah_kalimat_proyek_luar(p_entri_id bigint, p_teks text, p_oleh text, p_pekerja_id bigint default null,
  p_admin boolean default false, p_kunci_klien text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.proyek_luar_entri; v_max int; v_n int; v_aktif int; v_peran text := case when coalesce(p_admin, false) then 'admin' else 'operator' end;
        v_kunci text := nullif(btrim(coalesce(p_kunci_klien, '')), '');
begin
  perform public.pl_cek_oleh(p_oleh);
  if length(coalesce(p_teks, '')) > 400000 then raise exception 'Teks terlalu panjang' using errcode = '22023'; end if;
  if length(coalesce(v_kunci, '')) > 100 then raise exception 'Kunci kirim terlalu panjang' using errcode = '22023'; end if;
  select count(*) into v_n from public.pl_pecah_catatan(p_teks);
  if v_n = 0 then raise exception 'Kalimat kosong' using errcode = '22023'; end if;
  if v_n > 200 then raise exception 'Terlalu banyak baris sekali tambah (% baris, maksimal 200)', v_n using errcode = '22023'; end if;
  if exists (select 1 from public.pl_pecah_catatan(p_teks) b where length(b.teks) > 2000) then
    raise exception 'Satu kalimat terlalu panjang (maksimal 2000 huruf)' using errcode = '22023'; end if;
  e := public.pl_akses_entri(p_entri_id, p_pekerja_id, p_admin, 'menambah kalimat');
  -- kirim ulang (sinyal putus sesudah server menyimpan) -> kalimat yang sama, tidak dobel
  if v_kunci is not null and exists (select 1 from public.proyek_luar_kalimat where entri_id = e.id and kunci_klien = v_kunci) then
    return jsonb_build_object('entri', to_jsonb(e), 'ulang', true, 'kalimat',
      (select jsonb_agg(to_jsonb(k) order by k.urutan) from public.proyek_luar_kalimat k where k.entri_id = e.id and k.kunci_klien = v_kunci));
  end if;
  select count(*) into v_aktif from public.proyek_luar_kalimat where entri_id = e.id and dihapus_pada is null;
  if v_aktif + v_n > 1000 then raise exception 'Laporan ini sudah % kalimat (maksimal 1000 per hari)', v_aktif using errcode = '22023'; end if;
  select coalesce(max(urutan), 0) into v_max from public.proyek_luar_kalimat where entri_id = e.id;
  insert into public.proyek_luar_kalimat (entri_id, urutan, teks, dibuat_oleh, kunci_klien)
  select e.id, v_max + b.urutan, b.teks, btrim(p_oleh), v_kunci from public.pl_pecah_catatan(p_teks) b;
  insert into public.proyek_luar_catatan_log (proyek_luar_id, entri_id, kalimat_id, catatan_lama, catatan_baru, oleh, peran)
  select e.proyek_id, e.id, k.id, null, k.teks, btrim(p_oleh), v_peran from public.proyek_luar_kalimat k where k.entri_id = e.id and k.urutan > v_max and k.dihapus_pada is null;
  perform public.pl_cermin_catatan(e.id, p_oleh);
  select * into e from public.proyek_luar_entri where id = e.id;
  return jsonb_build_object('entri', to_jsonb(e), 'ulang', false, 'kalimat',
    (select jsonb_agg(to_jsonb(k) order by k.urutan) from public.proyek_luar_kalimat k where k.entri_id = e.id and k.urutan > v_max and k.dihapus_pada is null));
end $$;

create function public.ubah_kalimat_proyek_luar(p_kalimat_id bigint, p_teks text, p_oleh text, p_pekerja_id bigint default null,
  p_admin boolean default false, p_dasar text default null, p_cek_dasar boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.proyek_luar_kalimat; e public.proyek_luar_entri; v_teks text;
begin
  perform public.pl_cek_oleh(p_oleh);
  if length(coalesce(p_teks, '')) > 10000 then raise exception 'Kalimat terlalu panjang (maksimal 2000 huruf)' using errcode = '22023'; end if;
  v_teks := regexp_replace(regexp_replace(coalesce(p_teks, ''), '[\r\n]+', ' ', 'g'), '^[\s ﻿​]+|[\s ﻿​]+$', '', 'g');
  if v_teks = '' then raise exception 'Kalimat kosong - pakai Hapus untuk menghapus kalimat' using errcode = '22023'; end if;
  if length(v_teks) > 2000 then raise exception 'Kalimat terlalu panjang (maksimal 2000 huruf)' using errcode = '22023'; end if;
  select * into k from public.proyek_luar_kalimat where id = p_kalimat_id;
  if k.id is null then raise exception 'Kalimat % tidak ada', p_kalimat_id using errcode = 'P0002'; end if;
  e := public.pl_akses_entri(k.entri_id, p_pekerja_id, p_admin, 'mengubah kalimat');
  select * into k from public.proyek_luar_kalimat where id = p_kalimat_id for update;
  if k.dihapus_pada is not null then raise exception 'Kalimat ini sudah dihapus %', coalesce(k.dihapus_oleh, '') using errcode = 'PT409'; end if;
  if k.teks = v_teks then return to_jsonb(k); end if;
  if coalesce(p_cek_dasar, false) and k.teks is distinct from p_dasar then
    raise exception 'BENTROK: kalimat sudah diubah % - muat versi terbaru dulu', coalesce(k.diubah_oleh, 'orang lain') using errcode = 'PT409'; end if;
  insert into public.proyek_luar_catatan_log (proyek_luar_id, entri_id, kalimat_id, catatan_lama, catatan_baru, oleh, peran)
  values (e.proyek_id, e.id, k.id, k.teks, v_teks, btrim(p_oleh), case when coalesce(p_admin, false) then 'admin' else 'operator' end);
  update public.proyek_luar_kalimat set teks = v_teks, diubah_oleh = btrim(p_oleh), diubah_pada = now() where id = k.id returning * into k;
  perform public.pl_cermin_catatan(e.id, p_oleh);
  return to_jsonb(k);
end $$;

create function public.hapus_kalimat_proyek_luar(p_kalimat_id bigint, p_mode text, p_oleh text, p_pekerja_id bigint default null, p_admin boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.proyek_luar_kalimat; e public.proyek_luar_entri; v_peran text := case when coalesce(p_admin, false) then 'admin' else 'operator' end;
        v_n int := 0;
begin
  perform public.pl_cek_oleh(p_oleh);
  if coalesce(p_mode, '') not in ('pindahkan', 'hapus_semua') then raise exception 'Mode hapus tidak dikenal (pindahkan / hapus_semua)' using errcode = '22023'; end if;
  select * into k from public.proyek_luar_kalimat where id = p_kalimat_id;
  if k.id is null then raise exception 'Kalimat % tidak ada', p_kalimat_id using errcode = 'P0002'; end if;
  e := public.pl_akses_entri(k.entri_id, p_pekerja_id, p_admin, 'menghapus kalimat');
  select * into k from public.proyek_luar_kalimat where id = p_kalimat_id for update;
  if k.dihapus_pada is not null then return jsonb_build_object('kalimat', to_jsonb(k), 'entri', to_jsonb(e), 'foto', 0); end if;
  select count(*) into v_n from jsonb_array_elements(e.foto) f where f->>'kalimat_id' = k.id::text;
  if p_mode = 'hapus_semua' then
    insert into public.proyek_luar_foto_log (proyek_luar_id, entri_id, aksi, foto, oleh, peran)
    select e.proyek_id, e.id, 'hapus', f, btrim(p_oleh), v_peran from jsonb_array_elements(e.foto) f where f->>'kalimat_id' = k.id::text;
    update public.proyek_luar_entri set foto = coalesce((select jsonb_agg(f order by o) from jsonb_array_elements(e.foto) with ordinality x(f, o)
                                                         where f->>'kalimat_id' is distinct from k.id::text), '[]'::jsonb) where id = e.id;
  elsif v_n > 0 then
    update public.proyek_luar_entri set foto = (select jsonb_agg(case when f->>'kalimat_id' = k.id::text then f - 'kalimat_id' else f end order by o)
                                                 from jsonb_array_elements(e.foto) with ordinality x(f, o)) where id = e.id;
  end if;
  insert into public.proyek_luar_catatan_log (proyek_luar_id, entri_id, kalimat_id, catatan_lama, catatan_baru, oleh, peran)
  values (e.proyek_id, e.id, k.id, k.teks, null, btrim(p_oleh), v_peran);
  update public.proyek_luar_kalimat set dihapus_oleh = btrim(p_oleh), dihapus_pada = now() where id = k.id returning * into k;
  perform public.pl_cermin_catatan(e.id, p_oleh);
  select * into e from public.proyek_luar_entri where id = e.id;
  return jsonb_build_object('kalimat', to_jsonb(k), 'entri', to_jsonb(e), 'foto', v_n, 'mode', p_mode);
end $$;

-- banyak foto sekaligus -> kalimat (p_kalimat_id) atau "Foto lainnya" (p_kalimat_id null). Hanya foto entri itu sendiri.
create function public.pindahkan_foto_proyek_luar(p_entri_id bigint, p_urls text[], p_kalimat_id bigint, p_oleh text,
  p_pekerja_id bigint default null, p_admin boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.proyek_luar_entri; v_cocok text[];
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
  update public.proyek_luar_entri set foto = (select jsonb_agg(case when f->>'url' = any(v_cocok)
             then (case when p_kalimat_id is null then f - 'kalimat_id' else f || jsonb_build_object('kalimat_id', p_kalimat_id) end) else f end order by o)
           from jsonb_array_elements(e.foto) with ordinality x(f, o)) where id = e.id returning * into e;
  insert into public.proyek_luar_aksi_log (proyek_id, entri_id, aksi, oleh, peran, data)
  values (e.proyek_id, e.id, 'pindah_foto', btrim(p_oleh), case when coalesce(p_admin, false) then 'admin' else 'operator' end,
          jsonb_build_object('kalimat_id', p_kalimat_id, 'jumlah', array_length(v_cocok, 1), 'url', to_jsonb(v_cocok)));
  return jsonb_build_object('entri', to_jsonb(e), 'dipindah', array_length(v_cocok, 1));
end $$;

-- admin: foto keluar / masuk Word (tersimpan, keputusan user 4). Konvensi admin sama dgn ubah_info_proyek_luar.
create function public.atur_foto_word_proyek_luar(p_entri_id bigint, p_urls text[], p_keluar boolean, p_oleh text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.proyek_luar_entri; v_cocok text[];
begin
  perform public.pl_cek_oleh(p_oleh);
  if coalesce(array_length(p_urls, 1), 0) = 0 then return jsonb_build_object('diubah', 0); end if;
  if array_length(p_urls, 1) > 500 then raise exception 'Terlalu banyak foto sekali atur (maksimal 500)' using errcode = '22023'; end if;
  select * into e from public.proyek_luar_entri where id = p_entri_id for update;
  if e.id is null then raise exception 'Entri Proyek Luar % tidak ada', p_entri_id using errcode = 'P0002'; end if;
  if e.dihapus_pada is not null then raise exception 'Entri ini sudah dihapus' using errcode = '42501'; end if;
  select coalesce(array_agg(f->>'url'), '{}') into v_cocok from jsonb_array_elements(e.foto) f
   where f->>'url' = any(p_urls) and (coalesce(f->>'keluar_word', 'false') = 'true') <> coalesce(p_keluar, false);
  if coalesce(array_length(v_cocok, 1), 0) = 0 then return jsonb_build_object('entri', to_jsonb(e), 'diubah', 0); end if;
  update public.proyek_luar_entri set foto = (select jsonb_agg(case when f->>'url' = any(v_cocok)
             then (case when coalesce(p_keluar, false) then f || '{"keluar_word": true}'::jsonb else f - 'keluar_word' end) else f end order by o)
           from jsonb_array_elements(e.foto) with ordinality x(f, o)) where id = e.id returning * into e;
  insert into public.proyek_luar_aksi_log (proyek_id, entri_id, aksi, oleh, peran, data)
  values (e.proyek_id, e.id, case when coalesce(p_keluar, false) then 'foto_keluar_word' else 'foto_masuk_word' end, btrim(p_oleh), 'admin',
          jsonb_build_object('jumlah', array_length(v_cocok, 1), 'url', to_jsonb(v_cocok)));
  return jsonb_build_object('entri', to_jsonb(e), 'diubah', array_length(v_cocok, 1));
end $$;

-- lencana per admin: SATU agregat utk semua proyek aktif (tidak diarsip/dihapus). Yang dihitung: kalimat dibuat, foto
-- diunggah (jam uploaded_at), hari baru, perubahan status (maks 1) oleh ORANG LAIN sesudah batas; batas = terakhir admin ini
-- melihat proyek itu, atau lencana_mulai bila belum pernah. Nama dibandingkan tanpa beda huruf besar/kecil.
create function public.ringkasan_pembaruan_proyek_luar(p_admin text)
returns table(proyek_id bigint, jumlah int, kalimat int, foto int, hari int, status int)
language sql stable security definer set search_path = public as $$
  with a as (select lower(btrim(coalesce(p_admin, ''))) as nm,
                    coalesce(public.pl_ts((select nilai from public.proyek_luar_pengaturan where kunci = 'lencana_mulai')), now()) as mulai),
  pr as (select p.id, coalesce((select max(d.dilihat_pada) from public.proyek_luar_dilihat_admin d
                                where d.proyek_luar_id = p.id and lower(btrim(d.admin_nama)) = a.nm), a.mulai) as batas, a.nm
         from public.proyek_luar p cross join a
         where not coalesce(p.is_archived, false) and p.dihapus_pada is null),
  h as (select pr.id,
     (select count(*) from public.proyek_luar_kalimat k join public.proyek_luar_entri e on e.id = k.entri_id
       where e.proyek_id = pr.id and e.dihapus_pada is null and k.dihapus_pada is null and k.dibuat_pada > pr.batas
         and lower(btrim(k.dibuat_oleh)) <> pr.nm)::int as kalimat,
     (select count(*) from public.proyek_luar_entri e cross join lateral jsonb_array_elements(e.foto) f
       where e.proyek_id = pr.id and e.dihapus_pada is null and e.aktivitas_pada > pr.batas
         and public.pl_ts(f->>'uploaded_at') > pr.batas
         and lower(btrim(coalesce(f->>'oleh', e.operator_nama, ''))) <> pr.nm)::int as foto,
     (select count(*) from public.proyek_luar_entri e
       where e.proyek_id = pr.id and e.dihapus_pada is null and e.created_at > pr.batas and lower(btrim(e.operator_nama)) <> pr.nm)::int as hari,
     (select least(count(*), 1) from public.proyek_luar_aksi_log l
       where l.proyek_id = pr.id and l.aksi in ('selesai', 'buka_kembali') and l.waktu > pr.batas and lower(btrim(l.oleh)) <> pr.nm)::int as status
   from pr)
  select h.id, h.kalimat + h.foto + h.hari + h.status, h.kalimat, h.foto, h.hari, h.status from h
  where h.kalimat + h.foto + h.hari + h.status > 0
$$;

-- ── G. jalur catatan lama: isi SAMA + saklar aplikasi lama + log 15 menit tidak menimpa log kalimat ──
create or replace function public.ubah_catatan_entri_proyek_luar(p_entri_id bigint, p_catatan text, p_oleh text, p_pekerja_id bigint default null,
  p_admin boolean default false, p_dasar text default null, p_cek_dasar boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.proyek_luar_entri; p public.proyek_luar; v_baru text := nullif(btrim(coalesce(p_catatan, '')), '');
        v_peran text := case when coalesce(p_admin, false) then 'admin' else 'operator' end; v_log bigint;
begin
  if coalesce(btrim(p_oleh), '') = '' then raise exception 'Nama pengubah wajib diisi' using errcode = '22023'; end if;
  if not coalesce(p_admin, false) and coalesce((select nilai from public.proyek_luar_pengaturan where kunci = 'tolak_catatan_lama'), '0') = '1' then
    raise exception 'Aplikasi versi lama: catatan sekarang ditulis per kalimat. Muat ulang aplikasi (tutup lalu buka lagi), lalu tulis ulang catatan Anda.' using errcode = 'PT426';
  end if;
  if length(coalesce(v_baru, '')) > 5000 then raise exception 'Catatan terlalu panjang (maksimal 5000 huruf)' using errcode = '22023'; end if;
  select * into e from public.proyek_luar_entri where id = p_entri_id for update;
  if e.id is null then raise exception 'Entri Proyek Luar % tidak ada', p_entri_id using errcode = 'P0002'; end if;
  if e.dihapus_pada is not null then raise exception 'Entri ini sudah dihapus' using errcode = '42501'; end if;
  select * into p from public.proyek_luar where id = e.proyek_id;
  if not coalesce(p_admin, false) then
    if p_pekerja_id is null or e.pekerja_id is distinct from p_pekerja_id then
      raise exception 'Hanya penulis entri ini yang boleh mengubah catatannya' using errcode = '42501'; end if;
    if p.status <> 'berlangsung' or p.dihapus_pada is not null then
      raise exception 'Proyek sudah Selesai - catatan tidak bisa diubah lagi dari aplikasi operator' using errcode = '42501'; end if;
  end if;
  if e.catatan is not distinct from v_baru then return to_jsonb(e); end if;
  if coalesce(p_cek_dasar, false) and e.catatan is distinct from nullif(btrim(coalesce(p_dasar, '')), '') then
    raise exception 'BENTROK: catatan sudah diubah % - muat versi terbaru dulu', coalesce(e.catatan_diubah_oleh, 'orang lain') using errcode = 'PT409';
  end if;
  select id into v_log from public.proyek_luar_catatan_log
   where entri_id = e.id and kalimat_id is null and oleh = btrim(p_oleh) and peran = v_peran and waktu > now() - interval '15 minutes'
     and id = (select max(id) from public.proyek_luar_catatan_log where entri_id = e.id);
  if v_log is not null then update public.proyek_luar_catatan_log set catatan_baru = v_baru, waktu = now() where id = v_log;
  else insert into public.proyek_luar_catatan_log (proyek_luar_id, entri_id, catatan_lama, catatan_baru, oleh, peran) values (e.proyek_id, e.id, e.catatan, v_baru, btrim(p_oleh), v_peran);
  end if;
  update public.proyek_luar_entri set catatan = v_baru, catatan_diubah_oleh = btrim(p_oleh), catatan_diubah_pada = now() where id = e.id returning * into e;
  return to_jsonb(e);
end $$;

create or replace function public.ubah_catatan_proyek_luar(p_id bigint, p_catatan text, p_oleh text, p_pekerja_id bigint default null, p_admin boolean default false,
  p_dasar text default null, p_cek_dasar boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.proyek_luar; v_baru text := nullif(btrim(coalesce(p_catatan, '')), ''); v_peran text := case when coalesce(p_admin, false) then 'admin' else 'operator' end;
        v_log bigint;
begin
  if coalesce(btrim(p_oleh), '') = '' then raise exception 'Nama pengubah wajib diisi' using errcode = '22023'; end if;
  if not coalesce(p_admin, false) and coalesce((select nilai from public.proyek_luar_pengaturan where kunci = 'tolak_catatan_lama'), '0') = '1' then
    raise exception 'Aplikasi versi lama: catatan sekarang ditulis per kalimat. Muat ulang aplikasi (tutup lalu buka lagi), lalu tulis ulang catatan Anda.' using errcode = 'PT426';
  end if;
  if length(coalesce(v_baru, '')) > 5000 then raise exception 'Catatan terlalu panjang (maksimal 5000 huruf)' using errcode = '22023'; end if;
  select * into r from public.proyek_luar where id = p_id for update;
  if r.id is null then raise exception 'Laporan Proyek Luar % tidak ada', p_id using errcode = 'P0002'; end if;
  if not coalesce(p_admin, false) then
    if p_pekerja_id is null or r.pekerja_id is distinct from p_pekerja_id then
      raise exception 'Hanya pelapor laporan ini yang boleh mengubah catatannya' using errcode = '42501'; end if;
    if r.status <> 'berlangsung' then
      raise exception 'Laporan sudah Selesai - catatan tidak bisa diubah lagi dari aplikasi operator' using errcode = '42501'; end if;
  end if;
  if r.catatan is not distinct from v_baru then return to_jsonb(r); end if;  -- tidak ada perubahan
  if coalesce(p_cek_dasar, false) and r.catatan is distinct from nullif(btrim(coalesce(p_dasar, '')), '') then
    raise exception 'BENTROK: catatan sudah diubah % - muat versi terbaru dulu', coalesce(r.catatan_diubah_oleh, 'orang lain') using errcode = 'PT409';
  end if;
  select id into v_log from public.proyek_luar_catatan_log
   where proyek_luar_id = r.id and kalimat_id is null and oleh = btrim(p_oleh) and peran = v_peran and waktu > now() - interval '15 minutes'
     and id = (select max(id) from public.proyek_luar_catatan_log where proyek_luar_id = r.id);
  if v_log is not null then update public.proyek_luar_catatan_log set catatan_baru = v_baru, waktu = now() where id = v_log;
  else insert into public.proyek_luar_catatan_log (proyek_luar_id, catatan_lama, catatan_baru, oleh, peran) values (r.id, r.catatan, v_baru, btrim(p_oleh), v_peran);
  end if;
  update public.proyek_luar set catatan = v_baru, catatan_diubah_oleh = btrim(p_oleh), catatan_diubah_pada = now(), updated_at = now()
   where id = r.id returning * into r;
  return to_jsonb(r);
end $$;

do $$ declare f text; begin
  foreach f in array array['tambah_kalimat_proyek_luar(bigint, text, text, bigint, boolean, text)',
    'ubah_kalimat_proyek_luar(bigint, text, text, bigint, boolean, text, boolean)',
    'hapus_kalimat_proyek_luar(bigint, text, text, bigint, boolean)',
    'pindahkan_foto_proyek_luar(bigint, text[], bigint, text, bigint, boolean)',
    'atur_foto_word_proyek_luar(bigint, text[], boolean, text)',
    'ringkasan_pembaruan_proyek_luar(text)',
    'ubah_catatan_entri_proyek_luar(bigint, text, text, bigint, boolean, text, boolean)',
    'ubah_catatan_proyek_luar(bigint, text, text, bigint, boolean, text, boolean)'] loop
    execute 'revoke all on function public.' || f || ' from public';
    execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
end $$;

-- ── CEK OTOMATIS + UJI (sub-transaksi dibatalkan) ──
do $$
declare v_harap int; v_n int; s record; v_e bigint; v_p bigint; v_pk bigint; v_k1 bigint; v_k2 bigint; v_j jsonb; v_t text; v_ok boolean;
begin
  -- 1) kalimat = baris catatan (semua entri, termasuk yang dihapus lunak: bisa dipulihkan admin)
  select count(*) into v_harap from public.proyek_luar_entri e cross join lateral public.pl_pecah_catatan(e.catatan) b;
  select count(*) into v_n from public.proyek_luar_kalimat;
  if v_n <> v_harap then raise exception 'Isi awal kalimat % (harap %) - batal', v_n, v_harap; end if;
  -- 2) foto & catatan entri tidak berubah
  select * into s from _pl_sebelum;
  if s.md5_foto <> (select md5(coalesce(string_agg(id || ':' || foto::text, '|' order by id), '')) from public.proyek_luar_entri) then raise exception 'Foto entri berubah - batal'; end if;
  if s.md5_catatan <> (select md5(coalesce(string_agg(id || ':' || coalesce(catatan, '<null>'), '|' order by id), '')) from public.proyek_luar_entri) then raise exception 'Catatan entri berubah - batal'; end if;
  -- 3) susunan kalimat = baris catatan
  select count(*) into v_n from public.proyek_luar_entri e
   where nullif((select string_agg(teks, E'\n' order by urutan) from public.proyek_luar_kalimat k where k.entri_id = e.id), '') is distinct from
         nullif((select string_agg(b.teks, E'\n' order by b.urutan) from public.pl_pecah_catatan(e.catatan) b), '');
  if v_n <> 0 then raise exception '% entri: susunan kalimat beda dgn baris catatan - batal', v_n; end if;
  -- 4) fungsi internal tertutup utk anon / authenticated
  if has_function_privilege('anon', 'public.pl_cermin_catatan(bigint,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.pl_akses_entri(bigint,bigint,boolean,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.pl_cermin_catatan(bigint,text)', 'EXECUTE') then
    raise exception 'Fungsi internal masih bisa dipanggil anon/authenticated - batal'; end if;
  if not has_function_privilege('anon', 'public.tambah_kalimat_proyek_luar(bigint,text,text,bigint,boolean,text)', 'EXECUTE') then
    raise exception 'RPC kalimat tidak bisa dipanggil anon - batal'; end if;

  -- 5) uji RPC (dibatalkan)
  select min(id) into v_pk from public.pekerja;
  begin
    perform set_config('vista.proyek_baru', '1', true);
    insert into public.proyek_luar (nama_lokasi, lokasi, tanggal, status, pekerja_id, operator_nama, divisi, dibuat_pekerja_id, dibuat_oleh)
    values ('UJI KALIMAT', 'UJI', public.pl_hari_kerja(), 'berlangsung', v_pk, 'OPUJI', 'qc', v_pk, 'OPUJI') returning id into v_p;
    perform set_config('vista.proyek_baru', '', true);
    insert into public.proyek_luar_entri (proyek_id, tanggal, pekerja_id, operator_nama, divisi) values (v_p, public.pl_hari_kerja(), v_pk, 'OPUJI', 'qc') returning id into v_e;
    v_j := public.tambah_kalimat_proyek_luar(v_e, E'satu\n\n  dua  ', 'OPUJI', v_pk, false, 'kk1');
    v_j := public.tambah_kalimat_proyek_luar(v_e, E'satu\n\n  dua  ', 'OPUJI', v_pk, false, 'kk1');
    select count(*) into v_n from public.proyek_luar_kalimat where entri_id = v_e and dihapus_pada is null;
    if v_n <> 2 then raise exception 'Uji tambah: % kalimat (harap 2)', v_n; end if;
    if (select catatan from public.proyek_luar_entri where id = v_e) <> E'satu\ndua' then raise exception 'Uji cermin tambah gagal'; end if;
    select id into v_k1 from public.proyek_luar_kalimat where entri_id = v_e and teks = 'satu';
    select id into v_k2 from public.proyek_luar_kalimat where entri_id = v_e and teks = 'dua';
    perform public.tambah_foto_dokumentasi('proyek_luar_entri', v_e, null, jsonb_build_array(
      jsonb_build_object('url', 'https://uji.invalid/a.jpg', 'uploaded_at', now(), 'kalimat_id', v_k1, 'oleh', 'OPUJI'),
      jsonb_build_object('url', 'https://uji.invalid/b.jpg', 'uploaded_at', now())));
    v_ok := false; begin perform public.ubah_kalimat_proyek_luar(v_k2, 'dua X', 'OPUJI', v_pk, false, 'basi', true); exception when sqlstate 'PT409' then v_ok := true; end;
    if not v_ok then raise exception 'Uji bentrok kalimat gagal'; end if;
    perform public.ubah_kalimat_proyek_luar(v_k2, 'dua baru', 'OPUJI', v_pk, false, 'dua', true);
    v_ok := false; begin perform public.ubah_kalimat_proyek_luar(v_k2, 'curang', 'LAIN', v_pk + 999999, false); exception when sqlstate '42501' then v_ok := true; end;
    if not v_ok then raise exception 'Uji akses operator lain gagal'; end if;
    -- jalur lama: sisip baris di tengah -> kalimat bertanda foto tetap kalimat yang sama (cocok teks)
    perform public.ubah_catatan_entri_proyek_luar(v_e, E'satu\nsisipan\ndua baru', 'ADMINUJI', null, true);
    if (select teks from public.proyek_luar_kalimat where id = v_k1) <> 'satu' or (select teks from public.proyek_luar_kalimat where id = v_k2) <> 'dua baru'
       or (select dihapus_pada from public.proyek_luar_kalimat where id = v_k2) is not null then raise exception 'Uji sinkron sisip-tengah: kalimat bergeser'; end if;
    select string_agg(teks, '|' order by urutan) into v_t from public.proyek_luar_kalimat where entri_id = v_e and dihapus_pada is null;
    if v_t <> 'satu|sisipan|dua baru' then raise exception 'Uji sinkron sisip-tengah urutan: %', v_t; end if;
    -- pindah b ke kalimat 2, hapus kalimat 1 (pindahkan) & kalimat 2 (hapus semua)
    v_j := public.pindahkan_foto_proyek_luar(v_e, array['https://uji.invalid/b.jpg', 'https://uji.invalid/tidak-ada.jpg'], v_k2, 'OPUJI', v_pk, false);
    if (v_j->>'dipindah')::int <> 1 then raise exception 'Uji pindah foto gagal'; end if;
    v_j := public.hapus_kalimat_proyek_luar(v_k1, 'pindahkan', 'OPUJI', v_pk, false);
    if exists (select 1 from public.proyek_luar_entri e, jsonb_array_elements(e.foto) f where e.id = v_e and f->>'url' = 'https://uji.invalid/a.jpg' and f ? 'kalimat_id') then
      raise exception 'Uji hapus-pindahkan: foto a masih terikat'; end if;
    v_j := public.hapus_kalimat_proyek_luar(v_k2, 'hapus_semua', 'OPUJI', v_pk, false);
    if (select jsonb_array_length(foto) from public.proyek_luar_entri where id = v_e) <> 1 then raise exception 'Uji hapus-semua: jumlah foto salah'; end if;
    if not exists (select 1 from public.proyek_luar_foto_log where entri_id = v_e and foto->>'url' = 'https://uji.invalid/b.jpg') then raise exception 'Uji hapus-semua: foto_log kosong'; end if;
    if (select catatan from public.proyek_luar_entri where id = v_e) <> 'sisipan' then raise exception 'Uji cermin hapus gagal'; end if;
    -- jalur lama operator: tambah / ubah / kurangi; satu baris panjang 3000 huruf tetap tersimpan
    perform public.ubah_catatan_entri_proyek_luar(v_e, E'lama satu\nlama dua\n' || repeat('x', 3000), 'OPUJI', v_pk, false);
    if (select count(*) from public.proyek_luar_kalimat where entri_id = v_e and dihapus_pada is null) <> 3 then raise exception 'Uji sinkron jalur lama (tambah) gagal'; end if;
    perform public.ubah_catatan_entri_proyek_luar(v_e, E'lama satu\nLAMA DUA', 'OPUJI', v_pk, false);
    select string_agg(teks, '|' order by urutan) into v_t from public.proyek_luar_kalimat where entri_id = v_e and dihapus_pada is null;
    if v_t <> 'lama satu|LAMA DUA' then raise exception 'Uji sinkron jalur lama (ubah/kurangi) gagal: %', v_t; end if;
    v_j := public.atur_foto_word_proyek_luar(v_e, array['https://uji.invalid/a.jpg'], true, 'ADMINUJI');
    if (v_j->>'diubah')::int <> 1 then raise exception 'Uji keluar_word gagal'; end if;
    update public.proyek_luar_pengaturan set nilai = (now() - interval '1 minute')::text where kunci = 'lencana_mulai';
    select coalesce(sum(r.jumlah), 0)::int into v_n from public.ringkasan_pembaruan_proyek_luar('ADMINUJI') r where r.proyek_id = v_p;
    if v_n < 3 then raise exception 'Uji lencana: % (harap >= 3: kalimat+foto+hari)', v_n; end if;
    -- operator sendiri: yang terhitung HANYA buatan orang lain (kalimat sisipan admin di atas), bukan miliknya
    select coalesce(sum(r.jumlah), 0)::int into v_n from public.ringkasan_pembaruan_proyek_luar('opuji') r where r.proyek_id = v_p;
    if v_n <> (select count(*) from public.proyek_luar_kalimat where entri_id = v_e and dihapus_pada is null and lower(dibuat_oleh) <> 'opuji') then
      raise exception 'Uji lencana: pembaruan sendiri ikut terhitung (%)', v_n; end if;
    update public.proyek_luar_pengaturan set nilai = '1' where kunci = 'tolak_catatan_lama';
    v_ok := false; begin perform public.ubah_catatan_entri_proyek_luar(v_e, 'dari HP lama', 'OPUJI', v_pk, false); exception when sqlstate 'PT426' then v_ok := true; end;
    if not v_ok then raise exception 'Uji saklar tolak aplikasi lama gagal'; end if;
    v_ok := false; begin perform public.ubah_catatan_proyek_luar(v_p, 'dari HP lama', 'OPUJI', v_pk, false); exception when sqlstate 'PT426' then v_ok := true; end;
    if not v_ok then raise exception 'Uji saklar jalur 24 Okt gagal'; end if;
    perform public.ubah_catatan_entri_proyek_luar(v_e, 'admin tetap boleh', 'ADMINUJI', null, true);
    raise exception using errcode = 'P0099', message = 'uji selesai';
  exception when sqlstate 'P0099' then null;
  end;
  if exists (select 1 from public.proyek_luar where nama_lokasi = 'UJI KALIMAT') then raise exception 'Data uji tertinggal - batal'; end if;
  if (select nilai from public.proyek_luar_pengaturan where kunci = 'tolak_catatan_lama') <> '0' then raise exception 'Saklar tertinggal - batal'; end if;
end $$;

commit;

notify pgrst, 'reload schema';

-- HASIL (harap 1 baris)
select (select count(*) from public.proyek_luar_kalimat k join public.proyek_luar_entri e on e.id = k.entri_id where e.dihapus_pada is null and k.dihapus_pada is null) as kalimat_aktif,
       (select count(*) from public.proyek_luar_kalimat) as kalimat_semua,
       (select nilai from public.proyek_luar_pengaturan where kunci = 'lencana_mulai') as lencana_mulai,
       (select nilai from public.proyek_luar_pengaturan where kunci = 'tolak_catatan_lama') as tolak_catatan_lama;

-- SAKLAR SAAT RILIS HP BARU (Tahap 3, jalankan terpisah SESUDAH HP baru live):
-- update public.proyek_luar_pengaturan set nilai = '1', diubah_pada = now() where kunci = 'tolak_catatan_lama';

-- ROLLBACK (jalankan terpisah bila perlu, SEBELUM aplikasi Tahap 2/3 memakai kalimat). Foto & catatan entri tidak disentuh;
-- kunci kalimat_id/oleh/keluar_word yang sudah ada di foto dibiarkan (diabaikan aplikasi lama).
-- begin;
--   set local lock_timeout = '5s';
--   lock table public.proyek_luar_entri in exclusive mode;
--   lock table public.proyek_luar_catatan_log in access exclusive mode nowait;
--   drop trigger if exists proyek_luar_entri_sinkron_kalimat on public.proyek_luar_entri;
--   drop function if exists public.ringkasan_pembaruan_proyek_luar(text);
--   drop function if exists public.atur_foto_word_proyek_luar(bigint, text[], boolean, text);
--   drop function if exists public.pindahkan_foto_proyek_luar(bigint, text[], bigint, text, bigint, boolean);
--   drop function if exists public.hapus_kalimat_proyek_luar(bigint, text, text, bigint, boolean);
--   drop function if exists public.ubah_kalimat_proyek_luar(bigint, text, text, bigint, boolean, text, boolean);
--   drop function if exists public.tambah_kalimat_proyek_luar(bigint, text, text, bigint, boolean, text);
--   drop function if exists public.pl_akses_entri(bigint, bigint, boolean, text);
--   drop function if exists public.pl_cek_oleh(text);
--   drop function if exists public.pl_sinkron_kalimat_dari_catatan();
--   drop function if exists public.pl_cermin_catatan(bigint, text);
--   drop table if exists public.proyek_luar_kalimat;
--   -- dua fungsi catatan dikembalikan ke definisi asli (tanpa saklar):
--   create or replace function public.ubah_catatan_entri_proyek_luar(p_entri_id bigint, p_catatan text, p_oleh text, p_pekerja_id bigint default null,
--     p_admin boolean default false, p_dasar text default null, p_cek_dasar boolean default false)
--   returns jsonb language plpgsql security definer set search_path = public as $$
--   declare e public.proyek_luar_entri; p public.proyek_luar; v_baru text := nullif(btrim(coalesce(p_catatan, '')), '');
--           v_peran text := case when coalesce(p_admin, false) then 'admin' else 'operator' end; v_log bigint;
--   begin
--     if coalesce(btrim(p_oleh), '') = '' then raise exception 'Nama pengubah wajib diisi' using errcode = '22023'; end if;
--     if length(coalesce(v_baru, '')) > 5000 then raise exception 'Catatan terlalu panjang (maksimal 5000 huruf)' using errcode = '22023'; end if;
--     select * into e from public.proyek_luar_entri where id = p_entri_id for update;
--     if e.id is null then raise exception 'Entri Proyek Luar % tidak ada', p_entri_id using errcode = 'P0002'; end if;
--     if e.dihapus_pada is not null then raise exception 'Entri ini sudah dihapus' using errcode = '42501'; end if;
--     select * into p from public.proyek_luar where id = e.proyek_id;
--     if not coalesce(p_admin, false) then
--       if p_pekerja_id is null or e.pekerja_id is distinct from p_pekerja_id then
--         raise exception 'Hanya penulis entri ini yang boleh mengubah catatannya' using errcode = '42501'; end if;
--       if p.status <> 'berlangsung' or p.dihapus_pada is not null then
--         raise exception 'Proyek sudah Selesai - catatan tidak bisa diubah lagi dari aplikasi operator' using errcode = '42501'; end if;
--     end if;
--     if e.catatan is not distinct from v_baru then return to_jsonb(e); end if;
--     if coalesce(p_cek_dasar, false) and e.catatan is distinct from nullif(btrim(coalesce(p_dasar, '')), '') then
--       raise exception 'BENTROK: catatan sudah diubah % - muat versi terbaru dulu', coalesce(e.catatan_diubah_oleh, 'orang lain') using errcode = 'PT409';
--     end if;
--     select id into v_log from public.proyek_luar_catatan_log
--      where entri_id = e.id and oleh = btrim(p_oleh) and peran = v_peran and waktu > now() - interval '15 minutes'
--        and id = (select max(id) from public.proyek_luar_catatan_log where entri_id = e.id);
--     if v_log is not null then update public.proyek_luar_catatan_log set catatan_baru = v_baru, waktu = now() where id = v_log;
--     else insert into public.proyek_luar_catatan_log (proyek_luar_id, entri_id, catatan_lama, catatan_baru, oleh, peran) values (e.proyek_id, e.id, e.catatan, v_baru, btrim(p_oleh), v_peran);
--     end if;
--     update public.proyek_luar_entri set catatan = v_baru, catatan_diubah_oleh = btrim(p_oleh), catatan_diubah_pada = now() where id = e.id returning * into e;
--     return to_jsonb(e);
--   end $$;
--   create or replace function public.ubah_catatan_proyek_luar(p_id bigint, p_catatan text, p_oleh text, p_pekerja_id bigint default null, p_admin boolean default false,
--     p_dasar text default null, p_cek_dasar boolean default false)
--   returns jsonb language plpgsql security definer set search_path = public as $$
--   declare r public.proyek_luar; v_baru text := nullif(btrim(coalesce(p_catatan, '')), ''); v_peran text := case when coalesce(p_admin, false) then 'admin' else 'operator' end;
--           v_log bigint;
--   begin
--     if coalesce(btrim(p_oleh), '') = '' then raise exception 'Nama pengubah wajib diisi' using errcode = '22023'; end if;
--     if length(coalesce(v_baru, '')) > 5000 then raise exception 'Catatan terlalu panjang (maksimal 5000 huruf)' using errcode = '22023'; end if;
--     select * into r from public.proyek_luar where id = p_id for update;
--     if r.id is null then raise exception 'Laporan Proyek Luar % tidak ada', p_id using errcode = 'P0002'; end if;
--     if not coalesce(p_admin, false) then
--       if p_pekerja_id is null or r.pekerja_id is distinct from p_pekerja_id then
--         raise exception 'Hanya pelapor laporan ini yang boleh mengubah catatannya' using errcode = '42501'; end if;
--       if r.status <> 'berlangsung' then
--         raise exception 'Laporan sudah Selesai - catatan tidak bisa diubah lagi dari aplikasi operator' using errcode = '42501'; end if;
--     end if;
--     if r.catatan is not distinct from v_baru then return to_jsonb(r); end if;  -- tidak ada perubahan
--     if coalesce(p_cek_dasar, false) and r.catatan is distinct from nullif(btrim(coalesce(p_dasar, '')), '') then
--       raise exception 'BENTROK: catatan sudah diubah % - muat versi terbaru dulu', coalesce(r.catatan_diubah_oleh, 'orang lain') using errcode = 'PT409';
--     end if;
--     select id into v_log from public.proyek_luar_catatan_log
--      where proyek_luar_id = r.id and oleh = btrim(p_oleh) and peran = v_peran and waktu > now() - interval '15 minutes'
--        and id = (select max(id) from public.proyek_luar_catatan_log where proyek_luar_id = r.id);
--     if v_log is not null then update public.proyek_luar_catatan_log set catatan_baru = v_baru, waktu = now() where id = v_log;
--     else insert into public.proyek_luar_catatan_log (proyek_luar_id, catatan_lama, catatan_baru, oleh, peran) values (r.id, r.catatan, v_baru, btrim(p_oleh), v_peran);
--     end if;
--     update public.proyek_luar set catatan = v_baru, catatan_diubah_oleh = btrim(p_oleh), catatan_diubah_pada = now(), updated_at = now()
--      where id = r.id returning * into r;
--     return to_jsonb(r);
--   end $$;
--   alter table public.proyek_luar_catatan_log drop column if exists kalimat_id;
--   drop table if exists public.proyek_luar_pengaturan;
--   drop function if exists public.pl_pecah_catatan(text);
--   drop function if exists public.pl_ts(text);
-- commit;
-- notify pgrst, 'reload schema';
-- -- verifikasi sesudah rollback (harap: tabel_kalimat null, kolom_kalimat_id 0, saklar_di_fungsi false x2):
-- select to_regclass('public.proyek_luar_kalimat') as tabel_kalimat,
--   (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'proyek_luar_catatan_log' and column_name = 'kalimat_id') as kolom_kalimat_id,
--   pg_get_functiondef('public.ubah_catatan_entri_proyek_luar(bigint,text,text,bigint,boolean,text,boolean)'::regprocedure) like '%tolak_catatan_lama%' as saklar_di_fungsi_entri,
--   pg_get_functiondef('public.ubah_catatan_proyek_luar(bigint,text,text,bigint,boolean,text,boolean)'::regprocedure) like '%tolak_catatan_lama%' as saklar_di_fungsi_24okt;
