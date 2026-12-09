// DATA ARSIP UTK TRACKING PEKERJA (4 Des 2026). Saat panel diarsip, timer & checkpoint-nya DIPINDAH ke fcs_timer_kerja_archived /
// progress_checkpoint_log_archived (renhar-nya dihapus) -> Tracking Pekerja yang hanya membaca tabel live kehilangan semua jejak
// kerja panel terarsip (mis. seluruh September). Modul ini membaca data arsip utk rentang terpilih, HEMAT beban server (insiden RAM
// 2 Des): kolom seperlunya, halaman dibaca BERURUTAN (bukan paralel) dgn urutan id stabil, .in() per 200 id, galat dilempar, hasil
// disimpan selama sesi (per rentang) supaya tidak diulang. Tanpa polling/realtime. Progres % panel terarsip TIDAK dihitung.
import { supabase } from './supabase'

export const KOLOM_TIMER_ARSIP = 'id,pekerja_id,panel_id,kode_komponen,proses,tanggal,mulai,selesai,durasi_menit,tahap,progress,shift'
export const KOLOM_CP_ARSIP = 'id,panel_id,kode_komponen,proses,checkpoint,pekerja_nama,tanggal,ts'
export const KOLOM_META_ARSIP = 'id,nama,tipe,wo_id,wo_number_snapshot,proyek_snapshot'

export type MetaPanelArsip = { id: number; nama: string | null; tipe: string | null; wo_id: number | null; wo_number_snapshot: string | null; proyek_snapshot: string | null }
export type DataArsipTracking = { timer: Record<string, unknown>[]; cp: Record<string, unknown>[]; meta: Map<number, MetaPanelArsip>; baris: number; byte: number }

const HALAMAN = 1000
type Hasil = PromiseLike<{ data: unknown; error: unknown }>
async function berhalaman(buat: (dari: number, sampai: number) => Hasil, sinyal?: AbortSignal): Promise<Record<string, unknown>[]> {
  let semua: Record<string, unknown>[] = []
  for (let dari = 0; ; dari += HALAMAN) {
    if (sinyal?.aborted) throw new DOMException('dibatalkan', 'AbortError') // rentang sudah berganti -> berhenti, tidak membebani server
    const { data, error } = await buat(dari, dari + HALAMAN - 1)
    if (error) throw error
    const rows = (data ?? []) as Record<string, unknown>[]
    semua = semua.concat(rows)
    if (rows.length < HALAMAN) return semua
  }
}
const potong = <T,>(arr: T[], n = 200): T[][] => { const o: T[][] = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o }

/** Tabel live (timer/checkpoint) utk rentang: kolom penuh seperti sebelumnya, urutan id stabil, galat dilempar. */
export function muatLiveRentang(tabel: 'fcs_timer_kerja' | 'progress_checkpoint_log', dari: string, sampai: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- nama tabel dinamis
  return berhalaman((a, b) => (supabase.from(tabel) as any).select('*').gte('tanggal', dari).lte('tanggal', sampai).order('id', { ascending: true }).range(a, b))
}

// Cache sesi (tinjauan 4 Des): berlaku 10 menit (panel yang baru diarsip ikut terbaca setelahnya) & maks 6 rentang (memori).
const MASA_CACHE_MS = 10 * 60 * 1000
const MAKS_CACHE = 6
const cacheSesi = new Map<string, { t: number; d: DataArsipTracking }>()
const sedangDimuat = new Map<string, { janji: Promise<DataArsipTracking>; abort: AbortController }>()
/** Tanggal yang masuk akal (input tanggal yang sedang diketik bisa memancarkan tahun 0002/0202...). */
export const tanggalWajar = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t) && t >= '2020-01-01' && t <= '2100-12-31'
/** Kosongkan cache (tombol Muat ulang). */
export const kosongkanCacheArsipTracking = () => cacheSesi.clear()

/** Data arsip utk rentang (cache sesi). Urutan: timer arsip -> checkpoint arsip -> meta panel arsip (hanya panel yang muncul). */
export function muatArsipTracking(dari: string, sampai: string): Promise<DataArsipTracking> {
  const kunci = `${dari}|${sampai}`
  const ada = cacheSesi.get(kunci)
  if (ada && Date.now() - ada.t < MASA_CACHE_MS) return Promise.resolve(ada.d)
  const jalan = sedangDimuat.get(kunci)
  if (jalan && !jalan.abort.signal.aborted) return jalan.janji // muatan yang sudah dibatalkan tidak dipakai lagi (rentang X->Y->X cepat)
  // muat rentang LAIN yang masih berjalan dibatalkan (hanya satu rentang dimuat pada satu waktu)
  for (const [k, v] of sedangDimuat) if (k !== kunci) v.abort.abort()
  const abort = new AbortController()
  const sinyal = abort.signal
  const janji = (async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dariTabel = (t: string) => supabase.from(t as any) as any
    const timer = await berhalaman((a, b) => dariTabel('fcs_timer_kerja_archived').select(KOLOM_TIMER_ARSIP).gte('tanggal', dari).lte('tanggal', sampai).order('id', { ascending: true }).range(a, b), sinyal)
    const cp = await berhalaman((a, b) => dariTabel('progress_checkpoint_log_archived').select(KOLOM_CP_ARSIP).gte('tanggal', dari).lte('tanggal', sampai).order('id', { ascending: true }).range(a, b), sinyal)
    const ids = [...new Set([...timer, ...cp].map((r) => Number(r.panel_id)).filter((x) => Number.isFinite(x)))]
    const meta = new Map<number, MetaPanelArsip>()
    for (const bagian of potong(ids)) {
      const rows = await berhalaman((a, b) => dariTabel('panels_archived').select(KOLOM_META_ARSIP).in('id', bagian).order('id', { ascending: true }).range(a, b), sinyal)
      for (const r of rows) meta.set(Number(r.id), r as unknown as MetaPanelArsip)
    }
    const hasil: DataArsipTracking = { timer, cp, meta, baris: timer.length + cp.length + meta.size, byte: JSON.stringify(timer).length + JSON.stringify(cp).length + JSON.stringify([...meta.values()]).length }
    cacheSesi.set(kunci, { t: Date.now(), d: hasil })
    while (cacheSesi.size > MAKS_CACHE) cacheSesi.delete(cacheSesi.keys().next().value as string)
    return hasil
  })()
  sedangDimuat.set(kunci, { janji, abort })
  janji.finally(() => sedangDimuat.delete(kunci)).catch(() => {})
  return janji
}

