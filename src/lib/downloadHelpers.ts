import JSZip from 'jszip'

// FIX (27 Sep 2026, Download foto QC gagal CORS "No 'Access-Control-Allow-Origin'"): foto yang
// sama sudah dimuat duluan lewat <img> (FotoZoomViewer) TANPA header Origin -> respons R2 tanpa
// header CORS & tanpa Vary: Origin, disimpan cache browser, lalu dipakai ulang oleh fetch() di
// bawah -> diblok. CORS R2 sendiri sudah benar utk request ber-Origin (dicek live). `no-store`
// = selalu minta respons baru ber-Origin, gak pernah ambil dari cache <img>.
const FETCH_DOWNLOAD: RequestInit = { cache: 'no-store' }

// Pesan gagal yang bisa dimengerti user (TypeError "Failed to fetch" = jaringan/CORS, bukan HTTP).
function alasanGagal(err: any): string {
  if (err instanceof TypeError) return 'koneksi terputus atau akses file diblokir browser'
  return String(err?.message || err)
}

// Foto-foto di R2/Supabase Storage adalah public URL cross-origin, jadi <a href download>
// tidak reliable di semua browser - pakai fetch+blob supaya benar-benar ke-trigger sebagai
// download, bukan cuma buka tab baru. Error ditangani DI SINI (console.error + alert, return
// false) - dulu gak ada try/catch sama sekali, gagal = "Uncaught TypeError" diam-diam di console.
export async function downloadFotoTunggal(url: string, filename: string): Promise<boolean> {
  try {
    const res = await fetch(url, FETCH_DOWNLOAD)
    if (!res.ok) throw new Error(`server membalas HTTP ${res.status}${res.status === 404 ? ' (file tidak ditemukan)' : ''}`)
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(blobUrl)
    return true
  } catch (err) {
    console.error('downloadFotoTunggal gagal:', url, err)
    alert(`Gagal download "${filename}": ${alasanGagal(err)}.`)
    return false
  }
}

export type FotoZipItem = { url: string; path: string }

// path = lokasi file di dalam zip (boleh pakai "/" buat subfolder, mis. "Panel A/Nameplate/foto1.jpg").
// Foto yang gagal di-fetch dilewati (bukan gagalkan seluruh zip) - dilaporkan lewat return value.
export async function downloadFotoSebagaiZip(
  items: FotoZipItem[],
  zipFilename: string,
  onProgress?: (done: number, total: number) => void,
): Promise<{ gagal: number }> {
  const zip = new JSZip()
  let gagal = 0
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    try {
      const res = await fetch(it.url, FETCH_DOWNLOAD)
      if (!res.ok) throw new Error(String(res.status))
      const blob = await res.blob()
      zip.file(it.path, blob)
    } catch (err) {
      console.error('downloadFotoSebagaiZip: foto dilewati', it.url, err)
      gagal++
    }
    onProgress?.(i + 1, items.length)
  }
  const content = await zip.generateAsync({ type: 'blob' })
  const blobUrl = URL.createObjectURL(content)
  const a = document.createElement('a')
  a.href = blobUrl
  a.download = zipFilename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(blobUrl)
  return { gagal }
}

