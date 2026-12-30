// UJI TANDA PER KOMPONEN WIRING - SISI BACA PROGRES (A3a, 29 Des 2026; dev-only, tidak masuk bundel aplikasi).
// Pakai: node scripts/uji-tanda-wiring-a3a.mjs [basis]   (default: HEAD bila src berubah, selain itu HEAD~1)
// Tanpa jaringan & tanpa kunci: supabase di-stub, peta tanda diisi langsung (tanpa DB). Versi LAMA (git archive basis) dan BARU
// (working tree) diberi data tiruan yang SAMA (jenis panel asli PANEL_TYPES, relevansi bom_proses_relevan tiruan):
//   (a) tanpa tanda / tanda BUSBAR saja -> semua angka progres & "proses berlaku" IDENTIK lama vs baru.
//   (b) tanda per kode WIRING mengurangi penyebut (rata-rata komponen relevan yang TIDAK bertanda).
//   (c) SEMUA komponen relevan bertanda -> proses tidak berlaku, nilai 0 (bukan fallback 0%/rata-rata palsu), overall tanpa proses itu.
//   (d) '*' tetap menang (sama dgn lama utk "berlaku" & overall; per kode + '*' = '*' saja).
//   (f) A3a.1: salinan KOMPONEN_PROSES_MAP di migrasi 20261229010000 (cadangan relevansi server) SAMA dgn konstanta TS.
//   (g) A3a.1: ekspor Excel "Progress Panel" - proses tidak berlaku = "N/A" (bukan 0%); proses berlaku identik lama.
//   (h) A3a.1: Gantt arsip - proses per komponen tidak berlaku = tanpa bar + tidakBerlaku; kode bertanda tidak menentukan
//       tanggal selesai; proses berlaku tanpa tanda identik lama.
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(AKAR, 'node_modules', '.cache', 'uji-tanda-wiring-a3a')
fs.mkdirSync(CACHE, { recursive: true })
let gagal = 0, lulus = 0
const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; if (gagal <= 40) console.log('  GAGAL:', pesan) } }
const j = (x) => JSON.stringify(x)

const kotor = execSync('git status --porcelain -- src', { cwd: AKAR }).toString().trim() !== ''
const basis = process.argv[2] || (kotor ? 'HEAD' : 'HEAD~1')
const LAMA = path.join(CACHE, 'lama')
fs.rmSync(LAMA, { recursive: true, force: true }); fs.mkdirSync(LAMA, { recursive: true })
execSync(`git archive --format=tar ${basis} src | tar -x -C "${LAMA.replace(/\\/g, '/')}"`, { cwd: AKAR, shell: 'bash' })
console.log(`   basis (versi LAMA): ${basis} = ${execSync(`git rev-parse --short ${basis}`, { cwd: AKAR }).toString().trim()}`)

