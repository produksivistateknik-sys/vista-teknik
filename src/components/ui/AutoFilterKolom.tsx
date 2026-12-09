// AUTOFILTER KOLOM (9 Des 2026, Rekap Tahunan) - filter ala Excel di header kolom: tombol ▾ membuka daftar nilai unik
// (dgn jumlah baris), kotak cari, "Pilih semua" / "Kosongkan", OK / Batal. Disimpan sbg himpunan nilai yang DISEMBUNYIKAN per
// kolom (default kosong = semua tampil), jadi nilai baru yang muncul sesudahnya tetap tampil. Komponen generik (dipakai ulang).
// Kelas af-* (tanpa card/modal), tombol berkelas ...Btn (lolos aturan tombol global mode gelap).
// Panel MELAYANG (position:fixed dari posisi tombol) supaya tidak terpotong wadah tabel yang bisa digeser; ditutup saat halaman
// digulir/ukuran berubah, klik di luar, atau Escape; fokus kembali ke tombol ▾.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
// tipe, CSS & fungsi saring ada di lib/autoFilter.ts (file komponen hanya mengekspor komponen - fast refresh)

const LEBAR_PANEL = 250

/** Tombol ▾ + panel daftar nilai utk satu kolom. `nilaiBaris` = nilai tampilan kolom ini utk SEMUA baris (sebelum saringan kolom
 *  ini); `kunciUrut` (opsional, sejajar nilaiBaris) = kunci urutan, mis. tanggal YYYY-MM-DD supaya daftar tanggal kronologis. */
