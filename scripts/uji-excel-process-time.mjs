// UJI EXPORT EXCEL PROCESS TIME (dev-only, tidak masuk bundel aplikasi). 30 Des 2026.
// Pakai: node scripts/uji-excel-process-time.mjs [--mutasi]
//   - membundel src/lib/processTimeExcel.ts dgn esbuild (tanpa jaringan, tanpa kunci; JSZip asli dari node_modules)
//   - data TIRUAN: jenis dgn komponen banyak (300 x 12 proses), komponen tanpa menit di sebagian proses (tanpa baris / 0 / null / teks),
//     jenis kosong, nama dgn karakter khusus (& < > " ' emoji, =rumus, baris baru), kode ganda, proses di luar daftar urutan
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

// ── data tiruan (deterministik) ──
const PROSES = ['POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT', 'PASANG KOMPONEN', 'BUSBAR', 'WIRING CONTROL', 'WIRING POWER', 'QC TEST', 'PACKING']
const WAKTU = Date.UTC(2026, 11, 30, 17, 5) // 31/12/2026 00:05 WIB (lewat tengah malam WIB, masih 30 Des UTC)
function tiruanBanyak() {
  let b = 11
  const acak = () => (b = (b * 1103515245 + 12345) % 2147483648) / 2147483648
  const combos = []
  for (let i = 1; i <= 300; i++) {
    const kode = `FS.${i}`, nama = i === 7 ? 'Pintu & "Rangka" <utama> \'kiri\' 🚪' : i === 8 ? '=SUM(A1:A9)' : i === 9 ? 'Dua\nbaris' : `Komponen ${i}`
    for (const p of PROSES) {
      if (p === 'BUSBAR' && i % 3) continue // tidak relevan
      if (p === 'QC TEST' || p === 'PACKING') continue // tidak ada kombinasi sama sekali -> kolom tidak muncul
      const r = acak()
      const menit = r < 0.15 ? 0 : r < 0.25 ? null : r < 0.3 ? 'x' : r < 0.35 ? '2.5' : Math.round(acak() * 1000) / 10
      combos.push({ kode_komponen: kode, nama_komponen: nama, tipe_panel: 'FS', wp: `WP${1 + (i % 4)}`, jenis_pekerjaan: p, menit_per_pcs: menit, id: r < 0.25 && menit === 0 ? null : i })
    }
  }
  // jenis lain (harus diabaikan), kode ganda (nilai pertama dipakai), proses di luar urutan (ditaruh di akhir)
  combos.push({ kode_komponen: 'FS.1', nama_komponen: 'Komponen 1', tipe_panel: 'FS', wp: 'WP2', jenis_pekerjaan: 'POTONG', menit_per_pcs: 999 })
  combos.push({ kode_komponen: 'X.1', nama_komponen: 'Lain', tipe_panel: 'F3B', wp: 'WP1', jenis_pekerjaan: 'POTONG', menit_per_pcs: 5 })
  combos.push({ kode_komponen: 'FS.2', nama_komponen: 'Komponen 2', tipe_panel: 'FS', wp: 'WP3', jenis_pekerjaan: 'PROSES BARU', menit_per_pcs: 1.25 })
  return combos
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

async function jalankanUji(M, cetak) {
  let lulus = 0, gagal = 0
  const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; if (cetak) console.log('  GAGAL:', pesan) } }

  // ── nama berkas ──
  cek(M.namaBerkasProcessTime('FS', WAKTU) === 'ProcessTime_FS_2026-12-31.xlsx', 'N1 nama berkas + tanggal WIB (00.05 WIB = 31 Des)')
  cek(M.namaBerkasProcessTime('WM/MS: "A"', WAKTU) === 'ProcessTime_WM_MS_A_2026-12-31.xlsx', 'N2 karakter terlarang nama berkas diganti _')
  cek(M.namaBerkasProcessTime('', WAKTU) === 'ProcessTime_TANPA_JENIS_2026-12-31.xlsx', 'N3 jenis kosong')

  // ── nilai menit ──
  cek(M.nilaiMenit({ menit_per_pcs: 0 }) === null && M.nilaiMenit({ menit_per_pcs: null }) === null && M.nilaiMenit({ menit_per_pcs: 'x' }) === null && M.nilaiMenit({ menit_per_pcs: -1 }) === null, 'M1 0/null/teks/negatif -> kosong')
  cek(M.nilaiMenit({ menit_per_pcs: '2.5' }) === 2.5 && M.nilaiMenit({ menit_per_pcs: 0.05 }) === 0.05, 'M2 angka > 0 (juga teks angka) dipakai')

  // ── jenis BANYAK ──
  const combos = tiruanBanyak()
  const wb = M.susunWorkbookProcessTime({ jenis: 'FS', combos, prosesUrut: PROSES, waktuMs: WAKTU })
  const harapProses = ['POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT', 'PASANG KOMPONEN', 'BUSBAR', 'WIRING CONTROL', 'WIRING POWER', 'PROSES BARU']
  cek(JSON.stringify(wb.proses) === JSON.stringify(harapProses), `U1 urutan proses = urutan layar (tanpa proses kosong; di luar daftar di akhir) ${wb.proses}`)
  cek(wb.jumlahKomponen === 300, 'U2 300 komponen unik (jenis lain diabaikan, kode ganda sekali)')
  const u8 = await M.buatBerkasProcessTime(wb, 'uint8array')
  const { namaSheet, sheets, wbXml } = await bacaBerkas(u8, cek)
  cek(JSON.stringify(namaSheet) === JSON.stringify(['Process Time', 'Data', 'Ringkasan per Proses']), 'S0 tiga sheet berurutan')
  const PT = sheets['Process Time'], DT = sheets['Data'], RK = sheets['Ringkasan per Proses']
  cek(PT.sel.size > 300 && DT.sel.size > 300 && RK.sel.size > 10, 'S1 sheet tidak kosong')
  cek(/fullCalcOnLoad="1"/.test(wbXml), 'S2 Excel menghitung ulang saat dibuka')

  // Sheet 1
  cek(nilaiSel(sheets, 'Process Time', 'A1') === 'PROCESS TIME - FS', 'P1 judul')
  cek(nilaiSel(sheets, 'Process Time', 'A2') === 'Diekspor: 31/12/2026 00:05 WIB | 300 komponen', `P2 baris diekspor ${nilaiSel(sheets, 'Process Time', 'A2')}`)
  const headerPT = ['Kode', 'Nama Komponen', 'WP', ...harapProses, 'Total mnt/pcs']
  cek(headerPT.every((h, j) => nilaiSel(sheets, 'Process Time', `${huruf(j + 1)}4`) === h), 'P3 header Kode/Nama/WP/proses.../Total')
  const hdr = PT.sel.get('D4').gaya
  cek(hdr && hdr.isi === 'FF1E3A5F' && hdr.tebal, 'P4 header berwarna & tebal')
  cek(PT.pane && PT.pane.x === 2 && PT.pane.y === 4 && PT.pane.state === 'frozen' && PT.pane.tl === 'C5', 'P5 freeze header + kolom Kode/Nama')
  // isi & sel kosong
  const kTotal = huruf(headerPT.length)
  let salahIsi = 0, salahKosong = 0, adaKosong = 0, salahTotal = 0, salahGaya = 0, salahBelang = 0
  const pertama = new Map()
  for (const c of combos) if (c.tipe_panel === 'FS') { const k = `${c.kode_komponen}|${c.jenis_pekerjaan}`; if (!pertama.has(k)) pertama.set(k, c) }
  for (let i = 1; i <= 300; i++) {
    const r = 4 + i
    if (nilaiSel(sheets, 'Process Time', `A${r}`) !== `FS.${i}`) salahIsi++
    harapProses.forEach((p, j) => {
      const ref = `${huruf(4 + j)}${r}`, c = PT.sel.get(ref), sumber = pertama.get(`FS.${i}|${p}`)
      const n = sumber ? Number(sumber.menit_per_pcs) : NaN, harap = Number.isFinite(n) && n > 0 ? n : undefined
      if (harap === undefined) { adaKosong++; if (c?.adaNilai) salahKosong++ } else if (c?.v !== harap) salahIsi++
      const g = c?.gaya
      if (!g || g.rata !== 'right' || g.fmt !== '0.0' || !g.garis) salahGaya++
      if ((i % 2 === 0) !== (g?.isi === 'FFF4F7FB')) salahBelang++
    })
    const t = PT.sel.get(`${kTotal}${r}`)
    if (t?.f !== `SUM(D${r}:${huruf(3 + harapProses.length)}${r})` || !dekat(t.v, evalRumus(sheets, 'Process Time', t.f))) salahTotal++
  }
  cek(salahIsi === 0, `P6 isi menit = sumber (nilai pertama bila kode ganda) salah ${salahIsi}`)
  cek(salahKosong === 0 && adaKosong > 300, `P7 tanpa data / 0 / tidak relevan = sel KOSONG (bukan 0) salah ${salahKosong} dari ${adaKosong}`)
  cek(salahTotal === 0, `P8 Total = rumus SUM baris & nilai tersimpan benar salah ${salahTotal}`)
  cek(salahGaya === 0, `P9 angka rata kanan, format 0.0, bergaris salah ${salahGaya}`)
  cek(salahBelang === 0, `P10 baris selang-seling lembut salah ${salahBelang}`)
  cek(nilaiSel(sheets, 'Process Time', 'B11') === 'Pintu & "Rangka" <utama> \'kiri\' 🚪' && nilaiSel(sheets, 'Process Time', 'B12') === '=SUM(A1:A9)' && !PT.sel.get('B12').f && nilaiSel(sheets, 'Process Time', 'B13') === 'Dua\nbaris', 'P11 karakter khusus utuh, "=..." tetap teks')
  cek(PT.lebar.length === headerPT.length && PT.lebar[1] >= 20 && PT.lebar.every(w => w >= 8 && w <= 60), `P12 lebar kolom sesuai isi ${PT.lebar.slice(0, 4)}`)
  cek(PT.sel.get('A5').gaya.rata === 'left' && PT.sel.get('A5').gaya.tebal, 'P13 Kode rata kiri tebal')

  // Sheet 2
  const headerDT = ['Jenis Panel', 'Proses', 'Kode', 'Nama Komponen', 'WP', 'Menit/Pcs']
  cek(headerDT.every((h, j) => nilaiSel(sheets, 'Data', `${huruf(j + 1)}1`) === h), 'D1 header Data')
  const nData = [...pertama.keys()].length
  cek(DT.af === `A1:F${nData + 1}`, `D2 AutoFilter seluruh tabel ${DT.af}`)
  cek(DT.pane && DT.pane.y === 1 && DT.pane.x === 0 && DT.pane.state === 'frozen', 'D3 header Data dibekukan')
  let salahD = 0, urutD = true, prevP = -1
  for (let r = 2; r <= nData + 1; r++) {
    const p = nilaiSel(sheets, 'Data', `B${r}`), kode = nilaiSel(sheets, 'Data', `C${r}`), src = pertama.get(`${kode}|${p}`)
    const n = src ? Number(src.menit_per_pcs) : NaN, harap = Number.isFinite(n) && n > 0 ? n : undefined
    const c = DT.sel.get(`F${r}`)
    if (!src || nilaiSel(sheets, 'Data', `A${r}`) !== 'FS' || (harap === undefined ? c?.adaNilai : c?.v !== harap)) salahD++
    const ip = harapProses.indexOf(p); if (ip < prevP) urutD = false; prevP = ip
  }
  cek(salahD === 0 && nilaiSel(sheets, 'Data', `A${nData + 2}`) === undefined, `D4 satu baris per komponen x proses relevan, menit kosong bila tanpa data salah ${salahD}`)
  cek(urutD, 'D5 Data berurutan per proses (urutan layar)')
  cek(/_xlnm\._FilterDatabase" localSheetId="1"/.test(wbXml), 'D6 _FilterDatabase utk AutoFilter')

  // Sheet 3
  cek(['Proses', 'Jumlah Komponen', 'Total Menit/Pcs', 'Rata-rata Menit/Pcs'].every((h, j) => nilaiSel(sheets, 'Ringkasan per Proses', `${huruf(j + 1)}1`) === h), 'R1 header Ringkasan')
  let salahR = 0, salahRumusR = 0
  harapProses.forEach((p, i) => {
    const r = i + 2
    if (nilaiSel(sheets, 'Ringkasan per Proses', `A${r}`) !== p) salahR++
    const isi = [...pertama.values()].filter(c => c.jenis_pekerjaan === p).map(c => Number(c.menit_per_pcs)).filter(n => Number.isFinite(n) && n > 0)
    const tot = isi.reduce((a, x) => a + x, 0)
    for (const [k, harap] of [['B', isi.length], ['C', tot], ['D', isi.length ? tot / isi.length : undefined]]) {
      const c = RK.sel.get(`${k}${r}`)
      if (!c?.f) { salahRumusR++; continue }
      if (!dekat(evalRumus(sheets, 'Ringkasan per Proses', c.f), harap) || !dekat(c.v, harap)) salahR++
    }
  })
  cek(salahRumusR === 0, `R2 Jumlah/Total/Rata-rata berupa rumus Excel salah ${salahRumusR}`)
  cek(salahR === 0, `R3 hasil rumus = hitung ulang dari Data & nilai tersimpan salah ${salahR}`)
  cek(RK.sel.get('B2').gaya.fmt === '0' && RK.sel.get('C2').gaya.fmt === '0.0', 'R4 format jumlah 0, total 0.0')

  // ── jenis KOSONG ──
  const wbK = M.susunWorkbookProcessTime({ jenis: 'WM_MS', combos, prosesUrut: PROSES, waktuMs: WAKTU })
  cek(wbK.jumlahKomponen === 0 && wbK.proses.length === 0, 'K1 jenis tanpa kombinasi: 0 komponen, 0 proses')
  const bk = await bacaBerkas(await M.buatBerkasProcessTime(wbK, 'uint8array'), cek)
  cek(nilaiSel(bk.sheets, 'Process Time', 'A2') === 'Diekspor: 31/12/2026 00:05 WIB | 0 komponen' && nilaiSel(bk.sheets, 'Data', 'A1') === 'Jenis Panel', 'K2 berkas jenis kosong tetap sah (header saja)')

  // ── komponen dgn sebagian proses saja ──
  const wbS = M.susunWorkbookProcessTime({ jenis: 'Q', combos: [
    { kode_komponen: 'Q.1', nama_komponen: 'A', tipe_panel: 'Q', wp: 'WP1', jenis_pekerjaan: 'STEL', menit_per_pcs: 3 },
    { kode_komponen: 'Q.1', nama_komponen: 'A', tipe_panel: 'Q', wp: 'WP1', jenis_pekerjaan: 'POTONG', menit_per_pcs: 0 },
    { kode_komponen: 'Q.2', nama_komponen: 'B', tipe_panel: 'Q', wp: 'WP1', jenis_pekerjaan: 'POTONG', menit_per_pcs: 1.5 },
  ], prosesUrut: PROSES, waktuMs: WAKTU })
  const bs = await bacaBerkas(await M.buatBerkasProcessTime(wbS, 'uint8array'), cek)
  cek(JSON.stringify(wbS.proses) === '["POTONG","STEL"]', 'Q1 urutan POTONG sebelum STEL walau data STEL lebih dulu')
  cek(!bs.sheets['Process Time'].sel.get('D5')?.adaNilai && bs.sheets['Process Time'].sel.get('E5').v === 3 && !bs.sheets['Process Time'].sel.get('E6')?.adaNilai && bs.sheets['Process Time'].sel.get('F5').v === 3 && bs.sheets['Process Time'].sel.get('F6').v === 1.5, 'Q2 sel kosong & total per baris')
  cek(nilaiSel(bs.sheets, 'Data', 'C4') === 'Q.1' && nilaiSel(bs.sheets, 'Data', 'B4') === 'STEL' && nilaiSel(bs.sheets, 'Data', 'A5') === undefined, 'Q3 Data hanya kombinasi relevan (Q.2 STEL tidak ada)')
  const rkS = bs.sheets['Ringkasan per Proses']
  cek(rkS.sel.get('B2').v === 1 && rkS.sel.get('C2').v === 1.5 && rkS.sel.get('D2').v === 1.5, 'Q4 ringkasan POTONG: 1 komponen ber-menit (yang 0 tidak dihitung)')
  return { lulus, gagal }
}

