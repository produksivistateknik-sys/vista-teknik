// EKSPOR EXCEL PROCESS TIME PER JENIS PANEL (30 Des 2026). Database > Kapasitas Pekerjaan > Process Time, tombol "Export Excel".
// Pola SAMA dgn lib/rekapTahunanExcel.ts: .xlsx disusun langsung (OOXML) dgn JSZip yang sudah ada - edisi komunitas SheetJS tidak
// bisa menulis warna/freeze. Gaya (warna header #1E3A5F, belang #F4F7FB, garis #D5DCE6, font Calibri) disalin dari berkas itu.
// Isi = SELURUH data jenis panel aktif (kombinasi komponen x proses = susunKomboProcessTime, helper yang sama dgn layar), dimuat
// ulang lewat loader layar sesaat sebelum ekspor; tidak ikut kotak cari / filter pekerjaan.
//   1. "Process Time"        : satu baris per baris BOM (kode ganda tetap terpisah) x proses (menit/pcs, format 0.0#) + Total mnt/pcs
//                             = IF(COUNT(..)=0,"",SUM(..)) per baris (semua proses kosong -> Total kosong).
//   2. "Data"                : format panjang, SEMUA baris komponen x proses seperti layar (tanpa hapus duplikat), AutoFilter.
//   3. "Ringkasan per Proses": Jumlah Komponen (COUNTIFS menit > 0), Total (SUMIFS), Rata-rata (Total / Jumlah) - membaca sheet Data.
// SEL KOSONG: kombinasi tanpa baris fcs_process_time, menit 0, atau proses tidak relevan -> sel KOSONG (bukan 0; keputusan user).
// susunWorkbookProcessTime = fungsi MURNI (data -> model workbook, diuji scripts/uji-excel-process-time.mjs); buatBerkasProcessTime
// menulis model itu ke .xlsx.

export type KomboProcessTime = { kode_komponen: string; nama_komponen: string; tipe_panel: string; wp: string; jenis_pekerjaan: string; menit_per_pcs: number | string | null; id?: number | null; bom_id?: number | string | null }
export type InputProcessTime = { jenis: string; combos: KomboProcessTime[]; prosesUrut: readonly string[]; waktuMs: number }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // eslint-disable-next-line no-control-regex -- buang karakter kontrol yang tidak sah di XML
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
  .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, m => m.length === 2 ? m : '')
export const kolomHuruf = (n: number) => { let s = ''; for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s }
const WIB_MS = 7 * 3600 * 1000 // sama dgn lib/tanggalWib.ts (UTC+7 tanpa DST)
const partWib = (ms: number) => { const d = new Date(ms + WIB_MS); return { tgl: d.toISOString().slice(0, 10), jam: d.toISOString().slice(11, 16) } }

/** Menit/pcs yang DITULIS ke Excel: angka > 0 saja; selain itu null (sel kosong). */
export function nilaiMenit(k: Pick<KomboProcessTime, 'menit_per_pcs'>): number | null {
  const n = typeof k.menit_per_pcs === 'number' ? k.menit_per_pcs : Number(k.menit_per_pcs)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Nama berkas: ProcessTime_<JENIS>_<yyyy-mm-dd WIB>.xlsx (karakter terlarang nama berkas diganti _). */
export function namaBerkasProcessTime(jenis: string, waktuMs: number): string {
  const aman = (jenis || 'TANPA_JENIS').trim().replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '') || 'TANPA_JENIS'
  return `ProcessTime_${aman}_${partWib(waktuMs).tgl}.xlsx`
}

