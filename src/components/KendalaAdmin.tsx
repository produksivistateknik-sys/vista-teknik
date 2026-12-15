// KARTU PER PROYEK (15 Des 2026, permintaan user): kartu-per-panel diganti SATU kartu per PROYEK (nama proyek persis) yang bisa
// dibuka-tutup; isi (hanya dirender saat terbuka) = bagian Umum lalu blok per panel (2 kolom >=700px) berisi item kendala yang
// sama seperti sebelumnya. Pengelompokan, urutan (deadline terdekat; lewat paling atas; tanpa/tak terbaca paling bawah) & label
// BARU selama kartu terbuka: lib/kendalaProyek.ts (fungsi murni, diuji scripts/uji-kendala-proyek.mjs). Membuka kartu = tandai()
// semua item BARU-nya (mekanisme useAdminDilihat yang sama, satu panggilan; "Buka semua" juga satu panggilan). Status buka-tutup
// hanya di memori & tidak berubah saat muat ulang / realtime / aksi item. Kartu angka, tab, filter: tidak berubah.
// (Riwayat) KENDALA - TAMPILAN ADMIN. 7 Nov 2026 (permintaan user, acuan pratinjau "kartu per panel"): satu KARTU per panel (Umum = kartu
// sendiri), mirip tab Aktivitas Panel - judul panel, proyek di bawahnya, pil "N belum selesai"/"Semua selesai"; warna kartu
// mengikuti status (oranye lembut = masih ada yang belum selesai, hijau lembut = semua selesai; token styles/tokenKartuStatus,
// sama dgn Aktivitas Panel). Kartu mengalir 2 kolom (CSS columns, tidak terpotong; urutan turun per kolom), 1 kolom <820px.
// Ringkasan 4 angka & jumlah di filter status mengikuti filter proyek + divisi (bukan filter status). Fungsi TIDAK berubah dari
// tampilan baris 23 Okt: + Catat kendala, Tandai selesai / Buka lagi (dulu lingkaran centang, alasan otomatis), Ubah (belum
// selesai), menu ⋯ = Riwayat & Hapus (konfirmasi di tempat, tanpa alasan). Urutan: proyek aktif (abjad) lalu proyek lain; panel:
// Umum, panel aktif (no_pnl), lalu panel lain; kendala terbaru di atas.
// Jebakan mode gelap (globalCss): kelas ber-kata "card" dipaksa latar --card-bg, jadi kartu memakai kelas "kda-kt";
// tombol tanpa "Btn" di kelasnya ditimpa -> semua tombol ber-class "kdaBtn". Data & aturan: lib/kendalaProduksi.ts (sama dgn vista-pekerja).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { pasangPemulihRealtime } from '../lib/pemulihRealtime'
import {
  muatProyekAktif, muatKendala, muatLogKendala, catatKendala, ubahKendala, hapusKendala, tandaiTeratasi, batalTeratasi,
  labelDivisi, fmtTanggalPanjang, fmtTanggalDariWaktu, fmtPendekDariWaktu, jamWib, tanggalHariIniWib, LABEL_AKSI_LOG,
  type Kendala, type ProyekAktif,
} from '../lib/kendalaProduksi'
import { CSS_KARTU_PANEL } from '../styles/kartuPanelCss'
import { aturanHp, ATRIBUT_MOBILE as M } from '../styles/responsif'
import { useAdminDilihat } from '../hooks/useAdminDilihat'
import { statusDilihat } from '../lib/adminDilihat'
import { ChipDeadline } from './ui/ChipDeadline'
import { PETA_KOSONG, teksNomorWo, type PetaWo } from '../lib/petaWo'
import {
  kelompokkanPerProyek, cocokTab, proyekKendala, sinkronBaruTerbuka, labelBaru, MAKS_ITEM_PANEL,
  type KartuProyek, type BlokPanel, type RekamBaru, type TabKendala,
} from '../lib/kendalaProyek'

