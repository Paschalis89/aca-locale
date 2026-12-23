import { createHmac, timingSafeEqual } from 'node:crypto';
import { ForbiddenException } from '@nestjs/common';

export type ReopenProof = { kind:'STANDARD'|'THEME'; workId:string; field:string; gid:string; key:string; digest:string; originalDigest?:string; originalSourceValue?:string; sourceValue:string; sourceLocale:string; targetLocale:string; targetDigest:string|null; targetOutdated:boolean; revision:string|null };
export function verifyDiscardedReopenProof(shop:string,proof:unknown,timestamp?:string,signature?:string):ReopenProof {
  const data=proof as ReopenProof|undefined;
  const secret=process.env.SHOPIFY_API_SECRET;
  const at=Number(timestamp);
  if(!secret||!Number.isSafeInteger(at)||Math.abs(Date.now()-at)>60000||!signature||!/^[a-f0-9]{64}$/i.test(signature)||!data||
    !['STANDARD','THEME'].includes(data.kind)||
    ![data.workId,data.field,data.gid,data.key,data.digest,data.sourceValue,data.sourceLocale,data.targetLocale].every(v=>typeof v==='string'&&v.length>0)||
    !(data.targetDigest===null||typeof data.targetDigest==='string'&&/^[a-f0-9]{64}$/.test(data.targetDigest))||
    (data.originalSourceValue!==undefined&&(typeof data.originalSourceValue!=='string'||!data.originalSourceValue||data.originalSourceValue===data.sourceValue||!data.originalDigest||data.originalDigest===data.digest||data.sourceValue.length>25000))||
    (data.originalDigest!==undefined&&(typeof data.originalDigest!=='string'||!data.originalDigest))||typeof data.targetOutdated!=='boolean'||!(data.revision===null||typeof data.revision==='string')) throw new ForbiddenException('Fresh Shopify source verification required.');
  const expected=createHmac('sha256',secret).update(`reopen-discarded\n${timestamp}\n${shop}\n${JSON.stringify(data)}`).digest();
  const actual=Buffer.from(signature,'hex');
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw new ForbiddenException('Fresh Shopify source verification required.');
  return data;
}
