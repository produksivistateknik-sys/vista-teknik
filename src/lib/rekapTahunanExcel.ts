// UNDUH EXCEL REKAP TAHUNAN (9 Des 2026, tahap 3). Berkas .xlsx disusun langsung (OOXML) dgn JSZip yang sudah ada - edisi komunitas
// SheetJS tidak bisa header tebal/freeze. Isi = DATA YANG SEDANG TAMPIL (tahun, dasar, opsi perkiraan, saringan kolom):
//  1. "Daftar Panel"      : satu baris per panel + kolom Tanggal dasar (dipakai rumus sheet lain), Sumber tanggal, penanda.
//  2. "Ringkasan Bulanan" : bulan, jumlah panel (COUNTIFS), total QTY & jumlah cell (SUMIFS) membaca Daftar Panel, baris total.
//  3. "Per Proyek"        : proyek, jumlah WO (unik, SUMPRODUCT/COUNTIFS), panel, QTY, cell, baris total.
//  4. "Cell 0 perlu dicek": daftar panel jumlah cell 0 (semua tahun) utk ditinjau.
// Rumus + nilai hasil hitung tersimpan (tampil di Tampilan Terlindungi/pratinjau); fullCalcOnLoad: Excel menghitung ulang saat dibuka.
import { NAMA_BULAN, DATA_SEJAK, BATAS_INPUT_AWAL, fmtTglRekap, type BarisRekap, type BarisTahun, type DasarRekap } from './rekapTahunan'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // eslint-disable-next-line no-control-regex -- buang karakter kontrol yang tidak sah di XML
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, m => m.length === 2 ? m : '') // surrogate tunggal (emoji terpotong); tanpa lookbehind (Safari lama)
const kolomHuruf = (n: number) => { let s = ''; for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s }
/** "YYYY-MM-DD" -> nomor seri tanggal Excel (sistem 1900). */
const seriTanggal = (t: string) => { const [y, m, d] = t.split('-').map(Number); return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000 }

// Gaya (indeks cellXfs di styles.xml)
const G = { biasa: 0, header: 1, tanggal: 2, judul: 3, kuning: 4, totalAngka: 5, catatan: 6, totalTeks: 7, angka: 8, tanggalKuning: 9 } as const
// (9 Des 2026, tampilan) sel DI DALAM TABEL (header s.d. baris terakhir/total) memakai varian bergaris tipis + rata tengah;
// format angka/tanggal & isian kuning sama dgn gaya asalnya. Judul & catatan di luar tabel tidak berubah.
const KE_TABEL: Record<number, number> = { [G.biasa]: 10, [G.tanggal]: 11, [G.angka]: 12, [G.kuning]: 13, [G.tanggalKuning]: 14 }
type Sel = { v?: string | number | null; f?: string; s?: number }

