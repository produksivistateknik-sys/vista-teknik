// TAMPILAN REKAP PERMINTAAN BARANG - SATU sumber (4 Des 2026, redesign Arsip tahap 4): dulu baris/kelompok/pencarian rekap dihitung
// di PermintaanAdminTab saja; kini dipakai Rekap per Panel (PermintaanAdminTab, layar & cetak) DAN folder "Rekap permintaan barang"
// tab Arsip (components/RekapPermintaanTabel). Pengelompokan per merk dikeluarkan tetap kelompokRekapPerMerk (lib/rekapPermintaanArsip,
// salinan identik di Rekap Gudang vista-pekerja). Fungsi murni.
import { kelompokRekapPerMerk, type ItemRekap, type BarisRekapMerk } from './rekapPermintaanArsip'
import { teksTandaKoreksi, type KoreksiPermintaan } from './koreksiPermintaan'
import { labelMerkGanti, TEKS_MERK_KOSONG } from './merkPermintaan'
import { bandingDivisiProduksi } from './urutanDivisi'

export const DIVISI_LABEL_REKAP: Record<string, string> = {
  mekanik: 'Mekanik', painting: 'Painting', assembling: 'Assembling',
  wiring_ctrl: 'Wiring Control', wiring_pwr: 'Wiring Power',
  qc: 'QC', nameplate: 'Nameplate', komponen: 'QS', gudang: 'Gudang', // label "Komponen"->"QS" (23 Sep 2026), key TETAP "komponen"
  admin: 'Admin', // permintaan yang diajukan LANGSUNG oleh admin (16 Sep 2026)
}
export const labelDivisiRekap = (k: string) => DIVISI_LABEL_REKAP[k] || k
// Urutan kelompok divisi = urutan proses produksi (lib/urutanDivisi, satu sumber).
export const bandingDivisiRekap = (a: string, b: string) => bandingDivisiProduksi(a, b, labelDivisiRekap)

// Baris rekap yang merknya diganti/dipilih Gudang: merk diminta yang bukan "-" & label ("dipilih" bila semua tanpa merk).
export const dimintaBermerk = (daftar: string[]) => daftar.filter(m => m !== TEKS_MERK_KOSONG)
export const labelMerkDiRekap = (daftar: string[]) => labelMerkGanti(dimintaBermerk(daftar)[0] ?? null)
// Tanggal keluar di rincian rekap - lengkap dgn tahun, WIB.
export const fmtTglKeluar = (d: string | null) => d ? new Date(d).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'

export type BarisRekapTampil = BarisRekapMerk & { koreksi: string | null }
export type GrupRekapTampil = { divisi: string; label: string; rows: BarisRekapTampil[] }

/** Baris per merk (+ tanda koreksi), hasil pencarian (nama / merk / merk diminta), dan kelompok per divisi (urut produksi). */
export function susunRekapTampil(items: ItemRekap[], koreksiPeta: Record<number, KoreksiPermintaan[]>, cari: string) {
  const rowsFull: BarisRekapTampil[] = kelompokRekapPerMerk(items).map(v => ({ ...v, koreksi: teksTandaKoreksi(v.ids, koreksiPeta, v.satuan) }))
  const q = cari.trim().toLowerCase()
  const rowsDisplayed = q ? rowsFull.filter(r => [r.nama, r.merk, ...r.merkDimintaDiganti].some(v => (v || '').toLowerCase().includes(q))) : rowsFull
  const map: Record<string, BarisRekapTampil[]> = {}
  rowsDisplayed.forEach(r => { (map[r.divisi] ||= []).push(r) })
  const grup: GrupRekapTampil[] = Object.keys(map).sort(bandingDivisiRekap).map(divisi => ({ divisi, label: labelDivisiRekap(divisi), rows: map[divisi] }))
  return { rowsFull, rowsDisplayed, grup }
}
