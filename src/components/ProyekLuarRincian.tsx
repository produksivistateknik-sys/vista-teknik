// RINCIAN PROYEK LUAR (admin). Dibuka dari kartu grid (ProyekLuarTab).
// (2 Des 2026, tata letak baru - permintaan user) istilah baku: Proyek -> Laporan hari -> Pekerjaan -> Dokumentasi (nama tabel/kolom/RPC
// tetap: proyek_luar_entri = laporan hari, proyek_luar_kalimat = pekerjaan, foto = dokumentasi).
//  - Dua mode: "Baca" (bawaan, bersih) & "Ubah" (pensil / kamera / tong sampah per pekerjaan, menu laporan hari, "+ Tambahkan pekerjaan").
//    Mode hanya di memori tampilan.
//  - Header: judul + status + pensil (nama/lokasi); tombol utama Unduh Word, sekunder Tandai selesai / Buka kembali, menu ⋯ (Arsipkan /
//    Hapus proyek). Ringkasan chip + satu baris Dibuat / Selesai / Diperbarui.
//  - Per tanggal satu kartu lipat (tanggal terbaru terbuka). Menu ⋯ (mode Ubah): Pindahkan dokumentasi, Hapus laporan hari ini.
//  - Dokumentasi lama yang belum terikat: satu baris "N dokumentasi belum dikaitkan ke pekerjaan" + Lihat / Kaitkan (pilih banyak).
//  - Kamera per pekerjaan (mode Ubah) = "+ Foto admin": unggah ke R2 (siapkanMedia) lalu RPC tambah_foto_dokumentasi dgn kalimat_id.
// RPC (migration 20261201020000 / 20261202010000): tambah_kalimat_proyek_luar (admin; banyak baris = satu pekerjaan), ubah_kalimat_proyek_luar
// (bentrok PT409 - versi terbaru dibaca LANGSUNG dari server; pekerjaan yang sudah dihapus orang lain -> tulisan admin disimpan), hapus_kalimat_proyek_luar
// (Pindahkan [bawaan] / Hapus semua / Batal), pindahkan_foto_proyek_luar (pilih banyak; tujuan dihapus -> PT409).
// "Baru" = dibuat orang lain sesudah admin ini terakhir membuka proyek (batas ditangkap saat rincian dibuka; aturan sama dgn lencana).
// Warna lewat token kelas .plx (ProyekLuarTab, terang/gelap); tanpa nama kelas "card"/"modal" (aturan gelap global); ukuran huruf di T.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { laporError } from '../lib/laporError'
import { unggahMediaKeR2 } from '../lib/siapkanMedia'
import { DIVISI_CONFIG } from '../constants/panelTypes'
import { ThumbMedia } from './ui/ThumbMedia'
import { isVideoFoto } from '../lib/mediaThumb'
import { hariKerjaWib } from '../lib/tanggalWib'
import { labelWaktuPL, aktivitasPL, bentrokCatatanPL } from '../lib/proyekLuarPantau'
import { kalimatEntriPL, kelompokFotoPL, teksKalimatTampil, baruPL, pecahKalimatPL, WARNA_STATUS_PL, istilahPL, type KalimatPL, type FotoKalimatPL } from '../lib/proyekLuarKalimat'

// ukuran huruf (satu tempat) - (2 Des 2026, permintaan user) judul 20/500, tanggal 15/500, pekerjaan 15/400 warna teks utama,
// info 13 warna teks SEKUNDER (bukan redup), chip 13, tombol 14/500, tidak ada teks < 12px. Font = font admin (inherit).
const T = { judul: 20, tgl: 15, teks: 15, info: 13, chip: 13, tombol: 14, kecil: 12 }
const W = { judul: 500, tgl: 500, tombol: 500 }
const INFO = 'var(--text-secondary,#475569)'
const AKSI = 'var(--pl-aksi)'
const BAHAYA = 'var(--pl-bahaya)'
const TEKS = 'var(--text-primary,#0f172a)'
const MAKS_UNGGAH_ADMIN = 20
const fmtTanggal = (t: string) => { const d = new Date(t + 'T00:00:00'); return isNaN(d.getTime()) ? t : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) }
const fmtTanggalHari = (t: string) => { const d = new Date(t + 'T00:00:00'); return isNaN(d.getTime()) ? t : d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }
const fmtWaktu = (iso: string | null | undefined) => { const d = new Date(String(iso || '')); return isNaN(d.getTime()) ? '' : d.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) }