// ── GAYA ──
const FONT = {
  biasa: '<sz val="11"/><name val="Calibri"/>',
  judul: '<b/><sz val="16"/><color rgb="FF1E3A5F"/><name val="Calibri"/>',
  ket: '<i/><sz val="10"/><color rgb="FF475569"/><name val="Calibri"/>',
  header: '<b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/>',
  kode: '<b/><sz val="11"/><color rgb="FF1E40AF"/><name val="Calibri"/>',
  total: '<b/><sz val="11"/><color rgb="FF1E3A5F"/><name val="Calibri"/>',
}
const ISI = { header: 'FF1E3A5F', belang: 'FFF4F7FB', total: 'FFE8EEF7' }
const GARIS_TIPIS = '<color rgb="FFD5DCE6"/>'
const GARIS_TABEL = `<border><left style="thin">${GARIS_TIPIS}</left><right style="thin">${GARIS_TIPIS}</right><top style="thin">${GARIS_TIPIS}</top><bottom style="thin">${GARIS_TIPIS}</bottom><diagonal/></border>`
const FMT_SATU_DESIMAL = 164 /* 0.0# (4 -> 4.0, 1.25 -> 1.25) */, FMT_BULAT = 1 /* 0 bawaan Excel */
type DefGaya = { font?: keyof typeof FONT; isi?: keyof typeof ISI; garis?: boolean; fmt?: number; rata?: 'tengah' | 'kiri' | 'kanan' }
const DEF_GAYA = {
  biasa: {}, judul: { font: 'judul' }, ket: { font: 'ket' },
  header: { font: 'header', isi: 'header', garis: true, rata: 'tengah' },
  teks: { garis: true, rata: 'kiri' }, kode: { font: 'kode', garis: true, rata: 'kiri' },
  angka: { garis: true, rata: 'kanan', fmt: FMT_SATU_DESIMAL }, bulat: { garis: true, rata: 'kanan', fmt: FMT_BULAT },
  total: { font: 'total', isi: 'total', garis: true, rata: 'kanan', fmt: FMT_SATU_DESIMAL },
  teksBelang: { garis: true, rata: 'kiri', isi: 'belang' }, kodeBelang: { font: 'kode', garis: true, rata: 'kiri', isi: 'belang' },
  angkaBelang: { garis: true, rata: 'kanan', fmt: FMT_SATU_DESIMAL, isi: 'belang' }, bulatBelang: { garis: true, rata: 'kanan', fmt: FMT_BULAT, isi: 'belang' },
} satisfies Record<string, DefGaya>
export type NamaGaya = keyof typeof DEF_GAYA
const KE_BELANG: Partial<Record<NamaGaya, NamaGaya>> = { teks: 'teksBelang', kode: 'kodeBelang', angka: 'angkaBelang', bulat: 'bulatBelang' }

function susunGaya(): { xml: string; id: Record<NamaGaya, number> } {
  const fonts: string[] = [], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'], xfs: string[] = []
  const idx = (daftar: string[], x: string) => { const i = daftar.indexOf(x); return i >= 0 ? i : daftar.push(x) - 1 }
  const id = {} as Record<NamaGaya, number>
  for (const [nama, g] of Object.entries(DEF_GAYA) as [NamaGaya, DefGaya][]) {
    const fontId = idx(fonts, `<font>${FONT[g.font ?? 'biasa']}</font>`)
    const fillId = g.isi ? idx(fills, `<fill><patternFill patternType="solid"><fgColor rgb="${ISI[g.isi]}"/><bgColor indexed="64"/></patternFill></fill>`) : 0
    const borderId = g.garis ? idx(borders, GARIS_TABEL) : 0
    const rata = g.rata === 'tengah' ? '<alignment horizontal="center" vertical="center" wrapText="1"/>' : g.rata === 'kanan' ? '<alignment horizontal="right" vertical="center"/>' : g.rata === 'kiri' ? '<alignment horizontal="left" vertical="center"/>' : ''
    const terap = `${g.fmt ? ' applyNumberFormat="1"' : ''}${fontId ? ' applyFont="1"' : ''}${fillId ? ' applyFill="1"' : ''}${borderId ? ' applyBorder="1"' : ''}${rata ? ' applyAlignment="1"' : ''}`
    id[nama] = xfs.push(`<xf numFmtId="${g.fmt ?? 0}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"${terap}${rata ? `>${rata}</xf>` : '/>'}`) - 1
  }
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="${FMT_SATU_DESIMAL}" formatCode="0.0#"/></numFmts><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  return { xml, id }
}

// ── MODEL WORKBOOK ──
export type Sel = { v?: string | number | null; f?: string; s?: NamaGaya }
export type SheetProcessTime = {
  nama: string; baris: Sel[][]; lebar: number[]
  tabelDari: number                 // indeks baris header tabel (baris data sesudahnya ber-belang)
  bekuBaris: number; bekuKolom: number
  filter?: string                   // rentang AutoFilter, mis. A1:F120
}
export type WorkbookProcessTime = { sheets: SheetProcessTime[]; jumlahKomponen: number; jumlahBarisProses: number; proses: string[] }

