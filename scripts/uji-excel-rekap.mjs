// UJI BERKAS EXCEL REKAP TAHUNAN (dev-only, tidak masuk bundel aplikasi). 10 Des 2026.
// Pakai: node scripts/uji-excel-rekap.mjs [contoh.xlsx]
//   - membundel src/lib/rekapTahunanExcel.ts dgn esbuild (supabase/fetchAllPaged diganti stub - tanpa jaringan, tanpa kunci)
//   - menyusun .xlsx dari data TIRUAN 0, 1, 330 baris (kedua dasar tanggal) lalu memeriksa:
//     XML well-formed (@xmldom), urutan elemen worksheet & workbook, count styles = jumlah anak, semua s= < jumlah cellXfs,
//     rels & content types konsisten, tinggi baris = rumus, cache <v> rumus = hitung ulang JS dari isi sheet Daftar Panel,
//     tidak ada angka tetap (333) di sumber; TAHAP 2: AutoFilter, kolom hidden, defined names, cetak, footer, warna tab.
//   - bila contoh.xlsx diberikan: lebar kolom & gaya terpakai dibandingkan dgn contoh.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import JSZip from 'jszip'
import { DOMParser } from '@xmldom/xmldom'

const TAHAP = 2
const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(AKAR, 'node_modules', '.cache', 'uji-excel-rekap')
let gagal = 0, lulus = 0
const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; console.log('  GAGAL:', pesan) } }

// ── 1. Bundel modul (stub utk modul yg menyentuh jaringan) ──
fs.mkdirSync(CACHE, { recursive: true })
const keluar = path.join(CACHE, 'rekapTahunanExcel.mjs')
await build({
  entryPoints: [path.join(AKAR, 'src/lib/rekapTahunanExcel.ts')], bundle: true, format: 'esm', platform: 'node', outfile: keluar, logLevel: 'error',
  external: ['jszip'],
  plugins: [{ name: 'stub', setup(b) {
    b.onResolve({ filter: /^\.\/(supabase|fetchAllPaged)$/ }, a => ({ path: a.path, namespace: 'stub' }))
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const supabase = null; export const fetchAllPaged = async () => []', loader: 'js' }))
  } }],
})
const { buatExcelRekap } = await import(pathToFileURL(keluar).href)

// ── 2. Data tiruan (deterministik) ──
let benih = 7
const acak = () => (benih = (benih * 1103515245 + 12345) % 2147483648) / 2147483648
const pilih = a => a[Math.floor(acak() * a.length)]
const PROYEK = ['WELTES BRT-MED', 'CIMORY CITEURE', 'AYANA', 'Proyek *bintang? ~ =<>', 'ayana ', 'PT SANGAT PANJANG SEKALI NAMA PROYEKNYA UNTUK UJI LIPAT TEKS', '']
const NAMA = ['PANEL PP.AB.01', 'LP-GDFG', 'CAPACITOR BANK 400 KVAR DENGAN NAMA PANEL YANG SANGAT PANJANG UNTUK MENGUJI LIPAT', 'PLAT BUSBAR 4OO A', 'MDP & SDP "utama"',
  'PANEL DUA BARIS\nBARIS KEDUA\n\nBARIS KEEMPAT', 'SANGAT PANJANG '.repeat(400)] // K4 baris baru, K3 batas 409 pt
