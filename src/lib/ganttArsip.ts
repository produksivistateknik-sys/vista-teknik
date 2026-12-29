// TRACKING DURASI PROSES PRODUKSI (Arsip) - bar MULAI -> SELESAI (7 Okt 2026, gantiin badge START).
// SATU sumber hitungan utk modal Gantt (ArsipTab.tsx), PDF & Excel - tampilan web dan cetak tidak
// mungkin beda data. Semua data dibaca dari tabel ARSIP (panels_archived, fcs_timer_kerja_archived,
// progress_checkpoint_log_archived) - tidak ada kolom/tabel baru.
//
// Aturan (disetujui user 7 Okt 2026):
// - MULAI: sama seperti badge START sebelumnya - timer paling awal proses itu (fcs_timer_kerja_archived,
//   lintas semua komponen/WP; Pasang Komponen dari checkpoint paling awal). Busbar per tahap.
// - SELESAI proses per komponen (Potong/Painting/Asb Rakit/Pasang Komponen/Wiring Control/Power):
//   proses dianggap selesai kalau progress panel utk proses itu 100% (calcPanelProgress - angka yang
//   SAMA dgn tampilan Arsip), tanggal selesai = komponen TERAKHIR yang mencapai 100% (= "WP terakhir
//   yang selesai", bukan urutan nomor WP). Waktu 100% per komponen dari progress_checkpoint_log:
//   100% pertama SETELAH koreksi terakhir (<100) - 71 dari 4.748 rangkaian sempat 100 lalu dikoreksi.
//   Cadangan kalau checkpoint tidak ada: history/progressByDate (tanggal saja), lalu timer terakhir.
// - Busbar per tahap: selesai kalau semua pseudo-komponen busbarTahap[tahap].progress >= 100; waktu =
//   timer 100% terakhir tahap itu (cadangan: timer terakhir tahap itu - timer lama tanpa nilai progress).
// - QC: mulai = qc_checklist._global.todo_at (tanpa todo_at = "Belum ada data", sesuai desain),
//   selesai = complete_at. PACKING: hanya packing_done_at -> bar 1 hari.
// - Belum selesai: bar bergaris miring sampai tanggal panel DIARSIPKAN (bukan hari ini - 109/138 panel
//   arsip < 100%, bar tidak boleh memanjang berbulan-bulan setelah pekerjaannya berhenti).
import { calcPanelProgress, isProsesApplicableForPanel, BUSBAR_TAHAP_URUTAN, BUSBAR_TAHAP_LABEL } from './panelHelpers'
import { kodeDikecualikan } from './kodeDikecualikan'

export const GANTT_ROWS=[
  {key:"POTONG",label:"Potong",icon:"ti ti-scissors",dataProses:"POTONG",color:"#2563eb"},
  {key:"PAINTING",label:"Painting",icon:"ti ti-spray",dataProses:"PAINTING",color:"#ea580c"},
  {key:"RAKIT",label:"Asb Rakit",icon:"ti ti-puzzle",dataProses:"RAKIT",color:"#16a34a"},
  {key:"PASANG KOMPONEN",label:"Pasang Komponen",icon:"ti ti-plug",dataProses:null,color:"#0891b2"},
  {key:"BUSBAR",label:"Busbar",icon:"ti ti-bolt",dataProses:"BUSBAR",color:"#7c3aed"},
  {key:"WIRING CONTROL",label:"Wiring Control",icon:"ti ti-plug-connected",dataProses:"WIRING CONTROL",color:"#4f46e5"},
  {key:"WIRING POWER",label:"Wiring Power",icon:"ti ti-plug-connected-x",dataProses:"WIRING POWER",color:"#9333ea"},
  {key:"QC",label:"QC",icon:"ti ti-clipboard-check",dataProses:null,color:"#e11d48"},
  {key:"PACKING",label:"Packing",icon:"ti ti-package",dataProses:null,color:"#0d9488"},
];
// Warna per tahap Busbar - key SAMA persis BUSBAR_TAHAP_URUTAN (panelHelpers.ts).
export const GANTT_BUSBAR_TAHAP_COLOR:Record<string,string>={FABRIKASI:"#7c3aed",PLATING:"#0d9488",HEATSHRINK:"#d97706",PASANG:"#db2777"};
export const BUSBAR_SINGKATAN:Record<string,string>={FABRIKASI:"FAB",PLATING:"PLT",HEATSHRINK:"HS",PASANG:"PSG"};
const PROSES_PER_KOMPONEN=["POTONG","PAINTING","RAKIT","PASANG KOMPONEN","WIRING CONTROL","WIRING POWER"];

