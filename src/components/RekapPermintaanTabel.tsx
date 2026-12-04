// TABEL REKAP PERMINTAAN BARANG (4 Des 2026, redesign Arsip tahap 4) - SATU komponen tampilan utk Rekap per Panel
// (PermintaanAdminTab) DAN folder "Rekap permintaan barang" tab Arsip, supaya tidak ada dua versi. Isi tabel (kolom Merk + tanda
// Merk diganti/dipilih Gudang, tanda koreksi) & accordion rincian riwayat keluar (dimuat malas, boleh beberapa terbuka, aria-expanded,
// galat + Coba lagi) DIPINDAH APA ADANYA dari PermintaanAdminTab. Data baris dari lib/rekapTampil (susunRekapTampil).
// Rincian terikat ke `items` (cakupan): data/cakupan berubah -> semua rincian tertutup & hasil muat lama dibuang.
import { Fragment, useRef, useState, type CSSProperties } from 'react'
import { muatRincianRekap, type ItemRekap, type RincianRekap } from '../lib/rekapPermintaanArsip'
import { TEKS_MERK_KOSONG } from '../lib/merkPermintaan'
import { labelDivisiRekap, dimintaBermerk, labelMerkDiRekap, fmtTglKeluar, type BarisRekapTampil, type GrupRekapTampil } from '../lib/rekapTampil'
import { PERMINTAAN_TABEL_CSS } from '../styles/permintaanTabelCss'

// Header tabel Rekap TAMPILAN LAYAR (14 Sep 2026, gaya Quality Center - abu terang); dokumen PRINT memakai header biru tua sendiri.
const thS: CSSProperties = {
  padding: '10px 14px', fontWeight: 800, fontSize: 11, color: '#475569',
  textTransform: 'uppercase', letterSpacing: 0.4, textAlign: 'left', whiteSpace: 'nowrap',
}
type Buka = Record<string, { status: 'muat' | 'ok' | 'galat'; rows: RincianRekap[]; pesan?: string }>

