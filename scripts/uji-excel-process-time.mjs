// UJI EXPORT EXCEL PROCESS TIME (dev-only, tidak masuk bundel aplikasi). 30 Des 2026.
// Pakai: node scripts/uji-excel-process-time.mjs [--mutasi]
//   - membundel src/lib/processTimeExcel.ts dgn esbuild (tanpa jaringan, tanpa kunci; JSZip asli dari node_modules)
//   - data TIRUAN bom_master + fcs_process_time (301 komponen x 11 proses) lewat helper LAYAR susunKomboProcessTime: tanpa menit di
//     sebagian / semua proses (tanpa baris / 0 / null / teks), kode ganda di BOM (baris terpisah), baris process time ganda,
//     jenis kosong, nama dgn karakter khusus (& < > " ' emoji, =rumus, baris baru), proses di luar daftar urutan
//   - pemeriksaan sumber KapasitasPekerjaanTab: tunggu simpanan, muat ulang lewat loader layar, gagal muat = tanpa berkas
//   - memeriksa: XML well-formed, isi sel, rumus SUM/COUNTIFS/SUMIFS/IF + nilai tersimpan, urutan proses = urutan layar, sel kosong
//     bukan 0, gaya (header berwarna, belang, rata kanan, format 0.0), freeze, AutoFilter, nama berkas, sheet tidak kosong.
//   - --mutasi: aturan penting dirusak satu per satu di salinan sumber; setiap mutasi WAJIB membuat uji gagal.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import JSZip from 'jszip'
import { DOMParser } from '@xmldom/xmldom'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SUMBER = path.join(AKAR, 'src/lib/processTimeExcel.ts')
const CACHE = path.join(AKAR, 'node_modules', '.cache', 'uji-excel-process-time')
fs.mkdirSync(CACHE, { recursive: true })
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'

async function muatModul(teks, nama) {
  const masuk = path.join(CACHE, `${nama}.ts`), keluar = path.join(CACHE, `${nama}.mjs`)
  fs.writeFileSync(masuk, teks)
  await build({ entryPoints: [masuk], bundle: true, format: 'esm', platform: 'node', outfile: keluar, logLevel: 'error', external: ['jszip'], nodePaths: [path.join(AKAR, 'node_modules')] })
  return import(pathToFileURL(keluar).href + `?v=${Date.now()}${Math.random()}`)
}

// ── data tiruan (deterministik): bom_master + fcs_process_time -> kombinasi lewat helper LAYAR (susunKomboProcessTime) ──
const PROSES = ['POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT', 'PASANG KOMPONEN', 'BUSBAR', 'WIRING CONTROL', 'WIRING POWER', 'QC TEST', 'PACKING']
const WAKTU = Date.UTC(2026, 11, 30, 17, 5) // 31/12/2026 00:05 WIB (lewat tengah malam WIB, masih 30 Des UTC)
const relevanTiruan = (kode, tipe, p) => {
  const n = Number(String(kode).split('.')[1])
  if (p === 'BUSBAR') return n % 3 === 0 // sebagian komponen saja
  if (p === 'QC TEST' || p === 'PACKING') return false // tidak ada kombinasi -> kolom tidak muncul
  return true
}
function tiruanDb() {
  let b = 11
  const acak = () => (b = (b * 1103515245 + 12345) % 2147483648) / 2147483648
  const bom = [], pt = []
  let id = 1
  for (let i = 1; i <= 300; i++) {
    const nama = i === 7 ? 'Pintu & "Rangka" <utama> \'kiri\' 🚪' : i === 8 ? '=SUM(A1:A9)' : i === 9 ? 'Dua\nbaris' : `Komponen ${i}`
    bom.push({ id: 1000 + i, kode_komponen: `FS.${i}`, nama_komponen: nama, tipe_panel: 'FS', wp: `WP${1 + (i % 4)}` })
    for (const p of PROSES) {
      const r = acak()
      if (r < 0.1) continue // belum ada baris process time -> 0 di layar, kosong di Excel
      const menit = r < 0.2 ? 0 : r < 0.25 ? null : r < 0.3 ? 'x' : r < 0.35 ? '2.5' : r < 0.4 ? 4 : Math.round(acak() * 10000) / 100
      pt.push({ id: id++, kode_komponen: `FS.${i}`, tipe_panel: 'FS', jenis_pekerjaan: p, menit_per_pcs: menit })
    }
  }
  // komponen tanpa menit di SEMUA proses (Total harus kosong)
  bom.push({ id: 2001, kode_komponen: 'FS.301', nama_komponen: 'Tanpa menit', tipe_panel: 'FS', wp: 'WP1' })
  // KODE GANDA di BOM (FS.5 muncul lagi dgn WP/nama lain) -> baris terpisah di Process Time, semua baris di Data
  bom.push({ id: 2002, kode_komponen: 'FS.5', nama_komponen: 'Komponen 5 (kedua)', tipe_panel: 'FS', wp: 'WP6' })
  // baris process time ganda utk kode+proses yang sama -> layar memakai yang PERTAMA
  pt.push({ id: id++, kode_komponen: 'FS.1', tipe_panel: 'FS', jenis_pekerjaan: 'POTONG', menit_per_pcs: 999 })
  // jenis lain (harus diabaikan)
  bom.push({ id: 3001, kode_komponen: 'X.1', nama_komponen: 'Lain', tipe_panel: 'F3B', wp: 'WP1' })
  pt.push({ id: id++, kode_komponen: 'X.1', tipe_panel: 'F3B', jenis_pekerjaan: 'POTONG', menit_per_pcs: 5 })
  return { bom, pt }
}
// Harapan dihitung MANDIRI (tanpa helper yang diuji): urutan BOM, proses urutan daftar, baris process time pertama.
function harapan(bom, pt, jenis, ekstra = []) {
  const combos = []
  for (const b of bom) for (const p of PROSES) {
    if (!relevanTiruan(b.kode_komponen, b.tipe_panel, p)) continue
    const e = pt.find(x => x.kode_komponen === b.kode_komponen && x.tipe_panel === b.tipe_panel && x.jenis_pekerjaan === p)
    combos.push({ bom_id: b.id, kode: b.kode_komponen, nama: b.nama_komponen, wp: b.wp, tipe: b.tipe_panel, proses: p, menit: e ? Number(e.menit_per_pcs) : 0 })
  }
  for (const k of ekstra) combos.push(k)
  const isi = combos.filter(k => k.tipe === jenis)
  const tampil = (m) => Number.isFinite(m) && m > 0 ? m : undefined
  return { isi, tampil }
}

