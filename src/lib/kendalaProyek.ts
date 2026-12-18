// KENDALA PER PROYEK (15 Des 2026, permintaan user) - fungsi murni utk tab Kendala admin (KendalaAdmin): item yang LOLOS filter
// (proyek + divisi + tab status) dikelompokkan menjadi satu kartu per PROYEK (= nama proyek persis, sama dgn lib/kendalaProduksi
// "Project = NAMA proyek"; ejaan berbeda TIDAK digabung), isinya bagian "Umum" (panel_id null) + blok per panel.
// Chip WO & deadline kartu = woUmumProyek (lib/petaWo: semua WO aktif proyek, deadline terdekat dari WO yang belum 100%);
// proyek tanpa WO aktif (arsip) = nomor snapshot dari kendala, tanpa deadline. Blok panel = woKartuPanel (deadline panel itu).
// Urutan kartu: deadline WO belum 100% (yang sudah lewat = paling atas) -> deadline WO yang semuanya 100% -> tanpa deadline;
// seri -> nama proyek. Panel: urutan deadline yang sama, lalu nama. Item: terbaru di atas (sama dgn tampilan kartu panel).
// Penanda BARU: isBaru dari pemanggil (lib/adminDilihat statusDilihat). Label BARU dipertahankan selama kartu terbuka lewat
// sinkronBaruTerbuka (memori saja) - penandaan tetap lewat tandai() hook useAdminDilihat (satu panggilan berisi semua id).
import type { Kendala, ProyekAktif } from './kendalaProduksi'
import { woKartuPanel, woUmumProyek, type InfoWo, type PetaWo } from './petaWo'

export const TANPA_PROYEK = '(tanpa proyek)'
export const MAKS_ITEM_PANEL = 10 // blok panel dgn kendala lebih banyak dilipat ("Lihat N lagi")
export type TabKendala = 'open' | 'done' | 'all'

export const proyekKendala = (k: Kendala) => (k.proyek || '').trim() || TANPA_PROYEK
export const cocokTab = (k: Kendala, tab: TabKendala) => tab === 'all' || (tab === 'open' ? !k.teratasi_pada : !!k.teratasi_pada)

export type BlokPanel = {
  kunci: string; id: number | null; nama: string
  wo: { nomor: string; arsip: boolean }; deadline: InfoWo | null
  rows: Kendala[]; belum: number; selesai: number; idBaru: number[]
}
export type KartuProyek = {
  kunci: string; proyek: string
  nomorWo: string[]; terdekat: InfoWo | null; arsip: boolean
  umum: BlokPanel | null; panel: BlokPanel[]
  jumlah: number; belum: number; selesai: number; idBaru: number[]
}

// Peringkat deadline: 0 = ada WO belum 100% bertarget, 1 = deadline hanya dari WO 100% (woUmumProyek jatuh ke WO selesai bila
// tidak ada WO belum 100% yang bertarget), 2 = tanpa deadline ATAU target tidak terbaca sebagai tanggal.
// (15 Des 2026, keputusan user Tahap 2) urutan = tanggal sungguhan (parseTanggal), BUKAN perbandingan teks.
const peringkat = (d: InfoWo | null) => (!d || parseTanggal(d.target) == null ? 2 : d.selesai ? 1 : 0)
const bandingDeadline = (a: InfoWo | null, b: InfoWo | null) => {
  const pa = peringkat(a), pb = peringkat(b)
  if (pa !== pb) return pa - pb
  return pa === 2 ? 0 : parseTanggal(a!.target)! - parseTanggal(b!.target)!
}

