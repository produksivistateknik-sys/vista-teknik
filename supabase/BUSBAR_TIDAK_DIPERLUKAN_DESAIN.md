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
`p_aktor` dicocokkan ke tabel `admins` (fail-closed sejak 24 Des: tepat satu akun, is_active = true, divisi = 'admin'), **tanpa password/token**. Menurut kode klien, tabel
`admins` dapat dibaca DAN ditulis dengan anon key (`SystemTab.tsx:32`, `MasterUserTab.tsx:21-35,66`), sehingga
pemegang anon key (ada di bundle browser) bisa memanggil keempat RPC. Ini kelemahan SEMUA RPC admin di repo
(`koreksi_progres_admin` bahkan hanya mempercayai `p_divisi`), bukan lubang baru — tetapi juga tidak ditutup di sini.
Perbaikan butuh satu paket terpisah: tutup `admins` dari anon → token sesi dari `verify_admin_login` → semua
`*_aktor` memeriksa token (atau pindah ke Supabase Auth). Titik ganti di tahap ini: `_pks_aktor` saja.

Pengaman yang ada: anon hanya SELECT (tanpa kolom `*_username`), helper tidak bisa dipanggil klien, proses/kode dibatasi,
20 panel per panggilan (24 Des 2026; dulu 50) tanpa panel_id ganda, panjang teks dibatasi, timer hanya ditutup saat tanda BARU dibuat, id timer yang ditutup tercatat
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

### Perbaikan draf RPC 24 Des 2026 (peninjau P1, S4, S8)

**Guard timer P1 (berbasis id, keputusan user 24 Des 2026).** Tanda `'*'` bisa menutup banyak timer operator sekaligus, jadi
alurnya dua langkah:
1. `pratinjau_tandai_komponen(p_aktor, p_panel_id, p_kode, p_proses)`: SECURITY DEFINER, admin saja, **STABLE** (PostgreSQL
   menolak INSERT/UPDATE di fungsi stable; fungsi yang dipanggilnya diperiksa pasca-cek tetap STABLE/IMMUTABLE), tanpa kunci.
   Hasil jsonb: `hasil` (`akan_ditandai` / `sudah_ditandai` / `tercakup_seluruh_proses`), `status_dipakai`, `status_aktif`,
   `jejak` (`_pks_jejak`), `timer_ids` (id timer yang akan ditutup), `pekerja_ids`, `timer_jalan`, `pekerja_terdampak`
   (kosong/0 bila tidak akan ditandai baru), `tercakup_seluruh_proses`, panel/proyek/WO.
2. `tandai_komponen_tidak_diperlukan(..., p_catatan, p_timer_ids_diharapkan bigint[] default null)` - MENGGANTIKAN
   `p_timer_diharapkan int` (jumlah):
   - `'*'`: daftar **wajib** (null → ditolak); `'{}'` sah = pratinjau tidak melihat timer. Kode tunggal: boleh null (perilaku lama).
   - daftar memuat null → ditolak (`id = any(...)` jadi null dan timer di luar daftar bisa lolos); maks 1000 id.
   - setelah kunci panel × proses dipegang: ada timer BERJALAN di panel/kode/proses itu yang **tidak ada di daftar** → ditolak
     (errcode 55000) tanpa menulis apa pun; pesan menyebut id-nya. Timer di daftar yang sudah berhenti sendiri boleh.
   - hasil nyata `_pks_tutup_timer` harus subset daftar (operator bisa memulai timer di sela pemeriksaan; kunci advisory tidak
     menahan operator) - kalau tidak, raise membatalkan update timer → tetap tanpa tulis.
   - Celah lama "jumlah sama, timer berbeda" dan "angka besar mematikan guard" tertutup: yang ditutup selalu id yang dilihat admin.
   - **Bukan batas keamanan:** pemegang anon key bisa membaca `fcs_timer_kerja` dan mengirim semua id yang sedang jalan. Guard
     menjaga konsistensi "yang ditutup = yang dilihat admin", bukan hak akses (lihat Keamanan).
   - Jam sibuk: setiap timer baru membuat simpanan `'*'` ditolak (55000) - UI tahap 3 langsung memuat ulang pratinjau & memberi tahu.
   - Validasi daftar: maks 1000 id, satu dimensi, tanpa null.
   Filter timer ditulis sama persis di 3 tempat (`_pks_tutup_timer`, pratinjau, guard) - ubah bersamaan. Tanda tangan draf lama
   (6 argumen; 7 argumen `int`) di-`drop function if exists` di berkas yang sama (tanpa overload).
   **Risiko tersisa:** timer yang dimulai operator SETELAH snapshot UPDATE penutupan tidak ikut ditutup dan tetap jalan di proses
   yang ditandai `'*'` - baru tertutup Rilis B (kunci tombol Mulai) & Cek Kesehatan butir 7. Lock timeout (55P03) di tandai/
   batalkan muncul ke klien -> UI tahap 3 menerjemahkan jadi "coba lagi"; di atur_daftar_busbar tertangkap per panel (`gagal`).

