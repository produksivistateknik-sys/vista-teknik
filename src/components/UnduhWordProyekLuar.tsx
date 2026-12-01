// DIALOG "UNDUH WORD" PROYEK LUAR (24 Okt 2026). Satu proyek luar = beberapa record (satu record = satu tanggal kerja, nama
// diketik bebas - mis. Bali Tennis Court ada 5 ejaan) -> admin mencentang record yang digabung (awal: nama mirip dgn kartu
// yang diklik), menentukan judul proyek, dan memilih foto yang ikut (video tidak ikut). Dokumen dibuat di browser:
// lib/laporanProyekLuarDocx.
// (2 Des 2026, kalimat berfoto Tahap 4, keputusan user 4) pilihan foto TERSIMPAN: awal = foto yang tidak ditandai keluar_word;
// saat "Buat & unduh", foto yang dilepas/dicentang ulang disimpan lewat RPC atur_foto_word_proyek_luar (per entri) - berlaku
// utk unduhan berikutnya & tampil "×W" di rincian. Hanya admin divisi admin (bolehSimpan); gagal simpan -> diberi tahu, dokumen
// tetap dibuat. Foto ditampilkan per kalimat, nomor = nomor "Foto N" di dokumen (foto yang tidak ikut tanpa nomor).
// Yang disimpan HANYA keputusan yang diklik admin di dialog ini (`ubahan`); foto yang masuk sesudah dialog dibuka (muat ulang
// latar) mengikuti bawaan (tidak keluar_word) - tidak pernah ikut tersimpan sebagai "dikeluarkan" tanpa diklik.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Modal } from './ui/Primitives'
import { ThumbMedia } from './ui/ThumbMedia'
import { laporError } from '../lib/laporError'
import { buatDocxProyekLuar, namaBerkasPL, namaMirip, urutFoto, ikutWordAwal, susunTanggalPL, tglPanjang, labelDivisiPL, type RecordPL, type FotoPL } from '../lib/laporanProyekLuarDocx'

