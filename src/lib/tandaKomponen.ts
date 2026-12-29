// MENU "TIDAK DIPERLUKAN" DETAIL PROGRESS (A2, 28 Des 2026) - pembungkus RPC + gerbang tampil + alur dialog (MURNI, tanpa React).
// Desain: supabase/BUSBAR_TIDAK_DIPERLUKAN_DESAIN.md; RPC di migrasi 20261221020000_komponen_status_rpc.sql (DRAF, belum dijalankan):
//   pratinjau_tandai_komponen (baca saja), tandai_komponen_tidak_diperlukan, batalkan_tanda_komponen. p_aktor = {"admin": username}.
// Aturan klien:
// - SATU panggilan RPC per aksi (anon: statement_timeout 3 dtk); TIDAK ADA pengulangan otomatis (galat apa pun = pesan + tombol manual).
// - tandai mengirim p_timer_ids_diharapkan = timer_ids pratinjau APA ADANYA (guard P1 server); '*' tanpa daftar tidak pernah terkirim.
// - Klik ganda: satu panggilan (kunci kirim).
// - Gerbang tampil: flag build VITE_FITUR_TIDAK_DIPERLUKAN === '1' DAN divisi persis 'admin'. Ini kontrol aplikasi, bukan batas keamanan
//   (server _pks_aktor memeriksa akun; lihat bagian Keamanan di desain).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { aktorAdmin } from './inventaris'
import { KODE_SELURUH_PROSES, PROSES_BOLEH_SEMUA, KODE_BUSBAR_RESMI } from './kodeDikecualikan'

// ── Gerbang ──
export const fiturTidakDiperlukanAktif = (): boolean => import.meta.env?.VITE_FITUR_TIDAK_DIPERLUKAN === '1'
export const bolehTandaiTidakDiperlukan = (user: any, fiturAktif: boolean = fiturTidakDiperlukanAktif()): boolean =>
  fiturAktif === true && user?.divisi === 'admin'
// Sasaran yang diberi titik masuk: '*' utk BUSBAR/WIRING CONTROL/WIRING POWER; per kode hanya 9 kode BUSBAR resmi (WIRING belum per kode).
export const sasaranDidukung = (kode: string, proses: string): boolean =>
  kode === KODE_SELURUH_PROSES ? PROSES_BOLEH_SEMUA.includes(proses) : proses === 'BUSBAR' && KODE_BUSBAR_RESMI.includes(kode)

// ── Bentuk hasil RPC (jsonb) ──
export type JejakTanda = { progres?: number; progres_legacy?: number; tahap_maks?: number; punya_data?: boolean; ada_timer?: boolean;
  ada_timer_jalan?: boolean; ada_checkpoint?: boolean; seluruh_proses?: boolean; kode_berjejak?: string[]; ada_jejak?: boolean }
export type HasilPratinjau = {
  hasil: 'akan_ditandai' | 'sudah_ditandai' | 'tercakup_seluruh_proses'
  status_dipakai: 'tidak_diperlukan' | 'tidak_dipakai' | null
  status_aktif: string | null
  jejak: JejakTanda
  timer_jalan: number; pekerja_terdampak: number
  timer_ids: number[]; pekerja_ids: number[]
  tercakup_seluruh_proses: boolean
  panel?: string; proyek?: string; wo_number?: string
}
export type Sasaran = { panelId: number; panelNama: string; woNumber: string; kode: string; proses: string }

export class GalatTanda extends Error {
  code: string
  constructor(pesan: string, code: string) { super(pesan); this.name = 'GalatTanda'; this.code = code }
}
async function panggil(db: any, nama: string, arg: Record<string, unknown>): Promise<any> {
  const { data, error } = await db.rpc(nama, arg)
  if (error) {
    console.error(`[tanda komponen] ${nama} gagal:`, error)
    throw new GalatTanda(String(error.message || error), String(error.code || ''))
  }
  if (data == null || typeof data !== 'object') {
    console.error(`[tanda komponen] ${nama}: jawaban server kosong/tidak dikenal:`, data)
    throw new GalatTanda('Jawaban server tidak dikenal - tidak ada yang diubah dari sisi aplikasi; muat ulang halaman.', 'KLIEN')
  }
  return data
}

export const objekTanda = (kode: string, proses: string): string => (kode === KODE_SELURUH_PROSES ? 'seluruh proses ' + proses : kode + ' ' + proses)
export const labelStatus = (status: string | null | undefined): string => (status === 'tidak_dipakai' ? 'tidak dipakai' : 'tidak diperlukan')

