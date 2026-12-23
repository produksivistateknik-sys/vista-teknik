// KOMPONEN DIKECUALIKAN PER PANEL (23 Des 2026, tahap 2 / A1 BUSBAR "tidak diperlukan", sisi BACA) - SATU sumber saringan
// (CLAUDE.md B.1). Dasar: tabel panel_komponen_status + view v_komponen_dikecualikan_aktif (supabase/BUSBAR_TIDAK_DIPERLUKAN_DESAIN.md
// di branch busbar-tidak-diperlukan). Aturan: TIDAK ADA baris = dipakai; aturan hanya MENGURANGI penyebut/daftar; tidak ada yang dihapus.
// Berkas ini MURNI (tanpa supabase) supaya panelHelpers.ts tetap bisa dibundel & diuji di Node (scripts/uji-kode-dikecualikan.mjs).
// Pemuat ke DB: lib/muatKodeDikecualikan.ts. Berkas ini TIDAK bercermin ke vista-pekerja (cek:cermin hanya 7 fungsi status).
// JAMINAN: peta kosong / panel tanpa baris -> saringKodeDikecualikan mengembalikan ARRAY YANG SAMA (referensi sama, urutan sama).

export type BarisDikecualikan = { panel_id: number | string; kode_komponen: string; proses: string; status?: string | null }
// kunci `${panelId}|${proses}` -> himpunan kode yang dikecualikan
export type PetaDikecualikan = Map<string, Set<string>>

const kunci = (panelId: unknown, proses: string) => `${Number(panelId)}|${proses}`

let PETA_GLOBAL: PetaDikecualikan = new Map()
let VERSI_GLOBAL = 0

export function bangunPetaDikecualikan(rows: BarisDikecualikan[] | null | undefined): PetaDikecualikan {
  const peta: PetaDikecualikan = new Map()
  for (const r of rows || []) {
    const id = Number(r?.panel_id)
    if (!Number.isFinite(id) || !r?.kode_komponen || !r?.proses) continue
    const k = kunci(id, r.proses)
    let s = peta.get(k)
    if (!s) { s = new Set(); peta.set(k, s) }
    s.add(r.kode_komponen)
  }
  return peta
}

// Versi hanya naik bila ISI peta berubah - muat ulang yang hasilnya sama (mis. tabel tetap kosong) tidak memicu render ulang App.
const sidik = (peta: PetaDikecualikan) => [...peta].map(([k, s]) => k + ':' + [...s].sort().join(',')).sort().join(';')
export function setPetaDikecualikanGlobal(peta: PetaDikecualikan): void {
  const berubah = sidik(peta) !== sidik(PETA_GLOBAL)
  PETA_GLOBAL = peta
  if (berubah) VERSI_GLOBAL++
}
export const petaDikecualikanGlobal = (): PetaDikecualikan => PETA_GLOBAL
export const versiDikecualikanGlobal = (): number => VERSI_GLOBAL

export function kodeDikecualikan(panelId: unknown, proses: string, kode: string, peta: PetaDikecualikan = PETA_GLOBAL): boolean {
  return !!peta.get(kunci(panelId, proses))?.has(kode)
}

// Buang kode yang dikecualikan utk panel x proses. Tanpa pengecualian -> `kodes` itu sendiri (bukan salinan).
export function saringKodeDikecualikan<T extends string>(kodes: T[], panelId: unknown, proses: string, peta: PetaDikecualikan = PETA_GLOBAL): T[] {
  const s = peta.get(kunci(panelId, proses))
  if (!s || s.size === 0) return kodes
  return kodes.filter((k) => !s.has(k))
}

// Daftar kode BUSBAR yang masih DIPAKAI panel ini (tahap 1: hanya proses BUSBAR yang bisa ditandai).
export const daftarBusbarAktif = <T extends string>(kodes: T[], panelId: unknown, peta: PetaDikecualikan = PETA_GLOBAL): T[] =>
  saringKodeDikecualikan(kodes, panelId, 'BUSBAR', peta)
