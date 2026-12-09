// REKAP TAHUNAN PRODUKSI (9 Des 2026) - tab Dashboard menggantikan "Panel List". Data & aturan: lib/rekapTahunan.ts.
// Tahap 1: muat sekali per sesi + tabel kolom rekap + penanda data. (Tahap 2: tahun/dasar/kartu/grafik/AutoFilter; Tahap 3: Excel.)
// Gaya: kelas rkt-* (tanpa kata card/modal), tombol berkelas ...Btn (lolos aturan tombol global mode gelap), teks redup lewat
// token --text-secondary, kotak galat/lencana berwarna eksplisit (terbaca di terang & gelap).
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { muatDataRekapSesi, susunBarisRekap, fmtTglRekap, DATA_SEJAK, type BarisRekap, type StatusRekap } from '../lib/rekapTahunan'

const CSS_REKAP_TAHUNAN = `
.rkt-redup{color:var(--text-secondary,#64748b)}
.rkt-peringatan{color:#92400e}
[data-theme="dark"] .rkt-peringatan{color:#fcd34d}
.rkt-galat{margin:12px;padding:10px 12px;background:#fef2f2!important;border:1px solid #fecaca;color:#b91c1c!important;border-radius:8px;font-size:12px;font-weight:600}
.rktBtn{background:none;border:none;color:#1d4ed8;font-weight:700;text-decoration:underline;cursor:pointer;min-height:40px;padding:0 6px;font-family:inherit;font-size:12px}
.rktBtn:focus-visible,.rkt-ringkas:focus-visible{outline:2px solid #1d4ed8;outline-offset:2px}
[data-theme="dark"] .rktBtn:not(.rkt-di-galat){color:#93c5fd}
[data-theme="dark"] .rktBtn:focus-visible,[data-theme="dark"] .rkt-ringkas:focus-visible{outline-color:#93c5fd}
.rkt-ringkas{cursor:pointer;font-weight:700;min-height:32px;display:list-item;padding:4px 0}
.rkt-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
`
const thS: CSSProperties = { background: '#f8fafc', color: '#475569', fontWeight: 700, padding: '7px 10px', fontSize: 10.5, textAlign: 'left', borderBottom: '1px solid #e2e8f0', whiteSpace: 'nowrap', textTransform: 'uppercase', letterSpacing: 0.3 }
const tdS: CSSProperties = { padding: '7px 10px', borderBottom: '1px solid #f1f5f9', fontSize: 12, verticalAlign: 'top' }
const tanda = (bg: string, fg: string): CSSProperties => ({ display: 'inline-block', marginTop: 2, fontSize: 10, fontWeight: 700, borderRadius: 5, padding: '1px 6px', background: bg, color: fg, whiteSpace: 'nowrap' })
const WARNA_STATUS: Record<StatusRekap, [string, string]> = {
  'Terpacking': ['#dcfce7', '#166534'],
  'Dalam proses': ['#dbeafe', '#1e40af'],
  'Diarsipkan tanpa packing': ['#f1f5f9', '#475569'],
}
const KOLOM = ['No', 'Nomor WO', 'Tanggal WO', 'Nama Proyek', 'Nama Panel', 'Tipe Panel', 'QTY', 'Jumlah Cell', 'Tanggal Selesai', 'Durasi', 'Status', 'Arsip', 'Penanda data']
const KANAN = new Set(['No', 'QTY', 'Jumlah Cell', 'Durasi'])

