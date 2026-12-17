// KARTU PROYEK LUAR di grid admin (1 Des 2026, kalimat berfoto Tahap 2). Garis atas warna status (biru Berlangsung, hijau
// Selesai), lencana angka merah di pojok kanan atas = pembaruan oleh orang lain yang belum dilihat admin ini (RPC
// ringkasan_pembaruan_proyek_luar lewat hooks/useProyekLuarPantau). Klik = buka rincian (lencana hilang). Warna lewat token
// CSS (.plx di ProyekLuarTab, terang/gelap); tanpa nama kelas "card"/"modal" (aturan gelap global). Isi tombol hanya <span>
// (HTML sah: button berisi phrasing content); pembaca layar membaca seluruh isi kartu + lencana.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { DIVISI_CONFIG } from '../constants/panelTypes'
import { labelWaktuPL, aktivitasPL } from '../lib/proyekLuarPantau'
import { inisialPL, WARNA_STATUS_PL } from '../lib/proyekLuarKalimat'

const BLOK = { display: 'block' } as const

export function ProyekLuarKartu({ l, hari, kalimat, foto, lencana, onBuka }: {
  l: any; hari: number; kalimat: number; foto: number; lencana: number; onBuka: () => void
}) {
  const st = WARNA_STATUS_PL[l.status] || WARNA_STATUS_PL.berlangsung
  const dc = (DIVISI_CONFIG as any)[l.divisi]
  const pembuat = l.dibuat_oleh || l.operator_nama || '-'
  return (
    <button type="button" onClick={onBuka} className="plx-kartu vkb-kartu vkb-pk"
      style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left', width: '100%', minWidth: 0,
        padding: '14px 14px 12px', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text-primary,#1e293b)',
        background: 'var(--pl-kartu)', border: '1px solid var(--border-color,#e2e8f0)', borderTop: `4px solid ${st.garis}`,
        boxShadow: '0 1px 3px rgba(15,23,42,.08)' }}>
      {lencana > 0 && (
        <span style={{ position: 'absolute', top: -9, right: -7, minWidth: 22, height: 22, padding: '0 6px', borderRadius: 11,
          background: '#dc2626', color: '#fff', fontSize: 12, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 0 0 2px var(--pl-kartu)' }}>
          {lencana > 99 ? '99+' : lencana}<span className="pl-sr"> pembaruan belum dilihat</span>
        </span>
      )}
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ background: st.bg, color: st.fg, borderRadius: 99, padding: '2px 9px', fontSize: 12, fontWeight: 600 }}>{st.label}</span>
        <span style={{ fontSize: 13, color: 'var(--text-secondary,#475569)', fontWeight: 500 }}>{dc?.label || l.divisi}</span>
        {l.dihapus_pada && <span style={{ background: '#fee2e2', color: '#b91c1c', borderRadius: 99, padding: '2px 9px', fontSize: 12, fontWeight: 600 }}>Dihapus</span>}
      </span>
      <span style={{ ...BLOK, fontWeight: 500, fontSize: 20, lineHeight: 1.3, overflowWrap: 'anywhere' }}>{l.nama_lokasi}</span>
      <span style={{ ...BLOK, fontSize: 13, color: 'var(--text-secondary,#475569)', overflowWrap: 'anywhere' }}><span aria-hidden="true">📍 </span>{l.lokasi || l.nama_lokasi}</span>
      <span style={{ ...BLOK, fontSize: 13, color: 'var(--text-secondary,#475569)' }}>{hari} hari · {kalimat} pekerjaan · {foto} dokumentasi</span>
      <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 'auto', paddingTop: 2, flexWrap: 'wrap' }}>
        <span title={`Dibuat oleh ${pembuat}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, fontSize: 13, color: 'var(--text-secondary,#475569)' }}>
          <span aria-hidden="true" style={{ width: 28, height: 28, borderRadius: 14, flex: 'none', background: 'var(--bg-secondary,#f1f5f9)', border: '1px solid var(--border-color,#e2e8f0)',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: 'var(--text-secondary,#475569)' }}>{inisialPL(pembuat)}</span>
          <span style={{ overflowWrap: 'anywhere' }}><span className="pl-sr">Dibuat oleh </span>{pembuat}</span>
        </span>
        {aktivitasPL(l) && <span style={{ fontSize: 13, color: 'var(--text-secondary,#475569)' }}>Diperbarui {labelWaktuPL(aktivitasPL(l))}</span>}
      </span>
    </button>
  )
}
