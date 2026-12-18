// TAHAP 3 (15 Des 2026, tampilan saja): kartu proyek putih + garis atas 4px (kendala / hijau bila semua selesai), baris 1 pil + BARU +
// nomor WO + chevron, judul 22px, ringkasan panel/kendala + chip deadline, "Diperbarui <waktu terbaru WIB>" (tanpa nama orang).
// Lokasi proyek TIDAK ditampilkan: kolom lokasi tidak ada di data tab ini (work_orders/kendala_produksi) - tanpa query baru.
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
// Jebakan mode gelap (globalCss): kelas ber-kata "card" dipaksa latar --card-bg, jadi kartu memakai kelas "kdp-kt" (dulu "kda-kt");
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
import { TOKEN_KENDALA_KARTU, CSS_KENDALA_KARTU } from '../styles/kendalaKartuCss'
import { daysUntil } from '../lib/dateHelpers'
import { fmtTgl } from '../lib/woRevisiTag'
import { aturanHp, ATRIBUT_MOBILE as M } from '../styles/responsif'
import { useAdminDilihat } from '../hooks/useAdminDilihat'
import { statusDilihat } from '../lib/adminDilihat'
import { ChipDeadline } from './ui/ChipDeadline'
import { PETA_KOSONG, teksNomorWo, type PetaWo } from '../lib/petaWo'
import {
  kelompokkanPerProyek, cocokTab, proyekKendala, sinkronBaruTerbuka, labelBaru, kelasUrgensi, MAKS_ITEM_PANEL,
  type KartuProyek, type BlokPanel, type RekamBaru, type TabKendala,
} from '../lib/kendalaProyek'

// Tambahan khusus kartu proyek (awalan kdp-, tanpa kata "card"/"modal" - jebakan mode gelap globalCss). CSS bersama kartuPanelCss
// (dipakai juga Catatan) TIDAK diubah; .kda-kol lama tidak dipakai lagi di sini.
const CSS = CSS_KARTU_PANEL + TOKEN_KENDALA_KARTU + `
.kdp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start;overflow-anchor:none}
${aturanHp(820, `.kdp-grid{grid-template-columns:minmax(0,1fr)}`)}
/* (Tahap 3, 15 Des 2026) kartu proyek: latar putih (--kd-card), border tipis, radius 16, bayangan lembut, garis atas 4px =
   warna kendala (--kd-warn) bila masih ada yang belum selesai, hijau (--kd-ok) bila semua selesai. */
.kdp-kt{min-width:0} /* permukaan & garis urgensi: styles/kendalaKartuCss (T10) */
.kdp-kt.kdp-buka{grid-column:1/-1}
.kdp-kt.ada-baru{outline:2px solid var(--ks-done);outline-offset:1px} /* di luar tepi: tidak menimpa garis atas */
.kdp-kh{display:flex;flex-direction:column;gap:8px;min-height:44px;padding:18px 16px 14px;cursor:pointer;border-radius:16px;outline:none}
.kdp-kh:focus-visible{box-shadow:inset 0 0 0 2px var(--kd-focus)}
.kdp-buka .kdp-kh{border-radius:16px 16px 0 0}
.kda-pill.n{background:var(--kd-head);color:var(--kd-mute);border:1px solid var(--kd-line)}
.kdp-bd{border-top:1px solid var(--kd-line);background:var(--kd-head);border-radius:0 0 15px 15px;padding:14px 16px 16px;display:flex;flex-direction:column;gap:12px;cursor:auto}
.kdp-pn{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
${aturanHp(699, `.kdp-pn{grid-template-columns:minmax(0,1fr)}`)}
.kdp-pb{border:1px solid var(--kd-line);border-radius:12px;padding:10px 10px 2px;background:var(--kd-card);min-width:0}
/* gelap: --kd-head == --kd-card (#1a1d27) -> isi kartu terbuka memakai --bg-tertiary agar blok panel tetap terbedakan */
[data-theme="dark"] .kdp-bd{background:var(--bg-tertiary,var(--kd-head))}
.kdp-ph{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin:0 2px 8px}
.kdp-pt{font-size:13.5px;font-weight:800;text-transform:uppercase;letter-spacing:.02em;overflow-wrap:anywhere;min-width:0}
.kdp-pb .kda-lagi{margin-bottom:8px}
.kda .kdp-semua{height:34px;padding:0 12px;border:1px solid var(--kd-line);border-radius:8px;background:var(--kd-card);color:var(--kd-fg);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
${M} .kdp-grid{gap:12px}
${M} .kdp-bd{padding:12px}
${M} .kda .kdp-semua{height:44px}
` + CSS_KENDALA_KARTU

