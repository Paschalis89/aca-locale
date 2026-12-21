import { Body, Controller, Get, Headers, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentShop } from '../shopify-auth/current-shop.decorator.js';
import { ShopifyAuthGuard } from '../shopify-auth/shopify-auth.guard.js';
import type { ShopifyAuthContext } from '../shopify-auth/shopify-auth.types.js';
import { CreateThemeTranslationDraftDto } from './dto/create-theme-translation-draft.dto.js';
import { ThemeTranslationDraftsService } from './theme-translation-drafts.service.js';
import { ThemeDraftTranslationService } from './theme-draft-translation.service.js';

@ApiTags('Theme Translation Drafts')
@ApiBearerAuth()
@UseGuards(ShopifyAuthGuard)
@Controller('translations/theme-drafts')
export class ThemeTranslationDraftsController {
  constructor(private readonly drafts: ThemeTranslationDraftsService, private readonly translations: ThemeDraftTranslationService) {}

  @Post()
  create(@CurrentShop() shop: ShopifyAuthContext, @Body() input: CreateThemeTranslationDraftDto) {
    return this.drafts.create(shop.shopDomain, input);
  }

  @Get()
  list(@CurrentShop() shop: ShopifyAuthContext) {
    return this.drafts.list(shop.shopDomain);
  }

  @Post(':id/translate-next')
  translateNext(@CurrentShop() shop: ShopifyAuthContext, @Param('id') id: string,
    @Body() input: unknown, @Headers('x-aca-theme-timestamp') timestamp?: string,
    @Headers('x-aca-theme-signature') signature?: string) {
    return this.translations.translateNext(shop.shopDomain, id, input, timestamp, signature);
  }

  @Post(':id/review')
  review(@CurrentShop() shop: ShopifyAuthContext, @Param('id') id: string,
    @Body() input: { key?: string; decision?: unknown; value?: unknown; revision?: unknown; glossaryExceptions?:unknown }) {
    return this.translations.review(shop.shopDomain, id, input?.key ?? '', input?.decision, input?.value, input?.revision, input?.glossaryExceptions, shop.userId);
  }

  @Post(':id/claim-publication')
  claimPublication(@CurrentShop() shop: ShopifyAuthContext, @Param('id') id: string,
    @Body() input: unknown, @Headers('x-aca-theme-timestamp') timestamp?: string,
    @Headers('x-aca-theme-signature') signature?: string) {
    return this.translations.claimPublication(shop.shopDomain, id, input, timestamp, signature);
  }

  @Post(':id/record-publication')
  recordPublication(@CurrentShop() shop: ShopifyAuthContext, @Param('id') id: string,
    @Body() input: unknown, @Headers('x-aca-theme-timestamp') timestamp?: string,
    @Headers('x-aca-theme-signature') signature?: string) {
    return this.translations.recordPublication(shop.shopDomain, id, input, timestamp, signature);
  }

}
