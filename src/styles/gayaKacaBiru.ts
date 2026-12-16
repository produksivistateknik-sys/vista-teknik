// GAYA "KACA BIRU" (15 Des 2026, T1 - permintaan user; pratinjau disetujui). Lapisan gaya yang bisa dinyalakan di admin.
// - Atribut html[data-gaya="kaca"|"klasik"] dipasang App.tsx (sama pola data-theme). SEMUA aturan file ini diawali
//   html[data-gaya="kaca"] -> saat Klasik tidak ada satu aturan pun yang berlaku (tampilan = main). Jendela cetak
//   (lib/cetakBerkop menyalin <style> aplikasi) tidak membawa atribut <html> -> aturan ini juga tidak ikut tercetak.
// - Bawaan = GAYA_BAWAAN (satu konstanta). Pilihan disimpan per browser (localStorage KUNCI_GAYA).
// - Biru: HANYA turunan hex yang sudah ada (#1e3a8a sidebar, #1d4ed8 aktif, #3b82f6) sebagai variabel --vkb-* di lingkup
//   html[data-gaya="kaca"]; latar isi dari #f0f2f5 (latar klasik) / #0f1117 (latar gelap); tidak ada biru baru di :root.
// - KEPUTUSAN USER T1: blur HANYA di sidebar & bilah atas (desktop; mati di mobile). TIDAK ada backdrop-filter / filter /
//   transform di .erp-main, .erp-body, pembungkus tab, atau kartu halaman (73 position:fixed di isi tab - modal,
//   AutoFilter - akan menempel ke pembungkus). Gradien hanya di bingkai .erp-wrap; isi .erp-body dibungkus panel terang
//   (gelap: panel gelap) supaya halaman yang belum disentuh tetap terbaca.
// - Bilah atas: blur dipasang di ::before (z-index -1), BUKAN di .erp-topbar sendiri: backdrop-filter membuat stacking
//   context -> popup notif (z 999, di dalam bilah atas) bisa tertimbun elemen isi ber-z-index. Sidebar boleh langsung
//   (tanpa keturunan position:fixed; tooltip menu ditempel ke <body>).
// - !important hanya di titik yang ditimpa aturan gelap globalCss (!important) atau gaya INLINE tombol bilah atas
//   (borderRadius/ukuran inline). T1 tanpa pemilih [style*=...]; T2 (mode gelap isi) memakai jaring atribut terukur - lihat CSS_KACA_GELAP_ISI (dipasang terpisah, hanya Kaca + gelap).
// - SATU pengecualian awalan: aturan .vkb-gaya untuk Klasik < 800px (hanya tombol baru ini; CSS Klasik lain tidak disentuh).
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
// T5: Dashboard "tampil penuh" - App.tsx memberi .erp-body kelas vkb-penuh HANYA saat tab Dashboard: panel terang dilepas,
// kartu mengambang di atas gradien. Spesifisitas P (0,4,1) / PG (0,5,1) + kelas -> di atas aturan T3 (D/DG) & jaring T2.
const P = K + ' .erp-main .erp-body.vkb-penuh'
const PG = KG + ' .erp-main .erp-body.vkb-penuh'
const PD = KD + ' .erp-main .erp-body.vkb-penuh' // desktop saja
const PT = K + ':not([data-theme="dark"]) .erp-main .erp-body.vkb-penuh' // terang saja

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
${KG}{--vkb-teks-1:#e2e8f0;--vkb-teks-2:#a3aec0;--vkb-teks-3:#cbd5e1;--vkb-biru-teks:#93c5fd;--vkb-indigo-teks:#a5b4fc;--vkb-ungu-teks:#c4b5fd;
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

export const CSS_KACA_BIRU = `
/* (T2, keputusan user) tombol Gaya (.vkb-gaya) disembunyikan HANYA saat Klasik & layar < 800px - bilah atas sempit tidak
   meluber (main sudah luber 5px @700). Saat Kaca tombol tetap tampil. !important: tombol bergaya inline display:flex. */
@media (max-width:799px){html[data-gaya="klasik"] .vkb-gaya{display:none!important}}
${K}{--vkb-biru-tua:#1e3a8a;--vkb-biru:#1d4ed8;--vkb-biru-muda:#3b82f6;--vkb-biru-2:#2563eb;
  --vkb-gradien:linear-gradient(135deg,var(--vkb-biru-tua) 0%,var(--vkb-biru) 55%,var(--vkb-biru-muda) 100%);
  --vkb-sb:rgba(8,24,84,.7);--vkb-sb-pekat:#0c1f63;--vkb-garis:rgba(255,255,255,.10);
  --vkb-atas:rgba(255,255,255,.86);--vkb-atas-pekat:#fff;--vkb-atas-garis:rgba(255,255,255,.7);
  --vkb-isi:rgba(240,242,245,.97);--vkb-isi-pekat:#f0f2f5;--vkb-isi-garis:rgba(255,255,255,.7);
  --vkb-cari:rgba(255,255,255,.7);--vkb-cari-garis:rgba(30,58,138,.22);--vkb-cari-teks:#0f172a;--vkb-cari-ph:#475569;
  --vkb-bayang:0 10px 30px rgba(15,23,42,.22);--vkb-pendar:0 4px 14px rgba(59,130,246,.55);
  --vkb-teks-sb:#fff;--vkb-teks-sb-2:rgba(219,234,254,.8);--vkb-fokus:#fff;--vkb-fokus-atas:#1d4ed8}
${KG}{--vkb-sb:rgba(4,10,36,.66);--vkb-sb-pekat:#08133d;--vkb-garis:rgba(255,255,255,.10);
  --vkb-atas:rgba(22,24,31,.84);--vkb-atas-pekat:#16181f;--vkb-atas-garis:rgba(255,255,255,.12);
  --vkb-isi:rgba(15,17,23,.95);--vkb-isi-pekat:#0f1117;--vkb-isi-garis:rgba(255,255,255,.12);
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
${K} .erp-sb .erp-nav-item:hover{background:rgba(255,255,255,.10);color:var(--vkb-teks-sb)}
/* pil aktif: #1d4ed8 -> #2563eb (teks putih >= 5,2:1; ujung #3b82f6 hanya 3,7:1 - gagal AA) */
${K} .erp-sb .erp-nav-item.active{background:linear-gradient(135deg,var(--vkb-biru),var(--vkb-biru-2));box-shadow:inset 0 0 0 1px rgba(147,197,253,.45),0 6px 18px rgba(59,130,246,.6);color:#fff;font-weight:600}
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
${KG} .erp-sb .erp-nav .erp-nav-item:hover{background:rgba(255,255,255,.12)}
${KG} .erp-sb .erp-nav .erp-nav-item.active{background:linear-gradient(135deg,var(--vkb-biru),var(--vkb-biru-2));color:#fff}
${KG} .erp-sb .erp-sb-foot button{background:transparent}

/* area kanan: .erp-main transparan (gelap globalCss: #0f1117!important) */
${K} .erp-main{background:transparent;gap:8px}
${KG} .erp-main{background:transparent!important}

/* bilah atas: kaca terang; blur di ::before (lihat kepala berkas) */
/* T5: desktop = kaca biru gelap, teks/ikon terang (mobile tetap pekat terang: variabel hanya di KD). Fallback pekat = biru tua. */
${KD}{--vkb-atas:rgba(15,40,120,.5);--vkb-atas-pekat:#1e3a8a;--vkb-atas-garis:rgba(255,255,255,.16);
  --vkb-cari:rgba(255,255,255,.12);--vkb-cari-garis:rgba(255,255,255,.24);--vkb-cari-teks:#fff;--vkb-cari-ph:rgba(255,255,255,.92);--vkb-fokus-atas:#fff}
${KG}:not([data-mobile="1"]){--vkb-atas:rgba(8,16,52,.55);--vkb-atas-pekat:#0c1640;--vkb-atas-garis:rgba(255,255,255,.12);
  --vkb-cari:rgba(255,255,255,.10);--vkb-cari-garis:rgba(255,255,255,.18)}
/* tombol bulat transparan (gaya INLINE -> !important); arti tombol aktif tetap: push aktif hijau, pilihan tampilan/Gaya biru */
${KD} .erp-topbar .erp-toggle,${KD} .erp-topbar .erp-topbar-right>button,${KD} .erp-topbar .erp-bell{background:rgba(255,255,255,.12)!important;border:1px solid rgba(255,255,255,.24)!important;color:#fff!important}
${KD} .erp-topbar .erp-toggle:hover,${KD} .erp-topbar .erp-topbar-right>button:hover,${KD} .erp-topbar .erp-bell:hover{background:rgba(255,255,255,.22)!important}
${KD} .erp-topbar .erp-topbar-right>button[style*="rgb(22, 163, 74)"]{background:rgba(74,222,128,.22)!important;border-color:#86efac!important;color:#dcfce7!important}
${KD} .erp-topbar .erp-topbar-right>button[style*="border: 1px solid rgb(37, 99, 235)"]{background:rgba(147,197,253,.30)!important;border-color:#bfdbfe!important;color:#fff!important}
${KD} .erp-topbar .erp-topbar-right>button[style*="rgb(22, 163, 74)"]:hover{background:rgba(74,222,128,.34)!important}
${KD} .erp-topbar .erp-topbar-right>button[style*="border: 1px solid rgb(37, 99, 235)"]:hover{background:rgba(147,197,253,.42)!important}
${KD} .erp-topbar .erp-topbar-right>span{background:rgba(255,255,255,.14)!important;color:#fff!important}
${K} .erp-topbar{position:relative;height:44px;background:var(--vkb-atas);border:1px solid var(--vkb-atas-garis);border-radius:18px;box-shadow:var(--vkb-bayang)}
${KG} .erp-topbar{background:var(--vkb-atas)!important;border-color:var(--vkb-atas-garis)!important}
${K} .erp-topbar::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;pointer-events:none;
  -webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
${K} .erp-search{min-width:0;height:32px;border-radius:999px;background:var(--vkb-cari);border-color:var(--vkb-cari-garis);color:var(--vkb-cari-teks)}
${KG} .erp-search{background:var(--vkb-cari)!important;border-color:var(--vkb-cari-garis)!important;color:var(--vkb-cari-teks)!important}
${K} .erp-search::placeholder{color:var(--vkb-cari-ph)}
${K} .erp-toggle,${K} .erp-topbar-right>button,${K} .erp-topbar .erp-bell{border-radius:50%!important}
${KD} .erp-toggle,${KD} .erp-topbar-right>button,${KD} .erp-topbar .erp-bell{width:32px!important;height:32px!important}
${K} .erp-topbar .erp-foot-av{width:32px;height:32px;min-width:32px}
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
${K}{--vkb-kaca:rgba(255,255,255,.92);--vkb-kaca-garis:rgba(255,255,255,.75);--vkb-kaca-bayang:0 6px 20px rgba(15,23,42,.08);
  --vkb-kaca-bayang-2:0 12px 28px rgba(15,23,42,.14);--vkb-tab-garis:rgba(15,23,42,.12)}
${KG}{--vkb-kaca:color-mix(in srgb,var(--vkb-biru-tua) 26%,rgba(15,17,23,.8));--vkb-kaca-garis:rgba(255,255,255,.12);
  --vkb-kaca-bayang:0 6px 20px rgba(0,0,0,.35);--vkb-kaca-bayang-2:0 12px 28px rgba(0,0,0,.5);--vkb-tab-garis:rgba(255,255,255,.14)}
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
${D} .vkb-tabpil .vkb-tab[data-tab-aktif="1"],${DG} .vkb-tabpil .vkb-tab[data-tab-aktif="1"]{background:linear-gradient(135deg,var(--vkb-biru),var(--vkb-biru-2));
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
${K}{--vkb-label:#64748b}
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
/* ===== T5 DASHBOARD "TAMPIL PENUH" (.erp-body.vkb-penuh hanya saat tab Dashboard; halaman lain tetap berpanel) =====
   Kartu = kaca terang semi-transparan (.9), radius 18, bayangan lembut, TANPA blur & TANPA transform pada pembungkus
   (AutoFilter Rekap Tahunan = position:fixed). Warna status/proses tidak berubah arti. Bentuk/warna saja: struktur tetap. */
${P}{--vkb-kaca:rgba(255,255,255,.95);--vkb-kaca-garis:rgba(255,255,255,.6);--vkb-kaca-bayang:0 8px 24px rgba(15,23,42,.18);
  --vkb-kaca-bayang-2:0 12px 30px rgba(15,23,42,.26);--vkb-kartu-dalam:#fff;--vkb-bayang-dalam:0 4px 14px rgba(15,23,42,.10)}
${PG}{--vkb-kaca:rgba(10,22,64,.78);--vkb-kaca-garis:rgba(255,255,255,.10);--vkb-kaca-bayang:0 8px 24px rgba(0,0,0,.35);
  --vkb-kaca-bayang-2:0 12px 30px rgba(0,0,0,.5);--vkb-kartu-dalam:rgba(255,255,255,.06);--vkb-bayang-dalam:none}
${K} .erp-main .erp-body.vkb-penuh{background:transparent;border-color:transparent;box-shadow:none}
/* teks "Memuat..." (TabFallback) berdiri langsung di atas gradien */
${P}>div>div[style*="color: rgb(148, 163, 184)"]:only-child{color:#e2e8f0!important}
/* kartu statistik: lebih lapang, batang progres lebih tebal (warna tetap); angka lebih besar di desktop */
${PD} .vkb-kaca.vkb-stat{padding:16px 18px!important}
${P} .vkb-stat>div:last-child{height:6px!important}
/* terang: kartu statistik putih PEKAT (label #64748b 9px di atas kaca+gradien turun ke 4,0; diukur) - angka Total Panel #10b981 (2,5:1, sudah
   kurang di main) -> hijau tua #15803d (arti hijau tetap; Klasik tidak disentuh) */
${PT} .vkb-kaca.vkb-stat{background:#fff!important}
${PT} .vkb-stat>div:first-child[style*="color: rgb(16, 185, 129)"]{color:#15803d!important}
${PD} .vkb-stat>div:first-child{font-size:28px!important}
/* pembungkus tab+isi (satu elemen di Dashboard.tsx) dilepas: baris tab & isi jadi kartu terpisah di atas gradien */
${P} .vkb-kaca:has(>.vkb-tabpil){background:transparent!important;border-color:transparent!important;box-shadow:none!important;overflow:visible!important;border-radius:0!important}
${P} .vkb-tabpil.vkb-tabpil{background:var(--vkb-kaca)!important;border:1px solid var(--vkb-kaca-garis)!important;border-radius:18px;box-shadow:var(--vkb-kaca-bayang);padding:8px!important;gap:4px}
${P} .vkb-tabpil .vkb-tab:not([data-tab-aktif="1"]){background:transparent;border-color:transparent!important;color:#334155!important}
${P} .vkb-tabpil .vkb-tab:not([data-tab-aktif="1"]):hover{background:rgba(37,99,235,.08)}
${PG} .vkb-tabpil .vkb-tab:not([data-tab-aktif="1"]){color:var(--vkb-teks-1,#e2e8f0)!important}
${PG} .vkb-tabpil .vkb-tab:not([data-tab-aktif="1"]):hover{background:rgba(255,255,255,.08)}
${P} .vkb-tabpil .vkb-tab[data-tab-aktif="1"]{box-shadow:inset 0 0 0 1px rgba(147,197,253,.45),0 6px 16px rgba(37,99,235,.5)}
${P} .vkb-kaca:has(>.vkb-tabpil)>:not(.vkb-tabpil){background:var(--vkb-kaca)!important}
${P} .vkb-kaca:has(>.vkb-tabpil)>.vkb-tabpil+*{margin-top:10px;border-radius:18px 18px 0 0}
${P} .vkb-kaca:has(>.vkb-tabpil)>:last-child:not(.vkb-tabpil){border-radius:0 0 18px 18px;box-shadow:0 12px 22px -8px rgba(15,23,42,.22)} /* sebar negatif: tidak memanjat ke kepala kartu WO/Peringatan */
${P} .vkb-kaca:has(>.vkb-tabpil)>.vkb-tabpil+:last-child{border-radius:18px}
/* terang: sel tabel WO/Peringatan di atas putih PEKAT (kaca .9 menurunkan #64748b/#2563eb ke 3,9-4,5; diukur) - tint status 2% tetap */
${PT} .vkb-tabel .vkb-baris>td{background:color-mix(in srgb,var(--vkb-s) 2%,#fff)!important}
/* banner peringatan di atas gradien: kaca biru gelap, garis kiri status (merah/amber) tetap, teks terang; chip terang.
   @media screen: saat cetak latar dibuang browser -> banner kembali ke gaya T3 (teks status pekat, terbaca di kertas). */
@media screen{
${P} .vkb-st-terlambat{--vkb-s2:#fca5a5;--vkb-chip-bg:#fef2f2;--vkb-chip-fg:#b91c1c}
${P} .vkb-st-mendesak{--vkb-s2:#fcd34d;--vkb-chip-bg:#fffbeb;--vkb-chip-fg:#92400e}
${P} .vkb-banner.vkb-banner{background:rgba(12,24,72,.58)!important;border-color:color-mix(in srgb,var(--vkb-s2) 40%,transparent)!important;border-left:4px solid var(--vkb-s2)!important;border-radius:14px!important;padding:10px 14px!important}
${PG} .vkb-banner.vkb-banner{background:rgba(5,10,32,.62)!important}
${P} .vkb-banner.vkb-banner>span:nth-child(-n+2){color:var(--vkb-s2)!important}
${P} .vkb-banner.vkb-banner>span:nth-child(3){color:rgba(255,255,255,.92)!important}
${P} .vkb-banner.vkb-banner>span:last-child{background:var(--vkb-chip-bg)!important;color:var(--vkb-chip-fg)!important;border-color:color-mix(in srgb,var(--vkb-chip-fg) 30%,transparent)!important;border-radius:999px!important;padding:3px 12px!important;font-size:11px!important}
/* gelap: chip tidak terang (aturan isi gelap: tidak ada latar terang) - tint status di atas kaca gelap */
${PG} .vkb-banner.vkb-banner>span:last-child{background:color-mix(in srgb,var(--vkb-s2) 18%,transparent)!important;color:var(--vkb-s2)!important;border-color:color-mix(in srgb,var(--vkb-s2) 45%,transparent)!important}
}
/* Rekap Tahunan (kelas rkt-*): pembungkus biru dilepas (kartu isi = kaca), bilah filter & kartu angka = kartu putih bulat */
${P} .rkt-latar{background:transparent;border-color:transparent;margin:0;padding:4px 0 12px}
${P} .rkt-panel,${P} .rkt-kotak{background:var(--vkb-kartu-dalam);border-radius:18px;box-shadow:var(--vkb-bayang-dalam)}
${P} .rkt-panel,${P} .rkt-kotak:not(.rkt-kuning){border-color:transparent}
${P} .rkt-kotak.rktKotakBtn:hover{border-color:var(--ks-done)} /* hover kartu Terpacking (rktKotakBtn) tetap */
${PG} .rkt-panel,${PG} .rkt-kotak:not(.rkt-kuning){border-color:var(--vkb-kaca-garis)}
${P} .rkt-tabel-wadah.rkt-panel{border-radius:14px}
${P} .rkt-kendali.rkt-panel{padding:10px 16px}
${PD} .rkt-kotak{padding:14px 16px}
${PD} .rkt-ikon{width:40px;height:40px}
${P} .rkt-ikon{border-radius:12px}
${PD} .rkt-kotak .rkt-angka{font-size:24px}
${P} .rktUnduhBtn:not(:disabled){background:#15803d linear-gradient(135deg,#15803d,#166534);border-color:#166534;border-radius:12px;box-shadow:0 4px 12px rgba(21,128,61,.35)}
${P} .rkt-lencana-netral{border-radius:999px;border:1px solid color-mix(in srgb,var(--rkt-biru) 35%,transparent);padding:1px 9px}
${P} .rkt-lencana-kecil{border-radius:999px;border:1px solid color-mix(in srgb,var(--ks-penting) 40%,transparent);padding:1px 9px}
${P} .rkt-waspada{border-left:4px solid #f59e0b;border-radius:14px}
${P} .rktBatangBtn:not([data-aktif="1"]) .rkt-batang{background:linear-gradient(180deg,#60a5fa,#1d4ed8)}
${PG} .rktBatangBtn:not([data-aktif="1"]) .rkt-batang{background:linear-gradient(180deg,#93c5fd,#3b82f6)}
${P} .rkt-batang{width:min(28px,75%);border-radius:6px 6px 0 0}
/* Kalender gelap: sel kosong di luar bulan (#fafafa, tidak ada di jaring T2) - sudah putih sebelum T5; hanya Dashboard */
${PG} ${latar(['#fafafa'])}{background:color-mix(in srgb,#fff 4%,transparent)!important}
/* Aktivitas Panel: kartu panel bulat. box-shadow TIDAK disentuh: strip status 5px kartu = inset box-shadow (AktivitasPanelTab .akp-kartu.n-*) */
${P} .akp-kartu{border-radius:18px}
/* fallback T5 (SETELAH aturan penuh: spesifisitas sama -> urutan menentukan): transparansi dikurangi -> kartu & banner pekat */
@media (prefers-reduced-transparency:reduce){
  ${P}{--vkb-kaca:var(--vkb-isi-pekat)}
  ${PG}{--vkb-kaca:#0c1640}
  ${P} .vkb-banner.vkb-banner{background:#0c1f63!important}
  ${PG} .vkb-banner.vkb-banner{background:#08133d!important}
}
@media (prefers-reduced-motion:reduce){
  ${K} .erp-sb .erp-nav-item{transition:none}
  ${D} .vkb-kaca.vkb-kaca,${DG} .vkb-kaca.vkb-kaca,${D} .vkb-kaca.vkb-stat,${DG} .vkb-kaca.vkb-stat{transition:none}
  ${D} .vkb-kaca.vkb-stat:hover{transform:none}
}
@media print{
  ${K} .erp-wrap{background:#fff;padding:0}
  ${K} .erp-sb,${K} .erp-topbar,${K} .erp-body{box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none}
  ${K} .erp-topbar::before{display:none}
  ${K} .erp-body{background:#fff;border:0}
  ${D} .vkb-kaca.vkb-kaca,${DG} .vkb-kaca.vkb-kaca{box-shadow:none!important}
  ${D} .vkb-rh .vkb-rh-kartu{box-shadow:none}
  ${P} .vkb-tabpil.vkb-tabpil,${P} .rkt-panel,${P} .rkt-kotak,${P} .rktUnduhBtn{box-shadow:none!important}
  ${P} .vkb-kaca:has(>.vkb-tabpil)>*{box-shadow:none!important} /* terpisah: browser tanpa :has membuang hanya aturan ini */
  ${P} .vkb-tabpil .vkb-tab[data-tab-aktif="1"]{box-shadow:none}
}
`