const BARIS_HEADER_PT = 4 // judul, keterangan, kosong, header
/** Lebar kolom sesuai isi terpanjang (teks; angka dihitung 7), batas 8..60. */
function lebarSesuaiIsi(baris: Sel[][], dari: number, kolom: number): number[] {
  return Array.from({ length: kolom }, (_, j) => {
    let n = 0
    for (let i = dari; i < baris.length; i++) {
      const c = baris[i][j]
      if (!c) continue
      n = Math.max(n, typeof c.v === 'string' ? [...c.v].length : c.v != null || c.f ? 7 : 0)
    }
    return Math.min(60, Math.max(8, n + 2))
  })
}

/** Kombinasi komponen x proses yang tampil di layar Process Time - SATU sumber utk layar (useMemo combosList) & ekspor
 *  (CLAUDE.md B.1). Satu entri per baris bom_master x proses relevan; menit dari baris fcs_process_time pertama yang cocok
 *  (kode+tipe+proses), 0 bila belum ada. `relevan` = isKomponenRelevant (disuntikkan supaya fungsi ini tetap murni). */
export type BarisBomPT = { id?: number | string | null; kode_komponen: string; nama_komponen: string; tipe_panel: string; wp: string }
export type BarisProcessTimeDb = { id: number; kode_komponen: string; tipe_panel: string; jenis_pekerjaan: string; menit_per_pcs: number | string | null }
export function susunKomboProcessTime(bomList: BarisBomPT[], processList: BarisProcessTimeDb[], prosesUrut: readonly string[], relevan: (kode: string, tipe: string, proses: string) => boolean): KomboProcessTime[] {
  const combos: KomboProcessTime[] = []
  ;(bomList || []).forEach((b, i) => {
    prosesUrut.forEach((proses: string) => {
      if (!relevan(b.kode_komponen, b.tipe_panel, proses)) return
      const existing = (processList || []).find((p) => p.kode_komponen === b.kode_komponen && p.tipe_panel === b.tipe_panel && p.jenis_pekerjaan === proses)
      combos.push({
        id: existing ? existing.id : null,
        kode_komponen: b.kode_komponen,
        nama_komponen: b.nama_komponen,
        tipe_panel: b.tipe_panel,
        wp: b.wp,
        jenis_pekerjaan: proses,
        menit_per_pcs: existing ? Number(existing.menit_per_pcs) : 0,
        bom_id: b.id ?? `#${i}`,
      })
    })
  })
  return combos
}

