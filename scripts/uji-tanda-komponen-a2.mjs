// UJI MENU "TIDAK DIPERLUKAN" DETAIL PROGRESS (A2, 28 Des 2026; dev-only, tidak masuk bundel aplikasi).
// Pakai: node scripts/uji-tanda-komponen-a2.mjs [basis]
// Tanpa jaringan & tanpa kunci: klien Supabase TIRUAN di memori (pencatat panggilan RPC) - tidak ada panggilan ke DB mana pun.
//   A. pembungkus RPC + alur dialog (lib/tandaKomponen): tandai sukses (timer_ids dikirim APA ADANYA, termasuk []), '*' tanpa daftar
//      tidak terkirim, galat 55000/55P03/57014/42501/22023 -> banner & aksi sesuai, tanpa kirim ulang otomatis, klik ganda = satu
//      panggilan, batalkan tanda, validasi alasan/catatan, hasil sudah_ditandai/tercakup -> tanpa tombol Tandai.
//   B. gerbang: flag mati / bukan divisi persis 'admin' -> tidak boleh menandai.
//   C. tampilan dialog (render statis react-dom/server): kotak, dampak, kalimat tetap, timer, peringatan rilis, tombol.
//   D. (commit integrasi) Detail Progress: flag mati + tabel kosong -> keluaran IDENTIK dgn basis; titik masuk hanya admin + flag.
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(AKAR, 'node_modules', '.cache', 'uji-tanda-komponen-a2')
fs.mkdirSync(CACHE, { recursive: true })
let gagal = 0, lulus = 0
const cek = (syarat, pesan) => { if (syarat) lulus++; else { gagal++; console.log('  GAGAL:', pesan) } }
const j = (x) => JSON.stringify(x)

const stubSupabase = {
  name: 'stub-supabase',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, (a) => !a.path.startsWith('@') ? { path: 'stub', namespace: 'stub' } : undefined)
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents:
      'const db = new Proxy({}, { get: (_, k) => { const d = globalThis.__ujiDb; if (!d) throw new Error("stub supabase: tidak ada db uji (" + String(k) + ")"); const v = d[k]; return typeof v === "function" ? v.bind(d) : v } });' +
      ' export const supabase = db; export const supabaseRead = db; export const supabaseUrl = "http://uji.invalid"; export const supabaseAnonKey = "uji-tiruan"; export default db', loader: 'js' }))
  },
}
async function bundel(dir, nama, isi, env = {}) {
  const keluar = path.join(AKAR, 'node_modules', '.uji-tanda-a2-' + nama + '.mjs') // di node_modules: impor eksternal react ditemukan
  await build({
    stdin: { contents: isi.join('\n'), resolveDir: dir, loader: 'tsx' },
    bundle: true, format: 'esm', platform: 'node', outfile: keluar, logLevel: 'error', plugins: [stubSupabase], jsx: 'automatic', external: ['react', 'react-dom', 'react-dom/server', 'react/jsx-runtime'],
    define: { 'import.meta.env': JSON.stringify(env) },
  })
  return import(pathToFileURL(keluar).href + '?v=' + Date.now())
}
const EKSPOR = [
  "export * from './src/lib/tandaKomponen.ts'",
  "export { TampilanDialogTanda } from './src/components/DialogTandaKomponen.tsx'",
  "export { renderToStaticMarkup } from 'react-dom/server'",
  "export { createElement } from 'react'",
  "export { bangunPetaDikecualikan, bangunStatusDikecualikan, setPetaDikecualikanGlobal, statusTandaGlobal, kodeBertandaSendiri, versiDikecualikanGlobal, KODE_BUSBAR_RESMI } from './src/lib/kodeDikecualikan.ts'",
]
const T = await bundel(AKAR, 'baru-mati', EKSPOR)
const TF = await bundel(AKAR, 'baru-nyala', EKSPOR, { VITE_FITUR_TIDAK_DIPERLUKAN: '1' })

// ── klien tiruan ──
function dbTiruan(jawab) {
  const panggilan = []
  return { panggilan, rpc: (nama, arg) => { panggilan.push({ nama, arg: JSON.parse(JSON.stringify(arg)) }); return Promise.resolve(jawab(nama, arg, panggilan.length)) } }
}
const galat = (code, message) => ({ data: null, error: { code, message } })
const ok = (data) => ({ data, error: null })
const ADMIN = { username: 'adm.uji', divisi: 'admin', nama: 'Admin Uji' }
const SAS = { panelId: 634, panelNama: 'PP-ESC.P1', woNumber: '114', kode: '*', proses: 'WIRING CONTROL' }
const SAS_KODE = { ...SAS, kode: 'GROUND', proses: 'BUSBAR' }
const pratinjau = (p = {}) => ({ hasil: 'akan_ditandai', status_dipakai: 'tidak_diperlukan', status_aktif: null,
  jejak: { progres: 40, progres_legacy: 0, ada_timer: true, ada_jejak: true }, timer_jalan: 2, pekerja_terdampak: 2,
  timer_ids: [501, 502], pekerja_ids: [7, 9], tercakup_seluruh_proses: false, panel: 'PP-ESC.P1', wo_number: '114', ...p })
const tunggu = () => new Promise((r) => setTimeout(r, 0))
const senyap = async (fn) => { const e = console.error; console.error = () => {}; try { return await fn() } finally { console.error = e } }

