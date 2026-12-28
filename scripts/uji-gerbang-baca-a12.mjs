// UJI GERBANG SISI BACA A1.2 + PERBAIKAN A1.3 (dev-only, tidak masuk bundel aplikasi). 24 Des 2026.
// Pakai: node scripts/uji-gerbang-baca-a12.mjs [basis]
//   basis (argumen / env UJI_BASIS) - DEFAULT = COMMIT INDUK dari perubahan yang diuji (A1.3, temuan regresi-penguji 1a):
//   src punya perubahan belum di-commit -> HEAD; src bersih -> HEAD~1 (induk commit terakhir). Basis dicetak di awal.
//   Contoh pembanding sebelum A1.2: node scripts/uji-gerbang-baca-a12.mjs 49031c1
// Tanpa jaringan, tanpa kunci: supabase di-stub. Membundel versi LAMA (git archive basis) & BARU (working tree) dgn esbuild,
// lalu memberi keduanya data tiruan yang SAMA (di memori, bukan DB):
//   A. peta pengecualian KOSONG (= tabel panel_komponen_status kosong, keadaan produksi) -> keluaran IDENTIK lama vs baru:
//      saringKomponenRelevan, rencanakanTempel (termasuk BUSBAR), statusTambahKomponen, jadwalLanjutanWiring, kodeJadwalAktif,
//      rencanakanPindahAccordion (WP & header BUSBAR), generator FCS (MemoryDb, view tanda kosong), dan isi useMemo Rencana Harian
//      (allTasks, taskCountByDay) & Kartu Hari (dateTasks) yang DIAMBIL APA ADANYA dari berkas tiap versi (K5/K6);
//      saringEntriDikecualikan mengembalikan array yang SAMA (referensi).
//   B. peta berisi (WIRING CONTROL '*', BUSBAR per kode, BUSBAR '*') -> tiap fungsi menyaring dgn benar; panel/proses
//      tanpa tanda tetap identik dgn versi lama.
//   D. (A1.4) generator diperluas: BUSBAR, QC TEST, PACKING, NAMEPLATE/YELLOWMARK, kapasitas non-default, kodeFilter, hanyaProsesBaru, template.
//   E. (A1.4) sinkron qty: tanda dibaca sekali di awal; gagal = berhenti tanpa tulisan. F. (A1.4) Pindahin: saringan & bug sel A -> sel B.
//   E2/F2. (A1.5) qty turun/jadi 0 jalan walau tanda gagal (lengkapi dilewati + log); naik/dari 0/campuran berhenti tanpa tulis;
//      pilihan Pindahin direset saat modal dibuka utk sel lain.
//   G. (A1.7) workOrderService.saveWOWithSplit/savePanels selalu { peringatanJadwal }: Edit WO normal, WO kosong dipertahankan
//      (dokumen gambar / permintaan), WO kosong dihapus, ganti tipe (tanda gagal/terbaca, menambah kode).
//   C. (A1.3) K1 generator membaca ulang tanda (peta global basi tidak dipakai; gagal baca = berhenti tanpa tulis);
//      K2 tempel/pindah ke panel yang datanya tidak termuat; K4 header BUSBAR/chip WP accordion tidak memindah kode bertanda.
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(AKAR, 'node_modules', '.cache', 'uji-gerbang-baca-a12')
let gagal = 0, lulus = 0
const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; if (gagal <= 40) console.log('  GAGAL:', pesan) } }
const j = (x) => JSON.stringify(x)
const sama = (a, b, pesan) => cek(j(a) === j(b), `${pesan}: ${j(a)?.slice(0, 300)} != ${j(b)?.slice(0, 300)}`)

const adaUbahanSrc = execSync('git status --porcelain -- src', { cwd: AKAR }).toString().trim() !== ''
const basis = process.argv[2] || process.env.UJI_BASIS || (adaUbahanSrc ? 'HEAD' : 'HEAD~1')
console.log(`basis pembanding (versi LAMA): ${basis} = ${execSync(`git rev-parse --short ${basis}`, { cwd: AKAR }).toString().trim()}${process.argv[2] || process.env.UJI_BASIS ? '' : adaUbahanSrc ? ' (src belum di-commit -> induk = HEAD)' : ' (src bersih -> induk commit terakhir)'}`)
const LAMA = path.join(CACHE, 'lama')
fs.rmSync(LAMA, { recursive: true, force: true }); fs.mkdirSync(LAMA, { recursive: true })
execSync(`git archive --format=tar ${basis} src | tar -x -C "${LAMA.replace(/\\/g, '/')}"`, { cwd: AKAR, shell: 'bash' })

const stubSupabase = {
  name: 'stub-supabase',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, (a) => !a.path.startsWith('@') ? { path: 'stub', namespace: 'stub' } : undefined)
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'const db = new Proxy({}, { get: (_, k) => { const d = globalThis.__ujiDb; if (!d) throw new Error("stub supabase: tidak ada db uji"); const v = d[k]; return typeof v === "function" ? v.bind(d) : v } }); export const supabase = db; export const supabaseRead = db; export const supabaseUrl = "http://uji.invalid"; export const supabaseAnonKey = "uji-tiruan"; export default db', loader: 'js' }))
  },
}
const EKSPOR = [
  "export { saringKomponenRelevan, alasanKomponenDilewati } from './src/lib/relevansiJadwal.ts'",
  "export { rencanakanTempel } from './src/lib/tempelJadwal.ts'",
  "export { statusTambahKomponen } from './src/lib/tambahKomponen.ts'",
  "export { jadwalLanjutanWiring, entriesTanpaSelesai } from './src/lib/isiSelJadwal.ts'",
  "export { kodeJadwalAktif } from './src/lib/kodeJadwalAktif.ts'",
  "export { setGlobalProsesRelevan } from './src/lib/globalState.ts'",
  "export { bangunPetaDikecualikan, setPetaDikecualikanGlobal, petaDikecualikanGlobal } from './src/lib/kodeDikecualikan.ts'",
  "export { susunPivot } from './src/lib/rawPivot.ts'",
  "export { rencanakanPindahAccordion } from './src/lib/pindahAccordion.ts'",
  "export { buatFcsService } from './src/services/fcsService.ts'",
  "export { MemoryDb } from './src/lib/sandbox/memoryDb.ts'",
  "export { rawScheduleService } from './src/services/rawScheduleService.ts'",
  "export { lepasDariAsal, taruhDiTujuan } from './src/lib/jadwalPindah.ts'",
]
// (A1.3, K5/K6) isi useMemo komponen diambil APA ADANYA dari berkas versi itu (tanpa refactor komponen) lalu dibungkus fungsi.
function ambilMemo(teks, awal, akhir, berkas) {
  const i = teks.indexOf(awal); if (i < 0) throw new Error(`${berkas}: penanda awal tidak ketemu: ${awal}`)
  const sisa = teks.slice(i + awal.length), m = sisa.match(akhir); if (!m) throw new Error(`${berkas}: penanda akhir tidak ketemu: ${akhir}`)
  return sisa.slice(0, m.index)
}
function modulKomponen(dir) {
  const rh = fs.readFileSync(path.join(dir, 'src/components/RencanaHarian.tsx'), 'utf8').split('\r\n').join('\n')
  const kh = fs.readFileSync(path.join(dir, 'src/components/KartuHari.tsx'), 'utf8').split('\r\n').join('\n')
  const tugas = ambilMemo(rh, 'const allTasks=useMemo(()=>{', /\n {2}\},\[rawData,selDate,allPanelsFlat,wiringHariKerjaMap[^\]]*\]\);/, 'RencanaHarian allTasks')
  const hitung = ambilMemo(rh, 'const taskCountByDay=useMemo(()=>{', /\n {2}\},\[days,rawData[^\]]*\]\);/, 'RencanaHarian taskCountByDay')
  const kartu = ambilMemo(kh, 'const dateTasks=useMemo(()=>{', /\n {2}\},\[rawData,selDate[^\]]*\]\);/, 'KartuHari dateTasks')
  return [
    "import { PROSES_ORANG_RAW_GLOBAL } from './src/constants/panelTypes.ts'",
    "import { hitungProyeksiWiring } from './src/services/fcsService.ts'",
    "import { selesaiSebelumTanggal } from './src/lib/kodeJadwalAktif.ts'",
    "import * as KD from './src/lib/kodeDikecualikan.ts'",
    'const daftarBusbarAktif: any = (KD as any).daftarBusbarAktif, saringEntriDikecualikan: any = (KD as any).saringEntriDikecualikan, kodeDikecualikan: any = (KD as any).kodeDikecualikan',
    'export function rhTugas(rawData: any[], selDate: string, allPanelsFlat: any[], wiringHariKerjaMap: any, versiDikecualikan: number): any {' + tugas + '\n}',
    'export function rhHitung(days: string[], rawData: any[], versiDikecualikan: number): any {' + hitung + '\n}',
    'export function khTugas(rawData: any[], selDate: string, versiDikecualikan: number): any { const PROSES_MARKER_ONLY = ["QC TEST", "PACKING"];' + kartu + '\n}',
  ]
}
async function bundel(dir, nama, tambahan = []) {
  const keluar = path.join(CACHE, nama + '.mjs')
  await build({
    stdin: { contents: [...EKSPOR, ...modulKomponen(dir), ...tambahan].join('\n'), resolveDir: dir, loader: 'ts' },
    bundle: true, format: 'esm', platform: 'node', outfile: keluar, logLevel: 'error', plugins: [stubSupabase],
    define: { 'import.meta.env': '{}' },
  })
  return import(pathToFileURL(keluar).href + '?v=' + Date.now())
}
const L = await bundel(LAMA, 'lama')
const B = await bundel(AKAR, 'baru', [
  "export { saringEntriDikecualikan } from './src/lib/kodeDikecualikan.ts'",
  "export { alasanTaruhKomponen } from './src/lib/relevansiJadwal.ts'",
  "export { PESAN_GAGAL_MUAT_TANDA } from './src/services/fcsService.ts'",
  "export { saringPilihanPindah, pesanPilihanDilepas, pilihanPerluDireset } from './src/lib/jadwalPindah.ts'",
  "export { pesanLengkapiDilewati, pesanSinkronTandaBerhenti } from './src/services/rawScheduleService.ts'",
  "export { workOrderService } from './src/services/workOrderService.ts'",
])

// ── data tiruan ──
let benih = 20261224
const acak = () => { benih = (benih * 1103515245 + 12345) % 2147483648; return benih / 2147483648 }
const pilih = (arr) => arr[Math.floor(acak() * arr.length)]
const HARI = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-26', '2026-12-28']
const HARI_INI = '2026-12-24'
const KODE = ['FS.1', 'FS.2', 'FS.3', 'Groundplate', 'Pintu', 'Box Control']
const BB = ['H-BUS', 'LINE', 'INCOMING', 'OUTGOING', 'NETRAL', 'GROUND']
const PROSES = ['POTONG', 'STEL', 'WIRING CONTROL', 'WIRING POWER', 'BUSBAR', 'PASANG KOMPONEN']
const TIPE = ['FS', 'WM_MS']
// relevansi termuat: sebagian kode punya mapping (sebagian relevan), sebagian tanpa mapping (cadangan)
const relevan = new Set(), punya = new Set()
for (const t of TIPE) for (const k of KODE.slice(0, 4)) { punya.add(k + '|' + t); for (const p of PROSES) if (acak() < 0.6) relevan.add(k + '|' + t + '|' + p) }
L.setGlobalProsesRelevan(relevan, punya); B.setGlobalProsesRelevan(relevan, punya)

