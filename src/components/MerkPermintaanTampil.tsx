// TAMPILAN MERK ITEM PERMINTAAN (admin, 1 Des 2026). Aturan isi dari lib/merkPermintaan (satu sumber, salinan identik
// di vista-pekerja). Gaya: kelas pbt-merk* di styles/permintaanTabelCss.ts (tanpa kata "card"/"modal", ada pasangan gelap).
// (3 Des 2026) merk diganti Gudang: merk diminta DICORET -> merk dikeluarkan tebal + tanda "Merk diganti Gudang" + alasan.
import {
  merkTampil, TEKS_MERK_KOSONG, merkBelumDipilih, LABEL_MERK_BELUM_DIPILIH, JUDUL_MERK_BELUM_DIPILIH,
  merkDiganti, labelMerkGanti, alasanTampil, type ItemMerkGanti,
} from '../lib/merkPermintaan'

export type ItemMerk = ItemMerkGanti

/** Penanda kuning kecil - hanya item LAMA yang merknya belum tentu pilihan operator (tidak tampil bila merk diganti Gudang). */
export function TandaMerkBelumDipilih({ it }: { it: ItemMerk }) {
  if (!merkBelumDipilih(it) || merkDiganti(it)) return null
  return <span className="pbt-merk-cek" title={JUDUL_MERK_BELUM_DIPILIH}>⚠ {LABEL_MERK_BELUM_DIPILIH}</span>
}

/** Merk diganti Gudang: diminta dicoret -> dikeluarkan tebal + tanda + alasan. */
function MerkGanti({ it }: { it: ItemMerk }) {
  const m = merkTampil(it.merk), k = merkTampil(it.merk_dikeluarkan), alasan = alasanTampil(it.alasan_revisi_merk)
  return <>
    {m && <><s className="pbt-merk-coret">{m}</s> <span aria-hidden="true">→</span> </>}<span className="pbt-merk">{k || TEKS_MERK_KOSONG}</span>
    <span className="pbt-merk-ganti" title={it.merk_diganti_oleh ? `Oleh ${it.merk_diganti_oleh}` : undefined}>{labelMerkGanti(it.merk)}</span>
    {alasan && <span className="pbt-merk-alasan">Alasan: {alasan}{it.merk_diganti_oleh ? ` (${it.merk_diganti_oleh})` : ''}</span>}
  </>
}

/** Isi sel kolom "Merk" di tabel (tebal; "-" redup bila kosong). */
export function SelMerk({ it }: { it: ItemMerk }) {
  if (merkDiganti(it)) return <MerkGanti it={it} />
  const m = merkTampil(it.merk)
  return <>
    {m ? <span className="pbt-merk">{m}</span> : <span className="pbt-merk-kosong">{TEKS_MERK_KOSONG}</span>}
    <TandaMerkBelumDipilih it={it} />
  </>
}

/** Satu baris "Merk: ..." di bawah nama barang (dialog). */
export function BarisMerk({ it }: { it: ItemMerk }) {
  if (merkDiganti(it)) return <span className="pbt-merk-baris">Merk: <MerkGanti it={it} /></span>
  const m = merkTampil(it.merk)
  return <span className="pbt-merk-baris">
    Merk: {m ? <span className="pbt-merk">{m}</span> : <span className="pbt-merk-kosong">{TEKS_MERK_KOSONG}</span>}
    <TandaMerkBelumDipilih it={it} />
  </span>
}
