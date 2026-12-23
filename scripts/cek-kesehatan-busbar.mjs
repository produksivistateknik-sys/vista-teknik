// CEK KESEHATAN BUSBAR (dev-only, BACA-SAJA). 23 Des 2026 - tahap 2 / A1 BUSBAR "tidak diperlukan".
// Pakai: node scripts/cek-kesehatan-busbar.mjs [--json]
// Kunci: hanya VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY dari .env.local (tidak dicetak). Hanya SELECT (.range 1000 per halaman):
// panels (id,nama,tipe,checklist,busbar_progress), raw_schedule BUSBAR (panel_id,busbar_schedule), fcs_timer_kerja yang masih
// berjalan, v_komponen_dikecualikan_aktif. Tidak menulis apa pun. Logika: src/lib/cekKesehatanBusbar.ts (dibundel esbuild).
// Melaporkan: (1) kode BUSBAR yang punya progres/data tetapi tidak ada di jadwal panel, (2) timer berjalan pada kode tidak_diperlukan.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { createClient } from '@supabase/supabase-js'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const berkasEnv = path.join(AKAR, '.env.local')
if (!fs.existsSync(berkasEnv)) { console.error('.env.local tidak ada - isi VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY di sana.'); process.exit(1) }
const env = Object.fromEntries(fs.readFileSync(berkasEnv, 'utf8').split(/\r?\n/)
  .map((b) => b.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^['"]|['"]$/g, '')]))
if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY) { console.error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY tidak ada di .env.local'); process.exit(1) }
const db = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)

const CACHE = path.join(AKAR, 'node_modules', '.cache', 'cek-kesehatan-busbar')
fs.mkdirSync(CACHE, { recursive: true })
const keluar = path.join(CACHE, 'cek.mjs')
await build({
  stdin: { contents: "export * from './src/lib/cekKesehatanBusbar.ts'; export { bangunPetaDikecualikan } from './src/lib/kodeDikecualikan.ts'", resolveDir: AKAR, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: keluar, logLevel: 'error',
})
const C = await import(pathToFileURL(keluar).href)
const { bangunPetaDikecualikan } = C

async function semua(tabel, kolom, saring, urut = 'id') {
  const hasil = []
  for (let dari = 0; ; dari += 1000) {
    let q = db.from(tabel).select(kolom)
    if (saring) q = saring(q)
    const { data, error } = await q.order(urut).range(dari, dari + 999)
    if (error) throw new Error(`${tabel} (baris ${dari}+): ${error.message}`)
    hasil.push(...(data || []))
    if (!data || data.length < 1000) return hasil
  }
}

const panels = await semua('panels', 'id,nama,tipe,checklist,busbar_progress', (q) => q.is('deleted_at', null))
const raw = await semua('raw_schedule', 'id,panel_id,proses,busbar_schedule', (q) => q.eq('proses', 'BUSBAR').is('deleted_at', null))
const timer = await semua('fcs_timer_kerja', 'id,panel_id,kode_komponen,proses,tahap,pekerja_id,mulai,tanggal,selesai', (q) => q.is('selesai', null))
let baris = [], galatView = null
try { baris = await semua('v_komponen_dikecualikan_aktif', 'panel_id,kode_komponen,proses,status', null, 'status_id') }
catch (e) { galatView = e.message } // gagal-aman: cek 1 tetap jalan tanpa tanda, cek 2 dilaporkan tidak bisa dijalankan

const t1 = C.progresTanpaJadwal(panels, raw, bangunPetaDikecualikan(baris))
const t2 = galatView ? null : C.timerKodeTidakDiperlukan(timer, baris)
if (process.argv.includes('--json')) { console.log(JSON.stringify({ progresTanpaJadwal: t1, timerKodeTidakDiperlukan: t2, galatView }, null, 1)); process.exit(0) }
console.log(`Dibaca: ${panels.length} panel, ${raw.length} baris raw_schedule BUSBAR, ${timer.length} timer berjalan, ${baris.length} tanda aktif.`)
console.log(`\n1. Kode BUSBAR punya progres/data tapi tidak ada di jadwal: ${t1.length} kode di ${new Set(t1.map((x) => x.panel_id)).size} panel`)
for (const x of t1.slice(0, 200)) console.log(`   panel ${x.panel_id} ${x.panel} (${x.tipe}) ${x.kode} ${x.progres}% [${x.sumber}]${x.dikecualikan ? ' - sudah ditandai' : ''}`)
if (t1.length > 200) console.log(`   ... ${t1.length - 200} lagi (pakai --json)`)
if (galatView) console.log(`\n2. Timer berjalan pada kode tidak_diperlukan: TIDAK BISA DICEK - ${galatView}`)
else {
  console.log(`\n2. Timer berjalan pada kode tidak_diperlukan: ${t2.length}`)
  for (const x of t2) console.log(`   timer #${x.timer_id} panel ${x.panel_id} ${x.proses}${x.tahap ? '/' + x.tahap : ''} ${x.kode} pekerja ${x.pekerja_id} mulai ${x.mulai}`)
}
