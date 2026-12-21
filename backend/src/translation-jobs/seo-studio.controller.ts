import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentShop } from '../shopify-auth/current-shop.decorator.js';
import { ShopifyAuthGuard } from '../shopify-auth/shopify-auth.guard.js';
import type { ShopifyAuthContext } from '../shopify-auth/shopify-auth.types.js';
import { SeoStudioService } from './seo-studio.service.js';

@ApiTags('International SEO')
@ApiBearerAuth()
@UseGuards(ShopifyAuthGuard)
@Controller('translations/seo-studio')
export class SeoStudioController {
  constructor(private readonly seo:SeoStudioService) {}
  @Get()
  snapshot(@CurrentShop() shop:ShopifyAuthContext,@Query('locale') locale?:string) {
    return this.seo.snapshot(shop.shopDomain,locale);
  }
}
