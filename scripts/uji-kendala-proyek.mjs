// UJI LOGIKA KENDALA PER PROYEK (dev-only, tidak masuk bundel aplikasi). 15 Des 2026 - tab Kendala admin: kartu per proyek.
// Pakai: node scripts/uji-kendala-proyek.mjs
// Membundel src/lib/kendalaProyek.ts (+ bangunPetaWo dari lib/petaWo) dgn esbuild - tanpa jaringan, tanpa kunci - lalu menguji
// data tiruan: pengelompokan per nama proyek (satu proyek berisi dua WO), daftar WO, deadline terdekat, urutan (lewat paling atas,
// tanpa deadline paling bawah), hitungan per tab, BARU, bagian Umum, proyek arsip, nama beda huruf, nama panjang, label BARU
// selama kartu terbuka (realtime, tutup, Buka semua = satu daftar id).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(AKAR, 'node_modules', '.cache', 'uji-kendala-proyek')
let gagal = 0, lulus = 0
const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; console.log('  GAGAL:', pesan) } }
const sama = (a, b, pesan) => cek(JSON.stringify(a) === JSON.stringify(b), `${pesan}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`)

fs.mkdirSync(CACHE, { recursive: true })
const keluar = path.join(CACHE, 'kendalaProyek.mjs')
await build({
  stdin: { contents: "export * from './src/lib/kendalaProyek.ts'; export { bangunPetaWo } from './src/lib/petaWo.ts'", resolveDir: AKAR, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: keluar, logLevel: 'error',
})
const L = await import(pathToFileURL(keluar).href)

// ── data tiruan ──
// woData (bentuk = useWorkOrders App); pct = persen WO tiruan (100 = selesai)
const woData = [
  { id: 198, wo: '084', proyek: 'PT.TAS GALON LINE & BIOMASS', target: '2026-12-20', pct: 40, panels: [{ id: 1 }, { id: 2 }] },
  { id: 199, wo: '085', proyek: 'PT.TAS GALON LINE & BIOMASS', target: '2026-12-10', pct: 50, panels: [{ id: 3 }] }, // sudah lewat
  { id: 230, wo: '084', proyek: 'PT.TAS GALON LINE & BIOMASS', target: '2026-11-01', pct: 100, panels: [{ id: 4 }] }, // 100% -> bukan terdekat
  { id: 300, wo: '090', proyek: 'GEDUNG A', target: '2027-01-05', pct: 10, panels: [{ id: 10 }, { id: 11 }] },
  { id: 301, wo: '091', proyek: 'GEDUNG B', target: '2027-01-05', pct: 10, panels: [{ id: 20 }] }, // seri dgn GEDUNG A -> nama
  { id: 302, wo: '092', proyek: 'SELESAI SEMUA', target: '2026-12-01', pct: 100, panels: [{ id: 30 }] },
  { id: 303, wo: '093', proyek: 'TANPA TARGET', target: null, pct: 0, panels: [{ id: 40 }] },
  { id: 304, wo: '094', proyek: 'gedung a', target: '2026-12-25', pct: 0, panels: [{ id: 50 }] }, // beda huruf - TIDAK digabung
  { id: 305, wo: '095', proyek: 'DIARSIP', target: '2026-12-01', pct: 0, is_archived: true, panels: [{ id: 60 }] },
]
const peta = L.bangunPetaWo(woData, (w) => w.pct)
const proyekAktif = [
  { proyek: 'PT.TAS GALON LINE & BIOMASS', wo: ['084', '085'], panels: [{ id: 1, nama: 'LVMDP', no_pnl: 1, wo: '084', wo_id: 198 }, { id: 2, nama: 'SDP 2', no_pnl: 2, wo: '084', wo_id: 198 }, { id: 3, nama: 'MCC', no_pnl: 3, wo: '085', wo_id: 199 }, { id: 4, nama: 'AA', no_pnl: 4, wo: '084', wo_id: 230 }] },
  { proyek: 'GEDUNG A', wo: ['090'], panels: [{ id: 10, nama: 'PANEL 10', no_pnl: 1, wo: '090', wo_id: 300 }, { id: 11, nama: 'PANEL 2', no_pnl: 2, wo: '090', wo_id: 300 }] },
]
let nid = 1
const k = (proyek, panel_id, o = {}) => ({
  id: nid++, proyek, wo_id: null, wo_number: null, panel_id, panel_nama: panel_id == null ? null : 'SNAP ' + panel_id, teks: 'kendala ' + nid,
  pencatat: 'OP', divisi: 'mekanik', sumber: 'operator', dicatat_pada: `2026-12-${String(10 + (nid % 5)).padStart(2, '0')}T0${nid % 9}:00:00Z`,
  tanggal: '2026-12-10', diubah_pada: null, teratasi_pada: null, teratasi_oleh: null, dihapus_pada: null, dihapus_oleh: null, ...o,
})
const SELESAI = { teratasi_pada: '2026-12-14T01:00:00Z', teratasi_oleh: 'ADM' }
const TAS = 'PT.TAS GALON LINE & BIOMASS'
const PANJANG = 'PROYEK DENGAN NAMA SANGAT PANJANG SEKALI '.repeat(4).trim()
const daftar = [
  k(TAS, null), k(TAS, null, SELESAI), // Umum: 1 belum + 1 selesai
  k(TAS, 1), k(TAS, 1, SELESAI), k(TAS, 3), k(TAS, 4, SELESAI), // panel 1 (WO 084), 3 (WO 085 lewat), 4 (WO 084 100%)
  k('GEDUNG A', 10), k('GEDUNG A', 11), k('GEDUNG A', 11),
  k('GEDUNG B', 20, SELESAI),
  k('gedung a', 50),
  k('SELESAI SEMUA', 30),
  k('TANPA TARGET', 40),
  k('DIARSIP', 60, { wo_id: 305, wo_number: '095' }), k('DIARSIP', 61, { wo_id: 999, wo_number: '095B' }),
  k(PANJANG, null),
  k('  ', null), // proyek kosong -> (tanpa proyek)
]
const id = (proyek, panel) => daftar.filter((x) => x.proyek === proyek && x.panel_id === panel).map((x) => x.id)
const kartuTab = (tab, isBaru) => L.kelompokkanPerProyek(daftar.filter((x) => L.cocokTab(x, tab)), { proyekAktif, peta, isBaru })

console.log('- pengelompokan & daftar WO')
{
  const semua = kartuTab('all')
  const tas = semua.find((c) => c.proyek === TAS)
  sama(tas.nomorWo, ['084', '085'], 'satu proyek dua WO (084 tiga record jadi satu nomor)')
  sama(tas.jumlah, 6, 'jumlah item TAS')
  sama([tas.belum, tas.selesai], [3, 3], 'belum/selesai TAS')
  sama(tas.umum && tas.umum.rows.length, 2, 'bagian Umum terpisah')
  sama(tas.panel.length, 3, 'panel terkena TAS (Umum tidak dihitung)')
  sama(tas.terdekat && [tas.terdekat.nomor, tas.terdekat.target], ['085', '2026-12-10'], 'deadline terdekat = WO belum 100% (lewat), bukan record 100%')
  cek(semua.every((c) => c.jumlah === (c.umum ? c.umum.rows.length : 0) + c.panel.reduce((n, b) => n + b.rows.length, 0)), 'jumlah header = jumlah item di dalam (semua kartu)')
  sama(semua.reduce((n, c) => n + c.jumlah, 0), daftar.length, 'total item tab Semua = semua kendala')
  cek(semua.some((c) => c.proyek === 'GEDUNG A') && semua.some((c) => c.proyek === 'gedung a'), 'nama beda huruf besar-kecil TIDAK digabung')
  sama(semua.find((c) => c.proyek === '(tanpa proyek)')?.jumlah, 1, 'proyek kosong -> (tanpa proyek)')
  const pj = semua.find((c) => c.proyek === PANJANG)
  cek(pj && pj.panel.length === 0 && pj.umum.rows.length === 1, 'nama panjang: kartu Umum saja, tidak hilang')
  const ars = semua.find((c) => c.proyek === 'DIARSIP')
  sama([ars.arsip, ars.nomorWo, ars.terdekat], [true, ['095', '095B'], null], 'proyek arsip: nomor snapshot, tanpa deadline')
  sama(ars.panel.map((b) => [b.wo.nomor, b.wo.arsip, b.deadline]), [['095', true, null], ['095B', true, null]], 'blok panel arsip: snapshot "(arsip)", tanpa chip')
  const ga = semua.find((c) => c.proyek === 'GEDUNG A')
  sama(ga.panel.map((b) => b.nama), ['PANEL 2', 'PANEL 10'], 'panel deadline sama -> urut nama numerik')
  sama(tas.panel.map((b) => b.id), [3, 1, 4], 'panel TAS: lewat (085) -> 084 -> WO 100%')
  sama(tas.panel.find((b) => b.id === 3).deadline.target, '2026-12-10', 'chip blok panel = deadline panel itu sendiri')
  sama(tas.panel.find((b) => b.id === 1).rows.map((x) => x.id), [...id(TAS, 1)].sort((a, b) => {
    const ka = daftar.find((x) => x.id === a), kb = daftar.find((x) => x.id === b)
    return kb.dicatat_pada.localeCompare(ka.dicatat_pada) || b - a
  }), 'item di blok: terbaru di atas')
  sama(tas.panel.find((b) => b.id === 1).nama, 'LVMDP', 'nama panel dari proyek aktif (bukan snapshot)')
  sama(semua.find((c) => c.proyek === 'DIARSIP').panel[1].nama, 'SNAP 61', 'nama panel tidak aktif dari snapshot')
}

console.log('- urutan kartu')
{
  sama(kartuTab('all').map((c) => c.proyek), [
    TAS, // 2026-12-10 lewat (belum 100%)
    'gedung a', // 2026-12-25
    'GEDUNG A', 'GEDUNG B', // 2027-01-05 seri -> nama (localeCompare 'id', base: "GEDUNG A" == "gedung a" -> kode)
    'SELESAI SEMUA', // hanya WO 100%
    '(tanpa proyek)', 'DIARSIP', PANJANG, 'TANPA TARGET', // tanpa deadline -> nama
  ], 'urutan: lewat dulu, lalu terdekat, WO 100% lalu tanpa deadline; seri -> nama')
}

console.log('- hitungan per tab')
{
  const open = kartuTab('open'), done = kartuTab('done')
  cek(open.every((c) => c.selesai === 0 && c.belum === c.jumlah), 'tab Belum selesai: hanya item belum')
  cek(done.every((c) => c.belum === 0 && c.selesai === c.jumlah), 'tab Selesai: hanya item selesai')
  cek(!open.some((c) => c.proyek === 'GEDUNG B'), 'proyek tanpa item lolos (GEDUNG B di tab Belum) disembunyikan')
  sama(open.reduce((n, c) => n + c.jumlah, 0) + done.reduce((n, c) => n + c.jumlah, 0), daftar.length, 'belum + selesai = semua')
  const tasDone = done.find((c) => c.proyek === TAS)
  sama([tasDone.umum.rows.length, tasDone.panel.map((b) => b.id)], [1, [1, 4]], 'tab Selesai: blok hanya dari item yang lolos')
  // angka PROYEK (KendalaAdmin ringkas) = proyek yang punya item belum selesai
  const nProyek = new Set(daftar.filter((x) => !x.teratasi_pada).map(L.proyekKendala)).size
  sama([kartuTab('all').length, nProyek, kartuTab('all').length - nProyek], [9, 8, 1], 'tab Semua vs angka PROYEK: selisih = proyek yang semua selesai (GEDUNG B)')
  sama(L.kelompokkanPerProyek([], { proyekAktif, peta }), [], 'data kosong -> tanpa kartu')
}

console.log('- BARU & label selama kartu terbuka')
{
  const dilihat = new Set()
  const baruAwal = new Set([...id(TAS, 1), ...id(TAS, null), ...id('GEDUNG A', 11)])
  const isBaru = (x) => baruAwal.has(x.id) && !dilihat.has(x.id)
  let kartu = kartuTab('all', isBaru)
  sama(kartu.find((c) => c.proyek === TAS).idBaru.length, 4, 'N BARU per proyek')
  sama(kartu.find((c) => c.proyek === 'GEDUNG A').idBaru.length, 2, 'N BARU proyek lain')
  // buka TAS
  let terbuka = new Set([TAS]); let rekam = new Map()
  let r = L.sinkronBaruTerbuka(kartu, terbuka, rekam)
  sama(r.tandai.sort((a, b) => a - b), [...id(TAS, 1), ...id(TAS, null)].sort((a, b) => a - b), 'buka kartu -> tandai semua id BARU kartu itu')
  rekam = r.rekam
  // render ulang SEBELUM data dilihat diperbarui (tandai masih di jalan) -> tidak boleh menandai id yang sama dua kali
  const r2 = L.sinkronBaruTerbuka(kartu, terbuka, rekam)
  sama([r2.tandai, r2.berubah], [[], false], 'render ulang sebelum dilihat diperbarui -> tidak tandai ulang')
  r.tandai.forEach((i) => dilihat.add(i)); kartu = kartuTab('all', isBaru)
  sama(kartu.find((c) => c.proyek === TAS).idBaru, [], 'setelah ditandai: tidak BARU lagi (lencana hilang)')
  cek(id(TAS, 1).every((i) => L.labelBaru(rekam, TAS, i)), 'label BARU item tetap tampil selama kartu terbuka')
  r = L.sinkronBaruTerbuka(kartu, terbuka, rekam)
  sama([r.berubah, r.tandai, r.rekam === rekam], [false, [], true], 'sinkron ulang tanpa perubahan -> tidak setState, tidak tandai ulang')
  // realtime: item BARU masuk ke TAS selagi terbuka
  const masuk = k(TAS, 2); daftar.push(masuk); baruAwal.add(masuk.id); kartu = kartuTab('all', isBaru)
  r = L.sinkronBaruTerbuka(kartu, terbuka, rekam)
  sama(r.tandai, [masuk.id], 'item realtime saat kartu terbuka -> ditandai')
  rekam = r.rekam; dilihat.add(masuk.id)
  cek(L.labelBaru(rekam, TAS, masuk.id) && L.labelBaru(rekam, TAS, id(TAS, 1)[0]), 'label item realtime + lama dipertahankan')
  // tutup
  terbuka = new Set(); r = L.sinkronBaruTerbuka(kartuTab('all', isBaru), terbuka, rekam)
  sama([r.berubah, r.rekam.size, r.tandai], [true, 0, []], 'tutup kartu -> rekaman dibuang')
  cek(!L.labelBaru(r.rekam, TAS, masuk.id), 'label hilang setelah ditutup')
  rekam = r.rekam
  // Buka semua -> satu daftar id dari semua kartu
  kartu = kartuTab('all', isBaru)
  terbuka = new Set(kartu.map((c) => c.kunci)); r = L.sinkronBaruTerbuka(kartu, terbuka, rekam)
  sama(r.tandai.sort((a, b) => a - b), id('GEDUNG A', 11).sort((a, b) => a - b), 'Buka semua -> SATU daftar berisi semua id BARU yang tersisa')
  // kartu terbuka yang sementara tidak tampil (pindah tab) tetap direkam
  rekam = r.rekam
  r = L.sinkronBaruTerbuka(kartuTab('done', isBaru), terbuka, rekam)
  cek(r.rekam.get('GEDUNG A')?.size === 2 && !r.berubah, 'kartu terbuka tapi tidak tampil di tab aktif: rekaman disimpan')
  // tanpa data dilihat (fitur belum aktif) -> tidak ada BARU
  sama(L.kelompokkanPerProyek(daftar, { proyekAktif, peta }).flatMap((c) => c.idBaru), [], 'isBaru tidak diberi -> tanpa BARU')
}

console.log('- kasus tepi (bug-detector Tahap 1; data sendiri, tidak bergantung blok sebelumnya)')
{
  const wd = [
    { id: 1, wo: '100', proyek: 'SPASI ', target: '2026-12-30', pct: 0, panels: [{ id: 101 }, { id: 102 }, { id: 103 }] },
    { id: 2, wo: '', proyek: 'TANPA NOMOR', target: '2026-12-16', pct: 0, panels: [{ id: 201 }] }, // WO aktif, nomor kosong
    { id: 3, wo: '300', proyek: 'CAMPUR', target: null, pct: 20, panels: [{ id: 301 }] }, // belum 100%, tanpa target
    { id: 4, wo: '301', proyek: 'CAMPUR', target: '2026-12-01', pct: 100, panels: [{ id: 302 }] }, // 100%, bertarget
  ]
  const pt = L.bangunPetaWo(wd, (w) => w.pct)
  const pa = [{ proyek: 'SPASI ', wo: ['100'], panels: [{ id: 101, nama: 'SAMA', no_pnl: 1, wo: '100', wo_id: 1 }, { id: 102, nama: 'SAMA', no_pnl: 2, wo: '100', wo_id: 1 }, { id: 103, nama: 'AKTIF', no_pnl: 3, wo: '100', wo_id: 1 }] }]
  let n = 1000
  const kk = (proyek, panel_id, o = {}) => ({ id: n++, proyek, wo_id: null, wo_number: null, panel_id, panel_nama: 'SNAP', teks: 't', pencatat: 'OP', divisi: 'qc', sumber: 'operator',
    dicatat_pada: '2026-12-15T01:00:00Z', tanggal: '2026-12-15', diubah_pada: null, teratasi_pada: null, teratasi_oleh: null, dihapus_pada: null, dihapus_oleh: null, ...o })
  const rows = [kk('SPASI', 102), kk(' SPASI ', 101), kk('SPASI', 103), kk('TANPA NOMOR', 201), kk('CAMPUR', 301), kk('CAMPUR', null)]
  const kt = L.kelompokkanPerProyek(rows, { proyekAktif: pa, peta: pt })
  const sp = kt.find((c) => c.proyek === 'SPASI')
  sama(kt.filter((c) => c.proyek === 'SPASI').length, 1, 'kendala " SPASI " & "SPASI" satu kartu')
  sama(sp.panel.map((b) => [b.id, b.nama]), [[103, 'AKTIF'], [101, 'SAMA'], [102, 'SAMA']], 'proyek aktif bernama berspasi tetap ketemu (nama panel terkini); seri nama+deadline -> id')
  sama([sp.nomorWo, sp.terdekat && sp.terdekat.target], [['100'], '2026-12-30'], 'chip WO proyek berspasi')
  const tn = kt.find((c) => c.proyek === 'TANPA NOMOR')
  sama([tn.arsip, tn.terdekat && tn.terdekat.target], [false, '2026-12-16'], 'WO aktif bernomor kosong BUKAN arsip, deadline tetap ada')
  const cp = kt.find((c) => c.proyek === 'CAMPUR')
  sama([cp.terdekat && cp.terdekat.target, cp.terdekat && cp.terdekat.selesai], ['2026-12-01', true], 'WO belum 100% tanpa target + WO 100% bertarget -> chip dari WO 100% (aturan woUmumProyek)')
  sama(kt.map((c) => c.proyek), ['TANPA NOMOR', 'SPASI', 'CAMPUR'], 'urutan: deadline belum 100% -> deadline dari WO 100%')
  // tandai gagal: rekaman tetap ada -> tidak dicoba ulang selama kartu terbuka (perilaku tercatat; lencana kartu tetap)
  const isB = () => true
  const k1 = L.kelompokkanPerProyek(rows, { proyekAktif: pa, peta: pt, isBaru: isB })
  const r1 = L.sinkronBaruTerbuka(k1, new Set(['CAMPUR']), new Map())
  const r2 = L.sinkronBaruTerbuka(k1, new Set(['CAMPUR']), r1.rekam) // data dilihat dimuat ulang tanpa perubahan (gagal)
  sama([r1.tandai.length, r2.tandai.length, k1.find((c) => c.proyek === 'CAMPUR').idBaru.length], [2, 0, 2], 'tandai gagal: tidak dicoba ulang sampai kartu ditutup-buka')
}

console.log('- tanggal deadline sungguhan (Tahap 2: parse, bukan teks)')
{
  const P = L.parseTanggal, H = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 864e5)
  sama([P('2026-12-05'), P('2026/12/5'), P('5/12/2026'), P('05-12-2026'), P('5.12.2026'), P('2026-12-05 10:00'), P('2026-12-05T23:00:00')],
    Array(7).fill(H(2026, 12, 5)), 'format ISO, garis miring, hari-bulan Indonesia, jam tanpa zona -> tanggal sama')
  sama([P('2026-12-04T17:00:00Z'), P('2026-12-04T16:59:59Z'), P('2026-12-05T01:00:00+07:00'), P('2026-12-05T1:00:00+0700')],
    [H(2026, 12, 5), H(2026, 12, 4), H(2026, 12, 5), H(2026, 12, 5)], 'stempel waktu berzona -> tanggal WIB')
  sama([P(null), P(undefined), P(''), P('   '), P('-'), P('TBA'), P('2026-02-30'), P('31/02/2026'), P('2026-13-01'), P('12/2026'), P('20261205'), P(NaN), P({}), P('0000-01-01')],
    Array(14).fill(null), 'kosong / aneh / tanggal mustahil -> null')
  sama(P(new Date('2026-12-05T00:00:00Z').toISOString()), H(2026, 12, 5), 'ISO dari Date')
  // urutan: teks akan salah ("5/1/2027" < "2026-..." secara teks, "9/12/2026" > "10/12/2026"); tanggal tidak terbaca = tanpa deadline
  const wd = [
    { id: 1, wo: '1', proyek: 'JAN 2027 (D/M)', target: '5/1/2027', pct: 0, panels: [] },
    { id: 2, wo: '2', proyek: 'DES 10', target: '10/12/2026', pct: 0, panels: [] },
    { id: 3, wo: '3', proyek: 'DES 9', target: '9/12/2026', pct: 0, panels: [] },
    { id: 4, wo: '4', proyek: 'DES 20 ISO', target: '2026-12-20', pct: 0, panels: [] },
    { id: 5, wo: '5', proyek: 'ANEH', target: 'segera', pct: 0, panels: [] },
    { id: 6, wo: '6', proyek: 'MUSTAHIL', target: '2026-02-30', pct: 0, panels: [] },
    { id: 7, wo: '7', proyek: 'KOSONG', target: '', pct: 0, panels: [] },
    { id: 8, wo: '8', proyek: 'BERZONA', target: '2026-12-14T18:00:00Z', pct: 0, panels: [] }, // 15 Des 01.00 WIB
  ]
  const pt = L.bangunPetaWo(wd, (w) => w.pct)
  let n = 5000
  const rows = wd.map((w) => ({ id: n++, proyek: w.proyek, wo_id: null, wo_number: null, panel_id: null, panel_nama: null, teks: 't', pencatat: 'OP', divisi: 'qc', sumber: 'operator',
    dicatat_pada: '2026-12-15T01:00:00Z', tanggal: '2026-12-15', diubah_pada: null, teratasi_pada: null, teratasi_oleh: null, dihapus_pada: null, dihapus_oleh: null }))
  sama(L.kelompokkanPerProyek(rows, { proyekAktif: [], peta: pt }).map((c) => c.proyek),
    ['DES 9', 'DES 10', 'BERZONA', 'DES 20 ISO', 'JAN 2027 (D/M)', 'ANEH', 'KOSONG', 'MUSTAHIL'], 'urutan tanggal sungguhan; tidak terbaca/kosong paling bawah (lalu nama)')
}

console.log('- urgensi kartu (T10: u-r <= 2 / lewat, u-a 3-7, u-b >= 8 / tanpa tenggat, u-g semua selesai)')
{
  const u = L.kelasUrgensi
  sama([0, 1, 2].map((h) => u(h, true)), ['u-r', 'u-r', 'u-r'], 'H-0, H-1, H-2 = merah')
  sama([-1, -30].map((h) => u(h, true)), ['u-r', 'u-r'], 'sudah lewat = merah')
  sama([3, 7].map((h) => u(h, true)), ['u-a', 'u-a'], 'H-3, H-7 = amber')
  sama([8, 400].map((h) => u(h, true)), ['u-b', 'u-b'], 'H-8 ke atas = biru')
  sama([null, undefined, NaN].map((h) => u(h, true)), ['u-b', 'u-b', 'u-b'], 'tanpa tenggat / tak terbaca = biru')
  sama([-5, 0, 3, 8, null].map((h) => u(h, false)), ['u-g', 'u-g', 'u-g', 'u-g', 'u-g'], 'semua selesai = hijau apa pun tenggatnya')
}

console.log(`\nHASIL: ${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
