import { supabase } from '../lib/supabase'
import { sesuaikanChecklistKeTipe } from '../lib/panelHelpers'
import { rawScheduleService, pesanLengkapiDilewati } from './rawScheduleService'
import { fetchAllPagedPerPotongan } from '../lib/fetchAllPaged'
import { simpanChecklistSelisih } from '../lib/checklistMerge'
import { amankan, catatWoDibuat } from '../lib/woDilihat'

const logActivity = async (user_name: string, action: string, description: string, extra?: any) => {
  // AUDIT FIX (21 Sep 2026, investigasi "panel hilang dari Raw Schedule") - dulu insert ini gak
  // pernah dicek error-nya (CLAUDE.md A.2). Kalau insert activity_log gagal (RLS/network blip),
  // operasi pemanggil (termasuk cleanup penghapusan raw_schedule/renhar di saveWOWithSplit di
  // bawah) tetap lanjut TANPA jejak log sama sekali - persis gejala yang bikin insiden panel
  // "YD EXPANDER - SIDOARJO 2" susah dilacak (baris raw_schedule hilang total, nol log HAPUS).
  // console.error minimal, BUKAN throw - kegagalan logging gak boleh gagalin operasi utamanya.
  const { error } = await supabase.from('activity_log').insert({
    user_name, action, description,
    module: extra?.module || 'wo',
    halaman: extra?.halaman || 'Manajemen WO',
    proyek: extra?.proyek || '',
    panel: extra?.panel || '',
    wo_number: extra?.wo_number || '',
  })
  if (error) console.error('[workOrderService] gagal catat activity_log:', action, error.message)
}

// GANTI TIPE PANEL (1 Okt 2026, bug kartu "WM.2" nyasar di Vista Pekerja) - SATU titik yang dipakai
// SEMUA jalur update panel existing (savePanels & saveWOWithSplit, dipanggil Manajemen WO & WO
// Digital). Kalau tipe di DB beda dari tipe yang mau disimpan, checklist disesuaikan lewat helper
// bersama sesuaikanChecklistKeTipe (lihat aturan di panelHelpers.ts). Mutasi p.checklist in-place
// sebelum di-update. Tipe gak berubah -> nol efek (gak ada query BOM sama sekali).
// Return: per panel id, perubahan qty akibat ganti tipe {kode, oldQty, newQty} - dipakai untuk
// sinkron jadwal SETELAH panel tersimpan (sinkronJadwalGantiTipe), 3 Okt 2026.
type PerubahanQty = { kode: string; oldQty: number; newQty: number }

// (18 Okt 2026, audit penulisan checklist admin) tulis panel EXISTING. Checklist:
// - tidak dikirim pemanggil -> kolom tidak ditulis (aturan 2 Okt 2026, WO Digital);
// - tipe panel BERUBAH -> ditulis PENUH (checklist memang disusun ulang total oleh sesuaikanChecklistKeTipe);
// - pemanggil mengirim `checklistDasar` (snapshot yang dipakai menyusun checklist) -> cuma SELISIHNYA yang dikirim
//   (simpanChecklistSelisih -> merge_panel_checklist_dalam), progres/foto operator yang masuk selama form
//   terbuka / di jeda baca->tulis tidak tertimpa;
// - selain itu (pemanggil lama tanpa dasar) -> ditulis penuh seperti dulu.
async function tulisPanelExisting(p: any, row: Record<string, any>, tipeBerubah: boolean) {
  const { checklist: _ck, ...tanpaChecklist } = row as any
  const pakaiSelisih = p.checklist !== undefined && !tipeBerubah && p.checklistDasar && typeof p.checklistDasar === 'object'
  const isi = p.checklist === undefined || pakaiSelisih ? tanpaChecklist : row
  const { error } = await supabase.from('panels').update(isi).eq('id', p.id)
  if (error) throw new Error(error.message)
  if (pakaiSelisih) {
    const { error: eCl } = await simpanChecklistSelisih(p.id, p.checklistDasar, p.checklist)
    if (eCl) throw new Error('simpan checklist panel ' + (p.nama || p.id) + ': ' + eCl.message)
  }
}
async function sesuaikanChecklistJikaTipeBerubah(panels: any[], uname: string): Promise<Record<number, PerubahanQty[]>> {
  const hasilPerubahan: Record<number, PerubahanQty[]> = {}
  const ids = panels.filter(p => p.id).map(p => p.id)
  if (ids.length === 0) return hasilPerubahan
  const { data: lama, error } = await supabase.from('panels').select('id,tipe,checklist').in('id', ids)
  if (error) throw new Error('baca tipe panel lama: ' + error.message)
  const tipeLama: Record<string, string> = Object.fromEntries((lama || []).map((r: any) => [String(r.id), r.tipe]))
  // Pemanggil yang TIDAK mengirim checklist (WO Digital/Engineering sejak 2 Okt 2026) -> pakai
  // checklist segar dari DB, bukan salinan saat form dibuka.
  const checklistDb: Record<string, any> = Object.fromEntries((lama || []).map((r: any) => [String(r.id), r.checklist]))
  const berubah = panels.filter(p => p.id && tipeLama[String(p.id)] && tipeLama[String(p.id)] !== p.tipe)
  if (berubah.length === 0) return hasilPerubahan
  const { data: bom, error: bomErr } = await supabase.from('bom_master').select('tipe_panel,kode_komponen').range(0, 4999)
  if (bomErr) throw new Error('baca bom_master: ' + bomErr.message)
  const kodePerTipe: Record<string, Set<string>> = {}
  ;(bom || []).forEach((b: any) => { (kodePerTipe[b.tipe_panel] ||= new Set()).add(b.kode_komponen) })
  for (const p of berubah) {
    const clLama = (p.checklist !== undefined ? p.checklist : checklistDb[String(p.id)]) || {}
    const r = sesuaikanChecklistKeTipe(clLama, p.tipe, kodePerTipe)
    p.checklist = r.checklist
    hasilPerubahan[p.id] = [
      ...[...r.dibuang, ...r.dinolkan].map(k => ({ kode: k, oldQty: Number(clLama[k]?.qty) || 0, newQty: 0 })),
      ...r.ditambah.map(k => ({ kode: k, oldQty: 0, newQty: Number(r.checklist[k]?.qty) || 0 })),
    ].filter(c => c.oldQty !== c.newQty)
    await logActivity(uname, 'GANTI TIPE PANEL',
      `Panel ${p.nama}: tipe ${tipeLama[String(p.id)]} -> ${p.tipe}. Checklist disesuaikan - dibuang (kosong): ${r.dibuang.join(',') || '-'}; ` +
      `qty di-0 (sudah ada progress, data disimpan): ${r.dinolkan.join(',') || '-'}; ditambah: ${r.ditambah.join(',') || '-'}`,
      { panel: p.nama })
  }
  return hasilPerubahan
}

