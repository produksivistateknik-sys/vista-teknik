// REKAP TAHUNAN PRODUKSI (9 Des 2026) - tab "Rekap Tahunan" Dashboard (menggantikan "Panel List"). Panel AKTIF + ARSIP digabung
// (kolom Arsip hanya penanda). Satu kali muat, kolom ringan (tanpa checklist/foto): work_orders + panels + panels_archived,
// berhalaman berurutan dgn urutan id (fetchAllPaged), galat dilempar. Tanpa polling/realtime.
// Sumber tanggal (keputusan user 9 Des):
//  - TANGGAL WO = work_orders.created_at (tanggal WIB). WO dibuat sebelum 1 Agu 2026 = "tanggal input awal" (data dimasukkan saat
//    aplikasi mulai dipakai). Panel yang WO-nya sudah tidak ada (#303, #305) -> created_at panel, ditandai Perkiraan.
//  - TANGGAL SELESAI = saat TERPACKING = panels.packing_done_at (hari kerja WIB, sama dgn Laporan Outstanding) -> sumber "Pasti".
//    Panel arsip tanpa packing -> status "Diarsipkan tanpa packing"; tanggal perkiraan: complete_at QC lalu diarsipkan_pada
//    (dipakai hanya bila opsi "Sertakan perkiraan" dinyalakan). DURASI hanya dari sumber Pasti.
//  - JUMLAH CELL kosong = "data belum lengkap" (BUKAN 0); bernilai 0 = tampil 0 + "perlu dicek".
import { supabase } from './supabase'
import { fetchAllPaged } from './fetchAllPaged'
import { tanggalWibDari, hariKerjaDari } from './tanggalWib'
import { TIPE_PANEL_BUSBAR_SAJA } from './panelHelpers'

export const BATAS_INPUT_AWAL = '2026-08-01' // WO dibuat sebelum tanggal ini = tanggal input awal
export const DATA_SEJAK = 'Juli 2026'

const KOLOM_WO = 'id,wo,proyek,created_at,deleted_at,is_archived'
const KOLOM_PANEL = 'id,wo_id,nama,tipe,qty,jumlah_cell,created_at,deleted_at,packing_done,packing_done_at,qc_status:qc_checklist->_global->>status,qc_complete_at:qc_checklist->_global->>complete_at'
const KOLOM_PANEL_ARSIP = KOLOM_PANEL + ',diarsipkan_pada,wo_number_snapshot,proyek_snapshot'

export type StatusRekap = 'Terpacking' | 'Dalam proses' | 'Diarsipkan tanpa packing'
export type SumberSelesai = 'Pasti' | 'Perkiraan (QC)' | 'Perkiraan (arsip)'
export type BarisRekap = {
  id: number
  arsip: boolean
  noWo: string
  tglWo: string            // YYYY-MM-DD WIB ('' bila tidak ada)
  tglWoTanda: '' | 'tanggal input awal' | 'perkiraan'
  proyek: string
  nama: string
  tipe: string
  qty: number | null
  cell: number | null      // null = data belum lengkap
  status: StatusRekap
  tglSelesai: string       // hanya sumber Pasti (packing_done_at, hari kerja WIB)
  tglPerkiraan: string     // perkiraan utk panel arsip tanpa packing ('' bila tidak ada)
  sumberSelesai: SumberSelesai | ''
  durasiHari: number | null // tanggal WO -> terpacking, hanya sumber Pasti
  penanda: string[]
}

type WoRow = { id: number; wo: string | null; proyek: string | null; created_at: string | null; deleted_at: string | null; is_archived: boolean | null }
type PanelRow = {
  id: number; wo_id: number | null; nama: string | null; tipe: string | null; qty: number | null; jumlah_cell: number | null
  created_at: string | null; deleted_at: string | null; packing_done: boolean | null; packing_done_at: string | null; qc_status: string | null; qc_complete_at: string | null
  diarsipkan_pada?: string | null; wo_number_snapshot?: string | null; proyek_snapshot?: string | null
}

export type DataRekapMentah = { wo: WoRow[]; aktif: PanelRow[]; arsip: PanelRow[] }

