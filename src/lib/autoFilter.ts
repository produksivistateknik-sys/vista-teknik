// AUTOFILTER (9 Des 2026) - tipe, CSS & fungsi saring utk components/ui/AutoFilterKolom (dipakai ulang).
export type SaringanKolom = Record<string, Set<string>> // kolom -> nilai yang disembunyikan

export const CSS_AUTOFILTER = `
.af-wadah{position:relative;display:inline-flex;align-items:center;gap:4px}
.afBtn{border:1px solid transparent;background:none;border-radius:5px;min-width:32px;min-height:32px;padding:0 6px;cursor:pointer;color:#64748b;font-size:11px;line-height:1;font-family:inherit}
.afBtn[data-aktif="1"]{background:#dbeafe;color:#1d4ed8;border-color:#93c5fd}
.afBtn:focus-visible,.afAksiBtn:focus-visible{outline:2px solid #1d4ed8;outline-offset:1px}
.af-panel{box-sizing:border-box;z-index:1000;overflow-y:auto;overscroll-behavior:contain;background:#fff;color:#1e293b;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 10px 24px rgba(15,23,42,.18);padding:8px;text-transform:none;letter-spacing:0;font-weight:500;font-size:12px;text-align:left}
.af-panel input[type=search]{width:100%;box-sizing:border-box;height:30px;border:1px solid #cbd5e1;border-radius:6px;padding:0 8px;font-size:12px;background:#fff!important;color:#1e293b!important}
.af-daftar{max-height:220px;overflow-y:auto;overscroll-behavior:contain;margin:6px 0;border:1px solid #e2e8f0;border-radius:6px;padding:4px}
.af-daftar label{display:flex;align-items:center;gap:6px;min-height:28px;padding:0 4px;cursor:pointer;white-space:normal;overflow-wrap:anywhere}
.af-daftar label span.af-n{margin-left:auto;color:#64748b;font-size:10.5px}
.af-baris{display:flex;gap:6px;justify-content:space-between;flex-wrap:wrap}
.afAksiBtn{border:1px solid #cbd5e1;background:#f8fafc;color:#334155;border-radius:6px;min-height:36px;padding:0 10px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit}
.afAksiBtn.af-utama{background:#1d4ed8;color:#fff;border-color:#1d4ed8}
.afAksiBtn:disabled{background:#e2e8f0;color:#475569;border-color:#cbd5e1;cursor:not-allowed}
.af-panel input:focus-visible{outline:2px solid #1d4ed8;outline-offset:1px}
.af-daftar label{min-height:32px}
[data-theme="dark"] .afBtn{color:#cbd5e1}
[data-theme="dark"] .afBtn[data-aktif="1"]{background:#1e3a8a;color:#fff;border-color:#60a5fa}
[data-theme="dark"] .afBtn:focus-visible,[data-theme="dark"] .afAksiBtn:focus-visible{outline-color:#93c5fd}
`

/** Terapkan saringan semua kolom; `kecuali` = kolom yang tidak ikut (dipakai utk menyusun daftar nilai kolom itu sendiri). */
export function terapkanSaringan<T>(baris: T[], saringan: SaringanKolom, nilai: (b: T, kolom: string) => string, kecuali?: string): T[] {
  const aktif = Object.entries(saringan).filter(([k, s]) => k !== kecuali && s.size > 0)
  if (!aktif.length) return baris
  return baris.filter(b => aktif.every(([k, s]) => !s.has(nilai(b, k))))
}
