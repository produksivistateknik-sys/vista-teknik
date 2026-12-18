// CATATAN - subtab di menu "Kendala dan Catatan" (8 Nov 2026, permintaan user). Admin Produksi mencatat info yang didengar
// tentang panel/proyek (permintaan customer, perubahan, kabar jadwal) supaya tidak mengandalkan ingatan. Data & aturan:
// lib/panelCatatan.ts (RPC catatan_*, migration 20261108010000). Tampilan memakai kelas kartu yang sama dgn subtab Kendala
// (styles/kartuPanelCss): satu kartu per panel + kartu "Catatan umum proyek"; kartu yang punya catatan penting aktif naik ke atas
// & kuning lembut. Penting = disematkan. Tidak ada hapus: "Sudah ditindaklanjuti" mencoret & menyembunyikan dari tampilan Aktif.
// Inti masalah teks bebas (saran dari yang pernah dipakai), tanpa pengelompokan jenis. Ringkasan & jumlah status ikut pencarian.
// (2 Des 2026) + filter proyek (gaya & perilaku = subtab Kendala): daftar proyek tetap (aktif lalu proyek lain yang punya catatan),
// tidak mengikuti chip status; ringkasan & jumlah status ikut filter proyek + pencarian (bukan status).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { pasangPemulihRealtime } from '../lib/pemulihRealtime'
import { muatProyekAktif, fmtPendekDariWaktu, jamWib, type ProyekAktif } from '../lib/kendalaProduksi'
import {
  muatCatatan, simpanCatatan, ubahCatatan, setPentingCatatan, setStatusCatatan, validIsi, saranInti, umurHari, cocokCari,
  BATAS_INTI, BATAS_ISI, BATAS_SUMBER, UMUR_BASI_HARI, TABEL_SINYAL, type Catatan, type IsiCatatan,
} from '../lib/panelCatatan'
import { CSS_KARTU_PANEL } from '../styles/kartuPanelCss'
import { ATRIBUT_MOBILE as M } from '../styles/responsif'
import { useAdminDilihat } from '../hooks/useAdminDilihat'
import { statusDilihat } from '../lib/adminDilihat'
import { ChipDeadline } from './ui/ChipDeadline'
import { PETA_KOSONG, woKartu, type PetaWo } from '../lib/petaWo'

