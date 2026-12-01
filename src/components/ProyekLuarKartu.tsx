// KARTU PROYEK LUAR di grid admin (1 Des 2026, kalimat berfoto Tahap 2). Garis atas warna status (biru Berlangsung, hijau
// Selesai), lencana angka merah di pojok kanan atas = pembaruan oleh orang lain yang belum dilihat admin ini (RPC
// ringkasan_pembaruan_proyek_luar lewat hooks/useProyekLuarPantau). Klik = buka rincian (lencana hilang). Warna lewat token
// CSS (terang/gelap); tanpa nama kelas "card"/"modal" (aturan gelap global).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { DIVISI_CONFIG } from '../constants/panelTypes'
import { labelWaktuPL, aktivitasPL } from '../lib/proyekLuarPantau'
import { inisialPL, WARNA_STATUS_PL } from '../lib/proyekLuarKalimat'

export function ProyekLuarKartu({ l, hari, kalimat, foto, lencana, onBuka }: {
  l: any; hari: number; kalimat: number; foto: number; lencana: number; onBuka: () => void
}) {
  const st = WARNA_STATUS_PL[l.status] || WARNA_STATUS_PL.berlangsung
  const dc = (DIVISI_CONFIG as any)[l.divisi]
  const pembuat = l.dibuat_oleh || l.operator_nama || '-'
  return (
    <button type="button" onClick={onBuka}
      aria-label={`${l.nama_lokasi}${lencana > 0 ? `, ${lencana} pembaruan belum dilihat` : ''}`}
      style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left', width: '100%', minWidth: 0,
        padding: '14px 14px 12px', borderRadius: 12, cursor: 'pointer', font: 'inherit', color: 'var(--text-primary,#1e293b)',
        background: 'var(--card-bg,#fff)', border: '1px solid var(--border-color,#e2e8f0)', borderTop: `4px solid ${st.garis}`,
        boxShadow: '0 1px 3px rgba(15,23,42,.06)' }}>
      {lencana > 0 && (
        <span aria-hidden="true" style={{ position: 'absolute', top: -9, right: -7, minWidth: 22, height: 22, padding: '0 6px', borderRadius: 11,
          background: '#dc2626', color: '#fff', fontSize: 11.5, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 0 0 2px var(--card-bg,#fff)' }}>{lencana > 99 ? '99+' : lencana}</span>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ background: st.bg, color: st.fg, borderRadius: 99, padding: '2px 9px', fontSize: 11, fontWeight: 700 }}>{st.label}</span>
        <span style={{ fontSize: 11.5, color: 'var(--text-muted,#64748b)', fontWeight: 600 }}>{dc?.label || l.divisi}</span>
        {l.dihapus_pada && <span style={{ background: '#fee2e2', color: '#b91c1c', borderRadius: 99, padding: '2px 9px', fontSize: 11, fontWeight: 700 }}>Dihapus</span>}
      </div>
      <div style={{ fontWeight: 700, fontSize: 14.5, lineHeight: 1.35, overflowWrap: 'anywhere' }}>{l.nama_lokasi}</div>
      <div style={{ fontSize: 12, color: 'var(--text-muted,#64748b)', overflowWrap: 'anywhere' }}>📍 {l.lokasi || l.nama_lokasi}</div>
      <div style={{ fontSize: 12, color: 'var(--text-secondary,#334155)' }}>{hari} hari · {kalimat} kalimat · {foto} foto</div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
        <span title={`Dibuat oleh ${pembuat}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, fontSize: 11.5, color: 'var(--text-muted,#64748b)' }}>
          <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 12, flex: 'none', background: 'var(--bg-secondary,#f1f5f9)', border: '1px solid var(--border-color,#e2e8f0)',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 10.5, fontWeight: 800, color: 'var(--text-secondary,#334155)' }}>{inisialPL(pembuat)}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pembuat}</span>
        </span>
        {aktivitasPL(l) && <span style={{ flex: 'none', fontSize: 11.5, color: 'var(--text-muted,#64748b)' }}>Diperbarui {labelWaktuPL(aktivitasPL(l))}</span>}
      </div>
    </button>
  )
}
