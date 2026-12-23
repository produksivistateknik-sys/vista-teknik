import { useState, useEffect, useCallback } from 'react'
import { pekerjaService } from '../services/pekerjaService'
import { supabase } from '../lib/supabase'
import { KOLOM_PEKERJA, saringKolom } from '../lib/kolomAkun'

export function usePekerja() {
  const [data, setData] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const result = await pekerjaService.getAll()
      setData(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error')
    } finally {
      setLoading(false)
    }
  }, [])

  // Muat ulang diam (tanpa spinner/galat layar) setelah simpan - data balikan simpan tidak dipakai lagi (S1b).
  // Gagal = daftar lama dipertahankan + console.error; patch lokal dipakai sebagai cadangan.
  const muatUlangDiam = async (cadangan?: (prev: typeof data) => typeof data) => {
    try {
      setData(await pekerjaService.getAll())
    } catch (err) {
      console.error('[usePekerja] gagal memuat ulang pekerja:', err)
      if (cadangan) setData(cadangan)
    }
  }

  useEffect(() => {
    fetch()
    const channel = supabase
      .channel('realtime-pekerja')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'pekerja' },
        // payload realtime membawa SEMUA kolom (termasuk password) - disaring ke KOLOM_PEKERJA (Keamanan S1b)
        (payload) => { const baru = saringKolom(payload.new, KOLOM_PEKERJA); setData(prev => prev.some(r => r.id === baru.id) ? prev : [...prev, baru]) }
      )
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'pekerja' },
        (payload) => { const baru = saringKolom(payload.new, KOLOM_PEKERJA); setData(prev => prev.map(r => r.id === baru.id ? { ...r, ...baru } : r)) }
      )
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'pekerja' },
        (payload) => { setData(prev => prev.filter(r => r.id !== payload.old.id)) }
      )
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [fetch])

  const create = async (payload: any, user_name?: string) => {
    try {
      const sess = JSON.parse(localStorage.getItem('vista_admin_session') || '{}')
      const uname = user_name || sess?.nama || sess?.name || 'Admin'
      await pekerjaService.create({ ...payload, updated_by: uname }, uname)
      await muatUlangDiam()
      return { success: true }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Error' }
    }
  }

  const update = async (id: number, payload: any, user_name?: string) => {
    try {
      const sess = JSON.parse(localStorage.getItem('vista_admin_session') || '{}')
      const uname = user_name || sess?.nama || sess?.name || 'Admin'
      await pekerjaService.update(id, { ...payload, updated_by: uname }, uname)
      await muatUlangDiam(prev => prev.map(r => r.id === id ? { ...r, ...payload, updated_by: uname } : r))
      return { success: true }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Error' }
    }
  }

  const remove = async (id: number, user_name?: string) => {
    try {
      const sess = JSON.parse(localStorage.getItem('vista_admin_session') || '{}')
      const uname = user_name || sess?.nama || sess?.name || 'Admin'
      // BUG FIX (10 Sep 2026) - dulu pakai import('../lib/supabase').then(m=>m.supabase...)
      // (dynamic import redundan) buat manggil `supabase` yang SUDAH di-import statis di baris
      // 3 file ini - hasilnya "Cannot read properties of undefined (reading 'from')" pas
      // diklik dari MasterPekerja.tsx (baru kepakai beneran setelah fix sebelumnya yang bikin
      // tombol Hapus akhirnya memanggil removePekerja - sebelumnya bug ini gak pernah ketahuan
      // karena fungsinya emang gak pernah dipanggil). Pakai `supabase` statis langsung, sama
      // kayak channel realtime di useEffect atas & create/update di bawah.
      const { error } = await supabase.from('pekerja').update({ deleted_at: new Date().toISOString(), deleted_by: uname }).eq('id', id)
      if (error) throw new Error(error.message)
      setData(prev => prev.filter(r => r.id !== id))
      return { success: true }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Error' }
    }
  }

  return { data, loading, error, refetch: fetch, create, update, remove }
}
