import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { renharService } from '../services/renharService'
import { PANEL_TYPES, DIVISI_CONFIG, OPERATOR_ROLES, PROSES_COLOR, WP_COLOR } from '../constants/panelTypes'
import { fmtDate, getRenharWindowRange, TODAY } from '../lib/dateHelpers'
import { daftarOperatorHarian, namaDariCheckpoint } from '../lib/operatorHarian'
import { getProgressAsOfDate } from '../lib/panelHelpers'
import { Modal, Btn } from './ui/Primitives'

import { muatLiveRentang, muatArsipTracking, gabungPerId, tanggalWajar, kosongkanCacheArsipTracking, type DataArsipTracking, type MetaPanelArsip } from '../lib/trackingArsip'

const pesanGalatTk=(e:unknown)=>e instanceof Error?e.message:String((e as {message?:string})?.message??e)

export function TrackingPekerja({pekerja,renhar,setRenhar,removeRenhar,woData,livePanelTypes}:any){
  const getEffCfg=(tipe:string)=>(livePanelTypes?.[tipe]?.wps?.length>0)?livePanelTypes[tipe]:(PANEL_TYPES as any)[tipe];
  const [selPekerja,setSelPekerja]=useState<any>(null);
  const [filterDiv,setFilterDiv]=useState("ALL");
  const [search,setSearch]=useState("");
  const [dateFrom,setDateFrom]=useState("");
  const [dateTo,setDateTo]=useState("");
  const [delId,setDelId]=useState<any>(null);
  // (4 Des 2026) timer/checkpoint = LIVE + ARSIP (lib/trackingArsip): panel terarsip memindah timer & checkpoint-nya ke *_archived,
  // dulu hilang dari halaman ini (mis. seluruh September). Live dimuat & tampil dulu; arsip menyusul (berurutan, cache sesi).
  const [timerLive,setTimerLive]=useState<any[]>([]);
  const [cpLive,setCpLive]=useState<any[]>([]);
  const [galatLive,setGalatLive]=useState<string|null>(null);
  const [arsip,setArsip]=useState<{kunci:string;status:"muat"|"ok"|"galat";data:DataArsipTracking|null;pesan?:string}|null>(null);

  // Rentang efektif buat query (audit egress 6 Sep 2026) - dateFrom/dateTo kosong (default,
  // "Semua periode") dibulatkan ke window renhar bersama (RENHAR_WINDOW_DAYS_BACK/FORWARD di
  // dateHelpers.ts) SUPAYA gak fetch histori tak terbatas tiap admin buka halaman ini tanpa
  // milih tanggal - laporan histori BENERAN lama (>90 hari lalu) tetap bisa diambil, TINGGAL
  // isi date-picker-nya, itu men-trigger fetch tambahan di bawah.
  const renharWindow=useMemo(()=>getRenharWindowRange(),[]);
  const effectiveFrom=dateFrom||renharWindow.from;
  const effectiveTo=dateTo||renharWindow.to;
  const kunciArsipKini=(dateFrom||dateTo)?`${effectiveFrom}|${effectiveTo}`:"";
  const arsipKini=arsip&&arsip.kunci===kunciArsipKini?arsip:null; // status rentang lama tidak ditampilkan
  const arsipData=arsipKini?.data||null;
  const timerData=useMemo(()=>gabungPerId(timerLive,arsipData?.timer||[]),[timerLive,arsipData]);
  const checkpointLogData=useMemo(()=>gabungPerId(cpLive,arsipData?.cp||[]),[cpLive,arsipData]);
  const metaArsip:Map<number,MetaPanelArsip>=useMemo(()=>arsipData?.meta||new Map(),[arsipData]);

  // renhar TAMBAHAN (6 Sep 2026) - `renhar` prop cuma window default (dibagi bareng komponen
  // lain, lihat useRenhar.ts). Kalau admin pilih tanggal DI LUAR window itu, fetch tambahan
  // KHUSUS rentang itu (query terpisah, gak nyentuh state global) - digabung cuma buat
  // perhitungan lokal di halaman ini, lihat effectiveRenhar di bawah.
  const [renharExtra,setRenharExtra]=useState<any[]>([]);
  useEffect(()=>{
    const needsExtra=effectiveFrom<renharWindow.from||effectiveTo>renharWindow.to;
    if(!needsExtra){setRenharExtra([]);return;}
    let cancelled=false;
    renharService.getAll({from:effectiveFrom,to:effectiveTo}).then(rows=>{if(!cancelled)setRenharExtra(rows);});
    return()=>{cancelled=true;};
  },[effectiveFrom,effectiveTo,renharWindow]);
  const effectiveRenhar=useMemo(()=>{
    if(renharExtra.length===0)return renhar;
    const idsInExtra=new Set(renharExtra.map((r:any)=>r.id));
    return[...renharExtra,...renhar.filter((r:any)=>!idsInExtra.has(r.id))];
  },[renhar,renharExtra]);

  // Supabase/PostgREST default-nya cuma balikin maks 1000 baris tanpa .range() - progress_
  // checkpoint_log dan fcs_timer_kerja sudah ribuan baris (tumbuh tiap kali ada yang simpan
  // qty/progress atau mulai/selesai timer di SELURUH pabrik), jadi KPI di halaman ini kemungkinan
  // sudah kepotong diam-diam sebelum fix ini - persis kelas bug renhar/activity_log yang sudah
  // pernah kejadian.
  // dateRange opsional (audit egress 6 Sep 2026) - fcs_timer_kerja & progress_checkpoint_log
  // JUGA terus bertambah tiap ada yang mulai/selesai timer atau simpan progress di SELURUH
  // pabrik, sama kelasnya kayak renhar. Di-scope ke effectiveFrom/effectiveTo (kolom "tanggal"
  // di kedua tabel) - refetch tiap rentang itu berubah (lihat useEffect di bawah).

  // Merge 1 row (bukan refetch SELURUH tabel) tiap ada event realtime (audit egress Agu 2026) -
  // dulu SETIAP timer/checkpoint di seluruh pabrik nge-trigger fetchAllRows() ulang (ribuan baris)
  // buat tiap admin yang buka tab Tracking Pekerja. Row awal tetap full-load sekali di mount.
  const mergeRow=(setter:React.Dispatch<React.SetStateAction<any[]>>,payload:any)=>{
    if(payload.eventType==="DELETE"){
      const oldId=payload.old?.id;
      if(oldId!=null)setter(prev=>prev.filter((r:any)=>r.id!==oldId));
      return;
    }
    const row=payload.new;
    if(!row)return;
    setter(prev=>{
      const exists=prev.some((r:any)=>r.id===row.id);
      return exists?prev.map((r:any)=>r.id===row.id?row:r):[...prev,row];
    });
  };

  // Muat berurutan (4 Des 2026, beban server): checkpoint live -> timer live (tampil) -> arsip (timer -> checkpoint -> meta panel).
  // Galat tampil sbg pesan (dulu diam -> tampak "tidak ada data"). Arsip hanya utk rentang yang DIPILIH (tanpa pilihan tanggal =
  // jendela default 90 hari tanpa arsip, supaya membuka halaman tidak menarik ribuan baris arsip).
  const [ulangMuat,setUlangMuat]=useState(0);
  useEffect(()=>{
    let batal=false;
    if(!tanggalWajar(effectiveFrom)||!tanggalWajar(effectiveTo)||effectiveFrom>effectiveTo)return; // tanggal belum lengkap/terbalik
    const tunda=setTimeout(async()=>{ // (tinjauan) jeda 600 ms: ketikan tanggal bertahap tidak memicu banyak muatan
      try{
        const cp=await muatLiveRentang("progress_checkpoint_log",effectiveFrom,effectiveTo);
        if(batal)return;
        setCpLive(cp);
        const tm=await muatLiveRentang("fcs_timer_kerja",effectiveFrom,effectiveTo);
        if(batal)return;
        setTimerLive(tm);setGalatLive(null);
      }catch(e){
        if(batal)return;
        console.error("[Tracking Pekerja] gagal memuat timer/checkpoint:",e);
        setGalatLive("Gagal memuat data timer/progres: "+pesanGalatTk(e));
        return;
      }
      if(!dateFrom&&!dateTo){setArsip(null);return;}
      const kunci=`${effectiveFrom}|${effectiveTo}`;
      setArsip({kunci,status:"muat",data:null});
      const dibatalkan=(e:unknown)=>(e as {name?:string})?.name==="AbortError";
      try{
        let data:DataArsipTracking;
        try{data=await muatArsipTracking(effectiveFrom,effectiveTo);}
        catch(e){
          // rentang ini masih aktif tapi muatannya terbatalkan (pindah rentang cepat) -> muat ulang SEKALI (bukan diam/macet)
          if(batal||!dibatalkan(e))throw e;
          data=await muatArsipTracking(effectiveFrom,effectiveTo);
        }
        if(!batal)setArsip({kunci,status:"ok",data});
      }catch(e){
        if(batal)return;
        console.error("[Tracking Pekerja] gagal memuat data arsip:",e);
        setArsip({kunci,status:"galat",data:null,pesan:dibatalkan(e)?"muatan terbatalkan, silakan coba lagi":pesanGalatTk(e)});
      }
    },600);
    return()=>{batal=true;clearTimeout(tunda);};
  },[effectiveFrom,effectiveTo,dateFrom,dateTo,ulangMuat]);
  useEffect(()=>{
    const ch=supabase.channel("realtime-checkpoint-log-tracking")
      .on("postgres_changes",{event:"*",schema:"public",table:"progress_checkpoint_log"},(payload:any)=>mergeRow(setCpLive,payload))
      .subscribe();
    const ch2=supabase.channel("realtime-timer-kerja-tracking")
      .on("postgres_changes",{event:"*",schema:"public",table:"fcs_timer_kerja"},(payload:any)=>mergeRow(setTimerLive,payload))
      .subscribe();
    return()=>{supabase.removeChannel(ch);supabase.removeChannel(ch2);};
  },[]);

  const getKpiPerPekerja=(pkrId:number)=>{
    const sesiPekerja=timerData.filter((t:any)=>{
      if(t.pekerja_id!==pkrId)return false;
      if(!t.selesai)return false;
      if(dateFrom&&t.tanggal<dateFrom)return false;
      if(dateTo&&t.tanggal>dateTo)return false;
      return true;
    });
    const totalMenit=sesiPekerja.reduce((s:number,t:any)=>s+Number(t.durasi_menit||0),0);
    const komponenUnik=new Set(sesiPekerja.map((t:any)=>`${t.panel_id}_${t.kode_komponen}_${t.proses}`));
    const jumlahKomponen=komponenUnik.size;
    const rataRataMenit=jumlahKomponen>0?totalMenit/jumlahKomponen:0;
    return{totalMenit,jumlahKomponen,rataRataMenit,jumlahSesi:sesiPekerja.length};
  };

  const operatorDivisi=Object.entries(DIVISI_CONFIG)
    .filter(([k])=>OPERATOR_ROLES.includes(k))
    .map(([k,v]:any)=>({key:k,...v}));

  // Ambil tugas pekerja dari renhar (effectiveRenhar - window default + tambahan kalau admin
  // pilih tanggal di luar window, lihat definisi di atas)
  const getTugasPerPekerja=(pkrId:number)=>{
    return effectiveRenhar.filter((r:any)=>(r.pekerja||[]).includes(pkrId));
  };

  // Filter tugas berdasarkan tanggal
  const filterTugas=(tugas:any[])=>{
    return tugas.filter(t=>{
      if(dateFrom&&t.tanggal<dateFrom) return false;
      if(dateTo&&t.tanggal>dateTo) return false;
      return true;
    });
  };

  // TUGAS PER PEKERJA = pengerja HARIAN (22 Okt 2026, aturan final user - lib/operatorHarian, SAMA dgn Rencana Harian &
  // kartu vista-pekerja): seseorang dihitung mengerjakan komponen X proses P tanggal D bila punya timer di situ (sesi
  // berjalan/selesai); tanpa timer sama sekali -> nama di progress_checkpoint_log tanggal itu. Daftar renhar
  // (pekerja_per_komponen / pekerja lama) = RENCANA, tidak dihitung ("tidak mulai" tidak masuk tugas/hari kerja).
  // Dulu dari pekerja_per_komponen -> nama basi ikut terhitung & pengerja yang kodenya digeser auto-geser hilang.
  // Komponen yang dikerjakan tapi kodenya sudah tidak ada di baris renhar tanggal itu (digeser) tetap dihitung:
  // baris tugas dibentuk dari timer/checkpoint dgn info proyek/panel/WP dari baris renhar panel yang sama.
  const indeksHarian=useMemo(()=>{
    const timer=new Map<string,any[]>();
    for(const t of timerData){const k=`${t.panel_id}|${t.kode_komponen}|${t.proses}|${t.tanggal}`;if(!timer.has(k))timer.set(k,[]);timer.get(k)!.push(t);}
    const cp=new Map<string,any[]>();
    for(const c of checkpointLogData){const k=`${c.panel_id}|${c.kode_komponen}|${c.proses}|${c.tanggal}`;if(!cp.has(k))cp.set(k,[]);cp.get(k)!.push(c);}
    return{timer,cp};
  },[timerData,checkpointLogData]);
  const namaPekerjaById=useMemo(()=>{const m=new Map((pekerja||[]).map((p:any)=>[String(p.id),p.nama]));return(id:any)=>m.get(String(id)) as string|undefined;},[pekerja]);
  const rencanaIdsDari=(t:any,kode:string):number[]=>{
    const ppk=t.pekerja_per_komponen||{};
    if(Object.keys(ppk).length>0){const raw=ppk[kode];return Array.isArray(raw)?raw:(raw&&typeof raw==="object"?Object.values(raw).flat() as number[]:[]);}
    return t.pekerja||[];
  };
  const pengerjaHarian=(panelId:any,kode:string,proses:string,tanggal:string,rencanaIds:number[])=>{
    const k=`${panelId}|${kode}|${proses}|${tanggal}`;
    return daftarOperatorHarian({timer:indeksHarian.timer.get(k)||[],rencanaIds,checkpointNama:namaDariCheckpoint(indeksHarian.cp.get(k)||[]),namaById:namaPekerjaById,tanggal,hariIni:TODAY});
  };
  const semuaTugasHarian=useMemo(()=>{
    // key panel|kode|proses|tanggal -> {tugas, daftar}
    const hasil=new Map<string,{tugas:any;daftar:any}>();
    const metaPanel=new Map<string,any>(); // panel|proses -> baris renhar contoh (proyek/panel/wp)
    const metaKode=new Map<string,any>(); // panel|proses|kode -> baris renhar yang memuat kode
    for(const t of effectiveRenhar){
      const pid=t.panel_id||t.panelId;
      if(!metaPanel.has(`${pid}|${t.proses}`))metaPanel.set(`${pid}|${t.proses}`,t);
      for(const kode of (t.komponen||[])){
        metaKode.set(`${pid}|${t.proses}|${kode}`,t);
        const key=`${pid}|${kode}|${t.proses}|${t.tanggal}`;
        if(hasil.has(key))continue;
        hasil.set(key,{tugas:{...t,_komponenSpesifik:kode},daftar:pengerjaHarian(pid,kode,t.proses,t.tanggal,rencanaIdsDari(t,kode))});
      }
    }
    const tambah=(pid:any,kode:string,proses:string,tanggal:string)=>{
      const key=`${pid}|${kode}|${proses}|${tanggal}`;
      if(hasil.has(key))return;
      let meta=metaKode.get(`${pid}|${proses}|${kode}`)||metaPanel.get(`${pid}|${proses}`);
      if(!meta){ // (4 Des 2026) panel terarsip: renhar-nya dihapus saat arsip -> nama dari snapshot panels_archived, progres tidak dihitung
        const ma=metaArsip.get(Number(pid));
        if(ma){
          const cfgA=ma.tipe?getEffCfg(ma.tipe):null;
          const wpA=cfgA?.wps?.find((w:any)=>(w.items||[]).some((it:any)=>it.kode===kode))?.wp||"-";
          meta={panel_id:Number(pid),panelId:Number(pid),panel:ma.nama||`Panel #${pid}`,proyek:ma.proyek_snapshot||"-",wo_id:ma.wo_id,wp:wpA,_arsip:true,_tipeArsip:ma.tipe};
        }
      }
      if(!meta)return; // panel di luar rentang renhar yang dimuat - tidak bisa diberi nama proyek/panel
      hasil.set(key,{tugas:{...meta,id:null,_dariTimer:true,tanggal,proses,komponen:[kode],_komponenSpesifik:kode},daftar:pengerjaHarian(pid,kode,proses,tanggal,[])});
    };
    for(const t of timerData)tambah(t.panel_id,t.kode_komponen,t.proses,t.tanggal);
    for(const c of checkpointLogData)tambah(c.panel_id,c.kode_komponen,c.proses,c.tanggal);
    return[...hasil.values()];
  },[effectiveRenhar,indeksHarian,namaPekerjaById,metaArsip]);
  const getKomponenIndividualPerPekerja=(pkrId:number)=>{
    const nama=String(namaPekerjaById(pkrId)||"").toUpperCase();
    return semuaTugasHarian.filter(({daftar})=>daftar.pengerja.some((e:any)=>e.id!=null?Number(e.id)===Number(pkrId):(nama!==""&&e.nama.toUpperCase()===nama))).map(({tugas})=>tugas);
  };

  // Progress khusus untuk 1 komponen spesifik (bukan rata-rata semua komponen di task)
  const getProgressKomponenSpesifik=(tugas:any)=>{
    const kode=tugas._komponenSpesifik;
    if(!kode)return getProgressTugas(tugas);
    const panel=woData.flatMap((w:any)=>w.panels||[]).find((p:any)=>
      String(p.id)===String(tugas.panel_id||tugas.panelId)
    );
    if(!panel||!panel.checklist)return 0;
    const cl=panel.checklist[kode];
    if(!cl)return 0;
    return infoProgresTanggal(cl,tugas.proses,tugas.tanggal).pct;
  };
  // Progres komponen PADA tanggal tugas (23 Okt 2026, kasus FS.30 STEL panel #528: SISWOYO/EDI MUKLAS bekerja 22 Okt malam
  // tanpa menyimpan qty, EDI MARWOTO menyelesaikan 23 Okt - dulu baris 22 Okt tampil "Tercapai 100%" karena tanggal tanpa
  // catatan progres memakai progres TERKINI). Sekarang: tanggal tanpa catatan -> progres per tanggal itu (catatan terakhir <=
  // tanggal), ditandai "tanpa catatan progres hari itu" + tanggal catatan berikutnya bila ada. Data lama tanpa catatan
  // tanggal sama sekali -> perilaku lama (progres terkini). Siapa yang dihitung mengerjakan tetap dari timer.
  const infoProgresTanggal=(cl:any,proses:string,tanggal:string):{pct:number;tercatat:boolean;tglBerikut:string|null}=>{
    const byDate=cl?.progressByDate?.[proses]||{};
    const hist:any[]=cl?.history?.[proses]||[];
    if(byDate[tanggal]!==undefined)return{pct:Number(byDate[tanggal])||0,tercatat:true,tglBerikut:null};
    if(hist.some((h:any)=>h?.tanggal===tanggal))return{pct:getProgressAsOfDate(cl,proses,tanggal),tercatat:true,tglBerikut:null};
    const semuaTgl=[...Object.keys(byDate),...hist.map((h:any)=>h?.tanggal).filter(Boolean)];
    if(!semuaTgl.length)return{pct:Number(cl?.progress?.[proses])||0,tercatat:true,tglBerikut:null}; // data lama
    const berikut=semuaTgl.filter((t:string)=>t>tanggal).sort()[0]||null;
    return{pct:getProgressAsOfDate(cl,proses,tanggal),tercatat:false,tglBerikut:berikut};
  };
  const infoProgresTugas=(tugas:any)=>{
    const kode=tugas._komponenSpesifik;
    const panel=woData.flatMap((w:any)=>w.panels||[]).find((p:any)=>String(p.id)===String(tugas.panel_id||tugas.panelId));
    const cl=kode?panel?.checklist?.[kode]:null;
    return cl?infoProgresTanggal(cl,tugas.proses,tugas.tanggal):null;
  };

  // Durasi kerja (menit) untuk 1 komponen spesifik dari fcs_timer_kerja
  const getDurasiKomponenSpesifik=(pkrId:number,tugas:any)=>{
    const kode=tugas._komponenSpesifik;
    if(!kode)return 0;
    const sesi=timerData.filter((tm:any)=>
      tm.pekerja_id===pkrId&&
      String(tm.panel_id)===String(tugas.panel_id||tugas.panelId)&&
      tm.kode_komponen===kode&&
      tm.proses===tugas.proses&&
      tm.tanggal===tugas.tanggal
    );
    return sesi.reduce((s:number,t:any)=>s+Number(t.durasi_menit||0),0);
  };

  // Proses yang operatornya bisa di-assign lebih dari 1 orang bersamaan (lewat "Pilih Operator")
  // dan kontribusinya perlu dibagi rata - pekerja_nama di log bisa berisi beberapa nama digabung
  // koma (misal "Ari Purwanto, Anggun"). Proses lain (POTONG/STEL/WIRING/dll) tetap exact-match lama.
  const PROSES_KONTRIBUSI_DIBAGI=["BENDING","FINISHING","RENDAM","PAINTING","RAKIT","PASANG KOMPONEN","BUSBAR"];
  const namesInEntry=(nama:string)=>(nama||"").split(',').map((s:string)=>s.trim()).filter(Boolean);

  const getKontribusiOperator=(panelId:any,kode:string,proses:string,tanggal:string,operatorNama:string)=>{
    const bagiRata=PROSES_KONTRIBUSI_DIBAGI.includes(proses);
    const cocok=(nama:string)=>bagiRata?namesInEntry(nama).includes(operatorNama):nama===operatorNama;
    const semuaLog=[...checkpointLogData]
      .filter((c:any)=>String(c.panel_id)===String(panelId)&&c.kode_komponen===kode&&c.proses===proses)
      .sort((a:any,b:any)=>String(a.ts).localeCompare(String(b.ts)));
    const entriesOperatorHariIni=semuaLog.filter((c:any)=>cocok(c.pekerja_nama)&&c.tanggal===tanggal);
    if(entriesOperatorHariIni.length===0)return null;
    const afterEntry=entriesOperatorHariIni.reduce((max:any,c:any)=>Number(c.checkpoint)>Number(max.checkpoint)?c:max);
    const afterVal=Number(afterEntry.checkpoint);
    const firstTs=entriesOperatorHariIni[0].ts;
    const priorEntries=semuaLog.filter((c:any)=>String(c.ts).localeCompare(String(firstTs))<0);
    const lastPrior=priorEntries.length>0?priorEntries[priorEntries.length-1]:null;
    const beforeVal=lastPrior?Number(lastPrior.checkpoint):0;
    const beforeOperator=lastPrior?lastPrior.pekerja_nama:null;
    const beforeTanggal=lastPrior?lastPrior.tanggal:null;
    const isHandoff=!!(beforeOperator&&!cocok(beforeOperator)&&beforeVal>0);
    const kontribusiPenuh=Math.max(0,afterVal-beforeVal);
    const jumlahOperatorEntry=bagiRata?(namesInEntry(afterEntry.pekerja_nama).length||1):1;
    const kontribusi=jumlahOperatorEntry>1?Math.round(kontribusiPenuh/jumlahOperatorEntry):kontribusiPenuh;
    return{before:beforeVal,after:afterVal,kontribusi,beforeOperator,beforeTanggal,isHandoff};
  };

  // Hitung progress per tugas dari checklist panel
  const getProgressTugas=(tugas:any)=>{
    const panel=woData.flatMap((w:any)=>w.panels||[]).find((p:any)=>
      String(p.id)===String(tugas.panel_id||tugas.panelId)
    );
    if(!panel||!panel.checklist) return 0;
    const komps=tugas.komponen||[];
    if(!komps.length) return 0;
    const proses=tugas.proses;
    const vals=komps.map((kode:string)=>{
      const cl=panel.checklist[kode];
      if(!cl) return 0;
      // cek progressByDate untuk tanggal tugas
      const byDate=cl.progressByDate?.[proses];
      if(byDate&&byDate[tugas.tanggal]!==undefined) return byDate[tugas.tanggal];
      return cl.progress?.[proses]||0;
    });
    return Math.round(vals.reduce((a:number,b:number)=>a+b,0)/vals.length);
  };

  // Status berdasarkan progress
  const getStatus=(pct:number)=>{
    if(pct>=100) return{label:"Tercapai",color:"#16a34a",bg:"#f0fdf4"};
    if(pct>0) return{label:"On Progress",color:"#f59e0b",bg:"#fffbeb"};
    return{label:"Belum",color:"#94a3b8",bg:"#f8fafc"};
  };

  // Rekap per tanggal untuk pekerja tertentu - berbasis komponen individual
  const getRekapPerTanggal=(pkrId:number)=>{
    const tugas=filterTugas(getKomponenIndividualPerPekerja(pkrId));
    const byDate:{[d:string]:any[]}={};
    tugas.forEach(t=>{
      if(!byDate[t.tanggal]) byDate[t.tanggal]=[];
      byDate[t.tanggal].push(t);
    });
    return Object.entries(byDate).sort((a,b)=>b[0].localeCompare(a[0])).map(([tgl,tasks])=>{
      const progList=tasks.filter(t=>!t._arsip).map(t=>getProgressKomponenSpesifik(t)); // panel terarsip: progres tidak dihitung
      const avgProg=progList.length?Math.round(progList.reduce((a,b)=>a+b,0)/progList.length):0;
      const selesai=progList.filter(p=>p>=100).length;
      return{tanggal:tgl,tasks,avgProg,avgAda:progList.length>0,selesai,total:tasks.length,arsip:tasks.length-progList.length};
    });
  };

  // Stats per pekerja - berbasis komponen individual
  const getStatsPekerja=(pkrId:number)=>{
    const tugas=filterTugas(getKomponenIndividualPerPekerja(pkrId));
    const progList=tugas.filter(t=>!t._arsip).map(t=>getProgressKomponenSpesifik(t)); // panel terarsip: progres tidak dihitung
    const arsipN=tugas.filter(t=>t._arsip).length;
    const selesai=progList.filter(p=>p>=100).length;
    const onProg=progList.filter(p=>p>0&&p<100).length;
    const belum=progList.filter(p=>p===0).length;
    const avg=progList.length?Math.round(progList.reduce((a,b)=>a+b,0)/progList.length):0;
    const hariKerja=new Set(tugas.map(t=>t.tanggal)).size;
    return{total:tugas.length,selesai,onProg,belum,avg,avgAda:progList.length>0,hariKerja,arsip:arsipN};
  };

  // Download PDF per pekerja
  const downloadPDF=(pkrId:number)=>{
    const pkr=pekerja.find(p=>p.id===pkrId);
    if(!pkr) return;
    const dc:any=DIVISI_CONFIG[pkr.divisi]||{};
    const rekap=getRekapPerTanggal(pkrId);
    const stats=getStatsPekerja(pkrId);
    const periodeTxt=dateFrom&&dateTo?dateFrom+' s/d '+dateTo:dateFrom?'Dari '+dateFrom:dateTo?'Sampai '+dateTo:'Semua periode';

    let txt='';
    txt+='═══════════════════════════════════════════════════\n';
    txt+='           LAPORAN KINERJA PEKERJA\n';
    txt+='═══════════════════════════════════════════════════\n\n';
    txt+='Nama    : '+pkr.nama+'\n';
    txt+='Divisi  : '+(dc.label||pkr.divisi)+'\n';
    txt+='Periode : '+periodeTxt+'\n';
    txt+='Dicetak : '+new Date().toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'})+'\n\n';

    txt+='─────────────────────────────────────────────────\n';
    txt+='RINGKASAN\n';
    txt+='─────────────────────────────────────────────────\n';
    txt+='Total Tugas   : '+stats.total+'\n';
    txt+='Tercapai      : '+stats.selesai+'\n';
    txt+='On Progress   : '+stats.onProg+'\n';
    txt+='Belum Mulai   : '+stats.belum+'\n';
    if(stats.arsip)txt+='Panel Arsip   : '+stats.arsip+' (progres tidak dihitung)\n';
    txt+='Avg Progress  : '+(stats.avgAda?stats.avg+'%':'-')+'\n';
    txt+='Hari Kerja    : '+stats.hariKerja+' hari\n\n';

    txt+='─────────────────────────────────────────────────\n';
    txt+='REKAP PER TANGGAL\n';
    txt+='─────────────────────────────────────────────────\n';
    rekap.forEach(r=>{
      txt+='\n📅 '+fmtDate(r.tanggal)+'\n';
      txt+='   Tugas: '+r.total+' | Selesai: '+r.selesai+(r.arsip?' | Arsip: '+r.arsip:'')+' | Avg: '+(r.avgAda?r.avgProg+'%':'-')+'\n';
      r.tasks.forEach((t:any,i:number)=>{
        const pct=t._arsip?null:getProgressTugas(t);
        const st=pct==null?null:getStatus(pct);
        txt+='   '+(i+1)+'. '+t.proyek+' - '+t.panel+'\n';
        txt+='      Proses: '+t.proses+' | WP: '+t.wp+' | Progress: '+(pct==null||!st?'Arsip (panel diarsipkan, progres tidak dihitung)':pct+'% ['+st.label+']')+'\n';
        if(t.komponen?.length){
          const panel=woData.flatMap((w:any)=>w.panels||[]).find((p:any)=>String(p.id)===String(t.panel_id||t.panelId));
          const cfg=panel?getEffCfg(panel.tipe):null;
          const namaKomp=(t.komponen||[]).map((k:string)=>cfg?.wps.flatMap((w:any)=>w.items).find((it:any)=>it.kode===k)?.nama||k).join(', ');
          txt+='      Komponen: '+namaKomp+'\n';
        }
      });
    });
    txt+='\n═══════════════════════════════════════════════════\n';

    const blob=new Blob([txt],{type:'text/plain;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download='Laporan_'+pkr.nama.replace(/\s+/g,'_')+'_'+new Date().toISOString().slice(0,10)+'.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredPekerja=pekerja.filter(p=>
    (filterDiv==="ALL"||p.divisi===filterDiv)&&
    p.nama.toLowerCase().includes(search.toLowerCase())
  );

  const thS:any={background:"#1e2330",color:"#c8d0e8",padding:"7px 10px",fontWeight:600,
    fontSize:10,textAlign:"left",whiteSpace:"nowrap",borderRight:"1px solid #ffffff10",
    textTransform:"uppercase",letterSpacing:.4};

  return(
    <div className="fi">
      <div>
      {galatLive&&<div role="alert" style={{background:"#fef2f2",border:"1px solid #fecaca",color:"#b91c1c",borderRadius:10,padding:"8px 12px",marginBottom:10,fontSize:12,fontWeight:600}}>
        {galatLive} - angka di halaman ini belum lengkap. <button onClick={()=>setUlangMuat(x=>x+1)} style={{background:"none",border:"none",color:"#1d4ed8",fontWeight:700,cursor:"pointer",textDecoration:"underline",fontFamily:"inherit",minHeight:32}}>Coba lagi</button>
      </div>}
      {arsipKini?.status==="galat"&&<div role="alert" style={{background:"#fffbeb",border:"1px solid #fde68a",color:"#92400e",borderRadius:10,padding:"8px 12px",marginBottom:10,fontSize:12,fontWeight:600}}>
        Gagal memuat data panel terarsip ({arsipKini.pesan}) - yang tampil hanya panel aktif. <button onClick={()=>setUlangMuat(x=>x+1)} style={{background:"none",border:"none",color:"#1d4ed8",fontWeight:700,cursor:"pointer",textDecoration:"underline",fontFamily:"inherit",minHeight:32}}>Coba lagi</button>
      </div>}
      </div>
      {/* Filter bar */}
      <div className="vkb-bilah vkb-pk vkb-tp-bar" style={{background:"var(--card-bg,#fff)",borderRadius:10,border:"1px solid var(--border-color,#e2e8f0)",padding:"10px 14px",marginBottom:12,display:"flex",gap:8,flexWrap:"wrap" as const,alignItems:"center"}}>
        <input className="vkb-tp-pil" value={search} onChange={e=>setSearch(e.target.value)} placeholder="🔍 Cari nama pekerja..."
          style={{height:28,padding:"0 10px",border:"1px solid #e2e8f0",borderRadius:7,fontSize:11,background:"var(--input-bg,#f8fafc)",outline:"none",color:"var(--text-primary,#1e293b)",fontFamily:"inherit",width:200}}/>
        <div style={{display:"flex",alignItems:"center",gap:6,fontSize:11,color:"#64748b"}}>
          <span>Dari:</span>
          <input className="vkb-tp-pil" type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)}
            style={{height:28,padding:"0 8px",border:"1px solid #e2e8f0",borderRadius:7,fontSize:11,background:"#f8fafc",outline:"none",fontFamily:"inherit"}}/>
          <span>Sampai:</span>
          <input className="vkb-tp-pil" type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)}
            style={{height:28,padding:"0 8px",border:"1px solid #e2e8f0",borderRadius:7,fontSize:11,background:"#f8fafc",outline:"none",fontFamily:"inherit"}}/>
          {(dateFrom||dateTo)&&arsipKini?.status==="muat"&&<span role="status" style={{fontSize:11,color:"#475569",fontWeight:600}}>memuat arsip…</span>}
          {(dateFrom||dateTo)&&arsipKini?.status==="ok"&&arsipData&&arsipData.timer.length>0&&<span style={{fontSize:11,color:"#475569"}}>+ data panel terarsip ({arsipData.meta.size} panel) <button onClick={()=>{kosongkanCacheArsipTracking();setUlangMuat(x=>x+1);}} style={{background:"none",border:"none",color:"#1d4ed8",cursor:"pointer",textDecoration:"underline",fontSize:11,fontFamily:"inherit",minHeight:28}}>Muat ulang</button></span>}
          {!dateFrom&&!dateTo&&<span style={{fontSize:11,color:"#64748b"}} title="Data panel yang sudah diarsipkan dimuat hanya bila rentang tanggal dipilih (hemat beban server)">Belum termasuk panel terarsip. Pilih tanggal untuk menyertakannya.</span>}
          {(dateFrom||dateTo)&&(
            <button onClick={()=>{setDateFrom("");setDateTo("");}}
              style={{height:28,padding:"0 10px",border:"1px solid #fecaca",background:"#fef2f2",color:"#dc2626",borderRadius:7,fontSize:11,cursor:"pointer",fontFamily:"inherit"}}>
              Reset
            </button>
          )}
        </div>
        <div className="vkb-tp-seg" style={{display:"flex",gap:5,flexWrap:"wrap" as const,marginLeft:"auto"}}>
          <button className={"vkb-tp-segi"+(filterDiv==="ALL"?" vkb-tp-on":"")} onClick={()=>setFilterDiv("ALL")}
            style={{padding:"3px 10px",borderRadius:20,cursor:"pointer",fontSize:10,fontWeight:700,
              border:filterDiv==="ALL"?"1.5px solid #1d4ed8":"1.5px solid #e2e8f0",
              background:filterDiv==="ALL"?"#1d4ed8":"#fff",color:filterDiv==="ALL"?"#fff":"#64748b"}}>
            Semua ({pekerja.length})
          </button>
          {operatorDivisi.map((d:any)=>{
            const cnt=pekerja.filter((p:any)=>p.divisi===d.key).length;
            const isSel=filterDiv===d.key;
            return(
              <button key={d.key} className={"vkb-tp-segi"+(isSel?" vkb-tp-on":"")} onClick={()=>setFilterDiv(isSel?"ALL":d.key)}
                style={{padding:"3px 10px",borderRadius:20,cursor:"pointer",fontSize:10,fontWeight:700,
                  border:isSel?`1.5px solid ${d.color}`:"1.5px solid #e2e8f0",
                  background:isSel?d.color+"18":"#fff",color:isSel?d.color:"#64748b"}}>
                {d.label} ({cnt})
              </button>
            );
          })}
        </div>
      </div>

      {/* Tabel pekerja */}
      <div className="vkb-blok vkb-blok-kartu vkb-tp-tabel" style={{overflowX:"auto" as const,borderRadius:10,border:"1px solid #e2e8f0",marginBottom:12}}>
        <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
          <thead><tr>
            <th style={{...thS,width:40,textAlign:"center" as const}}>No</th>
            <th style={thS}>Nama Pekerja</th>
            <th style={thS}>Divisi</th>
            <th style={{...thS,textAlign:"center" as const}}>Total Tugas</th>
            <th style={{...thS,textAlign:"center" as const}}>Tercapai</th>
            <th style={{...thS,textAlign:"center" as const}}>On Progress</th>
            <th style={{...thS,textAlign:"center" as const}}>Hari Kerja</th>
            <th style={{...thS,minWidth:100}}>Avg Progress</th>
            <th style={{...thS,textAlign:"center" as const}}>⏱ Total Jam{!dateFrom&&!dateTo&&<div className="vkb-tp-bantu" style={{fontSize:9,fontWeight:500,textTransform:"none" as const,letterSpacing:0,whiteSpace:"normal" as const,maxWidth:150,margin:"2px auto 0",color:"#64748b"}}>Belum termasuk panel terarsip. Pilih tanggal untuk menyertakannya.</div>}</th>
            <th style={{...thS,textAlign:"center" as const}}>Aksi</th>
          </tr></thead>
          <tbody>
            {filteredPekerja.length===0?(
              <tr><td colSpan={10} style={{textAlign:"center",padding:"32px",color:"#94a3b8"}}>Tidak ada pekerja ditemukan</td></tr>
            ):filteredPekerja.map((p:any,i:number)=>{
              const dc:any=DIVISI_CONFIG[p.divisi]||{};
              const stats=getStatsPekerja(p.id);
              const kpi=getKpiPerPekerja(p.id);
              const isSel=selPekerja?.id===p.id;
              const rBg=isSel?"#eff6ff":i%2===0?"#fff":"#f8fafc";
              const td:any={padding:"8px 10px",borderBottom:"1px solid #f1f5f9",borderRight:"1px solid #f1f5f9",background:rBg,verticalAlign:"middle"};
              return(
                <tr key={p.id} className={isSel?"vkb-tp-pilih":undefined} style={{cursor:"pointer"}} onClick={()=>setSelPekerja(isSel?null:p)}>
                  <td style={{...td,textAlign:"center" as const,color:"#94a3b8",fontWeight:600}}>{i+1}</td>
                  <td style={{...td,fontWeight:700,color:"#1e293b"}}>
                    <div className="vkb-tp-nama" style={{display:"flex",alignItems:"center",gap:8}}>
                      <div className="vkb-tp-av" style={{width:26,height:26,borderRadius:7,background:dc.bg||"#f1f5f9",display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:800,color:dc.color||"#64748b",flexShrink:0}}>
                        {p.nama?.slice(0,2).toUpperCase()}
                      </div>
                      {p.nama}
                    </div>
                  </td>
                  <td style={td}>
                    <span style={{background:dc.bg,color:dc.color,border:`1px solid ${dc.color}30`,borderRadius:20,padding:"2px 8px",fontSize:10,fontWeight:700}}>
                      {dc.icon} {dc.label}
                    </span>
                  </td>
                  <td style={{...td,textAlign:"center" as const,fontWeight:700,color:"#1e293b"}}>{stats.total}</td>
                  <td style={{...td,textAlign:"center" as const}}>
                    <span style={{color:"#16a34a",fontWeight:700}}>{stats.selesai}</span>
                  </td>
                  <td style={{...td,textAlign:"center" as const}}>
                    <span style={{color:"#f59e0b",fontWeight:700}}>{stats.onProg}</span>
                  </td>
                  <td style={{...td,textAlign:"center" as const,color:"#64748b"}}>{stats.hariKerja}</td>
                  <td style={td}>
                    <div style={{display:"flex",alignItems:"center",gap:6}}>
                      <div className="vkb-tp-trek" style={{flex:1,height:5,background:"#e2e8f0",borderRadius:99,overflow:"hidden",minWidth:60}}>
                        <div className="vkb-tp-isi" style={{width:stats.avg+"%",height:"100%",background:stats.avg>=75?"#16a34a":stats.avg>=50?"#f59e0b":"#dc2626",borderRadius:99}}/>
                      </div>
                      <span style={{fontSize:11,fontWeight:700,color:!stats.avgAda?"#64748b":stats.avg>=75?"#16a34a":stats.avg>=50?"#f59e0b":"#dc2626",minWidth:32}}>{stats.avgAda?stats.avg+"%":"-"}</span>
                    </div>
                  </td>
                  <td style={{...td,textAlign:"center" as const}}>
                    {kpi.totalMenit>0?(
                      <div>
                        <div style={{fontWeight:700,color:"#1e293b"}}>{Math.floor(kpi.totalMenit/60)}j {Math.round(kpi.totalMenit%60)}m</div>
                        <div className="vkb-tp-bantu" style={{fontSize:9,color:"#94a3b8"}}>{kpi.jumlahKomponen} komp · avg {Math.round(kpi.rataRataMenit)}m</div>
                      </div>
                    ):(
                      <span style={{color:"#cbd5e1"}}>—</span>
                    )}
                  </td>
                  <td style={{...td,textAlign:"center" as const}} onClick={e=>e.stopPropagation()}>
                    <button className="vkb-tp-pdf" onClick={()=>downloadPDF(p.id)}
                      style={{background:"#eff6ff",border:"1px solid #bfdbfe",borderRadius:6,padding:"4px 8px",cursor:"pointer",fontSize:11,color:"#1d4ed8",fontWeight:600}}>
                      📄 PDF
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Detail pekerja yang dipilih */}
      {selPekerja&&(()=>{
        const dc:any=DIVISI_CONFIG[selPekerja.divisi]||{};
        const stats=getStatsPekerja(selPekerja.id);
        const rekap=getRekapPerTanggal(selPekerja.id);
        return(
          <div className="vkb-kartu vkb-pk" style={{background:"#fff",borderRadius:12,border:"1.5px solid #bfdbfe",overflow:"hidden"}}>
            {/* Header pekerja */}
            <div style={{background:"linear-gradient(135deg,#1e3a8a,#2563eb)",padding:"14px 18px",display:"flex",alignItems:"center",gap:12,justifyContent:"space-between",flexWrap:"wrap" as const}}>
              <div style={{display:"flex",alignItems:"center",gap:12}}>
                <div style={{width:40,height:40,borderRadius:10,background:"rgba(255,255,255,.2)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,fontWeight:800,color:"#fff"}}>
                  {selPekerja.nama?.slice(0,2).toUpperCase()}
                </div>
                <div>
                  <div style={{fontWeight:800,fontSize:15,color:"#fff"}}>{selPekerja.nama}</div>
                  <span style={{background:"rgba(255,255,255,.2)",color:"#fff",borderRadius:20,padding:"2px 10px",fontSize:10,fontWeight:600}}>
                    {dc.icon} {dc.label}
                  </span>
                </div>
              </div>
              <div style={{display:"flex",gap:16,flexWrap:"wrap" as const,alignItems:"center"}}>
                {[
                  {l:"Total Tugas",v:stats.total,c:"#fff"},
                  {l:"Tercapai",v:stats.selesai,c:"#86efac"},
                  {l:"On Progress",v:stats.onProg,c:"#fde68a"},
                  {l:"Hari Kerja",v:stats.hariKerja,c:"#bfdbfe"},
                  {l:"Avg %",v:stats.avgAda?stats.avg+"%":"-",c:"#fff"},
                ].map((s,i)=>(
                  <div key={i} style={{textAlign:"center" as const}}>
                    <div style={{fontSize:20,fontWeight:800,color:s.c}}>{s.v}</div>
                    <div style={{fontSize:9,color:"rgba(255,255,255,.7)",fontWeight:600,textTransform:"uppercase" as const,letterSpacing:.3}}>{s.l}</div>
                  </div>
                ))}
                {(()=>{
                  const allKontribusi=rekap.flatMap((r:any)=>r.tasks.map((t:any)=>{
                    const kode=t._komponenSpesifik;
                    if(!kode||t._arsip)return null; // panel terarsip: kontribusi tidak dihitung (sama dgn sel "Arsip")
                    return getKontribusiOperator(t.panel_id||t.panelId,kode,t.proses,r.tanggal,selPekerja.nama);
                  })).filter(Boolean);
                  const totalKontribusi=allKontribusi.reduce((s:number,k:any)=>s+k.kontribusi,0);
                  const rataKontribusi=allKontribusi.length>0?Math.round(totalKontribusi/allKontribusi.length):0;
                  const jumlahLanjutan=allKontribusi.filter((k:any)=>k.isHandoff).length;
                  return(
                    <>
                      <div style={{width:1,alignSelf:"stretch",background:"rgba(255,255,255,.25)"}}/>
                      {[
                        {l:"Total Kontribusi",v:totalKontribusi+"%",c:"#a7f3d0"},
                        {l:"Rata2 Kontribusi",v:rataKontribusi+"%",c:"#a7f3d0"},
                        {l:"Lanjutan Orang Lain",v:jumlahLanjutan,c:"#fbcfe8"},
                      ].map((s,i)=>(
                        <div key={"kpi-"+i} style={{textAlign:"center" as const}}>
                          <div style={{fontSize:20,fontWeight:800,color:s.c}}>{s.v}</div>
                          <div style={{fontSize:9,color:"rgba(255,255,255,.7)",fontWeight:600,textTransform:"uppercase" as const,letterSpacing:.3}}>{s.l}</div>
                        </div>
                      ))}
                    </>
                  );
                })()}
              </div>
              <button onClick={()=>setSelPekerja(null)}
                style={{background:"rgba(255,255,255,.2)",border:"none",borderRadius:8,padding:"6px 12px",cursor:"pointer",color:"#fff",fontSize:12,fontWeight:600}}>
                ✕ Tutup
              </button>
            </div>

            {/* Rekap per tanggal */}
            <div style={{padding:"14px 18px"}}>
              {rekap.length===0?(
                <div style={{textAlign:"center",padding:"32px",color:"#94a3b8",fontSize:13}}>
                  Belum ada data tugas{dateFrom||dateTo?" pada periode ini":""}
                </div>
              ):rekap.map((r:any)=>(
                <div key={r.tanggal} style={{marginBottom:16}}>
                  {/* Header tanggal */}
                  <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:8,padding:"6px 12px",background:"#f8fafc",borderRadius:8,border:"1px solid #e2e8f0"}}>
                    <span style={{fontWeight:700,fontSize:12,color:"#1e293b"}}>📅 {fmtDate(r.tanggal)}</span>
                    <span style={{fontSize:11,color:"#64748b"}}>{r.total} tugas</span>
                    <span style={{fontSize:11,color:"#16a34a",fontWeight:600}}>✓ {r.selesai} selesai</span>
                    <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:6}}>
                      <div style={{width:80,height:4,background:"#e2e8f0",borderRadius:99,overflow:"hidden"}}>
                        <div style={{width:r.avgProg+"%",height:"100%",background:r.avgProg>=75?"#16a34a":r.avgProg>=50?"#f59e0b":"#dc2626",borderRadius:99}}/>
                      </div>
                      <span style={{fontSize:11,fontWeight:700,color:!r.avgAda?"#64748b":r.avgProg>=75?"#16a34a":r.avgProg>=50?"#f59e0b":"#dc2626"}}>{r.avgAda?r.avgProg+"%":"-"}</span>
                    </div>
                  </div>

                  {/* Detail tugas per tanggal */}
                  <div className="vkb-blok" style={{overflowX:"auto" as const,borderRadius:8,border:"1px solid #e2e8f0"}}>
                    <table style={{width:"100%",borderCollapse:"collapse",fontSize:9}}>
                      <thead><tr>
                        {["No","Proyek","Panel","Proses","WP","Komponen","Durasi","Progress","Status","Hapus"].map(h=>(
                          <th key={h} style={{background:"#f1f5f9",color:"#64748b",padding:"6px 8px",fontWeight:600,fontSize:9.5,textAlign:"left" as const,whiteSpace:"nowrap" as const,borderRight:"1px solid #e2e8f0",textTransform:"uppercase" as const,letterSpacing:.3}}>{h}</th>
                        ))}
                      </tr></thead>
                      <tbody>
                        {r.tasks.map((t:any,ti:number)=>{
                          const pct=getProgressKomponenSpesifik(t);
                          const st=getStatus(pct);
                          const panelData=woData.flatMap((w:any)=>w.panels||[]).find((p:any)=>String(p.id)===String(t.panel_id||t.panelId));
                          const cfg=panelData?getEffCfg(panelData.tipe):t._tipeArsip?getEffCfg(t._tipeArsip):null;
                          const pc=PROSES_COLOR[t.proses]||"#64748b";
                          const wc=WP_COLOR[t.wp]||"#64748b";
                          const rBg2=ti%2===0?"#fff":"#f8fafc";
                          const td2:any={padding:"6px 8px",borderBottom:"1px solid #f5f7fa",borderRight:"1px solid #f5f7fa",background:rBg2,verticalAlign:"middle"};
                          const kode=t._komponenSpesifik;
                          const namaKomp=cfg?.wps.flatMap((w:any)=>w.items).find((it:any)=>it.kode===kode)?.nama||kode;
                          const durasiMenit=getDurasiKomponenSpesifik(selPekerja.id,t);
                          const durasiLabel=durasiMenit>0?(Math.floor(durasiMenit/60)>0?`${Math.floor(durasiMenit/60)}j ${Math.round(durasiMenit%60)}m`:durasiMenit>=1?`${Math.round(durasiMenit)}m`:`${Math.round(durasiMenit*60)}d`):"—";
                          return(
                            <tr key={(t.id||ti)+"-"+kode}>
                              <td style={{...td2,color:"#94a3b8",fontWeight:600,textAlign:"center" as const}}>{ti+1}</td>
                              <td style={{...td2,fontWeight:600,color:"#475569"}}>{t.proyek}</td>
                              <td style={{...td2,fontWeight:600,color:"#1e293b"}}>{t.panel}</td>
                              <td style={td2}><span style={{background:pc+"18",color:pc,border:`1px solid ${pc}33`,borderRadius:6,padding:"1px 7px",fontSize:10,fontWeight:700}}>{t.proses}</span></td>
                              <td style={td2}><span style={{background:wc,color:"#fff",borderRadius:5,padding:"1px 7px",fontSize:10,fontWeight:700}}>{t.wp}</span></td>
                              <td style={td2}>
                                <span style={{background:"#f1f5f9",borderRadius:4,padding:"1px 6px",fontSize:9.5,color:"#475569",fontWeight:600}}>{namaKomp}</span>
                              </td>
                              <td style={{...td2,textAlign:"center" as const,fontWeight:700,color:durasiMenit>0?"#1d4ed8":"#cbd5e1"}}>{durasiLabel}</td>
                              <td style={td2}>
                                {t._arsip?<span title="Panel sudah diarsipkan - progres tidak dihitung" style={{background:"#f1f5f9",color:"#475569",border:"1px solid #cbd5e1",borderRadius:6,padding:"1px 7px",fontSize:10,fontWeight:700}}>Arsip</span>:(()=>{
                                  const kontrib=getKontribusiOperator(t.panel_id||t.panelId,kode,t.proses,r.tanggal,selPekerja.nama);
                                  if(!kontrib){
                                    return(
                                      <div style={{display:"flex",alignItems:"center",gap:5}}>
                                        <div style={{width:50,height:4,background:"#e2e8f0",borderRadius:99,overflow:"hidden"}}>
                                          <div style={{width:pct+"%",height:"100%",background:pct>=100?"#16a34a":pct>0?"#f59e0b":"#e2e8f0",borderRadius:99}}/>
                                        </div>
                                        <span style={{fontSize:10,fontWeight:700,color:pct>=100?"#16a34a":pct>0?"#f59e0b":"#94a3b8"}}>{pct}%</span>
                                      </div>
                                    );
                                  }
                                  const{before,after,kontribusi,beforeOperator,beforeTanggal,isHandoff}=kontrib;
                                  const sisaBelum=Math.max(0,100-after);
                                  return(
                                    <div>
                                      <div style={{display:"flex",alignItems:"center",gap:5}}>
                                        <div style={{width:50,height:5,background:"#e2e8f0",borderRadius:99,overflow:"hidden",display:"flex"}}>
                                          {before>0&&(
                                            <div style={{width:before+"%",height:"100%",background:"#93c5fd"}}/>
                                          )}
                                          <div style={{width:(after-before)+"%",height:"100%",background:"#16a34a"}}/>
                                          {sisaBelum>0&&(
                                            <div style={{width:sisaBelum+"%",height:"100%",background:"#f87171"}}/>
                                          )}
                                        </div>
                                        <span style={{fontSize:10,fontWeight:700,color:"#16a34a"}}>{kontribusi}%</span>
                                      </div>
                                      {isHandoff&&(
                                        <div style={{fontSize:8,color:"#2563eb",marginTop:2,whiteSpace:"nowrap" as const}}>
                                          ↳ lanjutin {beforeOperator} ({fmtDate(beforeTanggal)})
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>
                              <td style={td2}>
                                {t._arsip?<span style={{fontSize:9.5,color:"#64748b"}}>panel diarsipkan</span>:(()=>{
                                  const ip=infoProgresTugas(t);
                                  if(ip&&!ip.tercatat&&ip.pct<100)return(<span title="Hari itu ada timer, tapi progres/qty komponen tidak disimpan pada tanggal ini" style={{display:"inline-flex",flexDirection:"column",gap:1}}>
                                    <span style={{background:"#fffbeb",color:"#b45309",border:"1px solid #f59e0b30",borderRadius:20,padding:"2px 8px",fontSize:9.5,fontWeight:700,whiteSpace:"nowrap" as const}}>Belum selesai</span>
                                    <span style={{fontSize:8.5,color:"#94a3b8"}}>tanpa catatan progres hari itu{ip.tglBerikut?` · progres tercatat ${fmtDate(ip.tglBerikut)}`:""}</span>
                                  </span>);
                                  return(<span style={{background:st.bg,color:st.color,border:`1px solid ${st.color}30`,borderRadius:20,padding:"2px 8px",fontSize:9.5,fontWeight:700}}>
                                    {st.label}
                                  </span>);
                                })()}
                              </td>
                              <td style={{...td2,textAlign:"center" as const}}>
                                {t.id!=null?<button onClick={()=>setDelId(t)}
                                  style={{background:"#fef2f2",border:"1px solid #fecaca",borderRadius:5,padding:"3px 7px",cursor:"pointer",fontSize:10,color:"#dc2626"}}>
                                  🗑
                                </button>:t._arsip?<span title="Panel sudah diarsipkan - rencana hariannya dihapus saat arsip" style={{fontSize:9,color:"#64748b"}}>arsip</span>:<span title="Dikerjakan (ada timer/simpan progres) tapi komponen ini sudah tidak ada di rencana harian tanggal itu - tidak ada baris rencana untuk dihapus" style={{fontSize:9,color:"#94a3b8"}}>dari timer</span>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Modal hapus */}
      {delId&&(
        <Modal title="Hapus Tugas?" onClose={()=>setDelId(null)} width={380}>
          <div style={{fontSize:13,color:"#475569",marginBottom:8}}>
            Tugas berikut akan dihapus dari rencana harian:
          </div>
          <div style={{background:"#f8fafc",borderRadius:8,padding:"10px 12px",marginBottom:20,fontSize:12}}>
            <div style={{fontWeight:700,color:"#1e293b",marginBottom:4}}>{delId.proyek} — {delId.panel}</div>
            <div style={{color:"#64748b"}}>{delId.proses} · {delId.wp} · {fmtDate(delId.tanggal)}</div>
          </div>
          <div style={{display:"flex",gap:10,justifyContent:"flex-end"}}>
            <Btn outline color="#64748b" onClick={()=>setDelId(null)}>Batal</Btn>
            <Btn color="#dc2626" onClick={async()=>{
              if(removeRenhar) await removeRenhar(delId.id);
              if(setRenhar) setRenhar((prev:any[])=>prev.filter((r:any)=>r.id!==delId.id));
              setDelId(null);
            }}>Hapus</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
