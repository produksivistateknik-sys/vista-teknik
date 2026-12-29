// UJI A3b - tombol tanda per komponen WIRING di Detail Progress (29 Des 2026; dev-only, tidak masuk bundel aplikasi).
// Pakai: node scripts/uji-tanda-wiring-a3b.mjs [basis]   (default: HEAD bila src berubah, selain itu HEAD~1)
// Tanpa jaringan & tanpa kunci: supabase di-stub, peta tanda/relevansi/BOM live diisi langsung. Bagian:
//   G. gerbang sasaranDidukung / kodeWiringBisaDitandai (relevan, BOM live, qty, jenis BUSBAR, cadangan KOMPONEN_PROSES_MAP, '*').
//   H. Detail Progress: flag mati -> IDENTIK basis; flag nyala non-admin -> tanpa tombol; admin -> ⊘ hanya di sel yang lolos gerbang;
//      sel bertanda -> redup (#f1f5f9/#475569, tanpa opacity) + label + "Batalkan"; tercakup '*' -> tanpa tombol sel; semua kode
//      bertanda -> kepala kolom redup "semua kode ditandai".
//   I. teks dampak dialog (biasa N->N-1 & X%->Y%, terakhir, tercakup, batal), rumus sama dgn calcPanelProgressCcpAware.
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let gagal = 0, lulus = 0
const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; if (gagal <= 40) console.log('  GAGAL:', pesan) } }
const j = (x) => JSON.stringify(x)

const kotor = execSync('git status --porcelain -- src', { cwd: AKAR }).toString().trim() !== ''
const basis = process.argv[2] || (kotor ? 'HEAD' : 'HEAD~1')
const LAMA = path.join(AKAR, 'node_modules', '.cache', 'uji-tanda-wiring-a3b', 'lama')
fs.rmSync(LAMA, { recursive: true, force: true }); fs.mkdirSync(LAMA, { recursive: true })
execSync(`git archive --format=tar ${basis} src | tar -x -C "${LAMA.replace(/\\/g, '/')}"`, { cwd: AKAR, shell: 'bash' })
console.log(`   basis (versi LAMA): ${basis} = ${execSync(`git rev-parse --short ${basis}`, { cwd: AKAR }).toString().trim()}`)

const stubSupabase = {
  name: 'stub-supabase',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, (a) => !a.path.startsWith('@') ? { path: 'stub', namespace: 'stub' } : undefined)
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents:
      'const db = new Proxy({}, { get: (_, k) => { throw new Error("stub supabase: tidak ada db uji (" + String(k) + ")") } });' +
      ' export const supabase = db; export const supabaseRead = db; export const supabaseUrl = "http://uji.invalid"; export const supabaseAnonKey = "uji-tiruan"; export default db', loader: 'js' }))
  },
}
async function bundel(dir, nama, isi, env = {}) {
  const keluar = path.join(AKAR, 'node_modules', '.uji-tanda-a3b-' + nama + '.mjs') // di node_modules: impor eksternal react ditemukan
  await build({
    stdin: { contents: isi.join('\n'), resolveDir: dir, loader: 'tsx' },
    bundle: true, format: 'esm', platform: 'node', outfile: keluar, logLevel: 'error', plugins: [stubSupabase], jsx: 'automatic',
    external: ['react', 'react-dom', 'react-dom/server', 'react/jsx-runtime'], define: { 'import.meta.env': JSON.stringify(env) },
  })
  return import(pathToFileURL(keluar).href + '?v=' + Date.now())
}
const EKS = [
  "export { DetailProgress } from './src/components/DetailProgress.tsx'",
  "export * as KD from './src/lib/kodeDikecualikan.ts'",
  "export { setGlobalProsesRelevan, setGlobalLivePanelTypes } from './src/lib/globalState.ts'",
  "export { PANEL_TYPES, KOMPONEN_PROSES_MAP } from './src/constants/panelTypes.ts'",
  "export { calcPanelProgressCcpAware, isProsesApplicableForPanel, getBestProgress } from './src/lib/panelHelpers.ts'",
  "export { renderToStaticMarkup } from 'react-dom/server'",
  "export { createElement } from 'react'",
]
const DL = await bundel(LAMA, 'lama', EKS)
const DM = await bundel(AKAR, 'mati', [...EKS, "export * as T from './src/lib/tandaKomponen.ts'"])
const DN = await bundel(AKAR, 'nyala', [...EKS, "export * as T from './src/lib/tandaKomponen.ts'"], { VITE_FITUR_TIDAK_DIPERLUKAN: '1' })
const SEMUA = [DL, DM, DN]

