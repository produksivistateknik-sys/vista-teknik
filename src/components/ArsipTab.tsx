import { useState, useEffect, useMemo, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { activityLogService } from '../services/activityLogService'
import { DIVISI_CONFIG } from '../constants/panelTypes'
import { FotoZoomViewer } from './FotoZoomViewer'
import { isVideoFoto, isGenericFoto, ekstensiMedia } from '../lib/mediaThumb'
import { unduhZipArsip, segmenZipAman, BATAS_ZIP_FILE, type ItemZipArsip } from '../lib/downloadHelpers'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { buildDayColumns, colIndexForDate, gambarTimelineGanttPdf, type BarisGanttPdf } from '../lib/ganttArsipPdf'
import { hitungGanttArsip, rentangGantt, TEKS_KEADAAN, LEGENDA_GANTT, TEKS_TIDAK_BERLAKU_GANTT, teksSelesaiBar, labelHariBar, labelSingkatanBar, type BarisGantt, type DataGanttArsip } from '../lib/ganttArsip'
import { siapkanKop, gambarKopPenuh, gambarKopRingkas, TINGGI_KOP_RINGKAS, type AsetKop } from '../lib/kopSurat'
import { fetchAllPaged } from '../lib/fetchAllPaged'
import { muatDaftarArsip, muatPanelArsipPenuh, type PanelArsipRingan } from '../lib/arsipData'
import { CSS_ARSIP_FOLDER, JalurArsip, KotakFolder, type LangkahJalur } from './arsip/ArsipFolder'
import { muatItemRekap, type ItemRekap } from '../lib/rekapPermintaanArsip'
import { muatKoreksiDisetujui, type KoreksiPermintaan } from '../lib/koreksiPermintaan'
import { susunRekapTampil } from '../lib/rekapTampil'
import { TabelRekapPermintaan } from './RekapPermintaanTabel'
import { bagianQualityCenter, totalFotoUnik, pisahDokumenPanel, normNama, type FotoArsip, type GrupFoto, type KunciBagian, type BagianQc } from '../lib/arsipFoto'
import { labelDivisi, teksTeratasi } from '../lib/kendalaProduksi'

const QC_STATUS_LABEL:Record<string,{label:string,color:string,bg:string}>={
  to_do:{label:"To Do",color:"#64748b",bg:"#f1f5f9"},
  in_progress:{label:"In Progress",color:"#ea580c",bg:"#fff7ed"},
  complete:{label:"Complete",color:"#16a34a",bg:"#f0fdf4"},
};

// (3 Des 2026, tahap 3) QC_ITEMS_ARSIP / bagian Quality Center / jumlah foto pindah ke lib/arsipFoto (satu sumber, per bagian).

const pesanGalat=(e:unknown)=>e instanceof Error?e.message:String((e as {message?:string})?.message??e)

export function ArsipTab({user,refetchWO}:any){
  // Engineering baca-saja (REVISI 4 Sep 2026 - "WO Digital > Arsip" reuse komponen ini apa
  // adanya) - Unarchive (kembalikan panel ke produksi aktif) tetap admin-only.
  const canUnarsip=["admin"].includes(user?.divisi);
  // (3 Des 2026, redesign Arsip tahap 1) panelList = kolom RINGAN (lib/arsipData); baris penuh (foto/checklist utk jumlah foto,
  // Detail QC, Durasi) dimuat MALAS saat kartu WO dibuka -> penuh[id]. Tampilan & fungsi lama tidak berubah.
  const[panelList,setPanelList]=useState<PanelArsipRingan[]>([]);
  const[galatDaftar,setGalatDaftar]=useState<string|null>(null);
  const[galatDokumen,setGalatDokumen]=useState<string|null>(null); // terpisah: berhasil memuat daftar tidak menghapus galat dokumen
  const[hilang,setHilang]=useState<Record<number,boolean>>({}); // panel tidak ada lagi di arsip (mis. di-Unarchive admin lain)
  const[penuh,setPenuh]=useState<Record<number,Record<string,unknown>>>({});
  const[muatWo,setMuatWo]=useState<Record<string,"muat"|"galat">>({}); // kunci = String(wo_id)
  const[loading,setLoading]=useState(true);
  const[search,setSearch]=useState("");
  const[unarsipLoadingId,setUnarsipLoadingId]=useState<number|null>(null);
  const[expandedWo,setExpandedWo]=useState<Record<string,boolean>>({}); // (tahap 2) = WO yang foldernya pernah dibuka (utk Coba lagi)
  // (3 Des 2026, tahap 2) lokasi folder: Arsip > WO > Panel > folder isi (Gambar WO / Rekap). Quality Center & Durasi masih modal lama.
  const[jalur,setJalur]=useState<{wo?:number|null;panel?:number;folder?:"qc"|"durasi"|"gambar"|"rekap";bagian?:KunciBagian}>({}); // wo null = panel tanpa WO
  // (tahap 3) divisi pengunggah galeri panel (pasang_komponen_photos) - tabel pekerja termasuk yang sudah dihapus, dimuat SEKALI
  // saat folder Quality Center pertama dibuka. Galat -> galeri masuk "Lainnya" + pesan (tidak menebak divisi).
  const[divisiPengunggah,setDivisiPengunggah]=useState<Map<string,string>|null>(null);
  const[galatPengunggah,setGalatPengunggah]=useState<string|null>(null);
  const muatPengunggahRef=useRef(false);
  const galatPengunggahRef=useRef(false); // dipakai ZIP: catat bila divisi pengunggah tak terbaca
  // (tahap 4) rekap permintaan barang per panel arsip - tabel BERSAMA dgn Rekap per Panel (components/RekapPermintaanTabel,
  // lib/rekapTampil). Dimuat saat folder dibuka (permintaan.panel_id_arsip -> item 'submit', berhalaman) + koreksi disetujui.
  const[rekapPanel,setRekapPanel]=useState<Record<number,{status:"muat"|"ok"|"galat";items:ItemRekap[];koreksi:Record<number,KoreksiPermintaan[]>;pesan?:string}>>({});
  const rekapTokenRef=useRef<Record<number,number>>({}); // hasil muat lama (Coba lagi saat masih memuat) dibuang
  const muatRekapPanel=async(p:{id:number;nama:string;wo_id:number|null},paksa=false)=>{
    if(!paksa&&rekapPanel[p.id]&&rekapPanel[p.id].status!=="galat")return;
    const token=(rekapTokenRef.current[p.id]||0)+1;rekapTokenRef.current[p.id]=token;
    const basi=()=>rekapTokenRef.current[p.id]!==token;
    setRekapPanel(r=>({...r,[p.id]:{status:"muat",items:[],koreksi:{}}}));
    try{
      // woId tidak dipakai muatItemRekap utk panel arsip (dicari lewat permintaan.panel_id_arsip); 0 = tanpa WO
      const items=await muatItemRekap([{id:p.id,nama:p.nama,woId:p.wo_id??0,arsip:true}]);
      const koreksi=items.length?await muatKoreksiDisetujui(items.map(it=>it.id)):{};
      if(basi())return;
      setRekapPanel(r=>({...r,[p.id]:{status:"ok",items,koreksi}}));
    }catch(e){
      if(basi())return;
      console.error("[Arsip] gagal memuat rekap permintaan panel",p.id,e);
      setRekapPanel(r=>({...r,[p.id]:{status:"galat",items:[],koreksi:{},pesan:pesanGalat(e)}}));
    }
  };
  const janjiPengunggahRef=useRef<Promise<Map<string,string>>|null>(null);
  const muatPengunggah=(paksa=false):Promise<Map<string,string>>=>{
    if(divisiPengunggah&&!paksa)return Promise.resolve(divisiPengunggah);
    if(janjiPengunggahRef.current)return janjiPengunggahRef.current; // sedang dimuat -> tunggu muatan yang sama
    const janji=muatPengunggahIsi();
    janjiPengunggahRef.current=janji;
    janji.finally(()=>{janjiPengunggahRef.current=null;});
    return janji;
  };
  const muatPengunggahIsi=async():Promise<Map<string,string>>=>{
    muatPengunggahRef.current=true;
    try{
      const rows=await fetchAllPaged((from,to)=>supabase.from("pekerja").select("id,nama,divisi").order("id").range(from,to));
      const m=new Map<string,string>();
      (rows||[]).forEach((r:{nama?:string|null;divisi?:string|null})=>{const k=normNama(r.nama);if(k&&r.divisi&&!m.has(k))m.set(k,r.divisi);});
      setDivisiPengunggah(m);setGalatPengunggah(null);galatPengunggahRef.current=false;
      return m;
    }catch(e){
      console.error("[Arsip] gagal memuat divisi pengunggah foto:",e);
      setGalatPengunggah("Divisi pengunggah galeri panel gagal dibaca - foto galeri panel ditampilkan di Lainnya. "+pesanGalat(e));
      const kosong=new Map<string,string>();
      galatPengunggahRef.current=true;
      setDivisiPengunggah(kosong);
      return kosong;
    }finally{muatPengunggahRef.current=false;}
  };
  // (tahap 5) ZIP foto Quality Center - per panel (semua bagian) & per bagian; unduh di browser langsung dari R2 (lib/downloadHelpers
  // unduhZipArsip: maks 200 berkas / 300 MB, tanpa kompresi, video > 50 MB dilewati, URL ganda sekali). Hak unduh = hak lihat Arsip.
  const[zipProg,setZipProg]=useState<{label:string;selesai:number;total:number}|null>(null);
  const[zipPesan,setZipPesan]=useState(""); // teks wilayah status (selalu ada; pembaca layar)
  const zipJalanRef=useRef(false); // penjaga klik ganda (state zipProg baru terbaca setelah render)
  const isiZip=(bagian:BagianQc[]):ItemZipArsip[]=>bagian.flatMap(b=>b.grup.flatMap(g=>g.foto.map((f,i)=>({
    url:f.url,video:isVideoFoto(f as any),
    path:`${segmenZipAman(b.label)}/${segmenZipAman(g.judul)}/${String(i+1).padStart(3,"0")}.${ekstensiMedia(f as any)}`,
  }))));
  const unduhZip=async(p:any,kunci:KunciBagian|null)=>{
    if(zipJalanRef.current)return;
    const pf=penuh[p.id];if(!pf)return;
    zipJalanRef.current=true;
    const label0=p.nama;
    setZipProg({label:label0,selesai:0,total:0});setZipPesan(`Menyiapkan ZIP ${label0}…`);
    try{
      const peta=await muatPengunggah();
      const semua=bagianQualityCenter(pf,peta);
      const pilih=kunci?semua.filter(b=>b.kunci===kunci):semua;
      const items=isiZip(pilih);
      if(!items.length){setZipPesan("Tidak ada foto untuk diunduh.");return;}
      const nama=segmenZipAman(`Arsip_WO-${p.wo_number_snapshot||"tanpa"}_${p.nama}${kunci?"_"+(pilih[0]?.label||kunci):""}`)+".zip";
      const label=kunci?`${p.nama} - ${pilih[0]?.label||kunci}`:p.nama;
      const catatan=galatPengunggahRef.current?["Divisi pengunggah galeri panel tidak terbaca saat ZIP dibuat - foto galeri panel ada di folder Lainnya."]:[];
      setZipProg({label,selesai:0,total:items.length});
      const h=await unduhZipArsip(items,nama,(selesai,total)=>{
        setZipProg({label,selesai,total});
        if(selesai===total||selesai%10===0)setZipPesan(`Menyiapkan ZIP ${label}: ${selesai}/${total} berkas…`); // dibacakan per 10 berkas
      },catatan);
      if(h.ditolak){setZipPesan("ZIP tidak dibuat: "+h.ditolak);alert("ZIP tidak dibuat: "+h.ditolak);}
      else{
        const ket=`ZIP ${label} selesai: ${h.berhasil} berkas.`+(h.dilewati.length?` ${h.dilewati.length} berkas dilewati (lihat _catatan-unduhan.txt di dalam ZIP).`:"");
        setZipPesan(ket);
        if(h.dilewati.length)alert(ket);
      }
    }catch(e){
      console.error("[Arsip] gagal membuat ZIP:",e);
      setZipPesan("Gagal membuat ZIP: "+pesanGalat(e));
      alert("Gagal membuat ZIP: "+pesanGalat(e));
    }finally{setZipProg(null);zipJalanRef.current=false;}
  };
  const tombolZip=(p:any,kunci:KunciBagian|null,teks:string)=>(<>
    <button className="arfBtn arf-zip-btn" disabled={!!zipProg||!penuh[p.id]} onClick={()=>unduhZip(p,kunci)}
      title={`Unduh foto sebagai ZIP (maks ${BATAS_ZIP_FILE} berkas / 300 MB; video > 50 MB dilewati)`}>
      <i className="ti ti-file-zip" aria-hidden="true"/> {teks}
    </button>
    {!penuh[p.id]&&<span className="ket">Memuat rincian panel…</span>}
  </>);
  const memuatRef=useRef<Set<number|null>>(new Set()); // WO yang baris penuhnya sedang dimuat (penjaga klik ganda)
  const genRef=useRef<Record<string,number>>({}); // generasi muat per WO: Coba lagi membatalkan hasil muat lama
  // status WO utk badge Diarsipkan Penuh + penanda galat baca (satu state, satu setState per hasil)
  const[statusWo,setStatusWo]=useState<{map:Record<number,boolean>;galat:boolean;dimuat:boolean}>({map:{},galat:false,dimuat:false});
  const woArchivedMap=statusWo.map;
  const galatStatusWo=statusWo.galat;
  const[lightbox,setLightbox]=useState<{fotos:any[],index:number,label:string}|null>(null);

  // TRACKING DURASI PROSES PRODUKSI (15 Sep 2026, spesifikasi final - gantiin modal "Durasi
  // Pengerjaan" tabel simpel sebelumnya) - tampilan Gantt per-minggu, badge START-only (TANPA
  // bar, sesuai revisi user - "cuma butuh start aja"). Sumber start per baris (lihat laporan
  // investigasi, poin A):
  //  - POTONG/PAINTING/RAKIT/BUSBAR/WIRING CONTROL/WIRING POWER: fcs_timer_kerja_archived,
  //    MIN(mulai) per proses (BUSBAR tambahan MIN per tahap FABRIKASI/PLATING/HEATSHRINK/PASANG).
  //  - PASANG KOMPONEN: progress_checkpoint_log_archived (proses="PASANG KOMPONEN") - BUKAN
  //    checklist[kode].history, itu sering kosong walau checkpoint-nya ada (kebukti nyata:
  //    kode FS.4 panel 397 punya 2 baris checkpoint tapi history-nya kosong).
  //  - QC: qc_checklist._global.todo_at - TIDAK fallback ke complete_at (cuma 2.5% panel arsip
  //    yang punya todo_at, mayoritas baris QC akan kosong dan itu MEMANG benar, bukan bug).
  //  - PACKING: packing_done_at (satu-satunya timestamp packing yang pernah ada - gak ada
  //    "packing mulai" di manapun, user sudah setuju pakai tanggal packing_done_at ini).
  const[ganttDetailPanel,setGanttDetailPanel]=useState<any>(null);
  const[ganttLoading,setGanttLoading]=useState(false);
  const[ganttGalat,setGanttGalat]=useState<string|null>(null);
  // Data mentah arsip utk bar mulai->selesai (7 Okt 2026); bar dihitung hitungGanttArsip (lib/ganttArsip.ts).
  const[ganttData,setGanttData]=useState<DataGanttArsip|null>(null);
  const[ganttKendala,setGanttKendala]=useState<any[]>([]);

  // (tahap 3, tinjauan) token generasi: buka Durasi panel lain sebelum muat selesai -> hasil muat lama DIBUANG (dulu bisa menimpa
  // data panel baru & ikut terekspor PDF berkop panel lain). Galat tampil di halaman (+ Coba lagi), bukan "belum ada data".
  const ganttTokenRef=useRef(0);
  const openGanttDetail=async(p:any)=>{
    const token=++ganttTokenRef.current;
    const basi=()=>token!==ganttTokenRef.current;
    setGanttDetailPanel(p);
    setGanttLoading(true);
    setGanttGalat(null);
    setGanttData(null);
    setGanttKendala([]);
    const pageSize=1000;
    // 1. fcs_timer_kerja_archived - paginasi eksplisit (satu panel biasanya jauh di bawah 1000
    //    baris timer, tapi jangan asumsikan gak akan pernah lewat).
    let allTimer:any[]=[];
    let from=0;
    for(;;){
      const{data,error}=await supabase.from("fcs_timer_kerja_archived").select("proses,tahap,kode_komponen,mulai,selesai,progress").eq("panel_id",p.id).order("id",{ascending:true}).range(from,from+pageSize-1);
      if(basi())return;
      if(error){console.error("[Arsip Gantt] gagal memuat timer:",error);setGanttGalat("Gagal memuat data timer: "+error.message);setGanttLoading(false);return;}
      allTimer=allTimer.concat(data??[]);
      if(!data||data.length<pageSize)break;
      from+=pageSize;
    }
    // 2. progress_checkpoint_log_archived - SEMUA proses (7 Okt 2026): mulai Pasang Komponen + waktu tiap
    //    komponen mencapai 100% (tanggal SELESAI bar) - lihat lib/ganttArsip.ts.
    let allCp:any[]=[];
    from=0;
    for(;;){
      const{data,error}=await supabase.from("progress_checkpoint_log_archived").select("proses,kode_komponen,checkpoint,ts,tanggal").eq("panel_id",p.id).order("id",{ascending:true}).range(from,from+pageSize-1);
      if(basi())return;
      if(error){console.error("[Arsip Gantt] gagal memuat checkpoint:",error);setGanttGalat("Gagal memuat data pasang komponen: "+error.message);setGanttLoading(false);return;}
      allCp=allCp.concat(data??[]);
      if(!data||data.length<pageSize)break;
      from+=pageSize;
    }
    // 3. QC & Packing dibaca langsung dari kolom panel (qc_checklist/packing_done_at) di hitungGanttArsip.
    // 4. Kendala (23 Okt 2026): kendala_produksi panel ini (baris TIDAK dipindah saat arsip - panel arsip memakai id
    //    yang sama) + riwayat lama kendala_archived (catatan per tugas operator sebelum fitur Kendala). Dipaginasi.
    let kendalaAll:any[]=[];
    try{
      const[kBaru,kLama]=await Promise.all([
        fetchAllPaged((from,to)=>(supabase.from("kendala_produksi" as any).select("id,tanggal,divisi,teks,pencatat,teratasi_pada,teratasi_oleh") as any).eq("panel_id",p.id).is("dihapus_pada",null).order("id").range(from,to)),
        fetchAllPaged((from,to)=>supabase.from("kendala_archived").select("id,tanggal,divisi,divisi_label,proses,catatan,operator").eq("panel_id",p.id).order("id").range(from,to)),
      ]);
      kendalaAll=[
        ...kBaru.map((k:any)=>({tanggal:k.tanggal,divisi:k.divisi,divisi_label:labelDivisi(k.divisi),proses:null,operator:k.pencatat,
          catatan:k.teks+(k.teratasi_pada?" ("+teksTeratasi(k)+")":" (belum selesai)")})),
        ...kLama,
      ].sort((a,b)=>(a.tanggal||"").localeCompare(b.tanggal||""));
    }catch(err){if(basi())return;console.error("[Arsip Gantt] gagal memuat kendala:",err);setGanttGalat("Gagal memuat catatan kendala: "+pesanGalat(err));setGanttLoading(false);return;}
    if(basi())return;
    setGanttData({timer:allTimer,checkpoint:allCp});
    setGanttKendala(kendalaAll);
    setGanttLoading(false);
  };

  // buildDayColumns/colIndexForDate (kolom HARIAN Gantt) dipindah ke lib/ganttArsipPdf.ts (5 Okt 2026)
  // tanpa perubahan - dipakai bareng tampilan web di bawah & timeline PDF.
  const fmtTglFull=(iso:string|null|undefined)=>iso?new Date(iso).toLocaleDateString("id-ID",{day:"numeric",month:"long",year:"numeric"}):"-";
  const BULAN_LABEL=["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];

  // Baris export PDF/Excel (7 Okt 2026): diturunkan dari bar YANG SAMA dgn modal (hitungGanttArsip) -
  // tabel "Proses | Mulai | Selesai | Durasi" & timeline PDF tidak mungkin beda data. Busbar = 1 baris/tahap.
  type BarisEkspor=BarisGanttPdf&{tMulai:string,tSelesai:string,durasi:string};
  const buildGanttExportRows=(baris:BarisGantt[]):BarisEkspor[]=>{
    const rows:BarisEkspor[]=[];
    baris.forEach(b=>{
      if(!b.bars.length){const tb=!!b.tidakBerlaku;rows.push({proses:b.label,color:b.color,mulai:null,akhir:null,berjalan:false,label:tb?TEKS_TIDAK_BERLAKU_GANTT:"",tMulai:tb?TEKS_TIDAK_BERLAKU_GANTT:"Belum ada data",tSelesai:"-",durasi:"-"});return;}
      b.bars.forEach(x=>{
        // (12 Nov 2026) teks keadaan dari ganttArsip (TEKS_KEADAAN/teksSelesaiBar) - satu sumber dgn modal.
        // Bergaris = belum punya tanggal selesai; "dihitungUlang" yg sudah diberi tanggal (1b) digambar penuh.
        const berjalan=!x.selesai;
        rows.push({proses:x.labelTahap?`${b.label} - ${x.labelTahap}`:b.label,color:x.color,mulai:x.mulai,akhir:x.akhir,berjalan,
          label:x.singkatan?labelSingkatanBar(x):(!x.selesai&&x.keadaan!=="selesai"?TEKS_KEADAAN[x.keadaan].pendek:labelHariBar(x)),
          tMulai:fmtTglFull(x.mulai),
          tSelesai:teksSelesaiBar(x,fmtTglFull),
          durasi:`${x.hari} hari${x.keadaan!=="selesai"?` (${TEKS_KEADAAN[x.keadaan].pendek})`:""}`});
      });
    });
    return rows;
  };

  // KOP SURAT (7 Okt 2026): kop penuh (lib/kopSurat.ts) menempel tepi atas & kiri-kanan halaman 1, kop
  // ringkas di halaman lanjutan. Tabel & timeline dirapatkan (font 9 -> 8, baris timeline 6,4 mm) supaya
  // panel biasa tetap muat di halaman 1. Isi tabel/Gantt tidak berubah.
  const exportGanttPdf=async(panel:any,baris:BarisGantt[],kendala:any[])=>{
    try{await buatGanttPdf(panel,baris,kendala);}
    catch(e:any){console.error("Export PDF Tracking Durasi gagal:",e);alert("Gagal membuat PDF: "+(e?.message||e));}
  };
  const buatGanttPdf=async(panel:any,baris:BarisGantt[],kendala:any[])=>{
    const doc=new jsPDF();
    let aset:AsetKop|null=null;
    try{aset=await siapkanKop(doc);}
    catch(e:any){console.error("Kop surat gagal dimuat:",e);alert("Kop surat gagal dimuat ("+(e?.message||e)+") - PDF tetap dibuat tanpa kop.");}
    const atas=aset?gambarKopPenuh(doc,aset):6;
    const yHalBaru=aset?TINGGI_KOP_RINGKAS+6:20;
    const tinggiHal=doc.internal.pageSize.getHeight();
    doc.setFont("helvetica","normal");doc.setTextColor(0,0,0);
    doc.setFontSize(14);
    doc.text("Tracking Durasi Proses Produksi",14,atas+9);
    doc.setFontSize(10);
    doc.text(`${panel.nama} - WO ${panel.wo_number_snapshot} - ${panel.proyek_snapshot}`,14,atas+15);
    const rows=buildGanttExportRows(baris);
    autoTable(doc,{startY:atas+19,margin:{top:yHalBaru},head:[["Proses","Mulai","Selesai","Durasi"]],body:rows.map(r=>[r.proses,r.tMulai,r.tSelesai,r.durasi]),
      styles:{fontSize:8,cellPadding:1.5},headStyles:{fillColor:[29,78,216]}});
    // Visualisasi timeline (5 Okt 2026; bar mulai->selesai 7 Okt 2026) di antara tabel & Catatan Kendala.
    let afterY=gambarTimelineGanttPdf(doc,rows,(doc as any).lastAutoTable.finalY+7,undefined,{yHalamanBaru:yHalBaru});
    if(afterY>tinggiHal-30){doc.addPage();afterY=yHalBaru+2;}
    doc.setFontSize(12);
    doc.text("Catatan Kendala per Divisi",14,afterY);
    if(kendala.length===0){
      doc.setFontSize(10);
      doc.text("Belum ada catatan kendala untuk panel ini.",14,afterY+7);
    }else{
      autoTable(doc,{startY:afterY+4,margin:{top:yHalBaru},head:[["Tanggal","Divisi","Operator","Catatan"]],
        body:kendala.map(k=>[k.tanggal||"-",k.divisi_label||k.divisi||"-",k.operator||"-",k.catatan||"-"]),
        styles:{fontSize:8.5},headStyles:{fillColor:[29,78,216]}});
    }
    if(aset){
      const n=doc.getNumberOfPages();
      for(let i=2;i<=n;i++){doc.setPage(i);gambarKopRingkas(doc,aset,`Tracking Durasi Proses Produksi \u00b7 ${panel.nama} \u00b7 WO ${panel.wo_number_snapshot}`);}
    }
    doc.save(`Durasi_${(panel.nama||"panel").replace(/[\/\\?%*:|"<>]/g,"_")}.pdf`);
  };

  const exportGanttExcel=(panel:any,baris:BarisGantt[],kendala:any[])=>{
    const XLSX=(window as any).XLSX;
    if(!XLSX){alert("SheetJS belum dimuat, coba refresh halaman.");return;}
    const wb=XLSX.utils.book_new();
    const rows=buildGanttExportRows(baris);
    const ws1=XLSX.utils.aoa_to_sheet([["Proses","Mulai","Selesai","Durasi"],...rows.map(r=>[r.proses,r.tMulai,r.tSelesai,r.durasi])]);
    XLSX.utils.book_append_sheet(wb,ws1,"Durasi Proses");
    const ws2=XLSX.utils.aoa_to_sheet([["Tanggal","Divisi","Operator","Catatan"],...kendala.map(k=>[k.tanggal||"-",k.divisi_label||k.divisi||"-",k.operator||"-",k.catatan||"-"])]);
    XLSX.utils.book_append_sheet(wb,ws2,"Catatan Kendala");
    XLSX.writeFile(wb,`Durasi_${(panel.nama||"panel").replace(/[\/\\?%*:|"<>]/g,"_")}.xlsx`);
  };
  const[wiList,setWiList]=useState<any[]>([]);
  const[revList,setRevList]=useState<any[]>([]);

  // Dokumen Gambar Teknik (REVISI 4 Sep 2026) - work_instructions.panel_id di-set NULL kalau
  // panelnya diarsipkan (lihat migration 20260904060000, fix cascade-delete), jadi dicari
  // balik lewat wo_id (bukan panel_id) - SEMUA revisi ditampilkan (bukan cuma current), ini
  // riwayat historis. Fetch independen dari panelList/panels_archived, tabel kecil, gak perlu
  // paginasi .range() sekelas itu.
  // (3 Des 2026) cek galat + paginasi (tabel terus tumbuh); dulu galat diam -> daftar dokumen kosong tanpa pesan.
  const fetchDokumen=async()=>{
    try{
      const[wi,rev]=await Promise.all([
        fetchAllPaged((from,to)=>supabase.from("work_instructions").select("id,wo_id,panel_id,judul,created_at").order("id").range(from,to)),
        fetchAllPaged((from,to)=>supabase.from("wi_revisions").select("*").order("revision_number",{ascending:false}).order("id").range(from,to)),
      ]);
      setWiList(wi||[]);
      setRevList(rev||[]);
      setGalatDokumen(null);
    }catch(e){console.error("[Arsip] gagal memuat dokumen gambar teknik:",e);setGalatDokumen("Gagal memuat dokumen gambar teknik: "+pesanGalat(e));}
  };
  useEffect(()=>{fetchDokumen();},[]);

  const fetchPanelArsip=async(awal=false)=>{
    if(!awal)setLoading(true); // muat pertama: loading sudah true dari state awal
    try{
      const daftar=await muatDaftarArsip();
      setPanelList(daftar);
      setGalatDaftar(null);
      setLoading(false);
      return daftar;
    }catch(e){
      console.error("[Arsip] gagal memuat daftar panel arsip:",e);
      setGalatDaftar("Gagal memuat arsip: "+pesanGalat(e));
    }
    setLoading(false);
  };
  // Coba lagi (banner galat): muat ulang daftar & dokumen; kartu WO yang sedang terbuka ikut memuat baris penuh panel baru.
  const cobaLagi=async()=>{
    fetchDokumen();
    const daftar=await fetchPanelArsip();
    if(!daftar)return;
    setPenuh({});setHilang({});setMuatWo({});setRekapPanel({}); // rekap panel ikut dimuat ulang saat dibuka
    Object.keys(expandedWo).filter(k=>expandedWo[k]).forEach(k=>muatPenuhWo(k==="null"?null:Number(k),daftar,true));
  };
  // Baris penuh panel-panel satu WO (sekali per sesi; gagal -> pesan + bisa dicoba lagi).
  // paksa=true (Coba lagi): abaikan penuh/hilang lama (baru saja dikosongkan).
  const muatPenuhWo=async(woId:number|null,daftar:PanelArsipRingan[]=panelList,paksa=false)=>{
    const ids=daftar.filter(p=>p.wo_id===woId&&(paksa||(!penuh[p.id]&&!hilang[p.id]))).map(p=>p.id);
    if(!ids.length||(memuatRef.current.has(woId)&&!paksa))return;
    memuatRef.current.add(woId);
    const kunci=String(woId);
    const gen=(genRef.current[kunci]||0)+1;genRef.current[kunci]=gen;
    const basi=()=>genRef.current[kunci]!==gen;
    setMuatWo(m=>({...m,[String(woId)]:"muat"}));
    try{
      const rows=await muatPanelArsipPenuh(ids);
      if(basi())return; // sudah ada muat yang lebih baru (Coba lagi)
      setPenuh(prev=>{const n={...prev};rows.forEach((r)=>{n[Number(r.id)]=r;});return n;});
      const ada=new Set(rows.map(r=>Number(r.id)));
      const tak=ids.filter(id=>!ada.has(id));
      if(tak.length)setHilang(h=>{const n={...h};tak.forEach(id=>{n[id]=true;});return n;});
      setMuatWo(m=>{const n={...m};delete n[String(woId)];return n;});
    }catch(e){
      if(basi())return;
      console.error("[Arsip] gagal memuat rincian panel WO",woId,e);
      setMuatWo(m=>({...m,[String(woId)]:"galat"}));
    }finally{if(!basi())memuatRef.current.delete(woId);}
  };
  useEffect(()=>{fetchPanelArsip(true);},[]);

  useEffect(()=>{
    let batal=false; // balasan lama (daftar berganti) tidak menimpa yang baru
    const woIds=[...new Set(panelList.map((p:any)=>p.wo_id).filter(Boolean))];
    if(woIds.length===0){setStatusWo({map:{},galat:false,dimuat:true});return;}
    supabase.from("work_orders").select("id,is_archived").in("id",woIds).then(({data,error}:any)=>{
      if(batal)return;
      if(error){console.error("[Arsip] gagal memuat status WO (badge Diarsipkan Penuh):",error);setStatusWo(st=>({...st,galat:true}));return;}
      const m:Record<number,boolean>={};
      (data??[]).forEach((w:any)=>{m[w.id]=!!w.is_archived;});
      setStatusWo({map:m,galat:false,dimuat:true});
    });
    return()=>{batal=true;};
  },[panelList]);

  const unarsipkan=async(p:any)=>{
    if(!confirm(`Kembalikan panel "${p.nama}" ke tampilan aktif? Semua data (checklist, progress, riwayat timer, QC) dikembalikan utuh.`))return;
    setUnarsipLoadingId(p.id);
    // (12 Okt 2026) lewat unarsip_panel_aman: sekaligus menyambung kembali permintaan barang panel ini.
    const{error}=await supabase.rpc("unarsip_panel_aman" as any,{p_panel_id:p.id} as any);
    if(error){setUnarsipLoadingId(null);alert("Gagal unarchive: "+error.message);return;}
    const sess=JSON.parse(localStorage.getItem("vista_admin_session")||"{}");
    const uname=user?.name||user?.nama||sess?.nama||"Admin";
    await activityLogService.insert({
      user_name:uname,action:"UNARCHIVE PANEL",
      description:"Kembalikan panel "+p.nama+" dari arsip ke WO "+(p.wo_number_snapshot||"")+" - "+(p.proyek_snapshot||""),
      module:"wo",halaman:"Manajemen WO",proyek:p.proyek_snapshot||"",panel:p.nama,wo_number:p.wo_number_snapshot||"",
    });
    setPanelList(prev=>prev.filter((x:any)=>x.id!==p.id));
    setUnarsipLoadingId(null); // (tinjauan) tombol baru aktif lagi setelah log & daftar diperbarui - cegah klik ganda
    const sisaWo=panelList.filter(x=>x.wo_id===p.wo_id&&x.id!==p.id).length;
    setJalur(j=>j.panel===p.id?(sisaWo>0?{wo:p.wo_id}:{}):j);
    setPenuh(prev=>{const n={...prev};delete n[p.id];return n;});
    if(refetchWO)await refetchWO();
    alert("Panel "+p.nama+" berhasil dikembalikan ke tampilan aktif.");
  };

  const grouped=useMemo(()=>{
    const map:Record<number,{wo_id:number,wo_number:string,proyek:string,panels:any[]}>={};
    panelList.forEach((p:any)=>{
      if(!map[p.wo_id])map[p.wo_id]={wo_id:p.wo_id,wo_number:p.wo_number_snapshot,proyek:p.proyek_snapshot,panels:[]};
      map[p.wo_id].panels.push(p);
    });
    return Object.values(map).sort((a,b)=>{
      const latestA=Math.max(...a.panels.map(p=>new Date(p.diarsipkan_pada).getTime()));
      const latestB=Math.max(...b.panels.map(p=>new Date(p.diarsipkan_pada).getTime()));
      return latestB-latestA;
    });
  },[panelList]);

  const qCari=search.trim().toLowerCase();
  const filtered=grouped.filter(g=>
    !qCari||g.wo_number?.toLowerCase().includes(qCari)||g.proyek?.toLowerCase().includes(qCari)||
    g.panels.some((p:any)=>p.nama?.toLowerCase().includes(qCari))
  );
  // Folder yang sedang dibuka (hilang bila panel/WO sudah tidak ada di arsip, mis. di-Unarchive) -> naik ke tingkat yang masih ada.
  const woBuka=jalur.wo!==undefined?grouped.find(g=>g.wo_id===jalur.wo)||null:null;
  const panelBuka=woBuka&&jalur.panel!=null?woBuka.panels.find((p:any)=>p.id===jalur.panel)||null:null;
  const bukaWo=(woId:number|null)=>{setSearch("");setJalur({wo:woId});setExpandedWo(prev=>({...prev,[String(woId)]:true}));muatPenuhWo(woId);};
  const keJalur=(j:typeof jalur)=>{setSearch("");setJalur(j);}; // pindah tingkat lewat jalur = kata cari dikosongkan
  const qcLabelOf=(p:{qc_status?:string|null})=>(QC_STATUS_LABEL[p.qc_status||"to_do"]||QC_STATUS_LABEL.to_do);
  const nadaQc=(st:string|null|undefined)=>st==="complete"?"hijau":st==="in_progress"?"kuning":"abu";
  const ketTungguOf=(p:{id:number},woId:number|null)=>hilang[p.id]?"Panel ini tidak ada lagi di arsip (mungkin sudah di-Unarchive) - muat ulang halaman":muatWo[String(woId)]==="galat"?"Gagal memuat rincian panel - tekan Coba lagi":"Memuat rincian panel...";
  // Daftar dokumen gambar teknik satu WO (semua revisi, Berlaku hijau) - tampilan sama dgn sebelumnya.
  // Galeri foto (thumbnail malas; video & dokumen ditandai) - klik = penampil foto (lightbox) / buka berkas.
  const galeriFoto=(fotos:FotoArsip[],label:string)=>fotos.length===0?<div className="arf-rev-k">Belum ada foto</div>:(
    <div className="arf-galeri">
      {fotos.map((f,fi)=>{
        const fVideo=isVideoFoto(f as any);const fGeneric=isGenericFoto(f as any);
        return(
          <button type="button" key={f.url+fi} className="arfBtn arf-tile" title={[f.uploaded_by?`oleh ${f.uploaded_by}`:"",f.uploaded_at?new Date(f.uploaded_at).toLocaleDateString("id-ID"):""].filter(Boolean).join(" · ")||undefined}
            aria-label={`${label} ${fVideo?"video":fGeneric?"dokumen":"foto"} ${fi+1}${f.uploaded_by?` oleh ${f.uploaded_by}`:""}`}
            onClick={()=>{if(fGeneric)window.open(f.url,"_blank");else setLightbox({fotos,index:fi,label});}}>
            {fVideo?(<><video src={f.url} muted preload="metadata"/><i className="ti ti-player-play-filled arf-tile-ik" aria-hidden="true"/></>)
              :fGeneric?<i className="ti ti-file-text" style={{fontSize:22}} aria-hidden="true"/>
              :<img src={(f.thumb as string)||f.url} alt="" loading="lazy" decoding="async"/>}
          </button>
        );
      })}
    </div>
  );
  const kotakGrup=(g:GrupFoto)=>(
    <div key={g.kunci} className="arf-grup vkb-pk">
      <div className="arf-grup-h">
        <span className="jd">{g.judul}</span>
        {g.progres!=null&&<span className="arf-lc abu">{Math.round(g.progres)}%</span>}
        <span className="arf-rev-k">{g.foto.length} foto</span>
      </div>
      {g.ket&&<div className="arf-rev-k" style={{marginTop:0,marginBottom:6}}>↔ {g.ket}</div>}
      {g.catatan&&<div className="arf-catatan">{g.catatan}</div>}
      {galeriFoto(g.foto,g.judul)}
    </div>
  );
  // Folder Quality Center: 6 bagian (+ Lainnya bila ada isi); bagian kosong abu-abu "kosong". Total = foto unik (dipakai bersama sekali).
  const halamanQc=(p:any)=>{
    const pf=penuh[p.id];
    if(!pf)return <div className="arf-kosong vkb-pk">{ketTungguOf(p,p.wo_id)}</div>;
    if(!divisiPengunggah)return <div className="arf-kosong vkb-pk">Memuat data pengunggah foto...</div>;
    const bagian=bagianQualityCenter(pf,divisiPengunggah);
    const g:{status?:string;todo_at?:string;complete_at?:string;updated_by?:string}=(pf.qc_checklist as {_global?:Record<string,string>}|null)?._global||{};
    const sb=QC_STATUS_LABEL[g.status||"to_do"]||QC_STATUS_LABEL.to_do;
    const fmtTgl=(iso:string)=>iso?new Date(iso).toLocaleDateString("id-ID",{day:"numeric",month:"short",year:"numeric"})+" "+new Date(iso).toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit"}):"";
    const b=jalur.bagian?bagian.find(x=>x.kunci===jalur.bagian):null;
    return(<>
      {galatPengunggah&&<div role="alert" className="arf-galat">{galatPengunggah} <button className="arfBtn arf-ulang" onClick={()=>muatPengunggah(true)}>Coba lagi</button></div>}
      <div className="arf-kepala vkb-pk">
        <span className={"arf-lc "+(g.status==="complete"?"hijau":g.status==="in_progress"?"kuning":"abu")}>QC: {sb.label}</span>
        {g.todo_at&&<span className="ket">To Do: {fmtTgl(g.todo_at)}</span>}
        {g.complete_at&&<span className="ket">Selesai: {fmtTgl(g.complete_at)}</span>}
        {g.updated_by&&<span className="ket">oleh {g.updated_by}</span>}
        <span className="ket">Total {totalFotoUnik(bagian)} foto (foto yang dipakai bersama dihitung sekali)</span>
        {b?(b.jumlah>0&&tombolZip(p,b.kunci,"Unduh ZIP bagian ini")):tombolZip(p,null,"Unduh ZIP semua bagian")}
      </div>
      {!b?(
        <div className="arf-grid">
          {bagian.map(x=>(
            <KotakFolder key={x.kunci} judul={x.label} kosong={x.jumlah===0}
              sub={<>{x.jumlah} foto{x.progres!=null?` · progres ${Math.round(x.progres)}%`:""}</>}
              lencana={x.jumlah===0?[{teks:"kosong",nada:"abu"}]:x.grup.some(gr=>gr.bersama&&gr.foto.length)?[{teks:"ada foto dipakai bersama",nada:"abu"}]:undefined}
              onBuka={()=>keJalur({wo:p.wo_id,panel:p.id,folder:"qc",bagian:x.kunci})}/>
          ))}
        </div>
      ):(
        <div className="arf-dok">
          {b.progres!=null&&<div className="arf-rev-k" style={{marginTop:0}}>Progres {b.label}: {Math.round(b.progres)}%</div>}
          {b.grup.length===0?<div className="arf-kosong vkb-pk">Tidak ada komponen untuk bagian ini di panel ini.</div>:b.grup.map(kotakGrup)}
        </div>
      )}
    </>);
  };
  // Daftar dokumen gambar teknik (semua revisi, Berlaku hijau) - dipakai folder Gambar WO (tahap 3: per panel + Lainnya).
  const daftarDokumen=(docs:any[])=>{
    return(
      <div className="arf-dok">
        {docs.map((wi:any)=>{
          const revs=revList.filter((r:any)=>r.work_instruction_id===wi.id).sort((a:any,b:any)=>b.revision_number-a.revision_number);
          return(
            <div key={wi.id} className="arf-dok-i vkb-pk">
              <div className="arf-dok-j">{wi.judul}</div>
              <div className="arf-dok">
                {revs.map((r:any)=>(
                  <div key={r.id} className={"arf-rev"+(r.is_current?" ok":"")}>
                    <div style={{minWidth:0}}>
                      <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap" as const}}>
                        <span className={"arf-lc "+(r.is_current?"hijau":"abu")}>{r.is_current?"Berlaku":"Tidak Berlaku"}</span>
                        {r.rev_mark&&<span className="arf-rev-k">{r.rev_mark}</span>}
                      </div>
                      <div className="arf-rev-k">oleh {r.uploaded_by} · {r.uploaded_at?new Date(r.uploaded_at).toLocaleDateString("id-ID"):"—"}</div>
                    </div>
                    <button className="arfBtn arf-lihat" onClick={()=>window.open(r.file_url,"_blank")}>Lihat →</button>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // (3 Des 2026, tahap 2) daftar kartu WO + tabel panel (gaya "enterprise" 15 Sep) diganti tampilan FOLDER (components/arsip/
  // ArsipFolder): Arsip > WO > Panel > Quality Center / Durasi pengerjaan / Gambar WO / Rekap permintaan barang. thS/td tabel lama dihapus.

  return(
    <div className="fi">
     <div className="arf">
      <style>{CSS_ARSIP_FOLDER}</style>
      <div className="arf-hdr vkb-pk" style={{position:"relative" as const,overflow:"hidden",background:"linear-gradient(135deg,#eff6ff,#dbeafe)",border:"1px solid #bfdbfe",borderRadius:14,padding:"20px 24px",marginBottom:18,display:"flex",alignItems:"center",gap:16,flexWrap:"wrap" as const}}>
        <div style={{width:56,height:56,borderRadius:14,background:"#1d4ed8",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,boxShadow:"0 4px 12px #1d4ed84d",zIndex:1}}>
          <i className="ti ti-archive" style={{fontSize:28,color:"#fff"}}/>
        </div>
        <div style={{flex:"1 1 220px",minWidth:200,zIndex:1}}>
          <div style={{fontSize:19,fontWeight:800,color:"#1e293b"}}>Arsip</div>
          <div style={{fontSize:12.5,fontWeight:500,color:"#334155",marginTop:2}}>Buka folder WO, lalu panel - isi arsip per panel ada di dalamnya</div>
        </div>
        {(!woBuka||!panelBuka)&&<input value={search} onChange={e=>setSearch(e.target.value)} placeholder={woBuka?"🔍 Cari panel di WO ini...":"🔍 Cari WO/proyek/panel..."} aria-label={woBuka?"Cari panel":"Cari WO, proyek, atau panel"}
          style={{height:40,padding:"0 14px",border:"1px solid #e2e8f0",borderRadius:8,fontSize:12.5,fontWeight:500,width:240,outline:"none",fontFamily:"inherit",background:"#fff",color:"#1e293b",zIndex:1,maxWidth:"100%"}}/>}
        <div style={{position:"absolute" as const,right:-24,top:-30,width:150,height:150,borderRadius:"50%",background:"#1d4ed81a"}}/>
        <div style={{position:"absolute" as const,right:60,bottom:-40,width:100,height:100,borderRadius:"50%",background:"#1d4ed812"}}/>
      </div>

      <div>{/* pembungkus: banner bukan anak langsung .arf (aturan gelap globalCss .fi > div > div memaksa warna kartu) */}
      {[galatDaftar,galatDokumen,galatStatusWo?"Gagal memuat status WO - badge Diarsipkan Penuh mungkin tidak tepat.":null].filter(Boolean).map((g,i)=>(
        <div key={i} role="alert" className="arf-galat">
          {g} <button className="arfBtn arf-ulang" onClick={()=>{cobaLagi();}}>Coba lagi</button>
        </div>
      ))}
      </div>
      <div>
        {(()=>{
          const langkah:LangkahJalur[]=[{label:"Arsip",onBuka:()=>keJalur({})}];
          if(woBuka)langkah.push({label:(woBuka.wo_number?"WO "+woBuka.wo_number:"Tanpa WO")+(woBuka.proyek?" — "+woBuka.proyek:""),onBuka:()=>keJalur({wo:woBuka.wo_id})});
          if(woBuka&&panelBuka)langkah.push({label:panelBuka.nama,onBuka:()=>keJalur({wo:woBuka.wo_id,panel:panelBuka.id})});
          const LABEL_FOLDER={qc:"Quality Center",durasi:"Durasi pengerjaan",gambar:"Gambar WO",rekap:"Rekap permintaan barang"};
          if(woBuka&&panelBuka&&jalur.folder)langkah.push({label:LABEL_FOLDER[jalur.folder],onBuka:jalur.bagian?()=>keJalur({wo:woBuka.wo_id,panel:panelBuka.id,folder:jalur.folder}):undefined});
          if(woBuka&&panelBuka&&jalur.folder==="qc"&&jalur.bagian){const pf0=penuh[panelBuka.id];const b=pf0?bagianQualityCenter(pf0,divisiPengunggah||new Map()).find(x=>x.kunci===jalur.bagian):null;if(b)langkah.push({label:b.label});}
          return <JalurArsip langkah={langkah}/>;
        })()}

        <div role="status" aria-live="polite" className="arf-sr">{zipPesan}</div>
        {zipProg&&<div aria-hidden="true" className="arf-zip">Menyiapkan ZIP {zipProg.label}: {zipProg.selesai}/{zipProg.total||"…"} berkas… (jangan tutup halaman)</div>}
        {loading?(
          <div className="arf-kosong vkb-pk">Memuat arsip...</div>
        ):!woBuka?(
          /* AKAR: folder per WO */
          filtered.length===0?(galatDaftar?null:
            <div className="arf-kosong vkb-pk">
              <i className="ti ti-archive-off" style={{fontSize:32,display:"block",marginBottom:8}}/>
              {search?`Tidak ada WO/proyek/panel yang cocok dengan "${search}".`:"Belum ada panel yang diarsipkan"}
            </div>
          ):(
            <div className="arf-grid">
              {filtered.map(g=>{
                const woPenuh=!!woArchivedMap[g.wo_id];
                return(
                  <KotakFolder key={String(g.wo_id)} judul={g.proyek||"Tanpa nama proyek"} sub={<>{g.wo_number?"WO "+g.wo_number:"Tanpa WO"}<br/>{g.panels.length} panel diarsipkan</>} /* (4 Des 2026) nama proyek = judul tebal, sama dgn nama panel */
                    lencana={statusWo.dimuat&&g.wo_id!=null?[woPenuh?{teks:"Diarsipkan Penuh",nada:"merah"}:{teks:"Sebagian Diarsip - WO masih aktif",nada:"kuning"}]:[]}
                    onBuka={()=>bukaWo(g.wo_id)}/>
                );
              })}
            </div>
          )
        ):!panelBuka?(
          /* WO: folder per panel */
          <>
            <div className="arf-kepala vkb-pk">
              <span className="nm">{woBuka.wo_number?"WO "+woBuka.wo_number:"Tanpa WO"}{woBuka.proyek?" — "+woBuka.proyek:""}</span>
              {statusWo.dimuat&&woBuka.wo_id!=null&&<span className={"arf-lc "+(woArchivedMap[woBuka.wo_id]?"merah":"kuning")}>{woArchivedMap[woBuka.wo_id]?"Diarsipkan Penuh":"Sebagian Diarsip - WO masih aktif"}</span>}
              <span className="ket">{woBuka.panels.length} panel diarsipkan</span>
            </div>
            {muatWo[String(woBuka.wo_id)]==="galat"&&(
              <div role="alert" className="arf-galat">
                Gagal memuat rincian panel (jumlah foto, Quality Center, Durasi). <button className="arfBtn arf-ulang" onClick={()=>muatPenuhWo(woBuka.wo_id)}>Coba lagi</button>
              </div>
            )}
            {(()=>{
              const q=search.trim().toLowerCase();
              const daftar=woBuka.panels.filter((p)=>!q||String(p.nama||"").toLowerCase().includes(q));
              if(!daftar.length)return <div className="arf-kosong vkb-pk">Tidak ada panel yang cocok dengan "{search}".</div>;
              return(
                <div className="arf-grid">
                  {daftar.map((p)=>{
                    const qi=qcLabelOf(p);
                    return(
                      <KotakFolder key={p.id} judul={p.nama}
                        sub={<>{p.progress_snapshot??0}% · {p.diarsipkan_oleh||"—"}<br/>{p.diarsipkan_pada?new Date(p.diarsipkan_pada).toLocaleDateString("id-ID"):"—"}</>}
                        lencana={[{teks:"QC: "+qi.label,nada:nadaQc(p.qc_status)}]}
                        onBuka={()=>keJalur({wo:woBuka.wo_id,panel:p.id})}/>
                    );
                  })}
                </div>
              );
            })()}
          </>
        ):!jalur.folder?(
          /* PANEL: 4 folder */
          (()=>{
            const p=panelBuka;
            const pf=penuh[p.id];
            const qi=qcLabelOf(p);
            const fotoCount=pf?totalFotoUnik(bagianQualityCenter(pf,divisiPengunggah||new Map())):null;
            const ketTunggu=ketTungguOf(p,woBuka.wo_id);
            const dok=pisahDokumenPanel(woBuka.wo_id==null?[]:wiList.filter((w:any)=>w.wo_id===woBuka.wo_id),p);
            const nDok=dok.milikPanel.length+dok.lainnya.length;
            return(
              <>
                <div className="arf-kepala vkb-pk">
                  <span className="nm">{p.nama}</span>
                  <span className={"arf-lc "+nadaQc(p.qc_status)}>QC: {qi.label}</span>
                  <span className="ket">Progres {p.progress_snapshot??0}% · diarsipkan {p.diarsipkan_oleh||"—"} · {p.diarsipkan_pada?new Date(p.diarsipkan_pada).toLocaleDateString("id-ID"):"—"}</span>
                  {tombolZip(p,null,"Unduh ZIP foto")}
                  {canUnarsip&&(
                    <button className="arfBtn arf-unarsip" onClick={()=>unarsipkan(p)} disabled={unarsipLoadingId===p.id}>
                      {unarsipLoadingId===p.id?"⏳...":"↩ Unarchive"}
                    </button>
                  )}
                </div>
                {muatWo[String(woBuka.wo_id)]==="galat"&&(
                  <div role="alert" className="arf-galat">
                    Gagal memuat rincian panel (jumlah foto, Quality Center, Durasi). <button className="arfBtn arf-ulang" onClick={()=>muatPenuhWo(woBuka.wo_id)}>Coba lagi</button>
                  </div>
                )}
                <div className="arf-grid">
                  <KotakFolder ikon="ti-folder" judul="Quality Center" sub={pf?<>{qi.label} · 📷 {fotoCount} foto</>:ketTunggu}
                    nonaktif={!pf} title={pf?undefined:ketTunggu} onBuka={()=>{if(pf){muatPengunggah();keJalur({wo:woBuka.wo_id,panel:p.id,folder:"qc"});}}}/>
                  <KotakFolder ikon="ti-folder" judul="Durasi pengerjaan" sub={pf?"Gantt proses & PDF":ketTunggu}
                    nonaktif={!pf} title={pf?undefined:ketTunggu} onBuka={()=>{if(pf){openGanttDetail(pf);keJalur({wo:woBuka.wo_id,panel:p.id,folder:"durasi"});}}}/>
                  <KotakFolder ikon="ti-folder" judul="Gambar WO" sub={nDok?`${dok.milikPanel.length} gambar panel${dok.lainnya.length?` + ${dok.lainnya.length} lainnya`:""} · semua revisi`:"kosong"} kosong={nDok===0}
                    onBuka={()=>setJalur({wo:woBuka.wo_id,panel:p.id,folder:"gambar"})}/>
                  <KotakFolder ikon="ti-folder" judul="Rekap permintaan barang" sub={rekapPanel[p.id]?.status==="ok"?(rekapPanel[p.id].items.length?`${rekapPanel[p.id].items.length} pengeluaran · per merk`:"kosong"):"Barang keluar per merk + riwayat"}
                    kosong={rekapPanel[p.id]?.status==="ok"&&rekapPanel[p.id].items.length===0}
                    onBuka={()=>{muatRekapPanel(p);keJalur({wo:woBuka.wo_id,panel:p.id,folder:"rekap"});}}/>
                </div>
              </>
            );
          })()
        ):jalur.folder==="qc"?(
          halamanQc(panelBuka)
        ):jalur.folder==="durasi"?(
          null /* halaman Durasi dirender di bawah (blok Gantt) */
        ):jalur.folder==="gambar"?(
          (()=>{
            const dok=pisahDokumenPanel(woBuka.wo_id==null?[]:wiList.filter((w:any)=>w.wo_id===woBuka.wo_id),panelBuka);
            if(!dok.milikPanel.length&&!dok.lainnya.length)return <div className="arf-kosong vkb-pk">Belum ada dokumen gambar teknik untuk panel ini.</div>;
            return(<>
              <div className="arf-sub-j">Gambar panel ini</div>
              {dok.milikPanel.length?daftarDokumen(dok.milikPanel):<div className="arf-kosong vkb-pk">Tidak ada gambar yang judulnya menyebut panel ini.</div>}
              {dok.lainnya.length>0&&<>
                <div className="arf-sub-j">Lainnya <span className="arf-rev-k">(dokumen tingkat WO / judul tidak sesuai pola "Gambar Teknik - Panel N - Nama")</span></div>
                {daftarDokumen(dok.lainnya)}
              </>}
            </>);
          })()
        ):(
          (()=>{
            const r=rekapPanel[panelBuka.id];
            if(!r||r.status==="muat")return <div className="arf-kosong vkb-pk">Memuat rekap permintaan barang...</div>;
            if(r.status==="galat")return <div role="alert" className="arf-galat">Gagal memuat rekap permintaan barang: {r.pesan} <button className="arfBtn arf-ulang" onClick={()=>muatRekapPanel(panelBuka,true)}>Coba lagi</button></div>;
            if(!r.items.length)return <div className="arf-kosong vkb-pk">Belum ada permintaan barang yang sudah keluar dari Gudang untuk panel ini.</div>;
            const t=susunRekapTampil(r.items,r.koreksi,"");
            return(<>
              <div className="arf-rev-k vkb-tirai vkb-tirai-2" style={{marginTop:0,marginBottom:8}}>Barang yang sudah keluar dari Gudang, dikelompokkan per divisi & merk yang dikeluarkan. Klik nama barang untuk riwayat keluarnya.</div>
              <TabelRekapPermintaan items={r.items} rowsFull={t.rowsFull} rowsDisplayed={t.rowsDisplayed} grup={t.grup} namaPanel={()=>panelBuka.nama}/>
            </>);
          })()
        )}
      </div>
      {ganttDetailPanel&&jalur.folder==="durasi"&&panelBuka&&ganttDetailPanel.id===panelBuka.id&&(()=>{
        // Bar mulai->selesai (7 Okt 2026) - satu sumber dgn PDF/Excel (lib/ganttArsip.ts).
        const baris:BarisGantt[]=ganttData?hitungGanttArsip(ganttDetailPanel,ganttData):[];
        const rentang=rentangGantt(baris);
        const hasAnyData=!!rentang;
        const rangeStart=rentang?.mulai||null;
        const rangeEnd=rentang?.akhir||null;
        // Kolom harian (16 Sep 2026, revisi dari kolom mingguan - lihat komentar buildDayColumns)
        // dikelompokkan 2 tingkat buat header: per-bulan (row1) dan per-minggu-dalam-bulan (row2),
        // row3 nampilin tanggal harian sendiri-sendiri.
        const cols=hasAnyData&&rangeStart&&rangeEnd?buildDayColumns(rangeStart,rangeEnd):[];
        const idxHariIni=cols.length?colIndexForDate(cols,new Date().toISOString()):-1;
        const monthGroups:{year:number,month:number,count:number}[]=[];
        cols.forEach(c=>{
          const last=monthGroups[monthGroups.length-1];
          if(last&&last.year===c.year&&last.month===c.month)last.count++;
          else monthGroups.push({year:c.year,month:c.month,count:1});
        });
        const weekGroups:{year:number,month:number,weekIdx:number,count:number}[]=[];
        cols.forEach(c=>{
          const last=weekGroups[weekGroups.length-1];
          if(last&&last.year===c.year&&last.month===c.month&&last.weekIdx===c.weekIdx)last.count++;
          else weekGroups.push({year:c.year,month:c.month,weekIdx:c.weekIdx,count:1});
        });
        const kendalaByTanggal:Record<string,any[]>={};
        ganttKendala.forEach(k=>{
          const key=k.tanggal||"-";
          (kendalaByTanggal[key]??=[]).push(k);
        });
        const tanggalKendalaList=Object.keys(kendalaByTanggal).sort();
        // PROSES_COL_W fixed, kolom hari bagi RATA sisa lebar (16 Sep 2026, revisi) - table-layout
        // "auto" sebelumnya malah ngasih extra width ke kolom Proses, bukan ke kolom hari (browser
        // auto-layout ngedistribusi sisa ruang gak terduga). Solusi: table-layout:fixed + <colgroup>
        // eksplisit - kolom Proses PROSES_COL_W px pasti (gak ikut lebar), kolom hari dapat porsi
        // sama rata dari sisa lebar via calc() (lebar minimal tetap dijaga DAY_COL_W lewat minWidth
        // di <table> - begitu kolom hari kepepet di bawah DAY_COL_W, minWidth menang, table jadi
        // lebih lebar dari wrapper, wrapper yang overflowX:auto scroll).
        const PROSES_COL_W=150;
        const DAY_COL_W=34;
        const ganttTh:any={padding:"7px 9px",border:"1px solid #cbd5e1",background:"#f8fafc",fontSize:9.5,fontWeight:800,color:"#475569",textTransform:"uppercase" as const,letterSpacing:.3};
        const ganttTd:any={padding:"6px 9px",border:"1px solid #e2e8f0",fontSize:10.5,verticalAlign:"middle" as const};
        const ganttDayTd:any={padding:"5px 3px",border:"1px solid #e2e8f0",fontSize:10.5,verticalAlign:"middle" as const,textAlign:"center" as const};
        const exportBtnS:any={display:"inline-flex",alignItems:"center",gap:6,minHeight:40,padding:"0 16px",borderRadius:8,fontSize:12,fontWeight:700,cursor:"pointer"};

        return(
          <div className="arf-hal gantt">
            <div className="arf-hal-j">{
              <div style={{display:"flex",alignItems:"center",gap:10}}>
                <div style={{width:32,height:32,borderRadius:8,background:"#1d4ed8",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                  <i className="ti ti-chart-gantt" style={{fontSize:17,color:"#fff"}}/>
                </div>
                <div>
                  <div style={{fontWeight:800,fontSize:15,color:"#1e293b"}}>Tracking Durasi Proses Produksi</div>
                  <div style={{fontSize:10.5,fontWeight:500,color:"#64748b",marginTop:1}}>{ganttDetailPanel.nama} · WO {ganttDetailPanel.wo_number_snapshot} — {ganttDetailPanel.proyek_snapshot}</div>
                </div>
              </div>
            }</div>
            <div style={{maxHeight:600,overflowY:"auto" as const}}>
              {ganttLoading?(
                <div style={{textAlign:"center",padding:40,color:"#64748b",fontSize:12}}>Memuat data tracking...</div>
              ):ganttGalat?(
                <div role="alert" className="arf-galat">{ganttGalat} <button className="arfBtn arf-ulang" onClick={()=>openGanttDetail(ganttDetailPanel)}>Coba lagi</button></div>
              ):!hasAnyData?(
                <div style={{textAlign:"center",padding:40,color:"#94a3b8",fontSize:12}}>
                  <i className="ti ti-chart-gantt" style={{fontSize:28,display:"block",marginBottom:8}}/>
                  Belum ada data tanggal proses untuk panel ini.
                </div>
              ):(
                <>
                  <div style={{display:"flex",flexWrap:"wrap" as const,gap:"6px 18px",fontSize:10.5,color:"#64748b",marginBottom:10}}>
                    <span style={{display:"flex",alignItems:"center",gap:6}}><i style={{width:26,height:11,borderRadius:4,background:"#2563eb",display:"inline-block"}}/>{LEGENDA_GANTT.selesai}</span>
                    <span style={{display:"flex",alignItems:"center",gap:6}}><i style={{width:26,height:11,borderRadius:4,background:"#2563eb",backgroundImage:"repeating-linear-gradient(135deg,transparent 0 4px,rgba(255,255,255,.4) 4px 8px)",display:"inline-block"}}/>{LEGENDA_GANTT.belum}</span>
                    <span style={{display:"flex",alignItems:"center",gap:6}}><i style={{width:2,height:13,background:"#ff6a1a",display:"inline-block"}}/>{LEGENDA_GANTT.hariIni}</span>
                    {baris.some(r=>r.bars.some(x=>x.keadaan==="dihitungUlang"))&&<span>{LEGENDA_GANTT.dihitungUlang}</span>}
                  </div>
                  <div style={{overflowX:"auto" as const,border:"1.5px solid #cbd5e1",borderRadius:8}}>
                    {/* table-layout:fixed + colgroup (16 Sep 2026) - kolom Proses PROSES_COL_W
                        fixed, kolom hari bagi rata sisa lebar (calc), minWidth di <table> jaga
                        kolom hari gak lebih sempit dari DAY_COL_W (di situ wrapper mulai scroll). */}
                    <table style={{borderCollapse:"collapse",fontSize:11,width:"100%",minWidth:cols.length*DAY_COL_W+PROSES_COL_W,tableLayout:"fixed" as const}}>
                      <colgroup>
                        <col style={{width:PROSES_COL_W}}/>
                        {cols.map((_,i)=><col key={i} style={{width:`calc((100% - ${PROSES_COL_W}px) / ${cols.length})`}}/>)}
                      </colgroup>
                      <thead>
                        <tr>
                          <th rowSpan={3} style={{...ganttTh,textAlign:"left" as const}}>Proses</th>
                          {monthGroups.map((mg,i)=>(
                            <th key={i} colSpan={mg.count} style={{...ganttTh,textAlign:"center" as const}}>{BULAN_LABEL[mg.month]} {mg.year}</th>
                          ))}
                        </tr>
                        <tr>
                          {weekGroups.map((wg,i)=>(
                            <th key={i} colSpan={wg.count} style={{...ganttTh,fontSize:9,textAlign:"center" as const}}>{`Week ${wg.weekIdx+1}`}</th>
                          ))}
                        </tr>
                        <tr>
                          {cols.map((c,i)=>(
                            <th key={i} style={{...ganttTh,fontSize:8,fontWeight:700,textAlign:"center" as const,padding:"4px 2px",color:i===idxHariIni?"#ff6a1a":ganttTh.color}}>{c.day}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {baris.map(row=>{
                          const n=cols.length;
                          return(
                            <tr key={row.key}>
                              <td style={{...ganttTd,fontWeight:700,color:"#1e293b"}}>
                                <i className={row.icon} style={{fontSize:13,color:row.bars.length?row.color:"#cbd5e1",marginRight:6}}/>{row.label}
                                {row.key==="BUSBAR"&&row.bars.length>0&&<div style={{fontSize:8.5,color:"#94a3b8",fontWeight:500,marginTop:2}}>{row.bars.length} tahap</div>}
                              </td>
                              {/* 1 sel selebar semua kolom hari: garis kolom digambar sbg background (lebar
                                  kolom sama rata - table-layout fixed), bar diposisikan absolut per hari. */}
                              <td colSpan={n} style={{padding:0,border:"1px solid #e2e8f0",position:"relative" as const,verticalAlign:"middle" as const,
                                backgroundImage:"linear-gradient(to right,#e2e8f0 1px,transparent 1px)",backgroundSize:`calc(100% / ${n}) 100%`}}>
                                {idxHariIni>=0&&<div style={{position:"absolute" as const,top:0,bottom:0,left:`calc(${(idxHariIni+.5)/n*100}% - 1px)`,width:2,background:"#ff6a1a",zIndex:2,pointerEvents:"none" as const}}/>}
                                {row.bars.length===0?(
                                  <div style={{padding:"9px 10px",fontSize:10.5,color:row.tidakBerlaku?"#475569":"#94a3b8",fontStyle:"italic" as const}}>{row.tidakBerlaku?TEKS_TIDAK_BERLAKU_GANTT:"Belum ada data"}</div>
                                ):(
                                  <div style={{display:"flex",flexDirection:"column" as const,gap:3,padding:"5px 0"}}>
                                    {row.bars.map((b,bi)=>{
                                      const a=Math.max(0,colIndexForDate(cols,b.mulai)),z=Math.max(a,colIndexForDate(cols,b.akhir));
                                      const berjalan=!b.selesai;
                                      const teks=b.hari===1?(b.singkatan?labelSingkatanBar(b):(berjalan?"…":labelHariBar(b))):`${b.singkatan?b.singkatan+" · ":""}${!b.selesai&&b.keadaan!=="selesai"?TEKS_KEADAAN[b.keadaan].pendek:labelHariBar(b)}`;
                                      const judul=`${row.label}${b.labelTahap?" - "+b.labelTahap:""}: mulai ${fmtTglFull(b.mulai)}${b.selesai?", selesai ":" - "}${teksSelesaiBar(b,fmtTglFull)} · ${b.hari} hari`;
                                      return(
                                        <div key={bi} style={{position:"relative" as const,height:20}}>
                                          <div title={judul} style={{position:"absolute" as const,top:0,bottom:0,left:`calc(${a/n*100}% + 3px)`,width:`calc(${(z-a+1)/n*100}% - 6px)`,
                                            borderRadius:6,backgroundColor:b.color,backgroundImage:berjalan?"repeating-linear-gradient(135deg,transparent 0 5px,rgba(255,255,255,.32) 5px 10px)":undefined,
                                            color:"#fff",fontSize:9,fontWeight:800,display:"flex",alignItems:"center",justifyContent:"center",whiteSpace:"nowrap" as const,overflow:"hidden",textOverflow:"ellipsis",padding:"0 3px",
                                            zIndex:1,cursor:"default",WebkitPrintColorAdjust:"exact",printColorAdjust:"exact"} as any}>
                                            {teks}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Footer Catatan Kendala per Divisi (15 Sep 2026) - kendala/kendala_archived
                      by panel_id, 100% coverage terisi (dicek langsung ke DB), dikelompokkan
                      per tanggal lalu per baris kendala (divisi+catatan+operator). */}
                  <div style={{marginTop:16,border:"1.5px solid #cbd5e1",borderRadius:8,overflow:"hidden"}}>
                    <div style={{padding:"10px 14px",background:"#f8fafc",borderBottom:"1px solid #e2e8f0",display:"flex",alignItems:"center",gap:8}}>
                      <i className="ti ti-message-report" style={{fontSize:15,color:"#475569"}}/>
                      <span style={{fontWeight:800,fontSize:12.5,color:"#1e293b"}}>Catatan Kendala per Divisi</span>
                    </div>
                    <div style={{padding:"10px 14px"}}>
                      {tanggalKendalaList.length===0?(
                        <div style={{fontSize:11,color:"#94a3b8",fontStyle:"italic" as const,padding:"8px 0"}}>Belum ada catatan kendala untuk panel ini.</div>
                      ):(
                        <div style={{display:"flex",flexDirection:"column" as const,gap:10}}>
                          {tanggalKendalaList.map(tgl=>(
                            <div key={tgl}>
                              <div style={{fontSize:11,fontWeight:800,color:"#1e293b",marginBottom:5}}>{fmtTglFull(tgl)}</div>
                              <div style={{display:"flex",flexDirection:"column" as const,gap:5}}>
                                {kendalaByTanggal[tgl].map((k:any,ki:number)=>{
                                  const dCfg=(DIVISI_CONFIG as any)[k.divisi];
                                  return(
                                    <div key={ki} style={{display:"flex",gap:8,fontSize:11,padding:"6px 9px",background:"#f8fafc",borderRadius:6,border:"1px solid #f1f5f9",flexWrap:"wrap" as const}}>
                                      <span style={{fontWeight:700,color:dCfg?.color||"#475569",background:dCfg?.bg||"#f1f5f9",borderRadius:5,padding:"1px 8px",flexShrink:0}}>{dCfg?.label||k.divisi_label||k.divisi}</span>
                                      <span style={{color:"#334155",flex:1,minWidth:140}}>{k.catatan}</span>
                                      <span style={{color:"#94a3b8",fontSize:10,flexShrink:0}}>oleh {k.operator||"-"}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{display:"flex",flexWrap:"wrap" as const,gap:8,marginTop:16}}>
                    <button onClick={()=>exportGanttPdf(ganttDetailPanel,baris,ganttKendala)}
                      style={{...exportBtnS,border:"1px solid #fecaca",background:"#fef2f2",color:"#dc2626"}}>
                      <i className="ti ti-file-type-pdf" style={{fontSize:15}}/> Export PDF
                    </button>
                    <button onClick={()=>exportGanttExcel(ganttDetailPanel,baris,ganttKendala)}
                      style={{...exportBtnS,border:"1px solid #bbf7d0",background:"#f0fdf4",color:"#16a34a"}}>
                      <i className="ti ti-file-type-xls" style={{fontSize:15}}/> Export Excel
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {lightbox&&<FotoZoomViewer fotos={lightbox.fotos} startIndex={lightbox.index} label={lightbox.label} onClose={()=>setLightbox(null)}/>}
     </div>
    </div>
  );
}
