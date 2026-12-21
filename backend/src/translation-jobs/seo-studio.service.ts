import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';

// Bounded local snapshot: no live Shopify requests, providers, writes or job creation.
const LIMIT = 2000;
const SEO_HINTS = ['meta_title','meta-title','metatitle','seo_title','seo-title','seotitle','title_tag','title-tag','titletag','meta_description','meta-description','metadescription','seo_description','seo-description','seodescription','handle','slug','alt'];
const fieldWhere = (shopId: string): Prisma.TranslationFieldWhereInput => ({
  deletedAt: null, resource: { shopId, deletedAt: null },
  OR: SEO_HINTS.map(contains=>({key:{contains,mode:'insensitive'}})),
});

@Injectable()
export class SeoStudioService {
  constructor(private readonly prisma: PrismaService) {}
  async snapshot(shopDomain: string, requestedLocale?: string) {
    if (requestedLocale !== undefined && (typeof requestedLocale !== 'string' || !/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(requestedLocale) || requestedLocale.length>40)) throw new BadRequestException('Invalid SEO locale.');
    const shop = await this.prisma.shop.findUnique({where:{shopifyDomain:shopDomain},select:{id:true,sourceLocale:true}});
    if (!shop) throw new NotFoundException('Shop not registered.');
    return this.prisma.$transaction(async tx => {
      const field = fieldWhere(shop.id);
      const locales = (await tx.translationState.findMany({
        where:{field},distinct:['targetLocale'],select:{targetLocale:true},orderBy:{targetLocale:'asc'},
      })).map(row=>row.targetLocale);
      const locale = requestedLocale ?? (locales.includes('en')?'en':locales[0]??null);
      if (!locale) return {locale,locales,sourceLocale:shop.sourceLocale,rows:[],limit:LIMIT,truncated:false};
      const records = await tx.translationState.findMany({
        where:{targetLocale:locale,field},
        orderBy:[{scannedAt:'desc'},{id:'asc'}],take:LIMIT+1,
        select:{id:true,status:true,translatedValue:true,scannedAt:true,translationUpdatedAt:true,
          field:{select:{id:true,key:true,sourceValue:true,sourceDigest:true,sourceLocale:true,
            resource:{select:{resourceType:true,shopifyResourceId:true,fields:{where:{key:'title',deletedAt:null},select:{sourceValue:true},take:1}}},
            jobItems:{where:{job:{shopId:shop.id,targetLocale:locale},status:{in:['VALIDATED','NEEDS_REVIEW','APPROVED','PUBLISHED']}},
              orderBy:[{createdAt:'desc'},{id:'desc'}],take:1,select:{id:true,jobId:true,status:true,sourceDigest:true,translatedValue:true,approvedValue:true}},
          }},
        },
      });
      const rows=records.slice(0,LIMIT).map(({field:f,...state})=>{
        const item=f.jobItems[0];
        // Never suggest a stale proposal for a changed source, or a historical
        // publication whose recorded text differs from the current local state.
        const candidate=item && item.sourceDigest===f.sourceDigest &&
          (item.status!=='PUBLISHED'||(item.approvedValue??item.translatedValue)===state.translatedValue) ? {
          id:item.id,jobId:item.jobId,status:item.status,value:item.approvedValue??item.translatedValue,
        }:null;
        return {...state,key:f.key,sourceValue:f.sourceValue,sourceLocale:f.sourceLocale,
          resourceType:f.resource.resourceType,gid:f.resource.shopifyResourceId,title:f.resource.fields[0]?.sourceValue??null,candidate};
      });
      return {locale,locales,sourceLocale:shop.sourceLocale,rows,limit:LIMIT,truncated:records.length>LIMIT};
    },{isolationLevel:'RepeatableRead'});
  }
}