// KEADAAN BAR (12 Nov 2026, keputusan user - insiden "Asb Rakit berjalan" panel arsip #584): kata "berjalan" dulu
// dipakai utk SEMUA bar tanpa tanggal selesai, padahal artinya hanya "progres < 100%". Sekarang dibedakan:
// - timerBerjalan : ada timer arsip proses itu (tahap itu utk Busbar) tanpa waktu selesai -> "berjalan".
// - belum100      : progress_snapshot panel < 100 -> "Belum 100% saat diarsipkan".
// - dihitungUlang : progress_snapshot >= 100 tetapi hitungan sekarang < 100 (aturan proses/relevansi berubah
//                   setelah diarsipkan) -> "Panel 100% saat diarsipkan; proses ini dihitung ulang dengan aturan sekarang".
// Teks SATU sumber utk modal, PDF, dan Excel (TEKS_KEADAAN & LEGENDA_GANTT di bawah).
export type KeadaanBar="selesai"|"timerBerjalan"|"belum100"|"dihitungUlang";
export const TEKS_KEADAAN:Record<Exclude<KeadaanBar,"selesai">,{pendek:string;panjang:string}>={
  timerBerjalan:{pendek:"berjalan",panjang:"Timer masih berjalan"},
  belum100:{pendek:"belum 100%",panjang:"Belum 100% saat diarsipkan"},
  dihitungUlang:{pendek:"dihitung ulang",panjang:"Panel 100% saat diarsipkan; proses ini dihitung ulang dengan aturan sekarang"},
};
export const LEGENDA_GANTT={selesai:"Selesai (progres 100%)",belum:"Belum 100% / timer berjalan (s/d tanggal diarsipkan)",hariIni:"Hari ini",
  dihitungUlang:"* Panel 100% saat diarsipkan; proses ini dihitung ulang dengan aturan sekarang"};
// Label hari pada bar (modal & PDF): bar penuh "dihitungUlang" diberi tanda * (dijelaskan LEGENDA_GANTT.dihitungUlang).
export const labelHariBar=(b:{hari:number;keadaan:KeadaanBar})=>`${b.hari} hr${b.keadaan==="dihitungUlang"?"*":""}`;
// Singkatan tahap Busbar (FAB/PLT/HS/PSG) - ikut diberi * bila bar dihitung ulang (temuan regresi-penguji 12 Nov 2026).
export const labelSingkatanBar=(b:{singkatan?:string;keadaan:KeadaanBar})=>`${b.singkatan||""}${b.keadaan==="dihitungUlang"?"*":""}`;
// Teks kolom "Selesai" (tooltip modal, tabel PDF & Excel) - satu sumber.
// Bar bergaris = belum punya tanggal selesai (b.selesai null). "dihitungUlang" (1b) punya tanggal selesai -> bar penuh.
export const teksSelesaiBar=(b:BarGantt,fmt:(iso:string)=>string)=>
  b.keadaan==="selesai"?fmt(b.selesai as string)
    :b.selesai?`${fmt(b.selesai)} (${TEKS_KEADAAN[b.keadaan].panjang})`
    :`${TEKS_KEADAAN[b.keadaan].panjang} (s/d ${fmt(b.akhir)})`;

