import {createHash} from 'node:crypto';
export function seoAdvisorKind(key:string){
 const k=key.trim().toLowerCase();
 if(/(^|[._-])(meta[_-]?title|seo[_-]?title|title[_-]?tag)([._-]|$)/.test(k))return 'TITLE';
 if(/(^|[._-])(meta[_-]?description|seo[_-]?description)([._-]|$)/.test(k))return 'DESCRIPTION';
 if(/(^|[._-])(alt|alt[_-]?text|image[_-]?alt)([._-]|$)/.test(k))return 'ALT';
 return null;
}
export function seoFingerprint(context:unknown){return createHash('sha256').update(JSON.stringify(['ACA_SEO_V1',context])).digest('hex');}
export function plainSeoText(value:unknown,max:number):value is string{
 return typeof value==='string'&&value.trim().length>0&&[...value].length<=max&&!/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]|\{[{%]|[}%]\}/.test(value);
}
export function normalizeSeoReply(text:string){
 if(text.length>18000)throw Error('Invalid SEO answer');
 const value=JSON.parse(text.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''));
 if(!value||typeof value!=='object'||Array.isArray(value)||!plainSeoText(value.suggestedText,1200)||
    !Array.isArray(value.observations)||!value.observations.length||value.observations.length>5||
    !value.observations.every((x:unknown)=>plainSeoText(x,400))||
    !Array.isArray(value.keywordIdeas)||value.keywordIdeas.length>5||!value.keywordIdeas.every((x:unknown)=>plainSeoText(x,100)))throw Error('Invalid SEO answer');
 return {suggestedText:value.suggestedText.trim() as string,observations:value.observations.map((x:string)=>x.trim()) as string[],keywordIdeas:[...new Set<string>(value.keywordIdeas.map((x:string)=>x.trim()))]};
}
export const knownToken=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