function panelAcak(id) {
  const checklist = {}
  for (const k of [...KODE, ...BB]) {
    if (acak() < 0.15) continue
    const progress = {}, progressByDate = {}
    for (const p of PROSES) { const v = pilih([0, 0, 25, 50, 100]); if (v) { progress[p] = v; progressByDate[p] = { [pilih(HARI)]: v } } }
    checklist[k] = { qty: pilih([0, 1, 1, 2, 3]), progress, progressByDate }
  }
  return { id, tipe: pilih(TIPE), checklist }
}
function entriAcak() {
  const n = 1 + Math.floor(acak() * 3), komponen = []
  for (let i = 0; i < n; i++) komponen.push(pilih(KODE))
  if (acak() < 0.3) komponen.push('__wiring_MEDIUM')
  const e = { wp: pilih(['WP1', 'WP2', 'WP3']), komponen: [...new Set(komponen)] }
  if (acak() < 0.2) e.digeserKe = { [komponen[0]]: pilih(HARI) }
  if (acak() < 0.2) e.carriedOverFrom = pilih(HARI)
  return e
}
function barisAcak(id, panel, proses) {
  const schedule = {}, busbar_schedule = {}
  for (const d of HARI) {
    if (acak() < 0.5) schedule[d] = Array.from({ length: 1 + Math.floor(acak() * 2) }, entriAcak)
    if (proses === 'BUSBAR' && acak() < 0.5) busbar_schedule[d] = [...new Set([pilih(BB), pilih(BB)])]
  }
  return { id, panel_id: panel.id, panel: 'P' + panel.id, proses, schedule, busbar_schedule, bobot_komponen: {} }
}
const panels = Array.from({ length: 40 }, (_, i) => panelAcak(1000 + i))
// panel bertanda (dipakai skenario B): 1000 WIRING CONTROL '*', 1001 BUSBAR LINE+NETRAL, 1002 BUSBAR '*'
const DITANDAI = [
  { panel_id: 1000, kode_komponen: '*', proses: 'WIRING CONTROL' },
  { panel_id: 1001, kode_komponen: 'LINE', proses: 'BUSBAR' }, { panel_id: 1001, kode_komponen: 'NETRAL', proses: 'BUSBAR' },
  { panel_id: 1002, kode_komponen: '*', proses: 'BUSBAR' },
  { panel_id: 1003, kode_komponen: '*', proses: 'POTONG' }, // '*' utk proses di luar daftar -> DIABAIKAN (lapis ketiga)
]
const rawData = []
let rid = 1
for (const p of panels) for (const pr of PROSES) rawData.push(barisAcak(rid++, p, pr))
const panelById = (id) => panels.find((p) => p.id === Number(id))
const ctxTempel = { rawData, panelById, tanggalKeIdx: (d) => HARI.indexOf(d), idxKeTanggal: (i) => HARI[i], totalKolom: HARI.length }

function jalankanSemua(M, opsiPanel = () => true) {
  const out = []
  for (const r of rawData) {
    const p = panelById(r.panel_id)
    if (!opsiPanel(p.id, r.proses)) continue
    for (const [d, es] of Object.entries(r.schedule)) {
      out.push(['saring', r.id, d, M.saringKomponenRelevan(es, p, r.proses)])
      out.push(['saringIzin', r.id, d, M.saringKomponenRelevan(es, p, r.proses, { izinkanTidakRelevan: true })])
      for (const e of es) for (const k of e.komponen) out.push(['aktif', r.id, d, k, M.kodeJadwalAktif(e, k, p.checklist, r.proses, p.id)])
    }
    for (const d of HARI) for (const wp of ['WP1', 'WP2']) for (const k of KODE) out.push(['tambah', r.id, d, wp, k, M.statusTambahKomponen(r, p, d, wp, k, HARI_INI)])
    out.push(['lanjutan', r.id, M.jadwalLanjutanWiring(r, p, {})])
  }
  return out
}
function tempelSemua(M, opsiTarget = () => true) {
  const out = []
  for (let i = 0; i < rawData.length; i += 3) {
    const src = rawData[i], d = HARI[1]
    const sel = [{ rawId: src.id, date: d, entries: src.schedule[d] || [], busbar: src.busbar_schedule[d] || [] }]
    const target = rawData[(i * 7 + 5) % rawData.length]
    if (!opsiTarget(target)) continue
    out.push(['tempel', i, M.rencanakanTempel(sel, target.id, HARI[2], ctxTempel, { nowIso: '2026-12-24T01:00:00.000Z' })])
    out.push(['tempelTanpaSaring', i, M.rencanakanTempel(sel, target.id, HARI[2], ctxTempel, { nowIso: '2026-12-24T01:00:00.000Z', tanpaSaring: true })])
  }
  return out
}

// ── A. peta KOSONG: identik lama vs baru ──
console.log('A. peta kosong (tabel kosong) - keluaran identik lama vs baru')
B.setPetaDikecualikanGlobal(new Map())
{
  const a = jalankanSemua(L), b = jalankanSemua(B)
  cek(a.length === b.length && a.length > 1000, `jumlah keluaran ${a.length} vs ${b.length}`)
  for (let i = 0; i < a.length; i++) sama(a[i], b[i], 'A ' + j(a[i]).slice(0, 60))
  const ta = tempelSemua(L), tb = tempelSemua(B)
  for (let i = 0; i < ta.length; i++) sama(ta[i], tb[i], 'A tempel ' + i)
  for (const r of rawData) for (const es of Object.values(r.schedule)) cek(B.saringEntriDikecualikan(es, r.panel_id, r.proses) === es, 'A saringEntri referensi sama')
  for (const r of rawData) for (const p of [panelById(r.panel_id)]) for (const k of KODE)
    cek(B.alasanTaruhKomponen(k, p, r.proses) === B.alasanKomponenDilewati(k, p, r.proses), 'A alasanTaruh = dasar')
}

// ── B. peta berisi ──
console.log('B. peta berisi - saringan benar; panel/proses tanpa tanda identik')
B.setPetaDikecualikanGlobal(B.bangunPetaDikecualikan(DITANDAI))
const bertanda = (pid, pr) => (pid === 1000 && pr === 'WIRING CONTROL') || ((pid === 1001 || pid === 1002) && pr === 'BUSBAR')
{
  // B1 tanpa tanda -> identik dgn lama
  const a = jalankanSemua(L, (pid, pr) => !bertanda(pid, pr)), b = jalankanSemua(B, (pid, pr) => !bertanda(pid, pr))
  cek(a.length === b.length, 'B1 jumlah sama')
  for (let i = 0; i < a.length; i++) sama(a[i], b[i], 'B1 ' + j(a[i]).slice(0, 60))
  const tgtTak = (t) => !bertanda(Number(t.panel_id), t.proses)
  const ta = tempelSemua(L, tgtTak), tb = tempelSemua(B, tgtTak)
  for (let i = 0; i < ta.length; i++) sama(ta[i], tb[i], 'B1 tempel ' + i)
  // POTONG '*' (di luar daftar) diabaikan
  const p1003 = panelById(1003)
  for (const r of rawData.filter((x) => x.panel_id === 1003 && x.proses === 'POTONG'))
    for (const es of Object.values(r.schedule)) cek(B.saringEntriDikecualikan(es, 1003, 'POTONG') === es, 'B1 POTONG * diabaikan')
  cek(B.alasanTaruhKomponen('FS.1', p1003, 'POTONG') === B.alasanKomponenDilewati('FS.1', p1003, 'POTONG'), 'B1 POTONG * diabaikan (alasan)')
}
{
  // B2 WIRING CONTROL '*' panel 1000
  const p = panelById(1000), r = rawData.find((x) => x.panel_id === 1000 && x.proses === 'WIRING CONTROL')
  const es = [{ wp: 'WP1', komponen: ['FS.1', '__wiring_MEDIUM'] }, { wp: 'WP2', komponen: ['FS.2'] }]
  sama(B.saringEntriDikecualikan(es, 1000, 'WIRING CONTROL'), [], 'B2 saringEntri WC * -> []')
  cek(B.saringEntriDikecualikan(es, 1000, 'WIRING POWER') === es, 'B2 WIRING POWER panel sama tidak tersentuh')
  for (const k of KODE) cek(B.alasanTaruhKomponen(k, p, 'WIRING CONTROL') === 'tidak_diperlukan', 'B2 alasan ' + k)
  cek(B.alasanTaruhKomponen('__wiring_MEDIUM', p, 'WIRING CONTROL') === null, 'B2 token tidak disaring')
  const h = B.saringKomponenRelevan(es, p, 'WIRING CONTROL', { izinkanTidakRelevan: true })
  sama(h.entri, [], 'B2 "Tambahkan juga" tidak meloloskan tidak_diperlukan')
  cek(h.dilewati.length === 2 && h.dilewati.every((d) => d.alasan === 'tidak_diperlukan'), 'B2 dilewati diberitahukan ' + j(h.dilewati))
  for (const d of HARI) for (const k of KODE) {
    const st = B.statusTambahKomponen(r, p, d, 'WP1', k, HARI_INI)
    const terjadwal = (r.schedule[d] || []).some((e) => e.wp === 'WP1' && e.komponen.includes(k))
    const qty0 = !((p.checklist[k]?.qty || 0) > 0)
    cek(terjadwal ? st.jenis === 'terjadwal' : qty0 ? st.jenis === 'qty0' : (st.jenis === 'dilewati' && st.alasan === 'tidak_diperlukan'), `B2 tambah ${d} ${k} ${j(st)}`)
  }
  sama(B.jadwalLanjutanWiring(r, p, {}), {}, 'B2 jadwal lanjutan WC * kosong')
  for (const e of Object.values(r.schedule).flat()) for (const k of e.komponen) cek(!B.kodeJadwalAktif(e, k, p.checklist, 'WIRING CONTROL', 1000), 'B2 kodeJadwalAktif false')
  // tempel ke baris WC panel 1000: entri dibuang & dilewati
  const src = rawData.find((x) => x.proses === 'WIRING CONTROL' && x.panel_id !== 1000 && Object.keys(x.schedule).length)
  const d0 = Object.keys(src.schedule)[0]
  const hasil = B.rencanakanTempel([{ rawId: src.id, date: d0, entries: src.schedule[d0], busbar: [] }], r.id, d0, ctxTempel, { tanpaSaring: true })
  cek(!hasil.batch[r.id], 'B2 tempel ke WC * tidak menulis apa pun ' + j(hasil.batch[r.id])?.slice(0, 120))
  cek(hasil.dilewati.length > 0 && hasil.dilewati.every((x) => x.alasan === 'tidak_diperlukan'), 'B2 tempel dilewati')
}
{
  // B3 BUSBAR per kode (1001) & '*' (1002) - tempel busbar
  const rb1 = rawData.find((x) => x.panel_id === 1001 && x.proses === 'BUSBAR'), rb2 = rawData.find((x) => x.panel_id === 1002 && x.proses === 'BUSBAR')
  const src = rawData.find((x) => x.proses === 'BUSBAR' && x.panel_id > 1003)
  const sel = [{ rawId: src.id, date: HARI[0], entries: [], busbar: ['H-BUS', 'LINE', 'NETRAL', 'GROUND'] }]
  const h1 = B.rencanakanTempel(sel, rb1.id, HARI[0], ctxTempel)
  const isi1 = h1.batch[rb1.id]?.busbar_schedule?.[HARI[0]] || rb1.busbar_schedule[HARI[0]] || []
  cek(!isi1.includes('LINE') || (rb1.busbar_schedule[HARI[0]] || []).includes('LINE'), 'B3 LINE tidak DITAMBAHKAN ke 1001 ' + j(isi1))
  cek(isi1.includes('H-BUS') && isi1.includes('GROUND'), 'B3 kode lain tetap ditempel ' + j(isi1))
  sama(h1.dilewati.map((x) => x.kode).sort(), ['LINE', 'NETRAL'], 'B3 dilewati LINE,NETRAL')
  const h2 = B.rencanakanTempel(sel, rb2.id, HARI[0], ctxTempel, { tanpaSaring: true })
  cek(!h2.batch[rb2.id] || j(h2.batch[rb2.id].busbar_schedule) === j(rb2.busbar_schedule), 'B3 BUSBAR * tidak ditambah apa pun')
  cek(h2.dilewati.length === 4, 'B3 BUSBAR * 4 dilewati')
  const es = [{ wp: 'BUSBAR', komponen: ['LINE', 'GROUND'] }, { wp: 'BUSBAR', komponen: ['NETRAL'] }]
  sama(B.saringEntriDikecualikan(es, 1001, 'BUSBAR'), [{ wp: 'BUSBAR', komponen: ['GROUND'] }], 'B3 saringEntri per kode')
  const esTok = [{ wp: 'X', komponen: ['__wiring_MEDIUM'] }]
  cek(B.saringEntriDikecualikan(esTok, 1001, 'BUSBAR') === esTok, 'B3 entri token saja tidak tersentuh')
}