**`_pks_aktor` fail-closed (keputusan user 24 Des 2026).** Dulu `is_active` null = aktif dan `divisi` null = admin. Sekarang
semua harus terbukti, ragu = tolak (errcode 42501, pesan jelas): username dipakai > 1 akun → "akun admin ambigu"; tidak ada →
"tidak ditemukan"; `is_active` bukan `true` → "tidak aktif"; `divisi` bukan `'admin'` (termasuk null) → "hanya untuk Admin
Produksi (akun ini berdivisi …)". Username dicocokkan persis. **Beda dgn login:** `verify_admin_login` juga hanya menerima
`is_active = true` (sejalan), tetapi `Login.tsx:25` menganggap `divisi` null = admin → akun aktif berdivisi kosong bisa login
sbg admin namun ditolak RPC ini (juga divisi `''`, spasi, atau beda huruf seperti `'Admin'`). **Pra-cek WAJIB sebelum Run:**
verifikasi blok (0c) - bila > 0, isi divisi `'admin'` utk akun itu atau terima (keputusan user). Migrasi juga mencetak NOTICE
(belum tentu tampil di SQL Editor). Akun `is_active` bukan true memang tidak bisa login → tidak terdampak. Pesan yang berbeda per kondisi tidak membocorkan hal baru (tabel `admins` terbaca anon).
Pasca-cek menguji `_pks_aktor` secara fungsional tanpa tulis: akun tak dikenal dan (bila ada di data) akun tidak aktif / bukan
divisi admin wajib ditolak 42501. Berkas diakhiri `notify pgrst, 'reload schema'` (tanda tangan tandai berubah). **Saat paket token sesi** (SELECT `admins` ditutup dari anon): satukan keempat pesan menjadi satu ("Akun tidak berhak", 42501) -
kalau tidak, pesan berbeda menjadi oracle enumerasi akun. Fail-closed menjaga kebenaran data, BUKAN batas keamanan: selama anon
bisa INSERT/UPDATE `admins`, akun yang lolos ketiga syarat bisa dibuat sendiri; anon juga bisa memicu "ambigu" (username kembar)
utk menolak admin asli. Usulan paket terpisah: cabut tulis anon dari `admins`, unique index `lower(btrim(username))` setelah
verifikasi (0c) = 0 duplikat. Ini TIDAK menutup PENTING-1
(tanpa token sesi, pemegang anon key yang tahu username admin aktif tetap bisa memanggil RPC).

