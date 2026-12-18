// KARTU KENDALA T10 (17 Des 2026, desain kartu baru - acuan pratinjau_kartu_kendala_baru.html mode "kk" Klasik). Satu sumber
// token warna & tata letak kartu proyek tab Kendala; TIDAK bergantung pada token Kaca (--vkb-*) supaya bisa berdiri sendiri.
// Gaya Kaca (Kaca terang/gelap) hanya menimpa token --kp-* di styles/gayaKacaBiru.ts.
// Spesifisitas: awalan .kda.kdp / .kdc.kdc - <style> CSS_KARTU_PANEL milik Catatan bisa terpasang LEBIH AKHIR di dokumen, jadi
// aturan .kda .kda-* bersama yang sama spesifisitasnya akan menang bila awalan hanya .kdp.
// Cakupan: .kdp = akar KendalaAdmin (bukan .kda saja: CSS_KARTU_PANEL dipakai juga Catatan), .kdc = pembungkus Kendala dan Catatan
// (segmen subtab). Urgensi kartu: kelas u-r/u-a/u-b/u-g dari lib/kendalaProyek kelasUrgensi.
// Jebakan globalCss (gelap): kelas ber-kata "card"/"modal" dipaksa latar --card-bg & tombol tanpa "Btn" ditimpa -> kelas kdp-*, tombol kdaBtn.
import { aturanHp, ATRIBUT_MOBILE as M } from './responsif'

export const TOKEN_KENDALA_KARTU = `
.kdc,.kdp{--kp-card:#fff;--kp-cb:#e2e8f0;--kp-cs:0 1px 3px rgba(15,23,42,.08);--kp-t1:#0f172a;--kp-t2:#475569;
  --kp-tile:#fff;--kp-tileb:#e2e8f0;--kp-chbg:rgba(37,99,235,.10);--kp-chb:rgba(37,99,235,.25);--kp-chc:#1e40af;
  --kp-act:#0f172a;--kp-actc:#fff;--kp-glow:none;--kp-sel:#fff;--kp-selb:#e2e8f0;--kp-ft:#eef2f7;
  --kp-item:#f8fafc;--kp-itemb:#e2e8f0;--kp-pan:#f1f5f9;
  --kp-rc:#DC2626;--kp-rbg:rgba(220,38,38,.10);--kp-rt:#b91c1c;--kp-ac:#D97706;--kp-abg:rgba(217,119,6,.12);--kp-at:#92400e;
  --kp-bc:#2563EB;--kp-bbg:rgba(37,99,235,.10);--kp-bt:#1e40af;--kp-gc:#16A34A;--kp-gbg:rgba(22,163,74,.12);--kp-gt:#166534}
/* Klasik gelap (tidak ada di pratinjau): permukaan = token gelap aplikasi, warna urgensi & chip = nilai "Gelap" spesifikasi T10 */
[data-theme="dark"] .kdc,[data-theme="dark"] .kdp{--kp-card:var(--card-bg,#1a1d27);--kp-cb:var(--border-color,#2d3148);--kp-cs:0 1px 3px rgba(0,0,0,.35);
  --kp-t1:var(--text-primary,#e2e8f0);--kp-t2:var(--text-secondary,#94a3b8);--kp-tile:var(--bg-secondary,#222536);--kp-tileb:var(--border-color,#2d3148);
  --kp-chbg:rgba(127,179,255,.16);--kp-chb:rgba(127,179,255,.35);--kp-chc:#bfddfe;--kp-act:#e2e8f0;--kp-actc:#0f1117;
  --kp-sel:var(--card-bg,#1a1d27);--kp-selb:var(--border-color,#2d3148);--kp-ft:var(--border-color,#2d3148);
  --kp-item:rgba(255,255,255,.04);--kp-itemb:var(--border-color,#2d3148);--kp-pan:rgba(255,255,255,.03);
  --kp-rc:#FF8D92;--kp-rbg:rgba(255,141,146,.16);--kp-rt:#ffc5c0;--kp-ac:#FFC26B;--kp-abg:rgba(255,194,107,.16);--kp-at:#ffd9a0;
  --kp-bc:#7FB3FF;--kp-bbg:rgba(127,179,255,.16);--kp-bt:#bfddfe;--kp-gc:#6EE7A0;--kp-gbg:rgba(110,231,160,.16);--kp-gt:#bff0d0}
.kdp .u-r{--uc:var(--kp-rc);--ubg:var(--kp-rbg);--ut:var(--kp-rt)}
.kdp .u-a{--uc:var(--kp-ac);--ubg:var(--kp-abg);--ut:var(--kp-at)}
.kdp .u-b{--uc:var(--kp-bc);--ubg:var(--kp-bbg);--ut:var(--kp-bt)}
.kdp .u-g{--uc:var(--kp-gc);--ubg:var(--kp-gbg);--ut:var(--kp-gt)}
`