type Tab = TabKendala
const BLN3 = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
// "22 Okt 2026 · 20.26 WIB" (tanggal hari pencatatan + jam WIB).
// "15 Des 2026 · 14.20 WIB" dari stempel waktu (format sama dgn kartu item).
const fmtWaktuIso = (iso: string) => { const d = new Date(Date.parse(iso) + 7 * 3600e3); return `${d.getUTCDate()} ${BLN3[d.getUTCMonth()]} ${d.getUTCFullYear()} · ${jamWib(iso)} WIB` }
// Waktu terbaru (dibuat / diubah / diselesaikan) di antara kendala YANG TAMPIL di kartu (lolos filter tab/proyek/divisi) - kolom
// yang SUDAH dimuat, tanpa query. Keterbatasan: "Buka lagi" & hapus tidak punya stempel di baris kendala (hanya di log) -> tidak
// tercermin.
const waktuTerbaru = (c: KartuProyek): string | null => {
  let maks = -Infinity, iso: string | null = null
  for (const b of [...(c.umum ? [c.umum] : []), ...c.panel]) for (const k of b.rows) for (const t of [k.dicatat_pada, k.diubah_pada, k.teratasi_pada]) {
    const x = t ? Date.parse(t) : NaN
    if (x > maks) { maks = x; iso = t }
  }
  return iso
}
const fmtWaktu = (k: Kendala) => { const [y, m, d] = k.tanggal.split('-').map(Number); return `${d} ${BLN3[m - 1]} ${y} · ${jamWib(k.dicatat_pada)} WIB` }
// Judul panel: "PANEL ..." (nama yang sudah diawali PANEL tidak digandakan; Umum tetap UMUM).
// Pil tenggat kartu (T10): "Terdekat 18 Des · H-1" (tahun ditulis bila bukan tahun ini); lewat = "lewat N hr"; WO 100% = tanggal
// saja (sama dgn ChipDeadline). hari = dateHelpers.daysUntil (rumus Manajemen WO); null = tanpa tenggat / tenggat dari WO selesai.
const hariTenggat = (c: KartuProyek) => { if (!c.terdekat || c.terdekat.selesai) return null; const d = daysUntil(c.terdekat.target); return Number.isFinite(d) ? d : null }
const tglPendek = (t: string) => { const s = fmtTgl(t); const th = ' ' + new Date().getFullYear(); return s.endsWith(th) ? s.slice(0, -th.length) : s }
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
  const blok = (b: BlokPanel, proyek: string) => {
    const penuh = !!terbukaPenuh[b.kunci]
    const tampil = penuh ? b.rows : b.rows.slice(0, MAKS_ITEM_PANEL)
    return (
      <div key={b.kunci} className="kdp-pb" role="group" aria-label={b.id == null ? 'Umum' : judulPanel(b.nama, b.id)}>
        <div className="kdp-ph">
          <span className="kdp-pt">{b.id == null ? 'Umum' : judulPanel(b.nama, b.id)}</span>
          <i className="kdp-cp" title={b.belum + ' belum selesai, ' + b.selesai + ' selesai'}>{b.rows.length}</i>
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
    <div className="kda kdp" ref={akarRef}>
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
        <div><span className="kdp-ic w" aria-hidden="true"><i className="ti ti-alert-triangle" /></span><div><b className="w">{ringkas.belum}</b><span>Belum selesai</span></div></div>
        <div><span className="kdp-ic o" aria-hidden="true"><i className="ti ti-circle-check" /></span><div><b className="o">{ringkas.selesai}</b><span>Selesai</span></div></div>
        <div><span className="kdp-ic p" aria-hidden="true"><i className="ti ti-layout-grid" /></span><div><b>{ringkas.panel}</b><span>Panel terkena</span></div></div>
        <div><span className="kdp-ic j" aria-hidden="true"><i className="ti ti-folder" /></span><div><b>{ringkas.proyek}</b><span>Proyek</span></div></div>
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
            const diperbarui = waktuTerbaru(c)
            const hari = hariTenggat(c)
            const u = kelasUrgensi(hari, c.belum > 0)
            return (
              <section key={c.kunci} data-kunci={c.kunci} className={'kdp-kt ' + u + (buka ? ' kdp-buka' : '') + (!buka && nBaru ? ' ada-baru' : '')} aria-label={c.proyek}>
                <div className="kdp-kh" role="button" tabIndex={0} aria-expanded={buka} aria-controls={idBadan}
                  onClick={() => togelKartu(c.kunci)}
                  onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togelKartu(c.kunci) } }}>
                  <div className="kdp-row">
                    <div className="kdp-cnt" aria-label={c.belum > 0 ? c.belum + ' belum selesai' : 'Tidak ada yang belum selesai'}>{c.belum > 0 ? c.belum : <i className="ti ti-check" aria-hidden="true" />}</div>
                    <div className="kdp-mn">
                      <div className="kdp-cap">
                        {c.belum > 0 ? 'Belum selesai' : tab === 'done' ? 'Selesai' : 'Semua selesai'}
                        {c.nomorWo.map((w) => <span key={w} className="kdp-wo">{teksNomorWo(w)}{c.arsip ? ' (arsip)' : ''}</span>)}
                        {!buka && nBaru > 0 && <span className="kda-pill baru">{nBaru} BARU</span>}
                      </div>
                      <h3 className="kdp-judul">{c.proyek}</h3>
                    </div>
                    <span className="kdp-chev" aria-hidden="true"><i className="ti ti-chevron-down" /></span>
                  </div>
                  <div className="kdp-meta">
                    <span><i className="ti ti-layout-grid" aria-hidden="true" />{c.panel.length} panel terkena{c.umum ? ' · ada Umum' : ''}</span>
                    <span><i className="ti ti-alert-circle" aria-hidden="true" />{c.jumlah} kendala{tab === 'all' && c.selesai > 0 ? ' · ' + c.selesai + ' selesai' : ''}</span>
                  </div>
                  {(u === 'u-g' || c.terdekat || diperbarui) && (
                    <div className="kdp-ft">
                      {u === 'u-g' ? (tab === 'done' ? <span /> : <span className="kdp-dl"><i className="ti ti-circle-check" aria-hidden="true" />Tuntas</span>)
                        : c.terdekat ? <span className="kdp-dl" title={'Deadline terdekat ' + fmtTgl(c.terdekat.target) + (c.terdekat.selesai ? ' (WO selesai)' : '')}><i className="ti ti-calendar-event" aria-hidden="true" />{c.nomorWo.length > 1 ? 'Terdekat ' : ''}{tglPendek(c.terdekat.target)}{hari == null ? '' : hari < 0 ? ` · lewat ${-hari} hr` : ` · H-${hari}`}</span>
                          : <span />}
                      {diperbarui && <span className="kdp-upd">Diperbarui {fmtWaktuIso(diperbarui)}</span>}
                    </div>
                  )}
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