// T10b (18 Des 2026): akar .kda.kdp.kdct = bahasa desain kartu Kendala T10 (styles/kendalaKartuCss: token --kp-*, urgensi
// u-a/u-b, ubin, segmen, pil filter, tombol). Aturan .kda.kdp bersama dipasang <style> KendalaAdmin - keduanya SELALU terpasang
// berdampingan di KendalaDanCatatan. Kartu krem berbingkai atas amber (n-penting) lama dihapus; Kaca hanya menimpa token --kp-*.
const CSS = CSS_KARTU_PANEL + `
.kda-pill.p{background:var(--ks-penting-soft);color:var(--ks-penting)}
.kda-pill.n{background:var(--kd-grp);color:var(--kd-mute)}
.kda.kdp.kdct .kct-cari{height:auto;min-height:34px;padding:7px 12px;border-radius:10px;background:var(--kp-sel);border:1px solid var(--kp-selb);color:var(--kp-t1);font-weight:600}
.kda.kdp.kdct .kdct-kt{padding:13px 15px 12px 19px;margin:0 0 16px}
.kdct-kh{display:flex;flex-direction:column;gap:8px}
.kdct-cnt{flex:none;width:48px;height:48px;border-radius:14px;background:var(--ubg);border:1px solid var(--uc);display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:800;color:var(--ut);font-variant-numeric:tabular-nums}
.kda.kdp.kdct .kdp-cap{font-size:10.5px;letter-spacing:.06em;font-weight:600}
.kda.kdp.kdct .kdct-judul{margin:0;font-size:16px;line-height:1.25;font-weight:700;color:var(--kp-t1);overflow-wrap:anywhere}
.kdct-sub{margin-top:2px;font-size:12px;color:var(--kp-t2);overflow-wrap:anywhere}
.kdct-pil{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.kda.kdp.kdct .kdct-dl{font-size:11.5px!important;font-weight:700!important;padding:2px 9px!important;border-radius:999px!important}
.kdct-pp{display:inline-flex;align-items:center;gap:3px;font-size:11.5px;font-weight:700;line-height:1.5;padding:2px 9px;border-radius:999px;white-space:nowrap;background:var(--ubg);border:1px solid var(--uc);color:var(--ut)}
.kda.kdp.kdct .kda-it{border-radius:12px;padding:10px 12px 10px 16px;margin:10px 0 0;font-size:13px}
.kda.kdp.kdct .kda-it::before{top:8px;bottom:8px}
.kda.kdp.kdct .kct-inti{font-size:14px;font-weight:700}
.kda.kdp.kdct .kda-ih .kda-pill{font-size:10.5px}
.kda.kdp.kdct .kct-isi{font-size:13px}
.kda.kdp.kdct .kda-mt{font-size:11.5px;color:var(--kp-t2)}
.kda.kdp.kdct .kda-it .kda-chip.basi{background:var(--kp-abg);border-color:var(--kp-ac);color:var(--kp-at)}
.kda.kdp.kdct .kda-ac{gap:6px;margin-top:10px}
.kda.kdp.kdct .kda-ac button{padding:4px 10px;border-radius:8px;font-size:11.5px;font-weight:600;background:var(--kp-tile);border:1px solid var(--kp-tileb);color:var(--kp-t2)}
.kda.kdp.kdct .kda-ac button.ok{background:var(--kp-gbg);border-color:var(--kp-gc);color:var(--kp-gt)}
@media (max-width:700px){.kdct .kda-ac button{min-height:36px}} /* spesifisitas rendah: mode HP (44px, kartuPanelCss) tetap menang */
.kct-inti{font-weight:800;overflow-wrap:anywhere;min-width:0}
.kct-inti .bt{color:var(--ks-penting);margin-right:4px}
.kct-isi{margin-top:4px;white-space:pre-wrap;overflow-wrap:anywhere}
.kct-isi.lipat{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.kda .kct-sel{border:0;background:none;padding:0;margin-top:2px;color:var(--kd-mute);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.kct-dari{margin-top:4px;font-size:12.5px;color:var(--kd-mute);overflow-wrap:anywhere}
.kct-dari b{color:var(--kd-fg);font-weight:600}
.kda-it.done .kct-inti,.kda-it.done .kct-isi{text-decoration:line-through;text-decoration-color:var(--kd-mute);color:var(--kd-mute)}
.kda-chip.basi{border-color:var(--kd-warn);color:var(--kd-warn);background:var(--kd-warn-bg)}
.kct-cari{height:34px;padding:0 10px;flex:1 1 220px;min-width:0;max-width:360px}
.kct-f{display:flex;flex-direction:column;gap:8px}
.kct-f input[type=text],.kct-f textarea{width:100%;padding:8px 10px}
.kct-f textarea{min-height:76px;resize:vertical}
.kct-f label.cb{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--kd-fg);cursor:pointer}
.kct-f .hit{font-size:11.5px;color:var(--kd-mute);text-align:right}
/* MODE MOBILE (12 Nov 2026, T2): hanya di bawah html[data-mobile="1"] - kotak cari di baris filter yg bisa digeser. */
${M} .kct-cari{height:44px;width:250px;flex:none}
${M} .kda.kdp.kdct .kct-cari{min-height:44px}
${M} .kct-f input[type=text]{height:44px}
${M} .kct-f label.cb{min-height:44px}
${M} .kda .kct-sel{min-height:44px}
`

type Tab = 'aktif' | 'ditindaklanjuti' | 'semua'
type Kartu = { kunci: string; proyek: string; id: number | null; nama: string; wo: string | null; rows: Catatan[]; aktif: number; penting: number; panelNonaktif: boolean; proyekNonaktif: boolean }
const MAKS_ITEM = 10
const kosongIsi = (proyek = ''): IsiCatatan => ({ proyek, panelId: null, inti: '', isi: '', sumberInfo: '', penting: false })
const waktu = (iso: string) => `${fmtPendekDariWaktu(iso)} · ${jamWib(iso)} WIB`