// Validasi teks SAMA dgn server (btrim 5-500; catatan <= 2000). Mengembalikan pesan galat atau null.
// (A2.1 K3) panjang dihitung PER KARAKTER (Array.from = code point), sama dgn length() PostgreSQL - bukan .length (unit UTF-16,
// emoji = 2). Catatan diukur setelah trim karena yang dikirim adalah teks ter-trim.
export const panjangKarakter = (teks: string): number => Array.from(teks || '').length
export const galatAlasan = (alasan: string): string | null => {
  const n = panjangKarakter((alasan || '').trim())
  return n < 5 ? 'Alasan wajib diisi, minimal 5 huruf.' : n > 500 ? 'Alasan maksimal 500 huruf.' : null
}
export const galatCatatan = (catatan: string): string | null => (panjangKarakter((catatan || '').trim()) > 2000 ? 'Catatan maksimal 2000 huruf.' : null)

export async function pratinjauTanda(db: any, user: any, s: Pick<Sasaran, 'panelId' | 'kode' | 'proses'>): Promise<HasilPratinjau> {
  const d = await panggil(db, 'pratinjau_tandai_komponen', { p_aktor: aktorAdmin(user), p_panel_id: s.panelId, p_kode: s.kode, p_proses: s.proses })
  if (!['akan_ditandai', 'sudah_ditandai', 'tercakup_seluruh_proses'].includes(d.hasil)) throw new GalatTanda('Hasil pratinjau tidak dikenal: ' + String(d.hasil), 'KLIEN')
  return d as HasilPratinjau
}
// timerIds = timer_ids pratinjau APA ADANYA. '*' WAJIB punya daftar (boleh []) - tanpa daftar = ditolak DI KLIEN, tidak dikirim.
export async function tandaiTidakDiperlukan(db: any, user: any, s: Pick<Sasaran, 'panelId' | 'kode' | 'proses'>,
  isian: { alasan: string; catatan?: string; timerIds: number[] | null | undefined }): Promise<any> {
  if (s.kode === KODE_SELURUH_PROSES && !Array.isArray(isian.timerIds))
    throw new GalatTanda('Daftar timer dari pratinjau tidak ada - buka pratinjau lagi. Tidak ada yang dikirim.', 'KLIEN')
  const gA = galatAlasan(isian.alasan); if (gA) throw new GalatTanda(gA, 'KLIEN')
  const gC = galatCatatan(isian.catatan || ''); if (gC) throw new GalatTanda(gC, 'KLIEN')
  return panggil(db, 'tandai_komponen_tidak_diperlukan', {
    p_aktor: aktorAdmin(user), p_panel_id: s.panelId, p_kode: s.kode, p_proses: s.proses,
    p_alasan: isian.alasan.trim(), p_catatan: (isian.catatan || '').trim() || null,
    p_timer_ids_diharapkan: Array.isArray(isian.timerIds) ? isian.timerIds : null,
  })
}
export async function batalkanTanda(db: any, user: any, s: Pick<Sasaran, 'panelId' | 'kode' | 'proses'>, alasan: string): Promise<any> {
  const gA = galatAlasan(alasan); if (gA) throw new GalatTanda(gA, 'KLIEN')
  return panggil(db, 'batalkan_tanda_komponen', { p_aktor: aktorAdmin(user), p_panel_id: s.panelId, p_kode: s.kode, p_proses: s.proses, p_alasan: alasan.trim() })
}

// ── Pesan galat (banner di dalam dialog) ──
export type Banner = { warna: 'hijau' | 'merah' | 'kuning'; teks: string; aksi: 'muatUlangPratinjau' | 'tutupPesan' | null }
export function bannerGalat(e: unknown): Banner {
  const code = (e as any)?.code ? String((e as any).code) : ''
  const teks = String((e as any)?.message || e || 'Galat tidak dikenal')
  if (code === '55000') return { warna: 'merah', teks, aksi: 'muatUlangPratinjau' }
  if (code === '55P03') return { warna: 'kuning', teks: 'Panel ini sedang disimpan admin lain. Tidak ada yang diubah, coba lagi sebentar.', aksi: 'tutupPesan' }
  if (code === '57014') return { warna: 'kuning', teks: 'Server terlalu lama menjawab. Tidak ada yang tersimpan, coba lagi.', aksi: 'tutupPesan' }
  return { warna: 'merah', teks, aksi: null } // 42501, 22023, galat jaringan, dan lainnya: teks server apa adanya
}