console.log('A. pembungkus RPC + alur dialog')
{
  // A1 tandai '*' sukses: timer_ids dikirim apa adanya; onBerhasil sekali dgn teks banner hijau
  for (const ids of [[501, 502], []]) {
    const db = dbTiruan((n) => n === 'pratinjau_tandai_komponen' ? ok(pratinjau({ timer_ids: ids, timer_jalan: ids.length }))
      : ok({ hasil: 'ditandai', id: 1, status: 'tidak_diperlukan', timer_dihentikan: ids }))
    const hasil = []
    const a = T.buatAlurTanda({ db, user: ADMIN, sasaran: SAS, mode: 'tandai', onBerhasil: (h) => hasil.push(h) })
    cek(a.keadaan().tahap === 'memuat', 'A1 tandai mulai memuat')
    await a.muatPratinjau()
    cek(a.keadaan().tahap === 'siap' && db.panggilan.length === 1, 'A1 pratinjau dipanggil sekali ' + j(db.panggilan))
    const p0 = db.panggilan[0]
    cek(p0.nama === 'pratinjau_tandai_komponen' && j(p0.arg) === j({ p_aktor: { admin: 'adm.uji' }, p_panel_id: 634, p_kode: '*', p_proses: 'WIRING CONTROL' }), 'A1 argumen pratinjau ' + j(p0.arg))
    const r = await a.kirim({ alasan: '  panel tanpa wiring control  ', catatan: '' })
    const t = db.panggilan[1]
    cek(r === 'terkirim' && db.panggilan.length === 2 && t.nama === 'tandai_komponen_tidak_diperlukan', 'A1 tandai terkirim sekali')
    cek(j(t.arg.p_timer_ids_diharapkan) === j(ids), `A1 p_timer_ids_diharapkan apa adanya ${j(ids)} -> ${j(t.arg.p_timer_ids_diharapkan)}`)
    cek(t.arg.p_alasan === 'panel tanpa wiring control' && t.arg.p_catatan === null && j(t.arg.p_aktor) === j({ admin: 'adm.uji' }), 'A1 alasan di-trim, catatan kosong = null ' + j(t.arg))
    cek(hasil.length === 1 && hasil[0].teks === `Ditandai tidak diperlukan: seluruh proses WIRING CONTROL. ${ids.length} timer ditutup.`, 'A1 banner hijau ' + j(hasil))
  }
  // A1b per kode: status tidak_dipakai
  {
    const db = dbTiruan((n) => n === 'pratinjau_tandai_komponen' ? ok(pratinjau({ timer_ids: [], timer_jalan: 0, status_dipakai: 'tidak_dipakai', jejak: { ada_jejak: false } }))
      : ok({ hasil: 'ditandai', status: 'tidak_dipakai', timer_dihentikan: [] }))
    const hasil = []
    const a = T.buatAlurTanda({ db, user: ADMIN, sasaran: SAS_KODE, mode: 'tandai', onBerhasil: (h) => hasil.push(h) })
    await a.muatPratinjau(); await a.kirim({ alasan: 'tidak dipasang', catatan: 'cek gambar rev 2' })
    cek(db.panggilan[1].arg.p_kode === 'GROUND' && db.panggilan[1].arg.p_catatan === 'cek gambar rev 2' && j(db.panggilan[1].arg.p_timer_ids_diharapkan) === '[]', 'A1b per kode ' + j(db.panggilan[1].arg))
    cek(hasil[0]?.teks === 'Ditandai tidak dipakai: GROUND BUSBAR. 0 timer ditutup.', 'A1b banner ' + j(hasil))
  }
  // A2 '*' tanpa daftar tidak boleh terkirim (pembungkus & alur)
  {
    const db = dbTiruan(() => ok({ hasil: 'ditandai' }))
    let e = null
    try { await T.tandaiTidakDiperlukan(db, ADMIN, SAS, { alasan: 'alasan cukup', timerIds: undefined }) } catch (x) { e = x }
    cek(e && e.code === 'KLIEN' && db.panggilan.length === 0, "A2 pembungkus: '*' tanpa daftar ditolak di klien, 0 panggilan")
    e = null
    try { await T.tandaiTidakDiperlukan(db, ADMIN, SAS, { alasan: 'alasan cukup', timerIds: null }) } catch (x) { e = x }
    cek(e && db.panggilan.length === 0, "A2 pembungkus: '*' daftar null ditolak")
    const db2 = dbTiruan((n) => n === 'pratinjau_tandai_komponen' ? ok({ ...pratinjau(), timer_ids: undefined }) : ok({ hasil: 'ditandai' }))
    const a = T.buatAlurTanda({ db: db2, user: ADMIN, sasaran: SAS, mode: 'tandai', onBerhasil: () => {} })
    await a.muatPratinjau()
    const r = await a.kirim({ alasan: 'alasan cukup' })
    cek(r === 'ditolakKlien' && db2.panggilan.length === 1 && a.keadaan().banner?.aksi === 'muatUlangPratinjau', "A2 alur: pratinjau tanpa timer_ids -> tidak terkirim + banner muat ulang")
    // per kode boleh null di server, tetapi alur selalu mengirim daftar pratinjau
    const db3 = dbTiruan(() => ok({ hasil: 'ditandai', status: 'tidak_dipakai', timer_dihentikan: [] }))
    await T.tandaiTidakDiperlukan(db3, ADMIN, SAS_KODE, { alasan: 'alasan cukup', timerIds: null })
    cek(db3.panggilan.length === 1 && db3.panggilan[0].arg.p_timer_ids_diharapkan === null, 'A2 pembungkus per kode: null dikirim apa adanya')
  }
  // A3 galat server -> banner/aksi; tanpa kirim ulang otomatis
  const KASUS = [
    ['55000', 'Ada 1 timer berjalan (1 pekerja) untuk seluruh proses WIRING CONTROL yang tidak ada di pratinjau (id: 777). Tidak ada yang diubah - buka pratinjau lagi.', 'merah', 'muatUlangPratinjau', null],
    ['55P03', 'canceling statement due to lock timeout', 'kuning', 'tutupPesan', 'Panel ini sedang disimpan admin lain. Tidak ada yang diubah, coba lagi sebentar.'],
    ['57014', 'canceling statement due to statement timeout', 'kuning', 'tutupPesan', 'Server terlalu lama menjawab. Tidak ada yang tersimpan, coba lagi.'],
    ['42501', 'Hanya untuk Admin Produksi (akun ini berdivisi kosong).', 'merah', null, null],
    ['22023', 'Proses POTONG tidak bisa ditandai seluruhnya.', 'merah', null, null],
    ['', 'Failed to fetch', 'merah', null, null],
  ]
  for (const [code, msg, warna, aksi, teksHarap] of KASUS) {
    const db = dbTiruan((n) => n === 'pratinjau_tandai_komponen' ? ok(pratinjau()) : galat(code, msg))
    const hasil = []
    const a = T.buatAlurTanda({ db, user: ADMIN, sasaran: SAS, mode: 'tandai', onBerhasil: (h) => hasil.push(h) })
    await a.muatPratinjau()
    await senyap(() => a.kirim({ alasan: 'alasan cukup' }))
    await tunggu(); await tunggu()
    const b = a.keadaan().banner
    cek(b && b.warna === warna && b.aksi === aksi && b.teks === (teksHarap || msg), `A3 ${code || 'jaringan'}: banner ${j(b)}`)
    cek(hasil.length === 0 && db.panggilan.filter((x) => x.nama === 'tandai_komponen_tidak_diperlukan').length === 1, `A3 ${code || 'jaringan'}: 1 panggilan tandai, tanpa kirim ulang, onBerhasil tidak dipanggil`)
    cek(a.keadaan().tahap === 'siap' && !a.sibuk(), `A3 ${code || 'jaringan'}: dialog kembali siap (tombol aktif lagi)`)
    if (code === '55000') {
      // Muat ulang pratinjau = panggil pratinjau lagi; TIDAK mengirim ulang
      const sebelum = db.panggilan.length
      await a.muatPratinjau()
      cek(db.panggilan.length === sebelum + 1 && db.panggilan.at(-1).nama === 'pratinjau_tandai_komponen' && a.keadaan().banner === null, 'A3 55000: muat ulang pratinjau memanggil pratinjau saja')
    }
    if (aksi === 'tutupPesan') { a.tutupPesan(); cek(a.keadaan().banner === null, `A3 ${code}: tutup pesan`) }
  }
  // A3b galat saat pratinjau -> galatMuat, tanpa tombol Tandai; muat ulang manual
  {
    const db = dbTiruan((n, _a, i) => i === 1 ? galat('42501', 'Akun admin tidak ditemukan.') : ok(pratinjau()))
    const a = T.buatAlurTanda({ db, user: ADMIN, sasaran: SAS, mode: 'tandai', onBerhasil: () => {} })
    await senyap(() => a.muatPratinjau())
    cek(a.keadaan().tahap === 'galatMuat' && a.keadaan().banner?.teks === 'Akun admin tidak ditemukan.' && a.keadaan().banner?.aksi === 'muatUlangPratinjau', 'A3b pratinjau gagal -> banner + muat ulang ' + j(a.keadaan()))
    cek((await a.kirim({ alasan: 'alasan cukup' })) === 'ditolakKlien' && db.panggilan.length === 1, 'A3b tanpa pratinjau tidak bisa kirim')
    await a.muatPratinjau()
    cek(a.keadaan().tahap === 'siap' && db.panggilan.length === 2, 'A3b muat ulang manual berhasil')
  }
  // A4 klik ganda: satu panggilan
  {
    let lepas
    const db = { panggilan: [], rpc(nama, arg) { this.panggilan.push({ nama, arg }); return nama === 'pratinjau_tandai_komponen' ? Promise.resolve(ok(pratinjau())) : new Promise((r) => { lepas = () => r(ok({ hasil: 'ditandai', status: 'tidak_diperlukan', timer_dihentikan: [501, 502] })) }) } }
    const hasil = []
    const a = T.buatAlurTanda({ db, user: ADMIN, sasaran: SAS, mode: 'tandai', onBerhasil: (h) => hasil.push(h) })
    await a.muatPratinjau()
    const k1 = a.kirim({ alasan: 'alasan cukup' }), k2 = a.kirim({ alasan: 'alasan cukup' }), k3 = a.kirim({ alasan: 'alasan cukup' })
    cek(a.sibuk() && a.keadaan().tahap === 'mengirim', 'A4 sibuk selama mengirim')
    lepas(); const r = await Promise.all([k1, k2, k3])
    cek(db.panggilan.filter((x) => x.nama === 'tandai_komponen_tidak_diperlukan').length === 1 && j(r) === j(['terkirim', 'sibuk', 'sibuk']), 'A4 klik ganda = 1 panggilan ' + j(r))
    cek(hasil.length === 1, 'A4 onBerhasil sekali')
    // muat ulang pratinjau saat sedang mengirim tidak jalan
  }
  // A5 validasi alasan/catatan (tanpa panggilan)
  {
    const db = dbTiruan((n) => n === 'pratinjau_tandai_komponen' ? ok(pratinjau()) : ok({ hasil: 'ditandai', timer_dihentikan: [] }))
    const a = T.buatAlurTanda({ db, user: ADMIN, sasaran: SAS, mode: 'tandai', onBerhasil: () => {} })
    await a.muatPratinjau()
    for (const [al, ct, ket] of [['abcd', '', '4 huruf'], ['    abcd    ', '', '4 huruf + spasi'], ['x'.repeat(501), '', '501 huruf'], ['alasan cukup', 'x'.repeat(2001), 'catatan 2001']])
      cek((await a.kirim({ alasan: al, catatan: ct })) === 'ditolakKlien' && db.panggilan.length === 1, 'A5 ditolak klien: ' + ket)
    cek(T.galatAlasan('abcd') && T.galatAlasan('abcde') === null && T.galatAlasan('x'.repeat(500)) === null && T.galatAlasan('x'.repeat(501)), 'A5 batas alasan 5..500')
    cek(T.galatCatatan('x'.repeat(2000)) === null && T.galatCatatan('x'.repeat(2001)), 'A5 batas catatan 2000')
  }
  // A6 pratinjau sudah_ditandai / tercakup -> kirim tidak memanggil apa pun
  for (const h of ['sudah_ditandai', 'tercakup_seluruh_proses']) {
    const db = dbTiruan(() => ok(pratinjau({ hasil: h, status_dipakai: null, status_aktif: 'tidak_dipakai', timer_ids: [], timer_jalan: 0 })))
    const a = T.buatAlurTanda({ db, user: ADMIN, sasaran: SAS_KODE, mode: 'tandai', onBerhasil: () => {} })
    await a.muatPratinjau()
    cek((await a.kirim({ alasan: 'alasan cukup' })) === 'ditolakKlien' && db.panggilan.length === 1, `A6 ${h}: tidak ada panggilan tandai`)
  }
  // A6b hasil simpan sudah_ditandai (admin lain lebih dulu) -> onBerhasil dgn keterangan, tanpa banner galat
  {
    const db = dbTiruan((n) => n === 'pratinjau_tandai_komponen' ? ok(pratinjau()) : ok({ hasil: 'sudah_ditandai', status: 'tidak_diperlukan', timer_dihentikan: [] }))
    const hasil = []
    const a = T.buatAlurTanda({ db, user: ADMIN, sasaran: SAS, mode: 'tandai', onBerhasil: (x) => hasil.push(x) })
    await a.muatPratinjau(); await a.kirim({ alasan: 'alasan cukup' })
    cek(hasil.length === 1 && hasil[0].teks.includes('sudah ditandai tidak diperlukan') && hasil[0].teks.includes('0 timer ditutup'), 'A6b sudah_ditandai saat simpan ' + j(hasil))
  }
  // A7 batalkan tanda
  {
    const db = dbTiruan(() => ok({ hasil: 'dibatalkan', id: 3, status: 'tidak_diperlukan' }))
    const hasil = []
    const a = T.buatAlurTanda({ db, user: ADMIN, sasaran: SAS, mode: 'batal', statusAktif: 'tidak_diperlukan', onBerhasil: (x) => hasil.push(x) })
    cek(a.keadaan().tahap === 'siap', 'A7 batal tanpa pratinjau')
    await a.muatPratinjau()
    cek(db.panggilan.length === 0, 'A7 muatPratinjau di mode batal tidak memanggil apa pun')
    cek((await a.kirim({ alasan: 'abc' })) === 'ditolakKlien' && db.panggilan.length === 0, 'A7 alasan pendek ditolak')
    const k1 = a.kirim({ alasan: 'salah tandai panel' }), k2 = a.kirim({ alasan: 'salah tandai panel' })
    await Promise.all([k1, k2])
    cek(db.panggilan.length === 1 && db.panggilan[0].nama === 'batalkan_tanda_komponen' && j(db.panggilan[0].arg) === j({ p_aktor: { admin: 'adm.uji' }, p_panel_id: 634, p_kode: '*', p_proses: 'WIRING CONTROL', p_alasan: 'salah tandai panel' }), 'A7 batal: satu panggilan, argumen ' + j(db.panggilan))
    cek(hasil.length === 1 && hasil[0].teks === 'Tanda tidak diperlukan dibatalkan: seluruh proses WIRING CONTROL.', 'A7 banner ' + j(hasil))
    const db2 = dbTiruan(() => galat('55P03', 'lock timeout'))
    const a2 = T.buatAlurTanda({ db: db2, user: ADMIN, sasaran: SAS, mode: 'batal', statusAktif: 'tidak_dipakai', onBerhasil: () => {} })
    await senyap(() => a2.kirim({ alasan: 'salah tandai panel' }))
    cek(a2.keadaan().banner?.warna === 'kuning' && db2.panggilan.length === 1, 'A7 batal 55P03 -> kuning, tanpa ulang')
    const db3 = dbTiruan(() => ok({ hasil: 'tidak_ada_tanda_aktif' }))
    const h3 = []
    const a3 = T.buatAlurTanda({ db: db3, user: ADMIN, sasaran: SAS_KODE, mode: 'batal', onBerhasil: (x) => h3.push(x) })
    await a3.kirim({ alasan: 'salah tandai panel' })
    cek(h3.length === 1 && h3[0].teks.includes('Tidak ada tanda aktif untuk GROUND BUSBAR'), 'A7 tidak_ada_tanda_aktif ' + j(h3))
  }
  // A8 jawaban server tidak dikenal
  {
    const db = dbTiruan(() => ok(null))
    let e = null
    try { await senyap(() => T.pratinjauTanda(db, ADMIN, SAS)) } catch (x) { e = x }
    cek(e && e.code === 'KLIEN', 'A8 data null -> galat klien')
  }
}

