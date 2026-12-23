import {Body,Controller,Get,Post,Query,UseGuards,BadRequestException} from '@nestjs/common';
import {ShopifyAuthGuard} from '../shopify-auth/shopify-auth.guard.js';
import {CurrentShop} from '../shopify-auth/current-shop.decorator.js';
import type {ShopifyAuthContext} from '../shopify-auth/shopify-auth.types.js';
import {InternalAuthGuard} from '../internal/internal-auth.guard.js';
import {GscService} from './gsc.service.js';
@UseGuards(ShopifyAuthGuard)
@Controller('translations/gsc')
export class GscController{
 constructor(private readonly gsc:GscService){}
 @Get() get(@CurrentShop() shop:ShopifyAuthContext,@Query('view') view?:string,@Query('runId') runId?:string,@Query('gid') gid?:string,@Query('locale') locale?:string){
  if(view==='resource')return this.gsc.resourceData(shop.shopDomain,gid??'',locale??'');
  if(view==='inspections')return this.gsc.inspections(shop.shopDomain);
  return this.gsc.status(shop.shopDomain,runId);
 }
 @Post() write(@CurrentShop() shop:ShopifyAuthContext,@Body() b:any){
  const domain=shop.shopDomain;
  switch(b?.action){
   case 'begin':return this.gsc.begin(domain);
   case 'properties':return this.gsc.refreshProperties(domain);
   case 'select':return this.gsc.select(domain,b.property);
   case 'schedule':return this.gsc.schedule(domain,b.enabled);
   case 'disconnect':return this.gsc.disconnect(domain);
   case 'sync':return this.gsc.sync(domain,b.filters);
   case 'resolve':return this.gsc.resolve(domain,b.gid,b.locale);
   case 'inspect':return this.gsc.inspect(domain,b.url);
   default:throw new BadRequestException('GSC_INVALID_ACTION');
  }
 }
}
@UseGuards(InternalAuthGuard)
@Controller('internal/gsc')
export class GscInternalController{
 constructor(private readonly gsc:GscService){}
 @Post('launch') launch(@Body() body:any){return this.gsc.launch(body?.ticket);}
 @Post('callback') callback(@Body() body:any){return this.gsc.callback(body);}
}
