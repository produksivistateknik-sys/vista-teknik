// URUTAN PROSES PER KOMPONEN (21 Okt 2026, keputusan user) - SATU sumber utk peringatan "urutan proses terbalik"
// di Raw Schedule (semua jalur pindah: seret, multi-pindah, potong/tempel, Pindahin, modal sel, Undo), tanda merah
// di sel, daftar pelanggaran, dan cek Kesehatan Data K17 (cermin SQL - ubah keduanya bersamaan).
// Fungsi murni: data panel & daftar proses relevan diberikan pemanggil.
//
// ATURAN = tabel database public.urutan_proses (22 Okt 2026, keputusan user: SATU sumber utk trigger kunci progres
// panels_validate_urutan_progres, peringatan ini, K17/K18 & cap qty vista-pekerja). Tidak ada salinan konstanta di
// aplikasi: gagal baca -> aturan kosong (peringatan & tanda merah mati sementara) + log_error_app; pengaman keras
// tetap trigger DB. Isi 22 Okt 2026:
//   POTONG -> BENDING -> STEL -> FINISHING -> RENDAM -> PAINTING -+-> RAKIT -> PASANG KOMPONEN
//                                                                 +-> WIRING CONTROL, WIRING POWER (sejajar RAKIT & satu sama lain)
//   BUSBAR, QC TEST, PACKING (dan NAMEPLATE/YELLOWMARK) tidak ada di tabel = dikecualikan.
//   pendahulu = kandidat berurutan; mode 'kunci' (ditolak DB utk progres) / 'peringatan' (hanya peringatan & cek).
// - Per KOMPONEN (panel x kode): hanya proses yang relevan utk kode itu (bom_proses_relevan lewat
//   getRelevantProsesForKode) yang dibandingkan; proses tak relevan dilompati.
// - Tanggal = tanggal RENCANA mulai: tanggal live (bukan jejak digeserKe) paling awal kode itu di proses itu.
// - Pelanggaran = proses sesudah MULAI LEBIH AWAL dari proses sebelumnya. Hari yang sama BOLEH.
// - Proses sebelumnya yang sudah 100% -> bukan pelanggaran. Proses sebelumnya sebagian -> tetap pelanggaran.
// - Pendahulu = kandidat pertama yang relevan DAN terjadwal (proses sebelumnya belum terjadwal -> dibandingkan ke
//   proses relevan terjadwal sebelum itu; bukan pelanggaran sendiri). Sama persis dgn K17.
// Sifatnya PERINGATAN (ada "Tetap pindahkan"), bukan blokir. Menggantikan "lock estafet" lama ModalJadwalSel
// (memblokir, cuma cek "sudah terjadwal", mati sejak 17 Jul 2026 dc89d12) - dihapus 21 Okt 2026.
import { useSyncExternalStore } from 'react'
import { supabase as supabaseAsli } from './supabase'
import { laporError } from './laporError'
import { PROSES_MEKANIK_TANDA, kodeDikecualikan } from './kodeDikecualikan'

export type AturanUrutan = { proses: string; pendahulu: string[]; mode: 'kunci' | 'peringatan' }
let ATURAN: AturanUrutan[] = []
let versiAturan = 0
const pendengarAturan = new Set<() => void>()
export function setAturanUrutan(a: AturanUrutan[]) { ATURAN = a; versiAturan++; pendengarAturan.forEach(f => f()) }
export const ambilAturanUrutan = () => ATURAN
// Versi aturan utk dependency useMemo (tanda merah dihitung ulang begitu aturan selesai dimuat).
export function useVersiAturanUrutan() {
  return useSyncExternalStore(f => { pendengarAturan.add(f); return () => { pendengarAturan.delete(f) } }, () => versiAturan)
}
// Dipanggil sekali saat aplikasi dibuka (App.tsx). false = gagal (aturan kosong, sudah dicatat).
export async function muatAturanUrutan(db: any = supabaseAsli): Promise<boolean> {
  const { data, error } = await (db as any).from('urutan_proses').select('proses,pendahulu,mode').order('proses').range(0, 999)
  if (error) {
    console.error('[urutan proses] gagal memuat tabel urutan_proses - peringatan urutan dimatikan sementara:', error)
    laporError('supabase_error', error, { aksi: 'muat urutan_proses' })
    setAturanUrutan([])
    return false
  }
  setAturanUrutan((data || []).map((r: any) => ({ proses: r.proses, pendahulu: r.pendahulu || [], mode: r.mode })))
  return true
}
const prosesDiurutkan = () => ATURAN.map(r => r.proses)

