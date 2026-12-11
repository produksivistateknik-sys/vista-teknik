// REKAP TAHUNAN PRODUKSI (9 Des 2026) - tab Dashboard menggantikan "Panel List". Data & aturan: lib/rekapTahunan.ts.
// Tahap 1: muat sekali per sesi + tabel kolom rekap + penanda data. Tahap 2: pilihan Tahun & "Berdasarkan" (Tanggal WO /
// Tanggal selesai), opsi "Sertakan perkiraan dari tanggal arsip" (default mati), kartu ringkasan + grafik batang per bulan,
// filter AutoFilter di header kolom. Kartu & grafik mengikuti tahun, dasar, opsi, DAN saringan kolom (= isi tabel) - KECUALI kartu
// Terpacking (12 Des): selalu tanggal packing = baris bulan terpilih / Total tabel Terpacking per bulan (tidak ikut Berdasarkan).
// Gaya: kelas rkt-* (tanpa kata card/modal), tombol berkelas ...Btn (lolos aturan tombol global mode gelap), teks redup lewat
// token --text-secondary, kotak galat/lencana berwarna eksplisit (terbaca di terang & gelap).
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import {
  muatDataRekapSesi, susunBarisRekap, fmtTglRekap, DATA_SEJAK, tahunTersedia, barisTahun, ringkasRekap, perBulanRekap, NAMA_BULAN, nilaiKolomRekap, kunciUrutKolomRekap,
  barisBulan, SEMUA_BULAN, barisTerpackingTahun, terpackingPerBulan, totalTerpacking, angkaKartuTerpacking, ketKartuTerpacking, sumberDaftarSaringan,
  type BarisRekap, type DasarRekap, type StatusRekap,
} from '../lib/rekapTahunan'
import { hariIniWib } from '../lib/tanggalWib'
import { AutoFilterKolom } from './ui/AutoFilterKolom'
import { CSS_AUTOFILTER, terapkanSaringan, type SaringanKolom } from '../lib/autoFilter'
import { TOKEN_KARTU_STATUS } from '../styles/tokenKartuStatus'
import { aturanHp } from '../styles/responsif'

