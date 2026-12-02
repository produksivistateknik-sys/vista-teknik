// RINCIAN PROYEK LUAR (admin, 1 Des 2026, kalimat berfoto Tahap 2). Dibuka dari kartu grid (ProyekLuarTab).
// Header: nama + status sejajar, satu blok info, semua aksi dalam satu baris (membungkus di layar sempit). Per tanggal: kalimat
// bernomor, tiap kalimat diikuti fotonya (urut waktu unggah); "Foto lainnya (belum dikaitkan ke kalimat)" di akhir tanggal.
// RPC (migration 20261201020000): tambah_kalimat_proyek_luar (banyak baris -> beberapa kalimat), ubah_kalimat_proyek_luar (cek
// bentrok PT409 - versi terbaru dibaca LANGSUNG dari server; kalimat yang sudah dihapus orang lain -> tulisan admin disimpan &
// bisa ditambahkan sbg kalimat baru), hapus_kalimat_proyek_luar (Pindahkan foto [bawaan] / Hapus semua / Batal).
// "Baru" = dibuat orang lain sesudah admin ini terakhir membuka proyek (batas ditangkap saat rincian dibuka; aturan sama dgn lencana).
// Warna lewat token kelas .plx (ProyekLuarTab, terang/gelap). Menyusul: "+ Foto" admin (tahap terakhir).
// (2 Des 2026, Tahap 5) PINDAHKAN FOTO per tanggal: mode pilih banyak (klik foto = pilih), tujuan kalimat mana pun di tanggal itu
// atau "Foto lainnya" -> RPC pindahkan_foto_proyek_luar (hanya foto entri itu sendiri; kalimat tujuan dihapus orang lain -> PT409).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { laporError } from '../lib/laporError'
import { DIVISI_CONFIG } from '../constants/panelTypes'
import { ThumbMedia } from './ui/ThumbMedia'
import { isVideoFoto } from '../lib/mediaThumb'
import { hariKerjaWib } from '../lib/tanggalWib'
import { labelWaktuPL, aktivitasPL, bentrokCatatanPL } from '../lib/proyekLuarPantau'
import { kalimatEntriPL, kelompokFotoPL, teksKalimatTampil, baruPL, pecahKalimatPL, WARNA_STATUS_PL, istilahPL, type KalimatPL, type FotoKalimatPL } from '../lib/proyekLuarKalimat'

const REDUP = 'var(--pl-redup)'
const AKSI = 'var(--pl-aksi)'
const BAHAYA = 'var(--pl-bahaya)'
const fmtTanggal = (t: string) => { const d = new Date(t + 'T00:00:00'); return isNaN(d.getTime()) ? t : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) }
const fmtTanggalHari = (t: string) => { const d = new Date(t + 'T00:00:00'); return isNaN(d.getTime()) ? t : d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }

