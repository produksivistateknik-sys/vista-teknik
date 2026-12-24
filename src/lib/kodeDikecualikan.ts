// KOMPONEN DIKECUALIKAN PER PANEL (23 Des 2026, tahap 2 / A1 BUSBAR "tidak diperlukan", sisi BACA) - SATU sumber saringan
// (CLAUDE.md B.1). Dasar: tabel panel_komponen_status + view v_komponen_dikecualikan_aktif (supabase/BUSBAR_TIDAK_DIPERLUKAN_DESAIN.md).
// Aturan: TIDAK ADA baris = dipakai; aturan hanya MENGURANGI penyebut/daftar; tidak ada yang dihapus.
// (A1.1, 23 Des 2026) kode '*' = SELURUH PROSES tidak diperlukan di panel ini - hanya untuk PROSES_BOLEH_SEMUA (sama dgn
//   _pks_boleh_semua di RPC 20261221020000 & CHECK 20261223020000; ubah ketiganya bersamaan). '*' MENANG atas tanda per kode.
//   Baris '*' utk proses lain DIABAIKAN di sini (lapis ketiga; server sudah menolaknya).
// Berkas ini MURNI (tanpa supabase/React) supaya panelHelpers.ts tetap bisa dibundel & diuji di Node (scripts/uji-kode-dikecualikan.mjs).
// Pemuat ke DB: lib/muatKodeDikecualikan.ts. Hook render ulang: hooks/useVersiDikecualikan.ts. Berkas ini TIDAK bercermin ke
// vista-pekerja (cek:cermin hanya 7 fungsi status). Cermin aturan utk Edge Function: supabase/functions/auto-geser-harian/index.ts.
// JAMINAN: peta kosong / panel tanpa baris -> saringKodeDikecualikan mengembalikan ARRAY YANG SAMA (referensi sama, urutan sama),
//   prosesDikecualikan & busbarSemuaDitandai -> false.

export type BarisDikecualikan = { panel_id: number | string; kode_komponen: string; proses: string; status?: string | null }
// kunci `${panelId}|${proses}` -> himpunan kode yang dikecualikan ('*' = seluruh proses)
export type PetaDikecualikan = Map<string, Set<string>>

export const KODE_SELURUH_PROSES = '*'
export const PROSES_BOLEH_SEMUA: readonly string[] = ['BUSBAR', 'WIRING CONTROL', 'WIRING POWER']

const kunci = (panelId: unknown, proses: string) => `${Number(panelId)}|${proses}`

let PETA_GLOBAL: PetaDikecualikan = new Map()
let VERSI_GLOBAL = 0
const PENDENGAR = new Set<() => void>()

export function bangunPetaDikecualikan(rows: BarisDikecualikan[] | null | undefined): PetaDikecualikan {
  const peta: PetaDikecualikan = new Map()
  for (const r of rows || []) {
    const id = Number(r?.panel_id)
    if (!Number.isFinite(id) || !r?.kode_komponen || !r?.proses) continue
    if (r.kode_komponen === KODE_SELURUH_PROSES && !PROSES_BOLEH_SEMUA.includes(r.proses)) continue
    const k = kunci(id, r.proses)
    let s = peta.get(k)
    if (!s) { s = new Set(); peta.set(k, s) }
    s.add(r.kode_komponen)
  }
  return peta
}

// Versi hanya naik bila ISI peta berubah - muat ulang yang hasilnya sama (mis. tabel tetap kosong) tidak memicu render ulang.
const sidik = (peta: PetaDikecualikan) => [...peta].map(([k, s]) => k + ':' + [...s].sort().join(',')).sort().join(';')
export function setPetaDikecualikanGlobal(peta: PetaDikecualikan): void {
  const berubah = sidik(peta) !== sidik(PETA_GLOBAL)
  PETA_GLOBAL = peta
  if (berubah) { VERSI_GLOBAL++; PENDENGAR.forEach((f) => { try { f() } catch (e) { console.error('[Komponen dikecualikan] pendengar gagal:', e) } }) }
}
export const petaDikecualikanGlobal = (): PetaDikecualikan => PETA_GLOBAL
export const versiDikecualikanGlobal = (): number => VERSI_GLOBAL
// Langganan perubahan versi (dipakai hooks/useVersiDikecualikan lewat useSyncExternalStore). Mengembalikan fungsi berhenti.
export function dengarDikecualikan(f: () => void): () => void {
  PENDENGAR.add(f)
  return () => { PENDENGAR.delete(f) }
}

