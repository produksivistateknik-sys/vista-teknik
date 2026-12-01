// RINCIAN PROYEK LUAR (admin, 1 Des 2026, kalimat berfoto Tahap 2). Dibuka dari kartu grid (ProyekLuarTab).
// Header: nama + status sejajar, satu blok info, semua aksi dalam satu baris. Per tanggal: kalimat bernomor, tiap kalimat diikuti
// fotonya (urut waktu unggah); "Foto lainnya (belum dikaitkan ke kalimat)" di akhir tanggal (data lama / antrean aplikasi lama).
// Ubah & hapus kalimat lewat RPC (migration 20261201020000): ubah_kalimat_proyek_luar (cek bentrok PT409),
// hapus_kalimat_proyek_luar (pilihan: Pindahkan foto [bawaan] / Hapus semua / Batal). "Baru" = dibuat orang lain sesudah
// admin ini terakhir membuka proyek (batas ditangkap saat rincian dibuka - aturan sama dgn lencana).
// Menyusul (tahap lain, keputusan user): pindah foto lama ke kalimat (Tahap 5), "+ Foto" admin (tahap terakhir), Word (Tahap 4).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { laporError } from '../lib/laporError'
import { DIVISI_CONFIG } from '../constants/panelTypes'
import { ThumbMedia } from './ui/ThumbMedia'
import { isVideoFoto } from '../lib/mediaThumb'
import { hariKerjaWib } from '../lib/tanggalWib'
import { labelWaktuPL, aktivitasPL, bentrokCatatanPL } from '../lib/proyekLuarPantau'
import { kalimatEntriPL, kelompokFotoPL, teksKalimatTampil, baruPL, WARNA_STATUS_PL, type KalimatPL, type FotoKalimatPL } from '../lib/proyekLuarKalimat'

const MUTED = 'var(--text-muted,#64748b)'
const fmtTanggal = (t: string) => { const d = new Date(t + 'T00:00:00'); return isNaN(d.getTime()) ? t : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) }
const fmtTanggalHari = (t: string) => { const d = new Date(t + 'T00:00:00'); return isNaN(d.getTime()) ? t : d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }

const TandaBaru = () => <span style={{ marginLeft: 6, background: '#dc2626', color: '#fff', borderRadius: 99, padding: '1px 7px', fontSize: 10, fontWeight: 800, verticalAlign: 1 }}>Baru</span>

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

