/*
Auto-geser komponen belum selesai ke hari kerja berikutnya - SERVER-SIDE (Edge Function).

REVISI TRIGGER (ganti cron otomatis -> tombol manual): dulu dipicu pg_cron sekali sehari jam 06:00
WIB. SEKARANG cron itu DINONAKTIFKAN (cron.job id=8 di-`active:=false`, bukan dihapus - command-nya
tetap ada kalau suatu saat mau balik ke otomatis) dan diganti trigger manual lewat tombol "Tarik ke
Hari Ini" di Rencana Harian (Vista Teknik). LOGIC INTI (FASE 1/2/3 di bawah) TIDAK BERUBAH SAMA
SEKALI - cuma PEMICUNYA yang beda. Alasan tetap server-side (bukan balik ke client-side lama): masih
cuma ada SATU eksekusi per klik, gak peduli berapa tab/device yang buka - kelas race condition yang
sama tetap dihindari, cuma "sekali sehari otomatis" jadi "sekali per klik manual".

MODE CATCH-UP (BARU): karena trigger-nya sekarang manual (bisa aja gak ada yang klik beberapa hari),
function ini WAJIB bisa proses LEBIH DARI SATU hari sekaligus dalam satu invocation - jalan dari hari
sumber PALING LAMA yang belum "ditarik" (dibaca dari MAX(hari_target) di auto_geser_runs) berurutan
sampai hari ini, satu hari demi satu hari, PERSIS seperti kalau cron jalan tiap hari gak pernah putus.
Tiap hari dapet baris klaim sendiri di auto_geser_runs (PK di kolom hari_sumber jadi pengaman alami
biar satu hari sumber gak pernah keproses dua kali, termasuk kalau ada 2 klik nyaris bersamaan dari
tab berbeda). Dibatasi MAX_CATCHUP_HARI biar gak timeout kalau gap-nya kebetulan sangat panjang.

FASE 1 - LOGIC PER-KOMPONEN (progress, evaluasi tiap kode individual dalam satu WP):
1. Progress = 0% -> JEJAK/digeserKe juga (REVISI KE-2 - lihat bawah): kode TETAP di tanggal asal,
   ditandai `entry.digeserKe[kode] = tanggalTujuan`, cuma dilabelin beda di frontend ("Digeser -
   Tidak Dikerjakan") dari kasus partial. Dulu di sini kode dihapus total tanpa jejak sama sekali -
   sekarang SEMUA kode yang digeser (0% maupun partial) ninggalin jejak, biar user bisa lihat
   histori "apa yang dijadwalkan tapi gak sempat dikerjakan sama sekali".
2. Progress sebagian (0-100%) -> JEJAK/digeserKe: kode TETAP di tanggal asal tapi ditandai
   `entry.digeserKe[kode] = tanggalTujuan` (read-only, histori permanen) - bukan lagi "duplikasi
   tak berlabel" seperti sebelumnya. Entry AKTIF (live) mendarat di tanggal tujuan.
3. Progress >= 100% -> tidak disentuh.
Kasus 1 & 2 sekarang diperlakukan IDENTIK di backend (sama-sama jejakOp, gak pernah removeOp) -
satu-satunya beda tinggal label yang ditampilkan frontend, dibaca dari progress asli di tanggal itu
(0% vs >0%), bukan dari field terpisah manapun di data.
WIRING CONTROL/WIRING POWER pakai rule sama persis (token __wiring_* di-skip dari evaluasi progress
karena bukan kode BOM asli, kode asli di dalamnya dievaluasi 1-2 seperti biasa).

REVISI JEJAK/digeserKe (ganti pendekatan "split qty jadi 2 entry" lama):
- `entry.digeserKe` (Record<kode,tanggalTujuan>) SUDAH ADA di skema data (dipakai RawSchedule.tsx &
  RencanaHarian.tsx buat dimming/tooltip "histori, gak bisa diaksi lagi" + ganti tombol Rilis jadi
  label read-only) - sebelumnya TIDAK PERNAH ADA yang menulis field ini. Revisi ini melengkapi sisi
  penulisannya, REUSE field yang sudah ada (bukan bikin field baru) supaya tampilan yang sudah
  dibangun otomatis jalan.
- Kode yang SUDAH punya `digeserKe[kode]` di tanggal sumber TIDAK PERNAH dievaluasi ulang buat geser
  berikutnya (jejak gak boleh ikut proses geser/cascading lagi).
- CASCADING MULTI-HOP: kalau kode kena geser berantai karena kapasitas penuh berturut-turut
  (mis. 22->23->24 karena 23 penuh), maka BUKAN CUMA tanggal asal (22) yang dapat jejak - tanggal
  23 (yang cuma "kelewat" pas cascading, gak pernah jadi tujuan akhir) JUGA dapat entry jejak
  (digeserKe[kode]=24). Cuma tanggal AKHIR (24) yang jadi entry live. Berlaku sama persis buat
  kandidat baru dari fase 1 (kasus1 maupun 2) maupun buat kode yang SUDAH ADA di tanggal tujuan
  tapi kalah kompetisi kapasitas hari ini dan ke-geser lagi - REVISI KE-2: progress kode itu gak
  lagi nentuin jejak-vs-remove (dulu 0% = geser polos tanpa jejak), sekarang selalu jejakOp.
- Field `komponen` (array kode) TIDAK berubah bentuk - kode yang jadi jejak TETAP ada di situ, cuma
  ditandai lewat digeserKe. Semua fungsi lain yang baca `entry.komponen` sebagai daftar kode gak
  perlu berubah, dan perhitungan kapasitas otomatis tetap menghitung kode berstatus jejak (sesuai
  requirement) tanpa perlu disentuh sama sekali.

FASE 2 - CASCADING CAPACITY: kandidat dari fase 1 gak langsung ditulis ke tanggal tujuan kalau
kapasitas proses itu di tanggal tujuan udah gak cukup. Kapasitas per (tanggal,proses) dibaca dari
fcs_kapasitas_override (kolom kapasitas_unit - udah unify jam/orang), demand dihitung dari qty sisa
x fcs_process_time.menit_per_pcs (proses jam-based). SEMUA kode yang bersaing slot di
tanggal itu (yang UDAH ADA dari jadwal manual + kandidat baru dari geseran) diurutkan: target WO
lebih dekat menang, seri -> kode lebih kecil (natural sort) menang. Yang kalah geser ke hari
berikutnya, evaluasi ulang di sana, dst (maks 90 hari, kalau masih penuh tetap ditempatkan + log
warning overbook, biar gak ada kerjaan yang hilang gak kejadwal sama sekali).
WIRING CONTROL/POWER (orang-based) - REVISI TOTAL (12 Agu 2026): ganti model lama (headcount tetap
dari token __wiring_{orang}org_{bobot}, dipilih manual sekali per tim/WP - terbukti beberapa kali
salah baca kapasitas). Model baru: demand PER KOMPONEN (bukan per tim), dari bobot komponen
(raw_schedule.bobot_komponen, level row - diisi planner sekali, otomatis berlaku di semua tanggal)
dikali kebutuhan-orang-per-hari-kerja-AKTUAL (WIRING_BOBOT_TABLE, lihat panelHelpers.ts) - "hari
kerja aktual" dihitung dari histori fcs_timer_kerja (BUKAN hari kalender - hari yang komponennya
gak dikerjakan sama sekali gak bikin counter maju, konsisten dengan removeOp di atas). Demand
tim/WP = jumlah demand semua komponen di dalamnya (tim tetap pindah bareng seperti proses lain -
cuma cara hitung kebutuhannya yang berubah, bukan cara pindahnya). Token lama masih ada di data
existing (histori, dibiarkan) tapi gak dipakai lagi buat hitung kapasitas.
REVISI OPSI 1 (30 Sep 2026, keputusan user): WIRING CONTROL/POWER TIDAK LAGI lewat cascading
kapasitas - semua unit langsung mendarat di hariTarget (geser tepat 1 hari seperti RAKIT/PAINTING),
gak pernah loncat hari. Kebutuhan orang di atas tetap dihitung, tapi cuma buat log activity_log
"AUTO-GESER: OVERBOOK WIRING" (tanggal, total orang terisi, kapasitas) kalau hariTarget melebihi
kapasitas - planner yang ratakan manual.
BUSBAR (10 Sep 2026 - DULU sama sekali gak ke-geser): diproses di blok TERPISAH (FASE 2-BUSBAR +
FASE 3-BUSBAR) karena datanya di kolom raw_schedule.busbar_schedule (Record<tanggal,string[]>,
flat, TANPA wp/Entry), bukan raw_schedule.schedule. Progress per komponen busbar dibaca dari
panels.checklist[komponen].progress.BUSBAR (model per-tahap Vista Pekerja - lihat busbarProgressKode).
Shift 1 hari LANGSUNG tanpa cascading kapasitas (gak punya data fcs_process_time / demand orang) -
pola sama drag manual BUSBAR (confirmDragBusbar di RawSchedule.tsx): kode TETAP di
busbar_schedule[hariSumber] + ditandai busbar_jejak[hariSumber][kode]=hariTarget, entri live
mendarat di busbar_schedule[hariTarget]. Idempoten via busbar_jejak. renhar wp="BUSBAR"
dibersihkan di FASE 3.5 sama seperti proses lain.

PRINSIP ANTI-TABRAKAN (lihat diskusi sebelum implementasi ini):
1. TIDAK PERNAH menyentuh panels.checklist[kode].progressByDate/history - itu punya fitur "kunci
   progress per hari" (snapshot), ditulis EKSKLUSIF oleh Vista Pekerja. Fungsi ini cuma BACA
   progress[proses]/qty/qtyProses (live) buat nentuin sudah selesai/sebagian/belum & demand kapasitas.
2. REVISI (3 Agu 2026, fix gap "renhar nyangkut"): status Rilis di tanggal TUJUAN BARU tetap SELALU
   mulai "Belum Dirilis" (planner tetap wajib rilis manual di sana, TIDAK diubah) - TAPI row renhar
   di tanggal ASAL/tanggal yang cuma "kelewat" (hop) SEKARANG dibersihkan (kode dilepas dari
   komponen/komponen_released/pekerja_per_komponen, row-nya sendiri TETAP ada buat histori) begitu
   kode itu dapat jejak (digeserKe). Sebelumnya SAMA SEKALI gak disentuh - akibatnya row renhar lama
   terus "keliatan aktif/released" bertahun-hari walau raw_schedule udah bilang itu jejak/udah
   pindah, bikin fitur lain yang scan raw_schedule (mis. notifikasi "operator selesai lebih cepat")
   dapat tanggal yang gak sinkron sama tanggal rilis aktual. Lihat komentar di FASE 3.
3. Fresh-fetch raw_schedule PENUH di awal TIAP hari yang diproses (bukan cuma sekali di awal
   invocation) - kalau catch-up jalan >1 hari, hari ke-2 harus lihat hasil tulisan hari ke-1.
4. Paginasi PENUH pas fetch semua tabel - jangan ulangi bug limit 1000 baris default Supabase.

MODE DEBUG/BACKFILL SATU HARI SPESIFIK: query string ?dryRun=1&hariSumber=YYYY-MM-DD&hariTarget=
YYYY-MM-DD (SENGAJA cuma berlaku saat dryRun=1 - gak pernah bisa dipakai buat nulis beneran, biar
gak ada resiko salah pencet tanggal di produksi) - proses SATU pasangan tanggal spesifik aja, gak
ikut logic catch-up multi-hari, balikin detail sebelum/sesudah lengkap per-baris.

MODE NORMAL (dipanggil cron dulu, sekarang tombol manual): tanpa hariSumber/hariTarget di query
string - otomatis proses SEMUA hari yang ketinggalan (lihat "MODE CATCH-UP" di atas). ?dryRun=1
tanpa override tanggal = preview catch-up (dipakai banner buat cek "ada berapa yang perlu ditarik"
tanpa nulis apapun).
*/

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { alasanKodeTakValid, bangunDataRelevan, type DataRelevan } from './aturanKode.ts'