// SELURUH proses ini dikecualikan utk panel ini (ada tanda '*').
export function prosesDikecualikan(panelId: unknown, proses: string, peta: PetaDikecualikan = PETA_GLOBAL): boolean {
  return !!peta.get(kunci(panelId, proses))?.has(KODE_SELURUH_PROSES)
}

// Kode ini dikecualikan (bertanda sendiri ATAU seluruh prosesnya bertanda '*').
export function kodeDikecualikan(panelId: unknown, proses: string, kode: string, peta: PetaDikecualikan = PETA_GLOBAL): boolean {
  const s = peta.get(kunci(panelId, proses))
  return !!s && (s.has(kode) || s.has(KODE_SELURUH_PROSES))
}

// Buang kode yang dikecualikan utk panel x proses. Tanpa pengecualian -> `kodes` itu sendiri (bukan salinan). '*' -> [] (baru).
export function saringKodeDikecualikan<T extends string>(kodes: T[], panelId: unknown, proses: string, peta: PetaDikecualikan = PETA_GLOBAL): T[] {
  const s = peta.get(kunci(panelId, proses))
  if (!s || s.size === 0) return kodes
  if (s.has(KODE_SELURUH_PROSES)) return []
  return kodes.filter((k) => !s.has(k))
}

// (A1.2, 24 Des 2026) Saring ENTRI jadwal ({wp, komponen[], ...}) panel x proses - dipakai tampilan tugas/hitungan yang membaca
// raw_schedule.schedule langsung (Rencana Harian, Kartu Hari). Kode bertanda dibuang; token '__' (mis. __wiring_) ikut entri
// yang masih punya kode asli; entri yang kode aslinya habis karena tanda dibuang ('*' -> []). Entri yang TIDAK tersentuh tanda
// tetap apa adanya (termasuk entri lama yang hanya berisi token). Tanpa tanda -> `entries` itu sendiri (referensi sama).
// Bentuk entri jadwal yang dibaca pemanggil (tanpa any): field lain tetap ada lewat indeks unknown.
export type EntriJadwalDibaca = { wp?: string; komponen?: string[]; digeserKe?: Record<string, string> | null; carriedOverFrom?: string | null; [k: string]: unknown }
export function saringEntriDikecualikan<E extends { komponen?: string[] } = EntriJadwalDibaca>(entries: E[], panelId: unknown, proses: string, peta: PetaDikecualikan = PETA_GLOBAL): E[] {
  const s = peta.get(kunci(panelId, proses))
  if (!s || s.size === 0) return entries
  if (s.has(KODE_SELURUH_PROSES)) return []
  let berubah = false
  const hasil: E[] = []
  for (const e of entries || []) {
    const kom = e?.komponen || []
    const sisa = kom.filter((k) => !k || k.startsWith('__') || !s.has(k))
    if (sisa.length === kom.length) { hasil.push(e); continue }
    berubah = true
    if (sisa.some((k) => k && !k.startsWith('__'))) hasil.push({ ...e, komponen: sisa })
  }
  return berubah ? hasil : entries
}

// Daftar kode BUSBAR yang masih DIPAKAI panel ini.
export const daftarBusbarAktif = <T extends string>(kodes: T[], panelId: unknown, peta: PetaDikecualikan = PETA_GLOBAL): T[] =>
  saringKodeDikecualikan(kodes, panelId, 'BUSBAR', peta)

// BUSBAR TIDAK BERLAKU utk panel ini (keputusan user 23 Des 2026): ada tanda '*' ATAU SETIAP kode master jenis panelnya
// (getBusbarKomponen(tipe), diberikan pemanggil) bertanda. SENGAJA bukan patokan "daftar kosong": panel tanpa data busbar
// juga menghasilkan daftar kosong dan harus tetap dihitung seperti sebelumnya. Master kosong -> false.
export function busbarSemuaDitandai(panelId: unknown, masterKodes: readonly string[], peta: PetaDikecualikan = PETA_GLOBAL): boolean {
  const s = peta.get(kunci(panelId, 'BUSBAR'))
  if (!s || s.size === 0) return false
  if (s.has(KODE_SELURUH_PROSES)) return true
  return masterKodes.length > 0 && masterKodes.every((k) => s.has(k))
}