// GANTI TIPE -> JADWAL (3 Okt 2026, "FCS cukup sekali") - kode tipe lama dihapus dari jadwal hari ini
// & ke depan, kode tipe baru dijadwalkan, proses yang belum punya baris dilengkapi. Satu pintu
// sinkronJadwalSetelahUbahQty (panel yang belum di-FCS otomatis dilewati di sana).
// (A1.6) mengembalikan peringatan "lengkapi proses dilewati" (rawScheduleService.pesanLengkapiDilewati) atau null - dikumpulkan
// saveWOWithSplit/savePanels ke peringatanJadwal utk ditampilkan pemanggil.
async function sinkronJadwalGantiTipe(panelId: number, changes: PerubahanQty[] | undefined, uname: string): Promise<string | null> {
  if (!changes || !changes.length) return null
  try {
    const sj = await rawScheduleService.sinkronJadwalSetelahUbahQty(panelId, changes, uname)
    return sj.lengkapiDilewati ? pesanLengkapiDilewati(sj.panelNama || '#' + panelId) : null
  } catch (err: any) {
    throw new Error('Panel tersimpan, tapi sinkron jadwal setelah ganti tipe GAGAL: ' + (err?.message || err) + ' - cek Raw Schedule panel ini.')
  }
}

export const workOrderService = {
  async getAll() {
    // Paginasi eksplisit - Supabase/PostgREST default-nya mentok 1000 baris per request tanpa
    // .range(). Sama kelas bug yang ketemu di renharService/rawScheduleService: kalau work_orders
    // suatu saat tembus 1000 baris, WO di luar 1000 pertama bakal hilang diam2 dari tampilan.
    let all: any[] = []
    let from = 0
    const pageSize = 1000
    while (true) {
      // Embedded panels(*) sengaja dikasih .order() eksplisit juga (bukan cuma work_orders-nya) -
      // tanpa ini urutan array panels per WO gak dijamin konsisten antar-fetch (PostgREST gak
      // ngasih jaminan order default), yang jadi sumber ketidakstabilan tambahan kalau kebetulan
      // ada no_pnl yang duplikat.
      // deleted_at (23 Sep 2026, audit "deleted_at gak difilter") - RecycleBinTab.tsx menyiratkan
      // WO bisa di-soft-delete (baca+restore deleted_at IS NOT NULL), tapi TIDAK ADA jalur UI di
      // app ini yang benar-benar menulis deleted_at ke work_orders (tombol "Hapus" ManajemenWO.tsx
      // pakai is_archived, bukan deleted_at) - defensif aja, konsisten sama ai-agent/index.ts yang
      // sudah filter !w.deleted_at di 2 tempat buat tabel yang sama. 0 dampak ke behavior sekarang
      // (0 baris work_orders yang deleted_at-nya terisi), jaga-jaga kalau jalur soft-delete-nya
      // suatu saat benar-benar diaktifkan.
      const { data, error } = await supabase.from('work_orders').select('*, panels(*)').is('deleted_at', null).or('is_archived.is.null,is_archived.eq.false').order('created_at', { ascending: false }).order('no_pnl', { foreignTable: 'panels', ascending: true }).range(from, from + pageSize - 1)
      if (error) throw new Error(error.message)
      all = all.concat(data ?? [])
      if (!data || data.length < pageSize) break
      from += pageSize
    }
    return all.map(wo => ({
      ...wo,
      panels: Array.isArray(wo.panels) ? wo.panels.map((p: any) => ({
        ...p,
        noPnl: p.no_pnl,
      })) : []
    }))
  },

  async create(payload: any, user_name = 'Admin') {
    const { updated_by, ...safe } = payload
    const uname = updated_by || user_name
    const { data, error } = await supabase.from('work_orders').insert(safe).select().single()
    if (error) throw new Error(error.message)
    await logActivity(uname, 'TAMBAH WO', `Tambah WO ${safe.wo} - ${safe.proyek}`, { wo_number: safe.wo, proyek: safe.proyek })
    return data
  },

  async update(id: number, payload: any, user_name = 'Admin') {
    const { updated_by, ...safe } = payload
    const uname = updated_by || user_name
    const { data, error } = await supabase.from('work_orders').update(safe).eq('id', id).select().single()
    if (error) throw new Error(error.message)
    await logActivity(uname, 'EDIT WO', `Edit WO ${safe.wo} - ${safe.proyek}`, { wo_number: safe.wo, proyek: safe.proyek })
    return data
  },

  // Hapus WO + SEMUA data terkait, FK-safe (EKSTRAK 4 Sep 2026 dari ManajemenWO.tsx, dulu
  // inline di JSX onClick). (remove() polos - delete work_orders tanpa pengecekan - DIHAPUS 12 Des 2026: tidak dipakai, dan
  // melewati semua penolakan; dulu 409 Conflict kalau WO punya data terkait, kasus nyata WO id=139). Tiap step WAJIB lolos cek error dulu
  // (helper `step`, throw kalau gagal) sebelum lanjut ke step berikutnya - kalau ada yang
  // gagal, PROSES BERHENTI TOTAL (gak ada activity_log, gak ada apa pun yang keburu terhapus
  // dianggap sukses), caller dapat pesan jelas tabel mana yang masih megang data terkait.
  // REVISI (12 Okt 2026, tahap C insiden WO 076): dulu hapus tabel per tabel dari browser (dicek tapi TIDAK
  // atomik - gagal di tengah = sebagian sudah terhapus) & ikut menghapus permintaan barang. Sekarang 1 RPC
  // atomik hapus_wo_aman: WO yang masih punya permintaan barang DITOLAK, selain itu semua-atau-tidak,
  // activity_log 'HAPUS WO' ditulis di server. Gagal = THROW (pesan dari server).
  // REVISI (12 Des 2026, migrasi 20261212010000): dokumen gambar WO Digital TIDAK lagi menolak - ikut terhapus, berkas PDF
  // di R2 dibiarkan & URL-nya dicatat di activity_log. Ditolak bila ada permintaan barang, panel yang sudah dikerjakan
  // (definisi tunggal di server: panel_tanda_pekerjaan), WO yang masih punya panel di arsip (panels_archived), ATAU dokumen
  // milik panel yang sekarang ada di WO lain.
  async removeWithDependencies(id: number, user_name = 'Admin', extra?: { halaman?: string }) {
    const { data: woToDelete, error: bacaErr } = await supabase.from('work_orders').select('*').eq('id', id).maybeSingle()
    if (bacaErr) throw new Error('Gagal membaca WO: ' + bacaErr.message)
    const { error } = await supabase.rpc('hapus_wo_aman' as any, { p_wo_id: id, p_user: user_name, p_halaman: extra?.halaman ?? null } as any)
    if (error) throw new Error(error.message || 'Gagal menghapus WO')
    return woToDelete
  },

  // ── HAPUS PANEL AMAN (10 Okt 2026, insiden WO 076 panel 521) ─────────────────────────────────────────────
  // Dampak bila panel dihapus (utk konfirmasi di form SEBELUM simpan): jadwal, rencana harian, progres,
  // permintaan barang. Panel ber-permintaan TIDAK BOLEH dihapus (keputusan user) - RPC menolak juga.
  async cekDampakHapusPanel(panelIds: number[]): Promise<{ id: number; nama: string; jadwal: number; tanggalTerisi: number; renhar: number; komponenBerprogres: number; permintaan: number }[]> {
    if (!panelIds.length) return []
    // (18 Okt 2026, audit K5) dulu .range(0, 9999) - server tetap memotong di 1000 baris (terbukti live), renhar
    // 1 WO sudah 693 baris (WO 184). Sekarang semua halaman, urut stabil, per potongan 200 panel.
    const baca = (label: string, buat: (bagian: number[], from: number, to: number) => any) =>
      fetchAllPagedPerPotongan(panelIds, buat).then(
        (data) => ({ data }),
        (e: any) => { throw new Error('Gagal membaca dampak hapus panel (' + label + '): ' + (e?.message || e)) })
    const [pn, raw, rh, perm] = await Promise.all([
      baca('panels', (b, from, to) => supabase.from('panels').select('id,nama,checklist').in('id', b).order('id').range(from, to)),
      baca('raw_schedule', (b, from, to) => supabase.from('raw_schedule').select('panel_id,schedule,busbar_schedule').in('panel_id', b).order('id').range(from, to)),
      baca('renhar', (b, from, to) => supabase.from('renhar').select('panel_id').in('panel_id', b).order('id').range(from, to)),
      baca('permintaan', (b, from, to) => supabase.from('permintaan').select('panel_id').in('panel_id', b).order('id').range(from, to)),
    ])
    return (pn.data || []).map((p: any) => {
      const rows = (raw.data || []).filter((r: any) => r.panel_id === p.id)
      const tgl = new Set<string>()
      rows.forEach((r: any) => {
        Object.entries(r.schedule || {}).forEach(([d, es]: any) => { if ((es || []).length) tgl.add(d) })
        Object.entries(r.busbar_schedule || {}).forEach(([d, es]: any) => { if ((es || []).length) tgl.add(d) })
      })
      const komponenBerprogres = Object.values(p.checklist || {}).filter((v: any) => Object.values(v?.progress || {}).some((x: any) => Number(x) > 0)).length
      return { id: p.id, nama: String(p.nama || '').trim(), jadwal: rows.length, tanggalTerisi: tgl.size,
        renhar: (rh.data || []).filter((r: any) => r.panel_id === p.id).length, komponenBerprogres,
        permintaan: (perm.data || []).filter((r: any) => r.panel_id === p.id).length }
    })
  },

  // Hapus panel + data turunannya lewat RPC hapus_panel_aman (1 transaksi, semua-atau-tidak, menolak panel
  // ber-permintaan & - sejak 12 Des 2026 - panel yang sudah dikerjakan). Gagal = THROW (pemanggil berhenti, tidak ada yang terhapus).
  async hapusPanelAman(panelIds: number[], uname: string, wo?: string, proyek?: string) {
    if (!panelIds.length) return null
    const { data, error } = await supabase.rpc('hapus_panel_aman' as any, { p_panel_ids: panelIds, p_user: uname, p_wo: wo ?? null, p_proyek: proyek ?? null } as any)
    if (error) throw new Error(error.message || 'Gagal menghapus panel')
    return data
  },

  // Panel yang SUDAH DIKERJAKAN (12 Des 2026) - RPC baca-saja cek_tanda_pekerjaan_panel memakai definisi yang SAMA dgn penolakan
  // hapus_panel_aman / hapus_wo_aman di server (panel_tanda_pekerjaan): timer kerja, progres komponen (progress / qtyProses > 0,
  // termasuk BUSBAR), pasang komponen, nameplate/yellowmark/warehouse/QS, QC/packing (termasuk packing_done_at), riwayat simpan progres. Per potongan 200 id (hasil <= 200 baris,
  // jauh di bawah batas 1000 baris). Gagal = THROW.
  async cekTandaPekerjaanPanel(panelIds: number[]): Promise<{ panel_id: number; nama: string; tanda: string[] }[]> {
    const hasil: { panel_id: number; nama: string; tanda: string[] }[] = []
    for (let i = 0; i < panelIds.length; i += 200) {
      const { data, error } = await supabase.rpc('cek_tanda_pekerjaan_panel' as never, { p_panel_ids: panelIds.slice(i, i + 200) } as never)
      if (error) throw new Error('Gagal memeriksa pekerjaan panel: ' + error.message)
      hasil.push(...((data as unknown as { panel_id: number; nama: string; tanda: string[] }[] | null) || []))
    }
    return hasil
  },

  // Panel existing WO yang AKAN dihapus bila form disimpan (tidak ada di form) - logika SAMA dgn savePanels &
  // saveWOWithSplit, dipakai form utk konfirmasi sebelum simpan.
  async panelAkanDihapus(woId: number, idDiForm: number[]): Promise<number[]> {
    const { data, error } = await supabase.from('panels').select('id').eq('wo_id', woId)
    if (error) throw new Error('Gagal membaca panel WO: ' + error.message)
    const keep = new Set(idDiForm)
    return (data || []).map((p: any) => p.id).filter((id: number) => !keep.has(id))
  },

  // (A1.6) mengembalikan { peringatanJadwal } (lengkapi proses dilewati saat ganti tipe) - pemanggil boleh mengabaikan.
  async savePanels(woId: number, panels: any[], uname = 'Admin'): Promise<{ peringatanJadwal: string[] }> {
    const peringatanJadwal: string[] = []
    const { data: existingRows, error: existingErr } = await supabase.from('panels').select('id').eq('wo_id', woId)
    if (existingErr) throw new Error('Gagal membaca panel WO: ' + existingErr.message)
    const existingIds = new Set((existingRows || []).map((p: any) => p.id))

    const withId = panels.filter(p => p.id && existingIds.has(p.id))
    const withoutId = panels.filter(p => !p.id || !existingIds.has(p.id))
    const keepIds = new Set(withId.map(p => p.id))
    const idsToDelete = [...existingIds].filter(id => !keepIds.has(id))

    if (idsToDelete.length > 0) {
      // (10 Okt 2026) dulu delete panels polos tanpa cek & tanpa data turunan -> sekarang RPC atomik.
      await this.hapusPanelAman(idsToDelete, uname)
    }

    const perubahanTipe = await sesuaikanChecklistJikaTipeBerubah(withId, uname)
    for (const p of withId) {
      await tulisPanelExisting(p, {
        no_pnl: p.noPnl || p.no_pnl || 1,
        nama: p.nama,
        tipe: p.tipe,
        qty: p.qty || 1,
        // FIX (2 Okt 2026, insiden WO 069 CLS FONTAINE): checklist panel EXISTING cuma ditulis kalau
        // pemanggil mengirimnya. WO Digital (Engineering) sengaja tidak mengirim -> progress operator
        // yang tersimpan selama form terbuka tidak tertimpa salinan lama. (18 Okt 2026) lihat tulisPanelExisting.
        ...(p.checklist !== undefined ? { checklist: p.checklist } : {}),
        catatan: p.catatan || "",
        tingkat_kesulitan: p.tingkatKesulitan || p.tingkat_kesulitan || "EASY",
        jumlah_cell: p.jumlahCell ?? p.jumlah_cell ?? 0,
      }, p.id in perubahanTipe)
      const pj = await sinkronJadwalGantiTipe(p.id, perubahanTipe[p.id], uname); if (pj) peringatanJadwal.push(pj)
    }

    if (withoutId.length > 0) {
      const rows = withoutId.map(p => ({
        wo_id: woId,
        no_pnl: p.noPnl || p.no_pnl || 1,
        nama: p.nama,
        tipe: p.tipe,
        qty: p.qty || 1,
        checklist: p.checklist || {},
        catatan: p.catatan || "",
        tingkat_kesulitan: p.tingkatKesulitan || p.tingkat_kesulitan || "EASY",
        jumlah_cell: p.jumlahCell ?? p.jumlah_cell ?? 0,
      }))
      const { error } = await supabase.from('panels').insert(rows)
      if (error) throw new Error(error.message)
    }
    return { peringatanJadwal }
  },

  async findOrCreateSiblingWO(wo: string, proyek: string, target: string, uname = 'Admin') {
    const { data: existing } = await supabase.from('work_orders')
      .select('id').eq('wo', wo).eq('proyek', proyek).eq('target', target).limit(1)
    if (existing && existing.length > 0) return existing[0].id
    const { data, error } = await supabase.from('work_orders')
      .insert({ wo, proyek, target }).select().single()
    if (error) throw new Error(error.message)
    await logActivity(uname, 'TAMBAH WO', `Tambah WO ${wo} - ${proyek} (split tanggal ${target})`, { wo_number: wo, proyek })
    // Penanda Manajemen WO (23 Okt 2026): record pecahan split TIDAK ditandai BARU/REVISI (lib/woDilihat)
    await amankan(() => catatWoDibuat(supabase, data.id, uname, true))
    return data.id
  },

  async saveWOWithSplit(
    editWoId: number,
    wo: string,
    proyek: string,
    mainTarget: string,
    groupedPanels: { tanggal: string; panels: any[] }[],
    uname = 'Admin'
  ): Promise<{ peringatanJadwal: string[] }> {
    const peringatanJadwal: string[] = [] // (A1.6) lihat savePanels
    const { data: existingRows, error: existingErr } = await supabase.from('panels').select('id').eq('wo_id', editWoId)
    if (existingErr) throw new Error('Gagal membaca panel WO: ' + existingErr.message)
    const existingIds = new Set((existingRows || []).map((p: any) => p.id))

    const allIncomingIds = new Set<number>()
    groupedPanels.forEach(g => g.panels.forEach((p: any) => { if (p.id) allIncomingIds.add(p.id) }))

    const idsToDelete = [...existingIds].filter(id => !allIncomingIds.has(id))
    if (idsToDelete.length > 0) {
      // AUDIT FIX (21 Sep 2026) - dulu penghapusan di blok ini SAMA SEKALI gak tercatat activity_log
      // sendiri (cuma nebeng di balik 1 baris log umum "EDIT WO" yang ditulis pemanggil, kalau
      // ditulis) - kalau panel yang MASIH HIDUP kebetulan gak ke-include di groupedPanels (bug UI/
      // snapshot form yang stale, dsb), baris raw_schedule/renhar/dst-nya ikut kehapus TANPA jejak
      // sama sekali. Ambil nama panel dulu SEBELUM dihapus, log eksplisit sesudahnya - supaya
      // insiden serupa "panel hilang dari Raw Schedule" ke depan langsung ketahuan dari Activity Log,
      // gak perlu investigasi manual lintas tabel lagi.
      // INSIDEN 10 Okt 2026 (WO 076 panel 521): dulu di sini renhar/raw_schedule/fcs_timer_kerja/
      // progress_checkpoint_log/kendala dihapus LEBIH DULU tanpa cek hasil, baru panels - DELETE panels ditolak FK
      // permintaan -> panel tetap hidup tapi jadwal & riwayat timernya hilang. Sekarang 1 RPC atomik
      // (hapus_panel_aman): semua-atau-tidak, menolak panel ber-permintaan, log 'HAPUS PANEL (EDIT WO)' di server.
      // Gagal = THROW sebelum panel lain diubah (pemanggil menampilkan pesannya).
      await this.hapusPanelAman(idsToDelete, uname, wo, proyek)
    }

    // Cache no_pnl max per WO tujuan - panel baru (belum punya id) bisa ke-route ke WO lain
    // (findOrCreateSiblingWO, saat tanggal panel match wo+proyek+target WO yang sudah ada).
    // noPnl yang dihitung di client (buildNp) itu berdasarkan state WO yang lagi diedit, BUKAN
    // WO tujuan sebenarnya - kalau dipercaya mentah-mentah, panel baru bisa nabrak no_pnl yang
    // sudah dipakai WO tujuan (root cause bug nomor panel dobel di WO 042/CIMORY CITEUREUP).
    const maxNoPnlCache: Record<number, number> = {}
    const nextNoPnl = async (targetWoId: number) => {
      if (maxNoPnlCache[targetWoId] === undefined) {
        const { data: rows } = await supabase.from('panels').select('no_pnl').eq('wo_id', targetWoId)
        maxNoPnlCache[targetWoId] = (rows || []).reduce((max, r: any) => Math.max(max, Number(r.no_pnl) || 0), 0)
      }
      maxNoPnlCache[targetWoId] += 1
      return maxNoPnlCache[targetWoId]
    }

    const perubahanTipe = await sesuaikanChecklistJikaTipeBerubah(groupedPanels.flatMap(g => g.panels), uname)
    for (const g of groupedPanels) {
      let targetWoId = editWoId
      if (g.tanggal && g.tanggal !== mainTarget) {
        targetWoId = await this.findOrCreateSiblingWO(wo, proyek, g.tanggal, uname)
      }
      for (const p of g.panels) {
        const noPnl = p.id ? (p.noPnl || p.no_pnl || 1) : await nextNoPnl(targetWoId)
        const row = {
          wo_id: targetWoId,
          no_pnl: noPnl,
          nama: p.nama,
          tipe: p.tipe,
          qty: p.qty || 1,
          checklist: p.checklist || {},
          catatan: p.catatan || "",
          tingkat_kesulitan: p.tingkatKesulitan || p.tingkat_kesulitan || "EASY",
          jumlah_cell: p.jumlahCell ?? p.jumlah_cell ?? 0,
        }
        if (p.id) {
          // Panel existing tanpa checklist dari pemanggil -> kolom checklist TIDAK ditulis; dgn checklistDasar ->
          // cuma selisihnya (lihat tulisPanelExisting).
          await tulisPanelExisting(p, row, p.id in perubahanTipe)
          const pj = await sinkronJadwalGantiTipe(p.id, perubahanTipe[p.id], uname); if (pj) peringatanJadwal.push(pj)
          // FIX (5 Agu 2026): raw_schedule/renhar/fcs_schedule nyimpen wo_id-nya SENDIRI, cache
          // terpisah dari panels.wo_id di atas (panel_id-nya sendiri gak pernah berubah, cuma
          // wo_id yang barusan di-update). Dulu cache ini gak pernah ikut disinkronkan pas panel
          // pindah ke WO sibling (kena split tanggal pengiriman) - bikin baris-baris ini "orphan"
          // (nyantol ke wo_id lama, gak ketemu lagi dari WO yang sekarang beneran punya panelnya),
          // dan kalau WO lama itu belakangan kehabisan panel sama sekali, cleanup di bawah
          // (sisaPanel.length===0) malah ikut MENGHAPUS baris-baris orphan itu karena masih
          // ke-filter wo_id lama - padahal secara logis udah "milik" WO sibling yang baru.
          // Sinkronisasi ini CUMA nyentuh kolom wo_id - schedule/komponen/pekerja/tanggal dkk
          // di 3 tabel ini SAMA SEKALI gak disentuh.
          // AUDIT FIX (5 Agu 2026): dulu 3 query ini gak dicek error-nya sama sekali (beda dari
          // panels.update() tepat di atas yang throw kalau gagal) - kalau salah satu gagal
          // (network blip dll), bug orphan yang baru diperbaiki bisa balik lagi diam-diam tanpa
          // ada tanda apapun. Sekarang konsisten sama pola panels.update() di atas - throw kalau
          // ada yang gagal, biar kelihatan jelas bukan silent-fail lagi.
          // AUDIT FIX (5 Agu 2026): sinkronisasi cuma perlu jalan kalau panel ini BENERAN pindah
          // WO (targetWoId beda dari editWoId) - sebelumnya jalan tanpa syarat buat SETIAP panel
          // existing tiap kali save, termasuk yang gak pindah sama sekali (3 query mubazir per
          // panel per save).
          if (targetWoId !== editWoId) {
            const { error: rawErr } = await supabase.from('raw_schedule').update({ wo_id: targetWoId }).eq('panel_id', p.id)
            if (rawErr) throw new Error('Gagal sinkron wo_id raw_schedule panel ' + p.id + ': ' + rawErr.message)
            const { error: renharErr } = await supabase.from('renhar').update({ wo_id: targetWoId }).eq('panel_id', p.id)
            if (renharErr) throw new Error('Gagal sinkron wo_id renhar panel ' + p.id + ': ' + renharErr.message)
            // fcs_schedule sync step DIHAPUS (20 Sep 2026, retirement Fase 1) - tabel sudah kosong & di-drop
            // BUG FIX (14 Sep 2026) - insiden nyata: WO 000/CJI & WO 065/JCI YD EXPANDER displit,
            // panel pindah ke WO sibling BERES, tapi `permintaan` (Permintaan Barang BBMB/BBMU)
            // gak pernah ikut disinkronkan di sini - PERSIS kelas bug yang sama kayak raw_schedule/
            // renhar/fcs_schedule di atas (root cause fix 5 Agu 2026), cuma permintaan ketinggalan
            // gak dimasukkan waktu itu. Akibatnya riwayat Permintaan Barang panel yang pindah tetap
            // "nempel" ke wo_id LAMA - begitu WO lama itu (sekarang kosong-panel) dihapus manual
            // lewat removeWithDependencies() (yang HAPUS BLAK-BLAKAN by wo_id, gak ada pengecekan
            // panel-masih-hidup kayak cekYatimPiatu di bawah), permintaan+permintaan_item panel yang
            // sebenarnya MASIH HIDUP di WO baru ikut kehapus permanen. fcs_tracking_komponen juga
            // ditambahkan sekalian (kena kelas bug sama persis, FK asli ke work_orders + punya
            // panel_id - kebetulan lagi kosong isinya pas insiden ini jadi belum ketauan dampaknya).
            const { error: permErr } = await supabase.from('permintaan').update({ wo_id: targetWoId }).eq('panel_id', p.id)
            if (permErr) throw new Error('Gagal sinkron wo_id permintaan panel ' + p.id + ': ' + permErr.message)
            const { error: ftkErr } = await supabase.from('fcs_tracking_komponen').update({ wo_id: targetWoId }).eq('panel_id', p.id)
            if (ftkErr) throw new Error('Gagal sinkron wo_id fcs_tracking_komponen panel ' + p.id + ': ' + ftkErr.message)
            // BUG FIX (12 Okt 2026, insiden WO 076 panel 521) - dokumen gambar WO Digital (work_instructions,
            // FK wo_id ON DELETE CASCADE) tidak ikut dipindah -> WO lama yang jadi kosong dihapus otomatis di bawah
            // -> gambar + semua revisinya ikut terhapus permanen. Sekarang ikut pindah ke WO sibling.
            const { error: wiErr } = await supabase.from('work_instructions' as any).update({ wo_id: targetWoId }).eq('panel_id', p.id)
            if (wiErr) throw new Error('Gagal sinkron wo_id dokumen gambar panel ' + p.id + ': ' + wiErr.message)
          }
        } else {
          const { error } = await supabase.from('panels').insert(row)
          if (error) throw new Error(error.message)
        }
      }
    }

    const { data: sisaPanel, error: sisaErr } = await supabase.from('panels').select('id').eq('wo_id', editWoId).limit(1)
    if (sisaErr) throw new Error('Gagal membaca sisa panel WO: ' + sisaErr.message)
    if (!sisaPanel || sisaPanel.length === 0) {
      // FIX (5 Agu 2026): dulu delete polos by wo_id=editWoId di sini - kalau ada baris
      // raw_schedule/renhar/fcs_schedule yang somehow MASIH ke-tag wo_id lama ini (harusnya udah
      // gak mungkin lagi berkat sinkronisasi wo_id di atas, tapi ini pengaman TAMBAHAN/belt-and-
      // suspenders buat gap yang belum ketauan) PADAHAL panel_id-nya MASIH ADA & aktif (baru
      // dipindah ke WO lain, misal kena split berantai 2x nyaris bersamaan), baris itu HARUS
      // TETAP UTUH - itu tandanya ada gap sinkronisasi, bukan berarti barisnya beneran yatim
      // piatu. Root cause insiden nyata (SWP-01 + 10 panel CIMORY CITEUREUP kehilangan total
      // raw_schedule pas split berantai 2x dalam 44 detik). Sekarang cuma hapus baris yang
      // panel_id-nya BENERAN gak ada lagi di tabel panels (yatim piatu murni, panelnya sendiri
      // udah kehapus dari jalur idsToDelete di atas).
      const cekYatimPiatu = async (table: string, beforeDelete?: (ids: number[]) => Promise<void>) => {
        const { data: candidates, error: candErr } = await supabase.from(table as any).select('id,panel_id').eq('wo_id', editWoId)
        if (candErr) throw new Error('Gagal membaca ' + table + ' WO ' + editWoId + ': ' + candErr.message)
        if (!candidates || candidates.length === 0) return
        const panelIds = [...new Set(candidates.map((r: any) => r.panel_id).filter(Boolean))]
        let masihHidup = new Set<number>()
        if (panelIds.length > 0) {
          const { data: alive, error: aliveErr } = await supabase.from('panels').select('id').in('id', panelIds)
          if (aliveErr) throw new Error('Gagal membaca panel aktif: ' + aliveErr.message)
          masihHidup = new Set((alive || []).map((p: any) => p.id))
        }
        const idsAmanDihapus = candidates.filter((r: any) => !r.panel_id || !masihHidup.has(r.panel_id)).map((r: any) => r.id)
        if (idsAmanDihapus.length > 0) {
          if (beforeDelete) await beforeDelete(idsAmanDihapus)
          const { error: cleanupErr } = await supabase.from(table as any).delete().in('id', idsAmanDihapus)
          if (cleanupErr) throw new Error('Gagal cleanup ' + table + ' yatim piatu WO ' + editWoId + ': ' + cleanupErr.message)
          // AUDIT FIX (21 Sep 2026) - sama alasannya dengan blok idsToDelete di atas: cleanup
          // "yatim piatu" ini dulu gak pernah tercatat sendiri di activity_log, cuma nebeng di
          // balik "EDIT WO". Log eksplisit per tabel + panel_id yang kena, supaya kalau suatu saat
          // logika "masihHidup" ini salah anggap panel yang beneran masih aktif sebagai yatim
          // piatu (race/gap yang belum ketauan), ada jejak jelas buat investigasi - bukan cuma
          // baris hilang tanpa penjelasan seperti insiden YD EXPANDER - SIDOARJO 2.
          const panelIdsKena = [...new Set(candidates.filter((r: any) => idsAmanDihapus.includes(r.id)).map((r: any) => r.panel_id).filter(Boolean))]
          await logActivity(uname, 'HAPUS ' + table.toUpperCase() + ' (YATIM PIATU)',
            `Cleanup ${idsAmanDihapus.length} baris ${table} yatim piatu WO id ${editWoId} (${wo} - ${proyek}) - panel_id terkait: ${panelIdsKena.join(', ') || '-'}`,
            { proyek, wo_number: wo })
        }
      }
      await cekYatimPiatu('renhar')
      await cekYatimPiatu('raw_schedule')
      // PENGAMAN (12 Okt 2026, insiden WO 076): WO yang masih punya dokumen gambar WO Digital (mis. gambar milik
      // panel yang sudah dihapus - panel_id-nya jadi NULL) TIDAK dihapus otomatis - hapus WO = cascade hapus
      // gambar + revisinya. WO kosong dibiarkan; admin bisa menghapusnya sendiri bila memang tidak dipakai.
      const { count: jmlGambar, error: wiCekErr } = await supabase.from('work_instructions' as any).select('id', { count: 'exact', head: true }).eq('wo_id', editWoId)
      if (wiCekErr) throw new Error('Gagal membaca dokumen gambar WO ' + editWoId + ': ' + wiCekErr.message)
      if ((jmlGambar || 0) > 0) {
        console.warn('[saveWOWithSplit] WO kosong id=' + editWoId + ' TIDAK dihapus otomatis: masih punya ' + jmlGambar + ' dokumen gambar.')
        await logActivity(uname, 'WO KOSONG DIPERTAHANKAN', `WO ${wo} - ${proyek} (id ${editWoId}) tidak lagi punya panel tapi TIDAK dihapus otomatis karena masih punya ${jmlGambar} dokumen gambar WO Digital.`, { proyek, wo_number: wo })
        return { peringatanJadwal } // (A1.7) WO kosong dipertahankan - tetap kembalikan nilai yang diharapkan pemanggil (dulu return kosong -> TypeError di Edit WO)
      }
      // cekYatimPiatu('fcs_schedule') DIHAPUS (20 Sep 2026, retirement Fase 1) - tabel sudah kosong & di-drop
      // BUG FIX (29 Agu 2026): fcs_tracking_komponen & permintaan punya FK constraint ASLI ke
      // work_orders.id (beda dari fcs_schedule yang cuma konvensi kolom tanpa FK sungguhan) tapi
      // dulu SAMA SEKALI gak pernah dibersihkan di sini - itu akar kenapa delete work_orders di
      // bawah bisa 409 diam-diam (kasus nyata: WO id=139/permintaan). Pakai cekYatimPiatu yang
      // SAMA (bukan delete polos by wo_id) - alasannya SAMA PERSIS kenapa renhar/raw_schedule/
      // fcs_schedule pakai orphan-check: panel yang cuma PINDAH ke WO sibling (bukan dihapus)
      // harus tetap punya row permintaan/fcs_tracking_komponen-nya utuh, jangan ikut kehapus
      // cuma karena wo_id-nya masih nyantol ke editWoId (kelas bug yang sama persis dengan
      // insiden CIMORY CITEUREUP yang dijelaskan di komentar atas).
      // REVISI (12 Okt 2026, keputusan user: permintaan barang TIDAK BOLEH dihapus) - dulu di sini permintaan +
      // permintaan_item milik panel yang sudah tidak ada ikut dihapus (cekYatimPiatu) supaya WO kosong bisa dihapus.
      // Sekarang WO kosong yang masih punya permintaan (termasuk milik panel arsip) DIPERTAHANKAN, permintaan utuh.
      const { count: jmlPerm, error: permCekErr } = await supabase.from('permintaan').select('id', { count: 'exact', head: true }).eq('wo_id', editWoId)
      if (permCekErr) throw new Error('Gagal membaca permintaan barang WO ' + editWoId + ': ' + permCekErr.message)
      if ((jmlPerm || 0) > 0) {
        console.warn('[saveWOWithSplit] WO kosong id=' + editWoId + ' TIDAK dihapus otomatis: masih punya ' + jmlPerm + ' permintaan barang.')
        await logActivity(uname, 'WO KOSONG DIPERTAHANKAN', `WO ${wo} - ${proyek} (id ${editWoId}) tidak lagi punya panel tapi TIDAK dihapus otomatis karena masih punya ${jmlPerm} permintaan barang.`, { proyek, wo_number: wo })
        return { peringatanJadwal } // (A1.7) WO kosong dipertahankan - tetap kembalikan nilai yang diharapkan pemanggil (dulu return kosong -> TypeError di Edit WO)
      }
      await cekYatimPiatu('fcs_tracking_komponen')
      const { error: delWoErr } = await supabase.from('work_orders').delete().eq('id', editWoId)
      if (delWoErr) {
        // BUG FIX (29 Agu 2026): dulu hasil delete ini gak pernah dicek - kalau gagal (masih ada
        // FK dari tabel yang belum ke-cover cleanup di atas), WO kosong itu diam-diam tetap hidup
        // dengan 0 panel (akar Bug "WO deadline lama masih muncul"). Sekarang minimal ke-log jelas
        // ke console biar ketauan ada gap baru yang perlu ditambahkan ke cleanup di atas - TIDAK
        // throw di sini supaya sisa proses save panel (yang sudah berhasil semua di atas) tetap
        // dianggap sukses, cuma auto-delete WO kosongnya yang gagal.
        console.error('[saveWOWithSplit] Gagal auto-delete WO kosong id=' + editWoId + ': ' + delWoErr.message + ' - kemungkinan masih ada tabel lain yang FK ke work_orders belum ke-cover cleanup di atas.')
      }
    }
    return { peringatanJadwal }
  }
}