let cacheRekap: DataRekapMentah | null = null
let muatanBerjalan: Promise<DataRekapMentah> | null = null
/** Muat sekali per sesi (cache, muatan yang sedang berjalan dipakai bersama); paksa = muat ulang dari server. */
export function muatDataRekapSesi(paksa = false): Promise<DataRekapMentah> {
  if (cacheRekap && !paksa) return Promise.resolve(cacheRekap)
  if (muatanBerjalan) return muatanBerjalan
  const j = muatDataRekap().then(d => { cacheRekap = d; return d })
  muatanBerjalan = j
  j.finally(() => { if (muatanBerjalan === j) muatanBerjalan = null }).catch(() => {})
  return j
}
/** Muat: berurutan (WO -> panel aktif -> panel arsip), tiap tabel berhalaman dgn urutan id; galat dilempar. */
export async function muatDataRekap(): Promise<DataRekapMentah> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- path JSON di select membuat tipe tergenerasi terlalu dalam (TS2589)
  const dari = (t: string) => supabase.from(t as any) as any
  const wo = await fetchAllPaged((a, b) => dari('work_orders').select(KOLOM_WO).order('id', { ascending: true }).range(a, b)) as WoRow[]
  const aktif = await fetchAllPaged((a, b) => dari('panels').select(KOLOM_PANEL).order('id', { ascending: true }).range(a, b)) as PanelRow[]
  const arsip = await fetchAllPaged((a, b) => dari('panels_archived').select(KOLOM_PANEL_ARSIP).order('id', { ascending: true }).range(a, b)) as PanelRow[]
  return { wo, aktif, arsip }
}

const selisihHari = (dari: string, sampai: string) => Math.round((Date.parse(sampai + 'T00:00:00Z') - Date.parse(dari + 'T00:00:00Z')) / 86400000)

