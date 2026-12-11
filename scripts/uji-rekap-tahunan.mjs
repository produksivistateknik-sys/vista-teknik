// UJI LOGIKA REKAP TAHUNAN (dev-only, tidak masuk bundel aplikasi). 11 Des 2026 - revisi bos: filter Bulan, kategori
// Panel/Non panel, Terpacking per bulan. Pakai: node scripts/uji-rekap-tahunan.mjs
// Membundel src/lib/rekapTahunan.ts dgn esbuild (supabase/fetchAllPaged diganti stub - tanpa jaringan, tanpa kunci), lalu
// menguji data tiruan: 0 baris, batas bulan hari kerja WIB (00.00-06.59 = hari sebelumnya), batas tahun, kategori, Terpacking.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(AKAR, 'node_modules', '.cache', 'uji-rekap-tahunan')
let gagal = 0, lulus = 0
const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; console.log('  GAGAL:', pesan) } }
const sama = (a, b, pesan) => cek(JSON.stringify(a) === JSON.stringify(b), `${pesan}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`)

fs.mkdirSync(CACHE, { recursive: true })
const keluar = path.join(CACHE, 'rekapTahunan.mjs')
await build({
  // rekapTahunan + terapkanSaringan (autoFilter.ts, sama dgn yang dipakai tab) utk uji saringan (M1)
  stdin: { contents: "export * from './src/lib/rekapTahunan.ts'; export { terapkanSaringan } from './src/lib/autoFilter.ts'", resolveDir: AKAR, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: keluar, logLevel: 'error',
  plugins: [{ name: 'stub', setup(b) {
    b.onResolve({ filter: /^\.\/(supabase|fetchAllPaged)$/ }, a => ({ path: a.path, namespace: 'stub' }))
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const supabase = null; export const fetchAllPaged = async () => []', loader: 'js' }))
  } }],
})
const L = await import(pathToFileURL(keluar).href)

// ── data mentah tiruan (bentuk = hasil query tab) ──
let idBaru = 1
const wo = (id, created_at, extra = {}) => ({ id, wo: String(id).padStart(3, '0'), proyek: 'PROYEK ' + id, created_at, deleted_at: null, is_archived: false, ...extra })
const panel = (wo_id, o = {}) => ({ id: idBaru++, wo_id, nama: 'PANEL ' + idBaru, tipe: 'WM_MS', qty: 1, jumlah_cell: 2, created_at: '2026-09-01T03:00:00Z', deleted_at: null, packing_done: false, packing_done_at: null, qc_status: null, qc_complete_at: null, ...o })

// ── 1. Batas bulan & tahun ──
console.log('- batas bulan/tahun (hari kerja WIB utk packing, kalender WIB utk WO)')
{
  const d = {
    wo: [
      wo(1, '2026-10-31T16:59:00Z'), // 31 Okt 23.59 WIB -> Oktober
      wo(2, '2026-10-31T17:00:00Z'), // 1 Nov 00.00 WIB -> November (kalender, BUKAN hari kerja)
      wo(3, '2026-12-31T17:30:00Z'), // 1 Jan 2027 00.30 WIB -> 2027
    ],
    aktif: [
      panel(1, { packing_done: true, packing_done_at: '2026-10-31T23:59:00Z' }), // 1 Nov 06.59 WIB -> hari kerja 31 Okt
      panel(1, { packing_done: true, packing_done_at: '2026-11-01T00:00:00Z' }), // 1 Nov 07.00 WIB -> hari kerja 1 Nov
      panel(2, { packing_done: true, packing_done_at: '2026-12-31T22:00:00Z' }), // 1 Jan 2027 05.00 WIB -> hari kerja 31 Des 2026
      panel(3, { packing_done: true, packing_done_at: '2027-01-01T00:00:00Z' }), // 1 Jan 07.00 WIB -> 2027
      panel(2), // dalam proses
    ],
    arsip: [panel(2, { diarsipkan_pada: '2026-11-30T23:30:00Z' })], // arsip tanpa packing: perkiraan hari kerja 30 Nov
  }
  const semua = L.susunBarisRekap(d)
  const byId = Object.fromEntries(semua.map(b => [b.id, b]))
  sama([byId[1].tglSelesai, byId[2].tglSelesai, byId[3].tglSelesai, byId[4].tglSelesai], ['2026-10-31', '2026-11-01', '2026-12-31', '2027-01-01'], 'tglSelesai hari kerja')
  sama([byId[1].tglWo, byId[3].tglWo, byId[4].tglWo], ['2026-10-31', '2026-11-01', '2027-01-01'], 'tglWo kalender WIB')
  sama(byId[6].tglPerkiraan, '2026-11-30', 'tglPerkiraan hari kerja')

  const wo26 = L.barisTahun(semua, 2026, 'wo', false).baris
  sama(L.barisBulan(wo26, 10).map(b => b.id), [1, 2], 'dasar WO Oktober')
  sama(L.barisBulan(wo26, 11).map(b => b.id).sort((a, b) => a - b), [3, 5, 6], 'dasar WO November (WO 1 Nov 00.00 WIB)')
  sama(L.barisBulan(wo26, L.SEMUA_BULAN).length, wo26.length, 'Semua bulan = setahun')
  cek(L.barisBulan(wo26, 12).length === 0, 'dasar WO Desember kosong')
  const sel26 = L.barisTahun(semua, 2026, 'selesai', false)
  sama(L.barisBulan(sel26.baris, 10).map(b => b.id), [1], 'dasar selesai Oktober (06.59 WIB 1 Nov masih Oktober)')
  sama(L.barisBulan(sel26.baris, 11).map(b => b.id), [2], 'dasar selesai November (07.00 WIB)')
  sama(L.barisBulan(sel26.baris, 12).map(b => b.id), [3], 'dasar selesai Desember (1 Jan 05.00 WIB masih 31 Des 2026)')
  sama(L.barisBulan(sel26.tanpaTanggalPacking, 11).map(b => b.id), [6], 'tanpa tanggal packing ikut bulan perkiraan')
  const selKira = L.barisTahun(semua, 2026, 'selesai', true)
  sama(L.barisBulan(selKira.baris, 11).map(b => b.id).sort((a, b) => a - b), [2, 6], 'perkiraan dipakai -> bulan tanggal perkiraan')
  sama(L.barisTahun(semua, 2027, 'selesai', false).baris.map(b => b.id), [4], 'tahun 2027 dasar selesai')
  // total semua bulan = setahun (tiap baris tepat satu bulan)
  for (const [nama, x] of [['wo', wo26], ['selesai', sel26.baris], ['kira', selKira.baris]]) {
    const jml = Array.from({ length: 12 }, (_, i) => L.barisBulan(x, i + 1).length).reduce((a, b) => a + b, 0)
    cek(jml === x.length, `${nama}: jumlah 12 bulan ${jml} != setahun ${x.length}`)
  }
}

// ── 2. Data kosong ──
console.log('- data kosong')
{
  const semua = L.susunBarisRekap({ wo: [], aktif: [], arsip: [] })
  cek(semua.length === 0, 'susun kosong')
  const t = L.barisTahun(semua, 2026, 'wo', false)
  cek(L.barisBulan(t.baris, 5).length === 0 && L.barisBulan(t.baris, 0).length === 0, 'bulan dari kosong')
  sama(L.ringkasRekap([]).panel, 0, 'ringkas kosong')
}

// ── 3. Kategori Panel / Non panel (tahap 2) ──
console.log('- kategori Panel/Non panel')
{
  sama(['BUSBAR', 'WM_MS', 'FS', 'BOX_KOSONG SS', 'BOX_KOSONG WM', 'F3B', '', 'TIPE_ANEH', 'BUSBAR_X', 'BUS BAR'].map(L.kategoriRekap),
    ['Non panel', 'Panel', 'Panel', 'Panel', 'Panel', 'Panel', 'Panel', 'Panel', 'Panel', 'Panel'], 'kategori per tipe (kosong/tak dikenal = Panel)')
  // K5: tanpa beda huruf besar-kecil & spasi tepi (trim + uppercase)
  sama(['busbar', 'Busbar', ' BUSBAR ', '\tbusbar\n', 'BuSbAr  '].map(L.kategoriRekap), Array(5).fill('Non panel'), 'K5 busbar huruf kecil/spasi = Non panel')
  sama(L.kategoriRekap(null), 'Panel', 'K5 tipe null = Panel (tanpa galat)')
  const b = (tipe, qty) => ({ tipe, qty, cell: 1, status: 'Dalam proses' })
  const r = L.ringkasRekap([b('BUSBAR', 8), b('BUSBAR', null), b('WM_MS', 2), b('', 1), b('BOX_KOSONG SS', 1)])
  sama([r.qty, r.qtyPanel, r.qtyNonPanel], [12, 4, 8], 'pecahan QTY')
  // invarian acak: total = panel + non panel
  let benih = 3; const acak = () => (benih = (benih * 1103515245 + 12345) % 2147483648) / 2147483648
  for (let k = 0; k < 50; k++) {
    const x = Array.from({ length: Math.floor(acak() * 40) }, () => b(['BUSBAR', 'FS', 'WM_MS', ''][Math.floor(acak() * 4)], acak() < 0.1 ? null : 1 + Math.floor(acak() * 9)))
    const s = L.ringkasRekap(x); cek(s.qty === s.qtyPanel + s.qtyNonPanel, `invarian QTY ${s.qty} != ${s.qtyPanel}+${s.qtyNonPanel}`)
  }
  const nol = L.ringkasRekap([]); sama([nol.qty, nol.qtyPanel, nol.qtyNonPanel], [0, 0, 0], 'pecahan QTY kosong')
}

// ── 4. Terpacking per bulan (tahap 3) ──
console.log('- Terpacking per bulan')
{
  idBaru = 100
  const d = {
    wo: [wo(10, '2026-07-10T03:00:00Z'), wo(11, '2025-12-20T03:00:00Z')],
    aktif: [
      panel(10, { packing_done: true, packing_done_at: '2026-10-31T23:59:00Z', qty: 2 }), // 100: hari kerja 31 Okt
      panel(10, { packing_done: true, packing_done_at: '2026-11-01T00:00:00Z', tipe: 'BUSBAR', qty: 8 }), // 101: Nov, non panel
      panel(11, { packing_done: true, packing_done_at: '2026-01-05T03:00:00Z', tipe: 'BOX_KOSONG SS' }), // 102: WO 2025, packing Jan 2026
      panel(10, { packing_done: true, packing_done_at: null }), // 103: terpacking tanpa tanggal -> tidak ikut
      panel(10), // 104: dalam proses
      panel(10, { packing_done: true, packing_done_at: '2027-02-01T03:00:00Z' }), // 105: 2027
    ],
    arsip: [panel(10, { qc_status: 'complete', qc_complete_at: '2026-10-10T03:00:00Z' })], // 106: diarsipkan tanpa packing -> tidak ikut
  }
  const semua = L.susunBarisRekap(d)
  const tp26 = L.barisTerpackingTahun(semua, 2026)
  sama(tp26.map(b => b.id).sort((a, b) => a - b), [100, 101, 102], 'hanya Terpacking bertanggal packing tahun itu')
  cek(tp26.every(b => b.tglDasar === b.tglSelesai && !b.perkiraanDipakai), 'tglDasar = tanggal packing')
  const pb = L.terpackingPerBulan(tp26)
  sama(pb.map(b => b.terpacking), [1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0], 'terpacking per bulan (06.59 WIB 1 Nov = Okt)')
  // terpacking = jumlah PANEL; qtyPanel/qtyNonPanel = jumlah QTY (unit) per kategori
  sama([pb[10].terpacking, pb[10].qtyPanel, pb[10].qtyNonPanel, pb[10].qty], [1, 0, 8, 8], 'November: 1 panel BUSBAR qty 8 -> QTY Non panel 8')
  sama([pb[9].terpacking, pb[9].qtyPanel, pb[9].qtyNonPanel, pb[9].qty], [1, 2, 0, 2], 'Oktober: 1 panel qty 2 -> QTY Panel 2 (bukan 1)')
  sama([pb[0].qtyPanel, pb[0].qtyNonPanel], [1, 0], 'Januari: BOX_KOSONG = QTY Panel, WO 2025 ikut tahun packing 2026')
  cek(pb.every(b => b.qty === b.qtyPanel + b.qtyNonPanel), 'QTY Panel + QTY Non panel = Total QTY tiap bulan')
  const tt = L.totalTerpacking(pb)
  sama(tt, { terpacking: 3, qtyPanel: 3, qtyNonPanel: 8, qty: 11 }, 'baris Total = jumlah tiap kolom')
  cek(tt.qty === tt.qtyPanel + tt.qtyNonPanel, 'Total: QTY Panel + QTY Non panel = Total QTY')
  sama(pb.filter(b => b.terpacking === 0).map(b => b.qty + b.qtyPanel + b.qtyNonPanel), Array(9).fill(0), 'bulan tanpa data = 0 di semua kolom')
  sama(L.totalTerpacking(L.terpackingPerBulan([])), { terpacking: 0, qtyPanel: 0, qtyNonPanel: 0, qty: 0 }, 'Total 0 baris = 0')
  // tidak ikut Berdasarkan: jumlah = ringkasRekap dasar selesai (tanpa perkiraan) bila semua bertanggal
  const kartuSelesai = L.ringkasRekap(L.barisTahun(semua, 2026, 'selesai', false).baris).terpacking
  cek(pb.reduce((a, b) => a + b.terpacking, 0) === kartuSelesai, 'total = ringkasRekap.terpacking dasar selesai')
  const kartuWo = L.ringkasRekap(L.barisTahun(semua, 2026, 'wo', false).baris).terpacking
  cek(kartuWo === 4 && kartuSelesai === 3, `contoh beda dasar: ringkasRekap WO ${kartuWo} (100,101,103 tanpa tgl,105 packing 2027) vs selesai ${kartuSelesai} (100,101,102)`)
  sama(L.barisTerpackingTahun(semua, 2027).map(b => b.id), [105], 'tahun 2027')
  sama(L.terpackingPerBulan([]).map(b => b.terpacking + b.qty), Array(12).fill(0), 'kosong = 12 bulan nol')
  cek(L.barisTerpackingTahun([], 2026).length === 0, 'barisTerpackingTahun kosong')
}

// ── 5. M1: daftar pilihan AutoFilter = setahun + Terpacking setahun ──
console.log('- invarian Terpacking per bulan (data acak)')
{
  let benih = 11; const acak = () => (benih = (benih * 1103515245 + 12345) % 2147483648) / 2147483648
  idBaru = 1000
  const wos = Array.from({ length: 20 }, (_, i) => wo(1000 + i, `2026-${String(1 + (i % 12)).padStart(2, '0')}-10T03:00:00Z`))
  const aktif = Array.from({ length: 400 }, () => { const w = 1000 + Math.floor(acak() * 20), r = acak()
    return panel(w, { tipe: ['FS', 'WM_MS', 'BUSBAR', ' busbar', '', 'BOX_KOSONG SS'][Math.floor(acak() * 6)], qty: acak() < 0.1 ? null : 1 + Math.floor(acak() * 5),
      ...(r < 0.6 ? { packing_done: true, packing_done_at: `2026-${String(1 + Math.floor(acak() * 12)).padStart(2, '0')}-${String(1 + Math.floor(acak() * 28)).padStart(2, '0')}T0${Math.floor(acak() * 10)}:00:00Z` } : {}) }) })
  const semua = L.susunBarisRekap({ wo: wos, aktif, arsip: [] }), tp = L.barisTerpackingTahun(semua, 2026), pb = L.terpackingPerBulan(tp), tt = L.totalTerpacking(pb)
  cek(pb.every(b => b.qty === b.qtyPanel + b.qtyNonPanel), 'acak: QTY Panel + QTY Non panel = Total QTY tiap bulan')
  cek(['terpacking', 'qtyPanel', 'qtyNonPanel', 'qty'].every(k => pb.reduce((a, b) => a + b[k], 0) === tt[k]), 'acak: jumlah baris bulan = baris Total')
  cek(tt.terpacking === tp.length, 'acak: Total terpacking = jumlah panel terpacking setahun')
  cek(tt.qtyNonPanel > 0 && tt.qtyPanel > tt.terpacking - tp.filter(b => L.kategoriRekap(b.tipe) === 'Non panel').length, 'acak: ada busbar terpacking & panel ber-QTY > 1')
  // kategori sama dgn kartu Total QTY: dasar selesai tanpa perkiraan, Semua bulan -> ringkasRekap = Total tabel
  const r = L.ringkasRekap(L.barisTahun(semua, 2026, 'selesai', false).baris)
  sama([r.terpacking, r.qtyPanel, r.qtyNonPanel], [tt.terpacking, tt.qtyPanel, tt.qtyNonPanel], 'acak: ringkasRekap (dasar selesai, Semua bulan) = Total tabel Terpacking')
  cek([0, ...Array.from({ length: 12 }, (_, i) => i + 1)].every(m => L.angkaKartuTerpacking(pb, m) === (m ? pb[m - 1].terpacking : tt.terpacking)), 'acak: kartu Terpacking = baris bulan / Total')
}

console.log('- M1 sumber daftar saringan')
{
  idBaru = 200
  const d = {
    wo: [wo(20, '2026-10-05T03:00:00Z', { proyek: 'PROYEK A' }), wo(21, '2026-05-05T03:00:00Z', { proyek: 'PROYEK D' }), wo(22, '2025-11-05T03:00:00Z', { proyek: 'PROYEK LAMA' })],
    aktif: [
      panel(20, { packing_done: true, packing_done_at: '2026-10-20T03:00:00Z' }), // 200 A Okt
      panel(21, { packing_done: true, packing_done_at: '2026-05-20T03:00:00Z' }), // 201 D Mei (WO & packing)
      panel(21), // 202 D Mei dalam proses
      panel(22, { packing_done: true, packing_done_at: '2026-01-10T03:00:00Z' }), // 203 WO 2025, packing Jan 2026
    ],
    arsip: [],
  }
  const semua = L.susunBarisRekap(d)
  const hasil = L.barisTahun(semua, 2026, 'wo', false), tp = L.barisTerpackingTahun(semua, 2026)
  const sumber = L.sumberDaftarSaringan(hasil, tp)
  const nilai = rows => [...new Set(rows.map(b => L.nilaiKolomRekap(b, 'Nama Proyek')))].sort()
  sama(nilai(sumber), ['PROYEK A', 'PROYEK D', 'PROYEK LAMA'], 'daftar = setahun + Terpacking setahun (termasuk WO 2025)')
  sama(sumber.map(b => b.id).sort((a, b) => a - b), [200, 201, 202, 203], 'unik per id (panel terpacking tidak ganda)')
  // pilih Oktober, lalu centang hanya PROYEK A -> semua nilai lain di daftar disembunyikan
  const okt = L.barisBulan(hasil.baris, 10)
  sama(nilai(okt), ['PROYEK A'], 'Oktober hanya berisi PROYEK A')
  const saringan = { 'Nama Proyek': new Set(nilai(sumber).filter(v => v !== 'PROYEK A')) }
  sama(L.terapkanSaringan(okt, saringan, L.nilaiKolomRekap).map(b => b.id), [200], 'tabel Oktober tetap A')
  const grafik = L.perBulanRekap(L.terapkanSaringan(hasil.baris, saringan, L.nilaiKolomRekap))
  sama([grafik[4].panel, grafik[9].panel], [0, 1], 'grafik Panel per bulan: D (Mei) tersembunyi, A (Okt) tampil')
  const rinci = L.terpackingPerBulan(L.terapkanSaringan(tp, saringan, L.nilaiKolomRekap))
  sama(rinci.map(b => b.terpacking), [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0], 'rincian Terpacking: D (Mei) & WO 2025 (Jan) tersembunyi')
  // panel WO 2025 yang dipacking 2026 bisa disaring di rincian Terpacking
  const tanpaLama = { 'Nama Proyek': new Set(['PROYEK LAMA']) }
  sama(L.terpackingPerBulan(L.terapkanSaringan(tp, tanpaLama, L.nilaiKolomRekap)).map(b => b.terpacking), [0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0], 'sembunyikan PROYEK LAMA: Januari jadi 0')
  sama(L.terpackingPerBulan(tp).map(b => b.terpacking)[0], 1, 'tanpa saringan: Januari = 1 (WO 2025)')
  // pembanding: sumber LAMA (hanya bulan terpilih) tidak menyembunyikan D -> uji ini memang menangkap M1
  const lama = { 'Nama Proyek': new Set(nilai(okt).filter(v => v !== 'PROYEK A')) }
  cek(L.perBulanRekap(L.terapkanSaringan(hasil.baris, lama, L.nilaiKolomRekap))[4].panel === 2, 'sumber lama (1 bulan) memang tidak menyembunyikan D')
  cek(L.sumberDaftarSaringan({ baris: [], tanpaTanggalPacking: [] }, []).length === 0, 'sumber daftar kosong')
}

// ── 6. Kartu Terpacking = tanggal packing (12 Des): data tiruan 167 setahun / 25 dipacking September / 58 ber-WO September ──
console.log('- kartu Terpacking (tanggal packing, tidak ikut Berdasarkan)')
{
  idBaru = 3000
  const n = (k, w, at, o = {}) => Array.from({ length: k }, () => panel(w, { packing_done: true, packing_done_at: at, ...o }))
  const d = {
    wo: [wo(30, '2026-09-10T03:00:00Z', { proyek: 'PROYEK SEP' }), wo(31, '2026-08-10T03:00:00Z', { proyek: 'PROYEK AGU' }),
      wo(32, '2025-12-10T03:00:00Z', { proyek: 'PROYEK LAMA' }), wo(33, '2026-10-10T03:00:00Z', { proyek: 'PROYEK OKT' })],
    aktif: [
      ...n(10, 30, '2026-09-20T03:00:00Z'), // WO Sep, dipacking Sep
      ...n(48, 30, '2026-10-15T03:00:00Z', { tipe: 'BUSBAR', qty: 2 }), // WO Sep, dipacking Okt -> WO Sep terpacking = 58
      ...n(12, 31, '2026-09-05T03:00:00Z', { qty: 3 }), // WO Agu, dipacking Sep
      ...n(2, 32, '2026-09-30T23:30:00Z'), // WO 2025, 1 Okt 06.30 WIB = hari kerja 30 Sep
      ...n(1, 32, '2026-09-01T03:00:00Z'), // WO 2025, dipacking Sep -> Sep = 10 + 12 + 3 = 25
      ...n(20, 31, '2026-08-20T03:00:00Z'), // WO Agu, dipacking Agu
      ...n(74, 33, '2026-11-10T03:00:00Z'), // WO Okt, dipacking Nov -> setahun 167
      ...n(1, 33, '2027-01-05T03:00:00Z'), // dipacking 2027 -> tidak ikut 2026
      ...n(1, 30, '2026-10-01T00:30:00Z'), // 1 Okt 07.30 WIB = Okt (batas hari kerja)
      panel(30), panel(30), // dalam proses WO Sep
    ],
    arsip: [panel(30, { diarsipkan_pada: '2026-09-25T03:00:00Z' })], // diarsipkan tanpa packing (perkiraan Sep)
  }
  const semua = L.susunBarisRekap(d)
  const kartu = (bulan, saringan = {}) => L.angkaKartuTerpacking(L.terpackingPerBulan(L.terapkanSaringan(L.barisTerpackingTahun(semua, 2026), saringan, L.nilaiKolomRekap)), bulan)
  const pb = L.terpackingPerBulan(L.barisTerpackingTahun(semua, 2026)), tt = L.totalTerpacking(pb)
  sama([pb[8].terpacking, tt.terpacking, pb[9].terpacking], [25, 168, 49], 'data tiruan: Sep 25, setahun 168 (167 + 1 batas Okt), Okt 48 + 1')
  // tanpa panel batas Okt: hitung ulang persis 167
  const tanpaBatas = semua.filter(b => b.id !== 3000 + 168)
  const pb167 = L.terpackingPerBulan(L.barisTerpackingTahun(tanpaBatas, 2026))
  sama([L.angkaKartuTerpacking(pb167, 9), L.angkaKartuTerpacking(pb167, L.SEMUA_BULAN)], [25, 167], 'kartu September 2026 = 25, Semua bulan = 167')
  // kondisi lama (bug): ringkasRekap dasar WO bulan September = 58 (ber-WO Sep yang sudah terpacking)
  const rWoSep = L.ringkasRekap(L.barisBulan(L.barisTahun(tanpaBatas, 2026, 'wo', false).baris, 9)).terpacking
  sama(rWoSep, 58 + 0, 'pembanding: ringkasRekap dasar WO September = 58 (angka kartu lama)')
  // kartu tidak bergantung Berdasarkan / opsi perkiraan: tiap kombinasi menghasilkan sumber yang sama (barisTerpackingTahun tidak menerima dasar)
  for (const [dasar, perk] of [['wo', false], ['selesai', false], ['selesai', true]]) {
    const rSep = L.ringkasRekap(L.barisBulan(L.barisTahun(tanpaBatas, 2026, dasar, perk).baris, 9)).terpacking
    cek(L.angkaKartuTerpacking(pb167, 9) === 25, `kartu Sep tetap 25 (${dasar}${perk ? '+perkiraan' : ''}; ringkasRekap ${rSep})`)
  }
  sama(L.ringkasRekap(L.barisBulan(L.barisTahun(tanpaBatas, 2026, 'selesai', false).baris, 9)).terpacking, 25, 'dasar selesai September: ringkasRekap = kartu = 25')
  // kartu = baris bulan & Total tabel di semua bulan
  cek(pb.every(b => kartu(b.bulan) === b.terpacking) && kartu(L.SEMUA_BULAN) === tt.terpacking, 'kartu = baris tabel tiap bulan & Total')
  // saringan kolom ikut (sama dgn tabel)
  const tanpaAgu = { 'Nama Proyek': new Set(['PROYEK AGU']) }, tanpaLama = { 'Nama Proyek': new Set(['PROYEK LAMA']) }
  sama([kartu(9, tanpaAgu), kartu(8, tanpaAgu), kartu(L.SEMUA_BULAN, tanpaAgu)], [13, 0, 168 - 32], 'saringan sembunyikan PROYEK AGU: Sep 13, Agu 0, Total 136')
  sama(kartu(9, tanpaLama), 22, 'saringan sembunyikan PROYEK LAMA (WO 2025 dipacking Sep 2026): Sep 22')
  // bulan kosong / data kosong / bulan di luar 1-12
  sama([kartu(3), kartu(12)], [0, 0], 'bulan tanpa data = 0')
  sama([L.angkaKartuTerpacking(L.terpackingPerBulan([]), 9), L.angkaKartuTerpacking(L.terpackingPerBulan([]), L.SEMUA_BULAN), L.angkaKartuTerpacking([], 9), L.angkaKartuTerpacking([], 0)], [0, 0, 0, 0], 'data kosong = 0')
  sama(L.angkaKartuTerpacking(pb, 13), 0, 'bulan di luar 1-12 = 0')
  sama(Array.from({ length: 12 }, (_, i) => L.ketKartuTerpacking(i + 1, 2026)).join(','), 'dipacking Jan,dipacking Feb,dipacking Mar,dipacking Apr,dipacking Mei,dipacking Jun,dipacking Jul,dipacking Agu,dipacking Sep,dipacking Okt,dipacking Nov,dipacking Des', 'keterangan kartu: singkatan 3 huruf')
  sama([L.ketKartuTerpacking(L.SEMUA_BULAN, 2026), L.ketKartuTerpacking(L.SEMUA_BULAN, 2027)], ['dipacking 2026', 'dipacking 2027'], 'keterangan kartu Semua bulan = tahun')
  // tahun lain
  sama(L.angkaKartuTerpacking(L.terpackingPerBulan(L.barisTerpackingTahun(semua, 2027)), L.SEMUA_BULAN), 1, 'tahun 2027 = 1')
}

console.log(`\n${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
