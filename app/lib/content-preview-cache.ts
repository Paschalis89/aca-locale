import {imageUrl,themeFilename,type PreviewImage,type ThemeManifest} from "./content-preview-domain";
import {resourceIdentity} from "./resource-destinations";
type Read=(url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
type Cached<T>={promise:Promise<T|null>;expires:number};
const TTL=5*60_000, FAILURE_TTL=30_000, MAX_CACHE=400;
export function createContentPreviewCache(read:Read) {
  const stores=new Map<string,Cached<PreviewImage>>();
  const themes=new Map<string,Cached<ThemeManifest>>();
  let queue:{gid:string;resolve:(value:PreviewImage|null)=>void}[]=[];
  let timer:ReturnType<typeof setTimeout>|null=null,storeBusy=false;
  const themeQueue:(()=>Promise<void>)[]=[];let themeBusy=0;
  let disposed=false;
  function trim<T>(map:Map<string,Cached<T>>){
    for(const [key,value] of map)if(value.expires<Date.now())map.delete(key);
    while(map.size>MAX_CACHE){const entry=[...map.entries()].find(([,v])=>v.expires!==Infinity);if(!entry)break;map.delete(entry[0]);}
  }
  function cache<T>(map:Map<string,Cached<T>>,key:string,start:()=>Promise<T|null>){
    const previous=map.get(key);
    if(previous&&previous.expires>Date.now())return previous.promise;
    map.delete(key);
    if(disposed||map.size>=MAX_CACHE&&[...map.values()].every(row=>row.expires===Infinity))return Promise.resolve(null);
    const entry:Cached<T>={promise:Promise.resolve(null),expires:Infinity};
    entry.promise=start().catch(()=>null).then(value=>{entry.expires=Date.now()+(value?TTL:FAILURE_TTL);trim(map);return value;});
    map.set(key,entry);trim(map);return entry.promise;
  }
  const sanitize=(data:unknown):PreviewImage|null=>{
    if(!data||typeof data!=="object")return null;
    const value=data as PreviewImage,url=imageUrl(value.url);
    return url?{url,alt:typeof value.alt==="string"?value.alt.slice(0,180):""}:null;
  };
  async function flush(){
    timer=null;if(storeBusy||disposed)return;storeBusy=true;
    try{
      while(queue.length&&!disposed){
        const batch=queue.splice(0,20);
        const params=new URLSearchParams({kind:"store"});batch.forEach(row=>params.append("gid",row.gid));
        try{
          const answer=await read("/api/shopify/content-context?"+params,{},false);
          const rows=answer?.kind==="store"&&Array.isArray(answer.rows)?answer.rows:[];
          for(const row of batch){const matches=rows.filter((r:any)=>r?.gid===row.gid);row.resolve(matches.length===1?sanitize(matches[0].image):null);}
        }catch{batch.forEach(row=>row.resolve(null));}
      }
    }finally{storeBusy=false;}
  }
  function pumpThemes(){
    while(themeQueue.length&&themeBusy<2&&!disposed){
      themeBusy++;void themeQueue.shift()!().finally(()=>{themeBusy--;pumpThemes();});
    }
  }
  return {
    store(gid:string){
      if(!["Product","Collection","Article"].includes(resourceIdentity(gid)?.kind??""))return Promise.resolve(null);
      return cache(stores,gid,()=>new Promise(resolve=>{
        queue.push({gid,resolve});
        if(!timer&&!storeBusy)timer=setTimeout(()=>void flush(),25);
      }));
    },
    theme(gid:string){
      const filename=themeFilename(gid);
      if(!filename)return Promise.resolve(null);
      return cache(themes,gid,()=>new Promise<ThemeManifest|null>(resolve=>{
        themeQueue.push(async()=>{
          try {
            if(disposed){resolve(null);return;}
            const answer=await read("/api/shopify/content-context?"+new URLSearchParams({kind:"theme",gid}),{},false);
            const m=answer?.kind==="theme"?answer.manifest:null;
            if(m?.gid!==gid||m?.filename!==filename||!Array.isArray(m?.locations)||m.locations.length>300){resolve(null);return;}
            const locations=m.locations.filter((row:any)=>Array.isArray(row?.path)&&row.path.every((v:any)=>typeof v==="string")&&Array.isArray(row.types)&&row.types.every((v:any)=>typeof v==="string")&&Array.isArray(row.settings)&&row.settings.every((v:any)=>typeof v==="string"))
              .map((row:any)=>({path:row.path,types:row.types,settings:row.settings,disabled:row.disabled===true,image:sanitize(row.image)}));
            resolve({gid,filename,role:typeof m.role==="string"?m.role:"UNKNOWN",locations});
          }catch{resolve(null);}
        });pumpThemes();
      }));
    },
    dispose(){
      disposed=true;if(timer)clearTimeout(timer);timer=null;
      queue.forEach(row=>row.resolve(null));queue=[];
      for(const task of themeQueue.splice(0))void task();
      stores.clear();themes.clear();
    }
  };
}
