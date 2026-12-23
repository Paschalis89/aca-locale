export const WORKSPACE_GROUPS = [
  { it:"Flusso traduzioni", en:"Translation workflow", pages:[
    { id:"overview", it:"Panoramica", en:"Overview", icon:"dashboard" },
    { id:"scanner", it:"Scansione negozio", en:"Store scan", icon:"scan" },
    { id:"jobs", it:"Lavori", en:"Jobs", icon:"jobs" },
    { id:"review", it:"Revisione", en:"Review", icon:"review" },
    { id:"publish", it:"Pubblicazioni", en:"Publications", icon:"publish" },
  ]},
  { it:"Ottimizzazione", en:"Optimization", pages:[
    { id:"glossary", it:"Glossario e Keyword", en:"Glossary & Keywords", icon:"book" },
    { id:"seo", it:"SEO internazionale", en:"International SEO", icon:"search" },
    { id:"automations", it:"Automazioni", en:"Automations", icon:"automation" },
  ]},
  { it:"Sistema", en:"System", pages:[
    { id:"markets", it:"Mercati e lingue", en:"Markets & languages", icon:"globe" },
    { id:"usage", it:"Consumi e budget", en:"Usage & budget", icon:"wallet" },
    { id:"operations", it:"Operazioni", en:"Operations", icon:"pulse" },
    { id:"settings", it:"Impostazioni", en:"Settings", icon:"settings" },
  ]},
] as const;
export type WorkspacePage = typeof WORKSPACE_GROUPS[number]["pages"][number]["id"];
export function currentWorkspacePage(route:string, reviewStatus:string):WorkspacePage {
  if(route==="review"&&["APPROVED","PUBLISHED","PUBLICATION_ATTENTION","OBSOLETE"].includes(reviewStatus))return "publish";
  if(route==="budget")return "usage";
  if(route==="ai-core")return "settings";
  return WORKSPACE_GROUPS.some(g=>g.pages.some(p=>p.id===route))?route as WorkspacePage:"overview";
}

/** Group filters are UI-only. Exact statuses remain selectable. */
export function matchesJobStatus(kind:"STANDARD"|"THEME", status:string, filter:string):boolean {
  if(filter==="ALL")return true;
  if(filter==="ACTIVE")return (kind==="STANDARD"?["QUEUED","RUNNING"]:["DRAFT","TRANSLATING","NEEDS_REVIEW","PARTIAL_REVIEW","APPROVED","PUBLISHING"]).includes(status);
  if(filter==="DONE")return status===(kind==="STANDARD"?"COMPLETED":"PUBLISHED");
  return status===filter;
}
