import "./scan-loading.css";
export function ScanLoading({it,title,detail}:{it:boolean;title?:string;detail?:string}) {
  return <div className="aca-scan-loading" role="status" aria-live="polite">
    <div><i aria-hidden="true"/><strong>{title??(it?"Caricamento in corso…":"Loading…")}</strong></div>
    {detail&&<small>{detail}</small>}
    <span aria-hidden="true" className="aca-scan-loading-track"><span/></span>
  </div>;
}