export type BarGantt={
  singkatan?:string;      // FAB/PLT/HS/PSG (Busbar)
  labelTahap?:string;     // "Fabrikasi" dst (Busbar)
  tahap?:string;          // FABRIKASI dst (Busbar) - utk cek timer tahap ini
  color:string;
  mulai:string;           // ISO
  selesai:string|null;    // ISO; null = belum selesai
  akhir:string;           // ISO ujung bar yang digambar (= selesai, atau tanggal diarsipkan kalau belum)
  hari:number;            // panjang bar dalam hari kalender (inklusif, min 1)
  keadaan:KeadaanBar;     // lihat KeadaanBar di atas (dihitung di hitungGanttArsip)
};
// tidakBerlaku (A3a.1): proses per komponen yang tidak berlaku utk panel (isProsesApplicableForPanel) - tanpa bar, teks "Tidak berlaku".
export type BarisGantt={key:string;label:string;icon:string;color:string;bars:BarGantt[];tidakBerlaku?:boolean};
export const TEKS_TIDAK_BERLAKU_GANTT="Tidak berlaku";

export type DataGanttArsip={
  timer:{proses:string;tahap:string|null;kode_komponen:string|null;mulai:string|null;selesai:string|null;progress:number|null}[];
  checkpoint:{proses:string;kode_komponen:string|null;checkpoint:number|string|null;ts:string|null;tanggal:string|null}[];
};

// Tanggal lokal (YYYY-MM-DD) - kolom Gantt per hari kalender lokal (sama dgn buildDayColumns).
export const tanggalLokal=(iso:string)=>{const d=new Date(iso);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;};
export const selisihHari=(a:string,b:string)=>{
  const x=new Date(tanggalLokal(a)+"T00:00:00"),y=new Date(tanggalLokal(b)+"T00:00:00");
  return Math.round((y.getTime()-x.getTime())/86400000);
};
const maks=(a:string[])=>a.length?a.reduce((x,y)=>x>y?x:y):null;
const mins=(a:string[])=>a.length?a.reduce((x,y)=>x<y?x:y):null;

// Waktu komponen mencapai 100% utk satu proses (null kalau tidak bisa ditentukan).
function waktu100Komponen(cl:any,proses:string,cps:DataGanttArsip["checkpoint"],timers:DataGanttArsip["timer"]):string|null{
  const urut=cps.filter(c=>c.ts||c.tanggal).map(c=>({t:(c.ts||c.tanggal) as string,v:Number(c.checkpoint)||0})).sort((a,b)=>a.t.localeCompare(b.t));
  if(urut.length){
    let akhirKurang=-1;urut.forEach((c,i)=>{if(c.v<100)akhirKurang=i;});
    const s=urut.slice(akhirKurang+1).find(c=>c.v>=100);
    if(s)return s.t;
  }
  // cadangan 1: history (tanggal saja)
  const h=(cl?.history?.[proses]||[]).filter((e:any)=>e?.tanggal).map((e:any)=>({t:e.tanggal as string,v:Number(e.pct)||0})).sort((a:any,b:any)=>a.t.localeCompare(b.t));
  // cadangan 2: progressByDate (tanggal saja)
  const pbd=Object.entries(cl?.progressByDate?.[proses]||{}).map(([t,v])=>({t,v:Number(v)||0})).sort((a,b)=>a.t.localeCompare(b.t));
  for(const seri of [h,pbd]){
    if(!seri.length)continue;
    let akhirKurang=-1;seri.forEach((c:any,i:number)=>{if(c.v<100)akhirKurang=i;});
    const s=seri.slice(akhirKurang+1).find((c:any)=>c.v>=100);
    if(s)return s.t;
  }
  // cadangan 3: timer terakhir komponen ini
  return maks(timers.map(t=>t.selesai||t.mulai).filter(Boolean) as string[]);
}

function bar(mulai:string,selesai:string|null,akhirBelum:string,color:string,extra?:Partial<BarGantt>):BarGantt{
  let akhir=selesai||akhirBelum;
  if(akhir<mulai)akhir=mulai;
  const sel=selesai&&selesai<mulai?mulai:selesai;
  return{color,mulai,selesai:sel,akhir,hari:Math.max(1,selisihHari(mulai,akhir)+1),keadaan:sel?"selesai":"belum100",...extra};
}

