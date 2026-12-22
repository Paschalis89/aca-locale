import {useEffect,useState} from 'react';
import {dayBoundary, type Actor} from './automation-studio-domain';
import './automation-studio.css';

export function OriginBadge({actor,language}:{actor:Actor|string;language:'it'|'en'}){
  const it=language==='it';
  const label=actor==='AUTOMATIC'?(it?'Automazione':'Automation'):actor==='MANUAL'?(it?'Manuale':'Manual'):actor==='MIXED'?(it?'Misto':'Mixed'):actor==='RECONCILED'?(it?'Riconciliata':'Reconciled'):(it?'Non registrata':'Not recorded');
  return <span className={`aca-origin-badge aca-origin-${actor.toLowerCase()}`}>{label}</span>;
}
type Run={id:string;status:string;reason:string;startedAt:string;finishedAt:string|null;resourceTypes:string[];targetLocale:string;scannedResources:number;errorMessage?:string|null;deeplResult?:string|null;deeplItems?:number;deeplJobId?:string|null;themeId?:string|null;themeSummary?:{resources:number;eligibleMissing:number;outdated:number;excluded:number;unknown:number}|null;themeAttempts?:{draftId:string;status:string;characters:number}[]};
type History={items:Run[];total:number;page:number;limit:number;pages:number;active:number};
type Props={language:'it'|'en';read:(path:string,init?:RequestInit,track?:boolean)=>Promise<any>;openJob:(id:string)=>void;openTheme:(id:string)=>void};
export function AutomationHistory({language,read,openJob,openTheme}:Props){
  const t=(it:string,en:string)=>language==='it'?it:en;
  const [query,setQuery]=useState({search:'',reason:'',status:'',locale:'',from:'',to:'',limit:'25'});
  const [page,setPage]=useState(1),[refresh,setRefresh]=useState(0);
  const [detail,setDetail]=useState<string|null>(null),[data,setData]=useState<History|null>(null),[error,setError]=useState<string|null>(null),[loading,setLoading]=useState(true);
  const key=JSON.stringify([query,page,refresh]);
  const [loadedKey,setLoadedKey]=useState('');
  function update(field:keyof typeof query,value:string){setQuery(q=>({...q,[field]:value}));setPage(1);setDetail(null)}
  useEffect(()=>{
    let cancelled=false;
    setLoading(true);setError(null);
    const timer=window.setTimeout(async()=>{
      try{
        const p=new URLSearchParams({history:'1',page:String(page),limit:query.limit});
        for(const k of ['search','reason','status','locale'] as const)if(query[k].trim())p.set(k,query[k].trim());
        if(query.from)p.set('from',dayBoundary(query.from));
        if(query.to)p.set('to',dayBoundary(query.to,true));
        if(query.from&&query.to&&query.from>query.to)throw new Error(t('Intervallo di date non valido.','Invalid date range.'));
        const next=await read('/api/backend/automation-runs?'+p.toString(),{},false);
        if(cancelled)return;
        if(!Array.isArray(next.items)||!Number.isInteger(next.total)||!Number.isInteger(next.pages))throw new Error(t('Risposta storico non valida.','Invalid history response.'));
        if(page>next.pages){setPage(next.pages);return;}
        setData(next);setLoadedKey(key);
      }catch(e){if(!cancelled)setError(e instanceof Error?e.message:String(e));}
      finally{if(!cancelled)setLoading(false);}
    },query.search?250:0);
    return()=>{cancelled=true;window.clearTimeout(timer)};
    // read function is recreated by parent; refetch only on filters.
  },[key]);
  const ready=!loading&&!error&&loadedKey===key&&data;
  const when=(value:string|null)=>value?new Date(value).toLocaleString(language==='it'?'it-IT':'en-GB'):'—';
  return <section className="aca-automation-panel aca-a13-history">
    <div className="aca-a13-header"><div><h2>{t('Storico esecuzioni','Run history')}</h2><p className="aca-automation-sub">{t('Scansioni reali concluse, incluse quelle fallite.','Completed actual scans, including failures.')}</p></div><button className="aca-btn" type="button" onClick={()=>setRefresh(n=>n+1)} disabled={loading}>{t('Aggiorna','Refresh')}</button></div>
    {ready&&data.active>0?<p role="status" className="aca-automation-guide">{data.active} {t('scansioni in corso; saranno elencate quando concluse.','scans in progress; listed after completion.')}</p>:null}
    <div className="aca-a13-filters">
      <label>{t('Cerca esecuzione o lavoro','Search run or job')}<input value={query.search} maxLength={120} onChange={e=>update('search',e.target.value)} placeholder="ID..." /></label>
      <label>{t('Origine','Origin')}<select value={query.reason} onChange={e=>update('reason',e.target.value)}><option value="">{t('Tutte','All')}</option><option value="SCHEDULED">{t('Pianificata','Scheduled')}</option><option value="MANUAL">{t('Avvio manuale','Manual start')}</option></select></label>
      <label>{t('Esito scansione','Scan result')}<select value={query.status} onChange={e=>update('status',e.target.value)}><option value="">{t('Tutti','All')}</option><option value="SUCCESS">{t('Completata','Completed')}</option><option value="FAILED">{t('Fallita','Failed')}</option></select></label>
      <label>{t('Lingua','Language')}<select value={query.locale} onChange={e=>update('locale',e.target.value)}><option value="">{t('Tutte','All')}</option><option value="en">English (EN)</option></select></label>
      <label>{t('Dal giorno','From date')}<input type="date" value={query.from} onChange={e=>update('from',e.target.value)}/></label>
      <label>{t('Al giorno (incluso)','Through date (inclusive)')}<input type="date" value={query.to} onChange={e=>update('to',e.target.value)}/></label>
      <button type="button" className="aca-btn" onClick={()=>{setQuery({search:'',reason:'',status:'',locale:'',from:'',to:'',limit:'25'});setPage(1);setDetail(null)}}>{t('Azzera filtri','Reset filters')}</button>
    </div>
    {loading?<p role="status">{t('Caricamento storico…','Loading history…')}</p>:error?<p role="alert" className="aca-automation-run-error">{error}</p>:ready?<><div className="aca-a13-table-scroll"><table className="aca-a13-table"><thead><tr>{[t('Data e ora','Date and time'),t('Origine','Origin'),t('Lingua','Language'),t('Risorse','Resources'),t('Campi lavoro / tentativi','Job fields / attempts'),t('Scansione','Scan'),t('Azioni','Actions')].map(col=><th key={col} scope="col">{col}</th>)}</tr></thead><tbody>
    {data.items.flatMap(r=>[<tr key={r.id}><td>{when(r.startedAt)}</td><td><span className={`aca-origin-badge aca-origin-${r.reason==='SCHEDULED'?'automatic':'manual'}`}>{r.reason==='SCHEDULED'?t('Pianificata','Scheduled'):r.reason==='MANUAL'?t('Avvio manuale','Manual start'):r.reason}</span></td><td>{r.targetLocale.toUpperCase()}</td><td>{r.scannedResources}{r.themeId?<small> + {r.themeSummary?.resources??"—"} {t("tema","theme")}</small>:null}</td><td>{r.deeplItems??0}{r.themeId?<small> · {r.themeAttempts?.length??0} {t("tema","theme")}</small>:null}</td><td><span className={`aca-automation-run-state state-${r.status.toLowerCase()}`}>{r.status==='SUCCESS'?t('Completata','Completed'):t('Fallita','Failed')}</span></td><td><div className="aca-a13-actions"><button className="aca-btn" type="button" aria-expanded={detail===r.id} onClick={()=>setDetail(detail===r.id?null:r.id)}>{detail===r.id?t('Chiudi','Close'):t('Dettagli','Details')}</button>{r.deeplJobId?<button className="aca-btn" type="button" onClick={()=>openJob(r.deeplJobId!)}>{t('Apri lavoro →','Open job →')}</button>:null}</div></td></tr>,...(detail===r.id?[<tr key={r.id+'-detail'}><td colSpan={7}><div className="aca-a13-run-detail"><b>{t('Dettaglio esecuzione','Run detail')}</b><div>{t('Conclusa','Finished')}: {when(r.finishedAt)} · {t('Risorse','Resources')}: {r.resourceTypes.join(', ')}</div><div>DeepL: {r.deeplResult??'—'} · ID: <code>{r.id}</code></div>{r.deeplJobId?<div>{t('Lavoro','Job')}: <code>{r.deeplJobId}</code></div>:null}{r.themeId?<div className="aca-a13-theme-run"><b>{t("Tema Shopify","Shopify theme")} · {r.themeId}</b><div>{t("Risorse lette","Resources read")}: {r.themeSummary?.resources??"—"} · {t("Mancanti idonei alla verifica","Missing eligible for verification")}: {r.themeSummary?.eligibleMissing??"—"} · {t("Risorse non attribuibili","Unattributed resources")}: {r.themeSummary?.unknown??"—"}</div><div>{t("Tentativi registrati","Recorded attempts")}: {r.themeAttempts?.length??0} · {t("Da revisionare","Needs review")}: {r.themeAttempts?.filter(a=>a.status==='NEEDS_REVIEW').length??0} · {t("Da verificare","Needs attention")}: {r.themeAttempts?.filter(a=>a.status!=='NEEDS_REVIEW').length??0}</div>{[...new Set((r.themeAttempts??[]).map(a=>a.draftId))].map(id=><button key={id} type="button" className="aca-btn" onClick={()=>openTheme(id)}>{t("Apri lavoro tema","Open theme job")} · {id.slice(-8)}</button>)}</div>:null}{r.errorMessage?<p className="aca-automation-run-error">{r.errorMessage}</p>:null}</div></td></tr>]:[])])}
    {!data.items.length?<tr><td colSpan={7}>{t('Nessuna esecuzione nei filtri.','No runs match the filters.')}</td></tr>:null}</tbody></table></div>
    <p className="aca-automation-sub">{t('Scansione completata non significa traduzione o pubblicazione completata.','A completed scan does not mean translation or publication is complete.')}</p>
    <div className="aca-jx-pagination"><span>{data.total} {t('esecuzioni','runs')}</span><label>{t('Per pagina','Per page')} <select value={query.limit} onChange={e=>update('limit',e.target.value)}>{[25,50,100].map(n=><option key={n}>{n}</option>)}</select></label><button className="aca-btn" type="button" disabled={page<=1} onClick={()=>{setPage(p=>p-1);setDetail(null)}}>{t('Precedente','Previous')}</button><span>{page} / {data.pages}</span><button className="aca-btn" type="button" disabled={page>=data.pages} onClick={()=>{setPage(p=>p+1);setDetail(null)}}>{t('Successiva','Next')}</button></div></>:null}
  </section>;
}
