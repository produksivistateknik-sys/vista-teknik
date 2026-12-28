import { supabase } from '../lib/supabase'
import { getLocalDateStr } from '../lib/dateHelpers'
import { hapusKodeDariScheduleMulai, hapusKodeDariRenhar, tambahSisaKeSelAda, type JadwalSisa } from '../lib/jadwalQtyHelpers'
import { PROSES_TANPA_MAPPING_KOMPONEN } from '../lib/panelHelpers'
import type { Json } from '../types/supabase-generated'
import { generateAndSaveToRawSchedule, PESAN_GAGAL_MUAT_TANDA } from './fcsService'
import { bacaKomponenDikecualikan } from '../lib/muatKodeDikecualikan'
import { bangunPetaDikecualikan, type PetaDikecualikan } from '../lib/kodeDikecualikan'
import { fetchAllPagedPerPotongan } from '../lib/fetchAllPaged'

// STATUS FCS PER RECORD WO (12 Nov 2026, keputusan user - opsi 2): panel yang ditambahkan ke WO yang sudah di-FCS
// TIDAK lagi dijadwalkan otomatis saat Simpan Edit WO (Manajemen WO & WO Digital); panel itu menunggu planner
// menjalankan ⏱ FCS. Satu sumber deteksi untuk pesan simpan, penanda kartu WO, dan centang bawaan modal FCS:
// panel "sudah di-FCS" = punya minimal 1 baris raw_schedule (aktif MAUPUN terhapus - sama dgn panelSudahDiFcs).
// sudahFcs = record WO itu sudah punya minimal 1 panel ber-jadwal; belum = panel aktif yang belum punya baris.
export type PanelBelumFcs = { id: number; nama: string }
export type StatusFcsWo = { sudahFcs: boolean; belum: PanelBelumFcs[] }
export function pesanPanelBelumFcs(nama: string[]): string {
  return 'Panel BELUM dijadwalkan di Raw Schedule (WO ini sudah pernah di-FCS): ' + nama.join(', ')
    + '\n\nPlanner perlu menjalankan ⏱ FCS untuk panel ini di Manajemen WO (panel yang belum di-FCS sudah dicentang otomatis).'
}