const stubSupabase = {
  name: 'stub-supabase',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, (a) => !a.path.startsWith('@') ? { path: 'stub', namespace: 'stub' } : undefined)
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const supabase = {}; export const supabaseRead = {}; export default {}', loader: 'js' }))
  },
}
const EKSPOR = [
  "export * from './src/lib/panelHelpers.ts'",
  "export * as KD from './src/lib/kodeDikecualikan.ts'",
  "export { setGlobalProsesRelevan } from './src/lib/globalState.ts'",
  "export { PANEL_TYPES, ALL_PROSES, KOMPONEN_PROSES_MAP } from './src/constants/panelTypes.ts'",
  "export { hitungGanttArsip } from './src/lib/ganttArsip.ts'",
]
async function bundel(dir, nama, tambahan = []) {
  const keluar = path.join(CACHE, nama + '.mjs')
  await build({ stdin: { contents: [...EKSPOR, ...tambahan].join('\n'), resolveDir: dir, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node',
    outfile: keluar, logLevel: 'error', plugins: [stubSupabase], define: { 'import.meta.env': '{}' } })
  return import(pathToFileURL(keluar).href + '?v=' + Date.now())
}
const L = await bundel(LAMA, 'lama')
const B = await bundel(AKAR, 'baru', ["export * from './src/lib/eksporProgresPanel.ts'"])
const W = ['WIRING CONTROL', 'WIRING POWER']
const ALL = B.ALL_PROSES

// ── relevansi tiruan (bom_proses_relevan) - sama utk lama & baru ──
// Tiap jenis: kode ke-0..2 relevan WIRING CONTROL, ke-1..3 WIRING POWER, semua relevan POTONG; kode lain tanpa mapping WIRING.
const TIPE = ['FS', 'WM_MS', 'WM_POLY', 'F3B'].filter((t) => B.PANEL_TYPES[t]?.wps?.length)
const relevan = new Set(), adaMapping = new Set(), relevanW = {}
for (const t of TIPE) {
  const kodes = B.PANEL_TYPES[t].wps.flatMap((w) => w.items.map((it) => it.kode))
  relevanW[t] = { 'WIRING CONTROL': kodes.slice(0, 3), 'WIRING POWER': kodes.slice(1, 4) }
  kodes.forEach((k, i) => {
    adaMapping.add(k + '|' + t)
    relevan.add(k + '|' + t + '|POTONG')
    if (i < 3) relevan.add(k + '|' + t + '|WIRING CONTROL')
    if (i >= 1 && i < 4) relevan.add(k + '|' + t + '|WIRING POWER')
    if (i % 2 === 0) relevan.add(k + '|' + t + '|PAINTING')
  })
}
L.setGlobalProsesRelevan(relevan, adaMapping)
B.setGlobalProsesRelevan(relevan, adaMapping)

// ── data tiruan: pseudo-acak deterministik ──
let benih = 20261229
const acak = () => { benih = (benih * 1103515245 + 12345) % 2147483648; return benih / 2147483648 }
const PCT = [0, 0, 10, 25, 50, 75, 100, 100]
function buatPanel(id, tipe) {
  const cl = {}
  for (const wp of B.PANEL_TYPES[tipe].wps) for (const it of wp.items) {
    if (acak() < 0.15) continue
    const progress = {}
    for (const pr of ALL) if (acak() < 0.8) progress[pr] = PCT[Math.floor(acak() * PCT.length)]
    cl[it.kode] = { qty: acak() < 0.1 ? 0 : 1 + Math.floor(acak() * 3), progress, history: {}, progressByDate: {} }
  }
  for (const k of ['GROUND', 'NETRAL']) cl[k] = { qty: 1, progress: { BUSBAR: PCT[Math.floor(acak() * PCT.length)] } }
  return { id, nama: 'P' + id, tipe, checklist: cl, nameplate_progress: 0, yellowmark_progress: 0 }
}
const panels = []
for (let i = 0; i < 160; i++) panels.push(buatPanel(1000 + i, TIPE[i % TIPE.length]))
const ccp = {}
for (const p of panels) for (const k of Object.keys(p.checklist)) for (const pr of W) if (acak() < 0.3) ccp[`${p.id}|${k}|${pr}`] = PCT[Math.floor(acak() * PCT.length)]
const wos = [{ id: 1, panels: panels.slice(0, 80) }, { id: 2, panels: panels.slice(80) }]

const pasangTanda = (M, rows) => M.KD.setPetaDikecualikanGlobal(M.KD.bangunPetaDikecualikan(rows))
const ringkas = (M) => panels.map((p) => ({
  pg: M.calcPanelProgress(p), pgc: M.calcPanelProgressCcpAware(p, undefined, ccp), ov: M.panelOverall(p), ovc: M.panelOverallCcpAware(p, undefined, ccp),
  app: ALL.map((pr) => M.isProsesApplicableForPanel(p, pr)),
}))
const banding = (rows, pesan) => {
  pasangTanda(L, rows); pasangTanda(B, rows)
  const a = ringkas(L), b = ringkas(B)
  let beda = 0
  for (let i = 0; i < a.length; i++) if (j(a[i]) !== j(b[i])) { beda++; if (beda <= 2) console.log('    beda', panels[i].id, j(a[i]).slice(0, 200), '\n        ', j(b[i]).slice(0, 200)) }
  cek(beda === 0, `${pesan}: ${beda} panel berbeda`)
  cek(j(wos.map((w) => L.woOverall(w))) === j(wos.map((w) => B.woOverall(w))) && j(wos.map((w) => L.woOverallCcpAware(w, ccp))) === j(wos.map((w) => B.woOverallCcpAware(w, ccp))), `${pesan}: woOverall sama`)
}

console.log('(a) tanpa tanda / tanda BUSBAR saja -> identik lama vs baru')
banding([], '(a) tanpa tanda')
banding(panels.slice(0, 40).map((p) => ({ panel_id: p.id, kode_komponen: 'GROUND', proses: 'BUSBAR', status: 'tidak_diperlukan' })), '(a) tanda BUSBAR per kode')
banding(panels.slice(40, 60).map((p) => ({ panel_id: p.id, kode_komponen: '*', proses: 'BUSBAR', status: 'tidak_diperlukan' })), "(a) tanda BUSBAR '*'")

// ── pembantu nilai harapan (rumus sama dgn calcPanelProgress: rata-rata getBestProgress komponen relevan-aktif) ──
const aktifRelevan = (M, p, pr) => M.PANEL_TYPES[p.tipe].wps.flatMap((w) => w.items).filter((it) => (p.checklist[it.kode]?.qty || 0) > 0 && M.isKomponenRelevant(it.kode, p.tipe, pr)).map((it) => it.kode)
const rata = (M, p, pr, kodes) => Math.round(kodes.map((k) => M.getBestProgress(p.checklist[k], pr)).reduce((a, b) => a + b, 0) / kodes.length)
const pPartial = panels.filter((p) => aktifRelevan(B, p, 'WIRING CONTROL').length >= 2)
cek(pPartial.length >= 20, '(b) cukup panel dgn >= 2 komponen relevan WIRING CONTROL: ' + pPartial.length)

console.log('(b) tanda per kode WIRING mengurangi penyebut')
{
  const rows = [], harap = new Map()
  for (const p of pPartial) {
    const ks = aktifRelevan(B, p, 'WIRING CONTROL')
    rows.push({ panel_id: p.id, kode_komponen: ks[0], proses: 'WIRING CONTROL', status: 'tidak_diperlukan' })
    harap.set(p.id, rata(B, p, 'WIRING CONTROL', ks.slice(1)))
  }
  pasangTanda(B, rows); pasangTanda(L, [])
  let salah = 0, berubahSah = 0, lainBeda = 0, appSalah = 0
  for (const p of pPartial) {
    const pg = B.calcPanelProgress(p), lama = L.calcPanelProgress(p)
    if (pg['WIRING CONTROL'] !== harap.get(p.id)) { salah++; if (salah <= 2) console.log('    ', p.id, pg['WIRING CONTROL'], harap.get(p.id)) }
    if (pg['WIRING CONTROL'] !== lama['WIRING CONTROL']) berubahSah++
    if (ALL.some((pr) => pr !== 'WIRING CONTROL' && pg[pr] !== lama[pr])) lainBeda++
    if (!B.isProsesApplicableForPanel(p, 'WIRING CONTROL')) appSalah++
  }
  cek(salah === 0, `(b) WIRING CONTROL = rata-rata komponen relevan TANPA kode bertanda (${salah} salah)`)
  cek(berubahSah > 0, `(b) ada panel yang nilainya berubah karena tanda (${berubahSah}) - uji tidak hampa`)
  cek(lainBeda === 0, `(b) proses lain TIDAK berubah (${lainBeda} panel beda)`)
  cek(appSalah === 0, `(b) sebagian bertanda: WIRING CONTROL tetap berlaku (${appSalah} salah)`)
  // varian ccp: nilai = rata-rata getCcpAwareValue komponen tak bertanda
  let salahC = 0
  for (const p of pPartial) {
    const ks = aktifRelevan(B, p, 'WIRING CONTROL').slice(1)
    const h = Math.round(ks.map((k) => B.getCcpAwareValue(ccp, p.id, k, 'WIRING CONTROL', B.getBestProgress(p.checklist[k], 'WIRING CONTROL'))).reduce((a, b) => a + b, 0) / ks.length)
    if (B.calcPanelProgressCcpAware(p, undefined, ccp)['WIRING CONTROL'] !== h) salahC++
  }
  cek(salahC === 0, `(b) varian ccp sama aturannya (${salahC} salah)`)
  // panel yang TIDAK bertanda di peta yang sama = identik lama
  const tanpa = panels.filter((p) => !pPartial.includes(p))
  cek(tanpa.every((p) => j(B.calcPanelProgressCcpAware(p, undefined, ccp)) === j(L.calcPanelProgressCcpAware(p, undefined, ccp)) && B.panelOverallCcpAware(p, undefined, ccp) === L.panelOverallCcpAware(p, undefined, ccp)), '(b) panel tanpa tanda identik lama')
}

console.log('(c) semua komponen relevan bertanda -> proses tidak berlaku, tanpa 0% palsu')
{
  const pC = panels.filter((p) => aktifRelevan(B, p, 'WIRING POWER').length >= 1)
  const rows = pC.flatMap((p) => aktifRelevan(B, p, 'WIRING POWER').map((k) => ({ panel_id: p.id, kode_komponen: k, proses: 'WIRING POWER', status: 'tidak_dipakai' })))
  pasangTanda(B, rows); pasangTanda(L, [])
  let appSalah = 0, nilaiSalah = 0, ovSalah = 0, ovcSalah = 0, palsuLama = 0
  for (const p of pC) {
    if (B.isProsesApplicableForPanel(p, 'WIRING POWER')) appSalah++
    if (B.calcPanelProgress(p)['WIRING POWER'] !== 0 || B.calcPanelProgressCcpAware(p, undefined, ccp)['WIRING POWER'] !== 0) nilaiSalah++
    const pg = B.calcPanelProgress(p)
    const v = ALL.filter((pr) => B.isProsesApplicableForPanel(p, pr)).map((pr) => pg[pr])
    const h = v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0
    if (B.panelOverall(p) !== h) ovSalah++
    const pgc = B.calcPanelProgressCcpAware(p, undefined, ccp)
    const vc = ALL.filter((pr) => B.isProsesApplicableForPanel(p, pr)).map((pr) => pgc[pr])
    if (B.panelOverallCcpAware(p, undefined, ccp) !== (vc.length ? Math.round(vc.reduce((a, b) => a + b, 0) / vc.length) : 0)) ovcSalah++
    // overall baru = overall lama TANPA proses WIRING POWER (proses lain tidak berubah)
    const pgL = L.calcPanelProgress(p)
    const vL = ALL.filter((pr) => pr !== 'WIRING POWER' && L.isProsesApplicableForPanel(p, pr)).map((pr) => pgL[pr])
    if (B.panelOverall(p) !== (vL.length ? Math.round(vL.reduce((a, b) => a + b, 0) / vL.length) : 0)) palsuLama++
  }
  cek(pC.length >= 20, '(c) cukup panel: ' + pC.length)
  cek(appSalah === 0, `(c) semua bertanda -> WIRING POWER TIDAK berlaku (${appSalah} salah)`)
  cek(nilaiSalah === 0, `(c) nilai 0, bukan fallback rata-rata komponen tak relevan (${nilaiSalah} salah)`)
  cek(ovSalah === 0 && ovcSalah === 0, `(c) overall = rata-rata proses berlaku saja (${ovSalah}/${ovcSalah} salah)`)
  cek(palsuLama === 0, `(c) overall = overall lama tanpa WIRING POWER (${palsuLama} salah)`)
  // satu panel tersisa satu kode tak bertanda -> masih berlaku
  const p0 = pC.find((p) => aktifRelevan(B, p, 'WIRING POWER').length >= 2)
  const ks0 = aktifRelevan(B, p0, 'WIRING POWER')
  pasangTanda(B, ks0.slice(1).map((k) => ({ panel_id: p0.id, kode_komponen: k, proses: 'WIRING POWER', status: 'tidak_dipakai' })))
  cek(B.isProsesApplicableForPanel(p0, 'WIRING POWER') && B.calcPanelProgress(p0)['WIRING POWER'] === rata(B, p0, 'WIRING POWER', [ks0[0]]), '(c) satu kode tersisa -> berlaku, nilai = kode itu saja')
  // kode bertanda yang TIDAK relevan / qty 0 tidak membuat proses "semua bertanda"
  pasangTanda(B, [{ panel_id: p0.id, kode_komponen: 'KODE-LAIN', proses: 'WIRING POWER', status: 'tidak_dipakai' }])
  cek(B.isProsesApplicableForPanel(p0, 'WIRING POWER') && B.calcPanelProgress(p0)['WIRING POWER'] === L.calcPanelProgress(p0)['WIRING POWER'], '(c) tanda kode tak relevan tidak berpengaruh')
}

console.log("(d) '*' tetap menang")
{
  const pD = panels.slice(0, 50)
  const bintang = pD.map((p) => ({ panel_id: p.id, kode_komponen: '*', proses: 'WIRING CONTROL', status: 'tidak_diperlukan' }))
  pasangTanda(L, bintang); pasangTanda(B, bintang)
  let appSalah = 0, ovBeda = 0
  for (const p of pD) {
    if (B.isProsesApplicableForPanel(p, 'WIRING CONTROL') || L.isProsesApplicableForPanel(p, 'WIRING CONTROL')) appSalah++
    if (B.panelOverall(p) !== L.panelOverall(p) || B.panelOverallCcpAware(p, undefined, ccp) !== L.panelOverallCcpAware(p, undefined, ccp)) ovBeda++
  }
  cek(appSalah === 0, `(d) '*' -> tidak berlaku di lama & baru (${appSalah} salah)`)
  cek(ovBeda === 0, `(d) '*' -> overall sama dgn lama (${ovBeda} beda)`)
  const plus = [...bintang, ...pD.map((p) => ({ panel_id: p.id, kode_komponen: aktifRelevan(B, p, 'WIRING CONTROL')[0] || 'X', proses: 'WIRING CONTROL', status: 'tidak_dipakai' }))]
  const hanya = ringkas(B)
  pasangTanda(B, plus)
  cek(j(ringkas(B)) === j(hanya), "(d) '*' + tanda per kode = '*' saja")
}

console.log('(e) helper semuaKodeRelevanDitandai')
{
  const K = B.KD
  const peta = K.bangunPetaDikecualikan([
    { panel_id: 1, kode_komponen: 'A', proses: 'WIRING CONTROL' }, { panel_id: 1, kode_komponen: 'B', proses: 'WIRING CONTROL' },
    { panel_id: 2, kode_komponen: '*', proses: 'WIRING POWER' }, { panel_id: 3, kode_komponen: '*', proses: 'POTONG' },
  ])
  cek(K.semuaKodeRelevanDitandai(1, 'WIRING CONTROL', ['A', 'B'], peta) === true, '(e) semua bertanda -> true')
  cek(K.semuaKodeRelevanDitandai(1, 'WIRING CONTROL', ['A', 'B', 'C'], peta) === false, '(e) satu belum -> false')
  cek(K.semuaKodeRelevanDitandai(1, 'WIRING CONTROL', [], peta) === false, '(e) daftar kosong -> false')
  cek(K.semuaKodeRelevanDitandai('2', 'WIRING POWER', ['Z'], peta) === true, "(e) '*' -> true (id teks)")
  cek(K.semuaKodeRelevanDitandai(3, 'POTONG', ['Z'], peta) === false, "(e) '*' proses tak boleh dibuang peta -> false")
  cek(K.semuaKodeRelevanDitandai(9, 'WIRING CONTROL', ['A'], peta) === false, '(e) tanpa tanda -> false')
}
pasangTanda(B, []); pasangTanda(L, [])

console.log('(f) salinan KOMPONEN_PROSES_MAP di SQL = konstanta TS')
{
  const sql = fs.readFileSync(path.join(AKAR, 'supabase/migrations/20261229010000_komponen_status_cek_wiring.sql'), 'utf8')
  const larik = (nama) => { const m = sql.match(new RegExp(nama + ' constant text\\[\\] := array\\[([^\\]]*)\\]')); return m ? [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]).sort() : null }
  const M = B.KOMPONEN_PROSES_MAP
  const semua = Object.keys(M).sort()
  cek(j(larik('c_map_semua')) === j(semua), '(f) c_map_semua = kunci KOMPONEN_PROSES_MAP: ' + (larik('c_map_semua') || []).length + ' vs ' + semua.length)
  cek(j(larik('c_map_wiring_control')) === j(semua.filter((k) => M[k].includes('WIRING CONTROL'))), '(f) c_map_wiring_control sama')
  cek(j(larik('c_map_wiring_power')) === j(semua.filter((k) => M[k].includes('WIRING POWER'))), '(f) c_map_wiring_power sama')
  const rb = fs.readFileSync(path.join(AKAR, 'supabase/rollback/20261229010000_komponen_status_cek_wiring_rollback.sql'), 'utf8')
  const asli = fs.readFileSync(path.join(AKAR, 'supabase/migrations/20261221020000_komponen_status_rpc.sql'), 'utf8').replace(/\r\n/g, '\n')
  const potong = (t) => { const x = t.replace(/\r\n/g, '\n'); const a = x.indexOf('-- Validasi panel + kode. p_boleh_arsip'); return x.slice(a, x.indexOf('end $$;', a) + 7) }
  cek(potong(rb) === potong(asli) && potong(rb).length > 500, '(f) rollback = definisi _pks_cek asli 20261221020000 persis')
  cek(/raise exception 'Rollback DIHENTIKAN/.test(rb) && rb.indexOf('Rollback DIHENTIKAN') < rb.indexOf('create or replace function'), '(f) rollback: penjaga tanda per kode WIRING sebelum create')
  for (const [nm, t] of [['migrasi', sql], ['rollback', rb]]) {
    cek((t.match(/\$\$/g) || []).length % 2 === 0 && !/(^|[^$])\$([^$]|$)/.test(t.replace(/\$\$/g, '')), `(f) ${nm}: pasangan $$ seimbang, tanpa $ tunggal`)
  }
  cek(rb.lastIndexOf('commit;') < rb.lastIndexOf('select pg_get_functiondef'), '(f) rollback: SELECT akhir sesudah commit')
}

console.log('(f2) T1: salinan KOMPONEN_PROSES_MAP di migrasi 20261230010000 (7 proses mekanik + WIRING + semua) = konstanta TS')
{
  const sql = fs.readFileSync(path.join(AKAR, 'supabase/migrations/20261230010000_komponen_status_tanda_mekanik.sql'), 'utf8')
  const larik = (nama) => { const m = sql.match(new RegExp(nama + ' constant text\\[\\] := array\\[([^\\]]*)\\]')); return m ? [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]).sort() : null }
  const M = B.KOMPONEN_PROSES_MAP
  const semua = Object.keys(M).sort()
  cek(j(larik('c_map_semua')) === j(semua), '(f2) c_map_semua sama')
  for (const p of ['WIRING CONTROL', 'WIRING POWER', 'POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT']) {
    const nama = 'c_map_' + p.toLowerCase().replace(' ', '_')
    const harap = semua.filter((k) => M[k].includes(p))
    cek(harap.length > 0 && j(larik(nama)) === j(harap), `(f2) ${nama} sama (${(larik(nama) || []).length} vs ${harap.length})`)
    cek(new RegExp(`when '${p}' then ${nama}\\b`).test(sql), `(f2) case p_proses memetakan ${p} -> ${nama}`)
  }
  // salinan baru = salinan A3a utk 3 larik lama (tidak ada perubahan diam-diam)
  const sqlA = fs.readFileSync(path.join(AKAR, 'supabase/migrations/20261229010000_komponen_status_cek_wiring.sql'), 'utf8')
  const larikA = (nama) => { const m = sqlA.match(new RegExp(nama + ' constant text\\[\\] := array\\[([^\\]]*)\\]')); return m ? m[1].replace(/\s+/g, ' ') : null }
  const larikB = (nama) => { const m = sql.match(new RegExp(nama + ' constant text\\[\\] := array\\[([^\\]]*)\\]')); return m ? m[1].replace(/\s+/g, ' ') : null }
  for (const n of ['c_map_semua', 'c_map_wiring_control', 'c_map_wiring_power']) cek(larikA(n) && larikA(n) === larikB(n), `(f2) ${n} = teks A3a persis`)
}

