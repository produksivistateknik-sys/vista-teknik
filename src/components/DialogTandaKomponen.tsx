// DIALOG "TANDAI TIDAK DIPERLUKAN" / "BATALKAN TANDA" (A2, 28 Des 2026) - Detail Progress. Logika alur (RPC, galat, klik ganda) di
// lib/tandaKomponen.ts (murni, diuji scripts/uji-tanda-komponen-a2.mjs). Komponen ini hanya menampilkan & meneruskan isian.
// Tidak ada progres, riwayat, jadwal, atau baris timer yang dihapus oleh RPC; hanya penyebut progres yang dikurangi.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Modal, Btn, Lbl, Inp } from './ui/Primitives'
import { buatAlurTanda, objekTanda, labelStatus, galatAlasan, namaPekerja, type Banner, type HasilPratinjau, type KeadaanAlur, type ModeAlur, type Sasaran, type HasilBerhasil } from '../lib/tandaKomponen'
import { KODE_SELURUH_PROSES } from '../lib/kodeDikecualikan'

const WARNA_BANNER: Record<Banner['warna'], { bg: string; bd: string; fg: string }> = {
  hijau: { bg: '#f0fdf4', bd: '#bbf7d0', fg: '#166534' },
  merah: { bg: '#fef2f2', bd: '#fecaca', fg: '#991b1b' },
  kuning: { bg: '#fffbeb', bd: '#fde68a', fg: '#92400e' },
}
export function BannerTanda({ banner, onMuatUlang, onTutup }: { banner: Banner; onMuatUlang?: () => void; onTutup?: () => void }) {
  const w = WARNA_BANNER[banner.warna]
  return (
    <div role={banner.warna === 'hijau' ? 'status' : 'alert'} style={{ background: w.bg, border: `1px solid ${w.bd}`, color: w.fg, borderRadius: 8, padding: '8px 12px', fontSize: 12, marginBottom: 10, display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <span style={{ flex: 1, minWidth: 200, wordBreak: 'break-word' }}>{banner.teks}</span>
      {banner.aksi === 'muatUlangPratinjau' && onMuatUlang && <Btn outline color={w.fg} style={{ padding: '4px 10px', fontSize: 12 }} onClick={onMuatUlang}>Muat ulang pratinjau</Btn>}
      {(banner.aksi === 'tutupPesan' || banner.warna === 'hijau') && onTutup && <Btn outline color={w.fg} style={{ padding: '4px 10px', fontSize: 12 }} onClick={onTutup}>Tutup pesan</Btn>}
    </div>
  )
}

const kotak = { flex: '1 1 140px', minWidth: 0, border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 8, padding: '8px 10px', background: 'var(--bg-secondary,#f8fafc)' }
const kotakJudul = { fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' as const, letterSpacing: 0.3, marginBottom: 4 }

export type InfoTambahan = { dampak: string; rilis: string[]; pekerja?: unknown[] }
// Tampilan murni (props saja) - dipakai komponen dialog & uji render statis.
export function TampilanDialogTanda(p: {
  mode: ModeAlur; sasaran: Sasaran; statusAktif?: string | null; keadaan: KeadaanAlur; info: InfoTambahan
  alasan: string; catatan: string; galatAlasanTeks: string | null
  onAlasan: (v: string) => void; onCatatan: (v: string) => void; onKirim: () => void; onTutup: () => void; onMuatUlang: () => void; onTutupPesan: () => void
}) {
  const { mode, sasaran, keadaan: k, info } = p
  const obj = sasaran.kode === KODE_SELURUH_PROSES ? 'seluruh proses ' + sasaran.proses : sasaran.kode
  const sub = `${obj} · panel ${sasaran.panelNama} (${sasaran.panelId}) · WO ${sasaran.woNumber || k.pratinjau?.wo_number || '-'}`
  const sibuk = k.tahap === 'mengirim'
  const pr: HasilPratinjau | null = k.pratinjau
  const bisaTandai = mode === 'tandai' && k.tahap !== 'memuat' && k.tahap !== 'galatMuat' && pr?.hasil === 'akan_ditandai'
  const hanyaTutup = mode === 'tandai' && (pr?.hasil === 'sudah_ditandai' || pr?.hasil === 'tercakup_seluruh_proses')
  const idAlasan = 'tanda-alasan-' + sasaran.panelId, idGalat = idAlasan + '-galat', idCatatan = 'tanda-catatan-' + sasaran.panelId
  const tutup = () => { if (!sibuk) p.onTutup() }
  const kolomAlasan = (
    <>
      <Lbl>Alasan (wajib, 5–500 huruf)</Lbl>
      <Inp id={idAlasan} aria-label="Alasan (wajib, 5 sampai 500 huruf)" aria-required="true" maxLength={500} value={p.alasan} disabled={sibuk} aria-invalid={!!p.galatAlasanTeks} aria-describedby={idGalat}
        onChange={(e: { target: { value: string } }) => p.onAlasan(e.target.value)}
        placeholder={mode === 'tandai' ? 'mis. panel ini tidak memakai wiring control (permintaan pelanggan)' : 'mis. salah tandai, panel ternyata butuh proses ini'} />
      <div id={idGalat} aria-live="polite" style={{ minHeight: 16, fontSize: 11, color: '#b91c1c', marginTop: 3 }}>{p.galatAlasanTeks || ''}</div>
    </>
  )
  if (mode === 'batal') {
    const st = p.statusAktif ? ' ' + labelStatus(p.statusAktif) : '' // status tidak diketahui -> tanpa label (bukan karangan)
    return (
      <Modal title="Batalkan tanda" onClose={tutup} width={520}>
        <div style={{ fontSize: 12, color: '#475569', marginBottom: 10 }}>{sub}</div>
        {k.banner && <BannerTanda banner={k.banner} onTutup={p.onTutupPesan} />}
        <div style={{ fontSize: 12, color: '#334155', marginBottom: 12, lineHeight: 1.5 }}>
          Tanda{st} dibatalkan: kode/proses kembali dihitung{sasaran.kode === KODE_SELURUH_PROSES ? ' (tanda per kode yang masih aktif berlaku lagi)' : ''}. Timer yang sudah ditutup tidak dijalankan ulang. Riwayat tanda tetap tersimpan.
        </div>
        {kolomAlasan}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <Btn outline color="#64748b" onClick={tutup} disabled={sibuk}>Kembali</Btn>
          <Btn color="#2563eb" onClick={p.onKirim} disabled={sibuk} aria-busy={sibuk}>{sibuk ? 'Membatalkan…' : 'Batalkan tanda'}</Btn>
        </div>
      </Modal>
    )
  }
  const j = pr?.jejak || {}
  const status = pr?.status_dipakai || (j.ada_jejak ? 'tidak_diperlukan' : 'tidak_dipakai')
  const nama = namaPekerja(info.pekerja as never[] | undefined, pr?.pekerja_ids)
  return (
    <Modal title="Tandai tidak diperlukan" onClose={tutup} width={560}>
      <div style={{ fontSize: 12, color: '#475569', marginBottom: 10 }}>{sub}</div>
      {k.banner && <BannerTanda banner={k.banner} onMuatUlang={k.perluMuatUlang ? undefined : p.onMuatUlang} onTutup={p.onTutupPesan} />}
      {k.tahap === 'memuat' && <div role="status" style={{ fontSize: 12, color: '#64748b', padding: '12px 0' }}>Memuat pratinjau…</div>}
      {pr && k.tahap !== 'memuat' && (<>
        {hanyaTutup ? (
          <div style={{ fontSize: 12, color: '#334155', background: 'var(--bg-secondary,#f8fafc)', border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 8, padding: '10px 12px', marginBottom: 10 }}>
            {pr.hasil === 'sudah_ditandai'
              ? `${objekTanda(sasaran.kode, sasaran.proses)} sudah ditandai ${labelStatus(pr.status_aktif)}. Tidak ada yang perlu diubah.`
              : `${objekTanda(sasaran.kode, sasaran.proses)} sudah tercakup tanda seluruh proses ${sasaran.proses} (${labelStatus(pr.status_aktif)}). Batalkan tanda seluruh proses bila kode ini perlu dihitung lagi.`}
          </div>
        ) : (<>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <div style={kotak}>
              <div style={kotakJudul}>Status yang dipakai</div>
              <span style={{ display: 'inline-block', borderRadius: 20, padding: '1px 9px', fontSize: 11, fontWeight: 700, background: status === 'tidak_diperlukan' ? '#fef3c7' : '#e2e8f0', color: status === 'tidak_diperlukan' ? '#92400e' : '#334155' }}>{labelStatus(status)}</span>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>{j.ada_jejak ? 'ada jejak kerja' : 'tanpa jejak kerja'}</div>
            </div>
            <div style={kotak}>
              <div style={kotakJudul}>Progres saat ditandai</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>{Number(j.progres) || 0}%{Number(j.progres_legacy) > 0 ? ` (lama ${Number(j.progres_legacy)}%)` : ''}</div>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>timer: {j.ada_timer ? 'pernah ada' : 'tidak ada'}</div>
            </div>
            <div style={kotak}>
              <div style={kotakJudul}>Timer berjalan</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: pr.timer_jalan > 0 ? '#b45309' : '#1e293b' }}>{pr.timer_jalan || 0}</div>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>{pr.timer_jalan > 0 ? 'akan ditutup' : 'tidak ada yang ditutup'}</div>
            </div>
          </div>
          <div style={{ fontSize: 12, color: '#334155', marginBottom: 6 }}><b>Dampak:</b> {info.dampak}</div>
          <div style={{ fontSize: 12, color: '#475569', marginBottom: 10 }}>Tidak ada progres, riwayat, jadwal, atau baris timer yang dihapus. Hanya penyebut progres yang dikurangi.</div>
          {pr.timer_ids?.length > 0 && (
            <div style={{ fontSize: 12, color: '#334155', border: '1px solid #fde68a', background: '#fffbeb', borderRadius: 8, padding: '8px 12px', marginBottom: 10 }}>
              <div style={{ fontWeight: 700, color: '#92400e', marginBottom: 3 }}>Timer yang akan ditutup ({pr.timer_ids.length})</div>
              <div style={{ wordBreak: 'break-word' }}>id: {pr.timer_ids.map((t) => '#' + t).join(', ')}</div>
              <div style={{ wordBreak: 'break-word' }}>pekerja ({pr.pekerja_terdampak || nama.length}): {nama.join(', ') || '-'}</div>
            </div>
          )}
          {info.rilis.length > 0 && (
            <div role="note" style={{ fontSize: 12, color: '#92400e', border: '1px solid #fde68a', background: '#fefce8', borderRadius: 8, padding: '8px 12px', marginBottom: 10, wordBreak: 'break-word' }}>
              Sudah dirilis ke HP operator: {info.rilis.join(', ')}. Kartunya mungkin masih tampil di HP sampai vista-pekerja diperbarui. Tanda ini sebaiknya baru dipakai di data asli setelah Rilis B.
            </div>
          )}
          {kolomAlasan}
          <Lbl>Catatan (opsional)</Lbl>
          <Inp id={idCatatan} aria-label="Catatan (opsional)" maxLength={2000} value={p.catatan} disabled={sibuk} onChange={(e: { target: { value: string } }) => p.onCatatan(e.target.value)} placeholder="keterangan tambahan" />
        </>)}
      </>)}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
        {hanyaTutup || !bisaTandai ? (
          <Btn outline color="#64748b" onClick={tutup} disabled={sibuk}>Tutup</Btn>
        ) : k.perluMuatUlang ? (<>
          {/* (A2.1 K2) daftar timer pratinjau basi (55000): tombol utama memuat ulang pratinjau, TIDAK mengirim daftar lama */}
          <Btn outline color="#64748b" onClick={tutup} disabled={sibuk}>Batal</Btn>
          <Btn color="#2563eb" onClick={p.onMuatUlang} disabled={sibuk}>Muat ulang pratinjau</Btn>
        </>) : (<>
          <Btn outline color="#64748b" onClick={tutup} disabled={sibuk}>Batal</Btn>
          <Btn color="#2563eb" onClick={p.onKirim} disabled={sibuk} aria-busy={sibuk}>{sibuk ? 'Menandai…' : 'Tandai'}</Btn>
        </>)}
      </div>
    </Modal>
  )
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function DialogTandaKomponen(p: { db: any; user: any; mode: ModeAlur; sasaran: Sasaran; statusAktif?: string | null; info: InfoTambahan; onTutup: () => void; onBerhasil: (h: HasilBerhasil) => void }) {
  const { db, user, mode, sasaran, statusAktif, onBerhasil } = p
  // satu alur per dialog yang dibuka (sasaran & mode tetap selama dialog terbuka - pemanggil memberi key baru tiap buka)
  const [alur] = useState(() => buatAlurTanda({ db, user, sasaran, mode, statusAktif, onBerhasil }))
  const keadaan = useSyncExternalStore(alur.dengar, alur.keadaan, alur.keadaan)
  const [alasan, setAlasan] = useState('')
  const [catatan, setCatatan] = useState('')
  const [galatTeks, setGalatTeks] = useState<string | null>(null)
  useEffect(() => { if (mode === 'tandai') void alur.muatPratinjau() }, [alur, mode])
  const kirim = () => {
    const g = galatAlasan(alasan)
    if (g) { setGalatTeks(g); return }
    void alur.kirim({ alasan, catatan })
  }
  return <TampilanDialogTanda mode={mode} sasaran={sasaran} statusAktif={statusAktif} keadaan={keadaan} info={p.info}
    alasan={alasan} catatan={catatan} galatAlasanTeks={galatTeks}
    onAlasan={(v) => { setAlasan(v); if (galatTeks) setGalatTeks(null) }} onCatatan={setCatatan}
    onKirim={kirim} onTutup={p.onTutup} onMuatUlang={() => void alur.muatPratinjau()} onTutupPesan={alur.tutupPesan} />
}