export function RekapTahunanTab() {
  const [muat, setMuat] = useState<{ status: 'muat' | 'ok' | 'galat'; baris: BarisRekap[]; pesan?: string }>({ status: 'muat', baris: [] })
  const muatUlang = useCallback(async (paksa = false) => {
    setMuat(m => ({ ...m, status: 'muat' }))
    try {
      const d = await muatDataRekapSesi(paksa)
      setMuat({ status: 'ok', baris: susunBarisRekap(d) })
    } catch (e) {
      console.error('[Rekap Tahunan] gagal memuat data panel/WO:', e)
      setMuat({ status: 'galat', baris: [], pesan: e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e) })
    }
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- muat sekali saat tab dibuka (cache sesi; tanpa polling/realtime)
  useEffect(() => { void muatUlang() }, [muatUlang])

  const cellNol = useMemo(() => muat.baris.filter(b => b.cell === 0), [muat.baris])
  const baris = muat.baris

  return (
    <div>
      <style>{CSS_REKAP_TAHUNAN}</style>
      <div style={{ padding: '9px 13px', borderBottom: '1px solid #f0f2f5', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary,#0f172a)' }}>Rekap Tahunan Produksi</div>
          <div className="rkt-redup" style={{ fontSize: 11 }}>Panel aktif dan arsip digabung. Data tercatat sejak {DATA_SEJAK}.</div>
        </div>
        {muat.status === 'ok' && <span className="rkt-redup" style={{ fontSize: 11.5 }}>
          {baris.length} panel <button className="rktBtn" onClick={() => void muatUlang(true)}>Muat ulang</button>
        </span>}
      </div>

      {muat.status === 'muat' && <div role="status" className="rkt-redup" style={{ padding: 24, textAlign: 'center', fontSize: 12 }}>Memuat data panel dan WO…</div>}
      {muat.status === 'galat' && (
        <div role="alert" className="rkt-galat">
          Gagal memuat data rekap: {muat.pesan}{' '}
          <button onClick={() => void muatUlang(true)} className="rktBtn rkt-di-galat">Coba lagi</button>
        </div>
      )}

      {muat.status === 'ok' && <>
        {cellNol.length > 0 && (
          <details style={{ margin: '10px 13px 0', fontSize: 12 }}>
            <summary className="rkt-ringkas rkt-peringatan">{cellNol.length} panel dengan jumlah cell 0 (perlu dicek)</summary>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18, color: 'var(--text-primary,#1e293b)' }}>
              {cellNol.map(b => <li key={b.id}>WO {b.noWo || '-'} · {b.nama}{b.arsip ? ' (arsip)' : ''}</li>)}
            </ul>
          </details>
        )}
        <div style={{ overflowX: 'auto', marginTop: 8 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1100 }}>
            <caption className="rkt-sr">Rekap Tahunan Produksi: {baris.length} panel aktif dan arsip</caption>
            <thead><tr>
              {KOLOM.map(h => <th key={h} scope="col" style={{ ...thS, textAlign: KANAN.has(h) ? 'right' : 'left' }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {baris.length === 0 && <tr><td colSpan={KOLOM.length} style={{ ...tdS, textAlign: 'center', padding: 24 }}>Tidak ada data</td></tr>}
              {baris.map((b, i) => {
                const [bg, fg] = WARNA_STATUS[b.status]
                return (
                  <tr key={b.id}>
                    <td style={{ ...tdS, textAlign: 'right' }}>{i + 1}</td>
                    <td style={{ ...tdS, fontWeight: 700, whiteSpace: 'nowrap' }}>{b.noWo ? `WO ${b.noWo}` : '-'}</td>
                    <td style={{ ...tdS, whiteSpace: 'nowrap' }}>
                      {fmtTglRekap(b.tglWo)}
                      {b.tglWoTanda === 'tanggal input awal' && <div><span style={tanda('#f1f5f9', '#475569')}>(input awal)</span></div>}
                      {b.tglWoTanda === 'perkiraan' && <div><span style={tanda('#fef3c7', '#92400e')}>(perkiraan)</span></div>}
                    </td>
                    <td style={tdS}>{b.proyek || '-'}</td>
                    <td style={{ ...tdS, fontWeight: 600 }}>{b.nama || '-'}</td>
                    <td style={{ ...tdS, whiteSpace: 'nowrap' }}>{b.tipe || '-'}</td>
                    <td style={{ ...tdS, textAlign: 'right' }}>{b.qty ?? <span style={tanda('#f1f5f9', '#475569')}>belum lengkap</span>}</td>
                    <td style={{ ...tdS, textAlign: 'right' }}>
                      {b.cell == null ? <span style={tanda('#f1f5f9', '#475569')}>belum lengkap</span>
                        : b.cell === 0 ? <>0 <div><span style={tanda('#fef3c7', '#92400e')}>(perlu dicek)</span></div></> : b.cell}
                    </td>
                    <td style={{ ...tdS, whiteSpace: 'nowrap' }}>{b.tglSelesai ? fmtTglRekap(b.tglSelesai) : '-'}</td>
                    <td style={{ ...tdS, textAlign: 'right', whiteSpace: 'nowrap' }}>{b.durasiHari != null ? `${b.durasiHari} hari` : '-'}</td>
                    <td style={tdS}><span style={tanda(bg, fg)}>{b.status}</span></td>
                    <td style={tdS}>{b.arsip ? 'Arsip' : '-'}</td>
                    <td style={{ ...tdS, fontSize: 10.5, minWidth: 180 }}>{b.penanda.join(' · ')}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </>}
    </div>
  )
}
