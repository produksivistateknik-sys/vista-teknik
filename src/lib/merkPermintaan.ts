// MERK DI PERMINTAAN BARANG (1 Des 2026) - satu sumber aturan tampil merk item permintaan. Salinan IDENTIK di
// vista-teknik/src/lib/merkPermintaan.ts & vista-pekerja/src/lib/merkPermintaan.ts - ubah keduanya bersamaan.
// Sumber data: permintaan_item.merk (salinan komponen_master.merk saat item dibuat, trigger isi_merk_permintaan_item,
// migrations/20261201010000) & permintaan_item.merk_belum_dipilih (data lama: nama punya >1 merk di master dan daftar
// pilihan dulu hanya menampilkan nama -> merk belum tentu pilihan operator).

/** Merk siap tampil, atau null bila kosong/spasi/teks "null"/"undefined" (tampilkan TEKS_MERK_KOSONG). */
export const merkTampil = (merk: unknown): string | null => {
  const s = typeof merk === 'string' ? merk.trim() : ''
  return s && !/^(null|undefined)$/i.test(s) ? s : null
}

export const TEKS_MERK_KOSONG = '-'

/** true hanya untuk item LAMA yang merknya belum tentu pilihan operator. */
export const merkBelumDipilih = (it: { merk_belum_dipilih?: boolean | null } | null | undefined): boolean =>
  it?.merk_belum_dipilih === true

export const LABEL_MERK_BELUM_DIPILIH = 'belum dipilih operator'
export const JUDUL_MERK_BELUM_DIPILIH =
  'Permintaan lama: nama barang ini punya beberapa merk di master, dan daftar pilihan saat itu belum menampilkan merk - merk ini belum tentu yang dimaksud operator. Pastikan ke peminta bila perlu.'
