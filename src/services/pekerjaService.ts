import { supabase } from '../lib/supabase'
import { KOLOM_PEKERJA } from '../lib/kolomAkun'

const logActivity = async (user_name: string, action: string, description: string) => {
  await supabase.from('activity_log').insert({
    user_name, action, description,
    module: 'pekerja',
    halaman: 'Master Pekerja',
  })
}

export const pekerjaService = {
  async getAll() {
    // BUG FIX (7 Sep 2026) - delete pekerja (usePekerja.ts hook) itu SOFT-DELETE (set deleted_at),
    // bukan hapus permanen - tapi query ini dulu gak pernah filter deleted_at, jadi pekerja yang
    // udah dihapus tetap ikut kefetch dan "balik lagi" ke list/dropdown di seluruh app begitu
    // di-refresh. remove() di bawah (hard delete) ternyata dead code, gak pernah dipanggil.
    const { data, error } = await supabase.from('pekerja').select(KOLOM_PEKERJA).is('deleted_at', null).order('nama', { ascending: true })
    if (error) throw new Error(error.message)
    return data ?? []
  },

  async create(payload: any, user_name = 'Admin') {
    const { updated_by, ...safe } = payload
    const uname = updated_by || user_name
    // Keamanan S1b: tanpa .select() (data balikan/RETURNING tidak dipakai pemanggil) - tidak bergantung pada
    // perilaku PostgREST terhadap hak SELECT per-kolom. Pemanggil (usePekerja) memuat ulang daftar.
    const { error } = await supabase.from('pekerja').insert(safe)
    if (error) throw new Error(error.message)
    await logActivity(uname, 'TAMBAH PEKERJA', `Tambah pekerja ${safe.nama} (${safe.divisi})`)
  },

  async update(id: number, payload: any, user_name = 'Admin') {
    const { updated_by, ...safe } = payload
    const uname = updated_by || user_name
    const { error } = await supabase.from('pekerja').update(safe).eq('id', id)
    if (error) throw new Error(error.message)
    await logActivity(uname, 'EDIT PEKERJA', `Edit pekerja ${safe.nama} (${safe.divisi})`)
  },

  async remove(id: number, user_name = 'Admin') {
    const { data: old } = await supabase.from('pekerja').select('nama').eq('id', id).single()
    const { error } = await supabase.from('pekerja').delete().eq('id', id)
    if (error) throw new Error(error.message)
    await logActivity(user_name, 'HAPUS PEKERJA', `Hapus pekerja ${old?.nama}`)
  },
}
