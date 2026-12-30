// UJI T3 - tanda per kode utk 7 proses mekanik di klien admin, di balik flag KEDUA VITE_FITUR_TANDA_SEMUA_PROSES (30 Des 2026;
// dev-only, tidak masuk bundel aplikasi). Tanpa jaringan & tanpa kunci: supabase di-stub, peta tanda/relevansi/BOM live diisi langsung.
// Pakai: node scripts/uji-tanda-semua-proses-t3.mjs [--mutasi] [basis]   (basis default 12bcf0a = T2b; versi LAMA lewat git archive)
//   K. kesetaraan: sasaranDidukung / kodeWiringBisaDitandai dgn argumen bawaan (= flag baru mati) IDENTIK basis utk 130 panel acak x
//      semua kode x semua proses; buatPrioritasMingguIni tanpa tanda IDENTIK basis.
//   F. flag: bolehTandaiSemuaProses hanya (flag baru '1' && flag lama '1' && divisi persis 'admin'); Detail Progress IDENTIK basis
//      utk setiap kombinasi flag (tanpa ⊘ proses mekanik; menu klik = T5).
//   S. semuaProses = true: 7 proses mekanik per kode mengikuti syarat _pks_cek (BOM live, relevan, qty > 0, bukan BUSBAR); '*' mekanik
//      tetap tidak; BUSBAR & WIRING tidak berubah.
//   D. teks dampak generik utk proses mekanik (N -> N-1, X% = calcPanelProgressCcpAware) + struktur bukaTanda.
//   O. laporanOutstanding panel aktif: kode mekanik bertanda tidak membuat panel aktif.
//   --mutasi: mutasi di memori (plugin esbuild onLoad) harus tertangkap.
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const MODE_MUTASI = argv.includes('--mutasi')
const basis = argv.find((a) => !a.startsWith('--')) || '12bcf0a'
if (!/^\w[\w./-]*$/.test(basis)) { console.error('argumen basis tidak sah: ' + basis); process.exit(2) }
const j = (x) => JSON.stringify(x)

const LAMA = path.join(AKAR, 'node_modules', '.cache', 'uji-tanda-semua-proses-t3', 'lama')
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
// mutasi = { berkas: 'src/lib/x.ts', dari, ke } - diterapkan di memori pada berkas versi BARU
const pluginMutasi = (m) => ({
  name: 'mutasi',
  setup(b) {
    if (!m) return
    const sasaran = path.join(AKAR, m.berkas).replace(/\\/g, '/').toLowerCase()
    b.onLoad({ filter: /\.(ts|tsx)$/ }, (a) => {
      if (a.path.replace(/\\/g, '/').toLowerCase() !== sasaran) return undefined
      const s = fs.readFileSync(a.path, 'utf8').replace(/\r\n/g, '\n')
      if (s.split(m.dari).length !== 2) throw new Error('mutasi tidak terpasang: ' + m.nama)
      return { contents: s.replace(m.dari, () => m.ke), loader: a.path.endsWith('.tsx') ? 'tsx' : 'ts' }
    })
  },
})
let nomor = 0
async function bundel(dir, isi, env = {}, mutasi = null) {
  const keluar = path.join(AKAR, 'node_modules', `.uji-tanda-t3-${process.pid}-${nomor++}.mjs`)
  await build({
    stdin: { contents: isi.join('\n'), resolveDir: dir, loader: 'tsx' },
    bundle: true, format: 'esm', platform: 'node', outfile: keluar, logLevel: 'error', plugins: [stubSupabase, pluginMutasi(mutasi)], jsx: 'automatic',
    external: ['react', 'react-dom', 'react-dom/server', 'react/jsx-runtime'], define: { 'import.meta.env': JSON.stringify(env) },
  })
  try { return await import(pathToFileURL(keluar).href) } finally { fs.rmSync(keluar, { force: true }) }
}
const EKS = [
  "export { DetailProgress } from './src/components/DetailProgress.tsx'",
  "export * as KD from './src/lib/kodeDikecualikan.ts'",
  "export * as T from './src/lib/tandaKomponen.ts'",
  "export { buatPrioritasMingguIni } from './src/lib/laporanOutstanding.ts'",
  "export { setGlobalProsesRelevan, setGlobalLivePanelTypes } from './src/lib/globalState.ts'",
  "export { PANEL_TYPES, KOMPONEN_PROSES_MAP, ALL_PROSES } from './src/constants/panelTypes.ts'",
  "export { calcPanelProgressCcpAware, getBestProgress, isKomponenRelevant } from './src/lib/panelHelpers.ts'",
  "export { renderToStaticMarkup } from 'react-dom/server'",
  "export { createElement } from 'react'",
]
const LAMA_FLAG = { VITE_FITUR_TIDAK_DIPERLUKAN: '1' }
const BARU_FLAG = { VITE_FITUR_TANDA_SEMUA_PROSES: '1' }
const KOMBINASI = [['mati', {}], ['lama', LAMA_FLAG], ['baru', BARU_FLAG], ['keduanya', { ...LAMA_FLAG, ...BARU_FLAG }]]
const L = { mati: await bundel(LAMA, EKS, {}), lama: await bundel(LAMA, EKS, LAMA_FLAG) }

