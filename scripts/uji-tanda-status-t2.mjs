// UJI T2 - status proses tidak macet NOT YET karena proses mekanik bertanda (30 Des 2026; dev-only, tanpa jaringan/kunci).
// Pakai: node scripts/uji-tanda-status-t2.mjs [basis] [--mutasi]   (basis default 76fba6e = T1, sebelum T2)
//   (a) TANPA tanda: computeProsesStatus/alasanNotYet lama (basis) vs baru (lewat petaStatusDenganTanda) IDENTIK pada 150 panel
//       acak x 8 kode x semua proses; peta dikembalikan dgn REFERENSI yang sama. Tanda BUSBAR/WIRING & '*' mekanik -> identik.
//   (b) kasus: pendahulu bertanda, beberapa bertanda berurutan, proses sendiri bertanda, WIRING gerbang RAKIT bertanda,
//       peta asli tidak diubah (tanpa efek samping), panel/kode lain tidak terpengaruh.
//   (c) lima pemanggil memakai petaStatusDenganTanda utk status (persen tampilan tetap peta asli).
//   --mutasi: sumber panelHelpers.ts dirusak DI MEMORI (berkas tidak disentuh) -> uji wajib gagal.
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(AKAR, 'node_modules', '.cache', 'uji-tanda-status-t2')
fs.mkdirSync(CACHE, { recursive: true })
const argumen = process.argv.slice(2)
const MUTASI = argumen.includes('--mutasi')
const basis = argumen.find((x) => !x.startsWith('--')) || '76fba6e'
if (!/^\w[\w./-]*$/.test(basis)) { console.log('basis tidak sah (hanya huruf, angka, . / - _): ' + basis); process.exit(2) } // disisipkan ke perintah shell
const LAMA = path.join(CACHE, 'lama')
fs.rmSync(LAMA, { recursive: true, force: true }); fs.mkdirSync(LAMA, { recursive: true })
execSync(`git archive --format=tar ${basis} src | tar -x -C "${LAMA.replace(/\\/g, '/')}"`, { cwd: AKAR, shell: 'bash' })

const stub = {
  name: 'stub',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, (a) => !a.path.startsWith('@') ? { path: 'stub', namespace: 'stub' } : undefined)
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const supabase = {}; export const supabaseRead = {}; export const supabaseUrl = ""; export const supabaseAnonKey = ""; export default {}', loader: 'js' }))
  },
}
let nomor = 0
async function muat(akar, gantiHelper) {
  const masuk = path.join(CACHE, `masuk-${nomor}.ts`)
  const helper = path.join(akar, 'src/lib/panelHelpers.ts').replace(/\\/g, '/')
  fs.writeFileSync(masuk, `export * from '${helper}'\nexport * as KD from '${path.join(akar, 'src/lib/kodeDikecualikan.ts').replace(/\\/g, '/')}'\n`)
  const keluar = path.join(CACHE, `b-${nomor++}.mjs`)
  const plugins = [stub]
  if (gantiHelper) plugins.push({ name: 'mutasi', setup(b) { b.onLoad({ filter: /panelHelpers\.ts$/ }, (a) => path.normalize(a.path) === path.normalize(helper) ? { contents: gantiHelper, loader: 'ts' } : undefined) } })
  await build({ entryPoints: [masuk], bundle: true, format: 'esm', platform: 'node', outfile: keluar, logLevel: 'silent', plugins })
  return import(pathToFileURL(keluar).href)
}
const L = await muat(LAMA)
const SUMBER = fs.readFileSync(path.join(AKAR, 'src/lib/panelHelpers.ts'), 'utf8')
const j = (x) => JSON.stringify(x)
const MEK = ['POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT']

