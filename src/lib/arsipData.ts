// DATA TAB ARSIP (3 Des 2026, redesign Arsip tahap 1 "muat ringan"). Dulu tab Arsip memuat SELURUH panels_archived dgn select *
// (±6,4 MB utk 244 panel - JSON checklist/qc_checklist/foto) saat tab dibuka. Sekarang:
// - daftar: kolom ringan saja (identitas, snapshot WO/proyek, tanggal & pengarsip, progres snapshot, status QC lewat path JSON);
// - baris PENUH (select *) dimuat MALAS per kelompok panel saat folder/kartu WO dibuka (dipakai jumlah foto, Detail QC, Durasi).
// Semua bacaan: paginasi .range() dgn urutan stabil, .in() dipecah per 200 id, galat DILEMPAR (pemanggil menampilkan pesan).
// Tanpa polling/realtime.
import { supabase } from './supabase'

export type PanelArsipRingan = {
  id: number; wo_id: number; nama: string; tipe: string | null
  wo_number_snapshot: string | null; proyek_snapshot: string | null
  diarsipkan_pada: string | null; diarsipkan_oleh: string | null; progress_snapshot: number | null
  qc_status: string | null // = qc_checklist._global.status
}

export const KOLOM_DAFTAR_ARSIP =
  'id,wo_id,nama,tipe,wo_number_snapshot,proyek_snapshot,diarsipkan_pada,diarsipkan_oleh,progress_snapshot,qc_status:qc_checklist->_global->>status'

const HALAMAN = 1000
async function semuaHalaman<T>(buat: (dari: number, sampai: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  let semua: T[] = []
  for (let dari = 0; ; dari += HALAMAN) {
    const { data, error } = await buat(dari, dari + HALAMAN - 1)
    if (error) throw error
    const rows = (data ?? []) as T[]
    semua = semua.concat(rows)
    if (rows.length < HALAMAN) return semua
  }
}
const potong = <T,>(arr: T[], n = 200): T[][] => { const o: T[][] = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o }

/** Daftar panel arsip (kolom ringan), terbaru diarsipkan dulu. */
export function muatDaftarArsip(): Promise<PanelArsipRingan[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- path JSON di select membuat tipe tergenerasi terlalu dalam (TS2589)
  return semuaHalaman<PanelArsipRingan>((a, b) => (supabase.from('panels_archived') as any).select(KOLOM_DAFTAR_ARSIP)
    .order('diarsipkan_pada', { ascending: false }).order('id', { ascending: false }).range(a, b) as unknown as PromiseLike<{ data: unknown; error: unknown }>)
}

/** Baris penuh panel arsip utk id tertentu (dimuat saat folder dibuka). */
export async function muatPanelArsipPenuh(ids: number[]): Promise<Record<string, unknown>[]> {
  const hasil: Record<string, unknown>[] = []
  for (const bagian of potong([...new Set(ids)])) {
    hasil.push(...await semuaHalaman<Record<string, unknown>>((a, b) => supabase.from('panels_archived').select('*')
      .in('id', bagian).order('id', { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: unknown; error: unknown }>))
  }
  return hasil
}