export function TabelRekapPermintaan({ items, rowsFull, rowsDisplayed, grup, cari = '', namaPanel }: {
  items: ItemRekap[]; rowsFull: BarisRekapTampil[]; rowsDisplayed: BarisRekapTampil[]; grup: GrupRekapTampil[]; cari?: string
  namaPanel: (id: number) => string
}) {
  const [bukaS, setBukaS] = useState<{ dasar: ItemRekap[] | null; peta: Buka }>({ dasar: null, peta: {} })
  const petaBuka = bukaS.dasar === items ? bukaS.peta : {}
  const tokenRef = useRef<Record<string, number>>({}) // hasil muat hanya dipakai bila masih permintaan TERBARU utk baris itu
  const itemsBaris = (ids: number[]) => { const set = new Set(ids); return items.filter(it => set.has(it.id)) }
  const toggleRincian = async (key: string, ids: number[], ulang = false) => {
    const dasar = items
    const token = (tokenRef.current[key] || 0) + 1
    tokenRef.current[key] = token
    const petaDari = (s: typeof bukaS) => s.dasar === dasar ? s.peta : {}
    if (petaBuka[key] && !ulang) { setBukaS(s => { const n = { ...petaDari(s) }; delete n[key]; return { dasar, peta: n } }); return }
    setBukaS(s => ({ dasar, peta: { ...petaDari(s), [key]: { status: 'muat', rows: [] } } }))
    const pasang = (v: { status: 'ok' | 'galat'; rows: RincianRekap[]; pesan?: string }) =>
      setBukaS(s => s.dasar === dasar && s.peta[key] && tokenRef.current[key] === token ? { dasar, peta: { ...s.peta, [key]: v } } : s)
    try {
      const rows = await muatRincianRekap(itemsBaris(ids))
      pasang({ status: 'ok', rows })
    } catch (e) {
      console.error('[Rekap] gagal memuat rincian:', e)
      const pesan = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)
      pasang({ status: 'galat', rows: [], pesan })
    }
  }
  return (
    <>
    <style>{PERMINTAAN_TABEL_CSS}</style>
    <div className="rekap-kotak" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflowX: 'auto' as const }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 640 }}>
        <thead>
          <tr style={{ background: '#f8fafc', borderBottom: '1.5px solid #e2e8f0' }}>
            <th style={thS}>Divisi</th>
            <th style={thS}>Nama Item</th>
            <th style={thS}>Merk</th>
            <th style={{ ...thS, textAlign: 'right' }}>Total Qty</th>
            <th style={{ ...thS, textAlign: 'center' }}>Satuan</th>
          </tr>
        </thead>
        {grup.map((g, gi) => (
        <tbody key={g.divisi}>
          <tr style={{ background: '#f8fafc', borderTop: gi > 0 ? '1.5px solid #e2e8f0' : 'none', borderBottom: '1px solid #e2e8f0' }}>
            <td colSpan={5} style={{ padding: '8px 14px', fontWeight: 800, fontSize: 11, color: '#475569', textTransform: 'uppercase' as const, letterSpacing: 0.4 }}>
              {g.label} <span style={{ fontWeight: 600, color: '#64748b', textTransform: 'none' as const, letterSpacing: 0 }}>({g.rows.length} item)</span>
            </td>
          </tr>
          {g.rows.map((r, ri) => { const buka = petaBuka[r.key]; const idRinci = `rekap-rinci-${gi}-${ri}`; return (<Fragment key={r.key}>
            <tr style={{ borderBottom: ri < g.rows.length - 1 || buka ? '1px solid #f1f5f9' : 'none' }}>
              <td style={{ padding: '11px 14px', color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' as const }}>{labelDivisiRekap(r.divisi)}</td>
              <td style={{ padding: '11px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <i className="ti ti-box" style={{ fontSize: 15, color: '#94a3b8', flexShrink: 0 }} />
                  <button type="button" className="rekap-nama rekapBtn" aria-expanded={!!buka} aria-controls={buka ? idRinci : undefined} onClick={() => toggleRincian(r.key, r.ids)}
                    title="Lihat riwayat keluar barang ini">
                    <span aria-hidden="true" className="rekap-panah">▸</span>
                    <span className="rekap-nama-teks">{r.nama}</span>
                  </button>
                  {r.koreksi && <span title={r.koreksi} style={{ fontSize: 10.5, fontWeight: 700, color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '1px 7px', whiteSpace: 'nowrap' as const, cursor: 'help' }}>✎ dikoreksi</span>}
                </div>
                {r.koreksi && <div style={{ fontSize: 10.5, color: '#b45309', marginTop: 2, marginLeft: 23 }}>{r.koreksi}</div>}
              </td>
              <td style={{ padding: '11px 14px', overflowWrap: 'anywhere' as const }}>
                {r.merk ? <span className="pbt-merk">{r.merk}</span> : <span className="pbt-merk-kosong">{TEKS_MERK_KOSONG}</span>}
                {r.jumlahDiganti > 0 && <span className="pbt-merk-alasan">
                  <span className="pbt-merk-ganti" style={{ marginLeft: 0 }}>{labelMerkDiRekap(r.merkDimintaDiganti)}</span>{' '}
                  {dimintaBermerk(r.merkDimintaDiganti).length > 0 && <>diminta <s className="pbt-merk-coret">{dimintaBermerk(r.merkDimintaDiganti).join(', ')}</s></>}{r.jumlahDiganti < r.ids.length ? ` (${r.jumlahDiganti} dari ${r.ids.length} pengeluaran)` : ''}
                </span>}
              </td>
              <td style={{ padding: '11px 14px', textAlign: 'right', fontWeight: 700, color: '#1e293b' }}>{r.totalQty.toLocaleString('id-ID')}</td>
              <td style={{ padding: '11px 14px', textAlign: 'center', color: '#64748b' }}>{r.satuan}</td>
            </tr>
            {buka && (
              <tr id={idRinci}>
                <td colSpan={5} className="rekap-rinci-sel">
                  {buka.status === 'muat' ? <div role="status" className="rekap-pesan">Memuat riwayat...</div>
                  : buka.status === 'galat' ? <div role="alert" className="rekap-galat">
                      Gagal memuat riwayat: {buka.pesan}{' '}
                      <button type="button" className="rekap-ulang rekapBtn" onClick={() => toggleRincian(r.key, r.ids, true)}>Coba lagi</button>
                    </div>
                  : buka.rows.length === 0 ? <div className="rekap-pesan">Tidak ada rincian pengeluaran.</div>
                  : <div style={{ overflowX: 'auto' as const }}>
                      <table className="rekap-rinci">
                        <thead><tr>
                          {['Tanggal keluar', 'Qty', 'Panel', 'Peminta', 'Penyetuju', 'Disiapkan oleh', 'Keterangan'].map(h => <th key={h} className={h === 'Qty' ? 'num' : undefined}>{h}</th>)}
                        </tr></thead>
                        <tbody>{buka.rows.map(x => (
                          <tr key={x.id}>
                            <td style={{ whiteSpace: 'nowrap' as const }}>{fmtTglKeluar(x.tanggal_keluar)}</td>
                            <td className="num">{x.qty.toLocaleString('id-ID')} {x.satuan}</td>
                            <td>{namaPanel(x.panel_id)}</td>
                            <td>{x.peminta || '-'}</td>
                            <td>{x.penyetuju || '-'}</td>
                            <td>{x.penyiap || '-'}</td>
                            <td className="ket">{x.keterangan || '-'}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>}
                </td>
              </tr>
            )}
          </Fragment>) })}
        </tbody>
        ))}
        <tfoot>
          <tr>
            <td colSpan={5} style={{ padding: '11px 14px', background: '#eff6ff', color: '#1d4ed8', fontWeight: 700, fontSize: 12.5, borderTop: '2px solid #dbeafe' }}>
              Total {rowsDisplayed.length} jenis item{cari ? ` (dari ${rowsFull.length} total)` : ''}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
    </>
  )
}
