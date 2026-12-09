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
    let tglWo = '', tglWoTanda: BarisRekap['tglWoTanda'] = ''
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
/** "YYYY-MM-DD" -> "9 Des 2026" ('' -> '-'). */
export const fmtTglRekap = (t: string) => { if (!t) return '-'; const [y, m, d] = t.split('-'); return `${Number(d)} ${BULAN[Number(m) - 1]} ${y}` }