const CSS_REKAP_TAHUNAN = `
/* PERCANTIK (10 Des 2026) - pembungkus .rkt-latar: token --rkt-* HANYA di lingkup ini (bukan :root). Pembungkus & kotak di
   dalamnya TANPA transform/filter/backdrop-filter/contain/will-change: panel AutoFilter memakai position:fixed. */
.rkt-latar{--rkt-latar:#eff6ff;--rkt-garis-biru:#bfdbfe;--rkt-kepala:#e8f0fe;--rkt-sorot:#f5f9ff;--rkt-biru:#1d4ed8;--rkt-biru-soft:#dbeafe;
  --rkt-fokus:#1d4ed8;--rkt-tautan:#1d4ed8;--rkt-batang:#3b82f6;--rkt-batang-aktif:#1d4ed8;
  margin:10px;padding:0 0 12px;background:var(--rkt-latar);border:1px solid var(--rkt-garis-biru);border-radius:12px}
[data-theme="dark"] .rkt-latar{--rkt-latar:#121a2e;--rkt-garis-biru:#26365c;--rkt-kepala:#1c2740;--rkt-sorot:#212c47;--rkt-biru:#bfdbfe;--rkt-biru-soft:#1e3a8a;
  --rkt-fokus:#93c5fd;--rkt-tautan:#93c5fd;--rkt-batang:#60a5fa;--rkt-batang-aktif:#93c5fd}
/* tombol "Coba lagi" di kotak galat (latar merah muda) tetap biru tua di mode gelap */
[data-theme="dark"] .rkt-galat{--rkt-tautan:#1d4ed8}
.rkt-judul{padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.rkt-panel{background:var(--card-bg,#fff);border:1px solid var(--border-color,#e2e8f0);border-radius:10px}
.rkt-tabel-wadah{margin:6px 12px 0;overflow-x:auto;min-height:320px}
.rkt-redup{color:var(--text-secondary,#64748b)}
/* bilah peringatan cell 0: <details> asli (isi & buka-tutup tetap), <summary> bergaya bilah kuning + "Lihat daftar" */
.rkt-waspada{margin:10px 12px 0;border:1px solid #fcd34d;border-radius:10px;background:var(--ks-nb-penting,#fffbe6);font-size:12px}
[data-theme="dark"] .rkt-waspada{border-color:#6b5a16}
.rkt-waspada-ikon{font-size:16px;flex:none}
.rkt-waspada-teks{flex:1 1 200px;min-width:0}
.rkt-waspada-aksi{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border:1px solid currentColor;border-radius:999px;font-size:11.5px;white-space:nowrap}
.rkt-waspada[open] .rkt-waspada-aksi .ti{rotate:180deg}
.rkt-waspada-daftar{margin:0;padding:8px 12px 10px 30px;border-top:1px solid #fcd34d;color:var(--text-primary,#1e293b);font-weight:400}
[data-theme="dark"] .rkt-waspada-daftar{border-top-color:#6b5a16}
/* lencana status di tabel (ukuran & bobot ikut isi sel) */
.rkt-lencana{display:inline-block;font-size:inherit;font-weight:400;border-radius:6px;padding:0 7px;white-space:nowrap}
.rkt-lencana[data-warna="hijau"]{background:var(--ks-done-soft);color:var(--ks-done)}
.rkt-lencana[data-warna="abu"]{background:var(--bg-tertiary,#f1f5f9);color:var(--text-secondary,#475569)}
.rkt-lencana[data-warna="kuning"]{background:var(--ks-penting-soft);color:var(--ks-penting)}
.rkt-jumlah{padding:12px 12px 0;font-size:11.5px}
.rkt-galat{margin:12px;padding:10px 12px;background:#fef2f2!important;border:1px solid #fecaca;color:#b91c1c!important;border-radius:8px;font-size:12px;font-weight:600}
.rktBtn{background:none;border:none;color:var(--rkt-tautan);font-weight:700;text-decoration:underline;cursor:pointer;min-height:40px;padding:0 6px;font-family:inherit;font-size:12px}
.rktBtn:focus-visible,.rkt-ringkas:focus-visible,.rkt-kendali select:focus-visible,.rkt-kendali input:focus-visible{outline:2px solid var(--rkt-fokus);outline-offset:2px}
.rkt-ringkas{cursor:pointer;font-weight:700;min-height:40px;display:flex;align-items:center;gap:6px 8px;flex-wrap:wrap;list-style:none;padding:8px 12px;color:var(--ks-penting,#8a5a00)}
.rkt-ringkas::-webkit-details-marker{display:none}
.rktUnduhBtn{min-height:36px;padding:0 14px;border-radius:8px;border:1px solid #15803d;background:#15803d;color:#fff;font-weight:700;font-size:12px;cursor:pointer;font-family:inherit}
.rktUnduhBtn:disabled{background:#e2e8f0;color:#475569;border-color:#cbd5e1;cursor:wait}
.rktUnduhBtn:focus-visible{outline:2px solid var(--rkt-fokus);outline-offset:2px}
.rkt-tabel{width:100%;min-width:1100px;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums;color:var(--text-primary,#1e293b)}
.rkt-tabel th,.rkt-tabel td{border:1px solid var(--border-color,#e2e8f0);padding:6px 8px;height:34px;box-sizing:border-box;text-align:center;vertical-align:middle;line-height:1.35;font-size:12px;font-weight:400}
.rkt-tabel th{position:relative;padding:6px 30px;background:var(--rkt-kepala,#e8f0fe);color:var(--text-primary,#1e293b);font-weight:700;white-space:nowrap;text-transform:none;letter-spacing:0}
.rkt-tabel td.rkt-nw{white-space:nowrap}
/* tanpa transform: induk ber-transform menjadikan panel AutoFilter (position:fixed) salah posisi & terpotong */
.rkt-th-filter{position:absolute;right:2px;top:0;bottom:0;display:flex;align-items:center}
.rkt-tabel .afBtn:not([data-aktif="1"]){color:#475569}
[data-theme="dark"] .rkt-tabel .afBtn:not([data-aktif="1"]){color:#cbd5e1}
.rkt-tabel td.rkt-bungkus{overflow-wrap:anywhere}
[data-theme="dark"] .rkt-tabel tr:nth-child(n) th{background:var(--rkt-kepala)!important;color:var(--text-primary)!important;border-color:var(--border-color)!important}
[data-theme="dark"] .rkt-tabel tbody tr:nth-child(n) td{background:var(--card-bg)!important;color:var(--text-primary)!important;border-color:var(--border-color)!important}
.rkt-tabel tbody tr:hover td{background:var(--rkt-sorot)}
[data-theme="dark"] .rkt-tabel tbody tr:nth-child(n):hover td{background:var(--rkt-sorot)!important}
.rkt-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.rkt-kendali{display:flex;gap:10px 14px;align-items:center;flex-wrap:wrap;padding:10px 13px;margin:0 12px 10px;font-size:12px}
.rkt-kendali label{display:inline-flex;align-items:center;gap:6px;min-height:36px}
.rkt-kendali select{height:32px;border:1px solid #cbd5e1;border-radius:6px;padding:0 8px;font-size:12px;font-family:inherit}
.rkt-kendali label{max-width:100%}
.rkt-kendali select{max-width:100%;min-width:0}
/* kartu ringkasan: ikon dlm kotak berwarna (data-warna) + angka + label; tinggi seragam per baris (grid-auto-rows:1fr) */
.rkt-kartu-baris{display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));grid-auto-rows:1fr;gap:8px;padding:0 12px}
.rkt-kotak{display:flex;align-items:center;gap:10px;min-width:0;border:1px solid var(--border-color,#e2e8f0);border-radius:10px;padding:10px 12px;background:var(--card-bg,#fff)}
.rkt-kotak[data-warna="biru"]{--rkt-ikon-bg:var(--rkt-biru-soft);--rkt-ikon-fg:var(--rkt-biru)}
.rkt-kotak[data-warna="hijau"]{--rkt-ikon-bg:var(--ks-done-soft);--rkt-ikon-fg:var(--ks-done)}
.rkt-kotak[data-warna="abu"]{--rkt-ikon-bg:var(--bg-tertiary,#f1f5f9);--rkt-ikon-fg:var(--text-secondary,#475569)}
.rkt-kotak[data-warna="kuning"]{--rkt-ikon-bg:var(--ks-penting-soft);--rkt-ikon-fg:var(--ks-penting)}
.rkt-ikon{flex:none;width:34px;height:34px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:18px;background:var(--rkt-ikon-bg);color:var(--rkt-ikon-fg)}
.rkt-isi{display:block;min-width:0}
.rkt-kotak .rkt-angka,.rkt-kotak .rkt-label{display:block}
.rkt-kotak .rkt-angka{font-size:20px;font-weight:800;line-height:1.15;color:var(--text-primary,#0f172a)}
.rkt-kotak .rkt-label{font-size:11.5px;line-height:1.3;color:var(--text-secondary,#475569);font-weight:600;white-space:nowrap}
.rkt-kotak.rkt-kuning .rkt-label{white-space:normal}
.rkt-kotak.rkt-kuning{border-color:#fcd34d}
/* lencana NETRAL rincian QTY (biru muda, bukan kuning peringatan); bertumpuk, boleh melipat di HP */
.rkt-rincian-qty{display:flex;flex-wrap:wrap;align-items:flex-start;gap:2px 4px}
.rkt-kotak.rkt-kotak-qty{flex-wrap:wrap;align-content:center;row-gap:1px} /* spesifisitas > aturan HP .rkt-kotak{gap} */
.rkt-kotak-qty .rkt-rincian-qty{flex-basis:100%;min-width:0}
.rkt-lencana-netral{display:inline-block;padding:0 7px;border-radius:6px;font-size:10.5px;font-weight:600;line-height:1.35;background:var(--rkt-biru-soft);color:var(--rkt-biru);white-space:normal}
.rkt-lencana-kecil{display:inline-block;margin-top:3px;padding:1px 7px;border-radius:6px;font-size:10.5px;font-weight:600;line-height:1.5;background:var(--ks-penting-soft);color:var(--ks-penting)}
/* grafik: kotak berjudul; sumbu kiri + garis bantu; batang diposisikan absolut (tinggi = nilai / puncak sumbu, angka di atas
   batang TIDAK memendekkan batang); kolom bulan = tombol (hover/ketuk/fokus -> teks pojok kanan atas). Lebar kolom sumbu &
   jarak di .rkt-grafik dan .rkt-batang-label WAJIB sama supaya label bulan lurus dgn batang. */
.rkt-grafik-bingkai{margin:10px 12px 0;padding:10px 0}
.rkt-grafik-kepala{display:flex;justify-content:space-between;align-items:flex-start;gap:4px 12px;flex-wrap:wrap;padding:0 12px}
.rkt-subjudul{font-size:13px;font-weight:700;color:var(--text-primary,#0f172a)}
.rkt-kecil{font-size:11px}
.rkt-grafik-info{font-size:12px;font-weight:700;color:var(--rkt-biru);font-variant-numeric:tabular-nums}
.rkt-grafik{display:grid;grid-template-columns:26px minmax(0,1fr);gap:4px;padding:20px 12px 0}
.rkt-sumbu{position:relative;height:140px}
.rkt-sumbu span{position:absolute;right:0;margin-bottom:-5px;font-size:10px;line-height:1;color:var(--text-secondary,#475569);font-variant-numeric:tabular-nums}
.rkt-plot{position:relative;height:140px;display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:4px;border-bottom:1px solid var(--border-color,#e2e8f0)}
.rkt-garis-bantu{position:absolute;left:0;right:0;border-top:1px dashed var(--border-color,#e2e8f0);pointer-events:none}
.rktBatangBtn{position:relative;height:100%;min-width:0;padding:0;margin:0;border:0;border-radius:4px;background:none;color:inherit;font:inherit;cursor:pointer}
.rktBatangBtn[data-aktif="1"]{background:var(--rkt-sorot)}
/* bulan terpilih (filter Bulan): garis tepi biru di kolom bulan + label tebal */
.rktBatangBtn[data-pilih="1"]{box-shadow:inset 0 0 0 2px var(--rkt-biru)}
.rkt-batang-label span.rkt-bulan-pilih{font-weight:800;color:var(--rkt-biru)}
.rktBatangBtn:focus-visible{outline:2px solid var(--rkt-fokus);outline-offset:1px}
.rkt-batang{position:absolute;left:0;right:0;bottom:0;margin:0 auto;width:min(22px,75%);background:var(--rkt-batang);border-radius:4px 4px 0 0}
.rktBatangBtn[data-aktif="1"] .rkt-batang{background:var(--rkt-batang-aktif)}
.rkt-batang-nilai{position:absolute;left:0;right:0;margin-bottom:3px;text-align:center;font-size:10.5px;font-weight:700;line-height:1;color:var(--text-primary,#0f172a)}
.rkt-nol{position:absolute;left:0;right:0;bottom:3px;text-align:center;font-size:12px;line-height:1;color:var(--text-secondary,#475569)}
.rkt-batang-label{display:grid;grid-template-columns:26px repeat(12,minmax(0,1fr));gap:4px;padding:5px 12px 0;font-size:10px;text-align:center;color:var(--text-primary,#0f172a)}
.rkt-batang-label .rkt-bulan-nol{color:var(--text-secondary,#475569)}
.rkt-catatan-grafik{font-size:10.5px;padding:6px 12px 0}
.rkt-ket-rinci{font-size:11px}
/* Revisi 11 Des: kartu Terpacking = tombol (kelas ...Btn -> lolos aturan tombol global mode gelap); tampil sama dgn .rkt-kotak */
.rktKotakBtn{width:100%;text-align:left;font:inherit;color:inherit;cursor:pointer;margin:0}
.rktKotakBtn:hover{border-color:var(--ks-done)}
.rktKotakBtn:focus-visible{outline:2px solid var(--rkt-fokus);outline-offset:2px}
.rkt-kotak .rkt-kotak-dasar{display:block;font-size:11px;line-height:1.3;font-weight:500;color:var(--text-secondary,#475569)} /* dasar kartu Terpacking (tanggal packing) */
.rkt-kotak-aksi{display:inline-flex;align-items:center;gap:3px;margin-top:3px;font-size:11px;font-weight:700;color:var(--ks-done)}
.rktKotakBtn[aria-expanded="true"] .rkt-kotak-aksi .ti{rotate:180deg}
/* kartu rincian Terpacking: TANPA transform/filter/contain (panel AutoFilter position:fixed); grafik memakai gaya grafik yg ada */
.rkt-rinci{margin:10px 12px 0;padding:10px 0 12px}
.rkt-rinci-tabel-wadah{margin:10px 12px 0;overflow-x:auto}
.rkt-rinci-tabel{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums;color:var(--text-primary,#1e293b)}
.rkt-rinci-tabel th,.rkt-rinci-tabel td{border:1px solid var(--border-color,#e2e8f0);padding:5px 8px;text-align:center;font-weight:400}
.rkt-rinci-tabel thead th{background:var(--rkt-kepala);font-weight:700}
.rkt-rinci-tabel tbody th{text-align:left}
.rkt-rinci-tabel tr[data-pilih="1"] th,.rkt-rinci-tabel tr[data-pilih="1"] td{background:var(--rkt-sorot);font-weight:700;box-shadow:inset 0 2px 0 var(--rkt-biru),inset 0 -2px 0 var(--rkt-biru)}
.rkt-rinci-tabel tfoot th,.rkt-rinci-tabel tfoot td{font-weight:800;border-top:2px solid var(--rkt-biru);background:var(--rkt-kepala)}
[data-theme="dark"] .rkt-rinci-tabel tr:nth-child(n) th,[data-theme="dark"] .rkt-rinci-tabel tr:nth-child(n) td{background:var(--card-bg)!important;color:var(--text-primary)!important;border-color:var(--border-color)!important}
[data-theme="dark"] .rkt-rinci-tabel thead tr:nth-child(n) th,[data-theme="dark"] .rkt-rinci-tabel tfoot tr:nth-child(n) th,[data-theme="dark"] .rkt-rinci-tabel tfoot tr:nth-child(n) td{background:var(--rkt-kepala)!important}
[data-theme="dark"] .rkt-rinci-tabel tbody tr[data-pilih="1"]:nth-child(n) th,[data-theme="dark"] .rkt-rinci-tabel tbody tr[data-pilih="1"]:nth-child(n) td{background:var(--rkt-sorot)!important}
`
// HP: kartu 2 kolom (label boleh melipat), jarak pembungkus lebih rapat. aturanHp = @media + padanan html[data-mobile="1"]
const CSS_REKAP_HP = aturanHp(480, `
.rkt-latar{margin:6px}
.rkt-kartu-baris{grid-template-columns:repeat(2,minmax(0,1fr));padding:0 8px;gap:6px}
.rkt-kendali{margin:0 8px 8px}
.rkt-kendali label{min-height:40px}
.rkt-kendali select{height:40px}
.rktUnduhBtn{min-height:40px}
.rkt-kotak{padding:9px 10px;gap:8px}
.rkt-kotak.rktKotakBtn{column-gap:4px} /* kartu Terpacking: +4px ruang teks agar "Lihat per bulan" muat 1 baris di 360px (12 Des) */
.rkt-kotak .rkt-label{white-space:normal}
.rkt-ikon{width:30px;height:30px;font-size:16px}
.rkt-kotak .rkt-angka{font-size:18px}
.rkt-tabel-wadah{margin:6px 8px 0}
.rkt-grafik-bingkai{margin:8px 8px 0}
.rkt-grafik-kepala{padding:0 8px}
.rkt-grafik{grid-template-columns:22px minmax(0,1fr);gap:3px;padding:20px 8px 0}
.rkt-plot{gap:3px}
.rkt-batang-label{grid-template-columns:22px repeat(12,minmax(0,1fr));gap:3px;padding:5px 8px 0;font-size:9.5px}
.rkt-catatan-grafik{padding:6px 8px 0}
.rkt-rinci{margin:8px 8px 0}
.rkt-rinci-tabel-wadah{margin:8px 8px 0}
.rkt-rinci-tabel th,.rkt-rinci-tabel td{padding:5px 4px}
.rkt-waspada{margin:8px 8px 0}
.rkt-jumlah{padding:10px 8px 0}
`)
const tanda = (bg: string, fg: string): CSSProperties => ({ display: 'inline-block', fontSize: 'inherit', fontWeight: 400, borderRadius: 5, padding: '0 6px', background: bg, color: fg, whiteSpace: 'nowrap' })
// warna lencana status (keputusan user 10 Des): Terpacking hijau, Dalam proses abu netral, Diarsipkan tanpa packing kuning
const WARNA_STATUS: Record<StatusRekap, 'hijau' | 'abu' | 'kuning'> = {
  'Terpacking': 'hijau',
  'Dalam proses': 'abu',
  'Diarsipkan tanpa packing': 'kuning',
}
const KOLOM = ['No', 'Nomor WO', 'Tanggal WO', 'Nama Proyek', 'Nama Panel', 'Tipe Panel', 'QTY', 'Jumlah Cell', 'Tanggal Selesai', 'Durasi', 'Status', 'Arsip', 'Penanda data']
const fmtAngka = (n: number) => n.toLocaleString('id-ID')
const fmtPersen = (n: number) => n.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
/** Langkah sumbu grafik yang "rapi" (1/2/5 x 10^n, bilangan bulat, maks ±4 garis) - skala gambar saja. */
const langkahSumbu = (maks: number) => {
  const kasar = maks / 4, p = 10 ** Math.floor(Math.log10(kasar)), n = kasar / p
  return Math.max(1, (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p)
}

/** Kartu ringkasan (tampilan saja): ikon Tabler dlm kotak berwarna, angka, label, catatan kuning opsional, lencana netral opsional. */
function Kotak({ warna, ikon, angka, label, ketDasar, catatan, garisKuning, lencana, tombol }: {
  warna: 'biru' | 'hijau' | 'abu' | 'kuning'; ikon: string; angka: number; label: string; ketDasar?: string; catatan?: string; garisKuning?: boolean; lencana?: { teks: string; title: string }[]
  tombol?: { terbuka: boolean; kontrol: string; judul?: string; onKlik: () => void } // kartu yang bisa diklik (buka/tutup kartu rincian)
}) {
  const isi = <>
    <span className="rkt-ikon" aria-hidden="true"><i className={`ti ${ikon}`} /></span>
    <span className="rkt-isi">
      <span className="rkt-angka">{fmtAngka(angka)}</span>
      <span className="rkt-label">{label}</span>
      {ketDasar && <span className="rkt-kotak-dasar">{ketDasar}</span>}
      {catatan && <span className="rkt-lencana-kecil">{catatan}</span>}
      {tombol && <span className="rkt-kotak-aksi">{tombol.terbuka ? 'Tutup rincian' : 'Lihat per bulan'} <i className="ti ti-chevron-down" aria-hidden="true" /></span>}
    </span>
    {/* lencana QTY selebar kartu (di bawah ikon & isi) - berdampingan bila muat, supaya tidak menambah tinggi baris kartu */}
    {lencana && <span className="rkt-rincian-qty">{lencana.map(l => <span key={l.teks} className="rkt-lencana-netral" title={l.title}>{l.teks}</span>)}</span>}
  </>
  const kelas = (garisKuning ? 'rkt-kotak rkt-kuning' : 'rkt-kotak') + (lencana ? ' rkt-kotak-qty' : '')
  if (tombol) return (
    <button type="button" className={`${kelas} rktKotakBtn`} data-warna={warna} title={tombol.judul} aria-expanded={tombol.terbuka} aria-controls={tombol.terbuka ? tombol.kontrol : undefined} onClick={tombol.onKlik}>{isi}</button>
  )
  return <div className={kelas} data-warna={warna}>{isi}</div>
}

/** Grafik batang 12 bulan (dipakai "Panel per bulan" & "Terpacking per bulan"): sumbu kiri + garis bantu, batang absolut
 *  (tinggi = nilai / puncak sumbu), kolom bulan = tombol (hover/ketuk/fokus -> teks pojok kanan atas), bulan terpilih bergaris tepi. */
function GrafikBulan({ judul, subjudul, ariaLabel, data, bulanPilih, bintangJuli, catatan, tanpaBingkai, satuan = 'panel' }: {
  judul: string; subjudul: ReactNode; ariaLabel: string; data: { bulan: number; nilai: number; title: string }[]
  bulanPilih: number; bintangJuli?: boolean; catatan?: string; tanpaBingkai?: boolean; satuan?: string
}) {
  const [sorotBulan, setSorotBulan] = useState<number | null>(null)
  const maks = Math.max(1, ...data.map(b => b.nilai))
  const langkah = langkahSumbu(maks)
  const puncak = Math.ceil(maks / langkah) * langkah
  const garis = Array.from({ length: puncak / langkah + 1 }, (_, i) => i * langkah)
  const total = data.reduce((a, b) => a + b.nilai, 0)
  const teksBulan = (b: { bulan: number; nilai: number }) =>
    `${NAMA_BULAN[b.bulan - 1].slice(0, 3)}: ${fmtAngka(b.nilai)} ${satuan} (${fmtPersen(total ? (b.nilai / total) * 100 : 0)}%)`
  const bulanSorot = sorotBulan != null ? data[sorotBulan - 1] : undefined
  return (
    <div className={tanpaBingkai ? 'rkt-grafik-dalam' : 'rkt-grafik-bingkai rkt-panel'}>
      <div className="rkt-grafik-kepala">
        <div>
          <div className="rkt-subjudul">{judul}</div>
          <div className="rkt-redup rkt-kecil">{subjudul}</div>
        </div>
        <div className="rkt-grafik-info">{bulanSorot ? teksBulan(bulanSorot) : `Total ${fmtAngka(total)} ${satuan}`}</div>
      </div>
      <div className="rkt-grafik" role="group" aria-label={`${ariaLabel}: ${data.map(b => `${NAMA_BULAN[b.bulan - 1]} ${b.nilai}`).join(', ')}`}>
        <div className="rkt-sumbu" aria-hidden="true">
          {garis.map(v => <span key={v} style={{ bottom: `${(v / puncak) * 100}%` }}>{fmtAngka(v)}</span>)}
        </div>
        <div className="rkt-plot" onMouseLeave={() => setSorotBulan(null)}>
          {garis.slice(1).map(v => <span key={v} className="rkt-garis-bantu" style={{ bottom: `${(v / puncak) * 100}%` }} aria-hidden="true" />)}
          {data.map(b => {
            const tinggi = (b.nilai / puncak) * 100
            return (
              <button key={b.bulan} type="button" className="rktBatangBtn" data-aktif={sorotBulan === b.bulan ? '1' : undefined} data-pilih={bulanPilih === b.bulan ? '1' : undefined}
                aria-label={teksBulan(b) + (bulanPilih === b.bulan ? ', bulan terpilih' : '')} title={b.title}
                onMouseEnter={() => setSorotBulan(b.bulan)} onFocus={() => setSorotBulan(b.bulan)} onBlur={() => setSorotBulan(null)}
                onClick={() => setSorotBulan(b.bulan)}>
                {b.nilai > 0
                  ? <><span className="rkt-batang" style={{ height: `${tinggi}%` }} /><span className="rkt-batang-nilai" style={{ bottom: `${tinggi}%` }}>{fmtAngka(b.nilai)}</span></>
                  : <span className="rkt-nol" aria-hidden="true">–</span>}
              </button>
            )
          })}
        </div>
      </div>
      <div className="rkt-batang-label" aria-hidden="true">
        <span />
        {data.map(b => <span key={b.bulan} className={[b.nilai === 0 ? 'rkt-bulan-nol' : '', bulanPilih === b.bulan ? 'rkt-bulan-pilih' : ''].filter(Boolean).join(' ') || undefined}>{NAMA_BULAN[b.bulan - 1].slice(0, 3)}{bintangJuli && b.bulan === 7 ? '*' : ''}</span>)}
      </div>
      {catatan && <div className="rkt-redup rkt-catatan-grafik">{catatan}</div>}
    </div>
  )
}

export function RekapTahunanTab() {
  const [muat, setMuat] = useState<{ status: 'muat' | 'ok' | 'galat'; baris: BarisRekap[]; pesan?: string }>({ status: 'muat', baris: [] })
  const muatUlang = useCallback(async (paksa = false) => {
    setMuat(m => ({ ...m, status: 'muat' }))
    try {
      const d = await muatDataRekapSesi(paksa)
      setMuat({ status: 'ok', baris: susunBarisRekap(d) })
    } catch (e) {
      console.error('[Rekap Tahunan] gagal memuat data panel/WO:', e)
      setMuat({ status: 'galat', baris: [], pesan: e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e) })
    }
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- muat sekali saat tab dibuka (cache sesi; tanpa polling/realtime)
  useEffect(() => { void muatUlang() }, [muatUlang])

  const daftarTahun = useMemo(() => tahunTersedia(muat.baris), [muat.baris])
  const tahunIni = Number(hariIniWib().slice(0, 4))
  const [tahunPilih, setTahunPilih] = useState<number | null>(null)
  const tahun = tahunPilih ?? (daftarTahun.includes(tahunIni) ? tahunIni : daftarTahun[0] ?? tahunIni)
  const [dasar, setDasar] = useState<DasarRekap>('wo')
  const [sertakanPerkiraan, setSertakanPerkiraan] = useState(false)
  const [saringan, setSaringan] = useState<SaringanKolom>({})
  // Revisi 11 Des: filter Bulan (0 = semua). Urutan: Tahun + Berdasarkan + opsi perkiraan -> Bulan -> saringan kolom.
  const [bulan, setBulan] = useState<number>(SEMUA_BULAN)
  // ganti tahun / dasar / bulan -> saringan kolom dikosongkan (nilai tersembunyi lama tidak diam-diam menyembunyikan baris lain)
  const gantiTahun = (t: number) => { setTahunPilih(t); setSaringan({}) }
  const gantiDasar = (d: DasarRekap) => { setDasar(d); setSaringan({}) }
  const gantiBulan = (m: number) => { setBulan(m); setSaringan({}) }

  const hasilTahun = useMemo(() => barisTahun(muat.baris, tahun, dasar, sertakanPerkiraan), [muat.baris, tahun, dasar, sertakanPerkiraan])
  const barisBln = useMemo(() => barisBulan(hasilTahun.baris, bulan), [hasilTahun.baris, bulan])
  const tanpaTglBln = useMemo(() => barisBulan(hasilTahun.tanpaTanggalPacking, bulan), [hasilTahun.tanpaTanggalPacking, bulan])
  const baris = useMemo(() => terapkanSaringan(barisBln, saringan, nilaiKolomRekap), [barisBln, saringan])
  const ringkas = useMemo(() => ringkasRekap(baris), [baris])
  const tanpaTglTersaring = useMemo(() => terapkanSaringan(tanpaTglBln, saringan, nilaiKolomRekap), [tanpaTglBln, saringan])
  // grafik "Panel per bulan" tetap 12 bulan (keputusan user): setahun + saringan kolom, TANPA filter bulan; bulan terpilih ditandai
  const barisSetahun = useMemo(() => terapkanSaringan(hasilTahun.baris, saringan, nilaiKolomRekap), [hasilTahun.baris, saringan])
  const bulanan = useMemo(() => perBulanRekap(barisSetahun), [barisSetahun])
  const namaBulan = bulan ? NAMA_BULAN[bulan - 1] : ''
  // Revisi 11 Des: rincian Terpacking per bulan - SELALU tanggal packing, ikut Tahun + saringan kolom, TIDAK ikut Berdasarkan/Bulan
  const [bukaTerpacking, setBukaTerpacking] = useState(false)
  const terpackingTahun = useMemo(() => barisTerpackingTahun(muat.baris, tahun), [muat.baris, tahun])
  const terpackingBulanan = useMemo(() => terpackingPerBulan(terapkanSaringan(terpackingTahun, saringan, nilaiKolomRekap)), [terpackingTahun, saringan])
  // daftar pilihan AutoFilter: SETAHUN + Terpacking setahun (bukan hanya bulan terpilih) - saringan berlaku sama di tabel, kartu, kedua grafik
  const sumberSaringan = useMemo(() => sumberDaftarSaringan(hasilTahun, terpackingTahun), [hasilTahun, terpackingTahun])
  const totalTp = useMemo(() => totalTerpacking(terpackingBulanan), [terpackingBulanan])
  // kartu Terpacking = baris bulan terpilih / Total tabel di atas (tanggal packing), BUKAN ringkas.terpacking (ikut Berdasarkan)
  const kartuTerpacking = useMemo(() => angkaKartuTerpacking(terpackingBulanan, bulan), [terpackingBulanan, bulan])
  const cellNol = useMemo(() => muat.baris.filter(b => b.cell === 0), [muat.baris])
  const adaSaringan = Object.values(saringan).some(s => s.size > 0)
  // Tahap 3: unduh Excel = data yang sedang tampil (tahun, dasar, opsi, saringan); modul Excel & JSZip dimuat saat diklik
  const [unduh, setUnduh] = useState<{ jalan: boolean; pesan?: string }>({ jalan: false })
  const unduhExcel = async () => {
    if (unduh.jalan) return
    setUnduh({ jalan: true })
    try {
      const { buatExcelRekap } = await import('../lib/rekapTahunanExcel')
      const ket = Object.entries(saringan).filter(([, v]) => v.size > 0)
      const keteranganSaringanKolom = ket.length ? `Saringan kolom aktif: ${ket.map(([k, v]) => `${k} (${v.size} nilai disembunyikan)`).join('; ')}.` : 'Tanpa saringan kolom.'
      const keteranganSaringan = (namaBulan ? `Bulan: ${namaBulan}. ` : '') + keteranganSaringanKolom
      const waktu = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' WIB'
      const blob = await buatExcelRekap({ baris, semua: muat.baris, tahun, bulan, dasar, sertakanPerkiraan, keteranganSaringan, keteranganSaringanKolom, diunduhPada: waktu, terpackingBulanan })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = `Rekap_Tahunan_${tahun}_${namaBulan ? `${namaBulan}_` : ''}${dasar === 'wo' ? 'Tanggal_WO' : 'Tanggal_Selesai'}.xlsx`
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      setUnduh({ jalan: false, pesan: `Excel diunduh: ${baris.length} panel.` })
    } catch (e) {
      console.error('[Rekap Tahunan] gagal membuat Excel:', e)
      setUnduh({ jalan: false, pesan: 'Gagal membuat Excel: ' + (e instanceof Error ? e.message : String(e)) })
    }
  }
  const labelDasar = dasar === 'wo' ? 'tanggal WO' : 'tanggal selesai'
  // catatan kaki & tanda * Jul: HANYA dari pilihan yang sudah ada (tahun 2026 + dasar Tanggal WO), tidak dihitung dari data
  const catatanJuli = tahun === 2026 && dasar === 'wo'

  return (
    <div>
      <style>{TOKEN_KARTU_STATUS + CSS_REKAP_TAHUNAN + CSS_REKAP_HP + CSS_AUTOFILTER}</style>
      <div className="rkt-latar">
      <div className="rkt-judul">
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary,#0f172a)' }}>Rekap Tahunan Produksi</div>
          <div className="rkt-redup" style={{ fontSize: 11 }}>Panel aktif dan arsip digabung. Data tercatat sejak {DATA_SEJAK}.</div>
        </div>
        {muat.status === 'ok' && <span className="rkt-redup" style={{ fontSize: 11.5 }}>
          {muat.baris.length} panel seluruhnya <button className="rktBtn" onClick={() => void muatUlang(true)}>Muat ulang</button>
        </span>}
      </div>

      {muat.status === 'muat' && <div role="status" className="rkt-redup" style={{ padding: 24, textAlign: 'center', fontSize: 12 }}>Memuat data panel dan WO…</div>}
      {muat.status === 'galat' && (
        <div role="alert" className="rkt-galat">
          Gagal memuat data rekap: {muat.pesan}{' '}
          <button onClick={() => void muatUlang(true)} className="rktBtn rkt-di-galat">Coba lagi</button>
        </div>
      )}

      {muat.status === 'ok' && <>
        <div className="rkt-kendali rkt-panel">
          <label>Bulan
            <select value={bulan} onChange={e => gantiBulan(Number(e.target.value))}>
              <option value={SEMUA_BULAN}>Semua bulan</option>
              {NAMA_BULAN.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
            </select>
          </label>
          <label>Tahun
            <select value={tahun} onChange={e => gantiTahun(Number(e.target.value))}>
              {(daftarTahun.length ? daftarTahun : [tahun]).map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label>Berdasarkan
            <select value={dasar} onChange={e => gantiDasar(e.target.value as DasarRekap)}>
              <option value="wo">Tanggal WO</option>
              <option value="selesai">Tanggal selesai (terpacking)</option>
            </select>
          </label>
          {dasar === 'selesai' && <label><input type="checkbox" checked={sertakanPerkiraan} onChange={e => setSertakanPerkiraan(e.target.checked)} />Sertakan perkiraan dari tanggal arsip</label>}
          {adaSaringan && <button className="rktBtn" onClick={() => setSaringan({})}>Hapus semua saringan kolom</button>}
          <button className="rktUnduhBtn" onClick={() => void unduhExcel()} disabled={unduh.jalan} aria-describedby="rkt-unduh-ket">{unduh.jalan ? 'Menyiapkan Excel…' : '⬇ Unduh Excel'}</button>
          <span id="rkt-unduh-ket" role="status" className="rkt-redup" style={{ fontSize: 11 }}>{unduh.pesan || `Berisi ${baris.length} panel yang tampil di tabel.`}</span>
        </div>

        <div className="rkt-kartu-baris" role="group" aria-label={`Ringkasan ${namaBulan ? `${namaBulan} ` : ''}${tahun} berdasarkan ${labelDasar}`}>
          <Kotak warna="biru" ikon="ti-layout-grid" angka={ringkas.panel} label="Jumlah panel" />
          <Kotak warna="biru" ikon="ti-stack-2" angka={ringkas.qty} label="Total QTY"
            lencana={[{ teks: `QTY Panel: ${fmtAngka(ringkas.qtyPanel)}`, title: 'Panel = WM, FS, dll.' }, { teks: `QTY Non panel: ${fmtAngka(ringkas.qtyNonPanel)}`, title: 'Non panel = busbar' }]} />
          <Kotak warna="biru" ikon="ti-grid-dots" angka={ringkas.cell} label="Jumlah cell"
            catatan={ringkas.cellBelumLengkap ? `${ringkas.cellBelumLengkap} panel belum lengkap` : undefined} />
          <Kotak warna="hijau" ikon="ti-package" angka={kartuTerpacking} label="Terpacking" ketDasar={ketKartuTerpacking(bulan, tahun)}
            tombol={{ terbuka: bukaTerpacking, kontrol: 'rkt-rinci-terpacking', judul: `Jumlah panel yang dipacking ${namaBulan ? `di ${namaBulan} ${tahun}` : `sepanjang ${tahun}`} (tanggal packing)`, onKlik: () => setBukaTerpacking(v => !v) }} />
          <Kotak warna="abu" ikon="ti-progress" angka={ringkas.dalamProses} label="Dalam proses" />
          {dasar === 'wo' && ringkas.tanpaPacking > 0 && <Kotak warna="kuning" ikon="ti-archive" angka={ringkas.tanpaPacking} label="Diarsipkan tanpa packing" />}
          {dasar === 'selesai' && sertakanPerkiraan && <Kotak warna="kuning" garisKuning ikon="ti-archive" angka={ringkas.tanpaPacking} label="Termasuk perkiraan (diarsipkan tanpa packing)" />}
          {dasar === 'selesai' && (!sertakanPerkiraan || tanpaTglTersaring.length > 0) && <Kotak warna="kuning" garisKuning ikon="ti-alert-triangle" angka={tanpaTglTersaring.length} label="Tanpa tanggal packing (tidak dihitung)" />}
        </div>

        {bukaTerpacking && (
          <section id="rkt-rinci-terpacking" className="rkt-rinci rkt-panel" aria-label={`Terpacking per bulan ${tahun}`}>
            <GrafikBulan judul="Terpacking per bulan" tanpaBingkai satuan="terpacking"
              subjudul={<>Menurut tanggal packing {tahun}{namaBulan && `. ${namaBulan} ditandai`}</>}
              ariaLabel={`Grafik jumlah panel terpacking per bulan ${tahun} menurut tanggal packing`} bulanPilih={bulan}
              data={terpackingBulanan.map(b => ({ bulan: b.bulan, nilai: b.terpacking, title: `${NAMA_BULAN[b.bulan - 1]}: ${b.terpacking} terpacking; QTY Panel ${b.qtyPanel}, QTY Non panel ${b.qtyNonPanel}, Total QTY ${b.qty}` }))}
              catatan="Menurut tanggal packing. Angka kartu Terpacking = baris bulan terpilih (atau Total)." />
            <div className="rkt-rinci-tabel-wadah">
              <table className="rkt-rinci-tabel">
                <caption className="rkt-sr">Tabel terpacking per bulan {tahun} menurut tanggal packing</caption>
                <thead><tr><th scope="col">Bulan</th><th scope="col">Terpacking (panel)</th><th scope="col">QTY Panel</th><th scope="col">QTY Non panel</th><th scope="col">Total QTY</th></tr></thead>
                <tbody>
                  {terpackingBulanan.map(b => (
                    <tr key={b.bulan} data-pilih={bulan === b.bulan ? '1' : undefined}>
                      <th scope="row">{NAMA_BULAN[b.bulan - 1]}{bulan === b.bulan && <span className="rkt-sr"> (bulan terpilih)</span>}</th>
                      <td>{fmtAngka(b.terpacking)}</td><td>{fmtAngka(b.qtyPanel)}</td><td>{fmtAngka(b.qtyNonPanel)}</td><td>{fmtAngka(b.qty)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr>
                  <th scope="row">Total</th><td>{fmtAngka(totalTp.terpacking)}</td><td>{fmtAngka(totalTp.qtyPanel)}</td><td>{fmtAngka(totalTp.qtyNonPanel)}</td><td>{fmtAngka(totalTp.qty)}</td>
                </tr></tfoot>
              </table>
            </div>
            <div className="rkt-redup rkt-catatan-grafik rkt-ket-rinci">Terpacking = jumlah panel. Kolom QTY menjumlahkan unit. Panel = WM, FS, dll.; Non panel = busbar.</div>
          </section>
        )}

        <GrafikBulan judul="Panel per bulan" subjudul={<>Menurut {labelDasar} {tahun}{namaBulan && `. ${namaBulan} ditandai`}</>}
          ariaLabel={`Grafik jumlah panel per bulan ${tahun} berdasarkan ${labelDasar}`} bulanPilih={bulan}
          data={bulanan.map(b => ({ bulan: b.bulan, nilai: b.panel, title: `${NAMA_BULAN[b.bulan - 1]}: ${b.panel} panel, QTY ${b.qty}, cell ${b.cell}` }))}
          bintangJuli={catatanJuli}
          catatan={catatanJuli ? '* Jan sampai Jun belum ada data. Data Jul 2026 memakai tanggal input awal.' : undefined} />

        {cellNol.length > 0 && (
          <details className="rkt-waspada">
            <summary className="rkt-ringkas">
              <i className="ti ti-alert-triangle rkt-waspada-ikon" aria-hidden="true" />
              <span className="rkt-waspada-teks">{cellNol.length} panel dengan jumlah cell 0 (perlu dicek, semua tahun)</span>
              <span className="rkt-waspada-aksi">Lihat daftar <i className="ti ti-chevron-down" aria-hidden="true" /></span>
            </summary>
            <ul className="rkt-waspada-daftar">
              {cellNol.map(b => <li key={b.id}>WO {b.noWo || '-'} · {b.nama}{b.arsip ? ' (arsip)' : ''}</li>)}
            </ul>
          </details>
        )}
        <div className="rkt-redup rkt-jumlah">Menampilkan {baris.length} dari {barisBln.length} panel ({namaBulan && `${namaBulan} `}{tahun}, {labelDasar}).
          {/* petunjuk M1: daftar pilihan AutoFilter = nilai setahun (sebaris dgn teks jumlah, tidak menambah baris tata letak) */}
          {bulan !== SEMUA_BULAN && <span className="rkt-petunjuk-saringan"> Daftar filter memuat nilai seluruh tahun {tahun}.</span>}</div>
        <div className="rkt-tabel-wadah rkt-panel">
          <table className="rkt-tabel">
            <caption className="rkt-sr">Rekap Tahunan Produksi {namaBulan && `${namaBulan} `}{tahun} berdasarkan {labelDasar}: {baris.length} panel</caption>
            <thead><tr>
              {KOLOM.map(h => (
                <th key={h} scope="col">
                  <span className="rkt-th-teks">{h}</span>
                  {h !== 'No' && (
                    <span className="rkt-th-filter">
                      <AutoFilterKolom judul={h} tersembunyi={saringan[h]}
                        {...(() => { const sumber = terapkanSaringan(sumberSaringan, saringan, nilaiKolomRekap, h); /* + baris tanpa tgl packing: kartu kuning ikut tersaring penuh */ return { nilaiBaris: sumber.map(b => nilaiKolomRekap(b, h)), kunciUrut: sumber.map(b => kunciUrutKolomRekap(b, h)) } })()}
                        onUbah={s => setSaringan(prev => ({ ...prev, [h]: s }))} />
                    </span>
                  )}
                </th>
              ))}
            </tr></thead>
            <tbody>
              {baris.length === 0 && <tr><td colSpan={KOLOM.length} style={{ padding: 24 }}>Tidak ada data untuk pilihan ini</td></tr>}
              {baris.map((b, i) => {
                return (
                  <tr key={b.id}>
                    <td>{i + 1}</td>
                    <td className="rkt-nw">{b.noWo ? `WO ${b.noWo}` : '-'}</td>
                    <td className="rkt-nw">
                      {fmtTglRekap(b.tglWo)}
                      {b.tglWoTanda === 'tanggal input awal' && <> <span style={tanda('#f1f5f9', '#475569')}>(input awal)</span></>}
                      {b.tglWoTanda === 'perkiraan' && <> <span style={tanda('#fef3c7', '#92400e')}>(perkiraan)</span></>}
                    </td>
                    <td className="rkt-bungkus">{b.proyek || '-'}</td>
                    <td className="rkt-bungkus">{b.nama || '-'}</td>
                    <td className="rkt-nw">{b.tipe || '-'}</td>
                    <td>{b.qty ?? <span style={tanda('#f1f5f9', '#475569')}>belum lengkap</span>}</td>
                    <td>
                      {b.cell == null ? <span style={tanda('#f1f5f9', '#475569')}>belum lengkap</span>
                        : b.cell === 0 ? <>0 <span style={tanda('#fef3c7', '#92400e')}>(perlu dicek)</span></> : b.cell}
                    </td>
                    <td className="rkt-nw">
                      {b.tglSelesai ? fmtTglRekap(b.tglSelesai) : b.perkiraanDipakai ? <>{fmtTglRekap(b.tglPerkiraan)} <span style={tanda('#fef3c7', '#92400e')}>({b.sumberSelesai.toLowerCase()})</span></> : '-'}
                    </td>
                    <td className="rkt-nw">{b.durasiHari != null ? `${b.durasiHari} hari` : '-'}</td>
                    <td><span className="rkt-lencana" data-warna={WARNA_STATUS[b.status]}>{b.status}</span></td>
                    <td>{b.arsip ? 'Arsip' : '-'}</td>
                    <td style={{ minWidth: 180 }}>{b.penanda.join(' · ')}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </>}
      </div>
    </div>
  )
}