// ── data tiruan: jenis FS asli (PANEL_TYPES); relevansi bom tiruan; BOM live = PANEL_TYPES (FS & WM_MS saja) ──
const PT = DN.PANEL_TYPES
const kFS = PT.FS.wps.flatMap((w) => w.items.map((it) => it.kode))
// FS: kode 0..3 relevan WIRING CONTROL (bom), 1..2 WIRING POWER (bom); kode 4..(n-3) punya baris bom TANPA wiring; 2 kode terakhir
// TANPA baris bom sama sekali -> cadangan KOMPONEN_PROSES_MAP / "tidak terdaftar = relevan".
const relevan = new Set(), adaMapping = new Set()
kFS.forEach((k, i) => {
  if (i >= kFS.length - 2) return
  adaMapping.add(k + '|FS'); relevan.add(k + '|FS|POTONG')
  if (i <= 3) relevan.add(k + '|FS|WIRING CONTROL')
  if (i === 1 || i === 2) relevan.add(k + '|FS|WIRING POWER')
})
const LIVE = { FS: PT.FS, WM_MS: PT.WM_MS }
for (const M of SEMUA) { M.setGlobalProsesRelevan(relevan, adaMapping); M.setGlobalLivePanelTypes(LIVE) }
const WC = 'WIRING CONTROL', WP = 'WIRING POWER'
const isiCl = (qtyNol = []) => {
  const cl = {}
  kFS.forEach((k, i) => { cl[k] = { qty: qtyNol.includes(k) ? 0 : 1 + (i % 2), progress: { POTONG: 100, [WC]: (i * 30) % 100, [WP]: 40 + i }, history: {}, progressByDate: {} } })
  return cl
}
const P1 = { id: 801, nama: 'P801', tipe: 'FS', checklist: isiCl([kFS[3]]), nameplate_progress: 0, yellowmark_progress: 0 }
const P2 = { id: 802, nama: 'P802', tipe: 'FS', checklist: isiCl(), nameplate_progress: 0, yellowmark_progress: 0 }
const woData = [{ id: 1, wo: '130', proyek: 'UJI', target: '2027-01-30', panels: [P1, P2] }]
const ADMIN = { username: 'adm.uji', divisi: 'admin', nama: 'Admin Uji' }
const NON = { username: 'eng', divisi: 'engineering' }

console.log('G. gerbang kodeWiringBisaDitandai / sasaranDidukung')
{
  const T = DN.T
  const kodeFallbackTanpaPeta = kFS.slice(-2).find((k) => !DN.KOMPONEN_PROSES_MAP[k])
  const kodeFallbackPeta = kFS.slice(-2).find((k) => DN.KOMPONEN_PROSES_MAP[k])
  cek(T.kodeWiringBisaDitandai(P1, kFS[0], WC) === true, 'G1 relevan (bom) + BOM live + qty > 0 -> boleh')
  cek(T.kodeWiringBisaDitandai(P1, kFS[3], WC) === false, 'G2 qty 0 -> tidak')
  cek(T.kodeWiringBisaDitandai(P1, kFS[5], WC) === false, 'G3 punya baris bom tanpa WIRING CONTROL -> tidak')
  cek(T.kodeWiringBisaDitandai(P1, kFS[1], WP) === true && T.kodeWiringBisaDitandai(P1, kFS[0], WP) === false, 'G4 WIRING POWER mengikuti baris bom-nya sendiri')
  if (kodeFallbackPeta) cek(T.kodeWiringBisaDitandai(P1, kodeFallbackPeta, WC) === DN.KOMPONEN_PROSES_MAP[kodeFallbackPeta].includes(WC), 'G5 tanpa baris bom: cadangan KOMPONEN_PROSES_MAP (' + kodeFallbackPeta + ')')
  else cek(true, 'G5 (tidak ada kode cadangan terdaftar di data uji)')
  if (kodeFallbackTanpaPeta) cek(T.kodeWiringBisaDitandai(P1, kodeFallbackTanpaPeta, WC) === true, 'G6 tanpa baris bom & tidak terdaftar -> relevan (sama dgn isKomponenRelevant)')
  else cek(T.kodeWiringBisaDitandai(P1, kFS[kFS.length - 1], WC) === DN.KOMPONEN_PROSES_MAP[kFS[kFS.length - 1]].includes(WC), 'G6 cadangan kode terakhir')
  const qty = (v) => T.kodeWiringBisaDitandai({ ...P1, checklist: { ...P1.checklist, [kFS[0]]: { ...P1.checklist[kFS[0]], qty: v } } }, kFS[0], WC)
  cek(qty('2') === true && qty(' 2') === false && qty('abc') === false && qty(true) === false && qty(-1) === false && qty(null) === false, 'G7 qty dibaca seperti _angka_progres (angka murni)')
  cek(T.kodeWiringBisaDitandai({ ...P1, tipe: 'BUSBAR' }, kFS[0], WC) === false, 'G8 jenis BUSBAR -> tidak')
  cek(T.kodeWiringBisaDitandai(P1, kFS[0], WC, {}) === false, 'G9 jenis tanpa BOM live -> tidak (server menolak)')
  cek(T.kodeWiringBisaDitandai(P1, 'X-LUAR-BOM', WC) === false, 'G10 kode di luar BOM live -> tidak')
  cek(T.kodeWiringBisaDitandai(P1, '', WC) === false && T.kodeWiringBisaDitandai(P1, '  ', WC) === false && T.kodeWiringBisaDitandai(P1, '*', WC) === false, 'G11 kode kosong / * -> tidak (per kode)')
  cek(T.kodeWiringBisaDitandai(P1, kFS[0], 'POTONG') === false && T.kodeWiringBisaDitandai(null, kFS[0], WC) === false, 'G12 proses lain / tanpa panel -> tidak')
  cek(T.sasaranDidukung(kFS[0], WC, P1) === true && T.sasaranDidukung(kFS[0], WC) === false && T.sasaranDidukung('*', WC) === true && T.sasaranDidukung('GROUND', 'BUSBAR') === true
      && T.sasaranDidukung('FS.1', 'POTONG', P1) === false, 'G13 sasaranDidukung: WIRING per kode butuh panel; * & BUSBAR seperti A2')
}

