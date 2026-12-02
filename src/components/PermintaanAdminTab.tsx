import { Fragment, useState, useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { supabase } from '../lib/supabase'
import { gabungDenganArsip, muatItemRekap, muatPermintaanTanpaRincian, kelompokRekapPerMerk, muatRincianRekap, type WoRekap, type PermintaanTanpaRincian, type ItemRekap, type RincianRekap } from '../lib/rekapPermintaanArsip'
import { labelMerkGanti, TEKS_MERK_KOSONG } from '../lib/merkPermintaan'
import { muatKoreksiDisetujui, teksTandaKoreksi, rantaiKoreksi, type KoreksiPermintaan } from '../lib/koreksiPermintaan'
import { KartuKoreksi } from './KartuKoreksi'
import { Btn, Modal, Badge, Lbl, Inp, Sel } from './ui/Primitives'
import { halamanCetakBerkop } from '../lib/kopSuratKonfig'
import { asetKopHtml } from '../lib/kopSuratAsetUrl'
import { bandingDivisiProduksi } from '../lib/urutanDivisi'
import { fetchAllPaged, fetchAllPagedPerPotongan } from '../lib/fetchAllPaged'
import { statusTampilPermintaan, LABEL_STATUS_TAMPIL, statusDitolak } from '../lib/statusPermintaanTampil'
import { PERMINTAAN_TABEL_CSS } from '../styles/permintaanTabelCss'
import { SelMerk, BarisMerk } from './MerkPermintaanTampil'

// ─────────────────────────────────────────────────────────────────────────────
// PERMINTAAN BARANG - APPROVAL ADMIN (7 Sep 2026) - fitur baru "wajib approval admin sebelum
// sampai ke Gudang". Operator submit (Vista Pekerja) sekarang mendarat di sini DULU dengan
// status 'menunggu_admin' (BUKAN 'pending' langsung) - baru geser jadi 'pending' begitu admin
// setuju, di titik itu BARU beneran nongol di alur Gudang (PermintaanGudangTab.tsx di Vista
// Pekerja) yang SAMA SEKALI TIDAK DIUBAH - semua query di sana sudah strict filter
// status='pending', jadi item 'menunggu_admin' otomatis gak kelihatan sampai admin proses.
//
// 3 aksi per item: Setujui (qty apa adanya), Edit qty dulu baru Setujui (qty field bisa diketik
// ulang SEBELUM klik Setujui - bukan 2 langkah terpisah), atau Tolak (alasan wajib, status jadi
// 'ditolak_admin' - SENGAJA beda dari 'reject' yang tetap berarti Gudang yang nolak di tahap
// SETELAH ini, jangan disamakan).
//
// TIDAK ada tabel audit terpisah buat edit qty di sini (beda dari fitur Koreksi Qty yang
// memang didesain buat riwayat cicilan berkali-kali) - ini gerbang SEKALI doang, qty diupdate
// langsung. disetujui_admin_oleh/disetujui_admin_at (kolom baru) jadi jejaknya, sekaligus
// dipakai Gudang buat dot notifikasi "item baru muncul" (bukan lagi permintaan.created_at).
// ─────────────────────────────────────────────────────────────────────────────

const DIVISI_LABEL: Record<string, string> = {
  mekanik: 'Mekanik', painting: 'Painting', assembling: 'Assembling',
  wiring_ctrl: 'Wiring Control', wiring_pwr: 'Wiring Power',
  qc: 'QC', nameplate: 'Nameplate', komponen: 'QS', gudang: 'Gudang', // label "Komponen"->"QS" (23 Sep 2026), key TETAP "komponen"
  admin: 'Admin', // permintaan yang diajukan LANGSUNG oleh admin (16 Sep 2026, lihat submitAjukanAdmin)
}

// Urutan kelompok divisi di Rekap + tab Menunggu Persetujuan & Riwayat - urutan proses produksi,
// SATU sumber di lib/urutanDivisi.ts (dipakai juga tabel Maintenance Rutin).
const bandingDivisiRekap = (a: string, b: string) => bandingDivisiProduksi(a, b, (k) => DIVISI_LABEL[k] || k)


// (2 Des 2026) baris rekap yang merknya diganti/dipilih Gudang: merk diminta yang bukan "-" & label ("dipilih" bila semua tanpa merk).
const dimintaBermerk = (daftar: string[]) => daftar.filter(m => m !== TEKS_MERK_KOSONG)
const labelMerkDiRekap = (daftar: string[]) => labelMerkGanti(dimintaBermerk(daftar)[0] ?? null)
// Tanggal keluar di rincian rekap (3 Des 2026) - lengkap dgn tahun, WIB.
const fmtTglKeluar = (d: string | null) => d ? new Date(d).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'
const fmtDateTime = (d: string) => d ? new Date(d).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-'

const todayStr = () => new Date().toISOString().slice(0, 10)
// Kolom tanggal tabel (18 Nov 2026): tanggal & jam dipisah (desktop 2 baris, HP satu baris).
const fmtTgl = (d: string) => d ? new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) : '-'
const fmtJam = (d: string) => d ? new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : ''

// Dipakai buat build HTML dokumen print (openPrintWindow) - data dari DB (nama item/proyek/WO)
// ditulis mentah ke string HTML, WAJIB di-escape biar gak ada karakter yang kebaca sebagai tag.
const escapeHtml = (s: any) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

// Header tabel Rekap TAMPILAN LAYAR (14 Sep 2026, ikut gaya Quality Center - abu terang, BUKAN
// biru tua #1e3a8a lagi) - dokumen PRINT (openPrintWindow, string HTML terpisah di bawah) TETAP
// pakai header biru tua formal seperti sebelumnya, TIDAK disentuh sama sekali oleh constant ini.
const rekapThS: CSSProperties = {
  padding: '10px 14px', fontWeight: 800, fontSize: 11, color: '#475569',
  textTransform: 'uppercase', letterSpacing: 0.4, textAlign: 'left', whiteSpace: 'nowrap',
}

// Item Menunggu Persetujuan yang dipakai aksi massal (18 Nov 2026, Tahap 2).
type ItemAksi = { id: number; permintaan_id?: number; nama_komponen?: string; qty?: number; satuan?: string | null
  merk?: string | null; merk_belum_dipilih?: boolean | null
  perm: { jenis?: string; operator_nama?: string; divisi?: string; proyek?: string; panel_nama?: string; wo_number?: string; created_at?: string } }
// qty = nilai qty yang DIKUNCI saat dialog konfirmasi dibuka (yang ditulis = yang tampil di dialog).
// lewatiDiubah (26 Nov 2026): qty diubah dari permintaan operator -> wajib catatan, hanya lewat Setujui per baris.
type MassalState = { jenis: 'setujui' | 'tolak'; daftar: ItemAksi[]; lewati: ItemAksi[]; lewatiDiubah?: ItemAksi[]; qty: Record<number, number>; berjalan: boolean; selesai: number
  hasil: null | { ok: number; sudah: number; gagal: string[] } }

const RIWAYAT_STATUS_OPTIONS: { key: 'ALL' | 'DISETUJUI' | 'DITOLAK', label: string, color: string }[] = [
  { key: 'ALL', label: 'Semua', color: '#475569' },
  { key: 'DISETUJUI', label: '✓ Disetujui', color: '#16a34a' },
  { key: 'DITOLAK', label: '✕ Ditolak Admin', color: '#dc2626' },
]

// (26 Nov 2026) item yang dikoreksi Admin (Riwayat / Menunggu) - kolom yang dipakai dialog koreksi.
type ItemKoreksiAdmin = { id: number; nama_komponen?: string; qty?: number; satuan?: string | null
  merk?: string | null; merk_belum_dipilih?: boolean | null
  perm: { jenis?: string; operator_nama?: string; divisi?: string; proyek?: string; panel_nama?: string } }
// RPC baru 26 Nov 2026 belum ada di supabase-generated.ts - pemanggil bertipe (tanpa any), `this` tetap supabase.
const rpcBaru = (fn: string, args: Record<string, unknown>) =>
  (supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => PromiseLike<{ error: { message: string; code?: string } | null }> }).rpc(fn, args)