/** Susun baris rekap: aktif + arsip digabung per id (aktif menang), panel/WO yang dihapus lunak tidak ikut. */
export function susunBarisRekap(d: DataRekapMentah): BarisRekap[] {
  const woMap = new Map(d.wo.map(w => [w.id, w]))
  // panel dihapus lunak disaring DULU (sebelum gabung) supaya tidak menyembunyikan salinan yang sah (data live 9 Des: 0)
  const aktifSah = d.aktif.filter(p => !p.deleted_at)
  const idAktif = new Set(aktifSah.map(p => p.id))
  const idArsipDilihat = new Set<number>() // pengaman: id ganda di tabel arsip sendiri hanya sekali (data live 9 Des: 0)
  const arsipUnik: PanelRow[] = []
  for (const p of d.arsip) {
    if (p.deleted_at || idAktif.has(p.id) || idArsipDilihat.has(p.id)) continue
    idArsipDilihat.add(p.id); arsipUnik.push(p)
  }
  const semua = [...aktifSah.map(p => ({ p, arsip: false })), ...arsipUnik.map(p => ({ p, arsip: true }))]
  const hasil: BarisRekap[] = []
  for (const { p, arsip: arsipTabel } of semua) {
    if (p.deleted_at) continue
    const w = p.wo_id != null ? woMap.get(p.wo_id) : undefined
    if (w?.deleted_at) continue
    const penanda: string[] = []
    // WO diarsipkan (Arsipkan WO di Manajemen WO) tapi panelnya masih di tabel aktif -> tetap dianggap arsip (data live 9 Des: 0)
    const arsip = arsipTabel || !!w?.is_archived
    if (!arsipTabel && w?.is_archived) penanda.push('WO diarsipkan')
    let tglWo: string, tglWoTanda: BarisRekap['tglWoTanda'] = ''
    if (w?.created_at) {
      tglWo = tanggalWibDari(w.created_at)
      if (tglWo < BATAS_INPUT_AWAL) { tglWoTanda = 'tanggal input awal'; penanda.push('Tanggal WO = tanggal input awal') }
    } else {
      tglWo = tanggalWibDari(p.created_at); tglWoTanda = 'perkiraan'
      penanda.push('WO tidak ada - tanggal WO perkiraan (dibuat panel)')
    }
    const cell = p.jumlah_cell == null ? null : Number(p.jumlah_cell)
    if (cell == null) penanda.push('Jumlah cell: data belum lengkap')
    else if (cell === 0) penanda.push('Jumlah cell 0: perlu dicek')
    const qty = p.qty == null ? null : Number(p.qty)
    if (!(qty != null && qty > 0)) penanda.push('QTY: data belum lengkap')

    let status: StatusRekap, tglSelesai = '', tglPerkiraan = '', sumberSelesai: BarisRekap['sumberSelesai'] = ''
    if (p.packing_done) {
      status = 'Terpacking'
      if (p.packing_done_at) { tglSelesai = hariKerjaDari(p.packing_done_at); sumberSelesai = 'Pasti' }
      else penanda.push('Terpacking tanpa tanggal packing')
    } else if (arsip) {
      status = 'Diarsipkan tanpa packing'
      if (p.qc_status === 'complete' && p.qc_complete_at) { tglPerkiraan = hariKerjaDari(p.qc_complete_at); sumberSelesai = 'Perkiraan (QC)' } // sama syarat ganttArsip
      else if (p.diarsipkan_pada) { tglPerkiraan = hariKerjaDari(p.diarsipkan_pada); sumberSelesai = 'Perkiraan (arsip)' }
    } else status = 'Dalam proses'
    // DURASI: hanya selesai sumber Pasti DAN tanggal WO asli (bukan input awal/perkiraan - angkanya akan menyesatkan). Dihitung
    // dari dua tanggal yang TAMPIL di tabel (Tanggal WO -> Tanggal Selesai) supaya pembaca bisa mencocokkan; selisih negatif
    // (data janggal, mis. packing dini hari di hari WO dibuat) -> 0 + penanda perlu dicek.
    let durasiHari: number | null = null
    if (sumberSelesai === 'Pasti' && tglSelesai && tglWo && !tglWoTanda) {
      const mentah = selisihHari(tglWo, tglSelesai)
      durasiHari = Math.max(0, mentah)
      if (mentah < 0) penanda.push('Durasi negatif (tanggal selesai sebelum tanggal WO): perlu dicek')
    } else if (sumberSelesai === 'Pasti' && tglWoTanda) penanda.push('Durasi tidak dihitung (tanggal WO bukan tanggal asli)')

    hasil.push({
      id: p.id, arsip,
      noWo: (w?.wo ?? p.wo_number_snapshot ?? '').toString().trim(),
      tglWo, tglWoTanda,
      proyek: (w?.proyek ?? p.proyek_snapshot ?? '').toString().trim(),
      nama: (p.nama ?? '').trim(), tipe: p.tipe ?? '',
      qty: qty != null && qty > 0 ? qty : null, cell,
      status, tglSelesai, tglPerkiraan, sumberSelesai, durasiHari, penanda,
    })
  }
  // terbaru dulu (tanggal WO), lalu nomor WO, lalu id
  return hasil.sort((a, b) => b.tglWo.localeCompare(a.tglWo) || a.noWo.localeCompare(b.noWo, 'id', { numeric: true }) || a.id - b.id)
}

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
/** Singkatan 3 huruf (keterangan kartu Terpacking, 12 Des) - sumber sama dgn format tanggal rekap. */
export const BULAN_SINGKAT: readonly string[] = BULAN
/** "YYYY-MM-DD" -> "9 Des 2026" ('' -> '-'). */
export const fmtTglRekap = (t: string) => { if (!t) return '-'; const [y, m, d] = t.split('-'); return `${Number(d)} ${BULAN[Number(m) - 1]} ${y}` }

// ── Tahap 2: tahun + dasar tanggal + ringkasan (satu sumber utk layar & Excel) ──
export type DasarRekap = 'wo' | 'selesai'
export type BarisTahun = BarisRekap & { tglDasar: string; perkiraanDipakai: boolean }
export type HasilTahun = { baris: BarisTahun[]; tanpaTanggalPacking: BarisTahun[] } // tanpa tgl packing: TIDAK dihitung (kartu kuning)

/** Tahun yang punya data (tanggal WO, selesai, atau perkiraan), terbaru dulu. */
export function tahunTersedia(baris: BarisRekap[]): number[] {
  const s = new Set<number>()
  for (const b of baris) for (const t of [b.tglWo, b.tglSelesai, b.tglPerkiraan]) if (t) s.add(Number(t.slice(0, 4)))
  return [...s].filter(Number.isFinite).sort((a, b) => b - a)
}

