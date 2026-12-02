// REKAP PERMINTAAN SAMPAI ARSIP (17 Okt 2026, permintaan user: "rekap permintaan barang per panel harus ikut sampai
// arsip"). SATU sumber logika baca rekap - SALINAN IDENTIK ada di vista-pekerja/src/lib/rekapPermintaanArsip.ts (repo
// terpisah, tidak ada shared package): KALAU DIUBAH DI SINI, WAJIB DISALIN KE SANA.
// Sejak arsip_panel_aman (12 Okt 2026) permintaan panel yang diarsip TETAP ADA, hanya pindah dari panel_id ke
// panel_id_arsip. Dulu rekap cuma membaca WO aktif + panel aktif + permintaan.panel_id -> riwayat panel arsip tidak tampil.
// Semua bacaan: paginasi .range() dgn urutan stabil, cek error, filter .in() dipecah per 200 id.
import { supabase } from './supabase'
import { qtyEfektif } from './koreksiPermintaan'
import { merkAkhir, merkDiganti, merkTampil, TEKS_MERK_KOSONG, labelMerkGanti, alasanTampil } from './merkPermintaan'

export type PanelRekap = { id: number; nama: string; woId: number; arsip: boolean }
export type WoRekap = { id: number; wo: string; proyek: string; arsip: boolean; panels: PanelRekap[] }
export type ItemRekap = { id: number; komponen_master_id: number | null; nama_komponen: string; satuan_dipilih: string | null; satuan: string | null; qty: number; panel_id: number; divisi: string | null;
  // (3 Des 2026) merk diminta & merk dikeluarkan Gudang + kepala permintaan (rincian rekap)
  permintaan_id: number; merk: string | null; merk_dikeluarkan: string | null; komponen_master_id_dikeluarkan: number | null
  merk_diganti_pada: string | null; alasan_revisi_merk: string | null; merk_diganti_oleh: string | null }

const HALAMAN = 1000
async function semuaHalaman<T = any>(buat: (dari: number, sampai: number) => any): Promise<T[]> {
  let semua: T[] = []
  for (let dari = 0; ; dari += HALAMAN) {
    const { data, error } = await buat(dari, dari + HALAMAN - 1)
    if (error) throw error
    semua = semua.concat((data ?? []) as T[])
    if (!data || data.length < HALAMAN) return semua
  }
}
const potong = <T,>(arr: T[], n = 200): T[][] => { const o: T[][] = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o }

// WO + panel AKTIF (dari caller, sudah dimuat aplikasi) digabung dgn panel ARSIP (panels_archived) & WO arsipnya.
// Panel arsip yang WO-nya masih aktif ditempel ke WO itu; WO yang seluruhnya diarsip muncul sebagai WO arsip.
export async function gabungDenganArsip(woAktif: { id: number; wo: string; proyek: string; panels: { id: number; nama: string }[] }[]): Promise<WoRekap[]> {
  const peta = new Map<number, WoRekap>()
  for (const w of woAktif) peta.set(w.id, { id: w.id, wo: w.wo, proyek: w.proyek, arsip: false, panels: (w.panels || []).map(p => ({ id: p.id, nama: p.nama, woId: w.id, arsip: false })) })
  const arsip = await semuaHalaman<any>((a, b) => (supabase.from('panels_archived') as any).select('id,nama,wo_id').order('id', { ascending: true }).range(a, b))
  const woHilang = [...new Set(arsip.map(p => p.wo_id).filter((x: any) => x != null && !peta.has(x)))] as number[]
  for (const bagian of potong(woHilang)) {
    const rows = await semuaHalaman<any>((a, b) => (supabase.from('work_orders') as any).select('id,wo,proyek').in('id', bagian).order('id', { ascending: true }).range(a, b))
    for (const w of rows) peta.set(w.id, { id: w.id, wo: w.wo, proyek: w.proyek, arsip: true, panels: [] })
  }
  for (const p of arsip) {
    const w = peta.get(p.wo_id)
    if (w) w.panels.push({ id: p.id, nama: p.nama, woId: p.wo_id, arsip: true })
  }
  return [...peta.values()].filter(w => w.panels.length > 0)
}