const tgl = (b, h) => `2026-${String(b).padStart(2, '0')}-${String(h).padStart(2, '0')}`
// ketKolom = keterangan saringan kolom; keteranganSaringan disusun spt tab: "Bulan: X. " + ketKolom bila Bulan dipilih
const BULAN_UJI = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember']
function tiruan(n, dasar, ketKolom, bulan) {
  benih = 7 + n
  const baris = []
  for (let i = 0; i < n; i++) {
    const status = pilih(['Terpacking', 'Dalam proses', 'Diarsipkan tanpa packing'])
    const tglWo = acak() < 0.05 ? '' : tgl(7 + Math.floor(acak() * 6), 1 + Math.floor(acak() * 28))
    const tglSelesai = status === 'Terpacking' ? tgl(8 + Math.floor(acak() * 5), 1 + Math.floor(acak() * 28)) : ''
    const tglPerkiraan = status === 'Diarsipkan tanpa packing' && acak() < 0.6 ? tgl(9 + Math.floor(acak() * 4), 1 + Math.floor(acak() * 28)) : ''
    const b = {
      id: i + 1, arsip: status !== 'Dalam proses' && acak() < 0.5, noWo: acak() < 0.05 ? '' : String(1 + Math.floor(acak() * 60)).padStart(3, '0'),
      tglWo, tglWoTanda: pilih(['', '', 'tanggal input awal', 'perkiraan']), proyek: pilih(PROYEK), nama: pilih(NAMA), tipe: pilih(['FS', 'WM_MS', 'BUSBAR', '', ' busbar', 'BOX_KOSONG SS']),
      qty: acak() < 0.05 ? null : 1 + Math.floor(acak() * 4), cell: acak() < 0.1 ? null : acak() < 0.1 ? 0 : Math.floor(acak() * 9),
      status, tglSelesai, tglPerkiraan, sumberSelesai: tglSelesai ? 'Pasti' : tglPerkiraan ? 'Perkiraan (QC)' : '',
      durasiHari: tglSelesai ? Math.floor(acak() * 90) : null, penanda: acak() < 0.3 ? ['Tanggal WO = tanggal input awal ke aplikasi', 'cell belum diisi'] : [],
    }
    const perkiraanDipakai = dasar === 'selesai' && !tglSelesai && !!tglPerkiraan
    const tglDasar = dasar === 'wo' ? tglWo : tglSelesai || (perkiraanDipakai ? tglPerkiraan : '')
    baris.push({ ...b, tglDasar: tglDasar || tgl(12, 31), perkiraanDipakai })
  }
  // Terpacking per bulan (tanggal packing 2026) - tiruan sumber tab; ditambah 2 panel "WO 2025 dipacking 2026" yang TIDAK ada di baris
  const tpb = Array.from({ length: 12 }, (_, i) => ({ bulan: i + 1, terpacking: 0, qtyPanel: 0, qtyNonPanel: 0, qty: 0 }))
  for (const b of [...baris, ...(n ? [{ status: 'Terpacking', tglSelesai: '2026-01-05', tipe: 'FS', qty: 2 }, { status: 'Terpacking', tglSelesai: '2026-01-09', tipe: 'busbar ', qty: 3 }] : [])]) {
    if (b.status !== 'Terpacking' || !b.tglSelesai.startsWith('2026')) continue
    const x = tpb[+b.tglSelesai.slice(5, 7) - 1]; x.terpacking++; const q = b.qty ?? 0; if ((b.tipe ?? '').trim().toUpperCase() === 'BUSBAR') x.qtyNonPanel += q; else x.qtyPanel += q; x.qty += q
  }
  const kk = ketKolom ?? (n ? 'Saringan kolom aktif: Status (1 nilai disembunyikan).' : 'Tanpa saringan kolom.')
  return { terpackingBulanan: tpb, baris, semua: [...baris, ...baris.slice(0, 3).map(b => ({ ...b, cell: 0 }))], tahun: 2026, dasar, sertakanPerkiraan: true, keteranganSaringanKolom: kk, keteranganSaringan: (bulan ? `Bulan: ${BULAN_UJI[bulan - 1]}. ` : '') + kk, diunduhPada: '10 Des 2026 09.00 WIB', bulan }
}

// ── 3. Pembantu XML ──
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
function urai(xml, nama) {
  const salah = []
  const dok = new DOMParser({ onError: (lvl, m) => { if (lvl !== 'warning') salah.push(m) } }).parseFromString(xml, 'text/xml')
  cek(salah.length === 0, `${nama} tidak well-formed: ${salah[0]}`)
  return dok
}
const anak = el => Array.from(el.childNodes).filter(x => x.nodeType === 1)
const semuaTag = (dok, tag) => Array.from(dok.getElementsByTagNameNS(NS, tag))
const kolNo = h => [...h].reduce((x, c) => x * 26 + c.charCodeAt(0) - 64, 0)
const URUT_SHEET = ['sheetPr', 'dimension', 'sheetViews', 'sheetFormatPr', 'cols', 'sheetData', 'autoFilter', 'mergeCells', 'pageMargins', 'pageSetup', 'headerFooter', 'drawing']
const URUT_WB = ['fileVersion', 'workbookPr', 'bookViews', 'sheets', 'definedNames', 'calcPr']
const urutBenar = (el, urut) => { const i = anak(el).map(x => urut.indexOf(x.localName)); return i.every(x => x >= 0) && i.every((x, k) => k === 0 || x > i[k - 1]) }
const serial = (y, m, d) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5

/** Baca sheet -> Map ref -> {v, f, s, t} */
function bacaSel(dok) {
  const m = new Map()
  for (const c of semuaTag(dok, 'c')) {
    const f = c.getElementsByTagNameNS(NS, 'f')[0], v = c.getElementsByTagNameNS(NS, 'v')[0], t = c.getElementsByTagNameNS(NS, 't')[0]
    m.set(c.getAttribute('r'), { f: f?.textContent, v: v ? Number(v.textContent) : t ? t.textContent : null, s: Number(c.getAttribute('s') || 0) })
  }
  return m
}