/** Baris utk satu tahun menurut dasar. Dasar 'selesai': hanya yang punya tanggal selesai Pasti di tahun itu; panel "Diarsipkan
 *  tanpa packing" ikut HANYA bila sertakanPerkiraan (tanggal perkiraan), selain itu dihitung di `tanpaTanggalPacking`. */
export function barisTahun(baris: BarisRekap[], tahun: number, dasar: DasarRekap, sertakanPerkiraan: boolean): HasilTahun {
  const th = String(tahun)
  const hasil: BarisTahun[] = []
  const tanpaTanggalPacking: BarisTahun[] = []
  for (const b of baris) {
    if (dasar === 'wo') { if (b.tglWo.startsWith(th)) hasil.push({ ...b, tglDasar: b.tglWo, perkiraanDipakai: false }); continue }
    if (b.tglSelesai) { if (b.tglSelesai.startsWith(th)) hasil.push({ ...b, tglDasar: b.tglSelesai, perkiraanDipakai: false }); continue }
    if (b.status === 'Dalam proses') continue // belum selesai di tahun mana pun
    // diarsipkan tanpa packing / terpacking tanpa tanggal packing: dikelompokkan menurut tanggal perkiraan, atau tanggal WO
    const tglKira = b.tglPerkiraan || b.tglWo
    if (!tglKira.startsWith(th)) continue
    if (sertakanPerkiraan && b.tglPerkiraan) hasil.push({ ...b, tglDasar: b.tglPerkiraan, perkiraanDipakai: true })
    else tanpaTanggalPacking.push({ ...b, tglDasar: tglKira, perkiraanDipakai: false })
  }
  return { baris: hasil, tanpaTanggalPacking }
}

// ── Revisi 11 Des 2026: kategori Panel / Non panel (keputusan user) ──
// Non panel = tipe di TIPE_PANEL_BUSBAR_SAJA (panelHelpers.ts, satu sumber dgn cermin vista-pekerja) = BUSBAR. Semua tipe
// lain - termasuk BOX_KOSONG, tipe kosong & tipe tak dikenal - masuk Panel. Pencocokan tanpa beda huruf besar-kecil & spasi tepi
// (trim + uppercase; keputusan user 11 Des) - HANYA di rekap ini; TIPE_PANEL_BUSBAR_SAJA & cerminnya di vista-pekerja tidak diubah.
export type KategoriRekap = 'Panel' | 'Non panel'
const normalTipe = (t: string) => (t ?? '').trim().toUpperCase()
const TIPE_NON_PANEL = new Set([...TIPE_PANEL_BUSBAR_SAJA].map(normalTipe))
export const kategoriRekap = (tipe: string): KategoriRekap => TIPE_NON_PANEL.has(normalTipe(tipe)) ? 'Non panel' : 'Panel'

export type RingkasanRekap = { panel: number; qty: number; qtyPanel: number; qtyNonPanel: number; cell: number; cellBelumLengkap: number; terpacking: number; dalamProses: number; tanpaPacking: number }
export function ringkasRekap(baris: BarisRekap[]): RingkasanRekap {
  const r: RingkasanRekap = { panel: 0, qty: 0, qtyPanel: 0, qtyNonPanel: 0, cell: 0, cellBelumLengkap: 0, terpacking: 0, dalamProses: 0, tanpaPacking: 0 }
  for (const b of baris) {
    // qty = qtyPanel + qtyNonPanel selalu (QTY kosong = 0 di ketiganya)
    r.panel++; r.qty += b.qty ?? 0
    if (kategoriRekap(b.tipe) === 'Non panel') r.qtyNonPanel += b.qty ?? 0; else r.qtyPanel += b.qty ?? 0
    if (b.cell == null) r.cellBelumLengkap++; else r.cell += b.cell
    if (b.status === 'Terpacking') r.terpacking++; else if (b.status === 'Dalam proses') r.dalamProses++; else r.tanpaPacking++
  }
  return r
}

export const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
/** 12 bulan: jumlah panel, QTY, cell (cell kosong tidak dijumlah) menurut tanggal dasar. */
export function perBulanRekap(baris: BarisTahun[]): { bulan: number; panel: number; qty: number; cell: number }[] {
  const o = Array.from({ length: 12 }, (_, i) => ({ bulan: i + 1, panel: 0, qty: 0, cell: 0 }))
  for (const b of baris) {
    const m = Number(b.tglDasar.slice(5, 7)); if (!(m >= 1 && m <= 12)) continue
    o[m - 1].panel++; o[m - 1].qty += b.qty ?? 0; o[m - 1].cell += b.cell ?? 0
  }
  return o
}

