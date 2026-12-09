// Data per hari tab Aktivitas Panel (5 Nov 2026). Timer lewat useTimerHariRencana (satu sumber dgn Rencana Harian, kanal
// sendiri); checkpoint tanggal itu utk nama cadangan (hari sibuk > 1000 baris: 1.027 pada 28 Okt 2026). Checklist & ccp
// TIDAK dimuat di sini - sudah ada di woData & useCcpMap Dashboard. aktif=false (tab/menu lain dibuka) = tanpa kanal & polling.
// (9 Des 2026) HARI LAMPAU: data panel yang sudah diarsipkan (timer & checkpoint dipindah ke *_archived saat arsip) dimuat
// SESUDAH data live (lib/trackingArsip.muatAktivitasArsipHari: kolom terbatas, cache sesi per tanggal, tanpa polling/realtime),
// digabung per id (baris live menang). Hari ini: tanpa arsip (perilaku lama).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTimerHariRencana } from './useTimerHariRencana'
import { fetchAllPaged } from '../lib/fetchAllPaged'
import { laporError } from '../lib/laporError'
import { pasangPemulihRealtime } from '../lib/pemulihRealtime'
import { gabungPerId, muatAktivitasArsipHari, type DataAktivitasArsip } from '../lib/trackingArsip'
import { hariKerjaWib } from '../lib/tanggalWib'

const POLLING_TIMER_MS = 60000
const POLLING_CHECKPOINT_MS = 120000

export type StatusArsipAktivitas = { status: 'tidak' | 'muat' | 'ok' | 'galat'; pesan?: string; jumlahPanel: number }

// hariIni = hari kerja WIB yang dipakai tab (satu sumber dgn catatan layar); bawaan hariKerjaWib().
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useAktivitasPanel(db: any, tanggal: string, aktif: boolean, hariIni: string = hariKerjaWib()) {
  const { operatorHistoryData: timer, dimuat, galat: galatTimer } = useTimerHariRencana(db, tanggal, { namaKanal: 'realtime-aktivitas-panel-timer', pollingMs: POLLING_TIMER_MS, aktif })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [cp, setCp] = useState<{ tanggal: string; baris: any[] } | null>(null)
  const [galatCp, setGalatCp] = useState<string | null>(null)
  useEffect(() => {
    if (!aktif) return
    let batal = false
    const muat = async () => {
      try {
        const baris = await fetchAllPaged((a, z) => db.from('progress_checkpoint_log').select('panel_id,kode_komponen,proses,pekerja_nama,tanggal').eq('tanggal', tanggal).order('id').range(a, z))
        if (!batal) { setCp({ tanggal, baris }); setGalatCp(null) }
      } catch (e) {
        console.error('[Aktivitas Panel] gagal memuat checkpoint (data terakhir dipertahankan):', e)
        laporError('supabase_error', e, { aksi: 'muat progress_checkpoint_log aktivitas panel', tanggal })
        if (!batal) setGalatCp((e as { message?: string })?.message || 'gagal memuat checkpoint')
      }
    }
    muat()
    const lepas = pasangPemulihRealtime(db, { nama: 'realtime-aktivitas-panel-checkpoint', tabel: 'progress_checkpoint_log', muat, pollingMs: POLLING_CHECKPOINT_MS, jedaMs: 3000, label: 'Aktivitas Panel checkpoint' })
    return () => { batal = true; lepas() }
  }, [db, tanggal, aktif])

  const termuatLive = dimuat?.tanggal === tanggal && cp?.tanggal === tanggal
  const lampau = tanggal < hariIni
  const [arsip, setArsip] = useState<{ tanggal: string; status: 'muat' | 'ok' | 'galat'; data: DataAktivitasArsip | null; pesan?: string } | null>(null)
  const [ulang, setUlang] = useState(0)
  const ulangDipakai = useRef(0) // "Coba lagi" memaksa muat ulang SEKALI saja (bukan setiap ganti tanggal sesudahnya)
  useEffect(() => {
    if (!aktif || !lampau || !termuatLive) return
    let batal = false
    const paksa = ulang !== ulangDipakai.current
    ulangDipakai.current = ulang
    // status muat arsip utk tanggal ini (sekali per tanggal, cache sesi)
    setArsip((a) => a?.tanggal === tanggal && a.status === 'ok' && !paksa ? a : { tanggal, status: 'muat', data: null })
    muatAktivitasArsipHari(tanggal, paksa).then((data) => {
      if (!batal) setArsip({ tanggal, status: 'ok', data })
    }).catch((e) => {
      console.error('[Aktivitas Panel] gagal memuat data panel arsip:', e)
      laporError('supabase_error', e, { aksi: 'muat arsip aktivitas panel', tanggal })
      if (!batal) setArsip({ tanggal, status: 'galat', data: null, pesan: (e as { message?: string })?.message || String(e) })
    })
    return () => { batal = true }
  }, [aktif, lampau, termuatLive, tanggal, ulang])

  const arsipKini = arsip?.tanggal === tanggal ? arsip : null
  const dataArsip = lampau ? arsipKini?.data ?? null : null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const timerGabung = useMemo(() => gabungPerId(timer as any[], (dataArsip?.timer || []) as any[]), [timer, dataArsip])
  const cpLive = useMemo(() => (cp?.tanggal === tanggal ? cp.baris : []), [cp, tanggal])
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cpGabung = useMemo(() => [...cpLive, ...((dataArsip?.cp || []) as any[])], [cpLive, dataArsip]) // checkpoint live diambil tanpa id; tabel arsip & live tidak beririsan (id dipindah)
  const statusArsip: StatusArsipAktivitas = !lampau ? { status: 'tidak', jumlahPanel: 0 }
    : !arsipKini ? { status: termuatLive ? 'muat' : 'tidak', jumlahPanel: 0 }
      : { status: arsipKini.status, pesan: arsipKini.pesan, jumlahPanel: arsipKini.data?.panel.length ?? 0 }
  return {
    timer: timerGabung,
    checkpoint: cpGabung,
    panelArsip: (dataArsip?.panel || []) as Record<string, unknown>[],
    statusArsip,
    ulangArsip: () => setUlang((x) => x + 1),
    termuat: termuatLive,
    diperbaruiPada: dimuat?.pada ?? null,
    galat: galatTimer || galatCp,
  }
}