function urai(xml, nama, cek) {
  const salah = []
  const dok = new DOMParser({ onError: (lvl, m) => { if (lvl !== 'warning') salah.push(m) } }).parseFromString(xml, 'text/xml')
  cek(salah.length === 0, `${nama} well-formed ${salah[0] ?? ''}`)
  return dok
}
const kol = (ref) => ref.replace(/\d+/g, '')
const kolNomor = (h) => [...h].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)

/** Baca sheet -> { sel: Map(ref -> {v,f,s,t,teks}), xml } */
async function bacaBerkas(u8, cek) {
  const zip = await JSZip.loadAsync(u8)
  const ambil = async (n) => { const f = zip.file(n); cek(!!f, `berkas ${n} ada`); return f ? f.async('string') : '' }
  const wbXml = await ambil('xl/workbook.xml'), styles = await ambil('xl/styles.xml')
  for (const n of ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels']) urai(await ambil(n), n, cek)
  const wb = urai(wbXml, 'workbook', cek), st = urai(styles, 'styles', cek)
  const namaSheet = [...wb.getElementsByTagNameNS(NS, 'sheet')].map(e => e.getAttribute('name'))
  const xfs = [...st.getElementsByTagNameNS(NS, 'cellXfs')[0].getElementsByTagNameNS(NS, 'xf')]
  const fills = [...st.getElementsByTagNameNS(NS, 'fill')]
  const fonts = [...st.getElementsByTagNameNS(NS, 'font')]
  const numFmts = Object.fromEntries([...st.getElementsByTagNameNS(NS, 'numFmt')].map(e => [e.getAttribute('numFmtId'), e.getAttribute('formatCode')]))
  const gayaDari = (s) => {
    const x = xfs[Number(s || 0)]; if (!x) return null
    const fill = fills[Number(x.getAttribute('fillId'))], fg = fill?.getElementsByTagNameNS(NS, 'fgColor')[0]?.getAttribute('rgb') ?? null
    const font = fonts[Number(x.getAttribute('fontId'))], al = x.getElementsByTagNameNS(NS, 'alignment')[0]
    const fmtId = x.getAttribute('numFmtId')
    return { isi: fg, tebal: !!font?.getElementsByTagNameNS(NS, 'b')[0], rata: al?.getAttribute('horizontal') ?? null, fmt: numFmts[fmtId] ?? (fmtId === '1' ? '0' : fmtId === '0' ? 'General' : fmtId), garis: x.getAttribute('borderId') !== '0' }
  }
  cek(Number(st.getElementsByTagNameNS(NS, 'cellXfs')[0].getAttribute('count')) === xfs.length, 'count cellXfs = jumlah xf')
  const sheets = {}
  let sLuarBatas = 0
  for (let i = 0; i < namaSheet.length; i++) {
    const xml = await ambil(`xl/worksheets/sheet${i + 1}.xml`)
    const d = urai(xml, `sheet ${namaSheet[i]}`, cek)
    const sel = new Map()
    for (const c of d.getElementsByTagNameNS(NS, 'c')) {
      const r = c.getAttribute('r'), s = c.getAttribute('s')
      if (!(s == null || Number(s) < xfs.length)) sLuarBatas++
      const v = c.getElementsByTagNameNS(NS, 'v')[0]?.textContent, f = c.getElementsByTagNameNS(NS, 'f')[0]?.textContent, t = c.getAttribute('t')
      const teks = t === 'inlineStr' ? c.getElementsByTagNameNS(NS, 't')[0]?.textContent : undefined
      sel.set(r, { v: v === undefined ? undefined : Number(v), f, s, t, teks, gaya: gayaDari(s), adaNilai: v !== undefined || teks !== undefined })
    }
    const pane = d.getElementsByTagNameNS(NS, 'pane')[0]
    const af = d.getElementsByTagNameNS(NS, 'autoFilter')[0]?.getAttribute('ref') ?? null
    const lebar = [...d.getElementsByTagNameNS(NS, 'col')].map(e => Number(e.getAttribute('width')))
    sheets[namaSheet[i]] = { sel, xml, pane: pane ? { x: Number(pane.getAttribute('xSplit') || 0), y: Number(pane.getAttribute('ySplit') || 0), state: pane.getAttribute('state'), tl: pane.getAttribute('topLeftCell') } : null, af, lebar }
  }
  cek(sLuarBatas === 0, `semua s= < jumlah cellXfs (${sLuarBatas} di luar)`)
  return { namaSheet, sheets, wbXml }
}

// evaluator rumus kecil utk sheet ini (SUM baris, COUNTIFS/SUMIFS sheet Data, IF bagi)
function nilaiSel(sheets, nama, ref) { const c = sheets[nama].sel.get(ref); return c?.t === 'inlineStr' ? c.teks : c?.v }
function evalRumus(sheets, nama, f) {
  let m
  if ((m = /^SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/.exec(f))) {
    let s = 0; for (let k = kolNomor(m[1]); k <= kolNomor(m[3]); k++) { const x = nilaiSel(sheets, nama, `${huruf(k)}${m[2]}`); if (typeof x === 'number') s += x } return s
  }
  if ((m = /^IF\(COUNT\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)=0,"",SUM\(\1\2:\3\4\)\)$/.exec(f))) {
    let s = 0, n = 0; for (let k = kolNomor(m[1]); k <= kolNomor(m[3]); k++) { const x = nilaiSel(sheets, nama, `${huruf(k)}${m[2]}`); if (typeof x === "number") { s += x; n++ } } return n ? s : undefined
  }
  if ((m = /^COUNTIFS\(Data!\$B\$2:\$B\$(\d+),A(\d+),Data!\$F\$2:\$F\$(\d+),">0"\)$/.exec(f))) {
    const p = nilaiSel(sheets, nama, `A${m[2]}`); let n = 0
    for (let r = 2; r <= Number(m[1]); r++) { const x = nilaiSel(sheets, 'Data', `F${r}`); if (nilaiSel(sheets, 'Data', `B${r}`) === p && typeof x === 'number' && x > 0) n++ } return n
  }
  if ((m = /^SUMIFS\(Data!\$F\$2:\$F\$(\d+),Data!\$B\$2:\$B\$(\d+),A(\d+)\)$/.exec(f))) {
    const p = nilaiSel(sheets, nama, `A${m[3]}`); let s = 0
    for (let r = 2; r <= Number(m[1]); r++) { const x = nilaiSel(sheets, 'Data', `F${r}`); if (nilaiSel(sheets, 'Data', `B${r}`) === p && typeof x === 'number') s += x } return s
  }
  if ((m = /^IF\(B(\d+)=0,"",C\1\/B\1\)$/.exec(f))) { const b = nilaiSel(sheets, nama, `B${m[1]}`), c = nilaiSel(sheets, nama, `C${m[1]}`); return b === 0 ? undefined : c / b }
  return NaN
}
const huruf = (n) => { let s = ''; for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s }
const dekat = (a, b) => (a === undefined && b === undefined) || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-6)

