// TAMPILAN FOLDER TAB ARSIP (3 Des 2026, redesign Arsip tahap 2 - kerangka): grid ikon folder + jalur (breadcrumb) seperti
// Windows Explorer. Arsip > [WO] > [Panel] > 4 folder. Hanya tampilan - data & aksi tetap di ArsipTab.
// Jebakan mode gelap (globalCss): kelas ber-kata "card"/"modal" dipaksa latar --card-bg & tombol tanpa "Btn" di kelasnya ditimpa
// -> semua kelas berawalan "arf-", setiap tombol ber-class "arfBtn". Warna lewat token terang/gelap di .arf.
import type { ReactNode } from 'react'

export const CSS_ARSIP_FOLDER = `
.arf{--arf-bg:var(--card-bg,#fff);--arf-fg:var(--text-primary,#1e293b);--arf-mute:#5d6679;--arf-line:var(--border-color,#e2e8f0);
  --arf-ikon:#b7791f;--arf-hover:#f1f5ff;--arf-acc:#1d4ed8;--arf-merah:#b91c1c;--arf-merah-bg:#fef2f2;--arf-kuning:#92400e;--arf-kuning-bg:#fffbeb;
  --arf-hijau:#15803d;--arf-hijau-bg:#f0fdf4;--arf-abu:#475569;--arf-abu-bg:#f1f5f9}
[data-theme="dark"] .arf{--arf-mute:#9aa6bd;--arf-ikon:#f0c14b;--arf-hover:#1e2a44;--arf-acc:#93c5fd;--arf-merah:#fca5a5;--arf-merah-bg:#3b1414;
  --arf-kuning:#fcd34d;--arf-kuning-bg:#3b2c0e;--arf-hijau:#86efac;--arf-hijau-bg:#14301f;--arf-abu:#cbd5e1;--arf-abu-bg:#273244}
.arf-jalur{display:flex;flex-wrap:wrap;align-items:center;gap:2px;margin:0 0 12px;padding:0;list-style:none;font-size:13px;min-width:0}
.arf-jalur li{display:flex;align-items:center;gap:2px;min-width:0}
.arf-jalur .arfBtn{background:none;border:0;padding:6px 6px;min-height:40px;color:var(--arf-acc);font:inherit;font-weight:600;cursor:pointer;
  text-decoration:underline;text-underline-offset:3px;overflow-wrap:anywhere;text-align:left;border-radius:6px}
.arf-jalur .ini{color:var(--arf-fg);font-weight:800;overflow-wrap:anywhere;padding:6px}
.arf-jalur .sep{color:var(--arf-mute)}
.arf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}
.arf .arf-f{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-height:120px;padding:14px;border:1px solid var(--arf-line);border-radius:12px;
  background:var(--arf-bg);color:var(--arf-fg);font:inherit;text-align:left;cursor:pointer;min-width:0;width:100%}
.arf .arf-f:not([disabled]):hover{background:var(--arf-hover)}
.arf .arfBtn:focus-visible{outline:2px solid var(--arf-acc);outline-offset:2px}
.arf .arf-f[disabled]{opacity:.55;cursor:not-allowed}
.arf .arf-f.kosong .ik{color:var(--arf-mute)}
.arf-f .ik{font-size:36px;color:var(--arf-ikon);line-height:1}
.arf-f .jd{font-weight:800;font-size:13.5px;overflow-wrap:anywhere}
.arf-f .sb{font-size:12px;color:var(--arf-mute);overflow-wrap:anywhere}
.arf-lc{display:inline-block;font-size:11px;font-weight:800;border-radius:10px;padding:2px 8px;margin-top:2px;max-width:100%;overflow-wrap:anywhere}
.arf-lc.merah{background:var(--arf-merah-bg);color:var(--arf-merah)}
.arf-lc.kuning{background:var(--arf-kuning-bg);color:var(--arf-kuning)}
.arf-lc.hijau{background:var(--arf-hijau-bg);color:var(--arf-hijau)}
.arf-lc.abu{background:var(--arf-abu-bg);color:var(--arf-abu)}
.arf-kepala{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 12px}
.arf-kepala .nm{font-weight:800;font-size:15px;color:var(--arf-fg);overflow-wrap:anywhere;min-width:0}
.arf-kepala .ket{font-size:12px;color:var(--arf-mute)}
.arf-kosong{text-align:center;padding:40px 16px;color:var(--arf-mute);background:var(--arf-bg);border:1px solid var(--arf-line);border-radius:12px}
/* Banner galat, tombol kecil, Unarchive, dokumen gambar (tahap 2, tinjauan): token terang/gelap - tidak memakai warna inline. */
.arf .arf-galat{background:var(--arf-merah-bg);border:1px solid var(--arf-merah);color:var(--arf-merah);border-radius:10px;padding:8px 12px;margin:0 0 12px;font-size:12.5px;font-weight:600}
.arf .arf-ulang{background:none;border:0;color:var(--arf-acc);font:inherit;font-weight:700;cursor:pointer;text-decoration:underline;min-height:40px;padding:0 8px;border-radius:6px}
.arf .arf-unarsip{margin-left:auto;display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:40px;padding:0 14px;border-radius:8px;
  border:1px solid var(--arf-hijau);background:var(--arf-hijau-bg);color:var(--arf-hijau);cursor:pointer;font:inherit;font-size:12.5px;font-weight:700;white-space:nowrap}
.arf .arf-unarsip:disabled{opacity:.55;cursor:not-allowed}
.arf-dok{display:flex;flex-direction:column;gap:8px}
.arf-dok-i{border:1px solid var(--arf-line);border-radius:10px;padding:10px;background:var(--arf-bg)}
.arf-dok-j{font-weight:800;font-size:12.5px;color:var(--arf-fg);margin-bottom:6px;overflow-wrap:anywhere}
.arf-rev{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:8px;border:1px solid var(--arf-line);background:var(--arf-abu-bg)}
.arf-rev.ok{border-color:var(--arf-hijau);background:var(--arf-hijau-bg)}
.arf-rev-k{font-size:11.5px;color:var(--arf-mute);margin-top:2px;overflow-wrap:anywhere}
.arf .arf-lihat{background:none;border:0;color:var(--arf-acc);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;min-height:40px;padding:0 6px;white-space:nowrap;border-radius:6px}
/* .arf = anak langsung .fi: globalCss gelap memaksa warna kartu -> kembalikan transparan (kotak folder tetap berlatar kartu) */
[data-theme="dark"] .fi > div.arf{background-color:transparent!important;border-color:transparent!important}
[data-theme="dark"] .arf .arf-hdr{background:linear-gradient(135deg,#16213a,#1b2b4d)!important;border-color:#2a3a5c!important}
/* Tahap 3: isi folder Quality Center (grup + galeri), judul sub-bagian Gambar WO, halaman Durasi. */
.arf-sub-j{font-weight:800;font-size:13px;color:var(--arf-fg);margin:12px 0 8px}
.arf-grup{border:1px solid var(--arf-line);border-radius:10px;padding:10px;background:var(--arf-bg)}
.arf-grup-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px}
.arf-grup-h .jd{font-weight:800;font-size:12.5px;color:var(--arf-fg);overflow-wrap:anywhere;min-width:0}
.arf-catatan{font-size:12px;color:var(--arf-fg);background:var(--arf-abu-bg);border-radius:6px;padding:6px 9px;margin-bottom:8px;overflow-wrap:anywhere}
.arf-galeri{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:6px}
.arf .arf-tile{position:relative;width:100%;aspect-ratio:1;border-radius:8px;border:1px solid var(--arf-line);overflow:hidden;background:var(--arf-abu-bg);
  padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center;color:var(--arf-mute)}
.arf-tile img,.arf-tile video{width:100%;height:100%;object-fit:cover;display:block}
.arf-tile-ik{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:20px;color:#fff;filter:drop-shadow(0 1px 3px rgba(0,0,0,.5))}
.arf-hal{border:1px solid var(--arf-line);border-radius:12px;background:var(--arf-bg);padding:14px;min-width:0}
/* Tahap 5: tombol & progres ZIP */
.arf .arf-zip-btn{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border-radius:8px;border:1px solid var(--arf-acc);
  background:var(--arf-bg);color:var(--arf-acc);cursor:pointer;font:inherit;font-size:12.5px;font-weight:700;white-space:nowrap}
.arf .arf-zip-btn:disabled{opacity:.55;cursor:not-allowed}
.arf-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.arf-zip{margin:0 0 12px;padding:8px 12px;border-radius:10px;border:1px solid var(--arf-acc);color:var(--arf-fg);background:var(--arf-hover);font-size:12.5px;font-weight:600}
/* Halaman Durasi (Gantt lama, warna inline dirancang utk latar terang = sama dgn PDF): di mode gelap tetap berlatar terang. */
[data-theme="dark"] .fi .arf .arf-hal.gantt{background:#fff!important;color:#1e293b!important;border-color:#cbd5e1!important;color-scheme:light}
.arf-hal-j{font-weight:800;font-size:15px;color:var(--arf-fg);margin-bottom:12px}
@media (max-width:420px){.arf-galeri{grid-template-columns:repeat(3,minmax(0,1fr))}.arf-hal{padding:10px}}
@media (max-width:420px){.arf-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.arf .arf-f{min-height:110px;padding:12px}.arf-f .ik{font-size:32px}}
`

