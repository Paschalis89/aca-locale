import {createHmac,timingSafeEqual} from 'node:crypto';
import {ForbiddenException} from '@nestjs/common';
export type RecoveryProof={action:'RELINK'|'ARCHIVE_FIELD';draftId:string;gid:string;themeId:string;locale:string;sourceLocale:string;oldKey:string;oldDigest:string;revision:string|null;missing:true;candidate?:{key:string;digest:string;value:string;type:string;targetDigest:string|null;targetOutdated:boolean}};
export function verifyThemeRecovery(shop:string,input:unknown,secret:string|undefined,timestamp?:string,signature?:string):RecoveryProof{
 const p=input as RecoveryProof,at=Number(timestamp);
 const fail=()=>{throw new ForbiddenException('Fresh Shopify recovery verification required.');};
 if(!secret||!Number.isSafeInteger(at)||Math.abs(Date.now()-at)>60000||!signature||!/^[a-f0-9]{64}$/.test(signature)||!p||!['RELINK','ARCHIVE_FIELD'].includes(p.action)||p.missing!==true||
 ![p.draftId,p.gid,p.themeId,p.locale,p.sourceLocale,p.oldKey,p.oldDigest].every(v=>typeof v==='string'&&v.length>0&&v.length<=300)||!(p.revision===null||typeof p.revision==='string'))return fail();
 const expected=createHmac('sha256',secret).update(`theme-recovery\n${timestamp}\n${shop}\n${JSON.stringify(p)}`).digest();
 if(!timingSafeEqual(expected,Buffer.from(signature,'hex')))return fail();
 const c=p.candidate;
 if(p.action==='RELINK'){
   if(!c||typeof c.key!=='string'||!c.key||c.key.length>300||c.key===p.oldKey||typeof c.digest!=='string'||!c.digest.trim()||c.digest.length>256||typeof c.value!=='string'||!c.value.trim()||c.value.length>25000||
     !['SINGLE_LINE_TEXT_FIELD','MULTI_LINE_TEXT_FIELD','RICH_TEXT_FIELD'].includes(c.type)||!(c.targetDigest===null||typeof c.targetDigest==='string'&&/^[a-f0-9]{64}$/.test(c.targetDigest))||typeof c.targetOutdated!=='boolean'||
     /^\s*(?:shopify:\/\/|https?:\/\/|gid:\/\/|mailto:|tel:)/i.test(c.value)||/<\s*(?:script|style|iframe)\b|javascript\s*:/i.test(c.value)||/\{[%{][\s\S]*?[%}]\}/.test(c.value)||/^\s*[\[{]/.test(c.value)&&/"(?:type|children|blocks)"\s*:/.test(c.value))return fail();
 }else if(c!==undefined)return fail();
 return p;
}
