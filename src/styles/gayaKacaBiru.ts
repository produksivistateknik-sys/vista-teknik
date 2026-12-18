// GAYA "KACA BIRU" (15 Des 2026, T1 - permintaan user; pratinjau disetujui). Lapisan gaya yang bisa dinyalakan di admin.
// - Atribut html[data-gaya="kaca"|"klasik"] dipasang App.tsx (sama pola data-theme). SEMUA aturan file ini diawali
//   html[data-gaya="kaca"] -> saat Klasik tidak ada satu aturan pun yang berlaku (tampilan = main). Jendela cetak
//   (lib/cetakBerkop menyalin <style> aplikasi) tidak membawa atribut <html> -> aturan ini juga tidak ikut tercetak.
// - Bawaan = GAYA_BAWAAN (satu konstanta). Pilihan disimpan per browser (localStorage KUNCI_GAYA).
// - Biru: variabel --vkb-* HANYA di lingkup html[data-gaya="kaca"] (tidak ada biru baru di :root). T6 (16 Des 2026, permintaan
//   user): gradien/sidebar/pil/kartu/banner/ubin/chip/batang diselaraskan ke acuan pratinjau (nilai acuan dari user); ujung yang
//   gagal AA digelapkan seminimal mungkin (tabel selisih di laporan T6). Latar isi #f0f2f5 / #0f1117 tetap.
// - KEPUTUSAN USER T1: blur HANYA di sidebar & bilah atas (desktop; mati di mobile). TIDAK ada backdrop-filter / filter /
//   transform di .erp-main, .erp-body, pembungkus tab, atau kartu halaman (73 position:fixed di isi tab - modal,
//   AutoFilter - akan menempel ke pembungkus). Gradien hanya di bingkai .erp-wrap; isi .erp-body dibungkus panel terang
//   (gelap: panel gelap) supaya halaman yang belum disentuh tetap terbaca.
// - Bilah atas: blur dipasang di ::before (z-index -1), BUKAN di .erp-topbar sendiri: backdrop-filter membuat stacking
//   context -> popup notif (z 999, di dalam bilah atas) bisa tertimbun elemen isi ber-z-index. Sidebar boleh langsung
//   (tanpa keturunan position:fixed; tooltip menu ditempel ke <body>).
// - !important hanya di titik yang ditimpa aturan gelap globalCss (!important) atau gaya INLINE tombol bilah atas
//   (borderRadius/ukuran inline). T1 tanpa pemilih [style*=...]; T2 (mode gelap isi) memakai jaring atribut terukur - lihat CSS_KACA_GELAP_ISI (dipasang terpisah, hanya Kaca + gelap).
// - SATU pengecualian awalan: aturan .vkb-gaya untuk Klasik < 800px (hanya tombol baru ini; CSS Klasik lain tidak disentuh) -
//   sejak T9-P (P3) dipisah ke CSS_GAYA_KLASIK (selalu dipasang). CSS_KACA_BIRU & kelas .erp-body vkb-penuh*/vkb-jaring kini
//   HANYA dipasang App.tsx saat gaya Kaca: di Klasik browser tidak menguji satu pun aturan Kaca (ganti tema Klasik = main).
// - Kelas/variabel baru berawalan vkb- (tanpa kata card/modal/badge/status/tag - jebakan globalCss gelap).
export type GayaTampilan = 'klasik' | 'kaca'
export const GAYA_BAWAAN: GayaTampilan = 'klasik'
export const KUNCI_GAYA = 'vista_gaya_tampilan'

export function bacaGaya(): GayaTampilan {
  try { const v = localStorage.getItem(KUNCI_GAYA); return v === 'kaca' || v === 'klasik' ? v : GAYA_BAWAAN } catch { return GAYA_BAWAAN }
}
export function simpanGaya(g: GayaTampilan) {
  try { localStorage.setItem(KUNCI_GAYA, g) } catch { /* mode privat: pilihan berlaku sampai muat ulang */ }
}

const K = 'html[data-gaya="kaca"]'
const KG = 'html[data-gaya="kaca"][data-theme="dark"]'
const KM = 'html[data-gaya="kaca"][data-mobile="1"]'
const KD = 'html[data-gaya="kaca"]:not([data-mobile="1"])' // desktop (mode mobile mati)
const D = K + ' .erp-main .erp-body' // T3: isi halaman (terang & gelap)
const DG = KG + ' .erp-main .erp-body' // T3: isi halaman, gelap
// T5/T6: "tampil penuh" - App.tsx memberi .erp-body kelas vkb-penuh saat tab Dashboard, Rencana Harian, 9 tab T9-A, 7 tab T9-B & Kendala T10 (daftar KELAS_TAMPIL_PENUH di App.tsx) (Rencana juga
// vkb-penuh-rh = penanda, aturan T6-B memakai kelas .vkb-rh* yang hanya ada di Rencana): panel terang dilepas,
// kartu mengambang di atas gradien. Spesifisitas P (0,4,1) / PG (0,5,1) + kelas -> di atas aturan T3 (D/DG) & jaring T2.
const P = K + ' .erp-main .erp-body.vkb-penuh'
const PG = KG + ' .erp-main .erp-body.vkb-penuh'
const PD = KD + ' .erp-main .erp-body.vkb-penuh' // desktop saja
const PT = K + ':not([data-theme="dark"]) .erp-main .erp-body.vkb-penuh' // terang saja
// T9-A: tab "tampil penuh" umum (App.tsx KELAS_TAMPIL_PENUH -> + vkb-penuh-umum). Dashboard & Rencana TIDAK memakai kelas ini.
const U = P + '.vkb-penuh-umum'
const PGW = KG + ':not([data-mobile="1"]) .erp-main .erp-body.vkb-penuh' // gelap, bukan mode HP
const UG = PG + '.vkb-penuh-umum'
const UT = PT + '.vkb-penuh-umum'
// permukaan T9-A: kelas vkb- di TSX + kelas milik halaman yang sudah ada (Arsip .arf-*, Lap. Outstanding .lo-*)
const U_KARTU_DAFTAR = '.vkb-kartu,.erp-card:not([style*="background: rgb"]):not([style*="border: 2px solid rgb(37, 99, 235)"]),.invm .iv-sum>button,.arf .arf-hdr,.arf .arf-f,.arf-kosong,.arf-dok-i,.arf-grup,.lo-card,.lo-empty,.lo-picker,.lo-warn'
const U_BILAH_DAFTAR = '.vkb-bilah,.invm .iv-tabs,.invm .iv-bar,.arf-jalur,.arf-kepala,.lo-top,.lo-tabs,.lo section>.lo-row.wrap:first-child'
const U_KARTU = ':is(' + U_KARTU_DAFTAR + ')'
const U_BILAH = ':is(' + U_BILAH_DAFTAR + ')'
const U_PERMUKAAN = U_KARTU_DAFTAR + ',' + U_BILAH_DAFTAR
// T9-P (P1): pemeriksaan LELUHUR "di dalam permukaan" memakai kelas penanda, bukan :is(daftar panjang) - Chrome tidak bisa memakai
// penyaring leluhur (bloom) untuk :is(), jadi tiap elemen menelusuri leluhurnya dgn 20 pemilih (Summary 2007 baris: -35% waktu ganti tema).
// Penanda .vkb-pk dipasang di TSX pada SEMUA anggota U_KARTU/U_BILAH_DAFTAR: elemen .vkb-kartu/.vkb-bilah, permukaan halaman
// Arsip/Lap. Outstanding/Inventaris, dan Card (ui/Primitives: syarat sama dgn pemilih atribut .erp-card lama). Pemilih diberi bobot (0,4,1) = spesifisitas :is(U_PERMUKAAN) lama (maks. daftar: ".lo section>
// .lo-row.wrap:first-child") -> urutan menang aturan TIDAK berubah. :not(html) = +1 tipe, selalu benar di isi halaman.
// Menambah permukaan baru: beri kelas vkb-pk di TSX DAN masukkan ke U_KARTU/U_BILAH_DAFTAR (aturan bentuk permukaannya sendiri).
// SATU pemilih per aturan: sisi kanan (uji atribut style) mahal & dievaluasi ulang untuk tiap pemilih dalam daftar.
const PK = '.vkb-pk.vkb-pk.vkb-pk.vkb-pk:not(html)'
const dalamPk = (awal: string, sisa: string) => awal + ' ' + PK + ' ' + sisa
// T9-B: elemen di dalam blok tabel pekat tidak dikenai aturan sel/teks kaca
const NB = ':not(:is(.vkb-blok,.vkb-blok-kartu,.rekap-kotak,.pbt-tw,.pbt-blok,.iv-tw) *)'
const U_UBIN = ':is(.vkb-ubin,.lo-pbox,.lo-arc)'
const U_TIRAI = ':is(.vkb-tirai,.vkb-judul-baris>div:first-child,.invm .iv-top>h1,.invm>.iv-hint,.arf-sub-j,.lo-sec,.lo section>.lo-meta,.lo-wa .hit)'

