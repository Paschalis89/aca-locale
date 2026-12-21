import type { ReactNode } from "react";
import "./workspace-navigation.css";

import { WORKSPACE_GROUPS, type WorkspacePage } from "./workspace-navigation-domain";

const icons:Record<string,string> = {
  dashboard:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  scan:"M8 3H3v5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5 M4 12h16",
  jobs:"M12 3 3 8l9 5 9-5-9-5Z M3 12l9 5 9-5 M3 16l9 5 9-5",
  review:"M3 5h3l1 1 2-3 M11 5h10 M3 12h6 M11 12h10 M3 19h6 M11 19h10",
  publish:"M7 17H5a3 3 0 0 1-1-5.8A7 7 0 0 1 17 8a4.5 4.5 0 0 1 1 9h-1 M12 21V10 M8 14l4-4 4 4",
  book:"M3 4h6a3 3 0 0 1 3 3v14a3 3 0 0 0-3-3H3z M21 4h-6a3 3 0 0 0-3 3v14a3 3 0 0 1 3-3h6z",
  search:"M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z M15 15l6 6",
  automation:"M3 4h6v6H3z M15 14h6v6h-6z M6 10v7h9 M15 4h6 M18 1v6",
  globe:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M2 12h20 M12 2c5 5 5 15 0 20 M12 2c-5 5-5 15 0 20",
  wallet:"M20 6H5a2 2 0 0 1 0-4h13v4 M3 4v15a2 2 0 0 0 2 2h15V6 M20 11h-5v5h5",
  pulse:"M2 12h4l3-7 5 14 3-7h5",
  settings:"M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6",
};
function NavIcon({name}:{name:string}){
  return <svg className="aca-workspace-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>;
}
export function WorkspaceNavigation({page,language,pending,disabled,onNavigate}:{
  page:WorkspacePage; language:"it"|"en"; pending:number; disabled:boolean; onNavigate:(page:WorkspacePage)=>void;
}){
  return <nav className="aca-workspace-navigation" aria-label={language==="it"?"Sezioni ACA Locale":"ACA Locale sections"}>
    {WORKSPACE_GROUPS.map(g=><div className="aca-workspace-nav-group" key={g.en}>
      <div className="aca-workspace-nav-title">{g[language]}</div>
      {g.pages.map(p=><button type="button" key={p.id} className="aca-workspace-nav-button" aria-current={page===p.id?"page":undefined} disabled={disabled}
        onClick={()=>onNavigate(p.id)}><NavIcon name={p.icon}/><span>{p[language]}</span>{p.id==="review"&&pending>0&&<span className="aca-tab-count">{pending}</span>}</button>)}
    </div>)}
  </nav>;
}
export type ContextAction={id:string;label:string;active:boolean;disabled?:boolean;onClick:()=>void};
export function WorkspaceHeading({page,language,actions,children}:{page:WorkspacePage;language:"it"|"en";actions:ContextAction[];children?:ReactNode}){
  const name=WORKSPACE_GROUPS.flatMap(g=>[...g.pages]).find(p=>p.id===page)?.[language]??"ACA Locale";
  return <header className="aca-workspace-heading">
    <div className="aca-workspace-heading-row"><h1>{name}</h1>{children}</div>
    {!!actions.length&&<nav className="aca-workspace-context" aria-label={language==="it"?"Sezioni della pagina":"Page sections"}>
      {actions.map(a=><button type="button" key={a.id} aria-pressed={a.active} disabled={a.disabled} onClick={a.onClick}>{a.label}</button>)}
    </nav>}
  </header>;
}