const MEK = ['POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT']
const WC = 'WIRING CONTROL', WP = 'WIRING POWER'
const ADMIN = { username: 'adm.uji', divisi: 'admin', nama: 'Admin Uji' }
const NON = { username: 'eng', divisi: 'engineering' }
const HARI = '2026-12-30'

async function jalankan(mutasi) {
  let gagal = 0, lulus = 0
  const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; if (!mutasi && gagal <= 40) console.log('  GAGAL:', pesan) } }
  const B = {}
  for (const [n, env] of KOMBINASI) B[n] = await bundel(AKAR, EKS, env, mutasi)
  const N = B.keduanya
  // ── data tiruan (PRNG tetap) ──
  let benih = 20261230
  const acak = () => { benih = (benih * 1103515245 + 12345) % 2147483648; return benih / 2147483648 }
  const PT = N.PANEL_TYPES
  const kFS = PT.FS.wps.flatMap((w) => w.items.map((it) => it.kode))
  const relevan = new Set(), adaMapping = new Set()
  kFS.forEach((k, i) => {
    if (i >= kFS.length - 2) return // 2 kode terakhir tanpa baris bom -> cadangan KOMPONEN_PROSES_MAP
    adaMapping.add(k + '|FS')
    for (const p of [...MEK, WC, WP]) if (acak() < 0.6) relevan.add(`${k}|FS|${p}`)
  })
  const LIVE = { FS: PT.FS, WM_MS: PT.WM_MS }
  for (const M of [L.mati, L.lama, ...Object.values(B)]) { M.setGlobalProsesRelevan(relevan, adaMapping); M.setGlobalLivePanelTypes(LIVE) }
  const qtyAcak = () => [0, 1, 2, '3', ' 2', 'abc', null, -1][Math.floor(acak() * 8)]
  const panels = []
  for (let i = 0; i < 130; i++) {
    const cl = {}
    for (const k of kFS) {
      if (acak() < 0.1) continue
      cl[k] = { qty: qtyAcak(), progress: Object.fromEntries([...MEK, WC, WP].map((p) => [p, [0, 0, 25, 60, 100][Math.floor(acak() * 5)]])), history: {}, progressByDate: {} }
    }
    panels.push({ id: 900 + i, nama: 'P' + (900 + i), tipe: i % 17 === 0 ? 'BUSBAR' : i % 11 === 0 ? 'TANPA_BOM' : 'FS', checklist: cl, no_pnl: i, nameplate_progress: 0, yellowmark_progress: 0 })
  }
  const kodeUji = [...kFS, '', ' ', '*', 'X-LUAR']
  const prosesUji = [...N.ALL_PROSES, 'NAMEPLATE', 'YELLOWMARK', 'LAIN']

  // K. kesetaraan dgn basis (argumen bawaan = flag baru mati)
  {
    let beda = 0, n = 0, contoh = ''
    for (const p of panels) for (const k of kodeUji) for (const pr of prosesUji) {
      n++
      const a = L.lama.T.sasaranDidukung(k, pr, p, LIVE), b = N.T.sasaranDidukung(k, pr, p, LIVE)
      const c = L.lama.T.kodeWiringBisaDitandai(p, k, pr, LIVE), d = N.T.kodeWiringBisaDitandai(p, k, pr, LIVE)
      const e = N.T.sasaranDidukung(k, pr, p, LIVE, false), f = B.lama.T.sasaranDidukung(k, pr, p, LIVE)
      if (a !== b || c !== d || a !== e || a !== f) { beda++; if (!contoh) contoh = j({ id: p.id, k, pr, a, b, c, d, e, f }) }
    }
    const tanpaPanel = prosesUji.every((pr) => kodeUji.every((k) => L.lama.T.sasaranDidukung(k, pr) === N.T.sasaranDidukung(k, pr)))
    cek(n > 50000 && beda === 0 && tanpaPanel, `K1 sasaranDidukung/kodeWiringBisaDitandai bawaan = basis (${beda} beda dari ${n}) ${contoh}`)
    cek(!panels.some((p) => kFS.some((k) => MEK.some((pr) => N.T.sasaranDidukung(k, pr, p, LIVE)))), 'K2 bawaan: proses mekanik tidak pernah jadi sasaran')
  }
  // F. flag
  {
    const ujiFlag = [[ADMIN, true], [NON, false], [{ divisi: 'Admin' }, false], [{ divisi: ' admin' }, false], [null, false], [undefined, false]]
    let ok = true
    for (const [u, admin] of ujiFlag) for (const fl of [true, false]) for (const fb of [true, false]) {
      if (N.T.bolehTandaiSemuaProses(u, fl, fb) !== (admin && fl && fb)) ok = false
    }
    cek(ok, 'F1 bolehTandaiSemuaProses = flag baru && flag lama && divisi persis admin (24 kombinasi)')
    cek(B.mati.T.bolehTandaiSemuaProses(ADMIN) === false && B.lama.T.bolehTandaiSemuaProses(ADMIN) === false && B.baru.T.bolehTandaiSemuaProses(ADMIN) === false
      && B.keduanya.T.bolehTandaiSemuaProses(ADMIN) === true && B.keduanya.T.bolehTandaiSemuaProses(NON) === false, 'F2 bawaan env: hanya kedua flag = 1 + admin')
    cek(B.lama.T.fiturTandaSemuaProsesAktif() === false && B.keduanya.T.fiturTandaSemuaProsesAktif() === true
      && (await bundel(AKAR, EKS, { VITE_FITUR_TANDA_SEMUA_PROSES: 'true' }, mutasi)).T.fiturTandaSemuaProsesAktif() === false, "F3 flag hanya === '1'")
    const woData = [{ id: 1, wo: '130', proyek: 'UJI', target: '2027-01-30', panels: panels.filter((p) => p.tipe === 'FS').slice(0, 3) }]
    const TANDA = [{ panel_id: woData[0].panels[0].id, kode_komponen: kFS[0], proses: 'POTONG', status: 'tidak_diperlukan' },
      { panel_id: woData[0].panels[0].id, kode_komponen: kFS[1], proses: WC, status: 'tidak_dipakai' }]
    const render = (M, user, tanda) => {
      M.KD.setPetaDikecualikanGlobal(M.KD.bangunPetaDikecualikan(tanda), M.KD.bangunStatusDikecualikan(tanda))
      const h = M.renderToStaticMarkup(M.createElement(M.DetailProgress, { woData, rawData: [], user, renhar: [], pekerja: [], livePanelTypes: LIVE }))
      M.KD.setPetaDikecualikanGlobal(new Map())
      return h
    }
    for (const [n] of KOMBINASI) {
      const pembanding = n === 'lama' || n === 'keduanya' ? L.lama : L.mati
      for (const u of [ADMIN, NON]) for (const t of [[], TANDA]) {
        cek(render(B[n], u, t) === render(pembanding, u, t), `F4 Detail Progress flag ${n} / ${u.divisi} / ${t.length} tanda = basis (flag lama ${pembanding === L.lama ? 'nyala' : 'mati'})`)
      }
    }
    const hK = render(B.keduanya, ADMIN, [])
    cek(hK.includes('aria-label="Tandai') && !/aria-label="Tandai \S+ (POTONG|BENDING|STEL|FINISHING|RENDAM|PAINTING|RAKIT) /.test(hK), 'F5 kedua flag + admin: tombol WIRING ada, tanpa ⊘ proses mekanik (menu klik = T5)')
  }
  // S. semuaProses = true
  {
    let beda = 0, n = 0, nBenar = 0, contoh = ''
    for (const p of panels) for (const k of kodeUji) for (const pr of prosesUji) {
      n++
      const dapat = N.T.sasaranDidukung(k, pr, p, LIVE, true)
      let harap
      if (MEK.includes(pr)) {
        const cfg = LIVE[p.tipe]
        const q = p.checklist?.[k]?.qty
        const qn = typeof q === 'number' ? q : typeof q === 'string' && /^-?[0-9]+(\.[0-9]+)?$/.test(q) ? Number(q) : 0
        harap = k !== '*' && k.trim() !== '' && p.tipe !== 'BUSBAR' && !!cfg && cfg.wps.some((w) => w.items.some((it) => it.kode === k))
          && N.isKomponenRelevant(k, p.tipe, pr) && qn > 0
      } else harap = L.lama.T.sasaranDidukung(k, pr, p, LIVE)
      if (harap && MEK.includes(pr)) nBenar++
      if (dapat !== harap || N.T.kodeWiringBisaDitandai(p, k, pr, LIVE, true) !== (MEK.includes(pr) || pr === WC || pr === WP ? (k === '*' ? false : (MEK.includes(pr) ? harap : L.lama.T.kodeWiringBisaDitandai(p, k, pr, LIVE))) : false)) {
        beda++; if (!contoh) contoh = j({ id: p.id, tipe: p.tipe, k, pr, dapat, harap })
      }
    }
    cek(beda === 0 && nBenar > 500, `S1 semuaProses: mekanik per kode = syarat _pks_cek; proses lain = basis (${beda} beda dari ${n}, ${nBenar} sasaran mekanik) ${contoh}`)
    cek(MEK.every((pr) => N.T.sasaranDidukung('*', pr, panels[1], LIVE, true) === false), "S2 '*' mekanik tetap tidak didukung")
    const mapK = kFS.slice(-2).find((k) => N.KOMPONEN_PROSES_MAP[k])
    const pF = panels.find((p) => p.tipe === 'FS')
    if (mapK) {
      const pq = { ...pF, checklist: { ...pF.checklist, [mapK]: { qty: 1, progress: {} } } }
      cek(MEK.every((pr) => N.T.sasaranDidukung(mapK, pr, pq, LIVE, true) === N.KOMPONEN_PROSES_MAP[mapK].includes(pr)), 'S3 tanpa baris bom: cadangan KOMPONEN_PROSES_MAP (' + mapK + ')')
    } else cek(true, 'S3 (tidak ada kode cadangan terdaftar)')
    cek(N.T.prosesKomponenBisaDitandai('POTONG') === false && N.T.prosesKomponenBisaDitandai('POTONG', true) === true && N.T.prosesKomponenBisaDitandai(WC) === true
      && N.T.prosesKomponenBisaDitandai('PASANG KOMPONEN', true) === false && N.T.prosesKomponenBisaDitandai('BUSBAR', true) === false, 'S4 prosesKomponenBisaDitandai')
  }
  // D. teks dampak generik
  {
    const KD = N.KD
    const pF = panels.find((p) => p.tipe === 'FS' && kFS.filter((k) => N.T.sasaranDidukung(k, 'POTONG', p, LIVE, true)).length >= 3)
    const cfg = LIVE.FS
    cek(!!pF, 'D fixture: ada panel FS dgn >= 3 sasaran POTONG')
    if (pF) for (const pr of MEK) {
      const dihitung = kFS.filter((k) => (pF.checklist[k]?.qty || 0) > 0 && N.isKomponenRelevant(k, 'FS', pr))
      if (dihitung.length < 2) { cek(true, 'D ' + pr + ' (fixture < 2 komponen)'); continue }
      const peta0 = KD.bangunPetaDikecualikan([])
      KD.setPetaDikecualikanGlobal(peta0)
      const x = N.calcPanelProgressCcpAware(pF, [], {})[pr]
      const peta1 = KD.bangunPetaDikecualikan([{ panel_id: pF.id, kode_komponen: dihitung[0], proses: pr }])
      KD.setPetaDikecualikanGlobal(peta1)
      const y = N.calcPanelProgressCcpAware(pF, [], {})[pr]
      KD.setPetaDikecualikanGlobal(new Map())
      const n = dihitung.length
      cek(N.T.dampakTandaWiring(pF, pr, dihitung[0], 'tandai', cfg, {}, peta0) === `Komponen yang dihitung untuk ${pr}: ${n} -> ${n - 1}. Progres ${pr} panel ini: ${x}% -> ${y}%.`, 'D1 tandai ' + pr)
      cek(N.T.dampakTandaWiring(pF, pr, dihitung[0], 'batal', cfg, {}, peta1) === `Komponen yang dihitung untuk ${pr}: ${n - 1} -> ${n}. Progres ${pr} panel ini: ${y}% -> ${x}%.`, 'D2 batal ' + pr)
    }
    if (pF) {
    const petaBintang = KD.bangunPetaDikecualikan([{ panel_id: pF.id, kode_komponen: '*', proses: 'POTONG' }])
    cek(!N.T.dampakTandaWiring(pF, 'POTONG', kFS[0], 'tandai', cfg, {}, petaBintang).includes('tercakup'), "D3 '*' POTONG diabaikan peta -> bukan teks 'tercakup'")
    }
    const DP = fs.readFileSync(path.join(AKAR, 'src/components/DetailProgress.tsx'), 'utf8').replace(/\r\n/g, '\n')
    const blok = DP.slice(DP.indexOf('const bukaTanda='), DP.indexOf('const statusAktif=mode==="batal"'))
    cek(/\}else if\(proses!=="BUSBAR"\)\{[^]*?dampak=dampakTandaWiring\(p,proses,kode,mode,getEffCfg\(p\.tipe\),ccpMap\);\s*\n\s*\}else\{\s*\n\s*const daftar=getPanelBusbarKomponen\(p,rawData\);/.test(blok)
      && blok.indexOf('kode===KODE_SELURUH_PROSES') < blok.indexOf('proses!=="BUSBAR"'), 'D4 bukaTanda: * -> teks proses; per kode non-BUSBAR -> dampakTandaWiring; BUSBAR -> cabang lama')
    cek(DP.includes('sasaranDidukung(it.kode,pr,p,livePanelTypes,tandaSemuaProses)') && DP.includes('const tandaSemuaProses=bolehTandaiSemuaProses(user,fiturTanda);'), 'D5 Detail Progress meneruskan tandaSemuaProses')
  }
  // O. laporanOutstanding
  {
    const pF = panels.filter((p) => p.tipe === 'FS')
    const wo = [{ id: 1, proyek: 'UJI A', target: '2027-01-10', panels: pF.slice(0, 60) }, { id: 2, proyek: 'UJI B', target: '2027-01-05', panels: pF.slice(60) }]
    const raw = []
    for (const p of pF) for (const pr of [...MEK, WC]) {
      if (acak() < 0.5) continue
      const kom = kFS.filter(() => acak() < 0.15)
      raw.push({ id: raw.length + 1, panel_id: p.id, proses: pr, schedule: { [HARI]: [{ wp: 'WP1', komponen: kom }], '2027-02-01': [{ wp: 'WP1', komponen: kFS }] } })
    }
    const tanpaId = (x) => j(x.map(({ id, ...g }) => g)) // id grup = idBaru() acak
    const kosong = new Map()
    L.lama.KD.setPetaDikecualikanGlobal(kosong); N.KD.setPetaDikecualikanGlobal(kosong)
    const a = L.lama.buatPrioritasMingguIni(wo, raw, HARI), b = N.buatPrioritasMingguIni(wo, raw, HARI)
    cek(tanpaId(a) === tanpaId(b) && a.reduce((s, g) => s + g.panels.length, 0) > 20, `O1 tanpa tanda: panel aktif = basis (${a.reduce((s, g) => s + g.panels.length, 0)} panel)`)
    // tandai SEMUA kode mekanik terjadwal minggu ini utk separuh panel -> panel itu hanya aktif bila masih ada WIRING
    const tanda = []
    const sasaran = new Set(pF.filter((_, i) => i % 2 === 0).map((p) => p.id))
    for (const r of raw) if (sasaran.has(r.panel_id) && MEK.includes(r.proses)) for (const k of r.schedule[HARI][0].komponen) tanda.push({ panel_id: r.panel_id, kode_komponen: k, proses: r.proses })
    N.KD.setPetaDikecualikanGlobal(N.KD.bangunPetaDikecualikan(tanda))
    const c = N.buatPrioritasMingguIni(wo, raw.filter((r) => !(sasaran.has(r.panel_id) && r.proses === WC)), HARI)
    const namaSasaran = new Set(pF.filter((p) => sasaran.has(p.id)).map((p) => p.nama))
    const aktifC = c.flatMap((g) => g.panels)
    cek(aktifC.length > 0 && !aktifC.some((n) => namaSasaran.has(n)), `O2 kode mekanik bertanda: panel yang hanya punya kode bertanda tidak aktif (${aktifC.filter((n) => namaSasaran.has(n)).length} bocor)`)
    const d = N.buatPrioritasMingguIni(wo, raw.filter((r) => !(sasaran.has(r.panel_id) && r.proses === WC)), HARI)
    N.KD.setPetaDikecualikanGlobal(kosong)
    const e = N.buatPrioritasMingguIni(wo, raw.filter((r) => !(sasaran.has(r.panel_id) && r.proses === WC)), HARI)
    cek(tanpaId(c) === tanpaId(d) && e.flatMap((g) => g.panels).some((n) => namaSasaran.has(n)), 'O3 uji tidak hampa: tanpa tanda panel sasaran aktif')
  }
  return { gagal, lulus }
}