// ── K5/K6: isi useMemo Rencana Harian & Kartu Hari (diambil apa adanya dari berkas) ──
const tugasSemua = (M, rows) => HARI.map((d) => [d, M.rhTugas(rows, d, panels, {}, 0), M.khTugas(rows, d, 0)]).concat([['hitung', M.rhHitung(HARI, rows, 0)]])
// data K5 (entri wp "BUSBAR" di schedule baris BUSBAR + busbar_schedule) & K6 (WIRING: beberapa entri WP sama, proyeksi lanjutan)
const rawK = rawData.map((r) => r.proses === 'BUSBAR' && r.panel_id % 3 === 0 ? { ...r, schedule: { ...r.schedule, [HARI[2]]: [{ wp: 'BUSBAR', komponen: ['LINE', 'GROUND'] }] } } : r)
  .map((r) => r.proses === 'WIRING CONTROL' && r.panel_id % 4 === 0 ? { ...r, schedule: { ...r.schedule, [HARI[1]]: [{ wp: 'WP1', komponen: ['FS.1'] }, { wp: 'WP1', komponen: ['FS.2', '__wiring_HARD'] }] } } : r)
console.log('K5/K6. Rencana Harian (allTasks, taskCountByDay) & Kartu Hari (dateTasks) - peta kosong identik lama vs baru')
B.setPetaDikecualikanGlobal(new Map())
{
  const a = tugasSemua(L, rawK), b = tugasSemua(B, rawK)
  const n = a.reduce((s, x) => s + (Array.isArray(x[1]) ? x[1].length : 0), 0)
  cek(n > 100, 'K5/K6 data cukup (tugas ' + n + ')')
  cek(a.some((x) => Array.isArray(x[1]) && x[1].some((t) => t.isBusbar)) && a.some((x) => Array.isArray(x[1]) && x[1].some((t) => t.carriedOverFrom && /WIRING/.test(t.proses))), 'K5/K6 data memuat tugas BUSBAR & proyeksi WIRING')
  for (let i = 0; i < a.length; i++) sama(a[i], b[i], 'K5/K6 peta kosong ' + a[i][0])
}
{
  B.setPetaDikecualikanGlobal(B.bangunPetaDikecualikan(DITANDAI))
  const tanpaTanda = rawK.filter((r) => !bertanda(Number(r.panel_id), r.proses))
  const a = tugasSemua(L, tanpaTanda), b = tugasSemua(B, tanpaTanda)
  for (let i = 0; i < a.length; i++) sama(a[i], b[i], 'K5/K6 peta berisi, baris tanpa tanda ' + a[i][0])
  // baris bertanda: tidak ada tugas utk kode bertanda (WIRING CONTROL 1000 '*', BUSBAR 1001 LINE/NETRAL, BUSBAR 1002 '*')
  for (const d of HARI) {
    const t = B.rhTugas(rawK, d, panels, {}, 0), k = B.khTugas(rawK, d, 0)
    for (const x of [...t, ...k]) {
      const pid = Number(x.panelId)
      cek(!(pid === 1000 && x.proses === 'WIRING CONTROL'), 'K5/K6 WC * 1000 tidak jadi tugas ' + d)
      cek(!(pid === 1002 && x.proses === 'BUSBAR'), 'K5/K6 BUSBAR * 1002 tidak jadi tugas ' + d)
      if (pid === 1001 && x.proses === 'BUSBAR') cek(!x.komponen.includes('LINE') && !x.komponen.includes('NETRAL'), 'K5/K6 1001 tanpa LINE/NETRAL ' + j(x.komponen))
    }
  }
  B.setPetaDikecualikanGlobal(new Map())
}

// ── C. A1.3: K1 generator, K2 panel tidak termuat, K4 header BUSBAR / chip WP accordion ──
console.log('C. A1.3 - K1 generator baca ulang tanda (fail-closed), K2, K4')
const KODE_G = ['FS.1', 'FS.2', 'Pintu', 'Box Control']
const PROSES_G = ['POTONG', 'STEL', 'WIRING CONTROL', 'WIRING POWER']
function dbGen(M, view) {
  const pnl = [1, 2, 3].map((i) => ({ id: i, wo_id: 10, nama: 'G' + i, tipe: 'FS', checklist: Object.fromEntries(KODE_G.map((k, n) => [k, { qty: 1 + ((i + n) % 2), progress: {} }])) }))
  const bom = KODE_G.map((k, i) => ({ id: i + 1, tipe_panel: 'FS', kode_komponen: k, wp: i < 2 ? 'WP1' : 'WP2', nama: k }))
  const rel = []; let id = 1
  for (const k of KODE_G) for (const p of PROSES_G) if (!(k === 'Pintu' && p === 'STEL')) rel.push({ id: id++, kode_komponen: k, tipe_panel: 'FS', jenis_pekerjaan: p })
  const pt = []; id = 1
  // process time sengaja kosong: jalur kapasitas default (data tiruan dgn menit/pcs memenuhi kapasitas -> count 0, uji tidak bermakna)
  const raw = [{ id: 900, wo_id: 10, panel_id: 3, panel: 'G3', proses: 'POTONG', schedule: { '2026-12-28': [{ wp: 'WP1', komponen: ['FS.1'] }] }, busbar_schedule: {} }]
  return new M.MemoryDb({ work_orders: [{ id: 10, wo: 'W10', proyek: 'UJI', target: '2027-01-30' }], panels: pnl, raw_schedule: raw, bom_master: bom, bom_proses_relevan: rel,
    fcs_process_time: pt, fcs_kapasitas_override: [], fcs_timer_kerja: [], activity_log: [], template_jadwal_wp: [], ...(view ? { v_komponen_dikecualikan_aktif: view } : {}) })
}
const normalRaw = (db) => db.baris('raw_schedule').map((r) => ({ p: r.panel_id, pr: r.proses, s: JSON.parse(JSON.stringify(r.schedule || {}, (k, v) => (k === 'createdAt' ? undefined : v))), b: r.busbar_schedule || {} }))
  .sort((a, b) => a.p - b.p || a.pr.localeCompare(b.pr))
