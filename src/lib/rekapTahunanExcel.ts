// UNDUH EXCEL REKAP TAHUNAN (9 Des 2026, tahap 3). Berkas .xlsx disusun langsung (OOXML) dgn JSZip yang sudah ada - edisi komunitas
// SheetJS tidak bisa header tebal/freeze. Isi = DATA YANG SEDANG TAMPIL (tahun, dasar, opsi perkiraan, saringan kolom):
//  1. "Daftar Panel"      : satu baris per panel + kolom Tanggal dasar (dipakai rumus sheet lain), Sumber tanggal, penanda.
//  2. "Ringkasan Bulanan" : bulan, jumlah panel (COUNTIFS), total QTY & jumlah cell (SUMIFS) membaca Daftar Panel, baris total;
//                           + QTY Panel / QTY Non panel (SUMIFS dgn kolom bantu tersembunyi S "Kategori", 11 Des tahap 4b).
//  2b. "Ringkasan Terpacking" (11 Des tahap 4c): Terpacking per bulan menurut TANGGAL PACKING (sama dgn rincian kartu Terpacking
//                           di tab: ikut Tahun & saringan kolom, tidak ikut Berdasarkan/Bulan; bulan terpilih ditandai biru). Nilai
//                           tetap dari terpackingPerBulan (bukan rumus) - panel ber-WO tahun lain tidak ada di Daftar Panel; Total = SUM.
//                           Kolom: Bulan, Terpacking (panel) = jumlah panel, QTY Panel, QTY Non panel, Total QTY (unit) - 11 Des.
//  3. "Per Proyek"        : proyek, jumlah WO (unik, SUMPRODUCT/COUNTIFS), panel, QTY, cell, baris total.
//  4. "Cell 0 perlu dicek": daftar panel jumlah cell 0 (semua tahun) utk ditinjau.
// Rumus + nilai hasil hitung tersimpan (tampil di Tampilan Terlindungi/pratinjau); fullCalcOnLoad: Excel menghitung ulang saat dibuka.
import { NAMA_BULAN, DATA_SEJAK, BATAS_INPUT_AWAL, fmtTglRekap, kategoriRekap, type BarisRekap, type BulanTerpacking, type BarisTahun, type DasarRekap } from './rekapTahunan'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // eslint-disable-next-line no-control-regex -- buang karakter kontrol yang tidak sah di XML
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, m => m.length === 2 ? m : '') // surrogate tunggal (emoji terpotong); tanpa lookbehind (Safari lama)
const kolomHuruf = (n: number) => { let s = ''; for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s }
/** "YYYY-MM-DD" -> nomor seri tanggal Excel (sistem 1900). */
const seriTanggal = (t: string) => { const [y, m, d] = t.split('-').map(Number); return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000 }