export function hitungGanttArsip(panel:any,data:DataGanttArsip,hariIni:string=new Date().toISOString()):BarisGantt[]{
  const baris=hitungBarisGantt(panel,data,hariIni);
  // Keadaan bar yang belum selesai (lihat KeadaanBar).
  const snap100=(Number(panel?.progress_snapshot)||0)>=100;
  const timerTerbuka=(key:string,tahap?:string)=>data.timer.some(t=>!t.selesai&&!!t.mulai&&t.proses===key&&(key!=="BUSBAR"||t.tahap===tahap));
  // 1b (12 Nov 2026, keputusan user): panel yang 100% saat diarsipkan -> bar proses yang punya data digambar SELESAI
  // (bukan bergaris), ujungnya = aktivitas TERAKHIR proses itu di data arsip (timer selesai/mulai, checkpoint; QC:
  // complete_at/todo_at). Keadaan tetap "dihitungUlang" supaya teksnya menjelaskan. Timer tanpa selesai tetap bergaris.
  const akhirBelum=panel?.diarsipkan_pada||hariIni;
  const aktivitasTerakhir=(key:string,tahap?:string):string|null=>{
    if(key==="QC"){const g=panel?.qc_checklist?._global||{};return g.complete_at||g.todo_at||null;}
    const t=data.timer.filter(x=>x.proses===key&&(key!=="BUSBAR"||x.tahap===tahap)).map(x=>x.selesai||x.mulai);
    const c=key==="BUSBAR"?[]:data.checkpoint.filter(x=>x.proses===key).map(x=>x.ts||x.tanggal);
    return maks([...t,...c].filter(Boolean) as string[]);
  };
  return baris.map(r=>({...r,bars:r.bars.map(b=>{
    if(b.selesai)return b;
    if(timerTerbuka(r.key,b.tahap))return{...b,keadaan:"timerBerjalan" as KeadaanBar};
    if(!snap100)return{...b,keadaan:"belum100" as KeadaanBar};
    const sel=aktivitasTerakhir(r.key,b.tahap)||b.mulai;
    const {mulai,color,singkatan,labelTahap,tahap}=b;
    return{...bar(mulai,sel>akhirBelum?akhirBelum:sel,akhirBelum,color,{singkatan,labelTahap,tahap}),keadaan:"dihitungUlang" as KeadaanBar};
  })}));
}