// ── Revisi 11 Des 2026: filter BULAN (satu sumber utk tab & Excel) ──
// Bulan dibaca dari tglDasar yang sudah dipilih barisTahun: dasar Tanggal WO -> tanggal kalender WIB (tanggalWibDari);
// dasar Tanggal selesai -> HARI KERJA WIB packing (hariKerjaDari: 00.00-06.59 WIB masih hari sebelumnya, keputusan user =
// sama dgn seluruh aplikasi) atau tanggal perkiraan. Tanggal berupa teks YYYY-MM-DD, bulan diambil dari teks (tanpa Date ->
// tidak bergantung zona waktu perangkat). bulan 0 = semua bulan.
export const SEMUA_BULAN = 0
export function barisBulan<T extends { tglDasar: string }>(baris: T[], bulan: number): T[] {
  if (!bulan) return baris
  const mm = String(bulan).padStart(2, '0')
  return baris.filter(b => b.tglDasar.slice(5, 7) === mm)
}

// ── Revisi 11 Des 2026: TERPACKING PER BULAN (kartu rincian Terpacking) ──
// SELALU menurut tanggal packing (tglSelesai = hari kerja WIB packing_done_at, sumber Pasti) - TIDAK ikut "Berdasarkan" & tidak
// ikut filter Bulan (bulan terpilih hanya ditandai di tampilan). Hanya status Terpacking; "Diarsipkan tanpa packing" & perkiraan
// tidak ikut. Terpacking tanpa tanggal packing (data live 10 Des: 0) tidak punya bulan -> tidak ikut.
// Dikembalikan sbg BarisTahun (tglDasar = tanggal packing) supaya saringan kolom (nilaiKolomRekap) bisa diterapkan.
export function barisTerpackingTahun(baris: BarisRekap[], tahun: number): BarisTahun[] {
  const th = String(tahun)
  return baris.filter(b => b.status === 'Terpacking' && b.tglSelesai.startsWith(th)).map(b => ({ ...b, tglDasar: b.tglSelesai, perkiraanDipakai: false }))
}
/** Sumber DAFTAR PILIHAN AutoFilter (keputusan user 11 Des, M1 pilihan a): nilai SETAHUN (baris tahun + tanpa tanggal packing,
 *  TIDAK dipersempit Bulan) + Terpacking setahun menurut tanggal packing - supaya saringan yang dipakai grafik 12 bulan & rincian
 *  Terpacking benar-benar menyembunyikan nilai di bulan lain / panel WO tahun lain yang dipacking tahun ini. Tabel & kartu tetap
 *  ikut Bulan. Unik per id (baris tahun didahulukan) supaya jumlah per nilai di daftar tidak ganda. */
export function sumberDaftarSaringan(hasil: HasilTahun, terpackingTahun: BarisTahun[]): BarisTahun[] {
  const dilihat = new Set<number>(), o: BarisTahun[] = []
  for (const b of [...hasil.baris, ...hasil.tanpaTanggalPacking, ...terpackingTahun]) { if (dilihat.has(b.id)) continue; dilihat.add(b.id); o.push(b) }
  return o
}
/** Terpacking per bulan (11 Des, revisi "arti ganda Panel"): terpacking = JUMLAH PANEL (baris); qtyPanel / qtyNonPanel = jumlah
 *  QTY (unit) per kategori - penentu kategoriRekap, sama dgn kartu Total QTY; qty = qtyPanel + qtyNonPanel (Total QTY). */