export type LangkahJalur = { label: string; onBuka?: () => void }

/** Jalur (breadcrumb): langkah terakhir = lokasi sekarang (tidak bisa diklik). */
export function JalurArsip({ langkah }: { langkah: LangkahJalur[] }) {
  return (
    <nav aria-label="Jalur arsip">
      <ol className="arf-jalur vkb-pk">
        {langkah.map((l, i) => {
          const akhir = i === langkah.length - 1
          return (
            <li key={i}>
              {i > 0 && <span className="sep" aria-hidden="true">›</span>}
              {akhir || !l.onBuka
                ? <span className="ini" aria-current={akhir ? 'page' : undefined}>{l.label}</span>
                : <button type="button" className="arfBtn" onClick={l.onBuka}>{l.label}</button>}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

export type NadaLencana = 'merah' | 'kuning' | 'hijau' | 'abu'

/** Satu kotak folder (tombol). */
export function KotakFolder({ ikon = 'ti-folder', judul, sub, lencana, nonaktif, kosong, title, onBuka }: {
  ikon?: string; judul: ReactNode; sub?: ReactNode; lencana?: { teks: string; nada: NadaLencana }[]
  nonaktif?: boolean; kosong?: boolean; title?: string; onBuka: () => void
}) {
  return (
    <button type="button" className={'arf-f arfBtn vkb-pk' + (kosong ? ' kosong' : '')} disabled={nonaktif} title={title} onClick={onBuka}>
      <i className={'ti ' + ikon + ' ik'} aria-hidden="true" />
      <span className="jd">{judul}</span>
      {sub != null && <span className="sb">{sub}</span>}
      {lencana?.map((l, i) => <span key={i} className={'arf-lc ' + l.nada}>{l.teks}</span>)}
    </button>
  )
}