// (A1.6, 28 Des 2026) PESAN ke layar utk sinkron qty yang terkena tanda "tidak diperlukan" gagal dibaca. Jalur pemulihan yang
// disebut HANYA yang memang ada: Manajemen WO -> tombol "⏱ FCS" (modal "Generate ke Raw Schedule"; panel yang sudah punya jadwal ->
// konfirmasi "Generate ulang" = komponen yang sudah pernah dijadwalkan dilewati, proses tanpa baris dibuat) dan modal sel Raw Schedule
// (klik sel -> tambah/hapus WP & komponen).
// Efek tambahan "Generate ulang" (A1.7, temuan bug-detector A1.6): generator paksa tanpa mode lengkapi.
// (A1.8, M1) modal FCS membuka dgn SEMUA panel tercentang (ManajemenWO, setQuickGenSelectedPanelIds) -> pesan menyuruh tekan "Kosongkan"
// dulu; template hanya mengisi bila tipe panel punya template.
// (A1.9, teks saja) centang bawaan bisa = panel belum FCS saja -> keterangan "semua tercentang" dihapus; template = yang dipilih pada
// dropdown panel (tipeTemplatePerPanel || tipe); modal sel menulis SATU proses & SATU tanggal -> ulangi per proses; WP sudah ada -> ✏️ Edit.
const EFEK_FCS_ULANG = 'Efek tambahan pada panel yang dicentang: komponen yang sengaja dihapus planner dari jadwal dapat dijadwalkan lagi, dan baris BUSBAR/QC TEST/PACKING yang masih kosong ikut terisi lewat template (per hari template) bila "Tata dengan template WP" dicentang (bawaan) DAN ada template yang dipilih pada dropdown panel itu.'
const LANGKAH_FCS = (panelNama: string) => 'Manajemen WO -> tombol ⏱ FCS pada WO panel ini -> tekan "Kosongkan" -> centang HANYA panel ' + panelNama + ' -> Generate -> setujui "Generate ulang" (komponen yang sudah pernah dijadwalkan tidak diubah).'
export function pesanLengkapiDilewati(panelNama: string): string {
  return '⚠ PERINGATAN - proses baru panel ' + panelNama + ' BELUM dibuat: tanda "tidak diperlukan" gagal dibaca, jadi langkah melengkapi proses yang belum punya baris jadwal DILEWATI. Perubahan turun/jadi 0 sudah disinkron ke jadwal.'
    + '\n\nCara melengkapi: ' + LANGKAH_FCS(panelNama) + '\n' + EFEK_FCS_ULANG
}
// (A1.7) nama panel (bukan id); "qty" sekali; ⏱ FCS HANYA utk kode 0 -> n yang belum pernah terjadwal (+ efek tambahannya); kode lain
// (turun/naik, entri hasil pecahan, sudah terjadwal di tanggal lain) diperiksa manual - modal sel tidak bisa mengubah qty per sel.
export function pesanSinkronTandaBerhenti(changes: { kode: string; oldQty: number; newQty: number }[], panelNama: string): string {
  const dariNol = changes.filter(c => (Number(c.oldQty) || 0) <= 0 && c.newQty > 0).map(c => c.kode)
  const lain = changes.filter(c => !dariNol.includes(c.kode)).map(c => c.kode)
  return PESAN_GAGAL_MUAT_TANDA
    + '\n\nPanel ' + panelNama + ': perubahan qty SUDAH tersimpan, tetapi jadwal BELUM disinkron sama sekali (tidak ada perubahan jadwal):'
    + '\n' + changes.map(c => '- ' + c.kode + ': ' + c.oldQty + ' -> ' + c.newQty).join('\n')
    + '\n\nCara memulihkan setelah koneksi pulih:'
    + (dariNol.length ? '\n• ' + dariNol.join(', ') + ' (naik dari 0) - HANYA bila belum pernah terjadwal. Jalan yang efeknya paling kecil: Raw Schedule -> klik sel panel ' + panelNama + ' pada proses & tanggal yang diinginkan -> tambah komponen tsb (bisa bila baris proses itu sudah ada; bila WP-nya sudah ada di sel, tambahkan kode lewat "✏️ Edit" pada entri itu, bukan tombol WP). Modal sel hanya menulis SATU proses dan SATU tanggal - ulangi untuk SETIAP proses yang relevan bagi kode itu. Alternatif (lebih luas, juga membuat baris proses yang belum ada): ' + LANGKAH_FCS(panelNama) + ' ' + EFEK_FCS_ULANG + ' Dengan template, kode yang naik dari 0 juga ditaruh menurut hari template sehingga kapasitas bisa bentrok.' : '')
    + (lain.length ? '\n• ' + lain.join(', ') + ' - periksa dan sesuaikan manual di Raw Schedule (termasuk entri hasil pecahan dan kode yang sudah terjadwal di tanggal lain). Modal sel hanya bisa menambah/menghapus komponen, tidak mengubah qty per sel.' : '')
    + '\n• Menyimpan ulang angka yang sama tidak menyinkronkan apa pun.'
}

const logActivity = async (user_name: string, action: string, description: string, extra?: any) => {
  await supabase.from('activity_log').insert({
    user_name, action, description,
    module: extra?.module || 'raw',
    halaman: extra?.halaman || 'Raw Schedule',
    proyek: extra?.proyek || '',
    panel: extra?.panel || '',
    wo_number: extra?.wo_number || '',
  })
}