export function UnduhWordProyekLuar({ awal, semua, onClose, bolehSimpan, oleh, onTersimpan }: {
  awal: RecordPL; semua: RecordPL[]; onClose: () => void; bolehSimpan: boolean; oleh: string; onTersimpan: () => void
}) {
  // (25 Okt 2026, multi-hari) satu record = satu entri hari; entri proyek yang diklik selalu tercentang, proyek lain bernama
  // mirip (laporan lama yang terpecah) ikut tercentang sbg usulan - admin bisa melepas.
  const sekelompok = (r: RecordPL) => (awal.proyek_id != null && r.proyek_id === awal.proyek_id) || r.id === awal.id || namaMirip(r.nama_lokasi, awal.nama_lokasi)
  const kandidat = useMemo(() => [...semua].sort((a, b) => (sekelompok(b) ? 1 : 0) - (sekelompok(a) ? 1 : 0) || a.tanggal.localeCompare(b.tanggal) || a.id - b.id), [semua, awal]) // eslint-disable-line react-hooks/exhaustive-deps
  const [pilihRec, setPilihRec] = useState<Set<number>>(() => new Set(semua.filter(sekelompok).map((r) => r.id)))
  const [ubahan, setUbahan] = useState<Map<string, boolean>>(() => new Map())   // url -> ikut (keputusan admin di dialog ini)
  const ikut = (f: FotoPL) => (ubahan.has(f.url) ? !!ubahan.get(f.url) : ikutWordAwal(f))
  const [judul, setJudul] = useState(awal.nama_lokasi.trim().toUpperCase())
  const [tampilSemua, setTampilSemua] = useState(false)
  const [proses, setProses] = useState<string | null>(null)
  const dipilih = kandidat.filter((r) => pilihRec.has(r.id))
  const pilihFoto = new Set(dipilih.flatMap((r) => urutFoto(r.foto).filter(ikut).map((f) => f.url)))
  const jmlFoto = dipilih.reduce((n, r) => n + urutFoto(r.foto).filter(ikut).length, 0)
  const jmlBerubah = dipilih.reduce((n, r) => n + urutFoto(r.foto).filter((f) => ikut(f) !== ikutWordAwal(f)).length, 0)
  // nomor "Foto N" persis seperti di dokumen: per tanggal, berlanjut lintas pelapor, kalimat dulu lalu foto lainnya
  const nomorDok = new Map<string, number>()
  for (const tgl of [...new Set(dipilih.map((r) => r.tanggal))]) {
    const b = susunTanggalPL(dipilih.filter((r) => r.tanggal === tgl).sort((a, c) => a.id - c.id), pilihFoto)
    let no = 1
    for (const pl of b.pelapor) for (const k of pl.kalimat) for (const f of k.foto) { if (!nomorDok.has(f.url)) nomorDok.set(f.url, no); no++ }
    for (const f of b.lainnya) { if (!nomorDok.has(f.url)) nomorDok.set(f.url, no); no++ }
  }
  const toggleRec = (r: RecordPL) => setPilihRec((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n })
  const toggleFoto = (f: FotoPL) => setUbahan((m) => { const n = new Map(m); n.set(f.url, !ikut(f)); return n })

  // simpan pilihan foto (keluar_word) entri yang berubah; kembalikan daftar galat (kosong = semua tersimpan)
  const simpanPilihan = async (): Promise<string[]> => {
    const galat: string[] = []
    for (const r of dipilih) {
      const fs = urutFoto(r.foto)
      const keluar = fs.filter((f) => ubahan.has(f.url) && !ikut(f) && ikutWordAwal(f)).map((f) => f.url)
      const masuk = fs.filter((f) => ubahan.has(f.url) && ikut(f) && !ikutWordAwal(f)).map((f) => f.url)
      for (const [urls, k] of [[keluar, true], [masuk, false]] as [string[], boolean][]) {
        if (!urls.length) continue
        const { error } = await supabase.rpc('atur_foto_word_proyek_luar' as any, { p_entri_id: r.id, p_urls: urls, p_keluar: k, p_oleh: oleh } as any)
        if (error) {
          console.error('[Word Proyek Luar] gagal menyimpan pilihan foto:', r.id, error)
          laporError('supabase_error', error, { aksi: 'simpan pilihan foto Word proyek luar', entri: r.id })
          galat.push(`${tglPanjang(r.tanggal)} (${r.operator_nama}): ${error.message}`)
        }
      }
    }
    return galat
  }

  const unduh = async () => {
    if (!dipilih.length) return
    let galatSimpan: string[] = []
    if (bolehSimpan && jmlBerubah > 0) {
      setProses('Menyimpan pilihan foto…')
      galatSimpan = await simpanPilihan()
      onTersimpan()
    }
    setProses('Menyiapkan…')
    try {
      const blob = await buatDocxProyekLuar({ judulProyek: judul, records: dipilih, fotoDipilih: pilihFoto, onProgres: (a, b) => setProses(`Memproses foto ${a}/${b}…`) })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a'); a.href = url; a.download = namaBerkasPL(judul, dipilih); document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      setProses(null)
      if (galatSimpan.length) alert(`Dokumen Word sudah dibuat, tetapi pilihan foto untuk unduhan berikutnya GAGAL disimpan:\n${galatSimpan.map((g) => '• ' + g).join('\n')}`)
      onClose()
    } catch (e: any) {
      console.error('[Word Proyek Luar] gagal membuat dokumen:', e); laporError('crash', e, { aksi: 'buat Word Proyek Luar', jumlahRecord: dipilih.length })
      alert('Gagal membuat dokumen Word: ' + (e?.message || e) + (galatSimpan.length ? `\n\nPilihan foto juga gagal disimpan:\n${galatSimpan.join('\n')}` : '')); setProses(null)
    }
  }

  const kotakFoto = (fs: FotoPL[]) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(72px,1fr))', gap: 6, marginTop: 6 }}>
      {fs.map((f, i) => {
        const on = ikut(f), no = on ? nomorDok.get(f.url) : undefined
        return (
          <button key={`${f.url}#${i}`} type="button" className="pilihFotoBtn" onClick={() => toggleFoto(f)} aria-pressed={on}
            title={on ? 'Ikut dokumen - klik untuk lepas' : 'Tidak ikut - klik untuk pilih'} aria-label={on ? `Foto ${no ?? ''}, ikut dokumen` : 'Foto tidak ikut dokumen'}
            style={{ position: 'relative', aspectRatio: '1', padding: 0, border: on ? '2px solid #2563eb' : '2px solid transparent', borderRadius: 8, overflow: 'hidden', opacity: on ? 1 : 0.35, cursor: 'pointer', background: '#f1f5f9' }}>
            <ThumbMedia url={f.url} thumb={f.thumb || undefined} video={false} />
            <span style={{ position: 'absolute', top: 2, left: 4, fontSize: 10, fontWeight: 800, color: '#fff', textShadow: '0 1px 2px #000' }}>{on ? `✓ ${no ?? ''}` : ''}</span>
          </button>
        )
      })}
    </div>
  )
  // pratinjau foto per kalimat (semua foto entri - termasuk yang dilepas - supaya bisa dicentang lagi)
  const pratinjau = (r: RecordPL) => {
    const semuaFoto = new Set(urutFoto(r.foto).map((f) => f.url))
    const b = susunTanggalPL([r], semuaFoto)
    const pl = b.pelapor[0]
    const gabung = dipilih.filter((x) => x.tanggal === r.tanggal).length > 1
    return (
      <div style={{ marginTop: 6 }}>
        {pl.kalimat.map((k, i) => k.foto.length ? <div key={i} style={{ marginTop: 6 }}>
            <div style={{ fontSize: 12, color: '#334155', overflowWrap: 'anywhere' }}><b>{i + 1}.</b> {k.teks}</div>
            {kotakFoto(k.foto)}
          </div> : null)}
        {b.lainnya.length > 0 && <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>{b.judulLainnya}{gabung ? ' (di dokumen digabung di akhir tanggal)' : ''}</div>
          {kotakFoto(b.lainnya)}
        </div>}
      </div>
    )
  }

  const daftar = tampilSemua ? kandidat : kandidat.filter((r) => pilihRec.has(r.id) || sekelompok(r))
  return (
    <Modal title="Unduh Word – Laporan Proyek Luar" onClose={() => { if (!proses) onClose() }} width={720}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: '#64748b', fontWeight: 600 }}>
          Judul proyek di dokumen
          <input value={judul} onChange={(e) => setJudul(e.target.value)} style={{ height: 34, padding: '0 10px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, color: '#1e293b' }} />
        </label>
        <div style={{ fontSize: 12, color: '#64748b' }}>
          Centang laporan (tanggal kerja) yang digabung jadi satu dokumen. Di dokumen, tiap kalimat langsung diikuti fotonya; foto yang belum dikaitkan ke kalimat masuk "Foto lainnya" di akhir tanggal. Klik foto untuk melepas / memasukkan. Video tidak dimasukkan.
          {bolehSimpan ? ' Pilihan foto disimpan untuk unduhan berikutnya.' : ' (Pilihan foto hanya untuk unduhan ini - hanya admin yang bisa menyimpannya.)'}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '52vh', overflowY: 'auto', paddingRight: 4 }}>
          {daftar.map((r) => {
            const on = pilihRec.has(r.id), fs = urutFoto(r.foto)
            const nIkut = fs.filter(ikut).length
            return (
              <div key={r.id} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 10, background: on ? '#f8fafc' : '#fff' }}>
                <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input type="checkbox" checked={on} onChange={() => toggleRec(r)} style={{ marginTop: 3 }} />
                  <span style={{ fontSize: 13, color: '#1e293b' }}><b>{tglPanjang(r.tanggal)}</b> · {r.nama_lokasi}{r.lokasi && r.lokasi !== r.nama_lokasi ? ` (${r.lokasi})` : ''}
                    <br /><span style={{ fontSize: 12, color: '#64748b' }}>{r.operator_nama} ({labelDivisiPL(r.divisi)}) · {(r.kalimat || []).length} kalimat · {on ? `${nIkut} dari ${fs.length}` : fs.length} foto{r.status === 'berlangsung' ? ' · Berlangsung' : ''}</span></span>
                </label>
                {on && fs.length > 0 && pratinjau(r)}
              </div>
            )
          })}
        </div>
        <button type="button" onClick={() => setTampilSemua((x) => !x)} style={{ alignSelf: 'flex-start', background: 'none', border: 0, padding: 0, color: '#2563eb', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
          {tampilSemua ? 'Tampilkan hanya laporan bernama mirip' : `Tampilkan semua laporan (${kandidat.length}) untuk digabung`}
        </button>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
          <span style={{ fontSize: 12, color: '#64748b' }}>{dipilih.length} tanggal kerja · {jmlFoto} foto{bolehSimpan && jmlBerubah ? ` · ${jmlBerubah} pilihan foto berubah (disimpan)` : ''}</span>
          <button type="button" onClick={unduh} disabled={!dipilih.length || !!proses}
            style={{ height: 36, padding: '0 16px', border: 0, borderRadius: 8, background: '#1d4ed8', color: '#fff', fontWeight: 700, fontSize: 13, cursor: proses ? 'wait' : 'pointer', opacity: !dipilih.length ? 0.5 : 1 }}>
            {proses || 'Buat & unduh Word'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