export function PermintaanAdminTab({ user, woData = [] }: any) {
  const adminUsername: string = user?.username || user?.name || 'Admin'
  const [viewMode, setViewMode] = useState<'pending' | 'riwayat' | 'rekap' | 'koreksi'>('pending')
  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState<any[]>([])
  const [qtyEdit, setQtyEdit] = useState<Record<number, string>>({})
  const [processingId, setProcessingId] = useState<number | null>(null)
  const [rejectTarget, setRejectTarget] = useState<any | null>(null)
  const [rejectAlasan, setRejectAlasan] = useState('')
  // Tahap 2 (18 Nov 2026): filter, pilih banyak & aksi massal di Menunggu Persetujuan - hanya tampilan + urutan pemanggilan
  // fungsi tulis yang sama (tulisSetujui/tulisTolak).
  const [menungguCari, setMenungguCari] = useState('')
  const [menungguDivisi, setMenungguDivisi] = useState('ALL')
  const [dipilih, setDipilih] = useState<Set<number>>(() => new Set())
  const [massal, setMassal] = useState<MassalState | null>(null)
  const [massalAlasan, setMassalAlasan] = useState('')
  // Selama aksi massal berjalan, event realtime milik sendiri diabaikan (tidak memuat ulang daftar N kali); daftar dimuat
  // SEKALI di akhir (tinjauan keamanan 18 Nov: lonjakan refetch).
  const massalBerjalanRef = useRef(false)
  // Peringatan browser bila halaman ditutup/dimuat ulang saat aksi massal masih berjalan.
  useEffect(() => {
    if (!massal?.berjalan) return
    const tahan = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', tahan)
    return () => window.removeEventListener('beforeunload', tahan)
  }, [massal?.berjalan])
  // KONFIRMASI AMBIL - PERMINTAAN ADMIN (23 Sep 2026) - reuse PERSIS kolom & logic
  // sudah_diambil/diambil_oleh/diambil_at (permintaan_item, migration 17 Agu 2026) yang selama
  // ini cuma dikonfirmasi operator (PermintaanView.tsx, vista-pekerja, tombol "Konfirmasi Sudah
  // Diambil"). Gap: permintaan divisi='admin' TIDAK PERNAH nongol di riwayat operator manapun
  // (query mereka scoped .eq("divisi",divisi) sendiri) - begitu Gudang set status='submit',
  // gak ada UI SAMA SEKALI buat tandai sudah_diambil, field itu permanen false walau barangnya
  // beneran sudah diambil. SENGAJA cuma untuk baris divisi==='admin' di tab Riwayat (bukan
  // baris operator biasa yang tampil di sini juga - itu SUDAH punya jalur sendiri di vista-
  // pekerja, gak perlu tombol duplikat yang malah bisa bikin dua sisi rebutan konfirmasi).
  const [confirmingAmbilId, setConfirmingAmbilId] = useState<number | null>(null)
  const konfirmasiAmbilAdmin = async (itemId: number) => {
    setConfirmingAmbilId(itemId)
    const { error } = await supabase.from('permintaan_item').update({
      sudah_diambil: true, diambil_oleh: adminUsername, diambil_at: new Date().toISOString(),
    }).eq('id', itemId)
    if (error) { alert('Gagal konfirmasi pengambilan: ' + error.message); setConfirmingAmbilId(null); return }
    setConfirmingAmbilId(null)
    fetchRiwayat(riwayatTanggal)
  }

  // KOREKSI QTY SEBELUM DISIAPKAN (26 Nov 2026, usulan admin produksi, keputusan user) - item yang SUDAH disetujui tetapi
  // BELUM disiapkan Gudang (status 'pending') bisa dikoreksi Admin, catatan WAJIB. Semua aturan dicek di SERVER secara atomik
  // (RPC koreksi_qty_sebelum_disiapkan, migration 20261126030000): baris dikunci bergiliran dgn Konfirmasi Gudang, qty_lama =
  // penguncian optimis (admin lain / layar basi ditolak), riwayat ke permintaan_item_koreksi (sumber admin_sebelum_siap).
  // SENGAJA tanpa withRetry: jawaban hilang padahal tersimpan -> ulang otomatis ditolak "qty sudah berubah" (membingungkan).
  // Sementara hanya boleh MENURUNKAN (keputusan user): menaikkan dibuka setelah HP Gudang versi "qty dilihat" live (Tahap 3b).
  const KOREKSI_ADMIN_BOLEH_NAIK = false
  const [koreksiAdminTarget, setKoreksiAdminTarget] = useState<ItemKoreksiAdmin | null>(null)
  const [koreksiAdminQty, setKoreksiAdminQty] = useState('')
  const [koreksiAdminCatatan, setKoreksiAdminCatatan] = useState('')
  const [koreksiAdminProses, setKoreksiAdminProses] = useState(false)
  const bukaKoreksiAdmin = (it: ItemKoreksiAdmin) => { setKoreksiAdminTarget(it); setKoreksiAdminQty(String(it.qty)); setKoreksiAdminCatatan('') }
  const tutupKoreksiAdmin = () => { if (!koreksiAdminProses) setKoreksiAdminTarget(null) }
  const simpanKoreksiAdmin = async () => {
    const it = koreksiAdminTarget
    if (!it || koreksiAdminProses) return
    const qtyLama = Number(it.qty)
    const teks = koreksiAdminQty.trim()
    const qtyBaru = Number(teks)
    const catatan = koreksiAdminCatatan.trim()
    if (!teks || isNaN(qtyBaru) || qtyBaru <= 0) { alert('Qty baru harus angka lebih dari 0. Untuk membatalkan item yang sudah disetujui, minta Gudang menolaknya.'); return }
    if (qtyBaru === qtyLama) { alert('Qty baru sama dengan qty sekarang.'); return }
    if (!KOREKSI_ADMIN_BOLEH_NAIK && qtyBaru > qtyLama) { alert(`Sementara qty hanya boleh diturunkan (sekarang ${qtyLama}).`); return }
    if (catatan.length < 3) { alert('Catatan koreksi wajib diisi (min. 3 huruf).'); return }
    setKoreksiAdminProses(true)
    const { error } = await rpcBaru('koreksi_qty_sebelum_disiapkan', {
      p_item_id: it.id, p_qty_lama: qtyLama, p_qty_baru: qtyBaru, p_catatan: catatan, p_admin: adminUsername,
    })
    setKoreksiAdminProses(false)
    if (error) {
      console.error('[Permintaan] koreksi qty sebelum disiapkan gagal:', error)
      // P0001 = keadaan item sudah berubah (disiapkan Gudang / dikoreksi admin lain / simpanan SENDIRI yang jawabannya
      // sempat hilang) -> tampilkan teks server apa adanya, tutup & muat ulang (temuan bug-detector 26 Nov)
      if (error.code === 'P0001') {
        alert(error.message + '\n\nBila Anda baru saja menekan Simpan lalu koneksi sempat putus, koreksi Anda mungkin SUDAH tersimpan - periksa kolom Alur.')
        setKoreksiAdminTarget(null); fetchRiwayat(riwayatTanggal)
      } else alert('Koreksi TIDAK tersimpan: ' + error.message)
      return
    }
    try {
      const { error: nErr } = await supabase.functions.invoke('notify-permintaan', { body: {
        trigger: 'koreksi_keputusan', namaKomponen: it.nama_komponen, disetujui: true, qtyDiusulkan: qtyBaru, satuan: it.satuan,
      } })
      if (nErr) console.error('[Permintaan] notifikasi koreksi ke Gudang gagal (koreksi tetap tersimpan):', nErr)
    } catch (e) { console.error('[Permintaan] notifikasi koreksi ke Gudang gagal (koreksi tetap tersimpan):', e) }
    setKoreksiAdminTarget(null)
    fetchRiwayat(riwayatTanggal)
  }

  // KOREKSI QTY (13 Sep 2026, "approval koreksi qty diarahkan ke Admin") - dulu diputuskan siapa
  // pun yang login di divisi peminta (PermintaanView.tsx vista-pekerja, tab "Koreksi", SEKARANG
  // DIHAPUS). Sekarang di sini, pola SAMA PERSIS "Menunggu Persetujuan" di atas (qty bisa diedit
  // sebelum Setujui, Tolak wajib alasan) - target_divisi='admin' adalah pseudo-divisi (nilai yang
  // ditulis RiwayatGudangTab.tsx saat submit, BUKAN kolom baru - lihat migration
  // 20260907010000_permintaan_item_koreksi.sql versi lama utk histori kenapa kolomnya
  // "target_divisi" padahal sekarang isinya selalu 'admin').
  const [koreksiList, setKoreksiList] = useState<any[]>([])
  const [loadingKoreksi, setLoadingKoreksi] = useState(true)
  const [koreksiQtyEdit, setKoreksiQtyEdit] = useState<Record<number, string>>({})
  // (26 Nov 2026, keputusan user) catatan admin WAJIB bila qty disetujui beda dari usulan Gudang - dicek juga di server
  // (approve_permintaan_koreksi 4 argumen, migration 20261126010000).
  const [koreksiCatatanEdit, setKoreksiCatatanEdit] = useState<Record<number, string>>({})
  const [processingKoreksiId, setProcessingKoreksiId] = useState<number | null>(null)
  const [koreksiRejectTarget, setKoreksiRejectTarget] = useState<any | null>(null)
  const [koreksiRejectAlasan, setKoreksiRejectAlasan] = useState('')

  const fetchKoreksi = async (silent = false) => {
    if (!silent) setLoadingKoreksi(true)
    const koreksiRows = await fetchAllPaged((from, to) =>
      supabase.from('permintaan_item_koreksi').select('*').eq('target_divisi', 'admin').eq('status', 'menunggu').order('id').range(from, to))
    if (koreksiRows.length === 0) { setKoreksiList([]); if (!silent) setLoadingKoreksi(false); return }
    const itemIds = [...new Set(koreksiRows.map((k: any) => k.permintaan_item_id))]
    const itemRows = await fetchAllPagedPerPotongan(itemIds, (bagian, from, to) => supabase.from('permintaan_item').select('*').in('id', bagian).order('id').range(from, to))
    const permIds = [...new Set(itemRows.map((it: any) => it.permintaan_id))]
    const perms = await fetchAllPagedPerPotongan(permIds, (bagian, from, to) => supabase.from('permintaan').select('*').in('id', bagian).order('id').range(from, to))
    const permMap: Record<number, any> = {}
    perms.forEach((p: any) => { permMap[p.id] = p })
    const itemMap: Record<number, any> = {}
    itemRows.forEach((it: any) => { itemMap[it.id] = { ...it, perm: permMap[it.permintaan_id] } })
    const merged = koreksiRows.map((k: any) => ({ ...k, item: itemMap[k.permintaan_item_id] }))
      .filter((k: any) => k.item && k.item.perm)
      .sort((a: any, b: any) => (a.diajukan_at || '').localeCompare(b.diajukan_at || ''))
    setKoreksiList(merged)
    setKoreksiQtyEdit(prev => {
      const next = { ...prev }
      merged.forEach((k: any) => { if (next[k.id] === undefined) next[k.id] = String(k.qty_diusulkan) })
      return next
    })
    if (!silent) setLoadingKoreksi(false)
  }

  useEffect(() => {
    fetchKoreksi()
    const ch = supabase.channel('realtime-permintaan-admin-koreksi')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'permintaan_item_koreksi' }, () => fetchKoreksi(true))
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [])

  // Setujui: qty ASLI di permintaan_item berubah ke nilai yang admin konfirmasi (bisa beda dari
  // qty_diusulkan Gudang kalau admin edit dulu), sudah_diinput direset (Gudang perlu input ulang
  // ke pembukuan). AUDIT FIX (13 Sep 2026, "aplikasi bebas bug") - dulu 2 UPDATE terpisah dari
  // client (qty item, lalu status koreksi) TANPA transaksi - kalau koneksi putus di tengah, qty
  // sudah berubah tapi status koreksi nyangkut 'menunggu' (keliatan belum diproses padahal udah).
  // Sekarang lewat RPC approve_permintaan_koreksi (atomik + guard status='menunggu', race
  // condition 2 admin klik bersamaan otomatis ke-tangani - yang kedua dapat sukses=false).
  const setujuiKoreksi = async (k: any) => {
    const qtyBaru = Number(koreksiQtyEdit[k.id])
    if (!koreksiQtyEdit[k.id] || isNaN(qtyBaru) || qtyBaru < 0) { alert('Qty harus diisi, angka >= 0'); return }
    const catatanAdmin = (koreksiCatatanEdit[k.id] || '').trim()
    const diubah = qtyBaru !== Number(k.qty_diusulkan)
    if (diubah && catatanAdmin.length < 3) { alert(`Qty disetujui (${qtyBaru}) berbeda dari usulan Gudang (${k.qty_diusulkan}) - isi catatan alasannya dulu (min. 3 huruf).`); return }
    setProcessingKoreksiId(k.id)
    const { data, error } = await supabase.rpc('approve_permintaan_koreksi', {
      p_koreksi_id: k.id, p_qty_final: qtyBaru, p_admin: adminUsername, p_catatan_admin: diubah ? catatanAdmin : null,
    }).single<{ sukses: boolean, pesan: string }>()
    if (error || !data?.sukses) { alert('Gagal menyetujui: ' + (error?.message || data?.pesan || 'unknown error')); setProcessingKoreksiId(null); return }
    try {
      await supabase.functions.invoke('notify-permintaan', { body: {
        trigger: 'koreksi_keputusan', namaKomponen: k.item?.nama_komponen, disetujui: true, qtyDiusulkan: qtyBaru, satuan: k.item?.satuan,
      } })
    } catch { /* notifikasi gagal - diabaikan, keputusan tetap tersimpan */ }
    setProcessingKoreksiId(null)
  }

  // AUDIT FIX (13 Sep 2026) - sama kayak setujuiKoreksi di atas, lewat RPC reject_permintaan_koreksi
  // (atomik + guard status='menunggu').
  const tolakKoreksi = async () => {
    if (!koreksiRejectTarget) return
    if (!koreksiRejectAlasan.trim()) { alert('Alasan penolakan wajib diisi'); return }
    setProcessingKoreksiId(koreksiRejectTarget.id)
    const { data, error } = await supabase.rpc('reject_permintaan_koreksi', {
      p_koreksi_id: koreksiRejectTarget.id, p_admin: adminUsername, p_catatan: koreksiRejectAlasan.trim(),
    }).single<{ sukses: boolean, pesan: string }>()
    if (error || !data?.sukses) { alert('Gagal menolak: ' + (error?.message || data?.pesan || 'unknown error')); setProcessingKoreksiId(null); return }
    try {
      await supabase.functions.invoke('notify-permintaan', { body: {
        trigger: 'koreksi_keputusan', namaKomponen: koreksiRejectTarget.item?.nama_komponen, disetujui: false,
        qtyDiusulkan: koreksiRejectTarget.qty_diusulkan, satuan: koreksiRejectTarget.item?.satuan,
      } })
    } catch { /* notifikasi gagal - diabaikan, keputusan tetap tersimpan */ }
    setProcessingKoreksiId(null)
    setKoreksiRejectTarget(null)
    setKoreksiRejectAlasan('')
  }

  // RIWAYAT LENGKAP - disiapkan/diambil/koreksi qty (23 Sep 2026, diminta user setelah fitur
  // "Konfirmasi Ambil"). Disiapkan oleh reuse permintaan_item.updated_by/updated_at (kolom sudah
  // ada, ditulis Gudang PERSIS saat mereka submit/penuhi - lihat PermintaanGudangTab.tsx
  // vista-pekerja). Koreksi qty reuse tabel permintaan_item_koreksi (sudah ada sejak 13 Sep 2026,
  // dipakai tab "Koreksi Qty" buat approval - Riwayat SEBELUMNYA gak pernah JOIN ke tabel ini sama
  // sekali, jadi begitu koreksi diputuskan, riwayatnya hilang dari KEDUA tab). Cuma status
  // 'disetujui' yang ditampilkan (keputusan user) - koreksi yang ditolak gak muncul di sini (tetap
  // ada historinya sendiri kalau suatu saat dibutuhkan, cuma gak dirender).
  const [riwayatKoreksiMap, setRiwayatKoreksiMap] = useState<Record<number, any[]>>({})
  const [riwayatTanggal, setRiwayatTanggal] = useState(todayStr())
  const [riwayatSearch, setRiwayatSearch] = useState('')
  const [riwayatStatusFilter, setRiwayatStatusFilter] = useState<'ALL' | 'DISETUJUI' | 'DITOLAK'>('ALL')
  const [riwayatDivisiFilter, setRiwayatDivisiFilter] = useState<string>('ALL') // (18 Nov 2026) tambahan filter divisi - hanya tampilan
  const [riwayatLoading, setRiwayatLoading] = useState(false)
  const [riwayatItems, setRiwayatItems] = useState<any[]>([])

  // REKAP PER WO/PROJECT (11 Sep 2026, REVISI dari versi awal per-panel) - rekap SEMUA item
  // BBMB/BBMU yang pernah diminta di SELURUH panel dalam 1 WO, digabung per jenis item, buat
  // di-print. Cuma hitung item yang BENERAN sudah keluar dari Gudang (status='submit') -
  // SENGAJA bukan 'pending' (baru disetujui admin, belum tentu dipenuhi) - keputusan eksplisit
  // user (fitur serupa versi Gudang, yang jangkauannya beda, direncanakan nyusul terpisah).
  // Tetap ada toggle turun ke 1 panel spesifik (rekapScopePanelId) buat kasus mau lihat satu
  // panel doang - narrow-nya PURE CLIENT-SIDE dari rekapRawItems yang udah ke-fetch based on
  // seluruh WO (gak refetch ke DB), soalnya raw item per baris udah dibawa panel_id-nya lewat
  // permMap (perm.panel_id) di fetchRekap.
  // Group key HARUS komponen_master_id + satuan_dipilih (bukan komponen_master_id doang) -
  // dicek live 11 Sep 2026: mayoritas item konsisten 1 master_id = 1 satuan, TAPI ada 1
  // pengecualian nyata (master_id 3640, pernah diminta PCS & PACK) - kalau digabung tanpa satuan
  // bakal ke-jumlah salah (PCS+PACK jadi satu angka gak berarti).
  const allPanelsFlat = useMemo(() =>
    (woData || []).flatMap((wo: any) => (wo.panels || []).map((p: any) => ({
      id: p.id, nama: p.nama, woId: wo.id, wo: wo.wo, proyek: wo.proyek,
    }))).sort((a: any, b: any) => (a.nama || '').localeCompare(b.nama || '')),
    [woData])
  const allWosFlat = useMemo(() =>
    (woData || []).map((wo: any) => ({ id: wo.id, wo: wo.wo, proyek: wo.proyek, panelCount: (wo.panels || []).length }))
      .filter((w: any) => w.panelCount > 0)
      .sort((a: any, b: any) => (a.wo || '').localeCompare(b.wo || '')),
    [woData])
  // AJUKAN PERMINTAAN LANGSUNG OLEH ADMIN (16 Sep 2026, DIPERBAIKI 21 Sep 2026) - admin Vista
  // Teknik bisa ajukan sendiri (mis. kebutuhan darurat/administratif), skip tahap approval
  // 'menunggu_admin' (admin yang ajukan = otomatis disetujui, disetujui_admin_oleh/at diisi
  // langsung) - TAPI TETAP WAJIB lewat Gudang buat pemenuhan fisik, PERSIS seperti permintaan
  // operator biasa yang sudah di-approve (setujui() di atas). Status jadi 'pending' (BUKAN
  // 'submit' - itu status TERMINAL, cuma boleh ditulis Gudang sendiri sesudah mereka BENERAN
  // memenuhi barangnya). Versi awal (16 Sep) salah asumsi "admin ajukan = otomatis selesai",
  // nulis status='submit' + updated_by/at langsung di sini - akibatnya PermintaanGudangTab.tsx
  // (filter ketat status==='pending') GAK PERNAH nampilin permintaan admin sama sekali, Gudang
  // gak pernah tau ada permintaan itu. updated_by/updated_at SENGAJA TIDAK diisi di sini (beda
  // dari versi lama) - itu murni milik Gudang, cuma diisi kalau mereka BENERAN sudah proses.
  // sudah_diambil SENGAJA TIDAK ikut di-set true - itu peristiwa fisik terpisah (ada orang yang
  // benar-benar ambil barangnya), gak boleh diasumsikan otomatis ikut kejadian cuma karena
  // permintaannya diajukan+disetujui via jalur ini.
  const [ajukanModalOpen, setAjukanModalOpen] = useState(false)
  const [ajukanWoSearch, setAjukanWoSearch] = useState('')
  const [ajukanWoId, setAjukanWoId] = useState<number | null>(null)
  const [ajukanPanelId, setAjukanPanelId] = useState<number | null>(null)
  const [ajukanJenis, setAjukanJenis] = useState<'BBMB' | 'BBMU'>('BBMB')
  const [ajukanKomponenList, setAjukanKomponenList] = useState<any[]>([])
  const [ajukanKomponenLoading, setAjukanKomponenLoading] = useState(false)
  type AjukanItemRow = { searchText: string, komponenId: string, namaKomponen: string, qty: string, satuanList: string[], satuanDipilih: string }
  const kosongItemAjukan = (): AjukanItemRow => ({ searchText: '', komponenId: '', namaKomponen: '', qty: '1', satuanList: [], satuanDipilih: '' })
  const [ajukanItems, setAjukanItems] = useState<AjukanItemRow[]>([kosongItemAjukan()])
  const [ajukanSubmitting, setAjukanSubmitting] = useState(false)
  const ajukanPanelOpts = ajukanWoId ? allPanelsFlat.filter((p: any) => p.woId === ajukanWoId) : []
  const ajukanWoFiltered = allWosFlat.filter((w: any) => {
    const q = ajukanWoSearch.trim().toLowerCase()
    if (!q) return true
    return [w.wo, w.proyek].join(' ').toLowerCase().includes(q)
  })

  // Komponen master di-scope per kategori (BBMB/BBMU) - SAMA PERSIS pola PermintaanView.tsx
  // (Vista Pekerja): fetchAllPaged (komponen_master kategori BBMU sendirian 1.424 baris, lewat
  // cap 1000 default kalau gak di-.range()), refetch tiap kategori diganti.
  useEffect(() => {
    if (!ajukanModalOpen) return
    let cancelled = false
    const fetchKomponen = async () => {
      setAjukanKomponenLoading(true)
      try {
        const rows = await fetchAllPaged((from, to) =>
          supabase.from('komponen_master').select('id,nama,merk,satuan_utama,satuan_list').eq('kategori', ajukanJenis).order('nama', { ascending: true }).order('merk', { ascending: true, nullsFirst: true }).order('id', { ascending: true }).range(from, to))
        if (!cancelled) setAjukanKomponenList(rows)
      } catch (e: any) {
        if (!cancelled) alert('Gagal memuat daftar komponen: ' + e.message)
      }
      if (!cancelled) setAjukanKomponenLoading(false)
    }
    fetchKomponen()
    return () => { cancelled = true }
  }, [ajukanModalOpen, ajukanJenis])

  const tutupAjukanModal = () => {
    setAjukanModalOpen(false)
    setAjukanWoId(null); setAjukanPanelId(null); setAjukanWoSearch('')
    setAjukanJenis('BBMB'); setAjukanItems([kosongItemAjukan()])
  }
  const updateAjukanItem = (idx: number, patch: Partial<AjukanItemRow>) => {
    setAjukanItems(prev => prev.map((it, i) => i === idx ? { ...it, ...patch } : it))
  }
  // Merk (1 Des 2026): tiap baris pilihan = satu barang master (nama + merk), merk di sisi kanan; nama yang punya beberapa
  // merk tampil sebagai beberapa baris. Teks cari (nama + merk) dihitung SEKALI per daftar, bukan tiap ketikan.
  type KomponenAjukan = { id: number; nama: string; merk?: string | null }
  const merkBersih = (m: KomponenAjukan): string => String(m?.merk ?? '').trim()
  const teksKomponenAjukan = (m: KomponenAjukan) => merkBersih(m) ? `${m.nama} · ${merkBersih(m)}` : m.nama
  const indeksKomponenAjukan = useMemo(() => (ajukanKomponenList as KomponenAjukan[]).map(m => {
    const t = `${m.nama} ${merkBersih(m)}`.toLowerCase()
    // tNs: cocok tanpa spasi ("5x10jp"), sama dgn daftar pilihan HP operator (vista-pekerja SearchableSelect)
    return { m, t, tNs: t.replace(/\s+/g, ''), tTampil: teksKomponenAjukan(m).toLowerCase() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [ajukanKomponenList])
  const pilihKomponenAjukan = (idx: number, m: any) => {
    const satuanList: string[] = m.satuan_list || []
    const satuanDefault = m.satuan_utama && satuanList.includes(m.satuan_utama) ? m.satuan_utama : (satuanList[0] || '')
    updateAjukanItem(idx, { komponenId: String(m.id), namaKomponen: m.nama, searchText: teksKomponenAjukan(m), satuanList, satuanDipilih: satuanDefault })
  }

  const submitAjukanAdmin = async () => {
    if (!ajukanWoId) { alert('Pilih WO dulu'); return }
    if (!ajukanPanelId) { alert('Pilih Panel dulu'); return }
    const itemsValid = ajukanItems.filter(it => it.namaKomponen && Number(it.qty) > 0)
    if (itemsValid.length === 0) { alert('Isi minimal 1 komponen dengan qty lebih dari 0'); return }
    setAjukanSubmitting(true)
    const woObj = allWosFlat.find((w: any) => w.id === ajukanWoId)
    const panelObj = allPanelsFlat.find((p: any) => p.id === ajukanPanelId)
    const nowIso = new Date().toISOString()
    const { data: perm, error: permErr } = await supabase.from('permintaan').insert({
      jenis: ajukanJenis, operator_nama: adminUsername, divisi: 'admin', sub_bagian: null,
      wo_id: ajukanWoId, panel_id: ajukanPanelId,
      wo_number: woObj?.wo || null, proyek: woObj?.proyek || null, panel_nama: panelObj?.nama || null,
    }).select().single()
    if (permErr || !perm) {
      alert('Gagal mengirim permintaan: ' + (permErr?.message || 'unknown error'))
      setAjukanSubmitting(false)
      return
    }
    // BUG FIX (21 Sep 2026, dilaporkan user - "permintaan dari Admin gak nongol di Gudang") -
    // dulu status DITULIS LANGSUNG 'submit' di sini ('submit' itu status TERMINAL, cuma boleh
    // ditulis GUDANG sendiri sesudah mereka BENERAN memenuhi/mengeluarkan barangnya - lihat
    // PermintaanGudangTab.tsx). PermintaanGudangTab.tsx (jalur TIDAK disentuh) filter ketat
    // status==="pending" - permintaan dari admin yang lompat langsung ke 'submit' JADI GAK
    // PERNAH KELIATAN GUDANG SAMA SEKALI, walau datanya sendiri tersimpan sempurna (dicek live:
    // 3 permintaan admin terbaru semua status=submit, updated_by/at sudah keisi nama admin
    // padahal field itu seharusnya null sampai GUDANG yang isi).
    // Dikonfirmasi user: permintaan admin TETAP WAJIB lewat Gudang, sama seperti permintaan
    // operator - bukan jalur pintas. Fix: status jadi 'pending' (bukan skip ke 'submit'), field
    // yang ditulis dipersis-samakan dengan setujui() di atas (approval admin ke permintaan
    // OPERATOR biasa) - cuma status+qty+disetujui_admin_oleh/at, TIDAK isi updated_by/updated_at
    // (itu murni milik Gudang, isi kalau ditulis di sini bikin baris ini KELIATAN sudah
    // diproses Gudang padahal belum disentuh sama sekali - dicek live baseline baris pending
    // asli: updated_by/updated_at selalu null sampai Gudang proses).
    const rows = itemsValid.map(it => ({
      permintaan_id: perm.id,
      komponen_master_id: it.komponenId ? Number(it.komponenId) : null,
      nama_komponen: it.namaKomponen,
      qty: Number(it.qty),
      satuan: it.satuanDipilih || null,
      satuan_dipilih: it.satuanDipilih || null,
      status: 'pending', // admin = otomatis disetujui (disetujui_admin_oleh/at diisi di bawah), TAPI TETAP lewat Gudang buat pemenuhan fisik seperti permintaan operator
      disetujui_admin_oleh: adminUsername, disetujui_admin_at: nowIso,
      dilihat_operator: true,
      merk_belum_dipilih: false, // (1 Des 2026) dipilih dari daftar ber-merk; merk diisi trigger isi_merk_permintaan_item
    }))
    const { error: itemErr } = await supabase.from('permintaan_item').insert(rows)
    if (itemErr) {
      alert('Permintaan tersimpan tapi gagal simpan komponen: ' + itemErr.message)
      setAjukanSubmitting(false)
      return
    }
    setAjukanSubmitting(false)
    tutupAjukanModal()
    alert('Permintaan berhasil diajukan & langsung disetujui - sekarang menunggu diproses Gudang.')
    if (viewMode === 'riwayat') fetchRiwayat(riwayatTanggal)
  }

  const [rekapWoSearch, setRekapWoSearch] = useState('')
  const [rekapWoId, setRekapWoId] = useState<number | null>(null)
  const [rekapScopePanelId, setRekapScopePanelId] = useState<number | null>(null) // null = semua panel di WO ini
  const [rekapSearch, setRekapSearch] = useState('') // filter tabel di layar (poin A), TIDAK ikut query ulang
  const [rekapLoading, setRekapLoading] = useState(false)
  // (22 Okt 2026) koreksi qty disetujui per item (lib/koreksiPermintaan) - tanda "✎ dikoreksi" di Rekap; angka tidak berubah
  const [rekapKoreksiPeta, setRekapKoreksiPeta] = useState<Record<number, KoreksiPermintaan[]>>({})
  const [rekapRawItems, setRekapRawItems] = useState<ItemRekap[]>([])
  // (3 Des 2026) rincian per baris rekap (accordion, dimuat malas saat dibuka; boleh beberapa terbuka). Kunci = key baris rekap.
  // Terikat ke cakupan item (dasar): bila data/cakupan panel berubah, semua rincian otomatis tertutup & hasil muat lama dibuang.
  const [rekapBukaS, setRekapBukaS] = useState<{ dasar: ItemRekap[] | null; peta: Record<string, { status: 'muat' | 'ok' | 'galat'; rows: RincianRekap[]; pesan?: string }> }>({ dasar: null, peta: {} })
  const [rekapCetakRincian, setRekapCetakRincian] = useState(false) // cetak: "Sertakan rincian" (bawaan mati)
  const [rekapMenyiapkanCetak, setRekapMenyiapkanCetak] = useState(false)
  // (17 Okt 2026) rekap ikut sampai ARSIP - WO/panel aktif (woData) digabung panel arsip & WO arsip
  // (lib/rekapPermintaanArsip.ts, salinan identik di vista-pekerja). null = belum dimuat -> pakai WO aktif saja dulu.
  const [rekapWoArsip, setRekapWoArsip] = useState<WoRekap[] | null>(null)
  const [rekapTanpaRincian, setRekapTanpaRincian] = useState<PermintaanTanpaRincian[]>([]) // (18 Okt 2026) kepala tanpa item
  const [rekapTampilArsip, setRekapTampilArsip] = useState(true)
  useEffect(() => {
    if (viewMode !== 'rekap') return
    let batal = false
    gabungDenganArsip((woData || []).map((w: any) => ({ id: w.id, wo: w.wo, proyek: w.proyek, panels: (w.panels || []).map((p: any) => ({ id: p.id, nama: p.nama })) })))
      .then(v => { if (!batal) setRekapWoArsip(v) })
      .catch((e: any) => { console.error('[Rekap] gagal memuat panel arsip:', e); alert('Gagal memuat panel arsip untuk rekap: ' + (e?.message || e)) })
    return () => { batal = true }
  }, [viewMode, woData])
  const rekapWos = useMemo(() => {
    const dasar: WoRekap[] = rekapWoArsip || (woData || []).map((w: any) => ({ id: w.id, wo: w.wo, proyek: w.proyek, arsip: false,
      panels: (w.panels || []).map((p: any) => ({ id: p.id, nama: p.nama, woId: w.id, arsip: false })) }))
    return dasar.map(w => ({ ...w, panels: (rekapTampilArsip ? w.panels : w.panels.filter(p => !p.arsip)).slice().sort((a, b) => (a.nama || '').localeCompare(b.nama || '')) }))
      .filter(w => w.panels.length > 0 && (rekapTampilArsip || !w.arsip))
      .map(w => ({ ...w, panelCount: w.panels.length, panelArsip: w.panels.filter(p => p.arsip).length }))
      .sort((a, b) => (a.wo || '').localeCompare(b.wo || ''))
  }, [rekapWoArsip, woData, rekapTampilArsip])
  const rekapWo = rekapWos.find((w: any) => w.id === rekapWoId) || null
  const rekapWoFiltered = rekapWos.filter((w: any) => {
    const q = rekapWoSearch.trim().toLowerCase()
    if (!q) return true
    return [w.wo, w.proyek].join(' ').toLowerCase().includes(q)
  })
  const rekapPanelsInWo = rekapWo?.panels || []

  // (3 Des 2026, tinjauan) penanda urutan: ganti WO cepat -> hanya hasil muat TERBARU yang dipakai.
  const rekapSeqRef = useRef(0)
  const fetchRekap = async (woId: number) => {
    const seq = ++rekapSeqRef.current
    const basi = () => seq !== rekapSeqRef.current
    setRekapLoading(true)
    try {
      // (17 Okt 2026) panel aktif lewat permintaan.panel_id, panel arsip lewat permintaan.panel_id_arsip (lib/rekapPermintaanArsip.ts)
      const panelsWo = rekapWos.find((w: any) => w.id === woId)?.panels || []
      if (panelsWo.length === 0) { setRekapRawItems([]); setRekapTanpaRincian([]); setRekapLoading(false); return }
      const [items, tanpaRincian] = await Promise.all([muatItemRekap(panelsWo), muatPermintaanTanpaRincian(panelsWo)])
      if (basi()) return
      let koreksi: Record<number, KoreksiPermintaan[]> = {}
      try { koreksi = await muatKoreksiDisetujui(items.map(it => it.id)) }
      catch (e: any) { console.error('[Rekap] gagal memuat koreksi (tanda dikoreksi tidak tampil):', e) }
      if (basi()) return
      setRekapRawItems(items); setRekapKoreksiPeta(koreksi)
      setRekapTanpaRincian(tanpaRincian)
    } catch (e: any) {
      if (basi()) return
      alert('Gagal memuat rekap: ' + e.message)
    }
    setRekapLoading(false)
  }

  useEffect(() => {
    if (viewMode === 'rekap' && rekapWoId) fetchRekap(rekapWoId)
    // Ganti WO -> reset cakupan panel & search lama, jangan sampai nyangkut ke WO baru.
    setRekapScopePanelId(null)
    setRekapSearch('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, rekapWoId, rekapWoArsip, rekapTampilArsip])

  // Agregasi (SUM per divisi+komponen_master_id+satuan) DIHITUNG ULANG tiap kali cakupan panel
  // (rekapScopePanelId) berubah - murni di memori dari rekapRawItems, gak query ulang.
  // Divisi (14 Sep 2026) IKUT masuk key grouping - item yang sama diminta 2 divisi beda TETAP
  // 2 baris terpisah (bukan digabung jadi 1), biar qty per baris tetap akurat mewakili 1 divisi.
  // Sumber divisi = permintaan.divisi (kolom yang SUDAH ADA, diisi otomatis dari divisi login
  // operator saat submit - dipakai juga di tab Menunggu Persetujuan/Riwayat/Koreksi Qty).
  // (3 Des 2026) dipecah juga per MERK YANG DIKELUARKAN - satu fungsi bersama kelompokRekapPerMerk (lib/rekapPermintaanArsip,
  // salinan identik di Rekap Gudang vista-pekerja). Total qty tidak berubah, hanya dipecah per merk.
  const rekapItemsCakupan = useMemo(() => rekapScopePanelId ? rekapRawItems.filter(it => it.panel_id === rekapScopePanelId) : rekapRawItems, [rekapRawItems, rekapScopePanelId])
  const rekapRowsFull = useMemo(() =>
    kelompokRekapPerMerk(rekapItemsCakupan).map(v => ({ ...v, koreksi: teksTandaKoreksi(v.ids, rekapKoreksiPeta, v.satuan) })),
  [rekapItemsCakupan, rekapKoreksiPeta])
  const rekapBuka = rekapBukaS.dasar === rekapItemsCakupan ? rekapBukaS.peta : {}
  const rekapTokenRef = useRef<Record<string, number>>({}) // hasil muat hanya dipakai bila masih permintaan TERBARU utk baris itu
  const rekapNamaPanel = (id: number) => rekapPanelsInWo.find(p => p.id === id)?.nama || `#${id}`
  const itemsBarisRekap = (ids: number[]) => { const set = new Set(ids); return rekapItemsCakupan.filter(it => set.has(it.id)) }
  const toggleRincianRekap = async (key: string, ids: number[], ulang = false) => {
    const dasar = rekapItemsCakupan
    const token = (rekapTokenRef.current[key] || 0) + 1
    rekapTokenRef.current[key] = token
    const petaDari = (s: typeof rekapBukaS) => s.dasar === dasar ? s.peta : {}
    if (rekapBuka[key] && !ulang) { setRekapBukaS(s => { const n = { ...petaDari(s) }; delete n[key]; return { dasar, peta: n } }); return }
    setRekapBukaS(s => ({ dasar, peta: { ...petaDari(s), [key]: { status: 'muat', rows: [] } } }))
    // hasil hanya dipakai bila cakupan sama & baris masih terbuka
    const pasang = (v: { status: 'ok' | 'galat'; rows: RincianRekap[]; pesan?: string }) =>
      setRekapBukaS(s => s.dasar === dasar && s.peta[key] && rekapTokenRef.current[key] === token ? { dasar, peta: { ...s.peta, [key]: v } } : s)
    try {
      const rows = await muatRincianRekap(itemsBarisRekap(ids))
      pasang({ status: 'ok', rows })
    } catch (e) {
      console.error('[Rekap] gagal memuat rincian:', e)
      const pesan = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)
      pasang({ status: 'galat', rows: [], pesan })
    }
  }

  // Filter search box (poin A) - CLIENT-SIDE doang, gak nyentuh rekapRawItems/query. Dipakai
  // buat render tabel DAN print sekaligus (array yang sama) - biar WYSIWYG, cetak persis yang
  // lagi kelihatan di layar kalau search sedang aktif, bukan seluruh data mentah.
  const rekapRowsDisplayed = useMemo(() => {
    const q = rekapSearch.trim().toLowerCase()
    if (!q) return rekapRowsFull
    return rekapRowsFull.filter(r => [r.nama, r.merk, ...r.merkDimintaDiganti].some(v => (v || '').toLowerCase().includes(q)))
  }, [rekapRowsFull, rekapSearch])

  // Kelompok per divisi (29 Sep 2026) - MURNI urutan render dari rekapRowsDisplayed yang sama
  // (data/query/agregasi gak berubah). Grup diurut pakai bandingDivisiRekap; item DI DALAM grup
  // tetap urutan asli (A-Z nama). Dipakai tabel layar DAN dokumen print biar tetap WYSIWYG.
  const rekapGrup = useMemo(() => {
    const map: Record<string, typeof rekapRowsDisplayed> = {}
    rekapRowsDisplayed.forEach(r => { (map[r.divisi] ||= []).push(r) })
    return Object.keys(map).sort(bandingDivisiRekap).map(divisi => ({ divisi, label: DIVISI_LABEL[divisi] || divisi, rows: map[divisi] }))
  }, [rekapRowsDisplayed])

  // Print (REVISI 11 Sep 2026, audit "sidebar ikut ke-print") - dulu window.print() langsung di
  // halaman utama + CSS .no-print buat nyembunyiin toolbar. TERNYATA gak cukup - sidebar/navbar
  // app shell (App.tsx, DI LUAR komponen ini) ikut tercetak karena gak ada CSS print yang
  // nyembunyiin itu (component ini gak punya akses ke markup App.tsx buat nge-hide-nya).
  // Pendekatan baru: bikin window BARU (window.open) isinya HTML MANDIRI (bukan render React
  // sama sekali) - CUMA dokumen rekap, gak ada app shell apa pun buat disembunyikan karena
  // emang gak pernah dirender di situ. Data (rekapWo, rekapRowsDisplayed dkk) di-bake langsung
  // ke string HTML lewat closure - window baru gak butuh akses ke state React.
  const openPrintWindow = async () => {
    if (!rekapWo || rekapMenyiapkanCetak || rekapLoading) return
    const rows = rekapRowsDisplayed
    // (3 Des 2026) "Sertakan rincian" - jendela dibuka DULU (sebelum menunggu data) supaya tidak diblokir browser.
    const win = window.open('', '_blank', 'width=900,height=1100')
    if (!win) { alert('Popup diblokir browser - izinkan popup buat halaman ini supaya bisa print.'); return }
    const rincianPer: Record<string, RincianRekap[]> = {}
    if (rekapCetakRincian) {
      win.document.write('<p style="font-family:Arial;padding:24px">Menyiapkan rincian...</p>')
      setRekapMenyiapkanCetak(true)
      try {
        const semua = await muatRincianRekap(itemsBarisRekap(rows.flatMap(r => r.ids)))
        const keDari: Record<number, string> = {}
        rows.forEach(r => r.ids.forEach(id => { keDari[id] = r.key }))
        for (const x of semua) (rincianPer[keDari[x.id]] ||= []).push(x)
      } catch (e) {
        console.error('[Rekap] gagal memuat rincian utk cetak:', e)
        win.close(); setRekapMenyiapkanCetak(false)
        alert('Gagal memuat rincian untuk dicetak: ' + (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)) + '\nCoba lagi, atau cetak tanpa rincian.')
        return
      }
      setRekapMenyiapkanCetak(false)
      if (win.closed) return // jendela cetak ditutup selama menunggu rincian
    }
    const merkCetak = (r: typeof rows[number]) => escapeHtml(r.merk || TEKS_MERK_KOSONG) + (r.jumlahDiganti > 0
      ? ` <span class="ganti">${escapeHtml(labelMerkDiRekap(r.merkDimintaDiganti))}${dimintaBermerk(r.merkDimintaDiganti).length ? ` (diminta <s>${escapeHtml(dimintaBermerk(r.merkDimintaDiganti).join(', '))}</s>)` : ''}</span>` : '')
    const rincianCetak = (r: typeof rows[number]) => !rekapCetakRincian ? '' : `<tr class="rinci"><td></td><td colspan="4">${(rincianPer[r.key] || []).map(x =>
      `<div>${escapeHtml(fmtTglKeluar(x.tanggal_keluar))} · ${escapeHtml(x.qty.toLocaleString('id-ID'))} ${escapeHtml(x.satuan)} · ${escapeHtml(rekapNamaPanel(x.panel_id))} · peminta ${escapeHtml(x.peminta || '-')} · disetujui ${escapeHtml(x.penyetuju || '-')} · disiapkan ${escapeHtml(x.penyiap || '-')}${x.keterangan ? ` · ${escapeHtml(x.keterangan)}` : ''}</div>`).join('') || '-'}</td></tr>`
    const panelListLabel = rekapScopePanelId
      ? (rekapPanelsInWo.find((p: any) => p.id === rekapScopePanelId)?.nama || '-')
      : rekapPanelsInWo.map((p: any) => p.nama).join(', ')
    const judulWo = `WO ${rekapWo.wo}${rekapScopePanelId ? '' : ` (gabungan ${rekapPanelsInWo.length} panel)`}`
    // KOP SURAT RESMI (7 Okt 2026) - kop penuh di halaman 1, kop ringkas di halaman lanjutan
    // (lib/kopSuratKonfig.ts halamanCetakBerkop). Menggantikan kop sederhana lama (logo + nama PT + garis
    // biru). Isi dokumen (judul, info, tabel, tanda tangan) TIDAK berubah.
    const isiHtml = `
  <div class="doc-title"><h1>REKAP PERMINTAAN BARANG</h1></div>
  <div class="info-block">
    <div><b>Proyek</b>: ${escapeHtml(rekapWo.proyek)}</div>
    <div><b>WO</b>: ${escapeHtml(judulWo)}</div>
    <div><b>Panel</b>: ${escapeHtml(panelListLabel)}</div>
    <div><b>Tanggal cetak</b>: ${escapeHtml(fmtDateTime(new Date().toISOString()))}</div>
  </div>
  <table class="rekap${rekapCetakRincian ? ' dgn-rinci' : ''}">
    <thead><tr><th>Divisi</th><th>Nama Item</th><th>Merk</th><th class="num">Total Qty</th><th class="center">Satuan</th></tr></thead>
    ${rekapGrup.map(g => `<tbody>
      <tr class="grup"><td colspan="5">${escapeHtml(g.label)} <span>(${g.rows.length} item)</span></td></tr>
      ${g.rows.map(r => `<tr><td>${escapeHtml(DIVISI_LABEL[r.divisi] || r.divisi)}</td><td>${escapeHtml(r.nama)}${r.koreksi ? ` <span style="color:#b45309">✎ ${escapeHtml(r.koreksi)}</span>` : ''}</td><td>${merkCetak(r)}</td><td class="num">${escapeHtml(r.totalQty.toLocaleString('id-ID'))}</td><td class="center">${escapeHtml(r.satuan)}</td></tr>${rincianCetak(r)}`).join('')}
    </tbody>`).join('')}
    <tfoot><tr><td colspan="5">Total ${rows.length} jenis item</td></tr></tfoot>
  </table>
  <div class="ttd-section">
    <div class="ttd-col"><div class="ttd-label">Dibuat oleh</div><div class="ttd-line"></div><div class="ttd-name">Nama: ______________</div></div>
    <div class="ttd-col"><div class="ttd-label">Diperiksa oleh</div><div class="ttd-line"></div><div class="ttd-name">Nama: ______________</div></div>
    <div class="ttd-col"><div class="ttd-label">Disetujui oleh</div><div class="ttd-line"></div><div class="ttd-name">Nama: ______________</div></div>
  </div>`
    const kop = halamanCetakBerkop({ aset: asetKopHtml(), subKopRingkas: `Rekap Permintaan Barang \u00b7 WO ${rekapWo.wo}`, isiHtml })
    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Rekap Permintaan Barang - WO ${escapeHtml(rekapWo.wo)}</title>
<style>
  ${kop.css}
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #1e293b; margin: 0; padding: 0; }
  .doc-title { text-align: center; margin: 0 0 18px; }
  .doc-title h1 { font-size: 17px; font-weight: 800; letter-spacing: 1.2px; margin: 0; color: #1e3a8a; }
  .info-block { font-size: 12px; color: #334155; margin-bottom: 20px; line-height: 1.7; }
  .info-block b { color: #1e293b; display: inline-block; width: 90px; }
  table.rekap { width: 100%; border-collapse: collapse; font-size: 12px; }
  table.rekap thead { display: table-header-group; }
  table.rekap tfoot { display: table-footer-group; }
  table.rekap tr { page-break-inside: avoid; }
  table.rekap th { background: #1e3a8a; color: #fff; text-align: left; padding: 9px 10px; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.4px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  table.rekap th.num, table.rekap td.num { text-align: right; }
  table.rekap th.center, table.rekap td.center { text-align: center; }
  table.rekap td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
  table.rekap tbody tr:nth-child(odd):not(.grup) { background: #f8fafc; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  /* Band nama divisi (1 tbody per divisi) - palet sama tfoot, gak boleh ketinggal sendirian di bawah halaman. */
  table.rekap tr.grup td { background: #eff6ff; color: #1e3a8a; font-weight: 800; font-size: 11px; text-transform: uppercase; letter-spacing: 0.4px; padding: 7px 10px; border-bottom: 1px solid #bfdbfe; page-break-after: avoid; break-after: avoid; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  table.rekap tr.grup td span { font-weight: 600; text-transform: none; letter-spacing: 0; color: #64748b; }
  table.rekap tfoot td { padding: 9px 10px; background: #eff6ff; color: #1e3a8a; font-weight: 700; border-top: 2px solid #1e3a8a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .ttd-section { margin-top: 48px; display: flex; justify-content: space-between; gap: 24px; page-break-inside: avoid; }
  .ttd-col { flex: 1; text-align: center; font-size: 12px; }
  .ttd-label { font-weight: 700; margin-bottom: 64px; }
  .ttd-line { border-top: 1px dashed #94a3b8; margin: 0 8px 6px; }
  .ttd-name { color: #64748b; font-size: 11px; }
  table.rekap .ganti { display: inline-block; font-size: 10px; font-weight: 700; color: #9a3412; }
  table.rekap tr.rinci td { font-size: 10.5px; color: #334155; padding: 2px 10px 8px; background: #fff; }
  table.rekap.dgn-rinci tbody tr:not(.grup):not(.rinci) { background: #fff; break-after: avoid; page-break-after: avoid; }
  table.rekap tr.rinci div { padding: 1px 0; }
</style>
</head>
<body>
${kop.body}
</body>
</html>`
    win.document.open()
    win.document.write(html)
    win.document.close()
    // Cetak setelah gambar & font kop selesai dimuat (logo/font kop = file terpisah, bukan data URI lagi).
    let sudahCetak = false
    const cetak = async () => {
      if (sudahCetak) return
      sudahCetak = true
      try { await (win.document as any).fonts?.ready } catch { /* abaikan - tetap cetak */ }
      win.focus(); win.print()
    }
    if (win.document.readyState === 'complete') cetak(); else win.onload = cetak
  }

  // Penanda urutan (18 Nov 2026, temuan bug-detector M1): beberapa fetchData bisa berjalan bersamaan (realtime + muat
  // ulang setelah aksi); hanya hasil panggilan TERBARU yang dipakai, supaya respons lama tidak menimpa daftar yang baru.
  const fetchSeqRef = useRef(0)
  const fetchData = async (silent = false) => {
    const seq = ++fetchSeqRef.current
    if (!silent) setLoading(true)
    const itemRows = await fetchAllPaged((from, to) =>
      supabase.from('permintaan_item').select('*').eq('status', 'menunggu_admin').order('id').range(from, to))
    if (seq !== fetchSeqRef.current) { if (!silent) setLoading(false); return }
    if (itemRows.length === 0) { setItems([]); if (!silent) setLoading(false); return }
    const permIds = [...new Set(itemRows.map((it: any) => it.permintaan_id))]
    const perms = await fetchAllPagedPerPotongan(permIds, (bagian, from, to) => supabase.from('permintaan').select('*').in('id', bagian).order('id').range(from, to))
    if (seq !== fetchSeqRef.current) { if (!silent) setLoading(false); return }
    const permMap: Record<number, any> = {}
    perms.forEach((p: any) => { permMap[p.id] = p })
    const merged = itemRows.map((it: any) => ({ ...it, perm: permMap[it.permintaan_id] })).filter((it: any) => it.perm)
      .sort((a: any, b: any) => (a.perm.created_at || '').localeCompare(b.perm.created_at || ''))
    setItems(merged)
    setQtyEdit(prev => {
      const next = { ...prev }
      merged.forEach((it: any) => { if (next[it.id] === undefined) next[it.id] = String(it.qty) })
      return next
    })
    if (!silent) setLoading(false)
  }

  useEffect(() => {
    fetchData()
    const ch = supabase.channel('realtime-permintaan-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'permintaan_item' }, () => { if (!massalBerjalanRef.current) fetchData(true) })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [])

  // RIWAYAT (8 Sep 2026) - disetujui_admin_at itu penanda PERMANEN, gak pernah ditimpa lagi
  // walau Gudang belakangan ubah status jadi submit/reject - jadi query "pernah disetujui admin
  // di tanggal X" harus pakai kolom ini, BUKAN status saat ini. Ditolak admin sebaliknya terminal
  // (status='ditolak_admin' gak pernah berubah lagi), jadi dipakai updated_at sebagai jejak waktu.
  const fetchRiwayat = async (tanggal: string) => {
    setRiwayatLoading(true)
    const startIso = new Date(tanggal + 'T00:00:00').toISOString()
    const endIso = new Date(tanggal + 'T23:59:59.999').toISOString()
    try {
      const [disetujui, ditolak] = await Promise.all([
        fetchAllPaged((from, to) =>
          supabase.from('permintaan_item').select('*').not('disetujui_admin_at', 'is', null)
            .gte('disetujui_admin_at', startIso).lte('disetujui_admin_at', endIso).order('id').range(from, to)),
        fetchAllPaged((from, to) =>
          supabase.from('permintaan_item').select('*').eq('status', 'ditolak_admin')
            .gte('updated_at', startIso).lte('updated_at', endIso).order('id').range(from, to)),
      ])
      const itemRows = [...disetujui, ...ditolak]
      if (itemRows.length === 0) { setRiwayatItems([]); setRiwayatLoading(false); return }
      const permIds = [...new Set(itemRows.map((it: any) => it.permintaan_id))]
      const perms = await fetchAllPagedPerPotongan(permIds, (bagian, from, to) => supabase.from('permintaan').select('*').in('id', bagian).order('id').range(from, to))
      const permMap: Record<number, any> = {}
      perms.forEach((p: any) => { permMap[p.id] = p })
      const merged = itemRows.map((it: any) => ({ ...it, perm: permMap[it.permintaan_id] })).filter((it: any) => it.perm)
        .sort((a: any, b: any) => {
          const ta = a.status === 'ditolak_admin' ? a.updated_at : a.disetujui_admin_at
          const tb = b.status === 'ditolak_admin' ? b.updated_at : b.disetujui_admin_at
          return (tb || '').localeCompare(ta || '')
        })
      setRiwayatItems(merged)
      // Koreksi qty yang SUDAH disetujui, punya permintaan_item_id salah satu dari item yang
      // sedang ditampilkan - status='disetujui' saja (keputusan user, koreksi ditolak gak
      // dirender). Di-map per item, bisa lebih dari 1 koreksi per item (jarang, tapi mungkin).
      const itemIds = merged.map((it: any) => it.id)
      // (22 Okt 2026) pemuat bersama lib/koreksiPermintaan (paginasi + cek error), urut rantai koreksi
      const koreksiMap: Record<number, any[]> = await muatKoreksiDisetujui(itemIds)
      for (const id of Object.keys(koreksiMap)) koreksiMap[Number(id)] = rantaiKoreksi(koreksiMap[Number(id)])
      setRiwayatKoreksiMap(koreksiMap)
    } catch (e: any) {
      alert('Gagal memuat riwayat: ' + e.message)
    }
    setRiwayatLoading(false)
  }

  useEffect(() => {
    if (viewMode === 'riwayat') fetchRiwayat(riwayatTanggal)
  }, [viewMode, riwayatTanggal])

  // PENJAGA STATUS (18 Nov 2026, keputusan user Tahap 2 permintaan-tabel). Dulu update hanya .eq('id') - layar basi/dua
  // admin bisa menimpa keputusan: bukti item 2866 disetujui DIMAS 28 Okt 07.15 (sudah masuk antrean Gudang) lalu ditimpa
  // "ditolak" LUTVAN 08.02. Sekarang setujui/tolak HANYA berlaku bila item MASIH 'menunggu_admin' (.eq('status', ...)) &
  // jumlah baris yang berubah dicek (.select('id')): 0 baris = sudah diproses admin lain -> tidak menimpa, tidak kirim
  // notifikasi, daftar dimuat ulang. Kolom/isi yang ditulis SAMA PERSIS dgn sebelumnya. Dipakai aksi per baris & massal.
  type HasilTulis = { hasil: 'ok' | 'sudah_diproses' | 'gagal'; pesan?: string }
  type PermRingkas = { jenis?: string; operator_nama?: string; divisi?: string; proyek?: string; panel_nama?: string }
  type ItemRingkas = { id: number; nama_komponen?: string; qty?: number; satuan?: string | null; merk?: string | null; merk_belum_dipilih?: boolean | null; perm: PermRingkas }
  // (26 Nov 2026) Setujui TANPA mengubah qty: kolom qty TIDAK dikirim lagi (nilainya sama). Mengubah qty saat menyetujui WAJIB
  // catatan & tercatat di riwayat koreksi -> setujuiDenganKoreksi (RPC). Penjaga: qty beda = tolak di sini.
  const tulisSetujui = async (it: ItemRingkas, qtyBaru: number): Promise<HasilTulis> => {
    if (qtyBaru !== Number(it.qty)) return { hasil: 'gagal', pesan: 'qty diubah - wajib disetujui per baris dengan catatan' }
    const { data, error } = await supabase.from('permintaan_item').update({
      status: 'pending', disetujui_admin_oleh: adminUsername, disetujui_admin_at: new Date().toISOString(),
    }).eq('id', it.id).eq('status', 'menunggu_admin').select('id')
    if (error) return { hasil: 'gagal', pesan: error.message }
    return (data || []).length > 0 ? { hasil: 'ok' } : { hasil: 'sudah_diproses' }
  }
  const tulisTolak = async (it: ItemRingkas, alasan: string): Promise<HasilTulis> => {
    const { data, error } = await supabase.from('permintaan_item').update({
      status: 'ditolak_admin', catatan_reject: alasan, updated_by: adminUsername, updated_at: new Date().toISOString(),
    }).eq('id', it.id).eq('status', 'menunggu_admin').select('id')
    if (error) return { hasil: 'gagal', pesan: error.message }
    return (data || []).length > 0 ? { hasil: 'ok' } : { hasil: 'sudah_diproses' }
  }
  // Notifikasi ke Gudang - isi sama dgn sebelumnya; jumlahItem = jumlah item yang disetujui sekaligus (aksi per baris = 1).
  const notifDisetujui = async (perm: PermRingkas, jumlahItem: number) => {
    try {
      const { error } = await supabase.functions.invoke('notify-permintaan', { body: {
        trigger: 'admin_disetujui', jenis: perm.jenis, operatorNama: perm.operator_nama, divisi: perm.divisi,
        proyek: perm.proyek, panelNama: perm.panel_nama, jumlahItem,
      } })
      if (error) console.error('[Permintaan] notifikasi disetujui gagal (keputusan tetap tersimpan):', error)
    } catch (e) { console.error('[Permintaan] notifikasi disetujui gagal (keputusan tetap tersimpan):', e) }
  }
  const notifDitolak = async (it: ItemRingkas, alasan: string) => {
    try {
      const { error } = await supabase.functions.invoke('notify-permintaan', { body: {
        trigger: 'admin_ditolak', targetDivisi: it.perm.divisi,
        namaKomponen: it.nama_komponen, qty: it.qty, satuan: it.satuan, alasan,
      } })
      if (error) console.error('[Permintaan] notifikasi ditolak gagal (keputusan tetap tersimpan):', error)
    } catch (e) { console.error('[Permintaan] notifikasi ditolak gagal (keputusan tetap tersimpan):', e) }
  }
  const PESAN_SUDAH_DIPROSES = 'Item ini sudah tidak menunggu persetujuan (sudah diproses/diubah di tempat lain) - tidak diubah. Daftar dimuat ulang.'
  // Muat ulang daftar setelah aksi - galat tidak didiamkan (aturan A.2).
  const muatUlang = () => {
    fetchData(true).catch((e: unknown) => {
      console.error('[Permintaan] gagal memuat ulang daftar menunggu:', e)
      alert('Gagal memuat ulang daftar: ' + (e instanceof Error ? e.message : String(e)) + '. Muat ulang halaman.')
    })
  }
  // SATU aturan qty sah (dipakai Setujui per baris & massal): angka > 0. null = tidak sah.
  const qtySah = (it: ItemRingkas): number | null => {
    const teks = String(qtyEdit[it.id] ?? it.qty ?? '').trim()
    const q = Number(teks)
    return !teks || isNaN(q) || q <= 0 ? null : q
  }

  // SETUJUI DENGAN QTY DIUBAH (26 Nov 2026, keputusan user): catatan wajib; status + qty + riwayat koreksi (sumber
  // admin_saat_setuju, qty_lama = angka asli operator) dalam SATU transaksi server (RPC setujui_permintaan_dengan_koreksi,
  // migration 20261126040000; penjaga status menunggu_admin & qty lama sama dgn tulisSetujui). Tanpa withRetry (tidak idempoten).
  const [setujuiUbahQty, setSetujuiUbahQty] = useState<{ it: ItemKoreksiAdmin; qtyBaru: number } | null>(null)
  const [setujuiKoreksiCatatan, setSetujuiKoreksiCatatan] = useState('')
  const simpanSetujuiDenganKoreksi = async () => {
    if (!setujuiUbahQty || processingId !== null) return
    const { it, qtyBaru } = setujuiUbahQty
    const catatan = setujuiKoreksiCatatan.trim()
    if (catatan.length < 3) { alert('Catatan alasan qty diubah wajib diisi (min. 3 huruf).'); return }
    setProcessingId(it.id)
    const { error } = await rpcBaru('setujui_permintaan_dengan_koreksi', {
      p_item_id: it.id, p_qty_lama: Number(it.qty), p_qty_baru: qtyBaru, p_catatan: catatan, p_admin: adminUsername,
    })
    setProcessingId(null)
    if (error) {
      console.error('[Permintaan] setujui dengan koreksi qty gagal:', error)
      if (error.code === 'P0001') {
        alert(error.message + '\n\nDaftar dimuat ulang. Bila Anda baru saja menekan Setujui lalu koneksi sempat putus, persetujuan Anda mungkin SUDAH tersimpan - periksa Riwayat.')
        setSetujuiUbahQty(null); muatUlang(); return
      }
      alert('Gagal menyetujui: ' + error.message)
      return
    }
    setSetujuiUbahQty(null)
    setSetujuiKoreksiCatatan('')
    await notifDisetujui(it.perm, 1)
  }

  const setujui = async (it: any) => {
    const qtyBaru = qtySah(it)
    if (qtyBaru === null) { alert('Qty harus diisi, angka lebih dari 0'); return }
    if (qtyBaru !== Number(it.qty)) { setSetujuiKoreksiCatatan(''); setSetujuiUbahQty({ it, qtyBaru }); return }
    setProcessingId(it.id)
    const r = await tulisSetujui(it, qtyBaru)
    if (r.hasil === 'gagal') { alert('Gagal menyetujui: ' + r.pesan); setProcessingId(null); return }
    if (r.hasil === 'sudah_diproses') { alert(PESAN_SUDAH_DIPROSES); setProcessingId(null); muatUlang(); return }
    await notifDisetujui(it.perm, 1)
    setProcessingId(null)
  }

  const tolak = async () => {
    if (!rejectTarget) return
    if (!rejectAlasan.trim()) { alert('Alasan penolakan wajib diisi'); return }
    setProcessingId(rejectTarget.id)
    const r = await tulisTolak(rejectTarget, rejectAlasan.trim())
    if (r.hasil === 'gagal') { alert('Gagal menolak: ' + r.pesan); setProcessingId(null); return }
    if (r.hasil === 'sudah_diproses') alert(PESAN_SUDAH_DIPROSES)
    else await notifDitolak(rejectTarget, rejectAlasan.trim())
    setProcessingId(null)
    setRejectTarget(null)
    setRejectAlasan('')
    if (r.hasil === 'sudah_diproses') muatUlang()
  }

  // MENUNGGU PERSETUJUAN - blok per proyek + panel + divisi (18 Nov 2026, Tahap 2). Urutan blok: divisi (urutan proses
  // produksi, sama Rekap), lalu proyek, panel; item di dalam blok tetap urut waktu diminta (urutan fetchData).
  const qMenunggu = menungguCari.trim().toLowerCase()
  const menungguTampil: ItemAksi[] = items.filter((it) => (menungguDivisi === 'ALL' || (it.perm.divisi || '-') === menungguDivisi)
    && (!qMenunggu || [it.nama_komponen, it.merk, it.perm.proyek, it.perm.panel_nama, it.perm.operator_nama, it.perm.wo_number].join(' ').toLowerCase().includes(qMenunggu)))
  const menungguDivisiOpsi = [...new Set([...items.map((it) => it.perm.divisi || '-'), ...(menungguDivisi !== 'ALL' ? [menungguDivisi] : [])])].sort(bandingDivisiRekap)
  const blokMap = new Map<string, { kunci: string; proyek: string; panel: string; wo: string; divisi: string; items: ItemAksi[] }>()
  menungguTampil.forEach((it) => {
    const proyek = it.perm.proyek || '-', panel = it.perm.panel_nama || '-', wo = it.perm.wo_number || '', divisi = it.perm.divisi || '-'
    const kunci = [proyek, panel, wo, divisi].join('|')
    if (!blokMap.has(kunci)) blokMap.set(kunci, { kunci, proyek, panel, wo, divisi, items: [] })
    blokMap.get(kunci)!.items.push(it)
  })
  const menungguBlok = [...blokMap.values()].sort((a, b) => bandingDivisiRekap(a.divisi, b.divisi) || a.proyek.localeCompare(b.proyek) || a.panel.localeCompare(b.panel))
  // Pilihan hanya untuk item yang MASIH ada di daftar (item yang diproses admin lain via realtime otomatis keluar) DAN
  // sedang TERLIHAT (filter cari/divisi) - item terpilih yang tersembunyi filter tidak ikut diproses (temuan regresi T1).
  const dipilihValid: ItemAksi[] = menungguTampil.filter((it) => dipilih.has(it.id))
  const dipilihTersembunyi = items.filter((it) => dipilih.has(it.id)).length - dipilihValid.length
  const sibuk = processingId !== null || !!massal // dialog massal terbuka -> aksi & isian qty di belakang dikunci

  // AKSI MASSAL (18 Nov 2026, keputusan user): memanggil tulisSetujui/tulisTolak yang SAMA per item, BERURUTAN (bukan
  // paralel). Penjaga status (Tahap 2a) menjamin tidak ada timpa/dobel bila admin lain memproses item yang sama. Gagal
  // sebagian (mis. koneksi putus di tengah): item yang berhasil tetap tersimpan, yang gagal tetap di daftar & tetap
  // terpilih untuk dicoba lagi; ringkasan ditampilkan. Notifikasi Gudang (admin_disetujui) digabung per permintaan
  // (jumlahItem = jumlah item permintaan itu yang disetujui) - isi sama dgn notifikasi lama; penolakan tetap per item.
  const mulaiSetujuiMassal = (daftar: ItemAksi[]) => {
    const sah: ItemAksi[] = [], lewati: ItemAksi[] = [], lewatiDiubah: ItemAksi[] = []
    const qty: Record<number, number> = {}
    daftar.forEach((it) => {
      const q = qtySah(it)
      if (q === null) lewati.push(it)
      else if (q !== Number(it.qty)) lewatiDiubah.push(it) // (26 Nov 2026) qty diubah = wajib catatan -> per baris
      else { sah.push(it); qty[it.id] = q }
    })
    setMassal({ jenis: 'setujui', daftar: sah, lewati, lewatiDiubah, qty, berjalan: false, selesai: 0, hasil: null })
  }
  const mulaiTolakMassal = (daftar: ItemAksi[]) => {
    setMassalAlasan('')
    setMassal({ jenis: 'tolak', daftar: [...daftar], lewati: [], qty: {}, berjalan: false, selesai: 0, hasil: null })
  }
  const jalankanMassal = async () => {
    if (!massal || massal.berjalan) return
    const alasan = massalAlasan.trim()
    if (massal.jenis === 'tolak' && !alasan) { alert('Alasan penolakan wajib diisi'); return }
    const { jenis, daftar } = massal
    setMassal({ ...massal, berjalan: true, selesai: 0 })
    massalBerjalanRef.current = true
    let ok = 0, sudah = 0
    const gagal: string[] = []
    const idGagal = new Set<number>()
    const perPermintaan = new Map<number, { perm: ItemAksi['perm']; n: number }>()
    // Notifikasi Gudang dikirim SEGERA setelah item terakhir sebuah permintaan selesai diproses (bukan menunggu seluruh
    // daftar) - bila tab ditutup/koneksi putus di tengah, permintaan yang sudah tuntas tetap mendapat notifikasi.
    const kunciPerm = (it: ItemAksi) => it.permintaan_id ?? -it.id
    const indeksTerakhir = new Map<number, number>()
    daftar.forEach((it, idx) => indeksTerakhir.set(kunciPerm(it), idx))
    const kirimNotifPerm = async (k: number) => {
      const e = perPermintaan.get(k)
      if (e && e.n > 0) { perPermintaan.delete(k); await notifDisetujui(e.perm, e.n) }
    }
    let i = 0
    try {
    for (; i < daftar.length; i++) {
      const it = daftar[i]
      const r = jenis === 'setujui' ? await tulisSetujui(it, massal.qty[it.id]) : await tulisTolak(it, alasan)
      if (r.hasil === 'ok') {
        ok++
        if (jenis === 'setujui') {
          const k = kunciPerm(it)
          const e = perPermintaan.get(k) || { perm: it.perm, n: 0 }
          e.n++; perPermintaan.set(k, e)
        } else await notifDitolak(it, alasan)
      } else if (r.hasil === 'sudah_diproses') sudah++
      else { gagal.push(`${it.nama_komponen}: ${r.pesan}`); idGagal.add(it.id) }
      if (jenis === 'setujui' && indeksTerakhir.get(kunciPerm(it)) === i) await kirimNotifPerm(kunciPerm(it))
      const selesai = i + 1
      setMassal(m => m && { ...m, selesai })
    }
    } catch (e: unknown) {
      // Galat tak terduga di tengah (bukan {error} biasa): sisa item dicatat gagal & tetap terpilih; dialog tidak macet.
      const pesan = e instanceof Error ? e.message : String(e)
      for (; i < daftar.length; i++) { gagal.push(`${daftar[i].nama_komponen}: ${pesan}`); idGagal.add(daftar[i].id) }
    }
    massalBerjalanRef.current = false
    // Sisa (hanya bila loop terhenti galat tak terduga): item yang SUDAH tersimpan tetap diberi notifikasi.
    for (const k of [...perPermintaan.keys()]) await kirimNotifPerm(k)
    setDipilih(prev => { const n = new Set(prev); daftar.forEach((it) => { if (!idGagal.has(it.id)) n.delete(it.id) }); return n })
    setMassal(m => m && { ...m, berjalan: false, hasil: { ok, sudah, gagal } })
    muatUlang()
  }

  const riwayatFiltered = riwayatItems.filter((it: any) => {
    if (riwayatStatusFilter === 'DISETUJUI' && it.status === 'ditolak_admin') return false
    if (riwayatStatusFilter === 'DITOLAK' && it.status !== 'ditolak_admin') return false
    const q = riwayatSearch.trim().toLowerCase()
    if (!q) return true
    const hay = [it.nama_komponen, it.merk, it.merk_dikeluarkan, it.perm.proyek, it.perm.panel_nama, it.perm.operator_nama, it.perm.wo_number].join(' ').toLowerCase()
    return hay.includes(q)
  })
  // (18 Nov 2026) Filter divisi diterapkan SETELAH filter lama (tanggal/cari/status tidak berubah). Pilihan = divisi yang
  // ada di hasil filter lama supaya daftar pilihan tidak kosong.
  const riwayatDivisiOpsi = [...new Set(riwayatFiltered.map((it) => it.perm.divisi || '-'))].sort(bandingDivisiRekap)
  const riwayatTampil = riwayatDivisiFilter === 'ALL' ? riwayatFiltered : riwayatFiltered.filter((it) => (it.perm.divisi || '-') === riwayatDivisiFilter)
  const riwayatGrouped: Record<string, any[]> = {}
  riwayatTampil.forEach((it: any) => {
    const key = it.perm.divisi || '-'
    if (!riwayatGrouped[key]) riwayatGrouped[key] = []
    riwayatGrouped[key].push(it)
  })
  const riwayatDivisiKeys = Object.keys(riwayatGrouped).sort(bandingDivisiRekap) // urutan proses produksi, sama Rekap

  const koreksiGrouped: Record<string, any[]> = {}
  koreksiList.forEach((k: any) => {
    const key = k.item.perm.divisi || '-'
    if (!koreksiGrouped[key]) koreksiGrouped[key] = []
    koreksiGrouped[key].push(k)
  })
  const koreksiDivisiKeys = Object.keys(koreksiGrouped).sort()

  return (
    <div className="fi">
      {/* Banner header (14 Sep 2026, ikut gaya Quality Center/LaporanQCView.tsx - gradient biru +
          icon box + judul/deskripsi dinamis per tab + lingkaran dekoratif). Counter "X menunggu"
          fungsi lama TETAP ada, cuma dipindah ke dalam banner di sisi kanan. */}
      <div style={{ position: 'relative', overflow: 'hidden', background: 'linear-gradient(135deg,#eff6ff,#dbeafe)', border: '1px solid #bfdbfe', borderRadius: 14, padding: '20px 24px', marginBottom: 18, display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{ width: 56, height: 56, borderRadius: 14, background: '#1d4ed8', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 4px 12px #1d4ed84d', zIndex: 1 }}>
          <i className="ti ti-clipboard-list" style={{ fontSize: 28, color: '#fff' }} />
        </div>
        <div style={{ flex: 1, minWidth: 0, zIndex: 1 }}>
          <div style={{ fontSize: 19, fontWeight: 800, color: '#1e293b' }}>Permintaan Barang</div>
          <div style={{ fontSize: 12.5, fontWeight: 500, color: '#334155', marginTop: 2 }}>
            {viewMode === 'pending' ? 'Permintaan operator (BBMB/BBMU) harus disetujui di sini dulu sebelum masuk ke Gudang.' : viewMode === 'riwayat' ? 'Riwayat keputusan admin (disetujui / ditolak).' : viewMode === 'koreksi' ? 'Pengajuan koreksi qty dari Gudang (salah input) - qty ASLI baru berubah setelah disetujui di sini.' : 'Rekap semua item yang sudah keluar dari Gudang untuk 1 WO (gabungan semua panel di dalamnya), digabung per jenis item.'}
          </div>
        </div>
        {/* Ajukan Permintaan (admin) - SELALU tampil apapun viewMode aktif (aksi global, bukan
            konten per-tab), diposisikan sebelum badge counter yang emang cuma muncul per-tab. */}
        <button onClick={() => setAjukanModalOpen(true)}
          style={{ zIndex: 1, display: 'flex', alignItems: 'center', gap: 6, background: '#1d4ed8', color: '#fff', border: 'none', borderRadius: 20, padding: '9px 16px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', flexShrink: 0, fontFamily: 'inherit' }}>
          <i className="ti ti-plus" style={{ fontSize: 14 }} /> Ajukan Permintaan
        </button>
        {viewMode === 'pending' && (
          <span style={{ zIndex: 1, background: '#fff', color: '#1d4ed8', borderRadius: 20, padding: '5px 14px', fontSize: 12.5, fontWeight: 700, flexShrink: 0 }}>{items.length} menunggu</span>
        )}
        {viewMode === 'koreksi' && (
          <span style={{ zIndex: 1, background: '#fff', color: '#b45309', borderRadius: 20, padding: '5px 14px', fontSize: 12.5, fontWeight: 700, flexShrink: 0 }}>{koreksiList.length} menunggu</span>
        )}
        <div style={{ position: 'absolute', right: -24, top: -30, width: 150, height: 150, borderRadius: '50%', background: '#1d4ed81a' }} />
        <div style={{ position: 'absolute', right: 60, bottom: -40, width: 100, height: 100, borderRadius: '50%', background: '#1d4ed812' }} />
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 16, borderBottom: '1.5px solid var(--border-color,#e2e8f0)' }}>
        {/* Badge jumlah pending di label tab (16 Sep 2026) - items.length/koreksiList.length UDAH
            di-fetch + realtime-subscribe dari mount (independen dari viewMode aktif, lihat
            useEffect fetchData/fetchKoreksi di atas), jadi badge ini akurat real-time TANPA query
            baru sama sekali - murni tambahan render. Sembunyi total kalau 0 (bukan nampilin "0"). */}
        {[
          { key: 'pending', label: 'Menunggu Persetujuan', count: items.length },
          { key: 'riwayat', label: 'Riwayat', count: 0 },
          { key: 'rekap', label: 'Rekap per Panel', count: 0 },
          { key: 'koreksi', label: 'Koreksi Qty', count: koreksiList.length },
        ].map(t => (
          <button key={t.key} onClick={() => setViewMode(t.key as any)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '8px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer', background: 'none', border: 'none',
              borderBottom: viewMode === t.key ? '2.5px solid #2563eb' : '2.5px solid transparent',
              color: viewMode === t.key ? '#2563eb' : '#94a3b8', marginBottom: -1.5,
            }}>
            {t.label}
            {t.count > 0 && (
              <span style={{
                minWidth: 18, height: 18, padding: '0 5px', borderRadius: 9, background: '#dc2626', color: '#fff',
                fontSize: 10.5, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
              }}>{t.count}</span>
            )}
          </button>
        ))}
      </div>

      {viewMode === 'rekap' ? (
        rekapWo ? (
          <div>
            <style>{PERMINTAAN_TABEL_CSS}</style>
            <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
              <Btn color="#94a3b8" outline onClick={() => setRekapWoId(null)}>← Ganti WO</Btn>
              <Btn color="#1d4ed8" onClick={openPrintWindow} disabled={rekapMenyiapkanCetak || rekapLoading}>{rekapMenyiapkanCetak ? 'Menyiapkan...' : '🖨️ Print Rekap'}</Btn>
              <label className="rekap-cek">
                <input type="checkbox" checked={rekapCetakRincian} onChange={(e) => setRekapCetakRincian(e.target.checked)} />
                Sertakan rincian di cetakan
              </label>
              {rekapPanelsInWo.length > 1 && (
                <select value={rekapScopePanelId ?? ''} onChange={(e: any) => { setRekapBukaS({ dasar: null, peta: {} }); setRekapScopePanelId(e.target.value ? Number(e.target.value) : null) }}
                  style={{ height: 36, padding: '0 10px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12.5, fontWeight: 600, color: '#1e293b', background: '#fff', fontFamily: 'inherit', cursor: 'pointer' }}>
                  <option value="">Semua panel di WO ini ({rekapPanelsInWo.length})</option>
                  {rekapPanelsInWo.map((p: any) => <option key={p.id} value={p.id}>Cuma panel: {p.nama}{p.arsip ? ' (arsip)' : ''}</option>)}
                </select>
              )}
              <input type="text" placeholder="🔍 Cari nama item / merk..." value={rekapSearch}
                onChange={(e: any) => setRekapSearch(e.target.value)}
                style={{ flex: '1 1 180px', minWidth: 160, height: 36, padding: '0 12px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12.5, fontWeight: 500, color: '#1e293b', background: '#fff', fontFamily: 'inherit', outline: 'none' }} />
            </div>

            {/* Kop surat (7 Sep 2026 -> redesain 11 Sep 2026, buat dokumen cetak) - nama WO/proyek
                besar di tengah, tanggal cetak kecil muted di bawahnya, garis pemisah halus sebelum
                tabel. Warna header tabel di bawah (#1e3a8a) SAMA PERSIS dgn thS di RencanaHarian.tsx
                (tabel BUSBAR/Renhar) - biar konsisten satu tema warna di seluruh aplikasi. */}
            <div style={{ textAlign: 'center', padding: '18px 16px 16px', marginBottom: 0, borderBottom: '2px solid #1e3a8a' }}>
              <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600, letterSpacing: 0.4, textTransform: 'uppercase' }}>{rekapWo.proyek}</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#1e293b', marginTop: 2 }}>
                WO {rekapWo.wo}{rekapScopePanelId ? ` — ${rekapPanelsInWo.find((p: any) => p.id === rekapScopePanelId)?.nama || ''}` : ` (gabungan ${rekapPanelsInWo.length} panel)`}
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#1e3a8a', marginTop: 4 }}>REKAP PERMINTAAN BARANG</div>
              <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 6 }}>Item yang sudah keluar dari Gudang · dicetak {fmtDateTime(new Date().toISOString())}</div>
            </div>


            {/* (18 Okt 2026) permintaan yang kepalanya ada tapi tanpa satu pun item - ditampilkan, kepala tidak dihapus */}
            {!rekapLoading && (() => {
              const daftar = rekapTanpaRincian.filter(t => !rekapScopePanelId || t.panel_id === rekapScopePanelId)
              if (!daftar.length) return null
              const namaPanel = (id: number) => rekapPanelsInWo.find((p: any) => p.id === id)?.nama || `panel ${id}`
              const perPenyebab = [...new Set(daftar.map(t => t.penyebab))]
              return (
                <div style={{ margin: '12px 0', padding: '12px 14px', borderRadius: 10, background: '#fffbeb', border: '1px solid #fcd34d' }}>
                  {perPenyebab.map(py => (
                    <div key={py} style={{ marginBottom: 6 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 800, color: '#92400e', marginBottom: 4 }}>
                        <i className="ti ti-alert-triangle" style={{ marginRight: 6 }} />Permintaan tanpa rincian ({py})
                      </div>
                      {daftar.filter(t => t.penyebab === py).map(t => (
                        <div key={t.id} style={{ fontSize: 11.5, color: '#78350f', padding: '2px 0 2px 22px' }}>
                          #{t.id} · {t.jenis} · {t.divisi || '-'} · {new Date(t.created_at).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · {namaPanel(t.panel_id)}
                        </div>
                      ))}
                    </div>
                  ))}
                  <div style={{ fontSize: 10.5, color: '#a16207', marginTop: 4 }}>Kepala permintaan tersimpan, tapi isi barangnya tidak ada di data - tidak ikut terhitung di rekap.</div>
                </div>
              )
            })()}
            {rekapLoading ? (
              <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>Memuat...</div>
            ) : rekapRowsDisplayed.length === 0 && rekapRowsFull.length === 0 && rekapTanpaRincian.some(t => !rekapScopePanelId || t.panel_id === rekapScopePanelId) ? null : rekapRowsDisplayed.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 50, color: '#94a3b8', background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0' }}>
                <i className="ti ti-package-off" style={{ fontSize: 36, display: 'block', marginBottom: 10 }} />
                <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: 4 }}>
                  {rekapRowsFull.length === 0 ? 'Belum ada item' : 'Tidak ada item yang cocok dengan pencarian'}
                </div>
                <div style={{ fontSize: 12 }}>
                  {rekapRowsFull.length === 0 ? 'Belum ada permintaan barang yang sudah keluar dari Gudang untuk cakupan ini.' : `Coba kata kunci lain (pencarian: "${rekapSearch}").`}
                </div>
              </div>
            ) : (
              /* Tabel layar (14 Sep 2026, ikut gaya Quality Center - header abu terang + ikon per
                 baris) - SENGAJA beda dari header biru tua dokumen print (openPrintWindow di atas,
                 string HTML terpisah, TIDAK disentuh sama sekali) - style baru ini cuma buat
                 tampilan di layar aplikasi. */
              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflowX: 'auto' as const }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 640 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1.5px solid #e2e8f0' }}>
                      <th style={rekapThS}>Divisi</th>
                      <th style={rekapThS}>Nama Item</th>
                      <th style={rekapThS}>Merk</th>
                      <th style={{ ...rekapThS, textAlign: 'right' }}>Total Qty</th>
                      <th style={{ ...rekapThS, textAlign: 'center' }}>Satuan</th>
                    </tr>
                  </thead>
                  {rekapGrup.map((g, gi) => (
                  <tbody key={g.divisi}>
                    <tr style={{ background: '#f8fafc', borderTop: gi > 0 ? '1.5px solid #e2e8f0' : 'none', borderBottom: '1px solid #e2e8f0' }}>
                      <td colSpan={5} style={{ padding: '8px 14px', fontWeight: 800, fontSize: 11, color: '#475569', textTransform: 'uppercase' as const, letterSpacing: 0.4 }}>
                        {g.label} <span style={{ fontWeight: 600, color: '#94a3b8', textTransform: 'none' as const, letterSpacing: 0 }}>({g.rows.length} item)</span>
                      </td>
                    </tr>
                    {g.rows.map((r, ri) => { const buka = rekapBuka[r.key]; const idRinci = `rekap-rinci-${gi}-${ri}`; return (<Fragment key={r.key}>
                      <tr style={{ borderBottom: ri < g.rows.length - 1 || buka ? '1px solid #f1f5f9' : 'none' }}>
                        <td style={{ padding: '11px 14px', color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' as const }}>{DIVISI_LABEL[r.divisi] || r.divisi}</td>
                        <td style={{ padding: '11px 14px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <i className="ti ti-box" style={{ fontSize: 15, color: '#94a3b8', flexShrink: 0 }} />
                            <button type="button" className="rekap-nama" aria-expanded={!!buka} aria-controls={buka ? idRinci : undefined} onClick={() => toggleRincianRekap(r.key, r.ids)}
                              title="Lihat riwayat keluar barang ini">
                              <span aria-hidden="true" className="rekap-panah">▸</span>
                              <span className="rekap-nama-teks">{r.nama}</span>
                            </button>
                            {r.koreksi && <span title={r.koreksi} style={{ fontSize: 10.5, fontWeight: 700, color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '1px 7px', whiteSpace: 'nowrap' as const, cursor: 'help' }}>✎ dikoreksi</span>}
                          </div>
                          {r.koreksi && <div style={{ fontSize: 10.5, color: '#b45309', marginTop: 2, marginLeft: 23 }}>{r.koreksi}</div>}
                        </td>
                        <td style={{ padding: '11px 14px', overflowWrap: 'anywhere' as const }}>
                          {r.merk ? <span className="pbt-merk">{r.merk}</span> : <span className="pbt-merk-kosong">{TEKS_MERK_KOSONG}</span>}
                          {r.jumlahDiganti > 0 && <span className="pbt-merk-alasan">
                            <span className="pbt-merk-ganti" style={{ marginLeft: 0 }}>{labelMerkDiRekap(r.merkDimintaDiganti)}</span>{' '}
                            {dimintaBermerk(r.merkDimintaDiganti).length > 0 && <>diminta <s className="pbt-merk-coret">{dimintaBermerk(r.merkDimintaDiganti).join(', ')}</s></>}{r.jumlahDiganti < r.ids.length ? ` (${r.jumlahDiganti} dari ${r.ids.length} pengeluaran)` : ''}
                          </span>}
                        </td>
                        <td style={{ padding: '11px 14px', textAlign: 'right', fontWeight: 700, color: '#1e293b' }}>{r.totalQty.toLocaleString('id-ID')}</td>
                        <td style={{ padding: '11px 14px', textAlign: 'center', color: '#64748b' }}>{r.satuan}</td>
                      </tr>
                      {buka && (
                        <tr id={idRinci}>
                          <td colSpan={5} className="rekap-rinci-sel">
                            {buka.status === 'muat' ? <div role="status" className="rekap-pesan">Memuat riwayat...</div>
                            : buka.status === 'galat' ? <div role="alert" className="rekap-galat">
                                Gagal memuat riwayat: {buka.pesan}{' '}
                                <button type="button" className="rekap-ulang" onClick={() => toggleRincianRekap(r.key, r.ids, true)}>Coba lagi</button>
                              </div>
                            : buka.rows.length === 0 ? <div className="rekap-pesan">Tidak ada rincian pengeluaran.</div>
                            : <div style={{ overflowX: 'auto' as const }}>
                                <table className="rekap-rinci">
                                  <thead><tr>
                                    {['Tanggal keluar', 'Qty', 'Panel', 'Peminta', 'Penyetuju', 'Disiapkan oleh', 'Keterangan'].map(h => <th key={h} className={h === 'Qty' ? 'num' : undefined}>{h}</th>)}
                                  </tr></thead>
                                  <tbody>{buka.rows.map(x => (
                                    <tr key={x.id}>
                                      <td style={{ whiteSpace: 'nowrap' as const }}>{fmtTglKeluar(x.tanggal_keluar)}</td>
                                      <td className="num">{x.qty.toLocaleString('id-ID')} {x.satuan}</td>
                                      <td>{rekapNamaPanel(x.panel_id)}</td>
                                      <td>{x.peminta || '-'}</td>
                                      <td>{x.penyetuju || '-'}</td>
                                      <td>{x.penyiap || '-'}</td>
                                      <td className="ket">{x.keterangan || '-'}</td>
                                    </tr>
                                  ))}</tbody>
                                </table>
                              </div>}
                          </td>
                        </tr>
                      )}
                    </Fragment>) })}
                  </tbody>
                  ))}
                  <tfoot>
                    <tr>
                      <td colSpan={5} style={{ padding: '11px 14px', background: '#eff6ff', color: '#1d4ed8', fontWeight: 700, fontSize: 12.5, borderTop: '2px solid #dbeafe' }}>
                        Total {rekapRowsDisplayed.length} jenis item{rekapSearch ? ` (dari ${rekapRowsFull.length} total)` : ''}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            {rekapSearch && rekapRowsDisplayed.length > 0 && (
              <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>
                Menampilkan {rekapRowsDisplayed.length} dari {rekapRowsFull.length} item (hasil pencarian "{rekapSearch}") - Print akan cetak persis yang ditampilkan ini.
              </div>
            )}
          </div>
        ) : (
          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#475569', marginBottom: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={rekapTampilArsip} onChange={(e: any) => setRekapTampilArsip(e.target.checked)} data-rekap-arsip />
              Tampilkan WO &amp; panel arsip{rekapWoArsip === null ? ' (memuat...)' : ''}
            </label>
            <input type="text" placeholder="🔍 Cari nomor WO atau nama proyek..." value={rekapWoSearch}
              onChange={(e: any) => setRekapWoSearch(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box', height: 36, padding: '0 12px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12.5, fontWeight: 500, color: '#1e293b', fontFamily: 'inherit', outline: 'none', marginBottom: 14 }} />
            {rekapWoFiltered.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 50, color: '#94a3b8', background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0' }}>
                <i className="ti ti-folder-x" style={{ fontSize: 36, display: 'block', marginBottom: 10 }} />
                WO tidak ditemukan.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {rekapWoFiltered.map((w: any) => (
                  <button key={w.id} onClick={() => setRekapWoId(w.id)}
                    style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderRadius: 12, border: '1px solid #e2e8f0', background: '#fff', cursor: 'pointer', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                    <div style={{ width: 38, height: 38, borderRadius: 10, background: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <i className="ti ti-folder" style={{ fontSize: 18, color: '#2563eb' }} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 13, color: '#1e293b' }} data-rekap-wo={w.id}>WO {w.wo}{w.arsip && <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 700, color: '#64748b', background: '#f1f5f9', borderRadius: 10, padding: '1px 7px' }}>Arsip</span>}</div>
                      <div style={{ fontSize: 11.5, color: '#94a3b8' }}>{w.proyek} - {w.panelCount} panel{w.panelArsip > 0 && !w.arsip ? ` (${w.panelArsip} arsip)` : ''}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      ) : viewMode === 'riwayat' ? (
        <div>
          <style>{PERMINTAAN_TABEL_CSS}</style>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
            <input type="date" value={riwayatTanggal} onChange={(e: any) => setRiwayatTanggal(e.target.value)}
              style={{ height: 36, padding: '0 10px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12.5, fontWeight: 600, color: '#1e293b', fontFamily: 'inherit' }} />
            <input type="text" placeholder="🔍 Cari nama komponen, proyek, panel, operator..." value={riwayatSearch}
              onChange={(e: any) => setRiwayatSearch(e.target.value)}
              style={{ flex: '1 1 220px', minWidth: 180, height: 36, padding: '0 12px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12.5, fontWeight: 500, color: '#1e293b', fontFamily: 'inherit', outline: 'none' }} />
            <div style={{ display: 'flex', gap: 6 }}>
              {RIWAYAT_STATUS_OPTIONS.map(opt => (
                <button key={opt.key} onClick={() => setRiwayatStatusFilter(opt.key)}
                  style={{
                    height: 36, padding: '0 14px', borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                    border: riwayatStatusFilter === opt.key ? `1.5px solid ${opt.color}` : '1px solid #e2e8f0',
                    background: riwayatStatusFilter === opt.key ? `${opt.color}15` : '#fff',
                    color: riwayatStatusFilter === opt.key ? opt.color : '#64748b',
                  }}>
                  {opt.label}
                </button>
              ))}
            </div>
            <select className="pbt-pilih" value={riwayatDivisiFilter} onChange={(e) => setRiwayatDivisiFilter(e.target.value)} aria-label="Filter divisi"
              style={{ padding: '0 10px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12.5, fontWeight: 600, color: '#1e293b', fontFamily: 'inherit', background: '#fff' }}>
              <option value="ALL">Semua divisi</option>
              {[...new Set([...riwayatDivisiOpsi, ...(riwayatDivisiFilter !== 'ALL' ? [riwayatDivisiFilter] : [])])].map(d => <option key={d} value={d}>{DIVISI_LABEL[d] || d}</option>)}
            </select>
            {!riwayatLoading && <span className="pbt-hitung">{riwayatTampil.length} baris</span>}
          </div>

          {riwayatLoading ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>Memuat...</div>
          ) : riwayatDivisiKeys.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 50, color: '#94a3b8', background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0' }}>
              <i className="ti ti-history-toggle" style={{ fontSize: 36, display: 'block', marginBottom: 10 }} />
              {/* (18 Nov 2026) bedakan "tanggal ini kosong" dari "tersaring habis oleh filter divisi" */}
              {riwayatFiltered.length > 0 ? <>
                <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: 4 }}>Tidak ada baris untuk divisi ini</div>
                <div style={{ fontSize: 12, marginBottom: 10 }}>Ada {riwayatFiltered.length} baris di divisi lain pada tanggal & filter ini.</div>
                <button onClick={() => setRiwayatDivisiFilter('ALL')} style={{ minHeight: 36, padding: '0 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#1d4ed8', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}>Tampilkan semua divisi</button>
              </> : <>
                <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: 4 }}>Tidak ada riwayat</div>
                <div style={{ fontSize: 12 }}>Tidak ada keputusan admin pada tanggal ini.</div>
              </>}
            </div>
          ) : (
            // TABEL RIWAYAT (18 Nov 2026, keputusan user - hanya tampilan). Satu permintaan-item = satu baris, tetap
            // dikelompokkan per divisi (baris judul kelompok). Isi baris SAMA dgn daftar lama: status (lencana turunan
            // lib/statusPermintaanTampil), alur disetujui/disiapkan/diambil/ditolak, kartu koreksi qty (KartuKoreksi),
            // tombol Konfirmasi Sudah Diambil (khusus divisi admin). Gaya: styles/permintaanTabelCss.ts.
            <div className="pbt">
              <div className="pbt-tw">
                <table className="pbt-tbl">
                  <thead><tr>
                    <th>Diminta</th><th>Status</th><th>Barang</th><th className="c-merk">Merk</th><th>Qty</th><th>Proyek / Panel</th><th className="c-divisi">Divisi</th><th>Peminta</th><th>Alur</th>
                  </tr></thead>
                  {riwayatDivisiKeys.map(divisi => (
                    <tbody key={divisi}>
                      <tr className="pbt-grp"><td colSpan={9}>{DIVISI_LABEL[divisi] || divisi} ({riwayatGrouped[divisi].length})</td></tr>
                      {riwayatGrouped[divisi].map((it: any, idx: number) => {
                        // `ditolak` = ditolak Admin ATAU Gudang (status 'reject'): updated_by/updated_at dipakai bersama oleh
                        // "disiapkan" (submit) & "ditolak Gudang" (reject) - BUG FIX 23 Sep 2026 tetap berlaku.
                        const st = statusTampilPermintaan(it)
                        const ditolak = statusDitolak(st)
                        return (
                          <tr key={`${it.id}-${idx}`}>
                            <td className="c-diminta pbt-nw">{fmtTgl(it.perm.created_at)}<span className="pbt-jam">{fmtJam(it.perm.created_at)}</span></td>
                            <td className="c-status"><span className={`pbt-st st-${st}`}>{LABEL_STATUS_TAMPIL[st]}</span></td>
                            <td className="c-barang pbt-wrap"><span className="pbt-nama">{it.nama_komponen}</span>{it.perm.jenis && <span className="pbt-jenis">{it.perm.jenis}</span>}</td>
                            <td className="c-merk"><SelMerk it={it} /></td>
                            <td className="c-qty pbt-qty">{it.qty}{it.satuan ? ` ${it.satuan}` : ''}</td>
                            <td className="c-proyek pbt-wrap">
                              <div>{it.perm.proyek || '-'}</div>
                              <div className="pbt-mute">{it.perm.panel_nama || '-'}{it.perm.wo_number ? ` · WO ${it.perm.wo_number}` : ''}</div>
                            </td>
                            <td className="c-divisi">{DIVISI_LABEL[it.perm.divisi] || it.perm.divisi || '-'}</td>
                            <td className="c-peminta">{it.perm.operator_nama || '-'}</td>
                            <td className="c-alur">
                              <div className="pbt-alur">
                                {it.disetujui_admin_at && <div className="ok">✓ Disetujui oleh <b>{it.disetujui_admin_oleh || '-'}</b> <span className="pbt-wkt">· {fmtDateTime(it.disetujui_admin_at)}</span></div>}
                                {ditolak ? <>
                                  <div className="no">✕ {st === 'ditolak_gudang' ? 'Ditolak Gudang' : 'Ditolak'} oleh <b>{it.updated_by || '-'}</b> <span className="pbt-wkt">· {fmtDateTime(it.updated_at)}</span></div>
                                  {it.catatan_reject && <div className="pbt-alasan">Alasan: {it.catatan_reject}</div>}
                                </> : <>
                                  {it.status === 'submit' && it.updated_by
                                    ? <div className="ok">✓ Disiapkan oleh <b>{it.updated_by}</b> <span className="pbt-wkt">· {fmtDateTime(it.updated_at)}</span></div>
                                    : <div className="belum">○ Disiapkan —</div>}
                                  {it.sudah_diambil
                                    ? <div className="ok">✓ Diambil oleh <b>{it.diambil_oleh || '-'}</b> <span className="pbt-wkt">· {fmtDateTime(it.diambil_at)}</span></div>
                                    : <div className="belum">○ Diambil —</div>}
                                </>}
                                {/* (22 Okt 2026) kartu koreksi = komponen bersama KartuKoreksi (sama dgn Riwayat Gudang vista-pekerja) */}
                                {!ditolak && (riwayatKoreksiMap[it.id] || []).map((k: any) => (
                                  <KartuKoreksi key={k.id} k={k} satuan={it.satuan} />
                                ))}
                                {/* (26 Nov 2026) Koreksi qty selama Disetujui & belum disiapkan Gudang - aturan di server */}
                                {st === 'disetujui' && !it.is_hutang && (
                                  <button className="pbt-koreksi" onClick={() => bukaKoreksiAdmin(it)}
                                    style={{ width: '100%', marginTop: 6, padding: '7px', borderRadius: 7, fontWeight: 700, fontSize: 11, cursor: 'pointer', fontFamily: 'inherit' }}>
                                    ✎ Koreksi qty
                                  </button>
                                )}
                                {/* Konfirmasi Ambil - CUMA permintaan yang diajukan admin sendiri (divisi==='admin'),
                                    lihat komentar konfirmasiAmbilAdmin di atas kenapa dibatasi ke sini saja. */}
                                {!ditolak && it.perm.divisi === 'admin' && it.status === 'submit' && !it.sudah_diambil && (
                                  <button className="pbt-konfirmasi" onClick={() => konfirmasiAmbilAdmin(it.id)} disabled={confirmingAmbilId === it.id}
                                    style={{ width: '100%', marginTop: 6, padding: '7px', borderRadius: 7, border: 'none',
                                      background: confirmingAmbilId === it.id ? '#94a3b8' : '#1d4ed8', color: '#fff', fontWeight: 700, fontSize: 11,
                                      cursor: confirmingAmbilId === it.id ? 'default' : 'pointer', fontFamily: 'inherit' }}>
                                    {confirmingAmbilId === it.id ? 'Menyimpan...' : 'Konfirmasi Sudah Diambil'}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  ))}
                </table>
              </div>
            </div>
          )}
        </div>
      ) : viewMode === 'koreksi' ? (
        loadingKoreksi ? (
          <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>Memuat...</div>
        ) : koreksiDivisiKeys.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 50, color: '#94a3b8', background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0' }}>
            <i className="ti ti-circle-check" style={{ fontSize: 36, display: 'block', marginBottom: 10, color: '#16a34a' }} />
            <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: 4 }}>Tidak ada pengajuan koreksi</div>
            <div style={{ fontSize: 12 }}>Pengajuan koreksi qty dari Gudang (kalau ada salah input) akan muncul di sini.</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {koreksiDivisiKeys.map(divisi => (
              <div key={divisi}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: .4, marginBottom: 8 }}>
                  {DIVISI_LABEL[divisi] || divisi} <span style={{ color: '#cbd5e1' }}>({koreksiGrouped[divisi].length})</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {koreksiGrouped[divisi].map((k: any) => {
                    const isProcessing = processingKoreksiId === k.id
                    return (
                      <div key={k.id} style={{ padding: '10px 4px', borderBottom: '1px solid var(--border-color,#e2e8f0)', textAlign: 'left' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                          <i className="ti ti-box" style={{ fontSize: 15, color: '#94a3b8', flexShrink: 0 }} />
                          <Badge label="⏳ Menunggu Admin" color="#d97706" bg="#fffbeb" />
                          <span style={{ fontWeight: 800, fontSize: 14, color: 'var(--text-primary,#1e293b)' }}>{k.item.nama_komponen}</span>
                        </div>
                        <BarisMerk it={k.item} />
                        <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 2 }}>
                          {k.item.perm.jenis} · {k.item.perm.proyek || '-'} · {k.item.perm.panel_nama || '-'} {k.item.perm.wo_number ? `(WO ${k.item.perm.wo_number})` : ''}
                        </div>
                        <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 8 }}>
                          Diajukan oleh <strong>{k.diajukan_oleh}</strong> (Gudang) — {fmtDateTime(k.diajukan_at)}
                        </div>
                        <div style={{ background: '#fffbeb', borderRadius: 8, padding: '8px 10px', marginBottom: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700 }}>
                            <span style={{ color: '#94a3b8', textDecoration: 'line-through' }}>{k.qty_lama}{k.item.satuan ? ` ${k.item.satuan}` : ''}</span>
                            <span style={{ color: '#d97706' }}>→</span>
                            <span style={{ color: '#16a34a' }}>{k.qty_diusulkan}{k.item.satuan ? ` ${k.item.satuan}` : ''}</span>
                          </div>
                          <div style={{ fontSize: 11.5, color: '#92400e', marginTop: 6, lineHeight: 1.5 }}>💬 {k.alasan}</div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#f8fafc', borderRadius: 8, padding: '7px 10px', marginBottom: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 12, fontWeight: 600, color: '#64748b' }}>Qty final:</span>
                          <input type="number" min="0" value={koreksiQtyEdit[k.id] ?? String(k.qty_diusulkan)}
                            onChange={(e: any) => setKoreksiQtyEdit(prev => ({ ...prev, [k.id]: e.target.value }))}
                            style={{ width: 110, padding: '6px 10px', borderRadius: 6, border: '1.5px solid #cbd5e1', fontSize: 13, fontWeight: 700, color: 'var(--text-primary,#1e293b)' }} />
                          <span style={{ fontSize: 12, color: '#64748b' }}>{k.item.satuan || ''}</span>
                          {Number(koreksiQtyEdit[k.id]) !== k.qty_diusulkan && !isNaN(Number(koreksiQtyEdit[k.id])) && (
                            <span style={{ fontSize: 10.5, color: '#d97706', fontWeight: 600 }}>(diubah dari usulan {k.qty_diusulkan})</span>
                          )}
                        </div>
                        {koreksiQtyEdit[k.id] !== undefined && Number(koreksiQtyEdit[k.id]) !== Number(k.qty_diusulkan) && (
                          <div style={{ marginBottom: 8 }}>
                            <label htmlFor={`catatan-koreksi-${k.id}`} style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#92400e', marginBottom: 4 }}>
                              Catatan alasan qty diubah (wajib)
                            </label>
                            <textarea id={`catatan-koreksi-${k.id}`} rows={2} maxLength={400} value={koreksiCatatanEdit[k.id] || ''}
                              onChange={(e) => setKoreksiCatatanEdit(prev => ({ ...prev, [k.id]: e.target.value }))}
                              placeholder="Contoh: dicek ulang ke operator, yang dipakai hanya 4"
                              style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: 6, border: '1.5px solid #fcd34d', fontSize: 12.5, fontFamily: 'inherit', resize: 'vertical' }} />
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: 8 }}>
                          <Btn color="#dc2626" outline onClick={() => setKoreksiRejectTarget(k)} disabled={isProcessing}>
                            ✕ Tolak
                          </Btn>
                          <Btn color="#16a34a" onClick={() => setujuiKoreksi(k)} disabled={isProcessing}>
                            {isProcessing ? 'Menyimpan...' : '✓ Setujui'}
                          </Btn>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )
      ) : loading ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>Memuat...</div>
      ) : items.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 50, color: '#94a3b8', background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0' }}>
          <i className="ti ti-circle-check" style={{ fontSize: 36, display: 'block', marginBottom: 10, color: '#16a34a' }} />
          <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: 4 }}>Tidak ada permintaan menunggu</div>
          <div style={{ fontSize: 12 }}>Semua permintaan sudah diproses. Permintaan baru dari operator akan muncul di sini.</div>
        </div>
      ) : (
        // MENUNGGU PERSETUJUAN (18 Nov 2026, keputusan user Tahap 2): blok per proyek + panel + divisi, tabel item dgn garis
        // antar baris, qty tetap bisa diedit sebelum Setujui, aksi per baris + Setujui/Tolak semua per blok + pilih banyak.
        // Semua aksi memanggil tulisSetujui/tulisTolak (penjaga status Tahap 2a) - tidak ada jalur tulis baru.
        <div>
          <style>{PERMINTAAN_TABEL_CSS}</style>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
            <input type="text" className="pbt-cari" placeholder="🔍 Cari nama komponen, proyek, panel, operator, WO..." value={menungguCari}
              onChange={(e) => setMenungguCari(e.target.value)}
              style={{ flex: '1 1 220px', minWidth: 180, padding: '0 12px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12.5, fontWeight: 500, color: '#1e293b', fontFamily: 'inherit', outline: 'none' }} />
            <select className="pbt-pilih" value={menungguDivisi} onChange={(e) => setMenungguDivisi(e.target.value)} aria-label="Filter divisi"
              style={{ padding: '0 10px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12.5, fontWeight: 600, color: '#1e293b', fontFamily: 'inherit', background: '#fff' }}>
              <option value="ALL">Semua divisi</option>
              {menungguDivisiOpsi.map(d => <option key={d} value={d}>{DIVISI_LABEL[d] || d}</option>)}
            </select>
            <span className="pbt-hitung">{menungguTampil.length} item · {new Set(menungguTampil.map((it) => it.permintaan_id)).size} permintaan</span>
          </div>

          {menungguBlok.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8', background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0' }}>
              <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: 4 }}>Tidak ada item untuk filter ini</div>
              <div style={{ fontSize: 12 }}>{items.length} item menunggu di filter lain.</div>
            </div>
          ) : (
            <div className="pbt pbt-daftar-blok">
              {dipilihValid.length > 0 && (
                <div className="pbt-pilihbar">
                  <b>{dipilihValid.length} dipilih</b>
                  {dipilihTersembunyi > 0 && <span className="pbt-mute">(+{dipilihTersembunyi} terpilih tersembunyi filter - tidak ikut diproses)</span>}
                  <button type="button" className="pbtBtn pbtBtn-ok" disabled={sibuk} onClick={() => mulaiSetujuiMassal(dipilihValid)}>✓ Setujui terpilih</button>
                  <button type="button" className="pbtBtn pbtBtn-no" disabled={sibuk} onClick={() => mulaiTolakMassal(dipilihValid)}>✕ Tolak terpilih</button>
                  <button type="button" className="pbtBtn" disabled={sibuk} onClick={() => setDipilih(new Set())}>Batal pilih</button>
                </div>
              )}
              {menungguBlok.map(b => {
                const semuaDipilih = b.items.every((it) => dipilih.has(it.id))
                const sebagianDipilih = !semuaDipilih && b.items.some((it) => dipilih.has(it.id))
                return (
                  <section key={b.kunci} className="pbt-blok">
                    <div className="pbt-blok-head">
                      <label className="pbt-cek-area"><input type="checkbox" className="pbt-cek" aria-label={`Pilih semua item ${b.proyek} ${b.panel}`} checked={semuaDipilih}
                        ref={(el) => { if (el) el.indeterminate = sebagianDipilih }} disabled={sibuk}
                        onChange={() => setDipilih(prev => { const n = new Set(prev); b.items.forEach((it) => { if (semuaDipilih) n.delete(it.id); else n.add(it.id) }); return n })} /></label>
                      <div className="pbt-blok-judul">
                        <b>{b.proyek} · {b.panel}{b.wo ? ` (WO ${b.wo})` : ''}</b>
                        <span className="pbt-div">{DIVISI_LABEL[b.divisi] || b.divisi}</span>
                        <span className="pbt-mute">{b.items.length} item</span>
                      </div>
                      <div className="pbt-blok-aksi">
                        <button type="button" className="pbtBtn pbtBtn-ok" disabled={sibuk} onClick={() => mulaiSetujuiMassal(b.items)}>✓ Setujui semua</button>
                        <button type="button" className="pbtBtn pbtBtn-no" disabled={sibuk} onClick={() => mulaiTolakMassal(b.items)}>✕ Tolak semua</button>
                      </div>
                    </div>
                    <table className="pbt-tbl pbt-menunggu">
                      <thead><tr>
                        <th className="m-pilih"><span className="pbt-sr">Pilih</span></th><th>Barang</th><th className="m-merk-h">Merk</th><th className="m-tipe-h">Tipe</th><th className="m-qty-h">Qty</th><th className="m-peminta-h">Peminta</th><th className="m-diminta-h">Diminta</th><th className="m-aksi-h">Aksi</th>
                      </tr></thead>
                      <tbody>
                        {b.items.map((it) => {
                          const isProcessing = processingId === it.id
                          const qtyTeks = qtyEdit[it.id] ?? String(it.qty)
                          return (
                            <tr key={it.id}>
                              <td className="m-pilih"><label className="pbt-cek-area"><input type="checkbox" className="pbt-cek" aria-label={`Pilih ${it.nama_komponen}`} checked={dipilih.has(it.id)} disabled={sibuk}
                                onChange={() => setDipilih(prev => { const n = new Set(prev); if (n.has(it.id)) n.delete(it.id); else n.add(it.id); return n })} /></label></td>
                              <td className="m-barang pbt-wrap"><span className="pbt-nama">{it.nama_komponen}</span></td>
                              <td className="m-merk"><SelMerk it={it} /></td>
                              <td className="m-tipe"><span className="pbt-jenis" style={{ marginLeft: 0 }}>{it.perm.jenis || '-'}</span></td>
                              <td className="m-qty">
                                <span className="pbt-qty-baris">
                                  <input type="number" min="0" className="pbt-qty-in" aria-label={`Qty ${it.nama_komponen}`} value={qtyTeks} disabled={!!massal}
                                    onChange={(e) => setQtyEdit(prev => ({ ...prev, [it.id]: e.target.value }))} />
                                  <span className="pbt-mute">{it.satuan || ''}</span>
                                </span>
                                {Number(qtyTeks) !== it.qty && !isNaN(Number(qtyTeks)) && <span className="pbt-diubah">(diubah dari {it.qty})</span>}
                              </td>
                              <td className="m-peminta">{it.perm.operator_nama || '-'}</td>
                              <td className="m-diminta pbt-nw">{fmtTgl(it.perm.created_at)}<span className="pbt-jam">{fmtJam(it.perm.created_at)}</span></td>
                              <td className="m-aksi">
                                <span className="pbt-aksi-baris">
                                  <button type="button" className="pbtBtn pbtBtn-ok" onClick={() => setujui(it)} disabled={isProcessing || !!massal}>{isProcessing ? 'Menyimpan...' : '✓ Setujui'}</button>
                                  <button type="button" className="pbtBtn pbtBtn-no" onClick={() => setRejectTarget(it)} disabled={isProcessing || !!massal}>✕ Tolak</button>
                                </span>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </section>
                )
              })}
            </div>
          )}
        </div>
      )}

      {massal && (
        <Modal title={massal.hasil ? 'Hasil' : massal.jenis === 'setujui' ? `Setujui ${massal.daftar.length} item?` : `Tolak ${massal.daftar.length} item?`}
          onClose={() => { if (!massal.berjalan) { setMassal(null); setMassalAlasan('') } }} width={480}>
          {massal.hasil ? (
            <div style={{ fontSize: 13, color: 'var(--text-primary,#1e293b)', textAlign: 'left' }}>
              <div style={{ marginBottom: 6 }}><b>{massal.hasil.ok}</b> item {massal.jenis === 'setujui' ? 'disetujui' : 'ditolak'}.</div>
              {massal.hasil.sudah > 0 && <div className="pbt-teks-warn" style={{ marginBottom: 6 }}>{massal.hasil.sudah} item sudah tidak menunggu persetujuan (diproses di tempat lain) - tidak diubah.</div>}
              {massal.hasil.gagal.length > 0 && <div className="pbt-teks-bad" style={{ marginBottom: 6 }}>{massal.hasil.gagal.length} item gagal (mis. koneksi) - masih di daftar, bisa dicoba lagi:
                <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>{massal.hasil.gagal.map((g, i) => <li key={i}>{g}</li>)}</ul></div>}
              {massal.lewati.length > 0 && <div className="pbt-teks-warn" style={{ marginBottom: 6 }}>{massal.lewati.length} item dilewati karena qty tidak sah (harus angka &gt; 0): {massal.lewati.map((it) => it.nama_komponen).join(', ')}</div>}
              {(massal.lewatiDiubah?.length || 0) > 0 && <div className="pbt-teks-warn" style={{ marginBottom: 6 }}>{massal.lewatiDiubah!.length} item dilewati karena qty diubah - setujui per baris dengan catatan: {massal.lewatiDiubah!.map((it) => it.nama_komponen).join(', ')}</div>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                <Btn color="#1d4ed8" onClick={() => { setMassal(null); setMassalAlasan('') }}>Tutup</Btn>
              </div>
            </div>
          ) : (
            <div style={{ textAlign: 'left' }}>
              <div style={{ maxHeight: 220, overflow: 'auto', border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 8, marginBottom: 12 }}>
                {massal.daftar.map((it) => (
                  <div key={it.id} style={{ padding: '6px 10px', borderBottom: '1px solid var(--border-color,#e2e8f0)', fontSize: 12.5, color: 'var(--text-primary,#1e293b)' }}>
                    {it.nama_komponen} <span style={{ color: '#64748b' }}>×{massal.jenis === 'setujui' ? (massal.qty[it.id] ?? it.qty) : it.qty}{it.satuan ? ` ${it.satuan}` : ''}{massal.jenis === 'setujui' && massal.qty[it.id] !== it.qty ? ` (diubah dari ${it.qty})` : ''} · {it.perm?.operator_nama || '-'}</span>
                    <BarisMerk it={it} />
                  </div>
                ))}
              </div>
              {massal.lewati.length > 0 && <div className="pbt-teks-warn" style={{ fontSize: 12, marginBottom: 10 }}>{massal.lewati.length} item akan dilewati karena qty tidak sah: {massal.lewati.map((it) => it.nama_komponen).join(', ')}</div>}
              {(massal.lewatiDiubah?.length || 0) > 0 && <div className="pbt-teks-warn" style={{ fontSize: 12, marginBottom: 10 }}>{massal.lewatiDiubah!.length} item akan dilewati karena qty diubah (wajib catatan - setujui per baris): {massal.lewatiDiubah!.map((it) => it.nama_komponen).join(', ')}</div>}
              {massal.jenis === 'tolak' && (
                <textarea autoFocus value={massalAlasan} onChange={(e) => setMassalAlasan(e.target.value)} rows={3} disabled={massal.berjalan}
                  placeholder="Alasan penolakan (wajib diisi, berlaku untuk semua item di atas)..."
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid var(--border-color,#e2e8f0)', fontSize: 13, color: 'var(--text-primary,#1e293b)', fontFamily: 'inherit', resize: 'vertical', marginBottom: 12, boxSizing: 'border-box' }} />
              )}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center' }}>
                {massal.berjalan && <span style={{ fontSize: 12.5, color: '#64748b', marginRight: 'auto' }}>Memproses {massal.selesai}/{massal.daftar.length}...</span>}
                <Btn color="#475569" outline onClick={() => { setMassal(null); setMassalAlasan('') }} disabled={massal.berjalan}>Batal</Btn>
                <Btn color={massal.jenis === 'setujui' ? '#15803d' : '#dc2626'} onClick={jalankanMassal} disabled={massal.berjalan || massal.daftar.length === 0}>
                  {massal.berjalan ? 'Menyimpan...' : massal.jenis === 'setujui' ? `✓ Setujui ${massal.daftar.length} item` : `✕ Tolak ${massal.daftar.length} item`}
                </Btn>
              </div>
            </div>
          )}
        </Modal>
      )}

      {rejectTarget && (
        <Modal title="Tolak Permintaan" onClose={() => { setRejectTarget(null); setRejectAlasan('') }} width={420}>
          <div style={{ fontSize: 13, color: '#64748b', marginBottom: 12 }}>
            {rejectTarget.nama_komponen} ×{rejectTarget.qty}{rejectTarget.satuan ? ` ${rejectTarget.satuan}` : ''} - diminta oleh {rejectTarget.perm?.operator_nama || '-'}
            <BarisMerk it={rejectTarget} />
          </div>
          <textarea autoFocus value={rejectAlasan} onChange={(e: any) => setRejectAlasan(e.target.value)} rows={3}
            placeholder="Alasan penolakan (wajib diisi)..."
            style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid var(--border-color,#e2e8f0)', fontSize: 13, color: 'var(--text-primary,#1e293b)', fontFamily: 'inherit', resize: 'vertical', marginBottom: 14, boxSizing: 'border-box' }} />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Btn color="#94a3b8" outline onClick={() => { setRejectTarget(null); setRejectAlasan('') }}>Batal</Btn>
            <Btn color="#dc2626" onClick={tolak} disabled={processingId === rejectTarget.id}>
              {processingId === rejectTarget.id ? 'Menyimpan...' : 'Tolak Permintaan'}
            </Btn>
          </div>
        </Modal>
      )}

      {setujuiUbahQty && (
        <Modal title="Setujui dengan qty diubah" onClose={() => { if (processingId === null) setSetujuiUbahQty(null) }} width={440}>
          <div style={{ fontSize: 13, color: '#64748b', marginBottom: 10, lineHeight: 1.5 }}>
            <b style={{ color: 'var(--text-primary,#1e293b)' }}>{setujuiUbahQty.it.nama_komponen}</b> - diminta {setujuiUbahQty.it.perm?.operator_nama || '-'}
            <BarisMerk it={setujuiUbahQty.it} />
            <div>Qty <b style={{ color: 'var(--text-primary,#1e293b)' }}>{setujuiUbahQty.it.qty}</b> → <b style={{ color: '#b45309' }}>{setujuiUbahQty.qtyBaru}</b>{setujuiUbahQty.it.satuan ? ` ${setujuiUbahQty.it.satuan}` : ''}</div>
          </div>
          <label htmlFor="catatan-setujui-koreksi" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>Catatan alasan qty diubah (wajib)</label>
          <textarea id="catatan-setujui-koreksi" autoFocus value={setujuiKoreksiCatatan} onChange={(e) => setSetujuiKoreksiCatatan(e.target.value)} rows={3} maxLength={400}
            placeholder="Contoh: stok terpakai hanya 4, sudah konfirmasi operator"
            style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid var(--border-color,#e2e8f0)', fontSize: 13, color: 'var(--text-primary,#1e293b)', fontFamily: 'inherit', resize: 'vertical', marginBottom: 14, boxSizing: 'border-box' }} />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Btn color="#94a3b8" outline onClick={() => setSetujuiUbahQty(null)} disabled={processingId !== null}>Batal</Btn>
            <Btn color="#16a34a" onClick={simpanSetujuiDenganKoreksi} disabled={processingId !== null}>
              {processingId === setujuiUbahQty.it.id ? 'Menyimpan...' : '✓ Setujui'}
            </Btn>
          </div>
        </Modal>
      )}

      {koreksiAdminTarget && (
        <Modal title="Koreksi Qty (belum disiapkan Gudang)" onClose={tutupKoreksiAdmin} width={440}>
          <div style={{ fontSize: 13, color: '#64748b', marginBottom: 10, lineHeight: 1.5 }}>
            <b style={{ color: 'var(--text-primary,#1e293b)' }}>{koreksiAdminTarget.nama_komponen}</b> - diminta {koreksiAdminTarget.perm?.operator_nama || '-'}
            {koreksiAdminTarget.perm?.panel_nama ? ` · ${koreksiAdminTarget.perm.panel_nama}` : ''}
            <BarisMerk it={koreksiAdminTarget} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            <span style={{ fontSize: 12.5, color: '#64748b' }}>Qty sekarang <b style={{ color: 'var(--text-primary,#1e293b)' }}>{koreksiAdminTarget.qty}{koreksiAdminTarget.satuan ? ` ${koreksiAdminTarget.satuan}` : ''}</b> →</span>
            <input type="number" min="0" aria-label="Qty baru" value={koreksiAdminQty} onChange={(e) => setKoreksiAdminQty(e.target.value)}
              style={{ width: 110, padding: '7px 10px', borderRadius: 6, border: '1.5px solid #cbd5e1', fontSize: 14, fontWeight: 700, color: 'var(--text-primary,#1e293b)' }} />
            <span style={{ fontSize: 12, color: '#64748b' }}>{koreksiAdminTarget.satuan || ''}</span>
          </div>
          {!KOREKSI_ADMIN_BOLEH_NAIK && <div style={{ fontSize: 11.5, color: '#b45309', marginBottom: 8 }}>Sementara qty hanya boleh diturunkan.</div>}
          <label htmlFor="catatan-koreksi-admin" style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>Catatan koreksi (wajib)</label>
          <textarea id="catatan-koreksi-admin" autoFocus value={koreksiAdminCatatan} onChange={(e) => setKoreksiAdminCatatan(e.target.value)} rows={3} maxLength={400}
            placeholder="Contoh: salah pencet, yang benar 3"
            style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid var(--border-color,#e2e8f0)', fontSize: 13, color: 'var(--text-primary,#1e293b)', fontFamily: 'inherit', resize: 'vertical', marginBottom: 10, boxSizing: 'border-box' }} />
          <div style={{ fontSize: 11.5, color: '#64748b', marginBottom: 14, lineHeight: 1.5 }}>
            Gudang menerima notifikasi. Bila Gudang sudah menyiapkan lebih dulu, koreksi ditolak - ajukan lewat Koreksi Qty dari Gudang.
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Btn color="#94a3b8" outline onClick={tutupKoreksiAdmin} disabled={koreksiAdminProses}>Batal</Btn>
            <Btn color="#d97706" onClick={simpanKoreksiAdmin} disabled={koreksiAdminProses}>
              {koreksiAdminProses ? 'Menyimpan...' : 'Simpan Koreksi'}
            </Btn>
          </div>
        </Modal>
      )}

      {koreksiRejectTarget && (
        <Modal title="Tolak Pengajuan Koreksi Qty" onClose={() => { setKoreksiRejectTarget(null); setKoreksiRejectAlasan('') }} width={420}>
          <div style={{ fontSize: 13, color: '#64748b', marginBottom: 12 }}>
            {koreksiRejectTarget.item?.nama_komponen} - usulan {koreksiRejectTarget.qty_lama} → {koreksiRejectTarget.qty_diusulkan}{koreksiRejectTarget.item?.satuan ? ` ${koreksiRejectTarget.item.satuan}` : ''} - diajukan oleh {koreksiRejectTarget.diajukan_oleh}
          </div>
          <textarea autoFocus value={koreksiRejectAlasan} onChange={(e: any) => setKoreksiRejectAlasan(e.target.value)} rows={3}
            placeholder="Alasan penolakan (wajib diisi)..."
            style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid var(--border-color,#e2e8f0)', fontSize: 13, color: 'var(--text-primary,#1e293b)', fontFamily: 'inherit', resize: 'vertical', marginBottom: 14, boxSizing: 'border-box' }} />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Btn color="#94a3b8" outline onClick={() => { setKoreksiRejectTarget(null); setKoreksiRejectAlasan('') }}>Batal</Btn>
            <Btn color="#dc2626" onClick={tolakKoreksi} disabled={processingKoreksiId === koreksiRejectTarget.id}>
              {processingKoreksiId === koreksiRejectTarget.id ? 'Menyimpan...' : 'Tolak Pengajuan'}
            </Btn>
          </div>
        </Modal>
      )}

      {ajukanModalOpen && (
        <Modal title="Ajukan Permintaan (Admin)" onClose={tutupAjukanModal} width={640}>
          <div style={{ fontSize: 12, color: '#1d4ed8', marginBottom: 14, background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: '8px 10px', lineHeight: 1.5 }}>
            Permintaan yang diajukan lewat sini LANGSUNG disetujui (tidak perlu approval lagi karena diajukan oleh Admin) - tapi tetap masuk antrean Gudang buat diproses/disiapkan, sama seperti permintaan biasa.
          </div>

          <Lbl>Work Order</Lbl>
          {ajukanWoId ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', border: '1.5px solid #bfdbfe', background: '#eff6ff', borderRadius: 8, marginBottom: 14 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13, color: '#1e293b' }}>WO {allWosFlat.find((w: any) => w.id === ajukanWoId)?.wo}</div>
                <div style={{ fontSize: 11, color: '#64748b' }}>{allWosFlat.find((w: any) => w.id === ajukanWoId)?.proyek}</div>
              </div>
              <button onClick={() => { setAjukanWoId(null); setAjukanPanelId(null) }}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: 12, fontWeight: 700, fontFamily: 'inherit' }}>Ganti</button>
            </div>
          ) : (
            <>
              <Inp placeholder="Cari nomor WO atau nama proyek..." value={ajukanWoSearch} onChange={(e: any) => setAjukanWoSearch(e.target.value)} style={{ marginBottom: 8 }} />
              <div style={{ maxHeight: 160, overflowY: 'auto', border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 8, marginBottom: 14 }}>
                {ajukanWoFiltered.length === 0 ? (
                  <div style={{ padding: 12, fontSize: 12, color: '#94a3b8', textAlign: 'center' }}>WO tidak ditemukan</div>
                ) : ajukanWoFiltered.map((w: any) => (
                  <button key={w.id} onClick={() => { setAjukanWoId(w.id); setAjukanPanelId(null) }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', border: 'none', borderBottom: '1px solid #f1f5f9', background: '#fff', cursor: 'pointer', fontFamily: 'inherit' }}>
                    <span style={{ fontWeight: 700, fontSize: 12.5, color: '#1e293b' }}>WO {w.wo}</span>
                    <span style={{ fontSize: 11.5, color: '#64748b' }}> - {w.proyek}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {ajukanWoId && (
            <>
              <Lbl>Panel</Lbl>
              <Sel value={ajukanPanelId ?? ''} onChange={(e: any) => setAjukanPanelId(e.target.value ? Number(e.target.value) : null)} style={{ marginBottom: 14 }}>
                <option value="">Pilih panel...</option>
                {ajukanPanelOpts.map((p: any) => <option key={p.id} value={p.id}>{p.nama}</option>)}
              </Sel>
            </>
          )}

          <Lbl>Kategori</Lbl>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            {(['BBMB', 'BBMU'] as const).map(j => (
              <button key={j} onClick={() => setAjukanJenis(j)}
                style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: `1.5px solid ${ajukanJenis === j ? '#2563eb' : 'var(--border-color,#e2e8f0)'}`, background: ajukanJenis === j ? '#eff6ff' : '#fff', color: ajukanJenis === j ? '#2563eb' : '#64748b', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                {j}
              </button>
            ))}
          </div>

          <Lbl>Komponen</Lbl>
          {ajukanKomponenLoading && <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 8 }}>Memuat daftar komponen...</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 10 }}>
            {ajukanItems.map((it, idx) => {
              const q = it.searchText.trim().toLowerCase()
              const qNs = q.replace(/\s+/g, '')
              const matches = q && !it.komponenId ? indeksKomponenAjukan.filter(x => x.t.includes(q) || x.tNs.includes(qNs) || x.tTampil.includes(q)).slice(0, 50).map(x => x.m) : []
              const tidakKetemu = !!q && !it.komponenId && !ajukanKomponenLoading && matches.length === 0
              return (
                <div key={idx} style={{ border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 8, padding: 10 }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {/* flexWrap + basis 220px: di layar sempit (HP admin 360px) kolom cari selebar penuh, Qty/Satuan turun ke baris 2 */}
                    <div style={{ flex: '1 1 220px', minWidth: 0, position: 'relative' }}>
                      <Inp placeholder="Cari nama atau merk komponen..." value={it.searchText}
                        onChange={(e: any) => updateAjukanItem(idx, { searchText: e.target.value, komponenId: '', namaKomponen: '', satuanList: [], satuanDipilih: '' })} />
                      {tidakKetemu && <div style={{ fontSize: 11, color: '#b45309', marginTop: 4 }}>Komponen tidak ditemukan di kategori {ajukanJenis}.</div>}
                      {matches.length > 0 && (
                        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 20, background: '#fff', border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 8, marginTop: 2, maxHeight: 180, overflowY: 'auto', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
                          {matches.map((m: any) => (
                            <button key={m.id} onClick={() => pilihKomponenAjukan(idx, m)}
                              style={{ display: 'flex', alignItems: 'baseline', gap: 10, width: '100%', minHeight: 40, textAlign: 'left', padding: '10px 10px', border: 'none', borderBottom: '1px solid #f1f5f9', background: '#fff', color: '#1e293b', cursor: 'pointer', fontSize: 12, fontFamily: 'inherit' }}>
                              <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{m.nama}</span>
                              {merkBersih(m)
                                ? <span style={{ flexShrink: 0, maxWidth: '45%', textAlign: 'right', overflowWrap: 'anywhere', fontWeight: 800, color: '#0f172a' }}>{merkBersih(m)}</span>
                                : <span style={{ flexShrink: 0, color: '#64748b' }}>-</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <Inp type="number" min="0" placeholder="Qty" value={it.qty} onChange={(e: any) => updateAjukanItem(idx, { qty: e.target.value })} style={{ width: 80, flexShrink: 0 }} />
                    {it.satuanList.length > 1 ? (
                      <Sel value={it.satuanDipilih} onChange={(e: any) => updateAjukanItem(idx, { satuanDipilih: e.target.value })} style={{ width: 100, flexShrink: 0 }}>
                        {it.satuanList.map(s => <option key={s} value={s}>{s}</option>)}
                      </Sel>
                    ) : (
                      <div style={{ width: 100, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#64748b' }}>{it.satuanDipilih || '-'}</div>
                    )}
                    {ajukanItems.length > 1 && (
                      <button onClick={() => setAjukanItems(prev => prev.filter((_, i) => i !== idx))}
                        style={{ width: 32, flexShrink: 0, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', borderRadius: 7, cursor: 'pointer', fontSize: 14 }}>✕</button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          <Btn color="#64748b" outline onClick={() => setAjukanItems(prev => [...prev, kosongItemAjukan()])} style={{ marginBottom: 16, width: '100%' }}>+ Tambah Baris</Btn>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Btn color="#94a3b8" outline onClick={tutupAjukanModal} disabled={ajukanSubmitting}>Batal</Btn>
            <Btn color="#1d4ed8" onClick={submitAjukanAdmin} disabled={ajukanSubmitting}>
              {ajukanSubmitting ? 'Mengirim...' : 'Ajukan & Setujui'}
            </Btn>
          </div>
        </Modal>
      )}

    </div>
  )
}
