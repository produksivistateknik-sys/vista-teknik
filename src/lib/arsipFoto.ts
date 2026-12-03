// FOTO QUALITY CENTER PANEL ARSIP PER BAGIAN (3 Des 2026, redesign Arsip tahap 3) - fungsi murni, tanpa query.
// Foto TIDAK tercatat per bagian (objek foto = {url, uploaded_at, uploaded_by}); bagian ditentukan dari KOLOM asalnya:
//   QC          = qc_checklist.{fisik,spesifikasi,baut,test}.foto (+ catatan per item)
//   QS          = qs_photos                     (progres qs_progress)
//   Gudang      = warehouse_photos              (progres warehouse_progress; diisi dari tab Progress login Gudang)
//   Wiring Ctrl = checklist[kode].fotoPemasangan komponen TAHAP (Box Control/Pintu - isKomponenTahapPasang; array DIPAKAI BERSAMA
//                 dgn Assembling) + galeri panel pasang_komponen_photos yang pengunggahnya ber-divisi wiring_ctrl
//   Assembling  = fotoPemasangan komponen lain + komponen tahap (dipakai bersama) + galeri panel pengunggah ber-divisi assembling
//   Nameplate & Yellowmark = nameplate_photos + yellowmark_photos
//   Lainnya     = galeri panel yang pengunggahnya tidak dikenali / divisi lain (TIDAK menebak divisi; keputusan user 3 Des)
// Total foto = jumlah URL UNIK di semua bagian (foto dipakai bersama dihitung sekali) -> cocok dgn isi folder.
import { calcPanelProgress, getEffCfgGlobal, isKomponenTahapPasang } from './panelHelpers'

export type FotoArsip = { url: string; uploaded_at?: string | null; uploaded_by?: string | null; thumb?: string | null; [k: string]: unknown }
export type GrupFoto = { kunci: string; judul: string; catatan?: string | null; progres?: number | null; foto: FotoArsip[]; bersama?: boolean; ket?: string }
export type KunciBagian = 'qc' | 'qs' | 'gudang' | 'wiring' | 'assembling' | 'nameplate' | 'lainnya'
export type BagianQc = { kunci: KunciBagian; label: string; grup: GrupFoto[]; jumlah: number; progres?: number | null }

export const QC_ITEMS_ARSIP = [
  { key: 'fisik', label: 'Pemeriksaan Fisik' },
  { key: 'spesifikasi', label: 'Verifikasi Spesifikasi Komponen' },
  { key: 'baut', label: 'Pengecekan Kekencangan Baut' },
  { key: 'test', label: 'QC Test' },
]
export const LABEL_BAGIAN: Record<KunciBagian, string> = {
  qc: 'QC', qs: 'QS', gudang: 'Gudang', wiring: 'Wiring Control', assembling: 'Assembling', nameplate: 'Nameplate & Yellowmark', lainnya: 'Lainnya',
}
export const KET_BERSAMA = 'dipakai bersama Wiring Control & Assembling'

const daftarFoto = (x: unknown): FotoArsip[] => (Array.isArray(x) ? x.filter((f): f is FotoArsip => !!f && typeof (f as FotoArsip).url === 'string' && !!(f as FotoArsip).url) : [])
const unik = (fotos: FotoArsip[]): FotoArsip[] => { const lihat = new Set<string>(); return fotos.filter((f) => (lihat.has(f.url) ? false : (lihat.add(f.url), true))) }
const nomor = (x: unknown): number | null => (x == null || x === '' ? null : Number.isFinite(Number(x)) ? Number(x) : null)
export const normNama = (s: unknown) => String(s ?? '').trim().toLowerCase()