export const rawScheduleService = {
  async getAll() {
    // Sama kayak renharService.getAll() - Supabase/PostgREST default-nya mentok 1000 baris
    // tanpa .range() eksplisit. raw_schedule juga udah lama tembus 1000+ baris (raw_id udah
    // sampai 4000-an), jadi tanpa paginasi ini row2 di luar 1000 pertama gak pernah masuk ke
    // rawList sama sekali - bisa bikin gejala yang sama kayak bug renhar (data hilang dari
    // tampilan meski benar di database) buat panel/WP yang row-nya kepotong.
    let all: any[] = []
    let from = 0
    const pageSize = 1000
    while (true) {
      // deleted_at (23 Sep 2026, audit "deleted_at gak difilter") - defensif, sama alasan
      // work_orders di workOrderService.ts (RecycleBinTab.tsx menyiratkan raw_schedule bisa
      // di-soft-delete, tapi TIDAK ADA jalur UI yang benar-benar menulis deleted_at ke tabel ini
      // saat ini - 0 dampak sekarang, jaga-jaga kalau jalurnya suatu saat diaktifkan).
      const { data, error } = await supabase.from('raw_schedule').select('*').is('deleted_at', null).order('created_at', { ascending: true }).range(from, from + pageSize - 1)
      if (error) throw new Error(error.message)
      all = all.concat(data ?? [])
      if (!data || data.length < pageSize) break
      from += pageSize
    }
    return all
  },

  async create(payload: any, user_name = 'Admin') {
    const { updated_by, ...safe } = payload
    const uname = updated_by || user_name
    const { data, error } = await supabase.from('raw_schedule').insert(safe).select().single()
    if (error) throw new Error(error.message)
    await logActivity(uname, 'TAMBAH RAW SCHEDULE', `Tambah panel ${safe.panel} ke Raw Schedule`, { proyek: safe.proyek, panel: safe.panel, wo_number: safe.wo_id?.toString() })
    return data
  },

  async update(id: number, payload: any, user_name = 'Admin') {
    const { updated_by, ...safe } = payload
    const { data, error } = await supabase.from('raw_schedule').update(safe).eq('id', id).select().single()
    if (error) throw new Error(error.message)
    return data
  },

  async remove(id: number, user_name = 'Admin') {
    const { data: old } = await supabase.from('raw_schedule').select('*').eq('id', id).single()
    const { error } = await supabase.from('raw_schedule').delete().eq('id', id)
    if (error) throw new Error(error.message)
    await logActivity(user_name, 'HAPUS RAW SCHEDULE', `Hapus ${old?.panel} dari Raw Schedule`, { proyek: old?.proyek, panel: old?.panel })
  },

  // FITUR (8 Agu 2026): dipanggil setelah qty komponen diedit di Manajemen WO (grid per-komponen
  // maupun modal Edit WO) - sync qtyPerKomponen yang di-cache di raw_schedule.schedule biar gak
  // basi (dulu cuma dikasih warning manual "cek & tambahkan sendiri"). Komponen yang belum pernah
  // dijadwalkan (gak ada di qtyPerKomponen manapun) DIBIARKAN - sengaja gak bikin row/entry baru,
  // itu tetap lewat Generate Jadwal seperti biasa.
  async syncQtyAfterEdit(panelId: number, changes: { kode: string; newQty: number }[]) {
    if (!changes.length) return
    const { data: rows } = await supabase.from('raw_schedule').select('id,schedule').eq('panel_id', panelId)
    if (!rows || !rows.length) return
    for (const row of rows) {
      const scheduleSrc = row.schedule || {}
      const scheduleNew: any = {}
      Object.keys(scheduleSrc).forEach(tgl => {
        scheduleNew[tgl] = (scheduleSrc[tgl] || []).map((e: any) => ({
          ...e,
          qtyPerKomponen: e.qtyPerKomponen ? { ...e.qtyPerKomponen } : e.qtyPerKomponen,
        }))
      })
      let touched = false
      for (const { kode, newQty } of changes) {
        const occurrences: { tgl: string; idx: number; qty: number }[] = []
        Object.keys(scheduleNew).forEach(tgl => {
          scheduleNew[tgl].forEach((e: any, idx: number) => {
            if (e.qtyPerKomponen && e.qtyPerKomponen[kode] !== undefined) {
              occurrences.push({ tgl, idx, qty: Number(e.qtyPerKomponen[kode]) || 0 })
            }
          })
        })
        if (!occurrences.length) continue
        const sumOld = occurrences.reduce((a, o) => a + o.qty, 0)
        if (sumOld <= 0) continue
        touched = true
        if (occurrences.length === 1) {
          const o = occurrences[0]
          scheduleNew[o.tgl][o.idx].qtyPerKomponen[kode] = newQty
        } else {
          // ke-split di beberapa WP/tanggal (misal pernah digeser) - scale proporsional sesuai
          // rasio alokasi lama, sisa pembulatan dirapihin di occurrence terakhir biar totalnya pas
          let running = 0
          occurrences.forEach((o, i) => {
            const isLast = i === occurrences.length - 1
            const scaled = isLast ? Math.max(0, newQty - running) : Math.max(0, Math.round((o.qty / sumOld) * newQty))
            running += scaled
            scheduleNew[o.tgl][o.idx].qtyPerKomponen[kode] = scaled
          })
        }
      }
      if (touched) {
        await supabase.from('raw_schedule').update({ schedule: scheduleNew }).eq('id', row.id)
      }
    }
  },

  // Tandai entri LAMPAU (tanggal < hariIni, belum jejak) kode-kode ini sebagai jejak
  // digeserKe[kode] = tanggal live paling awal (>= hariIni) kode itu di proses yang sama. Cuma
  // proses yang PUNYA jadwal live baru yang ditandai - kalau generator gak sempat menjadwalkan (mis.
  // kapasitas penuh 21 hari), entri lama dibiarkan supaya tetap bisa ditarik Tarik (gak hilang).
  // Sisa qty naik -> sel yang sudah ada (lib/jadwalQtyHelpers.tambahSisaKeSelAda). Hanya proses per-komponen biasa (bukan
  // BUSBAR/WIRING/penanda panel) dan hanya kode yang di proses itu BELUM dikerjakan (qtyProses 0 & progres 0). Error dilempar.
  async tambahSisaQtyKeSelAda(panelId: number, naik: { kode: string; newQty: number }[], hariIni: string): Promise<string[]> {
    if (!naik.length) return []
    const { data: pnl, error: pErr } = await supabase.from('panels').select('checklist').eq('id', panelId).single()
    if (pErr) throw new Error('baca panel (sisa ke sel ada): ' + pErr.message)
    const checklist: Record<string, { qtyProses?: Record<string, number>; progress?: Record<string, number> }> = (pnl?.checklist || {}) as unknown as Record<string, { qtyProses?: Record<string, number>; progress?: Record<string, number> }>
    const { data: rows, error } = await supabase.from('raw_schedule').select('id,proses,schedule').eq('panel_id', panelId).is('deleted_at', null).order('id').range(0, 999)
    if (error) throw new Error('baca raw_schedule (sisa ke sel ada): ' + error.message)
    const lewati = new Set<string>(['BUSBAR', 'WIRING CONTROL', 'WIRING POWER', ...PROSES_TANPA_MAPPING_KOMPONEN])
    const hasil: string[] = []
    for (const row of rows || []) {
      if (lewati.has(row.proses)) continue
      let schedule = (row.schedule || {}) as unknown as JadwalSisa
      let berubah = false
      for (const { kode, newQty } of naik) {
        const cl = checklist[kode] || {}
        if ((Number(cl.qtyProses?.[row.proses]) || 0) > 0 || (Number(cl.progress?.[row.proses]) || 0) > 0) continue // sudah dikerjakan -> jalur lama
        const r = tambahSisaKeSelAda(schedule, kode, newQty, hariIni)
        if (r.tambah > 0) { schedule = r.schedule; berubah = true; hasil.push(`${row.proses} ${kode} +${r.tambah} di ${r.tanggal}`) }
      }
      if (berubah) {
        const { error: uErr } = await supabase.from('raw_schedule').update({ schedule: schedule as unknown as Json }).eq('id', row.id)
        if (uErr) throw new Error('update raw_schedule (sisa ke sel ada): ' + uErr.message)
      }
    }
    return hasil
  },

  async tandaiJejakSetelahJadwalUlang(panelId: number, kodes: string[], hariIni: string): Promise<string[]> {
    const { data: rows, error } = await supabase.from('raw_schedule').select('id,proses,schedule').eq('panel_id', panelId).is('deleted_at', null)
    if (error) throw new Error('baca raw_schedule (tandai jejak): ' + error.message)
    const ditandai: string[] = []
    for (const row of rows || []) {
      const schedule: any = row.schedule || {}
      let berubah = false
      for (const kode of kodes) {
        const tglLive = Object.keys(schedule).filter(t => t >= hariIni && (schedule[t] || []).some((e: any) => (e.komponen || []).includes(kode) && !(e.digeserKe && e.digeserKe[kode]))).sort()
        if (!tglLive.length) continue
        const tujuan = tglLive[0]
        for (const t of Object.keys(schedule)) {
          if (t >= hariIni) continue
          let kena = false
          const entri = (schedule[t] || []).map((e: any) => {
            if (!(e.komponen || []).includes(kode) || (e.digeserKe && e.digeserKe[kode])) return e
            kena = true
            return { ...e, digeserKe: { ...(e.digeserKe || {}), [kode]: tujuan } }
          })
          if (kena) { schedule[t] = entri; berubah = true; ditandai.push(`${row.proses} ${kode} ${t}->${tujuan}`) }
        }
      }
      if (berubah) {
        const { error: uErr } = await supabase.from('raw_schedule').update({ schedule }).eq('id', row.id)
        if (uErr) throw new Error('update raw_schedule (tandai jejak): ' + uErr.message)
      }
    }
    return ditandai
  },

  // SINKRON JADWAL SETELAH QTY BERUBAH (1 Okt 2026, diminta user) - SATU pintu yang dipanggil
  // semua jalur edit qty (grid per-komponen usePanelQtyEditor & modal Edit WO ManajemenWO):
  // - qty >0 -> 0  : kode dihapus dari raw_schedule live tanggal >= hari ini + renhar tanggal itu
  //                  (aturan lengkap di lib/jadwalQtyHelpers.ts). Histori lampau/jejak utuh.
  // - qty 0 -> >0  : kode dijadwalkan ke semua proses relevan lewat generator FCS yang SUDAH ADA
  //                  (generateAndSaveToRawSchedule mode kodeFilter - estafet/WP/kapasitas sama
  //                  persis Generate Jadwal; WIRING tanpa bobot_komponen = MEDIUM saat dibaca).
  // - qty >0 -> TURUN: sama seperti sebelumnya, angka qtyPerKomponen disesuaikan (syncQtyAfterEdit).
  // - qty >0 -> NAIK (2 Okt 2026, opsi B keputusan user): SISA unit (qty baru - yang sudah dikerjakan
  //                  - yang sudah terjadwal mulai hari ini) dijadwalkan mulai hari ini lewat generator
  //                  FCS mode kodeFilter (sama dgn qty 0 -> >0). Entri LAMPAU kode itu lalu ditandai
  //                  jejak digeserKe[kode] = tanggal jadwal barunya (mekanisme jejak auto-geser), supaya
  //                  Tarik (sapu tanggal lampau) tidak menarik entri lama itu lagi = tidak dobel.
  //                  Persen progres kode itu sudah dihitung ulang SEBELUM ini oleh pemanggil
  //                  (lib/progressQtyHelpers.ts) - generator butuh persen yang benar (skip proses 100%).
  // lengkapiDilewati (A1.6): true bila langkah "lengkapi proses" dilewati karena tanda gagal dibaca -> pemanggil menampilkan pesanLengkapiDilewati.
  async sinkronJadwalSetelahUbahQty(panelId: number, changes: { kode: string; oldQty: number; newQty: number }[], uname = 'Admin'): Promise<{ belumFcs: boolean; lengkapiDilewati?: boolean; panelNama?: string }> {
    // FCS CUKUP SEKALI (3 Okt 2026, insiden WO 053 HOTEL JAMBOOLAND: 19 panel baru di-edit qty SEBELUM
    // FCS -> jadwal otomatis cuma utk kode yang qty-nya berubah, baris STEL/FINISHING/QC TEST/PACKING
    // tidak pernah dibuat). Panel yang BELUM punya baris raw_schedule sama sekali = belum di-FCS ->
    // jadwal otomatis DILEWATI total; jadwalnya dibuat lengkap lewat tombol FCS (sekali).
    if (!(await this.panelSudahDiFcs(panelId))) return { belumFcs: true }
    // (A1.4, 24 Des 2026, temuan bug-detector A1.3) tanda "tidak diperlukan" dibaca SEKALI di sini, SEBELUM tulisan apa pun
    // (syncQtyAfterEdit, hapus qty 0, sisa ke sel ada, generator, jejak, log). Gagal -> BERHENTI tanpa menulis apa pun di alur
    // jadwal ini (pesan sama dgn generator). Peta yang sama diteruskan ke SEMUA panggilan generator di bawah (bukan 3x baca).
    // Catatan: qty panel sendiri sudah disimpan pemanggil sebelum fungsi ini. Panel tanpa wo_id = tidak ada panggilan generator
    // -> tanda tidak dibaca (perilaku lama). Baca panel dipindah ke atas (hanya SELECT, tanpa efek).
    // (A1.5, 28 Des 2026, keputusan user) tanda HANYA dibaca di awal bila simpanan memuat jalur yang MEMBUAT/MENAMBAH jadwal
    // (qty dari 0, qty naik) -> gagal = berhenti tanpa menulis (tidak diubah; simpanan campuran turun+naik ikut berhenti seluruhnya).
    // Simpanan yang HANYA qty turun / jadi 0 tidak bergantung pada tanda (sama seperti sebelum A1.3); langkah "lengkapi proses" di
    // akhir membaca tanda sendiri (generator) dan bila gagal DILEWATI dgn catatan log (lengkapiProsesPanel opsi lewatiBilaTandaGagal).
    const { data: panel, error: pErr } = await supabase.from('panels').select('id,nama,wo_id').eq('id', panelId).single()
    if (pErr) throw new Error('baca panel: ' + pErr.message)
    const membuatJadwal = changes.some(c => c.newQty > 0 && c.newQty > c.oldQty) // = dariNol + naik di bawah
    let petaTanda: PetaDikecualikan | undefined
    let gagalTanda = false
    if (panel.wo_id && membuatJadwal) try {
      petaTanda = bangunPetaDikecualikan(await bacaKomponenDikecualikan(supabase))
    } catch (errTanda: unknown) {
      console.error('[sinkronJadwalSetelahUbahQty] gagal memuat tanda - sinkron jadwal dihentikan sebelum menulis:', errTanda)
      gagalTanda = true
    }
    if (gagalTanda) throw new Error(pesanSinkronTandaBerhenti(changes, panel.nama || '#' + panelId)) // (A1.6/A1.7) pesan memuat qty tersimpan + cara memulihkan
    const jadiNol = changes.filter(c => c.oldQty > 0 && c.newQty <= 0).map(c => c.kode)
    const dariNol = changes.filter(c => c.oldQty <= 0 && c.newQty > 0).map(c => c.kode)
    const tetap = changes.filter(c => c.oldQty > 0 && c.newQty > 0 && c.newQty < c.oldQty)
    const naik = changes.filter(c => c.oldQty > 0 && c.newQty > c.oldQty).map(c => c.kode)
    if (tetap.length > 0) await this.syncQtyAfterEdit(panelId, tetap.map(c => ({ kode: c.kode, newQty: c.newQty })))

    const hariIni = getLocalDateStr()

    if (jadiNol.length > 0) {
      const { data: rows, error: rErr } = await supabase.from('raw_schedule').select('id,proses,schedule').eq('panel_id', panelId).is('deleted_at', null)
      if (rErr) throw new Error('baca raw_schedule: ' + rErr.message)
      const terhapus: string[] = []
      for (const row of rows || []) {
        let schedule = row.schedule || {}
        let berubah = false
        for (const kode of jadiNol) {
          const r = hapusKodeDariScheduleMulai(schedule, kode, hariIni)
          if (r.tanggalTerhapus.length) { schedule = r.schedule; berubah = true; terhapus.push(`${row.proses} ${kode} (${r.tanggalTerhapus.join(',')})`) }
        }
        if (berubah) {
          const { error } = await supabase.from('raw_schedule').update({ schedule }).eq('id', row.id)
          if (error) throw new Error('update raw_schedule: ' + error.message)
        }
      }
      const rawIds = (rows || []).map((r: any) => r.id)
      if (rawIds.length > 0) {
        const { data: rh, error: hErr } = await supabase.from('renhar').select('id,komponen,komponen_released,pekerja_per_komponen').in('raw_id', rawIds).gte('tanggal', hariIni).range(0, 4999)
        if (hErr) throw new Error('baca renhar: ' + hErr.message)
        for (const h of rh || []) {
          let cur: any = h
          let patch: any = null
          for (const kode of jadiNol) { const p = hapusKodeDariRenhar(cur, kode); if (p) { patch = p; cur = { ...cur, ...p } } }
          if (!patch) continue
          const { error } = await supabase.from('renhar').update(patch).eq('id', h.id)
          if (error) throw new Error('update renhar: ' + error.message)
        }
      }
      if (terhapus.length) await logActivity(uname, 'QTY 0: HAPUS DARI JADWAL', `Panel ${panel.nama}: qty jadi 0, dihapus dari jadwal hari ini & ke depan - ${terhapus.join('; ')}`, { panel: panel.nama })
    }

    if (dariNol.length > 0 && panel.wo_id) {
      const hasil = await generateAndSaveToRawSchedule(panel.wo_id, hariIni, '__force__' + uname, [panelId], { [panelId]: dariNol }, { petaTanda })
      if (!hasil.success) throw new Error('jadwalkan komponen baru: ' + (hasil.error || 'gagal'))
      await logActivity(uname, 'QTY DARI 0: TAMBAH KE JADWAL', `Panel ${panel.nama}: qty naik dari 0, dijadwalkan mulai ${hariIni} ke proses relevan - ${dariNol.join(', ')} (${hasil.count} entri)`, { panel: panel.nama })
    }

    if (naik.length > 0 && panel.wo_id) {
      // (13 Nov 2026) sisa qty komponen yang BELUM dikerjakan masuk ke sel yang sudah ada dulu (tidak memecah ke tanggal baru);
      // generator di bawah hanya menjadwalkan yang masih kurang.
      const keSelAda = await this.tambahSisaQtyKeSelAda(panelId, changes.filter(c => naik.includes(c.kode)), hariIni)
      const hasil = await generateAndSaveToRawSchedule(panel.wo_id, hariIni, '__force__' + uname, [panelId], { [panelId]: naik }, { petaTanda })
      if (!hasil.success) throw new Error('jadwalkan sisa qty: ' + (hasil.error || 'gagal'))
      const jejak = await this.tandaiJejakSetelahJadwalUlang(panelId, naik, hariIni)
      await logActivity(uname, 'QTY NAIK: JADWALKAN SISA', `Panel ${panel.nama}: qty naik, sisa unit dijadwalkan mulai ${hariIni} - ${naik.join(', ')} (${keSelAda.length ? keSelAda.length + ' ditambahkan ke sel yang ada: ' + keSelAda.join('; ') + ', ' : ''}${hasil.count} entri baru, ${jejak.length} entri lama ditandai jejak${jejak.length ? ': ' + jejak.join('; ') : ''})`, { panel: panel.nama })
    }
    // Setiap perubahan qty juga MELENGKAPI proses yang belum punya baris di panel ini (mis. qty Box
    // naik dari 0 di tipe yang butuh STEL, padahal baris STEL belum pernah ada).
    // (A1.5) tanpa jalur pembuat jadwal, petaTanda belum dibaca -> generator membaca sendiri; gagal = lewati + log (bukan berhenti).
    const lengkapi = panel.wo_id ? await this.lengkapiProsesPanel(panel.wo_id, [panelId], uname, petaTanda, { lewatiBilaTandaGagal: !membuatJadwal, panelNama: panel.nama }) : null
    return { belumFcs: false, lengkapiDilewati: !!lengkapi?.dilewati, panelNama: panel.nama }
  },

  // Panel sudah di-FCS = sudah punya minimal 1 baris raw_schedule (aktif maupun terhapus).
  async panelSudahDiFcs(panelId: number): Promise<boolean> {
    const { data, error } = await supabase.from('raw_schedule').select('id').eq('panel_id', panelId).limit(1)
    if (error) throw new Error('cek jadwal panel: ' + error.message)
    return (data || []).length > 0
  },

  // LENGKAPI proses yang belum punya baris (generator FCS mode hanyaProsesBaru - baris yang sudah
  // ada, termasuk yang isinya dihapus planner, TIDAK disentuh). Mulai hari ini.
  // petaTanda (A1.4): peta tanda yang sudah dibaca pemanggil; tanpa = generator membaca sendiri.
  // lewatiBilaTandaGagal (A1.5): jalur qty turun/jadi 0 - tanda gagal dibaca -> langkah ini DILEWATI (generator berhenti sebelum
  // menulis, lihat fcsService) & dicatat di activity_log, bukan dilempar.
  async lengkapiProsesPanel(woId: number, panelIds: number[], uname: string, petaTanda?: PetaDikecualikan, opsiL: { lewatiBilaTandaGagal?: boolean; panelNama?: string } = {}): Promise<{ count: number; dilewati: boolean }> {
    if (!panelIds.length) return { count: 0, dilewati: false }
    const hariIni = getLocalDateStr()
    const hasil = await generateAndSaveToRawSchedule(woId, hariIni, '__force__' + uname, panelIds, undefined, { hanyaProsesBaru: true, petaTanda })
    if (!hasil.success && hasil.error === PESAN_GAGAL_MUAT_TANDA && opsiL.lewatiBilaTandaGagal) {
      console.warn('[lengkapiProsesPanel] tanda "tidak diperlukan" gagal dibaca - lengkapi proses DILEWATI (qty turun/jadi 0 tetap tersinkron) panel #' + panelIds.join(', #'))
      await logActivity(uname, 'LENGKAPI PROSES JADWAL DILEWATI', `Tanda "tidak diperlukan" gagal dibaca - proses yang belum punya baris TIDAK dilengkapi untuk panel ${opsiL.panelNama || '#' + panelIds.join(', #')} (perubahan qty turun/jadi 0 tetap disinkronkan). Lengkapi lewat tombol FCS panel ini setelah koneksi pulih.`, opsiL.panelNama ? { panel: opsiL.panelNama } : undefined)
      return { count: 0, dilewati: true }
    }
    if (!hasil.success && hasil.error !== 'Tidak ada panel yang dipilih') throw new Error('lengkapi proses jadwal: ' + (hasil.error || 'gagal'))
    if (hasil.count > 0) await logActivity(uname, 'LENGKAPI PROSES JADWAL', `Proses yang belum punya baris dilengkapi mulai ${hariIni} untuk panel #${panelIds.join(', #')} (${hasil.count} entri)`)
    return { count: hasil.count, dilewati: false }
  },

  // Status FCS per record WO (lihat StatusFcsWo di atas). Hanya membaca; paginasi + potongan id (data bisa > 1000 baris).
  async statusFcsPerWo(woIds: number[]): Promise<Map<number, StatusFcsWo>> {
    const hasil = new Map<number, StatusFcsWo>()
    const ids = [...new Set(woIds.map(Number).filter(Number.isFinite))]
    if (!ids.length) return hasil
    const panels = await fetchAllPagedPerPotongan(ids, (b, f, t) => supabase.from('panels').select('id,nama,wo_id').in('wo_id', b).is('deleted_at', null).order('id').range(f, t))
    const rows = panels.length ? await fetchAllPagedPerPotongan(panels.map((p: any) => p.id), (b, f, t) => supabase.from('raw_schedule').select('id,panel_id').in('panel_id', b).order('id').range(f, t)) : []
    const punyaBaris = new Set(rows.map((r: any) => Number(r.panel_id)))
    for (const id of ids) hasil.set(id, { sudahFcs: false, belum: [] })
    for (const p of panels) {
      const st = hasil.get(Number(p.wo_id)); if (!st) continue
      if (punyaBaris.has(Number(p.id))) st.sudahFcs = true
      else st.belum.push({ id: Number(p.id), nama: p.nama })
    }
    return hasil
  },

  // Dipanggil setelah Simpan Edit WO (Manajemen WO & WO Digital): nama panel di record WO bernomor & proyek sama yang
  // SUDAH di-FCS tetapi belum punya jadwal. TIDAK menjadwalkan apa pun (12 Nov 2026, opsi 2) - hanya utk pesan.
  // Dulu (3 Okt, template WP 22 Okt) fungsi jadwalkanPanelBaruSetelahEditWo langsung menjadwalkan panel ini.
  async panelBaruBelumFcsSetelahEditWo(woNumber: string, proyek: string): Promise<string[]> {
    const { data: wos, error: wErr } = await supabase.from('work_orders').select('id').eq('wo', woNumber).eq('proyek', proyek).order('id').range(0, 999)
    if (wErr) throw new Error('baca WO: ' + wErr.message)
    const status = await this.statusFcsPerWo((wos || []).map((w: any) => w.id))
    return [...status.values()].filter(st => st.sudahFcs).flatMap(st => st.belum.map(p => p.nama))
  },
}
