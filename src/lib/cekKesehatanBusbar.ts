// CEK KESEHATAN BUSBAR (23 Des 2026, tahap 2 / A1 BUSBAR "tidak diperlukan") - logika MURNI, baca-saja, tanpa supabase.
// Dijalankan oleh scripts/cek-kesehatan-busbar.mjs (anon key .env.local, SELECT saja) dan diuji fixture di
// scripts/uji-kode-dikecualikan.mjs. BELUM menjadi kode K-xx di Kesehatan Data: itu butuh SQL (jalankan_cek_kesehatan) = tahap lain.
//  1. progresTanpaJadwal: kode BUSBAR yang MUNCUL di daftar panel (sumber sama dgn getPanelBusbarKomponen: checklist punya data
//     ATAU busbar_progress legacy > 0) tetapi TIDAK ADA di busbar_schedule panel itu pada tanggal mana pun (kasus PP-ESC 634/635).
//  2. timerKodeTidakDiperlukan: timer BERJALAN (selesai null) pada kode yang berstatus tidak_diperlukan (panel x kode x proses).
import { getBusbarKomponen, komponenBusbarPunyaData, getBusbarProgress } from './panelHelpers'
import { kodeDikecualikan, type PetaDikecualikan, type BarisDikecualikan } from './kodeDikecualikan'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type TemuanProgresTanpaJadwal = { panel_id: number; panel: string; tipe: string; kode: string; progres: number; sumber: 'checklist' | 'legacy'; dikecualikan: boolean }
export type TemuanTimerTidakDiperlukan = { timer_id: number; panel_id: number; kode: string; proses: string; tahap: string | null; pekerja_id: number; mulai: string; tanggal: string }

export function progresTanpaJadwal(panels: any[], raw: any[], peta?: PetaDikecualikan): TemuanProgresTanpaJadwal[] {
  const terjadwal = new Map<number, Set<string>>()
  for (const r of raw || []) {
    if (r?.proses !== 'BUSBAR') continue
    const id = Number(r.panel_id ?? r.panelId)
    let s = terjadwal.get(id)
    if (!s) { s = new Set(); terjadwal.set(id, s) }
    for (const ks of Object.values(r.busbar_schedule || {}) as any[]) for (const k of ks || []) s.add(k)
  }
  const hasil: TemuanProgresTanpaJadwal[] = []
  for (const p of panels || []) {
    if (!p) continue
    const id = Number(p.id), ada = terjadwal.get(id) || new Set<string>()
    const kandidat = new Map<string, 'checklist' | 'legacy'>()
    for (const k of getBusbarKomponen(p.tipe)) if (komponenBusbarPunyaData(p.checklist?.[k])) kandidat.set(k, 'checklist')
    for (const [k, v] of Object.entries(p.busbar_progress || {})) if (Number(v) > 0 && !kandidat.has(k)) kandidat.set(k, 'legacy')
    for (const [k, sumber] of kandidat) {
      if (ada.has(k)) continue
      hasil.push({ panel_id: id, panel: String(p.nama ?? ''), tipe: String(p.tipe ?? ''), kode: k, progres: getBusbarProgress(p, k), sumber,
        dikecualikan: peta ? kodeDikecualikan(id, 'BUSBAR', k, peta) : false })
    }
  }
  return hasil.sort((a, b) => a.panel_id - b.panel_id || a.kode.localeCompare(b.kode))
}

export function timerKodeTidakDiperlukan(timerBerjalan: any[], baris: BarisDikecualikan[], status = 'tidak_diperlukan'): TemuanTimerTidakDiperlukan[] {
  const tanda = new Set((baris || []).filter((b) => b?.status === status).map((b) => `${Number(b.panel_id)}|${b.kode_komponen}|${b.proses}`))
  if (tanda.size === 0) return []
  return (timerBerjalan || [])
    .filter((t) => t && t.selesai == null && tanda.has(`${Number(t.panel_id)}|${t.kode_komponen}|${t.proses}`))
    .map((t) => ({ timer_id: Number(t.id), panel_id: Number(t.panel_id), kode: t.kode_komponen, proses: t.proses, tahap: t.tahap ?? null,
      pekerja_id: Number(t.pekerja_id), mulai: t.mulai, tanggal: t.tanggal }))
    .sort((a, b) => a.timer_id - b.timer_id)
}