const render = (M, user, tanda, props = {}) => {
  M.KD.setPetaDikecualikanGlobal(M.KD.bangunPetaDikecualikan(tanda), M.KD.bangunStatusDikecualikan ? M.KD.bangunStatusDikecualikan(tanda) : undefined)
  const h = M.renderToStaticMarkup(M.createElement(M.DetailProgress, { woData, rawData: [], user, renhar: [], pekerja: [], livePanelTypes: LIVE, ...props }))
  M.KD.setPetaDikecualikanGlobal(new Map())
  return h
}
const tombol = (h) => [...h.matchAll(/<button[^>]*aria-label="([^"]*)"[^>]*>([^<]*)<\/button>/g)].map((m) => ({ a: m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'), t: m[2] }))
const tandaKode = (kode, proses, panel = 801, status = 'tidak_diperlukan') => ({ panel_id: panel, kode_komponen: kode, proses, status })

console.log('H. Detail Progress')
{
  const TANDA = [tandaKode(kFS[0], WC), tandaKode('*', WP, 802, 'tidak_dipakai')]
  const basis0 = render(DL, ADMIN, [])
  cek(basis0.includes(WC) && basis0.includes('P801'), 'H fixture memuat kolom WIRING & panel')
  cek(render(DM, ADMIN, []) === basis0 && render(DM, NON, []) === render(DL, NON, []), 'H1 flag MATI -> IDENTIK basis (admin & non-admin, tanpa tanda)')
  cek(render(DM, ADMIN, TANDA) === render(DL, ADMIN, TANDA), 'H1 flag MATI + tanda per kode WIRING -> IDENTIK basis')
  cek(tombol(render(DN, NON, TANDA)).filter((b) => /^(Tandai|Batalkan)/.test(b.a)).length === 0, 'H2 flag nyala non-admin -> tanpa tombol')
  for (const div of ['Admin', 'engineering', null]) cek(tombol(render(DN, { username: 'x', divisi: div }, [])).filter((b) => /^(Tandai|Batalkan)/.test(b.a)).length === 0, 'H2 divisi ' + div + ' -> tanpa tombol')
  const hA = render(DN, ADMIN, []), tA = tombol(hA).map((b) => b.a)
  const harap = (panel, proses) => kFS.filter((k) => DN.T.kodeWiringBisaDitandai(panel, k, proses)).map((k) => `Tandai ${k} ${proses} tidak diperlukan - ${panel.nama}`)
  const selAda = (panel, proses) => tA.filter((a) => a.startsWith('Tandai ') && !a.startsWith('Tandai seluruh') && a.includes(' ' + proses + ' tidak diperlukan - ' + panel.nama))
  for (const panel of [P1, P2]) for (const pr of [WC, WP]) cek(j(selAda(panel, pr).sort()) === j(harap(panel, pr).sort()) && harap(panel, pr).length > 0,
    `H3 ⊘ ${pr} ${panel.nama} tepat utk sel yang lolos gerbang (${selAda(panel, pr).length}/${harap(panel, pr).length})`)
  cek(!tA.includes(`Tandai ${kFS[3]} ${WC} tidak diperlukan - P801`) && !tA.includes(`Tandai ${kFS[5]} ${WC} tidak diperlukan - P801`), 'H3 qty 0 / tidak relevan -> tanpa ⊘')
  cek(!tA.some((a) => /^Tandai \S+ (POTONG|BENDING|RAKIT) tidak diperlukan/.test(a)), 'H3 tanpa ⊘ per kode di proses lain')
  const btnSel = [...hA.matchAll(/<button type="button"[^>]*aria-label="Tandai [^"]*WIRING[^"]*"[^>]*>⊘<\/button>/g)].map((m) => m[0])
  cek(btnSel.length > 0 && btnSel.every((b) => b.includes('min-width:24px') && b.includes('min-height:24px') && b.includes('title=')), 'H4 tombol ⊘ sel >= 24x24 + aria-label + title (' + btnSel.length + ')')
  // angka sel tidak tertutup: persen tetap tampil persis seperti basis
  const persen = (h) => [...h.matchAll(/font-size:9px;font-weight:700;color:[^"]*">(\d+)%/g)].map((m) => m[1])
  cek(j(persen(hA)) === j(persen(basis0)), 'H4 angka persen sel sama dgn basis (tombol tidak menggeser/menutup)')
  // sel bertanda per kode
  const hT = render(DN, ADMIN, TANDA), tT = tombol(hT)
  const bt = tT.find((b) => b.a === `Batalkan tanda "tidak diperlukan" ${kFS[0]} ${WC} - P801`)
  cek(!!bt && bt.t === 'Batalkan', 'H5 sel bertanda: tombol "Batalkan" (aria-label lengkap)')
  cek(!tT.some((b) => b.a === `Tandai ${kFS[0]} ${WC} tidak diperlukan - P801`), 'H5 sel bertanda: tanpa ⊘')
  const sel = hT.split(`Batalkan tanda &quot;tidak diperlukan&quot; ${kFS[0]} ${WC}`)[0].split('<td').pop()
  cek(/background:#f1f5f9/.test(sel) && !/opacity/.test(sel) && hT.includes('>tidak diperlukan</span>'), 'H5 sel redup #f1f5f9 tanpa opacity + label "tidak diperlukan"')
  cek(/color:#475569">\d+%/.test(sel), 'H5 angka sel bertanda berwarna #475569')
  // tercakup '*' (P802 WIRING POWER): tanpa tombol sel apa pun di kolom itu
  cek(!tT.some((b) => b.a.includes(' WIRING POWER') && b.a.endsWith(' - P802') && !b.a.includes('seluruh proses')), "H6 tercakup '*' -> tanpa tombol sel")
  cek(tombol(render(DN, ADMIN, [])).some((b) => b.a.includes(' WIRING POWER tidak diperlukan - P802') && !b.a.includes('seluruh')), "H6 uji tidak hampa: tanpa '*' sel WIRING POWER P802 punya tombol")
  cek(tT.some((b) => b.a === `Batalkan tanda "tidak dipakai" seluruh proses ${WP} - P802`), "H6 kepala kolom '*' tetap tombol batal")
  // non-admin + flag: label tampil, tanpa tombol
  const hN = render(DN, NON, TANDA)
  cek(hN.includes('>tidak diperlukan</span>') && tombol(hN).filter((b) => /^(Tandai|Batalkan)/.test(b.a)).length === 0, 'H7 non-admin: label tampil, tanpa tombol')
  // semua komponen relevan WIRING CONTROL P801 bertanda per kode -> kepala kolom redup + "semua kode ditandai"
  const semua = kFS.filter((k) => DN.T.kodeWiringBisaDitandai(P1, k, WC)).map((k) => tandaKode(k, WC))
  const hS = render(DN, ADMIN, semua)
  const kepala = hS.split('<tbody>')[0]
  cek(kepala.includes('semua kode ditandai') && kepala.includes('<span style="color:#c7d2fe">WIRING CONTROL</span>'), 'H8 semua kode bertanda -> kepala kolom redup + "semua kode ditandai"')
  cek(DN.isProsesApplicableForPanel(P1, WC) === true, 'H8 (peta sudah dibersihkan) proses kembali berlaku')
  // angka kartu tidak berubah oleh flag (tanda sama)
  const angka = (h) => [...h.matchAll(/font-size:(?:13|20)px;font-weight:(?:800|700);color:[^"]*">(\d+%?)<\/(?:span|div)>/g)].map((m) => m[1])
  cek(angka(hT).length > 0 && j(angka(hT)) === j(angka(render(DM, ADMIN, TANDA))), 'H9 angka progres kartu sama: flag nyala = flag mati')
}

console.log('I. teks dampak')
{
  const T = DN.T, KD = DN.KD
  const cfg = LIVE.FS
  const dihitungAwal = kFS.filter((k) => (P1.checklist[k].qty || 0) > 0 && relevan.has(k + '|FS|' + WC) || ((P1.checklist[k].qty || 0) > 0 && !adaMapping.has(k + '|FS') && (!DN.KOMPONEN_PROSES_MAP[k] || DN.KOMPONEN_PROSES_MAP[k].includes(WC))))
  const rata = (ks) => Math.round(ks.map((k) => DN.getBestProgress(P1.checklist[k], WC)).reduce((a, b) => a + b, 0) / ks.length)
  const peta0 = KD.bangunPetaDikecualikan([])
  const n = dihitungAwal.length
  const t1 = T.dampakTandaWiring(P1, WC, dihitungAwal[0], 'tandai', cfg, {}, peta0)
  cek(t1 === `Komponen yang dihitung untuk ${WC}: ${n} -> ${n - 1}. Progres ${WC} panel ini: ${rata(dihitungAwal)}% -> ${rata(dihitungAwal.slice(1))}%.`, 'I1 biasa: ' + t1)
  // X% = calcPanelProgressCcpAware (rumus sama)
  KD.setPetaDikecualikanGlobal(peta0)
  cek(DN.calcPanelProgressCcpAware(P1, [], {})[WC] === rata(dihitungAwal), 'I1 X% = calcPanelProgressCcpAware')
  const petaSatu = KD.bangunPetaDikecualikan([tandaKode(dihitungAwal[0], WC)])
  KD.setPetaDikecualikanGlobal(petaSatu)
  cek(DN.calcPanelProgressCcpAware(P1, [], {})[WC] === rata(dihitungAwal.slice(1)), 'I1 Y% = calcPanelProgressCcpAware sesudah tanda')
  KD.setPetaDikecualikanGlobal(new Map())
  // ccp ikut dihitung (ccp menang bila barisnya ada - aturan getCcpAwareValue)
  const ccp = { [`801|${dihitungAwal[1]}|${WC}`]: 100 }
  KD.setPetaDikecualikanGlobal(peta0)
  const xc = DN.calcPanelProgressCcpAware(P1, [], ccp)[WC]
  KD.setPetaDikecualikanGlobal(petaSatu)
  const yc = DN.calcPanelProgressCcpAware(P1, [], ccp)[WC]
  KD.setPetaDikecualikanGlobal(new Map())
  cek(T.dampakTandaWiring(P1, WC, dihitungAwal[0], 'tandai', cfg, ccp, peta0).endsWith(`${xc}% -> ${yc}%.`), 'I2 dgn ccp: angka = calcPanelProgressCcpAware')
  // terakhir
  const sisaSatu = KD.bangunPetaDikecualikan(dihitungAwal.slice(1).map((k) => tandaKode(k, WC)))
  cek(T.dampakTandaWiring(P1, WC, dihitungAwal[0], 'tandai', cfg, {}, sisaSatu) === `Seluruh ${WC} tidak dihitung lagi untuk panel ini.`, 'I3 komponen terakhir')
  // tercakup '*'
  const bintang = KD.bangunPetaDikecualikan([tandaKode('*', WC)])
  cek(T.dampakTandaWiring(P1, WC, dihitungAwal[0], 'tandai', cfg, {}, bintang).includes('sudah tercakup tanda seluruh proses ' + WC), "I4 tercakup '*'")
  // batal
  cek(T.dampakTandaWiring(P1, WC, dihitungAwal[0], 'batal', cfg, {}, petaSatu) === `Komponen yang dihitung untuk ${WC}: ${n - 1} -> ${n}. Progres ${WC} panel ini: ${rata(dihitungAwal.slice(1))}% -> ${rata([...dihitungAwal.slice(1), dihitungAwal[0]])}%.`, 'I5 batal: N-1 -> N')
  const semuaTanda = KD.bangunPetaDikecualikan(dihitungAwal.map((k) => tandaKode(k, WC)))
  cek(T.dampakTandaWiring(P1, WC, dihitungAwal[0], 'batal', cfg, {}, semuaTanda) === `Seluruh ${WC} kembali dihitung untuk panel ini (progres ${rata([dihitungAwal[0]])}%).`, 'I6 batal saat semua bertanda')
  cek(n >= 3, 'I fixture: >= 3 komponen dihitung (' + n + ')')
}

console.log(`${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