function xmlSheet(baris: Sel[][], o: { lebar: number[]; bekuBaris?: number; bekuKolom?: number; gabung?: string[]; tabelDari?: number; tabelSampai?: number }): string {
  const dari = o.tabelDari ?? -1, sampai = o.tabelSampai ?? -1, lebarTabel = dari >= 0 ? (baris[dari]?.length ?? 0) : 0
  const rows = baris.map((r0, i) => {
    const diTabel = i >= dari && i < sampai
    // baris tabel dipenuhkan selebar header supaya garis tampil di semua kolom; gaya dipetakan ke varian tabel
    const r = diTabel ? [...r0, ...Array.from({ length: Math.max(0, lebarTabel - r0.length) }, () => ({} as Sel))].map(c => ({ ...c, s: KE_TABEL[c.s ?? G.biasa] ?? c.s })) : r0
    const cells = r.map((c, j) => {
      const ref = `${kolomHuruf(j + 1)}${i + 1}`, s = c.s ? ` s="${c.s}"` : ''
      // rumus + nilai hasil hitung tersimpan (tampil benar juga di Tampilan Terlindungi / pratinjau HP; Excel menghitung ulang saat dibuka)
      if (c.f) return `<c r="${ref}"${s}><f>${esc(c.f)}</f>${typeof c.v === 'number' ? `<v>${c.v}</v>` : ''}</c>`
      if (c.v == null || c.v === '') return c.s ? `<c r="${ref}"${s}/>` : ''
      if (typeof c.v === 'number') return `<c r="${ref}"${s}><v>${c.v}</v></c>`
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`
    }).join('')
    return `<row r="${i + 1}">${cells}</row>`
  }).join('')
  const by = o.bekuBaris || 0, bx = o.bekuKolom || 0
  const pane = by || bx
    ? `<pane${bx ? ` xSplit="${bx}"` : ''}${by ? ` ySplit="${by}"` : ''} topLeftCell="${kolomHuruf(bx + 1)}${by + 1}" activePane="${bx && by ? 'bottomRight' : by ? 'bottomLeft' : 'topRight'}" state="frozen"/>`
    : ''
  const cols = `<cols>${o.lebar.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
  const gabung = o.gabung?.length ? `<mergeCells count="${o.gabung.length}">${o.gabung.map(g => `<mergeCell ref="${g}"/>`).join('')}</mergeCells>` : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${rows}</sheetData>${gabung}</worksheet>`
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="d mmm yyyy"/><numFmt numFmtId="165" formatCode="#,##0"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF475569"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF94A3B8"/></top><bottom style="thin"><color rgb="FF94A3B8"/></bottom><diagonal/></border><border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="15">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1"/>
<xf numFmtId="165" fontId="1" fillId="2" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFill="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="2" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="2" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

export type OpsiExcelRekap = {
  baris: BarisTahun[]        // baris yang sedang tampil (sudah tahun/dasar/opsi/saringan)
  semua: BarisRekap[]        // semua panel (utk sheet "Cell 0 perlu dicek")
  tahun: number; dasar: DasarRekap; sertakanPerkiraan: boolean; keteranganSaringan: string
  diunduhPada: string        // teks waktu unduh (WIB)
}

const KOLOM_DAFTAR = ['No', 'Nomor WO', 'Tanggal WO', 'Keterangan tanggal WO', 'Nama Proyek', 'Nama Panel', 'Tipe Panel', 'QTY', 'Jumlah Cell',
  'Tanggal Selesai', 'Sumber tanggal', 'Durasi (hari)', 'Status', 'Arsip', 'Tanggal dasar', 'Penanda data', 'Kode proyek', 'Kode WO']
const BARIS_HEADER = 4 // judul, keterangan, kosong, header

/** Susun isi (struktur sheet) - dipisah dari zip supaya bisa diuji. */
export function susunSheetRekap(o: OpsiExcelRekap) {
  const labelDasar = o.dasar === 'wo' ? 'Tanggal WO' : 'Tanggal selesai (terpacking)'
  const n = o.baris.length
  const awal = BARIS_HEADER + 1, akhir = BARIS_HEADER + Math.max(1, n)
  const rng = (kol: string) => `'Daftar Panel'!$${kol}$${awal}:$${kol}$${akhir}`
  const KOL = { qty: 'H', cell: 'I', dasar: 'O', kodeProyek: 'Q', kodeWo: 'R' }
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
    [{ v: `Rekap Tahunan Produksi ${o.tahun} - berdasarkan ${labelDasar}`, s: G.judul }],
    [{ v: `Data tercatat sejak ${DATA_SEJAK}. Panel aktif dan arsip digabung. Diunduh ${o.diunduhPada}. ${o.keteranganSaringan}`, s: G.catatan }],
    [],
    KOLOM_DAFTAR.map(h => ({ v: h, s: G.header })),
  ]
  o.baris.forEach((b, i) => {
    const sumber = b.sumberSelesai === 'Pasti' ? 'Pasti (packing_done_at)' : b.perkiraanDipakai ? b.sumberSelesai : ''
    const tglSelesai = b.tglSelesai || (b.perkiraanDipakai ? b.tglPerkiraan : '')
    daftar.push([
      { v: i + 1 }, { v: b.noWo ? `WO ${b.noWo}` : '-' },
      b.tglWo ? { v: seriTanggal(b.tglWo), s: G.tanggal } : { v: '-' },
      { v: b.tglWoTanda === 'tanggal input awal' ? 'Tanggal input awal' : b.tglWoTanda === 'perkiraan' ? 'Perkiraan (dibuat panel)' : '' },
      { v: b.proyek || '-' }, { v: b.nama || '-' }, { v: b.tipe || '-' },
      b.qty == null ? { v: null } : { v: b.qty, s: G.angka },
      b.cell == null ? { v: null } : b.cell === 0 ? { v: 0, s: G.kuning } : { v: b.cell, s: G.angka },
      tglSelesai ? { v: seriTanggal(tglSelesai), s: b.perkiraanDipakai ? G.tanggalKuning : G.tanggal } : { v: '-' },
      { v: sumber }, b.durasiHari == null ? { v: null } : { v: b.durasiHari },
      { v: b.status }, { v: b.arsip ? 'Arsip' : '-' },
      b.tglDasar ? { v: seriTanggal(b.tglDasar), s: G.tanggal } : { v: null },
      { v: b.penanda.join(' · ') },
      { v: kodeProyek.get(normal(b.proyek || '-'))! }, { v: kodeWoDari(b.noWo) },
    ])
  })
  if (n === 0) daftar.push([{ v: 'Tidak ada data untuk pilihan ini.' }])

  // 2. Ringkasan Bulanan (rumus membaca Daftar Panel; bulan menurut kolom Tanggal dasar)
  const ringkas: Sel[][] = [
    [{ v: `Ringkasan Bulanan ${o.tahun} - berdasarkan ${labelDasar}`, s: G.judul }],
    [{ v: `Rumus membaca sheet Daftar Panel (kolom Tanggal dasar). ${o.keteranganSaringan}`, s: G.catatan }],
    [],
    ['Bulan', 'Jumlah panel', 'Total QTY', 'Jumlah cell'].map(h => ({ v: h, s: G.header })),
  ]
  const bulanJs = Array.from({ length: 12 }, () => ({ panel: 0, qty: 0, cell: 0 }))
  for (const b of o.baris) { if (!b.tglDasar.startsWith(String(o.tahun))) continue; const x = bulanJs[Number(b.tglDasar.slice(5, 7)) - 1]; if (!x) continue; x.panel++; x.qty += b.qty ?? 0; x.cell += b.cell ?? 0 }
  for (let m = 1; m <= 12; m++) {
    const dari = `DATE(${o.tahun},${m},1)`, sampai = m === 12 ? `DATE(${o.tahun + 1},1,1)` : `DATE(${o.tahun},${m + 1},1)`
    const syarat = `${rng(KOL.dasar)},">="&${dari},${rng(KOL.dasar)},"<"&${sampai}`
    const bm = bulanJs[m - 1]
    ringkas.push([{ v: NAMA_BULAN[m - 1] }, { f: `COUNTIFS(${syarat})`, v: bm.panel, s: G.angka }, { f: `SUMIFS(${rng(KOL.qty)},${syarat})`, v: bm.qty, s: G.angka }, { f: `SUMIFS(${rng(KOL.cell)},${syarat})`, v: bm.cell, s: G.angka }])
  }
  const totJs = (k: 'panel' | 'qty' | 'cell') => bulanJs.reduce((x, b) => x + b[k], 0)
  ringkas.push([{ v: 'Total', s: G.totalTeks }, ...(['panel', 'qty', 'cell'] as const).map((k, i) => ({ f: `SUM(${'BCD'[i]}${BARIS_HEADER + 1}:${'BCD'[i]}${BARIS_HEADER + 12})`, v: totJs(k), s: G.totalAngka }))])
  const cellKosong = o.baris.filter(b => b.cell == null).length
  const inputAwal = o.baris.filter(b => b.tglWoTanda === 'tanggal input awal').length
  ringkas.push([], [{ v: 'Catatan:', s: G.catatan }],
    [{ v: `* Data tercatat sejak ${DATA_SEJAK}. WO yang ditambahkan sebelum ${fmtTglRekap(BATAS_INPUT_AWAL)} memakai tanggal input awal ke aplikasi, bukan tanggal WO asli (${inputAwal} panel pada data ini).`, s: G.catatan }],
    [{ v: `* Jumlah cell kosong tidak dijumlah dan bukan nol: ${cellKosong} panel datanya belum lengkap. Cell bernilai 0 ditandai kuning (perlu dicek).`, s: G.catatan }],
    [{ v: o.dasar === 'selesai' ? (o.sertakanPerkiraan ? '* Termasuk perkiraan dari tanggal arsip untuk panel diarsipkan tanpa packing (sel tanggal kuning di Daftar Panel).' : '* Panel diarsipkan tanpa packing tidak dihitung (tanpa tanggal packing).') : '* Berdasarkan tanggal WO: semua panel ikut, termasuk diarsipkan tanpa packing.', s: G.catatan }])

  // 3. Per Proyek
  const perProyek: Sel[][] = [
    [{ v: `Per Proyek ${o.tahun} - berdasarkan ${labelDasar}`, s: G.judul }],
    [{ v: `Rumus membaca sheet Daftar Panel. ${o.keteranganSaringan}`, s: G.catatan }],
    [],
    ['Nama Proyek', 'Jumlah WO', 'Jumlah panel', 'Total QTY', 'Jumlah cell', 'Kode proyek'].map(h => ({ v: h, s: G.header })),
  ]
  const tot = { wo: 0, panel: 0, qty: 0, cell: 0 }
  urutProyek.forEach(([kunci, nama]) => {
    const k = kodeProyek.get(kunci)!, isi = o.baris.filter(b => normal(b.proyek || '-') === kunci)
    const js = { wo: new Set(isi.map(b => kodeWoDari(b.noWo)).filter(x => x > 0)).size, panel: isi.length, qty: isi.reduce((x, b) => x + (b.qty ?? 0), 0), cell: isi.reduce((x, b) => x + (b.cell ?? 0), 0) }
    tot.wo += js.wo; tot.panel += js.panel; tot.qty += js.qty; tot.cell += js.cell
    const Q = rng(KOL.kodeProyek), R = rng(KOL.kodeWo)
    perProyek.push([
      { v: nama },
      { f: `SUMPRODUCT((${Q}=${k})*(${R}>0)/COUNTIFS(${Q},${Q},${R},${R}))`, v: js.wo, s: G.angka },
      { f: `COUNTIFS(${Q},${k})`, v: js.panel, s: G.angka },
      { f: `SUMIFS(${rng(KOL.qty)},${Q},${k})`, v: js.qty, s: G.angka },
      { f: `SUMIFS(${rng(KOL.cell)},${Q},${k})`, v: js.cell, s: G.angka },
      { v: k },
    ])
  })
  if (urutProyek.length === 0) perProyek.push([{ v: 'Tidak ada data untuk pilihan ini.' }]) // cegah SUM merujuk dirinya sendiri
  const pAwal = BARIS_HEADER + 1, pAkhir = BARIS_HEADER + Math.max(1, urutProyek.length)
  perProyek.push([{ v: 'Total', s: G.totalTeks }, ...(['wo', 'panel', 'qty', 'cell'] as const).map((k, i) => ({ f: `SUM(${'BCDE'[i]}${pAwal}:${'BCDE'[i]}${pAkhir})`, v: tot[k], s: G.totalAngka }))])

  // 4. Cell 0 perlu dicek (semua tahun)
  const nol = o.semua.filter(b => b.cell === 0)
  const cellNol: Sel[][] = [
    [{ v: `Panel dengan jumlah cell 0 - perlu dicek (${nol.length} panel, semua tahun)`, s: G.judul }],
    [{ v: 'Tinjau apakah jumlah cell memang 0 atau belum diisi.', s: G.catatan }],
    [],
    ['No', 'Nomor WO', 'Nama Panel', 'Nama Proyek', 'Tipe Panel', 'Arsip'].map(h => ({ v: h, s: G.header })),
    ...nol.map((b, i) => [{ v: i + 1 }, { v: b.noWo ? `WO ${b.noWo}` : '-' }, { v: b.nama || '-' }, { v: b.proyek || '-' }, { v: b.tipe || '-' }, { v: b.arsip ? 'Arsip' : '-' }]),
  ]

  return {
    sheets: [
      { nama: 'Daftar Panel', baris: daftar, lebar: [6, 11, 13, 20, 28, 34, 14, 8, 11, 14, 22, 11, 22, 8, 13, 50, 11, 9], bekuBaris: BARIS_HEADER, bekuKolom: 2, tabelDari: BARIS_HEADER - 1, tabelSampai: daftar.length },
      { nama: 'Ringkasan Bulanan', baris: ringkas, lebar: [14, 14, 14, 14], bekuBaris: BARIS_HEADER, tabelDari: BARIS_HEADER - 1, tabelSampai: BARIS_HEADER + 13 },
      { nama: 'Per Proyek', baris: perProyek, lebar: [40, 12, 14, 12, 14, 11], bekuBaris: BARIS_HEADER, tabelDari: BARIS_HEADER - 1, tabelSampai: perProyek.length },
      { nama: 'Cell 0 perlu dicek', baris: cellNol, lebar: [6, 11, 34, 30, 14, 8], bekuBaris: BARIS_HEADER, tabelDari: BARIS_HEADER - 1, tabelSampai: cellNol.length },
    ],
  }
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
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.nama)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`)
  z.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)
  z.file('xl/styles.xml', STYLES)
  sheets.forEach((s, i) => z.file(`xl/worksheets/sheet${i + 1}.xml`, xmlSheet(s.baris, { lebar: s.lebar, bekuBaris: s.bekuBaris, bekuKolom: (s as { bekuKolom?: number }).bekuKolom, tabelDari: s.tabelDari, tabelSampai: s.tabelSampai })))
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', compression: 'DEFLATE' })
}
