// TAMPILAN MERK ITEM PERMINTAAN (admin, 1 Des 2026). Aturan isi dari lib/merkPermintaan (satu sumber, salinan identik
// di vista-pekerja). Gaya: kelas pbt-merk* di styles/permintaanTabelCss.ts (tanpa kata "card"/"modal", ada pasangan gelap).
import {
  merkTampil, TEKS_MERK_KOSONG, merkBelumDipilih, LABEL_MERK_BELUM_DIPILIH, JUDUL_MERK_BELUM_DIPILIH,
} from '../lib/merkPermintaan'

export type ItemMerk = { merk?: string | null; merk_belum_dipilih?: boolean | null }

/** Penanda kuning kecil - hanya item LAMA yang merknya belum tentu pilihan operator. */
export function TandaMerkBelumDipilih({ it }: { it: ItemMerk }) {
  if (!merkBelumDipilih(it)) return null
  return <span className="pbt-merk-cek" title={JUDUL_MERK_BELUM_DIPILIH}>⚠ {LABEL_MERK_BELUM_DIPILIH}</span>
}

/** Isi sel kolom "Merk" di tabel (tebal; "-" redup bila kosong). */
export function SelMerk({ it }: { it: ItemMerk }) {
  const m = merkTampil(it.merk)
  return <>
    {m ? <span className="pbt-merk">{m}</span> : <span className="pbt-merk-kosong">{TEKS_MERK_KOSONG}</span>}
    <TandaMerkBelumDipilih it={it} />
  </>
}

/** Satu baris "Merk: ..." di bawah nama barang (dialog). */
export function BarisMerk({ it }: { it: ItemMerk }) {
  const m = merkTampil(it.merk)
  return <span className="pbt-merk-baris">
    Merk: {m ? <span className="pbt-merk">{m}</span> : <span className="pbt-merk-kosong">{TEKS_MERK_KOSONG}</span>}
    <TandaMerkBelumDipilih it={it} />
  </span>
}
