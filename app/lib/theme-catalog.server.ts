import {createHash} from "node:crypto";
import {MAX_THEME_EVIDENCE} from "./theme-coverage-evidence";
import { belongsToTheme, classifyThemeField, excludedReason, countFields, type DraftIndex, type ThemeOriginal, type ThemeTarget, type ThemeCategory } from "./theme-studio-domain";
import { parseThemeResourceId } from "./theme-resource-identity";

export const THEME_CATALOG_PAGE_SIZE = 25;
const DETAIL_BATCH_SIZE = 5;

async function query(admin: any, document: string, variables: Record<string, unknown>) {
  const response = await admin.graphql(document, { variables });
  const result = await response.json();
  if (result.errors?.length || !result.data) throw new Error("Shopify theme catalog query failed. Verify read_themes/read_translations or retry.");
  return result.data;
}

function readConnection(connection: any, maximum: number, after: string|null) {
  if (!Array.isArray(connection?.nodes) || connection.nodes.length > maximum ||
      typeof connection.pageInfo?.hasNextPage !== "boolean" ||
      (connection.pageInfo.hasNextPage && (typeof connection.pageInfo.endCursor !== "string" ||
        !connection.pageInfo.endCursor || connection.pageInfo.endCursor === after || !connection.nodes.length))) {
    throw new Error("Incomplete Shopify catalog page.");
  }
  return { nodes: connection.nodes as any[], nextCursor: connection.pageInfo.hasNextPage ? connection.pageInfo.endCursor as string : null };
}

function validatedContent(node:any){
  if(!Array.isArray(node?.translatableContent)||!Array.isArray(node?.translations))throw new Error("Incomplete theme resource.");
  const originals: ThemeOriginal[] = node.translatableContent;
  const targets: ThemeTarget[] = node.translations;
  const keys = new Set<string>();
  for (const field of originals) {
    if (!field || typeof field.key !== "string" || keys.has(field.key) ||
      typeof field.type !== "string" || typeof field.locale !== "string" ||
      (field.value !== null && typeof field.value !== "string")) throw new Error("Invalid or duplicated source fields.");
    keys.add(field.key);
  }
  if (targets.some(t => !t || typeof t.key !== "string" ||
    typeof t.outdated !== "boolean" || (t.value !== null && typeof t.value !== "string"))) throw new Error("Invalid translation fields.");
  return {originals,targets};
}
// Match exact source key/type/locale/full text. Digest is resource-specific.
function sourceSignature(f:ThemeOriginal){
  return createHash("sha256").update(JSON.stringify([f.key,f.type,f.locale,f.value])).digest("hex");
}
export function automationCandidate(field:ThemeOriginal, targets:ThemeTarget[]){
  return !excludedReason(field)&&field.value!.length<=2000&&!targets.some(t=>t.key===field.key)
    ? {key:field.key,digest:field.digest,characters:field.value!.length}:null;
}
function summarize(node: any, themeNumericId: string, drafts: Map<string, DraftIndex>, detail: boolean, evidence?:string[], automation=false) {
  const category = belongsToTheme(node?.resourceId ?? "", themeNumericId);
  if (!category) throw new Error("Incomplete or out-of-scope theme resource.");
  const {originals,targets}=validatedContent(node);
  const draft = drafts.get(node.resourceId);
  const fields = originals.map(f => classifyThemeField(f, targets, draft));
  if(evidence)for(const [i,field] of fields.entries())if(field.status!=="EXCLUDED"&&evidence.length<=MAX_THEME_EVIDENCE)evidence.push(sourceSignature(originals[i]!));
  return { resourceId: node.resourceId as string, category, counts: countFields(fields),
    draft: draft ? { id: draft.id, status: draft.status, archived: draft.archived } : null,
    ...(detail ? { fields } : {}),
    ...(automation ? { candidates: originals.flatMap(f=>{const candidate=automationCandidate(f,targets);return candidate?[candidate]:[];}) } : {}) };
}