export type PelanggaranUrutan = {
  panelId: number
  kode: string
  prosesAwal: string; tglAwal: string; pctAwal: number
  prosesSesudah: string; tglSesudah: string
}
export const kunciPelanggaran = (p: PelanggaranUrutan) => `${p.panelId}|${p.kode}|${p.prosesAwal}|${p.prosesSesudah}`

export type KonteksUrutan = {
  panelById: (id: number) => { tipe?: string; checklist?: any; nama?: string } | undefined
  prosesRelevan: (kode: string, tipe: string) => string[] // getRelevantProsesForKode
  // (T1, 30 Des 2026) proses mekanik bertanda "tidak diperlukan" utk panel x kode -> dilewati (bukan pekerjaan), sama dgn trigger
  // panels_validate_urutan_progres & K17 (migrasi 20261230010000). Opsional: bawaan = bertandaUrutanBawaan (peta tanda global).
  bertanda?: (panelId: number, kode: string, proses: string) => boolean
}

// Bawaan: HANYA 7 proses mekanik (PROSES_MEKANIK_TANDA) yang tandanya berpengaruh pada urutan; tanda BUSBAR/WIRING tidak.
// Tanpa tanda pada 7 proses itu -> selalu false -> hasil sama persis dgn sebelum T1.
export const bertandaUrutanBawaan = (panelId: number, kode: string, proses: string): boolean =>
  PROSES_MEKANIK_TANDA.includes(proses) && kodeDikecualikan(panelId, proses, kode)

// Pendahulu `proses`: kandidat pertama di aturan yang relevan utk kode ini & lolos `syarat` (mis. terjadwal).
export function pendahuluProses(proses: string, relevan: string[], syarat: (p: string) => boolean = () => true): string | null {
  const r = ATURAN.find(x => x.proses === proses)
  if (!r) return null // proses dikecualikan
  return r.pendahulu.find(p => relevan.includes(p) && syarat(p)) || null
}

// Tanggal mulai rencana per "panelId|kode|proses" (live saja, jejak digeserKe tidak dihitung).
export function petaTanggalMulai(rows: any[]): Map<string, string> {
  const m = new Map<string, string>()
  for (const r of rows) {
    if (!prosesDiurutkan().includes(r.proses) || r.deleted_at) continue
    const pid = Number(r.panel_id ?? r.panelId)
    for (const [tgl, entri] of Object.entries<any>(r.schedule || {})) {
      for (const e of entri || []) for (const k of e.komponen || []) {
        if (typeof k !== 'string' || k.startsWith('__') || e.digeserKe?.[k]) continue
        const key = `${pid}|${k}|${r.proses}`
        const lama = m.get(key)
        if (!lama || tgl < lama) m.set(key, tgl)
      }
    }
  }
  return m
}