**S8.** Empat RPC tulis (tandai, batalkan, atur, konfirmasi) punya klausa fungsi `set lock_timeout = '1s'` (keputusan user
24 Des 2026, semula 3s): admin lain yang memegang kunci panel × proses > 1 dtk → galat "lock timeout" 55P03 (coba lagi), tidak
menggantung. Pasca-cek memeriksa `proconfig` memuat `search_path=pg_catalog, public` dan `lock_timeout=1s`.
Alasan 1 dtk: role **anon dibatasi `statement_timeout` 3 detik** (info user) dan aplikasi admin memanggil RPC dengan anon key.
`statement_timeout` menghitung SELURUH pernyataan termasuk waktu menunggu kunci; dengan `lock_timeout` 3 dtk yang terpicu
duluan hampir selalu `statement_timeout` (57014). Dengan 1 dtk:
- tandai/batalkan/konfirmasi: antre kunci > 1 dtk → 55P03 yang jelas (UI tahap 3: "sedang diubah admin lain, coba lagi").
- `atur_daftar_busbar`: 55P03 tertangkap `when others` PER PANEL → hanya panel yang terkunci `gagal`, panel lain tetap
  tersimpan. Batas tetap: `statement_timeout` 3 dtk berlaku utk SELURUH panggilan dan TIDAK tertangkap per panel
  (query_canceled) → bila ≥ 3 panel masing-masing menunggu ~1 dtk, seluruh panggilan tetap batal (tanpa tulis). Itu sebabnya
  maksimal 20 panel per panggilan; UI sebaiknya menyimpan ulang panel yang `gagal` saja.
- UI tahap 3 tetap menerjemahkan KEDUA galat (55P03 & 57014) menjadi "coba lagi".
- Fungsi berat (`_pks_jejak('*')` WIRING, pratinjau) harus selesai < 3 dtk total.

**S4.** `atur_daftar_busbar` menolak seluruh daftar bila ada `panel_id` ganda (dibanding sebagai angka) sebelum memproses
apa pun; batas turun dari 50 menjadi **20** panel per panggilan.

**Daftar fungsi (12; pasca-cek menolak overload/nama ganda):**
- 5 RPC (SECURITY DEFINER, EXECUTE anon/authenticated): `pratinjau_tandai_komponen`, `tandai_komponen_tidak_diperlukan`,
  `batalkan_tanda_komponen`, `atur_daftar_busbar`, `konfirmasi_daftar_busbar`.
- 7 helper (INVOKER, tanpa EXECUTE klien): `_pks_aktor`, `_pks_kode_resmi`, `_pks_boleh_semua`, `_pks_cek`, `_pks_jejak`,
  `_pks_kunci`, `_pks_tutup_timer`.

**Urutan jalan:** tabel `20261221010000` (sudah di produksi) → CHECK `20261223020000_komponen_status_cek_semua.sql` →
RPC `20261221020000_komponen_status_rpc.sql` (blok 0 menolak bila CHECK belum ada) → (sesudah sisi baca rilis) pengingat `20261223030000`. Nomor berkas CHECK lebih
besar dari RPC, sehingga `supabase db push` menganggapnya tidak berurutan - jalankan manual di SQL Editor sesuai urutan ini.

**`_pks_jejak` tidak membaca `component_process_progress` (ccp) - disengaja:**
- ccp adalah salinan **dual-write** (vista-pekerja `OperatorView`/`KomponenPasangView`): checklist panel tetap sumber utama dan
  ditulis di jalur simpan yang sama, ditambah `progress_checkpoint_log` & timer - tiga sumber itu sudah dibaca `_pks_jejak`.
- BUSBAR di ccp disimpan **per tahap** (beberapa baris per kode, `getCcpAwareValue` sengaja mengabaikannya); tahap BUSBAR dibaca
  dari `checklist.busbarTahap`, yang sudah tercakup.
- ccp bisa basi (insiden 23 Sep 2026: ccp 100% padahal checklist 50%) - bukan dasar yang andal utk status permanen.
- Celah yang diterima: dual-write terbalik (ccp tertulis, checklist gagal, tanpa timer & checkpoint) tidak terbaca → status
  `tidak_dipakai`. Catatan: Edge Function auto-geser memakai ccp > 0 sebagai "bukti kerja" (`buktiKerja`), jadi kedua definisi
  jejak tidak identik; menyamakannya = keputusan terpisah.

