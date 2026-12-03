import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentShop } from '../shopify-auth/current-shop.decorator.js';
import { ShopifyAuthGuard } from '../shopify-auth/shopify-auth.guard.js';
import type { ShopifyAuthContext } from '../shopify-auth/shopify-auth.types.js';
import { CreateThemeTranslationDraftDto } from './dto/create-theme-translation-draft.dto.js';
import { ThemeTranslationDraftsService } from './theme-translation-drafts.service.js';

@ApiTags('Theme Translation Drafts')
@ApiBearerAuth()
@UseGuards(ShopifyAuthGuard)
@Controller('translations/theme-drafts')
export class ThemeTranslationDraftsController {
  constructor(private readonly drafts: ThemeTranslationDraftsService) {}

  @Post()
  create(@CurrentShop() shop: ShopifyAuthContext, @Body() input: CreateThemeTranslationDraftDto) {
    return this.drafts.create(shop.shopDomain, input);
  }

  @Get()
  list(@CurrentShop() shop: ShopifyAuthContext) {
    return this.drafts.list(shop.shopDomain);
  }
}