async function jalanGen(M, view) {
  const db = dbGen(M, view)
  const logLama = console.log; console.log = () => {}
  const r = await M.buatFcsService(db, { insert: async () => ({ success: true }) }).generateAndSaveToRawSchedule(10, '2026-12-28', '__force__uji', [1, 2, 3])
  console.log = logLama
  return { r, raw: normalRaw(db), db }
}
const VIEW_G = [{ status_id: 1, panel_id: 1, kode_komponen: '*', proses: 'WIRING CONTROL', status: 'tidak_diperlukan' }, { status_id: 2, panel_id: 2, kode_komponen: '*', proses: 'WIRING POWER', status: 'tidak_dipakai' }]
{
  // K1a: view tanda KOSONG -> generator identik dgn versi lama (yang tidak membaca tanda)
  const lama = await jalanGen(L, []), baru = await jalanGen(B, [])
  cek(lama.r.success && baru.r.success && lama.r.count > 0, 'K1a generator jalan ' + j(lama.r) + ' ' + j(baru.r))
  sama(baru.r, lama.r, 'K1a hasil generator')
  sama(baru.raw, lama.raw, 'K1a raw_schedule hasil generator identik')
  // K1b: view tidak bisa dibaca -> BERHENTI, tanpa tulis apa pun
  const errLama = console.error; console.error = () => {}
  const gagalBaca = await jalanGen(B, undefined)
  console.error = errLama
  cek(!gagalBaca.r.success && gagalBaca.r.error === B.PESAN_GAGAL_MUAT_TANDA, 'K1b berhenti dgn pesan ' + j(gagalBaca.r))
  sama(gagalBaca.raw, normalRaw(dbGen(B, undefined)), 'K1b raw_schedule tidak berubah')
  cek(gagalBaca.db.baris('activity_log').length === 0, 'K1b tanpa activity_log')
  // K1c: peta GLOBAL basi (kosong) tetapi tanda ada di DB -> generator memakai bacaan baru; peta global tidak diubah
  B.setPetaDikecualikanGlobal(new Map())
  const globalSebelum = B.petaDikecualikanGlobal()
  const tg = await jalanGen(B, VIEW_G)
  cek(tg.r.success, 'K1c generator jalan ' + j(tg.r))
  cek(B.petaDikecualikanGlobal() === globalSebelum && globalSebelum.size === 0, 'K1c peta global tidak diubah')
  const isi = (p, pr) => Object.values(tg.raw.find((x) => x.p === p && x.pr === pr)?.s || {}).flat().flatMap((e) => e.komponen || [])
  cek(isi(1, 'WIRING CONTROL').length === 0, 'K1c panel 1 WIRING CONTROL * tidak dijadwalkan ' + j(isi(1, 'WIRING CONTROL')))
  cek(isi(1, 'WIRING POWER').length > 0, 'K1c panel 1 WIRING POWER tetap dijadwalkan (estafet OK)')
  cek(isi(2, 'WIRING POWER').length === 0 && isi(2, 'WIRING CONTROL').length > 0, 'K1c panel 2 hanya WIRING POWER yang tidak dijadwalkan')
  sama(tg.raw.filter((x) => !/WIRING/.test(x.pr) || x.p === 3), lama.raw.filter((x) => !/WIRING/.test(x.pr) || x.p === 3), 'K1c proses lain & panel tanpa tanda identik dgn lama')
}
{
  // K2: tempel ke baris WC panel 1000 ('*') saat data panel TIDAK termuat (panelById -> undefined)
  B.setPetaDikecualikanGlobal(B.bangunPetaDikecualikan(DITANDAI))
  const r = rawData.find((x) => x.panel_id === 1000 && x.proses === 'WIRING CONTROL')
  const src = rawData.find((x) => x.proses === 'WIRING CONTROL' && x.panel_id !== 1000 && Object.keys(x.schedule).length)
  const d0 = Object.keys(src.schedule)[0]
  const ctxTak = { ...ctxTempel, panelById: (id) => (Number(id) === 1000 ? undefined : panelById(id)) }
  const h = B.rencanakanTempel([{ rawId: src.id, date: d0, entries: src.schedule[d0], busbar: [] }], r.id, d0, ctxTak, { tanpaSaring: true })
  cek(!h.batch[r.id], 'K2 tempel ke WC * (panel tak termuat) tidak menulis ' + j(h.batch[r.id])?.slice(0, 120))
  cek(h.dilewati.length > 0 && h.dilewati.every((x) => x.alasan === 'tidak_diperlukan'), 'K2 tempel dilewati tidak_diperlukan')
  // tanpa tanda + panel tak termuat -> identik dgn lama
  B.setPetaDikecualikanGlobal(new Map())
  sama(B.rencanakanTempel([{ rawId: src.id, date: d0, entries: src.schedule[d0], busbar: [] }], r.id, d0, ctxTak, { nowIso: '2026-12-24T01:00:00.000Z' }), L.rencanakanTempel([{ rawId: src.id, date: d0, entries: src.schedule[d0], busbar: [] }], r.id, d0, ctxTak, { nowIso: '2026-12-24T01:00:00.000Z' }), 'K2 tanpa tanda identik') // (A1.6) nowIso tetap: manualPin tidak beda milidetik
}
{
  // K2/K4 accordion: header WP baris WIRING CONTROL 1000 & header BUSBAR 1001 (LINE bertanda)
  const HARI2 = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']
  const pA = { id: 1000, tipe: 'FS', checklist: { 'FS.1': { qty: 1, progress: {} }, 'FS.2': { qty: 1, progress: {} }, LINE: { qty: 1, progress: { BUSBAR: 10 } }, GROUND: { qty: 1, progress: { BUSBAR: 10 } } } }
  const pB = { ...pA, id: 1001 }
  const rows = [
    { id: 1, panel_id: 1000, panel: 'A', proyek: 'X', proses: 'WIRING CONTROL', schedule: { [HARI2[0]]: [{ wp: 'WP1', komponen: ['FS.1', 'FS.2'] }] }, busbar_schedule: {}, bobot_komponen: {} },
    { id: 2, panel_id: 1001, panel: 'B', proyek: 'X', proses: 'BUSBAR', schedule: {}, busbar_schedule: { [HARI2[0]]: ['LINE', 'GROUND'] } },
  ]
  const ctxAcc = (M, takTermuat) => {
    const byId = new Map([[1000, pA], [1001, pB]])
    const blok = M.susunPivot(rows, { panelById: byId, cfgTipe: () => ({ wps: [] }), wiringHariKerjaMap: {} })
    return { rawData: rows, blokById: new Map(blok.map((b) => [b.panelId, b])), checklistPanel: (r) => byId.get(Number(r.panel_id))?.checklist,
      entriesTanpaSelesai: (r, es) => M.entriesTanpaSelesai(r.proses, es, takTermuat ? undefined : byId.get(Number(r.panel_id))),
      tanggalKeIdx: (d) => HARI2.indexOf(d), idxKeTanggal: (i) => HARI2[i], totalKolom: HARI2.length, timerBusbar: new Set(),
      panelBaris: (r) => (takTermuat ? undefined : byId.get(Number(r.panel_id))), kapasitasPada: () => 1e9, hitungTerpakaiHari: () => 0 }
  }
  const kunciWP = 'g:1000:WP1|' + HARI2[0], kunciBB = 'g:1001:BUSBAR|' + HARI2[0]
  const ringkas = (h) => ({ sel: h.sel.map((s) => ({ rawId: s.rawId, dari: s.dari, ke: s.ke, kode: s.kodeBusbar || (s.entries || []).flatMap((e) => e.komponen) })), dilewati: h.dilewati.map((d) => d.kode + ':' + d.alasan) })
  // tanpa tanda: identik lama vs baru (panel termuat & tak termuat)
  B.setPetaDikecualikanGlobal(new Map())
  for (const tak of [false, true]) for (const k of [kunciWP, kunciBB]) sama(ringkas(B.rencanakanPindahAccordion([k], 1, ctxAcc(B, tak))), ringkas(L.rencanakanPindahAccordion([k], 1, ctxAcc(L, tak))), `K4 tanpa tanda ${k} tak=${tak}`)
  const awal = ringkas(B.rencanakanPindahAccordion([kunciBB], 1, ctxAcc(B, false)))
  sama(awal.sel.map((s) => s.kode), [['LINE', 'GROUND']], 'K4 kontrol: tanpa tanda LINE+GROUND ikut')
  // dgn tanda
  B.setPetaDikecualikanGlobal(B.bangunPetaDikecualikan([{ panel_id: 1000, kode_komponen: '*', proses: 'WIRING CONTROL' }, { panel_id: 1001, kode_komponen: 'LINE', proses: 'BUSBAR' }]))
  const bb = ringkas(B.rencanakanPindahAccordion([kunciBB], 1, ctxAcc(B, false)))
  sama(bb.sel.map((s) => s.kode), [['GROUND']], 'K4 header BUSBAR: kode bertanda (LINE) tidak ikut dipindah')
  for (const tak of [false, true]) {
    const wp = ringkas(B.rencanakanPindahAccordion([kunciWP], 1, ctxAcc(B, tak)))
    cek(wp.sel.length === 0, `K2/K4 header WP WC * tidak memindah apa pun (panel tak termuat=${tak}) ` + j(wp))
  }
  const wpTak = ringkas(B.rencanakanPindahAccordion([kunciWP], 1, ctxAcc(B, true)))
  cek(wpTak.dilewati.length === 2 && wpTak.dilewati.every((x) => x.endsWith(':tidak_diperlukan')), 'K2 accordion panel tak termuat: diberitahukan tidak_diperlukan ' + j(wpTak.dilewati))
  B.setPetaDikecualikanGlobal(new Map())
}

// ── D. A1.4: generator diperluas (BUSBAR, QC TEST, PACKING, NAMEPLATE/YELLOWMARK, kapasitas non-default) ──
console.log('D. A1.4 - generator diperluas, peta tanda kosong identik dgn basis')
// tanggal kapasitas: 24 Des 2026 s/d (hari ini + 60) - sinkron qty memakai tanggal HARI INI (getLocalDateStr), jadi fixture E ikut hari ini
const HARI_INI_UJI = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })()
const HARI_KAP = (() => { const out = []; for (let d = new Date(Date.UTC(2026, 11, 24)); ; d = new Date(d.getTime() + 864e5)) { const t = d.toISOString().slice(0, 10); out.push(t); if (t >= HARI_INI_UJI && out.length > 60) { const batas = new Date(Date.parse(HARI_INI_UJI) + 60 * 864e5).toISOString().slice(0, 10); if (t >= batas) break } } return out })()
const PROSES_D = ['POTONG', 'BENDING', 'STEL', 'RAKIT', 'WIRING CONTROL', 'WIRING POWER']
const KODE_D = { FS: ['FS.1', 'FS.2', 'Pintu', 'Box Control', 'Kaki'], WM_MS: ['WM.1', 'WM.2'], BUSBAR: [] }
function dbD(view, kap = true) {
  const tipePanel = [[1, 'FS'], [2, 'FS'], [3, 'WM_MS'], [4, 'BUSBAR'], [5, 'FS']]
  const pnl = tipePanel.map(([i, t]) => {
    const cl = Object.fromEntries((KODE_D[t] || []).map((k, n) => [k, { qty: k === 'Kaki' ? 0 : 1 + ((i + n) % 3), progress: i === 5 && n === 0 ? { POTONG: 100 } : {} }]))
    if (t !== 'WM_MS') cl['H-BUS'] = { qty: 1, progress: i === 2 ? { BUSBAR: 100 } : {} }
    return { id: i, wo_id: 10, nama: 'D' + i, tipe: t, checklist: cl, nameplate_progress: 0, yellowmark_progress: 0 }
  })
  const bom = [], rel = [], pt = []; let id = 1
  for (const [t, ks] of Object.entries(KODE_D)) ks.forEach((k, n) => {
    bom.push({ id: id, tipe_panel: t, kode_komponen: k, wp: n < 2 ? 'WP1' : 'WP2', nama: k })
    for (const p of PROSES_D) if (!(k === 'Pintu' && p === 'STEL')) { rel.push({ id: id * 100 + rel.length, kode_komponen: k, tipe_panel: t, jenis_pekerjaan: p }); pt.push({ id: id * 100 + pt.length, tipe_panel: t, kode_komponen: k, jenis_pekerjaan: p, menit_per_pcs: 20 + n * 5 }) }
    id++
  })
  const kapRows = []; id = 1
  if (kap) for (const d of HARI_KAP) for (const p of ['POTONG', 'BENDING', 'STEL', 'RAKIT', 'QC TEST', 'PACKING']) kapRows.push({ id: id++, tanggal: d, jenis_pekerjaan: p, kapasitas_menit: d === '2027-01-01' ? 0 : p === 'STEL' ? 45 : 240 })
  const raw = [{ id: 900, wo_id: 10, panel_id: 5, panel: 'D5', proses: 'POTONG', schedule: { '2026-12-28': [{ wp: 'WP1', komponen: ['FS.1'] }] }, busbar_schedule: {} }]
  return new B.MemoryDb({ work_orders: [{ id: 10, wo: 'W10', proyek: 'UJI', target: '2027-02-15' }], panels: pnl, raw_schedule: raw, bom_master: bom, bom_proses_relevan: rel,
    fcs_process_time: pt, fcs_kapasitas_override: kapRows, fcs_timer_kerja: [], activity_log: [], template_jadwal_wp: [], renhar: [], ...(view ? { v_komponen_dikecualikan_aktif: view } : {}) })
}
const normalSemua = (db) => normalRaw(db).map((x) => ({ ...x, b: JSON.parse(JSON.stringify(x.b, (k, v) => (k === 'createdAt' ? undefined : v))) }))
async function genD(M, view, args, kap) {
  const db = dbD(view, kap)
  const logLama = console.log; console.log = () => {}
  const r = await M.buatFcsService(db, { insert: async () => ({ success: true }) }).generateAndSaveToRawSchedule(10, '2026-12-28', '__force__uji', ...args)
  console.log = logLama
  return { r: { ...r, template: undefined }, raw: normalSemua(db) }
}
const VARIAN_D = [['penuh', [[1, 2, 3, 4, 5]]], ['kodeFilter', [[1, 5], { 1: ['Kaki', 'FS.2'], 5: ['FS.1'] }]], ['hanyaProsesBaru', [[1, 2, 3, 4, 5], undefined, { hanyaProsesBaru: true }]],
  ['template', [[1, 2, 3], undefined, { template: { baris: [{ tipe_panel: 'FS', proses: 'POTONG', wp: 'WP1', hari: 1 }, { tipe_panel: 'FS', proses: 'BENDING', wp: 'WP1', hari: 2 }, { tipe_panel: 'FS', proses: 'POTONG', wp: 'WP2', hari: 1 }, { tipe_panel: 'FS', proses: 'PASANG KOMPONEN', wp: 'WP1', hari: 4 }, { tipe_panel: 'BUSBAR', proses: 'PASANG KOMPONEN', wp: 'WP1', hari: 3 }] } }]]]