console.log('(g) ekspor Excel: proses tidak berlaku = N/A')
{
  const barisLama = (w, p) => { const pd = L.calcPanelProgress(p); return [w.wo, w.proyek, p.nama || p.name, p.tipe, Object.values(p.checklist || {}).reduce((a, c) => a + (c.qty || 0), 0), L.panelOverall(p) + '%', ...ALL.map((pr) => (pd[pr] || 0) + '%')] }
  const w0 = { wo: 'WO-1', proyek: 'PRJ' }
  const banding = (pesan) => {
    let bedaBerlaku = 0, salahNA = 0, adaNA = 0
    for (const p of panels) {
      const a = barisLama(w0, p), b = B.barisProgresPanelEkspor(w0, p)
      // OVERALL = panelOverall versi BARU (A3a mengubah overall saat ada tanda; dibandingkan terpisah di (a)-(d))
      if (j(a.slice(0, 5)) !== j(b.slice(0, 5)) || b[5] !== B.panelOverall(p) + '%') bedaBerlaku++
      ALL.forEach((pr, i) => {
        if (B.isProsesApplicableForPanel(p, pr)) { if (a[6 + i] !== b[6 + i]) bedaBerlaku++ }
        else { adaNA++; if (b[6 + i] !== B.TEKS_TIDAK_BERLAKU_EKSPOR) salahNA++ }
      })
    }
    return { bedaBerlaku, salahNA, adaNA }
  }
  pasangTanda(L, []); pasangTanda(B, [])
  const t0 = banding()
  cek(t0.bedaBerlaku === 0, `(g) tanpa tanda: kolom berlaku identik lama (${t0.bedaBerlaku} beda)`)
  cek(t0.salahNA === 0, `(g) tanpa tanda: proses tidak berlaku = N/A (${t0.salahNA} salah dari ${t0.adaNA})`)
  console.log(`    info: tanpa tanda ${t0.adaNA} sel proses-tidak-berlaku kini "N/A" (dulu angka cadangan)`)
  cek(j(B.KEPALA_PROGRES_PANEL_EKSPOR) === j(['WO', 'PROYEK', 'PANEL', 'TIPE', 'QTY', 'OVERALL', ...ALL]), '(g) kepala kolom sama')
  const pC = panels.filter((p) => aktifRelevan(B, p, 'WIRING POWER').length >= 1)
  const rows = pC.flatMap((p) => aktifRelevan(B, p, 'WIRING POWER').map((k) => ({ panel_id: p.id, kode_komponen: k, proses: 'WIRING POWER', status: 'tidak_dipakai' })))
  pasangTanda(B, rows); pasangTanda(L, rows)
  const iWP = 6 + ALL.indexOf('WIRING POWER')
  cek(pC.every((p) => B.barisProgresPanelEkspor(w0, p)[iWP] === 'N/A'), '(g) semua WIRING POWER bertanda -> N/A (bukan 0%)')
  cek(pC.some((p) => barisLama(w0, p)[iWP] !== 'N/A'), '(g) uji tidak hampa: rumus lama mencetak angka')
  const t1 = banding()
  cek(t1.bedaBerlaku === 0 && t1.salahNA === 0, `(g) dgn tanda: berlaku identik lama, tidak berlaku N/A (${t1.bedaBerlaku}/${t1.salahNA})`)
  pasangTanda(B, []); pasangTanda(L, [])
}

