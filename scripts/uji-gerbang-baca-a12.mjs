// UJI GERBANG SISI BACA A1.2 (dev-only, tidak masuk bundel aplikasi). 24 Des 2026.
// Pakai: node scripts/uji-gerbang-baca-a12.mjs   (basis pembanding: HEAD; ganti dgn UJI_BASIS=<ref>)
// Tanpa jaringan, tanpa kunci: supabase di-stub. Membundel versi LAMA (git archive basis) & BARU (working tree) dgn esbuild,
// lalu memberi keduanya data tiruan yang SAMA (di memori, bukan DB):
//   A. peta pengecualian KOSONG (= tabel panel_komponen_status kosong, keadaan produksi) -> keluaran IDENTIK lama vs baru:
//      saringKomponenRelevan, rencanakanTempel (termasuk BUSBAR), statusTambahKomponen, jadwalLanjutanWiring, kodeJadwalAktif;
//      saringEntriDikecualikan mengembalikan array yang SAMA (referensi).
//   B. peta berisi (WIRING CONTROL '*', BUSBAR per kode, BUSBAR '*') -> tiap fungsi menyaring dgn benar; panel/proses
//      tanpa tanda tetap identik dgn versi lama.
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

const basis = process.env.UJI_BASIS || 'HEAD'
const LAMA = path.join(CACHE, 'lama')
fs.rmSync(LAMA, { recursive: true, force: true }); fs.mkdirSync(LAMA, { recursive: true })
execSync(`git archive --format=tar ${basis} src | tar -x -C "${LAMA.replace(/\\/g, '/')}"`, { cwd: AKAR, shell: 'bash' })

const stubSupabase = {
  name: 'stub-supabase',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, (a) => !a.path.startsWith('@') ? { path: 'stub', namespace: 'stub' } : undefined)
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const supabase = {}; export const supabaseRead = {}; export default {}', loader: 'js' }))
  },
}
const EKSPOR = [
  "export { saringKomponenRelevan, alasanKomponenDilewati } from './src/lib/relevansiJadwal.ts'",
  "export { rencanakanTempel } from './src/lib/tempelJadwal.ts'",
  "export { statusTambahKomponen } from './src/lib/tambahKomponen.ts'",
  "export { jadwalLanjutanWiring } from './src/lib/isiSelJadwal.ts'",
  "export { kodeJadwalAktif } from './src/lib/kodeJadwalAktif.ts'",
  "export { setGlobalProsesRelevan } from './src/lib/globalState.ts'",
  "export { bangunPetaDikecualikan, setPetaDikecualikanGlobal } from './src/lib/kodeDikecualikan.ts'",
]
async function bundel(dir, nama, tambahan = []) {
  const keluar = path.join(CACHE, nama + '.mjs')
  await build({
    stdin: { contents: [...EKSPOR, ...tambahan].join('\n'), resolveDir: dir, loader: 'ts' },
    bundle: true, format: 'esm', platform: 'node', outfile: keluar, logLevel: 'error', plugins: [stubSupabase],
    define: { 'import.meta.env': '{}' },
  })
  return import(pathToFileURL(keluar).href + '?v=' + Date.now())
}
const L = await bundel(LAMA, 'lama')
const B = await bundel(AKAR, 'baru', [
  "export { saringEntriDikecualikan } from './src/lib/kodeDikecualikan.ts'",
  "export { alasanTaruhKomponen } from './src/lib/relevansiJadwal.ts'",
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

console.log(`\n${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