/** FUNGSI MURNI: data layar Process Time (satu jenis panel) -> model workbook 3 sheet. */
export function susunWorkbookProcessTime(o: InputProcessTime): WorkbookProcessTime {
  const combos = (o.combos || []).filter(k => k && k.tipe_panel === o.jenis)
  // Baris sheet Process Time = satu per baris BOM (kode ganda di BOM TIDAK digabung - tampil sebagai baris terpisah, sama dgn layar);
  // urutan kemunculan (= urutan Master BOM di layar). Proses: urutan layar, hanya yang punya kombinasi (layar menyembunyikan grup kosong).
  const barisKomp: { kunci: string; kode: string; nama: string; wp: string }[] = [], posBaris = new Map<string, number>()
  const nilai = new Map<string, number | null>()
  combos.forEach((k) => {
    const kunciBaris = k.bom_id != null ? `b${k.bom_id}` : `k${k.kode_komponen}\u0000${k.wp ?? ''}\u0000${k.nama_komponen ?? ''}`
    if (!posBaris.has(kunciBaris)) { posBaris.set(kunciBaris, barisKomp.length); barisKomp.push({ kunci: kunciBaris, kode: k.kode_komponen, nama: k.nama_komponen ?? '', wp: k.wp ?? '' }) }
    const kunci = `${kunciBaris}\u0000${k.jenis_pekerjaan}`
    if (!nilai.has(kunci)) nilai.set(kunci, nilaiMenit(k))
  })
  const jumlahKomponen = new Set(combos.map(k => k.kode_komponen)).size // komponen unik (kode)
  const ada = new Set(combos.map(k => k.jenis_pekerjaan))
  const proses = [...(o.prosesUrut || []).filter(p => ada.has(p)), ...[...ada].filter(p => !(o.prosesUrut || []).includes(p))]
  const { tgl, jam } = partWib(o.waktuMs)
  const [y, m, d] = tgl.split('-')

  // 1. Process Time
  const kolTotal = 3 + proses.length + 1, hurufAwal = kolomHuruf(4), hurufAkhir = kolomHuruf(3 + proses.length)
  const pt: Sel[][] = [
    [{ v: `PROCESS TIME - ${o.jenis}`, s: 'judul' }],
    [{ v: `Diekspor: ${d}/${m}/${y} ${jam} WIB | ${jumlahKomponen} komponen | ${combos.length} baris proses`, s: 'ket' }],
    [],
    [{ v: 'Kode', s: 'header' }, { v: 'Nama Komponen', s: 'header' }, { v: 'WP', s: 'header' }, ...proses.map(p => ({ v: p, s: 'header' as NamaGaya })), { v: 'Total mnt/pcs', s: 'header' }],
  ]
  barisKomp.forEach((kp, i) => {
    const r = BARIS_HEADER_PT + i + 1
    const angka = proses.map(p => nilai.get(`${kp.kunci}\u0000${p}`) ?? null)
    const terisi = angka.filter((x): x is number => x != null)
    const jumlah = terisi.reduce((a, x) => a + x, 0)
    const rentang = `${hurufAwal}${r}:${hurufAkhir}${r}`
    pt.push([
      { v: kp.kode, s: 'kode' }, { v: kp.nama, s: 'teks' }, { v: kp.wp, s: 'teks' },
      ...angka.map(x => ({ v: x, s: 'angka' as NamaGaya })),
      // semua proses kosong -> Total kosong (bukan 0)
      proses.length ? { f: `IF(COUNT(${rentang})=0,"",SUM(${rentang}))`, v: terisi.length ? Math.round(jumlah * 1e9) / 1e9 : null, s: 'total' } : { v: null, s: 'total' },
    ])
  })
  const lebarPt = lebarSesuaiIsi(pt, BARIS_HEADER_PT - 1, kolTotal).map((w, j) => j >= 3 ? Math.max(w, 10) : w)

  // 2. Data: SEMUA baris seperti layar (per proses urutan layar, lalu urutan kombinasi), tanpa menghapus duplikat
  const data: Sel[][] = [['Jenis Panel', 'Proses', 'Kode', 'Nama Komponen', 'WP', 'Menit/Pcs'].map(v => ({ v, s: 'header' as NamaGaya }))]
  for (const p of proses) for (const k of combos) {
    if (k.jenis_pekerjaan !== p) continue
    data.push([{ v: o.jenis, s: 'teks' }, { v: p, s: 'teks' }, { v: k.kode_komponen, s: 'kode' }, { v: k.nama_komponen ?? '', s: 'teks' }, { v: k.wp ?? '', s: 'teks' }, { v: nilaiMenit(k), s: 'angka' }])
  }
  const akhirData = Math.max(2, data.length)

  // 3. Ringkasan per Proses (rumus membaca sheet Data; nilai hasil hitung ikut disimpan utk pratinjau)
  const rk: Sel[][] = [['Proses', 'Jumlah Komponen', 'Total Menit/Pcs', 'Rata-rata Menit/Pcs'].map(v => ({ v, s: 'header' as NamaGaya }))]
  const rP = `Data!$B$2:$B$${akhirData}`, rM = `Data!$F$2:$F$${akhirData}`
  proses.forEach((p, i) => {
    const r = i + 2
    const isi = data.slice(1).filter(b => b[1].v === p).map(b => b[5].v).filter((x): x is number => typeof x === 'number' && x > 0)
    const jml = isi.length, tot = Math.round(isi.reduce((a, x) => a + x, 0) * 1e9) / 1e9
    rk.push([
      { v: p, s: 'teks' },
      { f: `COUNTIFS(${rP},A${r},${rM},">0")`, v: jml, s: 'bulat' },
      { f: `SUMIFS(${rM},${rP},A${r})`, v: tot, s: 'angka' },
      { f: `IF(B${r}=0,"",C${r}/B${r})`, v: jml ? Math.round(tot / jml * 1e9) / 1e9 : null, s: 'angka' },
    ])
  })

  return {
    jumlahKomponen, jumlahBarisProses: combos.length, proses,
    sheets: [
      { nama: 'Process Time', baris: pt, lebar: lebarPt, tabelDari: BARIS_HEADER_PT - 1, bekuBaris: BARIS_HEADER_PT, bekuKolom: 2 },
      { nama: 'Data', baris: data, lebar: lebarSesuaiIsi(data, 0, 6), tabelDari: 0, bekuBaris: 1, bekuKolom: 0, filter: `A1:F${Math.max(1, data.length)}` },
      { nama: 'Ringkasan per Proses', baris: rk, lebar: lebarSesuaiIsi(rk, 0, 4), tabelDari: 0, bekuBaris: 1, bekuKolom: 0 },
    ],
  }
}

