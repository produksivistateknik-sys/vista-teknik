// CHIP DEADLINE (9 Nov 2026) - SATU komponen utk kartu Aktivitas Panel, Kendala, Catatan: "▦ 4 Des 2026 · H-25".
// Rumus & ambang SAMA dgn Manajemen WO (lib/dateHelpers daysUntil/isDelayed/isUrgent): lewat = merah ("lewat N hr"),
// 0-7 hari = oranye (MENDESAK), selebihnya netral. WO 100% -> tanggal saja tanpa H- (Manajemen WO menyembunyikan H-).
// Warna dari token styles/tokenKartuStatus (--ks-*, terang & gelap) - pemakai sudah menyisipkan token itu di <style>-nya.
import { daysUntil, isDelayed, isUrgent } from '../../lib/dateHelpers'
import { fmtTgl } from '../../lib/woRevisiTag'

export function ChipDeadline({ target, selesai = false, awalan, className }: { target: string | null | undefined; selesai?: boolean; awalan?: string; className?: string }) {
  if (!target) return null
  const d = daysUntil(target)
  if (!Number.isFinite(d)) return null
  const lewat = isDelayed(target), dekat = isUrgent(target)
  const nada = selesai ? 'netral' : lewat ? 'lewat' : dekat ? 'dekat' : 'netral'
  const warna = nada === 'lewat' ? { background: 'var(--ks-bahaya-soft)', color: 'var(--ks-bahaya)', borderColor: 'var(--ks-bahaya)' }
    : nada === 'dekat' ? { background: 'var(--ks-prog-soft)', color: 'var(--ks-prog)', borderColor: 'var(--ks-prog)' }
      : { background: 'var(--bg-secondary,#f8fafc)', color: 'var(--text-secondary,#475569)', borderColor: 'var(--border-color,#e2e8f0)' }
  const sisa = selesai ? '' : lewat ? ` · lewat ${Math.abs(d)} hr` : ` · H-${d}`
  return (
    <span className={className} title={`Deadline ${awalan ? awalan + ' ' : ''}${fmtTgl(target)}${selesai ? ' (WO selesai)' : ''}`}
      style={{ ...warna, display: 'inline-flex', alignItems: 'center', gap: 3, border: '1px solid', borderRadius: 999, padding: '1px 8px',
        fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap', lineHeight: 1.5, letterSpacing: 0, textTransform: 'none' }}>
      ▦ {awalan ? awalan + ' ' : ''}{fmtTgl(target)}{sisa}
    </span>
  )
}

