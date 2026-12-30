// UJI TANDA PER KODE 7 PROSES MEKANIK (T1, 30 Des 2026; dev-only, tidak masuk bundel aplikasi).
// Pakai: node scripts/uji-tanda-mekanik-t1.mjs [basis]   (default c6adbd4 = main sebelum T1)
// Tanpa jaringan & tanpa kunci: supabase di-stub, aturan urutan & peta tanda diisi langsung.
//   (a) urutanProses.ts: tanpa tanda / tanda BUSBAR-WIRING / '*' proses mekanik (diabaikan peta) -> hasil IDENTIK versi lama.
//   (b) pendahulu bertanda -> dibandingkan ke kandidat berikutnya; proses sendiri bertanda -> tidak dicek; ctx.bertanda kustom
//       (mis. '*') dihormati; data lama terbalik tetap dilaporkan & tidak diperingatkan ulang (pelanggaranUrutanBaru).
//   (c) struktur SQL migrasi 20261230010000: daftar 7 proses sama di semua kemunculan = PROSES_MEKANIK_TANDA; trigger baru =
//       trigger 20261022010000 + baris tambahan saja; K17/K18 baru = versi 20261022020000 + baris tambahan saja; cabang
//       '*'/WIRING/BUSBAR _pks_cek tetap; $$ seimbang; pasca-cek sebelum commit.
//   (d) rollback: _pks_cek = 20261229010000 persis, trigger = 20261022010000 persis, penjaga sebelum create, SELECT akhir
//       sesudah commit. (e) pra-cek hanya SELECT; verifikasi: tulisan hanya di blok DO yang berakhir RAISE EXCEPTION.
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(AKAR, 'node_modules', '.cache', 'uji-tanda-mekanik-t1')
fs.mkdirSync(CACHE, { recursive: true })
let gagal = 0, lulus = 0
const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; if (gagal <= 40) console.log('  GAGAL:', pesan) } }
const j = (x) => JSON.stringify(x)
const baca = (f) => fs.readFileSync(path.join(AKAR, f), 'utf8').replace(/\r\n/g, '\n')

const basis = process.argv[2] || 'c6adbd4'
const LAMA = path.join(CACHE, 'lama')
fs.rmSync(LAMA, { recursive: true, force: true }); fs.mkdirSync(LAMA, { recursive: true })
execSync(`git archive --format=tar ${basis} src | tar -x -C "${LAMA.replace(/\\/g, '/')}"`, { cwd: AKAR, shell: 'bash' })
console.log(`   basis (versi LAMA): ${basis} = ${execSync(`git rev-parse --short ${basis}`, { cwd: AKAR }).toString().trim()}`)

const stubSupabase = {
  name: 'stub-supabase',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, (a) => !a.path.startsWith('@') ? { path: 'stub', namespace: 'stub' } : undefined)
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const supabase = {}; export const supabaseRead = {}; export const supabaseUrl = ""; export const supabaseAnonKey = ""; export default {}', loader: 'js' }))
  },
}
async function muat(akar, nama) {
  const masuk = path.join(CACHE, nama + '-masuk.ts')
  fs.writeFileSync(masuk, `export * from '${path.join(akar, 'src/lib/urutanProses.ts').replace(/\\/g, '/')}'\nexport * as KD from '${path.join(akar, 'src/lib/kodeDikecualikan.ts').replace(/\\/g, '/')}'\n`)
  const keluar = path.join(CACHE, nama + '.mjs')
  await build({ entryPoints: [masuk], bundle: true, format: 'esm', platform: 'node', outfile: keluar, logLevel: 'silent', plugins: [stubSupabase] })
  return import(pathToFileURL(keluar).href + '?t=' + Date.now())
}
const L = await muat(LAMA, 'lama'), B = await muat(AKAR, 'baru')
const MEK = ['POTONG', 'BENDING', 'STEL', 'FINISHING', 'RENDAM', 'PAINTING', 'RAKIT']

