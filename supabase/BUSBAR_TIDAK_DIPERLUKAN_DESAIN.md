# Komponen "tidak dipakai / tidak diperlukan" per panel — tahap 1 BUSBAR

Status: **DRAF** (21 Des 2026). Belum ada SQL yang dijalankan. Investigasi awal:
`supabase/verifikasi/20261221_investigasi_busbar_tidak_diperlukan.sql`.

## Masalah

Tidak ada konsep "panel ini butuh kode busbar ini atau tidak". Template Raw Schedule mengisi seluruh master
(`fcsService.ts:1753`), dan daftar yang tampil (`getPanelBusbarKomponen`, `panelHelpers.ts:65`) memasukkan
setiap kode yang "punya data" — termasuk entri 0% — sehingga progres yang tertinggal menempel selamanya.
Kasus nyata: PP-ESC.P1 (panel 634) & P2 (635), LINE 25%.

## Keputusan (user, 21 Des 2026)

- Tabel jarang terisi. **Tanpa baris = dipakai** → migrasi data lama nol, perilaku panel lama tidak berubah.
- Aturan hanya **mengurangi** penyebut, disaring saat membaca (tahap 2). Tidak ada RPC yang menghapus
  progres, riwayat, jadwal, atau baris timer; satu-satunya efek samping: timer yang masih jalan ditutup.
- Satu jalur tulis: matriks Manajemen WO + menu "Tidak diperlukan" Detail Progress → RPC yang sama.
  Raw Schedule hanya menentukan tanggal; kode yang bisa dipilih mengikuti daftar.
- Panel belum dikonfirmasi = semua master dipakai (kompatibel mundur).
- Generik (panel × kode × proses); tahap 1 RPC hanya menerima `BUSBAR` dan 9 kode resmi.

## Keamanan — PENTING

"Khusus admin" **belum ditegakkan server**. RPC memakai `_pks_aktor` (pola `catatan_aktor`): username di
`p_aktor` dicocokkan ke tabel `admins` aktif berdivisi admin, **tanpa password/token**. Menurut kode klien, tabel
`admins` dapat dibaca DAN ditulis dengan anon key (`SystemTab.tsx:32`, `MasterUserTab.tsx:21-35,66`), sehingga
pemegang anon key (ada di bundle browser) bisa memanggil keempat RPC. Ini kelemahan SEMUA RPC admin di repo
(`koreksi_progres_admin` bahkan hanya mempercayai `p_divisi`), bukan lubang baru — tetapi juga tidak ditutup di sini.
Perbaikan butuh satu paket terpisah: tutup `admins` dari anon → token sesi dari `verify_admin_login` → semua
`*_aktor` memeriksa token (atau pindah ke Supabase Auth). Titik ganti di tahap ini: `_pks_aktor` saja.

Pengaman yang ada: anon hanya SELECT (tanpa kolom `*_username`), helper tidak bisa dipanggil klien, proses/kode dibatasi,
50 panel per panggilan, panjang teks dibatasi, timer hanya ditutup saat tanda BARU dibuat, id timer yang ditutup tercatat
(SELECT pemulihan: verifikasi RPC blok 7).

## Berkas tahap 1

| Berkas | Isi |
|---|---|
| `migrations/20261221010000_komponen_status_tabel.sql` | tabel `panel_komponen_status`, `panel_daftar_konfirmasi`, view `v_komponen_dikecualikan_aktif`, fungsi `komponen_dikecualikan_aktif` |
| `migrations/20261221020000_komponen_status_rpc.sql` | RPC tandai/batalkan/atur/konfirmasi + helper `_pks_*` |
| `rollback/20261221010000_…_rollback.sql`, `rollback/20261221020000_…_rollback.sql` | rollback (tabel: menolak bila sudah berisi) |
| `verifikasi/20261221010000_…_verifikasi.sql`, `verifikasi/20261221020000_…_verifikasi.sql` | SELECT-only |
| `verifikasi/20261221030000_komponen_status_arsip_ambil_definisi.sql` | ambil definisi `arsip_panel()` dkk (belum ada di repo) |

## Sisa pekerjaan tahap 2–3 (belum dikerjakan)

**Tahap 2 — pembaca (satu helper bersama, CLAUDE.md B.1)**
1. `panelHelpers.ts`: `getPanelBusbarKomponen` dikurangi tanda aktif; satu pemuat tanda (view, `.range()`),
   disimpan di state global seperti `bom_proses_relevan`. Semua pembaca yang sudah memakai helper ikut otomatis:
   Detail Progress, Task Monitoring, `calcPanelProgress(CcpAware)`, `panelOverall*`, `isProsesApplicableForPanel`,
   Manajemen WO/Summary/Dashboard/Kalender/Aktivitas Panel/cek-sebelum-arsip, `rawPivot`.
