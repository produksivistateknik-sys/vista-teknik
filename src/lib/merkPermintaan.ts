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

// ── MERK DIKELUARKAN GUDANG (3 Des 2026, migrations/20261203010000) ──
// Gudang boleh mengeluarkan merk lain bila merk yang diminta kosong/habis (alasan wajib). Kolom merk = merk DIMINTA (tetap);
// merk_dikeluarkan / komponen_master_id_dikeluarkan / alasan_revisi_merk / merk_diganti_oleh / merk_diganti_pada = penggantian.
// RPC proses_pemenuhan_permintaan 7 argumen - kirim KETUJUH kunci (null eksplisit), kunci undefined membuat PostgREST mencari fungsi lain.
export type ItemMerkGanti = {
  merk?: string | null; merk_belum_dipilih?: boolean | null
  merk_dikeluarkan?: string | null; alasan_revisi_merk?: string | null; merk_diganti_oleh?: string | null; merk_diganti_pada?: string | null
}
/** true bila Gudang mengeluarkan merk lain dari yang diminta. */
export const merkDiganti = (it: ItemMerkGanti | null | undefined): boolean => !!it?.merk_diganti_pada
/** Merk yang BENAR-BENAR dikeluarkan (pengganti bila diganti, selain itu merk diminta) - null bila kosong. */
export const merkAkhir = (it: ItemMerkGanti | null | undefined): string | null =>
  merkDiganti(it) ? merkTampil(it?.merk_dikeluarkan) ?? merkTampil(it?.merk) : merkTampil(it?.merk)
/** Merk sama (abaikan huruf besar/kecil & spasi di ujung) - seperti server (lower+btrim); bedanya teks "null"/"undefined" dianggap kosong,
 *  karena itu ketikan yang merkTampil-nya null DITOLAK di modal (tidak pernah dikirim). */
export const merkSama = (a: unknown, b: unknown): boolean => (merkTampil(a) ?? '').toLowerCase() === (merkTampil(b) ?? '').toLowerCase()
export const LABEL_MERK_DIGANTI = 'Merk diganti Gudang'
export const MIN_ALASAN_MERK = 3
export const MAKS_MERK = 100
export const MAKS_ALASAN_MERK = 500
/** Alasan cepat penggantian merk (pilihan "Lainnya" = teks bebas). */
export const alasanCepatMerk = (merkDiminta: string | null) => merkDiminta
  ? [`Stok merk ${merkDiminta} kosong`, 'Merk pengganti setara']
  : ['Merk tidak ditentukan peminta', 'Merk yang tersedia di gudang']

// (2 Des 2026, merk dipilih di baris Gudang) Permintaan TANPA merk: Gudang memilih merk dari master tanpa alasan wajib - HP mengisi
// alasan otomatis ALASAN_TANPA_MERK (server tetap mewajibkan alasan; tanpa SQL baru) dan tampilan menulis "Merk dipilih Gudang".
export const LABEL_MERK_DIPILIH = 'Merk dipilih Gudang'
export const ALASAN_TANPA_MERK = 'Permintaan tanpa merk - dipilih Gudang'
/** Label penggantian: "Merk dipilih Gudang" bila operator tidak meminta merk tertentu, selain itu "Merk diganti Gudang". */
export const labelMerkGanti = (merkDiminta: unknown): string => (merkTampil(merkDiminta) ? LABEL_MERK_DIGANTI : LABEL_MERK_DIPILIH)
/** Alasan yang perlu ditampilkan (alasan otomatis permintaan tanpa merk disembunyikan - sudah tersirat di label). */
export const alasanTampil = (alasan: unknown): string | null => {
  const a = typeof alasan === 'string' ? alasan.trim() : ''
  return a && a !== ALASAN_TANPA_MERK ? a : null
}