async function jalankan(B, diam) {
  let gagal = 0, lulus = 0
  const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; if (!diam && gagal <= 30) console.log('  GAGAL:', pesan) } }
  const PROSES = ['POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT', 'PASANG KOMPONEN', 'BUSBAR', 'WIRING CONTROL', 'WIRING POWER', 'QC TEST', 'PACKING']
  const kosong = B.KD.bangunPetaDikecualikan([])
  let s = 11; const acak = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
  const nilai = () => { const x = acak(); return x < 0.35 ? 0 : x < 0.5 ? 100 : x < 0.6 ? 25 : x < 0.7 ? 24 : Math.floor(acak() * 100) }
  const data = []
  for (let pid = 1; pid <= 150; pid++) for (let k = 1; k <= 8; k++) {
    const peta = acak() < 0.05 ? null : Object.fromEntries(PROSES.filter(() => acak() < 0.9).map((p) => [p, nilai()]))
    const rel = acak() < 0.15 ? undefined : PROSES.filter(() => acak() < 0.75)
    data.push({ pid, kode: 'K' + k, peta, rel })
  }
  // (a) tanpa tanda
  {
    let beda = 0, bedaAlasan = 0, refBeda = 0, n = 0
    for (const d of data) {
      const m = B.petaStatusDenganTanda(d.peta, d.pid, d.kode, kosong)
      if (m !== d.peta) refBeda++
      for (const p of PROSES) {
        n++
        const mp = B.petaStatusDenganTanda(d.peta, d.pid, d.kode, kosong, p)
        const rp = B.relevanStatusDenganTanda(d.rel, d.pid, d.kode, kosong, p)
        if (mp !== d.peta || rp !== d.rel) refBeda++
        if (L.computeProsesStatus(d.peta, p, d.rel) !== B.computeProsesStatus(m, p, d.rel) || L.computeProsesStatus(d.peta, p, d.rel) !== B.computeProsesStatus(mp, p, rp)) beda++
        if (L.alasanNotYet(d.peta, p, d.rel) !== B.alasanNotYet(mp, p, rp)) bedaAlasan++
      }
    }
    cek(n >= 15000, '(a) jumlah kasus ' + n)
    cek(beda === 0 && bedaAlasan === 0, `(a) tanpa tanda: status & alasan identik lama (${beda}/${bedaAlasan} beda dari ${n})`)
    cek(refBeda === 0, `(a) tanpa tanda: peta dikembalikan referensi sama (${refBeda} beda)`)
    const tandaLain = B.KD.bangunPetaDikecualikan(data.filter((_, i) => i % 3 === 0).flatMap((d) => [
      { panel_id: d.pid, kode_komponen: d.kode, proses: 'BUSBAR' }, { panel_id: d.pid, kode_komponen: d.kode, proses: 'WIRING CONTROL' },
      { panel_id: d.pid, kode_komponen: '*', proses: 'WIRING POWER' }, { panel_id: d.pid, kode_komponen: '*', proses: 'POTONG' },
      { panel_id: d.pid, kode_komponen: d.kode, proses: 'PASANG KOMPONEN' }, { panel_id: d.pid, kode_komponen: d.kode, proses: 'QC TEST' }]))
    let bedaLain = 0
    for (const d of data) {
      const m = B.petaStatusDenganTanda(d.peta, d.pid, d.kode, tandaLain)
      if (m !== d.peta) bedaLain++
      for (const p of PROSES) {
        const rp = B.relevanStatusDenganTanda(d.rel, d.pid, d.kode, tandaLain, p)
        if (rp !== d.rel || L.computeProsesStatus(d.peta, p, d.rel) !== B.computeProsesStatus(B.petaStatusDenganTanda(d.peta, d.pid, d.kode, tandaLain, p), p, rp)) bedaLain++
      }
    }
    cek(bedaLain === 0, `(a) tanda BUSBAR/WIRING/PASANG KOMPONEN/QC TEST & '*' mekanik (diabaikan peta): identik (${bedaLain} beda)`)
  }
  // (b) kasus
  {
    const T = (rows) => B.KD.bangunPetaDikecualikan(rows.map(([pid, kode, proses]) => ({ panel_id: pid, kode_komponen: kode, proses })))
    // sama dgn pemanggil: prosesDihitung = proses yang statusnya dihitung
    const st = (peta, tanda, proses, rel, pid = 1, kode = 'X') => B.computeProsesStatus(B.petaStatusDenganTanda(peta, pid, kode, tanda, proses), proses, B.relevanStatusDenganTanda(rel, pid, kode, tanda, proses))
    const alasan = (peta, tanda, proses, rel, pid = 1, kode = 'X') => B.alasanNotYet(B.petaStatusDenganTanda(peta, pid, kode, tanda, proses), proses, B.relevanStatusDenganTanda(rel, pid, kode, tanda, proses))
    const peta = { POTONG: 100, BENDING: 100, STEL: 0, FINISHING: 0, RENDAM: 0, PAINTING: 0, RAKIT: 0, 'PASANG KOMPONEN': 0, 'WIRING CONTROL': 0 }
    const asli = j(peta)
    const rel = [...MEK, 'PASANG KOMPONEN', 'WIRING CONTROL']
    cek(st(peta, kosong, 'FINISHING', rel) === 'NOT YET' && st(peta, kosong, 'RENDAM', rel) === 'NOT YET', '(b) tanpa tanda: FINISHING & RENDAM NOT YET (pembanding)')
    cek(st(peta, T([[1, 'X', 'STEL']]), 'FINISHING', rel) === 'TO DO', '(b) STEL bertanda -> FINISHING TO DO')
    cek(st(peta, T([[1, 'X', 'STEL']]), 'RENDAM', rel) === 'NOT YET', '(b) STEL bertanda -> RENDAM tetap NOT YET (FINISHING 0)')
    cek(st(peta, T([[1, 'X', 'STEL'], [1, 'X', 'FINISHING']]), 'RENDAM', rel) === 'TO DO', '(b) STEL+FINISHING bertanda berurutan -> RENDAM TO DO')
    cek(alasan(peta, T([[1, 'X', 'STEL']]), 'RENDAM', rel) === 'Tunggu FINISHING minimal 25% (sekarang 0%)', '(b) alasan NOT YET menyebut pendahulu tak bertanda: ' + alasan(peta, T([[1, 'X', 'STEL']]), 'RENDAM', rel))
    cek(alasan(peta, T([[1, 'X', 'STEL']]), 'FINISHING', rel) === null, '(b) FINISHING TO DO -> tanpa alasan')
    cek(st(peta, T([[1, 'X', 'RAKIT']]), 'WIRING CONTROL', rel) === 'TO DO' && st(peta, kosong, 'WIRING CONTROL', rel) === 'NOT YET', '(b) WIRING CONTROL: gerbang RAKIT bertanda -> TO DO (tanpa tanda NOT YET)')
    cek(st(peta, T([[1, 'X', 'RAKIT']]), 'PASANG KOMPONEN', rel) === 'TO DO', '(b) RAKIT bertanda -> PASANG KOMPONEN TO DO')
    cek(st(peta, T([[1, 'X', 'STEL']]), 'STEL', rel) === B.computeProsesStatus(peta, 'STEL', rel) && st(peta, T([[1, 'X', 'STEL']]), 'STEL', rel) === 'TO DO', '(b) proses sendiri bertanda -> status dari progres asli (bukan DONE palsu)')
    cek(st({ ...peta, STEL: 40 }, T([[1, 'X', 'STEL']]), 'STEL', rel) === 'IN PROGRESS', '(b) proses sendiri bertanda 40% -> IN PROGRESS (bukan DONE)')
    cek(B.computeProsesStatus(B.petaStatusDenganTanda(peta, 1, 'X', T([[1, 'X', 'STEL']])), 'STEL', rel) === 'DONE', '(b) tanpa prosesDihitung: bertanda = 100 (DONE) - pemanggil WAJIB memberi proses')
    cek(st(peta, T([[1, 'X', 'STEL']]), 'FINISHING', rel, 2) === 'NOT YET' && st(peta, T([[1, 'X', 'STEL']]), 'FINISHING', rel, 1, 'Y') === 'NOT YET', '(b) panel / kode lain tidak terpengaruh')
    cek(j(peta) === asli, '(b) peta asli tidak diubah (tanpa efek samping)')
    const m = B.petaStatusDenganTanda(peta, 1, 'X', T([[1, 'X', 'STEL']]))
    cek(m !== peta && m.STEL === 100 && m.FINISHING === 0 && m.POTONG === 100, '(b) salinan: hanya STEL = 100')
    const mNull = B.petaStatusDenganTanda(null, 1, 'X', T([[1, 'X', 'POTONG']]))
    cek(mNull && mNull.POTONG === 100 && B.computeProsesStatus(mNull, 'BENDING', rel) === 'TO DO', '(b) peta null + POTONG bertanda -> BENDING TO DO')
    cek(B.petaStatusDenganTanda(undefined, 1, 'X', kosong) === undefined && B.petaStatusDenganTanda(null, 1, 'X', kosong) === null, '(b) peta kosong tanpa tanda -> dikembalikan apa adanya')
    cek(st(peta, T([[1, 'X', 'STEL']]), 'FINISHING', rel, '1') === 'TO DO', '(b) panel id teks = angka')
    cek(st({ POTONG: 0, BENDING: 0 }, T([[1, 'X', 'POTONG']]), 'BENDING', undefined) === 'TO DO', '(b) relevan tidak diberikan (ALL_PROSES) -> POTONG bertanda membuka BENDING')
    // (T2b) proses kunci: pendahulu bertanda dibuang -> gerbang = pendahulu relevan terdekat tak bertanda (= v_awal trigger)
    const p0 = { ...peta, BENDING: 0 }
    cek(st(p0, T([[1, 'X', 'STEL']]), 'FINISHING', rel) === 'NOT YET' && alasan(p0, T([[1, 'X', 'STEL']]), 'FINISHING', rel) === 'Tunggu BENDING minimal 25% (sekarang 0%)', '(b) STEL bertanda + BENDING 0 -> FINISHING NOT YET, tunggu BENDING (sama dgn cap)')
    cek(st({ ...peta, BENDING: 100 }, T([[1, 'X', 'STEL']]), 'FINISHING', rel) === 'TO DO', '(b) STEL bertanda + BENDING 100 -> FINISHING TO DO')
    cek(st({ ...peta, BENDING: 24 }, T([[1, 'X', 'STEL']]), 'FINISHING', rel) === 'NOT YET' && st({ ...peta, BENDING: 25 }, T([[1, 'X', 'STEL']]), 'FINISHING', rel) === 'TO DO', '(b) ambang 25% berlaku pada pendahulu tak bertanda')
    const semuaSebelum = T(['POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING'].map((p) => [1, 'X', p]))
    cek(st({ RAKIT: 0 }, semuaSebelum, 'RAKIT', rel) === 'TO DO' && alasan({ RAKIT: 0 }, semuaSebelum, 'RAKIT', rel) === null, '(b) semua pendahulu bertanda -> RAKIT tanpa gerbang (TO DO)')
    cek(j(B.relevanStatusDenganTanda(rel, 1, 'X', T([[1, 'X', 'STEL']]), 'FINISHING')) === j(rel.filter((p) => p !== 'STEL')), '(b) daftar gerbang: STEL dibuang')
    cek(B.relevanStatusDenganTanda(rel, 1, 'X', T([[1, 'X', 'STEL']]), 'PASANG KOMPONEN') === rel && B.petaStatusDenganTanda(peta, 1, 'X', T([[1, 'X', 'STEL']]), 'FINISHING') === peta, '(b) proses kunci: peta tidak diubah; proses peringatan: daftar tidak diubah')
    cek(j(B.relevanStatusDenganTanda(['STEL'], 1, 'X', T([[1, 'X', 'STEL']]), 'FINISHING')) === j(['FINISHING']) && B.computeProsesStatus({}, 'FINISHING', ['STEL']) === 'TO DO', '(b) daftar habis -> [proses] (tetap TO DO seperti tanpa tanda, bukan jatuh ke ALL_PROSES)')
    cek(st({ ...peta, RAKIT: 0, PAINTING: 0 }, T([[1, 'X', 'RAKIT']]), 'PASANG KOMPONEN', rel) === 'TO DO' && st({ ...peta, RAKIT: 0 }, T([[1, 'X', 'RAKIT']]), 'WIRING CONTROL', rel) === 'TO DO', '(b) peringatan: RAKIT bertanda tetap dianggap 100 (PASANG & pintasan WIRING)')
    cek(st({ ...peta, RAKIT: 0 }, T([[1, 'Y', 'RAKIT']]), 'PASANG KOMPONEN', rel, 1, 'Y') === 'TO DO' && st({ ...peta, RAKIT: 0 }, T([[1, 'Y', 'RAKIT']]), 'PASANG KOMPONEN', rel, 1, 'X') === 'NOT YET', '(b) peringatan: tanda kode Y hanya membuka kode Y')
    cek(st({ ...peta, RAKIT: 0 }, T([[1, 'X', 'STEL'], [1, 'X', 'RAKIT']]), 'PASANG KOMPONEN', rel) === 'TO DO', '(b) peringatan: beberapa tanda (STEL+RAKIT) -> semua dianggap 100')
    // properti: semua proses kunci x semua kombinasi tanda x progres acak -> gerbang status = pendahulu trigger
    {
      let beda = 0, contoh = '', nKasus = 0
      for (let mask = 0; mask < 128; mask++) {
        const tanda = MEK.filter((_, i) => mask & (1 << i))
        const peta2 = T(tanda.map((p) => [1, 'X', p]))
        for (let r = 0; r < 6; r++) {
          const relR = r === 0 ? undefined : [...MEK, 'PASANG KOMPONEN'].filter(() => acak() < 0.8)
          const prog = Object.fromEntries(MEK.map((p) => [p, [0, 0, 10, 24, 25, 60, 100][Math.floor(acak() * 7)]]))
          for (const x of MEK) {
            nKasus++
            const relEf = (relR && relR.length > 0) ? relR : MEK
            const sebelum = MEK.slice(0, MEK.indexOf(x)).reverse().find((p) => relEf.includes(p) && !tanda.includes(p))
            const v = prog[x] || 0
            const harap = v >= 100 ? 'DONE' : v > 0 ? 'IN PROGRESS' : (!relEf.includes(x) || !sebelum) ? 'TO DO' : (prog[sebelum] || 0) < 25 ? 'NOT YET' : 'TO DO'
            const dapat = st(prog, peta2, x, relR)
            if (dapat !== harap) { beda++; if (!contoh) contoh = j({ tanda, relR, prog, x, harap, dapat }) }
          }
        }
      }
      cek(nKasus >= 5000 && beda === 0, `(b) properti gerbang = pendahulu trigger (${beda} beda dari ${nKasus}) ${contoh}`)
    }
  }
  // (c) pemanggil
  if (!diam) {
    const f = (p) => fs.readFileSync(path.join(AKAR, p), 'utf8').replace(/\r\n/g, '\n')
    const TM = f('src/components/TaskMonitoring.tsx'), RH = f('src/components/RencanaHarian.tsx'), AP = f('src/lib/aktivitasPanel.ts'), LP = f('src/components/LaporanPasangKomponenView.tsx')
    cek(TM.includes('computeProsesStatus(petaStatusDenganTanda(progressMap,selectedPanel.id,kode,petaTanda,proses),proses,relevanStatusDenganTanda(relevantProses,selectedPanel.id,kode,petaTanda,proses))') && /pct:progressMap\[proses\]\|\|0\};\s*\n\s*\};/.test(TM), '(c) TaskMonitoring: peta & daftar status, pct dari peta asli')
    cek(RH.includes('const petaStatus=petaStatusDenganTanda(petaPipeline,t.panelId,kode,petaDikecualikanGlobal(),t.proses);') && RH.includes('const relevanStatus=relevanStatusDenganTanda(relevantProsesKode,t.panelId,kode,petaDikecualikanGlobal(),t.proses);') && RH.includes('const pipelineStatus=computeProsesStatus(petaStatus,t.proses,relevanStatus);') && RH.includes('title={alasanNotYet(petaStatus,t.proses,relevanStatus)||undefined}') && !/computeProsesStatus\(petaPipeline|alasanNotYet\(petaPipeline/.test(RH), '(c) RencanaHarian: status & alasan lewat peta & daftar status')
    cek(AP.includes('computeProsesStatus(petaStatusDenganTanda(peta, panel.id, kode, petaTanda, proses), proses,\n    relevanStatusDenganTanda(getRelevantProsesForKode(kode, panel.tipe), panel.id, kode, petaTanda, proses))') && AP.includes('const pct = Number(peta[proses]) || 0'), '(c) aktivitasPanel: peta & daftar status, pct dari peta asli')
    const LW = f('src/components/LaporanWiringKomponenView.tsx')
    cek(LW.includes('const progressMap=petaStatusDenganTanda(getBestProgressMap(panel.checklist?.[kode]),panel.id,kode,petaDikecualikanGlobal(),"PASANG KOMPONEN")') && /\}\),\[allPanels,versiDikecualikan\]\)/.test(LW), '(c) LaporanWiringKomponen: gerbang RAKIT lewat peta status + memo ikut versi tanda')
    cek(/const progressMap=petaStatusDenganTanda\(getBestProgressMap\(panel\.checklist\?\.\[kode\]\),panel\.id,kode,petaDikecualikanGlobal\(\),"PASANG KOMPONEN"\)\s*\n\s*if\(isTahap\)/.test(LP) && /\}\),\[allPanels,versiDikecualikan\]\)/.test(LP), '(c) LaporanPasangKomponen: gerbang RAKIT tahap & computeProsesStatus lewat petaStatus')
    const semua = execSync('git grep -n -E "computeProsesStatus\\(|alasanNotYet\\(" -- src', { cwd: AKAR }).toString().split('\n').filter((l) => l && !/export function|panelHelpers\.ts:|^src\/components\/RencanaHarian\.tsx:\d+:\/\//.test(l))
    // LaporanPasangKomponenView: progressMap di fungsi itu SUDAH peta status (diperiksa di atas)
    const tanpa = semua.filter((l) => !/petaStatus|petaStatusDenganTanda/.test(l) && !(l.startsWith('src/components/LaporanPasangKomponenView.tsx:') && l.includes('return computeProsesStatus(progressMap,"PASANG KOMPONEN"')))
    cek(tanpa.length === 0, '(c) semua pemanggil computeProsesStatus/alasanNotYet lewat peta status: ' + j(tanpa))
  }
  return { gagal, lulus }
}

