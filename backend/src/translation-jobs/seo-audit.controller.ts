import {BadRequestException,Body,Controller,Get,Post,Query,UseGuards} from '@nestjs/common';
import {ApiBearerAuth,ApiTags} from '@nestjs/swagger';
import {CurrentShop} from '../shopify-auth/current-shop.decorator.js';
import {ShopifyAuthGuard} from '../shopify-auth/shopify-auth.guard.js';
import type {ShopifyAuthContext} from '../shopify-auth/shopify-auth.types.js';
import {SeoAuditService} from './seo-audit.service.js';
@ApiTags('SEO technical audit')
@ApiBearerAuth()
@UseGuards(ShopifyAuthGuard)
@Controller('translations/seo-audit')
export class SeoAuditController{
 constructor(private readonly audit:SeoAuditService){}
 @Get() history(@CurrentShop() shop:ShopifyAuthContext,@Query('locale') locale:string){return this.audit.history(shop.shopDomain,locale);}
 @Post() action(@CurrentShop() shop:ShopifyAuthContext,@Body() body:{action?:unknown;runId?:unknown;locale?:unknown;gids?:unknown}){
  if(body?.action==='start')return this.audit.start(shop.shopDomain,body);
  if(body?.action==='step')return this.audit.step(shop.shopDomain,body.runId);
  if(body?.action==='stop')return this.audit.stop(shop.shopDomain,body.runId);
  throw new BadRequestException('SEO_AUDIT_INVALID_ACTION');
 }
}