// ── GAYA (10 Des 2026, "Excel rapi" - nilai disalin dari contoh Rekap_Tahunan_2026_Tanggal_WO_rapi.xlsx) ──
// Penyusun styles.xml OTOMATIS: gaya ditulis per NAMA; font/fill/border/xf dikumpulkan unik, indeks & atribut count dihitung
// sendiri (tidak ada indeks cellXfs yang ditulis tangan). Gaya 'biasa' WAJIB pertama (xf 0 = bawaan Excel).
const FONT = {
  biasa: '<sz val="11"/><name val="Calibri"/>',
  judul: '<b/><sz val="16"/><color rgb="FF1E3A5F"/><name val="Calibri"/>',
  ket: '<i/><sz val="10"/><color rgb="FF475569"/><name val="Calibri"/>',
  header: '<b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/>',
  biru: '<b/><sz val="11"/><color rgb="FF1E40AF"/><name val="Calibri"/>',
  hijau: '<b/><sz val="11"/><color rgb="FF166534"/><name val="Calibri"/>',
  coklat: '<b/><sz val="11"/><color rgb="FF92400E"/><name val="Calibri"/>',
  total: '<b/><sz val="11"/><color rgb="FF1E3A5F"/><name val="Calibri"/>',
  catatanJudul: '<b/><sz val="10"/><color rgb="FF475569"/><name val="Calibri"/>',
  catatan: '<sz val="10"/><color rgb="FF475569"/><name val="Calibri"/>',
}
const ISI = { header: 'FF1E3A5F', belang: 'FFF4F7FB', kuning: 'FFFEF3C7', biru: 'FFDBEAFE', hijau: 'FFDCFCE7', total: 'FFE8EEF7' }
const GARIS_TIPIS = '<color rgb="FFD5DCE6"/>'
const GARIS = {
  tabel: `<border><left style="thin">${GARIS_TIPIS}</left><right style="thin">${GARIS_TIPIS}</right><top style="thin">${GARIS_TIPIS}</top><bottom style="thin">${GARIS_TIPIS}</bottom><diagonal/></border>`,
  total: `<border><left style="thin">${GARIS_TIPIS}</left><right style="thin">${GARIS_TIPIS}</right><top style="medium"><color rgb="FF1E3A5F"/></top><bottom style="thin">${GARIS_TIPIS}</bottom><diagonal/></border>`,
}
const FMT_TANGGAL = 164 /* d mmm yyyy */, FMT_ANGKA = 3 /* #,##0 bawaan Excel */
type DefGaya = { font?: keyof typeof FONT; isi?: keyof typeof ISI; garis?: keyof typeof GARIS; fmt?: number; rata?: 'tengah' | 'atas' }
const DEF_GAYA = {
  biasa: {},
  judul: { font: 'judul' }, ket: { font: 'ket' }, ketLipat: { font: 'ket', rata: 'atas' },
  catatanJudul: { font: 'catatanJudul' }, catatan: { font: 'catatan', rata: 'atas' },
  header: { font: 'header', isi: 'header', garis: 'tabel', rata: 'tengah' },
  teks: { garis: 'tabel', rata: 'tengah' }, tanggal: { garis: 'tabel', rata: 'tengah', fmt: FMT_TANGGAL }, angka: { garis: 'tabel', rata: 'tengah', fmt: FMT_ANGKA },
  teksBelang: { garis: 'tabel', rata: 'tengah', isi: 'belang' }, tanggalBelang: { garis: 'tabel', rata: 'tengah', isi: 'belang', fmt: FMT_TANGGAL },
  angkaBelang: { garis: 'tabel', rata: 'tengah', isi: 'belang', fmt: FMT_ANGKA },
  kuning: { garis: 'tabel', rata: 'tengah', isi: 'kuning', fmt: FMT_ANGKA }, tanggalKuning: { garis: 'tabel', rata: 'tengah', isi: 'kuning', fmt: FMT_TANGGAL },
  stTerpacking: { font: 'hijau', isi: 'hijau', garis: 'tabel', rata: 'tengah' },
  stProses: { font: 'biru', isi: 'biru', garis: 'tabel', rata: 'tengah' },
  stArsip: { font: 'coklat', isi: 'kuning', garis: 'tabel', rata: 'tengah' },
  pilihTeks: { font: 'biru', isi: 'biru', garis: 'tabel', rata: 'tengah' }, pilihAngka: { font: 'biru', isi: 'biru', garis: 'tabel', rata: 'tengah', fmt: FMT_ANGKA },
  totalTeks: { font: 'total', isi: 'total', garis: 'total', rata: 'tengah' }, totalAngka: { font: 'total', isi: 'total', garis: 'total', rata: 'tengah', fmt: FMT_ANGKA },
} satisfies Record<string, DefGaya>
type NamaGaya = keyof typeof DEF_GAYA
/** Baris data selang-seling (genap) memakai varian berisi #F4F7FB; status/kuning/total tidak ikut belang (sama dgn contoh). */
const KE_BELANG: Partial<Record<NamaGaya, NamaGaya>> = { teks: 'teksBelang', tanggal: 'tanggalBelang', angka: 'angkaBelang' }

function susunGaya(): { xml: string; id: Record<NamaGaya, number> } {
  const fonts: string[] = [], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'], xfs: string[] = []
  const idx = (daftar: string[], x: string) => { const i = daftar.indexOf(x); return i >= 0 ? i : daftar.push(x) - 1 }
  const id = {} as Record<NamaGaya, number>
  for (const [nama, g] of Object.entries(DEF_GAYA) as [NamaGaya, DefGaya][]) {
    const fontId = idx(fonts, `<font>${FONT[g.font ?? 'biasa']}</font>`)
    const fillId = g.isi ? idx(fills, `<fill><patternFill patternType="solid"><fgColor rgb="${ISI[g.isi]}"/><bgColor indexed="64"/></patternFill></fill>`) : 0
    const borderId = g.garis ? idx(borders, GARIS[g.garis]) : 0
    const rata = g.rata === 'tengah' ? '<alignment horizontal="center" vertical="center" wrapText="1"/>' : g.rata === 'atas' ? '<alignment vertical="top" wrapText="1"/>' : ''
    const terap = `${g.fmt ? ' applyNumberFormat="1"' : ''}${fontId ? ' applyFont="1"' : ''}${fillId ? ' applyFill="1"' : ''}${borderId ? ' applyBorder="1"' : ''}${rata ? ' applyAlignment="1"' : ''}`
    id[nama] = xfs.push(`<xf numFmtId="${g.fmt ?? 0}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"${terap}${rata ? `>${rata}</xf>` : '/>'}`) - 1
  }
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="${FMT_TANGGAL}" formatCode="d mmm yyyy"/></numFmts><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  return { xml, id }
}

type Sel = { v?: string | number | null; f?: string; s?: NamaGaya }

