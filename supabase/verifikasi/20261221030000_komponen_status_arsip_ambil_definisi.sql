-- ARSIP UNTUK panel_komponen_status / panel_daftar_konfirmasi - LANGKAH 0: AMBIL DEFINISI (HANYA SELECT, DRAF).
-- Kenapa berkas ini, bukan langsung "create or replace arsip_panel()":
--   Definisi arsip_panel(p_panel_id, p_user, p_progress) dan unarsip_panel(p_panel_id) TIDAK ADA di repo
--   (dibuat langsung di database; hanya dirujuk di ARSIP-SCHEMA-SYNC.md & DATABASE_AUDIT_2026-09-20.md). Menulis
--   ulang fungsi itu tanpa isi aslinya bisa merusak alur "Arsipkan Panel" di produksi. Jalankan blok di bawah,
--   kirim hasilnya, lalu draf perubahan (tabel _archived + 2 baris arsip_pindah_tabel/arsip_kembalikan_tabel +
--   entri ARSIP-SCHEMA-SYNC.md + rollback berisi definisi asli) ditulis dari teks itu.
-- Catatan: tanpa langkah ini pun tabel baru AMAN terhadap arsip - panel_id tanpa FK, baris tetap di tabel live
--   (pola panel_catatan & kendala_produksi), panel arsip memakai id yang sama di panels_archived.

-- (1) Definisi lengkap 4 fungsi arsip (salin isi kolom "definisi" apa adanya).
select p.oid::regprocedure as fungsi, pg_get_functiondef(p.oid) as definisi
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('arsip_panel', 'unarsip_panel', 'arsip_pindah_tabel', 'arsip_kembalikan_tabel')
order by p.proname;

-- (2) Hak EXECUTE saat ini (dipertahankan apa adanya saat fungsi diganti).
select p.oid::regprocedure as fungsi, p.proacl from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('arsip_panel', 'unarsip_panel');

-- (3) Pola kolom tabel _archived yang ada (contoh: kendala_archived) - untuk meniru kolom tambahan resmi
--     (diarsipkan_pada / diarsipkan_oleh) pada tabel _archived baru.
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name in ('kendala_archived', 'progress_checkpoint_log_archived')
  and column_name in ('id', 'diarsipkan_pada', 'diarsipkan_oleh')
order by table_name, ordinal_position;