// ===================== T2: MODE GELAP KACA - permukaan terang/pastel & teks gelap di isi halaman =====================
// Inventaris (skrip, 23 tab, Kaca gelap 1280px): sumbernya hampir semua gaya INLINE per halaman (1670 dari 1693 elemen
// juga ada di Klasik gelap main). Jaring atribut HANYA utk hex hasil inventaris, diawali KG .erp-main .erp-body.
// BENTUK ATRIBUT: React menulis style via CSSOM -> browser menserialisasi hex jadi "background: rgb(255, 255, 255)"
// (spasi setelah titik dua & koma). Pemilih dicocokkan PERSIS ke properti: di awal atribut ("^=") atau setelah "; "
// -> "background-color"/"border-color" tidak tertangkap pemilih "color", dst. (Pemilih lama globalCss gaya
// "background:#fff" tidak pernah cocok dgn elemen React - dicatat, Klasik tidak diubah.)
// !important: wajib, krn menimpa gaya inline. Pita warna proses (latar pekat + teks putih) TIDAK disentuh.
// Pekat: elemen sticky/absolute/fixed (sel sticky, dropdown, popover, modal) memasang --vkb-dasar pekat; variabel itu
// DIWARISKAN ke seluruh isinya -> permukaan di dalamnya dicampur di atas dasar pekat (tidak tembus pandang).
// PERFORMA (diukur: Rencana Harian 1000 baris = 42 rb elemen): tiap alternatif atribut diuji pada SETIAP elemen, jadi
// - CSS ini dipasang App.tsx HANYA saat Kaca + gelap (Klasik & Kaca terang: biaya hitung gaya 0, sama dgn main);
// - alternatif ditekan: "background: "/"background-color: " cukup *= (tidak mungkin salah properti); "color: " perlu ^=
//   dan "; " agar background-color/border-color tidak ikut; garis hanya lebar 1px; pekat lewat variabel, bukan aturan ganda.
const N = KG + ' .erp-main .erp-body'
// Jaring [style*=] hanya di .erp-body.vkb-jaring (App.tsx: semua tab KECUALI Rencana). Kelas induk positif -> Chrome melewati
// aturan lebih awal (penyaring induk) di halaman tanpa kelas itu; Rencana memakai kelas vkb-* sendiri (T4). Diukur: 2007 baris 1297 -> 542 ms.
const NJ = KG + ' .erp-body.vkb-jaring' // spesifisitas SAMA dgn N lama (0,4,1): aturan T3 tetap di atas jaring
const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})` }
const latar = (hex: string[]) => ':is(' + hex.flatMap((h) => [`[style*="background: ${rgb(h)}"]`, `[style*="background-color: ${rgb(h)}"]`]).join(',') + ')'
const teks = (hex: string[]) => ':is(' + hex.flatMap((h) => [`[style^="color: ${rgb(h)}"]`, `[style*="; color: ${rgb(h)}"]`]).join(',') + ')'
const garis = (hex: string[]) => ':is(' + hex.flatMap((h) => ['border', 'border-top', 'border-bottom', 'border-left', 'border-right'].map((p) => `[style*="${p}: 1px solid ${rgb(h)}"]`)).join(',') + ')'
// [hex latar inventaris] -> [warna permukaan transparan, alpha]; status = warna status SAMA (--ks-* / biru turunan)
const PERMUKAAN: [string, string[], string, number][] = [
  ['putih', ['#ffffff', '#f8fafc', '#f1f5f9', '#f8f9fb'], '#fff', 7],                 // netral
  ['abu', ['#e2e8f0'], '#fff', 12],                                      // jalur bilah progres / pemisah
  ['slate', ['#94a3b8'], '#94a3b8', 16],                                   // tombol/chip nonaktif (raw_lama)
  ['biru', ['#eff6ff', '#eff3ff', '#dbeafe', '#eef2ff'], 'var(--vkb-biru-muda)', 16],
  ['ungu', ['#f5f3ff'], 'var(--vkb-ungu)', 16],
  ['merah', ['#fff1f2', '#fef2f2', '#fee2e2'], 'var(--ks-bahaya,#ff8f85)', 16],       // kartu kapasitas hari Minggu, kotak merah muda
  ['oranye', ['#fffbeb', '#fff7ed', '#ffedd5'], 'var(--ks-prog,#f2b45a)', 16],
  ['kuning', ['#fef3c7', '#fef9c3', '#fef3d6', '#fefce8'], 'var(--ks-penting,#f5cf4a)', 16],
  ['hijau', ['#f0fdf4', '#dcfce7'], 'var(--ks-done,#4cd07f)', 16],
]
// (#fef2f2 #fff7ed #374151 #7c3aed #b45309: muncul di inventaris ULANG sbg pasangan latar/teks yang tertinggal - ditambah)
// (Peninjau T2 + pindai statis kode: pasangan latar/teks di modal & banner kondisional yang tidak tampil saat
//  inventaris - #fee2e2 #ffedd5 #dcfce7 #fef9c3 #fef3d6 #fefce8 #f8f9fb / #6b7280 #1a1d23 #991b1b #92400e #c2410c #064e3b #1e3a8a #4f46e5 #854d0e #ca8a04; T3: #7f1d1d #78350f teks banner/keterangan Dashboard di span terpisah)
// [hex teks gelap inventaris] -> warna terang (kontras >= 4,5 diukur ulang oleh skrip inventaris)
const TEKS: [string, string[], string][] = [
  ['2', ['#64748b', '#6b7280'], 'var(--vkb-teks-2)'],
  ['3', ['#475569'], 'var(--vkb-teks-3)'],
  ['1', ['#1e293b', '#334155', '#374151', '#1a1d23'], 'var(--vkb-teks-1)'],
  ['merah', ['#dc2626', '#b91c1c', '#991b1b', '#7f1d1d'], 'var(--ks-bahaya,#ff8f85)'],
  ['oranye', ['#ea580c', '#d97706', '#92400e', '#c2410c', '#78350f'], 'var(--ks-prog,#f2b45a)'],
  ['hijau', ['#16a34a', '#064e3b'], 'var(--ks-done,#4cd07f)'],
  ['biru', ['#2563eb', '#1d4ed8', '#3b5bdb', '#1e3a8a'], 'var(--vkb-biru-teks)'],
  ['indigo', ['#6366f1', '#4f46e5'], 'var(--vkb-indigo-teks)'],
  ['ungu', ['#7c3aed'], 'var(--vkb-ungu-teks)'],
  ['kuning', ['#b45309', '#854d0e', '#ca8a04'], 'var(--ks-penting,#f5cf4a)'],
]
export const CSS_KACA_GELAP_ISI = `
${KG}{--vkb-teks-1:#eaf0ff;--vkb-teks-2:#aebde0;--vkb-teks-3:#cbd5e1;--vkb-biru-teks:#93c5fd;--vkb-indigo-teks:#a5b4fc;--vkb-ungu-teks:#c4b5fd;
  --vkb-ungu:#8b5cf6;--vkb-garis-isi:rgba(255,255,255,.12)}
/* tombol Gaya sendiri (gaya inline #eff6ff) */
${KG} .vkb-gaya{background:color-mix(in srgb,var(--vkb-biru-muda) 18%,transparent)!important;color:var(--vkb-biru-teks)!important;border-color:color-mix(in srgb,var(--vkb-biru-teks) 50%,transparent)!important}
${NJ} :is([style*="position: sticky"],[style*="position: absolute"],[style*="position: fixed"]){--vkb-dasar:var(--vkb-isi-pekat)}
${PERMUKAAN.map(([, hex, w, a]) => `${NJ} ${latar(hex)}{background:color-mix(in srgb,${w} ${a}%,var(--vkb-dasar,transparent))!important}`).join('\n')}
${NJ} ${garis(['#e2e8f0', '#f1f5f9'])}{border-color:var(--vkb-garis-isi)!important}
${TEKS.map(([, hex, w]) => `${NJ} ${teks(hex)}{color:${w}!important}`).join('\n')}
${NJ} ${latar(['#94a3b8'])}{color:var(--vkb-teks-3)!important}
/* Kelas utilitas (T4, Rencana - jaring mati di sana): vkb-l-<kategori> = latar, vkb-x-<kategori> = teks, vkb-g = garis, vkb-pekat =
   dasar pekat utk elemen fixed/sticky. Nilai dari tabel PERMUKAAN/TEKS yang SAMA dengan jaring (satu sumber). */
${N} .vkb-pekat{--vkb-dasar:var(--vkb-isi-pekat)}
${PERMUKAAN.map(([k, , w, a]) => `${N} .vkb-l-${k}{background:color-mix(in srgb,${w} ${a}%,var(--vkb-dasar,transparent))!important}`).join('\n')}
${N} .vkb-l-slate{color:var(--vkb-teks-3)!important}
${N} .vkb-g{border-color:var(--vkb-garis-isi)!important}
${TEKS.map(([k, , w]) => `${N} .vkb-x-${k}{color:${w}!important}`).join('\n')}
${N} .vkb-xp-belum{color:var(--vkb-teks-2)!important}
${N} .vkb-xp-todo{color:var(--vkb-biru-teks)!important}
${N} .vkb-xp-proses{color:var(--ks-prog,#f2b45a)!important}
${N} .vkb-xp-selesai{color:var(--ks-done,#4cd07f)!important}
/* komponen bersama (Primitives): teks berwarna apa pun diterangkan dari --vkb-w */
${N} .vkb-lencana,${N} .vkb-tombol-garis{color:color-mix(in srgb,var(--vkb-w) 50%,#fff)!important}
/* Rencana Harian: pil status pipeline & "Belum Dirilis" (kelas, spesifisitas di atas jaring) */
${N} .rhm-t .vkb-rh-pil.vkb-rh-belum{background:rgba(255,255,255,.07)!important;border-color:var(--vkb-garis-isi)!important;color:var(--vkb-teks-2)!important}
${N} .rhm-t .vkb-rh-pil.vkb-rh-todo{background:color-mix(in srgb,var(--vkb-biru-muda) 16%,transparent)!important;border-color:color-mix(in srgb,var(--vkb-biru-teks) 45%,transparent)!important;color:var(--vkb-biru-teks)!important}
${N} .rhm-t .vkb-rh-pil.vkb-rh-proses{background:color-mix(in srgb,var(--ks-prog,#f2b45a) 16%,transparent)!important;border-color:color-mix(in srgb,var(--ks-prog,#f2b45a) 45%,transparent)!important;color:var(--ks-prog,#f2b45a)!important}
${N} .rhm-t .vkb-rh-pil.vkb-rh-selesai{background:color-mix(in srgb,var(--ks-done,#4cd07f) 16%,transparent)!important;border-color:color-mix(in srgb,var(--ks-done,#4cd07f) 45%,transparent)!important;color:var(--ks-done,#4cd07f)!important}
`

/* (T2, keputusan user) tombol Gaya (.vkb-gaya) disembunyikan HANYA saat Klasik & layar < 800px - bilah atas sempit tidak
   meluber (main sudah luber 5px @700). Saat Kaca tombol tetap tampil. !important: tombol bergaya inline display:flex. */
export const CSS_GAYA_KLASIK = `@media (max-width:799px){html[data-gaya="klasik"] .vkb-gaya{display:none!important}}`

// Dipasang App.tsx HANYA saat gaya Kaca (T9-P P3).
export const CSS_KACA_BIRU = `
${K}{--vkb-biru-tua:#1e3a8a;--vkb-biru:#1d4ed8;--vkb-biru-muda:#3b82f6;--vkb-biru-2:#2563eb;
  --vkb-gradien:linear-gradient(135deg,#0b2259 0%,#1b55c0 55%,#2f7bea 100%);
  --vkb-sb:rgba(6,22,66,.55);--vkb-sb-pekat:#0c1f63;--vkb-garis:rgba(255,255,255,.18);
  /* pil aktif (menu & tab): acuan #4c98ff->#1b55c0; ujung terang digelapkan ke #3173dc (putih 4,55:1; #4c98ff 2,90:1) */
  --vkb-pil:linear-gradient(135deg,#3173dc,#1b55c0);--vkb-pil-pendar:0 0 14px rgba(76,152,255,.7);--vkb-pil-garis:rgba(255,255,255,.5);
  --vkb-atas:rgba(255,255,255,.86);--vkb-atas-pekat:#fff;--vkb-atas-garis:rgba(255,255,255,.7);
  /* T7 panel halaman yang belum dikonversi: gradien tipis. Contoh user (#f4f8ff .96 -> #deeaff .92) menurunkan latar efektif di ujung
     gelap bingkai dari L .835 ke .695 (#2563eb 4,36 -> 3,67) -> ujung dinaikkan minimal agar L >= panel lama di kedua ujung bingkai */
  --vkb-isi:linear-gradient(180deg,rgba(248,250,255,.97),rgba(238,243,255,.97));--vkb-isi-pekat:#f0f2f5;--vkb-isi-garis:rgba(255,255,255,.6);
  --vkb-cari:rgba(255,255,255,.7);--vkb-cari-garis:rgba(30,58,138,.22);--vkb-cari-teks:#0f172a;--vkb-cari-ph:#475569;
  --vkb-bayang:0 10px 30px rgba(15,23,42,.22);--vkb-pendar:var(--vkb-pil-pendar);
  --vkb-teks-sb:#fff;--vkb-teks-sb-2:rgba(255,255,255,.65);--vkb-fokus:#fff;--vkb-fokus-atas:#1d4ed8}
${KG}{--vkb-sb-pekat:#08133d;
  --vkb-atas:rgba(22,24,31,.84);--vkb-atas-pekat:#16181f;--vkb-atas-garis:rgba(255,255,255,.12);
  --vkb-isi:linear-gradient(180deg,rgba(15,17,23,.95),rgba(10,15,36,.95));--vkb-isi-pekat:#0f1117;--vkb-isi-garis:rgba(255,255,255,.12);
  --vkb-cari:rgba(34,37,54,.8);--vkb-cari-garis:rgba(255,255,255,.14);--vkb-cari-teks:#e2e8f0;--vkb-cari-ph:#94a3b8;
  --vkb-bayang:0 10px 30px rgba(0,0,0,.4);--vkb-fokus-atas:#93c5fd}

/* bingkai: gradien hanya di .erp-wrap (latar, bukan filter -> tidak membuat containing block) */
${K} .erp-wrap{background:var(--vkb-gradien);padding:8px;gap:8px}
${KG} .erp-wrap{background:linear-gradient(rgba(4,10,40,.6),rgba(4,10,40,.6)),var(--vkb-gradien)}

/* sidebar kaca (blur 14, sudut 18) */
${K} .erp-sb{height:auto;background:var(--vkb-sb);border:1px solid var(--vkb-garis);border-radius:18px;box-shadow:var(--vkb-bayang);
  -webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
${K} .erp-sb-head,${K} .erp-sb-foot{background:transparent;border-color:var(--vkb-garis)}
${K} .erp-nav-grp{color:var(--vkb-teks-sb-2)}
${KG} .erp-nav-grp{color:var(--vkb-teks-sb-2)!important}
${K} .erp-sb .erp-nav-item{color:var(--vkb-teks-sb);background:transparent;border-radius:999px;transition:background-color .12s}
${K} .erp-sb .erp-nav-item:hover{background:rgba(255,255,255,.14);color:var(--vkb-teks-sb)}
${K} .erp-sb .erp-nav-item.active{background:var(--vkb-pil);box-shadow:var(--vkb-pil-pendar);color:#fff;font-weight:600}
${K} .erp-sb .erp-nav-item:focus-visible{outline:2px solid var(--vkb-fokus);outline-offset:-2px}
${K} .erp-sb.col .erp-nav-item{width:40px;margin:2px auto;border-radius:12px}
${K} .erp-nav-badge{background:#dc2626;color:#fff}
${K} .erp-foot-av{border-radius:50%}
/* tooltip menu sidebar ciut: App.tsx menaruhnya di left 58px (lebar sidebar klasik); di kaca sidebar bergeser 8px (padding bingkai) */
${K} .erp-tooltip-el{margin-left:8px}
${K} .erp-foot-role{color:var(--vkb-teks-sb-2)}
${K} .erp-sb-foot button{color:var(--vkb-teks-sb-2)!important}
/* gelap: globalCss memberi semua <button> tanpa kelas "Btn" latar --bg-tertiary (spesifisitas 0,4,1) -> item menu jadi kotak
   abu. Pemilih di bawah (0,5,1) mengembalikan latar kaca. */
${KG} .erp-sb .erp-nav .erp-nav-item{background:transparent;color:var(--vkb-teks-sb)}
${KG} .erp-sb .erp-nav .erp-nav-item:hover{background:rgba(255,255,255,.14)}
${KG} .erp-sb .erp-nav .erp-nav-item.active{background:var(--vkb-pil);color:#fff}
${KG} .erp-sb .erp-sb-foot button{background:transparent}

/* area kanan: .erp-main transparan (gelap globalCss: #0f1117!important) */
${K} .erp-main{background:transparent;gap:8px}
${KG} .erp-main{background:transparent!important}

/* bilah atas: kaca terang; blur di ::before (lihat kepala berkas) */
/* T5/T6: desktop = kaca biru gelap; cari putih .14 (acuan), placeholder .92 (acuan .85 = 4,31:1 di ujung terang gradien).
   Mobile tetap pekat terang: variabel hanya di KD. Fallback pekat = biru tua. */
${KD}{--vkb-atas:rgba(15,40,120,.5);--vkb-atas-pekat:#1e3a8a;--vkb-atas-garis:rgba(255,255,255,.16);
  --vkb-cari:rgba(255,255,255,.14);--vkb-cari-garis:rgba(255,255,255,.28);--vkb-cari-teks:#fff;--vkb-cari-ph:rgba(255,255,255,.92);--vkb-fokus-atas:#fff}
${KG}:not([data-mobile="1"]){--vkb-atas:rgba(8,16,52,.55);--vkb-atas-pekat:#0c1640;--vkb-atas-garis:rgba(255,255,255,.12)}
/* T6 tombol bulat (gaya INLINE -> !important): terang = putih .9 ikon #1b2437 (acuan); gelap = putih .12 ikon #eaf0ff (acuan).
   Arti tombol aktif tetap: push aktif hijau; pilihan tampilan/Gaya = cincin biru #4c98ff (acuan .ci.act, lewat box-shadow:
   outline dipakai fokus). */
${KD} .erp-topbar .erp-toggle,${KD} .erp-topbar .erp-topbar-right>button,${KD} .erp-topbar .erp-bell{background:rgba(255,255,255,.9)!important;border:1px solid rgba(255,255,255,.95)!important;color:#1b2437!important}
${KD} .erp-topbar .erp-toggle:hover,${KD} .erp-topbar .erp-topbar-right>button:hover,${KD} .erp-topbar .erp-bell:hover{background:#fff!important}
${KD} .erp-topbar .erp-topbar-right>button[style*="rgb(22, 163, 74)"]{background:#dcfce7!important;border-color:#16a34a!important;color:#15803d!important}
${KD} .erp-topbar .erp-topbar-right>button[style*="border: 1px solid rgb(37, 99, 235)"]{background:#fff!important;border-color:#fff!important;color:#1d4ed8!important;box-shadow:0 0 0 2px #4c98ff}
${KD} .erp-topbar .erp-topbar-right>button[style*="rgb(22, 163, 74)"]:hover{background:#bbf7d0!important}
${KD} .erp-topbar .erp-topbar-right>button[style*="border: 1px solid rgb(37, 99, 235)"]:hover{background:#eff6ff!important}
${KD} .erp-topbar .erp-topbar-right>span{background:rgba(255,255,255,.9)!important;color:#1b2437!important}
${KG}:not([data-mobile="1"]) .erp-topbar :is(.erp-toggle,.erp-topbar-right>button,.erp-bell){background:rgba(255,255,255,.12)!important;border:1px solid rgba(255,255,255,.26)!important;color:#eaf0ff!important}
${KG}:not([data-mobile="1"]) .erp-topbar :is(.erp-toggle,.erp-topbar-right>button,.erp-bell):hover{background:rgba(255,255,255,.22)!important}
${KG}:not([data-mobile="1"]) .erp-topbar .erp-topbar-right>button[style*="rgb(22, 163, 74)"]{background:rgba(74,222,128,.22)!important;border-color:#86efac!important;color:#dcfce7!important}
${KG}:not([data-mobile="1"]) .erp-topbar .erp-topbar-right>button[style*="border: 1px solid rgb(37, 99, 235)"]{background:rgba(147,197,253,.30)!important;border-color:#bfdbfe!important;color:#fff!important;box-shadow:0 0 0 2px #4c98ff}
${KG}:not([data-mobile="1"]) .erp-topbar .erp-topbar-right>button[style*="rgb(22, 163, 74)"]:hover{background:rgba(74,222,128,.34)!important}
${KG}:not([data-mobile="1"]) .erp-topbar .erp-topbar-right>button[style*="border: 1px solid rgb(37, 99, 235)"]:hover{background:rgba(147,197,253,.42)!important}
${KG}:not([data-mobile="1"]) .erp-topbar .erp-topbar-right>span{background:rgba(255,255,255,.14)!important;color:#eaf0ff!important}
${K} .erp-topbar{position:relative;height:44px;background:var(--vkb-atas);border:1px solid var(--vkb-atas-garis);border-radius:18px;box-shadow:var(--vkb-bayang)}
${KG} .erp-topbar{background:var(--vkb-atas)!important;border-color:var(--vkb-atas-garis)!important}
${K} .erp-topbar::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;pointer-events:none;
  -webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
${K} .erp-search{min-width:0;height:32px;border-radius:999px;background:var(--vkb-cari);border-color:var(--vkb-cari-garis);color:var(--vkb-cari-teks)}
${KG} .erp-search{background:var(--vkb-cari)!important;border-color:var(--vkb-cari-garis)!important;color:var(--vkb-cari-teks)!important}
${K} .erp-search::placeholder{color:var(--vkb-cari-ph)}
${K} .erp-toggle,${K} .erp-topbar-right>button,${K} .erp-topbar .erp-bell{border-radius:50%!important}
${KD} .erp-toggle,${KD} .erp-topbar-right>button,${KD} .erp-topbar .erp-bell{width:32px!important;height:32px!important}
${KD} .erp-topbar .erp-foot-av{width:32px;height:32px;min-width:32px}
/* T6-C: HP sempit - Kaca menambah tombol Gaya (42px) -> bilah atas luber 79px (main 33px). Chip peran "Admin" disembunyikan di
   bilah atas HP < 400px (peran tetap tampil di kaki sidebar laci: .erp-foot-role). Avatar 32px hanya desktop (HP = 28px seperti main). */
@media (max-width:399px){${KM} .erp-topbar .erp-topbar-right>span{display:none!important}}
${K} .erp-topbar button:focus-visible,${K} .erp-topbar .erp-search:focus-visible{outline:2px solid var(--vkb-fokus-atas);outline-offset:2px}

/* isi: panel terang tanpa blur (gelap: panel gelap) agar halaman yang belum disentuh tetap terbaca */
${K} .erp-body{background:var(--vkb-isi);border:1px solid var(--vkb-isi-garis);border-radius:18px;box-shadow:var(--vkb-bayang)}

/* ===== T3 HALAMAN: DASHBOARD (kelas vkb- di Dashboard.tsx; Klasik tidak terpengaruh) =====
   Awalan D/DG (.erp-main .erp-body) + >= 2 kelas -> spesifisitas di atas jaring T2 (0,5,1), sehingga warna status
   kartu/tab/tabel/chip di bawah tidak ditimpa jaring. !important hanya karena elemen bergaya inline.
   Status = kelas dari statusWo() Dashboard (selesai/terlambat/mendesak/ontrack) -> --vkb-s; warna dari --ks-*
   (fallback = nilai token terang/gelap tokenKartuStatus) & biru turunan --vkb-*. Arti warna tetap. */
${D} .vkb-st-selesai{--vkb-s:var(--ks-done,#117238)}
${D} .vkb-st-terlambat{--vkb-s:var(--ks-bahaya,#b42318)}
${D} .vkb-st-mendesak{--vkb-s:var(--ks-prog,#9a5500)}
${D} .vkb-st-ontrack{--vkb-s:var(--ks-done,#117238)}
${DG} .vkb-st-selesai{--vkb-s:var(--ks-done,#4cd07f)}
${DG} .vkb-st-terlambat{--vkb-s:var(--ks-bahaya,#ff8f85)}
${DG} .vkb-st-mendesak{--vkb-s:var(--ks-prog,#f2b45a)}
${DG} .vkb-st-ontrack{--vkb-s:var(--ks-done,#4cd07f)}
/* kartu kaca: TANPA blur & TANPA transform (kartu tabel berisi AutoFilter Rekap Tahunan = position:fixed) */
/* T7 MATERIAL "KACA BERGRADIEN" - SATU definisi, dipakai ulang semua kontainer (kartu, wadah tab, kartu statistik, bilah filter,
   kartu Rencana) & ubin/chip di dalamnya. Gradien HANYA di kontainer (bukan per baris tabel: 2007 baris).
   T8: nilai pratinjau dipakai apa adanya (terang #fff .95 -> #e2eeff .84, ubin .70; gelap rgba(26,56,138,.82) -> rgba(8,22,66,.74));
   kontras diperbaiki lewat WARNA TEKS di dalam kartu (blok "T8 teks" di bawah), bukan lewat opasitas permukaan.
   --vkb-kaca-luar = bayangan luar saja (pembungkus yang dimulai pita proses: kilau inset tidak menimpa pita). */
${K}{--vkb-kaca:linear-gradient(160deg,rgba(255,255,255,.95) 0%,rgba(226,238,255,.84) 100%);--vkb-kaca-garis:rgba(255,255,255,.75);
  --vkb-kaca-luar:0 10px 28px rgba(5,18,56,.32);--vkb-kaca-bayang:var(--vkb-kaca-luar),inset 0 1px 0 rgba(255,255,255,.95);
  --vkb-kaca-bayang-2:0 14px 34px rgba(5,18,56,.4),inset 0 1px 0 rgba(255,255,255,.95);--vkb-tab-garis:rgba(15,23,42,.12);
  --vkb-ubin:rgba(255,255,255,.7);--vkb-ubin-garis:rgba(255,255,255,.95);--vkb-ubin-bayang:inset 0 1px 0 rgba(255,255,255,.9),0 2px 6px rgba(27,85,192,.12)}
${KG}{--vkb-kaca:linear-gradient(160deg,rgba(26,56,138,.82) 0%,rgba(8,22,66,.74) 100%);--vkb-kaca-garis:rgba(255,255,255,.2);
  --vkb-kaca-luar:0 10px 28px rgba(0,0,0,.4);--vkb-kaca-bayang:var(--vkb-kaca-luar),inset 0 1px 0 rgba(255,255,255,.16);
  --vkb-kaca-bayang-2:0 14px 34px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.16);--vkb-tab-garis:rgba(255,255,255,.14);
  --vkb-ubin:rgba(255,255,255,.07);--vkb-ubin-garis:rgba(255,255,255,.18);--vkb-ubin-bayang:none}
${D} .vkb-kaca.vkb-kaca,${DG} .vkb-kaca.vkb-kaca{background:var(--vkb-kaca)!important;border-color:var(--vkb-kaca-garis)!important;border-radius:18px!important;
  box-shadow:var(--vkb-kaca-bayang);transition:box-shadow .15s}
${D} .vkb-kaca.vkb-kaca:hover{box-shadow:var(--vkb-kaca-bayang-2)}
/* efek terangkat: WHITELIST = kartu statistik Dashboard saja (isi: angka, label, bilah; tanpa keturunan position:fixed) */
${D} .vkb-kaca.vkb-stat{transition:box-shadow .15s,transform .15s}
@media (hover:hover){${D} .vkb-kaca.vkb-stat:hover{transform:translateY(-2px)}}
/* tab: pil; aktif = gradien biru berpendar; tidak aktif = pil putih tegas teks gelap (gelap: pil terang tipis) */
${D} .vt-tabbar.vkb-tabpil,${DG} .vt-tabbar.vkb-tabpil{gap:6px;overflow-x:auto;scrollbar-width:thin;padding:8px 10px!important;background:transparent!important;border-bottom-color:var(--vkb-tab-garis)!important}
${D} .vkb-tabpil .vkb-tab{margin-bottom:0!important;border:1px solid var(--vkb-tab-garis)!important;border-radius:999px;padding:6px 14px!important;
  background:#fff;color:#1e293b!important;white-space:nowrap;flex:none}
${DG} .vkb-tabpil .vkb-tab{background:rgba(255,255,255,.08);color:var(--vkb-teks-1,#e2e8f0)!important}
${D} .vkb-tabpil .vkb-tab:hover{border-color:var(--vkb-biru-muda)!important}
${D} .vkb-tabpil .vkb-tab[data-tab-aktif="1"],${DG} .vkb-tabpil .vkb-tab[data-tab-aktif="1"]{background:var(--vkb-pil);
  color:#fff!important;border-color:transparent!important;box-shadow:var(--vkb-pendar)}
/* tabel: kepala biru tua; baris diwarnai status YANG SUDAH ADA + garis kiri 4px (box-shadow inset: tanpa geser lebar) */
${D} .vkb-tabel.vkb-tabel th,${DG} .vkb-tabel.vkb-tabel th{background:var(--vkb-biru-tua)!important;color:#fff!important;border-bottom-color:transparent!important}
/* tint baris: terang 2% (teks #64748b/#dc2626 tetap >= 4,5:1 di atasnya, diukur; 6% menurunkannya ke 4,3, 3% ke 4,49), gelap 6% */
${D} .vkb-tabel .vkb-baris>td{background:color-mix(in srgb,var(--vkb-s) 2%,transparent)!important}
${DG} .vkb-tabel .vkb-baris>td{background:color-mix(in srgb,var(--vkb-s) 6%,transparent)!important}
${D} .vkb-tabel .vkb-baris>td:first-child,${DG} .vkb-tabel .vkb-baris>td:first-child{box-shadow:inset 4px 0 0 var(--vkb-s)}
${DG} .vkb-tabel .vkb-baris>td{border-bottom-color:rgba(255,255,255,.06)!important}
/* chip status: berborder & lebih pekat (warna & arti tetap: On Track hijau seperti Klasik, sama dgn garis baris) */
${D} .vkb-chip.vkb-chip[class*="vkb-st-"]{border:1px solid color-mix(in srgb,var(--vkb-s) 45%,transparent);background:color-mix(in srgb,var(--vkb-s) 14%,#fff)!important;color:var(--vkb-s)!important}
${DG} .vkb-chip.vkb-chip[class*="vkb-st-"]{background:color-mix(in srgb,var(--vkb-s) 20%,transparent)!important}
/* banner peringatan: tetap amber/merah, garis kiri tebal */
${D} .vkb-banner[class*="vkb-st-"],${DG} .vkb-banner[class*="vkb-st-"]{border-left:4px solid var(--vkb-s)!important;border-radius:12px!important}
${DG} .vkb-banner[class*="vkb-st-"]{border-top-color:color-mix(in srgb,var(--vkb-s) 35%,transparent)!important;border-right-color:color-mix(in srgb,var(--vkb-s) 35%,transparent)!important;
  border-bottom-color:color-mix(in srgb,var(--vkb-s) 35%,transparent)!important}
/* AA (sudah kurang di main; hanya Kaca): teks #dc2626/#d97706 di banner -> warna status pekat; label #94a3b8 kartu statistik */
${K}{--vkb-label:#5b6578}
${KG}{--vkb-label:var(--vkb-teks-2,#a3aec0)}
${D} .vkb-banner.vkb-banner :is([style*="color: rgb(220, 38, 38)"],[style*="color: rgb(217, 119, 6)"]){color:var(--vkb-s)!important}
${D} .vkb-stat.vkb-stat [style*="color: rgb(148, 163, 184)"]{color:var(--vkb-label)!important}
${DG} .vkb-kaca .vkb-judul{color:var(--vkb-teks-1,#e2e8f0)!important}

/* mobile: blur mati, sidebar laci & bilah atas pekat, isi penuh */
${KM} .erp-wrap{padding:0;gap:0}
${KM} .erp-sb{background:var(--vkb-sb-pekat);border:0;border-radius:0 18px 18px 0;box-shadow:4px 0 24px rgba(0,0,0,.25);-webkit-backdrop-filter:none;backdrop-filter:none}
${KM} .erp-main{gap:0}
${KM} .erp-topbar{height:52px;background:var(--vkb-atas-pekat);border-width:0 0 1px;border-color:var(--border-color,#e2e8f0);border-radius:0;box-shadow:none}
${KG}[data-mobile="1"] .erp-topbar{background:var(--vkb-atas-pekat)!important;border-color:var(--border-color)!important}
${KM} .erp-topbar::before{display:none}
${KM} .erp-search{height:36px}
${KM} .erp-body{border:0;border-radius:0;box-shadow:none;background:var(--vkb-isi-pekat)}

/* fallback: transparansi dikurangi / backdrop-filter tidak didukung -> permukaan pekat */
@media (prefers-reduced-transparency:reduce){
  ${K} .erp-sb{background:var(--vkb-sb-pekat);-webkit-backdrop-filter:none;backdrop-filter:none}
  ${K} .erp-topbar{background:var(--vkb-atas-pekat)}
  ${KG} .erp-topbar{background:var(--vkb-atas-pekat)!important}
  ${K} .erp-topbar::before{display:none}
  ${K} .erp-body{background:var(--vkb-isi-pekat)}
}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){
  ${K} .erp-sb{background:var(--vkb-sb-pekat)}
  ${K} .erp-topbar{background:var(--vkb-atas-pekat)}
  ${KG} .erp-topbar{background:var(--vkb-atas-pekat)!important}
}
/* ===== T4 HALAMAN: RENCANA HARIAN (kelas vkb- di RencanaHarian.tsx; Klasik tidak terpengaruh) =====
   Status baris = kategori kolom Status (kategoriStatusHarian / statusNpYm, warna SAMA dgn chip-nya): selesai hijau, sedang/timer
   kuning, belum merah, tidak dikerjakan & belum dirilis netral. Garis kiri 4px = inset box-shadow (lebar kolom tetap).
   Kartu kaca TANPA blur & TANPA transform (popover filter = position:fixed). Th sticky tetap pekat (#1e3a8a inline). */
${D} .vkb-rh .vkb-rhs-SELESAI{--vkb-s:var(--ks-done,#117238)}
${D} .vkb-rh :is(.vkb-rhs-SEDANG,.vkb-rhs-TIMER){--vkb-s:var(--ks-penting,#8a5a00)}
${D} .vkb-rh .vkb-rhs-BELUM{--vkb-s:var(--ks-bahaya,#b42318)}
${D} .vkb-rh :is(.vkb-rhs-TIDAK_DIKERJAKAN,.vkb-rhs-BELUM_DIRILIS){--vkb-s:#475569}
${DG} .vkb-rh .vkb-rhs-SELESAI{--vkb-s:var(--ks-done,#4cd07f)}
${DG} .vkb-rh :is(.vkb-rhs-SEDANG,.vkb-rhs-TIMER){--vkb-s:var(--ks-penting,#f5cf4a)}
${DG} .vkb-rh .vkb-rhs-BELUM{--vkb-s:var(--ks-bahaya,#ff8f85)}
${DG} .vkb-rh :is(.vkb-rhs-TIDAK_DIKERJAKAN,.vkb-rhs-BELUM_DIRILIS){--vkb-s:var(--vkb-teks-2,#a3aec0)}
${D} .rhm-t .vkb-baris>td:first-child{box-shadow:inset 4px 0 0 var(--vkb-s)}
/* mobile: tr = kartu flex (CSS_RHM, border 1px) - inset shadow tr tertutup latar td opak di terang -> border-left tr */
${KM} .erp-main .erp-body .rhm-t .vkb-baris{border-left:4px solid var(--vkb-s)!important}
${KM} .erp-main .erp-body .rhm-t .vkb-baris>td:first-child{box-shadow:none}
/* gelap: sel transparan (bukan #1a1d27 pekat dari globalCss), baris dirilis hijau tipis (arti latar #f0fdf4 Klasik tetap) */
${DG} .rhm-t .vkb-baris>td{background:color-mix(in srgb,#fff 4%,transparent)!important;border-color:var(--vkb-garis-isi)!important}
${DG} .rhm-t .vkb-rh-rilis>td{background:color-mix(in srgb,var(--ks-done,#4cd07f) 9%,transparent)!important}
/* chip Status pekat: border + tint lebih kuat; warna dari --vkb-s baris (arti tetap) */
${D} .rhm-t .vkb-chip.vkb-chip{border:1px solid color-mix(in srgb,var(--vkb-s) 45%,transparent)!important;background:color-mix(in srgb,var(--vkb-s) 14%,#fff)!important;color:var(--vkb-s)!important}
${DG} .rhm-t .vkb-chip.vkb-chip{background:color-mix(in srgb,var(--vkb-s) 14%,transparent)!important}
/* kartu kaca per proses: bayangan + sudut; pita proses (rhm-judul) TIDAK diubah warnanya */
${D} .vkb-rh .vkb-rh-kartu{border-radius:14px;box-shadow:var(--vkb-kaca-bayang)}
${D} .vkb-rh .vkb-rh-kartu>.rhm-judul{border-radius:14px 14px 0 0!important}
${D} .vkb-rh .vkb-kaca-rh.vkb-kaca-rh{background:var(--vkb-kaca)!important;border-color:var(--vkb-kaca-garis)!important;border-radius:0 0 14px 14px!important}
/* ===== T5 DASHBOARD "TAMPIL PENUH" (.erp-body.vkb-penuh hanya saat tab Dashboard & - T6 - Rencana Harian; halaman lain tetap berpanel) =====
   Kartu = kaca terang semi-transparan (.9), radius 18, bayangan lembut, TANPA blur & TANPA transform pada pembungkus
   (AutoFilter Rekap Tahunan = position:fixed). Warna status/proses tidak berubah arti. Bentuk/warna saja: struktur tetap. */
/* (T7: material kaca dari token K/KG di atas - tidak ditimpa di sini) */
${K} .erp-main .erp-body.vkb-penuh{background:transparent;border-color:transparent;box-shadow:none}
/* teks "Memuat..." (TabFallback) berdiri langsung di atas gradien */
${P}>div>div[style*="color: rgb(148, 163, 184)"]:only-child{color:#e2e8f0!important}
/* kartu statistik: lebih lapang, batang progres lebih tebal (warna tetap); angka lebih besar di desktop */
${PD} .vkb-kaca.vkb-stat{padding:16px 18px!important}
${P} .vkb-stat>div:last-child{height:6px!important}
/* T6 angka kartu statistik = warna acuan (teks besar 22-28px tebal: syarat 3:1 di atas kaca .92 + ujung gradien). Hijau #16a34a (2,82)
   -> #169d48, amber #d97706 (2,73) -> #d16f07 (digelapkan minimal; T7 #169745 / #ca6907; T8 kaca .84: #13823b / #ae5a06, 3,07:1; merah #dc2626 3,02 tetap); biru #2563eb (T8: 3,23) & merah #dc2626 tetap. Label #5b6578 (5,03).
   Gelap: #7fb3ff #6ee7a0 #ffc26b #ff8d92 (acuan). Arti warna tetap; Klasik tidak disentuh. */
${PT} .vkb-stat>div:first-child:is([style*="color: rgb(16, 185, 129)"],[style*="color: rgb(22, 163, 74)"]){color:#13823b!important}
${PT} .vkb-stat>div:first-child[style*="color: rgb(217, 119, 6)"]{color:#ae5a06!important}
${PG} .vkb-stat>div:first-child[style*="color: rgb(37, 99, 235)"]{color:#7fb3ff!important}
${PG} .vkb-stat>div:first-child:is([style*="color: rgb(16, 185, 129)"],[style*="color: rgb(22, 163, 74)"]){color:#6ee7a0!important}
${PG} .vkb-stat>div:first-child[style*="color: rgb(217, 119, 6)"]{color:#ffc26b!important}
${PG} .vkb-stat>div:first-child[style*="color: rgb(220, 38, 38)"]{color:#ff8d92!important}
${PD} .vkb-stat>div:first-child{font-size:28px!important}
/* pembungkus tab+isi (satu elemen di Dashboard.tsx) dilepas: baris tab & isi jadi kartu terpisah di atas gradien */
${P} .vkb-kaca:has(>.vkb-tabpil){background:transparent!important;border-color:transparent!important;box-shadow:none!important;overflow:visible!important;border-radius:0!important}
${P} .vkb-tabpil.vkb-tabpil{background:var(--vkb-kaca)!important;border:1px solid var(--vkb-kaca-garis)!important;border-radius:18px;box-shadow:var(--vkb-kaca-bayang);padding:8px!important;gap:4px}
${P} .vkb-tabpil .vkb-tab:not([data-tab-aktif="1"]){background:transparent;border-color:transparent!important;color:#475569!important}
${P} .vkb-tabpil .vkb-tab:not([data-tab-aktif="1"]):hover{background:rgba(120,140,200,.16)}
${PG} .vkb-tabpil .vkb-tab:not([data-tab-aktif="1"]){color:var(--vkb-teks-1,#e2e8f0)!important}
${PG} .vkb-tabpil .vkb-tab:not([data-tab-aktif="1"]):hover{background:rgba(255,255,255,.08)}
${P} .vkb-tabpil .vkb-tab[data-tab-aktif="1"]{box-shadow:var(--vkb-pil-pendar);border-color:var(--vkb-pil-garis)!important}
${P} .vkb-kaca:has(>.vkb-tabpil)>:not(.vkb-tabpil){background:var(--vkb-kaca)!important}
${P} .vkb-kaca:has(>.vkb-tabpil)>.vkb-tabpil+*{margin-top:10px;border-radius:18px 18px 0 0}
${P} .vkb-kaca:has(>.vkb-tabpil)>:last-child:not(.vkb-tabpil){border-radius:0 0 18px 18px;box-shadow:0 12px 22px -8px rgba(15,23,42,.22)} /* sebar negatif: tidak memanjat ke kepala kartu WO/Peringatan */
${P} .vkb-kaca:has(>.vkb-tabpil)>.vkb-tabpil+:last-child{border-radius:18px}
/* terang: sel tabel WO/Peringatan di atas putih PEKAT (kaca .9 menurunkan #64748b/#2563eb ke 3,9-4,5; diukur) - tint status 2% tetap */
${PT} .vkb-tabel .vkb-baris>td{background:color-mix(in srgb,var(--vkb-s) 2%,#fff)!important}
/* T6 banner (acuan): tint status .16 (gelap .18), garis 1px status .55, bilah kiri 5px status, radius 12; chip putih .9 radius 8.
   Terang: tint .16 langsung di atas gradien = teks putih 3,91:1 di ujung terang -> di bawah tint dipasang tirai #0b2259 .48
   (alpha minimal agar #ffd58a/#fecaca/putih >= 4,5 di ujung terang). Teks lebih terang dari acuan (#8a4b00) - disetujui user T5.
   Merah (Terlambat) = analog amber dgn warna status merah. @media screen: saat cetak banner kembali ke gaya T3. */
@media screen{
${P} .vkb-st-terlambat{--vkb-s2:#fecaca;--vkb-tint:#dc2626;--vkb-bilah:#dc2626;--vkb-chip-fg:#b91c1c}
${P} .vkb-st-mendesak{--vkb-s2:#ffd58a;--vkb-tint:#f5a623;--vkb-bilah:#d97706;--vkb-chip-fg:#8a4b00}
${P} .vkb-banner.vkb-banner{background:linear-gradient(color-mix(in srgb,var(--vkb-tint) 16%,transparent),color-mix(in srgb,var(--vkb-tint) 16%,transparent)),rgba(11,34,89,.48)!important;
  border:1px solid color-mix(in srgb,var(--vkb-bilah) 55%,transparent)!important;border-left:5px solid var(--vkb-bilah)!important;border-radius:12px!important;padding:10px 14px!important}
${PG} .vkb-banner.vkb-banner{background:color-mix(in srgb,var(--vkb-tint) 18%,transparent)!important}
${P} .vkb-banner.vkb-banner>span:nth-child(-n+2){color:var(--vkb-s2)!important}
${P} .vkb-banner.vkb-banner>span:nth-child(3){color:rgba(255,255,255,.92)!important}
${P} .vkb-banner.vkb-banner>span:last-child{background:rgba(255,255,255,.9)!important;color:var(--vkb-chip-fg)!important;border-color:color-mix(in srgb,var(--vkb-bilah) 55%,transparent)!important;border-radius:8px!important;padding:3px 12px!important;font-size:11px!important}
/* gelap: chip putih .12 (acuan --pill gelap), teks status terang (acuan #ffd58a; chip acuan #8a4b00 di atas .12 tak terbaca) */
${PG} .vkb-banner.vkb-banner>span:last-child{background:rgba(255,255,255,.12)!important;color:var(--vkb-s2)!important;border-color:rgba(255,255,255,.26)!important}
}
/* Rekap Tahunan (kelas rkt-*): pembungkus biru dilepas (kartu isi = kaca), bilah filter & kartu angka = kartu putih bulat */
${P} .rkt-latar{background:transparent;border-color:transparent;margin:0;padding:4px 0 12px}
/* T7: bilah filter & panel grafik = kontainer kaca; kartu angka = ubin; wadah tabel tetap pekat (kepala tabel) */
/* T8: panel Rekap berada DI DALAM kartu kaca (isi tab) -> datar (ubin), bukan gradien kedua */
${P} .rkt-panel{background:var(--vkb-ubin);border-color:var(--vkb-ubin-garis);border-radius:18px;box-shadow:var(--vkb-ubin-bayang)}
${P} .rkt-tabel-wadah.rkt-panel{background:var(--card-bg,#fff);box-shadow:var(--vkb-kaca-luar)}
${P} .rkt-kotak{background:var(--vkb-ubin);border-radius:18px;box-shadow:var(--vkb-ubin-bayang)}
${P} .rkt-kotak:not(.rkt-kuning){border-color:var(--vkb-ubin-garis)}
${P} .rkt-kotak.rktKotakBtn:hover{border-color:var(--ks-done)} /* hover kartu Terpacking (rktKotakBtn) tetap */
${PG} .rkt-tabel-wadah.rkt-panel{border-color:var(--vkb-kaca-garis)}
${P} .rkt-tabel-wadah.rkt-panel{border-radius:14px}
${P} .rkt-kendali.rkt-panel{padding:10px 16px}
${PD} .rkt-kotak{padding:14px 16px}
${PD} .rkt-ikon{width:40px;height:40px}
${P} .rkt-ikon{border-radius:12px}
/* T6 ubin ikon (acuan): tint transparan; warna ikon tetap (data-warna) */
${P} .rkt-kotak[data-warna="biru"]{--rkt-ikon-bg:rgba(37,99,235,.16)}
${P} .rkt-kotak[data-warna="hijau"]{--rkt-ikon-bg:rgba(22,163,74,.18)}
${P} .rkt-kotak[data-warna="abu"]{--rkt-ikon-bg:rgba(120,130,150,.18)}
${P} .rkt-kotak[data-warna="kuning"]{--rkt-ikon-bg:rgba(245,166,35,.22)}
${PD} .rkt-kotak .rkt-angka{font-size:24px}
/* T6 tombol hijau (acuan #1faf63->#0e7c43 + pendar, radius 8): ujung terang digelapkan ke #12884b (putih 4,52:1; #1faf63 2,85:1) */
${P} .rktUnduhBtn:not(:disabled){background:#12884b linear-gradient(135deg,#12884b,#0e7c43);border-color:#0e7c43;border-radius:8px;box-shadow:0 0 12px rgba(31,175,99,.45)}
/* chip (acuan): biru tint .16 garis .35 - teks tetap --rkt-biru #1d4ed8 (acuan #2563eb di atas tint = 4,13:1); amber tint .22 garis .5 teks #8a4b00 */
${P} .rkt-lencana-netral{border-radius:999px;background:rgba(37,99,235,.16);border:1px solid rgba(37,99,235,.35);padding:1px 9px}
${PT} .rkt-lencana-kecil{color:#8a4b00}
${P} .rkt-lencana-kecil{border-radius:999px;background:rgba(245,166,35,.22);border:1px solid rgba(217,119,6,.5);padding:1px 9px}
${P} .rkt-waspada{border-color:rgba(217,119,6,.55);border-left:5px solid #d97706;border-radius:12px}
/* batang (acuan): semua gradien #5aa6ff->#1b55c0 + pendar; terpilih = garis #ffd23f (+ sorot kolom & label bulan tebal yang sudah ada) */
${P} .rktBatangBtn .rkt-batang{background:linear-gradient(180deg,#5aa6ff,#1b55c0);box-shadow:0 0 10px rgba(76,152,255,.55)}
${P} .rktBatangBtn[data-aktif="1"] .rkt-batang{outline:2px solid #ffd23f;outline-offset:1px}
${P} .rkt-batang{width:min(28px,75%);border-radius:6px 6px 0 0}
/* Kalender gelap: sel kosong di luar bulan (#fafafa, tidak ada di jaring T2) - sudah putih sebelum T5; Dashboard + 9 tab T9-A (tidak ada #fafafa di 9 tab itu, dicek 17 Des 2026) */
/* T9-P (P2): kelas .vkb-l-fa (KalenderTab sel kosong) menggantikan pemilih atribut latar #fafafa yang diuji di SETIAP elemen tab
   tampil penuh (Rencana 2007 baris). Bobot sama (0,1,0). Sel Rencana "digeser" (#fafafa inline) tidak perlu: aturan .rhm-t .vkb-baris>td
   (bobot lebih tinggi) selalu menang di sana. */
${PG} .vkb-l-fa{background:color-mix(in srgb,#fff 4%,transparent)!important}
/* Aktivitas Panel: kartu panel bulat. box-shadow TIDAK disentuh: strip status 5px kartu = inset box-shadow (AktivitasPanelTab .akp-kartu.n-*) */
${P} .akp-kartu{border-radius:18px}
/* ===== T6-B RENCANA HARIAN "TAMPIL PENUH" (App.tsx: .erp-body.vkb-penuh.vkb-penuh-rh hanya saat tab Rencana Harian) =====
   Jaring atribut T2 tetap MATI di Rencana (tanpa vkb-jaring) - kelas vkb-* T4 dipakai ulang. Kartu = kaca .92 (gelap navy .74)
   TANPA blur & TANPA transform pada pembungkus (popover filter kolom & modal = position:fixed di dalam .vkb-rh). Pita proses
   (rhm-judul), warna status, kepala tabel pekat (#1e3a8a inline, sticky) TIDAK diubah. Hanya bentuk/latar; struktur tetap. */
/* sub-tab Rencana Harian | Komponen Tambahan: wadah kaca, pil aktif bergradien (aktif = tombol TANPA kelas vkb-l-putih) */
${P} .vkb-rh-subtab{background:var(--vkb-kaca);border:1px solid var(--vkb-kaca-garis);border-radius:18px;box-shadow:var(--vkb-kaca-bayang);padding:6px;gap:4px!important;flex-wrap:wrap}
${P} .vkb-rh-subtab>button{border-radius:999px!important;border-color:transparent!important;min-height:34px}
${P} .vkb-rh-subtab>button.vkb-l-putih{background:transparent!important;color:#475569!important}
${P} .vkb-rh-subtab>button.vkb-l-putih:hover{background:rgba(120,140,200,.16)!important}
${PG} .vkb-rh-subtab>button.vkb-l-putih{color:var(--vkb-teks-1)!important}
${PG} .vkb-rh-subtab>button.vkb-l-putih:hover{background:rgba(255,255,255,.08)!important}
${P} .vkb-rh-subtab>button:not(.vkb-l-putih){background:var(--vkb-pil)!important;color:#fff!important;border-color:var(--vkb-pil-garis)!important;box-shadow:var(--vkb-pil-pendar)}
${P} .vkb-rh-subtab>button:focus-visible{outline:2px solid #1d4ed8;outline-offset:2px}
${PG} .vkb-rh-subtab>button:focus-visible{outline-color:#93c5fd}
/* kartu navigasi hari, baris chip proses/status, kosong: kaca */
${P} .vkb-rh>.erp-card,${P} .vkb-rh-home>:nth-child(3)>.erp-card,${P} .vkb-rh-home>.erp-card:nth-child(3){background:var(--vkb-kaca)!important;border-color:var(--vkb-kaca-garis)!important;border-radius:18px!important;box-shadow:var(--vkb-kaca-bayang)!important}
/* tombol garis ◀ ▶ kartu navigasi (#2563eb: 4,42:1 di kaca .92 + ujung gelap gradien; diukur) -> #1d4ed8 (terang saja) */
${PT} .vkb-rh>.erp-card .vkb-tombol-garis{color:#1e40af!important;border-color:#1e40af!important}
${P} .vkb-rh>.rhm-chip{background:var(--vkb-kaca)!important;border:1px solid var(--vkb-kaca-garis)!important;border-radius:18px;box-shadow:var(--vkb-kaca-bayang);padding:8px 10px}
${P} .vkb-rh>div[style*="padding: 60px 20px"]{background:var(--vkb-kaca)!important;border:1px solid var(--vkb-kaca-garis)!important;border-radius:18px;box-shadow:var(--vkb-kaca-bayang);color:#475569!important}
${PG} .vkb-rh>div[style*="padding: 60px 20px"]{color:var(--vkb-teks-2)!important}
/* teks kosong/memuat Komponen Tambahan (#94a3b8 inline: 2,3:1 di kaca) -> #475569 (T8; gelap: teks-2) */
${P} .vkb-rh-home .erp-card[style*="color: rgb(148, 163, 184)"]{color:#475569!important}
${PG} .vkb-rh-home .erp-card[style*="color: rgb(148, 163, 184)"]{color:var(--vkb-teks-2)!important}
/* HP: CSS_RHM memudarkan .rhm-chip (mask-image) -> kartu kaca ikut pudar & sudut kanan hilang; mask dimatikan (pengisi ::after tetap) */
${KM} .erp-main .erp-body.vkb-penuh .vkb-rh>.rhm-chip{-webkit-mask-image:none;mask-image:none}
${KM} .erp-main .erp-body.vkb-penuh .vkb-rh-subtab>button{min-height:44px}
/* label di LUAR kartu (judul tanggal, "x/y dirilis", keterangan Komponen Tambahan): putih langsung di gradien = 4,08:1 di ujung
   terang (gagal 4,5) -> chip tirai #0b2259 .48 (sama dgn banner): putih 7,64:1 di ujung terang */
@media screen{ /* cetak: latar dibuang browser -> teks putih hilang di kertas; di luar layar label kembali ke warna aslinya */
${P} .vkb-rh>.rhm-kepala>.vkb-x-1,${P} .vkb-rh>.rhm-kepala .vkb-x-2,${P} .vkb-rh-home>:nth-child(3)>.vkb-x-2:first-child,${U} ${U_TIRAI}{color:#fff!important;background:rgba(11,34,89,.48)!important;border-radius:999px;padding:4px 12px}
${P} .vkb-rh-home>:nth-child(3)>.vkb-x-2:first-child{display:inline-block;border-radius:12px}
}
/* "Semua Dirilis" terang: #16a34a di #f0fdf4 = 3,17:1 (sudah sejak main, kini berdiri di gradien) -> #15803d (arti hijau tetap) */
${PT} .vkb-rh>.rhm-kepala .vkb-l-hijau{color:#15803d!important}
/* gelap: globalCss memberi .fi (=.vkb-rh) latar #0f1117, ".fi > div" & ".fi > div > div" #1a1d27 !important, table #1a1d27 !important
   -> panel pekat menutup gradien. Dilepas HANYA di Rencana tampil penuh. Pita proses (rhm-judul) TIDAK disentuh: di gelap sudah
   abu #1a1d27 sejak main (aturan ".fi > div > div" yang sama) - dicatat, bukan cakupan T6. */
${PG} .vkb-rh.fi{background:transparent}
${PG} .vkb-rh>:is(.rhm-kepala,.vkb-rh-kartu),${PG} .vkb-rh>.rhm-kepala>div:not(.vkb-x-1),${PG} .vkb-rh>.erp-card>:is(.rhm-nav,.rhm-hari),
${PG} .vkb-rh>div[style*="padding: 60px 20px"]>div,${PG} .vkb-rh .rhm-t{background-color:transparent!important}
/* tombol Rilis Semua (Btn #16a34a: putih 3,3:1 sejak main) -> tombol hijau acuan yang digelapkan (#12884b->#0e7c43, putih 4,52:1) */
@media screen{${P} .vkb-rh>.rhm-kepala button[style*="background: rgb(22, 163, 74)"]{background:#12884b linear-gradient(135deg,#12884b,#0e7c43)!important;box-shadow:0 0 12px rgba(31,175,99,.45)}}
/* kartu tabel per proses: radius 18 & bayangan acuan (pita proses & isi tabel tetap) */
${P} .vkb-rh .vkb-rh-kartu{border-radius:18px;box-shadow:var(--vkb-kaca-luar)}
/* T7 ubin di dalam kartu Rencana (hari, Hari Ini, chip proses/status tidak terpilih): gaya INLINE -> !important. Chip TERPILIH proses/
   status (warna proses/status) TIDAK disentuh; pil aktif biru = hari terpilih & "Semua" (inline #2563eb / #1d4ed8). */
${P} .vkb-rh :is(.rhm-hari,.rhm-nav,.rhm-chip)>button.vkb-l-putih{background:var(--vkb-ubin)!important;border-color:var(--vkb-ubin-garis)!important;box-shadow:var(--vkb-ubin-bayang)}
${P} .vkb-rh .rhm-hari>button:not([class]),${P} .vkb-rh>.rhm-chip>button:not([class])[style*="background: rgb(29, 78, 216)"],${P} .vkb-rh>.rhm-chip>button[class="vkb-x-3"]{background:var(--vkb-pil)!important;border-color:var(--vkb-pil-garis)!important;color:#fff!important;box-shadow:var(--vkb-pil-pendar)}
/* T8 gelap: permukaan abu (#1a1d27 dari --card-bg/--bg-secondary) -> navy semi-transparan sejiwa kartu (ubin di atas kaca navy).
   Aktivitas Panel: variabel --akp-* (kartu status --akp-nb-* TIDAK disentuh). Rencana HP: kartu baris (tr). Kepala sticky tetap pekat. */
${PG} .akp{--akp-card:var(--vkb-ubin);--akp-soft:var(--vkb-ubin);--akp-line:var(--vkb-ubin-garis)}
/* T8 TEKS di dalam kartu kaca (semua tab tampil penuh: Dashboard, Rencana, 9 tab T9-A). Latar terburuk = alpha kaca di atas ujung bingkai #0B2259 & #2F7BEA
   (terang: ujung akhir .84 di atas #0B2259 = #c0cde4 lebih gelap dari di atas #2F7BEA; gelap: ujung awal .82 + ubin/tint).
   Terang: teks sekunder #5b6578/#5d6679/#64748b (3,6-4,2) -> #475569 (4,72); tautan/tombol biru #1d4ed8 (4,19) -> #1e40af (5,44).
   Gelap: teks sekunder #94a3b8/#9aa5bf/#aebde0 (3,4-4,4) -> #c7d2fe (T9: sel Kalender digelapkan sedikit, lihat .vkb-kal; T8 sempat #d2daee).
   Warna STATUS sebagai TEKS diterangkan dengan campuran putih (rona & arti sama); token --ks-* (dipakai juga utk latar/strip) TIDAK
   diubah. Hanya di .vkb-penuh (Dashboard, Rencana, 9 tab T9-A) -> tab lain tidak terdampak. */
${PT}{--vkb-label:#475569}
${PT} .akp{--akp-mute:#475569}
${PT} .rkt-latar{--rkt-tautan:#1e40af}
${PT} .vkb-rh :is(.rhm-hari,.rhm-nav,.rhm-chip)>button.vkb-l-putih[style*="color: rgb(100, 116, 139)"]{color:#475569!important}
${PG}{--vkb-teks-2:#c7d2fe;--vkb-teks-3:#dde4f4;--text-secondary:#c7d2fe;--vkb-label:#c7d2fe;--vkb-biru-teks:#bfddfe}
/* #94a3b8 INLINE (qty 0/0, label hari, keterangan Kalender): Rencana tanpa jaring -> pemilih sempit; Dashboard = jaring.
   T9-P (P2): span sel Rencana memakai kelas .vkb-x-abu (dipasang RencanaHarian saat warnanya #94a3b8), bobot sama dgn pemilih atribut lama. */
${PG} .vkb-rh .rhm-t td>span.vkb-x-abu,${PG} .vkb-rh .rhm-hari>button>div:is([style^="color: rgb(148, 163, 184)"],[style*="; color: rgb(148, 163, 184)"]),${PG}.vkb-jaring :is([style^="color: rgb(148, 163, 184)"],[style*="; color: rgb(148, 163, 184)"]){color:#c7d2fe!important}
/* T9 Kalender gelap: wadah grid (#e2e8f0 -> jaring putih 12%) tembus di bawah sel (putih 7%) -> sel terlalu terang (#c7d2fe 4,33).
   Wadah diturunkan minimal ke putih 10% -> #c7d2fe 4,57; angka hari ini #bfddfe 4,87. Garis grid tetap terlihat. */
${PG} .vkb-kal{background:color-mix(in srgb,#fff 10%,var(--vkb-dasar,transparent))!important}
/* panel AutoFilter (.af-panel) tetap PUTIH di gelap (autoFilter.ts) -> teks yang dijaring/variabel kembali ke nilai latar terang */
${PG} .af-panel{--vkb-teks-1:#1e293b;--vkb-teks-2:#475569;--vkb-teks-3:#334155;--vkb-biru-teks:#1d4ed8;--text-secondary:#475569;--ks-prog:#9a5500}
${PG} .af-panel :is([style^="color: rgb(148, 163, 184)"],[style*="; color: rgb(148, 163, 184)"]){color:#475569!important}
${PG} .akp{--akp-mute:#c7d2fe}
${PG} .rhm-t .vkb-chip.vkb-chip{color:color-mix(in srgb,var(--vkb-s) 60%,#fff)!important}
${PG} .rhm-t .vkb-rh-pil.vkb-rh-todo{color:color-mix(in srgb,var(--vkb-biru-teks) 90%,#fff)!important}
${PG} .rhm-t .vkb-rh-pil.vkb-rh-proses{color:color-mix(in srgb,var(--ks-prog,#f2b45a) 70%,#fff)!important}
${PG} .rhm-t .vkb-rh-pil.vkb-rh-selesai{color:color-mix(in srgb,var(--ks-done,#4cd07f) 60%,#fff)!important}
${PG} .rhm-t td>span.vkb-x-sedang.vkb-x-sedang{color:color-mix(in srgb,#f59e0b 70%,#fff)!important} /* prioritas Sedang; Rendah #22c55e 4,73 lolos */
${PG} .rhm-t td>span.vkb-x-merah{color:color-mix(in srgb,var(--ks-bahaya,#ff8f85) 65%,#fff)!important}
${KG}[data-mobile="1"] .erp-main .erp-body.vkb-penuh .vkb-rh .rhm-t tbody tr{background:var(--vkb-ubin);border-color:var(--vkb-ubin-garis)}
${P} .vkb-rh .vkb-rh-kartu>.rhm-judul{border-radius:18px 18px 0 0!important}
${P} .vkb-rh .vkb-rh-kartu>.rhm-judul:last-child{border-radius:18px!important}
${P} .vkb-rh .vkb-kaca-rh.vkb-kaca-rh{border-radius:0 0 18px 18px!important}
/* ===== T9-A "TAMPIL PENUH" UMUM (.erp-body.vkb-penuh.vkb-penuh-umum: AI Assistant, Arsip, Stok, Task Monitoring, Activity Log,
   Proyek Luar, MOM FAT, Lap. Outstanding, Outstanding). Jaring vkb-jaring TETAP aktif (gelap). Material = token T7/T8 (--vkb-kaca/-ubin).
   Kelas bersama (nama kelas saja di TSX): vkb-kartu = kontainer kaca; vkb-bilah = baris judul/filter yang semula tanpa permukaan ->
   kaca + padding; vkb-ubin = permukaan di DALAM kartu kaca; vkb-tirai = teks di LUAR kartu (chip tirai yang sama dgn Rencana).
   TANPA blur/filter/transform. Popup/dropdown/modal (position absolute/fixed, latar inline #fff) & sel/kepala sticky TIDAK diberi
   kelas -> tetap pekat. Garis aksen inline (border-left / border-top berwarna = status/aksen kartu) dipertahankan. */
/* gelap: globalCss memberi .fi #0f1117, ".fi > div" & ".fi > div > div" #1a1d27 !important -> pembungkus TATA LETAK (tanpa latar
   inline) transparan; elemen berlatar inline (kartu, overlay & panel modal) tidak disentuh aturan ini (:where = spesifisitas rendah) */
${UG} .fi{background:transparent}
${UG} :where(.fi>div,.fi>div>div):not([style*="background"]):not(.vkb-tirai):not(:where(.vkb-judul-baris>div:first-child,.vkb-kartu,.vkb-bilah,.erp-card,.vkb-blok)){background-color:transparent!important} /* permukaan kaca dikecualikan: warna polos --vkb-kaca (kurangi transparansi/cetak) tetap */
${U} ${U_KARTU}{background:var(--vkb-kaca)!important;border-radius:18px!important;box-shadow:var(--vkb-kaca-bayang)!important;
  border-right-color:var(--vkb-kaca-garis)!important;border-bottom-color:var(--vkb-kaca-garis)!important}
${U} ${U_KARTU}:not([style*="border-top: "]){border-top-color:var(--vkb-kaca-garis)!important}
${U} ${U_KARTU}:not([style*="border-left: "]){border-left-color:var(--vkb-kaca-garis)!important}
/* hover kartu Stok (onMouseEnter menulis border inline hijau/merah) tetap terlihat */
${U} .vkb-kartu.vkb-kartu.vkb-kartu[style*="border: 1px solid rgb(187, 247, 208)"]{border-color:#bbf7d0!important}
${U} .vkb-kartu.vkb-kartu.vkb-kartu[style*="border: 1px solid rgb(254, 202, 202)"]{border-color:#fecaca!important}
${U} ${U_BILAH}{background:var(--vkb-kaca)!important;border:1px solid var(--vkb-kaca-garis)!important;border-radius:18px!important;
  box-shadow:var(--vkb-kaca-bayang)!important;padding:8px 12px!important}
${U} ${U_UBIN}{background:var(--vkb-ubin)!important;border-color:var(--vkb-ubin-garis)!important}
/* gelap: sel tabel di dalam kaca = putih tipis 4% (pola Rencana .rhm-t), bukan #1a1d27 pekat globalCss. Sel sticky & sel berlatar
   inline rgb (warna arti / jaring) tidak disentuh. Terang: sel tetap seperti T8 (latar inline putih pekat = kontras teks tabel). */
${dalamPk(UG, `table td:not([style*="position: sticky"]):not([style*="background: rgb"])${NB}`)}{background:color-mix(in srgb,#fff 4%,transparent)!important;border-color:var(--vkb-garis-isi)!important}
/* T9-B (1): zebra tabel gelap. Klasik gelap punya selang-seling #1a1d27/#1e2130; di kaca semua sel jadi tint seragam -> baris genap
   diberi lapis putih 3,5% lagi (sel 4% -> 7,5%; Dashboard di atas tint status 6%). Sel sticky & sel berlatar rgb inline (warna arti)
   tidak disentuh. Rencana HP (tr = kartu flex) tanpa zebra. */
${PG} .vkb-tabel tr.vkb-baris:nth-child(even)>td:not([style*="position: sticky"]){background:linear-gradient(rgba(255,255,255,.035),rgba(255,255,255,.035)),color-mix(in srgb,var(--vkb-s) 6%,transparent)!important}
${PGW} .rhm-t tr.vkb-baris:nth-child(even)>td:not([style*="position: sticky"]){background:color-mix(in srgb,#fff 7.5%,transparent)!important}
${PGW} .rhm-t tr.vkb-rh-rilis:nth-child(even)>td:not([style*="position: sticky"]){background:linear-gradient(rgba(255,255,255,.035),rgba(255,255,255,.035)),color-mix(in srgb,var(--ks-done,#4cd07f) 9%,transparent)!important}
${dalamPk(UG, `table tr:nth-child(even)>td:not([style*="position: sticky"]):not([style*="background: rgb"])${NB}`)}{background:color-mix(in srgb,#fff 7.5%,transparent)!important}
${dalamPk(UG, `table:not([style*="background"])${NB}`)}{background:transparent!important}
/* gelap: teks #0f172a (kartu info Task Monitoring) tidak ada di jaring T2 -> tak terbaca di permukaan gelap sejak main; kartu biru
   "Progres Total" (#eff6ff inline, dikecualikan dari kaca: aksen) -> biru muda tipis seperti jaring, bukan #1a1d27 pekat */
${dalamPk(UG, `${teks(['#0f172a'])}${NB}`)}{color:var(--vkb-teks-1)!important}
${UG} .erp-card[style*="background: rgb(239, 246, 255)"]{background:color-mix(in srgb,var(--vkb-biru-muda) 16%,transparent)!important;border-color:color-mix(in srgb,var(--vkb-biru-teks) 45%,transparent)!important;border-radius:18px!important}
/* permukaan sekunder (var(--bg-secondary): kotak dokumen/poin MOM FAT, tombol Arsip) & kepala kartu MOM FAT terbuka (#f8faff - di
   gelap putih sejak main) di dalam kaca -> ubin */
/* hover yang tertimpa latar/bayangan kaca !important: folder Arsip & kartu Proyek Luar */
${U} .arf .arf-f:not([disabled]):hover{background:var(--vkb-ubin)!important}
${U} .plx-kartu.vkb-kartu:hover{box-shadow:var(--vkb-kaca-bayang-2)!important}
/* HP: mask pudar .lo-tabs (seperti .rhm-chip Rencana) memudarkan bilah kaca -> dimatikan */
${KM} .erp-main .erp-body.vkb-penuh-umum .lo-tabs{-webkit-mask-image:none;mask-image:none}
${dalamPk(U, `[style*="background: var(--bg-secondary"]${NB}`)},${U} .erp-clickable-row[style*="background: rgb(248, 250, 255)"],${U} .erp-clickable-row:hover{background:var(--vkb-ubin)!important}
/* teks abu di DALAM kaca terang (#94a3b8/#9ca3af/#64748b/#6b7280 = 2,3-4,2:1; #cbd5e1 "Tidak ada komponen" 1,5:1 sejak main di ujung kaca .84) -> #475569 (sama dgn T8) */
${dalamPk(UT, `${teks(['#94a3b8', '#9ca3af', '#64748b', '#6b7280', '#cbd5e1'])}${NB}`)}{color:#475569!important}
/* warna STATUS sebagai teks di dalam kaca (rona & arti sama, digelapkan/diterangkan minimal ke 4,5:1 di latar terburuk:
   terang #c0cde4 = ujung kaca .84 di atas #0B2259; gelap #193886/#385397 = kaca/ubin gelap di atas ujung terang bingkai).
   Teks #2563eb, termasuk angka besar kartu statistik, ikut digelapkan ke #1e40af (lihat aturan #2563eb di bawah). */
${dalamPk(UT, `${teks(['#16a34a'])}${NB}`)}{color:#0d5d2a!important}
${dalamPk(UT, `${teks(['#dc2626'])}${NB}`)}{color:#9e1b1b!important}
${dalamPk(UT, `${teks(['#ea580c'])}${NB}`)}{color:#8c3507!important}
${dalamPk(UT, `${teks(['#f59e0b'])}${NB}`)}{color:#714905!important}
${dalamPk(UT, `${teks(['#ba7517'])}${NB}`)}{color:#71470e!important}
${dalamPk(UG, `${teks(['#dc2626', '#b91c1c', '#991b1b', '#7f1d1d'])}${NB}`)}{color:#ffc5c0!important}
${dalamPk(UG, `${teks(['#16a34a', '#15803d'])}${NB}`)}{color:#97e4b5!important}
${dalamPk(UG, `${teks(['#d97706', '#ea580c', '#f59e0b'])}${NB}`)}{color:#f6cc8f!important}
/* tautan/teks biru kecil di kaca terang (#2563eb 3,2:1) -> #1e40af (= tombol garis T8) */
${dalamPk(UT, `${teks(['#2563eb', '#1d4ed8'])}${NB}`)}{color:#1e40af!important}
${dalamPk(UG, `${teks(['#5f5e5a'])}${NB}`)}{color:#dad9d8!important} /* 5,16 di baris zebra (T9-B) */
/* angka kartu statistik Activity Log (warna inline per kartu) - gelap: dicampur putih minimal (69/68/59/69%) */
${UG} .vkb-kartu ${teks(['#185fa5'])}{color:#b7cde3!important}
${UG} .vkb-kartu ${teks(['#3b6d11'])}{color:#c0d0b3!important}
${UG} .vkb-kartu ${teks(['#ba7517'])}{color:#e3c6a0!important}
${UG} .vkb-kartu ${teks(['#534ab7'])}{color:#cac7e9!important}
${UT}{--text-muted:#475569}
${UT} .arf{--arf-mute:#475569;--arf-acc:#1e40af}
${UG} .arf{--arf-mute:#c7d2fe;--arf-acc:#bfddfe}
${UT} .lo{--lo-mute:#475569;--lo-acc:#1e40af}
${UG} .lo{--lo-mute:#c7d2fe}
${UT} .plx{--pl-redup:#475569;--pl-aksi:#1e40af}
${UG} .plx{--pl-redup:#c7d2fe}
${UG} ${teks(['#9ca3af'])}{color:#c7d2fe!important}
/* T9-B: 7 tab sedang (Summary, Detail, Manajemen WO, WO Digital, Tracking, Inventaris, Permintaan).
   Tabel = BLOK PEKAT (tanpa efek per sel): .vkb-blok (tabel di dalam kartu kaca) terang putih, gelap #1a1d27 (sel & zebra
   globalCss Klasik). Wadah tabel yang sekaligus kartu (.vkb-blok-kartu, Inventaris .iv-tw, Permintaan .pbt-tw/.pbt-blok) tetap
   pekat, hanya bingkainya (radius/garis/bayang) mengikuti kartu kaca. Aturan sel/teks T9-A dikecualikan di dalamnya (${NB}). */
${UT} .vkb-blok{background:#fff}
${UG} .vkb-blok.vkb-blok{background:#1a1d27!important} /* menang atas pembersih .fi>div baris 523 */
${U} :is(.vkb-blok-kartu,.invm .iv-tw,.pbt .pbt-tw,.pbt .pbt-blok){border-radius:18px!important;border-color:var(--vkb-kaca-garis)!important;box-shadow:var(--vkb-kaca-bayang)!important}
/* kartu yang isinya tidak berpadding sendiri (grup Koreksi Qty Permintaan) */
${U} .vkb-kartu-isi{padding:10px 16px!important}
${U} .erp-card.erp-card.erp-card[style*="0px 0px 0px 3px"]{box-shadow:0 0 0 3px #2563eb66,var(--vkb-kaca-bayang)!important} /* sorot WO (glowWoId) tetap */
/* kepala kartu WO (Manajemen WO / WO Digital): latar putih/kartu -> kaca kartunya; terbuka (#f8faff) -> ubin; hijau "baru" &
   kuning "revisi" (arti) tetap */
${U} .vkb-kepala-kartu:is([style*="background: rgb(255, 255, 255)"],[style*="background: var(--card-bg"]){background:transparent!important}
${U} .vkb-kepala-kartu[style*="background: rgb(248, 250, 255)"]{background:var(--vkb-ubin)!important}
/* kop Rekap per Panel: kartu kaca, garis bawah biru tua (pemisah kop -> tabel) tetap */
${U} .vkb-kop.vkb-kop.vkb-kop.vkb-kop{border-bottom:2px solid #1e3a8a!important} /* > :is(U_KARTU) (0,3,0) */
${UG} .vkb-kop.vkb-kop.vkb-kop.vkb-kop{border-bottom-color:var(--vkb-biru-muda)!important}
/* Inventaris (.invm, CSS halaman sendiri): kartu ringkasan aktif tetap bercincin aksen; teks redup & aksen mengikuti kaca */
${U} .invm .iv-sum>button[aria-pressed="true"]{background:color-mix(in srgb,var(--iv-acc) 16%,var(--vkb-kaca))!important;border-color:var(--iv-acc)!important;box-shadow:inset 0 0 0 1px var(--iv-acc),var(--vkb-kaca-bayang)!important}
${UT} .invm{--iv-mute:#475569;--iv-acc:#1e40af}
${UG} .invm{--iv-mute:#c7d2fe;--iv-acc:#bfddfe}
${U} .invm .iv-tabs{border-bottom:1px solid var(--vkb-kaca-garis)!important}
${UG} .invm .iv-tabs i{background:rgba(255,255,255,.12)}
${U} .invm>.iv-hint{color:#fecaca!important}
/* T9-B kontras (inventaris kontras t9i, latar terburuk #c0cde4 terang / #193886-#39499f gelap). Rona & arti tetap. */
${UT} ${U_KARTU}${teks(['#94a3b8', '#9ca3af', '#64748b'])}{color:#475569!important} /* warna inline di kartunya sendiri (kotak kosong Permintaan) */
${dalamPk(UT, `${teks(['#d97706', '#a15c07'])}${NB}`)}{color:#714905!important}
${dalamPk(UT, `${teks(['#7c3aed'])}${NB}`)}{color:#5b21b6!important}
${dalamPk(UG, `${teks(['#7c3aed', '#6d28d9'])}${NB}`)}{color:#d6c8fd!important}
${dalamPk(UG, `${teks(['#a15c07'])}${NB}`)}{color:#f6cc8f!important}
${UG} .invm .iv-sum ${teks(['#1d4ed8'])}{color:#bfddfe!important}
${UT} .invm .iv-sum ${teks(['#b91c1c'])}{color:#9e1b1b!important}
${UT} .invm .iv-sum ${teks(['#6d28d9'])}{color:#5b21b6!important}
/* lencana (Badge: --vkb-w = warnanya) di dalam kaca: teks digelapkan (terang) / diterangkan lebih (gelap, T2 = 50% putih) */
${dalamPk(UT, `.vkb-lencana${NB}`)}{color:color-mix(in srgb,var(--vkb-w) 55%,#000)!important}
${dalamPk(UG, `.vkb-lencana${NB}`)}{color:color-mix(in srgb,var(--vkb-w) 26%,#fff)!important}
${UT} .vkb-bilah button${teks(['#94a3b8', '#64748b', '#475569'])}{color:#3f4b5e!important}
${UG} .pbt{--pbt-mute:#c7d2fe}
${UG} .vkb-bilah .pbt-hitung{color:#c7d2fe}
${UG} .invm .iv-badge[style*="background: rgb(238, 241, 245)"]{color:#475569!important} /* chip abu terang di gelap (1,66:1 sejak T8) */
/* gelap: banner Permintaan - kotak ikon biru & lingkaran dekoratif tertimpa #1a1d27 pekat (globalCss .fi>div>div) -> warna asli */
${UG} .vkb-hero>div[style*="background: rgb(29, 78, 216)"]{background:#1d4ed8!important}
${UG} .vkb-hero>div[style*="position: absolute"]{background:rgba(147,197,253,.08)!important}
/* gelap: tombol tab Inventaris di dalam bilah tanpa kotak #222536 (aturan tombol globalCss) */
${UG} .invm .iv-tabs button{background:transparent!important}
/* teks di LUAR kartu: chip tirai (warna & latar = aturan label Rencana di blok @media screen T6-B; di sini bentuknya) */
@media screen{
${U} ${U_TIRAI}{width:fit-content;max-width:100%;box-sizing:border-box;padding:4px 12px!important;border-radius:999px}
${U} :is(.vkb-tirai-2,.arf-sub-j){border-radius:12px}
${U} .vkb-tirai[style*="text-align: center"]{margin-inline:auto}
${U} ${U_TIRAI}>*{color:inherit!important} /* T9-P: anak langsung (dulu " *" = semua keturunan; ditelusuri tiap elemen, 0 kecocokan di 2007 baris) */
/* galat Lap. Outstanding (.lo-err merah langsung di gradien): tirai yang sama, teks merah muda status (= banner Terlambat T6) */
${U} .lo-err .loBtn.lnk{color:#fff}
${U} .vkb-tirai-galat{color:#fecaca!important}
${U} .lo-wa .hit{margin-left:auto}
${U} .lo-err{width:fit-content;max-width:100%;box-sizing:border-box;background:rgba(11,34,89,.48);color:#fecaca;border-radius:12px;padding:4px 12px}
}
/* fallback T5 (SETELAH aturan penuh: spesifisitas sama -> urutan menentukan): transparansi dikurangi -> kartu & banner pekat */
@media (prefers-reduced-transparency:reduce){
  ${K}{--vkb-kaca:var(--vkb-isi-pekat);--vkb-ubin:#fff}
  ${KG}{--vkb-kaca:#0c1640;--vkb-ubin:#16203f}
  ${P} .vkb-banner.vkb-banner{background:#0c1f63!important}
  ${PG} .vkb-banner.vkb-banner{background:#08133d!important}
}
@media (prefers-reduced-motion:reduce){
  ${K} .erp-sb .erp-nav-item{transition:none}
  ${D} .vkb-kaca.vkb-kaca,${DG} .vkb-kaca.vkb-kaca,${D} .vkb-kaca.vkb-stat,${DG} .vkb-kaca.vkb-stat{transition:none}
  ${D} .vkb-kaca.vkb-stat:hover{transform:none}
}
/* T10 tab KENDALA (kartu baru, kelas kdp-/kdc-, styles/kendalaKartuCss): Kaca hanya menimpa token --kp-*. Nilai = pratinjau
   pratinjau_kartu_kendala_baru.html mode kt/kg; material kartu/ubin/pil memakai token Kaca yang sudah ada (nilainya identik). */
${K} :is(.kdc,.kdp){--kp-card:var(--vkb-kaca);--kp-cb:var(--vkb-kaca-garis);--kp-cs:var(--vkb-kaca-bayang);--kp-t1:#1B2437;--kp-t2:#334155;
  --kp-tile:var(--vkb-ubin);--kp-tileb:var(--vkb-ubin-garis);--kp-chbg:rgba(37,99,235,.12);--kp-chb:rgba(37,99,235,.3);--kp-chc:#1e3a8a;
  --kp-act:var(--vkb-pil) #1b55c0;--kp-actc:#fff;--kp-glow:0 0 14px rgba(76,152,255,.45);--kp-sel:rgba(255,255,255,.72);--kp-selb:rgba(255,255,255,.95);
  --kp-ft:var(--vkb-ubin-garis);--kp-item:rgba(255,255,255,.72);--kp-itemb:rgba(255,255,255,.9);--kp-pan:rgba(37,99,235,.08);
  --kp-rc:#DC2626;--kp-rbg:rgba(220,38,38,.12);--kp-rt:#7f1d1d;--kp-ac:#D97706;--kp-abg:rgba(217,119,6,.14);--kp-at:#78350f;
  --kp-bc:#2563EB;--kp-bbg:rgba(37,99,235,.12);--kp-bt:#1e3a8a;--kp-gc:#16A34A;--kp-gbg:rgba(22,163,74,.14);--kp-gt:#14532d;
  --kp-tir:rgba(8,22,66,.55);--kp-tirb:rgba(255,255,255,.2);--kp-tirc:#fff}
${KG} :is(.kdc,.kdp){--kp-t1:#EAF0FF;--kp-t2:#c7d2fe;--kp-chbg:rgba(127,179,255,.16);--kp-chb:rgba(127,179,255,.35);--kp-chc:#dbeafe;
  --kp-sel:rgba(255,255,255,.08);--kp-selb:rgba(255,255,255,.2);--kp-item:rgba(255,255,255,.07);--kp-itemb:rgba(255,255,255,.14);--kp-pan:rgba(255,255,255,.05);
  --kp-rc:#FF8D92;--kp-rbg:rgba(255,141,146,.16);--kp-rt:#ffc5c0;--kp-ac:#FFC26B;--kp-abg:rgba(255,194,107,.16);--kp-at:#ffd9a0;
  --kp-bc:#7FB3FF;--kp-bbg:rgba(127,179,255,.16);--kp-bt:#bfddfe;--kp-gc:#6EE7A0;--kp-gbg:rgba(110,231,160,.16);--kp-gt:#bff0d0;
  --kp-tir:rgba(255,255,255,.12);--kp-tirb:rgba(255,255,255,.25);--kp-tirc:#EAF0FF}
/* AA (T10): pratinjau kt t2 #475569, teks urgensi #b91c1c/#92400e/#1e40af/#166534, chip #1e40af; kg chip #bfddfe (diterangkan ke #dbeafe utk cadangan): gagal 4,5:1 di titik
   gradien bingkai tergelap utk teks gelap (kaca .84/.70 di atas rgb(11,34,89)) -> digelapkan/diterangkan di atas. --kp-act diberi warna dasar #1b55c0 di bawah gradien. */
${KG} .kda.kdp:not(.kdct) .kda-ac button.ok{color:#86efac} /* T10b: Catatan (.kdct) memakai pil hijau --kp-gt */
/* chip judul halaman (Klasik tanpa chip) & teks yang berdiri langsung di atas gradien bingkai */
${K} .kdc h1{font-size:19px;font-weight:700;letter-spacing:0;padding:6px 14px;border-radius:12px;background:var(--kp-tir);border:1px solid var(--kp-tirb);color:var(--kp-tirc)}
${K} .kdc .kda-cnt{color:var(--kp-tirc);background:var(--kp-tir);border:1px solid var(--kp-tirb);padding:3px 10px;border-radius:999px} /* tanpa tirai: putih di atas gradien terang 4,08:1 */
${K} .kdc .kda-empty{background:var(--vkb-kaca);border:1px solid var(--vkb-kaca-garis);color:var(--kp-t2);border-radius:18px}
${K} .kdc .kda-err{background:var(--vkb-kaca);border-color:var(--vkb-kaca-garis);color:var(--kp-rt)}
${KM} .kdc h1{font-size:17px}
/* T10b K2 TRACKING PEKERJA (khusus Kaca; kelas vkb-tp-* di TrackingPekerja.tsx, Klasik tanpa aturan). Bilah filter = kartu kaca,
   pil cari/tanggal, segmen divisi (aktif = gradien pil), tabel: kepala navy = kepala tabel Rencana (#1e3a8a inline RencanaHarian =
   --vkb-biru-tua), zebra terang .94 / gelap #1d367a-#253d7e, avatar inisial, bar 70x6, chip PDF. Warna teks inline sel dipetakan ulang
   HANYA di dalam .vkb-tp-tabel supaya AA di latar baris terburuk (terang #e9f1ff, gelap #253d7e). Wadah tetap overflow-x:auto (geser 360px). */
${U} .vkb-tp-bar.vkb-tp-bar.vkb-tp-bar.vkb-tp-bar:not(html){padding:12px 14px!important;border-radius:18px!important} /* (0,5,0) > :is(U_BILAH) (0,4,1) */
${U} .vkb-tp-pil.vkb-tp-pil{height:auto!important;padding:6px 11px!important;border-radius:10px!important;font-size:12px!important;font-weight:600!important;background:var(--vkb-ubin)!important;border:1px solid var(--vkb-ubin-garis)!important;color:#0f172a!important}
${UG} .vkb-tp-pil.vkb-tp-pil{background:rgba(255,255,255,.08)!important;border-color:rgba(255,255,255,.2)!important;color:#eaf0ff!important;color-scheme:dark}
${U} .vkb-tp-seg.vkb-tp-seg{gap:3px!important;padding:3px;border-radius:12px;background:var(--vkb-ubin);border:1px solid var(--vkb-ubin-garis)}
${UG} .vkb-tp-seg.vkb-tp-seg{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.2)}
${U} .vkb-tp-segi.vkb-tp-segi{padding:6px 11px!important;border-radius:9px!important;font-size:12px!important;font-weight:600!important;border:0!important;background:transparent!important;color:#334155!important}
${UG} .vkb-tp-segi.vkb-tp-segi{color:#c7d2fe!important}
${U} .vkb-tp-segi.vkb-tp-on{background:var(--vkb-pil) #1b55c0!important;color:#fff!important;box-shadow:0 0 14px rgba(76,152,255,.45)!important}
${U} .vkb-tp-tabel.vkb-tp-tabel{border-radius:16px!important;border:1px solid var(--vkb-kaca-garis)!important;box-shadow:var(--vkb-kaca-bayang)!important}
${UG} .vkb-tp-tabel.vkb-tp-tabel{background:#1d367a!important}
${U} .vkb-tp-tabel th{background:var(--vkb-biru-tua)!important;color:#fff!important;font-size:10.5px!important;letter-spacing:.05em!important;font-weight:700!important;padding:10px!important;border-right-color:rgba(255,255,255,.12)!important}
${U} .vkb-tp-tabel th .vkb-tp-bantu{color:#c7d2fe!important}
${U} .vkb-tp-tabel tbody td{padding:9px 10px!important}
${UT} .vkb-tp-tabel tbody tr>td{background:rgba(255,255,255,.94)!important}
${UT} .vkb-tp-tabel tbody tr:nth-child(even)>td{background:rgba(232,240,255,.94)!important}
${UT} .vkb-tp-tabel tbody tr.vkb-tp-pilih>td{background:#dbeafe!important}
${UG} .vkb-tp-tabel tbody tr>td{background:#1d367a!important;border-color:rgba(255,255,255,.08)!important}
${UG} .vkb-tp-tabel tbody tr:nth-child(even)>td{background:#253d7e!important}
${UG} .vkb-tp-tabel tbody tr.vkb-tp-pilih>td{background:#31509a!important}
${UT} .vkb-tp-tabel td :is([style*="color: rgb(148, 163, 184)"],[style*="color: rgb(100, 116, 139)"],[style*="color: rgb(203, 213, 225)"]),${UT} .vkb-tp-tabel td:is([style*="color: rgb(148, 163, 184)"],[style*="color: rgb(100, 116, 139)"]),${UT} .vkb-tp-tabel td .vkb-tp-bantu{color:#475569!important}
${UT} .vkb-tp-tabel td [style*="color: rgb(22, 163, 74)"]{color:#166534!important}
${UT} .vkb-tp-tabel td [style*="color: rgb(245, 158, 11)"]{color:#92400e!important}
${UT} .vkb-tp-tabel td [style*="color: rgb(220, 38, 38)"]{color:#b91c1c!important}
${UG} .vkb-tp-tabel td,${UG} .vkb-tp-tabel td :is([style*="color: rgb(30, 41, 59)"],[style*="color: rgb(148, 163, 184)"],[style*="color: rgb(100, 116, 139)"]),${UG} .vkb-tp-tabel td .vkb-tp-bantu{color:#eaf0ff!important}
${UG} .vkb-tp-tabel td:is([style*="color: rgb(148, 163, 184)"],[style*="color: rgb(100, 116, 139)"]),${UG} .vkb-tp-tabel td [style*="color: rgb(203, 213, 225)"],${UG} .vkb-tp-tabel td .vkb-tp-bantu{color:#c7d2fe!important}
${UG} .vkb-tp-tabel td [style*="color: rgb(22, 163, 74)"]{color:#6ee7a0!important}
${UG} .vkb-tp-tabel td [style*="color: rgb(245, 158, 11)"]{color:#ffc26b!important}
${UG} .vkb-tp-tabel td [style*="color: rgb(220, 38, 38)"]{color:#ff8d92!important}
${U} .vkb-tp-nama.vkb-tp-nama{gap:0!important}
${U} .vkb-tp-av.vkb-tp-av{width:24px!important;height:24px!important;border-radius:50%!important;background:rgba(37,99,235,.12)!important;color:#1e40af!important;font-size:10px!important;font-weight:700!important;margin-right:6px}
${UG} .vkb-tp-av.vkb-tp-av{background:rgba(127,179,255,.18)!important;color:#dbeafe!important}
${U} .vkb-tp-trek.vkb-tp-trek{flex:none!important;width:70px!important;min-width:0!important;height:6px!important;border-radius:3px!important;background:rgba(100,116,139,.3)!important}
${U} .vkb-tp-isi.vkb-tp-isi{border-radius:3px!important}
${U} .vkb-tp-pdf.vkb-tp-pdf{white-space:nowrap;border-radius:999px!important;padding:3px 10px!important;background:rgba(37,99,235,.12)!important;border:1px solid rgba(37,99,235,.3)!important;color:#1e3a8a!important;font-size:11px!important;font-weight:700!important}
${UG} .vkb-tp-pdf.vkb-tp-pdf{background:rgba(127,179,255,.16)!important;border-color:rgba(127,179,255,.35)!important;color:#dbeafe!important}

@media print{
  /* T7: material kaca bergradien -> pekat saat cetak (nilai sama dgn fallback reduced-transparency gelap) */
  ${K}{--vkb-kaca:#fff;--vkb-ubin:#fff}
  ${KG}{--vkb-kaca:#0c1640;--vkb-ubin:#16203f}
  ${K} .erp-wrap{background:#fff;padding:0}
  ${KG} .erp-wrap,${K} .erp-main .erp-body.vkb-penuh{background:#fff} /* tab tampil penuh (T9) juga putih saat cetak: kalahkan baris gradien gelap & .vkb-penuh transparan */
  ${U} ${U_TIRAI}{background:#0b2259!important} /* chip teks putih tetap terbaca di kertas putih */
  ${K} .erp-sb,${K} .erp-topbar,${K} .erp-body{box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none}
  ${K} .erp-topbar::before{display:none}
  ${K} .erp-body{background:#fff;border:0}
  ${D} .vkb-kaca.vkb-kaca,${DG} .vkb-kaca.vkb-kaca{box-shadow:none!important}
  ${D} .vkb-rh .vkb-rh-kartu{box-shadow:none}
  ${P} .vkb-rh :is(.rhm-hari,.rhm-nav,.rhm-chip)>button{box-shadow:none!important}
  ${P} .vkb-tabpil.vkb-tabpil,${P} .rkt-panel,${P} .rkt-kotak,${P} .rktUnduhBtn,${P} .rktBatangBtn .rkt-batang{box-shadow:none!important}
  ${P} .vkb-kaca:has(>.vkb-tabpil)>*{box-shadow:none!important} /* terpisah: browser tanpa :has membuang hanya aturan ini */
  ${P} .vkb-tabpil .vkb-tab[data-tab-aktif="1"]{box-shadow:none}
  ${P} .vkb-rh-subtab,${P} .vkb-rh-subtab>button,${P} .vkb-rh>.erp-card,${P} .vkb-rh-home>:nth-child(3)>.erp-card,${P} .vkb-rh>.rhm-chip,${P} .vkb-rh .vkb-rh-kartu,${P} .vkb-rh>.rhm-kepala button{box-shadow:none!important}
  ${K} .erp-sb .erp-nav-item.active{box-shadow:none}
  ${U} :is(${U_PERMUKAAN}){box-shadow:none!important}
  ${U} :is(.vkb-blok-kartu,.invm .iv-tw,.pbt .pbt-tw,.pbt .pbt-blok){box-shadow:none!important}
  ${K} :is(.kdc,.kdp){--kp-cs:none;--kp-glow:none}
  ${KG} :is(.kdc,.kdp){--kp-sel:#16203f;--kp-item:#16203f;--kp-pan:#16203f} /* kontrol tembus pandang gelap -> pekat di kertas putih */
  ${K} .kdc :is(h1,.kda-cnt){background:#0b2259!important;color:#fff!important} /* tirai tembus pandang -> pekat (sama dgn U_TIRAI) */
}
`