**A1.2 gerbang sisi baca (24 Des 2026, kode saja, tanpa SQL):** tampilan tugas & pembuat jadwal kini menghormati tanda
(termasuk `'*'` BUSBAR/WIRING) lewat satu sumber `lib/kodeDikecualikan`: Rencana Harian (tugas, proyeksi WIRING, hitungan per
hari) & Kartu Hari (`saringEntriDikecualikan`); ModalJadwalSel (panelId ke `kodeJadwalAktif`, pilihan kode BUSBAR); generator FCS
(beban terpakai, WIRING, template BUSBAR - kode bertanda tidak dijadwalkan tetapi estafet OK); tempel/pindah/tambah lewat alasan baru
`tidak_diperlukan` (`relevansiJadwal.alasanTaruhKomponen`, tidak bisa "Tambahkan juga"; cermin Edge Function `aturanKode.ts` tidak
berubah - Edge Function punya salinan aturan tanda sendiri); tempel BUSBAR; `jadwalLanjutanWiring`; `chipBisa` accordion. Kode yang
SUDAH terjadwal tidak dibuang (riwayat). Belum: isi renhar yang sudah dirilis & HP operator (Rilis B), baris skeleton tetap dibuat.
Uji: `scripts/uji-gerbang-baca-a12.mjs` (peta kosong identik lama vs baru; peta berisi menyaring benar).

**A1.3 (24 Des 2026) - perbaikan temuan A1.2:** (K1) generator FCS membaca ulang tanda (view `v_komponen_dikecualikan_aktif`, paginasi 1000) di awal SETIAP penjalanan ke peta lokal; gagal baca = generator BERHENTI tanpa menulis, pesan "Gagal memuat tanda ... Jadwal tidak dibuat." (fail-closed; Edge Function auto-geser tetap fail-open). Salinan Simulasi (sandbox) ikut menyalin view itu. (K2) tempel/pindah accordion mengecek tanda memakai panel_id baris tujuan walau data panel tidak termuat. (K4) chip komponen di ModalJadwalSel bertanda tidak bisa dipilih utk dipindah (berlabel "tidak diperlukan"); header BUSBAR accordion sudah tersaring lewat `kodeBusbarBisaDipindah` (A1) - kini diuji. K5/K6 hanya diverifikasi (identik dgn 49031c1 tanpa tanda). Uji: `node scripts/uji-gerbang-baca-a12.mjs [basis]` (default = commit induk).

**A1.4 (24 Des 2026):** (1) `rawScheduleService.sinkronJadwalSetelahUbahQty` membaca tanda SEKALI di awal (setelah cek panel sudah di-FCS & baca panel, keduanya hanya SELECT), SEBELUM tulisan jadwal apa pun; gagal = berhenti tanpa menulis, pesan sama dgn generator; peta diteruskan ke semua panggilan generator (opsi `petaTanda`) - 1 bacaan, bukan 3. Panel tanpa wo_id tidak membaca tanda. Qty panel sendiri tetap sudah disimpan pemanggil sebelumnya. (2) "Pindahin" (tampilan lama): `saringPilihanPindah` (lib/jadwalPindah) dipakai saat tombol Pindahin DAN saat eksekusi - kode bertanda & kode yang tidak ada di sel asal dilepas dari pilihan + diberitahukan. Menutup bug lama "pilihan sel A terbawa ke sel B" (pilihan tidak terikat sel; dulu kode sel A tertulis ke baris B). (3) Uji generator diperluas (BUSBAR template, QC TEST/PACKING, NAMEPLATE/YELLOWMARK tidak dibuat generator, kapasitas override, kodeFilter, hanyaProsesBaru).