console.log('(h) Gantt arsip')
{
  const TGL = (d) => `2026-12-${String(d).padStart(2, '0')}T08:00:00.000Z`
  const dataGantt = (p) => {
    const timer = [], checkpoint = []
    for (const pr of ['POTONG', 'PAINTING', 'WIRING CONTROL', 'WIRING POWER']) for (const k of Object.keys(p.checklist)) {
      if (acak() < 0.5 || !(p.checklist[k].qty > 0)) continue
      const d = 1 + Math.floor(acak() * 20)
      timer.push({ proses: pr, tahap: null, kode_komponen: k, mulai: TGL(d), selesai: TGL(d + 1), progress: p.checklist[k].progress?.[pr] ?? 0 })
      if ((p.checklist[k].progress?.[pr] ?? 0) >= 100) checkpoint.push({ proses: pr, kode_komponen: k, checkpoint: 100, ts: TGL(d + 1), tanggal: null })
    }
    return { timer, checkpoint }
  }
  const DATA = new Map(panels.map((p) => [p.id, dataGantt(p)]))
  const pArsip = (p) => ({ ...p, diarsipkan_pada: TGL(28), progress_snapshot: 50 })
  const HARI = TGL(29)
  pasangTanda(L, []); pasangTanda(B, [])
  let beda = 0, tbSalah = 0, tbInfo = 0
  for (const p of panels) {
    const a = L.hitungGanttArsip(pArsip(p), DATA.get(p.id), HARI), b = B.hitungGanttArsip(pArsip(p), DATA.get(p.id), HARI)
    b.forEach((rb, i) => {
      const per = ['POTONG', 'PAINTING', 'RAKIT', 'PASANG KOMPONEN', 'WIRING CONTROL', 'WIRING POWER'].includes(rb.key)
      if (per && !B.isProsesApplicableForPanel(p, rb.key)) { if (!rb.tidakBerlaku || rb.bars.length) tbSalah++; if (a[i].bars.length) tbInfo++ }
      else if (j(a[i]) !== j(rb)) beda++
    })
  }
  cek(beda === 0, `(h) tanpa tanda: baris berlaku identik lama (${beda} beda)`)
  cek(tbSalah === 0, `(h) tanpa tanda: proses per komponen tidak berlaku -> tidakBerlaku tanpa bar (${tbSalah} salah)`)
  console.log(`    info: tanpa tanda ${tbInfo} baris tidak-berlaku yang dulu punya bar kini "Tidak berlaku"`)
  // semua relevan WIRING POWER bertanda -> tidakBerlaku (dulu bar "belum selesai")
  const pC = panels.filter((p) => aktifRelevan(B, p, 'WIRING POWER').length >= 1 && DATA.get(p.id).timer.some((t) => t.proses === 'WIRING POWER'))
  const rows = pC.flatMap((p) => aktifRelevan(B, p, 'WIRING POWER').map((k) => ({ panel_id: p.id, kode_komponen: k, proses: 'WIRING POWER', status: 'tidak_dipakai' })))
  pasangTanda(B, rows); pasangTanda(L, rows)
  const baris = (M, p) => M.hitungGanttArsip(pArsip(p), DATA.get(p.id), HARI).find((x) => x.key === 'WIRING POWER')
  cek(pC.length >= 10, '(h) cukup panel bertimer WIRING POWER: ' + pC.length)
  cek(pC.every((p) => baris(B, p).tidakBerlaku === true && baris(B, p).bars.length === 0), '(h) semua bertanda -> tidakBerlaku, tanpa bar')
  if (pC.some((p) => baris(L, p).tidakBerlaku)) console.log('    info: basis sudah berisi perbaikan Gantt A3a.1 - pemeriksaan "versi lama menggambar bar" dilewati (jalankan dgn basis f23fb28)')
  else cek(pC.some((p) => baris(L, p).bars.length > 0 && !baris(L, p).bars[0].selesai), '(h) uji tidak hampa: versi lama menggambar bar belum selesai')
  // kode bertanda tidak menentukan tanggal selesai
  const tp = TIPE[0], ks = relevanW[tp]['WIRING CONTROL']
  const cl = {}; for (const k of ks) cl[k] = { qty: 1, progress: { 'WIRING CONTROL': 100 } }
  const pk = { id: 9001, nama: 'P9001', tipe: tp, checklist: cl, diarsipkan_pada: TGL(28), progress_snapshot: 50 }
  const dk = { timer: ks.map((k, i) => ({ proses: 'WIRING CONTROL', tahap: null, kode_komponen: k, mulai: TGL(1 + i), selesai: TGL(2 + i), progress: 100 })),
    checkpoint: ks.map((k, i) => ({ proses: 'WIRING CONTROL', kode_komponen: k, checkpoint: 100, ts: TGL(i === ks.length - 1 ? 25 : 10 + i), tanggal: null })) }
  const selWC = (M) => M.hitungGanttArsip(pk, dk, HARI).find((x) => x.key === 'WIRING CONTROL').bars[0]?.selesai
  pasangTanda(B, []); pasangTanda(L, [])
  cek(selWC(B) === TGL(25) && selWC(L) === TGL(25), '(h) tanpa tanda: selesai = komponen terakhir (tgl 25)')
  const tanda = [{ panel_id: 9001, kode_komponen: ks[ks.length - 1], proses: 'WIRING CONTROL', status: 'tidak_diperlukan' }]
  pasangTanda(B, tanda); pasangTanda(L, tanda)
  cek(selWC(B) === TGL(10 + ks.length - 2), `(h) kode terakhir bertanda -> selesai = komponen tak bertanda terakhir (${selWC(B)})`)
  pasangTanda(B, []); pasangTanda(L, [])
}

console.log(`${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
