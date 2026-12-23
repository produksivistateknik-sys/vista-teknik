// Versi data tanda "tidak diperlukan" (lib/kodeDikecualikan) sebagai pemicu hitung ulang useMemo (A1.1, 23 Des 2026).
// Naik hanya bila ISI peta berubah (muat ulang dgn hasil sama tidak memicu render).
import { useSyncExternalStore } from 'react'
import { dengarDikecualikan, versiDikecualikanGlobal } from '../lib/kodeDikecualikan'

export const useVersiDikecualikan = (): number => useSyncExternalStore(dengarDikecualikan, versiDikecualikanGlobal, versiDikecualikanGlobal)