**A1.5 (28 Des 2026):** (1) Simpan qty: tanda dibaca di awal HANYA bila simpanan memuat jalur pembuat jadwal (qty dari 0 / naik); gagal = berhenti tanpa menulis (simpanan campuran turun+naik ikut berhenti seluruhnya). Simpanan yang hanya qty turun / jadi 0 tidak bergantung pada tanda (seperti sebelum A1.3); "lengkapi proses" di akhir membaca tanda sendiri dan bila gagal DILEWATI + dicatat activity_log "LENGKAPI PROSES JADWAL DILEWATI". (2) Pindahin: pilihan direset bila modal dibuka utk sel (baris+tanggal) lain dari sel asal pilihan (`pilihanPerluDireset`); saringan A1.4 tetap.

**A1.6 (28 Des 2026):** `sinkronJadwalSetelahUbahQty` mengembalikan `lengkapiDilewati` + `panelNama` (langkah "lengkapi proses"
dilewati karena tanda gagal dibaca); `savePanels`/`saveWOWithSplit` mengembalikan `{ peringatanJadwal }` (ganti tipe), ditampilkan
pemanggil (ManajemenWO, WO Digital, `usePanelQtyEditor` setelah "Qty berhasil disimpan!"). Simpanan yang memuat jalur pembuat jadwal
dan tanda gagal dibaca berhenti dengan pesan "qty tersimpan, jadwal belum disinkron" + cara memulihkan (`pesanSinkronTandaBerhenti`).
Logika pembagian jalur & logActivity tidak diubah. Uji K2 memakai `nowIso` tetap.

**A1.7 (28 Des 2026):** (1) regresi A1.6: dua `return` kosong di cabang "WO KOSONG DIPERTAHANKAN" (`saveWOWithSplit`) -> undefined
-> TypeError di Edit WO; kini `return { peringatanJadwal }` (uji G: Edit WO normal, WO kosong + gambar / + permintaan / dihapus,
ganti tipe, `savePanels`; uji mutasi menangkapnya). (2) teks pesan: nama panel (bukan id), "qty" sekali, ⏱ FCS hanya utk kode naik
dari 0 yang belum pernah terjadwal + efek tambahan Generate ulang, kode lain diperiksa manual (modal sel tidak mengubah qty per sel);
Edit WO Manajemen WO SATU alert gabungan dengan peringatan unik.

**A1.8 (28 Des 2026, penutup):** (M1) modal ⏱ FCS membuka dengan SEMUA panel tercentang -> langkah pesan: tekan "Kosongkan", centang
HANYA panel X, Generate; template hanya mengisi bila tipe panel punya template. (K1) kode naik dari 0: modal sel Raw Schedule disebut
sebagai jalan yang efeknya paling kecil (bila baris proses sudah ada), ⏱ FCS sebagai alternatif. (K3) Edit WO di WO Digital SATU alert
gabungan. (M2) dibuktikan uji G2: ganti tipe tidak pernah memakai jalur pembuat jadwal (kode tipe baru diberi qty 0 oleh
`sesuaikanChecklistKeTipe`), TETAPI "lengkapi proses" dapat membuat baris baru karena relevansi proses dikunci per `kode|tipe`
(kode yang tetap ada dapat relevan ke proses lain di tipe baru) -> peringatan "lengkapi dilewati" sah, dipertahankan.

**Backlog (dicatat A1.7/A1.8, belum dikerjakan):**
- `noImplicitReturns`: 63 temuan TS7030 di kode lama (`tsc -p tsconfig.app.json --noImplicitReturns`; terbanyak
  `usePanelQtyEditor.ts` 9, `RawSchedule.tsx` 6). tsconfig belum diubah.
- M3: Edit WO yang mengganti tipe DAN qty panel sekaligus - sinkron qty memakai kode tipe lama yang sudah dinolkan (pesan/jadwal
  bisa tidak konsisten). DUGAAN, belum dibuktikan.
- M4: throw di tengah `saveWOWithSplit` (mis. sinkron ganti tipe gagal) - peringatan terkumpul hilang, modal tetap terbuka, simpan ulang
  dapat menskala qty dua kali; pesan galat ganti tipe tidak menyebut nama panel.