async function jalankanUji(M, view, cetak) {
  let lulus = 0, gagal = 0
  const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; if (cetak) console.log('  GAGAL:', pesan) } }

  // ── nama berkas ──
  cek(M.namaBerkasProcessTime('FS', WAKTU) === 'ProcessTime_FS_2026-12-31.xlsx', 'N1 nama berkas + tanggal WIB (00.05 WIB = 31 Des)')
  cek(M.namaBerkasProcessTime('WM/MS: "A"', WAKTU) === 'ProcessTime_WM_MS_A_2026-12-31.xlsx', 'N2 karakter terlarang nama berkas diganti _')
  cek(M.namaBerkasProcessTime('', WAKTU) === 'ProcessTime_TANPA_JENIS_2026-12-31.xlsx', 'N3 jenis kosong')

  // ── nilai menit ──
  cek(M.nilaiMenit({ menit_per_pcs: 0 }) === null && M.nilaiMenit({ menit_per_pcs: null }) === null && M.nilaiMenit({ menit_per_pcs: 'x' }) === null && M.nilaiMenit({ menit_per_pcs: -1 }) === null, 'M1 0/null/teks/negatif -> kosong')
  cek(M.nilaiMenit({ menit_per_pcs: '2.5' }) === 2.5 && M.nilaiMenit({ menit_per_pcs: 0.05 }) === 0.05, 'M2 angka > 0 (juga teks angka) dipakai')

  // ── helper kombinasi LAYAR (satu sumber dgn useMemo combosList) ──
  const { bom, pt } = tiruanDb()
  const combos = M.susunKomboProcessTime(bom, pt, PROSES, relevanTiruan)
  const ekstra = { bom_id: 1002, kode_komponen: 'FS.2', nama_komponen: 'Komponen 2', tipe_panel: 'FS', wp: 'WP3', jenis_pekerjaan: 'PROSES BARU', menit_per_pcs: 1.25, id: null }
  const H = harapan(bom, pt, 'FS', [{ bom_id: 1002, kode: 'FS.2', nama: 'Komponen 2', wp: 'WP3', tipe: 'FS', proses: 'PROSES BARU', menit: 1.25 }])
  const combosFS = combos.filter(k => k.tipe_panel === 'FS')
  cek(combosFS.length === H.isi.length - 1 && combosFS.every((k, i) => { const h = H.isi[i]; return k.kode_komponen === h.kode && k.jenis_pekerjaan === h.proses && k.wp === h.wp && (Number.isNaN(h.menit) ? Number.isNaN(Number(k.menit_per_pcs)) : Number(k.menit_per_pcs) === h.menit) && k.bom_id === h.bom_id }),
    'K0 susunKomboProcessTime = kombinasi layar (BOM x proses relevan, menit baris pertama, 0 bila belum ada, bom_id)')

  // ── jenis BANYAK ──
  const semua = [...combos, ekstra]
  const wb = M.susunWorkbookProcessTime({ jenis: 'FS', combos: semua, prosesUrut: PROSES, waktuMs: WAKTU })
  const harapProses = ['POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT', 'PASANG KOMPONEN', 'BUSBAR', 'WIRING CONTROL', 'WIRING POWER', 'PROSES BARU']
  cek(JSON.stringify(wb.proses) === JSON.stringify(harapProses), `U1 urutan proses = urutan layar (tanpa proses kosong; di luar daftar di akhir) ${wb.proses}`)
  cek(wb.jumlahKomponen === 301, `U2 N = 301 komponen unik (FS.5 ganda dihitung sekali, jenis lain diabaikan) ${wb.jumlahKomponen}`)
  cek(wb.jumlahBarisProses === H.isi.length, `U3 M = jumlah baris komponen x proses (= angka layar) ${wb.jumlahBarisProses}/${H.isi.length}`)
  const u8 = await M.buatBerkasProcessTime(wb, 'uint8array')
  const { namaSheet, sheets, wbXml } = await bacaBerkas(u8, cek)
  cek(JSON.stringify(namaSheet) === JSON.stringify(['Process Time', 'Data', 'Ringkasan per Proses']), 'S0 tiga sheet berurutan')
  const PT = sheets['Process Time'], DT = sheets['Data'], RK = sheets['Ringkasan per Proses']
  cek(PT.sel.size > 300 && DT.sel.size > 300 && RK.sel.size > 10, 'S1 sheet tidak kosong')
  cek(/fullCalcOnLoad="1"/.test(wbXml), 'S2 Excel menghitung ulang saat dibuka')

  // Sheet 1
  cek(nilaiSel(sheets, 'Process Time', 'A1') === 'PROCESS TIME - FS', 'P1 judul')
  cek(nilaiSel(sheets, 'Process Time', 'A2') === `Diekspor: 31/12/2026 00:05 WIB | 301 komponen | ${H.isi.length} baris proses`, `P2 baris diekspor ${nilaiSel(sheets, 'Process Time', 'A2')}`)
  const headerPT = ['Kode', 'Nama Komponen', 'WP', ...harapProses, 'Total mnt/pcs']
  cek(headerPT.every((h, j) => nilaiSel(sheets, 'Process Time', `${huruf(j + 1)}4`) === h), 'P3 header Kode/Nama/WP/proses.../Total')
  const hdr = PT.sel.get('D4').gaya
  cek(hdr && hdr.isi === 'FF1E3A5F' && hdr.tebal, 'P4 header berwarna & tebal')
  cek(PT.pane && PT.pane.x === 2 && PT.pane.y === 4 && PT.pane.state === 'frozen' && PT.pane.tl === 'C5', 'P5 freeze header + kolom Kode/Nama')
  // baris = satu per baris BOM (urutan BOM, kode ganda terpisah)
  const bomFS = bom.filter(b => b.tipe_panel === 'FS')
  const kTotal = huruf(headerPT.length), kAkhir = huruf(3 + harapProses.length)
  let salahIsi = 0, salahKosong = 0, adaKosong = 0, salahTotal = 0, salahGaya = 0, salahBelang = 0, totalKosongOk = 0
  bomFS.forEach((b, i) => {
    const r = 5 + i
    if (nilaiSel(sheets, 'Process Time', `A${r}`) !== b.kode_komponen || nilaiSel(sheets, 'Process Time', `B${r}`) !== b.nama_komponen || nilaiSel(sheets, 'Process Time', `C${r}`) !== b.wp) salahIsi++
    let adaAngka = false
    harapProses.forEach((p, j) => {
      const ref = `${huruf(4 + j)}${r}`, c = PT.sel.get(ref)
      const h = H.isi.find(k => k.bom_id === b.id && k.proses === p), harap = h ? H.tampil(h.menit) : undefined
      if (harap === undefined) { adaKosong++; if (c?.adaNilai) salahKosong++ } else { adaAngka = true; if (c?.v !== harap) salahIsi++ }
      const g = c?.gaya
      if (!g || g.rata !== 'right' || g.fmt !== '0.0#' || !g.garis) salahGaya++
      if ((i % 2 === 1) !== (g?.isi === 'FFF4F7FB')) salahBelang++
    })
    const t = PT.sel.get(`${kTotal}${r}`)
    const rumusOk = t?.f === `IF(COUNT(D${r}:${kAkhir}${r})=0,"",SUM(D${r}:${kAkhir}${r}))`
    const hasil = evalRumus(sheets, 'Process Time', t?.f ?? '')
    if (!rumusOk || !dekat(t.v, hasil) || t.gaya?.fmt !== '0.0#') salahTotal++
    if (!adaAngka) { if (!t?.adaNilai && hasil === undefined) totalKosongOk++; else salahTotal++ }
  })
  cek(salahIsi === 0, `P6 isi Kode/Nama/WP & menit = sumber per baris BOM salah ${salahIsi}`)
  cek(salahKosong === 0 && adaKosong > 300, `P7 tanpa data / 0 / tidak relevan = sel KOSONG (bukan 0) salah ${salahKosong} dari ${adaKosong}`)
  cek(salahTotal === 0, `P8 Total = IF(COUNT=0,"",SUM) per baris & nilai tersimpan benar salah ${salahTotal}`)
  cek(totalKosongOk >= 1, `P8b komponen tanpa menit sama sekali -> Total KOSONG (bukan 0.0) (${totalKosongOk})`)
  cek(salahGaya === 0, `P9 angka rata kanan, format 0.0#, bergaris salah ${salahGaya}`)
  cek(salahBelang === 0, `P10 baris selang-seling lembut salah ${salahBelang}`)
  cek(nilaiSel(sheets, 'Process Time', 'B11') === 'Pintu & "Rangka" <utama> \'kiri\' 🚪' && nilaiSel(sheets, 'Process Time', 'B12') === '=SUM(A1:A9)' && !PT.sel.get('B12').f && nilaiSel(sheets, 'Process Time', 'B13') === 'Dua\nbaris', 'P11 karakter khusus utuh, "=..." tetap teks')
  cek(PT.lebar.length === headerPT.length && PT.lebar[1] >= 20 && PT.lebar.every(w => w >= 8 && w <= 60), `P12 lebar kolom sesuai isi ${PT.lebar.slice(0, 4)}`)
  cek(PT.sel.get('A5').gaya.rata === 'left' && PT.sel.get('A5').gaya.tebal, 'P13 Kode rata kiri tebal')
  const barisFS5 = bomFS.map((b, i) => b.kode_komponen === 'FS.5' ? 5 + i : 0).filter(Boolean)
  cek(barisFS5.length === 2 && nilaiSel(sheets, 'Process Time', `C${barisFS5[1]}`) === 'WP6' && nilaiSel(sheets, 'Process Time', `B${barisFS5[1]}`) === 'Komponen 5 (kedua)' && nilaiSel(sheets, 'Process Time', `A${5 + bomFS.length}`) === undefined,
    'P14 kode ganda di BOM tampil sebagai BARIS TERPISAH (WP/nama masing-masing), jumlah baris = baris BOM')
  cek(nilaiSel(sheets, 'Process Time', `D5`) === H.tampil(H.isi.find(k => k.kode === 'FS.1' && k.proses === 'POTONG').menit), 'P15 baris process time ganda: nilai PERTAMA (sama dgn layar)')

  // Sheet 2: SEMUA baris seperti layar, tanpa hapus duplikat
  const headerDT = ['Jenis Panel', 'Proses', 'Kode', 'Nama Komponen', 'WP', 'Menit/Pcs']
  cek(headerDT.every((h, j) => nilaiSel(sheets, 'Data', `${huruf(j + 1)}1`) === h), 'D1 header Data')
  const nData = H.isi.length
  cek(DT.af === `A1:F${nData + 1}`, `D2 AutoFilter seluruh tabel ${DT.af}`)
  cek(DT.pane && DT.pane.y === 1 && DT.pane.x === 0 && DT.pane.state === 'frozen', 'D3 header Data dibekukan')
  const urutLayar = harapProses.flatMap(p => H.isi.filter(k => k.proses === p))
  let salahD = 0
  urutLayar.forEach((h, i) => {
    const r = i + 2, c = DT.sel.get(`F${r}`), harap = H.tampil(h.menit)
    if (nilaiSel(sheets, 'Data', `A${r}`) !== 'FS' || nilaiSel(sheets, 'Data', `B${r}`) !== h.proses || nilaiSel(sheets, 'Data', `C${r}`) !== h.kode || nilaiSel(sheets, 'Data', `E${r}`) !== h.wp || (harap === undefined ? c?.adaNilai : c?.v !== harap) || c?.gaya?.fmt !== '0.0#') salahD++
  })
  cek(salahD === 0 && nilaiSel(sheets, 'Data', `A${nData + 2}`) === undefined, `D4 Data = semua baris layar berurutan (per proses), menit kosong bila tanpa data salah ${salahD}`)
  const fs5Data = urutLayar.filter(h => h.kode === 'FS.5').length
  let fs5Di = 0; for (let r = 2; r <= nData + 1; r++) if (nilaiSel(sheets, 'Data', `C${r}`) === 'FS.5') fs5Di++
  cek(fs5Di === fs5Data && fs5Data > 11, `D5 duplikat kode TIDAK dihapus di Data (${fs5Di}/${fs5Data})`)
  cek(/_xlnm\._FilterDatabase" localSheetId="1"/.test(wbXml), 'D6 _FilterDatabase utk AutoFilter')

  // Sheet 3
  cek(['Proses', 'Jumlah Komponen', 'Total Menit/Pcs', 'Rata-rata Menit/Pcs'].every((h, j) => nilaiSel(sheets, 'Ringkasan per Proses', `${huruf(j + 1)}1`) === h), 'R1 header Ringkasan')
  let salahR = 0, salahRumusR = 0
  harapProses.forEach((p, i) => {
    const r = i + 2
    if (nilaiSel(sheets, 'Ringkasan per Proses', `A${r}`) !== p) salahR++
    const isi = H.isi.filter(k => k.proses === p).map(k => H.tampil(k.menit)).filter(x => x !== undefined)
    const tot = isi.reduce((a, x) => a + x, 0)
    for (const [k, harap] of [['B', isi.length], ['C', tot], ['D', isi.length ? tot / isi.length : undefined]]) {
      const c = RK.sel.get(`${k}${r}`)
      if (!c?.f) { salahRumusR++; continue }
      if (!dekat(evalRumus(sheets, 'Ringkasan per Proses', c.f), harap) || !dekat(c.v, harap)) salahR++
    }
  })
  cek(salahRumusR === 0, `R2 Jumlah/Total/Rata-rata berupa rumus Excel salah ${salahRumusR}`)
  cek(salahR === 0, `R3 hasil rumus = hitung ulang dari Data & nilai tersimpan salah ${salahR}`)
  cek(RK.sel.get('B2').gaya.fmt === '0' && RK.sel.get('C2').gaya.fmt === '0.0#' && RK.sel.get('D2').gaya.fmt === '0.0#', 'R4 format jumlah 0, total & rata-rata 0.0#')

  // ── jenis KOSONG ──
  const wbK = M.susunWorkbookProcessTime({ jenis: 'WM_MS', combos: semua, prosesUrut: PROSES, waktuMs: WAKTU })
  cek(wbK.jumlahKomponen === 0 && wbK.proses.length === 0 && wbK.jumlahBarisProses === 0, 'K1 jenis tanpa kombinasi: 0 komponen, 0 baris, 0 proses')
  const bk = await bacaBerkas(await M.buatBerkasProcessTime(wbK, 'uint8array'), cek)
  cek(nilaiSel(bk.sheets, 'Process Time', 'A2') === 'Diekspor: 31/12/2026 00:05 WIB | 0 komponen | 0 baris proses' && nilaiSel(bk.sheets, 'Data', 'A1') === 'Jenis Panel', 'K2 berkas jenis kosong tetap sah (header saja)')

  // ── komponen dgn sebagian proses saja ──
  const wbS = M.susunWorkbookProcessTime({ jenis: 'Q', combos: [
    { bom_id: 1, kode_komponen: 'Q.1', nama_komponen: 'A', tipe_panel: 'Q', wp: 'WP1', jenis_pekerjaan: 'STEL', menit_per_pcs: 3 },
    { bom_id: 1, kode_komponen: 'Q.1', nama_komponen: 'A', tipe_panel: 'Q', wp: 'WP1', jenis_pekerjaan: 'POTONG', menit_per_pcs: 0 },
    { bom_id: 2, kode_komponen: 'Q.2', nama_komponen: 'B', tipe_panel: 'Q', wp: 'WP1', jenis_pekerjaan: 'POTONG', menit_per_pcs: 1.25 },
    { bom_id: 3, kode_komponen: 'Q.3', nama_komponen: 'C', tipe_panel: 'Q', wp: 'WP1', jenis_pekerjaan: 'POTONG', menit_per_pcs: 0 },
  ], prosesUrut: PROSES, waktuMs: WAKTU })
  const bs = await bacaBerkas(await M.buatBerkasProcessTime(wbS, 'uint8array'), cek)
  const ps = bs.sheets['Process Time']
  cek(JSON.stringify(wbS.proses) === '["POTONG","STEL"]', 'Q1 urutan POTONG sebelum STEL walau data STEL lebih dulu')
  cek(!ps.sel.get('D5')?.adaNilai && ps.sel.get('E5').v === 3 && !ps.sel.get('E6')?.adaNilai && ps.sel.get('F5').v === 3 && ps.sel.get('F6').v === 1.25, 'Q2 sel kosong & total per baris (1.25 utuh)')
  cek(!ps.sel.get('F7')?.adaNilai && ps.sel.get('F7')?.f, 'Q3 komponen tanpa menit: Total kosong tapi tetap rumus')
  cek(nilaiSel(bs.sheets, 'Data', 'C5') === 'Q.1' && nilaiSel(bs.sheets, 'Data', 'B5') === 'STEL' && nilaiSel(bs.sheets, 'Data', 'A6') === undefined, 'Q4 Data hanya kombinasi relevan (Q.2 STEL tidak ada)')
  const rkS = bs.sheets['Ringkasan per Proses']
  cek(rkS.sel.get('B2').v === 1 && rkS.sel.get('C2').v === 1.25 && rkS.sel.get('D2').v === 1.25, 'Q5 ringkasan POTONG: 1 komponen ber-menit (yang 0 tidak dihitung)')

  // ── layar (pemeriksaan sumber KapasitasPekerjaanTab): tunggu simpanan, muat ulang, gagal = tanpa berkas ──
  const v = view
  cek(v.includes('const combosList=useMemo(()=>susunKomboProcessTime(bomList,processList,ALL_PROSES,isKomponenRelevant)'), 'V1 layar memakai helper kombinasi yang sama')
  cek((v.match(/lacakSimpanPT\(supabase\.from\("fcs_process_time"\)/g) || []).length === 4, 'V2 keempat jalur simpan menit/pcs dilacak')
  cek(v.includes('while(simpanPTRef.current.size)await Promise.all([...simpanPTRef.current]);'), 'V3 ekspor menunggu simpanan yang berjalan')
  const iTunggu = v.indexOf('while(simpanPTRef.current.size)'), iMuat = v.indexOf('await Promise.all([fetchAll({diam:true}),fetchBom({diam:true})])'), iSusun = v.indexOf('susunKomboProcessTime(bomDb,ptDb,ALL_PROSES,isKomponenRelevant)')
  cek(iTunggu > 0 && iMuat > iTunggu && iSusun > iMuat, 'V4 urutan: tunggu simpanan -> muat ulang (loader layar) -> susun dari data segar')
  cek(v.includes('if(!ptDb||!bomDb){setEksporPT({jalan:false,galat:true,jenis,pesan:"Data gagal dimuat, Excel tidak dibuat."});return;}'), 'V5 gagal muat -> tanpa berkas + pesan jelas')
  cek(/const fetchAll=async\(opsi:\{diam\?:boolean\}=\{\}\)[\s\S]{0,200}if\(!opsi\.diam\)setLoading\(true\);[\s\S]{0,600}fetchAllPaged[\s\S]{0,600}catch\(err:any\)\{console\.error/.test(v) && /const fetchBom=async\(opsi:\{diam\?:boolean\}=\{\}\)[\s\S]{0,300}fetchAllPaged[\s\S]{0,600}return null;\}/.test(v), 'V6 loader layar dipaginasi, cek error, mode diam tanpa layar "Memuat data..."')
  cek(v.includes('disabled={eksporPT.jalan}') && v.includes('background:eksporPT.jalan?"#64748b":"#15803d"') && v.includes('style={{height:30,'), 'V7 tombol nonaktif selama proses, #15803d, tinggi 30')
  cek(v.includes('flexBasis:"100%"') && v.includes('overflowWrap:"anywhere"'), 'V8 pesan di baris sendiri & melipat')
  cek(v.includes('<input type="number" key={`${p.id??"baru"}_${p.menit_per_pcs}`} defaultValue={p.menit_per_pcs}'), 'V9 input menit terpasang ulang setelah muat ulang (key id+nilai) - nilai basi tidak menimpa editan user lain')
  return { lulus, gagal }
}

const asli = fs.readFileSync(SUMBER, 'utf8').replace(/\r\n/g, '\n')
const VIEW = path.join(AKAR, 'src/components/KapasitasPekerjaanTab.tsx')
const viewAsli = fs.readFileSync(VIEW, 'utf8').replace(/\r\n/g, '\n')
const M0 = await muatModul(asli, 'asli')
const dasar = await jalankanUji(M0, viewAsli, true)
console.log(`\nuji-excel-process-time: ${dasar.lulus} lulus, ${dasar.gagal} gagal`)
if (dasar.gagal) process.exitCode = 1

if (process.argv.includes('--mutasi')) {
  const MUTASI = [
    ['lib', 'total jadi angka mati', "proses.length ? { f: `IF(COUNT(${rentang})=0,\"\",SUM(${rentang}))`, v:", "proses.length ? { v:"],
    ['lib', 'total tanpa IF (komponen kosong jadi 0)', "f: `IF(COUNT(${rentang})=0,\"\",SUM(${rentang}))`, v: terisi.length ? Math.round(jumlah * 1e9) / 1e9 : null", "f: `SUM(${rentang})`, v: Math.round(jumlah * 1e9) / 1e9"],
    ['lib', 'total rentang salah (tanpa kolom terakhir)', 'const rentang = `${hurufAwal}${r}:${hurufAkhir}${r}`', 'const rentang = `${hurufAwal}${r}:${kolomHuruf(2 + proses.length)}${r}`'],
    ['lib', 'sel kosong ditulis 0', "return Number.isFinite(n) && n > 0 ? n : null", "return Number.isFinite(n) && n > 0 ? n : 0"],
    ['lib', 'menit 0 ditulis 0', "Number.isFinite(n) && n > 0 ? n : null", "Number.isFinite(n) && n >= 0 ? n : null"],
    ['lib', 'sel kosong tanpa gaya jadi 0', "if (c.v == null || c.v === '') return s ? `<c r=\"${ref}\"${s}/>` : ''", "if (c.v == null || c.v === '') return `<c r=\"${ref}\"${s}><v>0</v></c>`"],
    ['lib', 'format 0.0 (bukan 0.0#)', 'formatCode="0.0#"', 'formatCode="0.0"'],
    ['lib', 'baris diekspor tanpa M baris proses', ' komponen | ${combos.length} baris proses`', ' komponen`'],
    ['lib', 'N dihitung per baris BOM (bukan kode unik)', 'const jumlahKomponen = new Set(combos.map(k => k.kode_komponen)).size', 'const jumlahKomponen = new Set(combos.map(k => String(k.bom_id))).size'],
    ['lib', 'kode ganda digabung diam-diam', "const kunciBaris = k.bom_id != null ? `b${k.bom_id}` :", "const kunciBaris = k.bom_id != null ? `k${k.kode_komponen}` :"],
    ['lib', 'Data menghapus duplikat kode', "    if (k.jenis_pekerjaan !== p) continue\n", "    if (k.jenis_pekerjaan !== p || data.some(b => b[1].v === p && b[2].v === k.kode_komponen)) continue\n"],
    ['lib', 'helper layar: baris process time TERAKHIR', "const existing = (processList || []).find((p) =>", "const existing = (processList || []).findLast((p) =>"],
    ['lib', 'helper layar: relevansi diabaikan', "if (!relevan(b.kode_komponen, b.tipe_panel, proses)) return", "if (false) return"],
    ['lib', 'urutan proses mengikuti data', "const proses = [...(o.prosesUrut || []).filter(p => ada.has(p)), ...[...ada].filter(p => !(o.prosesUrut || []).includes(p))]", "const proses = [...ada]"],
    ['lib', 'jenis lain ikut', "filter(k => k && k.tipe_panel === o.jenis)", "filter(k => !!k)"],
    ['lib', 'COUNTIFS tanpa syarat > 0', ',${rM},">0")', ')'],
    ['lib', 'rata-rata tanpa pembagi', '`IF(B${r}=0,"",C${r}/B${r})`', '`C${r}`'],
    ['lib', 'freeze kolom hilang', "bekuBaris: BARIS_HEADER_PT, bekuKolom: 2", "bekuBaris: BARIS_HEADER_PT, bekuKolom: 0"],
    ['lib', 'AutoFilter hilang', "filter: `A1:F${Math.max(1, data.length)}`", "filter: undefined"],
    ['lib', 'angka tidak rata kanan', "g.rata === 'kanan' ? '<alignment horizontal=\"right\" vertical=\"center\"/>'", "g.rata === 'kanan' ? '<alignment vertical=\"center\"/>'"],
    ['lib', 'belang hilang', "const belang = i > sh.tabelDari && (i - sh.tabelDari) % 2 === 0", "const belang = false"],
    ['lib', 'tanggal UTC bukan WIB', "const d = new Date(ms + WIB_MS)", "const d = new Date(ms)"],
    ['lib', 'nama berkas tanpa pembersih', ".replace(/[\\\\/:*?\"<>|\\s]+/g, '_').replace(/^_+|_+$/g, '')", ""],
    ['view', 'layar tidak memakai helper bersama', "const combosList=useMemo(()=>susunKomboProcessTime(bomList,processList,ALL_PROSES,isKomponenRelevant)", "const combosList=useMemo(()=>susunKomboProcessTime(bomList,processList,[],isKomponenRelevant)"],
    ['view', 'tanpa menunggu simpanan', "while(simpanPTRef.current.size)await Promise.all([...simpanPTRef.current]);", ""],
    ['view', 'satu jalur simpan tidak dilacak', "lacakSimpanPT(supabase.from(\"fcs_process_time\").update({menit_per_pcs:val}).eq(\"id\",p.id)", "(supabase.from(\"fcs_process_time\").update({menit_per_pcs:val}).eq(\"id\",p.id)"],
    ['view', 'tanpa muat ulang (data layar lama)', "const[ptDb,bomDb]=await Promise.all([fetchAll({diam:true}),fetchBom({diam:true})]);", "const[ptDb,bomDb]=[processList,bomList];"],
    ['view', 'gagal muat tetap membuat berkas', "if(!ptDb||!bomDb){setEksporPT({jalan:false,galat:true,jenis,pesan:\"Data gagal dimuat, Excel tidak dibuat.\"});return;}", ""],
    ['view', 'muat diam memunculkan layar Memuat data', "if(!opsi.diam)setLoading(true);", "setLoading(true);"],
    ['view', 'input menit tanpa key (nilai basi setelah muat ulang)', '<input type="number" key={`${p.id??"baru"}_${p.menit_per_pcs}`} defaultValue={p.menit_per_pcs}', '<input type="number" defaultValue={p.menit_per_pcs}'],
    ['view', 'warna tombol lama', 'background:eksporPT.jalan?"#64748b":"#15803d"', 'background:eksporPT.jalan?"#64748b":"#16a34a"'],
  ]
  let tertangkap = 0
  for (const [target, nama, dari, ke] of MUTASI) {
    const sumber = target === 'lib' ? asli : viewAsli
    if (sumber.split(dari).length !== 2) { console.log(`MUTASI TIDAK TERPASANG (teks tidak ditemukan tepat 1x): ${nama}`); continue }
    let hasil
    try {
      hasil = target === 'lib'
        ? await jalankanUji(await muatModul(asli.replace(dari, () => ke), 'mutasi'), viewAsli, false)
        : await jalankanUji(M0, viewAsli.replace(dari, () => ke), false)
    } catch (e) { hasil = { gagal: 1, galat: e.message } }
    if (hasil.gagal > 0) { tertangkap++; console.log(`TERTANGKAP ${nama} (${hasil.gagal} gagal${hasil.galat ? ', galat' : ''})`) } else console.log(`LOLOS (uji kurang) ${nama}`)
  }
  console.log(`\nmutasi: ${tertangkap}/${MUTASI.length} tertangkap`)
  if (tertangkap !== MUTASI.length) process.exitCode = 1
}