/** Discover by category, then load full text ONLY for verified IDs of the selected theme.
 * Other themes are never counted or sent to the browser. Shopify's parent nested connection
 * can be empty even when the category catalog contains resources. No writes or provider calls.
 */
export async function scanThemeCatalogPage(admin: any, input: {
  themeId: string; numericId: string; locale: string; category: ThemeCategory; after: string|null;
  drafts: Map<string, DraftIndex>; includeEvidence?:boolean; automation?:boolean;
}) {
  const { themeId, numericId, locale, category, after, drafts } = input;
  const data = await query(admin, `#graphql
    query AcaThemeStudioCatalog($themeId: ID!, $resourceType: TranslatableResourceType!, $after: String) {
      theme(id:$themeId) { id }
      translatableResources(first:25,resourceType:$resourceType,after:$after) {
        nodes { resourceId }
        pageInfo { hasNextPage endCursor }
      }
    }`, { themeId, resourceType: category, after });
  if (data.theme?.id !== themeId) throw new Error("Shopify theme unavailable.");
  const {nodes, nextCursor} = readConnection(data.translatableResources, THEME_CATALOG_PAGE_SIZE, after);
  const scoped: string[] = [];
  const seen = new Set<string>();
  let unknown = 0, otherThemes = 0;
  for (const node of nodes) {
    if (typeof node?.resourceId !== "string" || seen.has(node.resourceId)) throw new Error("Invalid or duplicated catalog resource.");
    const id = node.resourceId;
    seen.add(id);
    const identity = parseThemeResourceId(id);
    if (!identity) { unknown++; continue; }
    if (identity.themeId !== numericId) { otherThemes++; continue; }
    if (belongsToTheme(id, numericId) !== category) { unknown++; continue; }
    scoped.push(id);
  }
  const resources: ReturnType<typeof summarize>[] = [];
  const evidence=input.includeEvidence?[] as string[]:undefined;
  for (let offset=0; offset<scoped.length; offset+=DETAIL_BATCH_SIZE) {
    const ids = scoped.slice(offset, offset+DETAIL_BATCH_SIZE);
    const detail = await query(admin, `#graphql
      query AcaThemeStudioScopedDetails($ids:[ID!]!,$first:Int!,$locale:String!) {
        translatableResourcesByIds(resourceIds:$ids,first:$first) {
          nodes { resourceId translatableContent { key value type locale digest }
            translations(locale:$locale) { key value outdated market { id } } }
          pageInfo { hasNextPage endCursor }
        }
      }`, {ids,first:ids.length,locale});
    const result = readConnection(detail.translatableResourcesByIds,ids.length,null);
    const returned = new Set<string>();
    for (const node of result.nodes) {
      if (!ids.includes(node?.resourceId) || returned.has(node.resourceId)) throw new Error("Unexpected scoped detail result.");
      returned.add(node.resourceId);
      resources.push(summarize(node,numericId,drafts,false,evidence,input.automation));
    }
    if (result.nextCursor || returned.size !== ids.length) throw new Error("Missing scoped theme details.");
  }
  return { resources, nextCursor, unknown, otherThemes, scanned: nodes.length, ...(evidence?{signatures:evidence.length<=MAX_THEME_EVIDENCE?evidence:null}:{}) };
}

export async function readThemeStudioDetail(admin:any, input:{
  themeId:string; numericId:string; locale:string; resourceId:string; drafts:Map<string,DraftIndex>;
}) {
  const {themeId,numericId,locale,resourceId,drafts}=input;
  if (!belongsToTheme(resourceId,numericId)) throw new Error("Out-of-scope theme resource.");
  const data=await query(admin,`#graphql
    query AcaThemeStudioDetail($themeId: ID!, $locale: String!, $resourceId: ID!) {
      theme(id:$themeId) { id }
      translatableResource(resourceId:$resourceId) {
        resourceId translatableContent { key value type locale digest }
        translations(locale:$locale) { key value outdated market { id } }
      }
    }`,{themeId,locale,resourceId});
  if(data.theme?.id!==themeId||data.translatableResource?.resourceId!==resourceId) throw new Error("Shopify theme/resource unavailable.");
  return summarize(data.translatableResource,numericId,drafts,true);
}