// ── Kunci kirim (klik ganda = satu panggilan) ──
export function buatKunciKirim() {
  let sibuk = false
  return {
    sibuk: () => sibuk,
    async jalankan<T>(fn: () => Promise<T>): Promise<{ jalan: boolean; nilai?: T }> {
      if (sibuk) return { jalan: false }
      sibuk = true
      try { return { jalan: true, nilai: await fn() } } finally { sibuk = false }
    },
  }
}

// ── Alur dialog (tandai / batal) ──
export type ModeAlur = 'tandai' | 'batal'
export type KeadaanAlur = {
  tahap: 'memuat' | 'siap' | 'galatMuat' | 'mengirim'
  pratinjau: HasilPratinjau | null
  banner: Banner | null
  // (A2.1 K2) true setelah 55000 (timer berubah) / daftar timer hilang: daftar timer pratinjau sudah BASI. Tombol utama menjadi
  // "Muat ulang pratinjau" dan kirim() menolak sampai pratinjau berhasil dimuat ulang.
  perluMuatUlang: boolean
}
export type HasilBerhasil = { teks: string }
// onBerhasil dipanggil SEKALI setelah server menyimpan (atau menyatakan sudah tersimpan) - pemanggil menutup dialog, menampilkan
// banner hijau, dan memuat ulang daftar tanda.
export function buatAlurTanda(opsi: { db: any; user: any; sasaran: Sasaran; mode: ModeAlur; statusAktif?: string | null; onBerhasil: (h: HasilBerhasil) => void }) {
  const { db, user, sasaran, mode } = opsi
  const kunci = buatKunciKirim()
  let st: KeadaanAlur = { tahap: mode === 'tandai' ? 'memuat' : 'siap', pratinjau: null, banner: null, perluMuatUlang: false }
  const pendengar = new Set<() => void>()
  let urutanMuat = 0
  const set = (p: Partial<KeadaanAlur>) => { st = { ...st, ...p }; pendengar.forEach((f) => f()) }
  const obj = objekTanda(sasaran.kode, sasaran.proses)

  async function muatPratinjau(): Promise<void> {
    if (mode !== 'tandai' || kunci.sibuk()) return
    const ke = ++urutanMuat
    set({ tahap: 'memuat', banner: null })
    try {
      const p = await pratinjauTanda(db, user, sasaran)
      if (ke !== urutanMuat) return
      set({ tahap: 'siap', pratinjau: p, perluMuatUlang: false })
    } catch (e) {
      if (ke !== urutanMuat) return
      // pratinjau null sudah memblokir kirim; perluMuatUlang dilepas supaya tombol "Muat ulang pratinjau" di banner tampil (A2.1)
      set({ tahap: 'galatMuat', pratinjau: null, perluMuatUlang: false, banner: { ...bannerGalat(e), aksi: 'muatUlangPratinjau' } })
    }
  }

  async function kirim(isian: { alasan: string; catatan?: string }): Promise<'terkirim' | 'ditolakKlien' | 'sibuk'> {
    if (kunci.sibuk() || st.tahap === 'mengirim') return 'sibuk'
    if (galatAlasan(isian.alasan) || galatCatatan(isian.catatan || '')) return 'ditolakKlien'
    if (mode === 'tandai' && (st.tahap !== 'siap' || st.perluMuatUlang || st.pratinjau?.hasil !== 'akan_ditandai')) return 'ditolakKlien'
    const timerIds = st.pratinjau?.timer_ids
    if (mode === 'tandai' && sasaran.kode === KODE_SELURUH_PROSES && !Array.isArray(timerIds)) {
      set({ perluMuatUlang: true, banner: { warna: 'merah', teks: 'Daftar timer dari pratinjau tidak ada - muat ulang pratinjau. Tidak ada yang dikirim.', aksi: 'muatUlangPratinjau' } })
      return 'ditolakKlien'
    }
    const r = await kunci.jalankan(async () => {
      set({ tahap: 'mengirim', banner: null })
      try {
        if (mode === 'tandai') {
          const h = await tandaiTidakDiperlukan(db, user, sasaran, { alasan: isian.alasan, catatan: isian.catatan, timerIds })
          if (h.hasil === 'ditandai') {
            const n = Array.isArray(h.timer_dihentikan) ? h.timer_dihentikan.length : 0
            set({ tahap: 'siap' })
            opsi.onBerhasil({ teks: `Ditandai ${labelStatus(h.status)}: ${obj}. ${n} timer ditutup.` })
          } else if (h.hasil === 'sudah_ditandai' || h.hasil === 'tercakup_seluruh_proses') {
            // admin lain lebih dulu: tidak ada yang ditulis, tanda yang ada tetap
            set({ tahap: 'siap' })
            opsi.onBerhasil({ teks: (h.hasil === 'sudah_ditandai' ? `${obj} sudah ditandai ${labelStatus(h.status)}` : `${obj} sudah tercakup tanda seluruh proses ${sasaran.proses}`) + ' (oleh simpanan lain). Tidak ada yang diubah, 0 timer ditutup.' })
          } else {
            set({ tahap: 'siap', banner: { warna: 'merah', teks: 'Hasil simpan tidak dikenal: ' + String(h.hasil) + '. Muat ulang halaman untuk melihat keadaan terbaru.', aksi: null } })
          }
        } else {
          const h = await batalkanTanda(db, user, sasaran, isian.alasan)
          if (h.hasil === 'dibatalkan') { set({ tahap: 'siap' }); opsi.onBerhasil({ teks: `Tanda ${labelStatus(h.status)} dibatalkan: ${obj}.` }) }
          else if (h.hasil === 'tidak_ada_tanda_aktif') { set({ tahap: 'siap' }); opsi.onBerhasil({ teks: `Tidak ada tanda aktif untuk ${obj} (mungkin sudah dibatalkan admin lain). Tidak ada yang diubah.` }) }
          else set({ tahap: 'siap', banner: { warna: 'merah', teks: 'Hasil batal tidak dikenal: ' + String(h.hasil) + '. Muat ulang halaman.', aksi: null } })
        }
      } catch (e) {
        const b = bannerGalat(e)
        // TANPA kirim ulang otomatis. 55000 (timer berubah sejak pratinjau): daftar timer lama basi -> wajib muat ulang pratinjau (K2).
        set({ tahap: 'siap', banner: b, perluMuatUlang: st.perluMuatUlang || (mode === 'tandai' && b.aksi === 'muatUlangPratinjau') })
      }
    })
    return r.jalan ? 'terkirim' : 'sibuk'
  }

  return {
    keadaan: () => st,
    dengar: (f: () => void) => { pendengar.add(f); return () => { pendengar.delete(f) } },
    muatPratinjau,
    kirim,
    tutupPesan: () => set({ banner: null }),
    sibuk: () => kunci.sibuk() || st.tahap === 'mengirim',
  }
}
export type AlurTanda = ReturnType<typeof buatAlurTanda>