// aturan = isi urutan_proses 20261022010000
const ATURAN = [
  ['POTONG', [], 'kunci'], ['BENDING', ['POTONG'], 'kunci'], ['STEL', ['BENDING', 'POTONG'], 'kunci'],
  ['FINISHING', ['STEL', 'BENDING', 'POTONG'], 'kunci'], ['RENDAM', ['FINISHING', 'STEL', 'BENDING', 'POTONG'], 'kunci'],
  ['PAINTING', ['RENDAM', 'FINISHING', 'STEL', 'BENDING', 'POTONG'], 'kunci'],
  ['RAKIT', ['PAINTING', 'RENDAM', 'FINISHING', 'STEL', 'BENDING', 'POTONG'], 'kunci'],
  ['PASANG KOMPONEN', ['RAKIT', 'PAINTING', 'RENDAM', 'FINISHING', 'STEL', 'BENDING', 'POTONG'], 'peringatan'],
  ['WIRING CONTROL', ['PAINTING', 'RENDAM', 'FINISHING', 'STEL', 'BENDING', 'POTONG'], 'peringatan'],
  ['WIRING POWER', ['PAINTING', 'RENDAM', 'FINISHING', 'STEL', 'BENDING', 'POTONG'], 'peringatan'],
].map(([proses, pendahulu, mode]) => ({ proses, pendahulu, mode }))
L.setAturanUrutan(ATURAN); B.setAturanUrutan(ATURAN)
const SEMUA = ATURAN.map((a) => a.proses).concat(['BUSBAR', 'QC TEST'])
const pasang = (rows) => { for (const M of [L, B]) M.KD.setPetaDikecualikanGlobal(M.KD.bangunPetaDikecualikan(rows)) }

// data acak tetap (seed)
let s = 7; const acak = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
const panels = new Map(), relevan = new Map(), rows = []
let rid = 1
for (let pid = 1; pid <= 120; pid++) {
  const cl = {}
  for (let k = 1; k <= 8; k++) {
    const kode = 'K' + k
    cl[kode] = { qty: acak() < 0.1 ? 0 : 1 + Math.floor(acak() * 3), progress: Object.fromEntries(SEMUA.map((p) => [p, acak() < 0.3 ? 100 : Math.floor(acak() * 3) * 40])) }
    relevan.set(pid + '|' + kode, SEMUA.filter(() => acak() < 0.7))
  }
  panels.set(pid, { tipe: 'FS', checklist: cl, nama: 'P' + pid })
  for (const pr of SEMUA) {
    const sch = {}
    for (let k = 1; k <= 8; k++) if (acak() < 0.6) {
      const tgl = `2026-12-${String(1 + Math.floor(acak() * 28)).padStart(2, '0')}`
      ;(sch[tgl] ||= []).push({ wp: 'WP', komponen: ['K' + k, ...(acak() < 0.1 ? ['__wiring_x'] : [])], ...(acak() < 0.1 ? { digeserKe: { ['K' + k]: '2026-12-30' } } : {}) })
    }
    rows.push({ id: rid++, panel_id: pid, proses: pr, schedule: sch, deleted_at: acak() < 0.05 ? '2026-12-01' : null })
  }
}
const ctx = { panelById: (id) => panels.get(id), prosesRelevan: (kode, tipe) => relevan.get([...panels.entries()].find(() => false)?.[0] + '|' + kode) || [] }
// prosesRelevan butuh panel; pakai panel yang sedang dicek lewat penutup (cariPelanggaranUrutan memanggil per komponen)
let pidAktif = 0
const ctxP = { panelById: (id) => { pidAktif = id; return panels.get(id) }, prosesRelevan: (kode) => relevan.get(pidAktif + '|' + kode) || [] }
void ctx