export type BulanTerpacking = { bulan: number; terpacking: number; qtyPanel: number; qtyNonPanel: number; qty: number }
export function terpackingPerBulan(baris: BarisTahun[]): BulanTerpacking[] {
  const o = Array.from({ length: 12 }, (_, i) => ({ bulan: i + 1, terpacking: 0, qtyPanel: 0, qtyNonPanel: 0, qty: 0 }))
  for (const b of baris) {
    if (b.status !== 'Terpacking') continue
    const m = Number(b.tglDasar.slice(5, 7)); if (!(m >= 1 && m <= 12)) continue
    const x = o[m - 1], q = b.qty ?? 0; x.terpacking++; x.qty += q
    if (kategoriRekap(b.tipe) === 'Non panel') x.qtyNonPanel += q; else x.qtyPanel += q
  }
  return o
}
/** Baris Total tabel Terpacking per bulan (jumlah tiap kolom). */
export function totalTerpacking(bulanan: BulanTerpacking[]): Omit<BulanTerpacking, 'bulan'> {
  return bulanan.reduce((a, b) => ({ terpacking: a.terpacking + b.terpacking, qtyPanel: a.qtyPanel + b.qtyPanel, qtyNonPanel: a.qtyNonPanel + b.qtyNonPanel, qty: a.qty + b.qty }),
    { terpacking: 0, qtyPanel: 0, qtyNonPanel: 0, qty: 0 })
}
/** Keterangan dasar kartu Terpacking (12 Des, muat 1 baris di 360 px): "dipacking Sep" / Semua bulan "dipacking 2026". */
export function ketKartuTerpacking(bulan: number, tahun: number): string {
  return bulan >= 1 && bulan <= 12 ? `dipacking ${BULAN_SINGKAT[bulan - 1]}` : `dipacking ${tahun}`
}
/** Angka KARTU Terpacking (12 Des): jumlah panel DIPACKING pada bulan terpilih (tanggal packing, hari kerja WIB) = baris bulan itu
 *  di tabel Terpacking per bulan; Semua bulan = baris Total. Sumber = terpackingBulanan (ikut Tahun + saringan kolom), sehingga
 *  kartu TIDAK ikut "Berdasarkan" dan selalu sama dgn tabel. Kartu lain tetap dari ringkasRekap (ikut Berdasarkan). */
export function angkaKartuTerpacking(bulanan: BulanTerpacking[], bulan: number): number {
  if (bulan === SEMUA_BULAN) return totalTerpacking(bulanan).terpacking
  return bulanan.find(b => b.bulan === bulan)?.terpacking ?? 0
}

/** Nilai tampilan satu kolom (dipakai AutoFilter; sama dgn yang terlihat di sel). */
export function nilaiKolomRekap(b: BarisTahun, kolom: string): string {
  switch (kolom) {
    case 'Nomor WO': return b.noWo ? `WO ${b.noWo}` : '-'
    case 'Tanggal WO': return fmtTglRekap(b.tglWo)
    case 'Nama Proyek': return b.proyek || '-'
    case 'Nama Panel': return b.nama || '-'
    case 'Tipe Panel': return b.tipe || '-'
    case 'QTY': return b.qty == null ? 'belum lengkap' : String(b.qty)
    case 'Jumlah Cell': return b.cell == null ? 'belum lengkap' : String(b.cell)
    case 'Tanggal Selesai': return b.tglSelesai ? fmtTglRekap(b.tglSelesai) : b.perkiraanDipakai ? `${fmtTglRekap(b.tglPerkiraan)} (${b.sumberSelesai.toLowerCase()})` : '-'
    case 'Durasi': return b.durasiHari != null ? `${b.durasiHari} hari` : '-'
    case 'Status': return b.status
    case 'Arsip': return b.arsip ? 'Arsip' : '-'
    case 'Penanda data': return b.penanda.length ? b.penanda.join(' · ') : '(tidak ada)'
    default: return ''
  }
}

/** Kunci urut nilai kolom utk daftar AutoFilter (tanggal kronologis, angka numerik); kolom lain = nilai tampilan. */
export function kunciUrutKolomRekap(b: BarisTahun, kolom: string): string {
  const KOSONG = '￿' // nilai kosong selalu di bawah daftar
  const angka = (n: number | null) => n == null ? KOSONG : String(n).padStart(8, '0')
  switch (kolom) {
    case 'Tanggal WO': return b.tglWo || KOSONG
    case 'Tanggal Selesai': return b.tglSelesai || (b.perkiraanDipakai ? b.tglPerkiraan : '') || KOSONG
    case 'QTY': return angka(b.qty)
    case 'Jumlah Cell': return angka(b.cell)
    case 'Durasi': return angka(b.durasiHari)
    default: { const v = nilaiKolomRekap(b, kolom); return v === '-' || v === '(tidak ada)' || v === 'belum lengkap' ? KOSONG + v : v }
  }
}