export function AutoFilterKolom({ judul, nilaiBaris, kunciUrut, tersembunyi, onUbah }: {
  judul: string; nilaiBaris: string[]; kunciUrut?: string[]; tersembunyi: Set<string> | undefined; onUbah: (baru: Set<string>) => void
}) {
  const [posisi, setPosisi] = useState<CSSProperties | null>(null) // null = tertutup
  const [cari, setCari] = useState('')
  const [draf, setDraf] = useState<Set<string>>(new Set())
  const tombolRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const buka = posisi != null
  const unik = useMemo(() => {
    const m = new Map<string, { n: number; k: string }>()
    nilaiBaris.forEach((v, i) => { const e = m.get(v); if (e) e.n++; else m.set(v, { n: 1, k: kunciUrut?.[i] ?? v }) })
    return [...m.entries()].sort((a, b) => a[1].k.localeCompare(b[1].k, 'id', { numeric: true }) || a[0].localeCompare(b[0], 'id', { numeric: true }))
  }, [nilaiBaris, kunciUrut])
  const tampilDaftar = cari ? unik.filter(([v]) => v.toLowerCase().includes(cari.toLowerCase())) : unik
  const aktif = !!tersembunyi && tersembunyi.size > 0
  const tutup = (kembalikanFokus = true) => { setPosisi(null); if (kembalikanFokus) tombolRef.current?.focus() }
  useEffect(() => {
    if (!buka) return
    const luar = (e: MouseEvent) => {
      const t = e.target as Node
      if (panelRef.current?.contains(t) || tombolRef.current?.contains(t)) return
      setPosisi(null)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setPosisi(null); tombolRef.current?.focus() } }
    // gulir/ubah ukuran di luar panel menutup panel - KECUALI fokus sedang di dalam panel (keyboard HP muncul menggeser halaman)
    const gulir = (e: Event) => {
      const p = panelRef.current
      if (p && ((e.target instanceof Node && p.contains(e.target)) || p.contains(document.activeElement))) return
      setPosisi(null)
    }
    document.addEventListener('mousedown', luar); document.addEventListener('keydown', esc)
    window.addEventListener('scroll', gulir, true); window.addEventListener('resize', gulir)
    return () => {
      document.removeEventListener('mousedown', luar); document.removeEventListener('keydown', esc)
      window.removeEventListener('scroll', gulir, true); window.removeEventListener('resize', gulir)
    }
  }, [buka])
  const bukaPanel = () => {
    if (buka) { tutup(); return }
    const r = tombolRef.current?.getBoundingClientRect()
    if (!r) return
    // ukuran area tampil TANPA bilah gulir (acuan position:fixed)
    const lebarLayar = document.documentElement.clientWidth, tinggiLayar = document.documentElement.clientHeight
    const kiri = Math.max(8, Math.min(r.left, lebarLayar - LEBAR_PANEL - 8))
    const ruangBawah = tinggiLayar - r.bottom - 12, ruangAtas = r.top - 12
    setDraf(new Set(tersembunyi || [])); setCari('')
    const lebar = Math.min(LEBAR_PANEL, lebarLayar - 16)
    // ruang bawah sempit & ruang atas lebih lega -> buka ke ATAS (OK/Batal tidak keluar layar)
    if (ruangBawah < 300 && ruangAtas > ruangBawah) setPosisi({ position: 'fixed', left: kiri, bottom: tinggiLayar - r.top + 4, width: lebar, maxHeight: ruangAtas })
    else setPosisi({ position: 'fixed', left: kiri, top: r.bottom + 4, width: lebar, maxHeight: Math.max(160, ruangBawah) })
  }
  const ubahSatu = (v: string) => setDraf(d => { const n = new Set(d); if (n.has(v)) n.delete(v); else n.add(v); return n })
  // "Pilih semua" tanpa kata cari = tampilkan SEMUA nilai kolom ini, termasuk nilai tersembunyi yang tidak ada di daftar sekarang
  const pilihSemua = () => setDraf(d => { if (!cari) return new Set(); const n = new Set(d); tampilDaftar.forEach(([v]) => n.delete(v)); return n })
  const semuaKosong = unik.length > 0 && unik.every(([v]) => draf.has(v))
  const hp = typeof document !== 'undefined' && document.documentElement.getAttribute('data-mobile') === '1'
  return (
    <div className="af-wadah">
      <button ref={tombolRef} type="button" className="afBtn" data-aktif={aktif ? '1' : undefined} aria-haspopup="dialog" aria-expanded={buka}
        aria-label={`Saring kolom ${judul}${aktif ? ' (aktif)' : ''}`} title={`Saring ${judul}`} onClick={bukaPanel}>{aktif ? '▼' : '▾'}</button>
      {buka && (
        <div ref={panelRef} className="af-panel" role="dialog" aria-label={`Saring ${judul}`} style={posisi}>
          <input type="search" placeholder="Cari nilai…" value={cari} onChange={e => setCari(e.target.value)} aria-label={`Cari nilai ${judul}`} autoFocus={!hp} />
          <div className="af-baris" style={{ marginTop: 6 }}>
            <button type="button" className="afAksiBtn" onClick={pilihSemua}>Pilih semua</button>
            <button type="button" className="afAksiBtn" onClick={() => setDraf(d => { const n = new Set(d); tampilDaftar.forEach(([v]) => n.add(v)); return n })}>Kosongkan</button>
          </div>
          <div className="af-daftar">
            {tampilDaftar.length === 0 && <div style={{ padding: 6, color: '#64748b' }}>Tidak ada nilai</div>}
            {tampilDaftar.map(([v, { n }]) => (
              <label key={v}><input type="checkbox" checked={!draf.has(v)} onChange={() => ubahSatu(v)} />{v || '(kosong)'}<span className="af-n">{n}</span></label>
            ))}
          </div>
          {semuaKosong && <div role="status" style={{ fontSize: 11, color: '#92400e', marginBottom: 6 }}>Pilih minimal satu nilai.</div>}
          <div className="af-baris">
            <button type="button" className="afAksiBtn" onClick={() => tutup()}>Batal</button>
            <button type="button" className="afAksiBtn af-utama" disabled={semuaKosong} onClick={() => { onUbah(draf); tutup() }}>OK</button>
          </div>
        </div>
      )}
    </div>
  )
}
