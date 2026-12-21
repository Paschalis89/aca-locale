import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { belongsToTheme, classifyThemeField, countFields, type DraftIndex, type ThemeOriginal, type ThemeTarget } from "../lib/theme-studio-domain";

/** R4.8A.12T: read-only, scoped to the selected Shopify parent theme. */
export async function loader({ request }: LoaderFunctionArgs) {
  const { admin } = await authenticate.admin(request);
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return Response.json({message:"Missing Shopify ID token."},{status:401});
  const p = new URL(request.url).searchParams;
  const themeId = p.get("themeId") ?? "";
  const locale = p.get("locale") ?? "";
  const after = p.get("after");
  const resourceId = p.get("resourceId");
  const numericId = /^gid:\/\/shopify\/OnlineStoreTheme\/([1-9][0-9]{0,19})$/.exec(themeId)?.[1];
  if (!numericId || !/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(locale) || locale === "it" ||
      (after !== null && (!after || after.length > 1024)) ||
      (resourceId !== null && (!belongsToTheme(resourceId,numericId) || after !== null))) {
    return Response.json({message:"Invalid theme, resource, locale or cursor."},{status:400});
  }
  try {
    const backend = process.env.ACA_LOCALE_BACKEND_URL ?? "http://127.0.0.1:3001";
    const index = await fetch(`${backend}/api/v1/translations/theme-drafts/index?${new URLSearchParams({themeId:numericId,locale})}`, {
      headers:{Authorization:authorization}, signal:AbortSignal.timeout(15000)
    });
    if (!index.ok) throw new Error("Cannot verify assigned fields.");
    const drafts = await index.json() as DraftIndex[];
    if (!Array.isArray(drafts)) throw new Error("Invalid draft index.");
    const map = new Map(drafts.map(d=>[d.resourceGid,d]));
    const response = resourceId ? await admin.graphql(`#graphql
      query AcaThemeStudioDetail($themeId: ID!, $locale: String!, $resourceId: ID!) {
        theme(id:$themeId) { id name role }
        translatableResource(resourceId:$resourceId) {
          resourceId translatableContent { key value type locale digest }
          translations(locale:$locale) { key value outdated market { id } }
        }
      }`, {variables:{themeId,locale,resourceId}}) : await admin.graphql(`#graphql
      query AcaThemeStudioScan($themeId: ID!, $locale: String!, $after: String) {
        theme(id:$themeId) { id name role }
        translatableResource(resourceId:$themeId) {
          resourceId translatableContent { key }
          nestedTranslatableResources(first:12, after:$after) {
            nodes { resourceId translatableContent { key value type locale digest }
              translations(locale:$locale) { key value outdated market { id } } }
            pageInfo { hasNextPage endCursor }
          }
        }
      }`, {variables:{themeId,locale,after}});
    const data = await response.json() as any;
    if(data.errors?.length || data.data?.theme?.id !== themeId) throw new Error("Shopify theme unavailable or missing read_themes/read_translations.");
    const parent=data.data?.translatableResource;
    if(parent?.resourceId !== (resourceId??themeId)) throw new Error("Shopify translation resource unavailable.");
    const connection=parent.nestedTranslatableResources;
    const nodes=resourceId?[parent]:connection?.nodes;
    if(!Array.isArray(nodes)||(!resourceId&&(!connection?.pageInfo||nodes.length>12||
      (connection.pageInfo.hasNextPage && (!connection.pageInfo.endCursor||connection.pageInfo.endCursor===after))))) throw new Error("Incomplete Shopify response.");
    let unknown=0, unknownFields=0;
    const resources=[];
    for(const node of nodes) {
      if(!Array.isArray(node.translatableContent)||!Array.isArray(node.translations)) throw new Error("Incomplete resource fields.");
      const category=belongsToTheme(node.resourceId,numericId);
      if(!category){unknown++;unknownFields+=node.translatableContent.length;continue;}
      const originals:ThemeOriginal[]=node.translatableContent;
      const targets:ThemeTarget[]=node.translations;
      const keys=new Set<string>();
      for(const field of originals) {
        if(typeof field.key!=="string"||keys.has(field.key)||typeof field.type!=="string"||typeof field.locale!=="string"||
          (field.value!==null&&typeof field.value!=="string")) throw new Error("Invalid or duplicated source fields.");
        keys.add(field.key);
      }
      const draft=map.get(node.resourceId);
      const fields=originals.map(f=>classifyThemeField(f,targets,draft));
      resources.push({resourceId:node.resourceId,category,counts:countFields(fields),
        draft:draft?{id:draft.id,status:draft.status,archived:draft.archived}:null,
        ...(resourceId?{fields}:{} )});
    }
    const nextCursor=resourceId?null:connection.pageInfo.hasNextPage?connection.pageInfo.endCursor:null;
    return Response.json({readOnly:true,themeId,locale,resources,unknown,unknownFields,
      parentFields:!resourceId&&!after&&Array.isArray(parent.translatableContent)?parent.translatableContent.length:0,nextCursor},
      {headers:{"Cache-Control":"no-store"}});
  } catch(error) {
    return Response.json({message:error instanceof Error?error.message:"Theme scan unavailable."},{status:502});
  }
}