// Tanggal deadline -> nomor hari (hari sejak 1970-01-01, kalender WIB), null = kosong / tidak terbaca / tanggal mustahil.
// Diterima: "YYYY-MM-DD" atau "YYYY/M/D" (boleh diikuti jam tanpa zona = diabaikan), stempel waktu ISO berzona (Z / +07:00 ->
// dikonversi ke tanggal WIB), dan "D/M/YYYY" / "D-M-YYYY" / "D.M.YYYY" (urutan hari-bulan Indonesia). Selain itu null.
export function parseTanggal(nilai: unknown): number | null {
  if (nilai == null) return null
  const s = String(nilai).trim()
  if (!s) return null
  const hari = (y: number, m: number, d: number) => {
    if (!(y >= 1900 && y <= 2999 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null
    const t = Date.UTC(y, m - 1, d), c = new Date(t)
    return c.getUTCFullYear() === y && c.getUTCMonth() === m - 1 && c.getUTCDate() === d ? Math.round(t / 864e5) : null // 31 Feb dst ditolak
  }
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ](\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(s)
  if (m) {
    if (m[5]) { // berzona -> tanggal WIB (UTC+7) dari titik waktu itu
      const ms = Date.parse(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}T${m[4].replace(/^(\d):/, '0$1:')}${m[5].toUpperCase() === 'Z' ? 'Z' : m[5].length === 5 ? m[5].slice(0, 3) + ':' + m[5].slice(3) : m[5]}`)
      if (!Number.isFinite(ms) || hari(+m[1], +m[2], +m[3]) == null) return null
      const w = new Date(ms + 7 * 3600e3)
      return hari(w.getUTCFullYear(), w.getUTCMonth() + 1, w.getUTCDate())
    }
    return hari(+m[1], +m[2], +m[3])
  }
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s)
  return m ? hari(+m[3], +m[2], +m[1]) : null
}
const bandingNama = (a: string, b: string) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }) || (a < b ? -1 : a > b ? 1 : 0)
const terbaruDulu = (a: Kendala, b: Kendala) => (b.dicatat_pada || '').localeCompare(a.dicatat_pada || '') || b.id - a.id

function blok(proyek: string, id: number | null, rows: Kendala[], pa: ProyekAktif | undefined, peta: PetaWo, isBaru: (k: Kendala) => boolean): BlokPanel {
  const urut = [...rows].sort(terbaruDulu)
  const pn = id == null ? undefined : pa?.panels.find((p) => p.id === id)
  const snap = urut.find((k) => k.wo_id != null || k.wo_number) || urut[0]
  const w = id == null ? { info: null, nomor: '', arsip: false } : woKartuPanel(peta, id, { woId: snap?.wo_id, nomor: snap?.wo_number })
  const belum = urut.filter((k) => !k.teratasi_pada).length
  return {
    kunci: proyek + '|' + (id ?? 'umum'), id,
    nama: id == null ? 'Umum' : (pn?.nama || urut.find((k) => k.panel_nama)?.panel_nama || `Panel #${id}`),
    wo: { nomor: w.nomor, arsip: w.arsip }, deadline: w.info,
    rows: urut, belum, selesai: urut.length - belum, idBaru: urut.filter(isBaru).map((k) => k.id),
  }
}

// rows = item yang SUDAH lolos filter (proyek, divisi, tab). Proyek tanpa item tidak menghasilkan kartu.
export function kelompokkanPerProyek(rows: Kendala[], o: { proyekAktif: ProyekAktif[]; peta: PetaWo; isBaru?: (k: Kendala) => boolean }): KartuProyek[] {
  const isBaru = o.isBaru || (() => false)
  const perProyek = new Map<string, Kendala[]>()
  for (const k of rows) { const p = proyekKendala(k); const a = perProyek.get(p); if (a) a.push(k); else perProyek.set(p, [k]) }
  const out: KartuProyek[] = []
  for (const [proyek, rp] of perProyek) {
    const pa = o.proyekAktif.find((p) => (p.proyek || '').trim() === proyek) // muatProyekAktif tidak men-trim
    const perPanel = new Map<number | null, Kendala[]>()
    for (const k of rp) { const a = perPanel.get(k.panel_id); if (a) a.push(k); else perPanel.set(k.panel_id, [k]) }
    let umum: BlokPanel | null = null
    const panel: BlokPanel[] = []
    for (const [id, rk] of perPanel) { const b = blok(proyek, id, rk, pa, o.peta, isBaru); if (id == null) umum = b; else panel.push(b) }
    panel.sort((a, b) => bandingDeadline(a.deadline, b.deadline) || bandingNama(a.nama, b.nama) || (a.id! - b.id!))
    const u = woUmumProyek(o.peta, proyek)
    const arsip = !(o.peta.perProyek.get(proyek) || []).length // arsip = tanpa WO aktif (bukan: tanpa nomor WO)
    const nomorWo = arsip
      ? [...new Set(rp.map((k) => String(k.wo_number || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      : u.nomor
    const semua = [...(umum ? [umum] : []), ...panel]
    const belum = semua.reduce((n, b) => n + b.belum, 0)
    out.push({
      kunci: proyek, proyek, nomorWo, terdekat: arsip ? null : u.terdekat, arsip, umum, panel,
      jumlah: rp.length, belum, selesai: rp.length - belum, idBaru: semua.flatMap((b) => b.idBaru),
    })
  }
  return out.sort((a, b) => bandingDeadline(a.terdekat, b.terdekat) || bandingNama(a.proyek, b.proyek))
}

// Label BARU selama kartu terbuka (keputusan user 15 Des 2026): tiap kartu TERBUKA merekam id BARU-nya (termasuk item yang masuk
// lewat realtime selagi terbuka) -> id yang belum terekam dikembalikan di `tandai` (pemanggil: SATU tandai(ids)). Kartu tertutup
// = rekamannya dibuang. Rekaman proyek yang terbuka tapi sementara tidak tampil (mis. pindah tab) disimpan. `berubah` = false ->
// pemanggil tidak perlu setState (cegah render berulang).
export type RekamBaru = Map<string, Set<number>>
export function sinkronBaruTerbuka(kartu: KartuProyek[], terbuka: ReadonlySet<string>, rekam: RekamBaru): { rekam: RekamBaru; tandai: number[]; berubah: boolean } {
  const baru: RekamBaru = new Map()
  const tandai: number[] = []
  let berubah = false
  for (const [p, s] of rekam) { if (terbuka.has(p)) baru.set(p, new Set(s)); else berubah = true }
  for (const c of kartu) {
    if (!terbuka.has(c.kunci) || !c.idBaru.length) continue
    const s = baru.get(c.kunci) || new Set<number>()
    for (const id of c.idBaru) if (!s.has(id)) { s.add(id); tandai.push(id); berubah = true }
    baru.set(c.kunci, s)
  }
  return { rekam: berubah ? baru : rekam, tandai: [...new Set(tandai)], berubah }
}
export const labelBaru = (rekam: RekamBaru, proyek: string, id: number) => !!rekam.get(proyek)?.has(id)

// URGENSI KARTU PROYEK (T10, 17 Des 2026, desain kartu baru) - nama kelas warna kartu dari tenggat terdekat:
// u-r merah = H <= 2 atau sudah lewat; u-a amber = H 3-7; u-b biru = H >= 8 ATAU tanpa tenggat; u-g hijau = tidak ada kendala belum
// selesai. hariTenggat = selisih hari ke deadline (pemanggil memakai dateHelpers.daysUntil, sama dgn ChipDeadline/Manajemen WO);
// null/NaN = tanpa tenggat. Ambang amber 3-7 mengikuti spesifikasi T10 (ChipDeadline tetap 0-7 = MENDESAK, tidak diubah).
export type KelasUrgensi = 'u-r' | 'u-a' | 'u-b' | 'u-g'
export function kelasUrgensi(hariTenggat: number | null | undefined, adaBelumSelesai: boolean): KelasUrgensi {
  if (!adaBelumSelesai) return 'u-g'
  if (hariTenggat == null || !Number.isFinite(hariTenggat)) return 'u-b'
  if (hariTenggat <= 2) return 'u-r'
  if (hariTenggat <= 7) return 'u-a'
  return 'u-b'
}