// Item rekap (status 'submit' = benar-benar sudah keluar dari Gudang) utk sekumpulan panel aktif & arsip.
// panel_id pada hasil = id panel (aktif: permintaan.panel_id, arsip: permintaan.panel_id_arsip).
export async function muatItemRekap(panels: PanelRekap[]): Promise<ItemRekap[]> {
  const aktif = panels.filter(p => !p.arsip).map(p => p.id)
  const arsip = panels.filter(p => p.arsip).map(p => p.id)
  const perms: any[] = []
  for (const bagian of potong(aktif)) perms.push(...await semuaHalaman((a, b) => (supabase.from('permintaan') as any).select('id,panel_id,panel_id_arsip,divisi').in('panel_id', bagian).order('id', { ascending: true }).range(a, b)))
  for (const bagian of potong(arsip)) perms.push(...await semuaHalaman((a, b) => (supabase.from('permintaan') as any).select('id,panel_id,panel_id_arsip,divisi').in('panel_id_arsip', bagian).order('id', { ascending: true }).range(a, b)))
  if (perms.length === 0) return []
  const panelDari: Record<number, number> = {}, divisiDari: Record<number, string | null> = {}
  for (const p of perms) { panelDari[p.id] = p.panel_id ?? p.panel_id_arsip; divisiDari[p.id] = p.divisi }
  const items: ItemRekap[] = []
  for (const bagian of potong(perms.map(p => p.id))) {
    const rows = await semuaHalaman<any>((a, b) => (supabase.from('permintaan_item') as any).select('id,permintaan_id,komponen_master_id,nama_komponen,satuan_dipilih,satuan,qty,merk,merk_dikeluarkan,komponen_master_id_dikeluarkan,merk_diganti_pada,alasan_revisi_merk,merk_diganti_oleh') // id: tanda koreksi (22 Okt 2026)
      .in('permintaan_id', bagian).eq('status', 'submit').order('id', { ascending: true }).range(a, b))
    for (const it of rows) items.push({ id: it.id, komponen_master_id: it.komponen_master_id, nama_komponen: it.nama_komponen, satuan_dipilih: it.satuan_dipilih, satuan: it.satuan,
      qty: it.qty, panel_id: panelDari[it.permintaan_id], divisi: divisiDari[it.permintaan_id],
      permintaan_id: it.permintaan_id, merk: it.merk ?? null, merk_dikeluarkan: it.merk_dikeluarkan ?? null, komponen_master_id_dikeluarkan: it.komponen_master_id_dikeluarkan ?? null,
      merk_diganti_pada: it.merk_diganti_pada ?? null, alasan_revisi_merk: it.alasan_revisi_merk ?? null, merk_diganti_oleh: it.merk_diganti_oleh ?? null })
  }
  return items
}

// ── REKAP PER MERK DIKELUARKAN (3 Des 2026, merk dikeluarkan Gudang - migrations 20261203010000) ──
// SATU fungsi pengelompokan rekap utk admin (Rekap per Panel) & Gudang (Rekap Gudang) - dulu masing-masing menulis sendiri.
// Kunci = divisi + barang + MERK YANG BENAR-BENAR DIKELUARKAN + satuan: barang = komponen_master_id_dikeluarkan bila Gudang
// mengganti lewat master, selain itu komponen_master_id; merk = merkAkhir (pengganti bila diganti, selain itu merk diminta).
// Total qty TIDAK berubah - hanya dipecah per merk (qty efektif = item.qty, lib/koreksiPermintaan).
export type BarisRekapMerk = {
  key: string; nama: string; satuan: string; divisi: string; merk: string | null
  merkDimintaDiganti: string[]; jumlahDiganti: number; totalQty: number; ids: number[]
}
export function kelompokRekapPerMerk(items: ItemRekap[]): BarisRekapMerk[] {
  const g: Record<string, BarisRekapMerk> = {}
  for (const it of items) {
    const satuan = it.satuan_dipilih || it.satuan || '-'
    const divisi = it.divisi || '-'
    const barang = it.komponen_master_id_dikeluarkan ?? it.komponen_master_id
    const merk = merkAkhir(it)
    const key = `${divisi}|${barang ?? 'x'}|${(merk ?? '').toLowerCase()}|${satuan}`
    const b = (g[key] ||= { key, nama: it.nama_komponen, satuan, divisi, merk, merkDimintaDiganti: [], jumlahDiganti: 0, totalQty: 0, ids: [] })
    b.totalQty += qtyEfektif(it)
    b.ids.push(it.id)
    if (merkDiganti(it)) {
      b.jumlahDiganti++
      const d = merkTampil(it.merk) ?? TEKS_MERK_KOSONG
      if (!b.merkDimintaDiganti.includes(d)) b.merkDimintaDiganti.push(d)
    }
  }
  return Object.values(g).sort((a, b) => a.nama.localeCompare(b.nama) || (a.merk ?? '').localeCompare(b.merk ?? ''))
}