// Tinggi baris (sama persis dgn contoh): baris teks per sel = ceil(panjang x 0,88 / lebar kolom), ambil terbesar;
// tinggi = maks(21, baris x 15 + 6). Hanya sel teks (angka/tanggal tidak melipat).
// 11 Des (K3/K4): teks ber-baris-baru dihitung per potongan (tiap potongan min 1 baris); tinggi dibatasi 409 pt (batas Excel).
const TINGGI_MAKS = 409
const jmlBaris = (teks: string, lebar: number) => teks.split('\n').reduce((n, pot) => n + Math.max(1, Math.ceil([...pot].length * 0.88 / lebar)), 0)
const tinggiBarisData = (r: Sel[], lebar: number[]) => {
  let n = 1
  r.forEach((c, j) => { if (typeof c.v === 'string' && !c.f && c.v) n = Math.max(n, jmlBaris(c.v, lebar[j] || 10)) })
  return Math.min(TINGGI_MAKS, Math.max(21, n * 15 + 6))
}
// Keterangan/catatan (font 10) di sel gabungan yg melipat: tinggi contoh 30 (keterangan, 2 baris x 15) & 44 (catatan, 3 baris x 13 + 5);
// dinaikkan hanya bila teksnya lebih panjang dari yg muat.
const tinggiKetLipat = (teks: string, lebarTotal: number) => Math.min(TINGGI_MAKS, Math.max(30, jmlBaris(teks, lebarTotal) * 15))
const tinggiCatatan = (teks: string, lebarTotal: number) => Math.min(TINGGI_MAKS, Math.max(44, jmlBaris(teks, lebarTotal) * 13 + 5))
const GAYA_STATUS: Record<BarisRekap['status'], NamaGaya> = { 'Terpacking': 'stTerpacking', 'Dalam proses': 'stProses', 'Diarsipkan tanpa packing': 'stArsip' }
// Lebar kolom = <cols> contoh (Daftar Panel F=44, P=48)
const LEBAR = { daftar: [6, 11, 13, 21, 26, 44, 13, 7, 11, 14, 23, 10, 25, 8, 13, 48, 9, 8, 11], ringkas: [16, 15, 13, 14, 13, 15], proyek: [30, 12, 13, 12, 13, 12], terpacking: [16, 18, 12, 15, 12], cellNol: [6, 11, 40, 26, 13, 9] }
const jumlah = (a: number[]) => a.reduce((x, y) => x + y, 0)
// Tinggi tetap dari contoh: judul 26, keterangan 16, header 38 (Daftar Panel) / 30 (sheet lain)
const TAB = { daftar: 'FF1E3A5F', ringkas: 'FF3B82F6', terpacking: 'FF16A34A', cellNol: 'FFF59E0B' }
const T_JUDUL = 26, T_KET = 16, T_HEADER_DAFTAR = 38, T_HEADER = 30

type OpsiSheet = {
  lebar: number[]; bekuBaris?: number; bekuKolom?: number; gabung?: string[]
  tabelDari: number; tabelSampai: number          // indeks baris header & batas akhir tabel (eksklusif, termasuk baris Total)
  tinggi?: Record<number, number>                  // tinggi tetap per indeks baris (judul, keterangan, header, catatan)
  // ── tahap 2 (cetak & saringan, nilai dari contoh) ──
  tab: string                                      // warna tab (ARGB)
  orientasi: 'landscape' | 'portrait'
  filter?: { kolom: number; sampai: number }       // AutoFilter header s.d. kolom ke-N & baris ke-M (1-based; berhenti sebelum Total)
  sembunyi?: number[]                              // kolom bantu tersembunyi (1-based) - rumus tetap membacanya
}
/** Rentang AutoFilter sheet (mis. A4:P333), atau null bila tanpa saringan. */
const refFilter = (o: OpsiSheet) => o.filter ? { a: `A${o.tabelDari + 1}`, b: `${kolomHuruf(o.filter.kolom)}${o.filter.sampai}` } : null
const absolut = (ref: string) => ref.replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2')
/** Susun satu sheet. Bagian <worksheet> ditulis dari DAFTAR berurutan tetap sesuai skema (Excel menolak urutan lain):
 *  sheetPr > dimension > sheetViews > sheetFormatPr > cols > sheetData > autoFilter > mergeCells > pageMargins > pageSetup > headerFooter > drawing */