// Form catat/ubah (dipakai di atas utk catatan baru & di dalam kotak utk ubah).
function FormCatatan({ awal, proyekAktif, saran, panelLama, sibuk, judulSimpan, onBatal, onSimpan }: {
  awal: IsiCatatan; proyekAktif: ProyekAktif[]; saran: string[]; panelLama?: { id: number; nama: string } | null; sibuk: boolean
  judulSimpan: string; onBatal: () => void; onSimpan: (x: IsiCatatan) => void
}) {
  const [x, setX] = useState<IsiCatatan>(awal)
  const daftarProyek = proyekAktif.some(p => p.proyek === x.proyek) || !x.proyek ? proyekAktif.map(p => p.proyek) : [x.proyek, ...proyekAktif.map(p => p.proyek)]
  const panels = proyekAktif.find(p => p.proyek === x.proyek)?.panels || []
  const panelTambahan = panelLama && !panels.some(p => p.id === panelLama.id) && x.proyek === awal.proyek ? [panelLama] : []
  const idDl = 'kct-saran-' + (panelLama?.id ?? 'baru')
  return (
    <div className="kda-form kct-f">
      <div className="two">
        <select aria-label="Proyek" value={x.proyek} onChange={e => setX({ ...x, proyek: e.target.value, panelId: null })}>
          {!x.proyek && <option value="">Pilih proyek…</option>}
          {daftarProyek.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select aria-label="Panel" value={x.panelId ?? ''} onChange={e => setX({ ...x, panelId: e.target.value ? Number(e.target.value) : null })}>
          <option value="">Catatan umum proyek</option>
          {panels.map(p => <option key={p.id} value={p.id}>{p.nama}{panels.filter(q => q.nama.trim().toUpperCase() === p.nama.trim().toUpperCase()).length > 1 ? ` (WO ${p.wo})` : ''}</option>)}
          {panelTambahan.map(p => <option key={p.id} value={p.id}>{p.nama} (panel tidak aktif)</option>)}
        </select>
      </div>
      <input type="text" list={idDl} maxLength={BATAS_INTI} placeholder="Inti masalah, mis. Menunggu approval" aria-label="Inti masalah" value={x.inti} onChange={e => setX({ ...x, inti: e.target.value })} />
      <datalist id={idDl}>{saran.slice(0, 30).map(s => <option key={s} value={s} />)}</datalist>
      <textarea maxLength={BATAS_ISI} placeholder="Isi catatan, mis. Menunggu approval dari klien untuk gambar rev.2" aria-label="Isi catatan" value={x.isi} onChange={e => setX({ ...x, isi: e.target.value })} />
      <input type="text" maxLength={BATAS_SUMBER} placeholder="Dari siapa (boleh kosong), mis. Customer lewat Sales" aria-label="Dari siapa" value={x.sumberInfo} onChange={e => setX({ ...x, sumberInfo: e.target.value })} />
      <div className="foot">
        <label className="cb"><input type="checkbox" checked={x.penting} onChange={e => setX({ ...x, penting: e.target.checked })} /> ★ Penting (disematkan)</label>
        <span className="kda-fa">
          <button className="kda-ghost kdaBtn" onClick={onBatal}>Batal</button>
          <button className="kda-btn kdaBtn" disabled={sibuk || !validIsi(x)} onClick={() => onSimpan(x)}>{sibuk ? 'Menyimpan…' : judulSimpan}</button>
        </span>
      </div>
    </div>
  )
}

// petaWo (9 Nov 2026): nomor WO + chip deadline di kartu (lib/petaWo, components/ui/ChipDeadline BarisWoProyek).
// onBaru (11 Nov 2026): jumlah catatan BARU / DIUBAH utk admin ini -> hitungan di tab (KendalaDanCatatan).
export function CatatanAdmin({ db, user, petaWo = PETA_KOSONG, onBaru }: { db: any; user: any; petaWo?: PetaWo; onBaru?: (baru: number, diubah: number) => void }) {
  // Penanda BARU/DIUBAH per admin (lib/adminDilihat): buatan sendiri = dibuat_username akun ini; DIUBAH = diubah orang lain.
  const namaSaya = String(user?.nama || user?.name || '').trim()
  const { dilihat, tandai, tandaiSemua } = useAdminDilihat(db, 'catatan', namaSaya)
  const [proyekAktif, setProyekAktif] = useState<ProyekAktif[]>([])
  const [daftar, setDaftar] = useState<Catatan[]>([])
  const [memuat, setMemuat] = useState(true)
  const [galat, setGalat] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('aktif')
  const [cari, setCari] = useState('')
  const [fp, setFp] = useState('') // filter proyek ('' = semua)
  const [baru, setBaru] = useState(false)
  const [edit, setEdit] = useState<number | null>(null)
  const [sibuk, setSibuk] = useState<string | null>(null)
  const [penuh, setPenuh] = useState<Record<string, boolean>>({})
  const [isiPenuh, setIsiPenuh] = useState<Record<number, boolean>>({})

  const muat = useCallback(async () => {
    try {
      const [pa, c] = await Promise.all([muatProyekAktif(db), muatCatatan(db, user)])
      setProyekAktif(pa); setDaftar(c); setGalat(null)
    } catch (e: any) { console.error('[Catatan admin] gagal memuat:', e); setGalat('Gagal memuat catatan: ' + (e?.message || e)) }
    finally { setMemuat(false) }
  }, [db, user])
  useEffect(() => { muat() }, [muat])
  // Tabel catatan tidak bisa dibaca anon -> realtime lewat tabel sinyal tanpa isi + pemulih (tersambung ulang / tab aktif / 30 dtk).
  useEffect(() => pasangPemulihRealtime(db, { nama: 'catatan-admin-' + Math.random().toString(36).slice(2), tabel: TABEL_SINYAL, muat, jedaMs: 600, label: 'Catatan admin' }), [db, muat])

  const jalankan = async (label: string, fn: () => Promise<any>) => {
    setSibuk(label)
    try { await fn(); await muat(); return true }
    catch (e: any) {
      console.error('[Catatan admin] ' + label + ' gagal:', e)
      if (e?.code === 'VTVER') await muat()
      alert('Gagal ' + label + ':\n' + (e?.message || e)); return false
    } finally { setSibuk(null) }
  }

  const saran = useMemo(() => saranInti(daftar), [daftar])
  const urutanProyek = useMemo(() => {
    const aktif = proyekAktif.map(p => p.proyek)
    return [...aktif, ...[...new Set(daftar.map(c => c.proyek).filter(p => !aktif.includes(p)))].sort()]
  }, [proyekAktif, daftar])
  // Dasar = filter proyek + pencarian (ringkasan & jumlah per status); tampil = dasar + status.
  const dasar = useMemo(() => daftar.filter(c => (!fp || c.proyek === fp) && cocokCari(c, cari)), [daftar, cari, fp])
  const nAktif = dasar.filter(c => c.status === 'aktif').length
  const kartu = useMemo(() => {
    const rows = dasar.filter(c => tab === 'semua' || c.status === tab)
    const out: Kartu[] = []
    for (const pr of urutanProyek) {
      const rp = rows.filter(c => c.proyek === pr)
      if (!rp.length) continue
      const pa = proyekAktif.find(p => p.proyek === pr)
      const urut: (number | null)[] = [null, ...(pa?.panels.map(p => p.id) || [])]
      rp.forEach(c => { if (!urut.includes(c.panel_id)) urut.push(c.panel_id) })
      const sub: Kartu[] = []
      for (const id of urut) {
        const rc = rp.filter(c => c.panel_id === id)
          .sort((a, b) => Number(b.penting && b.status === 'aktif') - Number(a.penting && a.status === 'aktif') || Number(a.status !== 'aktif') - Number(b.status !== 'aktif') || b.dibuat_pada.localeCompare(a.dibuat_pada) || b.id - a.id)
        if (!rc.length) continue
        const pn = pa?.panels.find(p => p.id === id)
        sub.push({ kunci: pr + '|' + (id ?? 'umum'), proyek: pr, id, nama: id == null ? 'Catatan umum proyek' : (pn?.nama || rc[0].panel_nama || `Panel #${id}`), wo: pn?.wo || null,
          rows: rc, aktif: rc.filter(c => c.status === 'aktif').length, penting: rc.filter(c => c.penting && c.status === 'aktif').length,
          panelNonaktif: id != null && !pn, proyekNonaktif: !pa })
      }
      out.push(...sub)
    }
    // Kartu dgn catatan penting aktif naik ke atas (urutan proyek/panel dipertahankan di dalam kelompoknya).
    return [...out.filter(k => k.penting > 0), ...out.filter(k => k.penting === 0)]
  }, [dasar, tab, urutanProyek, proyekAktif])
  const aktifDasar = dasar.filter(c => c.status === 'aktif')
  const ringkas = {
    aktif: aktifDasar.length, penting: aktifDasar.filter(c => c.penting).length, tl: dasar.length - aktifDasar.length,
    panel: new Set(aktifDasar.filter(c => c.panel_id != null).map(c => c.proyek + '|' + c.panel_id)).size, proyek: new Set(aktifDasar.map(c => c.proyek)).size,
  }

  const statusC = (c: Catatan) => statusDilihat({ d: dilihat, id: c.id, dibuat: c.dibuat_pada,
    milikSaya: user?.username ? c.dibuat_username === user.username : c.dibuat_oleh === namaSaya,
    diubah: c.diubah_pada, diubahOlehSaya: c.diubah_oleh === namaSaya })
  const jmlTanda = useMemo(() => { let b = 0, u = 0; for (const c of daftar) { const s = statusC(c); if (s === 'baru') b++; else if (s === 'diubah') u++ } return { b, u } }, [daftar, dilihat, namaSaya]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onBaru?.(jmlTanda.b, jmlTanda.u) }, [jmlTanda.b, jmlTanda.u, onBaru])
  const item = (c: Catatan) => {
    const done = c.status !== 'aktif'
    const umur = umurHari(c)
    const panjang = c.isi.length > 280 || c.isi.split('\n').length > 4
    return (
      <div key={c.id} className={'kda-it' + (done ? ' done' : '') + (c.penting && !done ? ' pin' : '') + (statusC(c) ? ' ' + statusC(c) : '')}
        onClickCapture={(e) => { if (statusC(c) && (e.target as HTMLElement).closest('button')) tandai([c.id]) }}>
        {edit === c.id ? (
          <FormCatatan awal={{ proyek: c.proyek, panelId: c.panel_id, inti: c.inti, isi: c.isi, sumberInfo: c.sumber_info || '', penting: c.penting }}
            proyekAktif={proyekAktif} saran={saran} panelLama={c.panel_id != null ? { id: c.panel_id, nama: c.panel_nama || `Panel #${c.panel_id}` } : null}
            sibuk={!!sibuk} judulSimpan="Simpan" onBatal={() => setEdit(null)}
            onSimpan={async x => { const ok = await jalankan('mengubah catatan', () => ubahCatatan(db, user, c, x)); if (ok) setEdit(null) }} />
        ) : <>
          <div className="kda-ih">
            <div className="kct-inti">{statusC(c) === 'baru' && <span className="kda-lbl baru">BARU</span>}{statusC(c) === 'diubah' && <span className="kda-lbl diubah" title={`Diubah ${c.diubah_oleh || ''} sesudah terakhir Anda lihat`}>DIUBAH</span>}{c.penting && <span className="bt" aria-label="Penting">★</span>}{c.inti}</div>
            <span className={'kda-pill ' + (done ? 'o' : c.penting ? 'p' : 'n')}>{done ? 'Ditindaklanjuti' : c.penting ? 'Penting' : 'Aktif'}</span>
          </div>
          <div className={'kct-isi' + (panjang && !isiPenuh[c.id] ? ' lipat' : '')}>{c.isi}</div>
          {panjang && <button className="kct-sel kdaBtn" onClick={() => setIsiPenuh(s => ({ ...s, [c.id]: !s[c.id] }))}>{isiPenuh[c.id] ? 'Ringkas' : 'Selengkapnya'}</button>}
          {c.sumber_info && <div className="kct-dari">Dari: <b>{c.sumber_info}</b></div>}
          <div className="kda-mt">
            <span>{c.dibuat_oleh}</span><span>{waktu(c.dibuat_pada)}</span>
            {c.diubah_pada && <span className="kda-chip ub" title={`Diubah ${waktu(c.diubah_pada)} oleh ${c.diubah_oleh || '-'}`}>diubah</span>}
            {umur != null && umur >= UMUR_BASI_HARI && <span className="kda-chip basi" title="Catatan masih aktif sejak lama - sudah ditindaklanjuti?">aktif {umur} hari</span>}
          </div>
          {done && c.ditindaklanjuti_pada && <div className="kda-sd">Ditindaklanjuti {waktu(c.ditindaklanjuti_pada)} · {c.ditindaklanjuti_oleh}</div>}
          <div className="kda-ac">
            {!done && <button className="kdaBtn" disabled={!!sibuk} onClick={() => jalankan(c.penting ? 'melepas sematan' : 'menyematkan', () => setPentingCatatan(db, user, c, !c.penting))}>{c.penting ? 'Lepas sematan' : '★ Sematkan'}</button>}
            <button className={'kdaBtn' + (done ? '' : ' ok')} disabled={!!sibuk} onClick={() => jalankan(done ? 'mengaktifkan lagi' : 'menandai ditindaklanjuti', () => setStatusCatatan(db, user, c, done ? 'aktif' : 'ditindaklanjuti'))}>{done ? 'Aktifkan lagi' : 'Sudah ditindaklanjuti'}</button>
            {!done && <button className="kdaBtn" onClick={() => setEdit(c.id)}>Ubah</button>}
          </div>
        </>}
      </div>
    )
  }

  const kosong = () => {
    const q = (fp ? ` di ${fp}` : '') + (cari.trim() ? ` yang cocok dengan "${cari.trim()}"` : '')
    return tab === 'aktif' ? `Tidak ada catatan aktif${q}.` : tab === 'ditindaklanjuti' ? `Belum ada catatan yang sudah ditindaklanjuti${q}.` : `Belum ada catatan${q}.`
  }
  const jumlahTampil = kartu.reduce((a, k) => a + k.rows.length, 0)
  return (
    <div className="kda kdp kdct">
      <style>{CSS}</style>
      <div className="kda-top"><span /><button className="kda-btn kdaBtn" onClick={() => setBaru(b => !b)} aria-expanded={baru}>+ Catat informasi</button></div>
      {baru && (
        <FormCatatan awal={kosongIsi(fp && proyekAktif.some(p => p.proyek === fp) ? fp : (proyekAktif[0]?.proyek || ''))} /* = Kendala: proyek terfilter jadi bawaan */ proyekAktif={proyekAktif} saran={saran} sibuk={!!sibuk} judulSimpan="Simpan catatan"
          onBatal={() => setBaru(false)}
          onSimpan={async x => { const ok = await jalankan('menyimpan catatan', () => simpanCatatan(db, user, x)); if (ok) { setBaru(false); if (tab === 'ditindaklanjuti') setTab('aktif') } }} />
      )}
      <div className="kda-sum" aria-label="Ringkasan catatan">
        <div><span className="kdp-ic p" aria-hidden="true"><i className="ti ti-notes" /></span><div><b>{ringkas.aktif}</b><span>Catatan aktif</span></div></div>
        <div><span className="kdp-ic w" aria-hidden="true"><i className="ti ti-star" /></span><div><b className="w">{ringkas.penting}</b><span>Penting</span></div></div>
        <div><span className="kdp-ic o" aria-hidden="true"><i className="ti ti-circle-check" /></span><div><b className="o">{ringkas.tl}</b><span>Sudah ditindaklanjuti</span></div></div>
        <div><span className="kdp-ic j" aria-hidden="true"><i className="ti ti-folder" /></span><div><b>{ringkas.panel} / {ringkas.proyek}</b><span>Panel / proyek</span></div></div>
      </div>
      <div className="kda-tb">
        <div className="kda-seg" role="tablist" aria-label="Status catatan">
          {([['aktif', 'Aktif', nAktif], ['ditindaklanjuti', 'Sudah ditindaklanjuti', dasar.length - nAktif], ['semua', 'Semua', dasar.length]] as [Tab, string, number][]).map(([t, l, n]) => (
            <button className="kdaBtn" key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{l}<span>{n}</span></button>
          ))}
        </div>
        <input className="kct-cari" type="search" placeholder="Cari inti, isi, panel, proyek, nama…" aria-label="Cari catatan" value={cari} onChange={e => setCari(e.target.value)} />
        <select aria-label="Filter proyek" value={fp} onChange={e => setFp(e.target.value)}>
          <option value="">Semua proyek</option>
          {(fp && !urutanProyek.includes(fp) ? [fp, ...urutanProyek] : urutanProyek).map(p => <option key={p} value={p}>{p}</option>)} {/* pilihan tetap tampil walau proyeknya hilang dari daftar */}
        </select>
        {jmlTanda.b + jmlTanda.u > 0 && <button className="kda-semua kdaBtn" onClick={() => tandaiSemua()}>Tandai semua sudah dilihat ({jmlTanda.b + jmlTanda.u})</button>}
        <span className="kda-cnt">{jumlahTampil} catatan · {kartu.length} kartu</span>
      </div>
      {galat && <div className="kda-err">{galat} <button className="kda-ghost kdaBtn" onClick={() => { setMemuat(true); muat() }}>Coba lagi</button></div>}
      {memuat ? <div className="kda-empty">Memuat…</div> : kartu.length === 0 ? (galat ? null : <div className="kda-empty">{kosong()}</div>) : (
        <div className="kda-kol">
          {kartu.map(k => {
            const buka = !!penuh[k.kunci]
            const w = woKartu(petaWo, k.proyek, k.id, { woId: k.rows[0]?.wo_id })
            const nBaru = k.rows.filter(statusC).length
            return (
              <section key={k.kunci} className={'kda-kt kdp-kt kdct-kt ' + (k.penting > 0 ? 'u-a' : 'u-b') + (nBaru ? ' ada-baru' : '')} aria-label={k.nama + ' - ' + k.proyek}
                onClick={(e) => { const ids = k.rows.filter(statusC).map((c) => c.id); if (ids.length && !(e.target as HTMLElement).closest('button,input,textarea,select,a,label')) tandai(ids) }}>
                <div className="kdct-kh">
                  <div className="kdp-row">
                    <div className="kdct-cnt" aria-label={k.aktif > 0 ? k.aktif + ' catatan aktif' : 'Tidak ada catatan aktif'}>{k.aktif > 0 ? k.aktif : <i className="ti ti-check" aria-hidden="true" />}</div>
                    <div className="kdp-mn">
                      <div className="kdp-cap">{k.aktif > 0 ? 'Catatan aktif' : 'Ditindaklanjuti'}{w.nomor.map(n => <span key={n} className="kdp-wo">{n}{w.arsip ? ' (arsip)' : ''}</span>)}</div>
                      <h3 className="kdct-judul">{k.id == null || /^panel\b/i.test(k.nama) ? k.nama : 'Panel ' + k.nama}</h3>
                      <div className="kdct-sub">{k.proyek}{k.proyekNonaktif ? <small> · proyek diarsipkan</small> : k.panelNonaktif ? <small> · panel tidak aktif</small> : null}</div>
                    </div>
                  </div>
                  {(w.tenggat?.target || k.penting > 0 || nBaru > 0) && (
                    <div className="kdct-pil">
                      {w.tenggat && <ChipDeadline className="kdct-dl" target={w.tenggat.target} selesai={w.tenggat.selesai} awalan={w.tenggat.awalan} />}
                      {k.penting > 0 && <span className="kdct-pp">★ {k.penting} penting</span>}
                      {nBaru > 0 && <span className="kda-pill baru">{nBaru} baru</span>}
                    </div>
                  )}
                </div>
                {(buka ? k.rows : k.rows.slice(0, MAKS_ITEM)).map(item)}
                {k.rows.length > MAKS_ITEM && <button className="kda-lagi kdaBtn" onClick={() => setPenuh(s => ({ ...s, [k.kunci]: !buka }))}>{buka ? 'Lipat' : `Lihat ${k.rows.length - MAKS_ITEM} lagi`}</button>}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
