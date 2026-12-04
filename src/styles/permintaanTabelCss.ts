// GAYA TABEL PERMINTAAN BARANG ADMIN (18 Nov 2026, tampilan saja - keputusan user). Dipakai tab Riwayat (Tahap 1) &
// Menunggu Persetujuan (Tahap 2) di PermintaanAdminTab.tsx. Senada tabel Riwayat Inventaris & Maintenance (token tema,
// header huruf kapital kecil abu, lencana bulat bertitik, teks sekunder abu).
// - Nama kelas berawalan "pbt-" (tanpa "card"/"modal": aturan gelap globalCss.ts memaksa elemen ber-nama itu).
// - globalCss.ts memaksa SEMUA <table> di tema gelap dgn !important (th navy #1e3a8a, baris selang-seling, garis td
//   #1e2330 yg nyaris tak terlihat). Di sini ditimpa HANYA untuk tabel .pbt-tbl (spesifisitas lebih tinggi + !important)
//   supaya garis antar baris tetap jelas & header abu lembut - aturan global tidak disentuh.
// - HP (<=768px & html[data-mobile]): baris jadi blok bertumpuk lewat aturanHp (satu sumber, lihat styles/responsif.ts).
import { aturanHp } from './responsif'

export const PERMINTAAN_TABEL_CSS = `
.pbt{--pbt-card:var(--card-bg,#fff);--pbt-fg:var(--text-primary,#16202e);--pbt-mute:#5d6b7e;--pbt-line:#cdd5e1;--pbt-head:#f1f4f8;--pbt-grp:#f7f9fc;
  --pbt-ok:#15803d;--pbt-no:#b91c1c;color:var(--pbt-fg);font-size:13px;line-height:1.4;text-align:left}
[data-theme="dark"] .pbt{--pbt-mute:#9aa6bd;--pbt-line:#3a4260;--pbt-head:#232739;--pbt-grp:#1f2333;--pbt-ok:#4ade80;--pbt-no:#f87171}
.pbt *{box-sizing:border-box}
.pbt .pbt-tw{overflow:auto;max-height:max(560px,calc(100vh - 300px));background:var(--pbt-card);border:1px solid var(--pbt-line);border-radius:10px}
.pbt .pbt-tbl{border-collapse:separate;border-spacing:0;width:100%}
.pbt .pbt-tbl th,.pbt .pbt-tbl td{padding:8px 10px;border-bottom:1px solid var(--pbt-line);text-align:left;vertical-align:top;background:var(--pbt-card)}
.pbt .pbt-tbl th{position:sticky;top:0;z-index:2;background:var(--pbt-head);color:var(--pbt-mute);font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
.pbt .pbt-tbl tr.pbt-grp td{background:var(--pbt-grp);color:var(--pbt-mute);font-size:11.5px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;padding:7px 10px}
.pbt .pbt-tbl tbody:last-child tr:last-child td{border-bottom:0}
.pbt .pbt-nw{white-space:nowrap}
.pbt .pbt-mute{color:var(--pbt-mute);font-size:12px}
.pbt .pbt-jam{display:block;color:var(--pbt-mute);font-size:12px}
.pbt .pbt-wrap{overflow-wrap:anywhere;min-width:120px}
.pbt .pbt-nama{font-weight:700}
.pbt .pbt-jenis{display:inline-block;margin-left:6px;font-size:10px;font-weight:700;padding:1px 6px;border-radius:5px;border:1px solid var(--pbt-line);color:var(--pbt-mute);vertical-align:1px;white-space:nowrap}
.pbt .pbt-qty{white-space:nowrap;font-variant-numeric:tabular-nums;font-weight:700}
.pbt .pbt-st{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:700;padding:2px 9px;border-radius:99px;white-space:nowrap}
.pbt .pbt-st::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.pbt .st-menunggu{color:#92400e;background:#fef3c7}
.pbt .st-disetujui{color:#1d4ed8;background:#e3ebff}
.pbt .st-siap{color:#0f766e;background:#d5f5ee}
.pbt .st-selesai{color:#166534;background:#dcf5e5}
.pbt .st-ditolak_admin,.pbt .st-ditolak_gudang{color:#b91c1c;background:#fde0e0}
.pbt .st-lain{color:#475569;background:#eef1f5}
[data-theme="dark"] .pbt .st-menunggu{color:#fcd34d;background:#3b2c0e}
[data-theme="dark"] .pbt .st-disetujui{color:#93b4ff;background:#1b2a4d}
[data-theme="dark"] .pbt .st-siap{color:#5eead4;background:#123a36}
[data-theme="dark"] .pbt .st-selesai{color:#86efac;background:#143522}
[data-theme="dark"] .pbt .st-ditolak_admin,[data-theme="dark"] .pbt .st-ditolak_gudang{color:#fca5a5;background:#431b1b}
[data-theme="dark"] .pbt .st-lain{color:#cbd5e1;background:#2a2f42}
.pbt .pbt-alur{display:flex;flex-direction:column;gap:2px;font-size:12px;min-width:175px}
.pbt .pbt-alur .ok{color:var(--pbt-ok)}
.pbt .pbt-alur .no{color:var(--pbt-no)}
.pbt .pbt-alur .belum{color:var(--pbt-mute)}
.pbt .pbt-wkt{white-space:nowrap}
.pbt .pbt-alur b{font-weight:700}
.pbt .pbt-alasan{color:var(--pbt-mute);font-size:11.5px;padding-left:14px;overflow-wrap:anywhere}
.pbt-pilih{height:36px}
.pbt-hitung{margin-left:auto;font-size:12.5px;font-weight:600;color:#475569}
[data-theme="dark"] .pbt-hitung{color:#9aa6bd}
[data-theme="dark"] .pbt .pbt-tbl th{background:var(--pbt-head)!important;color:var(--pbt-mute)!important;border-color:var(--pbt-line)!important}
[data-theme="dark"] .pbt .pbt-tbl td{background:var(--pbt-card)!important;color:var(--pbt-fg)!important;border-color:var(--pbt-line)!important}
[data-theme="dark"] .pbt .pbt-tbl tr.pbt-grp td{background:var(--pbt-grp)!important;color:var(--pbt-mute)!important}
[data-theme="dark"] .pbt .pbt-tbl thead tr{background:transparent!important}
/* MENUNGGU PERSETUJUAN (Tahap 2): blok per proyek+panel+divisi, tombol aksi, pilih banyak. Tombol berkelas "pbtBtn"
   (mengandung "Btn") supaya aturan tombol tema gelap global (globalCss.ts :not([class*="Btn"])) tidak menimpa. */
.pbt.pbt-daftar-blok{display:flex;flex-direction:column;gap:14px}
.pbt .pbt-pilihbar{position:sticky;top:0;z-index:6;display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 12px;border-radius:10px;background:#e3ebff;color:#1e3a8a;border:1px solid #bfd0ff}
[data-theme="dark"] .pbt .pbt-pilihbar{background:#1b2a4d;color:#dbe6ff;border-color:#2c4170}
.pbt .pbt-blok{background:var(--pbt-card);border:1px solid var(--pbt-line);border-radius:10px;overflow:hidden}
.pbt .pbt-blok-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;background:var(--pbt-grp);border-bottom:1px solid var(--pbt-line)}
.pbt .pbt-blok-judul{display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:1;min-width:0}
.pbt .pbt-blok-judul b{overflow-wrap:anywhere}
.pbt .pbt-div{font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px;background:var(--pbt-head);border:1px solid var(--pbt-line);color:var(--pbt-mute);white-space:nowrap}
.pbt .pbt-blok-aksi{display:flex;gap:6px;flex-wrap:wrap}
.pbtBtn{font:inherit;font-size:12.5px;font-weight:700;border-radius:8px;padding:6px 12px;min-height:34px;cursor:pointer;border:1px solid var(--pbt-line,#cdd5e1);background:var(--card-bg,#fff);color:var(--text-primary,#1e293b);white-space:nowrap}
.pbtBtn-ok{background:#15803d;border-color:#15803d;color:#fff}
.pbtBtn-no{background:transparent;border-color:#dc2626;color:#b91c1c}
[data-theme="dark"] .pbtBtn-no{color:#fca5a5;border-color:#f87171}
.pbtBtn:disabled{opacity:.55;cursor:not-allowed}
.pbtBtn:focus-visible,.pbt .pbt-cek:focus-visible,.pbt .pbt-qty-in:focus-visible{outline:2px solid #1d4ed8;outline-offset:2px}
.pbt .pbt-cek{width:18px;height:18px;cursor:pointer;accent-color:#1d4ed8;margin:0}
.pbt .pbt-menunggu th{position:static}
/* Lebar kolom tetap -> kolom sejajar antar blok (tiap blok tabel sendiri). Barang mengambil sisa. */
.pbt .pbt-menunggu{table-layout:fixed}
.pbt .pbt-menunggu th.m-pilih{width:44px}
.pbt .pbt-menunggu th.m-tipe-h{width:72px}
.pbt .pbt-menunggu th.m-qty-h{width:170px}
.pbt .pbt-menunggu th.m-peminta-h{width:130px}
.pbt .pbt-menunggu th.m-diminta-h{width:96px}
.pbt .pbt-menunggu th.m-aksi-h{width:184px}
.pbt .pbt-menunggu td.m-peminta{overflow-wrap:anywhere}
.pbt .pbt-qty-baris{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.pbt .pbt-qty-in{width:84px;padding:5px 8px;border-radius:6px;border:1.5px solid var(--pbt-line);font:inherit;font-weight:700;color:var(--pbt-fg);background:var(--pbt-card)}
.pbt .pbt-diubah{display:block;font-size:11px;color:#92400e;font-weight:600;margin-top:2px}
[data-theme="dark"] .pbt .pbt-diubah{color:#fcd34d}
.pbt .pbt-aksi-baris{display:inline-flex;gap:6px;white-space:nowrap}
.pbt-cari{height:36px}
.pbt-teks-warn{color:#b45309}
.pbt-teks-bad{color:#b91c1c}
[data-theme="dark"] .pbt-teks-warn{color:#fcd34d}
/* (26 Nov 2026) tombol "Koreksi qty" di kolom Alur Riwayat - aksi sekunder amber, pasangan mode gelap */
.pbt .pbt-koreksi{color:#b45309;border:1.5px solid #d97706;background:transparent}
[data-theme="dark"] .pbt .pbt-koreksi{color:#fcd34d;border-color:#f59e0b}
[data-theme="dark"] .pbt-teks-bad{color:#fca5a5}
.pbt .pbt-cek-area{display:inline-flex;align-items:center;justify-content:center;cursor:pointer;margin:0}
.pbt .pbt-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
/* (1 Des 2026) MERK - kolom tabel & baris "Merk: ..." di dialog. Kelas tanpa awalan .pbt supaya berlaku juga di dialog. */
.pbt-merk{font-weight:800;overflow-wrap:anywhere;color:var(--text-primary,#16202e)}
.pbt-merk-kosong{color:#64748b;font-weight:500}
[data-theme="dark"] .pbt-merk-kosong{color:#9aa6bd}
.pbt-merk-baris{display:block;font-size:12.5px;margin-top:2px;overflow-wrap:anywhere;color:#5d6b7e}
[data-theme="dark"] .pbt-merk-baris{color:#9aa6bd}
.rekap-nama{background:none;border:none;padding:4px 0;min-height:40px;cursor:pointer;font-family:inherit;font-size:13px;color:#1e293b;font-weight:600;text-align:left;display:flex;align-items:center;gap:6px;border-radius:6px}
.rekap-nama .rekap-panah{display:inline-block;width:10px;color:#64748b;transition:transform .15s}
.rekap-nama[aria-expanded="true"] .rekap-panah{transform:rotate(90deg)}
.rekap-nama .rekap-nama-teks{text-decoration:underline;text-decoration-color:#cbd5e1;text-underline-offset:3px}
.rekap-nama:focus-visible,.rekap-ulang:focus-visible,.rekap-cek input:focus-visible{outline:2px solid #1d4ed8;outline-offset:2px}
.rekap-cek{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600;color:#475569;cursor:pointer;min-height:40px;padding:0 4px}
.rekap-cek input{width:18px;height:18px;margin:0;cursor:pointer}
.rekap-rinci-sel{padding:8px 14px 12px 14px;background:#f8fafc}
.rekap-pesan{font-size:12.5px;color:#475569}
.rekap-galat{font-size:12.5px;color:#b91c1c}
.rekap-ulang{background:none;border:none;color:#1d4ed8;font-weight:700;cursor:pointer;text-decoration:underline;font-family:inherit;font-size:12.5px;min-height:40px;padding:0 6px}
.rekap-rinci{width:100%;border-collapse:collapse;font-size:12.5px;min-width:620px}
.rekap-rinci th{padding:4px 8px;font-weight:700;font-size:12px;border-bottom:1px solid #e2e8f0;text-align:left;color:#475569}
.rekap-rinci td{padding:5px 8px;border-bottom:1px solid #eef2f7;color:#1e293b}
.rekap-rinci .num{text-align:right;font-weight:700;white-space:nowrap}
.rekap-rinci .ket{color:#475569;overflow-wrap:anywhere}
[data-theme="dark"] .rekap-nama{color:var(--text-primary,#e5e7eb)}
[data-theme="dark"] .rekap-nama .rekap-panah{color:#9aa6bd}
[data-theme="dark"] .rekap-nama .rekap-nama-teks{text-decoration-color:#475569}
[data-theme="dark"] .rekap-nama:focus-visible,[data-theme="dark"] .rekap-ulang:focus-visible,[data-theme="dark"] .rekap-cek input:focus-visible{outline-color:#93c5fd}
[data-theme="dark"] .rekap-cek{color:#cbd5e1}
[data-theme="dark"] .rekap-rinci-sel{background:#141821}
[data-theme="dark"] .rekap-pesan,[data-theme="dark"] .rekap-rinci th,[data-theme="dark"] .rekap-rinci .ket{color:#b8c2d6}
[data-theme="dark"] .rekap-galat{color:#fca5a5}
[data-theme="dark"] .rekap-ulang{color:#93c5fd}
[data-theme="dark"] .rekap-rinci th,[data-theme="dark"] .rekap-rinci td{border-bottom-color:#2a3142}
[data-theme="dark"] .rekap-rinci td{color:var(--text-primary,#e5e7eb)}
.pbt-merk-coret{color:#5d6b7e;font-weight:500;text-decoration:line-through}
[data-theme="dark"] .pbt-merk-coret{color:#9aa6bd}
/* (4 Des 2026) tabel rekap (.rekap-kotak, Rekap per Panel & folder Arsip): latar & warna inline dirancang terang -> di mode gelap
   kotak tetap TERANG utuh (sebelumnya bisa campur: kotak putih + teks/rincian bertema gelap). Satu aturan utk kedua layar. */
[data-theme="dark"] .rekap-kotak{background:#fff!important;border-color:#cbd5e1!important;color-scheme:light;--text-primary:#1e293b}
[data-theme="dark"] .rekap-kotak .pbt-merk-kosong,[data-theme="dark"] .rekap-kotak .pbt-merk-coret,[data-theme="dark"] .rekap-kotak .rekap-nama .rekap-panah{color:#64748b}
[data-theme="dark"] .rekap-kotak .pbt-merk-ganti{background:#ffedd5;color:#9a3412}
[data-theme="dark"] .rekap-kotak .pbt-merk-alasan{color:#9a3412}
[data-theme="dark"] .rekap-kotak .rekap-nama{color:#1e293b}
[data-theme="dark"] .rekap-kotak .rekap-nama .rekap-nama-teks{text-decoration-color:#cbd5e1}
[data-theme="dark"] .rekap-kotak .rekap-nama:focus-visible,[data-theme="dark"] .rekap-kotak .rekap-ulang:focus-visible{outline-color:#1d4ed8}
[data-theme="dark"] .rekap-kotak .rekap-rinci-sel{background:#f8fafc}
[data-theme="dark"] .rekap-kotak .rekap-pesan,[data-theme="dark"] .rekap-kotak .rekap-rinci th,[data-theme="dark"] .rekap-kotak .rekap-rinci .ket{color:#475569}
[data-theme="dark"] .rekap-kotak .rekap-galat{color:#b91c1c}
[data-theme="dark"] .rekap-kotak .rekap-ulang{color:#1d4ed8}
[data-theme="dark"] .rekap-kotak .rekap-rinci th,[data-theme="dark"] .rekap-kotak .rekap-rinci td{border-bottom-color:#e2e8f0}
[data-theme="dark"] .rekap-kotak .rekap-rinci td{color:#1e293b}
/* (4 Des 2026, perbaikan) aturan global tema gelap (globalCss.ts) memaksa latar td/th/thead GELAP dgn !important -> di dalam kotak terang
   teks gelap di atas sel gelap. Di sini latar sel dikembalikan ke latar baris/kotak terang (spesifisitas di atas aturan global; hanya
   di dalam .rekap-kotak, tidak merembet ke tabel lain). Mode terang tidak tersentuh (semua aturan berawalan [data-theme="dark"]). */
[data-theme="dark"] .rekap-kotak table{background:transparent!important}
[data-theme="dark"] .rekap-kotak table thead tr:nth-child(n){background:#f8fafc!important}
[data-theme="dark"] .rekap-kotak table tr:nth-child(n) th{background:transparent!important;color:#475569!important;border-color:#e2e8f0!important}
[data-theme="dark"] .rekap-kotak table tbody tr:nth-child(n) td{background:transparent!important;border-color:#e2e8f0!important;color:#1e293b!important}
[data-theme="dark"] .rekap-kotak table tbody tr:nth-child(n) td.rekap-rinci-sel{background:#f8fafc!important}
[data-theme="dark"] .rekap-kotak table tfoot tr:nth-child(n) td{background:#eff6ff!important;color:#1d4ed8!important;border-color:#dbeafe!important}
.pbt-merk-ganti{display:inline-block;margin-left:6px;font-size:12px;font-weight:700;padding:1px 6px;border-radius:5px;background:#ffedd5;color:#9a3412;white-space:normal}
[data-theme="dark"] .pbt-merk-ganti{background:#431407;color:#fdba74}
.pbt-merk-alasan{display:block;margin-top:2px;font-size:12px;font-weight:500;color:#9a3412;overflow-wrap:anywhere}
[data-theme="dark"] .pbt-merk-alasan{color:#fdba74}
.pbt-merk-cek{display:inline-block;margin-left:6px;font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:5px;background:#fef3c7;color:#92400e;white-space:normal;cursor:help}
[data-theme="dark"] .pbt-merk-cek{background:#3b2c0e;color:#fcd34d}
.pbt .pbt-tbl td.c-merk,.pbt .pbt-tbl td.m-merk{overflow-wrap:anywhere;min-width:90px;max-width:160px}
.pbt .pbt-tbl td.c-merk .pbt-merk-cek,.pbt .pbt-tbl td.m-merk .pbt-merk-cek{display:block;margin:3px 0 0;width:fit-content}
.pbt .pbt-menunggu th.m-merk-h{width:130px}
/* Layar <=1200px: kolom Divisi disembunyikan (sudah tertera di baris judul kelompok) supaya tabel muat tanpa gulir di 1100px. */
@media (max-width:1200px){.pbt .pbt-tbl th.c-divisi,.pbt .pbt-tbl td.c-divisi{display:none}
  /* (1 Des 2026) kolom Merk baru: lebar dirapatkan supaya Barang tetap terbaca & tabel muat di 1100px */
  .pbt .pbt-tbl td.c-merk{min-width:70px;max-width:120px}
  .pbt .pbt-alur{min-width:150px}
  .pbt .pbt-menunggu th.m-merk-h{width:96px}
  .pbt .pbt-menunggu th.m-qty-h{width:140px}
  .pbt .pbt-menunggu th.m-peminta-h{width:100px}}
${aturanHp(768, `
.pbt .pbt-tw{max-height:none;overflow:visible}
.pbt .pbt-tbl thead{display:none}
.pbt .pbt-tbl,.pbt .pbt-tbl tbody{display:block}
.pbt .pbt-tbl tr{display:grid;grid-template-columns:minmax(0,1fr) auto auto;grid-template-areas:"barang qty status" "merk merk merk" "proyek proyek proyek" "diminta peminta peminta" "alur alur alur";column-gap:8px;row-gap:3px;padding:10px 12px;border-bottom:1px solid var(--pbt-line)}
.pbt .pbt-tbl tbody:last-child tr:last-child{border-bottom:0}
.pbt .pbt-tbl tr.pbt-grp{display:block;padding:7px 12px;background:var(--pbt-grp)}
.pbt .pbt-tbl td{display:block;border:0;padding:0;background:transparent;min-width:0}
.pbt .pbt-tbl tr.pbt-grp td{padding:0}
.pbt .pbt-tbl td.c-barang{grid-area:barang}
.pbt .pbt-tbl td.c-qty{grid-area:qty;text-align:right}
.pbt .pbt-tbl td.c-merk,.pbt .pbt-menunggu td.m-merk{max-width:none;min-width:0;font-size:12.5px}
.pbt .pbt-tbl td.c-merk{grid-area:merk}
.pbt .pbt-tbl td.c-merk::before,.pbt .pbt-menunggu td.m-merk::before{content:"Merk: ";color:var(--pbt-mute);font-weight:500}
.pbt .pbt-tbl td.c-merk .pbt-merk-cek,.pbt .pbt-menunggu td.m-merk .pbt-merk-cek{display:inline-block;margin:0 0 0 6px}
.pbt .pbt-tbl td.c-status{grid-area:status}
.pbt .pbt-tbl td.c-proyek{grid-area:proyek}
.pbt .pbt-tbl td.c-diminta{grid-area:diminta}
.pbt .pbt-tbl td.c-peminta{grid-area:peminta;text-align:right;color:var(--pbt-mute)!important;font-size:12px}
.pbt .pbt-tbl td.c-peminta::before{content:"oleh ";color:var(--pbt-mute)}
.pbt .pbt-tbl td.c-divisi{display:none}
.pbt .pbt-tbl td.c-alur{grid-area:alur;margin-top:4px}
.pbt .pbt-alur{min-width:0}
.pbt .pbt-wrap{min-width:0}
.pbt .pbt-jam{display:inline;margin-left:4px}
.pbt-pilih{height:40px}
.pbt .pbt-menunggu tr{grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:"pilih barang tipe" ". merk merk" ". qty qty" ". peminta diminta" "aksi aksi aksi"}
.pbt .pbt-menunggu td.m-merk{grid-area:merk}
.pbt .pbt-menunggu td.m-pilih{grid-area:pilih;width:auto}
.pbt .pbt-menunggu td.m-barang{grid-area:barang}
.pbt .pbt-menunggu td.m-tipe{grid-area:tipe}
.pbt .pbt-menunggu td.m-qty{grid-area:qty;margin-top:4px}
.pbt .pbt-menunggu td.m-peminta{grid-area:peminta;color:var(--pbt-mute)!important;font-size:12px}
.pbt .pbt-menunggu td.m-diminta{grid-area:diminta;text-align:right;color:var(--pbt-mute)!important;font-size:12px}
.pbt .pbt-menunggu td.m-aksi{grid-area:aksi;margin-top:8px}
.pbt .pbt-aksi-baris{display:flex;width:100%}
.pbt .pbt-aksi-baris .pbtBtn{flex:1;min-height:44px}
.pbt .pbt-blok-aksi{width:100%}
.pbt .pbt-blok-aksi .pbtBtn{flex:1;min-height:44px}
.pbt .pbt-pilihbar .pbtBtn{min-height:44px}
.pbt .pbt-cek{width:22px;height:22px}
.pbt .pbt-cek-area{min-width:44px;min-height:44px;margin:-10px 0 -10px -10px}
.pbt-cari{height:40px}
.pbt .pbt-aksi-baris{gap:14px}
.pbt .pbt-blok-aksi{gap:14px}
.pbt .pbt-qty-in{min-height:40px;width:110px}
.pbt .pbt-konfirmasi{min-height:40px}
.pbt .pbt-koreksi{min-height:40px}
`)}
`
