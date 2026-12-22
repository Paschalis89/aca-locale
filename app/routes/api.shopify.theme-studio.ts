import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { belongsToTheme, THEME_CATEGORIES, type DraftIndex, type ThemeCategory } from "../lib/theme-studio-domain";
import { scanThemeCatalogPage, readThemeStudioDetail, readThemeParentFieldCount, readThemeParentEvidence } from "../lib/theme-catalog.server";

const responseHeaders = {"Cache-Control":"no-store"};

/** R4.8A.12U: read-only discovery by Shopify category, scoped by exact theme identity. */
export async function loader({ request }: LoaderFunctionArgs) {
  const { admin } = await authenticate.admin(request);
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return Response.json({message:"Missing Shopify ID token."},{status:401,headers:responseHeaders});
  const p = new URL(request.url).searchParams;
  const themeId = p.get("themeId") ?? "";
  const locale = p.get("locale") ?? "";
  const after = p.get("after");
  const resourceId = p.get("resourceId");
  const category = THEME_CATEGORIES.find(c=>c.type===p.get("category"))?.type;
  const parentDiagnostic = p.get("diagnostic")==="parent";
  const numericId = /^gid:\/\/shopify\/OnlineStoreTheme\/([1-9][0-9]{0,19})$/.exec(themeId)?.[1];
  if (!numericId || !/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(locale) || locale === "it" ||
      (after !== null && (!after || after.length > 1024)) ||
      (resourceId !== null && (!belongsToTheme(resourceId,numericId) || after !== null || category || parentDiagnostic)) ||
      (parentDiagnostic && (category || after!==null || resourceId!==null)) ||
      (!resourceId && !parentDiagnostic && !category)) {
    return Response.json({message:"Invalid theme, resource, locale, category or cursor."},{status:400,headers:responseHeaders});
  }
  try {
    if(parentDiagnostic&&p.get("evidence")==="1")return Response.json({readOnly:true,themeId,locale,...await readThemeParentEvidence(admin,themeId,locale)},{headers:responseHeaders});
    if(parentDiagnostic) return Response.json({readOnly:true,themeId,locale,parentFields:await readThemeParentFieldCount(admin,themeId)}, {headers:responseHeaders});
    const backend = process.env.ACA_LOCALE_BACKEND_URL ?? "http://127.0.0.1:3001";
    const index = await fetch(`${backend}/api/v1/translations/theme-drafts/index?${new URLSearchParams({themeId:numericId,locale})}`, {
      headers:{Authorization:authorization}, signal:AbortSignal.timeout(15000)
    });
    if (!index.ok) throw new Error("Cannot verify assigned fields.");
    const drafts = await index.json() as DraftIndex[];
    if (!Array.isArray(drafts) || drafts.some(d=>!d||!Array.isArray(d.fields)||typeof d.resourceGid!=="string")) throw new Error("Invalid draft index.");
    const map = new Map(drafts.map(d=>[d.resourceGid,d]));
    if(map.size!==drafts.length) throw new Error("Duplicated draft index.");
    if(resourceId){
      const resource=await readThemeStudioDetail(admin,{themeId,numericId,locale,resourceId,drafts:map});
      return Response.json({readOnly:true,themeId,locale,resources:[resource],nextCursor:null}, {headers:responseHeaders});
    }
    const result=await scanThemeCatalogPage(admin,{themeId,numericId,locale,category:category as ThemeCategory,after,drafts:map,includeEvidence:p.get("evidence")==="1"});
    return Response.json({readOnly:true,themeId,locale,category,...result}, {headers:responseHeaders});
  } catch(error) {
    return Response.json({message:error instanceof Error?error.message:"Theme scan unavailable."},{status:502,headers:responseHeaders});
  }
}
