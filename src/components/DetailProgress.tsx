import { useState, useMemo, useEffect, useRef } from 'react'
import { PANEL_TYPES, PROSES_COLOR, WP_COLOR, ALL_PROSES } from '../constants/panelTypes'
import { getBestProgress, isKomponenRelevant, getPanelBusbarKomponen, getPanelBusbarKomponenMentah, isProsesApplicableForPanel, getBusbarKomponen, getBusbarProgress, calcPanelProgressCcpAware, panelOverallCcpAware, getCcpAwareValue, statusPenandaPanel, prosesBerlakuUntukTipe } from '../lib/panelHelpers'
import { useVersiDikecualikan } from '../hooks/useVersiDikecualikan'
import { useCcpMap } from '../lib/componentProcessProgress'
import { ringkasPerTanggal, formatOperator, fmtTanggalPendek } from '../lib/operatorProgres'
import { BUSBAR_TAHAP_LABEL } from '../lib/panelHelpers'
import { prosesDikecualikan, busbarSemuaDitandai, kodeBertandaSendiri, statusTandaGlobal, semuaKodeRelevanDitandai, KODE_SELURUH_PROSES, PROSES_BOLEH_SEMUA } from '../lib/kodeDikecualikan'
import { fiturTidakDiperlukanAktif, bolehTandaiTidakDiperlukan, bolehTandaiSemuaProses, sasaranDidukung, labelStatus, rilisKeHp, dampakTandaWiring, PROSES_WIRING, type Banner, type ModeAlur, type Sasaran } from '../lib/tandaKomponen'
import { muatKodeDikecualikanTerurut } from '../lib/muatKodeDikecualikan'
import { DialogTandaKomponen, BannerTanda, type InfoTambahan } from './DialogTandaKomponen'
import { supabase } from '../lib/supabase'
import { hariKerjaWib } from '../lib/tanggalWib'
import { mintaMuatOperator, useOperatorPanel, timerOperator, ringkasRiwayat, namaOperatorEntri } from '../lib/operatorPanelLoader'
import { isDelayed, isUrgent, daysUntil } from '../lib/dateHelpers'
import { useKoreksiProgres, PROSES_BISA_DIKOREKSI, PROSES_KOREKSI_PERSEN } from './ModalKoreksiProgres'

// PERFORMA (4 Okt 2026): style & ProsesPctCell dipindah ke luar komponen - dulu didefinisikan
// DI DALAM render, React menganggap ProsesPctCell tipe komponen BARU tiap render sehingga semua
// sel progress (+ tooltip histori) dibongkar-pasang ulang. Isi/tampilan tidak berubah.
const thS={background:"#1e3a8a",color:"#fff",fontWeight:600,padding:"7px 10px",
  textAlign:"center" as const,fontSize:9,textTransform:"uppercase" as const,
  letterSpacing:.3,borderBottom:"1px solid #ffffff18",whiteSpace:"nowrap" as const,
  borderRight:"1px solid rgba(255,255,255,.1)"};
const thSL={...thS,textAlign:"left" as const};
const tdS={padding:"6px 10px",borderBottom:"1px solid #f5f7fa",
  color:"#374151",verticalAlign:"middle" as const,fontSize:11,
  borderRight:"1px solid #f5f7fa",textAlign:"center" as const};
const tdSL={...tdS,textAlign:"left" as const};
// (A2.1) REDUP tanpa opacity (opacity ikut meredupkan tombol/label -> kontras < 3:1). Latar abu + teks abu tua: teks #475569 di
// #f1f5f9 ~7:1 (>= 4.5:1). Bar progres abu (dekoratif). Latar tabel ini warna tetap (terang) di kedua tema, jadi bukan var(--...).
const WARNA_REDUP={bg:"#f1f5f9",teks:"#475569",bar:"#94a3b8"};

