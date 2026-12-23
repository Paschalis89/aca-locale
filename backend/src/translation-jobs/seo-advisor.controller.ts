import {Body,Controller,Get,Post,Query,UseGuards} from '@nestjs/common';
import {ApiBearerAuth,ApiTags} from '@nestjs/swagger';
import {CurrentShop} from '../shopify-auth/current-shop.decorator.js';
import {ShopifyAuthGuard} from '../shopify-auth/shopify-auth.guard.js';
import type {ShopifyAuthContext} from '../shopify-auth/shopify-auth.types.js';
import {SeoAdvisorService} from './seo-advisor.service.js';
@ApiTags('SEO advisor')
@ApiBearerAuth()
@UseGuards(ShopifyAuthGuard)
@Controller('translations/seo-advisor')
export class SeoAdvisorController{
 constructor(private readonly advisor:SeoAdvisorService){}
 @Get() get(@CurrentShop() shop:ShopifyAuthContext,@Query('stateId') stateId:string,@Query('contextId') contextId?:string,@Query('gsc') gsc?:string){return this.advisor.get(shop.shopDomain,stateId,contextId,gsc==="1");}
 @Post() analyze(@CurrentShop() shop:ShopifyAuthContext,@Body() body:{stateId?:unknown;fingerprint?:unknown;confirmProviderUsage?:unknown;previousAttemptId?:unknown;contextId?:unknown;useGsc?:unknown}){return this.advisor.analyze(shop.shopDomain,body);}
}