// NAMEPLATE/YELLOWMARK: proses penanda whole-panel (komponen:["MARKED"], bukan kode BOM asli) - kalau gak dikecualikan, tiap malam bakal dianggap "belum 100%" terus dan digeser tanpa henti.
const PROSES_DIKECUALIKAN = ['QC TEST', 'PACKING', 'NAMEPLATE', 'YELLOWMARK']
// (A1.1, 23 Des 2026) CERMIN src/lib/kodeDikecualikan.ts (PROSES_BOLEH_SEMUA + kodeDikecualikan): kode '*' = SELURUH proses tidak
// diperlukan di panel itu, hanya utk proses di bawah (sama dgn _pks_boleh_semua RPC & CHECK 20261223020000 - ubah bersamaan).
// Kode bertanda (per kode atau lewat '*') TIDAK digeser, TIDAK dibuang, TIDAK dihitung "tertinggal" - tetap di tanggalnya sbg riwayat.
const PROSES_BOLEH_SEMUA = ['BUSBAR', 'WIRING CONTROL', 'WIRING POWER']
const kodeDikecualikan = (dik: Set<string>, panelId: unknown, kode: string, proses: string): boolean =>
  dik.has(`${panelId}|${kode}|${proses}`) || (PROSES_BOLEH_SEMUA.includes(proses) && dik.has(`${panelId}|*|${proses}`))
const PROSES_ORANG = ['WIRING CONTROL', 'WIRING POWER']
// BUSBAR (10 Sep 2026): DIPROSES lewat blok terpisah (FASE 2-BUSBAR + FASE 3-BUSBAR di bawah) -
// datanya di kolom raw_schedule.busbar_schedule (Record<tanggal,string[]>, flat, TANPA wp/Entry),
// bukan raw_schedule.schedule yang diproses FASE 1/2/3 biasa. Progress per komponen dibaca dari
// panels.checklist[komponen].progress.BUSBAR (model per-tahap Vista Pekerja). Shift 1 hari
// langsung TANPA cascading kapasitas (BUSBAR gak punya data fcs_process_time / demand orang) -
// pola sama drag manual BUSBAR di RawSchedule.tsx (confirmDragBusbar): kode TETAP di
// busbar_schedule[hariSumber] + ditandai busbar_jejak[hariSumber][kode]=hariTarget, entri live
// mendarat di busbar_schedule[hariTarget]. Dulu (sebelum 10 Sep 2026) BUSBAR SAMA SEKALI gak
// pernah ke-geser otomatis - FASE 1 baca row.schedule yang buat baris BUSBAR selalu {}.
const MAX_CASCADE_HARI = 90
// FIX INSIDEN WIRING CONTROL/POWER (1 Agu 2026): kapasitas fcs_kapasitas_override cuma
// dikonfigurasi sampai tanggal tertentu di masa depan - begitu cascading nyampe tanggal yang
// BELUM ADA row-nya sama sekali (getCap()===null), dulu diperlakukan SAMA PERSIS kayak "hari itu
// penuh" (kapasitas dikonfigurasi tapi habis) - jalan diam-diam sampai MAX_CASCADE_HARI (90 hari)
// tanpa sinyal apa pun. Sekarang dibedakan: hari yang MEMANG dikonfigurasi (walau hasilnya 0/penuh)
// tetap geser 1 hari demi 1 hari seperti biasa (perilaku ini SENGAJA gak diubah - kapasitas penuh
// beberapa hari berturut itu wajar, terutama WIRING yang kuotanya kecil per hari) - yang di-stop
// cuma kalau ketemu MAX_HARI_TANPA_KONFIG hari BERTURUT-TURUT tanpa row konfigurasi sama sekali.
// REVISI (3 Agu 2026): turunin dari 3 ke 1 - begitu ketemu SATU hari tanpa konfigurasi, langsung
// stop & flag (jangan tunggu 3 hari dulu), biar gap kapasitas belum diisi ketauan lebih cepat.
const MAX_HARI_TANPA_KONFIG = 1
// REVISI (4 Agu 2026) - WIRING CONTROL/WIRING POWER TIDAK PAKAI priority-displacement:
// `cascadePlace` (dipakai proses jam-based normal) sengaja BOLEH mendorong komponen yang UDAH ADA
// di suatu tanggal kalau kandidat baru prioritasnya lebih tinggi (WO lebih deket) - ini perilaku
// yang MEMANG diinginkan buat proses normal. Buat WIRING CONTROL/POWER, perilaku ini SEKARANG
// DIMATIKAN lewat `cascadePlaceNoDisplacement` (fungsi terpisah, cuma dipakai di blok WIRING) -
// komponen yang udah ada di suatu tanggal SELALU dipin di situ, gak pernah dievaluasi buat digeser
// lewat mekanisme ini, gak peduli prioritas kandidat baru. Kandidat baru cuma boleh mendarat di
// hari yang BENERAN masih ada sisa kapasitas kosong (gak numpang/nge-squeeze siapapun keluar).
// Kalau sampai MAX_CASCADE_HARI (90 hari) / ketemu hari tanpa-konfig tetap gak ketemu slot kosong:
// REVISI B1 (10 Sep 2026) - kandidat DIMAJUKAN 1 hari ke hariTargetPin (overbook, dicatat warning
// "PERLU REVIEW MANUAL"). DULU dibiarin di tanggal asal tanpa placement - tapi catch-up harian
// maju & gak pernah nengok lagi -> unit STRAND PERMANEN di masa lalu (18 WIRING CONTROL + 9 WIRING
// POWER nyangkut, Sep 2026). Sekarang unit selalu bergerak maju & ke-evaluasi ulang tiap hari.
// EXISTING tetap gak pernah didorong (no-displacement utuh). `cascadePlace` asli (jam-based
// POTONG/BENDING/dst) TIDAK berubah.
// UPDATE 30 Sep 2026 (Opsi 1): cascadePlaceNoDisplacement DIHAPUS - WIRING sekarang langsung ke
// hariTarget tanpa cek kapasitas (lihat blok WIRING di prosesSatuHari). Paragraf di atas = histori.
// Batas berapa hari catch-up boleh diproses dalam SATU invocation - jaga-jaga kalau gap-nya
// kebetulan sangat panjang (misal cron mati berminggu-minggu), biar gak timeout. Kalau kepotong di
// sini, tombol tinggal diklik lagi buat lanjut dari titik terakhir (auto_geser_runs jadi checkpoint).
const MAX_CATCHUP_HARI = 30

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const jsonResponse = (body: any, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } })

const addDaysStr = (date: string, n: number) => {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// Sama persis naturalKodeSortGlobal di src/lib/panelHelpers.ts - Deno gak bisa import lintas src/, jadi direplikasi di sini.
const naturalKodeSort = (a: string, b: string) => {
  const parse = (k: string) => {
    const m = String(k).match(/^(.*?)(\d+)$/)
    return m ? { prefix: m[1], num: parseInt(m[2], 10) } : { prefix: k, num: 0 }
  }
  const pa = parse(a), pb = parse(b)
  if (pa.prefix !== pb.prefix) return pa.prefix.localeCompare(pb.prefix)
  return pa.num - pb.num
}

// Replika getBestProgress(cl,'BUSBAR') + getBusbarProgress() dari src/lib/panelHelpers.ts (Deno
// gak bisa import lintas src/), fallback ke panels.busbar_progress[k] (kolom legacy - hampir
// selalu {} sejak model per-tahap, tetap dijaga buat panel lama).
// BUG FIX (14 Sep 2026, insiden BUSBAR CAPACITOR BANK/WO 011) - DULU prioritas MUTLAK
// history > progressByDate > progress (asumsi history paling akurat). SALAH buat BUSBAR:
// OperatorView.tsx (Vista Pekerja) punya 2 jalur simpan terpisah - klik step % (jalan otomatis,
// nulis progress/progressByDate/busbarTahap, TIDAK PERNAH nyentuh history) vs tombol "Simpan
// Progress" OPSIONAL (SATU-SATUNYA yang nulis history). Kalau operator cuma klik Simpan sekali di
// awal (nyangkut persen rendah) lalu lanjut klik step % sampai 100% tanpa Simpan lagi, history
// jadi snapshot BEKU walau progress asli udah 100% - komponen yang SEBENARNYA sudah selesai bisa
// salah ke-geser ke hari berikutnya gara-gara fungsi ini percaya history basi. Fix: ambil nilai
// TERBESAR di antara ketiga sumber (progress gak pernah turun di pemakaian normal - BUSBAR malah
// ada trigger DB yang maksa monoton naik per-tahap), samain persis sama fix getBestProgress() di
// panelHelpers.ts (src/, dipakai Task Monitoring dkk) - lihat komentar lengkap di situ.
const busbarProgressKode = (cl: any, panel: any, komponen: string): number => {
  let histBest = -1
  const hist = cl?.history?.BUSBAR
  if (Array.isArray(hist) && hist.length > 0) {
    const sorted = [...hist].sort((a: any, b: any) => String(b.ts || b.tanggal || '').localeCompare(String(a.ts || a.tanggal || '')))
    histBest = Number(sorted[0]?.pct) || 0
  }
  let dateBest = -1
  const byDate = cl?.progressByDate?.BUSBAR
  if (byDate && Object.keys(byDate).length > 0) {
    const dates = Object.keys(byDate).sort()
    dateBest = Number(byDate[dates[dates.length - 1]]) || 0
  }
  const progBest = Number(cl?.progress?.BUSBAR) || 0
  const best = Math.max(histBest, dateBest, progBest)
  if (best > 0) return best
  const legacy = Number((panel?.busbar_progress || {})[komponen]) || 0
  return legacy > 0 ? legacy : best
}

// Sama persis WIRING_BOBOT_TABLE/kebutuhanOrangWiring di src/lib/panelHelpers.ts - direplikasi
// di sini (Deno gak bisa import lintas src/). Lihat komentar lengkap di file itu buat penjelasan
// model kapasitas WIRING CONTROL/POWER (per komponen, bobot dari raw_schedule.bobot_komponen +
// hari kerja aktual dari fcs_timer_kerja) - REVISI TOTAL (12 Agu 2026) ganti model token lama.
const WIRING_BOBOT_TABLE: Record<string, number[]> = {
  EASY: [0.5],
  MEDIUM: [1, 0.5],
  HARD: [1, 1, 0.5],
  VERY_HARD: [1, 1, 1, 0.5],
}
const kebutuhanOrangWiring = (bobot: string | null | undefined, hariKeN: number): number => {
  const table = WIRING_BOBOT_TABLE[bobot || 'MEDIUM'] || WIRING_BOBOT_TABLE.MEDIUM
  const idx = Math.min(Math.max(hariKeN, 1) - 1, table.length - 1)
  return table[Math.max(0, idx)]
}
// hariKeN = jumlah hari kerja aktual (dari histori fcs_timer_kerja) SEBELUM `tanggal` + 1 - sama
// formula dipakai buat tanggal yang sudah kejadian maupun tanggal kandidat yang belum kejadian.
const hariKeNFromMap = (map: Record<string, string[]>, panelId: string, kode: string, proses: string, tanggal: string): number => {
  const dates = map[`${panelId}|${kode}|${proses}`] || []
  return dates.filter((t) => t < tanggal).length + 1
}

type Unit = {
  id: string; rowId: number; wp: string; kode?: string; kodeList?: string[]
  kodeKasus2?: string[] // subset kodeList yang progress>0 (WIRING) - butuh jejak kalau digeser lagi
  tokenValue?: string | null; demand: number; woTarget: string; sortKode: string
  isExisting: boolean; kasus?: number
}

type Ctx = {
  panelMap: Record<string, any>
  woTargetOfPanel: (panel: any) => string
  getCap: (tanggal: string, proses: string) => { tipe: string; unit: number } | null
  getMenitPcs: (tipe: string, kode: string, proses: string) => number
  hariKerjaMap: Record<string, string[]>
  relevan: DataRelevan
  buktiKerja: Set<string>
  // (23 Des 2026, tahap 2 / A1 BUSBAR) `${panel_id}|${kode}|${proses}` bertanda tidak dipakai/tidak diperlukan (v_komponen_dikecualikan_aktif)
  dikecualikan: Set<string>
}

const fetchAll = async (supabase: any, table: string, select: string) => {
  let all: any[] = []
  let from = 0
  while (true) {
    const { data, error } = await supabase.from(table).select(select).range(from, from + 999)
    if (error) throw error
    all = all.concat(data ?? [])
    if (!data || data.length < 1000) break
    from += 1000
  }
  return all
}

// Sama seperti fetchAll dgn urutan tetap, utk tabel baca-penuh yang sedang ditulis operator (paginasi tanpa urutan bisa melompati baris).
const fetchAllUrut = async (supabase: any, table: string, select: string, kolomUrut: string[]) => {
  let all: any[] = []
  let from = 0
  while (true) {
    let q = supabase.from(table).select(select)
    kolomUrut.forEach((k) => { q = q.order(k) })
    const { data, error } = await q.range(from, from + 999)
    if (error) throw error
    all = all.concat(data ?? [])
    if (!data || data.length < 1000) break
    from += 1000
  }
  return all
}

// Sama seperti fetchAll, cuma difilter .eq(kolom,nilai) di server - dipakai buat fcs_timer_kerja
// yang tabelnya bisa gede banget kalau di-fetch full (tumbuh tiap hari), padahal yang dibutuhkan
// cuma baris di SATU tanggal (hariSumber) buat satu hari yang lagi diproses.
const fetchAllEq = async (supabase: any, table: string, select: string, kolom: string, nilai: string) => {
  let all: any[] = []
  let from = 0
  while (true) {
    const { data, error } = await supabase.from(table).select(select).eq(kolom, nilai).range(from, from + 999)
    if (error) throw error
    all = all.concat(data ?? [])
    if (!data || data.length < 1000) break
    from += 1000
  }
  return all
}

// Data yang dipakai bareng di SEMUA hari yang diproses dalam satu invocation - panel/target
// WO/kapasitas/waktu-proses gak berubah sebagai AKIBAT dari geseran itu sendiri, jadi cukup
// dihitung sekali di awal, dipakai ulang tiap hari (beda dari raw_schedule yang WAJIB fresh-fetch
// tiap hari karena isinya berubah-ubah sepanjang loop).
const buildCtx = async (supabase: any): Promise<Ctx> => {
  const rawRowsAwal = await fetchAll(supabase, 'raw_schedule', 'panel_id')
  const panelIds = [...new Set(rawRowsAwal.map((r: any) => r.panel_id).filter(Boolean))]
  const panelRows = panelIds.length > 0
    ? await fetchAll(supabase, 'panels', 'id,nama,tipe,wo_id,checklist,busbar_progress').then((all) => all.filter((p: any) => panelIds.includes(p.id)))
    : []
  const panelMap: Record<string, any> = {}
  panelRows.forEach((p: any) => { panelMap[String(p.id)] = p })

  const woIds = [...new Set(panelRows.map((p: any) => p.wo_id).filter(Boolean))]
  const woRows = woIds.length > 0
    ? await fetchAll(supabase, 'work_orders', 'id,target').then((all) => all.filter((w: any) => woIds.includes(w.id)))
    : []
  const woTargetMap: Record<string, string> = {}
  woRows.forEach((w: any) => { woTargetMap[String(w.id)] = w.target || '9999-99-99' })
  const woTargetOfPanel = (panel: any) => (panel?.wo_id != null && woTargetMap[String(panel.wo_id)]) || '9999-99-99'

  const capRows = await fetchAll(supabase, 'fcs_kapasitas_override', 'tanggal,jenis_pekerjaan,tipe_kapasitas,kapasitas_unit')
  const capMap: Record<string, { tipe: string; unit: number }> = {}
  capRows.forEach((c: any) => { capMap[`${c.tanggal}|${c.jenis_pekerjaan}`] = { tipe: c.tipe_kapasitas, unit: Number(c.kapasitas_unit) || 0 } })
  const getCap = (tanggal: string, proses: string) => capMap[`${tanggal}|${proses}`] || null

  const ptRows = await fetchAll(supabase, 'fcs_process_time', 'tipe_panel,kode_komponen,jenis_pekerjaan,menit_per_pcs,is_active').then((all) => all.filter((r: any) => r.is_active))
  const ptMap: Record<string, number> = {}
  ptRows.forEach((r: any) => { ptMap[`${r.tipe_panel}|${r.kode_komponen}|${r.jenis_pekerjaan}`] = Number(r.menit_per_pcs) || 0 })
  const getMenitPcs = (tipe: string, kode: string, proses: string) => ptMap[`${tipe}|${kode}|${proses}`] || 0

  // Histori "hari kerja aktual" WIRING CONTROL/POWER (dari fcs_timer_kerja) - dipakai bareng
  // kebutuhanOrangWiring() buat hitung kebutuhan orang per komponen dinamis. Fakta historis ini
  // gak berubah sebagai akibat geseran hari ini, jadi cukup dihitung sekali di sini (sama prinsip
  // dgn data lain di buildCtx), scoped ke panelIds yang relevan aja (fcs_timer_kerja tumbuh terus).
  const hariKerjaMap: Record<string, string[]> = {}
  if (panelIds.length > 0) {
    const timerSet: Record<string, Set<string>> = {}
    let from = 0
    while (true) {
      const { data, error } = await supabase.from('fcs_timer_kerja')
        .select('panel_id,kode_komponen,proses,tanggal')
        .in('panel_id', panelIds)
        .in('proses', PROSES_ORANG)
        .range(from, from + 999)
      if (error) throw error
      ;(data ?? []).forEach((r: any) => {
        const key = `${r.panel_id}|${r.kode_komponen}|${r.proses}`
        if (!timerSet[key]) timerSet[key] = new Set()
        timerSet[key].add(r.tanggal)
      })
      if (!data || data.length < 1000) break
      from += 1000
    }
    Object.entries(timerSet).forEach(([k, v]) => { hariKerjaMap[k] = [...v].sort() })
  }

  // KODE TIDAK VALID (6 Nov 2026, keputusan user): dasar penilaian - relevansi BOM + bukti kerja (timer tanggal berapa pun,
  // ccp berpersen). Gagal baca dilempar: lebih baik tarik gagal daripada membuang kode dgn data tidak lengkap.
  const relevan = bangunDataRelevan(await fetchAllUrut(supabase, 'bom_proses_relevan', 'kode_komponen,tipe_panel,jenis_pekerjaan', ['kode_komponen', 'tipe_panel', 'jenis_pekerjaan']))
  const buktiKerja = new Set<string>()
  ;(await fetchAllUrut(supabase, 'fcs_timer_kerja', 'panel_id,kode_komponen,proses', ['id'])).forEach((t: any) => buktiKerja.add(`${t.panel_id}|${t.kode_komponen}|${t.proses}`))
  ;(await fetchAllUrut(supabase, 'component_process_progress', 'panel_id,kode_komponen,proses,progress_pct', ['id'])).forEach((c: any) => { if (Number(c.progress_pct) > 0) buktiKerja.add(`${c.panel_id}|${c.kode_komponen}|${c.proses}`) })

  // KOMPONEN DIKECUALIKAN (23 Des 2026, tahap 2 / A1 BUSBAR "tidak diperlukan") - CERMIN aturan src/lib/kodeDikecualikan.ts (Edge
  // Function tidak bisa import src/, jaga tetap sama): kode bertanda TIDAK digeser & tidak dihitung "tertinggal" - tetap di tanggal
  // asalnya sebagai riwayat (tanpa jejak baru). Tanpa baris = dipakai. GAGAL-AMAN: view gagal dibaca (mis. belum dibuat / rollback)
  // = dianggap tidak ada pengecualian (perilaku lama) + console.error; cron tidak boleh berhenti krn fitur baca ini.
  const dikecualikan = new Set<string>()
  try {
    ;(await fetchAllUrut(supabase, 'v_komponen_dikecualikan_aktif', 'panel_id,kode_komponen,proses', ['status_id'])).forEach((r: { panel_id: number; kode_komponen: string; proses: string }) => {
      // '*' utk proses di luar PROSES_BOLEH_SEMUA diabaikan (cermin bangunPetaDikecualikan; server juga menolaknya)
      if (r.kode_komponen === '*' && !PROSES_BOLEH_SEMUA.includes(r.proses)) return
      dikecualikan.add(`${r.panel_id}|${r.kode_komponen}|${r.proses}`)
    })
  } catch (err) {
    console.error('[auto-geser] gagal membaca v_komponen_dikecualikan_aktif - dianggap tidak ada pengecualian:', err)
  }

  return { panelMap, woTargetOfPanel, getCap, getMenitPcs, hariKerjaMap, relevan, buktiKerja, dikecualikan }
}

// Tanggal < `sebelum` yang masih punya kode AKTIF belum-100% (kriteria SAMA PERSIS kandidat Fase 1:
// proses gak dikecualikan, bukan token __wiring_, bukan jejak digeserKe, panel ada, progress<100;
// BUSBAR: di busbar_schedule, bukan busbar_jejak, busbarProgressKode<100). Dipakai "sapu tanggal
// lampau" di mode catch-up - lihat komentar di Deno.serve.
const cariTanggalTertinggal = async (supabase: any, sebelum: string, ctx: Ctx): Promise<string[]> => {
  const rawRows = await fetchAll(supabase, 'raw_schedule', 'id,panel_id,proses,schedule,busbar_schedule,busbar_jejak')
  const tanggalSet = new Set<string>()
  for (const row of rawRows) {
    if (PROSES_DIKECUALIKAN.includes(row.proses)) continue
    const panel = ctx.panelMap[String(row.panel_id)]
    if (!panel) continue
    const checklist = panel.checklist || {}
    if (row.proses === 'BUSBAR') {
      for (const [tgl, kodeList] of Object.entries(row.busbar_schedule || {}) as [string, string[]][]) {
        if (tgl >= sebelum || tanggalSet.has(tgl)) continue
        const jejak = row.busbar_jejak?.[tgl] || {}
        if ((kodeList || []).some((k) => !jejak[k] && !kodeDikecualikan(ctx.dikecualikan, row.panel_id, k, 'BUSBAR') && busbarProgressKode(checklist[k], panel, k) < 100)) tanggalSet.add(tgl)
      }
      continue
    }
    for (const [tgl, entries] of Object.entries(row.schedule || {}) as [string, any[]][]) {
      if (tgl >= sebelum || tanggalSet.has(tgl)) continue
      const ada = (entries || []).some((e: any) => (e.komponen || []).some((k: string) =>
        !k.startsWith('__wiring_') && !(e.digeserKe && e.digeserKe[k]) && (checklist[k]?.progress?.[row.proses] || 0) < 100 && (Number(checklist[k]?.qty) || 0) > 0
        && !kodeDikecualikan(ctx.dikecualikan, row.panel_id, k, row.proses)))
      if (ada) tanggalSet.add(tgl)
    }
  }
  return [...tanggalSet].sort()
}

// ================= LOGIC INTI SATU HARI (FASE 1/2/3) - TIDAK BERUBAH DARI VERSI CRON =================
// Dipanggil sekali per pasangan (hariSumber,hariTarget) - baik dari loop catch-up multi-hari
// maupun dari mode debug/backfill satu-hari-spesifik.
const prosesSatuHari = async (supabase: any, hariSumber: string, hariTarget: string, dryRun: boolean, ctx: Ctx) => {
  const { panelMap, woTargetOfPanel, getCap, getMenitPcs, hariKerjaMap, relevan, buktiKerja, dikecualikan } = ctx
  const kodeTakValid: { panelId: number; panel: string; kode: string; proses: string; tanggal: string; wp: string; alasan: string; tindakan: 'dibuang' | 'ditahan' }[] = []
  const rawRows = await fetchAll(supabase, 'raw_schedule', '*')
  const rowById: Record<number, any> = {}
  rawRows.forEach((r: any) => { rowById[r.id] = r })

  // rowOps: rowId -> tanggal -> {add:[{wp,kode,asalTanggal}], remove:[{wp,kode}], jejak:[{wp,kode,tujuan}]}
  const rowOps: Record<number, Record<string, { add: { wp: string; kode: string; asalTanggal: string }[]; remove: { wp: string; kode: string }[]; jejak: { wp: string; kode: string; tujuan: string }[] }>> = {}
  const ensureBucket = (rowId: number, tanggal: string) => {
    if (!rowOps[rowId]) rowOps[rowId] = {}
    if (!rowOps[rowId][tanggal]) rowOps[rowId][tanggal] = { add: [], remove: [], jejak: [] }
    return rowOps[rowId][tanggal]
  }
  const addOp = (rowId: number, tanggal: string, wp: string, kode: string, asalTanggal: string) => {
    ensureBucket(rowId, tanggal).add.push({ wp, kode, asalTanggal })
  }
  // REVISI (10 Agu 2026): removeOp DIHIDUPKAN LAGI (sebelumnya di-nonaktifkan pas revisi kasus1
  // ikut ninggalin jejak) - dipakai spesifik buat kode yang TIDAK ADA pengerjaan sama sekali di
  // hariSumber (gak ada baris fcs_timer_kerja di tanggal itu, lihat `adaPengerjaan` di bawah).
  // Kode kayak gitu dipindah SENYAP ke hariTarget (bawa progress terakhir sebagai starting
  // point) TANPA ninggalin jejak - "gak ada yang perlu direkam" karena beneran gak ada aktivitas
  // di hari itu. Kode yang ADA timer jalan/selesai hari itu TETAP jejakOp seperti biasa.
  const removeOp = (rowId: number, tanggal: string, wp: string, kode: string) => {
    ensureBucket(rowId, tanggal).remove.push({ wp, kode })
  }
  // Tandai kode SEBAGAI JEJAK di tanggal itu - kode TETAP ada di komponen (gak di-remove), cuma
  // ditandai read-only lewat digeserKe[kode]=tujuan (dipakai UI RawSchedule/RencanaHarian yang
  // sudah ada). Dipakai baik buat tanggal asal (kasus2) maupun tanggal "numpang lewat" pas
  // cascading multi-hop.
  const jejakOp = (rowId: number, tanggal: string, wp: string, kode: string, tujuan: string) => {
    ensureBucket(rowId, tanggal).jejak.push({ wp, kode, tujuan })
  }
  // tokenCarry: `${rowId}|${tanggal}|${wp}` -> token wiring yang perlu ditempel di entry itu
  const tokenCarry: Record<string, string> = {}

  // Kode yang UDAH berstatus jejak (punya digeserKe) di suatu entry - gak boleh dievaluasi ulang
  // buat geser berikutnya sama sekali (jejak "selesai perannya", gak ikut proses geser lagi).
  const isJejakKode = (entry: any, kode: string) => !!(entry?.digeserKe && entry.digeserKe[kode])
  // BUG FIX (23 Sep 2026, "pengaturan manual ketimpa auto-geser") - drag manual (confirmDrag di
  // RawSchedule.tsx) nulis entry.manualPin[kode]=timestamp di entry TUJUAN. Kasus nyata pemicu:
  // MCC PANEL/WIRING CONTROL WP1 (LUTVAN drag manual ke 16 Sep, lenyap tanpa jejak keesokan
  // paginya).
  // REVISI OPSI A (28 Sep 2026, keputusan user) - dulu pin di-skip PERMANEN sampai progress 100%
  // di semua titik evaluasi -> kode ber-pin yang belum selesai NYANGKUT SELAMANYA di tanggal pin
  // begitu tanggal itu lewat (Fase 1 cuma baca hariSumber = kemarin, gak pernah nengok balik).
  // Terbukti: MDB-EL A/WIRING CONTROL FS.4-FS.5 ketahan di 26 Sep sementara RAKIT/PASANG
  // KOMPONEN panel sama maju; 51 kode ber-pin di semua proses nyangkut 23-26 Sep. Sekarang:
  // - Pin melindungi kode SELAMA tanggal pin belum lewat: di sisi hariTarget (existingUnits)
  //   kode ber-pin tetap gak pernah didorong keluar kompetisi kapasitas (inti fix 23 Sep).
  // - Begitu tanggal pin jadi hariSumber (hari itu udah lewat) & kode belum 100%, kode DIBAWA
  //   MAJU seperti proses lain - TAPI selalu ninggalin jejak digeserKe di tanggal pin (gak pernah
  //   pindah senyap walau gak ada timer), biar pengaturan manual gak pernah "lenyap tanpa jejak".
  const isManualPinKode = (entry: any, kode: string) => !!(entry?.manualPin && entry.manualPin[kode])
  // Kode kandidat (dari hariSumber) yang WAJIB ninggalin jejak: ada pengerjaan hari itu ATAU dulu
  // di-pin manual di situ (Opsi A). Selain itu pindah senyap (removeOp) seperti sebelumnya.
  const pinnedDiSumber = new Set<string>() // `${rowId}|${wp}|${kode}`
  const perluJejakKandidat = (rowId: number, wp: string, proses: string, kode: string) =>
    pinnedDiSumber.has(`${rowId}|${wp}|${kode}`) || adaPengerjaan(rowId, proses, kode)

  // ================= REVISI (10 Agu 2026): deteksi "ada pengerjaan di hariSumber" =================
  // Sinyal = ada baris fcs_timer_kerja (jalan ATAUPUN udah selesai, gak peduli) buat kombinasi
  // panel+proses+kode di tanggal hariSumber. Di-fetch SEKALI per hari yang diproses (bukan per
  // kode - N+1 query) dan di-filter server-side (fcs_timer_kerja tumbuh terus tiap hari, gak
  // boleh fetchAll semua baris kayak tabel master lain).
  const timerRowsHariIni = await fetchAllEq(supabase, 'fcs_timer_kerja', 'panel_id,kode_komponen,proses', 'tanggal', hariSumber)
  const adaPengerjaanSet = new Set<string>(timerRowsHariIni.map((t: any) => `${t.panel_id}|${t.proses}|${t.kode_komponen}`))
  const panelIdOfRow: Record<number, string> = {}
  rawRows.forEach((r: any) => { panelIdOfRow[r.id] = String(r.panel_id) })
  const adaPengerjaan = (rowId: number, proses: string, kode: string) => adaPengerjaanSet.has(`${panelIdOfRow[rowId]}|${proses}|${kode}`)

  // ================= FASE 1: klasifikasi progress per kode =================
  const kandidatJam: Record<string, { rowId: number; wp: string; kode: string; tipePanel: string; woTarget: string; menit: number; kasus: number }[]> = {}
  const kandidatOrang: Record<string, { rowId: number; wp: string; kodeList: string[]; kodeKasus2: string[]; tokenValue: string | null; woTarget: string }[]> = {}
  // Opsi A (28 Sep 2026): kode yang SAMA (row+kode) sudah live & di-pin manual di hariTarget =
  // planner sudah menjadwalkannya di situ. Salinan di hariSumber TIDAK ikut kompetisi kapasitas -
  // kalau ikut, dia bisa ke-cascade lewat hariTarget & jejak hop-nya nandain salinan ber-pin di
  // hariTarget sebagai jejak (pengaturan manual hari itu ketimpa). Cukup tutup hariSumber: jejak
  // ke hariTarget (atau pindah senyap), salinan ber-pin di hariTarget gak disentuh sama sekali.
  const pinnedLiveDiTarget = new Set<string>() // `${rowId}|${kode}`
  for (const row of rawRows) {
    for (const e of row.schedule?.[hariTarget] || []) {
      for (const k of e.komponen || []) if (isManualPinKode(e, k) && !isJejakKode(e, k)) pinnedLiveDiTarget.add(`${row.id}|${k}`)
    }
  }
  let komponenSudahDiTarget = 0

  for (const row of rawRows) {
    if (PROSES_DIKECUALIKAN.includes(row.proses)) continue
    const entriesSumber = row.schedule?.[hariSumber] || []
    if (entriesSumber.length === 0) continue
    const panel = panelMap[String(row.panel_id)]
    if (!panel) continue
    const checklist = panel.checklist || {}
    const woTarget = woTargetOfPanel(panel)
    const isOrang = PROSES_ORANG.includes(row.proses)

    entriesSumber.forEach((e: any) => {
      const realKode = (e.komponen || []).filter((k: string) => !k.startsWith('__wiring_'))
      const token = (e.komponen || []).find((k: string) => k.startsWith('__wiring_')) || null
      const kodeIkutGeser: string[] = []
      const kodeKasus2: string[] = []
      realKode.forEach((kode: string) => {
        if (isJejakKode(e, kode)) return // jejak permanen - gak pernah dievaluasi ulang
        const cl = checklist[kode]
        const pct = cl?.progress?.[row.proses] || 0
        if (pct >= 100) return
        // (A1.1) bertanda tidak diperlukan (per kode / '*' seluruh proses) - tidak digeser & tidak dibuang, tetap sbg riwayat
        if (kodeDikecualikan(dikecualikan, row.panel_id, kode, row.proses)) return
        // KODE TIDAK VALID (6 Nov 2026, keputusan user; insiden FS.10 UNP RENDAM panel 527: terbawa maju sejak 14 Okt) - tidak
        // relevan / tidak ada di panel / qty 0 tidak pernah dibawa maju. Belum ada bukti kerja (progres, timer, ccp) = dibuang
        // dari tanggal ini; sudah ada = dibiarkan di tempat (tidak digeser, tidak dihapus).
        const alasanTakValid = alasanKodeTakValid(kode, panel, row.proses, relevan)
        if (alasanTakValid) {
          const adaBukti = pct > 0 || buktiKerja.has(`${row.panel_id}|${kode}|${row.proses}`)
          if (!adaBukti) removeOp(row.id, hariSumber, e.wp, kode)
          kodeTakValid.push({ panelId: row.panel_id, panel: panel.nama, kode, proses: row.proses, tanggal: hariSumber, wp: e.wp, alasan: alasanTakValid, tindakan: adaBukti ? 'ditahan' : 'dibuang' })
          return
        }
        // QTY 0 (1 Okt 2026) - komponen yang gak dibutuhkan lagi (qty di-0 admin) GAK PERNAH dibawa
        // maju. Dulu cuma dicek progress<100, jadi kode qty 0 di tanggal lampau ditarik lagi ke hari
        // ini tiap Tarik - "hidup lagi" di jadwal walau udah dihapus (sinkronJadwalSetelahUbahQty).
        if ((Number(cl?.qty) || 0) <= 0) return
        // Opsi A: pin di hariSumber = tanggal pin udah lewat -> ikut dibawa maju, wajib jejak.
        if (isManualPinKode(e, kode)) pinnedDiSumber.add(`${row.id}|${e.wp}|${kode}`)
        if (pinnedLiveDiTarget.has(`${row.id}|${kode}`)) {
          if (perluJejakKandidat(row.id, e.wp, row.proses, kode)) jejakOp(row.id, hariSumber, e.wp, kode, hariTarget)
          else removeOp(row.id, hariSumber, e.wp, kode)
          komponenSudahDiTarget++
          return
        }
        const kasus = pct === 0 ? 1 : 2
        // kasus1 (progress 0%) SEKARANG juga ninggalin jejak, sama kayak kasus2 - gak lagi
        // di-remove langsung di sini. Kedua kasus TIDAK di-remove, jejakOp-nya ditentukan di
        // Fase 2 sekalian sama hop-hop cascading-nya (satu titik keputusan, biar konsisten &
        // tau tujuan akhirnya kemana). Beda kasus1/2 cuma soal LABEL di frontend (dibaca dari
        // progress asli di tanggal itu), bukan soal ninggalin jejak atau enggak.
        kodeIkutGeser.push(kode)
        kodeKasus2.push(kode)
        if (!isOrang) {
          const qtyTotal = Number(cl?.qty) || 0
          const qtyProsesSkrg = Number(cl?.qtyProses?.[row.proses]) || 0
          const qtySisa = Math.max(0, qtyTotal - qtyProsesSkrg)
          const menit = qtySisa * getMenitPcs(panel.tipe, kode, row.proses)
          if (!kandidatJam[row.proses]) kandidatJam[row.proses] = []
          kandidatJam[row.proses].push({ rowId: row.id, wp: e.wp, kode, tipePanel: panel.tipe, woTarget, menit, kasus })
        }
      })
      if (isOrang && kodeIkutGeser.length > 0) {
        if (!kandidatOrang[row.proses]) kandidatOrang[row.proses] = []
        kandidatOrang[row.proses].push({ rowId: row.id, wp: e.wp, kodeList: kodeIkutGeser, kodeKasus2, tokenValue: token, woTarget })
      }
    })
  }

  // ================= FASE 2: cascading capacity =================
  const priorityCompare = (a: Unit, b: Unit) => {
    if (a.woTarget !== b.woTarget) return a.woTarget < b.woTarget ? -1 : 1
    return naturalKodeSort(a.sortKode, b.sortKode)
  }

  const overbookWarnings: string[] = []
  // Buat ringkasan hasil ke user (bukan cuma jumlah baris raw_schedule yang kesentuh) - berapa
  // KODE KOMPONEN yang beneran mendarat persis di hariTarget (tujuan langsung) vs yang kedorong
  // ke tanggal lain gara-gara kapasitas hariTarget udah penuh (cascading, bukan overbook).
  // + kode yang sudah terjadwal ber-pin di hariTarget (lihat pinnedLiveDiTarget) - memang "langsung" di hariTarget.
  let komponenLangsung = komponenSudahDiTarget
  let komponenDidorong = 0

  // Balikin finalDate PER unit, plus `hops`: tanggal-tanggal (selain finalDate) yang unit itu
  // "numpang lewat" pas cascading (dicoba tapi kapasitasnya udah penuh) - dipakai buat nulis
  // jejak multi-hop.
  const cascadePlace = (proses: string, mulaiTanggal: string, unitsAwal: Unit[]) => {
    const hasil = new Map<string, { finalDate: string }>()
    const hops = new Map<string, string[]>()
    unitsAwal.forEach((u) => hops.set(u.id, []))
    let pool = unitsAwal.slice()
    let tanggal = mulaiTanggal
    let hari = 0
    let hariTanpaKonfigBerturut = 0
    while (pool.length > 0 && hari < MAX_CASCADE_HARI) {
      const cap = getCap(tanggal, proses)
      if (!cap) {
        hariTanpaKonfigBerturut++
        if (hariTanpaKonfigBerturut >= MAX_HARI_TANPA_KONFIG) {
          // Kapasitas belum dikonfigurasi MAX_HARI_TANPA_KONFIG hari berturut-turut - STOP di sini
          // (jangan lanjut nebak-nebak sampai 90 hari). FIX (14 Agu 2026, insiden FS.13/LVMDP-
          // FINNS RESORT & WM_SS.2/P-SWP 04-GODREJ BOROBUDUR): SEBELUMNYA di sini tempatkan PAKSA
          // sisa pool di `tanggal` (hasil.set) - kalau proses ini jarang disentuh manual, unit bisa
          // numpuk berhari-hari lalu ke-cascade jauh sekali jalan sampai jatuh ke hari yang
          // kapasitasnya juga belum dikonfigurasi, force-place di situ (bisa lompat berbulan-bulan
          // dari tanggal asal). Sekarang disamakan dengan prinsip no-displacement WIRING
          // (cascadePlaceNoDisplacement di bawah): kalau gak ketemu slot kosong, JANGAN dipindah
          // sama sekali - biarin di tanggal/entry asal (gak disentuh forEach di caller, lihat
          // `if (!p) return`), cuma dicatat overbookWarnings buat direview manual.
          // REVISI B1-JAM (28 Sep 2026) - DULU sisa pool dibiarin di tanggal/entry asal tanpa
          // placement -> catch-up harian maju & gak pernah nengok lagi -> unit STRAND PERMANEN
          // (terbukti: SDP-MEDIS POTONG WM.7-12 & MDB-EL B BENDING WM.10 nyangkut di 19 Sep krn
          // Minggu 20 Sep gak punya baris kapasitas sama sekali). Sekarang disamakan dgn B1 WIRING:
          // sisa pool DIMAJUKAN 1 hari ke mulaiTanggal (= hariTarget, overbook, dicatat warning) -
          // tetap cuma 1 hari, bukan force-place jauh ke depan seperti bug 14 Agu. Existing yang ikut
          // pool otomatis tetap di hariTarget (finalDate = tanggal asalnya sendiri, gak ada op).
          const tanggalMulaiTanpaKonfig = addDaysStr(tanggal, -(hariTanpaKonfigBerturut - 1))
          pool.forEach((u) => { hasil.set(u.id, { finalDate: mulaiTanggal }); hops.set(u.id, []) })
          overbookWarnings.push(`Kapasitas ${proses} BELUM DIKONFIGURASI ${hariTanpaKonfigBerturut} hari berturut-turut (${tanggalMulaiTanpaKonfig} s/d ${tanggal}) - ${pool.length} unit dimajukan 1 hari ke ${mulaiTanggal} (overbook). PERLU REVIEW MANUAL: isi kapasitas kerja ${proses} untuk tanggal ke depan. Unit: ${pool.map((u) => u.sortKode).join(',')}`)
          pool = []
          break
        }
        // FIX: hari yang cuma "dilewati" karena belum ada konfigurasi (bukan yang jadi finalDate)
        // WAJIB dapat jejak juga, persis kayak hari yang dilewati karena kapasitas penuh (branch
        // overflow di bawah) - sebelumnya gak dicatat, bikin cascading KELIATAN loncat langsung
        // dari tanggal asal ke finalDate (mis. 2 Agu -> 7 Agu tanpa bekas 5/6 Agu di raw_schedule),
        // padahal algoritmanya udah benar jalan hari-demi-hari - cuma jejaknya yang bolong.
        pool.forEach((u) => hops.get(u.id)!.push(tanggal))
        tanggal = addDaysStr(tanggal, 1); hari++; continue
      }
      hariTanpaKonfigBerturut = 0 // hari ini ADA konfigurasi (walau mungkin penuh) - reset counter
      const kapasitasUnit = cap.unit || 0
      if (kapasitasUnit <= 0) {
        tanggal = addDaysStr(tanggal, 1); hari++; continue
      }
      const sorted = pool.slice().sort(priorityCompare)
      let cum = 0
      const diterima: Unit[] = []
      const overflow: Unit[] = []
      sorted.forEach((u) => {
        if (diterima.length === 0 || cum + u.demand <= kapasitasUnit) { diterima.push(u); cum += u.demand }
        else overflow.push(u)
      })
      diterima.forEach((u) => hasil.set(u.id, { finalDate: tanggal }))
      overflow.forEach((u) => hops.get(u.id)!.push(tanggal))
      pool = overflow
      tanggal = addDaysStr(tanggal, 1); hari++
    }
    if (pool.length > 0) {
      // FIX (14 Agu 2026): dulu force-place di `tanggal` (hari terakhir walk, bisa 90 hari ke depan).
      // REVISI B1-JAM (28 Sep 2026): sama seperti branch tanpa-konfigurasi di atas - dimajukan 1
      // hari ke mulaiTanggal (overbook), bukan ditinggal strand di tanggal asal.
      pool.forEach((u) => { hasil.set(u.id, { finalDate: mulaiTanggal }); hops.set(u.id, []) })
      overbookWarnings.push(`Kapasitas ${proses} penuh terus sampai ${MAX_CASCADE_HARI} hari sejak ${mulaiTanggal} - ${pool.length} unit dimajukan 1 hari ke ${mulaiTanggal} (overbook). PERLU REVIEW MANUAL: ${pool.map((u) => u.sortKode).join(',')}`)
    }
    return { hasil, hops }
  }

  // cascadePlaceNoDisplacement (varian WIRING tanpa priority-displacement, 4 Agu 2026 + B1 10 Sep
  // 2026) DIHAPUS 30 Sep 2026 - WIRING sekarang ditempatkan langsung ke hariTarget (Opsi 1, lihat
  // blok WIRING di bawah). Kalau suatu saat mau balik ke penempatan berbasis kapasitas, ambil
  // dari git history commit sebelum perubahan ini.

  // -- proses jam-based (semua kecuali WIRING & BUSBAR) --
  for (const [proses, kandidatList] of Object.entries(kandidatJam)) {
    const existingUnits: Unit[] = []
    rawRows.forEach((row: any) => {
      if (row.proses !== proses) return
      const panel = panelMap[String(row.panel_id)]
      if (!panel) return
      const checklist = panel.checklist || {}
      const entries = row.schedule?.[hariTarget] || []
      entries.forEach((e: any) => {
        ;(e.komponen || []).forEach((kode: string) => {
          if (kode.startsWith('__wiring_')) return
          if (isJejakKode(e, kode)) return // jejak - gak ikut kompetisi kapasitas lagi
          if (isManualPinKode(e, kode)) return // pin manual - gak ikut kompetisi kapasitas, gak bisa didorong
          const cl = checklist[kode]
          // FIX INSIDEN 30 Jul 2026: kode yang progress-nya UDAH 100% gak boleh ikut jadi unit
          // yang "bersaing kapasitas" - satu entry WP bisa nyampur kode selesai+belum-selesai,
          // dan tanpa cek ini kode yang 100% ikut kebawa ke-geser/jejak kalau kapasitas hari itu
          // penuh, padahal harusnya gak pernah disentuh (persis kayak guard di Fase 1).
          if ((cl?.progress?.[proses] || 0) >= 100) return
          if ((Number(cl?.qty) || 0) <= 0) return // qty 0 - bukan kebutuhan, gak ikut kompetisi/geser (1 Okt 2026)
          if (kodeDikecualikan(dikecualikan, row.panel_id, kode, proses)) return // (A1.1) bertanda tidak diperlukan - bukan unit, tidak didorong
          const qtyTotal = Number(cl?.qty) || 0
          const menit = qtyTotal * getMenitPcs(panel.tipe, kode, proses)
          const id = `ex_${row.id}_${e.wp}_${kode}`
          existingUnits.push({ id, rowId: row.id, wp: e.wp, kode, demand: menit, woTarget: woTargetOfPanel(panel), sortKode: kode, isExisting: true })
        })
      })
    })
    const existingKeySet = new Set(existingUnits.map((u) => `${u.rowId}|${u.wp}|${u.kode}`))
    // Kalau planner udah manual jadwalin kode yang sama di tanggal asal & tujuan sekaligus, jangan
    // dihitung dobel (existing + kandidat) buat kapasitas - TAPI kandidat yang di-dedupe ini tetap
    // harus dapat jejak di hariSumber (dicatat di dedupedKasus2, ditandai SETELAH placement
    // existing unit yang sama diketahui - unit existing itu sendiri bisa aja ikut kegeser lagi
    // hari ini, jadi gak boleh asumsi tujuannya selalu hariTarget).
    const dedupedKasus2: { rowId: number; wp: string; kode: string; existingId: string }[] = []
    const candUnits: Unit[] = []
    kandidatList.forEach((k) => {
      const key = `${k.rowId}|${k.wp}|${k.kode}`
      if (existingKeySet.has(key)) {
        dedupedKasus2.push({ rowId: k.rowId, wp: k.wp, kode: k.kode, existingId: `ex_${k.rowId}_${k.wp}_${k.kode}` })
        return
      }
      candUnits.push({ id: `cd_${k.rowId}_${k.wp}_${k.kode}`, rowId: k.rowId, wp: k.wp, kode: k.kode, demand: k.menit, woTarget: k.woTarget, sortKode: k.kode, isExisting: false, kasus: k.kasus })
    })

    const semuaUnit = [...existingUnits, ...candUnits]
    const adaDataMenit = semuaUnit.some((u) => u.demand > 0)
    let placement: Map<string, { finalDate: string }>
    let hopsMap: Map<string, string[]>
    if (!adaDataMenit) {
      // Gak ada data fcs_process_time buat kode2 ini - gak bisa dihitung demand-nya, skip cascading (langsung ke hariTarget, sama seperti sebelum fitur ini ada).
      placement = new Map()
      hopsMap = new Map()
      semuaUnit.forEach((u) => placement.set(u.id, { finalDate: hariTarget }))
    } else {
      const r = cascadePlace(proses, hariTarget, semuaUnit)
      placement = r.hasil
      hopsMap = r.hops
    }

    semuaUnit.forEach((u) => {
      const p = placement.get(u.id)
      if (!p) return
      const hops = hopsMap.get(u.id) || []
      if (p.finalDate === hariTarget) komponenLangsung++; else komponenDidorong++
      if (u.isExisting) {
        if (p.finalDate !== hariTarget) {
          // Selalu jejakOp, gak pernah removeOp di sini - konsisten sama kasus1 (0%) yang di
          // Fase 1 juga udah gak di-remove upfront.
          jejakOp(u.rowId, hariTarget, u.wp, u.kode!, p.finalDate)
          hops.forEach((h) => jejakOp(u.rowId, h, u.wp, u.kode!, p.finalDate))
          addOp(u.rowId, p.finalDate, u.wp, u.kode!, hariTarget)
        }
      } else {
        // REVISI (10 Agu 2026): kandidat baru dari Fase 1 (kode di hariSumber yang belum 100%) -
        // cuma jejakOp kalau BENERAN ada pengerjaan (timer) di hariSumber. Kalau enggak, pindah
        // senyap (removeOp di hariSumber, addOp tetap ke finalDate) - gak ada yang perlu direkam
        // karena beneran gak ada aktivitas hari itu.
        if (perluJejakKandidat(u.rowId, u.wp, proses, u.kode!)) {
          jejakOp(u.rowId, hariSumber, u.wp, u.kode!, p.finalDate)
          hops.forEach((h) => jejakOp(u.rowId, h, u.wp, u.kode!, p.finalDate))
        } else {
          removeOp(u.rowId, hariSumber, u.wp, u.kode!)
        }
        addOp(u.rowId, p.finalDate, u.wp, u.kode!, hariSumber)
      }
    })

    // Selesaikan jejak buat kandidat kasus2 yang di-dedupe tadi - tujuannya ngikut kemanapun
    // existing unit yang sama akhirnya ditempatkan (bisa aja existing unit itu sendiri ikut
    // ke-cascade lagi hari ini), fallback hariTarget kalau entah kenapa gak ketemu placement-nya.
    dedupedKasus2.forEach(({ rowId, wp, kode, existingId }) => {
      const finalDate = placement.get(existingId)?.finalDate || hariTarget
      if (perluJejakKandidat(rowId, wp, proses, kode)) jejakOp(rowId, hariSumber, wp, kode, finalDate)
      else removeOp(rowId, hariSumber, wp, kode)
    })
  }

  // -- WIRING (orang-based, satu tim/WP gerak bareng) --
  for (const [proses, kandidatList] of Object.entries(kandidatOrang)) {
    const existingUnits: Unit[] = []
    rawRows.forEach((row: any) => {
      if (row.proses !== proses) return
      const panel = panelMap[String(row.panel_id)]
      const checklist = panel?.checklist || {}
      const entries = row.schedule?.[hariTarget] || []
      entries.forEach((e: any) => {
        const token = (e.komponen || []).find((k: string) => k.startsWith('__wiring_')) || null
        // FIX INSIDEN 30 Jul 2026: sama kayak jam-based - kode yang progress-nya udah 100% gak
        // boleh ikut jadi bagian unit yang bersaing kapasitas (dan gak boleh dapet jejak lewat
        // sini kalau tim-nya ke-bump). Kalau SEMUA kode di entry ini udah 100%, realKode kosong,
        // unit-nya otomatis gak kebentuk (baris di bawah).
        const realKode = (e.komponen || []).filter((k: string) => !k.startsWith('__wiring_') && !kodeDikecualikan(dikecualikan, row.panel_id, k, proses) && !isJejakKode(e, k) && !isManualPinKode(e, k) && (checklist[k]?.progress?.[proses] || 0) < 100 && (Number(checklist[k]?.qty) || 0) > 0)
        if (realKode.length === 0) return
        // REVISI TOTAL (12 Agu 2026): kebutuhan orang PER KOMPONEN (bobot dari
        // raw_schedule.bobot_komponen level row + hari kerja aktual dari fcs_timer_kerja),
        // dijumlah buat seluruh tim - ganti angka tetap dari token __wiring_{orang}org_.
        const orang = realKode.reduce((s: number, kode: string) => {
          const hariKeN = hariKeNFromMap(hariKerjaMap, String(row.panel_id), kode, proses, hariTarget)
          return s + kebutuhanOrangWiring(row.bobot_komponen?.[kode], hariKeN)
        }, 0)
        const sortKode = realKode.slice().sort(naturalKodeSort)[0]
        existingUnits.push({ id: `ex_${row.id}_${e.wp}`, rowId: row.id, wp: e.wp, kodeList: realKode, kodeKasus2: realKode, tokenValue: token, demand: orang, woTarget: woTargetOfPanel(panel), sortKode, isExisting: true })
      })
    })
    const existingWpKeySet = new Set(existingUnits.map((u) => `${u.rowId}|${u.wp}`))
    // Sama seperti jam-based: kandidat yang di-dedupe (WP itu udah ada tim lain di hariTarget)
    // TETAP butuh jejak buat kode di dalamnya - tujuannya ngikut existing unit yang sama.
    const dedupedKasus2Orang: { rowId: number; wp: string; kode: string; existingId: string }[] = []
    const candUnits: Unit[] = []
    kandidatList.forEach((k) => {
      const key = `${k.rowId}|${k.wp}`
      if (existingWpKeySet.has(key)) {
        k.kodeKasus2.forEach((kode) => dedupedKasus2Orang.push({ rowId: k.rowId, wp: k.wp, kode, existingId: `ex_${k.rowId}_${k.wp}` }))
        return
      }
      // REVISI TOTAL (12 Agu 2026): sama seperti existingUnits - kebutuhan orang per komponen
      // dari bobot_komponen (row asal, dicari via rowById) + hari kerja aktual.
      const rowAsalKandidat = rowById[k.rowId]
      const orang = k.kodeList.reduce((s: number, kode: string) => {
        const hariKeN = hariKeNFromMap(hariKerjaMap, String(rowAsalKandidat?.panel_id), kode, proses, hariTarget)
        return s + kebutuhanOrangWiring(rowAsalKandidat?.bobot_komponen?.[kode], hariKeN)
      }, 0)
      const sortKode = k.kodeList.slice().sort(naturalKodeSort)[0]
      candUnits.push({ id: `cd_${k.rowId}_${k.wp}`, rowId: k.rowId, wp: k.wp, kodeList: k.kodeList, kodeKasus2: k.kodeKasus2, tokenValue: k.tokenValue, demand: orang, woTarget: k.woTarget, sortKode, isExisting: false })
    })

    const semuaUnit = [...existingUnits, ...candUnits]
    // REVISI OPSI 1 (30 Sep 2026, keputusan user: "WIRING diperlakukan SAMA seperti POTONG/RAKIT
    // dst - ikut geser terus per hari, jangan loncat hari"). DULU lewat cascadePlaceNoDisplacement:
    // kandidat baru cari hari pertama yang sisa kapasitas orangnya cukup -> 77% jejak WIRING CONTROL
    // & 50% WIRING POWER loncat >1 hari (bukti 30 Sep: 30 Sep udah keisi 24.5 org vs kapasitas 5,
    // kebanyakan pin manual planner, kandidat 29 Sep loncat ke 1 Okt). SEKARANG semua unit langsung
    // mendarat di hariTarget (persis cabang !adaDataMenit proses jam-based) - kapasitas orang
    // (bobot_komponen x kebutuhanOrangWiring) TETAP dihitung buat UI & log overbook (lihat
    // hitungOverbookWiring di bawah), cuma gak lagi nahan/ngedorong penempatan. Existing tetap gak
    // pernah digeser (sama seperti sebelumnya). Logic pin Opsi A (Fase 1) gak disentuh.
    const placement = new Map<string, { finalDate: string }>()
    const hopsMap = new Map<string, string[]>()
    semuaUnit.forEach((u) => placement.set(u.id, { finalDate: hariTarget }))

    semuaUnit.forEach((u) => {
      const p = placement.get(u.id)
      if (!p) return
      const hops = hopsMap.get(u.id) || []
      const jumlahKode = (u.kodeList || []).length
      if (p.finalDate === hariTarget) komponenLangsung += jumlahKode; else komponenDidorong += jumlahKode
      if (u.isExisting) {
        if (p.finalDate !== hariTarget) {
          u.kodeList!.forEach((kode) => {
            jejakOp(u.rowId, hariTarget, u.wp, kode, p.finalDate)
            hops.forEach((h) => jejakOp(u.rowId, h, u.wp, kode, p.finalDate))
          })
          u.kodeList!.forEach((kode) => addOp(u.rowId, p.finalDate, u.wp, kode, hariTarget))
          if (u.tokenValue) tokenCarry[`${u.rowId}|${p.finalDate}|${u.wp}`] = u.tokenValue
        }
      } else {
        // REVISI (10 Agu 2026): sama prinsip dgn jam-based - per kode dalam tim ini, jejakOp
        // cuma kalau BENERAN ada pengerjaan (timer) hariSumber, kalau enggak pindah senyap
        // (removeOp). addOp (mindahin ke finalDate) tetap jalan buat semua kode gak peduli itu.
        u.kodeList!.forEach((kode) => {
          if (perluJejakKandidat(u.rowId, u.wp, proses, kode)) {
            jejakOp(u.rowId, hariSumber, u.wp, kode, p.finalDate)
            hops.forEach((h) => jejakOp(u.rowId, h, u.wp, kode, p.finalDate))
          } else {
            removeOp(u.rowId, hariSumber, u.wp, kode)
          }
        })
        u.kodeList!.forEach((kode) => addOp(u.rowId, p.finalDate, u.wp, kode, hariSumber))
        if (u.tokenValue) tokenCarry[`${u.rowId}|${p.finalDate}|${u.wp}`] = u.tokenValue
      }
    })

    // Sama seperti jam-based: selesaikan jejak buat kode yang WP-nya di-dedupe tadi.
    // BUG FIX (30 Sep 2026) - dedupe WIRING per WP (rowId|wp), BUKAN per kode kayak jam-based. DULU
    // kode di sini cuma dapat jejak/remove di hariSumber tanpa addOp ke tujuan -> kalau entry WP
    // yang sama di hariTarget gak berisi kode itu (mis. WP1 target cuma FS.4, sumber bawa FS.8),
    // kode HILANG dari jadwal. Sekarang selalu addOp ke finalDate (addOp idempoten - no-op kalau
    // kode udah ada di entry tujuan, jadi kasus normal "kode sama di kedua tanggal" gak berubah).
    dedupedKasus2Orang.forEach(({ rowId, wp, kode, existingId }) => {
      const finalDate = placement.get(existingId)?.finalDate || hariTarget
      if (perluJejakKandidat(rowId, wp, proses, kode)) jejakOp(rowId, hariSumber, wp, kode, finalDate)
      else removeOp(rowId, hariSumber, wp, kode)
      addOp(rowId, finalDate, wp, kode, hariSumber)
    })
  }

  // ================= OVERBOOK WIRING (Opsi 1, 30 Sep 2026) =================
  // Kapasitas orang gak lagi nahan penempatan WIRING (lihat blok WIRING di atas) - sebagai
  // gantinya, hitung isi AKHIR hariTarget per proses WIRING (kode live yang udah ada, TERMASUK yang
  // ber-pin manual, + kode yang baru mendarat lewat addOp) dan laporkan kalau total kebutuhan orang
  // > kapasitas. Rumus kebutuhan SAMA PERSIS dgn yang dipakai UI (bobot_komponen x
  // kebutuhanOrangWiring x hari kerja ke-N). Dihitung buat SEMUA proses WIRING, bukan cuma yang
  // punya kandidat hari ini (hari yang penuh gara-gara pin doang juga harus ketauan).
  const overbookWiring: { tanggal: string; proses: string; terisi: number; kapasitas: number | null; jumlahKode: number }[] = []
  for (const proses of PROSES_ORANG) {
    let terisi = 0
    let jumlahKode = 0
    for (const row of rawRows) {
      if (row.proses !== proses) continue
      const panel = panelMap[String(row.panel_id)]
      if (!panel) continue
      const checklist = panel.checklist || {}
      const kodeLive = new Set<string>()
      for (const e of row.schedule?.[hariTarget] || []) {
        for (const k of e.komponen || []) {
          if (k.startsWith('__wiring_') || isJejakKode(e, k)) continue
          if ((checklist[k]?.progress?.[proses] || 0) >= 100) continue
          if ((Number(checklist[k]?.qty) || 0) <= 0) continue // qty 0 - bukan kebutuhan (1 Okt 2026)
          if (kodeDikecualikan(dikecualikan, row.panel_id, k, proses)) continue // (A1.1) bertanda tidak diperlukan - bukan beban
          kodeLive.add(k)
        }
      }
      const ops = rowOps[row.id]?.[hariTarget]
      ops?.add.forEach(({ kode }) => kodeLive.add(kode))
      ops?.remove.forEach(({ kode }) => kodeLive.delete(kode))
      ops?.jejak.forEach(({ kode }) => kodeLive.delete(kode))
      kodeLive.forEach((kode) => {
        const hariKeN = hariKeNFromMap(hariKerjaMap, String(row.panel_id), kode, proses, hariTarget)
        terisi += kebutuhanOrangWiring(row.bobot_komponen?.[kode], hariKeN)
        jumlahKode++
      })
    }
    if (jumlahKode === 0) continue
    const cap = getCap(hariTarget, proses)
    const kapasitas = cap ? (cap.unit || 0) : null
    if (kapasitas === null || terisi > kapasitas) overbookWiring.push({ tanggal: hariTarget, proses, terisi, kapasitas, jumlahKode })
  }

  // ================= FASE 2-BUSBAR: klasifikasi (struktur busbar_schedule terpisah) =================
  // BUSBAR gak lewat FASE 1/2 di atas (baris BUSBAR selalu punya row.schedule kosong). Di sini
  // baca row.busbar_schedule[hariSumber] (Record<tanggal,string[]>), tiap komponen busbar yang
  // progress-nya < 100% (dibaca dari checklist per-tahap) digeser 1 hari. TANPA cascading
  // kapasitas (BUSBAR gak punya demand jam/orang).
  // JEJAK vs SENYAP - PRINSIP SAMA PERSIS proses lain (lihat komentar removeOp/adaPengerjaan):
  //   - ADA pengerjaan (fcs_timer_kerja BUSBAR di hariSumber) -> jejak: kode TETAP di
  //     busbar_schedule[hariSumber] + busbar_jejak[hariSumber][kode]=hariTarget (histori "dikerjakan
  //     tapi belum kelar").
  //   - GAK ADA pengerjaan -> pindah SENYAP: kode DIHAPUS dari busbar_schedule[hariSumber], gak
  //     ninggalin jejak. Kalau enggak, komponen busbar yang gak pernah disentuh berhari-hari bakal
  //     numpuk + bikin puluhan entri busbar_jejak sampah (1 per hari catch-up).
  const busbarMoves: Record<number, { fromDate: string; toDate: string; kode: string; pct: number; jejak: boolean }[]> = {}
  for (const row of rawRows) {
    if (row.proses !== 'BUSBAR') continue
    const komponenSumber: string[] = row.busbar_schedule?.[hariSumber] || []
    if (komponenSumber.length === 0) continue
    const panel = panelMap[String(row.panel_id)]
    if (!panel) continue
    const checklist = panel.checklist || {}
    const jejakHariSumber: Record<string, string> = row.busbar_jejak?.[hariSumber] || {}
    // BUG FIX (23 Sep 2026) - confirmDragBusbar (RawSchedule.tsx) nulis
    // busbar_manual_pin[toDate][kode]=timestamp. REVISI OPSI A (28 Sep 2026) - pola sama persis
    // proses lain (lihat isManualPinKode di atas): pin di hariSumber = tanggal pin udah lewat ->
    // ikut dibawa maju, tapi SELALU ninggalin jejak (bukan pindah senyap).
    const manualPinHariSumber: Record<string, string> = row.busbar_manual_pin?.[hariSumber] || {}
    for (const kode of komponenSumber) {
      if (jejakHariSumber[kode]) continue // sudah jejak - gak dievaluasi ulang
      if (kodeDikecualikan(dikecualikan, row.panel_id, kode, 'BUSBAR')) continue // (23 Des 2026) bertanda tidak dipakai/tidak diperlukan - tidak digeser, tetap di sini sbg riwayat
      const pct = busbarProgressKode(checklist[kode], panel, kode)
      if (pct >= 100) continue
      if (!busbarMoves[row.id]) busbarMoves[row.id] = []
      busbarMoves[row.id].push({ fromDate: hariSumber, toDate: hariTarget, kode, pct, jejak: !!manualPinHariSumber[kode] || adaPengerjaan(row.id, 'BUSBAR', kode) })
    }
  }

  // ================= FASE 3: terapkan (atau simulasikan) =================
  let jumlahRowDiproses = 0
  const detailDryRun: any[] = []

  for (const [rowIdStr, dateOps] of Object.entries(rowOps)) {
    const rowId = Number(rowIdStr)
    const rowAsli = rawRows.find((r: any) => r.id === rowId)
    if (!rowAsli) continue

    const { data: freshRowNow } = dryRun ? { data: null } as any : await supabase.from('raw_schedule').select('schedule').eq('id', rowId).single()
    const scheduleTerkini = freshRowNow?.schedule || rowAsli.schedule || {}
    const scheduleBaru = { ...scheduleTerkini }
    const sebelumSnapshot: Record<string, any> = {}
    const sesudahSnapshot: Record<string, any> = {}

    Object.entries(dateOps).forEach(([tanggal, ops]) => {
      sebelumSnapshot[tanggal] = scheduleTerkini[tanggal] || []
      let entries = (scheduleTerkini[tanggal] || []).map((e: any) => ({ ...e, komponen: [...(e.komponen || [])], digeserKe: { ...(e.digeserKe || {}) } }))
      // PORSI QTY (30 Okt 2026, insiden "proses dobel"): pecahan qtyPerKomponen ikut dibawa ke tujuan & dibuang dari asal.
      // CERMIN aturan src/lib/jadwalPindah.ts (buangQty/gabungQty) - Edge Function tidak bisa import src, jaga tetap sama:
      // kode baru di tujuan -> porsi asal ikut (tanpa porsi = penuh); kode sudah ada & keduanya berporsi -> dijumlah;
      // salah satu penuh -> penuh. Dulu porsi hilang -> kode dianggap qty penuh, total terjadwal > qty panel.
      const tanpaQty = (e: any, kode: string) => {
        if (!e.qtyPerKomponen || !(kode in e.qtyPerKomponen)) return e
        const { [kode]: _q, ...sisa } = e.qtyPerKomponen
        if (Object.keys(sisa).length) return { ...e, qtyPerKomponen: sisa }
        const { qtyPerKomponen: _x, ...rest } = e
        return rest
      }
      ops.remove.forEach(({ wp, kode }) => {
        const idx = entries.findIndex((e: any) => e.wp === wp)
        if (idx === -1) return
        const { [kode]: _drop, ...restDigeserKe } = entries[idx].digeserKe
        entries[idx] = tanpaQty({ ...entries[idx], komponen: entries[idx].komponen.filter((k: string) => k !== kode), digeserKe: restDigeserKe }, kode)
      })
      ops.add.forEach(({ wp, kode, asalTanggal }) => {
        const porsi = (scheduleTerkini[asalTanggal] || []).find((e: any) => e.wp === wp)?.qtyPerKomponen?.[kode]
        const idx = entries.findIndex((e: any) => e.wp === wp)
        if (idx === -1) {
          entries.push({ wp, komponen: [kode], digeserKe: {}, carriedOverFrom: asalTanggal, ...(porsi != null ? { qtyPerKomponen: { [kode]: porsi } } : {}) })
        } else if (!entries[idx].komponen.includes(kode)) {
          const q = { ...(entries[idx].qtyPerKomponen || {}) }
          if (porsi != null) q[kode] = porsi; else delete q[kode]
          const { qtyPerKomponen: _lama, ...rest } = entries[idx]
          entries[idx] = { ...rest, komponen: [...entries[idx].komponen, kode], ...(Object.keys(q).length ? { qtyPerKomponen: q } : {}) }
        } else {
          const ada = entries[idx].qtyPerKomponen?.[kode]
          if (ada != null && porsi != null) entries[idx] = { ...entries[idx], qtyPerKomponen: { ...entries[idx].qtyPerKomponen, [kode]: ada + porsi } }
          else if (ada != null) entries[idx] = tanpaQty(entries[idx], kode)
        }
      })
      ops.jejak.forEach(({ wp, kode, tujuan }) => {
        const idx = entries.findIndex((e: any) => e.wp === wp)
        if (idx === -1) {
          // Tanggal ini belum punya entry WP itu sama sekali (kasus hop-cascading: kode "numpang
          // lewat" di tanggal yang gak pernah jadi tujuan literal) - bikin entry jejak baru.
          entries.push({ wp, komponen: [kode], digeserKe: { [kode]: tujuan } })
        } else {
          const komponen = entries[idx].komponen.includes(kode) ? entries[idx].komponen : [...entries[idx].komponen, kode]
          entries[idx] = { ...entries[idx], komponen, digeserKe: { ...entries[idx].digeserKe, [kode]: tujuan } }
        }
      })
      // Token wiring: tempelin balik ke entry yang punya kode asli tapi belum ada token-nya.
      entries = entries.map((e: any) => {
        const key = `${rowId}|${tanggal}|${e.wp}`
        const tokenSeharusnya = tokenCarry[key]
        const punyaRealKode = e.komponen.some((k: string) => !k.startsWith('__wiring_'))
        const punyaToken = e.komponen.some((k: string) => k.startsWith('__wiring_'))
        if (tokenSeharusnya && punyaRealKode && !punyaToken) return { ...e, komponen: [tokenSeharusnya, ...e.komponen] }
        return e
      })
      // Buang entry yang gak punya kode asli sama sekali lagi (termasuk sisa token doang).
      entries = entries.filter((e: any) => e.komponen.some((k: string) => !k.startsWith('__wiring_')))
      // Bersihin digeserKe kosong biar gak nyampah di JSON (opsional, cuma estetika data).
      entries = entries.map((e: any) => e.digeserKe && Object.keys(e.digeserKe).length === 0 ? (({ digeserKe, ...rest }) => rest)(e) : e)
      scheduleBaru[tanggal] = entries
      sesudahSnapshot[tanggal] = entries
    })

    if (dryRun) {
      detailDryRun.push({ rowId, proses: rowAsli.proses, panel: panelMap[String(rowAsli.panel_id)]?.nama, tipe: panelMap[String(rowAsli.panel_id)]?.tipe, tanggalTersentuh: Object.keys(dateOps), sebelum: sebelumSnapshot, sesudah: sesudahSnapshot })
    } else {
      await supabase.from('raw_schedule').update({ schedule: scheduleBaru }).eq('id', rowId)
    }
    jumlahRowDiproses++
    // Tanggal TUJUAN BARU tetap gak disentuh (planner tetap wajib rilis manual) - cuma tanggal
    // yang kode-nya dapat JEJAK yang renhar-nya dibersihkan, lihat FASE 3.5 di bawah.
  }

  // ================= FASE 3-BUSBAR: terapkan geseran busbar_schedule =================
  // jejak=true : kode TETAP di busbar_schedule[fromDate] + busbar_jejak[fromDate][kode]=toDate
  //              (pola drag manual confirmDragBusbar - histori "dikerjakan tapi belum kelar").
  // jejak=false: kode DIHAPUS dari busbar_schedule[fromDate], gak ninggalin jejak (pindah senyap).
  // Entri live selalu mendarat di busbar_schedule[toDate] (Set-dedup). Fresh-fetch per row biar
  // catch-up multi-hari lihat hasil hari sebelumnya (sama prinsip FASE 3).
  for (const [rowIdStr, moves] of Object.entries(busbarMoves)) {
    const rowId = Number(rowIdStr)
    const rowAsli = rawRows.find((r: any) => r.id === rowId)
    if (!rowAsli) continue
    const { data: freshBusbar } = dryRun ? { data: null } as any : await supabase.from('raw_schedule').select('busbar_schedule,busbar_jejak').eq('id', rowId).single()
    const bsTerkini: Record<string, string[]> = freshBusbar?.busbar_schedule || rowAsli.busbar_schedule || {}
    const bjTerkini: Record<string, Record<string, string>> = freshBusbar?.busbar_jejak || rowAsli.busbar_jejak || {}
    const bsBaru = { ...bsTerkini }
    const bjBaru = { ...bjTerkini }
    for (const { fromDate, toDate, kode, jejak } of moves) {
      if (jejak) {
        bjBaru[fromDate] = { ...(bjBaru[fromDate] || {}), [kode]: toDate }
      } else {
        bsBaru[fromDate] = (bsBaru[fromDate] || []).filter((k: string) => k !== kode)
      }
      const atTarget = bsBaru[toDate] || []
      if (!atTarget.includes(kode)) bsBaru[toDate] = [...atTarget, kode]
    }
    if (dryRun) {
      detailDryRun.push({ rowId, proses: 'BUSBAR', panel: panelMap[String(rowAsli.panel_id)]?.nama, tipe: panelMap[String(rowAsli.panel_id)]?.tipe, busbarMoves: moves, busbarScheduleSebelum: bsTerkini, busbarScheduleSesudah: bsBaru, busbarJejakSesudah: bjBaru })
    } else {
      await supabase.from('raw_schedule').update({ busbar_schedule: bsBaru, busbar_jejak: bjBaru }).eq('id', rowId)
    }
    jumlahRowDiproses++
    komponenLangsung += moves.length
  }

  // ================= FASE 3.5: bersihin renhar buat tanggal yang kode-nya dapat jejak =================
  // FIX gap "renhar nyangkut" (lihat PRINSIP ANTI-TABRAKAN #2) - kode yang dapat jejak (digeserKe)
  // di raw_schedule TAPI row renhar di tanggal itu masih nganggep kode itu released/aktif bikin
  // fitur lain yang scan raw_schedule (mis. notifikasi "operator selesai lebih cepat") dapat
  // tanggal yang gak sinkron sama tanggal rilis SEBENARNYA. Row renhar TETAP ada (histori valid),
  // cuma kode-nya dilepas dari komponen/komponen_released/pekerja_per_komponen.
  if (!dryRun) {
    const kodePerRenharKey: Record<string, Set<string>> = {} // `${rowId}|${tanggal}|${wp}` -> Set<kode>
    Object.entries(rowOps).forEach(([rowIdStr, dateOps]) => {
      Object.entries(dateOps).forEach(([tanggal, ops]) => {
        ops.jejak.forEach(({ wp, kode }) => {
          const key = `${rowIdStr}|${tanggal}|${wp}`
          if (!kodePerRenharKey[key]) kodePerRenharKey[key] = new Set()
          kodePerRenharKey[key].add(kode)
        })
      })
    })
    // BUSBAR: renhar-nya wp="BUSBAR", tanggal=fromDate - bersihin kode yang dapat JEJAK (bukan
    // yang pindah senyap - sama seperti ops.remove proses lain gak masuk sini), kode dilepas dari
    // komponen/komponen_released/pekerja_per_komponen.
    Object.entries(busbarMoves).forEach(([rowIdStr, moves]) => {
      moves.forEach(({ fromDate, kode, jejak }) => {
        if (!jejak) return
        const key = `${rowIdStr}|${fromDate}|BUSBAR`
        if (!kodePerRenharKey[key]) kodePerRenharKey[key] = new Set()
        kodePerRenharKey[key].add(kode)
      })
    })
    const renharKeys = Object.keys(kodePerRenharKey)
    if (renharKeys.length > 0) {
      const rowIdsTerpengaruh = [...new Set([...Object.keys(rowOps).map(Number), ...Object.keys(busbarMoves).map(Number)])]
      let renharRows: any[] = []
      let from = 0
      while (true) {
        const { data, error } = await supabase.from('renhar').select('id,raw_id,tanggal,wp,komponen,komponen_released,pekerja_per_komponen').in('raw_id', rowIdsTerpengaruh).range(from, from + 999)
        if (error) throw error
        renharRows = renharRows.concat(data ?? [])
        if (!data || data.length < 1000) break
        from += 1000
      }
      for (const rh of renharRows) {
        const key = `${rh.raw_id}|${rh.tanggal}|${rh.wp}`
        const kodeSet = kodePerRenharKey[key]
        if (!kodeSet) continue
        const komponenLama = rh.komponen || []
        if (!komponenLama.some((k: string) => kodeSet.has(k))) continue
        const komponenBaru = komponenLama.filter((k: string) => !kodeSet.has(k))
        const releasedBaru = (rh.komponen_released || []).filter((k: string) => !kodeSet.has(k))
        // (22 Okt 2026, aturan operator harian) pekerja_per_komponen TIDAK lagi dihapus: itu rencana planner hari itu
        // (riwayat); pembaca berangkat dari `komponen`, jadi entri kode yang digeser tidak tampil. Siapa yang mengerjakan
        // = timer (kode berjejak selalu punya timer di tanggal ini).
        const { error: rhErr } = await supabase.from('renhar').update({ komponen: komponenBaru, komponen_released: releasedBaru }).eq('id', rh.id)
        if (rhErr) console.error(`[auto-geser] gagal melepas kode dari renhar ${rh.id}:`, rhErr)
      }
    }
  }

  if (overbookWarnings.length > 0) console.warn(overbookWarnings.join('\n'))

  return { jumlahRowDiproses, komponenLangsung, komponenDidorong, overbookWarnings, overbookWiring, detail: detailDryRun, kodeTakValid }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }
  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const url = new URL(req.url)
    let dryRun = url.searchParams.get('dryRun') === '1' || url.searchParams.get('dryRun') === 'true'
    let triggeredBy: string | null = null
    try {
      const body = await req.json()
      if (!dryRun) dryRun = !!body?.dryRun
      triggeredBy = typeof body?.triggeredBy === 'string' && body.triggeredBy.trim() ? body.triggeredBy.trim() : null
    } catch { /* gak ada body / bukan JSON - trigger cron/tombol default tanpa body, abaikan */ }

    const wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000)
    const hariIniWib = wibNow.toISOString().slice(0, 10)

    // MODE DEBUG/BACKFILL SATU HARI SPESIFIK - dryRun WAJIB, gak pernah bisa dipakai buat nulis.
    const overrideSumber = dryRun ? url.searchParams.get('hariSumber') : null
    const overrideTarget = dryRun ? url.searchParams.get('hariTarget') : null
    if (overrideSumber && overrideTarget) {
      const ctx = await buildCtx(supabase)
      const hasil = await prosesSatuHari(supabase, overrideSumber, overrideTarget, true, ctx)
      return jsonResponse({ success: true, dryRun: true, mode: 'debug-satu-hari', hariSumber: overrideSumber, hariTarget: overrideTarget, ...hasil })
    }

    // MODE CATCH-UP - proses semua hari yang ketinggalan dari checkpoint terakhir sampai hari ini.
    const { data: lastRun } = await supabase.from('auto_geser_runs').select('hari_target').order('hari_target', { ascending: false }).limit(1).maybeSingle()
    let cursor: string = lastRun?.hari_target || addDaysStr(hariIniWib, -1)
    const hariMulai: string | null = cursor < hariIniWib ? cursor : null

    const ctx = await buildCtx(supabase)
    let jumlahHariDiproses = 0
    let jumlahRowDiprosesTotal = 0
    let komponenLangsungTotal = 0
    let komponenDidorongTotal = 0
    const perHari: { hariSumber: string; hariTarget: string; jumlahRowDiproses: number }[] = []
    const overbookWarningsTotal: string[] = []
    // Overbook WIRING (Opsi 1) - key tanggal|proses, entri TERAKHIR menang: sapu tanggal lampau bisa
    // proses hariTarget yang sama (hari ini) berkali-kali, yang terakhir = isi akhir paling lengkap.
    type OverbookWiring = { tanggal: string; proses: string; terisi: number; kapasitas: number | null; jumlahKode: number }
    const overbookWiringMap: Record<string, OverbookWiring> = {}
    const kodeTakValidTotal: any[] = []
    const catatOverbookWiring = (list: OverbookWiring[]) => list.forEach((o) => { overbookWiringMap[`${o.tanggal}|${o.proses}`] = o })

    while (cursor < hariIniWib && jumlahHariDiproses < MAX_CATCHUP_HARI) {
      const hSumber = cursor
      const hTarget = addDaysStr(cursor, 1)
      if (!dryRun) {
        const { error: claimErr } = await supabase.from('auto_geser_runs').insert({ hari_sumber: hSumber, hari_target: hTarget })
        if (claimErr) break // hari ini udah keklaim proses lain (race dgn invocation lain) - stop di sini, aman
      }
      const hasil = await prosesSatuHari(supabase, hSumber, hTarget, dryRun, ctx)
      perHari.push({ hariSumber: hSumber, hariTarget: hTarget, jumlahRowDiproses: hasil.jumlahRowDiproses })
      jumlahRowDiprosesTotal += hasil.jumlahRowDiproses
      komponenLangsungTotal += hasil.komponenLangsung
      komponenDidorongTotal += hasil.komponenDidorong
      kodeTakValidTotal.push(...hasil.kodeTakValid)
      overbookWarningsTotal.push(...hasil.overbookWarnings)
      catatOverbookWiring(hasil.overbookWiring)
      jumlahHariDiproses++
      cursor = hTarget
    }
    // SAPU TANGGAL LAMPAU (28 Sep 2026) - loop di atas cuma pernah baca SATU hariSumber per hari,
    // sekali seumur hidup (checkpoint auto_geser_runs). Kode aktif belum-100% yang ada di tanggal
    // yang SUDAH lewat checkpoint gak akan pernah dievaluasi lagi -> strand permanen. Terbukti ada
    // 30 kode begitu (investigasi 28 Sep): entri ditambah manual ke tanggal yang sudah diproses
    // (mis. Jambooland PASANG KOMPONEN FS.4-5: dibuat 16 Sep di tanggal 14 Sep), sisa kode versi
    // lama sebelum fix B1/B1-JAM. Di sini: tanggal < hariMulai yang masih punya kode begitu
    // diproses ulang ke hari ini lewat prosesSatuHari biasa (logika identik, jejak/pindah senyap
    // sama). HANYA jalan kalau invocation ini sendiri memproses >=1 hari baru - di mode tulis itu
    // berarti klaim auto_geser_runs-nya menang, jadi 2 klik bersamaan gak pernah nyapu dobel.
    let jumlahTanggalDisapu = 0
    if (jumlahHariDiproses > 0 && hariMulai) {
      const tanggalLampau = await cariTanggalTertinggal(supabase, hariMulai, ctx)
      for (const d of tanggalLampau) {
        const hasil = await prosesSatuHari(supabase, d, hariIniWib, dryRun, ctx)
        perHari.push({ hariSumber: d, hariTarget: hariIniWib, jumlahRowDiproses: hasil.jumlahRowDiproses })
        jumlahRowDiprosesTotal += hasil.jumlahRowDiproses
        komponenLangsungTotal += hasil.komponenLangsung
        komponenDidorongTotal += hasil.komponenDidorong
        kodeTakValidTotal.push(...hasil.kodeTakValid)
        overbookWarningsTotal.push(...hasil.overbookWarnings)
        catatOverbookWiring(hasil.overbookWiring)
        jumlahTanggalDisapu++
      }
    }
    const jumlahKomponenTotal = komponenLangsungTotal + komponenDidorongTotal

    if (!dryRun && triggeredBy && jumlahHariDiproses > 0) {
      await supabase.from('activity_log').insert({
        user_name: triggeredBy,
        action: 'TARIK MANUAL AUTO-GESER',
        description: `Tarik manual ${jumlahHariDiproses} hari (${hariMulai} s/d ${hariIniWib})${jumlahTanggalDisapu > 0 ? ` + sapu ${jumlahTanggalDisapu} tanggal lampau` : ''}, total ${jumlahKomponenTotal} komponen (${komponenLangsungTotal} langsung, ${komponenDidorongTotal} didorong kapasitas)`,
        module: 'rencana', halaman: 'Rencana Harian',
      })
    }
    // Warning cascading (kapasitas belum dikonfigurasi berturut-turut, lihat MAX_HARI_TANPA_KONFIG,
    // atau overbook mentok MAX_CASCADE_HARI) SEBELUMNYA cuma console.warn() + ikut di response JSON
    // yang gak pernah dibaca frontend (RencanaHarian.tsx tarikKeHariIni cuma baca success/jumlah*) -
    // jadi dulu gak pernah kelihatan sampai digali manual. Sekarang ditulis ke activity_log biar
    // langsung nongol di halaman yang udah dicek admin, gak nunggu 90 hari buat ketauan.
    if (!dryRun && overbookWarningsTotal.length > 0) {
      await supabase.from('activity_log').insert({
        user_name: triggeredBy || 'System',
        action: 'AUTO-GESER: PERLU REVIEW MANUAL',
        description: overbookWarningsTotal.join(' | '),
        module: 'rencana', halaman: 'Rencana Harian',
      })
    }

    if (!dryRun && kodeTakValidTotal.length > 0) {
      const teks = kodeTakValidTotal.map((k) => `${k.tindakan} ${k.panel} ${k.kode} ${k.proses} ${k.tanggal} ${k.wp} (${k.alasan})`).join(' | ')
      const { error: logErr } = await supabase.from('activity_log').insert({
        user_name: triggeredBy || 'System', action: 'AUTO-GESER: KODE TIDAK VALID', description: teks.slice(0, 4000),
        module: 'rencana', halaman: 'Rencana Harian',
      })
      if (logErr) console.error('Gagal tulis log KODE TIDAK VALID:', logErr)
    }

    // Log overbook WIRING (Opsi 1) - 1 baris activity_log per tanggal+proses, biar bisa ditelusuri
    // hari mana yang kelebihan beban orang sejak kapasitas gak lagi nahan penempatan WIRING.
    const overbookWiringList = Object.values(overbookWiringMap)
    if (!dryRun && overbookWiringList.length > 0) {
      const { error: logErr } = await supabase.from('activity_log').insert(overbookWiringList.map((o) => ({
        user_name: triggeredBy || 'System',
        action: 'AUTO-GESER: OVERBOOK WIRING',
        description: o.kapasitas === null
          ? `${o.proses} ${o.tanggal}: terisi ${o.terisi} orang (${o.jumlahKode} kode), kapasitas BELUM DIKONFIGURASI. Isi kapasitas & ratakan manual di Raw Schedule.`
          : `${o.proses} ${o.tanggal}: terisi ${o.terisi} orang (${o.jumlahKode} kode), kapasitas maks ${o.kapasitas} orang (lebih ${Math.round((o.terisi - o.kapasitas) * 10) / 10}). Ratakan manual di Raw Schedule.`,
        module: 'rencana', halaman: 'Rencana Harian',
      })))
      if (logErr) console.error('Gagal tulis log OVERBOOK WIRING:', logErr)
    }

    return jsonResponse({
      success: true, dryRun, mode: 'catchup',
      hariMulai, hariTargetAkhir: hariIniWib,
      jumlahHariDiproses, jumlahTanggalDisapu, jumlahRowDiprosesTotal,
      jumlahKomponenTotal, komponenLangsungTotal, komponenDidorongTotal,
      perHari, overbookWarnings: overbookWarningsTotal, overbookWiring: overbookWiringList, kodeTakValid: kodeTakValidTotal,
    })
  } catch (err: any) {
    return jsonResponse({ success: false, error: err?.message || String(err) }, 500)
  }
})