// Segmen subtab Kendala/Catatan (pembungkus .kdc). Badge jumlah & "N baru/diubah" tidak diubah.
export const CSS_KENDALA_SEGMEN = `
.kdc.kdc .kdc-sub{display:flex;gap:3px;padding:3px;border-radius:12px;background:var(--kp-sel);border:1px solid var(--kp-selb);overflow:visible}
.kdc.kdc .kdc-sub button{height:auto;min-height:32px;padding:6px 12px;border:0;border-radius:9px;background:transparent;color:var(--kp-t2);font-size:13px;font-weight:600;display:inline-flex;align-items:center}
.kdc.kdc .kdc-sub button:last-child{border-right:0}
.kdc.kdc .kdc-sub button[aria-selected="true"]{background:var(--kp-act);color:var(--kp-actc);box-shadow:var(--kp-glow)}
${M} .kdc.kdc .kdc-sub button{min-height:44px}
`

export const CSS_KENDALA_KARTU = `
.kda.kdp{color:var(--kp-t1)}
.kda.kdp .kda-btn{height:auto;min-height:34px;padding:8px 14px;border-radius:10px;background:var(--kp-act);color:var(--kp-actc);font-size:13px;font-weight:700}
/* ubin statistik */
.kda.kdp .kda-sum{grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
.kda.kdp .kda-sum>div{display:flex;align-items:center;gap:10px;padding:12px;border-radius:14px;background:var(--kp-tile);border:1px solid var(--kp-tileb)}
.kda.kdp .kda-sum .kdp-ic{flex:none;letter-spacing:0;text-transform:none;width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:20px}
.kda.kdp .kdp-ic.w{background:var(--kp-abg);color:var(--kp-at)}.kdp .kdp-ic.o{background:var(--kp-gbg);color:var(--kp-gt)}
.kda.kdp .kdp-ic.p{background:var(--kp-bbg);color:var(--kp-bt)}.kdp .kdp-ic.j{background:var(--kp-chbg);color:var(--kp-chc)}
.kda.kdp .kda-sum b{font-size:26px;line-height:1;font-weight:800;color:var(--kp-t1)}
.kda.kdp .kda-sum b.w{color:var(--kp-at)}.kdp .kda-sum b.o{color:var(--kp-gt)}
.kda.kdp .kda-sum b+span{display:block;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--kp-t2);margin-top:3px}
/* segmen status + filter */
.kda.kdp .kda-tb{gap:8px;font-size:13px}
.kda.kdp .kda-seg{gap:3px;padding:3px;border-radius:12px;background:var(--kp-sel);border:1px solid var(--kp-selb);overflow:visible}
.kda.kdp .kda-seg button{height:auto;min-height:32px;padding:6px 12px;border:0;border-radius:9px;background:transparent;color:var(--kp-t2);font-weight:600}
.kda.kdp .kda-seg button[aria-selected="true"]{background:var(--kp-act);color:var(--kp-actc);box-shadow:var(--kp-glow)}
.kda.kdp .kda-seg span{opacity:1;font-weight:600}
.kda.kdp .kda-tb select{max-width:280px}
.kda.kdp .kda-tb select,.kda.kdp .kdp-semua{height:auto;min-height:34px;padding:7px 12px;border-radius:10px;background:var(--kp-sel);border:1px solid var(--kp-selb);color:var(--kp-t1);font-weight:600}
.kda.kdp .kda-cnt{color:var(--kp-t2)}
/* kartu proyek */
.kda.kdp .kdp-kt{position:relative;background:var(--kp-card);border:1px solid var(--kp-cb);border-radius:18px;box-shadow:var(--kp-cs)}
.kda.kdp .kdp-kt::before{content:"";position:absolute;left:0;top:14px;bottom:14px;width:5px;border-radius:0 4px 4px 0;background:var(--uc);pointer-events:none}
.kda.kdp .kdp-kh{display:block;padding:14px 16px 12px 20px;border-radius:18px;min-height:0}
.kda.kdp .kdp-buka .kdp-kh{border-radius:18px 18px 0 0}
.kdp-row{display:flex;gap:12px;align-items:center}
.kdp-cnt{flex:none;width:52px;height:52px;border-radius:14px;background:var(--ubg);border:1px solid var(--uc);display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:800;color:var(--ut);font-variant-numeric:tabular-nums}
.kdp-mn{flex:1;min-width:0}
.kdp-cap{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:3px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--kp-t2);font-weight:600}
.kdp-cap .kda-pill{text-transform:none;letter-spacing:0}
.kdp-wo{font-size:12px;font-weight:600;letter-spacing:0;text-transform:none;padding:1px 8px;border-radius:999px;background:var(--kp-chbg);border:1px solid var(--kp-chb);color:var(--kp-chc);white-space:nowrap}
.kda.kdp .kdp-judul{margin:0;font-size:17px;line-height:1.25;font-weight:700;letter-spacing:.2px;color:var(--kp-t1);overflow-wrap:anywhere}
.kdp-chev{flex:none;width:30px;height:30px;border-radius:50%;background:var(--kp-tile);border:1px solid var(--kp-tileb);display:flex;align-items:center;justify-content:center;color:var(--kp-t2);font-size:16px;transition:transform .2s;margin:0}
.kdp-buka .kdp-chev{transform:rotate(180deg)}
@media (prefers-reduced-motion:reduce){.kdp-chev{transition:none}}
.kda.kdp .kdp-meta{display:flex;gap:14px;flex-wrap:wrap;margin:10px 0 0;font-size:13px;color:var(--kp-t2)}
.kda.kdp .kdp-meta i{font-size:16px;vertical-align:-3px;margin-right:4px}
.kdp-ft{display:flex;gap:8px;justify-content:space-between;align-items:center;flex-wrap:wrap;margin-top:10px;padding-top:9px;border-top:1px solid var(--kp-ft)}
.kdp-dl{display:inline-flex;gap:5px;align-items:center;font-size:12px;font-weight:700;padding:3px 10px;border-radius:999px;background:var(--ubg);border:1px solid var(--uc);color:var(--ut);white-space:nowrap}
.kda.kdp .kdp-upd{font-size:12px;color:var(--kp-t2)}
/* isi terbuka */
.kda.kdp .kdp-bd{border-top:0;background:transparent;border-radius:0 0 18px 18px;padding:0 16px 12px 20px;gap:10px}
.kda.kdp .kdp-pb{border:0;border-radius:12px;background:var(--kp-pan);padding:8px}
.kda.kdp .kdp-ph{margin:0;padding:2px 4px 6px;gap:6px 8px}
.kda.kdp .kdp-pt{font-size:13px;font-weight:700;text-transform:none;letter-spacing:0;color:var(--kp-t1)}
.kdp-cp{font-style:normal;font-size:11px;font-weight:700;padding:1px 8px;border-radius:999px;background:var(--ubg);color:var(--ut);border:1px solid var(--uc)}
.kda.kdp .kda-it{position:relative;background:var(--kp-item);border:1px solid var(--kp-itemb);border-radius:10px;padding:8px 10px 8px 14px;margin:6px 0 0;font-size:13px}
.kda.kdp .kda-it::before{content:"";position:absolute;left:0;top:7px;bottom:7px;width:3px;border-radius:0 3px 3px 0;background:var(--uc);pointer-events:none}
.kda.kdp .kda-it .kda-chip{font-size:11px;padding:1px 8px;border-radius:999px;background:var(--kp-chbg);border:1px solid var(--kp-chb);color:var(--kp-chc)}
.kda.kdp .kda-it .kda-chip.ub{border-style:dashed}
.kda.kdp .kda-it.baru{background:var(--ks-done-soft);border-color:var(--ks-done)}
.kda.kdp .kdp-pb .kda-lagi{margin:8px 0 0}
${aturanHp(699, `.kda.kdp .kdp-bd{padding:0 12px 12px 16px}`)}
${M} .kda.kdp .kda-sum{grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-flow:row;gap:8px} /* auto-fit 140px = 2 kolom di HP */
${M} .kda.kdp .kda-sum>div{text-align:left;padding:10px}
${M} .kda.kdp .kdp-kh{padding:12px 12px 10px 16px}
${M} .kda.kdp .kdp-judul{font-size:16px}
${M} .kda.kdp .kdp-bd{padding:0 12px 12px 16px}
${M} .kda.kdp .kda-tb select,${M} .kda.kdp .kdp-semua,${M} .kda.kdp .kda-seg button{min-height:44px}
`