console.log('A9. peta status tanda (label tampilan)')
{
  const rows = [{ panel_id: 634, kode_komponen: '*', proses: 'WIRING CONTROL', status: 'tidak_dipakai' }, { panel_id: '634', kode_komponen: 'GROUND', proses: 'BUSBAR', status: 'tidak_diperlukan' },
    { panel_id: 634, kode_komponen: '*', proses: 'POTONG', status: 'tidak_dipakai' }, { panel_id: 'x', kode_komponen: 'LINE', proses: 'BUSBAR', status: 'tidak_dipakai' }]
  const st = T.bangunStatusDikecualikan(rows)
  cek(st.size === 2 && st.get('634|WIRING CONTROL|*') === 'tidak_dipakai' && st.get('634|BUSBAR|GROUND') === 'tidak_diperlukan', 'A9 status dibangun, baris tidak sah dilewati ' + j([...st]))
  const v0 = T.versiDikecualikanGlobal()
  T.setPetaDikecualikanGlobal(new Map()); cek(T.versiDikecualikanGlobal() === v0, 'A9 peta kosong + status kosong -> versi tetap')
  T.setPetaDikecualikanGlobal(T.bangunPetaDikecualikan(rows), st)
  cek(T.statusTandaGlobal(634, 'BUSBAR', 'GROUND') === 'tidak_diperlukan' && T.statusTandaGlobal(634, 'WIRING CONTROL', '*') === 'tidak_dipakai' && T.statusTandaGlobal(634, 'BUSBAR', 'LINE') === null, 'A9 statusTandaGlobal')
  cek(T.kodeBertandaSendiri(634, 'BUSBAR', 'GROUND') && !T.kodeBertandaSendiri(634, 'WIRING CONTROL', 'FS.1'), 'A9 kodeBertandaSendiri (bukan lewat *)')
  const v1 = T.versiDikecualikanGlobal()
  const st2 = new Map(st); st2.set('634|BUSBAR|GROUND', 'tidak_dipakai')
  T.setPetaDikecualikanGlobal(T.bangunPetaDikecualikan(rows), st2)
  cek(T.versiDikecualikanGlobal() === v1 + 1, 'A9 status berubah (kode sama) -> versi naik')
  T.setPetaDikecualikanGlobal(new Map())
  cek(T.statusTandaGlobal(634, 'BUSBAR', 'GROUND') === null, 'A9 peta dikosongkan -> status ikut kosong')
  cek(j(T.KODE_BUSBAR_RESMI) === j(['H-BUS', 'LINE', 'INCOMING', 'OUTGOING', 'NETRAL', 'GROUND', 'COUPLER', 'BUSDUCT', 'COUPLE-AN']), 'A9 kode resmi = _pks_kode_resmi')
}

