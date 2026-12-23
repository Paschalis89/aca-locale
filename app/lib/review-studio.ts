export type PreviewNode = string | { tag: string; children: PreviewNode[] };
const tags = new Set("p div span h1 h2 h3 h4 h5 h6 strong b em i u s del blockquote ul ol li table thead tbody tfoot tr th td pre code sup sub a br hr img".split(" "));
const voidTags = new Set(["br", "hr", "img"]);
const named: Record<string,string> = { amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",euro:"€",copy:"©",reg:"®",mdash:"—",ndash:"–",hellip:"…",rsquo:"’",lsquo:"‘",rdquo:"”",ldquo:"“" };
export function decodePreviewEntities(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity.startsWith("#")) {
      const n = entity[1].toLowerCase() === "x" ? Number.parseInt(entity.slice(2),16) : Number.parseInt(entity.slice(1),10);
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : whole;
    }
    return Object.hasOwn(named, entity.toLowerCase()) ? named[entity.toLowerCase()] : whole;
  });
}

/** Strict, bounded and inert: only a small formatting subset, no attributes, URLs,
 * DOMParser, raw HTML injection, resources, events or executable markup.
 * Unsupported/malformed markup is shown as escaped source, never partially interpreted. */
export function parseReviewPreview(value: string): PreviewNode[] | null {
  if (value.length > 100_000) return null;
  if (/^\s*\{\s*"type"\s*:\s*"root"/.test(value)) {
    try {
      const parsed=JSON.parse(value);let count=0;
      function rich(n:any,depth:number):PreviewNode {
        if(++count>500||depth>32||!n||typeof n!=="object")throw Error();
        if(n.type==="text"&&typeof n.value==="string"){
          let result:PreviewNode=n.value;
          if(n.bold===true)result={tag:"strong",children:[result]};
          if(n.italic===true)result={tag:"em",children:[result]};
          return result;
        }
        const tag=({root:"div",paragraph:"p",heading:"h3",list:n.listType==="ordered"?"ol":"ul","list-item":"li",link:"a"} as Record<string,string>)[n.type];
        if(!tag||!tags.has(tag)||!Array.isArray(n.children))throw Error();
        return {tag,children:n.children.map((c:any)=>rich(c,depth+1))};
      }
      return [rich(parsed,0)];
    }catch{return null;}
  }
  if (!/<[a-z!/]/i.test(value)) return [decodePreviewEntities(value)];
  const root: PreviewNode[] = [];
  const stack: {tag:string; children:PreviewNode[]}[] = [{ tag:"", children:root }];
  // Scan one tag at a time, tracking quotes. No regex backtracking over arbitrary HTML attributes.
  let count = 0;
  let position = 0;
  while (position < value.length) {
    if (++count > 5000 || stack.length > 40) return null;
    const parent = stack[stack.length-1];
    if (value[position] !== "<") {
      const next = value.indexOf("<",position);
      const end = next < 0 ? value.length : next;
      parent.children.push(decodePreviewEntities(value.slice(position,end)));
      position=end; continue;
    }
    if (value.startsWith("<!--",position)) {
      const end=value.indexOf("-->",position+4);
      if (end < 0) return null;
      position=end+3; continue;
    }
    let quote="";
    let end=position+1;
    for (;end<value.length;end++) {
      const c=value[end];
      if (quote) { if(c===quote) quote=""; continue; }
      if(c==='"'||c==="'") { quote=c; continue; }
      if(c==="<") return null;
      if(c===">") break;
    }
    if (end===value.length) return null;
    const token=value.slice(position,end+1);
    position=end+1;
    const matchTag = /^<(\/?)([a-zA-Z][\w:-]*)(?=[\s/>])/.exec(token);
    if (!matchTag) return null;
    const tag = matchTag[2].toLowerCase();
    if (!tags.has(tag)) return null;
    if (matchTag[1]) {
      if (parent.tag !== tag || voidTags.has(tag)) return null;
      stack.pop(); continue;
    }
    const node = {tag, children:[] as PreviewNode[]};
    parent.children.push(node);
    if (!voidTags.has(tag)) {
      if (/\/\s*>$/.test(token)) return null;
      stack.push(node);
    }
  }
  return position === value.length && stack.length === 1 ? root : null;
}
export function reviewExcerpt(value: string, limit = 110): string {
  const tree = parseReviewPreview(value);
  function flatten(nodes: PreviewNode[]): string {
    return nodes.map(n => typeof n === "string" ? n : flatten(n.children)).join(" ");
  }
  const compact = (tree ? flatten(tree) : value).replace(/\s+/g," ").trim();
  return compact.length > limit ? compact.slice(0,limit-1) + "…" : compact;
}
export function reviewFieldTitle(key: string | undefined, language: "it" | "en") {
  const labels: Record<string,[string,string]> = {
    title:["Titolo","Title"], body_html:["Descrizione","Description"], summary_html:["Sommario","Summary"],
    short_description:["Descrizione breve","Short description"], seo_title:["Titolo SEO","SEO title"], seo_description:["Descrizione SEO","SEO description"], hero_image:["Immagine principale","Hero image"], status:["Stato","Status"], ticketing_type:["Tipo di biglietteria","Ticketing type"], meta_title:["Titolo SEO","SEO title"], meta_description:["Descrizione SEO","SEO description"],
    product_type:["Tipo prodotto","Product type"], handle:["Handle","Handle"],
  };
  return labels[key ?? ""]?.[language === "it" ? 0 : 1] ?? (key?.includes(".") ? (language==="it"?"Campo del tema":"Theme field") : key || (language==="it"?"Campo traduzione":"Translation field"));
}
type BulkItem = { status: string; translatedValue?: string | null; aiReviewIssues?: unknown; aiReviewPassed?: boolean | null; aiReviewErrorMessage?: string | null };
type BulkContext = { requiresHumanReview:boolean; context:{complete:boolean}; correction:{state:string} };
export function isBulkReviewEligible(item: BulkItem, technicalState: string, context: BulkContext | null) {
  const hasContextEnvelope = item.aiReviewIssues !== null && typeof item.aiReviewIssues === "object" && !Array.isArray(item.aiReviewIssues);
  return item.status === "VALIDATED" && Boolean(item.translatedValue?.trim()) &&
    technicalState === "PASSED" && !item.aiReviewErrorMessage && item.aiReviewPassed !== false &&
    (!Array.isArray(item.aiReviewIssues) || item.aiReviewIssues.length === 0) &&
    (!hasContextEnvelope || Boolean(context && context.context.complete && !context.requiresHumanReview && context.correction.state === "NONE"));
}
export function nextReviewKey(keys: readonly string[], current: string) {
  const index = keys.indexOf(current);
  return index < 0 ? null : keys[index+1] ?? keys[index-1] ?? null;
}
/** Simple bounded changed span; intentionally not a linguistic diff. */
export function changedSpan(before: string, after: string) {
  let start=0, end=0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  while (end < before.length-start && end < after.length-start && before[before.length-1-end] === after[after.length-1-end]) end++;
  return { prefix:after.slice(0,start), changed:after.slice(start,after.length-end), suffix:after.slice(after.length-end), removed:before.slice(start,before.length-end) };
}