- K2: popup busbar (`tanyaBusbar`) dapat tampil di belakang alert akhir Edit WO (urutan tampilan saja).
- K4: `usePanelQtyEditor` verifikasi baca-balik gagal -> qty tersimpan tetapi sinkron jadwal/log dilewati; saran "simpan ulang" tidak
  menyinkronkan (old == new).
- Select/insert tanpa cek `error` (lama, aturan A.2): `workOrderService.ts` ~292 & ~345, `WoDigitalTab.tsx` ~259,
  insert `qty_change_log` di `usePanelQtyEditor.ts` ~258.
- (A2.1) K4 Detail Progress: panel di luar `BUSBAR_TIPE` yang SEMUA kodenya bertanda per kode (tanpa `'*'`) - kolom BUSBAR hilang
  (`hasBusbar` memakai daftar tersaring) tetapi baris busbar mentah tetap dirender tanpa sel %; `tinggiPerkiraan` juga memakai daftar
  tersaring (perkiraan saja).
- (A2.1) K5 Detail Progress: kode master bertanda yang tidak ada di daftar mentah (tidak terjadwal, tanpa data; mis. `tidak_dipakai`
  hasil `atur_daftar_busbar`) tidak punya baris -> tidak bisa dibatalkan dari Detail Progress (jalur batal: Manajemen WO).
- (A2.1) K6 mode dev (StrictMode): pratinjau dipanggil 2x saat dialog dibuka (hasil pertama dibuang `urutanMuat`). Produksi tidak terdampak.
- (A2.1) Kunci klik ganda (`buatKunciKirim`) belum diuji terpisah: uji mutasi (kunci dimatikan) tetap lulus karena pengaman kedua
  `tahap === 'mengirim'`; yang terbukti hanya "klik ganda = satu panggilan".
- (A1.9 G3, TERBUKTI, perilaku lama) Ganti tipe panel tanpa ada kode yang dibuang: daftar perubahan kosong -> `sinkronJadwalGantiTipe`
  keluar lebih awal, "lengkapi proses" tidak berjalan -> baris proses baru yang dibutuhkan tipe baru (mis. STEL) tidak dibuat, tanpa
  peringatan. Belum diperbaiki.

**A2 / A2.1 (28-29 Des 2026) - menu "Tidak diperlukan" di Detail Progress:** dialog tandai/batal (`components/DialogTandaKomponen.tsx`,
alur murni `lib/tandaKomponen.ts`) memanggil HANYA RPC draf `pratinjau_tandai_komponen` / `tandai_komponen_tidak_diperlukan` /
`batalkan_tanda_komponen` (satu panggilan per aksi, tanpa kirim ulang otomatis; `p_timer_ids_diharapkan` = `timer_ids` pratinjau apa
adanya; setelah 55000 tombol utama menjadi "Muat ulang pratinjau" dan daftar lama tidak terkirim). Titik masuk hanya divisi persis
`'admin'` DAN flag build `VITE_FITUR_TIDAK_DIPERLUKAN === '1'`. Muat ulang daftar tanda setelah sukses lewat penjaga urutan bersama
`muatKodeDikecualikanTerurut` (dipakai juga App; App berlangganan versi peta). Penghitungan progres tidak diubah. Uji:
`node scripts/uji-tanda-komponen-a2.mjs [basis]` (klien Supabase tiruan, tanpa DB).

**Panel arsip (29 Des 2026):** `_pks_jejak` membaca checklist & `busbar_progress` HANYA dari tabel `panels` - untuk panel yang
sudah dipindah ke `panels_archived` bagian progres selalu nol (`progres`/`progres_legacy`/`tahap_maks` = 0, `punya_data` = false,
`kode_berjejak` kosong). `ada_timer`/`ada_checkpoint` tetap dibaca dari `fcs_timer_kerja` / `progress_checkpoint_log` per panel_id.
`_pks_cek` hanya mengizinkan panel arsip bila `p_boleh_arsip` = true, dan itu hanya dipakai `batalkan_tanda_komponen`:
`pratinjau_tandai_komponen`, `tandai_komponen_tidak_diperlukan`, `atur_daftar_busbar`, `konfirmasi_daftar_busbar` menolak panel arsip
(22023 "Panel ... sudah diarsip"). Verifikasi RPC blok (5) memakai panel aktif (WO 114, id 709-713).