/** Diagnostic only: parent fields may overlap the category catalog and must not be added to coverage. */
export async function readThemeParentFieldCount(admin:any, themeId:string):Promise<number|null> {
  const data=await query(admin,`#graphql
    query AcaThemeStudioParentDiagnostic($themeId:ID!) {
      theme(id:$themeId) { id }
      translatableResource(resourceId:$themeId) { resourceId translatableContent { key } }
    }`,{themeId});
  if(data.theme?.id!==themeId||data.translatableResource?.resourceId!==themeId||
     !Array.isArray(data.translatableResource.translatableContent)) return null;
  return data.translatableResource.translatableContent.length;
}

/** Read-only, bounded source evidence for the selected parent; never adds jobs or coverage. */
export async function readThemeParentEvidence(admin:any,themeId:string,locale:string){
  const data=await query(admin,`#graphql
    query AcaThemeStudioParentEvidence($themeId:ID!,$locale:String!) {
      theme(id:$themeId) { id }
      translatableResource(resourceId:$themeId) {
        resourceId translatableContent { key value type locale digest }
        translations(locale:$locale) { key value outdated market { id } }
      }
    }`,{themeId,locale});
  if(data.theme?.id!==themeId||data.translatableResource?.resourceId!==themeId)throw new Error("Unexpected parent identity.");
  const {originals,targets}=validatedContent(data.translatableResource);
  let eligible=0;
  const signatures:string[]=[];
  for(const field of originals){
    if(classifyThemeField(field,targets).status==="EXCLUDED")continue;
    eligible++;
    if(eligible<=MAX_THEME_EVIDENCE)signatures.push(sourceSignature(field));
  }
  return {parentFields:originals.length,eligible,excluded:originals.length-eligible,signatures:eligible<=MAX_THEME_EVIDENCE?signatures:null};
}


// Internal, fresh attestation: full source never comes from browser previews.
export async function assertAutomationTheme(admin:any,themeId:string){
  const gid='gid://shopify/OnlineStoreTheme/'+themeId;
  const data=await query(admin,`#graphql
    query AcaThemeAutomationIdentity($id:ID!){theme(id:$id){id role} shopLocales{locale primary published}}
  `,{id:gid});
  if(data.theme?.id!==gid||data.theme.role!=='MAIN'||!Array.isArray(data.shopLocales)||
    !data.shopLocales.some((l:any)=>l.locale==='it'&&l.primary===true)||
    !data.shopLocales.some((l:any)=>l.locale==='en'&&l.published===true))
      throw new Error('Configured published theme or IT → EN locale unavailable.');
  return gid;
}
export async function verifyAutomationField(admin:any,themeId:string,resourceGid:string,key:string,digest:string){
  if(!belongsToTheme(resourceGid,themeId))throw new Error('Resource outside theme.');
  const gid=await assertAutomationTheme(admin,themeId);
  const data=await query(admin,`#graphql
    query AcaThemeAutomationVerify($id:ID!,$resourceId:ID!){
      theme(id:$id){id role}
      translatableResource(resourceId:$resourceId){resourceId translatableContent{key value type locale digest}
        translations(locale:"en"){key value outdated market{id}}}
    }
  `,{id:gid,resourceId:resourceGid});
  if(data.theme?.id!==gid||data.theme.role!=='MAIN'||data.translatableResource?.resourceId!==resourceGid)throw new Error('Theme identity changed.');
  const {originals,targets}=validatedContent(data.translatableResource);
  const field=originals.find(f=>f.key===key&&f.digest===digest);
  if(!field||!automationCandidate(field,targets))return null;
  return {key,digest,sourceValue:field.value!,contentType:/<\/?[a-z][^>]*>/i.test(field.value!)?'HTML':'TEXT'};
}
