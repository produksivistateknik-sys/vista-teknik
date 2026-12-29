// PEMUAT KOMPONEN DIKECUALIKAN (23 Des 2026, tahap 2 / A1 BUSBAR) - baca view v_komponen_dikecualikan_aktif (SELECT saja).
// Aturan (CLAUDE.md A.1/A.2): paginasi .range() 1000 baris dgn urutan tetap; daftar panel dipecah maks 1000 per panggilan;
// GAGAL-AMAN: query gagal = dianggap TIDAK ADA pengecualian (semua kode dipakai, sama dgn perilaku sebelum fitur ini) + catat galat.
// Logika saring murni: lib/kodeDikecualikan.ts.
import { supabase as supabaseAsli } from './supabase'
import { bangunPetaDikecualikan, bangunStatusDikecualikan, setPetaDikecualikanGlobal, type BarisDikecualikan } from './kodeDikecualikan'

const VIEW = 'v_komponen_dikecualikan_aktif'
const HALAMAN = 1000
export const MAKS_PANEL_PER_PANGGILAN = 1000

/* eslint-disable @typescript-eslint/no-explicit-any */
// panelIds tidak diberikan = semua baris aktif (tabel jarang terisi). Diberikan = hanya panel itu, dipecah per 1000.
export async function bacaKomponenDikecualikan(db: any = supabaseAsli, panelIds?: (number | string)[]): Promise<BarisDikecualikan[]> {
  let potongan: (number[] | null)[] = [null]
  if (panelIds !== undefined) {
    const unik = [...new Set(panelIds.map(Number).filter((n) => Number.isFinite(n)))]
    if (unik.length === 0) return []
    potongan = []
    for (let i = 0; i < unik.length; i += MAKS_PANEL_PER_PANGGILAN) potongan.push(unik.slice(i, i + MAKS_PANEL_PER_PANGGILAN))
  }
  const semua: BarisDikecualikan[] = []
  for (const ids of potongan) {
    for (let dari = 0; ; dari += HALAMAN) {
      let q = db.from(VIEW).select('panel_id,kode_komponen,proses,status')
      if (ids) q = q.in('panel_id', ids)
      const { data, error } = await q.order('status_id').range(dari, dari + HALAMAN - 1)
      if (error) throw new Error(`${VIEW} (baris ${dari}+): ${error.message || error}`)
      semua.push(...(data || []))
      if (!data || data.length < HALAMAN) break
    }
  }
  return semua
}

// Muat & pasang ke peta global (dipakai getPanelBusbarKomponen dkk). true = berhasil; false = gagal.
// (A1.1, 23 Des 2026) Gagal saat MUAT ULANG -> data terakhir yang berhasil TETAP dipakai (tidak berkedip jadi "semua dipakai").
// Gagal saat muat PERTAMA (belum pernah berhasil) -> peta dikosongkan = tidak ada pengecualian (perilaku sebelum fitur ini).
// Pesan ke pengguna (toast) urusan pemanggil - lihat pemuatPernahBerhasil().
let PERNAH_BERHASIL = false
export const pemuatPernahBerhasil = (): boolean => PERNAH_BERHASIL
// opsi.bolehPasang (bug-detector K1): false = hasil panggilan ini sudah usang (ada muat yang lebih baru) -> peta tidak diubah.
export async function muatKodeDikecualikanGlobal(db: any = supabaseAsli, opsi: { bolehPasang?: () => boolean } = {}): Promise<boolean> {
  const boleh = () => opsi.bolehPasang?.() ?? true
  try {
    const baris = await bacaKomponenDikecualikan(db)
    if (!boleh()) return true
    setPetaDikecualikanGlobal(bangunPetaDikecualikan(baris), bangunStatusDikecualikan(baris)) // (A2) + status utk label tampilan
    PERNAH_BERHASIL = true
    return true
  } catch (err) {
    if (PERNAH_BERHASIL) {
      console.error('[Komponen dikecualikan] gagal memuat ulang - data terakhir yang berhasil tetap dipakai:', err)
    } else {
      console.error('[Komponen dikecualikan] gagal memuat - dianggap TIDAK ADA pengecualian (semua kode dipakai):', err)
      if (boleh()) setPetaDikecualikanGlobal(new Map())
    }
    return false
  }
}

// (A2.1 M1, 29 Des 2026) PENJAGA URUTAN BERSAMA - semua pemuat ulang aplikasi (App: buka/tab kembali aktif; Detail Progress:
// setelah tandai/batal berhasil) WAJIB lewat sini, bukan muatKodeDikecualikanGlobal langsung. Satu penghitung di modul: hanya
// panggilan TERAKHIR yang boleh memasang peta, jadi hasil muat lama (mis. SELECT App yang berangkat sebelum RPC commit) tidak
// menimpa hasil yang lebih baru. Peta berubah -> versi naik -> App & semua pemakai useVersiDikecualikan dirender ulang.
// terbaru=false: ada muat yang lebih baru; pemanggil mengabaikan hasil (termasuk pesan gagal) karena muat terbaru yang menentukan.
let URUTAN_MUAT = 0
export async function muatKodeDikecualikanTerurut(db: any = supabaseAsli): Promise<{ ok: boolean; terbaru: boolean }> {
  const ke = ++URUTAN_MUAT
  const ok = await muatKodeDikecualikanGlobal(db, { bolehPasang: () => ke === URUTAN_MUAT })
  return { ok, terbaru: ke === URUTAN_MUAT }
}
