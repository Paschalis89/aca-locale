import { timingSafeEqual } from 'node:crypto';
import type { ActionFunctionArgs } from 'react-router';
import { unauthenticated } from '../shopify.server';
import { publishMissingTranslation, type PublicationPayload } from '../lib/strict-shopify-publication';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return Response.json({message:'Method not allowed'}, {status:405});
  const secret = process.env.ACA_LOCALE_INTERNAL_SECRET?.trim();
  const provided = request.headers.get('x-aca-locale-internal-secret')?.trim();
  if (!secret || !provided || secret.includes(',') || provided.includes(',') ||
      Buffer.byteLength(secret) !== Buffer.byteLength(provided) || !timingSafeEqual(Buffer.from(secret), Buffer.from(provided)))
    return Response.json({message:'Unauthorized'}, {status:401});
  const backend = process.env.ACA_LOCALE_BACKEND_URL;
  if (backend !== 'http://backend:3001') return Response.json({message:'Internal backend unavailable'}, {status:503});
  let body: {shopifyDomain:string;jobId:string;itemId:string;attemptToken:string;reconcileOnly:boolean};
  try { body = await request.json(); } catch { return Response.json({message:'Invalid JSON'}, {status:400}); }
  if (!body || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(body.shopifyDomain ?? '') ||
      !/^[a-zA-Z0-9_-]{1,100}$/.test(body.jobId ?? '') || !/^[a-zA-Z0-9_-]{1,100}$/.test(body.itemId ?? '') ||
      !/^[a-f0-9-]{36}$/.test(body.attemptToken ?? '') || typeof body.reconcileOnly !== 'boolean')
    return Response.json({message:'Invalid claim'}, {status:400});
  const { shopifyDomain, jobId, itemId, attemptToken, reconcileOnly } = body;
  // No resource/value from the request is trusted; only the backend's live claim.
  const authorize = async (forWrite: boolean) => {
    const response = await fetch(`${backend}/api/v1/internal/shopify/strict-publication/authorize`, {
      method:'POST', headers:{'Content-Type':'application/json','X-ACA-Locale-Internal-Secret':secret},
      body:JSON.stringify({shopifyDomain,jobId,itemId,attemptToken,forWrite}), redirect:'error', signal:AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error('Authorization unavailable');
    return await response.json() as {allowed:true;payload:PublicationPayload}|{allowed:false;reason:string};
  };
  let admin: Awaited<ReturnType<typeof unauthenticated.admin>>['admin'] | undefined;
  const getAdmin = async () => admin ??= (await unauthenticated.admin(shopifyDomain)).admin;
  const result = await publishMissingTranslation({
    authorize, reconcileOnly,
    read: async p => {
      const current = await (await getAdmin()).graphql(`#graphql
        query AcaLocaleStrictPublishRead($resourceId: ID!, $targetLocale: String!) {
          translatableResource(resourceId:$resourceId) {
            resourceId
            translatableContent { key value locale digest }
            translations(locale:$targetLocale) { key locale value outdated market { id } }
          }
        }`, {variables:{resourceId:p.resourceId,targetLocale:p.targetLocale}});
      return current.json();
    },
    register: async p => {
      const written = await (await getAdmin()).graphql(`#graphql
        mutation AcaLocaleStrictPublishWrite($resourceId: ID!, $translations:[TranslationInput!]!) {
          translationsRegister(resourceId:$resourceId, translations:$translations) {
            translations { key locale value outdated market { id } }
            userErrors { field message }
          }
        }`, {tries:1,variables:{resourceId:p.resourceId,translations:[{
          locale:p.targetLocale,key:p.key,value:p.value,translatableContentDigest:p.sourceDigest,
        }]}});
      return written.json();
    },
  });
  return Response.json(result);
}
