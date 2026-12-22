import type {Counts,StudioField} from "./theme-studio-domain";
export const THEME_SELECTION_LIMIT=50;
export const eligibleThemeField=(f:StudioField)=>!f.assigned&&!f.blocked&&(f.status==="MISSING"||f.status==="OUTDATED");
export const themeTextTotal=(counts:Counts)=>counts.translated+counts.missing+counts.outdated;
export const themeCoverage=(counts:Counts)=>themeTextTotal(counts)?Math.round(1000*counts.translated/themeTextTotal(counts))/10:null;
const groups=[
  {id:"shipping",it:"Spedizioni e consegna",en:"Shipping and delivery",match:/^(shipping|delivery|fulfillment|split_shipping|shipping_rates)(_|$)/},
  {id:"subscriptions",it:"Abbonamenti e rinnovi",en:"Subscriptions and renewals",match:/^(subscriptions?|following_cycles_by|selling_plan|recurring|payment_schedule)(_|$)/},
  {id:"cart",it:"Carrello",en:"Cart",match:/^(cart|basket|mini_cart)(_|$)/},
  {id:"checkout",it:"Checkout e pagamenti",en:"Checkout and payments",match:/^(checkout|payment|payments|billing)(_|$)/},
  {id:"search",it:"Ricerca e filtri",en:"Search and filters",match:/^(search|predictive_search|filters?|facets)(_|$)/},
  {id:"account",it:"Account cliente",en:"Customer account",match:/^(customers?|account|accounts|login|register)(_|$)/},
  {id:"products",it:"Prodotti e collezioni",en:"Products and collections",match:/^(products?|collections?|product_cards?)(_|$)/},
  {id:"navigation",it:"Navigazione e pulsanti",en:"Navigation and buttons",match:/^(navigation|menus?|header|footer|buttons?|actions)(_|$)/},
] as const;
export type ThemeFieldGroup=typeof groups[number]["id"]|"other"|"technical";
export function themeFieldGroup(f:StudioField):ThemeFieldGroup{
  if(f.status==="EXCLUDED")return "technical";
  const parts=f.key.toLowerCase().split(":")[0]!.split(".");
  return groups.find(g=>parts.some(p=>g.match.test(p)))?.id??"other";
}
export function themeGroupName(id:ThemeFieldGroup,it:boolean){
  if(id==="technical")return it?"Campi tecnici esclusi":"Excluded technical fields";
  if(id==="other")return it?"Altri testi":"Other text";
  const group=groups.find(g=>g.id===id);
  return group?(it?group.it:group.en):id;
}
const explicit:Record<string,[string,string]>={
  "shipping.split_shipping_arrives_in":["Arrivo in più spedizioni","Arrival in multiple shipments"],
  "following_cycles_by.week":["Abbonamento settimanale","Weekly subscription"],
  "following_cycles_by.year":["Abbonamento annuale","Yearly subscription"],
  "following_cycles_by.month":["Abbonamento mensile","Monthly subscription"],
  "following_cycles_by.day":["Abbonamento giornaliero","Daily subscription"],
};
export function themeFieldPresentation(f:StudioField,it:boolean){
  const key=f.key.split(":")[0]!;
  const parts=key.split(".");
  const variant=parts[parts.length-1]??"";
  const plural=["zero","one","two","few","many","other"].includes(variant);
  const base=plural?parts.slice(0,-1).join("."):key;
  const known=Object.entries(explicit).find(([suffix])=>base===suffix||base.endsWith("."+suffix))?.[1];
  // Use readable source text for unfamiliar text keys rather than making up a semantic label.
  const text=f.sourcePreview.replace(/\s+/g," ").trim();
  const fallback=(f.status!=="EXCLUDED"&&text&&!/<[a-z!/]/i.test(text))
    ?text.length>90?text.slice(0,89)+"…":text
    :parts.slice(plural?-3:-2,plural?-1:undefined).map(p=>p.replace(/[_-]+/g," ")).join(" · ")||key;
  return {title:known?.[it?0:1]??fallback,variant:plural?variant:null,group:themeFieldGroup(f)};
}
export type ThemeStatusFilter="ALL"|"AVAILABLE"|"ASSIGNED"|"TRANSLATED"|"MISSING"|"OUTDATED"|"EXCLUDED"|"BLOCKED";
export function filterThemeFields(fields:StudioField[],filter:string,group:string,search:string,it:boolean){
  const q=search.trim().toLocaleLowerCase(it?"it":"en");
  return fields.filter(f=>{
    if(group!=="ALL"&&themeFieldGroup(f)!==group)return false;
    if(!(filter==="ALL"||filter==="AVAILABLE"&&eligibleThemeField(f)||filter==="ASSIGNED"&&f.assigned||filter==="BLOCKED"&&f.blocked&&!f.assigned&&(f.status==="MISSING"||f.status==="OUTDATED")||f.status===filter))return false;
    return !q||[f.key,f.sourcePreview,f.translatedPreview??"",themeFieldPresentation(f,it).title,themeGroupName(themeFieldGroup(f),it)].some(s=>s.toLocaleLowerCase(it?"it":"en").includes(q));
  });
}
export function groupThemeFields(fields:StudioField[]){
  const buckets=new Map<ThemeFieldGroup,StudioField[]>();
  for(const field of fields){const id=themeFieldGroup(field);const bucket=buckets.get(id)??[];bucket.push(field);buckets.set(id,bucket);}
  return [...buckets.entries()].sort(([a],[b])=>{
    const rank=(id:ThemeFieldGroup)=>id==="technical"?groups.length+1:id==="other"?groups.length:groups.findIndex(g=>g.id===id);
    return rank(a)-rank(b);
  });
}
export function themeSelection(previous:string[],fields:StudioField[],requested:string[],select:boolean){
  const allowed=new Set(fields.filter(eligibleThemeField).map(f=>f.key));
  const result=new Set(previous.filter(key=>allowed.has(key)));
  for(const key of requested){
    if(!select)result.delete(key);
    else if(allowed.has(key)&&result.size<THEME_SELECTION_LIMIT)result.add(key);
  }
  return [...result];
}
export function themePlaceholderNames(value:string){
  return [...new Set(value.match(/%\{[a-zA-Z0-9_]+\}/g)??[])];
}
