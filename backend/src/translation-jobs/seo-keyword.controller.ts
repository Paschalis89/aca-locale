import {Body,Controller,Get,Post,Query,UseGuards,BadRequestException} from '@nestjs/common';
import {ApiBearerAuth,ApiTags} from '@nestjs/swagger';
import {CurrentShop} from '../shopify-auth/current-shop.decorator.js';
import {ShopifyAuthGuard} from '../shopify-auth/shopify-auth.guard.js';
import type {ShopifyAuthContext} from '../shopify-auth/shopify-auth.types.js';
import {SeoKeywordService} from './seo-keyword.service.js';
@ApiTags('SEO keyword strategy')
@ApiBearerAuth()
@UseGuards(ShopifyAuthGuard)
@Controller('translations/seo-keywords')
export class SeoKeywordController{
 constructor(private readonly service:SeoKeywordService){}
 @Get() get(@CurrentShop() shop:ShopifyAuthContext,@Query('locale') locale:string,@Query('country') country:string,@Query('marketId') marketId:string,@Query('selected') selected?:string){
  if(selected!==undefined&&(typeof selected!=='string'||selected.length>1290))throw new BadRequestException('KEYWORD_INVALID_SELECTION');
  return this.service.get(shop.shopDomain,{locale,country,marketId:marketId??''},selected?selected.split(','):[]);
 }
 @Post() write(@CurrentShop() shop:ShopifyAuthContext,@Body() body:any){
  if(body?.action==='save')return this.service.save(shop.shopDomain,body);
  if(body?.action==='apply')return this.service.apply(shop.shopDomain,body);
  if(body?.action==='analyze')return this.service.analyze(shop.shopDomain,body);
  throw new BadRequestException('KEYWORD_INVALID_ACTION');
 }
}
