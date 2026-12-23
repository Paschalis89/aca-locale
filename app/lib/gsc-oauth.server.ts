// The external browser handoff is one-time and bound to a first-party Secure/HttpOnly cookie.
// No credentials, account identifiers or Google callback parameters are rendered to the browser.
export const PROOF_COOKIE="__Host-aca_gsc_proof";
export const securityHeaders={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"};
export function cookie(value:string,maxAge:number){return PROOF_COOKIE+"="+value+"; Path=/; Max-Age="+maxAge+"; Secure; HttpOnly; SameSite=Lax";}
export function proof(request:Request){
 const matches=(request.headers.get("cookie")??"").split(";").map(v=>v.trim()).filter(v=>v.startsWith(PROOF_COOKIE+"="));
 return matches.length===1?matches[0].slice(PROOF_COOKIE.length+1):"";
}
export async function internalGsc(action:"launch"|"callback",body:unknown){
 const secret=process.env.ACA_LOCALE_INTERNAL_SECRET;
 if(!secret)return null;
 try{const base=process.env.ACA_LOCALE_BACKEND_URL??"http://127.0.0.1:3001";const r=await fetch(base+"/api/v1/internal/gsc/"+action,{method:"POST",redirect:"error",headers:{"Content-Type":"application/json","x-aca-locale-internal-secret":secret},body:JSON.stringify(body),signal:AbortSignal.timeout(35000)});return r.ok?await r.json():null;}catch{return null;}
}
export function completion(ok:boolean){
 return new Response('<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ACA Locale · Google Search Console</title><style>body{font-family:system-ui;background:#f3f2e7;padding:32px;color:#21374e}main{max-width:540px;margin:auto;background:white;border:1px solid #dfe4ea;border-radius:14px;padding:24px}h1{font-size:22px;color:#153b80}</style><main><h1>'+ (ok?'Google Search Console collegato':'Collegamento non completato') +'</h1><p>'+ (ok?'Torna ad ACA Locale, premi Aggiorna connessione e seleziona la proprietà del negozio.':'Torna ad ACA Locale e ripeti il collegamento. Se necessario, controlla la configurazione OAuth e i permessi.') +'</p><p>Puoi chiudere questa scheda.</p></main></html>',{status:ok?200:400,headers:{...securityHeaders,"Content-Type":"text/html; charset=utf-8","Set-Cookie":cookie("",0)}});
}
