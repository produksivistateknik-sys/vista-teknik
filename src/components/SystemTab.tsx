import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { activityLogService } from '../services/activityLogService'
import { woOverall, panelOverall, calcPanelProgress } from '../lib/panelHelpers'
import { isDelayed, isUrgent } from '../lib/dateHelpers'
import { ALL_PROSES, DIVISI_CONFIG } from '../constants/panelTypes'
import { MasterUserTab } from './MasterUserTab'
import { KOLOM_ADMIN } from '../lib/kolomAkun'
import { MasterPekerja } from './MasterPekerja'
import { InventarisWrapper } from './InventarisWrapper'
import { EVENT_BUKA_SESI_PRODUKSI_STOK, adaPermintaanBukaSesi } from '../lib/navProduksiStok'
import { KapasitasPekerjaanTab } from './KapasitasPekerjaanTab'
import { RecycleBinTab } from './RecycleBinTab'
import { TimerAktifTab } from './TimerAktifTab'
import { AppDocumentationTab } from './AppDocumentationTab'
import { KesehatanDataTab } from './KesehatanDataTab'

export function SystemTab({user,activityLog,activityLogSiap,muatActivityLog,pekerja,setPekerja,createPekerja,updatePekerja,removePekerja,logActivity,woData}){
  // Tombol "Lihat" toast Sesi Produksi Stok -> langsung sub-tab Stok (lib/navProduksiStok.ts).
  const [subTab,setSubTab]=useState(()=>adaPermintaanBukaSesi()?"stok":"masteruser");
  useEffect(()=>{
    const buka=()=>setSubTab("stok");
    window.addEventListener(EVENT_BUKA_SESI_PRODUKSI_STOK,buka);
    return()=>window.removeEventListener(EVENT_BUKA_SESI_PRODUKSI_STOK,buka);
  },[]);
  const [admins,setAdmins]=useState([]);
  const [loading,setLoading]=useState(true);

  // Muat ulang daftar admin TANPA kolom password (Keamanan S1, lib/kolomAkun). Dipakai realtime DAN
  // dipanggil MasterUserTab setelah tiap perubahan: setelah SELECT tabel admins dicabut dari anon
  // (hanya SELECT per-kolom), realtime tabel ini bisa berhenti mengirim - daftar tetap benar lewat
  // muat ulang ini. Gagal muat = daftar lama dipertahankan (bukan dikosongkan).
  const muatAdmins=async()=>{
    const{data,error}=await supabase.from("admins").select(KOLOM_ADMIN).order("created_at",{ascending:true});
    if(error){console.error("[SystemTab] gagal memuat admins:",error);return;}
    setAdmins((data??[]) as never[]);
  };
  useEffect(()=>{
    const fetchAll=async()=>{
      setLoading(true);
      // (T4 Inventaris 30 Okt 2026) Master Mesin & data mesin/maintenance_log lama tidak dimuat lagi - pengganti: menu Inventaris & Maintenance
      await muatAdmins();
      setLoading(false);
    };
    fetchAll();
    // refetch silent (gak toggle `loading` full-tab) tiap ada perubahan tabel admins.
    const ch=supabase.channel("realtime-maintenance-log")
      .on("postgres_changes",{event:"*",schema:"public",table:"admins"},()=>{muatAdmins();})
      .subscribe();
    return()=>{supabase.removeChannel(ch);};
  },[]);

  const subTabs=[
    {id:"masteruser",label:"👤 Master User"},
    {id:"pekerja",label:"👥 Master Pekerja"},
    {id:"stok",label:"📦 Stok"},
    {id:"kapasitas",label:"🗄 Database"},
    {id:"recycle",label:"🗑 Recycle Bin"},
    {id:"timeraktif",label:"⏱ Timer Aktif"},
    {id:"appdocs",label:"📄 Dokumentasi App"},
    {id:"kesehatan",label:"🩺 Kesehatan Data"},
  ];

  return(
    <div className="fi">
      {/* Backup Excel Button */}
      <div style={{display:"flex",justifyContent:"flex-end",marginBottom:12}}>
        <button onClick={async()=>{
          try{
            // Dynamic import SheetJS
            const XLSX=(window as any).XLSX;
            if(!XLSX){alert("SheetJS belum dimuat, coba refresh halaman.");return;}
            const wb=XLSX.utils.book_new();

            // Sheet 1: Work Orders
            const woRows:any[]=[];
            woRows.push(["NO WO","PROYEK","TARGET","TOTAL PANEL","AVG PROGRESS","STATUS"]);
            woData?.forEach((w:any)=>{
              const pct=woOverall(w);
              const status=pct===100?"Selesai":isDelayed(w.target)?"Terlambat":isUrgent(w.target)?"Mendesak":"On Track";
              woRows.push([w.wo,w.proyek,w.target,(w.panels||[]).length+' panel',pct+'%',status]);
            });
            const ws1=XLSX.utils.aoa_to_sheet(woRows);
            XLSX.utils.book_append_sheet(wb,ws1,"Work Orders");

            // Sheet 2: Detail Progress per Panel
            const panelRows:any[]=[];
            panelRows.push(["WO","PROYEK","PANEL","TIPE","QTY","OVERALL",...ALL_PROSES]);
            (window as any).__vt_woData?.forEach((w:any)=>{
              (w.panels||[]).forEach((p:any)=>{
                const pd=calcPanelProgress(p);
                const overall=panelOverall(p);
                panelRows.push([w.wo,w.proyek,p.nama||p.name,p.tipe,
                  Object.values(p.checklist||{}).reduce((a:any,c:any)=>a+(c.qty||0),0),
                  overall+'%',...ALL_PROSES.map(pr=>(pd[pr]||0)+'%')]);
              });
            });
            const ws2=XLSX.utils.aoa_to_sheet(panelRows);
            XLSX.utils.book_append_sheet(wb,ws2,"Progress Panel");

            // Sheet 3: Pekerja
            const pkrRows:any[]=[];
            pkrRows.push(["NAMA","DIVISI"]);
            pekerja?.forEach((p:any)=>{
              const dc=(DIVISI_CONFIG as any)[p.divisi];
              pkrRows.push([p.nama,dc?.label||p.divisi]);
            });
            const ws3=XLSX.utils.aoa_to_sheet(pkrRows);
            XLSX.utils.book_append_sheet(wb,ws3,"Master Pekerja");

            // Sheet 4: Activity Log
            // 7 Okt 2026 - activity_log sekarang baru dimuat saat tab ini dibuka (useActivityLog). Kalau
            // export ditekan sebelum muatan pertama selesai, ambil dulu (tunggu) - jangan ekspor sheet kosong.
            const logSumber:any[]=(activityLogSiap===false&&muatActivityLog)?(await muatActivityLog())||activityLog||[]:(activityLog||[]);
            const logRows:any[]=[];
            logRows.push(["WAKTU","USER","AKSI","DESKRIPSI","MODULE","HALAMAN"]);
            logSumber.slice(0,200).forEach((l:any)=>{
              logRows.push([l.created_at,l.user_name,l.action,l.description,l.module,l.halaman]);
            });
            const ws4=XLSX.utils.aoa_to_sheet(logRows);
            XLSX.utils.book_append_sheet(wb,ws4,"Activity Log");

            // Download
            const tgl=new Date().toISOString().slice(0,10);
            XLSX.writeFile(wb,`Vista_Teknik_Backup_${tgl}.xlsx`);

            // Activity log
            const sess=JSON.parse(localStorage.getItem("vista_admin_session")||"{}");
            await activityLogService.insert({
              user_name:user?.name||user?.nama||sess?.nama||"Admin",
              action:"BACKUP DATA",
              description:"Export backup data ke Excel",
              module:"system",halaman:"System"
            });
          }catch(e){
            alert("Gagal export: "+(e as any).message);
          }
        }}
        style={{display:"flex",alignItems:"center",gap:8,padding:"8px 16px",
          background:"#16a34a",color:"#fff",border:"none",borderRadius:8,
          cursor:"pointer",fontSize:12,fontWeight:700}}>
          📥 Backup ke Excel
        </button>
      </div>

      <div style={{display:"flex",gap:0,marginBottom:20,background:"var(--card-bg,#fff)",borderRadius:10,border:"1px solid var(--border-color,#e2e8f0)",overflow:"hidden"}}>
        {subTabs.map(t=>(
          <button key={t.id} onClick={()=>setSubTab(t.id)}
            style={{flex:1,padding:"10px 16px",border:"none",cursor:"pointer",fontSize:12,fontWeight:700,
              background:subTab===t.id?"#1d4ed8":"transparent",
              color:subTab===t.id?"#fff":"#64748b",
              borderRight:"1px solid #e2e8f0",transition:"all .15s"}}>
            {t.label}
          </button>
        ))}
      </div>
      {loading?(
        <div style={{textAlign:"center",padding:"40px",color:"#94a3b8"}}>Memuat data...</div>
      ):(
        <>
          {subTab==="masteruser"&&<MasterUserTab admins={admins} setAdmins={setAdmins} muatUlangAdmins={muatAdmins} user={user} pekerja={pekerja}/>}

          {subTab==="pekerja"&&<MasterPekerja pekerja={pekerja} setPekerja={setPekerja} createPekerja={createPekerja} updatePekerja={updatePekerja} removePekerja={removePekerja} logActivity={logActivity} log={null} user={user}/>}
          {subTab==="stok"&&<InventarisWrapper user={user} activityLog={activityLog}/>}
          {subTab==="kapasitas"&&<KapasitasPekerjaanTab/>}
          {subTab==="recycle"&&<RecycleBinTab user={user}/>}
          {subTab==="timeraktif"&&<TimerAktifTab user={user}/>}
          {subTab==="appdocs"&&<AppDocumentationTab/>}
          {subTab==="kesehatan"&&<KesehatanDataTab/>}
        </>
      )}
    </div>
  );
}