for (const kap of [true, false]) for (const [nama, args] of VARIAN_D) {
  const lama = await genD(L, [], args, kap), baru = await genD(B, [], args, kap)
  sama(baru.r, lama.r, `D ${nama} kap=${kap} hasil`)
  sama(baru.raw, lama.raw, `D ${nama} kap=${kap} raw_schedule identik`)
  if (nama === 'penuh' && kap) {
    const pr = new Set(baru.raw.map((x) => x.pr))
    cek(['BUSBAR', 'QC TEST', 'PACKING', 'POTONG', 'STEL', 'WIRING CONTROL'].every((p) => pr.has(p)), 'D data memuat BUSBAR/QC TEST/PACKING/POTONG/STEL/WIRING ' + j([...pr]))
    cek(!pr.has('NAMEPLATE') && !pr.has('YELLOWMARK'), 'D generator tidak membuat baris NAMEPLATE/YELLOWMARK (jalur terpisah) ' + j([...pr]))
    cek(baru.r.count > 20, 'D jumlah entri cukup ' + baru.r.count)
  }
  // generator biasa hanya membuat kerangka BUSBAR; BUSBAR dijadwalkan di mode template (hari PASANG KOMPONEN)
  if (nama === 'template') cek(baru.raw.some((x) => x.pr === 'BUSBAR' && Object.keys(x.b).length > 0), `D template kap=${kap}: BUSBAR terjadwal (busbar_schedule terisi)`)
}
{
  // dgn tanda: BUSBAR '*' panel 1, POTONG FS.2 panel 2 -> hanya itu yang berubah
  const VIEW_D = [{ status_id: 1, panel_id: 1, kode_komponen: '*', proses: 'BUSBAR' }, { status_id: 2, panel_id: 2, kode_komponen: 'FS.2', proses: 'POTONG' }]
  // mode template (kapasitas boleh bentrok -> panel lain tidak terpengaruh kapasitas yang dibebaskan tanda)
  const lama = await genD(L, [], VARIAN_D[3][1], true), baru = await genD(B, VIEW_D, VARIAN_D[3][1], true)
  cek(lama.raw.some((x) => x.p === 1 && x.pr === 'BUSBAR' && Object.keys(x.b).length > 0), 'D kontrol: tanpa tanda BUSBAR panel 1 terjadwal')
  const bb1 = baru.raw.find((x) => x.p === 1 && x.pr === 'BUSBAR')
  cek(!bb1 || Object.keys(bb1.b).length === 0, 'D tanda BUSBAR * panel 1 tidak terjadwal ' + j(bb1?.b))
  const pot2 = Object.values(baru.raw.find((x) => x.p === 2 && x.pr === 'POTONG')?.s || {}).flat().flatMap((e) => e.komponen)
  cek(!pot2.includes('FS.2') && pot2.includes('FS.1'), 'D tanda POTONG FS.2 panel 2 tidak terjadwal, FS.1 tetap ' + j(pot2))
  sama(baru.raw.filter((x) => x.p === 3), lama.raw.filter((x) => x.p === 3), 'D panel tanpa tanda identik')
  sama(baru.raw.filter((x) => (x.p === 1 && x.pr !== 'BUSBAR') || (x.p === 2 && x.pr !== 'POTONG')), lama.raw.filter((x) => (x.p === 1 && x.pr !== 'BUSBAR') || (x.p === 2 && x.pr !== 'POTONG')), 'D proses tanpa tanda di panel bertanda identik')
}