console.log('B. gerbang tampil')
cek(T.bolehTandaiTidakDiperlukan(ADMIN) === false, 'B flag mati (bundel tanpa env) -> admin pun tidak boleh')
cek(TF.bolehTandaiTidakDiperlukan(ADMIN) === true, 'B flag nyala + divisi admin -> boleh')
for (const u of [{ divisi: 'Admin' }, { divisi: ' admin' }, { divisi: 'engineering' }, { divisi: null }, {}, null, undefined])
  cek(TF.bolehTandaiTidakDiperlukan(u) === false, 'B bukan divisi persis admin -> tidak boleh ' + j(u))
cek(TF.bolehTandaiTidakDiperlukan(ADMIN, false) === false, 'B argumen flag false -> tidak boleh')
cek(T.sasaranDidukung('*', 'WIRING POWER') && T.sasaranDidukung('*', 'BUSBAR') && !T.sasaranDidukung('*', 'POTONG') && T.sasaranDidukung('GROUND', 'BUSBAR') && !T.sasaranDidukung('X.1', 'BUSBAR') && !T.sasaranDidukung('FS.1', 'WIRING CONTROL'), 'B sasaran didukung')

console.log('C. tampilan dialog (render statis)')
{
  const R = (props) => T.renderToStaticMarkup(T.createElement(T.TampilanDialogTanda, {
    mode: 'tandai', sasaran: SAS, keadaan: { tahap: 'siap', pratinjau: pratinjau(), banner: null }, info: { dampak: 'Proses WIRING CONTROL tidak dihitung di panel ini: 9 -> 8 dari 13 proses.', rilis: [], pekerja: [{ id: 7, nama: 'SISWOYO' }, { id: 9, nama: 'BUDI' }] },
    alasan: '', catatan: '', galatAlasanTeks: null, onAlasan() {}, onCatatan() {}, onKirim() {}, onTutup() {}, onMuatUlang() {}, onTutupPesan() {}, ...props }))
  const tombol = (h) => [...h.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1])
  const h = R({})
  for (const pola of ['Tandai tidak diperlukan', 'seluruh proses WIRING CONTROL · panel PP-ESC.P1 (634) · WO 114', 'Status yang dipakai', 'tidak diperlukan', 'ada jejak kerja', 'Progres saat ditandai', '40%', 'timer: pernah ada',
    'Timer berjalan', 'akan ditutup', 'Dampak:', '9 -&gt; 8 dari 13 proses', 'Tidak ada progres, riwayat, jadwal, atau baris timer yang dihapus. Hanya penyebut progres yang dikurangi.',
    'Timer yang akan ditutup (2)', '#501, #502', 'pekerja (2): SISWOYO, BUDI', 'aria-live="polite"', 'Alasan (wajib, 5–500 huruf)', 'Catatan (opsional)', 'maxLength="2000"', 'maxLength="500"'])
    cek(h.includes(pola), 'C tandai memuat ' + pola)
  cek(j(tombol(h)) === j(['✕', 'Batal', 'Tandai']), 'C tombol Batal + Tandai ' + j(tombol(h)))
  cek(!h.includes('Sudah dirilis ke HP operator'), 'C tanpa rilis -> tanpa peringatan kuning')
  const hR = R({ info: { dampak: 'x', rilis: ['GROUND (2026-12-28, WP1)'], pekerja: [] } })
  cek(hR.includes('Sudah dirilis ke HP operator: GROUND (2026-12-28, WP1). Kartunya mungkin masih tampil di HP sampai vista-pekerja diperbarui. Tanda ini sebaiknya baru dipakai di data asli setelah Rilis B.'), 'C peringatan rilis')
  cek(tombol(hR).includes('Tandai'), 'C peringatan rilis tidak memblokir')
  const hT = R({ keadaan: { tahap: 'siap', pratinjau: pratinjau({ timer_ids: [], timer_jalan: 0, pekerja_ids: [], status_dipakai: 'tidak_dipakai', jejak: { ada_jejak: false, ada_timer: false } }), banner: null } })
  cek(!hT.includes('Timer yang akan ditutup') && hT.includes('tanpa jejak kerja') && hT.includes('timer: tidak ada') && hT.includes('tidak dipakai'), 'C tanpa timer: tanpa daftar, status tidak dipakai')
  for (const hh of ['sudah_ditandai', 'tercakup_seluruh_proses']) {
    const x = R({ sasaran: SAS_KODE, keadaan: { tahap: 'siap', pratinjau: pratinjau({ hasil: hh, status_aktif: 'tidak_dipakai', timer_ids: [] }), banner: null } })
    cek(j(tombol(x)) === j(['✕', 'Tutup']) && !x.includes('Alasan'), `C ${hh}: hanya tombol Tutup ` + j(tombol(x)))
    cek(x.includes(hh === 'sudah_ditandai' ? 'GROUND BUSBAR sudah ditandai tidak dipakai' : 'sudah tercakup tanda seluruh proses BUSBAR'), `C ${hh}: keterangan`)
  }
  const hM = R({ keadaan: { tahap: 'memuat', pratinjau: null, banner: null } })
  cek(hM.includes('Memuat pratinjau') && j(tombol(hM)) === j(['✕', 'Tutup']), 'C memuat: tanpa Tandai')
  const hG = R({ keadaan: { tahap: 'galatMuat', pratinjau: null, banner: { warna: 'merah', teks: 'Akun admin tidak ditemukan.', aksi: 'muatUlangPratinjau' } } })
  cek(hG.includes('role="alert"') && hG.includes('Akun admin tidak ditemukan.') && tombol(hG).includes('Muat ulang pratinjau') && !tombol(hG).includes('Tandai'), 'C galat muat: banner merah + muat ulang')
  const hK = R({ keadaan: { tahap: 'siap', pratinjau: pratinjau(), banner: { warna: 'kuning', teks: 'Panel ini sedang disimpan admin lain. Tidak ada yang diubah, coba lagi sebentar.', aksi: 'tutupPesan' } } })
  cek(hK.includes('Panel ini sedang disimpan admin lain') && tombol(hK).includes('Tutup pesan') && tombol(hK).includes('Tandai'), 'C banner kuning + tutup pesan')
  const hE = R({ galatAlasanTeks: 'Alasan wajib diisi, minimal 5 huruf.' })
  cek(hE.includes('aria-invalid="true"') && hE.includes('Alasan wajib diisi, minimal 5 huruf.'), 'C galat alasan inline')
  const hS = R({ keadaan: { tahap: 'mengirim', pratinjau: pratinjau(), banner: null } })
  cek(hS.includes('Menandai…') && /<button[^>]*disabled=""[^>]*>Menandai/.test(hS) && /<button[^>]*disabled=""[^>]*>Batal/.test(hS), 'C mengirim: tombol nonaktif')
  const hB = R({ mode: 'batal', statusAktif: 'tidak_diperlukan', keadaan: { tahap: 'siap', pratinjau: null, banner: null } })
  cek(hB.includes('Batalkan tanda') && hB.includes('Tanda tidak diperlukan dibatalkan: kode/proses kembali dihitung (tanda per kode yang masih aktif berlaku lagi). Timer yang sudah ditutup tidak dijalankan ulang. Riwayat tanda tetap tersimpan.'), 'C dialog batal (*)')
  cek(j(tombol(hB)) === j(['✕', 'Kembali', 'Batalkan tanda']), 'C batal: tombol Kembali + Batalkan tanda ' + j(tombol(hB)))
  const hB2 = R({ mode: 'batal', sasaran: SAS_KODE, statusAktif: 'tidak_dipakai', keadaan: { tahap: 'siap', pratinjau: null, banner: null } })
  const hB3 = R({ mode: 'batal', sasaran: SAS_KODE, statusAktif: null, keadaan: { tahap: 'siap', pratinjau: null, banner: null } })
  cek(hB3.includes('Tanda dibatalkan: kode/proses kembali dihitung.'), 'C dialog batal status tidak diketahui -> tanpa status karangan')
  cek(hB2.includes('Tanda tidak dipakai dibatalkan: kode/proses kembali dihitung. Timer') && !hB2.includes('tanda per kode yang masih aktif'), 'C dialog batal per kode')
}