// ── 4. Uji satu berkas ──
async function uji(label, opsi) {
  console.log(`- ${label}`)
  const blob = await buatExcelRekap(opsi)
  const zip = await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()))
  const isi = {}
  for (const [nama, e] of Object.entries(zip.files)) if (!e.dir) isi[nama] = await e.async('string')
  const dok = {}
  for (const [nama, x] of Object.entries(isi)) dok[nama] = urai(x, nama)

  // content types & rels
  const ct = dok['[Content_Types].xml']
  const override = Array.from(ct.getElementsByTagName('Override')).map(o => o.getAttribute('PartName').slice(1))
  for (const p of override) cek(p in isi, `Override ${p} tanpa berkas`)
  for (const p of Object.keys(isi)) if (p !== '[Content_Types].xml' && !p.endsWith('.rels')) cek(override.includes(p), `berkas ${p} tanpa Override`)
  for (const [nama, d] of Object.entries(dok)) {
    if (!nama.endsWith('.rels')) continue
    const dasar = nama === '_rels/.rels' ? '' : nama.replace('_rels/', '').replace(/[^/]+\.rels$/, '')
    for (const r of Array.from(d.getElementsByTagName('Relationship'))) cek(path.posix.normalize(dasar + r.getAttribute('Target')) in isi, `${nama}: target ${r.getAttribute('Target')} tidak ada`)
  }
  const wb = dok['xl/workbook.xml'], wbRels = dok['xl/_rels/workbook.xml.rels']
  const relId = new Map(Array.from(wbRels.getElementsByTagName('Relationship')).map(r => [r.getAttribute('Id'), 'xl/' + r.getAttribute('Target')]))
  const sheets = semuaTag(wb, 'sheet').map(s => ({ nama: s.getAttribute('name'), berkas: relId.get(s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')) }))
  cek(sheets.map(s => s.nama).join('|') === 'Daftar Panel|Ringkasan Bulanan|Ringkasan Terpacking|Per Proyek|Cell 0 perlu dicek', 'nama/urutan sheet berubah')
  // indeks sheet MENURUT NAMA (Ringkasan Terpacking disisipkan di kanan Ringkasan Bulanan, tahap 4c)
  const IX = { daftar: 0, ringkas: 1, tp: 2, proyek: 3, nol: 4 }
  cek(sheets.every(s => s.berkas in isi), 'r:id sheet tidak mengarah ke berkas')
  cek(urutBenar(wb.documentElement, URUT_WB), `urutan elemen workbook: ${anak(wb.documentElement).map(x => x.localName)}`)
  cek(!!semuaTag(wb, 'calcPr')[0], 'calcPr hilang')

  // styles
  const st = dok['xl/styles.xml']
  for (const t of ['numFmts', 'fonts', 'fills', 'borders', 'cellStyleXfs', 'cellXfs', 'cellStyles']) { const el = semuaTag(st, t)[0]; cek(el && Number(el.getAttribute('count')) === anak(el).length, `count ${t} tidak sama dgn jumlah anak`) }
  const jml = t => anak(semuaTag(st, t)[0]).length, nXf = jml('cellXfs')
  for (const xf of anak(semuaTag(st, 'cellXfs')[0])) cek(+xf.getAttribute('fontId') < jml('fonts') && +xf.getAttribute('fillId') < jml('fills') && +xf.getAttribute('borderId') < jml('borders'), 'xf merujuk font/fill/border di luar jangkauan')

  const sel = {}
  for (const [i, s] of sheets.entries()) {
    const d = dok[s.berkas], akar = d.documentElement
    cek(urutBenar(akar, URUT_SHEET), `${s.nama}: urutan elemen ${anak(akar).map(x => x.localName)}`)
    for (const c of semuaTag(d, 'c')) cek(Number(c.getAttribute('s') || 0) < nXf, `${s.nama} ${c.getAttribute('r')}: s=${c.getAttribute('s')} >= ${nXf}`)
    cek(semuaTag(d, 'sheetView')[0]?.getAttribute('showGridLines') === '0', `${s.nama}: gridline tidak disembunyikan`)
    let barisNo = 0
    for (const r of semuaTag(d, 'row')) { const no = +r.getAttribute('r'); cek(no > barisNo, `${s.nama}: nomor baris tidak naik (${no})`); barisNo = no; cek(!r.getAttribute('ht') || r.getAttribute('customHeight') === '1', `${s.nama} r${no}: ht tanpa customHeight`) }
    sel[i] = { m: bacaSel(d), d }
  }

  // tinggi baris data Daftar Panel = min(409, maks(21, baris*15+6)); baris = jumlah per potongan '\n' (min 1) dari ceil(len*0,88/lebar)
  // (K3/K4 11 Des) - dihitung ulang dari isi sheet
  const jmlBaris = (teks, w) => teks.split('\n').reduce((x, p) => x + Math.max(1, Math.ceil([...p].length * 0.88 / w)), 0)
  const d1 = sel[0].d, lebar1 = semuaTag(d1, 'col').map(c => +c.getAttribute('width'))
  const gabung1 = semuaTag(d1, 'mergeCell').map(m => m.getAttribute('ref'))
  if (opsi.baris.length === 0) {
    // K1: pesan "Tidak ada data" digabung A5:P5, tinggi 21
    cek(gabung1.join() === 'A5:P5', `Daftar Panel kosong: mergeCell ${gabung1} != A5:P5`)
    cek(semuaTag(d1, 'row').find(r => r.getAttribute('r') === '5')?.getAttribute('ht') === '21', 'Daftar Panel kosong: tinggi baris pesan bukan 21')
  } else {
    cek(gabung1.length === 0, `Daftar Panel berisi data tidak boleh punya mergeCell (${gabung1})`)
    let maks = 0, adaBaruBaris = false
    for (const r of semuaTag(d1, 'row')) {
      const no = +r.getAttribute('r'); if (no < 5) continue
      let n = 1
      for (const c of Array.from(r.getElementsByTagNameNS(NS, 'c'))) { const t = c.getElementsByTagNameNS(NS, 't')[0]; if (t?.textContent) { adaBaruBaris ||= t.textContent.includes('\n'); n = Math.max(n, jmlBaris(t.textContent, lebar1[kolNo(c.getAttribute('r').match(/[A-Z]+/)[0]) - 1])) } }
      const harap = Math.min(409, Math.max(21, n * 15 + 6)); maks = Math.max(maks, +r.getAttribute('ht'))
      cek(+r.getAttribute('ht') === harap, `Daftar Panel r${no}: ht ${r.getAttribute('ht')} != ${harap}`)
    }
    cek(maks <= 409, `tinggi baris ${maks} > 409`)
    if (opsi.baris.length >= 330) { cek(maks === 409, `data teks sangat panjang harus dibatasi 409 (maks ${maks})`); cek(adaBaruBaris, 'data uji tidak memuat baris baru') }
  }
  cek(semuaTag(d1, 'row').find(r => r.getAttribute('r') === '4')?.getAttribute('ht') === '38', 'tinggi header Daftar Panel bukan 38')

  // K2: keterangan Per Proyek (A2:F2) - muat sebaris di kolom tampak A..E -> gaya ket & tinggi 16; tidak muat -> lipat & tinggi max(30, baris*15)
  {
    const dP = sel[IX.proyek].d, lebarP = semuaTag(dP, 'col').slice(0, 5).reduce((x, c) => x + +c.getAttribute('width'), 0)
    const r2 = semuaTag(dP, 'row').find(r => r.getAttribute('r') === '2'), teks = r2?.getElementsByTagNameNS(NS, 't')[0]?.textContent ?? ''
    const nb = jmlBaris(teks, lebarP), xf = anak(semuaTag(st, 'cellXfs')[0])[sel[IX.proyek].m.get('A2').s]
    const lipat = xf.getElementsByTagName('alignment')[0]?.getAttribute('wrapText') === '1'
    cek(nb > 1 ? lipat && +r2.getAttribute('ht') === Math.min(409, Math.max(30, nb * 15)) : !lipat && r2.getAttribute('ht') === '16', `Per Proyek keterangan: baris ${nb}, lipat ${lipat}, ht ${r2?.getAttribute('ht')}`)
  }

  // cache rumus = hitung ulang JS dari kolom Daftar Panel (H qty, I cell, O dasar, Q kode proyek, R kode WO)
  const D = sel[0].m, n = opsi.baris.length, akhir = 4 + Math.max(1, n)
  const kol = h => Array.from({ length: akhir - 4 }, (_, k) => D.get(`${h}${k + 5}`)?.v ?? null)
  const H = kol('H'), I = kol('I'), O = kol('O'), Q = kol('Q'), R = kol('R'), S = kol('S')
  // kolom S Kategori: dihitung MANDIRI dari tipe masukan (BUSBAR tanpa beda huruf/spasi = Non panel)
  opsi.baris.forEach((b, k) => cek(S[k] === ((b.tipe ?? '').trim().toUpperCase() === 'BUSBAR' ? 'Non panel' : 'Panel'), `Kategori r${k + 5} ${S[k]} untuk tipe '${b.tipe}'`))
  cek(D.get('S4')?.v === 'Kategori', 'header S bukan Kategori')
  const num = x => (typeof x === 'number' ? x : 0)
  let nRumus = 0
  const hitung = (f, m) => {
    let x
    if ((x = f.match(/^COUNTIFS\('Daftar Panel'!\$O\$5:\$O\$(\d+),">="&DATE\((\d+),(\d+),1\),'Daftar Panel'!\$O\$5:\$O\$\d+,"<"&DATE\((\d+),(\d+),1\)\)$/))) {
      cek(+x[1] === akhir, `rentang rumus berakhir ${x[1]} bukan ${akhir}`); const a = serial(+x[2], +x[3], 1), b = serial(+x[4], +x[5], 1)
      return O.filter(v => typeof v === 'number' && v >= a && v < b).length
    }
    if ((x = f.match(/^SUMIFS\('Daftar Panel'!\$([HI])\$5:\$[HI]\$\d+,'Daftar Panel'!\$O\$5:\$O\$\d+,">="&DATE\((\d+),(\d+),1\),'Daftar Panel'!\$O\$5:\$O\$\d+,"<"&DATE\((\d+),(\d+),1\)\)$/))) {
      const a = serial(+x[2], +x[3], 1), b = serial(+x[4], +x[5], 1), src = x[1] === 'H' ? H : I
      return O.reduce((t, v, k) => t + (typeof v === 'number' && v >= a && v < b ? num(src[k]) : 0), 0)
    }
    if ((x = f.match(/^SUMIFS\('Daftar Panel'!\$H\$5:\$H\$\d+,'Daftar Panel'!\$O\$5:\$O\$\d+,">="&DATE\((\d+),(\d+),1\),'Daftar Panel'!\$O\$5:\$O\$\d+,"<"&DATE\((\d+),(\d+),1\),'Daftar Panel'!\$S\$5:\$S\$\d+,"(Panel|Non panel)"\)$/))) {
      const a = serial(+x[1], +x[2], 1), b = serial(+x[3], +x[4], 1)
      return O.reduce((t, v, k) => t + (typeof v === 'number' && v >= a && v < b && S[k] === x[5] ? num(H[k]) : 0), 0)
    }
    if ((x = f.match(/^SUMPRODUCT\(\('Daftar Panel'!\$Q\$5:\$Q\$\d+=(\d+)\)\*\('Daftar Panel'!\$R\$5:\$R\$\d+>0\)\/COUNTIFS\(.*\)\)$/))) return new Set(Q.map((q, k) => (q === +x[1] && num(R[k]) > 0 ? R[k] : null)).filter(v => v != null)).size
    if ((x = f.match(/^COUNTIFS\('Daftar Panel'!\$Q\$5:\$Q\$\d+,(\d+)\)$/))) return Q.filter(q => q === +x[1]).length
    if ((x = f.match(/^SUMIFS\('Daftar Panel'!\$([HI])\$5:\$[HI]\$\d+,'Daftar Panel'!\$Q\$5:\$Q\$\d+,(\d+)\)$/))) { const src = x[1] === 'H' ? H : I; return Q.reduce((t, q, k) => t + (q === +x[2] ? num(src[k]) : 0), 0) }
    if ((x = f.match(/^SUM\(([A-Z])(\d+):([A-Z])(\d+)\)$/))) { let t = 0; for (let r = +x[2]; r <= +x[4]; r++) t += num(m.get(`${x[1]}${r}`)?.v); return t }
    return undefined
  }
  for (const i of [IX.ringkas, IX.tp, IX.proyek]) for (const [ref, c] of sel[i].m) {
    if (!c.f) continue
    nRumus++
    const h = hitung(c.f, sel[i].m)
    cek(h !== undefined, `${sheets[i].nama} ${ref}: bentuk rumus tak dikenal ${c.f}`)
    cek(typeof c.v === 'number' && c.v === h, `${sheets[i].nama} ${ref}: cache ${c.v} != hitung ulang ${h}`)
    // setiap rentang Daftar Panel di rumus mana pun berakhir tepat di baris data terakhir (tanpa angka tetap)
    for (const m of c.f.matchAll(/'Daftar Panel'!\$[A-Z]+\$(\d+):\$[A-Z]+\$(\d+)/g)) cek(+m[1] === 5 && +m[2] === akhir, `${sheets[i].nama} ${ref}: rentang $${m[1]}:$${m[2]} != 5:${akhir}`)
  }
  // jumlah proyek dihitung MANDIRI dari data masukan (normalisasi sama: trim, spasi tunggal, huruf kecil; kosong = '-')
  const nProyekHarap = new Set(opsi.baris.map(b => (b.proyek || '-').trim().replace(/\s+/g, ' ').toLowerCase())).size
  const nProyekSheet = [...sel[IX.proyek].m.keys()].filter(r => /^A\d+$/.test(r) && +r.slice(1) > 4).length - 1 - (nProyekHarap === 0 ? 1 : 0)
  cek(nProyekSheet === nProyekHarap, `Per Proyek: ${nProyekSheet} proyek != data ${nProyekHarap}`)
  // jumlah rumus TEPAT: Ringkasan 12 bulan x 3 + 3 Total; Per Proyek 4 per proyek + 4 Total
  const nRumusHarap = (12 * 5 + 5) + 4 /* Total Ringkasan Terpacking */ + (nProyekHarap * 4 + 4)
  // QTY Panel + QTY Non panel = Total QTY per bulan & Total (baris 5..17)
  const Rk = sel[1].m
  for (let r = 5; r <= 17; r++) cek(Rk.get(`C${r}`)?.v === Rk.get(`E${r}`)?.v + Rk.get(`F${r}`)?.v, `Ringkasan r${r}: C ${Rk.get(`C${r}`)?.v} != E+F`)
  cek(Rk.get('E4')?.v === 'QTY Panel' && Rk.get('F4')?.v === 'QTY Non panel', 'header E/F Ringkasan salah')
  // judul memuat nama bulan hanya bila Bulan dipilih (Daftar, Ringkasan, Per Proyek); Cell 0 tidak
  const BLN = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember']
  const per = opsi.bulan ? `${BLN[opsi.bulan - 1]} ${opsi.tahun}` : `${opsi.tahun}`
  for (const [i, awalan] of [[IX.daftar, 'Rekap Tahunan Produksi'], [IX.ringkas, 'Ringkasan Bulanan'], [IX.proyek, 'Per Proyek']]) cek(sel[i].m.get('A1')?.v === `${awalan} ${per} - berdasarkan ${opsi.dasar === 'wo' ? 'Tanggal WO' : 'Tanggal selesai (terpacking)'}`, `${sheets[i].nama} judul: ${sel[i].m.get('A1')?.v}`)
  cek(!BLN.some(b => String(sel[IX.nol].m.get('A1')?.v).includes(b)), 'judul Cell 0 tidak boleh memuat bulan')
  cek(nRumus === nRumusHarap, `jumlah rumus ${nRumus} != ${nRumusHarap}`)

  // gaya status & kuning (cari xf menurut tampilannya, bukan indeks tetap)
  const fonts = anak(semuaTag(st, 'fonts')[0]), fills = anak(semuaTag(st, 'fills')[0]), xfs = anak(semuaTag(st, 'cellXfs')[0])
  const warnaIsi = s => fills[+xfs[s].getAttribute('fillId')].getElementsByTagName('fgColor')[0]?.getAttribute('rgb')?.slice(2) ?? ''
  const warnaFont = s => fonts[+xfs[s].getAttribute('fontId')].getElementsByTagName('color')[0]?.getAttribute('rgb')?.slice(2) ?? ''
  const STATUS = { 'Terpacking': ['DCFCE7', '166534'], 'Dalam proses': ['DBEAFE', '1E40AF'], 'Diarsipkan tanpa packing': ['FEF3C7', '92400E'] }
  for (let r = 5; r < 5 + n; r++) {
    const m = D.get(`M${r}`); cek(STATUS[m.v] && warnaIsi(m.s) === STATUS[m.v][0] && warnaFont(m.s) === STATUS[m.v][1], `Status r${r} (${m.v}) warnanya salah`)
    const c = D.get(`I${r}`); if (c?.v === 0) cek(warnaIsi(c.s) === 'FEF3C7', `cell 0 r${r} tidak kuning`)
    const a = D.get(`A${r}`); cek(warnaIsi(a.s) === (r % 2 === 0 ? 'F4F7FB' : ''), `belang r${r} salah`)
  }
  cek(warnaIsi(D.get('A4').s) === '1E3A5F' && warnaFont(D.get('A4').s) === 'FFFFFF', 'header bukan #1E3A5F/putih')
  // Ringkasan Terpacking: nilai = data tab, QTY Panel + QTY Non panel = Total QTY, Total, bulan terpilih biru (hanya itu)
  {
    const T = sel[IX.tp].m, BLN2 = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember']
    cek(['A4', 'B4', 'C4', 'D4', 'E4'].map(r => T.get(r)?.v).join('|') === 'Bulan|Terpacking (panel)|QTY Panel|QTY Non panel|Total QTY', 'header Ringkasan Terpacking salah')
    cek(T.get('A1')?.v === `Ringkasan Terpacking ${opsi.tahun} - menurut tanggal packing`, `judul Terpacking: ${T.get('A1')?.v}`)
    for (let m = 1; m <= 12; m++) {
      const r = m + 4, h = opsi.terpackingBulanan[m - 1], isi = ['B', 'C', 'D', 'E'].map(k => T.get(`${k}${r}`)?.v)
      cek(T.get(`A${r}`)?.v === BLN2[m - 1] && isi.join() === [h.terpacking, h.qtyPanel, h.qtyNonPanel, h.qty].join(), `Terpacking r${r}: ${isi} != ${JSON.stringify(h)}`)
      cek(isi[3] === isi[1] + isi[2], `Terpacking r${r}: Total QTY != QTY Panel + QTY Non panel`)
      if (isi[0] === 0) cek(isi.every(v => v === 0), `Terpacking r${r}: bulan tanpa panel harus 0 di semua kolom`)
      const biru = ['A', 'B', 'C', 'D', 'E'].every(k => warnaIsi(T.get(`${k}${r}`).s) === 'DBEAFE')
      cek(biru === (m === opsi.bulan), `Terpacking r${r}: tanda biru ${biru}, bulan terpilih ${opsi.bulan}`)
    }
    const totT = ['terpacking', 'qtyPanel', 'qtyNonPanel', 'qty'].map(k => opsi.terpackingBulanan.reduce((x, b) => x + b[k], 0))
    cek(T.get('A17')?.v === 'Total' && ['B', 'C', 'D', 'E'].map(k => T.get(`${k}17`)?.v).join() === totT.join(), `Total Terpacking ${['B','C','D','E'].map(k => T.get(`${k}17`)?.v)} != ${totT}`)
    if (n >= 57) cek(totT[2] > 0 && totT[1] > totT[0] - 0, `data uji: QTY Non panel > 0 (${totT[2]}) & QTY melebihi jumlah panel (${totT[1] + totT[2]} vs ${totT[0]})`)
    cek(['B', 'C', 'D', 'E'].map(k => T.get(`${k}17`)?.v).every((v, i, a) => i !== 3 || v === a[1] + a[2]), 'Total: Total QTY != QTY Panel + QTY Non panel')
    if (n) cek(opsi.terpackingBulanan[0].terpacking >= 2, 'data uji: panel WO tahun lain yang dipacking Januari ikut di sheet Terpacking')
    // K-a: keterangan Terpacking TIDAK memuat "Bulan: X." (sheet ini setahun), tapi memuat saringan kolom; sheet lain tetap memuat bulan
    { const k2 = String(T.get('A2')?.v)
      cek(!/Bulan: /.test(k2) && k2.endsWith(opsi.keteranganSaringanKolom), `K-a keterangan Terpacking: ${k2}`)
      if (opsi.bulan) for (const i of [IX.daftar, IX.ringkas, IX.proyek]) cek(String(sel[i].m.get('A2')?.v).includes(`Bulan: ${BLN2[opsi.bulan - 1]}.`), `${sheets[i].nama} A2 kehilangan "Bulan:"`) }
    cek(T.get('A20')?.v === '* Terpacking = jumlah panel. Kolom QTY menjumlahkan unit. Panel = WM, FS, dll.; Non panel = busbar.', `catatan Terpacking: ${T.get('A20')?.v}`)
    cek(T.get('A21')?.v === '* Angka kartu Terpacking di aplikasi = baris bulan terpilih (atau Total) di sheet ini. Nilai tetap saat diunduh (bukan rumus).' && ![...T.values()].some(c => /mengikuti pilihan Berdasarkan/.test(String(c?.v))), `catatan kartu Terpacking: ${T.get('A21')?.v}`)
    const ket = String(T.get('A2')?.v); cek(ket.includes('tanggal packing') && (opsi.bulan ? ket.includes(`${BLN2[opsi.bulan - 1]} ditandai biru`) : !ket.includes('ditandai')), `keterangan Terpacking: ${ket}`)
  }
  const tot = sel[1].m.get('A17'); cek(tot?.v === 'Total' && warnaIsi(tot.s) === 'E8EEF7', 'baris Total Ringkasan salah')

  // TAHAP 2: filter, hidden, nama terdefinisi, cetak, tab
  if (TAHAP >= 2) {
    const dn = semuaTag(wb, 'definedName').map(x => ({ n: x.getAttribute('name'), id: x.getAttribute('localSheetId'), h: x.getAttribute('hidden'), t: x.textContent }))
    const cari = (nm, id) => dn.filter(x => x.n === nm && x.id === String(id))
    const pp = sel[IX.proyek].m, nProyek = [...pp.keys()].filter(r => /^A\d+$/.test(r) && +r.slice(1) > 4).length - 1, akhirP = 4 + Math.max(1, nProyek)
    const nNol = opsi.semua.filter(b => b.cell === 0).length, akhirNol = 4 + Math.max(1, nNol)
    const harap = [
      [IX.daftar, `A4:P${akhir}`], [IX.proyek, `A4:F${akhirP}`], [IX.nol, `A4:F${akhirNol}`],
    ]
    for (const [i, ref] of harap) {
      const af = semuaTag(sel[i].d, 'autoFilter')[0]
      cek(af?.getAttribute('ref') === ref, `${sheets[i].nama}: autoFilter ${af?.getAttribute('ref')} != ${ref}`)
      const fd = cari('_xlnm._FilterDatabase', i)
      const [a, b] = ref.split(':')
      cek(fd.length === 1 && fd[0].h === '1' && fd[0].t === `'${sheets[i].nama}'!$${a.match(/[A-Z]+/)[0]}$${a.match(/\d+/)[0]}:$${b.match(/[A-Z]+/)[0]}$${b.match(/\d+/)[0]}`, `${sheets[i].nama}: _FilterDatabase salah ${JSON.stringify(fd)}`)
    }
    for (const i of [IX.ringkas, IX.tp]) cek(!semuaTag(sel[i].d, 'autoFilter').length && !cari('_xlnm._FilterDatabase', i).length, `${sheets[i].nama} tidak boleh punya AutoFilter`)
    cek(+akhirP < +[...pp.keys()].map(r => +r.slice(1)).sort((x, y) => y - x)[0], 'AutoFilter Per Proyek harus berhenti sebelum Total')
    const hidden = i => semuaTag(sel[i].d, 'col').filter(c => c.getAttribute('hidden') === '1').map(c => +c.getAttribute('min'))
    cek(hidden(0).join() === '17,18,19', `Daftar Panel hidden ${hidden(0)}`); cek(hidden(IX.proyek).join() === '6', `Per Proyek hidden ${hidden(IX.proyek)}`)
    cek(!hidden(IX.ringkas).length && !hidden(IX.tp).length && !hidden(IX.nol).length, 'sheet lain tidak boleh punya kolom hidden')
    cek(cari('_xlnm.Print_Area', 0)[0]?.t === `'Daftar Panel'!$A$1:$P$${akhir}`, 'Print_Area Daftar Panel salah')
    for (let i = 0; i < sheets.length; i++) {
      const d = sel[i].d
      cek(cari('_xlnm.Print_Titles', i)[0]?.t === `'${sheets[i].nama}'!$4:$4`, `${sheets[i].nama}: Print_Titles salah`)
      const ps = semuaTag(d, 'pageSetup')[0]
      cek(ps?.getAttribute('paperSize') === '9' && ps.getAttribute('orientation') === (i === 0 ? 'landscape' : 'portrait') && ps.getAttribute('fitToWidth') === '1' && ps.getAttribute('fitToHeight') === '0', `${sheets[i].nama}: pageSetup salah`)
      cek(semuaTag(d, 'pageSetUpPr')[0]?.getAttribute('fitToPage') === '1', `${sheets[i].nama}: fitToPage hilang`)
      const pm = semuaTag(d, 'pageMargins')[0]; cek(pm?.getAttribute('left') === '0.4' && pm.getAttribute('top') === '0.5', `${sheets[i].nama}: margin salah`)
      cek(semuaTag(d, 'oddFooter')[0]?.textContent === '&C&9 Halaman &P dari &N', `${sheets[i].nama}: footer salah`)
      cek(semuaTag(d, 'tabColor')[0]?.getAttribute('rgb') === ['FF1E3A5F', 'FF3B82F6', 'FF16A34A', 'FF3B82F6', 'FFF59E0B'][i], `${sheets[i].nama}: warna tab salah`)
    }
    // nama terdefinisi: ref sheet benar, localSheetId dalam jangkauan, tidak ganda
    const kunci = dn.map(x => `${x.n}@${x.id}`); cek(new Set(kunci).size === kunci.length, 'definedName ganda')
    for (const x of dn) cek(+x.id >= 0 && +x.id < sheets.length && x.t.startsWith(`'${sheets[+x.id].nama}'!`), `definedName ${x.n} merujuk sheet lain`)
  }
  return { isi, dok, sheets, st }
}

// ── 5. Bandingkan dgn contoh (opsional) ──
async function bandingContoh(fileContoh, hasil) {
  console.log(`- banding dgn contoh ${path.basename(fileContoh)}`)
  const zip = await JSZip.loadAsync(fs.readFileSync(fileContoh))
  const tanda = async (isiDok, st, berkas) => {
    // tanda tampilan tiap xf terpakai: font (b/i/sz/warna), isi, garis, format, perataan - warna tanpa kanal alfa
    const fonts = anak(semuaTag(st, 'fonts')[0]), fills = anak(semuaTag(st, 'fills')[0]), borders = anak(semuaTag(st, 'borders')[0]), xfs = anak(semuaTag(st, 'cellXfs')[0])
    const rgb = el => el?.getAttribute('rgb')?.slice(2) ?? ''
    const font = f => { const g = t => f.getElementsByTagName(t)[0]; const on = t => !!g(t) && g(t).getAttribute('val') !== '0'; return `${on('b') ? 'B' : ''}${on('i') ? 'I' : ''}${g('sz')?.getAttribute('val')}${rgb(g('color'))}` }
    const border = b => ['left', 'right', 'top', 'bottom'].map(s => { const e = b.getElementsByTagName(s)[0]; return e?.getAttribute('style') ? `${e.getAttribute('style')}${rgb(e.getElementsByTagName('color')[0])}` : '-' }).join(',')
    const al = x => { const a = x.getElementsByTagName('alignment')[0]; return a ? `${a.getAttribute('horizontal') || ''}/${a.getAttribute('vertical') || ''}/${a.getAttribute('wrapText') || ''}` : '' }
    const xfTanda = s => { const x = xfs[s]; return `${font(fonts[+x.getAttribute('fontId')])}|${rgb(fills[+x.getAttribute('fillId')].getElementsByTagName('fgColor')[0])}|${border(borders[+x.getAttribute('borderId')])}|${x.getAttribute('numFmtId')}|${al(x)}` }
    const d = isiDok(berkas)
    return new Set(Array.from((await d).getElementsByTagNameNS(NS, 'c')).map(c => xfTanda(Number(c.getAttribute('s') || 0))))
  }
  const stC = urai(await zip.file('xl/styles.xml').async('string'), 'contoh styles')
  // contoh punya 4 sheet (tanpa Ringkasan Terpacking): cocokkan menurut nama (berkas kita = urutan di workbook)
  const KITA = { 1: 1, 2: 2, 3: 4, 4: 5 }
  for (let i = 1; i <= 4; i++) {
    const berkas = `xl/worksheets/sheet${i}.xml`, berkasK = `xl/worksheets/sheet${KITA[i]}.xml`
    const dC = urai(await zip.file(berkas).async('string'), `contoh ${berkas}`)
    const tC = await tanda(async () => dC, stC, berkas), tK = await tanda(async () => hasil.dok[berkasK], hasil.st, berkasK)
    const lebih = [...tK].filter(t => !tC.has(t)); cek(!lebih.length, `sheet${i}: gaya tidak ada di contoh: ${lebih.join(' ; ')}`)
    const colsC = semuaTag(dC, 'col').map(c => `${c.getAttribute('min')}:${+c.getAttribute('width')}${TAHAP >= 2 && c.getAttribute('hidden') === '1' ? 'h' : ''}`).join(' ')
    const colsK = semuaTag(hasil.dok[berkasK], 'col').map(c => `${c.getAttribute('min')}:${+c.getAttribute('width')}${TAHAP >= 2 && c.getAttribute('hidden') === '1' ? 'h' : ''}`).join(' ')
    // kolom tambahan tahap 4b (Daftar Panel S, Ringkasan E/F) di kanan kolom contoh: kolom contoh tetap identik
    const nC = colsC.split(' ').length, tambah = { 1: '19:11h', 2: '5:13 6:15' }[i] ?? ''
    cek(colsK === [colsC, tambah].filter(Boolean).join(' ') && colsK.split(' ').slice(0, nC).join(' ') === colsC, `sheet${i}: lebar kolom beda\n    contoh ${colsC} (+ ${tambah})\n    kita   ${colsK}`)
    const htC = semuaTag(dC, 'row').filter(r => +r.getAttribute('r') <= 4).map(r => `${r.getAttribute('r')}:${r.getAttribute('ht')}`).join(' ')
    const htK = semuaTag(hasil.dok[berkasK], 'row').filter(r => +r.getAttribute('r') <= 4).map(r => `${r.getAttribute('r')}:${r.getAttribute('ht')}`).join(' ')
    cek(htC === htK, `sheet${i}: tinggi judul/keterangan/header beda: contoh ${htC} | kita ${htK}`)
  }
}

// ── 6. Jalankan ──
const sumber = fs.readFileSync(path.join(AKAR, 'src/lib/rekapTahunanExcel.ts'), 'utf8')
cek(!/\b33[0-9]\b/.test(sumber), 'ada angka tetap jumlah baris (33x) di rekapTahunanExcel.ts')
let h330
for (const n of [0, 1, 57, 330]) for (const dasar of ['wo', 'selesai']) { const h = await uji(`${n} baris, dasar ${dasar}`, tiruan(n, dasar)); if (n === 330 && dasar === 'wo') h330 = h }
await uji('57 baris, Bulan Oktober', tiruan(57, 'wo', undefined, 10))
await uji('0 baris, Bulan Januari', tiruan(0, 'selesai', undefined, 1))
// K2: keterangan saringan panjang (banyak kolom tersaring) -> Per Proyek A2 dilipat
await uji('57 baris, keterangan saringan panjang + Bulan Oktober', tiruan(57, 'wo', 'Saringan kolom aktif: ' + ['Nomor WO', 'Nama Proyek', 'Tipe Panel', 'Status', 'Arsip', 'Sumber tanggal'].map(k => `${k} (12 nilai disembunyikan)`).join('; ') + '.', 10))
const contoh = process.argv[2]
if (contoh) { if (fs.existsSync(contoh)) await bandingContoh(contoh, h330); else { gagal++; console.log('  GAGAL: berkas contoh tidak ada:', contoh) } }
console.log(`\nTAHAP ${TAHAP}: ${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