/** Pecah foto Quality Center satu panel arsip (baris penuh) ke bagian. divisiPengunggah: nama (sudah dinormalkan) -> divisi pekerja. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- baris panel arsip = JSON bebas (checklist/qc_checklist)
export function bagianQualityCenter(panel: any, divisiPengunggah: Map<string, string>): BagianQc[] {
  const cl = panel?.qc_checklist || {}
  const checklist = panel?.checklist || {}
  // Catatan: memakai BOM SAAT INI (getEffCfgGlobal). Bila tipe panel sudah dihapus/diganti, nama komponen jatuh ke kode & komponen
  // tahap tidak dikenali (foto tetap tampil di Assembling; total foto tetap benar).
  const cfg = getEffCfgGlobal(panel?.tipe)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items: { kode: string; nama: string }[] = cfg ? cfg.wps.flatMap((w: any) => w.items) : []
  const namaKode = (kode: string) => items.find((it) => it.kode === kode)?.nama || kode
  const tahap = (kode: string) => isKomponenTahapPasang(panel?.tipe, namaKode(kode))

  const qc: GrupFoto[] = QC_ITEMS_ARSIP.map((it) => ({ kunci: 'qc-' + it.key, judul: it.label, catatan: cl[it.key]?.catatan || null, foto: unik(daftarFoto(cl[it.key]?.foto)) }))

  // Wiring: komponen tahap yang dipakai panel ini (qty>0, sama dgn Detail QC lama) - tetap tampil walau belum ada foto.
  const wiring: GrupFoto[] = items
    .filter((it) => tahap(it.kode) && (Number(checklist[it.kode]?.qty) || 0) > 0)
    .map((it) => ({ kunci: 'w-' + it.kode, judul: `${it.nama} (${it.kode})`, progres: nomor(checklist[it.kode]?.pasangKomponenTahap?.WIRING?.progress) ?? 0,
      foto: unik(daftarFoto(checklist[it.kode]?.fotoPemasangan)), bersama: true, ket: KET_BERSAMA }))
  // Assembling: komponen yang punya foto pemasangan (tahap = dipakai bersama).
  const assembling: GrupFoto[] = Object.keys(checklist)
    .filter((kode) => daftarFoto(checklist[kode]?.fotoPemasangan).length > 0)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((kode) => ({ kunci: 'a-' + kode, judul: `${namaKode(kode)} (${kode})`, foto: unik(daftarFoto(checklist[kode]?.fotoPemasangan)),
      ...(tahap(kode) ? { bersama: true, ket: KET_BERSAMA } : {}) }))
  // Galeri panel (pasang_komponen_photos): dipetakan HANYA lewat divisi pengunggah yang tercatat di tabel pekerja.
  const galeri = daftarFoto(panel?.pasang_komponen_photos)
  const galeriW = galeri.filter((f) => divisiPengunggah.get(normNama(f.uploaded_by)) === 'wiring_ctrl')
  const galeriA = galeri.filter((f) => divisiPengunggah.get(normNama(f.uploaded_by)) === 'assembling')
  // Divisi lain (mis. wiring_pwr, mekanik) bukan salah satu bagian -> Lainnya (tidak ditebak). Nama pekerja dgn >1 divisi: 0 (cek 3 Des).
  const galeriL = galeri.filter((f) => !['wiring_ctrl', 'assembling'].includes(divisiPengunggah.get(normNama(f.uploaded_by)) || ''))
  if (galeriW.length) wiring.push({ kunci: 'w-galeri', judul: 'Galeri panel (diunggah Wiring Control)', foto: unik(galeriW) })
  if (galeriA.length) assembling.push({ kunci: 'a-galeri', judul: 'Galeri panel (diunggah Assembling)', foto: unik(galeriA) })

  const pasangPct: number | null = (() => { try { return nomor(calcPanelProgress(panel)?.['PASANG KOMPONEN']) } catch { return null } })()

  const bagian: BagianQc[] = [
    { kunci: 'qc', label: LABEL_BAGIAN.qc, grup: qc, jumlah: 0 },
    { kunci: 'qs', label: LABEL_BAGIAN.qs, grup: [{ kunci: 'qs', judul: 'QS', progres: nomor(panel?.qs_progress) ?? 0, foto: unik(daftarFoto(panel?.qs_photos)) }], jumlah: 0 },
    { kunci: 'gudang', label: LABEL_BAGIAN.gudang, grup: [{ kunci: 'gudang', judul: 'Gudang (Warehouse)', progres: nomor(panel?.warehouse_progress) ?? 0, foto: unik(daftarFoto(panel?.warehouse_photos)) }], jumlah: 0 },
    { kunci: 'wiring', label: LABEL_BAGIAN.wiring, grup: wiring, jumlah: 0 },
    { kunci: 'assembling', label: LABEL_BAGIAN.assembling, grup: assembling, jumlah: 0, progres: pasangPct },
    { kunci: 'nameplate', label: LABEL_BAGIAN.nameplate, grup: [
      { kunci: 'nameplate', judul: 'Nameplate', progres: nomor(panel?.nameplate_progress) ?? 0, foto: unik(daftarFoto(panel?.nameplate_photos)) },
      { kunci: 'yellowmark', judul: 'Yellowmark', progres: nomor(panel?.yellowmark_progress) ?? 0, foto: unik(daftarFoto(panel?.yellowmark_photos)) },
    ], jumlah: 0 },
  ]
  if (galeriL.length) bagian.push({ kunci: 'lainnya', label: LABEL_BAGIAN.lainnya, grup: [{ kunci: 'l-galeri', judul: 'Galeri panel - pengunggah tidak dikenali', foto: unik(galeriL), ket: 'divisi pengunggah tidak tercatat - tidak ditebak' }], jumlah: 0 })
  for (const b of bagian) b.jumlah = unik(b.grup.flatMap((g) => g.foto)).length
  return bagian
}

/** Jumlah foto UNIK (per URL) di semua bagian - angka total Quality Center. */
export const totalFotoUnik = (bagian: BagianQc[]): number => unik(bagian.flatMap((b) => b.grup.flatMap((g) => g.foto))).length

// GAMBAR WO PER PANEL: work_instructions.panel_id dikosongkan saat panel diarsipkan -> dipetakan lewat pola judul
// "Gambar Teknik - Panel N - NAMA PANEL" (nama sama dgn panel arsip di WO yang sama). Yang tidak cocok tetap tampil di "Lainnya".
const POLA_JUDUL = /^Gambar Teknik - Panel \d+ - (.+)$/i
export function namaPanelDariJudul(judul: unknown): string | null {
  const m = String(judul ?? '').trim().match(POLA_JUDUL)
  return m ? m[1].trim() : null
}
// Dokumen berpola milik panel LAIN (mis. panel yang masih aktif di WO sebagian terarsip) bukan milik panel ini -> tidak ditampilkan
// di sini; dokumen yang judulnya TIDAK berpola (tingkat WO / format lain) selalu tampil di "Lainnya" (tidak disembunyikan).
export function pisahDokumenPanel<T extends { judul?: unknown; panel_id?: unknown }>(docs: T[], panel: { id: number; nama: string }): { milikPanel: T[]; lainnya: T[] } {
  const milikPanel: T[] = [], lainnya: T[] = []
  for (const d of docs) {
    if (d.panel_id != null) { if (Number(d.panel_id) === Number(panel.id)) milikPanel.push(d); continue } // terkait panel lain (mis. aktif)
    const nm = namaPanelDariJudul(d.judul)
    if (nm == null) lainnya.push(d)
    else if (normNama(nm) === normNama(panel.nama)) milikPanel.push(d)
  }
  return { milikPanel, lainnya }
}
