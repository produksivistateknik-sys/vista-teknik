// KALIMAT BERFOTO PROYEK LUAR (1 Des 2026, Tahap 2) - SATU sumber aturan kalimat & pengelompokan foto per kalimat
// (admin, nanti Word & HP operator - salin IDENTIK ke vista-pekerja saat Tahap 3). Data: proyek_luar_kalimat
// (migration 20261201020000) + foto jsonb entri dgn kunci kalimat_id / oleh / keluar_word.
//  - Pemecah baris SAMA dgn SQL pl_pecah_catatan (pangkas spasi/NBSP/BOM/ZWSP di ujung, baris kosong dilewati).
//  - Foto tanpa kalimat_id, atau kalimat_id yang menunjuk kalimat terhapus / kalimat entri lain = "Foto lainnya" (data lama
//    TIDAK pernah ditebak pasangannya - keputusan user).
//  - Urutan foto dalam satu kelompok = waktu unggah.
/* eslint-disable @typescript-eslint/no-explicit-any */

export type KalimatPL = {
  id: number; entri_id: number; urutan: number; teks: string
  dibuat_oleh: string; dibuat_pada: string; diubah_oleh?: string | null; diubah_pada?: string | null; dihapus_pada?: string | null
}
export type FotoKalimatPL = {
  url: string; uploaded_at?: string; mime?: string; name?: string; thumb?: string | null
  kalimat_id?: number | string | null; oleh?: string | null; keluar_word?: boolean
}

/** (2 Des 2026, keputusan user) istilah TAMPILAN "kalimat" = "pekerjaan". Data/RPC/kolom tetap bernama kalimat; pesan galat
 * RPC Proyek Luar (teksnya masih "kalimat" di SQL) dilewatkan fungsi ini sebelum ditampilkan. */
export const istilahPL = (s: string | null | undefined): string =>
  String(s ?? '').replace(/\bkalimat\b/g, 'pekerjaan').replace(/\bKalimat\b/g, 'Pekerjaan').replace(/\bKALIMAT\b/g, 'PEKERJAAN')
/** galat RPC dgn pesan sudah memakai istilah tampilan (kode/detail tetap) */
export const galatPL = <T,>(e: T): T => (e && typeof e === 'object' && 'message' in (e as any) ? { ...(e as any), message: istilahPL((e as any).message) } : e)

const UJUNG = /^[\s\u00a0\ufeff\u200b]+|[\s\u00a0\ufeff\u200b]+$/g
/** Teks banyak baris -> kalimat (sama dgn SQL pl_pecah_catatan). */
export const pecahKalimatPL = (teks: string | null | undefined): string[] =>
  String(teks || '').split(/\r?\n/).map((s) => s.replace(UJUNG, '')).filter(Boolean)

/** Teks kalimat utk tampil/Word: nomor/butir yang diketik operator ("1. ", "2) ", "- ") dibuang (sama dgn poinCatatanPL). */
export const teksKalimatTampil = (t: string): string =>
  String(t || '').trim().replace(/^(\d{1,3}\s*[.)]|[-•*])\s+/, '').trim() || String(t || '').trim()

/** Kalimat aktif satu entri, urut tampil. */
export const kalimatEntriPL = (semua: KalimatPL[] | undefined, entriId: number): KalimatPL[] =>
  (semua || []).filter((k) => Number(k.entri_id) === Number(entriId) && !k.dihapus_pada)
    .sort((a, b) => a.urutan - b.urutan || a.id - b.id)

const urutWaktu = (a: FotoKalimatPL, b: FotoKalimatPL) => String(a.uploaded_at || '').localeCompare(String(b.uploaded_at || ''))

/** Foto entri dikelompokkan per kalimat aktif entri itu; sisanya "Foto lainnya". */
export function kelompokFotoPL(foto: FotoKalimatPL[] | null | undefined, kalimatAktif: KalimatPL[]): { perKalimat: Map<number, FotoKalimatPL[]>; lainnya: FotoKalimatPL[] } {
  const ids = new Set(kalimatAktif.map((k) => Number(k.id)))
  const perKalimat = new Map<number, FotoKalimatPL[]>()
  const lainnya: FotoKalimatPL[] = []
  for (const f of (Array.isArray(foto) ? foto : []).filter((x) => x?.url)) {
    const kid = f.kalimat_id == null || f.kalimat_id === '' ? NaN : Number(f.kalimat_id)
    if (Number.isFinite(kid) && ids.has(kid)) { if (!perKalimat.has(kid)) perKalimat.set(kid, []); perKalimat.get(kid)!.push(f) }
    else lainnya.push(f)
  }
  perKalimat.forEach((fs) => fs.sort(urutWaktu))
  lainnya.sort(urutWaktu)
  return { perKalimat, lainnya }
}

const nm = (s: any) => String(s || '').trim().toLowerCase()
/** "Baru" (dibuat orang lain sesudah batas terakhir admin melihat) - aturan SAMA dgn RPC ringkasan_pembaruan_proyek_luar. */
export const baruPL = (waktu: string | null | undefined, oleh: string | null | undefined, batasMs: number | null, saya: string): boolean => {
  if (batasMs == null || !waktu) return false
  const t = Date.parse(waktu)
  return Number.isFinite(t) && t > batasMs && nm(oleh) !== nm(saya)
}

// Warna status kartu/rincian Proyek Luar (garis atas & lencana status).
export const WARNA_STATUS_PL: Record<string, { garis: string; fg: string; bg: string; label: string }> = {
  berlangsung: { garis: '#2563eb', fg: '#1d4ed8', bg: '#dbeafe', label: 'Berlangsung' },
  selesai: { garis: '#16a34a', fg: '#15803d', bg: '#dcfce7', label: 'Selesai' },
}

/** Inisial pembuat utk kartu ("Ahmad Rizki" -> "AR"). */
export const inisialPL = (nama: string | null | undefined): string =>
  String(nama || '?').trim().split(/\s+/).slice(0, 2).map((s) => s[0] || '').join('').toUpperCase() || '?'