console.log('(a) tanpa tanda mekanik -> identik versi lama')
{
  pasang([])
  const a = L.cariPelanggaranUrutan(rows, ctxP), b = B.cariPelanggaranUrutan(rows, ctxP)
  cek(a.length > 50, '(a) uji tidak hampa: pelanggaran lama ' + a.length)
  cek(j(a) === j(b), `(a) tanpa tanda: identik (${a.length} vs ${b.length})`)
  const tandaLain = []
  for (let pid = 1; pid <= 120; pid += 3) for (const pr of ['BUSBAR', 'WIRING CONTROL', 'WIRING POWER', 'PASANG KOMPONEN', 'QC TEST']) tandaLain.push({ panel_id: pid, kode_komponen: 'K' + (1 + pid % 8), proses: pr })
  tandaLain.push({ panel_id: 4, kode_komponen: '*', proses: 'WIRING CONTROL' }, { panel_id: 5, kode_komponen: '*', proses: 'POTONG' }, { panel_id: 6, kode_komponen: '*', proses: 'RENDAM' })
  pasang(tandaLain)
  cek(j(L.cariPelanggaranUrutan(rows, ctxP)) === j(B.cariPelanggaranUrutan(rows, ctxP)), "(a) tanda BUSBAR/WIRING/PASANG KOMPONEN/QC TEST & '*' mekanik (diabaikan peta): identik")
  cek(B.bertandaUrutanBawaan(5, 'K1', 'POTONG') === false, "(a) '*' POTONG diabaikan peta (server menolaknya)")
  cek(B.bertandaUrutanBawaan(4, 'K1', 'WIRING CONTROL') === false, '(a) tanda WIRING tidak mempengaruhi urutan')
  // pelanggaranUrutanBaru identik tanpa tanda
  pasang([])
  const perub = new Map([[rows[3].id, { schedule: { '2026-12-01': [{ wp: 'WP', komponen: ['K1', 'K2', 'K3'] }] } }], [rows[40].id, { schedule: {} }]])
  cek(j(L.pelanggaranUrutanBaru(rows, perub, ctxP)) === j(B.pelanggaranUrutanBaru(rows, perub, ctxP)), '(a) pelanggaranUrutanBaru identik tanpa tanda')
  cek(j(B.KD.PROSES_MEKANIK_TANDA) === j(MEK), '(a) PROSES_MEKANIK_TANDA = 7 proses')
}