// PERFORMA (7 Okt 2026): tooltip histori dulu SELALU dirender (tersembunyi opacity/visibility) di
// tiap sel ber-histori - 24.430 dari 62.592 elemen halaman ini (3.135 tooltip). Sekarang isinya baru
// dibuat saat kursor masuk sel (hover); CSS .hist-cell:hover tetap yang menampilkan - tampilan sama.
// Nama operator per baris riwayat (12 Okt 2026) - komponen terpisah supaya hook data operator hanya hidup
// selama tooltip tampil (hover); datanya dimuat 1x per panel saat hover pertama, di-cache.
// (4 Nov 2026) nama PER ENTRI: checkpoint terdekat <=2 menit dari ts entri (lib/operatorPanelLoader namaOperatorEntri).
const NamaRiwayat=({panelId,kode,proses,entri}:{panelId:any,kode:string,proses:string,entri:any})=>{
  const d=useOperatorPanel(panelId);
  const nama=namaOperatorEntri(d,panelId,kode,proses,entri);
  return <span style={{color:nama==="tanpa catatan operator"?"#94a3b8":"#e2e8f0",fontStyle:nama==="tanpa catatan operator"?"italic" as const:undefined}}>{nama}</span>;
};
// Riwayat pengerjaan BUSBAR per tanggal (WIB jam mulai, terbaru di atas, maks 6) + tahap + operator + menit,
// lalu Total (12 Okt 2026) - helper bersama lib/operatorProgres (sama dgn tooltip Raw per WP/Rencana/Task Monitoring).
const OperatorBusbar=({panelId,kode}:{panelId:any,kode:string})=>{
  const d=useOperatorPanel(panelId);
  if(!d||d.status!=="siap") return <div style={{color:"#94a3b8",marginTop:4}}>Operator: {d?.status==="gagal"?"(gagal memuat)":"…"}</div>;
  const r=ringkasPerTanggal(timerOperator(d,panelId,kode,"BUSBAR"),d.nama,true);
  if(r.baris.length===0) return <div style={{color:"#94a3b8",marginTop:4}}>Operator: —</div>;
  const mnt=(m:number)=>m<=0?"0 mnt":m<1?"<1 mnt":Math.round(m)+" mnt";
  return(
    <div style={{marginTop:5,borderTop:"1px solid #334155",paddingTop:4}}>
      {r.baris.map((b,i)=>(
        <div key={i} style={{display:"flex",gap:8,padding:"1px 0"}}>
          <span style={{color:"#94a3b8",minWidth:40}}>{fmtTanggalPendek(b.tanggal)}</span>
          {b.tahap&&<span style={{color:"#67e8f9",minWidth:62}}>{BUSBAR_TAHAP_LABEL[b.tahap]||b.tahap}</span>}
          <span style={{color:"#e2e8f0",flex:1}}>{formatOperator(b.ringkas)}</span>
        </div>
      ))}
      {r.sisaTanggal>0&&<div style={{color:"#94a3b8",fontStyle:"italic" as const}}>+{r.sisaTanggal} tanggal lagi</div>}
      <div style={{display:"flex",justifyContent:"space-between",gap:8,borderTop:"1px solid #334155",marginTop:3,paddingTop:3}}>
        <span style={{color:"#94a3b8"}}>Total</span>
        <span style={{color:"#fbbf24",fontWeight:700}}>{mnt(r.total.menit)}{r.total.basi?` (${r.total.basi} timer tidak ditutup)`:""}</span>
      </div>
    </div>
  );
};
// onKoreksi (22 Okt 2026): ikon ✎ koreksi progres - hanya dikirim utk Admin Produksi & proses yang bisa dikoreksi.
// redup (A2): kolom proses bertanda "tidak diperlukan" (hanya saat flag fitur menyala) - nilai tetap tampil, diredupkan, tanpa koreksi.
// aksi (A3b): tanda per komponen WIRING (label status + Batalkan / tombol ⊘) - DI BAWAH angka, tidak menutupinya.
const ProsesPctCell=({pct,proses,cl,nama,panelId,kode,onKoreksi,redup,aksi}:{pct:number|undefined,proses:string,cl?:any,nama?:string,panelId?:any,kode?:string,onKoreksi?:()=>void,redup?:boolean,aksi?:React.ReactNode})=>{
  const[hover,setHover]=useState(false);
  if(pct===undefined||pct===null) return <td style={redup?{...tdS,color:WARNA_REDUP.bar,fontSize:9,background:WARNA_REDUP.bg}:{...tdS,color:"#e2e8f0",fontSize:9}}>—</td>;
  const color=redup?WARNA_REDUP.bar:((PROSES_COLOR as any)[proses]||"#94a3b8");
  const isDone=pct===100;
  const history=cl?.history?.[proses]||[];
  const pctFinal=pct!==undefined&&pct!==null?pct:getBestProgress(cl,proses);
  return(
    <td style={redup?{...tdS,background:WARNA_REDUP.bg}:tdS} className="hist-cell" onMouseEnter={history.length>0?()=>{setHover(true);if(panelId!=null&&kode)mintaMuatOperator(panelId);}:undefined} onMouseLeave={hover?()=>setHover(false):undefined}>
      <div style={{display:"flex",flexDirection:"column" as const,alignItems:"center",gap:2,position:"relative" as const}}>
        <div style={{width:44,height:3,background:"#e2e8f0",borderRadius:99,overflow:"hidden"}}>
          <div style={{width:pct+"%",height:"100%",background:redup?WARNA_REDUP.bar:isDone?"#16a34a":color,borderRadius:99}}/>
        </div>
        <span style={{fontSize:9,fontWeight:700,color:redup?WARNA_REDUP.teks:isDone?"#16a34a":pct>0?color:"#94a3b8"}}>{pct}%{onKoreksi&&<button onClick={(e)=>{e.stopPropagation();onKoreksi();}} title="Koreksi progres (Admin Produksi)" style={{marginLeft:3,border:"none",background:"none",cursor:"pointer",fontSize:9,color:"#b45309",padding:0}}>✎</button>}</span>
        {aksi?<div style={{display:"flex",alignItems:"center",justifyContent:"center",flexWrap:"wrap" as const,gap:2}}>{aksi}</div>:null}
        {hover&&history.length>0&&(
          <div className="hist-tooltip" style={{
            opacity:0,visibility:"hidden" as const,
            position:"absolute" as const,bottom:"100%",left:"50%",
            transform:"translateX(-50%)",
            background:"#1e293b",color:"#f1f5f9",
            borderRadius:8,padding:"8px 12px",
            fontSize:10,whiteSpace:"nowrap" as const,
            zIndex:999,marginBottom:6,
            boxShadow:"0 4px 16px #00000030",
            transition:"opacity .15s",
            minWidth:180,
          }}>

            {/* (4 Nov 2026, keputusan user) hanya entri yang nilainya BERUBAH; simpan ulang tanpa perubahan = 1 keterangan */}
            {(()=>{const r=ringkasRiwayat(history);return(<>{r.baris.map((h:any,hi:number)=>(
              <div key={hi} style={{display:"flex",justifyContent:"space-between",gap:12,padding:"2px 0",borderBottom:hi<r.baris.length-1||r.ulang>0?"1px solid #334155":"none"}}>
                <span style={{color:"#94a3b8"}}>📅 {new Date(h.tanggal).toLocaleDateString("id-ID",{day:"numeric",month:"short",year:"numeric"})}</span>
                <span style={{color:"#fbbf24"}}>{h.shift!=null&&h.shift!==""?`Shift ${h.shift}`:""}</span>
                <span style={{color:h.pct>=100?"#4ade80":h.pct>0?"#fb923c":"#94a3b8",fontWeight:700}}>{h.pct}%</span>
                {panelId!=null&&kode&&<NamaRiwayat panelId={panelId} kode={kode} proses={proses} entri={h}/>}
              </div>
            ))}{r.ulang>0&&<div style={{color:"#94a3b8",fontStyle:"italic" as const,paddingTop:3}}>disimpan ulang {r.ulang} kali tanpa perubahan</div>}</>);})()}
            <div style={{position:"absolute" as const,bottom:-5,left:"50%",transform:"translateX(-50%)",width:0,height:0,borderLeft:"5px solid transparent",borderRight:"5px solid transparent",borderTop:"5px solid #1e293b"}}/>
          </div>
        )}
      </div>
    </td>
  );
};

// PERFORMA (7 Okt 2026): kartu panel dibangun saat MENDEKATI layar (IntersectionObserver, jarak
// 1500px), sebelumnya cuma kotak kosong setinggi perkiraan kartu aslinya supaya posisi scroll tidak
// melompat. Sekali dibangun, kartu tetap ada (tidak dibongkar lagi). 4 kartu teratas langsung dibangun.
// Dulu 64 kartu (±62 ribu elemen) dibangun sekaligus saat halaman dibuka -> layar beku ±1 detik.
const KartuMalas=({langsung,tinggiPerkiraan,children}:{langsung:boolean,tinggiPerkiraan:number,children:()=>React.ReactNode})=>{
  const[tampil,setTampil]=useState(langsung);
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(tampil||!ref.current)return;
    if(typeof IntersectionObserver==="undefined"){setTampil(true);return;}
    const ob=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){setTampil(true);ob.disconnect();}},{rootMargin:"1500px 0px"});
    ob.observe(ref.current);
    return()=>ob.disconnect();
  },[tampil]);
  if(tampil)return <>{children()}</>;
  return <div ref={ref} className="vkb-kartu vkb-pk" style={{height:tinggiPerkiraan,borderRadius:8,border:"1px solid var(--border-color,#eaecf0)",background:"var(--card-bg,#fff)"}}/>;
};

