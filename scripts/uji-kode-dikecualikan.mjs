// UJI KODE DIKECUALIKAN (dev-only, tidak masuk bundel aplikasi). 23 Des 2026 - tahap 2 / A1 BUSBAR "tidak diperlukan" (sisi BACA).
// Pakai: node scripts/uji-kode-dikecualikan.mjs   (basis pembanding: git merge-base HEAD origin/main; ganti dgn UJI_BASIS=<ref>)
// Tanpa jaringan, tanpa kunci: supabase di-stub. Membundel versi LAMA (git archive basis) dan versi BARU (working tree) dgn esbuild,
// lalu memberi keduanya data tiruan yang SAMA:
//   A. peta pengecualian KOSONG  -> semua angka & daftar IDENTIK lama vs baru (termasuk selisih Detail Progress vs Summary).
//   B. peta berisi               -> kode bertanda hanya MENGURANGI daftar/penyebut; panel/proses lain tidak terpengaruh.
//   C. pemuat (muatKodeDikecualikan): paginasi .range, potongan <= 1000 panel, gagal-aman.
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(AKAR, 'node_modules', '.cache', 'uji-kode-dikecualikan')
let gagal = 0, lulus = 0
const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; if (gagal <= 40) console.log('  GAGAL:', pesan) } }
// id acak idBaru() (laporanOutstanding: waktu + Math.random) dinormalkan - beda antar panggilan, bukan beda logika
const j = (x) => JSON.stringify(x, (k, v) => (k === 'id' && typeof v === 'string' && /^[0-9a-z]+-[0-9a-z]+-[0-9a-z]{1,4}$/.test(v) ? '<id>' : v))
const sama = (a, b, pesan) => cek(j(a) === j(b), `${pesan}: ${j(a)?.slice(0, 300)} != ${j(b)?.slice(0, 300)}`)

// ── bundel lama & baru ──
const basis = process.env.UJI_BASIS || execSync('git merge-base HEAD origin/main', { cwd: AKAR }).toString().trim()
const LAMA = path.join(CACHE, 'lama')
fs.rmSync(LAMA, { recursive: true, force: true }); fs.mkdirSync(LAMA, { recursive: true })
execSync(`git archive --format=tar ${basis} src | tar -x -C "${LAMA.replace(/\\/g, '/')}"`, { cwd: AKAR, shell: 'bash' })

const stubSupabase = {
  name: 'stub-supabase',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, (a) => (a.importer.includes(`${path.sep}lib${path.sep}`) || a.path.includes('lib/supabase')) && !a.path.startsWith('@')
      ? { path: 'stub', namespace: 'stub' } : undefined)
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const supabase = {}; export const supabaseRead = {}; export default {}', loader: 'js' }))
  },
}
const EKSPOR = [
  "export * from './src/lib/panelHelpers.ts'",
  "export { kodeBusbarBisaDipindah } from './src/lib/jadwalPindah.ts'",
  "export { turunkanPekerjaanPanel, buatPrioritasMingguIni } from './src/lib/laporanOutstanding.ts'",
  "export { prosesBelumSelesai } from './src/lib/cekSebelumArsip.ts'",
  "export { susunPivot } from './src/lib/rawPivot.ts'",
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
  "export * from './src/lib/kodeDikecualikan.ts'",
  "export { bacaKomponenDikecualikan, muatKodeDikecualikanGlobal, MAKS_PANEL_PER_PANGGILAN } from './src/lib/muatKodeDikecualikan.ts'",
  "export { progresTanpaJadwal, timerKodeTidakDiperlukan } from './src/lib/cekKesehatanBusbar.ts'",
])