// Semua pelanggaran pada `rows` (boleh dibatasi ke panel tertentu).
export function cariPelanggaranUrutan(rows: any[], ctx: KonteksUrutan, hanyaPanel?: Set<number>): PelanggaranUrutan[] {
  const dipakai = hanyaPanel ? rows.filter(r => hanyaPanel.has(Number(r.panel_id ?? r.panelId))) : rows
  const mulai = petaTanggalMulai(dipakai)
  const komponen = new Set<string>()
  for (const key of mulai.keys()) { const i = key.lastIndexOf('|'); komponen.add(key.slice(0, i)) }
  const hasil: PelanggaranUrutan[] = []
  const bertanda = ctx.bertanda ?? bertandaUrutanBawaan
  for (const pk of komponen) {
    const j = pk.indexOf('|'); const panelId = Number(pk.slice(0, j)); const kode = pk.slice(j + 1)
    const panel = ctx.panelById(panelId)
    const cl = panel?.checklist?.[kode]
    if (!panel || !cl || !(Number(cl.qty) > 0)) continue
    // (T1) proses bertanda dibuang dari daftar relevan: tidak dicek sendiri & dilewati sbg pendahulu (kandidat berikutnya dipakai)
    const relevan = ctx.prosesRelevan(kode, panel.tipe || '').filter(p => prosesDiurutkan().includes(p) && !bertanda(panelId, kode, p))
    for (const x of relevan) {
      const tglX = mulai.get(`${panelId}|${kode}|${x}`)
      if (!tglX) continue
      const a = pendahuluProses(x, relevan, p => mulai.has(`${panelId}|${kode}|${p}`))
      if (!a) continue
      const tglA = mulai.get(`${panelId}|${kode}|${a}`)!
      if (!(tglX < tglA)) continue // hari sama / sesudah = boleh
      const pctA = Number(cl.progress?.[a]) || 0
      if (pctA >= 100) continue // proses sebelumnya sudah selesai
      hasil.push({ panelId, kode, prosesAwal: a, tglAwal: tglA, pctAwal: pctA, prosesSesudah: x, tglSesudah: tglX })
    }
  }
  return hasil
}

// Pelanggaran BARU akibat perubahan jadwal (rawId -> kolom baru, mis. {schedule}). Pelanggaran lama yang sudah ada
// tidak diperingatkan ulang (tetap terlihat merah). Hanya panel yang barisnya berubah yang dihitung.
export function pelanggaranUrutanBaru(rows: any[], perubahan: Map<number, any>, ctx: KonteksUrutan): PelanggaranUrutan[] {
  const panel = new Set<number>()
  for (const r of rows) if (perubahan.has(r.id) && perubahan.get(r.id)?.schedule !== undefined) panel.add(Number(r.panel_id ?? r.panelId))
  if (panel.size === 0) return []
  const sebelum = new Set(cariPelanggaranUrutan(rows, ctx, panel).map(kunciPelanggaran))
  const sesudahRows = rows.map(r => perubahan.has(r.id) ? { ...r, ...perubahan.get(r.id) } : r)
  return cariPelanggaranUrutan(sesudahRows, ctx, panel).filter(p => !sebelum.has(kunciPelanggaran(p)))
}

const fmtTgl = (d: string) => { const [, m, h] = d.split('-'); return `${Number(h)} ${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(m) - 1]}` }
// Satu baris teks pelanggaran, mis. "BENDING (21 Okt) sebelum POTONG (23 Okt, 0%)".
export function teksPelanggaran(p: PelanggaranUrutan): string {
  return `${p.prosesSesudah} (${fmtTgl(p.tglSesudah)}) dijadwalkan sebelum ${p.prosesAwal} (${fmtTgl(p.tglAwal)}, ${Math.round(p.pctAwal)}%)`
}

// Peta tanda merah: "panelId|kode|proses|tanggal mulai" -> teks pelanggaran. Chip proses sesudah & proses sebelum
// sama-sama ditandai di tanggal mulainya. Dipakai tampilan lama & per WP (satu sumber).
export function petaTandaUrutan(daftar: PelanggaranUrutan[]): Map<string, string[]> {
  const m = new Map<string, string[]>()
  const tambah = (k: string, t: string) => m.set(k, [...(m.get(k) || []), t])
  for (const p of daftar) {
    const t = teksPelanggaran(p)
    tambah(`${p.panelId}|${p.kode}|${p.prosesSesudah}|${p.tglSesudah}`, t)
    tambah(`${p.panelId}|${p.kode}|${p.prosesAwal}|${p.tglAwal}`, t)
  }
  return m
}