// kunci kirim ulang tambah kalimat (aman bila sinyal putus sesudah server menyimpan)
const kunciKirimBaru = (entriId: number) => `admin-${entriId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

const TandaBaru = () => <span style={{ marginLeft: 6, background: '#dc2626', color: '#fff', borderRadius: 99, padding: '1px 7px', fontSize: 10.5, fontWeight: 800, verticalAlign: 1 }}>Baru</span>

export type AksiRincianPL = {
  onKembali: () => void
  onWord: () => void
  onStatus: (s: 'selesai' | 'berlangsung') => void
  onArsip: () => void
  onHapusProyek: () => void
  onPulihkan: (entriId: number | null) => void
  onHapusEntri: (e: any) => void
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
  const [editInfo, setEditInfo] = useState<{ nama: string; lokasi: string } | null>(null)
  const [edit, setEdit] = useState<{ id: number; entriId: number; teks: string; dasar: string } | null>(null)
  // kunci kirim dibuat saat kotak dibuka / teks berubah & dipakai ulang saat kirim ulang (sinyal putus) -> tidak dobel
  const [yatim, setYatim] = useState<{ entriId: number; teks: string; kunci: string } | null>(null) // tulisan admin utk kalimat yang dihapus orang lain
  const [tambah, setTambah] = useState<{ entriId: number; teks: string; kunci: string } | null>(null)
  const [hapus, setHapus] = useState<{ k: KalimatPL; nFoto: number } | null>(null)
  const [proses, setProses] = useState(false)
  const [lihatDihapus, setLihatDihapus] = useState(false)
  // mode pindah foto (satu tanggal sekaligus): url terpilih + tujuan ('' belum dipilih, 'lainnya', atau id kalimat)
  const pindahRef = useRef(false)   // penjaga klik ganda (state proses baru berlaku sesudah render)
  const [pindah, setPindah] = useState<{ entriId: number; pilih: Set<string>; tujuan: string } | null>(null)

  // kotak edit menunjuk kalimat yang sudah tidak ada (dihapus/digabung lewat jalur lama) -> tulisan disimpan sbg "yatim", tidak hilang
  useEffect(() => {
    // disengaja: data kalimat dari luar (muat ulang/realtime) baru saja membuang kalimat yang sedang diedit -> pindahkan tulisan
    // ke kotak "yatim" sekali; tidak berputar karena edit dikosongkan.
    if (!edit) return
    const entriAda = entriAktif.some((e) => Number(e.id) === edit.entriId)
    if (kalimat.some((k) => k.id === edit.id) && entriAda) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEdit(null)
    if (!entriAda) aksi.toast('Entri tanggal ini sudah dihapus - kotak ubah ditutup.' + (edit.teks !== edit.dasar ? ` Tulisan Anda: "${edit.teks}"` : ''), true)
    else if (edit.teks !== edit.dasar) setYatim({ entriId: edit.entriId, teks: edit.teks, kunci: kunciKirimBaru(edit.entriId) })
    else aksi.toast('Pekerjaan yang sedang diubah sudah dihapus orang lain.', true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kalimat, entriAktif, edit])
  // entri mode pindah hilang (dihapus / muat ulang) -> tutup mode; foto terpilih yang sudah tidak ada dibuang dari pilihan
  useEffect(() => {
    if (!pindah) return
    const e = entriAktif.find((x) => Number(x.id) === pindah.entriId)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data luar (muat ulang) membuang entri/foto yang sedang dipilih
    if (!e) { setPindah(null); return }
    const ada = new Set((Array.isArray(e.foto) ? e.foto : []).map((f: any) => f?.url))
    if ([...pindah.pilih].some((u) => !ada.has(u))) setPindah({ ...pindah, pilih: new Set([...pindah.pilih].filter((u) => ada.has(u))) })
    if (pindah.tujuan && pindah.tujuan !== 'lainnya' && !kalimat.some((k) => String(k.id) === pindah.tujuan && Number(k.entri_id) === pindah.entriId)) setPindah((x) => (x ? { ...x, tujuan: '' } : x))
  }, [entriAktif, kalimat, pindah])
  // Esc menutup dialog hapus
  useEffect(() => {
    if (!hapus) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !proses) setHapus(null) }
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc)
  }, [hapus, proses])

  const jmlKalimat = entriAktif.reduce((n, e) => n + kalimatEntriPL(kalimat, e.id).length, 0)
  const jmlFoto = entriAktif.reduce((n, e) => n + (Array.isArray(e.foto) ? e.foto.length : 0), 0)
  const bolehEdit = bolehUbah && !l.dihapus_pada
  const terkunci = proses || sibuk || !!pindah

  const gagal = (apa: string, err: any, konteks: Record<string, any> = {}) => {
    console.error(`[Proyek Luar] ${apa} gagal:`, err); laporError('supabase_error', err, { aksi: apa, ...konteks })
    aksi.toast(`Gagal ${apa}: ${istilahPL(err?.message || String(err))}`, true)
  }

  const simpanKalimat = async () => {
    if (!edit || proses) return
    const teks = edit.teks.replace(/[\r\n]+/g, ' ').trim()
    if (!teks) { aksi.toast('Pekerjaan kosong - pakai Hapus untuk menghapus pekerjaan.', true); return }
    const id = edit.id
    setProses(true)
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
    } catch (err: any) { gagal('menyimpan pekerjaan', err) } finally { setProses(false) }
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
  const jalankanHapus = async (mode: 'pindahkan' | 'hapus_semua') => {
    if (!hapus || proses) return
    setProses(true)
    try {
      const { data, error } = await supabase.rpc('hapus_kalimat_proyek_luar' as any, { p_kalimat_id: hapus.k.id, p_mode: mode, p_oleh: oleh, p_pekerja_id: null, p_admin: true } as any)
      if (error) throw error
      const n = Number((data as any)?.foto) || 0
      setHapus(null)
      aksi.toast(n === 0 ? 'Pekerjaan dihapus' : mode === 'pindahkan' ? `Pekerjaan dihapus, ${n} foto dipindah ke "Foto lainnya"` : `Pekerjaan dan ${n} foto dihapus`)
      await aksi.onMuatUlang()
    } catch (err: any) { gagal('menghapus pekerjaan', err, { mode }) } finally { setProses(false) }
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
      aksi.toast(n ? `${n} foto dipindah ke ${kalimatId == null ? '"Foto lainnya"' : 'pekerjaan terpilih'}` : 'Foto sudah berada di tujuan itu - tidak ada yang berubah')
      await aksi.onMuatUlang()
    } catch (err: any) { gagal('memindah foto', err, { entri: pindah.entriId }) } finally { setProses(false); pindahRef.current = false }
  }
  const togglePilih = (url: string) => setPindah((x) => {
    if (!x) return x
    const n = new Set(x.pilih); if (n.has(url)) n.delete(url); else n.add(url)
    return { ...x, pilih: n }
  })

  const tombol = (warna = 'var(--text-secondary,#475569)', latar = 'var(--card-bg,#fff)', garis = 'var(--border-color,#e2e8f0)', mati = false) => ({
    padding: '7px 11px', minHeight: 40, borderRadius: 8, border: `1px solid ${garis}`, background: latar, color: warna, whiteSpace: 'nowrap' as const,
    fontSize: 12.5, fontWeight: 700, cursor: mati ? 'not-allowed' : 'pointer', fontFamily: 'inherit', opacity: mati ? .55 : 1 })
  const link = (warna: string, mati = false) => ({ border: 0, background: 'none', padding: '8px 8px', minHeight: 40, color: warna, fontSize: 12.5, fontWeight: 700,
    cursor: mati ? 'not-allowed' : 'pointer', fontFamily: 'inherit', opacity: mati ? .55 : 1 })
  const kotakTeks = { width: '100%', boxSizing: 'border-box' as const, padding: 8, borderRadius: 8, border: '1px solid var(--border-color,#e2e8f0)', fontSize: 16, lineHeight: 1.5,
    fontFamily: 'inherit', resize: 'vertical' as const, color: 'var(--text-primary,#1e293b)', background: 'var(--card-bg,#fff)' }

  const barisFoto = (fotos: FotoKalimatPL[], label: string, operatorEntri: string, entriId: number) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
      {fotos.map((f, i) => {
        const modePilih = bolehEdit && pindah?.entriId === entriId
        const dipilih = modePilih && pindah!.pilih.has(f.url)
        return (
        <button type="button" key={`${f.url}#${i}`} onClick={() => (modePilih ? togglePilih(f.url) : aksi.onLihatFoto(fotos, i, label))}
          aria-label={modePilih ? `Foto ${i + 1}${dipilih ? ', terpilih' : ''} - klik untuk ${dipilih ? 'lepas' : 'pilih'}` : `Lihat foto ${i + 1} dari ${fotos.length}`} aria-pressed={modePilih ? dipilih : undefined}
          style={{ width: 64, height: 64, padding: 0, borderRadius: 8, overflow: 'hidden', cursor: 'pointer', position: 'relative',
            background: 'var(--bg-secondary,#f1f5f9)', border: dipilih ? '3px solid var(--pl-aksi)' : '1px solid var(--border-color,#e2e8f0)', opacity: modePilih && !dipilih ? .75 : 1 }}>
          {modePilih && <span aria-hidden="true" style={{ position: 'absolute', top: 3, right: 3, width: 20, height: 20, borderRadius: 99, zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: dipilih ? 'var(--pl-aksi)' : 'rgba(255,255,255,.9)', border: '2px solid var(--pl-aksi)', color: 'var(--pl-kartu)', fontSize: 12, fontWeight: 900 }}>{dipilih ? '✓' : ''}</span>}
          <ThumbMedia url={f.url} thumb={f.thumb} video={isVideoFoto(f as any)} />
          {baruPL(f.uploaded_at, f.oleh || operatorEntri, batasBaruMs, oleh) && <span aria-label="foto baru" style={{ position: 'absolute', top: 3, left: 3, background: '#dc2626', color: '#fff', borderRadius: 99, padding: '0 5px', fontSize: 10, fontWeight: 800 }}>Baru</span>}
          {f.keluar_word && <span title="Tidak ikut Word" aria-label="tidak ikut Word" style={{ position: 'absolute', bottom: 3, right: 3, background: '#0f172acc', color: '#fff', borderRadius: 4, padding: '0 4px', fontSize: 10, fontWeight: 700 }}>×W</span>}
        </button>
        )
      })}
    </div>
  )

  const blokTanggal = (e: any) => {
    const ks = kalimatEntriPL(kalimat, e.id)
    const { perKalimat, lainnya } = kelompokFotoPL(e.foto, ks)
    const labelTgl = `${l.nama_lokasi} · ${fmtTanggal(e.tanggal)}`
    const dce = (DIVISI_CONFIG as any)[e.divisi]
    return (
      <section key={e.id} style={{ borderTop: '1px solid var(--border-color,#e2e8f0)', paddingTop: 12, marginTop: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
          <span style={{ fontWeight: 700, fontSize: 13.5 }}>
            {fmtTanggalHari(e.tanggal)}
            {e.tanggal === hk && <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 800, color: 'var(--pl-sukses)' }}>HARI INI</span>}
            {baruPL(e.created_at, e.operator_nama, batasBaruMs, oleh) && <TandaBaru />}
          </span>
          <span style={{ fontSize: 12, color: REDUP, display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap' }}>
            <span aria-hidden="true">👤&nbsp;</span>{e.operator_nama} ({dce?.label || e.divisi}) · Diperbarui {labelWaktuPL(e.aktivitas_pada)}
            {bolehEdit && Array.isArray(e.foto) && e.foto.length > 0 && ks.length > 0 && (
              <button type="button" onClick={() => setPindah({ entriId: Number(e.id), pilih: new Set(), tujuan: '' })} disabled={terkunci || !!edit || !!tambah}
                style={{ ...link(AKSI, terkunci || !!edit || !!tambah), marginLeft: 4 }}>Pindahkan foto</button>
            )}
            {bolehEdit && <button type="button" onClick={() => aksi.onHapusEntri(e)} disabled={terkunci || !!edit || !!tambah} style={{ ...link(BAHAYA, terkunci || !!edit || !!tambah), marginLeft: 4 }}>Hapus entri</button>}
          </span>
        </div>
        {bolehEdit && pindah?.entriId === e.id && (
          <div role="region" aria-label="Pindahkan foto" style={{ position: 'sticky', top: 0, zIndex: 5, margin: '4px 0 10px', padding: '10px 12px', borderRadius: 10,
            background: 'var(--card-bg,#fff)', border: '2px solid var(--pl-aksi)', boxShadow: '0 4px 12px rgba(15,23,42,.12)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, flex: '1 1 100%' }}>Pindahkan foto: klik foto untuk memilih (bisa banyak) · {pindah.pilih.size} dipilih</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, flex: '1 1 240px', minWidth: 0 }}>
              <span style={{ flex: 'none' }}>Ke</span>
              <select value={pindah.tujuan} onChange={(ev) => setPindah({ ...pindah, tujuan: ev.target.value })} disabled={proses} aria-label="Tujuan foto"
                style={{ flex: 1, minWidth: 0, minHeight: 40, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--border-color,#e2e8f0)', fontSize: 16, background: 'var(--card-bg,#fff)', color: 'var(--text-primary,#1e293b)' }}>
                <option value="">- pilih tujuan -</option>
                {ks.map((k, i) => <option key={k.id} value={String(k.id)}>{`${i + 1}. ${teksKalimatTampil(k.teks).slice(0, 70)}${teksKalimatTampil(k.teks).length > 70 ? '…' : ''}`}</option>)}
                <option value="lainnya">Foto lainnya (lepas dari pekerjaan)</option>
              </select>
            </label>
            <span style={{ display: 'inline-flex', gap: 8, marginLeft: 'auto' }}>
              <button type="button" onClick={() => setPindah(null)} disabled={proses} style={tombol(undefined, undefined, undefined, proses)}>Batal</button>
              <button type="button" onClick={jalankanPindah} disabled={proses || !pindah.pilih.size || !pindah.tujuan}
                style={tombol('#fff', '#1d4ed8', '#1d4ed8', proses || !pindah.pilih.size || !pindah.tujuan)}>{proses ? 'Memindah...' : `Pindahkan ${pindah.pilih.size || ''} foto`}</button>
            </span>
          </div>
        )}
        {ks.length === 0 ? <div style={{ fontSize: 13, color: REDUP }}>Belum ada catatan.</div> : (
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {ks.map((k, i) => {
              const fotos = perKalimat.get(k.id) || []
              const sedangEdit = edit?.id === k.id
              return (
                <li key={k.id}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
                    <span aria-hidden="true" style={{ flexShrink: 0, minWidth: 22, height: 22, borderRadius: 6, background: 'var(--bg-secondary,#f1f5f9)', border: '1px solid var(--border-color,#e2e8f0)',
                      color: 'var(--text-secondary,#334155)', fontSize: 11.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginTop: 9 }}>{i + 1}</span>
                    {sedangEdit ? (
                      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <textarea value={edit.teks} onChange={(ev) => setEdit({ ...edit, teks: ev.target.value })} disabled={proses} rows={2} autoFocus aria-label={`Ubah pekerjaan ${i + 1}`} style={kotakTeks} />
                        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                          <button type="button" onClick={() => setEdit(null)} disabled={proses} style={tombol(undefined, undefined, undefined, proses)}>Batal</button>
                          <button type="button" onClick={simpanKalimat} disabled={proses} style={tombol('#fff', '#1d4ed8', '#1d4ed8', proses)}>{proses ? 'Menyimpan...' : 'Simpan'}</button>
                        </div>
                      </div>
                    ) : (<>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: 1.55, paddingTop: 8, color: 'var(--text-secondary,#334155)', overflowWrap: 'anywhere' }}>
                        <span className="pl-sr">Pekerjaan {i + 1}: </span>{teksKalimatTampil(k.teks)}{baruPL(k.dibuat_pada, k.dibuat_oleh, batasBaruMs, oleh) && <TandaBaru />}
                      </span>
                      {bolehEdit && (
                        <span style={{ flex: 'none', display: 'inline-flex', gap: 8 }}>
                          <button type="button" disabled={terkunci || !!edit || !!yatim} onClick={() => setEdit({ id: k.id, entriId: e.id, teks: k.teks, dasar: k.teks })}
                            aria-label={`Ubah pekerjaan ${i + 1}`} style={link(AKSI, terkunci || !!edit || !!yatim)}>Ubah</button>
                          <button type="button" disabled={terkunci || !!edit} onClick={() => setHapus({ k, nFoto: fotos.length })}
                            aria-label={`Hapus pekerjaan ${i + 1}`} style={link(BAHAYA, terkunci || !!edit)}>Hapus</button>
                        </span>
                      )}
                    </>)}
                  </div>
                  <div style={{ paddingLeft: 31 }}>
                    {fotos.length ? barisFoto(fotos, `${labelTgl} · pekerjaan ${i + 1}`, e.operator_nama, e.id) : <div style={{ fontSize: 12, color: REDUP, marginTop: 4 }}>Belum ada foto</div>}
                  </div>
                </li>
              )
            })}
          </ol>
        )}
        {yatim?.entriId === e.id && (
          <div role="status" style={{ marginTop: 12, padding: '10px 12px', borderRadius: 10, background: 'var(--bg-secondary,#f8fafc)', border: '1px solid #f59e0b' }}>
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>Tulisan Anda untuk pekerjaan yang sudah dihapus:</div>
            <div style={{ fontSize: 13, margin: '6px 0', overflowWrap: 'anywhere' }}>{yatim.teks}</div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setYatim(null)} disabled={proses} style={tombol(undefined, undefined, undefined, proses)}>Buang</button>
              <button type="button" onClick={() => simpanTambah(e.id, yatim.teks, yatim.kunci, true)} disabled={proses} style={tombol('#fff', '#1d4ed8', '#1d4ed8', proses)}>Tambahkan sebagai pekerjaan baru</button>
            </div>
          </div>
        )}
        {bolehEdit && (tambah?.entriId === e.id ? (
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <textarea value={tambah.teks} onChange={(ev) => setTambah({ entriId: e.id, teks: ev.target.value, kunci: kunciKirimBaru(e.id) })} disabled={proses} rows={2} autoFocus aria-label="Pekerjaan baru"
              placeholder="Tulis pekerjaan baru" style={kotakTeks} />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setTambah(null)} disabled={proses} style={tombol(undefined, undefined, undefined, proses)}>Batal</button>
              <button type="button" onClick={() => simpanTambah(e.id, tambah.teks, tambah.kunci)} disabled={proses} style={tombol('#fff', '#1d4ed8', '#1d4ed8', proses)}>{proses ? 'Menyimpan...' : 'Tambah'}</button>
            </div>
          </div>
        ) : (
          <button type="button" disabled={terkunci || !!edit || !!tambah} onClick={() => setTambah({ entriId: e.id, teks: '', kunci: kunciKirimBaru(e.id) })} style={{ ...link(AKSI, terkunci || !!edit || !!tambah), marginTop: 6, paddingLeft: 0 }}>+ Tambah pekerjaan</button>
        ))}
        {lainnya.length > 0 && (
          <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 10, background: 'var(--bg-secondary,#f8fafc)', border: '1px dashed var(--border-color,#cbd5e1)' }}>
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>Foto lainnya (belum dikaitkan ke pekerjaan) · {lainnya.length}</div>
            {barisFoto(lainnya, `${labelTgl} · foto lainnya`, e.operator_nama, e.id)}
            {pindah?.entriId === e.id && (
              <button type="button" onClick={() => setPindah({ ...pindah, pilih: new Set([...pindah.pilih, ...lainnya.map((f) => f.url)]) })} disabled={proses}
                style={{ ...link(AKSI, proses), paddingLeft: 0, marginTop: 4 }}>Pilih semua foto lainnya ({lainnya.length})</button>
            )}
          </div>
        )}
      </section>
    )
  }

  return (
    <div style={{ textAlign: 'left' }}>
      <button type="button" onClick={aksi.onKembali} style={{ ...link(AKSI), fontSize: 13.5, marginBottom: 6, paddingLeft: 0 }}>← Semua proyek</button>
      {galatMuat && (
        <div role="alert" style={{ marginBottom: 10, padding: '8px 12px', borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 12.5 }}>
          ⚠ Data terbaru gagal dimuat ({galatMuat}). Yang tampil mungkin belum terbaru. <button type="button" onClick={() => aksi.onMuatUlang()} style={{ ...link('#b91c1c'), minHeight: 0, padding: 0, textDecoration: 'underline' }}>Coba lagi</button>
        </div>
      )}
      <div className="plx-kotak" style={{ background: 'var(--card-bg,#fff)', border: '1px solid var(--border-color,#e2e8f0)', borderTop: `4px solid ${st.garis}`, borderRadius: 12, padding: '14px 16px' }}>
        {editInfo ? (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input value={editInfo.nama} onChange={(e) => setEditInfo({ ...editInfo, nama: e.target.value })} placeholder="Nama proyek" aria-label="Nama proyek"
              style={{ flex: '1 1 180px', minWidth: 0, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-color,#e2e8f0)', fontSize: 16, background: 'var(--card-bg,#fff)', color: 'var(--text-primary,#1e293b)' }} />
            <input value={editInfo.lokasi} onChange={(e) => setEditInfo({ ...editInfo, lokasi: e.target.value })} placeholder="Lokasi" aria-label="Lokasi"
              style={{ flex: '1 1 180px', minWidth: 0, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-color,#e2e8f0)', fontSize: 16, background: 'var(--card-bg,#fff)', color: 'var(--text-primary,#1e293b)' }} />
            <button type="button" onClick={() => setEditInfo(null)} style={tombol()}>Batal</button>
            <button type="button" disabled={sibuk} onClick={async () => { if (await aksi.onSimpanInfo(editInfo.nama, editInfo.lokasi)) setEditInfo(null) }} style={tombol('#fff', '#1d4ed8', '#1d4ed8', sibuk)}>Simpan</button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, overflowWrap: 'anywhere', minWidth: 0 }}>{l.nama_lokasi}</h2>
            <span style={{ background: st.bg, color: st.fg, borderRadius: 99, padding: '3px 10px', fontSize: 11.5, fontWeight: 700 }}>{st.label}</span>
            {l.dihapus_pada && <span style={{ background: '#fee2e2', color: '#b91c1c', borderRadius: 99, padding: '3px 10px', fontSize: 11.5, fontWeight: 700 }}>Dihapus</span>}
            {bolehEdit && <button type="button" onClick={() => setEditInfo({ nama: l.nama_lokasi || '', lokasi: l.lokasi || '' })} style={link(AKSI)}>ubah nama / lokasi</button>}
          </div>
        )}
        <div style={{ marginTop: 8, fontSize: 12.5, color: REDUP, lineHeight: 1.7 }}>
          <span aria-hidden="true">📍 </span>{l.lokasi || l.nama_lokasi} · {dc?.label || l.divisi} · {entriAktif.length} hari · {jmlKalimat} pekerjaan · {jmlFoto} foto<br />
          Dibuat oleh {l.dibuat_oleh || l.operator_nama}
          {l.status === 'selesai' && l.selesai_oleh && <> · Selesai oleh {l.selesai_oleh}{l.selesai_pada ? ` (${labelWaktuPL(l.selesai_pada)})` : ''}</>}
          {aktivitasPL(l) && <> · Diperbarui {labelWaktuPL(aktivitasPL(l))}</>}
          {l.dihapus_pada && <> · Dihapus oleh {l.dihapus_oleh} ({labelWaktuPL(l.dihapus_pada)})</>}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          {l.dihapus_pada ? (
            bolehUbah && <button type="button" onClick={() => aksi.onPulihkan(null)} disabled={sibuk} style={tombol('#1d4ed8', '#eff6ff', '#bfdbfe', sibuk)}>Pulihkan proyek</button>
          ) : (<>
            <button type="button" onClick={aksi.onWord} disabled={!entriAktif.length} title={entriAktif.length ? 'Unduh laporan proyek ini sebagai dokumen Word (.docx)' : 'Belum ada entri'}
              style={tombol('#1d4ed8', '#eff6ff', '#bfdbfe', !entriAktif.length)}>Unduh Word</button>
            {bolehUbah && (l.status === 'berlangsung'
              ? <button type="button" onClick={() => aksi.onStatus('selesai')} disabled={sibuk} style={tombol('#15803d', '#f0fdf4', '#bbf7d0', sibuk)}>Tandai selesai</button>
              : <button type="button" onClick={() => aksi.onStatus('berlangsung')} disabled={sibuk} style={tombol('#c2410c', '#fff7ed', '#fed7aa', sibuk)}>Buka kembali</button>)}
            <button type="button" onClick={aksi.onArsip} disabled={savingArsip} style={tombol(undefined, undefined, undefined, savingArsip)}>{savingArsip ? 'Menyimpan...' : l.is_archived ? 'Batalkan arsip' : 'Arsipkan'}</button>
            {bolehUbah && <button type="button" onClick={aksi.onHapusProyek} disabled={sibuk} style={tombol('#b91c1c', '#fff', '#fecaca', sibuk)}>Hapus</button>}
          </>)}
        </div>

        {l.status === 'berlangsung' && !l.dihapus_pada && !entriAktif.some((e) => e.tanggal === hk) && (
          <div style={{ marginTop: 12, fontSize: 12.5, color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '6px 10px' }}>Belum ada laporan hari ini ({fmtTanggal(hk)}).</div>
        )}
        {entriAktif.length === 0 && <div style={{ marginTop: 12, fontSize: 13, color: REDUP }}>Belum ada entri.</div>}
        {entriAktif.map(blokTanggal)}

        {bolehUbah && entriDihapus.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <button type="button" onClick={() => setLihatDihapus((x) => !x)} style={{ ...link(REDUP), paddingLeft: 0 }}><span aria-hidden="true">🗑 </span>{entriDihapus.length} entri dihapus {lihatDihapus ? '▲' : '▼'}</button>
            {lihatDihapus && entriDihapus.map((e) => (
              <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12, color: REDUP, marginTop: 6, flexWrap: 'wrap' }}>
                <span>{fmtTanggal(e.tanggal)} · {e.operator_nama} · dihapus {e.dihapus_oleh} ({labelWaktuPL(e.dihapus_pada)})</span>
                <button type="button" onClick={() => aksi.onPulihkan(e.id)} disabled={sibuk} style={tombol('#1d4ed8', undefined, undefined, sibuk)}>Pulihkan</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {hapus && (
        <div className="plx-scrim" onClick={() => { if (!proses) setHapus(null) }} style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(15,23,42,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div role="dialog" aria-modal="true" aria-labelledby="pl-hapus-judul" aria-describedby="pl-hapus-isi" onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 420, background: 'var(--card-bg,#fff)', color: 'var(--text-primary,#1e293b)', borderRadius: 14, padding: 18, boxShadow: '0 10px 30px rgba(0,0,0,.35)' }}>
            <div id="pl-hapus-judul" style={{ fontWeight: 800, fontSize: 15 }}>Hapus pekerjaan?</div>
            <div id="pl-hapus-isi" style={{ fontSize: 13, color: 'var(--text-secondary,#334155)', margin: '8px 0 14px', lineHeight: 1.5, overflowWrap: 'anywhere' }}>
              "{teksKalimatTampil(hapus.k.teks)}"
              {hapus.nFoto > 0 && <><br /><br />Pekerjaan ini punya <b>{hapus.nFoto} foto</b>. Pilih yang terjadi pada fotonya:</>}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {hapus.nFoto > 0 ? (<>
                <button type="button" autoFocus onClick={() => jalankanHapus('pindahkan')} disabled={proses} style={{ ...tombol('#fff', '#1d4ed8', '#1d4ed8', proses), minHeight: 44 }}>
                  {proses ? 'Memproses...' : 'Pindahkan foto ke "Foto lainnya"'}</button>
                <button type="button" onClick={() => jalankanHapus('hapus_semua')} disabled={proses} style={{ ...tombol('#b91c1c', '#fff', '#fecaca', proses), minHeight: 44 }}>Hapus pekerjaan & {hapus.nFoto} foto</button>
                <button type="button" onClick={() => setHapus(null)} disabled={proses} style={{ ...tombol(), minHeight: 44 }}>Batal</button>
              </>) : (<>
                <button type="button" onClick={() => jalankanHapus('pindahkan')} disabled={proses} style={{ ...tombol('#fff', '#b91c1c', '#b91c1c', proses), minHeight: 44 }}>{proses ? 'Memproses...' : 'Hapus pekerjaan'}</button>
                <button type="button" autoFocus onClick={() => setHapus(null)} disabled={proses} style={{ ...tombol(), minHeight: 44 }}>Batal</button>
              </>)}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