// ── E. A1.4: simpan qty membaca tanda SEKALI di awal, gagal = berhenti tanpa menulis ──
console.log('E. A1.4 - sinkron jadwal setelah ubah qty')
const salinDb = (db, tanpaView) => { const t = {}; for (const n of ['work_orders', 'panels', 'raw_schedule', 'bom_master', 'bom_proses_relevan', 'fcs_process_time', 'fcs_kapasitas_override', 'fcs_timer_kerja', 'activity_log', 'template_jadwal_wp', 'renhar', ...(tanpaView ? [] : ['v_komponen_dikecualikan_aktif'])]) t[n] = JSON.parse(JSON.stringify(db.baris(n))); return new B.MemoryDb(t) }
const bacaView = (db) => { let n = 0; const asli = db.from.bind(db); db.from = (t) => { if (t === 'v_komponen_dikecualikan_aktif') n++; return asli(t) }; return () => n }
const normalE = (db) => ({ raw: normalSemua(db), renhar: db.baris('renhar'), log: db.baris('activity_log').map((x) => x.action + '|' + x.description), catatan: db.catatan.map((x) => x.action + '|' + x.description), panels: db.baris('panels').map((p) => p.checklist) })
async function siapE(view) {
  const db = dbD(view)
  const logLama = console.log; console.log = () => {}
  await B.buatFcsService(db, { insert: async () => ({ success: true }) }).generateAndSaveToRawSchedule(10, HARI_INI_UJI, '__force__uji', [1, 2, 3, 4, 5])
  console.log = logLama
  // qty disimpan pemanggil SEBELUM sinkron: FS.1 turun, FS.2 naik, Pintu jadi 0, Kaki dari 0
  const p1 = db.baris('panels').find((p) => p.id === 1)
  p1.checklist = { ...p1.checklist, 'FS.1': { ...p1.checklist['FS.1'], qty: 1 }, 'FS.2': { ...p1.checklist['FS.2'], qty: 5 }, Pintu: { ...p1.checklist.Pintu, qty: 0 }, Kaki: { ...p1.checklist.Kaki, qty: 2 } }
  return db
}
const PERUBAHAN = [{ kode: 'FS.1', oldQty: 3, newQty: 1 }, { kode: 'FS.2', oldQty: 1, newQty: 5 }, { kode: 'Pintu', oldQty: 2, newQty: 0 }, { kode: 'Kaki', oldQty: 0, newQty: 2 }]
async function sinkronE(M, db, perubahan = PERUBAHAN, panelId = 1) {
  globalThis.__ujiDb = db
  const n = bacaView(db)
  const logLama = console.log, errLama = console.error; console.log = () => {}; console.error = () => {}
  let galat = null, hasil = null
  try { hasil = await M.rawScheduleService.sinkronJadwalSetelahUbahQty(panelId, perubahan, 'uji') } catch (e) { galat = e.message }
  console.log = logLama; console.error = errLama
  return { galat, hasil, baca: n(), keadaan: normalE(db) }
}
{
  const dasar = await siapE([])
  const lama = await sinkronE(L, salinDb(dasar)), baru = await sinkronE(B, salinDb(dasar))
  cek(!lama.galat && !baru.galat, 'E sinkron jalan ' + lama.galat + ' / ' + baru.galat)
  sama(baru.hasil?.belumFcs, lama.hasil?.belumFcs, 'E hasil sinkron (belumFcs)') // (A1.6) hasil kini + lengkapiDilewati/panelNama
  sama(baru.keadaan, lama.keadaan, 'E view kosong: raw_schedule/renhar/log/panels identik dgn basis')
  cek(JSON.stringify(baru.keadaan.raw) !== JSON.stringify(normalE(dasar).raw), 'E sinkron memang mengubah jadwal (uji bermakna)')
  cek(baru.baca === 1, 'E tanda dibaca SEKALI (baru=' + baru.baca + ', basis=' + lama.baca + ')')
  // view gagal dibaca -> berhenti, tidak ada tulisan apa pun
  const db2 = salinDb(dasar, true), sebelum = JSON.stringify(normalE(db2))
  const gagalE = await sinkronE(B, db2)
  cek(String(gagalE.galat || '').startsWith(B.PESAN_GAGAL_MUAT_TANDA), 'E gagal baca -> galat diawali pesan generator ' + gagalE.galat) // (A1.6) + rincian pemulihan
  cek(JSON.stringify(gagalE.keadaan) === sebelum, 'E gagal baca -> tidak ada tulisan sama sekali')
  const gagalLama = await sinkronE(L, salinDb(dasar, true))
  console.log('  (info) basis saat view gagal: galat=' + j(gagalLama.galat) + ', menulis sebagian=' + (JSON.stringify(gagalLama.keadaan) !== sebelum))
  // hanya turun / hanya jadi 0 -> tetap identik
  for (const ch of [[PERUBAHAN[0]], [PERUBAHAN[2]], [PERUBAHAN[1]], [PERUBAHAN[3]]]) {
    const a = await sinkronE(L, salinDb(dasar), ch), b = await sinkronE(B, salinDb(dasar), ch)
    sama([b.galat, b.hasil?.belumFcs, b.keadaan], [a.galat, a.hasil?.belumFcs, a.keadaan], 'E perubahan tunggal ' + ch[0].kode)
    cek(b.hasil?.lengkapiDilewati === false, 'E perubahan tunggal ' + ch[0].kode + ': tanda terbaca -> lengkapi tidak dilewati')
  }
  // panel belum di-FCS: tidak membaca apa pun
  const db3 = dbD([]); const b3 = await sinkronE(B, db3)
  cek(b3.hasil?.belumFcs === true && b3.baca === 0, 'E panel belum FCS: dilewati tanpa baca tanda ' + j(b3))
  // dgn tanda: Kaki ditandai POTONG -> tidak dijadwalkan ke POTONG
  const dasarT = await siapE([{ status_id: 1, panel_id: 1, kode_komponen: 'Kaki', proses: 'POTONG' }])
  const t = await sinkronE(B, salinDb(dasarT))
  const potKaki = Object.values(t.keadaan.raw.find((x) => x.p === 1 && x.pr === 'POTONG')?.s || {}).flat().some((e) => e.komponen.includes('Kaki'))
  const benKaki = Object.values(t.keadaan.raw.find((x) => x.p === 1 && x.pr === 'BENDING')?.s || {}).flat().some((e) => e.komponen.includes('Kaki'))
  cek(!t.galat && !potKaki && benKaki, 'E tanda Kaki POTONG dihormati, BENDING tetap ' + t.galat)
  // ── (A1.5) qty TURUN / jadi 0 tidak bergantung pada tanda; naik / dari 0 tetap berhenti tanpa tulis ──
  console.log('E2. A1.5/A1.6 - turun/jadi 0 jalan walau tanda gagal (tanda dilewati ke pemanggil); naik/dari 0 berhenti dgn pesan pemulihan')
  const PESAN_KOSONG = B.PESAN_GAGAL_MUAT_TANDA
  if (B.pesanLengkapiDilewati) {
    const p = B.pesanLengkapiDilewati('LVMDP-1')
    cek(!/qty/i.test(p), 'E2 pesanLengkapiDilewati tanpa kata qty (tampil setelah "Qty berhasil disimpan!")')
    for (const pola of ['PERINGATAN', 'LVMDP-1 BELUM dibuat', 'DILEWATI', 'turun/jadi 0 sudah disinkron', 'Manajemen WO -> tombol ⏱ FCS', 'Generate ulang', 'dihapus planner', 'BUSBAR/QC TEST/PACKING yang masih kosong', 'tekan "Kosongkan"', 'centang HANYA panel LVMDP-1', 'template yang dipilih pada dropdown panel itu'])
      cek(p.includes(pola), 'E2 pesanLengkapiDilewati memuat "' + pola + '"')
  }
  if (B.pilihanPerluDireset) {
    // panel 1 kehilangan baris STEL -> "lengkapi proses" punya pekerjaan (uji bermakna)
    const dasarL = salinDb(dasar); dasarL.ganti('raw_schedule', dasarL.baris('raw_schedule').filter((r) => !(r.panel_id === 1 && r.proses === 'STEL')))
    const tanpaView = (db) => { const t = salinDb(db, true); return t }
    for (const [nama, ch] of [['turun', [PERUBAHAN[0]]], ['jadi 0', [PERUBAHAN[2]]], ['turun + jadi 0', [PERUBAHAN[0], PERUBAHAN[2]]]]) {
      const ok = await sinkronE(B, salinDb(dasarL), ch)
      const gagalV = await sinkronE(B, tanpaView(dasarL), ch)
      cek(!gagalV.galat, `E2 ${nama}: tanda gagal dibaca -> TIDAK berhenti (${gagalV.galat})`)
      cek(ok.keadaan.raw.some((x) => x.p === 1 && x.pr === 'STEL') && !gagalV.keadaan.raw.some((x) => x.p === 1 && x.pr === 'STEL'), `E2 ${nama}: lengkapi proses jalan saat tanda terbaca, DILEWATI saat gagal`)
      const tanpaStel = (k) => ({ ...k, raw: k.raw.filter((x) => !(x.p === 1 && x.pr === 'STEL')), log: k.log.filter((l) => !/^LENGKAPI PROSES JADWAL/.test(l)) })
      sama(tanpaStel(gagalV.keadaan), tanpaStel(ok.keadaan), `E2 ${nama}: perubahan qty turun/jadi 0 tersinkron sama persis walau tanda gagal`)
      cek(gagalV.keadaan.log.some((l) => /^LENGKAPI PROSES JADWAL DILEWATI\|/.test(l) && /gagal dibaca/.test(l)), `E2 ${nama}: catatan log lengkapi dilewati ` + j(gagalV.keadaan.log.filter((l) => /LENGKAPI/.test(l))))
      if (B.pesanLengkapiDilewati) {
        // (A1.6) tanda dilewati dikembalikan ke pemanggil; tanda terbaca -> tidak dilewati
        sama([gagalV.hasil?.lengkapiDilewati, gagalV.hasil?.panelNama], [true, 'D1'], `E2 ${nama}: hasil.lengkapiDilewati=true saat tanda gagal`)
        cek(ok.hasil?.lengkapiDilewati === false, `E2 ${nama}: hasil.lengkapiDilewati=false saat tanda terbaca ` + j(ok.hasil))
      }
      cek(JSON.stringify(gagalV.keadaan.raw) !== JSON.stringify(normalE(dasarL).raw), `E2 ${nama}: sinkron memang menulis (uji bermakna)`)
      // perilaku sebelum A1.3 (49031c1 tidak membaca tanda): sama dgn jalur tanda-terbaca bila basis = 49031c1
      if (basis.startsWith('49031c1')) { const l = await sinkronE(L, tanpaView(dasarL), ch); sama(gagalV.keadaan.raw.filter((x) => !(x.p === 1 && x.pr === 'STEL')), l.keadaan.raw.filter((x) => !(x.p === 1 && x.pr === 'STEL')), `E2 ${nama}: identik dgn sebelum A1.3`) }
    }
    for (const [nama, ch] of [['naik', [PERUBAHAN[1]]], ['dari 0', [PERUBAHAN[3]]], ['campuran turun+naik', [PERUBAHAN[0], PERUBAHAN[1]]]]) {
      const db = tanpaView(dasarL), sebelum = JSON.stringify(normalE(db))
      const g = await sinkronE(B, db, ch)
      cek(String(g.galat || '').startsWith(B.PESAN_GAGAL_MUAT_TANDA) && JSON.stringify(g.keadaan) === sebelum, `E2 ${nama}: tanda gagal -> berhenti tanpa tulis (${g.galat})`)
      // (A1.6) pesan ke layar: qty tersimpan, jadwal belum disinkron, cara memulihkan (jalur yang ada), daftar kode
      if (B.pesanSinkronTandaBerhenti) {
        // (A1.7) teks: nama panel, qty sekali, FCS hanya utk 0->n belum pernah terjadwal + efek, sisanya periksa manual
        const gt = String(g.galat)
        for (const pola of ['Panel D1: perubahan qty SUDAH tersimpan', 'BELUM disinkron', 'Menyimpan ulang angka yang sama tidak menyinkronkan'])
          cek(gt.includes(pola), `E2 ${nama}: pesan memuat "${pola}"`)
        const harapQty = 1 + (ch.some((c) => !(c.oldQty <= 0 && c.newQty > 0)) ? 1 : 0) // 'perubahan qty' + ('qty per sel' bila ada kode lain)
        cek((gt.match(/qty/gi) || []).length === harapQty && !/Qty/.test(gt.replace(PESAN_KOSONG, '')), `E2 ${nama}: kata qty tidak ganda ` + (gt.match(/qty/gi) || []).length)
        cek(ch.every((c) => gt.includes('- ' + c.kode + ': ' + c.oldQty + ' -> ' + c.newQty)), `E2 ${nama}: pesan menyebut kode & qty lama -> baru`)
        cek(!/#1\b/.test(gt), `E2 ${nama}: tanpa id panel`)
        const adaDariNol = ch.some((c) => c.oldQty <= 0 && c.newQty > 0), adaLain = ch.some((c) => !(c.oldQty <= 0 && c.newQty > 0))
        cek(gt.includes('tombol ⏱ FCS') === adaDariNol && (!adaDariNol || (gt.includes('HANYA bila belum pernah terjadwal') && gt.includes('dihapus planner') && gt.includes('BUSBAR/QC TEST/PACKING yang masih kosong') && gt.includes('tekan "Kosongkan"') && gt.includes('centang HANYA panel D1') && gt.includes('template yang dipilih pada dropdown panel itu') && gt.includes('Jalan yang efeknya paling kecil: Raw Schedule -> klik sel panel D1') && gt.includes('ulangi untuk SETIAP proses yang relevan') && gt.includes('lewat "✏️ Edit" pada entri itu, bukan tombol WP') && gt.includes('ditaruh menurut hari template sehingga kapasitas bisa bentrok') && !gt.includes('semua panel tercentang') && gt.indexOf('klik sel panel') < gt.indexOf('tombol ⏱ FCS'))), `E2 ${nama}: FCS hanya utk 0->n + efek tambahan`)
        cek(gt.includes('periksa dan sesuaikan manual di Raw Schedule') === adaLain && (!adaLain || gt.includes('tidak mengubah qty per sel')), `E2 ${nama}: kode lain diperiksa manual, tanpa janji ubah qty`)
      }
    }
  }
  globalThis.__ujiDb = undefined
}

// ── F. A1.4: "Pindahin" - saringan saat eksekusi & bug lama pilihan sel A terbawa ke sel B ──
console.log('F. A1.4 - Pindahin: saringPilihanPindah + reproduksi bug sel A -> sel B')
{
  const d1 = '2026-12-28', d2 = '2026-12-29'
  const rowA = { id: 1, panel_id: 1000, proses: 'POTONG', schedule: { [d1]: [{ wp: 'WP1', komponen: ['FS.1', 'FS.2'] }] } }
  const rowB = { id: 2, panel_id: 2000, proses: 'POTONG', schedule: { [d1]: [{ wp: 'WP1', komponen: ['FS.3'] }] } }
  const pilihanA = [{ wp: 'WP1', kode: 'FS.1' }]
  // perilaku LAMA executeMoveKomponen (pilihan dipakai apa adanya) pada baris B
  const lamaB = B.taruhDiTujuan(B.lepasDariAsal(rowB.schedule, d1, d2, [{ wp: 'WP1', komponen: ['FS.1'] }], new Set()), d2, [{ wp: 'WP1', komponen: ['FS.1'] }], 'T')
  cek((lamaB[d2] || []).some((e) => e.komponen.includes('FS.1')), 'F REPRODUKSI bug lama: FS.1 (pilihan sel A) tertulis ke baris B ' + j(lamaB))
  B.setPetaDikecualikanGlobal(new Map())
  const sB = B.saringPilihanPindah(rowB, d1, pilihanA)
  cek(sB.boleh.length === 0 && sB.tidakAda.length === 1, 'F perbaikan: pilihan sel A di baris B = tidakAda ' + j(sB))
  // tanpa tanda, pilihan semua ada di sel -> boleh identik (urutan sama)
  const pilihanOk = [{ wp: 'WP1', kode: 'FS.2' }, { wp: 'WP1', kode: 'FS.1' }]
  sama(B.saringPilihanPindah(rowA, d1, pilihanOk).boleh, pilihanOk, 'F tanpa tanda: semua pilihan ikut, identik')
  // acak: tanpa tanda & pilihan diambil dari sel itu sendiri -> selalu identik
  let identik = 0
  for (const r of rawData) for (const [d, es] of Object.entries(r.schedule || {})) {
    const pil = es.flatMap((e) => (e.komponen || []).filter((k) => !e.digeserKe?.[k] && !k.startsWith('__')).map((k) => ({ wp: e.wp, kode: k })))
    if (!pil.length) continue
    const h = B.saringPilihanPindah(r, d, pil)
    cek(j(h.boleh) === j(pil) && !h.ditandai.length, 'F acak identik ' + r.id + ' ' + d + ' ' + j(h.tidakAda) + ' ' + j(es)); identik++
  }
  cek(identik > 100, 'F acak cukup ' + identik)
  // jejak tidak ikut
  const rowJ = { ...rowA, schedule: { [d1]: [{ wp: 'WP1', komponen: ['FS.1', 'FS.2'], digeserKe: { 'FS.2': d2 } }] } }
  sama(B.saringPilihanPindah(rowJ, d1, pilihanOk).tidakAda, [{ wp: 'WP1', kode: 'FS.2' }], 'F jejak digeserKe tidak ikut')
  // tanda per kode & '*'
  B.setPetaDikecualikanGlobal(B.bangunPetaDikecualikan([{ panel_id: 1000, kode_komponen: 'FS.2', proses: 'POTONG' }, { panel_id: 3000, kode_komponen: '*', proses: 'WIRING CONTROL' }]))
  const sT = B.saringPilihanPindah(rowA, d1, pilihanOk)
  sama([sT.boleh, sT.ditandai], [[{ wp: 'WP1', kode: 'FS.1' }], [{ wp: 'WP1', kode: 'FS.2' }]], 'F kode bertanda dilepas')
  const rowW = { id: 3, panel_id: 3000, proses: 'WIRING CONTROL', schedule: { [d1]: [{ wp: 'WP1', komponen: ['FS.1', '__wiring_HARD'] }] } }
  sama(B.saringPilihanPindah(rowW, d1, [{ wp: 'WP1', kode: 'FS.1' }]).ditandai, [{ wp: 'WP1', kode: 'FS.1' }], "F WIRING '*' dilepas")
  cek(/tidak diperlukan/.test(B.pesanPilihanDilepas(sT.ditandai, [])) && /sel lain/.test(B.pesanPilihanDilepas([], sB.tidakAda)), 'F pesan pemberitahuan')
  // (A1.5) reset pilihan saat modal dibuka utk sel berbeda
  if (B.pilihanPerluDireset) {
    const P = B.pilihanPerluDireset
    cek(P({ rawId: 1, date: d1 }, 1, d1, 2) === false, 'F2 sel sama: pilihan dipertahankan')
    cek(P({ rawId: 1, date: d1 }, 2, d1, 2) === true, 'F2 baris beda: direset')
    cek(P({ rawId: 1, date: d1 }, 1, d2, 2) === true, 'F2 tanggal beda: direset')
    cek(P({ rawId: 1, date: d1 }, 2, d2, 0) === false, 'F2 tanpa pilihan: tidak ada yang direset')
    cek(P(null, 1, d1, 1) === true, 'F2 asal tak diketahui + ada pilihan: direset (aman)')
    // skenario varian bug-detector M1: kode SAMA di sel B -> dulu lolos 'boleh'; kini pilihan sudah direset saat sel B dibuka
    const rowB2 = { id: 5, panel_id: 2001, proses: 'POTONG', schedule: { [d1]: [{ wp: 'WP1', komponen: ['FS.1'] }] } }
    cek(B.saringPilihanPindah(rowB2, d1, pilihanA).boleh.length === 1 && P({ rawId: rowA.id, date: d1 }, rowB2.id, d1, pilihanA.length), 'F2 varian kode sama di sel lain: saringan A1.4 meloloskan, reset A1.5 menutup')
  }
  B.setPetaDikecualikanGlobal(new Map())
}

// ── G. A1.7: saveWOWithSplit / savePanels selalu mengembalikan { peringatanJadwal } (pemanggil membaca .peringatanJadwal) ──
console.log('G. A1.7 - workOrderService.saveWOWithSplit/savePanels: nilai kembali utk semua jalur')
if (B.workOrderService) {
  const TGL = '2027-02-15'
  const dbW = (tambah = {}, view = []) => {
    const cl = { 'FS.1': { qty: 2, progress: {} }, 'FS.2': { qty: 1, progress: {} }, Pintu: { qty: 1, progress: {} } }
    const t = {
      work_orders: [{ id: 10, wo: 'W10', proyek: 'UJI', target: TGL }],
      panels: [{ id: 1, wo_id: 10, no_pnl: 1, nama: 'P1', tipe: 'FS', qty: 1, checklist: cl }, { id: 2, wo_id: 10, no_pnl: 2, nama: 'P2', tipe: 'FS', qty: 1, checklist: cl }],
      raw_schedule: [], renhar: [], work_instructions: [], permintaan: [], fcs_tracking_komponen: [], activity_log: [],
      bom_master: [['FS', 'FS.1'], ['FS', 'FS.2'], ['FS', 'Pintu'], ['FSX', 'FS.1'], ['FSY', 'FS.1'], ['FSY', 'Kaki']].map(([tp, k], i) => ({ id: i + 1, tipe_panel: tp, kode_komponen: k, wp: 'WP1', nama: k })),
      bom_proses_relevan: [], fcs_process_time: [], fcs_kapasitas_override: [], fcs_timer_kerja: [], template_jadwal_wp: [], wo_dilihat: [],
      ...(view ? { v_komponen_dikecualikan_aktif: view } : {}),
      ...tambah,
    }
    return new B.MemoryDb(t)
  }
  const pnl = (db, id, ubah = {}) => { const p = db.baris('panels').find((x) => x.id === id); return { id: p.id, noPnl: p.no_pnl, nama: p.nama, tipe: p.tipe, qty: p.qty, ...ubah } }
  async function simpanW(db, fn) {
    globalThis.__ujiDb = db
    const logLama = console.log, warnLama = console.warn, errLama = console.error; console.log = () => {}; console.warn = () => {}; console.error = () => {}
    let hasil, galat = null
    try { hasil = await fn() } catch (e) { galat = String(e?.message || e) }
    console.log = logLama; console.warn = warnLama; console.error = errLama
    globalThis.__ujiDb = undefined
    return { hasil, galat }
  }
  const bentukBenar = (h) => !!h && typeof h === 'object' && Array.isArray(h.peringatanJadwal)
  // (1) Edit WO normal (tanggal sama, tanpa ganti tipe)
  {
    const db = dbW(); const r = await simpanW(db, () => B.workOrderService.saveWOWithSplit(10, 'W10', 'UJI', TGL, [{ tanggal: TGL, panels: [pnl(db, 1), pnl(db, 2)] }], 'uji'))
    cek(!r.galat && bentukBenar(r.hasil) && r.hasil.peringatanJadwal.length === 0, 'G Edit WO normal -> { peringatanJadwal: [] } ' + j(r))
  }
  // (2)-(4) semua panel pindah tanggal -> WO asal kosong: dipertahankan krn dokumen gambar / permintaan, atau dihapus
  for (const [nama, tambah, dipertahankan] of [
    ['WO kosong + dokumen gambar', { work_instructions: [{ id: 1, wo_id: 10, panel_id: null }] }, true],
    ['WO kosong + permintaan barang', { permintaan: [{ id: 1, wo_id: 10, panel_id: null }] }, true],
    ['WO kosong tanpa dokumen/permintaan', {}, false],
  ]) {
    const db = dbW(tambah)
    const r = await simpanW(db, () => B.workOrderService.saveWOWithSplit(10, 'W10', 'UJI', TGL, [{ tanggal: '2027-03-01', panels: [pnl(db, 1), pnl(db, 2)] }], 'uji'))
    cek(!r.galat && bentukBenar(r.hasil), `G ${nama} -> objek { peringatanJadwal } (${r.galat || j(r.hasil)})`)
    cek(db.baris('panels').every((p) => p.wo_id !== 10), `G ${nama}: panel pindah ke WO pecahan`)
    cek(db.baris('work_orders').some((w) => w.id === 10) === dipertahankan, `G ${nama}: WO asal ${dipertahankan ? 'dipertahankan' : 'dihapus'}`)
    if (dipertahankan) cek(db.baris('activity_log').some((l) => l.action === 'WO KOSONG DIPERTAHANKAN'), `G ${nama}: log WO KOSONG DIPERTAHANKAN`)
  }
  // (5) ganti tipe: panel 1 sudah di-FCS. FSX = hanya membuang kode (tanpa kode baru) -> jalur tanpa pembuat jadwal
  const rawFcs = { raw_schedule: [{ id: 50, wo_id: 10, panel_id: 1, panel: 'P1', proses: 'POTONG', schedule: {}, busbar_schedule: {} }] }
  {
    const db = dbW(rawFcs, null) // tanda TIDAK bisa dibaca
    const r = await simpanW(db, () => B.workOrderService.saveWOWithSplit(10, 'W10', 'UJI', TGL, [{ tanggal: TGL, panels: [pnl(db, 1, { tipe: 'FSX' }), pnl(db, 2)] }], 'uji'))
    cek(!r.galat && bentukBenar(r.hasil) && r.hasil.peringatanJadwal.length === 1 && r.hasil.peringatanJadwal[0].includes('panel P1 BELUM dibuat'), 'G ganti tipe (hanya buang kode) + tanda gagal -> 1 peringatan bernama panel ' + j(r).slice(0, 300))
    const db2 = dbW(rawFcs, [])
    const r2 = await simpanW(db2, () => B.workOrderService.saveWOWithSplit(10, 'W10', 'UJI', TGL, [{ tanggal: TGL, panels: [pnl(db2, 1, { tipe: 'FSX' }), pnl(db2, 2)] }], 'uji'))
    cek(!r2.galat && bentukBenar(r2.hasil) && r2.hasil.peringatanJadwal.length === 0, 'G ganti tipe + tanda terbaca -> tanpa peringatan ' + j(r2).slice(0, 300))
    // FSY menambah kode baru (Kaki): sesuaikanChecklistKeTipe memberi qty 0 -> BUKAN jalur pembuat jadwal -> tidak berhenti, lengkapi dilewati
    const db3 = dbW(rawFcs, null)
    const r3 = await simpanW(db3, () => B.workOrderService.saveWOWithSplit(10, 'W10', 'UJI', TGL, [{ tanggal: TGL, panels: [pnl(db3, 1, { tipe: 'FSY' }), pnl(db3, 2)] }], 'uji'))
    cek(!r3.galat && bentukBenar(r3.hasil) && r3.hasil.peringatanJadwal.length === 1, 'G ganti tipe menambah kode (qty 0) + tanda gagal -> tidak berhenti, 1 peringatan ' + j(r3).slice(0, 300))
    cek(db3.baris('panels').find((p) => p.id === 1)?.checklist?.Kaki?.qty === 0, 'G ganti tipe: kode baru tipe baru ber-qty 0')
    // savePanels (jalur sama dipakai simpan panel WO)
    const db4 = dbW(rawFcs, null)
    const r4 = await simpanW(db4, () => B.workOrderService.savePanels(10, [pnl(db4, 1, { tipe: 'FSX' }), pnl(db4, 2)], 'uji'))
    cek(!r4.galat && bentukBenar(r4.hasil) && r4.hasil.peringatanJadwal.length === 1, 'G savePanels ganti tipe + tanda gagal -> objek + 1 peringatan ' + j(r4).slice(0, 300))
    const db5 = dbW()
    const r5 = await simpanW(db5, () => B.workOrderService.savePanels(10, [pnl(db5, 1), pnl(db5, 2)], 'uji'))
    cek(!r5.galat && bentukBenar(r5.hasil) && r5.hasil.peringatanJadwal.length === 0, 'G savePanels normal -> { peringatanJadwal: [] } ' + j(r5))
  }
}

// ── G2. A1.8 (M2): ganti tipe - jalur pembuat jadwal tidak pernah dipakai, tetapi "lengkapi proses" BISA membuat baris baru ──
// Relevansi proses dikunci per kode|tipe (bom_proses_relevan): kode yang tetap ada (qty > 0) dapat relevan ke proses lain di tipe baru.
console.log('G2. A1.8 M2 - ganti tipe: lengkapi proses dapat membuat baris (peringatan bukan alarm palsu)')
if (B.workOrderService) {
  const relG2 = [['FS', 'FS.1', 'POTONG'], ['FS', 'FS.2', 'POTONG'], ['FSX', 'FS.1', 'POTONG'], ['FSZ', 'FS.1', 'POTONG'], ['FSZ', 'FS.1', 'STEL'], ['FSN', 'FS.1', 'POTONG'], ['FSN', 'Kaki', 'POTONG'], ['FSN', 'Kaki', 'STEL']]
  const dbG2 = (view) => {
    const kap = []; let k = 1
    for (const d of HARI_KAP) for (const p of ['POTONG', 'STEL']) kap.push({ id: k++, tanggal: d, jenis_pekerjaan: p, kapasitas_menit: 240 })
    return new B.MemoryDb({
      work_orders: [{ id: 10, wo: 'W10', proyek: 'UJI', target: '2027-02-15' }],
      panels: [{ id: 1, wo_id: 10, no_pnl: 1, nama: 'P1', tipe: 'FS', qty: 1, checklist: { 'FS.1': { qty: 2, progress: {} }, 'FS.2': { qty: 1, progress: {} } } }],
      raw_schedule: [{ id: 50, wo_id: 10, panel_id: 1, panel: 'P1', proses: 'POTONG', schedule: { [HARI_INI_UJI]: [{ wp: 'WP1', komponen: ['FS.1', 'FS.2'] }] }, busbar_schedule: {} }],
      renhar: [], work_instructions: [], permintaan: [], fcs_tracking_komponen: [], activity_log: [], fcs_timer_kerja: [], template_jadwal_wp: [], wo_dilihat: [],
      bom_master: [['FS', 'FS.1'], ['FS', 'FS.2'], ['FSX', 'FS.1'], ['FSZ', 'FS.1'], ['FSN', 'FS.1'], ['FSN', 'Kaki']].map(([tp, kd], i) => ({ id: i + 1, tipe_panel: tp, kode_komponen: kd, wp: 'WP1', nama: kd })),
      bom_proses_relevan: relG2.map(([tp, kd, p], i) => ({ id: i + 1, tipe_panel: tp, kode_komponen: kd, jenis_pekerjaan: p })),
      fcs_process_time: relG2.map(([tp, kd, p], i) => ({ id: i + 1, tipe_panel: tp, kode_komponen: kd, jenis_pekerjaan: p, menit_per_pcs: 20 })),
      fcs_kapasitas_override: kap,
      ...(view ? { v_komponen_dikecualikan_aktif: view } : {}),
    })
  }
  const simpanG2 = async (db, tipe) => {
    globalThis.__ujiDb = db
    const l = console.log, w = console.warn, e = console.error; console.log = () => {}; console.warn = () => {}; console.error = () => {}
    let hasil, galat = null
    try { hasil = await B.workOrderService.savePanels(10, [{ id: 1, noPnl: 1, nama: 'P1', tipe, qty: 1 }], 'uji') } catch (x) { galat = String(x?.message || x) }
    console.log = l; console.warn = w; console.error = e; globalThis.__ujiDb = undefined
    return { hasil, galat }
  }
  const prosesAktif = (db) => db.baris('raw_schedule').filter((r) => r.panel_id === 1 && !r.deleted_at).map((r) => r.proses).sort()
  const logAksi = (db) => db.baris('activity_log').map((l) => l.action)
  for (const [tipe, harapBarisBaru, ket] of [
    ['FSX', false, 'kode tersisa relevan ke proses yang sama'],
    ['FSZ', true, 'kode tersisa (FS.1 qty 2) relevan ke STEL di tipe baru'],
    ['FSN', false, 'kode baru tipe baru (Kaki) relevan ke STEL tetapi ber-qty 0'],
  ]) {
    const db = dbG2([])
    const r = await simpanG2(db, tipe)
    const ck = db.baris('panels')[0].checklist
    cek(!r.galat, `G2 ${tipe}: simpan tanpa galat ${r.galat || ''}`)
    cek(!logAksi(db).some((a) => /QTY DARI 0|QTY NAIK/.test(a)), `G2 ${tipe}: jalur pembuat jadwal (dari 0 / naik) TIDAK dipakai`)
    if (tipe === 'FSN') cek(ck.Kaki?.qty === 0, 'G2 FSN: kode baru Kaki ber-qty 0')
    cek(prosesAktif(db).includes('STEL') === harapBarisBaru, `G2 ${tipe} (${ket}): baris STEL ${harapBarisBaru ? 'DIBUAT oleh lengkapi' : 'tidak dibuat'} - ${j(prosesAktif(db))}`)
    cek(logAksi(db).includes('LENGKAPI PROSES JADWAL') === harapBarisBaru, `G2 ${tipe}: log LENGKAPI PROSES JADWAL ${harapBarisBaru ? 'ada' : 'tidak ada'}`)
    // tanda gagal dibaca -> lengkapi dilewati; peringatan muncul (dan tidak ada baris yang ditulis)
    const dbG = dbG2(null)
    const rG = await simpanG2(dbG, tipe)
    cek(!rG.galat && rG.hasil?.peringatanJadwal?.length === 1 && !prosesAktif(dbG).includes('STEL'), `G2 ${tipe} + tanda gagal: lengkapi dilewati, 1 peringatan, STEL tidak ditulis ${rG.galat || j(rG.hasil).slice(0, 120)}`)
  }
}

// ── G3. A1.9 (PEMBUKTIAN, logika tidak diubah): ganti tipe yang TIDAK membuang kode apa pun ──
// FS (FS.1, FS.2 relevan POTONG) -> FSW (bom FS.1, FS.2; FS.1|FSW relevan juga ke STEL). Tidak ada kode dibuang/dinolkan/ditambah
// -> daftar perubahan kosong -> sinkronJadwalGantiTipe berhenti dini -> "lengkapi proses" tidak jalan?
console.log('G3. A1.9 - ganti tipe tanpa kode dibuang: apakah lengkapi proses dilewati (pembuktian)')
if (B.workOrderService && B.rawScheduleService) {
  const relG3 = [['FS', 'FS.1', 'POTONG'], ['FS', 'FS.2', 'POTONG'], ['FSW', 'FS.1', 'POTONG'], ['FSW', 'FS.1', 'STEL'], ['FSW', 'FS.2', 'POTONG']]
  const dbG3 = () => {
    const kap = []; let k = 1
    for (const d of HARI_KAP) for (const p of ['POTONG', 'STEL']) kap.push({ id: k++, tanggal: d, jenis_pekerjaan: p, kapasitas_menit: 240 })
    return new B.MemoryDb({
      work_orders: [{ id: 10, wo: 'W10', proyek: 'UJI', target: '2027-02-15' }],
      panels: [{ id: 1, wo_id: 10, no_pnl: 1, nama: 'P1', tipe: 'FS', qty: 1, checklist: { 'FS.1': { qty: 2, progress: {} }, 'FS.2': { qty: 1, progress: {} } } }],
      raw_schedule: [{ id: 50, wo_id: 10, panel_id: 1, panel: 'P1', proses: 'POTONG', schedule: { [HARI_INI_UJI]: [{ wp: 'WP1', komponen: ['FS.1', 'FS.2'] }] }, busbar_schedule: {} }],
      renhar: [], work_instructions: [], permintaan: [], fcs_tracking_komponen: [], activity_log: [], fcs_timer_kerja: [], template_jadwal_wp: [], wo_dilihat: [],
      bom_master: [['FS', 'FS.1'], ['FS', 'FS.2'], ['FSW', 'FS.1'], ['FSW', 'FS.2']].map(([tp, kd], n) => ({ id: n + 1, tipe_panel: tp, kode_komponen: kd, wp: 'WP1', nama: kd })),
      bom_proses_relevan: relG3.map(([tp, kd, p], n) => ({ id: n + 1, tipe_panel: tp, kode_komponen: kd, jenis_pekerjaan: p })),
      fcs_process_time: relG3.map(([tp, kd, p], n) => ({ id: n + 1, tipe_panel: tp, kode_komponen: kd, jenis_pekerjaan: p, menit_per_pcs: 20 })),
      fcs_kapasitas_override: kap, v_komponen_dikecualikan_aktif: [],
    })
  }
  const diam = async (db, fn) => {
    globalThis.__ujiDb = db
    const l = console.log, w = console.warn, e = console.error; console.log = () => {}; console.warn = () => {}; console.error = () => {}
    let hasil, galat = null
    try { hasil = await fn() } catch (x) { galat = String(x?.message || x) }
    console.log = l; console.warn = w; console.error = e; globalThis.__ujiDb = undefined
    return { hasil, galat }
  }
  const stel = (db) => db.baris('raw_schedule').find((r) => r.panel_id === 1 && r.proses === 'STEL' && !r.deleted_at)
  const db = dbG3()
  const r = await diam(db, () => B.workOrderService.savePanels(10, [{ id: 1, noPnl: 1, nama: 'P1', tipe: 'FSW', qty: 1 }], 'uji'))
  const aksi = db.baris('activity_log').map((x) => x.action)
  cek(!r.galat && db.baris('panels')[0].tipe === 'FSW', 'G3 ganti tipe FS->FSW tersimpan ' + (r.galat || ''))
  cek(aksi.includes('GANTI TIPE PANEL') && !aksi.includes('LENGKAPI PROSES JADWAL') && !stel(db) && r.hasil?.peringatanJadwal?.length === 0,
    'G3 TERBUKTI: tanpa kode dibuang -> perubahan kosong -> lengkapi proses TIDAK jalan, baris STEL tidak dibuat, tanpa peringatan ' + j(aksi))
  // pembanding: lengkapi proses yang dijalankan langsung PADA DATA YANG SAMA membuat baris STEL berisi FS.1 -> baris memang diperlukan
  const r2 = await diam(db, () => B.rawScheduleService.lengkapiProsesPanel(10, [1], 'uji'))
  const isiStel = JSON.stringify(stel(db)?.schedule || {})
  cek(!r2.galat && r2.hasil?.count > 0 && isiStel.includes('FS.1') && !isiStel.includes('FS.2'),
    'G3 pembanding: lengkapi langsung membuat baris STEL berisi FS.1 (proses itu memang baru diperlukan tipe FSW) ' + (r2.galat || j(r2.hasil) + ' ' + isiStel.slice(0, 120)))
}

console.log(`\n${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