// ── data tiruan ──
let benih = 20261223
const acak = () => { benih = (benih * 1103515245 + 12345) % 2147483648; return benih / 2147483648 }
const pilih = (arr) => arr[Math.floor(acak() * arr.length)]
const TIPE = ['FS', 'F3B', 'WM_MS', 'WM_POLY', 'BUSBAR', 'LVMDP', 'OU_FS', undefined]
const HARI = ['2026-12-18', '2026-12-19', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']
const HARI_INI = '2026-12-23'
const PCT = [0, 0, 10, 25, 50, 75, 99, 100, 100]

function clBusbar() {
  const r = acak(), c = { qty: 1, progress: {}, progressByDate: {}, history: {} }
  if (r < 0.2) return undefined
  if (r < 0.35) { c.progress.BUSBAR = 0; return c } // entri 0% (kasus PP-ESC)
  const p = pilih(PCT)
  c.progress.BUSBAR = p
  if (acak() < 0.7) c.progressByDate.BUSBAR = { [pilih(HARI)]: p }
  if (acak() < 0.5) c.history.BUSBAR = [{ pct: Math.max(0, p - 10), ts: '2026-12-20T03:00:00Z', tanggal: '2026-12-20' }, { pct: p, ts: '2026-12-22T03:00:00Z', tanggal: '2026-12-22' }]
  if (acak() < 0.5) c.busbarTahap = { FABRIKASI: { progress: Math.min(100, p + 20) }, PLATING: { progress: p } }
  if (acak() < 0.1) c.progress.BUSBAR = undefined // hanya history/progressByDate
  return c
}
function buatPanel(id) {
  const tipe = pilih(TIPE)
  const master = L.getBusbarKomponen(tipe)
  const checklist = {}
  for (const k of master) { const c = clBusbar(); if (c) checklist[k] = c }
  // komponen mekanik + proses lain (supaya calcPanelProgress punya isi selain BUSBAR)
  const itemTipe = (L.getEffCfgGlobal(tipe)?.wps || []).flatMap((w) => w.items || []).map((i) => i.kode)
  for (const k of [...itemTipe.slice(0, 3), 'FS.99']) if (acak() < 0.7) checklist[k] = { qty: pilih([0, 1, 2]), progress: { POTONG: pilih(PCT), BENDING: pilih(PCT), PAINTING: pilih(PCT) } }
  if (acak() < 0.3) checklist.MARKED = { progress: { 'QC TEST': pilih([0, 100]), PACKING: pilih([0, 100]) } }
  const busbar_progress = acak() < 0.3 ? Object.fromEntries(master.slice(0, 3).map((k) => [k, pilih([0, 0, 40, 100])])) : (acak() < 0.5 ? {} : undefined)
  if (acak() < 0.1 && busbar_progress) busbar_progress['KODE-LAMA'] = 30 // key legacy di luar master
  return { id, nama: 'P' + id, tipe, checklist, busbar_progress, nameplate_progress: pilih([0, 100]), yellowmark_progress: pilih([0, 50]),
    // status QC/PACKING dibaca statusPenandaPanel dari qc_checklist._global.status & packing_done (cabang "panel tuntas tanpa busbar")
    qc_checklist: acak() < 0.3 ? { _global: { status: pilih(['complete', 'complete', 'in_progress']) } } : undefined, packing_done: acak() < 0.25 }
}
function buatRaw(panel, rawId) {
  const rows = []
  const master = L.getBusbarKomponen(panel.tipe)
  if (acak() < 0.75) {
    const busbar_schedule = {}, busbar_jejak = {}
    for (const h of HARI) if (acak() < 0.4) {
      busbar_schedule[h] = master.filter(() => acak() < 0.5)
      if (acak() < 0.15) busbar_schedule[h].push('KODE-ASING') // kode di luar master (template lama)
      if (busbar_schedule[h].length && acak() < 0.3) busbar_jejak[h] = { [busbar_schedule[h][0]]: '2026-12-24' }
    }
    rows.push({ id: rawId, panel_id: panel.id, panelId: panel.id, proses: 'BUSBAR', schedule: {}, busbar_schedule, busbar_jejak, proyek: 'PRJ', panel: panel.nama })
  }
  if (acak() < 0.6) rows.push({ id: rawId + 1, panel_id: panel.id, proses: 'POTONG', proyek: 'PRJ', panel: panel.nama,
    schedule: { [pilih(HARI)]: [{ wp: 'WP1', komponen: ['FS.1', 'FS.2'] }] } })
  if (acak() < 0.3) rows.push({ id: rawId + 2, panel_id: panel.id, proses: 'QC TEST', proyek: 'PRJ', panel: panel.nama, schedule: { [pilih(HARI)]: [{ wp: 'QC', komponen: ['MARKED'] }] } })
  return rows
}
const panels = [], raw = []
for (let i = 1; i <= 600; i++) { const p = buatPanel(1000 + i); panels.push(p); raw.push(...buatRaw(p, 50000 + i * 10)) }
// kasus pasti: panel kosong, panel tanpa tipe, panel tanpa checklist, rawData kosong
panels.push({ id: 9001, tipe: 'FS', checklist: {} }, { id: 9002, checklist: null }, { id: 9003, tipe: 'WM_MS' },
  // panel tuntas (QC complete + packing) tanpa data busbar -> BUSBAR tidak berlaku; 9005 punya data busbar -> tetap berlaku
  { id: 9004, tipe: 'FS', checklist: {}, qc_checklist: { _global: { status: 'complete' } }, packing_done: true },
  { id: 9005, tipe: 'WM_MS', checklist: { LINE: { progress: { BUSBAR: 60 } } }, qc_checklist: { _global: { status: 'complete' } }, packing_done: true })
const ccpMap = {}
for (const p of panels.slice(0, 200)) for (const k of Object.keys(p.checklist || {})) if (acak() < 0.2) ccpMap[`${p.id}|${k}|BUSBAR`] = pilih(PCT)
const woData = [{ id: 1, wo: '100', proyek: 'PRJ', target: '2026-12-30', panels }]
const ctxPivot = (b) => ({ panelById: new Map(panels.map((p) => [p.id, p])), cfgTipe: (t) => b.getEffCfgGlobal(t), wiringHariKerjaMap: {} })

// semua keluaran pembaca utk satu bundel
function keluaran(M) {
  const o = {}
  for (const p of panels) {
    o[p.id] = {
      daftarDetail: M.getPanelBusbarKomponen(p, raw),       // Detail Progress / Task Monitoring (pakai jadwal)
      daftarSummary: M.getPanelBusbarKomponen(p),           // Manajemen WO / Summary (tanpa jadwal)
      calcDetail: M.calcPanelProgress(p, raw), calcSummary: M.calcPanelProgress(p),
      ccpDetail: M.calcPanelProgressCcpAware(p, raw, ccpMap), ccpSummary: M.calcPanelProgressCcpAware(p, undefined, ccpMap),
      overallDetail: M.panelOverall(p, raw), overallSummary: M.panelOverall(p),
      overallCcp: M.panelOverallCcpAware(p, undefined, ccpMap), overallCcpDetail: M.panelOverallCcpAware(p, raw, ccpMap),
      applicable: M.isProsesApplicableForPanel(p, 'BUSBAR'),
      arsip: M.prosesBelumSelesai(p, ccpMap),
      outstanding: ['V1', 'V2', 'V3'].map((v) => M.turunkanPekerjaanPanel(p, raw, HARI_INI, { varian: v })),
    }
  }
  o.pindah = raw.filter((r) => r.proses === 'BUSBAR').map((r) => HARI.map((h) => M.kodeBusbarBisaDipindah(r, panels.find((p) => p.id === r.panel_id)?.checklist, h)))
  o.prioritas = M.buatPrioritasMingguIni(woData, raw, HARI_INI)
  o.woOverall = M.woOverall(woData[0]); o.woCcp = M.woOverallCcpAware(woData[0], ccpMap)
  o.pivot = M.susunPivot(raw, ctxPivot(M))
  return o
}

// ── A. peta KOSONG: identik ──
console.log(`Basis pembanding: ${basis.slice(0, 7)}  | ${panels.length} panel, ${raw.length} baris raw_schedule tiruan`)
B.setPetaDikecualikanGlobal(new Map())
const kL = keluaran(L), kB = keluaran(B)
let bedaA = 0
for (const k of Object.keys(kL)) if (j(kL[k]) !== j(kB[k])) { bedaA++; sama(kB[k], kL[k], `A. peta kosong - ${k}`) }
cek(bedaA === 0, `A. ${bedaA} kelompok keluaran beda`)
const selisih = panels.filter((p) => j(kB[p.id].calcDetail.BUSBAR) !== j(kB[p.id].calcSummary.BUSBAR)).length
cek(selisih > 0, 'A. fixture harus memuat selisih Detail Progress vs Summary (supaya terbukti dipertahankan)')
console.log(`A. peta kosong: ${Object.keys(kL).length} kelompok keluaran identik lama vs baru; selisih Detail vs Summary BUSBAR tetap ada di ${selisih} panel (lama & baru sama).`)

const tuntas = panels.filter((p) => !kB[p.id].applicable).length
cek(tuntas > 0, 'A. fixture harus memuat panel tuntas (BUSBAR tidak berlaku) supaya cabang itu teruji')
console.log('   cabang panel tuntas tanpa busbar (BUSBAR tidak berlaku) teruji di ' + tuntas + ' panel.')
const v0 = B.versiDikecualikanGlobal(); B.setPetaDikecualikanGlobal(new Map()); B.setPetaDikecualikanGlobal(B.bangunPetaDikecualikan([]))
cek(B.versiDikecualikanGlobal() === v0, 'versi tidak naik bila isi peta sama (tidak render ulang tiap tab aktif)')
B.setPetaDikecualikanGlobal(B.bangunPetaDikecualikan([{ panel_id: 1, kode_komponen: 'LINE', proses: 'BUSBAR' }])); cek(B.versiDikecualikanGlobal() === v0 + 1, 'versi naik bila isi berubah')
B.setPetaDikecualikanGlobal(new Map())
// helper murni: referensi sama bila tanpa pengecualian
const arr = ['LINE', 'NETRAL']
cek(B.saringKodeDikecualikan(arr, 1, 'BUSBAR', new Map()) === arr, 'saring: peta kosong -> array yang sama')
cek(B.daftarBusbarAktif(arr, undefined) === arr, 'saring: panel undefined -> array yang sama')
cek(B.daftarBusbarAktif(arr, NaN) === arr, 'saring: panel NaN -> array yang sama')

// ── B. peta BERISI ──
// panel FS yg calcPanelProgress-nya benar2 sampai ke cabang BUSBAR (ada komponen mekanik aktif) & rata2 busbar > 0
const pFS = panels.find((p) => p.tipe === 'FS' && raw.some((r) => r.panel_id === p.id && r.proses === 'BUSBAR') && L.getPanelBusbarKomponen(p, raw).length >= 3
  && L.calcPanelProgress(p, raw).BUSBAR > 0 && L.getBusbarProgress(p, L.getPanelBusbarKomponen(p, raw)[0]) > 0)
const dLama = L.getPanelBusbarKomponen(pFS, raw)
const kodeX = dLama[0]
B.setPetaDikecualikanGlobal(B.bangunPetaDikecualikan([
  { panel_id: String(pFS.id), kode_komponen: kodeX, proses: 'BUSBAR', status: 'tidak_diperlukan' }, // panel_id teks -> tetap cocok
  { panel_id: pFS.id, kode_komponen: dLama[1], proses: 'POTONG', status: 'tidak_dipakai' },         // proses lain -> tidak memengaruhi BUSBAR
  { panel_id: null, kode_komponen: 'X', proses: 'BUSBAR' }, { panel_id: 5, kode_komponen: '', proses: 'BUSBAR' }, // baris rusak diabaikan
]))
const dBaru = B.getPanelBusbarKomponen(pFS, raw)
sama(dBaru, dLama.filter((k) => k !== kodeX), 'B. daftar Detail = daftar lama tanpa kode bertanda (urutan tetap)')
const harapPct = (() => { const v = dLama.filter((k) => k !== kodeX).map((k) => B.getBusbarProgress(pFS, k)); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0 })()
sama(B.calcPanelProgress(pFS, raw).BUSBAR, harapPct, 'B. % BUSBAR = rata-rata kode yang tersisa (penyebut berkurang)')
// Outstanding (laporanOutstanding:177-186): unit BUSBAR dari busbar_schedule s.d. hari ini - kode bertanda tidak jadi unit
const unitBB = (M) => j(M.turunkanPekerjaanPanel(pFS, raw, HARI_INI, { varian: 'V1' }).filter((x) => /BUSBAR/.test(j(x))))
const adaDiJadwal = raw.some((x) => x.panel_id === pFS.id && x.proses === 'BUSBAR' && Object.entries(x.busbar_schedule).some(([t, ks]) => t <= HARI_INI && ks.includes(kodeX)))
cek(!adaDiJadwal || unitBB(L).includes(kodeX), 'B. fixture: versi lama memuat kode bertanda di laporan Outstanding')
cek(!unitBB(B).includes(kodeX), 'B. laporan Outstanding tidak memuat kode bertanda')
for (const h of HARI) {
  const r = raw.find((x) => x.panel_id === pFS.id && x.proses === 'BUSBAR')
  cek(!B.kodeBusbarBisaDipindah(r, pFS.checklist, h).includes(kodeX), `B. ${h}: kode bertanda tidak ditawarkan utk dipindah`)
  sama(B.kodeBusbarBisaDipindah(r, pFS.checklist, h), L.kodeBusbarBisaDipindah(r, pFS.checklist, h).filter((k) => k !== kodeX), `B. ${h}: kode lain tetap boleh dipindah`)
}
// panel lain tidak berubah
const kB2 = keluaran(B)
let bedaLain = 0
for (const p of panels) if (p.id !== pFS.id && j(kB2[p.id]) !== j(kL[p.id])) bedaLain++
cek(bedaLain === 0, `B. ${bedaLain} panel lain ikut berubah (harus 0)`)
// semua kode panel ditandai -> daftar kosong (aturan "semua dikecualikan" = keputusan tahap 3, rumus tidak diubah)
B.setPetaDikecualikanGlobal(B.bangunPetaDikecualikan(dLama.map((k) => ({ panel_id: pFS.id, kode_komponen: k, proses: 'BUSBAR' }))))
sama(B.getPanelBusbarKomponen(pFS, raw), [], 'B. semua kode bertanda -> daftar kosong')
console.log(`B. peta berisi: panel ${pFS.id} (${pFS.tipe}) kode ${kodeX} dikurangi; ${panels.length - 1} panel lain identik.`)
B.setPetaDikecualikanGlobal(new Map())

// ── C. pemuat ──
function dbTiruan({ total = 0, galat = null, galatHalaman = -1 } = {}) {
  const log = []
  const rows = Array.from({ length: total }, (_, i) => ({ panel_id: 1 + (i % 3000), kode_komponen: 'K' + i, proses: 'BUSBAR', status: 'tidak_diperlukan', status_id: i + 1 }))
  return {
    log,
    from(view) {
      const q = { view, ids: null, dari: 0, sampai: 0, urut: [] }
      const api = {
        select() { return api }, in(_k, ids) { q.ids = ids; return api }, order(k) { q.urut.push(k); return api },
        range(a, b) {
          q.dari = a; q.sampai = b; log.push({ ...q, ids: q.ids ? q.ids.length : null })
          if (galat || (galatHalaman >= 0 && a / 1000 === galatHalaman)) return Promise.resolve({ data: null, error: galat || { message: 'putus' } })
          const sumber = q.ids ? rows.filter((r) => q.ids.includes(r.panel_id)) : rows
          return Promise.resolve({ data: sumber.slice(a, b + 1), error: null })
        },
      }
      return api
    },
  }
}
const db1 = dbTiruan({ total: 2500 })
const semua = await B.bacaKomponenDikecualikan(db1)
sama(semua.length, 2500, 'C. 2500 baris terbaca lengkap')
sama(db1.log.map((x) => [x.dari, x.sampai]), [[0, 999], [1000, 1999], [2000, 2999]], 'C. paginasi .range 1000')
cek(db1.log.every((x) => x.view === 'v_komponen_dikecualikan_aktif' && x.urut.includes('status_id')), 'C. view benar & urutan tetap (status_id)')
const db2 = dbTiruan({ total: 10 })
await B.bacaKomponenDikecualikan(db2, Array.from({ length: 2500 }, (_, i) => i + 1).concat([1, 'x', null]))
cek(db2.log.length === 3 && db2.log.every((x) => x.ids <= B.MAKS_PANEL_PER_PANGGILAN), `C. 2500 panel -> 3 potongan <= 1000 (${j(db2.log.map((x) => x.ids))})`)
const db3 = dbTiruan()
sama(await B.bacaKomponenDikecualikan(db3, []), [], 'C. daftar panel kosong -> tanpa panggilan'); sama(db3.log.length, 0, 'C. tanpa panggilan')
// gagal-aman
const errAsli = console.error; let tercatat = 0; console.error = () => { tercatat++ }
B.setPetaDikecualikanGlobal(B.bangunPetaDikecualikan([{ panel_id: pFS.id, kode_komponen: kodeX, proses: 'BUSBAR' }]))
const ok1 = await B.muatKodeDikecualikanGlobal(dbTiruan({ galat: { message: 'relation does not exist' } }))
const ok2 = await B.muatKodeDikecualikanGlobal(dbTiruan({ total: 1500, galatHalaman: 1 }))
console.error = errAsli
cek(ok1 === false && ok2 === false, 'C. gagal -> false'); cek(tercatat === 2, `C. galat dicatat (${tercatat}x)`)
cek(B.petaDikecualikanGlobal().size === 0, 'C. gagal -> peta kosong (tidak ada pengecualian, bukan data setengah)')
sama(B.getPanelBusbarKomponen(pFS, raw), dLama, 'C. gagal -> daftar = perilaku lama')
const ok3 = await B.muatKodeDikecualikanGlobal(dbTiruan({ total: 3 }))
cek(ok3 === true && B.petaDikecualikanGlobal().size > 0, 'C. sukses -> peta terpasang')
B.setPetaDikecualikanGlobal(new Map())

// ── D. cek kesehatan (lib/cekKesehatanBusbar) ──
{
  const pD = { id: 634, nama: 'PP-ESC.P1', tipe: 'WM_MS', checklist: {
    LINE: { progress: { BUSBAR: 25 }, progressByDate: { BUSBAR: { '2026-12-01': 25 } } },  // progres, TIDAK terjadwal -> temuan
    NETRAL: { progress: { BUSBAR: 100 } },                                                  // terjadwal -> bukan temuan
    GROUND: { progress: { BUSBAR: 0 }, progressByDate: { BUSBAR: { '2026-12-02': 0 } } },   // entri 0% (punya data) tak terjadwal -> temuan 0%
    INCOMING: { progress: {} },                                                             // tanpa data -> bukan temuan
  }, busbar_progress: { OUTGOING: 40, LINE: 10, NETRAL: 0 } }                               // legacy >0 tak terjadwal -> temuan (legacy)
  const rawD = [{ panel_id: 634, proses: 'BUSBAR', busbar_schedule: { '2026-12-20': ['NETRAL'], '2026-12-21': [] } },
    { panel_id: 634, proses: 'POTONG', busbar_schedule: { '2026-12-20': ['LINE'] } }]       // baris non-BUSBAR diabaikan
  const petaD = B.bangunPetaDikecualikan([{ panel_id: 634, kode_komponen: 'LINE', proses: 'BUSBAR' }])
  const tD = B.progresTanpaJadwal([pD, null, { id: 635, tipe: 'WM_MS' }], rawD, petaD)
  sama(tD.map((x) => [x.kode, x.progres, x.sumber, x.dikecualikan]), [['GROUND', 0, 'checklist', false], ['LINE', 25, 'checklist', true], ['OUTGOING', 40, 'legacy', false]], 'D1. progres tanpa jadwal')
  sama(B.progresTanpaJadwal([], [], undefined), [], 'D1. data kosong')
  // temuan D1 = persis kode di daftar Summary (tanpa jadwal) yang tidak ada di jadwal - sumber sama dgn getPanelBusbarKomponen
  let cocok = 0, total = 0
  for (const p of panels) {
    const jad = new Set(raw.filter((r) => r.proses === 'BUSBAR' && r.panel_id === p.id).flatMap((r) => Object.values(r.busbar_schedule).flat()))
    const harap = L.getPanelBusbarKomponen(p).filter((k) => !jad.has(k)).sort()
    const dapat = B.progresTanpaJadwal([p], raw).map((x) => x.kode).sort()
    total++; if (j(harap) === j(dapat)) cocok++
  }
  cek(cocok === total, `D1. ${total - cocok} panel tiruan: temuan != (daftar Summary - jadwal)`)
  const tandaD = [{ panel_id: 634, kode_komponen: 'LINE', proses: 'BUSBAR', status: 'tidak_diperlukan' }, { panel_id: '635', kode_komponen: 'NETRAL', proses: 'BUSBAR', status: 'tidak_dipakai' }]
  const timerD = [
    { id: 3, panel_id: 634, kode_komponen: 'LINE', proses: 'BUSBAR', tahap: 'PASANG', pekerja_id: 7, mulai: 'm', tanggal: '2026-12-23', selesai: null }, // temuan
    { id: 1, panel_id: '634', kode_komponen: 'LINE', proses: 'BUSBAR', tahap: null, pekerja_id: 8, mulai: 'm', tanggal: '2026-12-22', selesai: undefined }, // temuan (id teks)
    { id: 2, panel_id: 634, kode_komponen: 'LINE', proses: 'BUSBAR', pekerja_id: 7, mulai: 'm', tanggal: '2026-12-23', selesai: 'x' },               // sudah selesai
    { id: 4, panel_id: 635, kode_komponen: 'NETRAL', proses: 'BUSBAR', pekerja_id: 7, mulai: 'm', tanggal: '2026-12-23', selesai: null },            // tidak_dipakai -> bukan
    { id: 5, panel_id: 634, kode_komponen: 'LINE', proses: 'POTONG', pekerja_id: 7, mulai: 'm', tanggal: '2026-12-23', selesai: null },              // proses lain
  ]
  sama(B.timerKodeTidakDiperlukan(timerD, tandaD).map((x) => [x.timer_id, x.tahap]), [[1, null], [3, 'PASANG']], 'D2. timer berjalan pada kode tidak_diperlukan')
  sama(B.timerKodeTidakDiperlukan(timerD, []), [], 'D2. tanpa tanda -> kosong')
  sama(B.timerKodeTidakDiperlukan([], tandaD), [], 'D2. tanpa timer -> kosong')
  console.log(`D. cek kesehatan: contoh PP-ESC + ${total} panel tiruan cocok dgn (daftar Summary - jadwal); timer tidak_diperlukan terdeteksi.`)
}

console.log(`\n${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