console.log('D. Detail Progress: identik dgn basis saat flag mati; titik masuk hanya admin + flag')
{
  const adaUbahanSrc = execSync('git status --porcelain -- src', { cwd: AKAR }).toString().trim() !== ''
  const basis = process.argv[2] || process.env.UJI_BASIS || (adaUbahanSrc ? 'HEAD' : 'HEAD~1')
  console.log(`   basis Detail Progress (versi LAMA): ${basis} = ${execSync(`git rev-parse --short ${basis}`, { cwd: AKAR }).toString().trim()}`)
  const LAMA = path.join(CACHE, 'lama')
  fs.rmSync(LAMA, { recursive: true, force: true }); fs.mkdirSync(LAMA, { recursive: true })
  execSync(`git archive --format=tar ${basis} src | tar -x -C "${LAMA.replace(/\\/g, '/')}"`, { cwd: AKAR, shell: 'bash' })
  const EKS_DP = [
    "export { DetailProgress } from './src/components/DetailProgress.tsx'",
    "export * as KD from './src/lib/kodeDikecualikan.ts'",
    "export { renderToStaticMarkup } from 'react-dom/server'",
    "export { createElement } from 'react'",
  ]
  const DL = await bundel(LAMA, 'dp-lama', EKS_DP)
  const DM = await bundel(AKAR, 'dp-mati', EKS_DP)
  const DN = await bundel(AKAR, 'dp-nyala', EKS_DP, { VITE_FITUR_TIDAK_DIPERLUKAN: '1' })
  // data tiruan: 3 panel (FS dgn busbar & wiring, WM_MS, FS kedua), raw BUSBAR terjadwal; kode busbar resmi + satu kode non-resmi (legacy)
  const PT = (await bundel(AKAR, 'pt', ["export { PANEL_TYPES } from './src/constants/panelTypes.ts'"])).PANEL_TYPES
  const isiChecklist = (tipe, n) => {
    const cl = {}
    for (const wp of PT[tipe]?.wps || []) for (const [i, it] of wp.items.entries()) {
      if ((i + n) % 3 === 2) continue
      cl[it.kode] = { qty: 1 + ((i + n) % 2), progress: { POTONG: 100, BENDING: 50, 'WIRING CONTROL': (i * 20) % 100, 'WIRING POWER': 30 }, history: {}, progressByDate: {} }
    }
    for (const [k, v] of [['GROUND', 60], ['NETRAL', 20], ['LINE', 0]]) cl[k] = { qty: 1, progress: { BUSBAR: v }, busbarTahap: v ? { FABRIKASI: { progress: v } } : {} }
    return cl
  }
  const woData = [
    { id: 1, wo: '114', proyek: 'MBS', target: '2027-01-20', panels: [
      { id: 634, nama: 'PP-ESC.P1', tipe: 'FS', checklist: isiChecklist('FS', 0), busbar_progress: { 'X-LEGACY': 40 }, nameplate_progress: 0, yellowmark_progress: 0 },
      { id: 635, nama: 'PP-ESC.P2', tipe: 'WM_MS', checklist: isiChecklist('WM_MS', 1), nameplate_progress: 100, yellowmark_progress: 0 },
    ] },
    { id: 2, wo: '120', proyek: 'UJI', target: '2027-02-01', panels: [
      { id: 700, nama: 'LVMDP', tipe: 'FS', checklist: isiChecklist('FS', 2), nameplate_progress: 0, yellowmark_progress: 0 },
    ] },
  ]
  const rawData = [
    { id: 1, panel_id: 634, proses: 'BUSBAR', schedule: {}, busbar_schedule: { '2026-12-28': ['GROUND', 'INCOMING'] } },
    { id: 2, panel_id: 700, proses: 'BUSBAR', schedule: {}, busbar_schedule: { '2026-12-28': ['LINE'] } },
    { id: 3, panel_id: 634, proses: 'WIRING CONTROL', schedule: { '2026-12-28': [{ wp: 'WP1', komponen: ['FS.1'] }] }, busbar_schedule: {} },
  ]
  const TANDA = [
    { panel_id: 634, kode_komponen: '*', proses: 'WIRING CONTROL', status: 'tidak_dipakai' },
    { panel_id: 634, kode_komponen: 'GROUND', proses: 'BUSBAR', status: 'tidak_diperlukan' },
    { panel_id: 700, kode_komponen: '*', proses: 'BUSBAR', status: 'tidak_diperlukan' },
  ]
  const render = (M, user, tanda) => {
    M.KD.setPetaDikecualikanGlobal(M.KD.bangunPetaDikecualikan(tanda), M.KD.bangunStatusDikecualikan ? M.KD.bangunStatusDikecualikan(tanda) : undefined)
    const h = M.renderToStaticMarkup(M.createElement(M.DetailProgress, { woData, rawData, user, renhar: [], pekerja: [] }))
    M.KD.setPetaDikecualikanGlobal(new Map())
    return h
  }
  const NON = { username: 'eng', divisi: 'engineering' }
  const kosong = render(DL, ADMIN, [])
  cek(kosong.includes('WIRING CONTROL') && kosong.includes('Komponen Busbar') && kosong.includes('GROUND'), 'D fixture memuat kolom WIRING & baris busbar')
  cek(render(DM, ADMIN, []) === kosong, 'D1 flag MATI + tabel kosong + admin -> IDENTIK dgn basis')
  cek(render(DM, NON, []) === render(DL, NON, []), 'D1 flag MATI + tabel kosong + non-admin -> IDENTIK')
  cek(render(DM, ADMIN, TANDA) === render(DL, ADMIN, TANDA), 'D2 flag MATI + ada tanda -> IDENTIK dgn basis (perilaku A1)')
  const bedaDi = (x, y) => { let i = 0; while (i < x.length && x[i] === y[i]) i++; return i >= x.length && x.length === y.length ? '' : ' | lama: ' + x.slice(i - 60, i + 120) + ' | baru: ' + y.slice(i - 60, i + 120) }
  { const h3 = render(DN, NON, []), l3 = render(DL, NON, []); cek(h3 === l3, 'D3 flag NYALA + tabel kosong + non-admin -> IDENTIK (tanpa titik masuk)' + bedaDi(l3, h3)) }
  const tombol = (h) => [...h.matchAll(/<button[^>]*aria-label="([^"]*)"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'))
  cek(tombol(render(DM, ADMIN, TANDA)).filter((t) => /Tandai|Batalkan tanda/.test(t)).length === 0, 'D flag mati: admin tanpa titik masuk')
  cek(tombol(render(DN, NON, TANDA)).filter((t) => /Tandai|Batalkan tanda/.test(t)).length === 0, 'D flag nyala: non-admin tanpa titik masuk')
  for (const div of ['Admin', 'engineering', null]) cek(tombol(render(DN, { username: 'x', divisi: div }, TANDA)).filter((t) => /Tandai|Batalkan tanda/.test(t)).length === 0, 'D flag nyala: divisi ' + div + ' tanpa titik masuk')
  // D4 admin + flag + tabel kosong: titik masuk seluruh proses (kolom BUSBAR/WIRING) + per kode BUSBAR resmi saja
  const hA = render(DN, ADMIN, [])
  const tA = tombol(hA)
  cek(tA.some((t) => t.startsWith('Tandai seluruh proses WIRING CONTROL tidak diperlukan - PP-ESC.P1')) && tA.some((t) => t.startsWith('Tandai seluruh proses BUSBAR tidak diperlukan - PP-ESC.P1')), 'D4 tombol seluruh proses di kepala kolom ' + j(tA).slice(0, 300))
  cek(tA.some((t) => t === 'Tandai GROUND BUSBAR tidak diperlukan - PP-ESC.P1') && !tA.some((t) => t.includes('X-LEGACY')), 'D4 tombol per kode hanya kode resmi (X-LEGACY tidak)')
  cek(!tA.some((t) => /seluruh proses (POTONG|BENDING|STEL|RAKIT|QC TEST|PACKING)/.test(t)), 'D4 tidak ada tombol seluruh proses utk proses lain')
  const tanpaTombol = (h) => h.replace(/<button type="button"[^>]*aria-label="(Tandai|Batalkan)[^"]*"[^>]*>[^<]*<\/button>/g, '')
  cek(tanpaTombol(hA) === kosong, 'D4 admin + flag + tabel kosong: selain tombol titik masuk, keluaran IDENTIK')
  // D5 admin + flag + tanda: redup + label + klik batal
  const hT = render(DN, ADMIN, TANDA), tT = tombol(hT)
  cek(tT.includes('Batalkan tanda "tidak dipakai" seluruh proses WIRING CONTROL - PP-ESC.P1'), 'D5 kolom WIRING CONTROL bertanda: label = tombol Batalkan')
  cek(tT.includes('Batalkan tanda "tidak diperlukan" GROUND - PP-ESC.P1'), 'D5 GROUND bertanda: tombol Batalkan')
  cek(tT.filter((t) => t === 'Batalkan tanda seluruh proses BUSBAR - LVMDP').length >= 1 && !tT.some((t) => t.startsWith('Tandai') && t.endsWith('LVMDP') && t.includes('BUSBAR') && !t.includes('seluruh')), "D5 BUSBAR '*' (LVMDP): kode tercakup, klik = batal '*', tanpa tombol tandai per kode")
  cek(hT.includes('tercakup seluruh proses') && hT.includes('opacity:0.5'), 'D5 baris redup + label tercakup')
  cek(!render(DM, ADMIN, TANDA).includes('Batalkan tanda'), 'D5 flag mati: tanpa label/tombol')
  // status tidak diketahui (peta tanpa status) -> label netral 'ditandai', bukan status karangan
  DN.KD.setPetaDikecualikanGlobal(DN.KD.bangunPetaDikecualikan(TANDA))
  const hS = DN.renderToStaticMarkup(DN.createElement(DN.DetailProgress, { woData, rawData, user: ADMIN, renhar: [], pekerja: [] }))
  DN.KD.setPetaDikecualikanGlobal(new Map())
  cek(tombol(hS).includes('Batalkan tanda "ditandai" seluruh proses WIRING CONTROL - PP-ESC.P1'), 'D5 status tidak diketahui -> label ditandai')
  const hTN = render(DN, NON, TANDA)
  cek(hTN.includes('tidak dipakai') && hTN.includes('tercakup seluruh proses') && tombol(hTN).filter((t) => /Tandai|Batalkan/.test(t)).length === 0, 'D6 non-admin + flag: label tampil, tanpa tombol')
  // penghitungan progres tidak berubah: angka % kepala kartu & stat sama antara flag mati vs nyala (tanda sama)
  const angka = (h) => [...h.matchAll(/font-size:(?:13|20)px;font-weight:(?:800|700);color:[^"]*">(\d+%?)<\/(?:span|div)>/g)].map((m) => m[1])
  cek(angka(hT).length > 0 && j(angka(hT)) === j(angka(render(DM, ADMIN, TANDA))) && j(angka(hT)) === j(angka(render(DL, ADMIN, TANDA))), 'D7 angka progres (stat & kartu) sama: flag nyala = flag mati = basis ' + j(angka(hT)))
}

console.log(`${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