**Flag `VITE_FITUR_TIDAK_DIPERLUKAN`:** default MATI (tidak diisi / selain `'1'`) -> Detail Progress identik dengan sebelum A2.
Vite menanam nilainya saat build, jadi berlaku untuk seluruh build itu. Nyalakan HANYA di Vercel -> Settings -> Environment Variables
dengan Environment **"Preview"** saja - JANGAN "All Environments" / "Production". Produksi tetap mati sampai user memerintahkan.
Flag hanya mengatur TAMPILAN, bukan pengaman: begitu migrasi RPC dijalankan, RPC dapat dipanggil dengan anon key walaupun flag mati
(lihat bagian Keamanan). Preview memakai DB produksi yang sama - uji nyata hanya pada panel TES.

**Tahap berikutnya (belum):** `'*'` untuk PASANG KOMPONEN / QC TEST / PACKING; WIRING per kode; sisi tulis A3 (FCS generator,
renhar, ModalJadwalSel, tempel); Rilis B vista-pekerja (kunci Mulai & kartu); deploy auto-geser & pengingat wiring.

## A3a / A3a.1 / A3b — tanda per komponen WIRING CONTROL/POWER (29 Des 2026)

- **SQL (DRAF, belum dijalankan):** `migrations/20261229010000_komponen_status_cek_wiring.sql` hanya mengganti `_pks_cek`.
  Kode WIRING diterima persis seperti aplikasi:
  - komponen BOM live (`bom_master` + `panel_wp_meta`);
  - `isKomponenRelevant`, termasuk cadangan salinan `KOMPONEN_PROSES_MAP`, yang dicek sama oleh `scripts/uji-tanda-wiring-a3a.mjs`;
  - jenis bukan BUSBAR;
  - qty > 0.
  Batal tidak memeriksa relevansi; tanpa tanda aktif hasilnya `tidak_ada_tanda_aktif`.
  Rollback berhenti otomatis bila masih ada tanda per kode WIRING aktif. Verifikasi P1–P5 dijalankan SEBELUM migrasi.
- **Satu sumber yang perlu dijaga:** mengubah `KOMPONEN_PROSES_MAP` (TS) berarti salinan di `_pks_cek` harus diganti lewat migrasi baru. Uji (f) gagal bila keduanya beda.
- **Sisi baca:**
  - kode bertanda dibuang dari penyebut `calcPanelProgress*`; semua komponen relevan bertanda berarti proses tidak berlaku;
  - Task Monitoring menampilkan "tidak diperlukan";
  - ekspor Excel "Progress Panel" menampilkan "N/A" dan Gantt arsip "Tidak berlaku" untuk proses yang tidak berlaku. Ini juga berlaku tanpa tanda: sel yang dulu mencetak angka cadangan untuk proses tanpa komponen relevan kini "N/A".
- **UI A3b (flag `VITE_FITUR_TIDAK_DIPERLUKAN`, divisi persis `admin`):**
  - tombol ⊘ per sel WIRING untuk sel yang lolos `sasaranDidukung` (aturan sama dengan server);
  - sel bertanda tampil redup dengan label dan tombol "Batalkan";
  - tercakup `'*'` berarti tanpa tombol sel;
  - semua kode bertanda berarti kepala kolom redup;
  - teks dampak memakai `dampakTandaWiring` (rumus = `calcPanelProgressCcpAware`).
- **Belum:** vista-pekerja (Rilis B) belum membaca tanda per kode WIRING, jadi HP operator masih menampilkan komponen bertanda. Pengingat wiring masih hanya menghormati `'*'`.