export function DetailProgress({woData,rawData,livePanelTypes,user,renhar,pekerja}:{woData:any[],rawData:any[],livePanelTypes?:any,user?:any,renhar?:unknown[],pekerja?:unknown[]}){
  const koreksi=useKoreksiProgres(user);
  // MENU "TIDAK DIPERLUKAN" (A2, 28 Des 2026) - flag build VITE_FITUR_TIDAK_DIPERLUKAN='1' (default MATI). Flag mati = halaman identik
  // dgn sebelumnya. Flag nyala: proses/kode bertanda tampil REDUP (bukan disembunyikan); titik masuk tandai/batal hanya divisi 'admin'.
  // Penghitungan progres TIDAK diubah (sisi baca A1). renhar & pekerja = data yang sudah dimuat App (tanpa query baru).
  const fiturTanda=fiturTidakDiperlukanAktif();
  const bisaTandai=bolehTandaiTidakDiperlukan(user,fiturTanda);
  // (T3) flag kedua VITE_FITUR_TANDA_SEMUA_PROSES: proses mekanik per kode ikut jadi sasaran (default mati = sama dgn sebelum T3)
  const tandaSemuaProses=bolehTandaiSemuaProses(user,fiturTanda);
  const [dialogTanda,setDialogTanda]=useState<{key:number,mode:ModeAlur,sasaran:Sasaran,statusAktif:string|null,info:InfoTambahan}|null>(null);
  const [bannerTanda,setBannerTanda]=useState<Banner|null>(null);
  const urutanDialogTanda=useRef(0); // key dialog baru tiap dibuka (alur bersih)
  const getEffCfg=(tipe:string)=>(livePanelTypes?.[tipe]?.wps?.length>0)?livePanelTypes[tipe]:(PANEL_TYPES as any)[tipe];
  const [search,setSearch]=useState("");
  const [woFilter,setWoFilter]=useState("semua");
  const [panelFilter,setPanelFilter]=useState("semua");
  const [statusFilter,setStatusFilter]=useState<string[]>([]);

  const PROSES_LIST=ALL_PROSES;

  // FASE 7 (21 Sep 2026) - baca component_process_progress. ccp menang kalau barisnya ADA,
  // checklist tetap fallback. useCcpMap (lib/componentProcessProgress.ts, AUDIT 21 Sep 2026) -
  // fetch+subscribe REALTIME, bukan fetch sekali - halaman ini tetap mounted (display:none) lama
  // setelah dikunjungi (App.tsx `visitedTabs`), tanpa realtime angkanya basi begitu operator
  // nulis progress baru sementara halaman ini udah kebuka.
  const panelIds=[...new Set(woData.flatMap(wo=>(wo.panels||[]).map((p:any)=>p.id)))];
  const ccpMap=useCcpMap(panelIds);
  // Aturan ccp-vs-checklist lewat getCcpAwareValue (panelHelpers.ts, satu sumber logika).
  const ccpAwarePct=(panelId:number,kode:string,proses:string,fallback:number):number=>getCcpAwareValue(ccpMap,panelId,kode,proses,fallback);

  // PERFORMA (4 Okt 2026): dulu dihitung ulang tiap render, plus panelOverallCcpAware dipanggil 5x
  // per panel (filter/avg/selesai/terlambat/kartu). Sekarang sekali per perubahan data/ccp - fungsi
  // yang dipanggil SAMA (panelHelpers.ts), hasil identik.
  const versiDikecualikan=useVersiDikecualikan(); // (A1.1)
  const allPanels=useMemo(()=>(void versiDikecualikan,woData).flatMap(wo=>(wo.panels||[]).map((p:any)=>({
    ...p,
    wo:wo.wo,
    woId:wo.id,
    proyek:wo.proyek,
    target:wo.target,
    pd:calcPanelProgressCcpAware(p,rawData,ccpMap),
  }))),[woData,rawData,ccpMap,versiDikecualikan]); // versiDikecualikan (A1.1): tanda "tidak diperlukan" berubah -> hitung ulang
  const overallMap=useMemo(()=>{
    const m=new Map<any,number>();
    allPanels.forEach((p:any)=>m.set(p,panelOverallCcpAware(p,rawData,ccpMap)));
    return m;
  },[allPanels,rawData,ccpMap]);
  const overallPanel=(p:any)=>overallMap.get(p)??panelOverallCcpAware(p,rawData,ccpMap);

  // Urut berdasar target tanggal terdekat (7 Sep 2026) - dulu gak ada sort sama sekali. Sama
  // persis pola ManajemenWO.tsx/SummaryProgress.tsx - p.target di sini = target WO induknya
  // (lihat allPanels di atas), jadi panel dari WO paling mendesak naik ke atas.
  const filtered=allPanels.filter(p=>{
    const pct=overallPanel(p);
    const s=pct===100?"selesai":isDelayed(p.target)?"terlambat":isUrgent(p.target)?"mendesak":"ontrack";
    const matchS=statusFilter.length===0||statusFilter.includes(s);
    const matchWO=woFilter==="semua"||p.wo===woFilter;
    const matchPanel=panelFilter==="semua"||String(p.id)===panelFilter;
    const matchQ=!search||
      (p.nama||"").toLowerCase().includes(search.toLowerCase())||
      (p.proyek||"").toLowerCase().includes(search.toLowerCase())||
      (p.wo||"").toLowerCase().includes(search.toLowerCase());
    return matchS&&matchWO&&matchPanel&&matchQ;
  }).sort((a,b)=>(a.target||"9999-99-99").localeCompare(b.target||"9999-99-99"));


  // (A2) dampak & info dialog dihitung dari helper yang SUDAH ada (isProsesApplicableForPanel, getPanelBusbarKomponen).
  const bukaTanda=(p:(typeof allPanels)[number],mode:ModeAlur,kode:string,proses:string)=>{
    if(!bisaTandai)return;
    let dampak:string;
    if(kode===KODE_SELURUH_PROSES){
      const n=ALL_PROSES.filter(pr=>isProsesApplicableForPanel(p,pr)).length;
      dampak=isProsesApplicableForPanel(p,proses)?`Proses ${proses} tidak dihitung di panel ini: ${n} -> ${n-1} dari ${ALL_PROSES.length} proses.`
        :`Proses ${proses} saat ini sudah tidak dihitung di panel ini (${n} dari ${ALL_PROSES.length} proses dihitung).`;
    }else if(proses!=="BUSBAR"){
      // (A3b) per komponen WIRING; (T3) semua proses per komponen (mekanik) - rumus sama dgn calcPanelProgressCcpAware
      // (lib/tandaKomponen dampakTandaWiring): "Komponen yang dihitung untuk <PROSES>: N -> N-1 ..."
      dampak=dampakTandaWiring(p,proses,kode,mode,getEffCfg(p.tipe),ccpMap);
    }else{
      const daftar=getPanelBusbarKomponen(p,rawData);
      if(daftar.includes(kode)){
        // (A2.1 M2) teks saja - logika hitung TIDAK diubah. Kode master terakhir yang masih aktif -> busbarSemuaDitandai jadi true ->
        // seluruh BUSBAR tidak dihitung (isProsesApplicableForPanel). Selain itu daftar kosong tetap dihitung = BUSBAR bisa 0%.
        const master=getBusbarKomponen(p.tipe);
        const masterTerakhir=isProsesApplicableForPanel(p,"BUSBAR")&&master.includes(kode)&&master.every((m:string)=>m===kode||kodeBertandaSendiri(p.id,"BUSBAR",m));
        const n=ALL_PROSES.filter(pr=>isProsesApplicableForPanel(p,pr)).length;
        dampak=`Kode BUSBAR yang dihitung: ${daftar.length} -> ${daftar.length-1}. `+(masterTerakhir
          ?`Ini kode master terakhir yang masih aktif: seluruh BUSBAR tidak dihitung (${n} -> ${n-1} proses).`
          :`BUSBAR panel ini bisa menjadi 0% bila semua kode ditandai.`);
      }else dampak=`Kode ${kode} saat ini tidak dihitung; kode BUSBAR yang dihitung tetap ${daftar.length}.`;
    }
    const statusAktif=mode==="batal"?statusTandaGlobal(p.id,proses,kode):null;
    setBannerTanda(null);
    urutanDialogTanda.current+=1;
    setDialogTanda({key:urutanDialogTanda.current,mode,statusAktif,sasaran:{panelId:Number(p.id),panelNama:String(p.nama||"").trim()||("#"+p.id),woNumber:String(p.wo??""),kode,proses},
      info:{dampak,rilis:mode==="tandai"?rilisKeHp(renhar,rawData,Number(p.id),proses,kode,hariKerjaWib()):[],pekerja}});
  };
  const saatTandaBerhasil=(h:{teks:string})=>{
    setDialogTanda(null);
    setBannerTanda({warna:"hijau",teks:h.teks,aksi:null});
    // muat ulang daftar tanda lewat penjaga urutan BERSAMA dgn App (A2.1 M1) -> versi naik -> App & useVersiDikecualikan render ulang.
    // Gagal = data lama + pesan. Bukan muat terbaru = diabaikan (muat yang lebih baru yang menentukan).
    void muatKodeDikecualikanTerurut().then(({ok,terbaru})=>{if(terbaru&&!ok)setBannerTanda({warna:"kuning",teks:h.teks+" Daftar tanda gagal dimuat ulang - muat ulang halaman untuk melihat tampilan terbaru.",aksi:"tutupPesan"});});
  };
  // Tombol titik masuk (hanya dirender bila bisaTandai). gelap = di kepala tabel berlatar biru tua (#1e3a8a).
  // (A2.1) area klik minimal 24x24 px; batas tegas (kontras non-teks >= 3:1). status=true: label status yang bisa diklik
  // (batalkan) diberi garis bawah + batas supaya beda dari label pasif (labelTanda: latar isi, tanpa batas/garis bawah).
  // Warna teks: putih di #1e3a8a (~10:1), #334155 di putih (~10:1). Latar tabel di sini memang warna tetap (bukan token tema).
  const tombolTanda=(label:string,judul:string,onClick:()=>void,gelap:boolean,status=false)=>(
    <button type="button" onClick={(e)=>{e.stopPropagation();onClick();}} title={judul} aria-label={judul}
      style={{marginLeft:4,border:gelap?"1px solid rgba(255,255,255,.85)":"1px solid #64748b",background:gelap?"transparent":"#fff",color:gelap?"#fff":"#334155",
        borderRadius:4,padding:"0 6px",minWidth:24,minHeight:24,fontSize:10,fontWeight:600,cursor:"pointer",lineHeight:"22px",fontFamily:"inherit",
        textTransform:"none" as const,letterSpacing:0,verticalAlign:"middle",textDecoration:status?"underline":"none",textUnderlineOffset:2}}>{label}</button>
  );
  // status tanda dari peta status (A2); tidak diketahui -> 'ditandai' (bukan status karangan)
  const teksStatus=(s:string|null)=>s?labelStatus(s):"ditandai";
  const labelTanda=(teks:string,gelap:boolean)=>(
    <span style={{marginLeft:4,borderRadius:4,padding:"0 5px",fontSize:9,fontWeight:600,background:gelap?"rgba(255,255,255,.22)":"#e2e8f0",color:gelap?"#fff":"#334155",textTransform:"none" as const,letterSpacing:0,whiteSpace:"nowrap" as const}}>{teks}</span>
  );

  if(!woData.length) return(
    <div style={{textAlign:"center",padding:"60px 20px",color:"#94a3b8"}}>
      <div style={{fontSize:40,marginBottom:12}}>🔍</div>
      <div style={{fontSize:14,fontWeight:600,color:"#1e293b"}}>Belum ada data</div>
    </div>
  );

  const totalPanel=allPanels.length;
  const avgOverall=totalPanel?Math.round(allPanels.reduce((a,p)=>a+overallPanel(p),0)/totalPanel):0;
  const selesai=allPanels.filter(p=>overallPanel(p)===100).length;
  const terlambat=allPanels.filter(p=>isDelayed(p.target)&&overallPanel(p)<100).length;


  const prosesAda=PROSES_LIST.filter(pr=>allPanels.some(p=>p.pd[pr]!==undefined&&p.pd[pr]>=0));

  return(
    <div style={{display:"flex",flexDirection:"column",gap:10}}>
      {bannerTanda&&<BannerTanda banner={bannerTanda} onTutup={()=>setBannerTanda(null)}/>}

      {/* Stat row */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8}}>
        {[
          {n:totalPanel,l:"Total Panel",c:"#2563eb",bc:"#2563eb"},
          {n:avgOverall+"%",l:"Avg Overall",c:avgOverall>=70?"#16a34a":avgOverall>=40?"#d97706":"#dc2626",bc:avgOverall>=70?"#16a34a":avgOverall>=40?"#d97706":"#dc2626"},
          {n:selesai,l:"Panel Selesai",c:"#16a34a",bc:"#16a34a"},
          {n:terlambat,l:"Panel Terlambat",c:"#dc2626",bc:"#dc2626"},
        ].map((s,i)=>(
          <div key={i} className="vkb-kartu vkb-pk" style={{background:"var(--card-bg,#fff)",border:"1px solid var(--border-color,#eaecf0)",borderTop:"3px solid "+s.bc,borderRadius:8,padding:"10px 13px",textAlign:"center" as const}}>
            <div style={{fontSize:20,fontWeight:700,color:s.c}}>{s.n}</div>
            <div style={{fontSize:9,color:"#94a3b8",marginTop:3,fontWeight:500,textTransform:"uppercase" as const,letterSpacing:.3}}>{s.l}</div>
          </div>
        ))}
      </div>

      {/* Filter bar */}
      <div className="vkb-bilah vkb-pk" style={{background:"var(--card-bg,#fff)",border:"1px solid var(--border-color,#eaecf0)",borderRadius:8,padding:"10px 13px",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap" as const}}>
        <input placeholder="🔍 Cari panel, proyek, WO..."
          value={search} onChange={e=>setSearch(e.target.value)}
          style={{height:28,border:"1px solid #e2e8f0",borderRadius:5,padding:"0 10px",
            fontSize:11,background:"var(--input-bg,#f8fafc)",outline:"none",color:"var(--text-primary,#1e293b)",
            fontFamily:"inherit",flex:1,minWidth:160}}/>
        <select value={woFilter} onChange={e=>{setWoFilter(e.target.value);setPanelFilter("semua");}}
          style={{height:28,border:"1px solid #e2e8f0",borderRadius:5,padding:"0 7px",
            fontSize:11,background:"var(--input-bg,#f8fafc)",outline:"none",color:"var(--text-secondary,#475569)",cursor:"pointer",fontFamily:"inherit"}}>
          <option value="semua">Semua WO</option>
          {woData.map(w=><option key={w.id} value={w.wo}>WO {w.wo} — {w.proyek}</option>)}
        </select>
        <select value={panelFilter} onChange={e=>setPanelFilter(e.target.value)} disabled={woFilter==="semua"}
          style={{height:28,border:"1px solid #e2e8f0",borderRadius:5,padding:"0 7px",
            fontSize:11,background:woFilter==="semua"?"#f1f5f9":"var(--input-bg,#f8fafc)",outline:"none",color:"var(--text-secondary,#475569)",cursor:woFilter==="semua"?"not-allowed":"pointer",fontFamily:"inherit"}}>
          <option value="semua">Semua Panel</option>
          {allPanels.filter((p:any)=>woFilter==="semua"||p.wo===woFilter).map((p:any)=>(
            <option key={p.id} value={p.id}>{p.nama}</option>
          ))}
        </select>
        <div style={{display:"flex",gap:4,alignItems:"center",flexWrap:"wrap" as const}}>
          {[
            {v:"ontrack",l:"On Track",c:"#2563eb"},
            {v:"mendesak",l:"Mendesak H-7",c:"#d97706"},
            {v:"terlambat",l:"Terlambat",c:"#dc2626"},
            {v:"selesai",l:"Selesai",c:"#16a34a"},
          ].map(opt=>{
            const isSel=statusFilter.includes(opt.v);
            return(
              <button key={opt.v} onClick={()=>setStatusFilter(prev=>isSel?prev.filter(x=>x!==opt.v):[...prev,opt.v])}
                style={{height:28,padding:"0 10px",borderRadius:5,border:`1.5px solid ${isSel?opt.c:"#e2e8f0"}`,
                  background:isSel?opt.c+"18":"var(--input-bg,#f8fafc)",color:isSel?opt.c:"var(--text-secondary,#475569)",
                  fontSize:11,fontWeight:isSel?700:500,cursor:"pointer",fontFamily:"inherit",
                  display:"flex",alignItems:"center",gap:4,whiteSpace:"nowrap" as const}}>
                {isSel&&<span style={{width:6,height:6,borderRadius:"50%",background:opt.c}}/>}
                {opt.l}
              </button>
            );
          })}
          {statusFilter.length>0&&(
            <button onClick={()=>setStatusFilter([])}
              style={{height:28,padding:"0 8px",borderRadius:5,border:"1px solid #fecaca",
                background:"#fef2f2",color:"#dc2626",fontSize:11,cursor:"pointer",fontFamily:"inherit"}}>
              ✕ Reset
            </button>
          )}
        </div>
        <span style={{fontSize:10,color:"#94a3b8",marginLeft:"auto"}}>{filtered.length} panel</span>
        <span style={{fontSize:10,color:"#94a3b8",padding:"2px 8px",background:"var(--bg-tertiary,#f1f5f9)",borderRadius:5}}>👁 Read-only</span>
      </div>

      {/* Panel cards dengan komponen */}
      {filtered.length===0?(
        <div className="vkb-kartu vkb-pk" style={{background:"var(--card-bg,#fff)",border:"1px solid var(--border-color,#eaecf0)",borderRadius:8,padding:"40px",textAlign:"center" as const,color:"#94a3b8"}}>
          Tidak ada data yang sesuai filter
        </div>
      ):filtered.map((p:any,pi:number)=>{
        const ppct=overallPanel(p);
        const d=daysUntil(p.target);
        const late=isDelayed(p.target);
        const urg=isUrgent(p.target);
        const done=ppct===100;
        const pc=done?"#16a34a":ppct>=70?"#16a34a":ppct>=40?"#d97706":"#dc2626";
        const statusLabel=done?"Selesai":late?"Terlambat":urg?"Mendesak":"On Track";
        const statusColor=done?"#16a34a":late?"#dc2626":urg?"#d97706":"#2563eb";
        const statusBg=done?"#f0fdf4":late?"#fef2f2":urg?"#fffbeb":"#eff6ff";
        const borderColor=done?"#16a34a":late?"#dc2626":urg?"#d97706":"#e2e8f0";
        const cfg=getEffCfg(p.tipe);
        const wps=cfg?.wps||[];
        // Tampilkan BUSBAR jika tipe panel punya komponen busbar (WM/FS/F3B) atau ada data
        // busbar (terjadwal / progress di checklist / busbar_progress legacy).
        const BUSBAR_TIPE=["WM_MS","WM_POLY","FS","F3B"];
        const hasBusbar=BUSBAR_TIPE.includes(p.tipe)||getPanelBusbarKomponen(p,rawData).length>0;
        const prosesPanel=PROSES_LIST.filter(pr=>{
          if(pr==="QC TEST"||pr==="PACKING") return false;
          // (A1.1) proses bertanda "tidak diperlukan" ('*' / BUSBAR semua kode master) = tidak berlaku -> kolom tidak tampil (bukan 0%)
          // (A2) flag fitur menyala: kolom tetap tampil tetapi REDUP (klik label = batalkan); flag mati = perilaku A1.1 persis.
          if(prosesDikecualikan(p.id,pr)) return fiturTanda;
          if(pr==="BUSBAR") return hasBusbar&&(fiturTanda||!busbarSemuaDitandai(p.id,getBusbarKomponen(p.tipe)));
          return p.pd[pr]!==undefined&&p.pd[pr]>=0;
        });

        // (A2) kolom redup = proses bertanda (hanya bisa terjadi saat flag menyala, lihat filter di atas).
        // (A3b) WIRING: semua komponen relevan-aktif bertanda per kode = kolom redup juga (sama dgn isProsesApplicableForPanel).
        const wiringSemuaDitandai=(pr:string)=>PROSES_WIRING.includes(pr)&&semuaKodeRelevanDitandai(p.id,pr,
          wps.flatMap((wp)=>wp.items).filter((it)=>(p.checklist?.[it.kode]?.qty||0)>0&&isKomponenRelevant(it.kode,p.tipe,pr)).map((it)=>it.kode));
        const prosesRedup=(pr:string)=>fiturTanda&&(prosesDikecualikan(p.id,pr)||(pr==="BUSBAR"&&busbarSemuaDitandai(p.id,getBusbarKomponen(p.tipe)))||wiringSemuaDitandai(pr));
        // Perkiraan tinggi kartu utk kotak pengganti (header ±42 + kepala tabel ±36 + baris ±33).
        const nBarisKomp=wps.reduce((n:number,wp:any)=>n+wp.items.filter((it:any)=>(p.checklist?.[it.kode]?.qty||0)>0).length,0);
        const nBarisBusbar=getPanelBusbarKomponen(p,rawData).length;
        const tinggiPerkiraan=42+36+(nBarisKomp+(nBarisBusbar?nBarisBusbar+1:0))*33;
        return(
          <KartuMalas key={p.id??pi} langsung={pi<4} tinggiPerkiraan={tinggiPerkiraan}>{()=>(
          <div className="vkb-kartu vkb-pk" style={{background:"var(--card-bg,#fff)",border:"1px solid var(--border-color,#eaecf0)",
            borderRadius:8,overflow:"hidden",borderLeft:"3px solid "+borderColor}}>

            {/* Panel header */}
            <div style={{padding:"9px 13px",borderBottom:"1px solid var(--border-color,#eaecf0)",
              display:"flex",alignItems:"center",gap:10,flexWrap:"wrap" as const,background:"var(--bg-secondary,#fafbfc)"}}>
              <span style={{color:"#2563eb",fontWeight:800,fontFamily:"ui-monospace,monospace",fontSize:12}}>WO {p.wo}</span>
              <span style={{fontWeight:700,color:"var(--text-primary,#1e293b)",fontSize:13}}>{p.proyek}</span>
              <span style={{color:"#94a3b8",fontSize:11}}>|</span>
              <span style={{fontWeight:600,color:"var(--text-primary,#1e293b)",fontSize:12}}>{p.nama||"Panel "+(pi+1)}</span>
              {p.tipe&&<span style={{background:"#eff6ff",color:"#2563eb",borderRadius:20,padding:"1px 8px",fontSize:9,fontWeight:600}}>{p.tipe}</span>}
              {p.jumlah_cell!=null&&<span style={{background:"#f5f3ff",color:"#7c3aed",borderRadius:20,padding:"1px 8px",fontSize:9,fontWeight:600}}>Cell: {p.jumlah_cell}</span>}
              <span style={{fontSize:11,color:"#94a3b8"}}>📅 {p.target}</span>
              {!done&&<span style={{fontSize:11,fontWeight:600,color:late?"#dc2626":urg?"#d97706":"#16a34a"}}>
                {late?"Terlambat "+Math.abs(d)+" hari":urg?"H-"+d+" Mendesak":"H-"+d}
              </span>}
              <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:8}}>
                {(p.nameplate_progress!==undefined||p.yellowmark_progress!==undefined)&&prosesBerlakuUntukTipe(p.tipe,"NAMEPLATE")&&(
                  <div style={{display:"flex",alignItems:"center",gap:6}}>
                    <span style={{fontSize:9,fontWeight:700,padding:"3px 8px",borderRadius:5,border:`1px solid ${(p.nameplate_progress||0)>=100?"#a5f3fc":"#e2e8f0"}`,background:(p.nameplate_progress||0)>=100?"#ecfeff":"#f8fafc",color:(p.nameplate_progress||0)>=100?"#0891b2":"#94a3b8",whiteSpace:"nowrap" as const}}>Nameplate: {p.nameplate_progress||0}%</span>
                    <span style={{fontSize:9,fontWeight:700,padding:"3px 8px",borderRadius:5,border:`1px solid ${(p.yellowmark_progress||0)>=100?"#fde68a":"#e2e8f0"}`,background:(p.yellowmark_progress||0)>=100?"#fefce8":"#f8fafc",color:(p.yellowmark_progress||0)>=100?"#ca8a04":"#94a3b8",whiteSpace:"nowrap" as const}}>Yellowmark: {p.yellowmark_progress||0}%</span>
                  </div>
                )}
                <div style={{display:"flex",alignItems:"center",gap:6}}>
                  <div style={{width:100,height:5,background:"#e2e8f0",borderRadius:99,overflow:"hidden"}}>
                    <div style={{width:ppct+"%",height:"100%",background:pc,borderRadius:99}}/>
                  </div>
                  <span style={{fontSize:13,fontWeight:800,color:pc}}>{ppct}%</span>
                </div>
                <span style={{background:statusBg,color:statusColor,borderRadius:4,padding:"2px 8px",fontSize:10,fontWeight:600}}>{statusLabel}</span>
              </div>
            </div>

            {/* Komponen table */}
            <div className="vkb-blok" style={{overflowX:"auto" as const}}>
              <table style={{width:"100%",borderCollapse:"collapse"}}>
                <thead>
                  <tr>
                    <th style={{...thS,minWidth:50}}>WP</th>
                    <th style={{...thSL,minWidth:180}}>Komponen</th>
                    <th style={{...thS,minWidth:60}}>Kode</th>
                    <th style={{...thS,minWidth:50}}>QTY 🔒</th>
                    {prosesPanel.map(pr=>(
                      <th key={pr} style={{...thS,minWidth:70,borderTop:"3px solid "+((PROSES_COLOR as any)[pr]||"#94a3b8")}}>
                        {fiturTanda&&prosesRedup(pr)?<span style={{color:"#c7d2fe"}}>{pr}</span>:pr}
                        {fiturTanda&&PROSES_BOLEH_SEMUA.includes(pr)&&(()=>{
                          const adaSemua=prosesDikecualikan(p.id,pr);
                          if(adaSemua){const t=teksStatus(statusTandaGlobal(p.id,pr,KODE_SELURUH_PROSES));
                            return bisaTandai?tombolTanda(t,`Batalkan tanda "${t}" seluruh proses ${pr} - ${p.nama||""}`,()=>bukaTanda(p,"batal",KODE_SELURUH_PROSES,pr),true,true):labelTanda(t,true);}
                          if(prosesRedup(pr))return <>{labelTanda("semua kode ditandai",true)}{bisaTandai&&tombolTanda("⊘",`Tandai seluruh proses ${pr} tidak diperlukan - ${p.nama||""}`,()=>bukaTanda(p,"tandai",KODE_SELURUH_PROSES,pr),true)}</>;
                          return bisaTandai?tombolTanda("⊘",`Tandai seluruh proses ${pr} tidak diperlukan - ${p.nama||""}`,()=>bukaTanda(p,"tandai",KODE_SELURUH_PROSES,pr),true):null;
                        })()}
                      </th>
                    ))}
                    <th style={{...thS,minWidth:70,borderTop:"3px solid #0891b2"}}>NAMEPLATE</th>
                    <th style={{...thS,minWidth:70,borderTop:"3px solid #ca8a04"}}>YELLOWMARK</th>
                    <th style={{...thS,minWidth:60,borderTop:"3px solid #16a34a"}}>QC</th>
                    <th style={{...thS,minWidth:60,borderTop:"3px solid #2563eb"}}>PACKING</th>
                  </tr>
                </thead>
                <tbody>
                  {(()=>{
                    const totalRowsPanel=wps.reduce((sum:number,wp:any)=>{
                      const ai=wp.items.filter((it:any)=>(p.checklist?.[it.kode]?.qty||0)>0);
                      return sum+ai.length;
                    },0);
                    const firstRenderedWp=wps.find((wp:any)=>{
                      const ai=wp.items.filter((it:any)=>(p.checklist?.[it.kode]?.qty||0)>0);
                      return ai.length>0;
                    });
                    // QC/PACKING = penanda per panel - helper SAMA dgn Task Monitoring (statusPenandaPanel).
                    const qcStatus=statusPenandaPanel(p,"QC TEST"),packingStatus=statusPenandaPanel(p,"PACKING");
                  return wps.map((wp:any)=>{
                    const wpColor=(WP_COLOR as any)[wp.wp]||"#94a3b8";
                    const activeItems=wp.items.filter((it:any)=>(p.checklist?.[it.kode]?.qty||0)>0);
                    if(!activeItems.length) return null;
                    return activeItems.map((it:any,ii:number)=>{
                      const cl=p.checklist?.[it.kode];
                      const qty=cl?.qty??0;
                      const rowBg=wp.wp==="WP1"?"var(--wp1-bg,#fffbeb)":wp.wp==="WP2"?"var(--wp2-bg,#f0fdf4)":wp.wp==="WP3"?"var(--wp3-bg,#eff6ff)":wp.wp==="WP4"?"#fff7ed":"#fafbfc";
                      return(
                        <tr key={it.kode}>
                          {ii===0&&(
                            <td style={{...tdS,background:rowBg,fontWeight:700,fontSize:10}} rowSpan={activeItems.length}>
                              <span style={{background:wpColor,color:"#fff",borderRadius:4,padding:"2px 7px",fontSize:9,fontWeight:700}}>
                                {wp.wp}
                              </span>
                            </td>
                          )}
                          <td style={{...tdSL,background:rowBg,color:"#1e293b",fontWeight:500}}>{it.nama||it.komponen||it.name}</td>
                          <td style={{...tdS,background:rowBg,color:"#94a3b8",fontFamily:"ui-monospace,monospace",fontSize:9}}>{it.kode}</td>
                          <td style={{...tdS,background:rowBg,color:"#475569",fontWeight:600}}>{qty}</td>
                          {prosesPanel.map(pr=>{
                            // BUSBAR bukan proses per-komponen-mekanikal - progress-nya di pseudo-komponen
                            // (section "KOMPONEN BUSBAR" di bawah). Baris mekanikal SELALU "—" di kolom ini.
                            if(pr==="BUSBAR") return <ProsesPctCell key={pr} pct={undefined} proses={pr} redup={fiturTanda&&prosesRedup(pr)}/>;
                            const relevant=isKomponenRelevant(it.kode,p.tipe,pr);
                            // (A3b) tanda per komponen WIRING (flag menyala): bertanda sendiri -> redup + label + "Batalkan" (admin);
                            // belum bertanda & lolos sasaranDidukung (relevan, BOM live, qty > 0) -> tombol ⊘ (admin). Tercakup '*' -> tanpa tombol sel.
                            const selWiring=fiturTanda&&PROSES_WIRING.includes(pr)&&relevant;
                            const tercakupSemua=selWiring&&prosesDikecualikan(p.id,pr);
                            const tandaSel=selWiring&&!tercakupSemua&&kodeBertandaSendiri(p.id,pr,it.kode);
                            const redup=fiturTanda&&(prosesRedup(pr)||tandaSel);
                            const namaPanel=String(p.nama||"").trim()||("#"+p.id);
                            const aksiSel=!selWiring||tercakupSemua?null:tandaSel?(()=>{const t=teksStatus(statusTandaGlobal(p.id,pr,it.kode));
                              return <>{labelTanda(t,false)}{bisaTandai&&tombolTanda("Batalkan",`Batalkan tanda "${t}" ${it.kode} ${pr} - ${namaPanel}`,()=>bukaTanda(p,"batal",it.kode,pr),false,true)}</>;})()
                              :bisaTandai&&sasaranDidukung(it.kode,pr,p,livePanelTypes,tandaSemuaProses)?tombolTanda("⊘",`Tandai ${it.kode} ${pr} tidak diperlukan - ${namaPanel}`,()=>bukaTanda(p,"tandai",it.kode,pr),false):null;
                            const pct=relevant?ccpAwarePct(p.id,it.kode,pr,cl?.progress?.[pr]??cl?.qtyProses?.[pr]??0):undefined;
                            // (25 Nov 2026, Tahap 4.1) + WIRING CONTROL/POWER (buka kembali, mode persen) - hanya bila relevan utk komponen ini
                            const bisaKoreksi=!redup&&koreksi.bolehKoreksi&&(PROSES_BISA_DIKOREKSI.includes(pr)||(PROSES_KOREKSI_PERSEN.includes(pr)&&relevant))&&Number(qty)>0;
                            return <ProsesPctCell key={pr} pct={pct} proses={pr} cl={cl} nama={it.nama||it.komponen||it.name} panelId={p.id} kode={it.kode} redup={redup} aksi={aksiSel}
                              onKoreksi={bisaKoreksi?()=>koreksi.buka({panelId:p.id,panelNama:String(p.nama||"").trim(),kode:it.kode,nama:it.nama||it.komponen||it.name||it.kode,proses:pr,
                                qtyKomponen:Number(qty)||0,qtySekarang:Number(cl?.qtyProses?.[pr])||0,pctSekarang:Number(cl?.progress?.[pr])||0}):undefined}/>;
                          })}
                          {wp===firstRenderedWp&&ii===0&&(
                            <>
                              <td style={{...tdS,fontWeight:700,color:(p.nameplate_progress||0)>=100?"#0891b2":"#94a3b8"}} rowSpan={totalRowsPanel}>{!prosesBerlakuUntukTipe(p.tipe,"NAMEPLATE")?"–":(p.nameplate_progress||0)+"%"}</td>
                              <td style={{...tdS,fontWeight:700,color:(p.yellowmark_progress||0)>=100?"#ca8a04":"#94a3b8"}} rowSpan={totalRowsPanel}>{!prosesBerlakuUntukTipe(p.tipe,"YELLOWMARK")?"–":(p.yellowmark_progress||0)+"%"}</td>
                              <td style={{...tdS,fontWeight:700,color:qcStatus==="DONE"?"#16a34a":qcStatus==="IN PROGRESS"?"#d97706":"#94a3b8"}} rowSpan={totalRowsPanel}>{!prosesBerlakuUntukTipe(p.tipe,"QC TEST")?"–":qcStatus==="DONE"?"Selesai":qcStatus==="IN PROGRESS"?"Proses":"Belum"}</td>
                              <td style={{...tdS,fontWeight:700,color:packingStatus==="DONE"?"#16a34a":"#94a3b8"}} rowSpan={totalRowsPanel}>{!prosesBerlakuUntukTipe(p.tipe,"PACKING")?"–":packingStatus==="DONE"?"Selesai":"Belum"}</td>
                            </>
                          )}
                        </tr>
                      );
                    });
                  });
                  })()}
                  {/* Busbar rows - dari busbar_schedule + busbar_progress */}
                  {(()=>{
                    // Komponen busbar = terjadwal (raw_schedule.busbar_schedule) + yang punya data
                    // progress di checklist + key legacy busbar_progress. Nilai dibaca via
                    // getBusbarProgress (checklist per-tahap Vista Pekerja > busbar_progress legacy) -
                    // sumber SAMA yang dipakai Raw Schedule, biar sinkron.
                    // (A2) flag menyala: kode bertanda tetap tampil REDUP (daftar mentah = tampilan saja; progres tetap getPanelBusbarKomponen).
                    const busbarKomps=fiturTanda?getPanelBusbarKomponenMentah(p,rawData):getPanelBusbarKomponen(p,rawData);
                    if(!busbarKomps.length) return null;
                    const busbarSemua=fiturTanda&&prosesDikecualikan(p.id,"BUSBAR");
                    const busbarData=Object.fromEntries(busbarKomps.map((k:string)=>
                      [k,getBusbarProgress(p,k)]
                    ));
                    return(
                    <>
                      <tr>
                        <td colSpan={4+prosesPanel.length} style={{background:"#06b6d418",padding:"4px 10px",
                          borderBottom:"1px solid #e2e8f0",borderTop:"2px solid #06b6d4"}}>
                          <span style={{fontWeight:700,fontSize:10,color:"#06b6d4",
                            textTransform:"uppercase" as const,letterSpacing:.5}}>
                            🔌 Komponen Busbar
                          </span>
                        </td>
                      </tr>
                      {Object.entries(busbarData).map(([nama,pct]:any)=>{
                        const sendiri=fiturTanda&&!busbarSemua&&kodeBertandaSendiri(p.id,"BUSBAR",nama);
                        const redupKode=busbarSemua||sendiri;
                        return(
                        <tr key={"busbar-"+nama}>
                          <td style={{...tdS,background:"#f0fdfe"}}></td>
                          <td style={{...tdSL,background:redupKode?WARNA_REDUP.bg:"#f0fdfe",color:redupKode?WARNA_REDUP.teks:"#0e7490",fontWeight:600}}>{nama}
                            {busbarSemua&&(bisaTandai?tombolTanda("tercakup seluruh proses",`Batalkan tanda seluruh proses BUSBAR - ${p.nama||""}`,()=>bukaTanda(p,"batal",KODE_SELURUH_PROSES,"BUSBAR"),false,true):labelTanda("tercakup seluruh proses",false))}
                            {sendiri&&(()=>{const t=teksStatus(statusTandaGlobal(p.id,"BUSBAR",nama));return bisaTandai?tombolTanda(t,`Batalkan tanda "${t}" ${nama} - ${p.nama||""}`,()=>bukaTanda(p,"batal",nama,"BUSBAR"),false,true):labelTanda(t,false);})()}
                            {!redupKode&&bisaTandai&&sasaranDidukung(nama,"BUSBAR")&&tombolTanda("Tidak diperlukan",`Tandai ${nama} BUSBAR tidak diperlukan - ${p.nama||""}`,()=>bukaTanda(p,"tandai",nama,"BUSBAR"),false)}
                          </td>
                          <td style={{...tdS,background:"#f0fdfe",color:"#94a3b8",fontSize:9}}>BUSBAR</td>
                          <td style={{...tdS,background:"#f0fdfe"}}>—</td>
                          {prosesPanel.map(pr=>{
                            if(pr!=="BUSBAR") return <td key={pr} style={{...tdS,background:"#f0fdfe",color:"#e2e8f0",fontSize:9}}>—</td>;
                            const isDone=pct>=100;
                            const color=redupKode?WARNA_REDUP.bar:(PROSES_COLOR["BUSBAR"]||"#06b6d4");
                            return(
                              <td key={pr} style={{...tdS,background:redupKode?WARNA_REDUP.bg:"#f0fdfe"}} className="hist-cell" onMouseEnter={pct>0?()=>mintaMuatOperator(p.id):undefined}>
                                <div style={{display:"flex",flexDirection:"column" as const,alignItems:"center",gap:2,position:"relative" as const}}>
                                  <div style={{width:44,height:3,background:"#e2e8f0",borderRadius:99,overflow:"hidden"}}>
                                    <div style={{width:pct+"%",height:"100%",background:redupKode?WARNA_REDUP.bar:isDone?"#16a34a":color,borderRadius:99}}/>
                                  </div>
                                  <span style={{fontSize:9,fontWeight:700,color:redupKode?WARNA_REDUP.teks:isDone?"#16a34a":pct>0?color:"#94a3b8"}}>{pct}%</span>
                                  {pct>0&&(
                                    <div className="hist-tooltip" style={{
                                      opacity:0,visibility:"hidden" as const,
                                      position:"absolute" as const,bottom:"100%",left:"50%",
                                      transform:"translateX(-50%)",
                                      background:"#1e293b",color:"#f1f5f9",
                                      borderRadius:8,padding:"8px 12px",
                                      fontSize:10,whiteSpace:"nowrap" as const,
                                      zIndex:999,marginBottom:6,
                                      boxShadow:"0 4px 16px #00000030",
                                      minWidth:140,
                                    }}>
                                      <div style={{fontWeight:700,color:color,marginBottom:4,borderBottom:"1px solid #334155",paddingBottom:3}}>
                                        {nama}
                                      </div>
                                      <div style={{display:"flex",justifyContent:"space-between",gap:8}}>
                                        <span style={{color:"#94a3b8"}}>Progress</span>
                                        <span style={{color:isDone?"#4ade80":"#fb923c",fontWeight:700}}>{pct}%</span>
                                      </div>
                                      <OperatorBusbar panelId={p.id} kode={nama}/>
                                      <div style={{position:"absolute" as const,bottom:-5,left:"50%",transform:"translateX(-50%)",width:0,height:0,borderLeft:"5px solid transparent",borderRight:"5px solid transparent",borderTop:"5px solid #1e293b"}}/>
                                    </div>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                        );})}
                    </>
                    );
                  })()}
                </tbody>
              </table>
            </div>
          </div>
          )}</KartuMalas>
        );
      })}
      {koreksi.elemen}
      {dialogTanda&&<DialogTandaKomponen key={dialogTanda.key} db={supabase} user={user} mode={dialogTanda.mode} sasaran={dialogTanda.sasaran} statusAktif={dialogTanda.statusAktif}
        info={dialogTanda.info} onTutup={()=>setDialogTanda(null)} onBerhasil={saatTandaBerhasil}/>}
    </div>
  );
}