const B = await muat(AKAR)
const h = await jalankan(B, false)
console.log(`${h.lulus} lulus, ${h.gagal} gagal`)
let gagalMutasi = 0
if (MUTASI) {
  const MUT = [
    ['nilai 100 jadi 99', 'salin[p]=100;', 'salin[p]=99;'],
    ['selalu menyalin (referensi beda tanpa tanda)', 'let hasil:Record<string,number>|undefined|null=progressMap;', 'let hasil:Record<string,number>|undefined|null=progressMap?{...progressMap}:progressMap;'],
    ['ubah peta asli (efek samping)', 'const salin:Record<string,number>=hasil===progressMap?{...(progressMap||{})}:(hasil as Record<string,number>);', 'const salin:Record<string,number>=(progressMap||{}) as Record<string,number>;'],
    ['abaikan kode (tanda proses manapun)', 'if(p===prosesDihitung||!kodeDikecualikan(panelId,p,kode,petaTanda))continue;', 'if(p===prosesDihitung||!kodeDikecualikan(panelId,p,"X",petaTanda))continue;'],
    ['hanya tanda pertama', 'hasil=salin;\n  }', 'hasil=salin;break;\n  }'],
    // (T2b) 'prosesDihitung diabaikan' di loop peta tidak lagi berefek (proses kunci keluar lebih awal) -> diganti mutasi daftar
    ['relevan: proses sendiri ikut dibuang', 'p!==prosesDihitung&&kodeDikecualikan(panelId,p,kode,petaTanda)', 'kodeDikecualikan(panelId,p,kode,petaTanda)'],
    ['relevan: pendahulu bertanda tidak dibuang', 'const hasil=dasar.filter(p=>!buang.includes(p));', 'const hasil=dasar;'],
    ['proses kunci tetap diisi 100 (bukan lewati)', 'if(prosesDihitung!==undefined&&PROSES_MEKANIK_TANDA.includes(prosesDihitung))return progressMap;\n', ''],
    ['daftar habis jatuh ke ALL_PROSES', 'return hasil.length>0?hasil:[prosesDihitung];', 'return hasil;'],
    ['peringatan ikut dibuang (bukan 100)', 'if(!PROSES_MEKANIK_TANDA.includes(prosesDihitung))return relevantProses;', 'if(prosesDihitung==="")return relevantProses;'],
  ]
  for (const [nama, a, b] of MUT) {
    const src = SUMBER.replace(/\r\n/g, '\n')
    if (src.split(a).length !== 2) { console.log('  MUTASI TIDAK TERPASANG:', nama); gagalMutasi++; continue }
    const M = await muat(AKAR, src.replace(a, b))
    const r = await jalankan(M, true)
    console.log(`  mutasi "${nama}": ${r.gagal > 0 ? 'TERTANGKAP' : 'LOLOS (buruk)'} (${r.gagal} gagal)`)
    if (r.gagal === 0) gagalMutasi++
  }
  console.log(`mutasi: ${MUT.length - gagalMutasi}/${MUT.length} tertangkap`)
}
process.exit(h.gagal || gagalMutasi ? 1 : 0)
