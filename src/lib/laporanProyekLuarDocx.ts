// LAPORAN PROYEK LUAR -> WORD (.docx) (24 Okt 2026, keputusan user). Dibuat di browser (pustaka `docx`, dimuat hanya saat
// tombol "Unduh Word" ditekan - lewat import() di bawah, tidak memperbesar bundle utama). Tanpa kop & logo.
// Isi: judul "Laporan Proyek Luar" -> tabel informasi (proyek/lokasi, rentang tanggal kerja, status, pelapor/divisi) ->
// bagian PER TANGGAL KERJA. Baris foto tidak terpotong antar halaman (cantSplit).
// Foto: urut waktu unggah, dikecilkan (sisi terpanjang 1280 px, JPEG 0,8) paralel 3; gagal dimuat -> tulisan
// "Foto N tidak dapat dimuat" (dokumen tetap jadi). Video tidak dimasukkan. Hanya membaca data (tanpa tulis DB).
// (25 Okt 2026, multi-hari) satu record = satu ENTRI hari (proyek_luar_entri); baris "Lokasi" dari proyek_luar.lokasi.
// (2 Des 2026, kalimat berfoto Tahap 4, keputusan user) per tanggal: "Catatan Pekerjaan" per pelapor = kalimat bernomor, TIAP
// kalimat langsung diikuti fotonya (2 per baris); foto yang belum dikaitkan ke kalimat = "Foto lainnya" di akhir tanggal.
// Nomor "Foto N" berlanjut sepanjang tanggal (mulai 1 di tiap tanggal). Entri tanpa kalimat (data lama tak terduga) -> baris
// catatan seperti dulu + semua fotonya di "Foto Dokumentasi". Foto ikut = fotoDipilih (awal: yang tidak keluar_word).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { poinCatatanPL } from './proyekLuarPantau'
import { kalimatEntriPL, kelompokFotoPL, teksKalimatTampil, type KalimatPL, type FotoKalimatPL } from './proyekLuarKalimat'

export type FotoPL = FotoKalimatPL
// Satu RecordPL = satu ENTRI hari (multi-hari, 25 Okt 2026): nama/lokasi/status dari proyeknya, sisanya dari entri.
// kalimat = kalimat aktif entri itu (proyek_luar_kalimat); kosong/undefined = pakai catatan (data lama).
export type RecordPL = { id: number; proyek_id?: number; nama_lokasi: string; lokasi?: string | null; tanggal: string; catatan: string | null; status: string; operator_nama: string; divisi: string; foto: FotoPL[]; kalimat?: KalimatPL[] }

const SISI_MAKS = 1280
const LEBAR_FOTO_PX = 300 // lebar gambar di sel tabel (2 kolom A4 berbatas 2 cm)
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
export const tglPanjang = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); return Number.isNaN(d.getTime()) ? iso : `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}` }
const tglPendek = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); return Number.isNaN(d.getTime()) ? iso : `${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}` }
export const isVideo = (f: FotoPL) => String(f?.mime || '').startsWith('video/') || /\.(mp4|mov|webm|m4v)(\?|$)/i.test(String(f?.url || ''))
export const urutFoto = (fs: FotoPL[] | null | undefined) => [...(Array.isArray(fs) ? fs : [])].filter((f) => f?.url && !isVideo(f)).sort((a, b) => String(a.uploaded_at || '').localeCompare(String(b.uploaded_at || '')))
/** Foto yang ikut Word secara bawaan = tidak dikeluarkan admin (keluar_word tersimpan). */
export const ikutWordAwal = (f: FotoPL) => !f.keluar_word

// Nama mirip utk pilihan awal record yang digabung (admin tetap bisa mencentang/melepas): huruf kecil, hanya huruf+angka.
export const kunciNama = (s: string) => String(s || '').toLowerCase().replace(/tenis/g, 'tennis').replace(/[^a-z0-9]/g, '')
// "mengandung" hanya bila nama terpendek >= 6 huruf ("tas" tidak ikut mencocokkan "Test Proyek TAS")
export const namaMirip = (a: string, b: string) => { const x = kunciNama(a), y = kunciNama(b); return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 6 && (x.includes(y) || y.includes(x)))) }