function hitungBarisGantt(panel:Parameters<typeof hitungGanttArsip>[0],data:DataGanttArsip,hariIni:string):BarisGantt[]{
  const akhirBelum=panel?.diarsipkan_pada||hariIni;
  const checklist=panel?.checklist||{};
  let pd:Record<string,number>={};
  try{pd=calcPanelProgress(panel)||{};}catch{pd={};}
  return GANTT_ROWS.map(r=>{
    const base={key:r.key,label:r.label,icon:r.icon,color:r.color};
    if(r.key==="QC"){
      const g=panel?.qc_checklist?._global||{};
      if(!g.todo_at)return{...base,bars:[]};
      const selesai=g.status==="complete"&&g.complete_at?g.complete_at:null;
      return{...base,bars:[bar(g.todo_at,selesai,akhirBelum,r.color)]};
    }
    if(r.key==="PACKING"){
      const t=panel?.packing_done_at;
      return{...base,bars:t?[bar(t,t,akhirBelum,r.color)]:[]};
    }
    if(r.key==="BUSBAR"){
      const tm=data.timer.filter(t=>t.proses==="BUSBAR");
      const pseudo=Object.entries(checklist).filter(([,c]:any)=>c?.busbarTahap);
      const bars:BarGantt[]=[];
      BUSBAR_TAHAP_URUTAN.forEach((tahap:string)=>{
        const rows=tm.filter(t=>t.tahap===tahap);
        const mulai=mins(rows.map(t=>t.mulai).filter(Boolean) as string[]);
        if(!mulai)return;
        // Hanya pseudo-komponen yang MEMANG punya tahap ini (punya entri busbarTahap[tahap] atau timer
        // tahap ini) - mis. GROUND tidak punya tahap HEATSHRINK, jangan ditunggu (bar jadi "belum selesai" palsu).
        const kodeTahap=new Set(rows.map(t=>t.kode_komponen).filter(Boolean) as string[]);
        const pseudoTahap=pseudo.filter(([k,c]:any)=>c.busbarTahap?.[tahap]||kodeTahap.has(k));
        const selesaiSemua=pseudoTahap.length>0
          ?pseudoTahap.every(([,c]:any)=>(Number(c.busbarTahap?.[tahap]?.progress)||0)>=100)
          :rows.some(t=>(t.progress||0)>=100);
        const selesai=selesaiSemua?(maks(rows.filter(t=>(t.progress||0)>=100).map(t=>t.selesai).filter(Boolean) as string[])||maks(rows.map(t=>t.selesai||t.mulai).filter(Boolean) as string[])):null;
        const c=GANTT_BUSBAR_TAHAP_COLOR[tahap]||r.color;
        bars.push(bar(mulai,selesai,akhirBelum,c,{singkatan:BUSBAR_SINGKATAN[tahap],labelTahap:BUSBAR_TAHAP_LABEL[tahap],tahap}));
      });
      return{...base,bars};
    }
    // Proses per komponen
    const proses=r.key;
    // (A3a.1, 29 Des 2026) proses tidak berlaku (mis. semua komponen relevan bertanda "tidak diperlukan" / '*') -> tanpa bar,
    // bukan bar "belum selesai" karena calcPanelProgress = 0. Satu aturan dgn overall / Summary / ekspor Excel.
    if(PROSES_PER_KOMPONEN.includes(proses)&&!isProsesApplicableForPanel(panel,proses))return{...base,bars:[],tidakBerlaku:true};
    const tm=data.timer.filter(t=>t.proses===proses);
    const cp=data.checkpoint.filter(c=>c.proses===proses);
    const mulaiTimer=mins(tm.map(t=>t.mulai).filter(Boolean) as string[]);
    const mulaiCp=mins(cp.map(c=>c.ts||c.tanggal).filter(Boolean) as string[]);
    // Pasang Komponen: paling awal dari timer & checkpoint (persis START versi lama - timer dulu, lalu
    // checkpoint menimpa kalau lebih awal). Proses lain: timer; checkpoint hanya cadangan kalau tidak
    // ada timer sama sekali (dulu "Belum ada data").
    const mulai=proses==="PASANG KOMPONEN"?mins([mulaiTimer,mulaiCp].filter(Boolean) as string[]):(mulaiTimer||mulaiCp);
    if(!mulai)return{...base,bars:[]};
    let selesai:string|null=null;
    if(PROSES_PER_KOMPONEN.includes(proses)&&(pd[proses]||0)>=100){
      // Komponen yang benar-benar dikerjakan utk proses ini (punya timer/checkpoint atau progress>0).
      const kodes=new Set<string>([
        ...tm.map(t=>t.kode_komponen).filter(Boolean) as string[],
        ...cp.map(c=>c.kode_komponen).filter(Boolean) as string[],
        ...Object.entries(checklist).filter(([,c]:any)=>(c?.qty||0)>0&&(Number(c?.progress?.[proses])||0)>0).map(([k])=>k),
      ].filter(k=>!kodeDikecualikan(panel?.id,proses,k))); // (A3a.1) kode bertanda tidak menentukan tanggal selesai
      const waktu=[...kodes].map(k=>waktu100Komponen(checklist[k],proses,cp.filter(c=>c.kode_komponen===k),tm.filter(t=>t.kode_komponen===k))).filter(Boolean) as string[];
      selesai=maks(waktu)||mulai;
    }
    return{...base,bars:[bar(mulai,selesai,akhirBelum,r.color)]};
  });
}

// Rentang tanggal seluruh bar (null kalau tidak ada bar sama sekali).
export function rentangGantt(baris:BarisGantt[]):{mulai:string,akhir:string}|null{
  const bars=baris.flatMap(b=>b.bars);
  if(!bars.length)return null;
  return{mulai:mins(bars.map(b=>b.mulai)) as string,akhir:maks(bars.map(b=>b.akhir)) as string};
}