console.log('(b) proses mekanik bertanda')
{
  const P = 900
  const cl = { X: { qty: 1, progress: { POTONG: 100, BENDING: 100, STEL: 0, FINISHING: 0, RENDAM: 0, PAINTING: 0, RAKIT: 0 } } }
  panels.set(P, { tipe: 'FS', checklist: cl, nama: 'UJI' })
  relevan.set(P + '|X', [...MEK])
  const r = (proses, tgl) => ({ id: 9000 + MEK.indexOf(proses), panel_id: P, proses, schedule: { [tgl]: [{ wp: 'WP', komponen: ['X'] }] }, deleted_at: null })
  // STEL 10, FINISHING 12, RENDAM 11 (sebelum FINISHING), PAINTING 13, RAKIT 9 (sebelum semua)
  const rw = [r('STEL', '2026-12-10'), r('FINISHING', '2026-12-12'), r('RENDAM', '2026-12-11'), r('PAINTING', '2026-12-13'), r('RAKIT', '2026-12-09')]
  const ref = (M) => M.cariPelanggaranUrutan(rw, ctxP).map((x) => x.prosesAwal + '>' + x.prosesSesudah).sort()
  pasang([])
  cek(j(ref(B)) === j(['FINISHING>RENDAM', 'PAINTING>RAKIT']) && j(ref(L)) === j(ref(B)), '(b) tanpa tanda: FINISHING>RENDAM, PAINTING>RAKIT (= lama): ' + j(ref(B)))
  pasang([{ panel_id: P, kode_komponen: 'X', proses: 'FINISHING' }])
  cek(j(ref(B)) === j(['PAINTING>RAKIT']), '(b) FINISHING bertanda: RENDAM dibandingkan ke STEL (tgl 10 < 11, bukan pelanggaran): ' + j(ref(B)))
  cek(j(ref(L)) === j(['FINISHING>RENDAM', 'PAINTING>RAKIT']), '(b) versi lama tetap melaporkan (uji tidak hampa)')
  pasang([{ panel_id: P, kode_komponen: 'X', proses: 'PAINTING' }])
  cek(j(ref(B)) === j(['FINISHING>RENDAM', 'RENDAM>RAKIT']), '(b) PAINTING bertanda: RAKIT dibandingkan ke RENDAM: ' + j(ref(B)))
  pasang([{ panel_id: P, kode_komponen: 'X', proses: 'RAKIT' }])
  cek(j(ref(B)) === j(['FINISHING>RENDAM']), '(b) RAKIT (proses sendiri) bertanda: tidak dicek: ' + j(ref(B)))
  pasang([{ panel_id: P, kode_komponen: 'X', proses: 'FINISHING' }, { panel_id: P, kode_komponen: 'X', proses: 'STEL' }, { panel_id: P, kode_komponen: 'X', proses: 'PAINTING' }, { panel_id: P, kode_komponen: 'X', proses: 'RENDAM' }])
  cek(j(ref(B)) === j([]), '(b) STEL..PAINTING bertanda: RAKIT tanpa pendahulu terjadwal -> tidak ada pelanggaran: ' + j(ref(B)))
  pasang([{ panel_id: P, kode_komponen: 'Y', proses: 'FINISHING' }, { panel_id: P + 1, kode_komponen: 'X', proses: 'FINISHING' }])
  cek(j(ref(B)) === j(['FINISHING>RENDAM', 'PAINTING>RAKIT']), '(b) tanda kode lain / panel lain tidak berpengaruh')
  // ctx.bertanda kustom: '*' seluruh FINISHING (tidak mungkin di DB utk proses mekanik - CHECK; dihormati bila diberikan pemanggil)
  pasang([])
  const ctxBintang = { ...ctxP, bertanda: (pid, kode, proses) => proses === 'FINISHING' }
  cek(j(B.cariPelanggaranUrutan(rw, ctxBintang).map((x) => x.prosesAwal + '>' + x.prosesSesudah).sort()) === j(['PAINTING>RAKIT']), "(b) ctx.bertanda kustom ('*' FINISHING) dihormati")
  // data terbalik lama: tetap dilaporkan, pelanggaranUrutanBaru tidak memperingatkan ulang; tanda menghapus pelanggaran lama
  const pindah = new Map([[9000 + MEK.indexOf('PAINTING'), { schedule: { '2026-12-14': [{ wp: 'WP', komponen: ['X'] }] } }]])
  cek(B.pelanggaranUrutanBaru(rw, pindah, ctxP).length === 0, '(b) data terbalik lama tidak diperingatkan ulang')
  const pindah2 = new Map([[9000 + MEK.indexOf('PAINTING'), { schedule: { '2026-12-08': [{ wp: 'WP', komponen: ['X'] }] } }]])
  cek(j(B.pelanggaranUrutanBaru(rw, pindah2, ctxP).map((x) => x.prosesAwal + '>' + x.prosesSesudah)) === j(['RENDAM>PAINTING']), '(b) pelanggaran baru tetap diperingatkan')
  pasang([{ panel_id: P, kode_komponen: 'X', proses: 'RENDAM' }])
  cek(j(B.pelanggaranUrutanBaru(rw, pindah2, ctxP).map((x) => x.prosesAwal + '>' + x.prosesSesudah)) === j(['FINISHING>PAINTING']), '(b) RENDAM bertanda: PAINTING dibandingkan ke FINISHING')
  pasang([])
}