export function ProyekLuarRincian({ l, entriAktif, entriDihapus, kalimat, bolehUbah, oleh, batasBaruMs, sibuk, savingArsip, aksi }: {
  l: any; entriAktif: any[]; entriDihapus: any[]; kalimat: KalimatPL[]; bolehUbah: boolean; oleh: string; batasBaruMs: number | null
  sibuk: boolean; savingArsip: boolean; aksi: AksiRincianPL
}) {
  const st = WARNA_STATUS_PL[l.status] || WARNA_STATUS_PL.berlangsung
  const dc = (DIVISI_CONFIG as any)[l.divisi]
  const hk = hariKerjaWib()
  const [editInfo, setEditInfo] = useState<{ nama: string; lokasi: string } | null>(null)
  const [edit, setEdit] = useState<{ id: number; teks: string; dasar: string } | null>(null)
  const [hapus, setHapus] = useState<{ k: KalimatPL; nFoto: number } | null>(null)
  const [proses, setProses] = useState(false)
  const [lihatDihapus, setLihatDihapus] = useState(false)

  const jmlKalimat = entriAktif.reduce((n, e) => n + kalimatEntriPL(kalimat, e.id).length, 0)
  const jmlFoto = entriAktif.reduce((n, e) => n + (Array.isArray(e.foto) ? e.foto.length : 0), 0)
  const bolehEdit = bolehUbah && !l.dihapus_pada

  const simpanKalimat = async () => {
    if (!edit || proses) return
    const teks = edit.teks.replace(/[\r\n]+/g, ' ').trim()
    if (!teks) { aksi.toast('Kalimat kosong - pakai Hapus untuk menghapus kalimat.', true); return }
    setProses(true)
    try {
      const { error } = await supabase.rpc('ubah_kalimat_proyek_luar' as any, { p_kalimat_id: edit.id, p_teks: teks, p_oleh: oleh, p_pekerja_id: null, p_admin: true, p_dasar: edit.dasar, p_cek_dasar: true } as any)
      if (error && bentrokCatatanPL(error)) {
        await aksi.onMuatUlang()
        aksi.toast(`Kalimat ini baru saja diubah / dihapus orang lain. Tulisan Anda masih di kotak - periksa versi terbaru, lalu Simpan lagi.`, true)
        const terbaru = kalimat.find((k) => k.id === edit.id)
        if (terbaru) setEdit({ ...edit, dasar: terbaru.teks })
        return
      }
      if (error) throw error
      setEdit(null); aksi.toast('Kalimat tersimpan'); await aksi.onMuatUlang()
    } catch (err: any) {
      console.error('[Proyek Luar] ubah kalimat gagal:', err); laporError('supabase_error', err, { aksi: 'ubah kalimat proyek luar' })
      aksi.toast('Gagal menyimpan kalimat: ' + (err?.message || err), true)
    } finally { setProses(false) }
  }
  const jalankanHapus = async (mode: 'pindahkan' | 'hapus_semua') => {
    if (!hapus || proses) return
    setProses(true)
    try {
      const { data, error } = await supabase.rpc('hapus_kalimat_proyek_luar' as any, { p_kalimat_id: hapus.k.id, p_mode: mode, p_oleh: oleh, p_pekerja_id: null, p_admin: true } as any)
      if (error) throw error
      const n = Number((data as any)?.foto) || 0
      setHapus(null)
      aksi.toast(n === 0 ? 'Kalimat dihapus' : mode === 'pindahkan' ? `Kalimat dihapus, ${n} foto dipindah ke "Foto lainnya"` : `Kalimat dan ${n} foto dihapus`)
      await aksi.onMuatUlang()
    } catch (err: any) {
      console.error('[Proyek Luar] hapus kalimat gagal:', err); laporError('supabase_error', err, { aksi: 'hapus kalimat proyek luar', mode })
      aksi.toast('Gagal menghapus kalimat: ' + (err?.message || err), true)
    } finally { setProses(false) }
  }

  const tombol = (warna = 'var(--text-secondary,#475569)', latar = 'var(--card-bg,#fff)', garis = 'var(--border-color,#e2e8f0)') => ({
    padding: '7px 12px', minHeight: 36, borderRadius: 8, border: `1px solid ${garis}`, background: latar, color: warna,
    fontSize: 12.5, fontWeight: 700, cursor: sibuk ? 'wait' : 'pointer', fontFamily: 'inherit' })
  const link = (warna: string) => ({ border: 0, background: 'none', padding: '4px 2px', color: warna, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' })

  const barisFoto = (fotos: FotoKalimatPL[], label: string) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
      {fotos.map((f, i) => (
        <button type="button" key={f.url} onClick={() => aksi.onLihatFoto(fotos, i, label)} title="Lihat foto"
          style={{ width: 64, height: 64, padding: 0, borderRadius: 8, overflow: 'hidden', cursor: 'pointer', position: 'relative',
            background: 'var(--bg-secondary,#f1f5f9)', border: '1px solid var(--border-color,#e2e8f0)' }}>
          <ThumbMedia url={f.url} thumb={f.thumb} video={isVideoFoto(f as any)} />
          {baruPL(f.uploaded_at, f.oleh, batasBaruMs, oleh) && <span style={{ position: 'absolute', top: 3, left: 3, background: '#dc2626', color: '#fff', borderRadius: 99, padding: '0 5px', fontSize: 9, fontWeight: 800 }}>Baru</span>}
          {f.keluar_word && <span title="Tidak ikut Word" style={{ position: 'absolute', bottom: 3, right: 3, background: '#0f172acc', color: '#fff', borderRadius: 4, padding: '0 4px', fontSize: 9, fontWeight: 700 }}>×W</span>}
        </button>
      ))}
    </div>
  )

  const blokTanggal = (e: any) => {
    const ks = kalimatEntriPL(kalimat, e.id)
    const { perKalimat, lainnya } = kelompokFotoPL(e.foto, ks)
    const labelTgl = `${l.nama_lokasi} · ${fmtTanggal(e.tanggal)}`
    const dce = (DIVISI_CONFIG as any)[e.divisi]
    return (
      <section key={e.id} style={{ borderTop: '1px solid var(--border-color,#e2e8f0)', paddingTop: 12, marginTop: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 13.5 }}>
            {fmtTanggalHari(e.tanggal)}
            {e.tanggal === hk && <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 800, color: '#15803d' }}>HARI INI</span>}
            {baruPL(e.created_at, e.operator_nama, batasBaruMs, oleh) && <TandaBaru />}
          </span>
          <span style={{ fontSize: 12, color: MUTED }}>
            👤 {e.operator_nama} ({dce?.label || e.divisi}) · Diperbarui {labelWaktuPL(e.aktivitas_pada)}
            {bolehEdit && <button type="button" onClick={() => aksi.onHapusEntri(e)} disabled={sibuk} style={{ ...link('#b91c1c'), marginLeft: 8 }}>Hapus entri</button>}
          </span>
        </div>
        {ks.length === 0 ? <div style={{ fontSize: 13, color: MUTED }}>Belum ada catatan.</div> : (
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {ks.map((k, i) => {
              const fotos = perKalimat.get(k.id) || []
              return (
                <li key={k.id}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
                    <span style={{ flexShrink: 0, minWidth: 22, height: 22, borderRadius: 6, background: 'var(--bg-secondary,#f1f5f9)', border: '1px solid var(--border-color,#e2e8f0)',
                      color: MUTED, fontSize: 11.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>{i + 1}</span>
                    {edit?.id === k.id ? (
                      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <textarea value={edit.teks} onChange={(ev) => setEdit({ ...edit, teks: ev.target.value })} rows={2} autoFocus
                          style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid var(--border-color,#e2e8f0)', fontSize: 13, lineHeight: 1.5,
                            fontFamily: 'inherit', resize: 'vertical', color: 'var(--text-primary,#1e293b)', background: 'var(--card-bg,#fff)' }} />
                        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                          <button type="button" onClick={() => setEdit(null)} disabled={proses} style={tombol()}>Batal</button>
                          <button type="button" onClick={simpanKalimat} disabled={proses} style={tombol('#fff', '#1d4ed8', '#1d4ed8')}>{proses ? 'Menyimpan...' : 'Simpan'}</button>
                        </div>
                      </div>
                    ) : (<>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: 1.55, color: 'var(--text-secondary,#334155)', overflowWrap: 'anywhere' }}>
                        {teksKalimatTampil(k.teks)}{baruPL(k.dibuat_pada, k.dibuat_oleh, batasBaruMs, oleh) && <TandaBaru />}
                      </span>
                      {bolehEdit && (
                        <span style={{ flex: 'none', display: 'inline-flex', gap: 4 }}>
                          <button type="button" onClick={() => setEdit({ id: k.id, teks: k.teks, dasar: k.teks })} style={link('#2563eb')}>Ubah</button>
                          <button type="button" onClick={() => setHapus({ k, nFoto: fotos.length })} style={link('#b91c1c')}>Hapus</button>
                        </span>
                      )}
                    </>)}
                  </div>
                  <div style={{ paddingLeft: 31 }}>
                    {fotos.length ? barisFoto(fotos, `${labelTgl} · kalimat ${i + 1}`) : <div style={{ fontSize: 12, color: MUTED, marginTop: 4 }}>Belum ada foto</div>}
                  </div>
                </li>
              )
            })}
          </ol>
        )}
        {lainnya.length > 0 && (
          <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 10, background: 'var(--bg-secondary,#f8fafc)', border: '1px dashed var(--border-color,#cbd5e1)' }}>
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>Foto lainnya (belum dikaitkan ke kalimat) · {lainnya.length}</div>
            {barisFoto(lainnya, `${labelTgl} · foto lainnya`)}
          </div>
        )}
      </section>
    )
  }

  return (
    <div style={{ textAlign: 'left' }}>
      <button type="button" onClick={aksi.onKembali} style={{ ...link('#2563eb'), fontSize: 13, marginBottom: 10 }}>← Semua proyek</button>
      <div style={{ background: 'var(--card-bg,#fff)', border: '1px solid var(--border-color,#e2e8f0)', borderTop: `4px solid ${st.garis}`, borderRadius: 12, padding: '14px 16px' }}>
        {editInfo ? (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input value={editInfo.nama} onChange={(e) => setEditInfo({ ...editInfo, nama: e.target.value })} placeholder="Nama proyek" aria-label="Nama proyek"
              style={{ flex: '1 1 180px', minWidth: 0, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-color,#e2e8f0)', fontSize: 13, background: 'var(--card-bg,#fff)', color: 'var(--text-primary,#1e293b)' }} />
            <input value={editInfo.lokasi} onChange={(e) => setEditInfo({ ...editInfo, lokasi: e.target.value })} placeholder="Lokasi" aria-label="Lokasi"
              style={{ flex: '1 1 180px', minWidth: 0, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-color,#e2e8f0)', fontSize: 13, background: 'var(--card-bg,#fff)', color: 'var(--text-primary,#1e293b)' }} />
            <button type="button" onClick={() => setEditInfo(null)} style={tombol()}>Batal</button>
            <button type="button" disabled={sibuk} onClick={async () => { if (await aksi.onSimpanInfo(editInfo.nama, editInfo.lokasi)) setEditInfo(null) }} style={tombol('#fff', '#1d4ed8', '#1d4ed8')}>Simpan</button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, overflowWrap: 'anywhere', minWidth: 0 }}>{l.nama_lokasi}</h2>
            <span style={{ background: st.bg, color: st.fg, borderRadius: 99, padding: '3px 10px', fontSize: 11.5, fontWeight: 700 }}>{st.label}</span>
            {l.dihapus_pada && <span style={{ background: '#fee2e2', color: '#b91c1c', borderRadius: 99, padding: '3px 10px', fontSize: 11.5, fontWeight: 700 }}>Dihapus</span>}
            {bolehEdit && <button type="button" onClick={() => setEditInfo({ nama: l.nama_lokasi || '', lokasi: l.lokasi || '' })} style={link('#2563eb')}>ubah nama / lokasi</button>}
          </div>
        )}
        <div style={{ marginTop: 8, fontSize: 12.5, color: MUTED, lineHeight: 1.7 }}>
          📍 {l.lokasi || l.nama_lokasi} · {dc?.label || l.divisi} · {entriAktif.length} hari · {jmlKalimat} kalimat · {jmlFoto} foto<br />
          Dibuat oleh {l.dibuat_oleh || l.operator_nama}
          {l.status === 'selesai' && l.selesai_oleh && <> · Selesai oleh {l.selesai_oleh}{l.selesai_pada ? ` (${labelWaktuPL(l.selesai_pada)})` : ''}</>}
          {aktivitasPL(l) && <> · Diperbarui {labelWaktuPL(aktivitasPL(l))}</>}
          {l.dihapus_pada && <> · Dihapus oleh {l.dihapus_oleh} ({labelWaktuPL(l.dihapus_pada)})</>}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          {l.dihapus_pada ? (
            bolehUbah && <button type="button" onClick={() => aksi.onPulihkan(null)} disabled={sibuk} style={tombol('#1d4ed8', '#eff6ff', '#bfdbfe')}>Pulihkan proyek</button>
          ) : (<>
            <button type="button" onClick={aksi.onWord} disabled={!entriAktif.length} title={entriAktif.length ? 'Unduh laporan proyek ini sebagai dokumen Word (.docx)' : 'Belum ada entri'}
              style={{ ...tombol('#1d4ed8', '#eff6ff', '#bfdbfe'), opacity: entriAktif.length ? 1 : .5 }}>Unduh Word</button>
            {bolehUbah && (l.status === 'berlangsung'
              ? <button type="button" onClick={() => aksi.onStatus('selesai')} disabled={sibuk} style={tombol('#15803d', '#f0fdf4', '#bbf7d0')}>Tandai selesai</button>
              : <button type="button" onClick={() => aksi.onStatus('berlangsung')} disabled={sibuk} style={tombol('#c2410c', '#fff7ed', '#fed7aa')}>Buka kembali</button>)}
            <button type="button" onClick={aksi.onArsip} disabled={savingArsip} style={tombol()}>{savingArsip ? 'Menyimpan...' : l.is_archived ? 'Batalkan arsip' : 'Arsipkan'}</button>
            {bolehUbah && <button type="button" onClick={aksi.onHapusProyek} disabled={sibuk} style={tombol('#b91c1c', 'var(--card-bg,#fff)', '#fecaca')}>Hapus</button>}
          </>)}
        </div>

        {l.status === 'berlangsung' && !l.dihapus_pada && !entriAktif.some((e) => e.tanggal === hk) && (
          <div style={{ marginTop: 12, fontSize: 12.5, color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '6px 10px' }}>Belum ada laporan hari ini ({fmtTanggal(hk)}).</div>
        )}
        {entriAktif.length === 0 && <div style={{ marginTop: 12, fontSize: 13, color: MUTED }}>Belum ada entri.</div>}
        {entriAktif.map(blokTanggal)}

        {bolehUbah && entriDihapus.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <button type="button" onClick={() => setLihatDihapus((x) => !x)} style={link(MUTED)}>🗑 {entriDihapus.length} entri dihapus {lihatDihapus ? '▲' : '▼'}</button>
            {lihatDihapus && entriDihapus.map((e) => (
              <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12, color: MUTED, marginTop: 6, flexWrap: 'wrap' }}>
                <span>{fmtTanggal(e.tanggal)} · {e.operator_nama} · dihapus {e.dihapus_oleh} ({labelWaktuPL(e.dihapus_pada)})</span>
                <button type="button" onClick={() => aksi.onPulihkan(e.id)} disabled={sibuk} style={tombol('#1d4ed8')}>Pulihkan</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {hapus && (
        <div onClick={() => { if (!proses) setHapus(null) }} style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(15,23,42,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div role="dialog" aria-modal="true" aria-label="Hapus kalimat" onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 420, background: 'var(--card-bg,#fff)', color: 'var(--text-primary,#1e293b)', borderRadius: 14, padding: 18, boxShadow: '0 10px 30px rgba(0,0,0,.25)' }}>
            <div style={{ fontWeight: 800, fontSize: 15 }}>Hapus kalimat?</div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary,#334155)', margin: '8px 0 14px', lineHeight: 1.5, overflowWrap: 'anywhere' }}>
              "{teksKalimatTampil(hapus.k.teks)}"
              {hapus.nFoto > 0 && <><br /><br />Kalimat ini punya <b>{hapus.nFoto} foto</b>. Pilih yang terjadi pada fotonya:</>}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {hapus.nFoto > 0 ? (<>
                <button type="button" autoFocus onClick={() => jalankanHapus('pindahkan')} disabled={proses} style={{ ...tombol('#fff', '#1d4ed8', '#1d4ed8'), minHeight: 42 }}>
                  {proses ? 'Memproses...' : 'Pindahkan foto ke "Foto lainnya"'}</button>
                <button type="button" onClick={() => jalankanHapus('hapus_semua')} disabled={proses} style={{ ...tombol('#b91c1c', 'var(--card-bg,#fff)', '#fecaca'), minHeight: 42 }}>Hapus kalimat & {hapus.nFoto} foto</button>
              </>) : (
                <button type="button" autoFocus onClick={() => jalankanHapus('pindahkan')} disabled={proses} style={{ ...tombol('#fff', '#b91c1c', '#b91c1c'), minHeight: 42 }}>{proses ? 'Memproses...' : 'Hapus kalimat'}</button>
              )}
              <button type="button" onClick={() => setHapus(null)} disabled={proses} style={{ ...tombol(), minHeight: 42 }}>Batal</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