// Nama file/folder aman buat sistem file (hapus karakter yang biasanya bikin masalah di Windows/Mac).
export function sanitizeNamaFile(nama: string): string {
  return (nama || 'tanpa_nama').replace(/[\\/:*?"<>|]/g, '_').trim() || 'tanpa_nama'
}

// ── ZIP ARSIP (4 Des 2026, redesign Arsip tahap 5) ──
// Unduh foto Quality Center panel arsip sbg ZIP DI BROWSER (langsung dari R2 - tanpa beban server Supabase; insiden RAM 2 Des).
// Aturan (keputusan user): hanya per panel & per bagian; maks BATAS_ZIP_FILE berkas / BATAS_ZIP_BYTE total; tanpa kompresi (JPEG/MP4
// tidak mengecil); video > BATAS_ZIP_VIDEO_BYTE dilewati & dicatat; URL yang sama hanya sekali; berkas gagal dilewati & dicatat di
// _catatan-unduhan.txt. Pemanggil menampilkan progres N/total.
export const BATAS_ZIP_FILE = 200
export const BATAS_ZIP_BYTE = 300 * 1024 * 1024
export const BATAS_ZIP_VIDEO_BYTE = 50 * 1024 * 1024
export type ItemZipArsip = { url: string; path: string; video?: boolean }
export type HasilZipArsip = { berhasil: number; dilewati: { path: string; alasan: string }[]; ditolak?: string }

// Segmen nama aman (tahap 5, tinjauan): tanpa karakter terlarang/kontrol, tanpa titik/spasi di ujung, bukan "."/"..", maks 80 huruf.
export const segmenZipAman = (nama: string): string => {
  // eslint-disable-next-line no-control-regex -- sengaja membuang karakter kontrol dari nama berkas
  const s =(nama || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '').trim().slice(0, 80)
  return !s || s === '.' || s === '..' ? 'tanpa_nama' : s
}

/** Rencana isi ZIP: URL ganda hanya sekali (dicatat: "sama dgn <path pertama>"), path bentrok diberi akhiran -2/-3;
 *  tolak bila jumlah berkas > batas (pemanggil menyarankan unduh per bagian). */
export function rencanaZipArsip(items: ItemZipArsip[]): { isi: ItemZipArsip[]; ganda: { path: string; alasan: string }[]; ditolak?: string } {
  const pertama = new Map<string, string>(), pathDipakai = new Set<string>()
  const isi: ItemZipArsip[] = [], ganda: { path: string; alasan: string }[] = []
  for (const it of items) {
    if (!it.url) continue
    const awal = pertama.get(it.url)
    if (awal) { ganda.push({ path: it.path, alasan: `foto yang sama dgn ${awal} (dipakai bersama, disimpan sekali)` }); continue }
    let path = it.path
    if (pathDipakai.has(path)) { const titik = path.lastIndexOf('.'); let n = 2; const dasar = titik > 0 ? path.slice(0, titik) : path, ext = titik > 0 ? path.slice(titik) : ''; while (pathDipakai.has(`${dasar}-${n}${ext}`)) n++; path = `${dasar}-${n}${ext}` }
    pathDipakai.add(path); pertama.set(it.url, path); isi.push({ ...it, path })
  }
  if (isi.length > BATAS_ZIP_FILE) return { isi, ganda, ditolak: `Isi ${isi.length} berkas melebihi batas ${BATAS_ZIP_FILE} berkas per ZIP - unduh per bagian.` }
  return { isi, ganda }
}

export async function unduhZipArsip(items: ItemZipArsip[], namaZip: string, onProgres?: (selesai: number, total: number) => void, catatanAwal: string[] = []): Promise<HasilZipArsip> {
  const { isi, ganda, ditolak } = rencanaZipArsip(items)
  if (ditolak) return { berhasil: 0, dilewati: [], ditolak }
  const zip = new JSZip()
  const dilewati: { path: string; alasan: string }[] = []
  let total = 0, berhasil = 0
  for (let i = 0; i < isi.length; i++) {
    const it = isi[i]
    try {
      if (it.video) {
        const h = await fetch(it.url, { method: 'HEAD', cache: 'no-store' }).catch(() => null)
        const n = Number(h?.headers.get('content-length') || 0)
        if (n > BATAS_ZIP_VIDEO_BYTE) { dilewati.push({ path: it.path, alasan: `video ${Math.round(n / 1048576)} MB > 50 MB` }); onProgres?.(i + 1, isi.length); continue }
      }
      const res = await fetch(it.url, FETCH_DOWNLOAD)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const blob = await res.blob()
      if (it.video && blob.size > BATAS_ZIP_VIDEO_BYTE) { dilewati.push({ path: it.path, alasan: `video ${Math.round(blob.size / 1048576)} MB > 50 MB` }); onProgres?.(i + 1, isi.length); continue }
      if (total + blob.size > BATAS_ZIP_BYTE) { dilewati.push({ path: it.path, alasan: 'batas ukuran ZIP 300 MB tercapai' }); onProgres?.(i + 1, isi.length); continue }
      total += blob.size
      zip.file(it.path, blob, { binary: true })
      berhasil++
    } catch (err) {
      console.error('unduhZipArsip: berkas dilewati', it.url, err)
      dilewati.push({ path: it.path, alasan: 'gagal diunduh (' + alasanGagal(err) + ')' })
    }
    onProgres?.(i + 1, isi.length)
  }
  const baris = [...catatanAwal.map((c) => `* ${c}`), ...[...dilewati, ...ganda].map((d) => `- ${d.path}: ${d.alasan}`)]
  if (baris.length) zip.file('_catatan-unduhan.txt', 'Catatan unduhan (berkas yang tidak ikut / disimpan sekali):\r\n' + baris.join('\r\n') + '\r\n')
  if (berhasil === 0) return { berhasil, dilewati, ditolak: 'Tidak ada berkas yang berhasil diunduh' + (dilewati.length ? ': ' + dilewati.slice(0, 3).map((d) => d.alasan).join('; ') : '.') }
  const content = await zip.generateAsync({ type: 'blob', compression: 'STORE' })
  const blobUrl = URL.createObjectURL(content)
  const a = document.createElement('a')
  a.href = blobUrl
  a.download = namaZip
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(blobUrl), 4000)
  return { berhasil, dilewati }
}
