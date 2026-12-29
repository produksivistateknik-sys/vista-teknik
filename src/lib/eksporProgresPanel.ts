// BARIS EKSPOR "Progress Panel" (Excel, Menu Sistem) - satu sumber, bisa diuji (A3a.1, 29 Des 2026).
// Proses yang TIDAK berlaku utk panel (isProsesApplicableForPanel: tidak ada komponen relevan, jenis BUSBAR tanpa QC/PACKING,
// tanda "tidak diperlukan" '*' / semua komponen relevan bertanda, BUSBAR tuntas tanpa komponen) dicetak TEKS_TIDAK_BERLAKU_EKSPOR,
// bukan "0%" - sama dgn OVERALL di baris yang sama (tidak menghitung proses itu) dan kolom N/A di Summary.
import { calcPanelProgress, panelOverall, isProsesApplicableForPanel } from './panelHelpers'
import { ALL_PROSES } from '../constants/panelTypes'

export const TEKS_TIDAK_BERLAKU_EKSPOR = 'N/A'
export const KEPALA_PROGRES_PANEL_EKSPOR = ['WO', 'PROYEK', 'PANEL', 'TIPE', 'QTY', 'OVERALL', ...ALL_PROSES]

type WoEkspor = { wo?: unknown; proyek?: unknown }
type PanelEkspor = { id?: unknown; nama?: string; name?: string; tipe?: string; checklist?: Record<string, { qty?: number } | null | undefined> | null }

export function barisProgresPanelEkspor(w: WoEkspor, p: PanelEkspor): unknown[] {
  const pd = calcPanelProgress(p)
  const overall = panelOverall(p)
  return [w.wo, w.proyek, p.nama || p.name, p.tipe,
    Object.values(p.checklist || {}).reduce((a: number, c) => a + (c?.qty || 0), 0),
    overall + '%', ...ALL_PROSES.map((pr) => (isProsesApplicableForPanel(p, pr) ? (pd[pr] || 0) + '%' : TEKS_TIDAK_BERLAKU_EKSPOR))]
}