// Unduh + kecilkan satu foto -> {data, w, h} JPEG. cache no-store: cache <img> lama tanpa header CORS bisa membuat fetch gagal.
async function siapkanFoto(url: string): Promise<{ data: ArrayBuffer; w: number; h: number }> {
  const res = await fetch(url, { cache: 'no-store', mode: 'cors' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const blob = await res.blob()
  const bmp = await createImageBitmap(blob)
  try {
    const s = Math.min(1, SISI_MAKS / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s))
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h
    const ctx = cv.getContext('2d'); if (!ctx) throw new Error('canvas tidak tersedia')
    ctx.drawImage(bmp, 0, 0, w, h)
    const jpg: Blob = await new Promise((ok, gagal) => cv.toBlob((b) => (b ? ok(b) : gagal(new Error('gagal mengubah ke JPEG'))), 'image/jpeg', 0.8))
    cv.width = cv.height = 0
    return { data: await jpg.arrayBuffer(), w, h }
  } finally { bmp.close?.() }
}

/** Susunan satu tanggal (tanpa docx - bisa diuji): bagian per pelapor berisi kalimat + fotonya, lalu foto lainnya. */
export type BagianTanggalPL = {
  tanggal: string
  pelapor: { record: RecordPL; kalimat: { teks: string; foto: FotoPL[] }[]; barisLama: string[] | null }[]
  lainnya: FotoPL[]
  judulLainnya: 'Foto lainnya' | 'Foto Dokumentasi'
}
export function susunTanggalPL(recTgl: RecordPL[], fotoDipilih: Set<string>): BagianTanggalPL {
  const ikut = (fs: FotoPL[] | undefined) => urutFoto(fs).filter((f) => fotoDipilih.has(f.url))
  const lainnya: FotoPL[] = []
  let adaKalimat = false
  const pelapor = recTgl.map((r) => {
    const ks = kalimatEntriPL(r.kalimat, r.id)
    if (!ks.length) { lainnya.push(...ikut(r.foto)); return { record: r, kalimat: [], barisLama: poinCatatanPL(r.catatan) } }
    adaKalimat = true
    const { perKalimat, lainnya: lain } = kelompokFotoPL(r.foto, ks)
    lainnya.push(...ikut(lain))
    return { record: r, kalimat: ks.map((k) => ({ teks: teksKalimatTampil(k.teks), foto: ikut(perKalimat.get(k.id)) })), barisLama: null }
  })
  lainnya.sort((a, b) => String(a.uploaded_at || '').localeCompare(String(b.uploaded_at || '')))
  return { tanggal: recTgl[0]?.tanggal || '', pelapor, lainnya, judulLainnya: adaKalimat ? 'Foto lainnya' : 'Foto Dokumentasi' }
}

export async function buatDocxProyekLuar(o: {
  judulProyek: string
  records: RecordPL[]
  fotoDipilih: Set<string> // url foto yang ikut
  onProgres?: (selesai: number, total: number) => void
  siapkan?: (url: string) => Promise<{ data: ArrayBuffer; w: number; h: number }> // (uji) pengganti pemuat foto browser
}): Promise<Blob> {
  const D = await import('docx')
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ImageRun, AlignmentType, HeadingLevel, BorderStyle } = D
  const muatFoto = o.siapkan || siapkanFoto
  const recs = [...o.records].sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.id - b.id)
  const tglList = [...new Set(recs.map((r) => r.tanggal))]
  const pelaporSemua = [...new Set(recs.map((r) => `${r.operator_nama} (${labelDivisiPL(r.divisi)})`))]
  const namaProyek = [...new Set(recs.map((r) => r.nama_lokasi.trim()))]
  const lokasi = [...new Set(recs.map((r) => String(r.lokasi || r.nama_lokasi).trim()))]
  const status = recs.some((r) => r.status === 'berlangsung') ? 'Berlangsung' : 'Selesai'
  const rentang = tglList.length ? (tglList.length === 1 ? tglPendek(tglList[0]) : `${tglPendek(tglList[0])} – ${tglPendek(tglList[tglList.length - 1])}`) : '-'
  const totalFoto = recs.reduce((n, r) => n + urutFoto(r.foto).filter((f) => o.fotoDipilih.has(f.url)).length, 0)
  let selesai = 0

  const tanpaGaris = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
  const garisTipis = { style: BorderStyle.SINGLE, size: 4, color: 'BFC5CE' }
  const sel = (teks: string, tebal = false, lebar = 30) => new TableCell({
    width: { size: lebar, type: WidthType.PERCENTAGE }, borders: { top: garisTipis, bottom: garisTipis, left: garisTipis, right: garisTipis },
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: teks.split('\n').map((t) => new Paragraph({ children: [new TextRun({ text: t, bold: tebal })] })),
  })
  const infoBaris = (k: string, v: string) => new TableRow({ cantSplit: true, children: [sel(k, true, 30), sel(v, false, 70)] })
  const isi: any[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: 'Laporan Proyek Luar' })] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        infoBaris('Proyek', o.judulProyek.trim() || namaProyek[0] || '-'),
        infoBaris('Lokasi', lokasi.join('\n')),
        ...(namaProyek.length > 1 ? [infoBaris('Nama di laporan', namaProyek.join('\n'))] : []),
        infoBaris('Tanggal kerja', `${rentang} (${tglList.length} hari)`),
        infoBaris('Status', status),
        infoBaris('Pelapor / divisi', pelaporSemua.join('\n')),
      ],
    }),
  ]

  // grid 2 kolom; nomor Foto N berlanjut (mulai = nomor foto pertama grup ini). Unduh + kecilkan PARALEL terbatas (3).
  const gridFoto = async (fotos: FotoPL[], mulai: number, tgl: string) => {
    const siap: ({ data: ArrayBuffer; w: number; h: number } | Error)[] = new Array(fotos.length)
    let berikut = 0
    await Promise.all(Array.from({ length: Math.min(3, fotos.length) }, async () => {
      while (berikut < fotos.length) {
        const i = berikut++
        try { siap[i] = await muatFoto(fotos[i].url) } catch (e: any) { siap[i] = e instanceof Error ? e : new Error(String(e)) }
        selesai++; o.onProgres?.(selesai, totalFoto)
      }
    }))
    const selFoto: any[] = []
    for (let i = 0; i < fotos.length; i++) {
      const no = mulai + i
      let anak: any[]
      try {
        const g = siap[i]; if (g instanceof Error) throw g
        const tinggi = Math.round((LEBAR_FOTO_PX * g.h) / g.w)
        anak = [new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: 'jpg', data: g.data, transformation: { width: LEBAR_FOTO_PX, height: tinggi } })] })]
      } catch (e) {
        console.error(`[Word Proyek Luar] foto ${no} (${tgl}) gagal dimuat:`, e)
        anak = [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `Foto ${no} tidak dapat dimuat`, italics: true, color: 'B91C1C' })] })]
      }
      anak.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text: `Foto ${no}`, size: 18, color: '475569' })] }))
      selFoto.push(new TableCell({ width: { size: 50, type: WidthType.PERCENTAGE }, borders: { top: tanpaGaris, bottom: tanpaGaris, left: tanpaGaris, right: tanpaGaris }, margins: { top: 80, bottom: 80, left: 80, right: 80 }, children: anak }))
    }
    if (selFoto.length % 2) selFoto.push(new TableCell({ width: { size: 50, type: WidthType.PERCENTAGE }, borders: { top: tanpaGaris, bottom: tanpaGaris, left: tanpaGaris, right: tanpaGaris }, children: [new Paragraph('')] }))
    const rows: any[] = []
    for (let i = 0; i < selFoto.length; i += 2) rows.push(new TableRow({ cantSplit: true, children: [selFoto[i], selFoto[i + 1]] }))
    return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows })
  }

  for (const tgl of tglList) {
    const recTgl = recs.filter((r) => r.tanggal === tgl)
    const b = susunTanggalPL(recTgl, o.fotoDipilih)
    let noFoto = 1
    isi.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360 }, keepNext: true, children: [new TextRun({ text: tglPanjang(tgl) })] }))
    for (const pl of b.pelapor) {
      const r = pl.record
      isi.push(new Paragraph({ heading: HeadingLevel.HEADING_2, keepNext: true, children: [new TextRun({ text: recTgl.length > 1 ? `Catatan Pekerjaan – ${r.operator_nama} (${labelDivisiPL(r.divisi)})` : 'Catatan Pekerjaan' })] }))
      if (recTgl.length === 1) isi.push(new Paragraph({ keepNext: true, children: [new TextRun({ text: `Pelapor: ${r.operator_nama} (${labelDivisiPL(r.divisi)})`, italics: true, color: '64748B', size: 18 })] }))
      if (pl.barisLama) {   // entri tanpa kalimat: baris catatan seperti dulu (nomor ketikan operator dibuang)
        if (!pl.barisLama.length) isi.push(new Paragraph({ children: [new TextRun({ text: '(tidak ada catatan)', italics: true, color: '94A3B8' })] }))
        else pl.barisLama.forEach((t) => isi.push(new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: t })] })))
        continue
      }
      for (let i = 0; i < pl.kalimat.length; i++) {
        const k = pl.kalimat[i]
        isi.push(new Paragraph({ spacing: { before: 120, after: 60 }, keepNext: k.foto.length > 0, indent: { left: 360, hanging: 360 },
          children: [new TextRun({ text: `${i + 1}.\t`, bold: true }), new TextRun({ text: k.teks })] }))
        if (k.foto.length) { isi.push(await gridFoto(k.foto, noFoto, tgl)); noFoto += k.foto.length }
      }
    }
    if (b.lainnya.length) {
      isi.push(new Paragraph({ heading: HeadingLevel.HEADING_2, keepNext: true, children: [new TextRun({ text: b.judulLainnya })] }))
      isi.push(await gridFoto(b.lainnya, noFoto, tgl))
    }
  }

  const doc = new Document({
    creator: 'Vista Teknik ERP', title: `Laporan Proyek Luar - ${o.judulProyek}`,
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    sections: [{ properties: { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children: isi }],
  })
  return Packer.toBlob(doc)
}

const LABEL_DIV: Record<string, string> = { qc: 'QC', assembling: 'Assembling', wiring_ctrl: 'Wiring Control', wiring_pwr: 'Wiring Power', mekanik: 'Mekanik', painting: 'Painting' }
export const labelDivisiPL = (d: string) => LABEL_DIV[d] || d || '-'
export const namaBerkasPL = (judul: string, records: RecordPL[]) => {
  const t = [...records.map((r) => r.tanggal)].sort()
  const aman = (judul || 'Proyek Luar').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  return `Laporan Proyek Luar - ${aman}${t.length ? ` (${t[0]}${t.length > 1 && t[t.length - 1] !== t[0] ? ` sd ${t[t.length - 1]}` : ''})` : ''}.docx`
}
