// Shopify rich text is a JSON document, not a string to translate wholesale.
// Project only text leaves; keep every other property and node in its original place.
type Node = Record<string, unknown>;
const containers = new Set(['root','paragraph','heading','list','list-item','link']);
export function parseShopifyRichText(value: string) {
  if (value.length > 25000) return null;
  try {
    const root = JSON.parse(value) as Node;
    if (root?.type !== 'root') return null;
    const leaves: Node[] = [];
    let count = 0;
    function shape(node: unknown, depth: number): unknown {
      if (!node || typeof node !== 'object' || Array.isArray(node) || depth > 32 || ++count > 500) throw Error();
      const n = node as Node;
      const entries = Object.keys(n).sort();
      if (entries.some(k => ['__proto__','constructor','prototype'].includes(k))) throw Error();
      if (n.type === 'text') {
        if (typeof n.value !== 'string' || 'children' in n || leaves.length >= 100) throw Error();
        if (n.value.trim()) leaves.push(n);
      } else {
        if (typeof n.type !== 'string' || !containers.has(n.type) || (n.type === 'root' && depth !== 0) || !Array.isArray(n.children) || 'value' in n) throw Error();
      }
      return Object.fromEntries(entries.map(k => [k, k === 'children' ? (n.children as unknown[]).map(c => shape(c,depth+1)) :
        k === 'value' && n.type === 'text' && (n.value as string).trim() ? null : n[k]]));
    }
    const signature = JSON.stringify(shape(root,0));
    return leaves.length ? {root,leaves,signature} : null;
  } catch { return null; }
}
export const isRichTextJson = (value:string, type?:string) =>
  (type?.toUpperCase() === 'RICH_TEXT_FIELD' || /^\s*\{\s*"type"\s*:\s*"root"/.test(value)) && /^\s*\{/.test(value);
const escape = (s:string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
export function richTextProjection(value:string) {
  const parsed = parseShopifyRichText(value);
  if (!parsed) throw new Error('Unsupported Shopify rich text structure.');
  return parsed.leaves.map(n=>'<p>'+escape(n.value as string)+'</p>').join('');
}
export function restoreRichTextProjection(source:string, translated:string) {
  const parsed=parseShopifyRichText(source);
  const items=Array.from(translated.trim().matchAll(/<p>([^<>]*)<\/p>/g));
  if (!parsed || items.length!==parsed.leaves.length || items.map(m=>m[0]).join('')!==translated.trim().replace(/<\/p>\s+<p>/g,'</p><p>'))
    throw new Error('Provider did not preserve Shopify rich text projection.');
  items.forEach((m,i)=>{
    const value=m[1].replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(entity,name:string)=>{
      const named:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0',rsquo:'’',lsquo:'‘',rdquo:'”',ldquo:'“',mdash:'—',ndash:'–',hellip:'…'};
      if(name[0]==='#'){
        const code=name[1].toLowerCase()==='x'?parseInt(name.slice(2),16):parseInt(name.slice(1),10);
        if(code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff))return String.fromCodePoint(code);
      }else if(Object.hasOwn(named,name.toLowerCase()))return named[name.toLowerCase()];
      throw new Error('Unsupported entity in Shopify rich text projection.');
    });
    if(!value.trim())throw new Error('Empty Shopify rich text leaf.');
    parsed.leaves[i].value=value;
  });
  return JSON.stringify(parsed.root);
}
export function richTextStructureMatches(source:string,target:string) {
  const a=parseShopifyRichText(source),b=parseShopifyRichText(target);
  return !!a && !!b && a.signature===b.signature;
}
