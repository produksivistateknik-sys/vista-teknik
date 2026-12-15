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
//   (borderRadius/ukuran inline). Tidak ada pemilih [style*=...] baru.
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

export const CSS_KACA_BIRU = `
${K}{--vkb-biru-tua:#1e3a8a;--vkb-biru:#1d4ed8;--vkb-biru-muda:#3b82f6;--vkb-biru-2:#2563eb;
  --vkb-gradien:linear-gradient(135deg,var(--vkb-biru-tua) 0%,var(--vkb-biru) 55%,var(--vkb-biru-muda) 100%);
  --vkb-sb:rgba(30,58,138,.62);--vkb-sb-pekat:#1e3a8a;--vkb-garis:rgba(255,255,255,.22);
  --vkb-atas:rgba(255,255,255,.86);--vkb-atas-pekat:#fff;--vkb-atas-garis:rgba(255,255,255,.7);
  --vkb-isi:rgba(240,242,245,.97);--vkb-isi-pekat:#f0f2f5;--vkb-isi-garis:rgba(255,255,255,.7);
  --vkb-cari:rgba(255,255,255,.7);--vkb-cari-garis:rgba(30,58,138,.22);--vkb-cari-teks:#0f172a;--vkb-cari-ph:#475569;
  --vkb-bayang:0 10px 30px rgba(15,23,42,.22);--vkb-pendar:0 4px 14px rgba(59,130,246,.55);
  --vkb-teks-sb:#fff;--vkb-teks-sb-2:#dbeafe;--vkb-fokus:#fff;--vkb-fokus-atas:#1d4ed8}
${KG}{--vkb-sb:rgba(15,17,23,.55);--vkb-sb-pekat:#16181f;--vkb-garis:rgba(255,255,255,.14);
  --vkb-atas:rgba(22,24,31,.84);--vkb-atas-pekat:#16181f;--vkb-atas-garis:rgba(255,255,255,.12);
  --vkb-isi:rgba(15,17,23,.95);--vkb-isi-pekat:#0f1117;--vkb-isi-garis:rgba(255,255,255,.12);
  --vkb-cari:rgba(34,37,54,.8);--vkb-cari-garis:rgba(255,255,255,.14);--vkb-cari-teks:#e2e8f0;--vkb-cari-ph:#94a3b8;
  --vkb-bayang:0 10px 30px rgba(0,0,0,.4);--vkb-fokus-atas:#93c5fd}

/* bingkai: gradien hanya di .erp-wrap (latar, bukan filter -> tidak membuat containing block) */
${K} .erp-wrap{background:var(--vkb-gradien);padding:8px;gap:8px}
${KG} .erp-wrap{background:linear-gradient(rgba(15,17,23,.55),rgba(15,17,23,.55)),var(--vkb-gradien)}

/* sidebar kaca (blur 14, sudut 18) */
${K} .erp-sb{height:auto;background:var(--vkb-sb);border:1px solid var(--vkb-garis);border-radius:18px;box-shadow:var(--vkb-bayang);
  -webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
${K} .erp-sb-head,${K} .erp-sb-foot{background:transparent;border-color:var(--vkb-garis)}
${K} .erp-nav-grp{color:var(--vkb-teks-sb-2)}
${KG} .erp-nav-grp{color:var(--vkb-teks-sb-2)!important}
${K} .erp-sb .erp-nav-item{color:var(--vkb-teks-sb);background:transparent;border-radius:999px;transition:background-color .12s}
${K} .erp-sb .erp-nav-item:hover{background:rgba(255,255,255,.12);color:var(--vkb-teks-sb)}
/* pil aktif: #1d4ed8 -> #2563eb (teks putih >= 5,2:1; ujung #3b82f6 hanya 3,7:1 - gagal AA) */
${K} .erp-sb .erp-nav-item.active{background:linear-gradient(135deg,var(--vkb-biru),var(--vkb-biru-2));box-shadow:var(--vkb-pendar);color:#fff;font-weight:600}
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
@media (prefers-reduced-motion:reduce){
  ${K} .erp-sb .erp-nav-item{transition:none}
}
@media print{
  ${K} .erp-wrap{background:#fff;padding:0}
  ${K} .erp-sb,${K} .erp-topbar,${K} .erp-body{box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none}
  ${K} .erp-topbar::before{display:none}
  ${K} .erp-body{background:#fff;border:0}
}
`