const asli = fs.readFileSync(SUMBER, 'utf8')
const M0 = await muatModul(asli, 'asli')
const dasar = await jalankanUji(M0, true)
console.log(`\nuji-excel-process-time: ${dasar.lulus} lulus, ${dasar.gagal} gagal`)
if (dasar.gagal) process.exitCode = 1

if (process.argv.includes('--mutasi')) {
  const MUTASI = [
    ['total jadi angka mati', "proses.length ? { f: `SUM(${hurufAwal}${r}:${hurufAkhir}${r})`, v:", "proses.length ? { v:"],
    ['total rentang salah (tanpa kolom terakhir)', 'SUM(${hurufAwal}${r}:${hurufAkhir}${r})', 'SUM(${hurufAwal}${r}:${kolomHuruf(2 + proses.length)}${r})'],
    ['sel kosong ditulis 0', "return Number.isFinite(n) && n > 0 ? n : null", "return Number.isFinite(n) && n > 0 ? n : 0"],
    ['menit 0 ditulis 0', "Number.isFinite(n) && n > 0 ? n : null", "Number.isFinite(n) && n >= 0 ? n : null"],
    ['sel kosong tanpa gaya jadi 0', "if (c.v == null || c.v === '') return s ? `<c r=\"${ref}\"${s}/>` : ''", "if (c.v == null || c.v === '') return `<c r=\"${ref}\"${s}><v>0</v></c>`"],
    ['urutan proses mengikuti data', "const proses = [...(o.prosesUrut || []).filter(p => ada.has(p)), ...[...ada].filter(p => !(o.prosesUrut || []).includes(p))]", "const proses = [...ada]"],
    ['jenis lain ikut', "filter(k => k && k.tipe_panel === o.jenis)", "filter(k => !!k)"],
    ['kode ganda menimpa', "if (!nilai.has(kunci)) nilai.set(kunci, nilaiMenit(k))", "nilai.set(kunci, nilaiMenit(k))"],
    ['COUNTIFS tanpa syarat > 0', ',${rM},">0")', ')'],
    ['rata-rata tanpa pembagi', '`IF(B${r}=0,"",C${r}/B${r})`', '`C${r}`'],
    ['freeze kolom hilang', "bekuBaris: BARIS_HEADER_PT, bekuKolom: 2", "bekuBaris: BARIS_HEADER_PT, bekuKolom: 0"],
    ['AutoFilter hilang', "filter: `A1:F${Math.max(1, data.length)}`", "filter: undefined"],
    ['angka tidak rata kanan', "g.rata === 'kanan' ? '<alignment horizontal=\"right\" vertical=\"center\"/>'", "g.rata === 'kanan' ? '<alignment vertical=\"center\"/>'"],
    ['format bukan 0.0', 'formatCode="0.0"', 'formatCode="0.00"'],
    ['belang hilang', "const belang = i > sh.tabelDari && (i - sh.tabelDari) % 2 === 0", "const belang = false"],
    ['tanggal UTC bukan WIB', "const d = new Date(ms + WIB_MS)", "const d = new Date(ms)"],
    ['nama berkas tanpa pembersih', ".replace(/[\\\\/:*?\"<>|\\s]+/g, '_').replace(/^_+|_+$/g, '')", ""],
  ]
  let tertangkap = 0
  for (const [nama, dari, ke] of MUTASI) {
    if (asli.split(dari).length !== 2) { console.log(`MUTASI TIDAK TERPASANG (teks tidak ditemukan tepat 1x): ${nama}`); continue }
    let hasil
    try { hasil = await jalankanUji(await muatModul(asli.replace(dari, () => ke), 'mutasi'), false) } catch (e) { hasil = { gagal: 1, galat: e.message } }
    if (hasil.gagal > 0) { tertangkap++; console.log(`TERTANGKAP ${nama} (${hasil.gagal} gagal${hasil.galat ? ', galat' : ''})`) } else console.log(`LOLOS (uji kurang) ${nama}`)
  }
  console.log(`\nmutasi: ${tertangkap}/${MUTASI.length} tertangkap`)
  if (tertangkap !== MUTASI.length) process.exitCode = 1
}
