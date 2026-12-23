import type {LoaderFunctionArgs} from "react-router";
import {authenticate} from "../shopify.server";
import {resourceIdentity} from "../lib/resource-destinations";
import {parseThemeResourceId} from "../lib/theme-resource-identity";
import {exactFileImages,extractThemeLocations,imageUrl,shopImageFilename,storeImage,themeFilename,type ThemeManifest} from "../lib/content-preview-domain";

const MAX_STORE_IDS=20;
const MAX_IMAGE_NAMES=24;
const STORE_QUERY=`#graphql
query AcaContentContextNodes($ids: [ID!]!) {
  nodes(ids: $ids) {
    id __typename
    ... on Product { featuredMedia { __typename preview { image { url altText } } } }
    ... on Collection { image { url altText } }
    ... on Article { image { url altText } }
  }
}`;
const THEME_QUERY=`#graphql
query AcaContentContextTheme($id: ID!, $filenames: [String!]!) {
  theme(id: $id) {
    id role
    files(first: 2, filenames: $filenames) {
      nodes { filename size body { ... on OnlineStoreThemeFileBodyText { content } } }
      pageInfo { hasNextPage }
      userErrors { code filename }
    }
  }
}`;
const FILES_QUERY=`#graphql
query AcaContentContextImages($search: String!) {
  files(first: 50, query: $search) {
    nodes { __typename id ... on MediaImage { image { url altText } } }
    pageInfo { hasNextPage }
  }
}`;

export async function loader({request}:LoaderFunctionArgs) {
  const {admin,session}=await authenticate.admin(request);
  const params=new URL(request.url).searchParams;
  const kind=params.get("kind"),ids=params.getAll("gid");
  const send=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
  if(request.method!=="GET")return send({error:"METHOD_NOT_ALLOWED"},405);
  const scopes=new Set((session.scope??"").split(",").map(s=>s.trim()));
  try {
    if(kind==="store"){
      if(ids.length===0||ids.length>MAX_STORE_IDS||new Set(ids).size!==ids.length||
        ids.some(id=>!["Product","Collection","Article"].includes(resourceIdentity(id)?.kind??"")))return send({error:"INVALID_RESOURCE_IDS"},400);
      // One authenticated read for the visible list; unsupported types use local icons without API calls.
      const result=await (await admin.graphql(STORE_QUERY,{variables:{ids}})).json() as {data?:any;errors?:unknown};
      if(!Array.isArray(result.data?.nodes))return send({error:"PREVIEW_UNAVAILABLE"},502);
      const rows=ids.map(gid=>{
        const matches=result.data.nodes.filter((node:any)=>node?.id===gid);
        return {gid,image:matches.length===1?storeImage(matches[0],gid):null};
      });
      return send({kind:"store",rows});
    }
    if(kind==="theme"){
      const gid=ids[0];
      if(ids.length!==1||!gid)return send({error:"INVALID_THEME_RESOURCE"},400);
      const identity=parseThemeResourceId(gid),filename=themeFilename(gid);
      if(!identity||!filename)return send({error:"INVALID_THEME_RESOURCE"},400);
      if(!scopes.has("read_themes")&&!scopes.has("write_themes"))return send({error:"PREVIEW_PERMISSION_REQUIRED"},403);
      const themeId="gid://shopify/OnlineStoreTheme/"+identity.themeId;
      const reply=await (await admin.graphql(THEME_QUERY,{variables:{id:themeId,filenames:[filename]}})).json() as {data?:any;errors?:unknown};
      const theme=reply.data?.theme,files=theme?.files;
      const file=files?.nodes?.[0];
      if(reply.errors||theme?.id!==themeId||files?.nodes?.length!==1||files?.pageInfo?.hasNextPage!==false||
        files?.userErrors?.length||file?.filename!==filename||!Number.isFinite(Number(file?.size))||Number(file?.size)>600000||
        typeof file?.body?.content!=="string")return send({error:"THEME_CONTEXT_UNAVAILABLE"},502);
      const locations=extractThemeLocations(file.body.content);
      if(!locations)return send({error:"THEME_CONTEXT_UNAVAILABLE"},422);
      const names=[...new Set(locations.map(row=>shopImageFilename(row.imageRef)).filter((name):name is string=>!!name))].slice(0,MAX_IMAGE_NAMES);
      let images=new Map<string,{url:string;alt:string}>();
      // read_themes/read_files/read_images support files query (Admin API July 2026).
      // Exact safe filenames only; ambiguous or truncated matches yield no image.
      if(names.length&&(scopes.has("read_themes")||scopes.has("read_files")||scopes.has("read_images"))){
        try {
          const search=names.map(name=>'filename:"'+name+'"').join(" OR ");
          const result=await (await admin.graphql(FILES_QUERY,{variables:{search}})).json() as {data?:any;errors?:unknown};
          if(!result.errors&&result.data?.files?.pageInfo?.hasNextPage===false)
            images=exactFileImages(names,result.data.files.nodes,false);
        } catch { /* Location metadata remains useful without an image. */ }
      }
      const manifest:ThemeManifest={gid,filename,role:typeof theme.role==="string"?theme.role:"UNKNOWN",locations:locations.map(({imageRef,...row})=>{
        const direct=imageUrl(imageRef),name=shopImageFilename(imageRef);
        return {...row,image:direct?{url:direct,alt:""}:name?images.get(name)??null:null};
      })};
      return send({kind:"theme",manifest});
    }
    return send({error:"INVALID_PREVIEW_KIND"},400);
  }catch{return send({error:"PREVIEW_UNAVAILABLE"},502);}
}