// Tambahan khusus kartu proyek (awalan kdp-, tanpa kata "card"/"modal" - jebakan mode gelap globalCss). CSS bersama kartuPanelCss
// (dipakai juga Catatan) TIDAK diubah; .kda-kol lama tidak dipakai lagi di sini.
const CSS = CSS_KARTU_PANEL + `
.kdp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start;overflow-anchor:none}
${aturanHp(820, `.kdp-grid{grid-template-columns:minmax(0,1fr)}`)}
.kdp-grid>.kda-kt{margin:0;padding:0}
.kda-kt.kdp-buka{grid-column:1/-1}
.kda-kt.ada-baru{cursor:default}
.kdp-kh{display:flex;gap:12px;justify-content:space-between;align-items:flex-start;min-height:44px;padding:16px 16px 14px;cursor:pointer;border-radius:16px;outline:none}
.kdp-kh:focus-visible{box-shadow:inset 0 0 0 2px var(--kd-focus)}
.kdp-meta{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin-top:6px;font-size:12.5px;color:var(--kd-mute)}
.kdp-meta .kda-chip{font-weight:700}
.kdp-kanan{display:flex;gap:4px 6px;flex-wrap:wrap;justify-content:flex-end;align-items:center;flex:none;max-width:50%}
.kda-pill.n{background:var(--kd-head);color:var(--kd-mute);border:1px solid var(--kd-line)}
.kdp-chev{font-size:20px;color:var(--kd-mute);transition:transform .2s;flex:none;margin-left:2px}
.kdp-buka .kdp-chev{transform:rotate(180deg)}
@media (prefers-reduced-motion:reduce){.kdp-chev{transition:none}}
.kdp-bd{padding:0 16px 14px;display:flex;flex-direction:column;gap:12px;cursor:auto}
.kdp-pn{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
${aturanHp(699, `.kdp-pn{grid-template-columns:minmax(0,1fr)}`)}
.kdp-pb{border:1px solid var(--kd-line);border-radius:12px;padding:10px 10px 2px;background:var(--kd-grp);min-width:0}
.kdp-ph{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin:0 2px 8px}
.kdp-pt{font-size:13.5px;font-weight:800;text-transform:uppercase;letter-spacing:.02em;overflow-wrap:anywhere;min-width:0}
.kdp-pb .kda-lagi{margin-bottom:8px}
.kda .kdp-semua{height:34px;padding:0 12px;border:1px solid var(--kd-line);border-radius:8px;background:var(--kd-card);color:var(--kd-fg);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
${M} .kdp-grid{gap:12px}
/* aturan mobile bersama .kda-kt (padding/margin kartu panel lama) lebih spesifik - dinolkan di kartu proyek */
${M} .kdp-grid>.kda-kt{padding:0;margin:0}
${M} .kdp-kh{padding:14px 12px 12px}
${M} .kdp-bd{padding:0 12px 12px}
/* HP: pil & chevron pindah ke baris di bawah judul (nama proyek panjang tidak terjepit di kolom sempit) */
${M} .kdp-kh{flex-wrap:wrap;row-gap:8px}
${M} .kdp-kanan{max-width:none;flex:1 1 100%;justify-content:flex-start}
${M} .kdp-chev{margin-left:auto}
${M} .kda .kdp-semua{height:44px}
`

type Tab = TabKendala
const BLN3 = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
// "22 Okt 2026 · 20.26 WIB" (tanggal hari pencatatan + jam WIB).
const fmtWaktu = (k: Kendala) => { const [y, m, d] = k.tanggal.split('-').map(Number); return `${d} ${BLN3[m - 1]} ${y} · ${jamWib(k.dicatat_pada)} WIB` }
// Judul panel: "PANEL ..." (nama yang sudah diawali PANEL tidak digandakan; Umum tetap UMUM).
const judulPanel = (n: string, id: number | null) => id == null || /^panel\b/i.test(n) ? n : 'Panel ' + n

// Elemen penggulir terdekat (overflow-y auto/scroll yang memang bisa digulir), cadangan = dokumen.
function penggulir(el: HTMLElement): HTMLElement | null {
  for (let e = el.parentElement; e; e = e.parentElement) {
    const o = getComputedStyle(e).overflowY
    if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight) return e
  }
  return document.scrollingElement as HTMLElement | null
}