// Rincian satu baris rekap (riwayat keluar barang itu di WO/panel) - dimuat MALAS saat baris dibuka. Paginasi + .in() per 200.
export type RincianRekap = {
  id: number; panel_id: number; qty: number; satuan: string; tanggal_keluar: string | null
  peminta: string | null; penyetuju: string | null; penyiap: string | null; keterangan: string | null
}
export async function muatRincianRekap(items: ItemRekap[]): Promise<RincianRekap[]> {
  if (items.length === 0) return []
  type Tambahan = { id: number; updated_at: string | null; updated_by: string | null; disetujui_admin_oleh: string | null; is_hutang: boolean | null }
  const tambahan: Record<number, Tambahan> = {}
  for (const bagian of potong(items.map(it => it.id))) {
    const rows = await semuaHalaman<Tambahan>((a, b) => supabase.from('permintaan_item').select('id,updated_at,updated_by,disetujui_admin_oleh,is_hutang')
      .in('id', bagian).order('id', { ascending: true }).range(a, b))
    for (const r of rows) tambahan[r.id] = r
  }
  const peminta: Record<number, string | null> = {}
  for (const bagian of potong([...new Set(items.map(it => it.permintaan_id))])) {
    const rows = await semuaHalaman<{ id: number; operator_nama: string | null }>((a, b) => supabase.from('permintaan').select('id,operator_nama').in('id', bagian).order('id', { ascending: true }).range(a, b))
    for (const r of rows) peminta[r.id] = r.operator_nama ?? null
  }
  return items.map(it => {
    const t: Partial<Tambahan> = tambahan[it.id] || {}
    // (2 Des 2026) label & alasan satu sumber (lib/merkPermintaan): tanpa merk diminta = "Merk dipilih Gudang", alasan otomatis disembunyikan
    const diminta = merkTampil(it.merk), alasan = alasanTampil(it.alasan_revisi_merk)
    const ket = [merkDiganti(it) ? `${labelMerkGanti(it.merk)}: ${diminta ? `${diminta} -> ` : ''}${merkAkhir(it) ?? TEKS_MERK_KOSONG}${alasan ? ` (${alasan})` : ''}` : '',
      t.is_hutang ? 'cicilan hutang' : ''].filter(Boolean).join('; ')
    return { id: it.id, panel_id: it.panel_id, qty: qtyEfektif(it), satuan: it.satuan_dipilih || it.satuan || '-', tanggal_keluar: t.updated_at ?? null,
      peminta: peminta[it.permintaan_id] ?? null, penyetuju: t.disetujui_admin_oleh ?? null, penyiap: t.updated_by ?? null, keterangan: ket || null }
  }).sort((a, b) => String(a.tanggal_keluar ?? '').localeCompare(String(b.tanggal_keluar ?? '')) || a.id - b.id)
}

// ── PERMINTAAN TANPA RINCIAN (18 Okt 2026, investigasi WO 000 CJI #51-59) ──
// Kepala permintaan ada tapi TIDAK punya satu pun item (status apa pun). Ditampilkan sbg keterangan di Rekap per
// Panel & Riwayat (bukan "Belum ada item"); kepala TIDAK dihapus. Penyebab dibedakan menurut tanggal: sebelum 12 Okt
// 2026 (sebelum arsip_panel_aman) = alur Arsip Panel lama menghapus item; sesudahnya = simpan item gagal saat dikirim.
// Permintaan < 10 menit diabaikan (kepala tersimpan sebelum item). Aturan SAMA dgn cek Kesehatan Data K15.
export const BATAS_ALUR_ARSIP_AMAN = '2026-10-12T00:00:00+07:00'
export const JEDA_ABAIKAN_TANPA_RINCIAN_MS = 10 * 60 * 1000
export type PermintaanTanpaRincian = { id: number; jenis: string; divisi: string | null; created_at: string; panel_id: number; penyebab: string }
export const penyebabTanpaRincian = (createdAt: string): string =>
  new Date(createdAt).getTime() < new Date(BATAS_ALUR_ARSIP_AMAN).getTime() ? 'data hilang, alur arsip lama' : 'rincian tidak tersimpan saat dikirim'
export const sudahCukupUmurTanpaRincian = (createdAt: string): boolean => Date.now() - new Date(createdAt).getTime() >= JEDA_ABAIKAN_TANPA_RINCIAN_MS

export async function muatPermintaanTanpaRincian(panels: PanelRekap[]): Promise<PermintaanTanpaRincian[]> {
  const aktif = panels.filter(p => !p.arsip).map(p => p.id)
  const arsip = panels.filter(p => p.arsip).map(p => p.id)
  const kolom = 'id,panel_id,panel_id_arsip,divisi,jenis,created_at'
  const perms: any[] = []
  for (const bagian of potong(aktif)) perms.push(...await semuaHalaman((a, b) => (supabase.from('permintaan') as any).select(kolom).in('panel_id', bagian).order('id', { ascending: true }).range(a, b)))
  for (const bagian of potong(arsip)) perms.push(...await semuaHalaman((a, b) => (supabase.from('permintaan') as any).select(kolom).in('panel_id_arsip', bagian).order('id', { ascending: true }).range(a, b)))
  const calon = perms.filter(p => sudahCukupUmurTanpaRincian(p.created_at))
  if (calon.length === 0) return []
  const punyaItem = new Set<number>()
  for (const bagian of potong(calon.map(p => p.id))) {
    const rows = await semuaHalaman<any>((a, b) => (supabase.from('permintaan_item') as any).select('id,permintaan_id').in('permintaan_id', bagian).order('id', { ascending: true }).range(a, b))
    for (const it of rows) punyaItem.add(it.permintaan_id)
  }
  return calon.filter(p => !punyaItem.has(p.id)).map(p => ({ id: p.id, jenis: p.jenis, divisi: p.divisi, created_at: p.created_at,
    panel_id: p.panel_id ?? p.panel_id_arsip, penyebab: penyebabTanpaRincian(p.created_at) }))
}