/** Gabung live + arsip per id: baris live menang (data bisa kembali ke live setelah Unarchive) -> tidak ada baris ganda. */
export function gabungPerId<T extends { id?: unknown }>(live: T[], arsip: T[]): T[] {
  if (!arsip.length) return live
  const idLive = new Set(live.map((r) => String(r.id)))
  return [...live, ...arsip.filter((r) => !idLive.has(String(r.id)))]
}

// ── AKTIVITAS PANEL HARI LAMPAU (9 Des 2026) ──
// Satu TANGGAL: timer & checkpoint arsip tanggal itu + baris panel arsip (kolom yang dipakai lib/aktivitasPanel saja: checklist
// utk progres per tanggal & riwayat shift, qc_checklist/packing/nameplate/yellowmark utk baris satu panel) HANYA utk panel yang
// punya timer/checkpoint di tanggal itu. Berurutan, .in() per 200 id, urut id, galat dilempar, cache sesi per tanggal (10 menit,
// maks 10 tanggal), muatan yang sedang berjalan dipakai bersama. TIDAK membatalkan muatan Tracking (fungsi terpisah).
export const KOLOM_PANEL_AKTIVITAS_ARSIP = 'id,wo_id,nama,tipe,checklist,qc_checklist,busbar_progress,packing_done,packing_done_at,packing_done_by,nameplate_progress,nameplate_updated_at,nameplate_updated_by,yellowmark_progress,yellowmark_updated_at,yellowmark_updated_by,wo_number_snapshot,proyek_snapshot'
export type DataAktivitasArsip = { timer: Record<string, unknown>[]; cp: Record<string, unknown>[]; panel: Record<string, unknown>[] }
const cacheHari = new Map<string, { t: number; d: DataAktivitasArsip }>()
const hariDimuat = new Map<string, Promise<DataAktivitasArsip>>()
export function muatAktivitasArsipHari(tanggal: string, paksa = false): Promise<DataAktivitasArsip> {
  const ada = cacheHari.get(tanggal)
  if (ada && !paksa && Date.now() - ada.t < MASA_CACHE_MS) return Promise.resolve(ada.d)
  const jalan = hariDimuat.get(tanggal)
  if (jalan) return jalan
  const janji = (async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dariTabel = (t: string) => supabase.from(t as any) as any
    const timer = await berhalaman((a, b) => dariTabel('fcs_timer_kerja_archived').select(KOLOM_TIMER_ARSIP).eq('tanggal', tanggal).order('id', { ascending: true }).range(a, b))
    const cp = await berhalaman((a, b) => dariTabel('progress_checkpoint_log_archived').select(KOLOM_CP_ARSIP).eq('tanggal', tanggal).order('id', { ascending: true }).range(a, b))
    // + panel arsip yang PACKING/QC/NAMEPLATE/YELLOWMARK-nya tercatat di hari kerja itu (tanpa timer/checkpoint hari itu; data
    //   9 Des: ~separuh baris satu panel arsip). Rentang hari kerja WIB [D 07.00, D+1 07.00) = [D 00.00Z, D+1 00.00Z). Hanya id.
    const dariUtc = `${tanggal}T00:00:00.000Z`, sampaiUtc = new Date(Date.parse(dariUtc) + 86400000).toISOString()
    const idPenanda: Record<string, unknown>[] = []
    for (const kolom of ['packing_done_at', 'nameplate_updated_at', 'yellowmark_updated_at', 'qc_checklist->_global->>complete_at', 'qc_checklist->_global->>updated_at'])
      idPenanda.push(...await berhalaman((a, b) => dariTabel('panels_archived').select('id').gte(kolom, dariUtc).lt(kolom, sampaiUtc).order('id', { ascending: true }).range(a, b)))
    const ids = [...new Set([...timer, ...cp].map((r) => Number(r.panel_id)).concat(idPenanda.map((r) => Number(r.id))).filter((x) => Number.isFinite(x)))]
    const panel: Record<string, unknown>[] = []
    for (const bagian of potong(ids)) panel.push(...await berhalaman((a, b) => dariTabel('panels_archived').select(KOLOM_PANEL_AKTIVITAS_ARSIP).in('id', bagian).order('id', { ascending: true }).range(a, b)))
    const d = { timer, cp, panel }
    cacheHari.set(tanggal, { t: Date.now(), d })
    while (cacheHari.size > 10) cacheHari.delete(cacheHari.keys().next().value as string)
    return d
  })()
  hariDimuat.set(tanggal, janji)
  janji.finally(() => hariDimuat.delete(tanggal)).catch(() => {})
  return janji
}