// ── Info tampilan (data yang SUDAH dimuat aplikasi, tanpa query baru) ──
// Sudah dirilis ke HP operator: baris renhar tanggal >= hariIni milik baris raw_schedule panel x proses ini, kode ada di
// komponen_released ('*' = semua kode yang dirilis di proses itu). renhar = window muat App (bukan semua histori).
export function rilisKeHp(renhar: any[] | undefined, rawData: any[] | undefined, panelId: number, proses: string, kode: string, hariIni: string): string[] {
  const rawIds = new Set((rawData || []).filter((r: any) => Number(r.panel_id ?? r.panelId) === Number(panelId) && r.proses === proses).map((r: any) => String(r.id)))
  if (!rawIds.size) return []
  const hasil = new Set<string>()
  for (const h of renhar || []) {
    if (!rawIds.has(String(h?.raw_id ?? h?.rawId)) || !h?.tanggal || String(h.tanggal) < hariIni) continue
    for (const k of (h.komponen_released || []) as string[]) {
      if (!k || String(k).startsWith('__')) continue
      if (kode === KODE_SELURUH_PROSES || k === kode) hasil.add(`${k} (${h.tanggal}${h.wp ? ', ' + h.wp : ''})`)
    }
  }
  return [...hasil].sort()
}
export const namaPekerja = (pekerja: any[] | undefined, ids: number[] | undefined): string[] => {
  const m = new Map((pekerja || []).map((p: any) => [String(p.id), String(p.nama || p.name || '')]))
  return (ids || []).map((id) => m.get(String(id)) || `pekerja #${id}`)
}
