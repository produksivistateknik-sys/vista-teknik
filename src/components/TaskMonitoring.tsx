import { useState, useEffect } from 'react'
import { PANEL_TYPES, ALL_PROSES } from '../constants/panelTypes'
import { isKomponenRelevant, getRelevantProsesForKode, computeProsesStatus, petaStatusDenganTanda, relevanStatusDenganTanda, statusPenandaPanel, prosesBerlakuUntukTipe, getBestProgressMap, getCcpAwareValue, panelOverallCcpAware, getPanelBusbarKomponen, getBusbarProgress, formatBusbarTahapTooltip, formatBusbarTahapAktif } from '../lib/panelHelpers'
import { useCcpMap } from '../lib/componentProcessProgress'
import { kodeDikecualikan, petaDikecualikanGlobal } from '../lib/kodeDikecualikan'
import { formatBusbarTahapOperator } from '../lib/operatorProgres'
import { mintaMuatOperator, useOperatorPanel, timerOperator } from '../lib/operatorPanelLoader'
import { Card, Lbl, Sel } from './ui/Primitives'

export function TaskMonitoring({woData,rawData,livePanelTypes}:{woData:any[],rawData?:any[],livePanelTypes?:any}){
  const getEffCfg=(tipe:string)=>(livePanelTypes?.[tipe]?.wps?.length>0)?livePanelTypes[tipe]:(PANEL_TYPES as any)[tipe];
  const [selectedWoId,setSelectedWoId]=useState<number|null>(null);
  const [selectedPanelId,setSelectedPanelId]=useState<number|null>(null);

  // FASE 6 (21 Sep 2026) - mulai baca component_process_progress (bukan checklist) buat 10
  // proses yang sudah dual-write (Pasang Komponen/WIRING CONTROL/WIRING POWER/proses biasa).
  // useCcpMap (lib/componentProcessProgress.ts, AUDIT 21 Sep 2026) - fetch+subscribe REALTIME
  // (scope ke panel yang dipilih saja), bukan fetch sekali - dulu ccpMap basi kalau operator
  // nulis progress baru sementara admin masih di panel yang sama. checklist TETAP fallback
  // (lihat getCcpAwareProgressMap di bawah) - kalau ada baris yang belum ke-backfill/dual-write
  // karena alasan apa pun, gak nampilin kosong/salah, jatuh balik ke sumber lama seperti sebelum
  // Fase 6. BUSBAR & QC TEST/PACKING TIDAK disentuh (BUSBAR belum punya baris gabungan di skema
  // ini - lihat FASE4_BUSBAR_DESIGN.md poin 3; QC TEST/PACKING bukan bagian domain manapun yang
  // di-dual-write - lihat FASE5_PROSES_BIASA_DESIGN.md poin 1).
  const ccpMap=useCcpMap(selectedPanelId?[selectedPanelId]:[]);

  const PROSES_LABEL:Record<string,string>={
    POTONG:"Potong",BENDING:"Bending",STEL:"Stel",FINISHING:"Finishing",RENDAM:"Rendam",PAINTING:"Painting",
    RAKIT:"Rakit","PASANG KOMPONEN":"Pasang Komponen",
    BUSBAR:"Busbar","WIRING CONTROL":"Wiring Control","WIRING POWER":"Wiring Power",
    "QC TEST":"QC Test",PACKING:"Packing",
  };

  const selectedWo=woData.find((w:any)=>w.id===selectedWoId);
  const panelList=selectedWo?.panels||[];
  const selectedPanel=panelList.find((p:any)=>p.id===selectedPanelId);
  // Nama operator per tahap di tooltip BUSBAR (12 Okt 2026) - dimuat 1x saat panel dibuka, di-cache.
  useEffect(()=>{mintaMuatOperator(selectedPanel?.id);},[selectedPanel?.id]);
  const opPanel=useOperatorPanel(selectedPanel?.id);
  const cfg=selectedPanel?getEffCfg(selectedPanel.tipe):null;

  // progressMap "campuran" - ccp menang kalau barisnya ADA, checklist tetap fallback (satu
  // sumber logika, computeProsesStatus TIDAK berubah sama sekali, cuma sumber angkanya digeser).
  // Aturan per sel (BUSBAR selalu checklist, ccp basi-tinggi gak dipercaya) lewat getCcpAwareValue
  // (panelHelpers.ts) - sama persis dgn calcPanelProgressCcpAware/DetailProgress/RencanaHarian.
  const getCcpAwareProgressMap=(kode:string)=>{
    const base=getBestProgressMap(selectedPanel?.checklist?.[kode]);
    const merged:Record<string,number>={};
    ALL_PROSES.forEach((proses:string)=>{merged[proses]=getCcpAwareValue(ccpMap,selectedPanelId as number,kode,proses,base[proses]);});
    return merged;
  };

  // Status kesiapan estafet direuse dari computeProsesStatus (lib/panelHelpers.ts) - single
  // source of truth yang sama juga dipakai Rencana Harian & Vista Pekerja, biar gak ada 2
  // definisi beda buat data identik.
  const getStatus=(kode:string,prosesIdx:number):{status:string;pct:number}|null=>{
    if(!selectedPanel)return null;
    const qty=selectedPanel.checklist?.[kode]?.qty||0;
    if(qty<=0)return null;
    const proses=ALL_PROSES[prosesIdx];
    if(!isKomponenRelevant(kode,selectedPanel.tipe,proses))return null;
    const progressMap=getCcpAwareProgressMap(kode);
    // (A3a, 29 Des 2026) kode bertanda "tidak diperlukan" (per kode / '*') bukan pekerjaan -> bukan TO DO/NOT YET. Tanpa tanda = lama.
    if(kodeDikecualikan(selectedPanel.id,proses,kode))return{status:"TIDAK DIPERLUKAN",pct:progressMap[proses]||0};
    const relevantProses=getRelevantProsesForKode(kode,selectedPanel.tipe);
    // (T2/T2b) proses mekanik bertanda: peta & daftar gerbang KHUSUS status (pct tetap progressMap asli)
    const petaTanda=petaDikecualikanGlobal();
    const status=computeProsesStatus(petaStatusDenganTanda(progressMap,selectedPanel.id,kode,petaTanda,proses),proses,relevanStatusDenganTanda(relevantProses,selectedPanel.id,kode,petaTanda,proses));
    return{status,pct:progressMap[proses]||0};
  };

  const statusStyle:Record<string,{bg:string;color:string;border:string}>={
    "DONE":{bg:"#f0fdf4",color:"#16a34a",border:"#bbf7d0"},
    "IN PROGRESS":{bg:"#eff6ff",color:"#2563eb",border:"#bfdbfe"},
    "TO DO":{bg:"#fffbeb",color:"#d97706",border:"#fde68a"},
    "NOT YET":{bg:"#fef2f2",color:"#dc2626",border:"#fecaca"},
    "TIDAK DIPERLUKAN":{bg:"#f1f5f9",color:"#475569",border:"#cbd5e1"}, // (A3a) kode bertanda - teks #475569 di #f1f5f9 ~6,9:1
  };

  // FIX (25 Sep 2026, LVMDP WO 066 CLS-FONTAINE: Task Monitoring 67.4% vs Detail Progres 63%) -
  // dulu rumus sendiri (rata-rata datar per sel komponen x proses): BUSBAR gak ikut sama sekali
  // (isKomponenRelevant selalu false utk BUSBAR) & QC TEST/PACKING dibaca dari checklist[kode]
  // yang gak pernah diisi (selalu 0 -> gak akan pernah nyampe 100%). Sekarang helper bersama yang
  // sama dgn Dashboard/ManajemenWO/SummaryProgress/DetailProgress (bobot rata per proses).
  const progresTotal=(!selectedPanel||!cfg)?0:panelOverallCcpAware(selectedPanel,rawData,ccpMap);

  const itemsAktif=(selectedPanel&&cfg)?cfg.wps.flatMap((wp:any)=>wp.items).filter((item:any)=>(selectedPanel.checklist?.[item.kode]?.qty||0)>0):[];
  const bk=selectedPanel?getPanelBusbarKomponen(selectedPanel,rawData):[];
  // FIX (6 Okt 2026, QC TEST beda antara Task Monitoring & Detail Progres) - QC TEST/PACKING itu
  // PENANDA PER PANEL, dulu dibaca per komponen dari checklist[kode].progress yang gak pernah diisi
  // (selalu TO DO/NOT YET). Sekarang 1 sel gabungan setinggi semua baris (rowSpan, sama seperti
  // Detail Progres), status dari statusPenandaPanel (panelHelpers.ts) - sumber sama dgn Detail Progres.
  const PROSES_PENANDA_PANEL=["QC TEST","PACKING"];
  const selPenandaPanel=(proses:string)=>{
    // (17 Okt 2026) jenis panel BUSBAR (busbar saja): QC/PACKING tidak berlaku -> "-"
    if(!prosesBerlakuUntukTipe(selectedPanel?.tipe,proses))return(
      <td key={proses} rowSpan={Math.max(1,itemsAktif.length+bk.length)} title="Tidak berlaku untuk jenis panel ini" style={{padding:4,textAlign:"center" as const,verticalAlign:"middle" as const,color:"#94a3b8"}}>–</td>
    );
    const status=statusPenandaPanel(selectedPanel,proses as "QC TEST"|"PACKING");
    return(
      <td key={proses} rowSpan={Math.max(1,itemsAktif.length+bk.length)} title="Status per panel (bukan per komponen)" style={{padding:4,textAlign:"center" as const,verticalAlign:"middle" as const,background:"#fff",borderLeft:"1px solid #e2e8f0"}}>
        <span style={{background:statusStyle[status].bg,color:statusStyle[status].color,border:`1px solid ${statusStyle[status].border}`,padding:"3px 9px",borderRadius:5,fontWeight:700,fontSize:10,whiteSpace:"nowrap" as const}}>{status}</span>
      </td>
    );
  };

  return(
    <div className="fi">
      <div className="vkb-tirai" style={{fontWeight:800,fontSize:20,color:"#0f172a",marginBottom:4}}>Task Monitoring</div>
      <div className="vkb-tirai" style={{fontSize:13,fontWeight:600,color:"#475569",marginBottom:16}}>Monitoring status estafet per komponen per panel</div>

      <Card style={{marginBottom:16}}>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
          <div>
            <Lbl>Pilih Work Order</Lbl>
            <Sel value={selectedWoId??""} onChange={(e:any)=>{setSelectedWoId(e.target.value?Number(e.target.value):null);setSelectedPanelId(null);}}>
              <option value="">-- Pilih Work Order --</option>
              {woData.map((w:any)=>(
                <option key={w.id} value={w.id}>{w.wo} — {w.proyek}</option>
              ))}
            </Sel>
          </div>
          <div>
            <Lbl>Pilih Panel</Lbl>
            <Sel value={selectedPanelId??""} onChange={(e:any)=>setSelectedPanelId(e.target.value?Number(e.target.value):null)} disabled={!selectedWoId}>
              <option value="">-- Pilih Panel --</option>
              {panelList.map((p:any)=>(
                <option key={p.id} value={p.id}>#{p.noPnl||p.no_pnl} {p.nama}</option>
              ))}
            </Sel>
          </div>
        </div>
      </Card>

      {selectedPanel&&cfg&&(
        <>
          <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10,marginBottom:16}}>
            <Card>
              <div style={{fontSize:10,fontWeight:700,color:"#94a3b8",textTransform:"uppercase" as const}}>Proyek</div>
              <div style={{fontSize:14,fontWeight:800,color:"#0f172a",marginTop:2}}>{selectedWo.proyek}</div>
            </Card>
            <Card>
              <div style={{fontSize:10,fontWeight:700,color:"#94a3b8",textTransform:"uppercase" as const}}>Nama Panel</div>
              <div style={{fontSize:14,fontWeight:800,color:"#0f172a",marginTop:2}}>{selectedPanel.nama}</div>
            </Card>
            <Card>
              <div style={{fontSize:10,fontWeight:700,color:"#94a3b8",textTransform:"uppercase" as const}}>Target</div>
              <div style={{fontSize:14,fontWeight:800,color:"#0f172a",marginTop:2}}>{selectedWo.target||"-"}</div>
            </Card>
            <Card style={{background:"#eff6ff",border:"1px solid #bfdbfe"}}>
              <div style={{fontSize:10,fontWeight:700,color:"#2563eb",textTransform:"uppercase" as const}}>Progres Total</div>
              <div style={{fontSize:16,fontWeight:800,color:"#1d4ed8",marginTop:2}}>{progresTotal}%</div>
            </Card>
          </div>

          <div className="vkb-kartu vkb-pk" style={{overflowX:"auto" as const,overflowY:"auto" as const,maxHeight:"60vh",border:"1px solid #e2e8f0",borderRadius:10}}>
            <table style={{borderCollapse:"collapse" as const,fontSize:11,minWidth:900,width:"100%"}}>
              <thead>
                <tr style={{background:"#1e3a5f"}}>
                  <th style={{padding:"7px 10px",color:"#fff",textAlign:"left" as const,position:"sticky" as const,top:0,left:0,background:"#1e3a5f",minWidth:160,zIndex:3,fontSize:9,textTransform:"uppercase" as const,letterSpacing:.3,fontWeight:600,borderRight:"1px solid rgba(255,255,255,.1)"}}>Komponen</th>
                  {ALL_PROSES.map((proses:string)=>(
                    <th key={proses} style={{padding:"7px 10px",color:"#fff",minWidth:90,fontWeight:600,fontSize:9,textTransform:"uppercase" as const,letterSpacing:.3,borderRight:"1px solid rgba(255,255,255,.1)",position:"sticky" as const,top:0,background:"#1e3a5f",zIndex:2}}>{PROSES_LABEL[proses]||proses}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {itemsAktif.map((item:any,ii:number)=>{
                  return(
                    <tr key={item.kode}>
                      <td style={{padding:"6px 10px",fontWeight:600,color:"#1e293b",background:ii%2===0?"#fff":"#f8fafc",position:"sticky" as const,left:0,zIndex:1}}>{item.nama}</td>
                      {ALL_PROSES.map((proses:string,prosesIdx:number)=>{
                        if(PROSES_PENANDA_PANEL.includes(proses))return ii===0?selPenandaPanel(proses):null;
                        const st=getStatus(item.kode,prosesIdx);
                        return(
                          <td key={proses} style={{padding:4,textAlign:"center" as const,background:ii%2===0?"#fff":"#f8fafc"}}>
                            {st&&(
                              <span style={{background:statusStyle[st.status].bg,color:statusStyle[st.status].color,border:`1px solid ${statusStyle[st.status].border}`,padding:"3px 9px",borderRadius:5,fontWeight:700,fontSize:10,whiteSpace:"nowrap" as const}}>
                                {st.status==="IN PROGRESS"?`IN PROGRESS ${st.pct}%`:st.status==="TIDAK DIPERLUKAN"?"tidak diperlukan":st.status}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
                {/* Baris pseudo-komponen BUSBAR (LINE/NETRAL/GROUND/dst) - progress dibaca via
                    getBusbarProgress, sumber SAMA dgn Raw Schedule & Detail Progres. */}
                {(()=>{
                  if(!bk.length)return null;
                  return bk.map((k:string,bi:number)=>{
                    const pct=getBusbarProgress(selectedPanel,k);
                    const status=pct>=100?"DONE":pct>0?"IN PROGRESS":"TO DO";
                    // Breakdown SEMUA tahap (Fabrikasi/Plating/Heat-Shrink/Pasang) buat tooltip
                    // on-hover - selalu ditampilkan gak peduli status, undefined kalau busbarTahap
                    // belum pernah ditulis (komponen lama/belum disentuh).
                    const tahapTooltip=(opPanel?.status==="siap"?formatBusbarTahapOperator(selectedPanel.checklist?.[k],timerOperator(opPanel,selectedPanel.id,k,"BUSBAR"),opPanel.nama):undefined)??formatBusbarTahapTooltip(selectedPanel.checklist?.[k]);
                    // Tahap yang LAGI BERJALAN (bisa >1 sekaligus, model busbar sengaja gak ada
                    // "tahap aktif tunggal") - badge diperpanjang biar kelihatan langsung tanpa
                    // hover, mis. "IN PROGRESS 93.8% · Pasang (75%)".
                    const tahapAktif=formatBusbarTahapAktif(selectedPanel.checklist?.[k]);
                    return(
                      <tr key={"busbar-"+k}>
                        <td title={tahapTooltip} style={{padding:"6px 10px",fontWeight:600,color:"#0e7490",background:bi%2===0?"#f0fdfe":"#ecfeff",position:"sticky" as const,left:0,zIndex:1,cursor:tahapTooltip?"help":undefined}}>🔌 {k}</td>
                        {ALL_PROSES.map((proses:string)=>PROSES_PENANDA_PANEL.includes(proses)
                          ?(itemsAktif.length===0&&bi===0?selPenandaPanel(proses):null)
                          :(
                          <td key={proses} style={{padding:4,textAlign:"center" as const,background:bi%2===0?"#f0fdfe":"#ecfeff"}}>
                            {proses==="BUSBAR"&&(
                              <span title={tahapTooltip} style={{background:statusStyle[status].bg,color:statusStyle[status].color,border:`1px solid ${statusStyle[status].border}`,padding:"3px 9px",borderRadius:5,fontWeight:700,fontSize:10,whiteSpace:"nowrap" as const}}>
                                {status==="IN PROGRESS"?`IN PROGRESS ${Math.round(pct)}%${tahapAktif?" · "+tahapAktif:""}`:status}
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>

          <div className="vkb-tirai" style={{display:"flex",gap:16,marginTop:10,fontSize:11,color:"#64748b",flexWrap:"wrap" as const}}>
            <div style={{display:"flex",alignItems:"center",gap:4}}><span style={{width:10,height:10,borderRadius:2,background:"#166534",display:"inline-block"}}/>Done</div>
            <div style={{display:"flex",alignItems:"center",gap:4}}><span style={{width:10,height:10,borderRadius:2,background:"#16a34a",display:"inline-block"}}/>In progress</div>
            <div style={{display:"flex",alignItems:"center",gap:4}}><span style={{width:10,height:10,borderRadius:2,background:"#fbbf24",display:"inline-block"}}/>To do</div>
            <div style={{display:"flex",alignItems:"center",gap:4}}><span style={{width:10,height:10,borderRadius:2,background:"#dc2626",display:"inline-block"}}/>Not yet</div>
            <div style={{display:"flex",alignItems:"center",gap:4}}><span style={{width:10,height:10,borderRadius:2,background:"#f1f5f9",border:"1px solid #64748b",display:"inline-block"}}/>Tidak diperlukan (tidak dihitung)</div>
            <div style={{display:"flex",alignItems:"center",gap:4}}><span style={{width:10,height:10,borderRadius:2,background:"#fff",border:"1px solid #e2e8f0",display:"inline-block"}}/>Qty 0 (tidak ditampilkan)</div>
          </div>
        </>
      )}
    </div>
  );
}
