import {BadRequestException,Body,Controller,Get,Post,Query,UseGuards} from '@nestjs/common';
import {ApiBearerAuth,ApiTags} from '@nestjs/swagger';
import {CurrentShop} from '../shopify-auth/current-shop.decorator.js';
import {ShopifyAuthGuard} from '../shopify-auth/shopify-auth.guard.js';
import type {ShopifyAuthContext} from '../shopify-auth/shopify-auth.types.js';
import {SeoIntelligenceService} from './seo-intelligence.service.js';
@ApiTags('SEO AI intelligence')
@ApiBearerAuth()
@UseGuards(ShopifyAuthGuard)
@Controller('translations/seo-intelligence')
export class SeoIntelligenceController {
 constructor(private readonly service:SeoIntelligenceService){}
 @Get() get(@CurrentShop() shop:ShopifyAuthContext,@Query('locale') locale:string,@Query('country') country:string,@Query('marketId') marketId?:string,@Query('runId') runId?:string){return this.service.get(shop.shopDomain,{locale,country,marketId:marketId??''},runId);}
 @Post() write(@CurrentShop() shop:ShopifyAuthContext,@Body() body:any){
  if(body?.action==='policy')return this.service.savePolicy(shop.shopDomain,body.scope,body);
  if(body?.action==='analyze')return this.service.start(shop.shopDomain,body.scope,body);
  if(body?.action==='task')return this.service.changeTask(shop.shopDomain,body.scope,body);
  throw new BadRequestException('SEO_INTELLIGENCE_INVALID_ACTION');
 }
}
