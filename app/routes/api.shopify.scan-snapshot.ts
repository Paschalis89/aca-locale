import type {ActionFunctionArgs,LoaderFunctionArgs} from "react-router";
import {authenticate} from "../shopify.server";
import prisma from "../db.server";
import {sanitizeScanSnapshot} from "../lib/scan-snapshot-domain";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function loader({request}:LoaderFunctionArgs){
  const {session}=await authenticate.admin(request);
  const kind=new URL(request.url).searchParams.get("kind");
  if(kind!=="STORE"&&kind!=="THEME")return json({message:"Invalid scan kind."},400);
  const row=await prisma.scanSnapshot.findUnique({where:{shop_kind:{shop:session.shop,kind}}});
  if(!row)return json({snapshot:null});
  const payload=sanitizeScanSnapshot(kind,JSON.parse(row.payload));
  return json({snapshot:payload?{...payload,scannedAt:row.scannedAt.toISOString()}:null});
}
export async function action({request}:ActionFunctionArgs){
  const {session}=await authenticate.admin(request);
  if(request.method!=="POST")return json({message:"Method not allowed."},405);
  const raw=await request.text();if(Buffer.byteLength(raw)>2_000_000)return json({message:"Scan summary too large."},413);
  let body:any;try{body=JSON.parse(raw);}catch{return json({message:"Invalid scan summary."},400);}
  const kind=body?.kind,payload=sanitizeScanSnapshot(kind,body?.snapshot);
  if(!payload)return json({message:"Invalid scan summary."},400);
  const row=await prisma.scanSnapshot.upsert({where:{shop_kind:{shop:session.shop,kind}},create:{shop:session.shop,kind,payload:JSON.stringify(payload)},update:{payload:JSON.stringify(payload),scannedAt:new Date()}});
  return json({scannedAt:row.scannedAt.toISOString()});
}