function xmlSheet(baris: Sel[][], o: OpsiSheet, gaya: Record<NamaGaya, number>): string {
  const dari = o.tabelDari, sampai = o.tabelSampai, lebarTabel = baris[dari]?.length ?? 0
  let kolomMaks = 1
  const rows = baris.map((r0, i) => {
    const diTabel = i >= dari && i < sampai, data = diTabel && i > dari
    // baris tabel dipenuhkan selebar header (garis tampil di semua kolom); baris data genap memakai varian belang
    const r = diTabel
      ? [...r0, ...Array.from({ length: Math.max(0, lebarTabel - r0.length) }, () => ({} as Sel))].map(c => {
        const s: NamaGaya = c.s ?? 'teks'
        return { ...c, s: data && (i - dari) % 2 === 0 ? KE_BELANG[s] ?? s : s }
      })
      : r0
    const cells = r.map((c, j) => {
      const ref = `${kolomHuruf(j + 1)}${i + 1}`, s = c.s && gaya[c.s] ? ` s="${gaya[c.s]}"` : ''
      // rumus + nilai hasil hitung tersimpan (tampil benar juga di Tampilan Terlindungi / pratinjau HP; Excel menghitung ulang saat dibuka)
      if (c.f) return `<c r="${ref}"${s}><f>${esc(c.f)}</f>${typeof c.v === 'number' ? `<v>${c.v}</v>` : ''}</c>`
      if (c.v == null || c.v === '') return s ? `<c r="${ref}"${s}/>` : ''
      if (typeof c.v === 'number') return `<c r="${ref}"${s}><v>${c.v}</v></c>`
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`
    }).join('')
    if (!cells) return '' // baris kosong tanpa gaya tidak ditulis (sama dgn contoh)
    kolomMaks = Math.max(kolomMaks, r.length)
    const ht = o.tinggi?.[i] ?? (data ? tinggiBarisData(r, o.lebar) : undefined)
    return `<row r="${i + 1}"${ht ? ` ht="${ht}" customHeight="1"` : ''}>${cells}</row>`
  }).join('')
  const by = o.bekuBaris || 0, bx = o.bekuKolom || 0
  const pane = by || bx
    ? `<pane${bx ? ` xSplit="${bx}"` : ''}${by ? ` ySplit="${by}"` : ''} topLeftCell="${kolomHuruf(bx + 1)}${by + 1}" activePane="${bx && by ? 'bottomRight' : by ? 'bottomLeft' : 'topRight'}" state="frozen"/>`
    : ''
  const af = refFilter(o), sembunyi = new Set(o.sembunyi ?? [])
  const bagian: [string, string][] = [
    ['sheetPr', `<sheetPr><tabColor rgb="${o.tab}"/><pageSetUpPr fitToPage="1"/></sheetPr>`],
    ['dimension', `<dimension ref="A1:${kolomHuruf(kolomMaks)}${Math.max(1, baris.length)}"/>`],
    ['sheetViews', `<sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews>`],
    ['sheetFormatPr', '<sheetFormatPr baseColWidth="8" defaultRowHeight="15"/>'],
    ['cols', `<cols>${o.lebar.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}"${sembunyi.has(i + 1) ? ' hidden="1"' : ''} customWidth="1"/>`).join('')}</cols>`],
    ['sheetData', `<sheetData>${rows}</sheetData>`],
    ['autoFilter', af ? `<autoFilter ref="${af.a}:${af.b}"/>` : ''],
    ['mergeCells', o.gabung?.length ? `<mergeCells count="${o.gabung.length}">${o.gabung.map(g => `<mergeCell ref="${g}"/>`).join('')}</mergeCells>` : ''],
    // cetak (contoh): A4, muat 1 halaman lebar, margin sempit, footer "Halaman X dari Y" di tengah ukuran 9
    ['pageMargins', '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.5" footer="0.5"/>'],
    ['pageSetup', `<pageSetup paperSize="9" orientation="${o.orientasi}" fitToWidth="1" fitToHeight="0"/>`],
    ['headerFooter', '<headerFooter><oddFooter>&amp;C&amp;9 Halaman &amp;P dari &amp;N</oddFooter></headerFooter>'],
  ]
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${bagian.map(([, x]) => x).join('')}</worksheet>`
}

export type OpsiExcelRekap = {
  baris: BarisTahun[]        // baris yang sedang tampil (sudah tahun/dasar/opsi/saringan)
  semua: BarisRekap[]        // semua panel (utk sheet "Cell 0 perlu dicek")
  tahun: number; dasar: DasarRekap; sertakanPerkiraan: boolean; keteranganSaringan: string
  keteranganSaringanKolom: string // HANYA saringan kolom (tanpa "Bulan: X.") - utk sheet Ringkasan Terpacking yg menghitung setahun (K-a, 11 Des)
  bulan?: number             // 1-12 bila filter Bulan dipilih (nama bulan masuk judul sheet); 0/tidak ada = semua bulan
  terpackingBulanan: BulanTerpacking[] // 12 bulan, sumber sama dgn rincian kartu Terpacking di tab (terpackingPerBulan)
  diunduhPada: string        // teks waktu unduh (WIB)
}

const KOLOM_DAFTAR = ['No', 'Nomor WO', 'Tanggal WO', 'Keterangan tanggal WO', 'Nama Proyek', 'Nama Panel', 'Tipe Panel', 'QTY', 'Jumlah Cell',
  'Tanggal Selesai', 'Sumber tanggal', 'Durasi (hari)', 'Status', 'Arsip', 'Tanggal dasar', 'Penanda data', 'Kode proyek', 'Kode WO', 'Kategori']
const BARIS_HEADER = 4 // judul, keterangan, kosong, header

/** Susun isi (struktur sheet) - dipisah dari zip supaya bisa diuji. */
export function susunSheetRekap(o: OpsiExcelRekap) {
  const labelDasar = o.dasar === 'wo' ? 'Tanggal WO' : 'Tanggal selesai (terpacking)'
  const n = o.baris.length
  // nama bulan terpilih masuk judul (sheet Cell 0 = semua tahun, tidak ikut)
  const periode = o.bulan && o.bulan >= 1 && o.bulan <= 12 ? `${NAMA_BULAN[o.bulan - 1]} ${o.tahun}` : String(o.tahun)
  const awal = BARIS_HEADER + 1, akhir = BARIS_HEADER + Math.max(1, n)
  const rng = (kol: string) => `'Daftar Panel'!$${kol}$${awal}:$${kol}$${akhir}`
  const KOL = { qty: 'H', cell: 'I', dasar: 'O', kodeProyek: 'Q', kodeWo: 'R', kategori: 'S' }
  // Kode angka proyek & WO (kolom bantu Q/R): rumus Per Proyek mencocokkan ANGKA, bukan teks nama - aman dari karakter wildcard
  // (* ? ~ = < >) dan dari nama yang hanya beda huruf besar-kecil/spasi (dikelompokkan sama di sini).
  const normal = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase()
  const namaProyek = new Map<string, string>()
  for (const b of o.baris) { const k = normal(b.proyek || '-'); if (!namaProyek.has(k)) namaProyek.set(k, (b.proyek || '-').trim().replace(/\s+/g, ' ')) }
  const urutProyek = [...namaProyek.entries()].sort((a, b) => a[1].localeCompare(b[1], 'id'))
  const kodeProyek = new Map(urutProyek.map(([k], i) => [k, i + 1]))
  const kodeWo = new Map<string, number>()
  const kodeWoDari = (noWo: string) => { const k = normal(noWo); if (!k || k === '-') return 0; if (!kodeWo.has(k)) kodeWo.set(k, kodeWo.size + 1); return kodeWo.get(k)! }

  // 1. Daftar Panel
  const daftar: Sel[][] = [
    [{ v: `Rekap Tahunan Produksi ${periode} - berdasarkan ${labelDasar}`, s: 'judul' }],
    [{ v: `Data tercatat sejak ${DATA_SEJAK}. Panel aktif dan arsip digabung. Diunduh ${o.diunduhPada}. ${o.keteranganSaringan}`, s: 'ket' }],
    [],
    KOLOM_DAFTAR.map(h => ({ v: h, s: 'header' })),
  ]
  o.baris.forEach((b, i) => {
    const sumber = b.sumberSelesai === 'Pasti' ? 'Pasti (packing_done_at)' : b.perkiraanDipakai ? b.sumberSelesai : ''
    const tglSelesai = b.tglSelesai || (b.perkiraanDipakai ? b.tglPerkiraan : '')
    daftar.push([
      { v: i + 1 }, { v: b.noWo ? `WO ${b.noWo}` : '-' },
      b.tglWo ? { v: seriTanggal(b.tglWo), s: 'tanggal' } : { v: '-' },
      { v: b.tglWoTanda === 'tanggal input awal' ? 'Tanggal input awal' : b.tglWoTanda === 'perkiraan' ? 'Perkiraan (dibuat panel)' : '' },
      { v: b.proyek || '-' }, { v: b.nama || '-' }, { v: b.tipe || '-' },
      b.qty == null ? { v: null } : { v: b.qty, s: 'angka' },
      b.cell == null ? { v: null } : b.cell === 0 ? { v: 0, s: 'kuning' } : { v: b.cell, s: 'angka' },
      tglSelesai ? { v: seriTanggal(tglSelesai), s: b.perkiraanDipakai ? 'tanggalKuning' : 'tanggal' } : { v: '-' },
      { v: sumber }, b.durasiHari == null ? { v: null, s: 'angka' } : { v: b.durasiHari, s: 'angka' },
      { v: b.status, s: GAYA_STATUS[b.status] }, { v: b.arsip ? 'Arsip' : '-' },
      b.tglDasar ? { v: seriTanggal(b.tglDasar), s: 'tanggal' } : { v: null },
      { v: b.penanda.join(' · ') },
      { v: kodeProyek.get(normal(b.proyek || '-'))! }, { v: kodeWoDari(b.noWo) },
      { v: kategoriRekap(b.tipe) }, // S: Panel / Non panel - penentu sama dgn kartu Total QTY (lib/rekapTahunan.ts)
    ])
  })
  // K1 (11 Des): tanpa data -> pesan digabung selebar kolom tampak (A..P), tinggi 21 (tidak melipat di kolom No yg sempit)
  if (n === 0) daftar.push([{ v: 'Tidak ada data untuk pilihan ini.' }])

  // 2. Ringkasan Bulanan (rumus membaca Daftar Panel; bulan menurut kolom Tanggal dasar)
  const ringkas: Sel[][] = [
    [{ v: `Ringkasan Bulanan ${periode} - berdasarkan ${labelDasar}`, s: 'judul' }],
    [{ v: `Rumus membaca sheet Daftar Panel (kolom Tanggal dasar). ${o.keteranganSaringan}`, s: 'ketLipat' }],
    [],
    ['Bulan', 'Jumlah panel', 'Total QTY', 'Jumlah cell', 'QTY Panel', 'QTY Non panel'].map(h => ({ v: h, s: 'header' })),
  ]
  const bulanJs = Array.from({ length: 12 }, () => ({ panel: 0, qty: 0, cell: 0, qtyPanel: 0, qtyNon: 0 }))
  for (const b of o.baris) {
    if (!b.tglDasar.startsWith(String(o.tahun))) continue; const x = bulanJs[Number(b.tglDasar.slice(5, 7)) - 1]; if (!x) continue
    x.panel++; x.qty += b.qty ?? 0; x.cell += b.cell ?? 0
    if (kategoriRekap(b.tipe) === 'Non panel') x.qtyNon += b.qty ?? 0; else x.qtyPanel += b.qty ?? 0
  }
  for (let m = 1; m <= 12; m++) {
    const dari = `DATE(${o.tahun},${m},1)`, sampai = m === 12 ? `DATE(${o.tahun + 1},1,1)` : `DATE(${o.tahun},${m + 1},1)`
    const syarat = `${rng(KOL.dasar)},">="&${dari},${rng(KOL.dasar)},"<"&${sampai}`
    const bm = bulanJs[m - 1]
    ringkas.push([{ v: NAMA_BULAN[m - 1] }, { f: `COUNTIFS(${syarat})`, v: bm.panel, s: 'angka' }, { f: `SUMIFS(${rng(KOL.qty)},${syarat})`, v: bm.qty, s: 'angka' }, { f: `SUMIFS(${rng(KOL.cell)},${syarat})`, v: bm.cell, s: 'angka' },
      { f: `SUMIFS(${rng(KOL.qty)},${syarat},${rng(KOL.kategori)},"Panel")`, v: bm.qtyPanel, s: 'angka' }, { f: `SUMIFS(${rng(KOL.qty)},${syarat},${rng(KOL.kategori)},"Non panel")`, v: bm.qtyNon, s: 'angka' }])
  }
  const totJs = (k: 'panel' | 'qty' | 'cell' | 'qtyPanel' | 'qtyNon') => bulanJs.reduce((x, b) => x + b[k], 0)
  ringkas.push([{ v: 'Total', s: 'totalTeks' }, ...(['panel', 'qty', 'cell', 'qtyPanel', 'qtyNon'] as const).map((k, i) => ({ f: `SUM(${'BCDEF'[i]}${BARIS_HEADER + 1}:${'BCDEF'[i]}${BARIS_HEADER + 12})`, v: totJs(k), s: 'totalAngka' as const }))])
  const cellKosong = o.baris.filter(b => b.cell == null).length
  const inputAwal = o.baris.filter(b => b.tglWoTanda === 'tanggal input awal').length
  const iCatatan = ringkas.length + 2 // indeks baris catatan pertama (sesudah baris kosong & "Catatan:")
  ringkas.push([], [{ v: 'Catatan:', s: 'catatanJudul' }],
    [{ v: `* Data tercatat sejak ${DATA_SEJAK}. WO yang ditambahkan sebelum ${fmtTglRekap(BATAS_INPUT_AWAL)} memakai tanggal input awal ke aplikasi, bukan tanggal WO asli (${inputAwal} panel pada data ini).`, s: 'catatan' }],
    [{ v: '* QTY Panel + QTY Non panel = Total QTY. Non panel = tipe BUSBAR (kolom bantu tersembunyi S "Kategori" di Daftar Panel), selain itu Panel.', s: 'catatan' }],
    [{ v: `* Jumlah cell kosong tidak dijumlah dan bukan nol: ${cellKosong} panel datanya belum lengkap. Cell bernilai 0 ditandai kuning (perlu dicek).`, s: 'catatan' }],
    [{ v: o.dasar === 'selesai' ? (o.sertakanPerkiraan ? '* Termasuk perkiraan dari tanggal arsip untuk panel diarsipkan tanpa packing (sel tanggal kuning di Daftar Panel).' : '* Panel diarsipkan tanpa packing tidak dihitung (tanpa tanggal packing).') : '* Berdasarkan tanggal WO: semua panel ikut, termasuk diarsipkan tanpa packing.', s: 'catatan' }])

  // 2b. Ringkasan Terpacking (nilai tetap dari tab; bulan terpilih ditandai biru)
  const namaBulanPilih = o.bulan && o.bulan >= 1 && o.bulan <= 12 ? NAMA_BULAN[o.bulan - 1] : ''
  const tp: Sel[][] = [
    [{ v: `Ringkasan Terpacking ${o.tahun} - menurut tanggal packing`, s: 'judul' }],
    [{ v: `Menurut tanggal packing ${o.tahun}; tidak ikut pilihan Berdasarkan dan Bulan${namaBulanPilih ? ` (${namaBulanPilih} ditandai biru)` : ''}, ikut saringan kolom. ${o.keteranganSaringanKolom}`, s: 'ketLipat' }],
    [],
    ['Bulan', 'Terpacking (panel)', 'QTY Panel', 'QTY Non panel', 'Total QTY'].map(h => ({ v: h, s: 'header' })),
  ]
  for (let m = 1; m <= 12; m++) {
    const b = o.terpackingBulanan.find(x => x.bulan === m) ?? { bulan: m, terpacking: 0, qtyPanel: 0, qtyNonPanel: 0, qty: 0 }, pilih = m === o.bulan
    tp.push([{ v: NAMA_BULAN[m - 1], s: pilih ? 'pilihTeks' : 'teks' }, ...[b.terpacking, b.qtyPanel, b.qtyNonPanel, b.qty].map(v => ({ v, s: pilih ? 'pilihAngka' as const : 'angka' as const }))])
  }
  const totTp = (k: 'terpacking' | 'qtyPanel' | 'qtyNonPanel' | 'qty') => o.terpackingBulanan.filter(x => x.bulan >= 1 && x.bulan <= 12).reduce((x, b) => x + b[k], 0)
  tp.push([{ v: 'Total', s: 'totalTeks' }, ...(['terpacking', 'qtyPanel', 'qtyNonPanel', 'qty'] as const).map((k, i) => ({ f: `SUM(${'BCDE'[i]}${BARIS_HEADER + 1}:${'BCDE'[i]}${BARIS_HEADER + 12})`, v: totTp(k), s: 'totalAngka' as const }))])
  const iCatatanTp = tp.length + 2
  tp.push([], [{ v: 'Catatan:', s: 'catatanJudul' }],
    [{ v: '* Terpacking (panel) = jumlah panel berstatus Terpacking dengan tanggal packing di tahun ini, termasuk yang WO-nya dari tahun lain. Kolom QTY menjumlahkan unit: QTY Panel + QTY Non panel = Total QTY; Non panel = tipe BUSBAR.', s: 'catatan' }],
    [{ v: '* Angka kartu Terpacking di aplikasi mengikuti pilihan Berdasarkan, jadi bisa berbeda. Angka di sheet ini nilai tetap saat diunduh (bukan rumus).', s: 'catatan' }])

  // 3. Per Proyek
  const perProyek: Sel[][] = [
    [{ v: `Per Proyek ${periode} - berdasarkan ${labelDasar}`, s: 'judul' }],
    [{ v: `Rumus membaca sheet Daftar Panel. ${o.keteranganSaringan}`, s: 'ket' }],
    [],
    ['Nama Proyek', 'Jumlah WO', 'Jumlah panel', 'Total QTY', 'Jumlah cell', 'Kode proyek'].map(h => ({ v: h, s: 'header' })),
  ]
  const tot = { wo: 0, panel: 0, qty: 0, cell: 0 }
  urutProyek.forEach(([kunci, nama]) => {
    const k = kodeProyek.get(kunci)!, isi = o.baris.filter(b => normal(b.proyek || '-') === kunci)
    const js = { wo: new Set(isi.map(b => kodeWoDari(b.noWo)).filter(x => x > 0)).size, panel: isi.length, qty: isi.reduce((x, b) => x + (b.qty ?? 0), 0), cell: isi.reduce((x, b) => x + (b.cell ?? 0), 0) }
    tot.wo += js.wo; tot.panel += js.panel; tot.qty += js.qty; tot.cell += js.cell
    const Q = rng(KOL.kodeProyek), R = rng(KOL.kodeWo)
    perProyek.push([
      { v: nama },
      { f: `SUMPRODUCT((${Q}=${k})*(${R}>0)/COUNTIFS(${Q},${Q},${R},${R}))`, v: js.wo, s: 'angka' },
      { f: `COUNTIFS(${Q},${k})`, v: js.panel, s: 'angka' },
      { f: `SUMIFS(${rng(KOL.qty)},${Q},${k})`, v: js.qty, s: 'angka' },
      { f: `SUMIFS(${rng(KOL.cell)},${Q},${k})`, v: js.cell, s: 'angka' },
      { v: k, s: 'angka' },
    ])
  })
  if (urutProyek.length === 0) perProyek.push([{ v: 'Tidak ada data untuk pilihan ini.' }]) // cegah SUM merujuk dirinya sendiri
  const pAwal = BARIS_HEADER + 1, pAkhir = BARIS_HEADER + Math.max(1, urutProyek.length)
  perProyek.push([{ v: 'Total', s: 'totalTeks' }, ...(['wo', 'panel', 'qty', 'cell'] as const).map((k, i) => ({ f: `SUM(${'BCDE'[i]}${pAwal}:${'BCDE'[i]}${pAkhir})`, v: tot[k], s: 'totalAngka' as const })), { s: 'totalAngka' }])

  // 4. Cell 0 perlu dicek (semua tahun)
  const nol = o.semua.filter(b => b.cell === 0)
  const cellNol: Sel[][] = [
    [{ v: `Panel dengan jumlah cell 0 - perlu dicek (${nol.length} panel, semua tahun)`, s: 'judul' }],
    [{ v: 'Tinjau apakah jumlah cell memang 0 atau belum diisi.', s: 'ket' }],
    [],
    ['No', 'Nomor WO', 'Nama Panel', 'Nama Proyek', 'Tipe Panel', 'Arsip'].map(h => ({ v: h, s: 'header' })),
    ...nol.map((b, i) => [{ v: i + 1 }, { v: b.noWo ? `WO ${b.noWo}` : '-' }, { v: b.nama || '-' }, { v: b.proyek || '-' }, { v: b.tipe || '-' }, { v: b.arsip ? 'Arsip' : '-' }]),
  ]

  const H = BARIS_HEADER - 1 // indeks baris header
  const tetap = (tHeader: number, tKet = T_KET) => ({ 0: T_JUDUL, 1: tKet, [H]: tHeader })
  const lebarR = jumlah(LEBAR.ringkas)
  const tinggiRingkas: Record<number, number> = { ...tetap(T_HEADER, tinggiKetLipat(ringkas[1][0].v as string, lebarR)) }
  const gabungRingkas = ['A2:F2']
  for (let i = iCatatan; i < ringkas.length; i++) { tinggiRingkas[i] = tinggiCatatan(ringkas[i][0].v as string, lebarR); gabungRingkas.push(`A${i + 1}:F${i + 1}`) }
  // K2 (11 Des): keterangan Per Proyek (gabungan A2:F2) dilipat bila tidak muat sebaris di kolom tampak A..E; bila muat tetap
  // gaya & tinggi contoh (ket, 16)
  const lebarP = jumlah(LEBAR.proyek.slice(0, 5)), ketP = perProyek[1][0].v as string
  const lipatP = jmlBaris(ketP, lebarP) > 1
  if (lipatP) perProyek[1][0].s = 'ketLipat'
  const tinggiDaftar: Record<number, number> = n === 0 ? { ...tetap(T_HEADER_DAFTAR), [BARIS_HEADER]: 21 } : tetap(T_HEADER_DAFTAR)
  const lebarTp = jumlah(LEBAR.terpacking)
  const tinggiTp: Record<number, number> = { ...tetap(T_HEADER, tinggiKetLipat(tp[1][0].v as string, lebarTp)) }
  const gabungTp = ['A2:E2']
  for (let i = iCatatanTp; i < tp.length; i++) { tinggiTp[i] = tinggiCatatan(tp[i][0].v as string, lebarTp); gabungTp.push(`A${i + 1}:E${i + 1}`) }
  const sheets: (OpsiSheet & { nama: string; baris: Sel[][] })[] = [
    // AutoFilter: Daftar Panel A..P (Q/R/S kolom bantu tersembunyi), Per Proyek sampai baris proyek terakhir (tanpa Total)
    { nama: 'Daftar Panel', baris: daftar, lebar: LEBAR.daftar, bekuBaris: BARIS_HEADER, bekuKolom: 2, tabelDari: H, tabelSampai: daftar.length, tinggi: tinggiDaftar,
      gabung: n === 0 ? [`A${BARIS_HEADER + 1}:P${BARIS_HEADER + 1}`] : undefined, tab: TAB.daftar, orientasi: 'landscape', filter: { kolom: 16, sampai: akhir }, sembunyi: [17, 18, 19] },
    { nama: 'Ringkasan Bulanan', baris: ringkas, lebar: LEBAR.ringkas, bekuBaris: BARIS_HEADER, tabelDari: H, tabelSampai: BARIS_HEADER + 13, tinggi: tinggiRingkas, gabung: gabungRingkas,
      tab: TAB.ringkas, orientasi: 'portrait' },
    { nama: 'Ringkasan Terpacking', baris: tp, lebar: LEBAR.terpacking, bekuBaris: BARIS_HEADER, tabelDari: H, tabelSampai: BARIS_HEADER + 13, tinggi: tinggiTp, gabung: gabungTp,
      tab: TAB.terpacking, orientasi: 'portrait' },
    { nama: 'Per Proyek', baris: perProyek, lebar: LEBAR.proyek, bekuBaris: BARIS_HEADER, tabelDari: H, tabelSampai: perProyek.length, tinggi: tetap(T_HEADER, lipatP ? tinggiKetLipat(ketP, lebarP) : T_KET), gabung: ['A2:F2'],
      tab: TAB.ringkas, orientasi: 'portrait', filter: { kolom: 6, sampai: pAkhir }, sembunyi: [6] },
    { nama: 'Cell 0 perlu dicek', baris: cellNol, lebar: LEBAR.cellNol, bekuBaris: BARIS_HEADER, tabelDari: H, tabelSampai: cellNol.length, tinggi: tetap(T_HEADER), gabung: ['A2:F2'],
      tab: TAB.cellNol, orientasi: 'portrait', filter: { kolom: 6, sampai: BARIS_HEADER + Math.max(1, nol.length) } },
  ]
  return { sheets }
}

/** definedNames (contoh): _FilterDatabase (wajib ada bila sheet ber-AutoFilter), judul cetak berulang baris header,
 *  area cetak Daftar Panel A..P (kolom bantu tidak ikut tercetak). */
function namaTerdefinisi(sheets: (OpsiSheet & { nama: string; baris: Sel[][] })[]): string {
  const dn: string[] = []
  sheets.forEach((s, i) => {
    const q = `'${s.nama.replace(/'/g, "''")}'`, af = refFilter(s), hdr = s.tabelDari + 1
    if (af) dn.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${esc(`${q}!${absolut(af.a)}:${absolut(af.b)}`)}</definedName>`)
    if (i === 0 && af) dn.push(`<definedName name="_xlnm.Print_Area" localSheetId="${i}">${esc(`${q}!$A$1:${absolut(af.b)}`)}</definedName>`)
    dn.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${esc(`${q}!$${hdr}:$${hdr}`)}</definedName>`)
  })
  return `<definedNames>${dn.join('')}</definedNames>`
}

/** Buat berkas .xlsx (Blob). */
export async function buatExcelRekap(o: OpsiExcelRekap): Promise<Blob> {
  const { default: JSZip } = await import('jszip')
  const { sheets } = susunSheetRekap(o)
  const zip = new JSZip()
  // tanpa entri folder kosong (isi paket sama dgn .xlsx buatan Excel)
  const z = { file: (nama: string, isi: string) => zip.file(nama, isi, { createFolders: false }) }
  z.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`)
  z.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
  z.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.nama)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${namaTerdefinisi(sheets)}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`)
  z.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)
  const gaya = susunGaya()
  z.file('xl/styles.xml', gaya.xml)
  sheets.forEach((s, i) => z.file(`xl/worksheets/sheet${i + 1}.xml`, xmlSheet(s.baris, s, gaya.id)))
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', compression: 'DEFLATE' })
}