// tertanam = dipakai di dalam KendalaDanCatatan (judul halaman & pilihan subtab ada di pembungkus).
// petaWo (9 Nov 2026): nomor WO + chip deadline di kartu (lib/petaWo, components/ui/ChipDeadline BarisWoProyek).
// onBaru (11 Nov 2026): jumlah kendala BARU utk admin ini -> hitungan "N baru" di tab (KendalaDanCatatan).
export function KendalaAdmin({ db, user, tertanam = false, petaWo = PETA_KOSONG, onBaru }: { db: any; user: any; tertanam?: boolean; petaWo?: PetaWo; onBaru?: (n: number) => void }) {
  const nama = String(user?.nama || user?.name || '').trim()
  // Penanda BARU per admin (lib/adminDilihat): kendala buatan admin ini sendiri tidak pernah BARU baginya.
  const { dilihat, tandai, tandaiSemua } = useAdminDilihat(db, 'kendala', nama)
  const [proyekAktif, setProyekAktif] = useState<ProyekAktif[]>([])
  const [daftar, setDaftar] = useState<Kendala[]>([])
  const [memuat, setMemuat] = useState(true)
  const [galat, setGalat] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('open')
  const [fp, setFp] = useState('')
  const [fd, setFd] = useState('')
  const [form, setForm] = useState<{ proyek: string; panel: string; teks: string } | null>(null)
  const [menu, setMenu] = useState<number | null>(null)
  const [hapusId, setHapusId] = useState<number | null>(null)
  const [edit, setEdit] = useState<{ id: number; teks: string } | null>(null)
  const [riwayat, setRiwayat] = useState<Record<number, any[] | 'memuat'>>({})
  const [sibuk, setSibuk] = useState<string | null>(null)
  const [terbukaPenuh, setTerbukaPenuh] = useState<Record<string, boolean>>({}) // kunci = blok panel (proyek|panel)
  // Kartu proyek yang terbuka (kunci = nama proyek) & id BARU yang labelnya dipertahankan selama kartu terbuka - memori saja.
  const [terbuka, setTerbuka] = useState<ReadonlySet<string>>(() => new Set())
  const [rekam, setRekam] = useState<RekamBaru>(() => new Map())

  const muat = useCallback(async () => {
    try {
      const [pa, k] = await Promise.all([muatProyekAktif(db), muatKendala(db)])
      setProyekAktif(pa); setDaftar(k); setGalat(null)
    } catch (e: any) { console.error('[Kendala admin] gagal memuat:', e); setGalat('Gagal memuat kendala: ' + (e?.message || e)) }
    finally { setMemuat(false) }
  }, [db])
  useEffect(() => { muat() }, [muat])
  // (23 Okt 2026) pola pemulih bersama: realtime + ambil ulang saat tersambung ulang / tab aktif / online + polling 30 dtk
  useEffect(() => pasangPemulihRealtime(db, { nama: 'kendala-admin-' + Math.random().toString(36).slice(2), tabel: 'kendala_produksi', muat, jedaMs: 600, label: 'Kendala admin' }), [db, muat])

  const jalankan = async (label: string, fn: () => Promise<any>) => {
    setSibuk(label)
    try { await fn(); await muat(); return true }
    catch (e: any) { console.error('[Kendala admin] ' + label + ' gagal:', e); alert('Gagal ' + label + ':\n' + (e?.message || e)); return false }
    finally { setSibuk(null) }
  }

  // Urutan proyek: proyek aktif (abjad) lalu proyek lain yang hanya ada di kendala (arsip/dihapus).
  const urutanProyek = useMemo(() => {
    const aktif = proyekAktif.map(p => p.proyek)
    const lain = [...new Set(daftar.map(proyekKendala).filter(p => !aktif.includes(p)))].sort()
    return [...aktif, ...lain]
  }, [proyekAktif, daftar])
  const pilihanDivisi = useMemo(() => [...new Set(daftar.map(k => k.divisi || ''))].sort((a, b) => labelDivisi(a).localeCompare(labelDivisi(b))), [daftar])
  // Dasar = filter proyek + divisi (ringkasan & jumlah per status); tampil = dasar + filter status.
  const dasar = useMemo(() => daftar.filter(k => (!fp || proyekKendala(k) === fp) && (!fd || (k.divisi || '') === fd)), [daftar, fp, fd])
  const nBelum = dasar.filter(k => !k.teratasi_pada).length
  // Ringkasan (ikut filter proyek + divisi): panel & proyek yang masih punya kendala belum selesai.
  const belumDasar = dasar.filter(k => !k.teratasi_pada)
  const ringkas = {
    belum: belumDasar.length, selesai: dasar.length - belumDasar.length,
    panel: new Set(belumDasar.map(k => proyekKendala(k) + '|' + (k.panel_id ?? 'umum'))).size,
    proyek: new Set(belumDasar.map(proyekKendala)).size,
  }

  const bukaForm = () => {
    if (form) { setForm(null); return }
    const pr = fp && proyekAktif.some(p => p.proyek === fp) ? fp : (proyekAktif[0]?.proyek || '')
    setForm({ proyek: pr, panel: '', teks: '' })
  }
  const kirimForm = async () => {
    if (!form || form.teks.trim().length < 3 || !form.proyek) return
    if (!nama) { alert('Nama pengguna tidak terbaca - masuk ulang dulu.'); return }
    const ok = await jalankan('mencatat kendala', () => catatKendala(db, { proyek: form.proyek, panelId: form.panel ? Number(form.panel) : null, teks: form.teks.trim(), oleh: nama, divisi: 'admin', admin: true }))
    if (ok) { setForm(null); if (tab === 'done') setTab('open') }
  }
  const togelSelesai = (k: Kendala) => jalankan(k.teratasi_pada ? 'membuka kembali kendala' : 'menandai selesai',
    () => k.teratasi_pada ? batalTeratasi(db, k.id, nama) : tandaiTeratasi(db, k.id, nama))
  const togelRiwayat = async (id: number) => {
    if (riwayat[id]) { setRiwayat(r => { const n = { ...r }; delete n[id]; return n }); return }
    setRiwayat(r => ({ ...r, [id]: 'memuat' }))
    try { const log = await muatLogKendala(db, id); setRiwayat(r => ({ ...r, [id]: log })) }
    catch (e: any) { console.error('[Kendala admin] riwayat gagal:', e); alert('Gagal memuat riwayat: ' + (e?.message || e)); setRiwayat(r => { const n = { ...r }; delete n[id]; return n }) }
  }
  const panelForm = proyekAktif.find(p => p.proyek === form?.proyek)?.panels || []

  const statusK = (k: Kendala) => statusDilihat({ d: dilihat, id: k.id, dibuat: k.dicatat_pada, milikSaya: k.sumber === 'admin' && k.pencatat === nama })
  const idBaru = useMemo(() => daftar.filter((k) => statusK(k)).map((k) => k.id), [daftar, dilihat, nama]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onBaru?.(idBaru.length) }, [idBaru.length, onBaru])
  // Kartu proyek dari item yang lolos filter proyek + divisi + tab (lib/kendalaProyek).
  const kartu: KartuProyek[] = useMemo(() => kelompokkanPerProyek(dasar.filter((k) => cocokTab(k, tab)), { proyekAktif, peta: petaWo, isBaru: (k) => !!statusK(k) }),
    [dasar, tab, proyekAktif, petaWo, dilihat, nama]) // eslint-disable-line react-hooks/exhaustive-deps
  // POSISI GULIR TETAP (15 Des 2026): bila DAFTAR kartu berubah (kartu proyek hilang/muncul krn aksi, realtime, muat ulang), kartu
  // pertama yang terlihat ("jangkar") dikembalikan ke posisi layarnya; saat kartu dibuka/ditutup jangkar = kartu yang ditekan.
  // Perubahan tinggi lain (form Catat, Lihat lagi, Ubah, Riwayat, banner) TIDAK dikoreksi (bug-detector Tahap 2), dan posisi gulir
  // paling atas tidak dikoreksi (kartu baru di atas tetap terlihat). Scroll anchoring bawaan browser tidak bisa diandalkan di sini
  // (terukur gagal di grid ini; Safari iOS tidak mendukung) -> dimatikan di .kdp-grid (overflow-anchor). Jangkar dicatat setelah
  // tiap render & tiap gulir; jangkar yang hilang (kartu itu sendiri kosong) = tanpa koreksi.
  const gridRef = useRef<HTMLDivElement | null>(null)
  const jangkarRef = useRef<{ kunci: string; top: number; diPuncak: boolean } | null>(null)
  const paksaJangkarRef = useRef(false) // buka/tutup kartu: koreksi walau daftar kartu tetap
  const kunciKartu = kartu.map((c) => c.kunci).join('\n')
  const kunciLaluRef = useRef(kunciKartu)
  const catatJangkar = useCallback(() => {
    const g = gridRef.current
    jangkarRef.current = null
    if (!g || !g.offsetParent) return // tidak tampil (subtab/tab lain) -> tanpa jangkar
    const sc = penggulir(g)
    const atas = sc && sc !== document.scrollingElement ? sc.getBoundingClientRect().top : 0
    // Jangkar = kartu pertama yang MULAI di dalam pandangan (kartu yang terpotong di atas bisa tidak ikut bergeser saat grid 2
    // kolom menata ulang); tidak ada (satu kartu terbuka menutupi layar) -> kartu pertama yang masih terlihat.
    const anak = Array.from(g.children) as HTMLElement[]
    const el = anak.find((x) => x.getBoundingClientRect().top >= atas - 1) || anak.find((x) => x.getBoundingClientRect().bottom > atas + 1)
    if (el) jangkarRef.current = { kunci: el.dataset.kunci || '', top: el.getBoundingClientRect().top, diPuncak: !sc || sc.scrollTop <= 0 }
  }, [])
  // Buka/tutup: jangkar = kartu yang ditekan (tetap di bawah jari walau kartu terbuka pindah ke baris sendiri di grid 2 kolom).
  const jangkarKartu = (kunci: string) => {
    const el = gridRef.current ? (Array.from(gridRef.current.children) as HTMLElement[]).find((x) => x.dataset.kunci === kunci) : undefined
    if (el) { jangkarRef.current = { kunci, top: el.getBoundingClientRect().top, diPuncak: false }; paksaJangkarRef.current = true }
  }
  useLayoutEffect(() => {
    const j = jangkarRef.current, g = gridRef.current
    const daftarBerubah = kunciLaluRef.current !== kunciKartu
    kunciLaluRef.current = kunciKartu
    if (j && g && g.offsetParent && (paksaJangkarRef.current || (daftarBerubah && !j.diPuncak))) {
      const el = (Array.from(g.children) as HTMLElement[]).find((x) => x.dataset.kunci === j.kunci)
      const sc = penggulir(g)
      const geser = el ? el.getBoundingClientRect().top - j.top : 0
      if (sc && Math.abs(geser) > 0.5) sc.scrollTop += geser
    }
    paksaJangkarRef.current = false
    catatJangkar()
  })
  useEffect(() => {
    window.addEventListener('scroll', catatJangkar, true) // capture: penggulir apa pun (#root, main, window)
    window.addEventListener('resize', catatJangkar)
    return () => { window.removeEventListener('scroll', catatJangkar, true); window.removeEventListener('resize', catatJangkar) }
  }, [catatJangkar])
  // TAMPIL (bug-detector Tahap 2): tab Kendala tetap terpasang saat disembunyikan (subtab Catatan / menu lain = display:none) & data
  // tetap mengalir lewat realtime -> kartu yang terbuka TIDAK boleh menandai item baru sebagai dilihat selama tidak terlihat (tab
  // browser tersembunyi juga). ResizeObserver memberi tahu saat display berubah (ukuran 0 <-> ada) & saat pertama diamati.
  const akarRef = useRef<HTMLDivElement | null>(null)
  const [tampil, setTampil] = useState(false)
  useEffect(() => {
    const el = akarRef.current
    if (!el) return
    const cek = () => setTampil(!document.hidden && !!el.offsetParent)
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(cek)
    if (ro) ro.observe(el); else window.setTimeout(cek, 0)
    document.addEventListener('visibilitychange', cek)
    return () => { ro?.disconnect(); document.removeEventListener('visibilitychange', cek) }
  }, [])
  // Kartu terbuka & TERLIHAT: rekam id BARU-nya (label tetap tampil sampai ditutup, termasuk item realtime) lalu SATU tandai() utk
  // id yang belum terekam. Jalan ulang tiap kartu/terbuka/rekam/tampil berubah; tanpa perubahan -> berubah=false (tidak setState,
  // tidak tandai). setState di effect DISENGAJA (lint set-state-in-effect dikecualikan di sini saja): rekaman bergantung pada data
  // realtime yang baru diketahui setelah render; berhenti sendiri krn panggilan berikutnya berubah=false & objek rekam sama
  // (diuji). Ref tidak bisa dipakai krn label dibaca saat render.
  useEffect(() => {
    if (!tampil) return
    const r = sinkronBaruTerbuka(kartu, terbuka, rekam)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (r.berubah) setRekam(r.rekam)
    if (r.tandai.length) tandai(r.tandai)
  }, [kartu, terbuka, rekam, tandai, tampil])
  const togelKartu = (kunci: string) => {
    jangkarKartu(kunci)
    setTerbuka((t) => { const n = new Set(t); if (n.has(kunci)) n.delete(kunci); else n.add(kunci); return n })
  }
  const semuaTerbuka = kartu.length > 0 && kartu.every((c) => terbuka.has(c.kunci))
  // Buka semua = kartu yang tampil (kartu terbuka lain yang sedang tidak tampil tetap terbuka); Tutup semua = kosongkan.
  const bukaTutupSemua = () => setTerbuka(semuaTerbuka ? new Set() : (t) => new Set([...t, ...kartu.map((c) => c.kunci)]))
  // proyek = kartu tempat item tampil: label BARU = masih BARU, atau terekam selama kartu itu terbuka (lib/kendalaProyek).
  const item = (k: Kendala, proyek: string) => {
    const done = !!k.teratasi_pada
    const tampakBaru = !!statusK(k) || labelBaru(rekam, proyek, k.id)
    return (
      <div key={k.id} className={'kda-it' + (done ? ' done' : '') + (tampakBaru ? ' baru' : '')}
        onClickCapture={(e) => { if (statusK(k) && (e.target as HTMLElement).closest('button')) tandai([k.id]) }}>
        <div className="kda-ih">
          {edit?.id === k.id ? (
            <div className="kda-ed">
              <input value={edit.teks} onChange={e => setEdit({ id: k.id, teks: e.target.value })} aria-label="Ubah kendala" autoFocus />
              <button className="kda-btn kdaBtn" disabled={!!sibuk || edit.teks.trim().length < 3} onClick={async () => { const ok = await jalankan('mengubah kendala', () => ubahKendala(db, k.id, edit.teks.trim(), nama, true)); if (ok) setEdit(null) }}>Simpan</button>
              <button className="kda-ghost kdaBtn" onClick={() => setEdit(null)}>Batal</button>
            </div>
          ) : <div className="kda-tx">{tampakBaru && <span className="kda-lbl baru">BARU</span>}{k.teks}</div>}
          <span className={'kda-pill ' + (done ? 'o' : 'w')}>{done ? 'Selesai' : 'Belum selesai'}</span>
        </div>
        <div className="kda-mt">
          <span>{k.pencatat}</span>
          <span className="kda-chip">{labelDivisi(k.divisi)}</span>
          {k.diubah_pada && <span className="kda-chip ub" title={'Diubah ' + fmtTanggalDariWaktu(k.diubah_pada) + ', ' + jamWib(k.diubah_pada)}>diubah</span>}
          <span>{fmtWaktu(k)}</span>
        </div>
        {done && <div className="kda-sd">Selesai {fmtPendekDariWaktu(k.teratasi_pada!)} · {jamWib(k.teratasi_pada!)} · {k.teratasi_oleh}</div>}
        {hapusId === k.id ? (
          <div className="kda-ac"><span className="bad">Hapus kendala ini?</span>
            <button className="bad kdaBtn" disabled={!!sibuk} onClick={async () => { const ok = await jalankan('menghapus kendala', () => hapusKendala(db, k.id, nama, true, null)); if (ok) { setHapusId(null); setMenu(null) } }}>Ya, hapus</button>
            <button className="kdaBtn" onClick={() => setHapusId(null)}>Batal</button>
          </div>
        ) : (
          <div className="kda-ac">
            <button className={'kdaBtn' + (done ? '' : ' ok')} disabled={!!sibuk} onClick={() => togelSelesai(k)}>{done ? 'Buka lagi' : 'Tandai selesai'}</button>
            {!done && edit?.id !== k.id && <button className="kdaBtn" onClick={() => { setEdit({ id: k.id, teks: k.teks }); setMenu(null) }}>Ubah</button>}
            {menu === k.id && <>
              <button className="kdaBtn" onClick={() => togelRiwayat(k.id)}>{riwayat[k.id] ? 'Tutup riwayat' : 'Riwayat'}</button>
              <button className="bad kdaBtn" onClick={() => setHapusId(k.id)}>Hapus</button>
            </>}
            <button className="kda-more kdaBtn" onClick={() => { setMenu(menu === k.id ? null : k.id); setHapusId(null) }} aria-label="Lainnya" aria-expanded={menu === k.id} title="Riwayat / Hapus">⋯</button>
          </div>
        )}
        {riwayat[k.id] && (
          <div className="kda-hs">
            {riwayat[k.id] === 'memuat' ? 'Memuat…' : (() => {
              // Dicatat (dari baris) + jejak log (ubah/selesai/buka kembali/...); data migrasi: selesai dari baris.
              const log = (riwayat[k.id] as any[]).filter(l => l.aksi !== 'catat')
              return <>
                <div>Dicatat {fmtTanggalPanjang(k.tanggal)}, {jamWib(k.dicatat_pada)} oleh {k.pencatat}</div>
                {log.map(l => <div key={l.id}>{LABEL_AKSI_LOG[l.aksi] || l.aksi} {fmtTanggalDariWaktu(l.waktu)}, {jamWib(l.waktu)} oleh {l.oleh}{l.aksi === 'batal_teratasi' && l.alasan ? ` (${l.alasan})` : ''}</div>)}
                {done && !log.some(l => l.aksi === 'teratasi') && <div>Ditandai selesai {fmtTanggalDariWaktu(k.teratasi_pada!)}, {jamWib(k.teratasi_pada!)} oleh {k.teratasi_oleh}</div>}
              </>
            })()}
          </div>
        )}
      </div>
    )
  }

  const kosong = () => {
    const dv = fd ? ' ' + labelDivisi(fd) : ''
    const pr = fp ? ` di ${fp}` : ''
    return tab === 'open' ? `Tidak ada kendala${dv} yang belum selesai${pr}.` : tab === 'done' ? `Belum ada kendala${dv} yang selesai${pr}.` : `Tidak ada kendala${dv}${pr}.`
  }
  const jumlahTampil = kartu.reduce((a, c) => a + c.jumlah, 0)
  // Pil jumlah per tab: Belum selesai = amber; Selesai = netral; Semua = keduanya.
  const pilJumlah = (c: KartuProyek) => <>
    {tab !== 'done' && <span className="kda-pill w">{c.belum} belum selesai</span>}
    {tab !== 'open' && <span className="kda-pill n">{c.selesai} selesai</span>}
  </>
  const blok = (b: BlokPanel, proyek: string) => {
    const penuh = !!terbukaPenuh[b.kunci]
    const tampil = penuh ? b.rows : b.rows.slice(0, MAKS_ITEM_PANEL)
    return (
      <div key={b.kunci} className="kdp-pb" role="group" aria-label={b.id == null ? 'Umum' : judulPanel(b.nama, b.id)}>
        <div className="kdp-ph">
          <span className="kdp-pt">{b.id == null ? 'Umum' : judulPanel(b.nama, b.id)}</span>
          {b.wo.nomor && <span className="kda-chip">{teksNomorWo(b.wo.nomor)}{b.wo.arsip ? ' (arsip)' : ''}</span>}
          {b.deadline && <ChipDeadline target={b.deadline.target} selesai={b.deadline.selesai} />}
        </div>
        {tampil.map((k) => item(k, proyek))}
        {b.rows.length > MAKS_ITEM_PANEL && (
          <button className="kda-lagi kdaBtn" onClick={() => setTerbukaPenuh((x) => ({ ...x, [b.kunci]: !penuh }))}>{penuh ? 'Lipat' : `Lihat ${b.rows.length - MAKS_ITEM_PANEL} lagi`}</button>
        )}
      </div>
    )
  }
  return (
    <div className="kda" ref={akarRef}>
      <style>{CSS}</style>
      <div className="kda-top">{tertanam ? <span /> : <h1>Kendala</h1>}<button className="kda-btn kdaBtn" onClick={bukaForm} aria-expanded={!!form}>+ Catat kendala</button></div>
      {form && (
        <div className="kda-form">
          <div className="two">
            <select aria-label="Proyek" value={form.proyek} onChange={e => setForm({ ...form, proyek: e.target.value, panel: '' })}>
              {proyekAktif.map(p => <option key={p.proyek} value={p.proyek}>{p.proyek}</option>)}
            </select>
            <select aria-label="Panel" value={form.panel} onChange={e => setForm({ ...form, panel: e.target.value })}>
              <option value="">Umum</option>
              {panelForm.map(p => <option key={p.id} value={p.id}>{p.nama}</option>)}
            </select>
          </div>
          <textarea placeholder="Tulis kendala…" value={form.teks} onChange={e => setForm({ ...form, teks: e.target.value })} aria-label="Kendala" />
          <div className="foot">
            <span>Tercatat: <b>{fmtTanggalPanjang(tanggalHariIniWib())}</b> · {nama || '-'}</span>
            <span className="kda-fa">
              <button className="kda-ghost kdaBtn" onClick={() => setForm(null)}>Batal</button>
              <button className="kda-btn kdaBtn" disabled={!!sibuk || form.teks.trim().length < 3 || !form.proyek} onClick={kirimForm}>{sibuk === 'mencatat kendala' ? 'Menyimpan…' : 'Catat kendala'}</button>
            </span>
          </div>
        </div>
      )}
      <div className="kda-sum" aria-label="Ringkasan">
        <div><b className="w">{ringkas.belum}</b><span>Belum selesai</span></div>
        <div><b className="o">{ringkas.selesai}</b><span>Selesai</span></div>
        <div><b>{ringkas.panel}</b><span>Panel terkena</span></div>
        <div><b>{ringkas.proyek}</b><span>Proyek</span></div>
      </div>
      <div className="kda-tb">
        <div className="kda-seg" role="tablist" aria-label="Status">
          {([['open', 'Belum selesai', nBelum], ['done', 'Selesai', dasar.length - nBelum], ['all', 'Semua', dasar.length]] as [Tab, string, number][]).map(([t, l, n]) => (
            <button className="kdaBtn" key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{l}<span>{n}</span></button>
          ))}
        </div>
        <select aria-label="Filter proyek" value={fp} onChange={e => setFp(e.target.value)}>
          <option value="">Semua proyek</option>
          {urutanProyek.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select aria-label="Filter divisi" value={fd} onChange={e => setFd(e.target.value)}>
          <option value="">Semua divisi</option>
          {pilihanDivisi.map(d => <option key={d} value={d}>{labelDivisi(d)}</option>)}
        </select>
        {idBaru.length > 0 && <button className="kda-semua kdaBtn" onClick={() => tandaiSemua()}>Tandai semua sudah dilihat ({idBaru.length})</button>}
        {kartu.length > 0 && <button className="kdp-semua kdaBtn" onClick={bukaTutupSemua}>{semuaTerbuka ? 'Tutup semua' : 'Buka semua'}</button>}
        <span className="kda-cnt">{jumlahTampil} kendala · {kartu.length} proyek</span>
      </div>
      {galat && <div className="kda-err">{galat} <button className="kda-ghost kdaBtn" onClick={() => { setMemuat(true); muat() }}>Coba lagi</button></div>}
      {memuat ? <div className="kda-empty">Memuat…</div> : kartu.length === 0 ? <div className="kda-empty">{kosong()}</div> : (
        <div className="kdp-grid" ref={gridRef}>
          {kartu.map((c, i) => {
            const buka = terbuka.has(c.kunci)
            const idBadan = 'kdp-badan-' + i
            const nBaru = c.idBaru.length
            return (
              <section key={c.kunci} data-kunci={c.kunci} className={'kda-kt ' + (c.belum > 0 ? 'n-progres' : 'n-selesai') + (buka ? ' kdp-buka' : '') + (!buka && nBaru ? ' ada-baru' : '')} aria-label={c.proyek}>
                <div className="kdp-kh" role="button" tabIndex={0} aria-expanded={buka} aria-controls={idBadan}
                  onClick={() => togelKartu(c.kunci)}
                  onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togelKartu(c.kunci) } }}>
                  <div className="kda-kn">
                    <div className="kda-nm">{c.proyek}</div>
                    <div className="kdp-meta">
                      {c.nomorWo.map((n) => <span key={n} className="kda-chip">{teksNomorWo(n)}{c.arsip ? ' (arsip)' : ''}</span>)}
                      <span>{c.panel.length} panel terkena{c.umum ? ' · ada Umum' : ''}</span>
                      {c.terdekat && <ChipDeadline target={c.terdekat.target} selesai={c.terdekat.selesai} awalan={c.nomorWo.length > 1 ? 'terdekat' : undefined} />}
                    </div>
                  </div>
                  <span className="kdp-kanan">
                    {!buka && nBaru > 0 && <span className="kda-pill baru">{nBaru} BARU</span>}
                    {pilJumlah(c)}
                    <i className="ti ti-chevron-down kdp-chev" aria-hidden="true" />
                  </span>
                </div>
                {buka && (
                  <div id={idBadan} className="kdp-bd">
                    {c.umum && blok(c.umum, c.proyek)}
                    {c.panel.length > 0 && <div className="kdp-pn">{c.panel.map((b) => blok(b, c.proyek))}</div>}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
