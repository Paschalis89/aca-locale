import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsString, MinLength, MaxLength } from 'class-validator';
import { CurrentShop } from '../shopify-auth/current-shop.decorator.js';
import { ShopifyAuthGuard } from '../shopify-auth/shopify-auth.guard.js';
import type { ShopifyAuthContext } from '../shopify-auth/shopify-auth.types.js';
import { GlossaryTranslationPreviewService } from './glossary-translation-preview.service.js';

class GlossaryTranslatePreviewDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  sourceValue!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(35)
  targetLocale!: string;

  @IsBoolean()
  confirmProviderUsage!: boolean;
}

@Controller('glossaries')
@UseGuards(ShopifyAuthGuard)
export class GlossaryTranslationPreviewController {
  constructor(private readonly preview: GlossaryTranslationPreviewService) {}
  @Post('translate-preview')
  translate(@CurrentShop() shop:ShopifyAuthContext,@Body() body:GlossaryTranslatePreviewDto) {
    return this.preview.translate(shop.shopDomain,body);
  }
}