// ── PENULIS .xlsx ──
/** Satu sheet -> XML. Urutan elemen sesuai skema: dimension > sheetViews > sheetFormatPr > cols > sheetData > autoFilter > pageMargins. */
export function xmlSheetProcessTime(sh: SheetProcessTime, gaya: Record<NamaGaya, number>): string {
  let kolomMaks = 1
  const rows = sh.baris.map((r0, i) => {
    const belang = i > sh.tabelDari && (i - sh.tabelDari) % 2 === 0
    const cells = r0.map((c, j) => {
      const nm: NamaGaya | undefined = c.s && belang ? KE_BELANG[c.s] ?? c.s : c.s
      const ref = `${kolomHuruf(j + 1)}${i + 1}`, s = nm ? ` s="${gaya[nm]}"` : ''
      if (c.f) return `<c r="${ref}"${s}><f>${esc(c.f)}</f>${typeof c.v === 'number' ? `<v>${c.v}</v>` : ''}</c>`
      if (c.v == null || c.v === '') return s ? `<c r="${ref}"${s}/>` : ''
      if (typeof c.v === 'number') return `<c r="${ref}"${s}><v>${c.v}</v></c>`
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`
    }).join('')
    if (!cells) return ''
    kolomMaks = Math.max(kolomMaks, r0.length)
    return `<row r="${i + 1}">${cells}</row>`
  }).join('')
  const by = sh.bekuBaris, bx = sh.bekuKolom
  const pane = by || bx
    ? `<pane${bx ? ` xSplit="${bx}"` : ''}${by ? ` ySplit="${by}"` : ''} topLeftCell="${kolomHuruf(bx + 1)}${by + 1}" activePane="${bx && by ? 'bottomRight' : by ? 'bottomLeft' : 'topRight'}" state="frozen"/>`
    : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:${kolomHuruf(kolomMaks)}${Math.max(1, sh.baris.length)}"/><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr baseColWidth="8" defaultRowHeight="15"/><cols>${sh.lebar.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${sh.filter ? `<autoFilter ref="${sh.filter}"/>` : ''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.5" footer="0.5"/></worksheet>`
}

/** Tulis model workbook ke .xlsx (Blob utk browser, Uint8Array utk uji). */
export async function buatBerkasProcessTime(wb: WorkbookProcessTime, tipe: 'blob'): Promise<Blob>
export async function buatBerkasProcessTime(wb: WorkbookProcessTime, tipe: 'uint8array'): Promise<Uint8Array>
export async function buatBerkasProcessTime(wb: WorkbookProcessTime, tipe: 'blob' | 'uint8array'): Promise<Blob | Uint8Array> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const z = (nama: string, isi: string) => zip.file(nama, isi, { createFolders: false })
  const sh = wb.sheets
  z('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sh.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`)
  z('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
  // _FilterDatabase wajib ada utk sheet ber-AutoFilter (sama dgn rekapTahunanExcel)
  const dn = sh.map((s, i) => s.filter ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${esc(`'${s.nama.replace(/'/g, "''")}'!${s.filter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}`)}</definedName>` : '').join('')
  z('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${sh.map((s, i) => `<sheet name="${esc(s.nama)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${dn ? `<definedNames>${dn}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`)
  z('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sh.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sh.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)
  const gaya = susunGaya()
  z('xl/styles.xml', gaya.xml)
  sh.forEach((s, i) => z(`xl/worksheets/sheet${i + 1}.xml`, xmlSheetProcessTime(s, gaya.id)))
  return tipe === 'blob'
    ? zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', compression: 'DEFLATE' })
    : zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