2. Pembaca yang menghitung SENDIRI (wajib disatukan): `laporanOutstanding.ts:177-186,414`,
   `RencanaHarian.tsx:661`, `KartuHari.tsx:56`, `jadwalPindah.ts:211` (`kodeBusbarBisaDipindah`),
   `ManajemenWO.tsx:190`, `PenyesuaianBusbarModal.tsx:22`, `DetailProgress.tsx:284` (`BUSBAR_TIPE`).
3. Inkonsistensi lama Detail/Task Monitoring (pakai jadwal) vs Manajemen WO/Summary (tanpa jadwal) — perlu
   keputusan versi mana yang benar sebelum disatukan.
4. Jadwal: `ModalJadwalSel.tsx:869` (pilihan kode), template `fcsService.ts:1753`, tempel `tempelJadwal.ts`,
   pindah multi, `renharSinkron` — kode dikecualikan tidak ditawarkan/diisi; kode yang sudah terjadwal dibiarkan
   (riwayat), hanya tidak dihitung.
5. Edge Function `auto-geser-harian` (`busbarProgressKode`, index.ts:204): salinan aturan — jangan geser kode
   dikecualikan.
6. vista-pekerja: kartu BUSBAR dari `renhar.komponen` disaring; timer yang ditutup server tercermin (realtime
   `fcs_timer_kerja` / muat ulang); `getUrutanTahapBusbar`/cap tidak berubah. Rilis terkoordinasi (push = live).
7. Cek Kesehatan baru: kode dikecualikan tapi masih punya timer jalan / masih dirilis ke renhar hari ini.
8. Realtime: tambahkan dua tabel baru ke publikasi bila layar harus berubah tanpa muat ulang.

**Tahap 3 — UI & aksi koreksi**
9. Matriks Manajemen WO (`atur_daftar_busbar`, `konfirmasi_daftar_busbar`) + penanda "belum dikonfirmasi".
10. Menu Detail Progress "Tidak diperlukan" / "Batalkan tanda" (alasan wajib, siapa, kapan).
11. "Batalkan progres (salah pencet)" & "Pindahkan ke panel lain": RPC atomik baru (checklist busbarTahap +
    history + progressByDate + ccp + checkpoint + activity_log); `koreksi_progres_admin` sekarang menolak BUSBAR.
12. Arsip (bila diputuskan memindahkan baris): tabel `_archived` + `arsip_panel()/unarsip_panel()` dari definisi
    asli + `ARSIP-SCHEMA-SYNC.md`.
13. Token sesi admin untuk semua RPC admin (`_pks_aktor`, `catatan_aktor`, dll. masih percaya username).

## A1.1 — kode `'*'` = seluruh proses (23 Des 2026, DRAF)

Keputusan user (investigasi 23 Des, `verifikasi/20261223_investigasi_proses_tidak_diperlukan.sql`):
- `kode_komponen = '*'` = SELURUH PROSES tidak diperlukan di panel ini. Hanya **BUSBAR, WIRING CONTROL, WIRING POWER**
  (`_pks_boleh_semua` di RPC = CHECK `panel_komponen_status_semua_proses` = `PROSES_BOLEH_SEMUA` di `src/lib/kodeDikecualikan.ts`;
  ubah ketiganya bersamaan). WIRING belum bisa per kode (`_pks_kode_resmi` WIRING = `{}`).
- `'*'` **menang**: tanda per kode yang masih aktif tetap tersimpan (riwayat) tetapi tertutup; tanda per kode baru saat `'*'` aktif
  = `tercakup_seluruh_proses` (tanpa tulis, timer tidak disentuh). Batal `'*'` → tanda per kode berlaku lagi.
- `atur_daftar_busbar` / `konfirmasi_daftar_busbar` tetap hanya kode BUSBAR resmi (`'*'` ditolak; panel dgn `'*'` aktif ditolak utuh).
- `_pks_jejak('*')` menggabungkan jejak (BUSBAR: 9 kode resmi; WIRING: semua kode checklist) + timer/checkpoint kode apa pun;
  `_pks_tutup_timer('*')` menutup semua timer proses itu.
- Sisi baca: BUSBAR **tidak berlaku** (bukan 0%) bila ada `'*'` ATAU seluruh kode master jenis panelnya ditandai — BUKAN patokan
  "daftar kosong" (panel tanpa data busbar juga kosong). `isProsesApplicableForPanel` menolak proses yang dikecualikan.
- Berkas: RPC `20261221020000` diubah (belum pernah dijalankan); CHECK terpisah `migrations/20261223020000_komponen_status_cek_semua.sql`
  (+ rollback, verifikasi). Tabel kosong → ALTER aman.

**Tahap berikutnya (belum):** `'*'` untuk PASANG KOMPONEN / QC TEST / PACKING; WIRING per kode; sisi tulis A3 (FCS generator,
renhar, ModalJadwalSel, tempel); Rilis B vista-pekerja (kunci Mulai & kartu); deploy auto-geser & pengingat wiring.