const hasil = await jalankan(null)
console.log(`${hasil.lulus} lulus, ${hasil.gagal} gagal`)
if (MODE_MUTASI) {
  const MUT = [
    { nama: 'semuaProses diabaikan (mekanik selalu)', berkas: 'src/lib/tandaKomponen.ts', dari: '(semuaProses === true && PROSES_MEKANIK_TANDA.includes(proses))', ke: '(PROSES_MEKANIK_TANDA.includes(proses))' },
    { nama: 'flag baru diabaikan', berkas: 'src/lib/tandaKomponen.ts', dari: 'fiturBaru === true && bolehTandaiTidakDiperlukan', ke: 'bolehTandaiTidakDiperlukan' },
    { nama: 'cek admin/flag lama hilang', berkas: 'src/lib/tandaKomponen.ts', dari: 'fiturBaru === true && bolehTandaiTidakDiperlukan(user, fiturLama)', ke: 'fiturBaru === true' },
    { nama: 'flag selain 1 dianggap nyala', berkas: 'src/lib/tandaKomponen.ts', dari: "env?.VITE_FITUR_TANDA_SEMUA_PROSES === '1'", ke: "env?.VITE_FITUR_TANDA_SEMUA_PROSES !== '0'" },
    { nama: 'sasaranDidukung tidak meneruskan semuaProses', berkas: 'src/lib/tandaKomponen.ts', dari: 'kodeWiringBisaDitandai(panel, kode, proses, livePanelTypes, semuaProses)', ke: 'kodeWiringBisaDitandai(panel, kode, proses, livePanelTypes)' },
    { nama: 'syarat qty hilang', berkas: 'src/lib/tandaKomponen.ts', dari: 'return qtyAngka(panel.checklist?.[kode]?.qty) > 0', ke: 'return true' },
    // (tandaSemuaProses di Detail Progress belum berefek tampil di T3 - sel tanda hanya WIRING; dijaga cek sumber D5, bukan mutasi)
    { nama: 'Detail Progress: sel mekanik ikut jadi sel tanda', berkas: 'src/components/DetailProgress.tsx', dari: 'const selWiring=fiturTanda&&PROSES_WIRING.includes(pr)&&relevant;', ke: 'const selWiring=fiturTanda&&(PROSES_WIRING.includes(pr)||tandaSemuaProses)&&relevant;' },
    { nama: 'outstanding: tanda tidak disaring', berkas: 'src/lib/laporanOutstanding.ts', dari: "(Number(cl[k]?.progress?.[r.proses]) || 0) < 100 && !kodeDikecualikan(id, r.proses, k))", ke: "(Number(cl[k]?.progress?.[r.proses]) || 0) < 100)" },
    { nama: 'dampak: denominator tidak membuang bertanda', berkas: 'src/lib/tandaKomponen.ts', dari: 'const dihitung = relevan.filter((k) => !kodeDikecualikan(panel.id, proses, k, peta))', ke: 'const dihitung = relevan' },
  ]
  let tertangkap = 0
  for (const m of MUT) {
    let r
    try { r = await jalankan(m) } catch (e) { console.log(`  mutasi "${m.nama}": GALAT ${e.message}`); continue }
    const ok = r.gagal > 0
    if (ok) tertangkap++
    console.log(`  mutasi "${m.nama}": ${ok ? 'TERTANGKAP' : 'LOLOS (buruk)'} (${r.gagal} gagal)`)
  }
  console.log(`mutasi: ${tertangkap}/${MUT.length} tertangkap`)
  process.exit(hasil.gagal || tertangkap !== MUT.length ? 1 : 0)
}
process.exit(hasil.gagal ? 1 : 0)
