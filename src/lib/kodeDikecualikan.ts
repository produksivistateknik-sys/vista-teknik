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
// (T1, 30 Des 2026) 7 proses mekanik yang bisa ditandai PER KODE (bukan '*'). WAJIB sama dgn c_mekanik di _pks_cek, larik di trigger
// panels_validate_urutan_progres & query K17/K18 (migrasi 20261230010000; dicek scripts/uji-tanda-mekanik-t1.mjs). Dipakai urutan proses
// (lib/urutanProses.ts): proses ini yang bertanda dilewati, sama dgn trigger & K17.
export const PROSES_MEKANIK_TANDA: readonly string[] = ['POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT']
// (A2, 28 Des 2026) 9 kode BUSBAR resmi yang boleh ditandai per kode = _pks_kode_resmi('BUSBAR') di RPC 20261221020000 (ubah bersamaan).
// Hanya dipakai menu "Tidak diperlukan" Detail Progress utk menentukan kode yang diberi tombol tandai (server tetap memeriksa sendiri).
export const KODE_BUSBAR_RESMI: readonly string[] = ['H-BUS', 'LINE', 'INCOMING', 'OUTGOING', 'NETRAL', 'GROUND', 'COUPLER', 'BUSDUCT', 'COUPLE-AN']

const kunci = (panelId: unknown, proses: string) => `${Number(panelId)}|${proses}`

let PETA_GLOBAL: PetaDikecualikan = new Map()
// (A2) status tanda aktif (tidak_diperlukan / tidak_dipakai) per `${panelId}|${proses}|${kode}` - HANYA utk label tampilan menu
// "Tidak diperlukan" Detail Progress. Penghitungan progres TIDAK membaca peta ini.
export type PetaStatusDikecualikan = Map<string, string>
let STATUS_GLOBAL: PetaStatusDikecualikan = new Map()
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

// (A2) status tiap baris tanda (dari view yang sama, tanpa query baru). Baris yang ditolak bangunPetaDikecualikan juga dilewati di sini.
export function bangunStatusDikecualikan(rows: BarisDikecualikan[] | null | undefined): PetaStatusDikecualikan {
  const m: PetaStatusDikecualikan = new Map()
  for (const r of rows || []) {
    const id = Number(r?.panel_id)
    if (!Number.isFinite(id) || !r?.kode_komponen || !r?.proses || !r?.status) continue
    if (r.kode_komponen === KODE_SELURUH_PROSES && !PROSES_BOLEH_SEMUA.includes(r.proses)) continue
    m.set(`${id}|${r.proses}|${r.kode_komponen}`, String(r.status))
  }
  return m
}
// Status tanda aktif kode ini SENDIRI (bukan '*'); kode '*' = status tanda seluruh proses. Tanpa tanda -> null.
export const statusTandaGlobal = (panelId: unknown, proses: string, kode: string): string | null =>
  STATUS_GLOBAL.get(`${Number(panelId)}|${proses}|${kode}`) ?? null
// Ada tanda aktif utk kode ini SENDIRI (bukan lewat '*').
export const kodeBertandaSendiri = (panelId: unknown, proses: string, kode: string, peta: PetaDikecualikan = PETA_GLOBAL): boolean =>
  !!peta.get(kunci(panelId, proses))?.has(kode)

// Versi hanya naik bila ISI peta berubah - muat ulang yang hasilnya sama (mis. tabel tetap kosong) tidak memicu render ulang.
// (A2) status ikut sidik: tanda dibatalkan lalu ditandai ulang dgn status lain tetap memicu render ulang label. Tanpa status = sidik lama.
const sidik = (peta: PetaDikecualikan, status: PetaStatusDikecualikan = new Map()) =>
  [...peta].map(([k, s]) => k + ':' + [...s].sort().join(',')).sort().join(';') + (status.size ? '#' + [...status].map(([k, v]) => k + '=' + v).sort().join(';') : '')
export function setPetaDikecualikanGlobal(peta: PetaDikecualikan, status: PetaStatusDikecualikan = new Map()): void {
  const berubah = sidik(peta, status) !== sidik(PETA_GLOBAL, STATUS_GLOBAL)
  PETA_GLOBAL = peta
  STATUS_GLOBAL = status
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

// (A3a, 29 Des 2026) SEMUA kode relevan-aktif (diberikan pemanggil) utk panel x proses bertanda - sendiri ATAU lewat '*'.
// Daftar kosong / tanpa tanda -> false (tanpa tanda = perilaku lama persis). Dipakai proses per komponen (WIRING dll):
// semua bertanda = proses TIDAK BERLAKU utk panel ini (bukan 0%). Pola sama dgn busbarSemuaDitandai.
export function semuaKodeRelevanDitandai(panelId: unknown, proses: string, kodes: readonly string[], peta: PetaDikecualikan = PETA_GLOBAL): boolean {
  const s = peta.get(kunci(panelId, proses))
  if (!s || s.size === 0 || kodes.length === 0) return false
  if (s.has(KODE_SELURUH_PROSES)) return true
  return kodes.every((k) => s.has(k))
}

// BUSBAR TIDAK BERLAKU utk panel ini (keputusan user 23 Des 2026): ada tanda '*' ATAU SETIAP kode master jenis panelnya
// (getBusbarKomponen(tipe), diberikan pemanggil) bertanda. SENGAJA bukan patokan "daftar kosong": panel tanpa data busbar
// juga menghasilkan daftar kosong dan harus tetap dihitung seperti sebelumnya. Master kosong -> false.
export function busbarSemuaDitandai(panelId: unknown, masterKodes: readonly string[], peta: PetaDikecualikan = PETA_GLOBAL): boolean {
  const s = peta.get(kunci(panelId, 'BUSBAR'))
  if (!s || s.size === 0) return false
  if (s.has(KODE_SELURUH_PROSES)) return true
  return masterKodes.length > 0 && masterKodes.every((k) => s.has(k))
}
