import { pColor } from '../../lib/dateHelpers'

// vkb-lencana / vkb-tombol-garis + --vkb-w: kait gaya Kaca biru (gayaKacaBiru.ts) utk menerangkan teks berwarna di mode
// gelap tanpa tahu hue-nya. Saat Klasik tidak ada aturan yang memakai kelas/variabel ini (tampilan = main).
const varKaca = (warna: string) => ({ "--vkb-w": warna }) as Record<string, string>
export function Badge({label,color,bg}:any){
  return <span className="vkb-lencana" style={{...varKaca(color),display:"inline-flex",alignItems:"center",padding:"2px 8px",borderRadius:20,
    fontSize:10,fontWeight:700,color,background:bg||color+"18",border:`1px solid ${color}30`,whiteSpace:"nowrap"}}>{label}</span>;
}
export function PBar({pct,h=6}){
  return <div style={{background:"#e2e8f0",borderRadius:99,height:h,overflow:"hidden",minWidth:60}}>
    <div style={{width:`${pct}%`,height:"100%",background:pColor(pct),borderRadius:99,transition:"width .4s"}}/>
  </div>;
}
// vkb-pk (penanda permukaan gaya Kaca, styles/gayaKacaBiru.ts PK): sama dgn pemilih atribut lama .erp-card:not([style*="background: rgb"])
// :not([style*="border: 2px solid rgb(37, 99, 235)"]) - latar warna literal (hex/rgb/hsl diserialisasi jadi rgb) atau garis biru 2px = bukan permukaan.
const LATAR_WARNA=/^\s*(#|rgb|hsl)/i, GARIS_BIRU=/^\s*2px\s+solid\s+(#2563eb|rgb\(\s*37\s*,\s*99\s*,\s*235\s*\))\s*$/i
export function Card({children,style={},...rest}:any){
  const bukanPk=(typeof style?.background==="string"&&LATAR_WARNA.test(style.background))||(typeof style?.border==="string"&&GARIS_BIRU.test(style.border));
  return <div className={bukanPk?"erp-card":"erp-card vkb-pk"} style={{background:"var(--card-bg,#fff)",borderRadius:12,border:"1px solid var(--border-color,#e2e8f0)",
    padding:16,boxShadow:"0 1px 3px #00000008",...style}} {...rest}>{children}</div>;
}
export function Lbl({children}){
  return <div style={{fontSize:11,fontWeight:700,color:"#64748b",textTransform:"uppercase",letterSpacing:.4,marginBottom:5}}>{children}</div>;
}
export function Inp({style={},...p}){
  return <input style={{width:"100%",padding:"9px 12px",borderRadius:8,border:"1.5px solid var(--border-color,#e2e8f0)",
    background:"var(--input-bg,#f8fafc)",color:"var(--text-primary,#1e293b)",fontSize:13,...style}} {...p}/>;
}
export function Sel({style={},children,...p}){
  return <select style={{width:"100%",padding:"9px 12px",borderRadius:8,border:"1.5px solid var(--border-color,#e2e8f0)",
    background:"var(--input-bg,#f8fafc)",color:"var(--text-primary,#1e293b)",fontSize:13,...style}} {...p}>{children}</select>;
}
export function Btn({children,color="#2563eb",outline=false,style={},className="",...p}){
  return <button className={[outline?"vkb-tombol-garis":"",className].filter(Boolean).join(" ")||undefined} style={{...varKaca(color),padding:"8px 18px",borderRadius:8,
    border:outline?`1.5px solid ${color}`:"none",cursor:"pointer",
    background:outline?"transparent":color,color:outline?color:"#fff",
    fontWeight:700,fontSize:13,...style}} {...p}>{children}</button>;
}
export function STitle({children,style={}}){
  return <div style={{fontSize:12,fontWeight:700,color:"#64748b",textTransform:"uppercase",
    letterSpacing:.5,marginBottom:12,...style}}>{children}</div>;
}
export function Modal({children,onClose,title,width=480}){
  return(
    <div className="vt-dlg" style={{position:"fixed",inset:0,background:"#00000060",
      zIndex:10500,overflowY:"auto"}}>
      <div className="vt-dlg-panel" style={{background:"#fff",borderRadius:16,width:`min(${width}px,96%)`,
        boxShadow:"0 20px 60px #00000030",margin:"80px auto 40px"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",
          padding:"16px 20px",borderBottom:"1px solid #f1f5f9",borderRadius:"16px 16px 0 0",background:"#fff",zIndex:1}}>
          <div style={{fontWeight:800,fontSize:16,color:"#1e293b"}}>{title}</div>
          <button className="vt-dlg-tutup" onClick={onClose} aria-label="Tutup" style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#94a3b8"}}>✕</button>
        </div>
        <div style={{padding:20}}>{children}</div>
      </div>
    </div>
  );
}