// kunci kirim ulang tambah pekerjaan (aman bila sinyal putus sesudah server menyimpan)
const kunciKirimBaru = (entriId: number) => `admin-${entriId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

const TandaBaru = () => <span style={{ marginLeft: 6, background: '#dc2626', color: '#fff', borderRadius: 99, padding: '1px 7px', fontSize: T.kecil, fontWeight: 800, verticalAlign: 1 }}>Baru</span>

// tombol ikon 40x40 (tooltip + aria-label)
function IkonTombol({ ikon, label, onClick, warna = AKSI, mati = false }: { ikon: string; label: string; onClick: () => void; warna?: string; mati?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={mati} title={label} aria-label={label}
      style={{ width: 40, height: 40, flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8, border: '1px solid transparent',
        background: 'transparent', color: warna, cursor: mati ? 'not-allowed' : 'pointer', opacity: mati ? .45 : 1, padding: 0 }}>
      <i className={`ti ${ikon}`} aria-hidden="true" style={{ fontSize: 19 }} />
    </button>
  )
}

// menu ⋯ (klik luar / Esc menutup)
type ItemMenu = { teks: string; ikon: string; bahaya?: boolean; mati?: boolean; onPilih: () => void }
function MenuTitik({ label, items }: { label: string; items: ItemMenu[] }) {
  const [buka, setBuka] = useState(false)
  const [kiri, setKiri] = useState(false)   // menu dijangkar ke kiri tombol bila di kanan tidak cukup ruang (360px)
  const akar = useRef<HTMLSpanElement>(null)
  const tombolRef = useRef<HTMLButtonElement>(null)
  const alih = () => {
    if (!buka) { const r = tombolRef.current?.getBoundingClientRect(); setKiri(!!r && r.right < 236) }
    setBuka((x) => !x)
  }
  useEffect(() => {
    if (!buka) return
    akar.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')?.focus()
    const luar = (e: MouseEvent) => { if (akar.current && !akar.current.contains(e.target as Node)) setBuka(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setBuka(false); tombolRef.current?.focus() } }
    document.addEventListener('mousedown', luar); window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', luar); window.removeEventListener('keydown', esc) }
  }, [buka])
  return (
    <span ref={akar} style={{ position: 'relative', display: 'inline-flex' }}>
      <button ref={tombolRef} type="button" onClick={alih} title={label} aria-label={label} aria-haspopup="menu" aria-expanded={buka}
        style={{ width: 40, height: 40, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8, border: '1px solid var(--border-color,#e2e8f0)',
          background: 'var(--card-bg,#fff)', color: 'var(--text-secondary,#475569)', cursor: 'pointer', padding: 0 }}>
        <i className="ti ti-dots" aria-hidden="true" style={{ fontSize: 19 }} />
      </button>
      {buka && (
        <span role="menu" className="plx-menu" style={{ position: 'absolute', top: 44, ...(kiri ? { left: 0 } : { right: 0 }), zIndex: 50, minWidth: 220, maxWidth: 'calc(100vw - 32px)', display: 'flex', flexDirection: 'column',
          background: 'var(--pl-kartu)', border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.35)', padding: 4 }}>
          {items.map((it) => (
            <button key={it.teks} type="button" role="menuitem" disabled={it.mati} onClick={() => { setBuka(false); it.onPilih() }}
              style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 40, padding: '8px 10px', border: 0, borderRadius: 8, background: 'transparent', textAlign: 'left',
                color: it.bahaya ? BAHAYA : TEKS, fontSize: T.tombol, fontWeight: W.tombol, fontFamily: 'inherit', cursor: it.mati ? 'not-allowed' : 'pointer', opacity: it.mati ? .5 : 1 }}>
              <i className={`ti ${it.ikon}`} aria-hidden="true" style={{ fontSize: 17 }} />{it.teks}
            </button>
          ))}
        </span>
      )}
    </span>
  )
}

export type AksiRincianPL = {
  onKembali: () => void
  onWord: () => void
  onStatus: (s: 'selesai' | 'berlangsung') => void
  onArsip: () => void
  onHapusProyek: () => void
  onPulihkan: (entriId: number | null) => void
  onHapusEntri: (e: any, ringkas: { pekerjaan: number; dokumentasi: number }) => void
  onSimpanInfo: (nama: string, lokasi: string) => Promise<boolean>
  onLihatFoto: (fotos: FotoKalimatPL[], idx: number, label: string) => void
  onMuatUlang: () => Promise<void>
  toast: (msg: string, error?: boolean) => void
}

export function ProyekLuarRincian({ l, entriAktif, entriDihapus, kalimat, bolehUbah, oleh, batasBaruMs, sibuk, savingArsip, galatMuat, aksi }: {
  l: any; entriAktif: any[]; entriDihapus: any[]; kalimat: KalimatPL[]; bolehUbah: boolean; oleh: string; batasBaruMs: number | null
  sibuk: boolean; savingArsip: boolean; galatMuat: string | null; aksi: AksiRincianPL
}) {
  const st = WARNA_STATUS_PL[l.status] || WARNA_STATUS_PL.berlangsung
  const dc = (DIVISI_CONFIG as any)[l.divisi]
  const hk = hariKerjaWib()
  const bolehEdit = bolehUbah && !l.dihapus_pada
  const [mode, setMode] = useState<'baca' | 'ubah'>('baca')
  const ubah = bolehEdit && mode === 'ubah'
  const [editInfo, setEditInfo] = useState<{ nama: string; lokasi: string } | null>(null)
  const [edit, setEdit] = useState<{ id: number; entriId: number; teks: string; dasar: string } | null>(null)
  // kunci kirim dibuat saat kotak dibuka / teks berubah & dipakai ulang saat kirim ulang (sinyal putus) -> tidak dobel
  const [yatim, setYatim] = useState<{ entriId: number; teks: string; kunci: string } | null>(null) // tulisan admin utk pekerjaan yang dihapus orang lain
  const [tambah, setTambah] = useState<{ entriId: number; teks: string; kunci: string } | null>(null)
  const [hapus, setHapus] = useState<{ k: KalimatPL; nFoto: number } | null>(null)
  const [proses, setProses] = useState(false)
  const [lihatDihapus, setLihatDihapus] = useState(false)
  // kartu tanggal: terbuka/terlipat (bawaan: tanggal terbaru terbuka); dokumentasi belum dikaitkan: dibuka per tanggal
  const [lipat, setLipat] = useState<Record<number, boolean>>({})
  const [lihatLepas, setLihatLepas] = useState<Set<number>>(new Set())
  // mode pindah dokumentasi (satu tanggal sekaligus): url terpilih + tujuan ('' belum dipilih, 'lainnya', atau id pekerjaan)
  const pindahRef = useRef(false)   // penjaga klik ganda (state proses baru berlaku sesudah render)
  const [pindah, setPindah] = useState<{ entriId: number; pilih: Set<string>; tujuan: string } | null>(null)
  // unggah dokumentasi admin (kamera per pekerjaan)
  const masukanFoto = useRef<HTMLInputElement>(null)
  const [unggahKe, setUnggahKe] = useState<{ entriId: number; kalimatId: number } | null>(null)
  const [progresUnggah, setProgresUnggah] = useState<{ entriId: number; kalimatId: number; teks: string } | null>(null)
  const dataRef = useRef({ entriAktif, kalimat, dihapus: !!l.dihapus_pada }); useEffect(() => { dataRef.current = { entriAktif, kalimat, dihapus: !!l.dihapus_pada } })
  const simpanRef = useRef(false)   // penjaga klik ganda Simpan ubah pekerjaan

  // kotak edit menunjuk pekerjaan yang sudah tidak ada (dihapus/digabung lewat jalur lama) -> tulisan disimpan sbg "yatim", tidak hilang
  useEffect(() => {
    // disengaja: data dari luar (muat ulang/realtime) baru saja membuang pekerjaan yang sedang diedit -> pindahkan tulisan
    // ke kotak "yatim" sekali; tidak berputar karena edit dikosongkan.
    if (!edit) return
    const entriAda = entriAktif.some((e) => Number(e.id) === edit.entriId)
    if (kalimat.some((k) => k.id === edit.id) && entriAda) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEdit(null)
    if (!entriAda) aksi.toast('Laporan hari ini sudah dihapus - kotak ubah ditutup.' + (edit.teks !== edit.dasar ? ` Tulisan Anda: "${edit.teks}"` : ''), true)
    else if (edit.teks !== edit.dasar) setYatim({ entriId: edit.entriId, teks: edit.teks, kunci: kunciKirimBaru(edit.entriId) })
    else aksi.toast('Pekerjaan yang sedang diubah sudah dihapus orang lain.', true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kalimat, entriAktif, edit])
  // laporan hari mode pindah hilang (dihapus / muat ulang) -> tutup mode; dokumentasi terpilih yang sudah tidak ada dibuang dari pilihan
  useEffect(() => {
    if (!pindah) return
    const e = entriAktif.find((x) => Number(x.id) === pindah.entriId)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data luar (muat ulang) membuang laporan/dokumentasi yang sedang dipilih
    if (!e || !ubah) { setPindah(null); return }
    const ada = new Set((Array.isArray(e.foto) ? e.foto : []).map((f: any) => f?.url))
    if ([...pindah.pilih].some((u) => !ada.has(u))) setPindah({ ...pindah, pilih: new Set([...pindah.pilih].filter((u) => ada.has(u))) })
    if (pindah.tujuan && pindah.tujuan !== 'lainnya' && !kalimat.some((k) => String(k.id) === pindah.tujuan && Number(k.entri_id) === pindah.entriId)) setPindah((x) => (x ? { ...x, tujuan: '' } : x))
  }, [entriAktif, kalimat, pindah, ubah])
  // kotak tambah / tulisan yatim milik laporan hari yang sudah tidak ada -> ditutup (tidak mengunci tombol kartu lain)
  useEffect(() => {
    const ada = (id?: number) => id != null && entriAktif.some((e) => Number(e.id) === id)
    if (tambah && !ada(tambah.entriId)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- data luar membuang laporan tempat kotak tambah terbuka
      setTambah(null); if (tambah.teks.trim()) aksi.toast(`Laporan hari itu sudah dihapus - kotak tambah ditutup. Tulisan Anda: "${tambah.teks.trim()}"`, true)
    }
    if (yatim && !ada(yatim.entriId)) { setYatim(null); aksi.toast(`Laporan hari itu sudah dihapus. Tulisan Anda: "${yatim.teks}"`, true) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entriAktif, tambah, yatim])
  // Esc menutup dialog hapus
  useEffect(() => {
    if (!hapus) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !proses) setHapus(null) }
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc)
  }, [hapus, proses])

  const jmlKalimat = entriAktif.reduce((n, e) => n + kalimatEntriPL(kalimat, e.id).length, 0)
  const jmlFoto = entriAktif.reduce((n, e) => n + (Array.isArray(e.foto) ? e.foto.length : 0), 0)
  const terkunci = proses || sibuk || !!pindah || !!progresUnggah
  const tglTerbaru = entriAktif.reduce((m: string, e: any) => (String(e.tanggal) > m ? String(e.tanggal) : m), '')
  const aktifDi = (id: number) => edit?.entriId === id || tambah?.entriId === id || pindah?.entriId === id || yatim?.entriId === id || progresUnggah?.entriId === id
  const terbuka = (e: any) => aktifDi(Number(e.id)) || (lipat[Number(e.id)] ?? (String(e.tanggal) === tglTerbaru))

  const gagal = (apa: string, err: any, konteks: Record<string, any> = {}) => {
    console.error(`[Proyek Luar] ${apa} gagal:`, err); laporError('supabase_error', err, { aksi: apa, ...konteks })
    aksi.toast(`Gagal ${apa}: ${istilahPL(err?.message || String(err))}`, true)
  }

  const simpanKalimat = async () => {
    if (!edit || proses || simpanRef.current) return
    const teks = edit.teks.replace(/[\r\n]+/g, ' ').trim()
    if (!teks) { aksi.toast('Pekerjaan kosong - pakai Hapus untuk menghapus pekerjaan.', true); return }
    const id = edit.id
    setProses(true); simpanRef.current = true
    try {
      const { error } = await supabase.rpc('ubah_kalimat_proyek_luar' as any, { p_kalimat_id: id, p_teks: teks, p_oleh: oleh, p_pekerja_id: null, p_admin: true, p_dasar: edit.dasar, p_cek_dasar: true } as any)
      if (error && bentrokCatatanPL(error)) {
        // versi terbaru langsung dari server (props bisa basi sampai muat ulang selesai)
        const { data: baru, error: e2 } = await supabase.from('proyek_luar_kalimat' as any).select('id,teks,diubah_oleh,dihapus_pada,dihapus_oleh').eq('id', id).range(0, 0)
        if (e2) throw e2
        const k: any = (baru as any[])?.[0]
        if (!k || k.dihapus_pada) {
          setEdit(null)
          if (teks !== edit.dasar.replace(/[\r\n]+/g, ' ').trim()) {
            setYatim({ entriId: edit.entriId, teks, kunci: kunciKirimBaru(edit.entriId) })
            aksi.toast(`Pekerjaan ini sudah dihapus ${k?.dihapus_oleh || 'orang lain'}. Tulisan Anda disimpan di bawah tanggal itu - bisa ditambahkan sebagai pekerjaan baru.`, true)
          } else aksi.toast(`Pekerjaan ini sudah dihapus ${k?.dihapus_oleh || 'orang lain'}.`, true)
        } else {
          setEdit((x) => (x && x.id === id ? { ...x, dasar: k.teks } : x))
          aksi.toast(`Pekerjaan ini baru saja diubah ${k.diubah_oleh || 'orang lain'} menjadi: "${teksKalimatTampil(k.teks)}". Tulisan Anda masih di kotak - tekan Simpan lagi untuk menimpa.`, true)
        }
        await aksi.onMuatUlang()
        return
      }
      if (error) throw error
      setEdit((x) => (x && x.id === id ? null : x)); aksi.toast('Pekerjaan tersimpan'); await aksi.onMuatUlang()
    } catch (err: any) { gagal('menyimpan pekerjaan', err) } finally { setProses(false); simpanRef.current = false }
  }
  const simpanTambah = async (entriId: number, teks: string, kunci: string, dariYatim = false) => {
    if (proses) return
    // (2 Des 2026) banyak baris = isi SATU pekerjaan (sama dgn HP operator) - baris digabung spasi
    const satu = teks.replace(/[\r\n]+/g, ' ').trim()
    if (!pecahKalimatPL(satu).length) { aksi.toast('Tulis pekerjaannya dulu.', true); return }
    setProses(true)
    try {
      const { data, error } = await supabase.rpc('tambah_kalimat_proyek_luar' as any, { p_entri_id: entriId, p_teks: satu, p_oleh: oleh, p_pekerja_id: null, p_admin: true,
        p_kunci_klien: kunci } as any)
      if (error) throw error
      const n = ((data as any)?.kalimat || []).length || 1
      if (dariYatim) setYatim(null); else setTambah(null)
      aksi.toast(`${n} pekerjaan ditambahkan`); await aksi.onMuatUlang()
    } catch (err: any) { gagal('menambah pekerjaan', err) } finally { setProses(false) }
  }
  const jalankanHapus = async (modeHapus: 'pindahkan' | 'hapus_semua') => {
    if (!hapus || proses) return
    setProses(true)
    try {
      const { data, error } = await supabase.rpc('hapus_kalimat_proyek_luar' as any, { p_kalimat_id: hapus.k.id, p_mode: modeHapus, p_oleh: oleh, p_pekerja_id: null, p_admin: true } as any)
      if (error) throw error
      const n = Number((data as any)?.foto) || 0
      setHapus(null)
      aksi.toast(n === 0 ? 'Pekerjaan dihapus' : modeHapus === 'pindahkan' ? `Pekerjaan dihapus, ${n} dokumentasi menjadi "belum dikaitkan"` : `Pekerjaan dan ${n} dokumentasi dihapus`)
      await aksi.onMuatUlang()
    } catch (err: any) { gagal('menghapus pekerjaan', err, { mode: modeHapus }) } finally { setProses(false) }
  }

  const jalankanPindah = async () => {
    if (!pindah || proses || pindahRef.current || !pindah.pilih.size || !pindah.tujuan) return
    pindahRef.current = true
    const kalimatId = pindah.tujuan === 'lainnya' ? null : Number(pindah.tujuan)
    setProses(true)
    try {
      const { data, error } = await supabase.rpc('pindahkan_foto_proyek_luar' as any, { p_entri_id: pindah.entriId, p_urls: [...pindah.pilih], p_kalimat_id: kalimatId,
        p_oleh: oleh, p_pekerja_id: null, p_admin: true } as any)
      if (error) {
        if (bentrokCatatanPL(error)) { aksi.toast('Pekerjaan tujuan sudah dihapus orang lain - pilih tujuan lain.', true); setPindah((x) => (x ? { ...x, tujuan: '' } : x)); await aksi.onMuatUlang(); return }
        throw error
      }
      const n = Number((data as any)?.dipindah) || 0
      setPindah(null)
      aksi.toast(n ? `${n} dokumentasi dipindah ke ${kalimatId == null ? '"belum dikaitkan"' : 'pekerjaan terpilih'}` : 'Dokumentasi sudah berada di tujuan itu - tidak ada yang berubah')
      await aksi.onMuatUlang()
    } catch (err: any) { gagal('memindah dokumentasi', err, { entri: pindah.entriId }) } finally { setProses(false); pindahRef.current = false }
  }
  const togglePilih = (url: string) => setPindah((x) => {
    if (!x) return x
    const n = new Set(x.pilih); if (n.has(url)) n.delete(url); else n.add(url)
    return { ...x, pilih: n }
  })

  // kamera per pekerjaan: pilih file -> unggah R2 -> tempel dgn kalimat_id (RPC tambah_foto_dokumentasi, URL dobel diabaikan server)
  const mulaiUnggah = (entriId: number, kalimatId: number) => { setUnggahKe({ entriId, kalimatId }); masukanFoto.current?.click() }
  const unggahAdmin = async (files: File[]) => {
    const ke = unggahKe; setUnggahKe(null)
    if (!ke || !files.length) return
    if (files.length > MAKS_UNGGAH_ADMIN) { aksi.toast(`Maksimal ${MAKS_UNGGAH_ADMIN} dokumentasi sekali unggah (dipilih ${files.length}).`, true); return }
    const bukanMedia = files.filter((f) => !/^(image|video)\//.test(f.type || '') && !/\.(jpe?g|png|webp|heic|heif|gif|mp4|mov|webm|m4v|3gp)$/i.test(f.name))
    if (bukanMedia.length) { aksi.toast(`Hanya foto atau video: ${bukanMedia.map((f) => f.name).join(', ')}`, true); return }
    const fotos: any[] = [], galat: string[] = []
    for (let i = 0; i < files.length; i++) {
      setProgresUnggah({ entriId: ke.entriId, kalimatId: ke.kalimatId, teks: `${i + 1}/${files.length}` })
      try {
        const m = await unggahMediaKeR2(files[i], `proyek-luar/${l.id}`)
        fotos.push({ url: m.url, mime: m.mime, name: m.name, uploaded_at: new Date().toISOString(), kalimat_id: ke.kalimatId, oleh })
      } catch (err: any) {
        console.error('[Proyek Luar] unggah dokumentasi admin gagal:', files[i].name, err)
        laporError('upload', err, { aksi: 'unggah dokumentasi admin proyek luar', proyek: l.id, entri: ke.entriId })
        galat.push(`${files[i].name}: ${err?.message || err}`)
      }
    }
    try {
      // data terbaru: laporan dihapus selama unggah -> jangan tempel (RPC tidak memeriksa); pekerjaan dihapus -> jadi "belum dikaitkan"
      const kini = dataRef.current
      if (fotos.length && (kini.dihapus || !kini.entriAktif.some((e: any) => Number(e.id) === ke.entriId))) {
        aksi.toast('Laporan hari ini sudah dihapus selama mengunggah - dokumentasi tidak disimpan.', true); return
      }
      const pekerjaanAda = kini.kalimat.some((k) => k.id === ke.kalimatId && !k.dihapus_pada)
      if (!pekerjaanAda) for (const f of fotos) delete f.kalimat_id
      if (fotos.length) {
        const { data, error } = await supabase.rpc('tambah_foto_dokumentasi' as any, { p_tujuan: 'proyek_luar_entri', p_id: ke.entriId, p_kunci: null, p_foto: fotos, p_tahap: null, p_ke_arsip: false } as any)
        if (error) throw error
        if ((data as any)?.ditemukan === false) throw new Error('Laporan hari ini sudah tidak ada')
        aksi.toast(`${fotos.length} dokumentasi ditambahkan${pekerjaanAda ? '' : ' sebagai "belum dikaitkan" (pekerjaannya sudah dihapus)'}${galat.length ? `, ${galat.length} gagal` : ''}`, galat.length > 0 || !pekerjaanAda)
        await aksi.onMuatUlang()
      }
      if (galat.length) alert(`${galat.length} dokumentasi gagal diunggah:\n${galat.map((g) => '• ' + g).join('\n')}`)
    } catch (err: any) { gagal('menyimpan dokumentasi', err, { entri: ke.entriId }) } finally { setProgresUnggah(null) }
  }

  const tombol = (warna = 'var(--text-secondary,#475569)', latar = 'var(--card-bg,#fff)', garis = 'var(--border-color,#e2e8f0)', mati = false) => ({
    padding: '8px 14px', minHeight: 40, borderRadius: 8, border: `1px solid ${garis}`, background: latar, color: warna, whiteSpace: 'nowrap' as const,
    fontSize: T.tombol, fontWeight: W.tombol, cursor: mati ? 'not-allowed' : 'pointer', fontFamily: 'inherit', opacity: mati ? .55 : 1,
    display: 'inline-flex', alignItems: 'center', gap: 6 })
  const link = (warna: string, mati = false) => ({ border: 0, background: 'none', padding: '8px 8px', minHeight: 40, color: warna, fontSize: T.tombol, fontWeight: W.tombol,
    cursor: mati ? 'not-allowed' : 'pointer', fontFamily: 'inherit', opacity: mati ? .55 : 1 })
  const kotakTeks = { width: '100%', boxSizing: 'border-box' as const, padding: 8, borderRadius: 8, border: '1px solid var(--border-color,#e2e8f0)', fontSize: 16, lineHeight: 1.5,
    fontFamily: 'inherit', resize: 'vertical' as const, color: TEKS, background: 'var(--card-bg,#fff)' }
  const chip = (isi: React.ReactNode, kunci: string) => (
    <span key={kunci} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 99, fontSize: T.chip, fontWeight: 500,
      background: 'var(--bg-secondary,#f1f5f9)', border: '1px solid var(--border-color,#e2e8f0)', color: 'var(--text-secondary,#475569)', maxWidth: '100%', overflowWrap: 'anywhere' }}>{isi}</span>
  )

  const gridFoto = (fotos: FotoKalimatPL[], label: string, operatorEntri: string, entriId: number) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(84px,1fr))', gap: 6, marginTop: 8 }}>
      {fotos.map((f, i) => {
        const modePilih = ubah && pindah?.entriId === entriId
        const dipilih = modePilih && pindah!.pilih.has(f.url)
        return (
          <button type="button" key={`${f.url}#${i}`} onClick={() => (modePilih ? togglePilih(f.url) : aksi.onLihatFoto(fotos, i, label))}
            aria-label={modePilih ? `Dokumentasi ${i + 1}${dipilih ? ', terpilih' : ''} - klik untuk ${dipilih ? 'lepas' : 'pilih'}` : `Perbesar dokumentasi ${i + 1} dari ${fotos.length}`} aria-pressed={modePilih ? dipilih : undefined}
            style={{ aspectRatio: '1', width: '100%', padding: 0, borderRadius: 8, overflow: 'hidden', cursor: 'pointer', position: 'relative',
              background: 'var(--bg-secondary,#f1f5f9)', border: dipilih ? '3px solid var(--pl-aksi)' : '1px solid var(--border-color,#e2e8f0)', opacity: modePilih && !dipilih ? .75 : 1 }}>
            {modePilih && <span aria-hidden="true" style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 99, zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: dipilih ? 'var(--pl-aksi)' : 'rgba(255,255,255,.9)', border: '2px solid var(--pl-aksi)', color: 'var(--pl-kartu)', fontSize: T.kecil, fontWeight: 900 }}>{dipilih ? '✓' : ''}</span>}
            <ThumbMedia url={f.url} thumb={f.thumb || undefined} video={isVideoFoto(f as any)} />
            {baruPL(f.uploaded_at, f.oleh || operatorEntri, batasBaruMs, oleh) && <span aria-label="dokumentasi baru" style={{ position: 'absolute', top: 4, left: 4, background: '#dc2626', color: '#fff', borderRadius: 99, padding: '0 6px', fontSize: T.kecil, fontWeight: 800 }}>Baru</span>}
            {f.keluar_word && <span title="Tidak ikut Word" aria-label="tidak ikut Word" style={{ position: 'absolute', bottom: 4, right: 4, background: '#0f172acc', color: '#fff', borderRadius: 4, padding: '0 5px', fontSize: T.kecil, fontWeight: 700 }}>×W</span>}
          </button>
        )
      })}
    </div>
  )

  const kartuTanggal = (e: any) => {
    const ks = kalimatEntriPL(kalimat, e.id)
    const { perKalimat, lainnya } = kelompokFotoPL(e.foto, ks)
    const nDok = Array.isArray(e.foto) ? e.foto.length : 0
    const labelTgl = `${l.nama_lokasi} · ${fmtTanggal(e.tanggal)}`
    const dce = (DIVISI_CONFIG as any)[e.divisi]
    const buka = terbuka(e)
    const modePindah = ubah && pindah?.entriId === e.id
    const lepasTerlihat = lihatLepas.has(Number(e.id)) || modePindah
    const idIsi = `pl-tgl-${e.id}`
    return (
      <section key={e.id} className="plx-tgl" style={{ marginTop: 12, border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 12, background: 'var(--card-bg,#fff)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, padding: '6px 8px 6px 4px' }}>
          <button type="button" onClick={() => setLipat((m) => ({ ...m, [Number(e.id)]: !buka }))} aria-expanded={buka} aria-controls={idIsi}
            style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'flex-start', gap: 6, textAlign: 'left', padding: '6px 4px', minHeight: 44, border: 0, background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', color: TEKS }}>
            <i className={`ti ${buka ? 'ti-chevron-down' : 'ti-chevron-right'}`} aria-hidden="true" style={{ fontSize: 18, marginTop: 2, color: 'var(--text-secondary,#475569)' }} />
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: T.tgl, fontWeight: W.tgl, lineHeight: 1.35 }}>
                {fmtTanggalHari(e.tanggal)}
                {e.tanggal === hk && <span style={{ marginLeft: 6, fontSize: T.kecil, fontWeight: 800, color: 'var(--pl-sukses)' }}>HARI INI</span>}
                {baruPL(e.created_at, e.operator_nama, batasBaruMs, oleh) && <TandaBaru />}
              </span>
              <span style={{ display: 'block', fontSize: T.info, color: INFO, marginTop: 2, overflowWrap: 'anywhere' }}>
                {e.operator_nama} ({dce?.label || e.divisi}) · {ks.length} pekerjaan · {nDok} dokumentasi · Diperbarui {labelWaktuPL(e.aktivitas_pada)}
              </span>
            </span>
          </button>
          {ubah && (
            <MenuTitik label={`Menu laporan ${fmtTanggal(e.tanggal)}`} items={[
              { teks: 'Pindahkan dokumentasi', ikon: 'ti-arrows-exchange', mati: terkunci || !!edit || !!tambah || nDok === 0 || ks.length === 0,
                onPilih: () => { setLipat((m) => ({ ...m, [Number(e.id)]: true })); setPindah({ entriId: Number(e.id), pilih: new Set(), tujuan: '' }) } },
              { teks: e.tanggal === hk ? 'Hapus laporan hari ini' : `Hapus laporan ${fmtTanggal(e.tanggal)}`, ikon: 'ti-trash', bahaya: true, mati: terkunci || !!edit || !!tambah,
                onPilih: () => aksi.onHapusEntri(e, { pekerjaan: ks.length, dokumentasi: nDok }) },
            ]} />
          )}
        </div>
        {buka && (
          <div id={idIsi} style={{ padding: '0 14px 14px' }}>
            {modePindah && pindah && (
              <div role="region" aria-label="Pindahkan dokumentasi" style={{ position: 'sticky', top: 0, zIndex: 5, margin: '4px 0 10px', padding: '10px 12px', borderRadius: 10,
                background: 'var(--pl-kartu)', border: '2px solid var(--pl-aksi)', boxShadow: '0 4px 12px rgba(15,23,42,.12)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: T.info, fontWeight: 700, flex: '1 1 100%', color: TEKS }}>Klik dokumentasi untuk memilih (bisa banyak) · {pindah.pilih.size} dipilih</span>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: T.info, flex: '1 1 240px', minWidth: 0, color: TEKS }}>
                  <span style={{ flex: 'none' }}>Ke</span>
                  <select value={pindah.tujuan} onChange={(ev) => setPindah({ ...pindah, tujuan: ev.target.value })} disabled={proses} aria-label="Tujuan dokumentasi"
                    style={{ flex: 1, minWidth: 0, minHeight: 40, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--border-color,#e2e8f0)', fontSize: 16, background: 'var(--card-bg,#fff)', color: TEKS }}>
                    <option value="">- pilih pekerjaan -</option>
                    {ks.map((k, i) => <option key={k.id} value={String(k.id)}>{`${i + 1}. ${teksKalimatTampil(k.teks).slice(0, 70)}${teksKalimatTampil(k.teks).length > 70 ? '…' : ''}`}</option>)}
                    <option value="lainnya">Belum dikaitkan ke pekerjaan</option>
                  </select>
                </label>
                <span style={{ display: 'inline-flex', gap: 8, marginLeft: 'auto' }}>
                  <button type="button" onClick={() => setPindah(null)} disabled={proses} style={tombol(undefined, undefined, undefined, proses)}>Batal</button>
                  <button type="button" onClick={jalankanPindah} disabled={proses || !pindah.pilih.size || !pindah.tujuan}
                    style={tombol('#fff', '#1d4ed8', '#1d4ed8', proses || !pindah.pilih.size || !pindah.tujuan)}>{proses ? 'Memindah...' : `Pindahkan ${pindah.pilih.size || ''}`}</button>
                </span>
              </div>
            )}
            {ks.length === 0 ? <div style={{ fontSize: T.info, color: INFO, padding: '6px 0' }}>Belum ada pekerjaan.</div> : (
              <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
                {ks.map((k, i) => {
                  const fotos = perKalimat.get(k.id) || []
                  const sedangEdit = edit?.id === k.id
                  return (
                    <li key={k.id} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--border-color,#e2e8f0)' : 0 }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                        <span aria-hidden="true" style={{ flexShrink: 0, minWidth: 26, height: 26, borderRadius: 7, background: 'var(--bg-secondary,#f1f5f9)', border: '1px solid var(--border-color,#e2e8f0)',
                          color: TEKS, fontSize: T.kecil, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>{i + 1}</span>
                        {sedangEdit && ubah ? (
                          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <textarea value={edit.teks} onChange={(ev) => setEdit({ ...edit, teks: ev.target.value })} disabled={proses} rows={2} autoFocus aria-label={`Ubah pekerjaan ${i + 1}`} style={kotakTeks} />
                            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                              <button type="button" onClick={() => setEdit(null)} disabled={proses} style={tombol(undefined, undefined, undefined, proses)}>Batal</button>
                              <button type="button" onClick={simpanKalimat} disabled={proses} style={tombol('#fff', '#1d4ed8', '#1d4ed8', proses)}>{proses ? 'Menyimpan...' : 'Simpan'}</button>
                            </div>
                          </div>
                        ) : (<>
                          <span style={{ flex: '1 1 200px', minWidth: 0, fontSize: T.teks, lineHeight: 1.5, color: TEKS, overflowWrap: 'anywhere' }}>
                            <span className="pl-sr">Pekerjaan {i + 1}: </span>{teksKalimatTampil(k.teks)}{baruPL(k.dibuat_pada, k.dibuat_oleh, batasBaruMs, oleh) && <TandaBaru />}
                          </span>
                          {ubah && (
                            <span style={{ flex: 'none', display: 'inline-flex', gap: 4, marginLeft: 'auto', marginTop: -8 }}>
                              <IkonTombol ikon="ti-pencil" label={`Ubah pekerjaan ${i + 1}`} mati={terkunci || !!edit || !!yatim} onClick={() => setEdit({ id: k.id, entriId: e.id, teks: k.teks, dasar: k.teks })} />
                              <IkonTombol ikon="ti-camera-plus" label={`Tambah dokumentasi pekerjaan ${i + 1}`} mati={terkunci || !!edit} onClick={() => mulaiUnggah(Number(e.id), k.id)} />
                              <span aria-hidden="true" style={{ width: 8 }} />
                              <IkonTombol ikon="ti-trash" label={`Hapus pekerjaan ${i + 1}`} warna={BAHAYA} mati={terkunci || !!edit} onClick={() => setHapus({ k, nFoto: fotos.length })} />
                            </span>
                          )}
                        </>)}
                      </div>
                      <div style={{ paddingLeft: 36 }}>
                        {progresUnggah?.kalimatId === k.id && <div role="status" style={{ fontSize: T.info, color: AKSI, marginTop: 6 }}>Mengunggah dokumentasi {progresUnggah.teks}…</div>}
                        {fotos.length ? gridFoto(fotos, `${labelTgl} · pekerjaan ${i + 1}`, e.operator_nama, e.id) : <div style={{ fontSize: T.info, color: INFO, marginTop: 4 }}>Belum ada dokumentasi</div>}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
            {yatim?.entriId === e.id && (
              <div role="status" style={{ marginTop: 12, padding: '10px 12px', borderRadius: 10, background: 'var(--bg-secondary,#f8fafc)', border: '1px solid #f59e0b' }}>
                <div style={{ fontSize: T.info, fontWeight: 700, color: TEKS }}>Tulisan Anda untuk pekerjaan yang sudah dihapus:</div>
                <div style={{ fontSize: T.teks, margin: '6px 0', overflowWrap: 'anywhere', color: TEKS }}>{yatim.teks}</div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => setYatim(null)} disabled={proses} style={tombol(undefined, undefined, undefined, proses)}>Buang</button>
                  <button type="button" onClick={() => simpanTambah(e.id, yatim.teks, yatim.kunci, true)} disabled={proses} style={tombol('#fff', '#1d4ed8', '#1d4ed8', proses)}>Tambahkan sebagai pekerjaan baru</button>
                </div>
              </div>
            )}
            {ubah && (tambah?.entriId === e.id ? (
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <textarea value={tambah.teks} onChange={(ev) => setTambah({ entriId: e.id, teks: ev.target.value, kunci: kunciKirimBaru(e.id) })} disabled={proses} rows={2} autoFocus aria-label="Pekerjaan baru"
                  placeholder="Tulis pekerjaan baru" style={kotakTeks} />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" onClick={() => setTambah(null)} disabled={proses} style={tombol(undefined, undefined, undefined, proses)}>Batal</button>
                  <button type="button" onClick={() => simpanTambah(e.id, tambah.teks, tambah.kunci)} disabled={proses} style={tombol('#fff', '#1d4ed8', '#1d4ed8', proses)}>{proses ? 'Menyimpan...' : 'Tambahkan pekerjaan'}</button>
                </div>
              </div>
            ) : (
              <button type="button" disabled={terkunci || !!edit || !!tambah} onClick={() => setTambah({ entriId: e.id, teks: '', kunci: kunciKirimBaru(e.id) })}
                style={{ ...link(AKSI, terkunci || !!edit || !!tambah), marginTop: 6, paddingLeft: 0, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <i className="ti ti-plus" aria-hidden="true" style={{ fontSize: 16 }} />Tambahkan pekerjaan</button>
            ))}
            {lainnya.length > 0 && (
              <div style={{ marginTop: 12, padding: '8px 12px', borderRadius: 10, background: 'var(--bg-secondary,#f8fafc)', border: '1px dashed var(--border-color,#cbd5e1)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ flex: '1 1 180px', fontSize: T.info, fontWeight: 600, color: TEKS }}>{lainnya.length} dokumentasi belum dikaitkan ke pekerjaan</span>
                  {!modePindah && <button type="button" onClick={() => setLihatLepas((s) => { const n = new Set(s); if (n.has(Number(e.id))) n.delete(Number(e.id)); else n.add(Number(e.id)); return n })}
                    aria-expanded={lepasTerlihat} style={link(AKSI)}>{lepasTerlihat ? 'Sembunyikan' : 'Lihat'}</button>}
                  {ubah && !modePindah && ks.length > 0 && <button type="button" disabled={terkunci || !!edit || !!tambah}
                    onClick={() => setPindah({ entriId: Number(e.id), pilih: new Set(), tujuan: '' })} style={link(AKSI, terkunci || !!edit || !!tambah)}>Kaitkan</button>}
                  {modePindah && pindah && <button type="button" onClick={() => setPindah({ ...pindah, pilih: new Set([...pindah.pilih, ...lainnya.map((f) => f.url)]) })} disabled={proses}
                    style={link(AKSI, proses)}>Pilih semua ({lainnya.length})</button>}
                </div>
                {lepasTerlihat && gridFoto(lainnya, `${labelTgl} · belum dikaitkan`, e.operator_nama, e.id)}
              </div>
            )}
          </div>
        )}
      </section>
    )
  }

  const jejak = [
    `Dibuat ${l.dibuat_oleh || l.operator_nama || '-'}`,
    l.status === 'selesai' && l.selesai_oleh ? `Selesai ${l.selesai_oleh}${l.selesai_pada ? `, ${fmtWaktu(l.selesai_pada)}` : ''}` : null,
    aktivitasPL(l) ? `Diperbarui ${labelWaktuPL(aktivitasPL(l))}` : null,
    l.dihapus_pada ? `Dihapus ${l.dihapus_oleh} (${labelWaktuPL(l.dihapus_pada)})` : null,
  ].filter(Boolean).join(' · ')

  return (
    <div style={{ textAlign: 'left' }}>
      <input ref={masukanFoto} type="file" accept="image/*,video/*" multiple hidden onChange={(ev) => { const f = Array.from(ev.target.files || []); ev.target.value = ''; unggahAdmin(f) }} />
      <div className="vkb-bilah vkb-pk" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <button type="button" onClick={aksi.onKembali} style={{ ...link(AKSI), paddingLeft: 0, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <i className="ti ti-arrow-left" aria-hidden="true" style={{ fontSize: 17 }} />Semua proyek</button>
        {bolehEdit && (
          <span role="group" aria-label="Mode tampilan" style={{ display: 'inline-flex', border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 10, overflow: 'hidden' }}>
            {(['baca', 'ubah'] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} disabled={proses || !!progresUnggah} onClick={() => {
                if (m === 'baca' && mode !== 'baca') {
                  const belum = (tambah?.teks.trim() ? 1 : 0) + (edit && edit.teks !== edit.dasar ? 1 : 0) + (yatim ? 1 : 0)
                  if (belum && !confirm('Ada tulisan pekerjaan yang belum disimpan. Pindah ke mode Baca dan buang tulisan itu?')) return
                  setPindah(null); setTambah(null); setEdit(null); setYatim(null)
                }
                setMode(m)
              }}
                style={{ minHeight: 40, padding: '6px 16px', border: 0, fontFamily: 'inherit', fontSize: T.tombol, fontWeight: W.tombol, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6,
                  background: mode === m ? '#1d4ed8' : 'var(--card-bg,#fff)', color: mode === m ? '#fff' : 'var(--text-secondary,#475569)' }}>
                <i className={`ti ${m === 'baca' ? 'ti-eye' : 'ti-edit'}`} aria-hidden="true" style={{ fontSize: 16 }} />{m === 'baca' ? 'Baca' : 'Ubah'}
              </button>
            ))}
          </span>
        )}
      </div>
      {galatMuat && (
        <div role="alert" style={{ marginBottom: 10, padding: '8px 12px', borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: T.info }}>
          <span aria-hidden="true">⚠ </span>Data terbaru gagal dimuat ({galatMuat}). Yang tampil mungkin belum terbaru. <button type="button" onClick={() => aksi.onMuatUlang()} style={{ ...link('#b91c1c'), minHeight: 0, padding: 0, textDecoration: 'underline' }}>Coba lagi</button>
        </div>
      )}
      <section className="plx-kotak" style={{ background: 'var(--card-bg,#fff)', border: '1px solid var(--border-color,#e2e8f0)', borderTop: `4px solid ${st.garis}`, borderRadius: 12, padding: '14px 16px' }}>
        {editInfo ? (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input value={editInfo.nama} onChange={(e) => setEditInfo({ ...editInfo, nama: e.target.value })} placeholder="Nama proyek" aria-label="Nama proyek"
              style={{ flex: '1 1 180px', minWidth: 0, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-color,#e2e8f0)', fontSize: 16, background: 'var(--card-bg,#fff)', color: TEKS }} />
            <input value={editInfo.lokasi} onChange={(e) => setEditInfo({ ...editInfo, lokasi: e.target.value })} placeholder="Lokasi" aria-label="Lokasi"
              style={{ flex: '1 1 180px', minWidth: 0, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-color,#e2e8f0)', fontSize: 16, background: 'var(--card-bg,#fff)', color: TEKS }} />
            <button type="button" onClick={() => setEditInfo(null)} style={tombol()}>Batal</button>
            <button type="button" disabled={sibuk} onClick={async () => { if (await aksi.onSimpanInfo(editInfo.nama, editInfo.lokasi)) setEditInfo(null) }} style={tombol('#fff', '#1d4ed8', '#1d4ed8', sibuk)}>Simpan</button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: T.judul, fontWeight: W.judul, lineHeight: 1.3, overflowWrap: 'anywhere', minWidth: 0, color: TEKS }}>{l.nama_lokasi}</h2>
            <span style={{ background: st.bg, color: st.fg, borderRadius: 99, padding: '3px 10px', fontSize: T.kecil, fontWeight: 700 }}>{st.label}</span>
            {l.dihapus_pada && <span style={{ background: '#fee2e2', color: '#b91c1c', borderRadius: 99, padding: '3px 10px', fontSize: T.kecil, fontWeight: 700 }}>Dihapus</span>}
            {bolehEdit && <IkonTombol ikon="ti-pencil" label="Ubah nama / lokasi proyek" onClick={() => setEditInfo({ nama: l.nama_lokasi || '', lokasi: l.lokasi || '' })} />}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          {l.dihapus_pada ? (
            bolehUbah && <button type="button" onClick={() => aksi.onPulihkan(null)} disabled={sibuk} style={tombol('#fff', '#1d4ed8', '#1d4ed8', sibuk)}>Pulihkan proyek</button>
          ) : (<>
            <button type="button" onClick={aksi.onWord} disabled={!entriAktif.length} title={entriAktif.length ? 'Unduh laporan proyek ini sebagai dokumen Word (.docx)' : 'Belum ada laporan hari'}
              style={tombol('#fff', '#1d4ed8', '#1d4ed8', !entriAktif.length)}><i className="ti ti-file-download" aria-hidden="true" style={{ fontSize: 17 }} />Unduh Word</button>
            {bolehUbah && (l.status === 'berlangsung'
              ? <button type="button" onClick={() => aksi.onStatus('selesai')} disabled={sibuk} style={tombol('var(--pl-sukses)', 'var(--card-bg,#fff)', '#86efac', sibuk)}>Tandai selesai</button>
              : <button type="button" onClick={() => aksi.onStatus('berlangsung')} disabled={sibuk} style={tombol('var(--pl-oranye)', 'var(--card-bg,#fff)', '#fdba74', sibuk)}>Buka kembali</button>)}
            <MenuTitik label="Menu proyek" items={[
              { teks: savingArsip ? 'Menyimpan...' : l.is_archived ? 'Batalkan arsip proyek' : 'Arsipkan proyek', ikon: 'ti-archive', mati: savingArsip, onPilih: aksi.onArsip },
              ...(bolehUbah ? [{ teks: 'Hapus proyek', ikon: 'ti-trash', bahaya: true, mati: sibuk, onPilih: aksi.onHapusProyek }] : []),
            ]} />
          </>)}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
          {chip(<><i className="ti ti-map-pin" aria-hidden="true" style={{ fontSize: 15 }} />{l.lokasi || l.nama_lokasi}</>, 'lok')}
          {chip(dc?.label || l.divisi, 'div')}
          {chip(`${entriAktif.length} hari`, 'hari')}
          {chip(`${jmlKalimat} pekerjaan`, 'pek')}
          {chip(`${jmlFoto} dokumentasi`, 'dok')}
        </div>
        <div style={{ marginTop: 8, fontSize: T.info, color: INFO, lineHeight: 1.5 }}>{jejak}</div>

        {l.status === 'berlangsung' && !l.dihapus_pada && !entriAktif.some((e) => e.tanggal === hk) && (
          <div style={{ marginTop: 12, fontSize: T.info, color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '6px 10px' }}>Belum ada laporan hari ini ({fmtTanggal(hk)}).</div>
        )}
      </section>

      {entriAktif.length === 0 && <div style={{ marginTop: 12, fontSize: T.info, color: INFO }}>Belum ada laporan hari.</div>}
      {entriAktif.map(kartuTanggal)}

      {bolehUbah && entriDihapus.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <button type="button" onClick={() => setLihatDihapus((x) => !x)} aria-expanded={lihatDihapus} style={{ ...link(INFO), paddingLeft: 0 }}><i className="ti ti-trash" aria-hidden="true" style={{ fontSize: 15, marginRight: 4 }} />{entriDihapus.length} laporan hari dihapus <span aria-hidden="true">{lihatDihapus ? '▲' : '▼'}</span></button>
          {lihatDihapus && entriDihapus.map((e) => (
            <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: T.info, color: INFO, marginTop: 6, flexWrap: 'wrap' }}>
              <span>{fmtTanggal(e.tanggal)} · {e.operator_nama} · dihapus {e.dihapus_oleh} ({labelWaktuPL(e.dihapus_pada)})</span>
              <button type="button" onClick={() => aksi.onPulihkan(e.id)} disabled={sibuk} style={tombol(AKSI, undefined, undefined, sibuk)}>Pulihkan</button>
            </div>
          ))}
        </div>
      )}

      {hapus && (
        <div className="plx-scrim" onClick={() => { if (!proses) setHapus(null) }} style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(15,23,42,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div role="dialog" aria-modal="true" aria-labelledby="pl-hapus-judul" aria-describedby="pl-hapus-isi" onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 420, background: 'var(--card-bg,#fff)', color: TEKS, borderRadius: 14, padding: 18, boxShadow: '0 10px 30px rgba(0,0,0,.35)' }}>
            <div id="pl-hapus-judul" style={{ fontWeight: 600, fontSize: 16 }}>Hapus pekerjaan?</div>
            <div id="pl-hapus-isi" style={{ fontSize: T.teks, color: 'var(--text-secondary,#334155)', margin: '8px 0 14px', lineHeight: 1.5, overflowWrap: 'anywhere' }}>
              "{teksKalimatTampil(hapus.k.teks)}"
              {hapus.nFoto > 0 && <><br /><br />Pekerjaan ini punya <b>{hapus.nFoto} dokumentasi</b>. Pilih yang terjadi pada dokumentasinya:</>}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {hapus.nFoto > 0 ? (<>
                <button type="button" autoFocus onClick={() => jalankanHapus('pindahkan')} disabled={proses} style={{ ...tombol('#fff', '#1d4ed8', '#1d4ed8', proses), minHeight: 44, justifyContent: 'center', whiteSpace: 'normal' }}>
                  {proses ? 'Memproses...' : 'Simpan dokumentasi sebagai "belum dikaitkan"'}</button>
                <button type="button" onClick={() => jalankanHapus('hapus_semua')} disabled={proses} style={{ ...tombol(BAHAYA, 'var(--card-bg,#fff)', '#fecaca', proses), minHeight: 44, justifyContent: 'center', whiteSpace: 'normal' }}>Hapus pekerjaan & {hapus.nFoto} dokumentasi</button>
                <button type="button" onClick={() => setHapus(null)} disabled={proses} style={{ ...tombol(), minHeight: 44, justifyContent: 'center' }}>Batal</button>
              </>) : (<>
                <button type="button" onClick={() => jalankanHapus('pindahkan')} disabled={proses} style={{ ...tombol('#fff', '#b91c1c', '#b91c1c', proses), minHeight: 44, justifyContent: 'center' }}>{proses ? 'Memproses...' : 'Hapus pekerjaan'}</button>
                <button type="button" autoFocus onClick={() => setHapus(null)} disabled={proses} style={{ ...tombol(), minHeight: 44, justifyContent: 'center' }}>Batal</button>
              </>)}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