console.log('(c) struktur SQL migrasi')
const MIG = baca('supabase/migrations/20261230010000_komponen_status_tanda_mekanik.sql')
const RB = baca('supabase/rollback/20261230010000_tanda_mekanik_t1_rollback.sql')
const PRA = baca('supabase/verifikasi/20261230010000_tanda_mekanik_t1_pracek.sql')
const VER = baca('supabase/verifikasi/20261230010000_tanda_mekanik_t1_verifikasi.sql')
const A3A = baca('supabase/migrations/20261229010000_komponen_status_cek_wiring.sql')
const KUNCI = baca('supabase/migrations/20261022010000_kunci_urutan_progres.sql')
const K1718 = baca('supabase/migrations/20261022020000_kesehatan_k17_k18.sql')
const potongFn = (t, awal) => { const a = t.indexOf(awal); if (a < 0) return ''; return t.slice(a, t.indexOf('end $$;', a) + 7) }
// T1 menambah 'and not ...' sesudah syarat 'where not X or exists (...)' -> syarat lama diberi kurung; kurung dibuang utk pembanding
const normal = (t) => t.split('\n').map((l) => l.trimEnd().replace(/where \((not (?:v_|k\.)ada_mapping or exists \(.*\))\)$/, 'where $1')).join('\n')
{
  const daftar = [...MIG.matchAll(/array\[('POTONG'[^\]]*)\]/g)].map((m) => [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]))
  cek(daftar.length >= 6, '(c) kemunculan daftar 7 proses di migrasi: ' + daftar.length)
  // larik uji pasca-cek (foreach v_proses) boleh berisi 7 proses + proses lain sesudahnya; selain itu harus persis 7 proses
  const luarUji = [...MIG.matchAll(/array\[('POTONG'[^\]]*)\]/g)].filter((m) => !/foreach v_proses in array $/.test(MIG.slice(m.index - 30, m.index)))
  cek(luarUji.length >= 6 && luarUji.every((m) => j([...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1])) === j(MEK)), '(c) semua daftar 7 proses = PROSES_MEKANIK_TANDA (urutan sama): ' + luarUji.length)
  cek(daftar.every((d) => j(d.slice(0, 7)) === j(MEK)), '(c) larik uji pasca-cek diawali 7 proses')
  for (const [nm, t] of [['pracek', PRA], ['verifikasi', VER], ['rollback', RB]]) {
    const d = [...t.matchAll(/(?:array\[|in \()('POTONG'[^\])]*)[\])]/g)].map((m) => [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]))
    cek(d.length >= 1 && d.every((x) => j(x) === j(MEK)), `(c) ${nm}: daftar 7 proses sama (${d.length} kemunculan)`)
  }
  const pks = potongFn(MIG, 'create or replace function public._pks_cek'), pksA = potongFn(A3A, 'create or replace function public._pks_cek')
  cek(pks.length > 3000 && pksA.length > 3000, '(c) _pks_cek baru & A3a terbaca')
  // cabang lama (kalimat galat) tetap
  for (const frasa of ["raise exception 'Proses % tidak bisa ditandai seluruhnya (tahap ini: BUSBAR, WIRING CONTROL, WIRING POWER).'",
    "raise exception 'Kode komponen kosong untuk %: pilih satu komponen, atau tandai seluruh proses.'",
    "raise exception 'Kode % bukan kode % resmi%.'", "' (proses ini hanya bisa ditandai seluruhnya)'",
    "raise exception 'Panel % berjenis BUSBAR: tidak punya komponen %.'", "raise exception 'Panel % tidak ada / sudah dihapus / sudah diarsip.'",
    "'Komponen % bukan komponen BOM jenis % (bom_master/panel_wp_meta) - tidak bisa ditandai.'",
    "raise exception 'Komponen % tidak relevan untuk % pada panel % (jenis %).'",
    "'Komponen % tidak dipakai di panel % (qty 0 / tidak ada di checklist) - tidak perlu ditandai.'",
    'language plpgsql stable security invoker set search_path = pg_catalog, public as $$']) {
    cek(pks.includes(frasa) && pksA.includes(frasa), '(c) _pks_cek: kalimat lama tetap: ' + frasa.slice(0, 70))
  }
  const sel = (t) => t.slice(t.indexOf('  select btrim(p.nama)'), t.indexOf("if panel_nama is null then raise"))
  cek(sel(pks) === sel(pksA) && sel(pks).length > 200, '(c) _pks_cek: pencarian panel/arsip sama persis dgn A3a')
  cek(/elsif v_wiring then[\s\S]*elsif v_mekanik then[\s\S]*elsif p_proses is distinct from 'BUSBAR' then[\s\S]*elsif p_kode is null or not \(p_kode = any\(public\._pks_kode_resmi/.test(pks), '(c) _pks_cek: urutan cabang * > WIRING > mekanik > tak didukung > BUSBAR')
  cek(pks.includes('if (v_wiring or v_mekanik) and not p_boleh_arsip then'), '(c) _pks_cek: syarat relevansi/qty berlaku utk WIRING & mekanik, bukan batal')
  cek(MIG.indexOf('revoke all on function public._pks_cek') > MIG.indexOf('create or replace function public._pks_cek'), '(c) revoke sesudah create')
  // trigger baru = asli + baris tambahan
  const tA = potongFn(KUNCI, 'create or replace function public.panels_validate_urutan_progres()')
  const tB = potongFn(MIG, 'create or replace function public.panels_validate_urutan_progres()')
  const tambahanT = (l) => /v_tanda|\(T1\)|s\.panel_id = NEW\.id|and s\.proses = any\(array|Tanpa tanda -> larik kosong/.test(l)
  const bersihT = tB.split('\n').filter((l) => !tambahanT(l)).join('\n')
  cek(tA.length > 1500 && normal(bersihT) === normal(tA), '(c) trigger baru tanpa baris (T1) = trigger 20261022010000 persis')
  cek(!/security definer|set search_path/i.test(tB), '(c) trigger tetap INVOKER tanpa search_path')
  cek(/if r\.proses = any\(v_tanda\) then continue; end if;[\s\S]*if v_ada_mapping and not exists/.test(tB), '(c) trigger: proses bertanda dilewati sebelum cek relevansi')
  cek(/and not \(u\.p = any\(v_tanda\)\)[\s\S]*order by u\.n limit 1/.test(tB), '(c) trigger: pendahulu bertanda dilewati')
  // K17/K18 baru = versi 20261022020000 + baris tambahan
  const q = (t, k) => { const a = t.indexOf(`when '${k}' then $q$`); return a < 0 ? '' : t.slice(a, t.indexOf('$q$', a + 20) + 3) }
  const tambahanK = (l) => /\(T1\)|panel_komponen_status|s\.proses = r\.proses|any\(k\.tanda\)|as tanda$|r\.proses = any\(array/.test(l)
  for (const k of ['K17', 'K18']) {
    const a = q(K1718, k), b = q(MIG, k)
    const bb = b.split('\n').filter((l) => !tambahanK(l)).join('\n').replace('as ada_mapping,', 'as ada_mapping')
    cek(a.length > 800 && normal(bb) === normal(a), `(c) ${k} baru tanpa baris (T1) = versi 20261022020000 persis`)
  }
  cek(MIG.includes("alter function public._sql_cek_kesehatan(text) rename to _sql_cek_kesehatan_k1_k27b;") && MIG.includes('else public._sql_cek_kesehatan_k1_k27b(p_kode)'), '(c) lapisan kesehatan baru meneruskan kode lain')
  for (const [nm, t] of [['migrasi', MIG], ['rollback', RB], ['verifikasi', VER]]) {
    const tanpa = t.replace(/\$\$|\$q\$|\$f\$/g, '').replace(/\)\?\$'/g, ")?'") // akhir pola regex '^...$' bukan kutip dolar
    cek((t.match(/\$\$/g) || []).length % 2 === 0 && (t.match(/\$q\$/g) || []).length % 2 === 0 && (t.match(/\$f\$/g) || []).length % 2 === 0 && !/(^|[^$\w])\$([^$\d]|$)/.test(tanpa), `(c) ${nm}: pasangan $$/$q$/$f$ seimbang, tanpa $ tunggal`)
  }
  const ic = MIG.lastIndexOf('commit;')
  cek(MIG.indexOf('begin;') < MIG.indexOf('do $$') && MIG.lastIndexOf('do $$') < ic && MIG.indexOf("set local lock_timeout = '5s';") > 0, '(c) migrasi: begin, lock_timeout, pra-cek & pasca-cek dalam transaksi')
  cek(MIG.indexOf('raise exception \'Sudah ada % tanda aktif') < MIG.indexOf('create or replace function public._pks_cek'), '(c) pra-cek tanda mekanik sebelum create')
}

console.log('(d) rollback')
{
  const pksRB = potongFn(RB, '-- Validasi panel + kode. p_boleh_arsip'), pksA = potongFn(A3A, '-- Validasi panel + kode. p_boleh_arsip')
  cek(pksRB.length > 3000 && pksRB === pksA, '(d) rollback _pks_cek = 20261229010000 persis')
  const tRB = potongFn(RB, 'create or replace function public.panels_validate_urutan_progres()'), tA = potongFn(KUNCI, 'create or replace function public.panels_validate_urutan_progres()')
  cek(tRB.length > 1500 && tRB === tA, '(d) rollback trigger = 20261022010000 persis')
  const iJaga = RB.indexOf('Rollback DIHENTIKAN: masih ada'), iCreate = RB.indexOf('create or replace function')
  cek(iJaga > 0 && iJaga < iCreate, '(d) penjaga tanda mekanik aktif sebelum create')
  cek(RB.indexOf('drop function public._sql_cek_kesehatan(text);') < RB.indexOf('alter function public._sql_cek_kesehatan_k1_k27b(text) rename to _sql_cek_kesehatan;') && RB.indexOf('drop function public._sql_cek_kesehatan(text);') > 0, '(d) lapisan kesehatan: drop lalu rename')
  cek(RB.lastIndexOf('commit;') < RB.lastIndexOf('select pg_get_functiondef') && RB.lastIndexOf('do $$') < RB.lastIndexOf('commit;'), '(d) pasca-cek sebelum commit, SELECT akhir sesudah commit')
  cek(RB.indexOf('begin;') < RB.indexOf('do $$') && RB.includes("set local lock_timeout = '5s';"), '(d) rollback dalam transaksi + lock_timeout')
}

console.log('(e) pra-cek & verifikasi')
{
  const tanpaKomentar = (t) => t.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n')
  const praK = tanpaKomentar(PRA)
  cek(!/\b(insert|update|delete|create|drop|alter|truncate|grant|revoke|do)\b\s/i.test(praK.replace(/'[^']*'/g, "''")), '(e) pra-cek: tanpa pernyataan tulis/DDL/DO')
  cek(!/select\s+\*\s+from\s+public\.admins/i.test(PRA + VER) && !/\ba\.\*/.test(PRA + VER), '(e) tanpa select * pada admins')
  cek(/kode_bom[\s\S]*tanpa_mapping/.test(PRA) && /proses_awal[\s\S]*proses_sesudah/.test(PRA) && /komponen_progres_lebih_0/.test(PRA), '(e) pra-cek memuat 3 kueri yang diminta (tanpa mapping, terbalik, progres > 0)')
  // verifikasi: setiap kemunculan insert/update/create hanya di dalam blok do $$ ... $$ yang diakhiri raise exception
  const blokDo = [...VER.matchAll(/do \$\$([\s\S]*?)end \$\$;/g)].map((m) => m[1])
  const verLuarDo = tanpaKomentar(VER.replace(/do \$\$[\s\S]*?end \$\$;/g, '')).replace(/'[^']*'/g, "''")
  cek(!/\b(insert|update|delete|create|drop|alter|truncate)\b\s/i.test(verLuarDo), '(e) verifikasi: di luar blok DO hanya SELECT')
  cek(blokDo.length === 2 && blokDo.every((b) => /raise exception 'HASIL [^']*'[^;]*;\s*$/.test(b.trim().replace(/\n/g, ' ').replace(/\s+/g, ' ') + '') || /raise exception 'HASIL/.test(b.slice(b.lastIndexOf('raise exception')))), '(e) verifikasi: 2 blok DO, masing-masing diakhiri raise exception HASIL')
  for (const b of blokDo) {
    const akhir = b.slice(b.lastIndexOf('raise exception'))
    cek(/^raise exception 'HASIL[\s\S]*;\s*$/.test(akhir.trim()) && !/\bexception\s+when\b/i.test(akhir), '(e) blok DO: raise exception adalah pernyataan terakhir (di luar penangkap)')
  }
  const tulisDiDo = blokDo.filter((b) => /\binsert into public\.|\bupdate public\./i.test(b))
  cek(tulisDiDo.every((b) => /panel_id = -99000\d|values \(-99000\d/.test(b) && !/update public\.panels\b/.test(b)), '(e) blok DO hanya menulis tanda panel fiktif -99000x, tidak menyentuh public.panels')
  const jumlahSengaja = (VER.match(/^-- \(\d+\) \[SENGAJA GALAT/gm) || []).length
  cek(jumlahSengaja === 7, '(e) blok bertanda SENGAJA GALAT: ' + jumlahSengaja)
}

console.log(`${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
