import { BadRequestException, Body, Controller, Get, Headers, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentShop } from '../shopify-auth/current-shop.decorator.js';
import { ShopifyAuthGuard } from '../shopify-auth/shopify-auth.guard.js';
import type { ShopifyAuthContext } from '../shopify-auth/shopify-auth.types.js';
import { CreateThemeTranslationDraftDto } from './dto/create-theme-translation-draft.dto.js';
import { ThemeTranslationDraftsService } from './theme-translation-drafts.service.js';
import { ThemeManualBatchService } from './theme-manual-batch.service.js';
import { ThemeAiReviewService } from './theme-ai-review.service.js';
import { ThemeDraftTranslationService } from './theme-draft-translation.service.js';

@ApiTags('Theme Translation Drafts')
@ApiBearerAuth()
@UseGuards(ShopifyAuthGuard)
@Controller('translations/theme-drafts')
export class ThemeTranslationDraftsController {
  constructor(private readonly drafts: ThemeTranslationDraftsService, private readonly translations: ThemeDraftTranslationService, private readonly ai: ThemeAiReviewService, private readonly batches: ThemeManualBatchService) {}

  @Post()
  create(@CurrentShop() shop: ShopifyAuthContext, @Body() input: CreateThemeTranslationDraftDto) {
    return this.drafts.create(shop.shopDomain, input);
  }

  @Get()
  list(@CurrentShop() shop: ShopifyAuthContext) {
    return this.drafts.list(shop.shopDomain);
  }

  @Get('index')
  index(@CurrentShop() shop: ShopifyAuthContext, @Query('themeId') themeId: string, @Query('locale') locale: string) {
    return this.drafts.index(shop.shopDomain, themeId, locale);
  }

  @Get(':id')
  get(@CurrentShop() shop: ShopifyAuthContext, @Param('id') id: string) {
    return this.drafts.get(shop.shopDomain, id);
  }

  @Post(':id/manual-batch')
  manualBatch(@CurrentShop() shop: ShopifyAuthContext, @Param('id') id:string, @Body() input:{intent?:unknown;plan?:unknown;confirm?:unknown;maxEstimatedCharacters?:unknown;batchId?:unknown;key?:unknown;digest?:unknown}) {
    switch(input?.intent){
      case 'preview': return this.batches.preview(shop.shopDomain,id,input.plan);
      case 'start': return this.batches.start(shop.shopDomain,id,input);
      case 'pause': return this.batches.pause(shop.shopDomain,id,input.batchId);
      case 'reset-uncertain': return this.batches.resetUncertain(shop.shopDomain,id,input);
      default: throw new BadRequestException('Invalid batch action.');
    }
  }

  @Post(':id/ai-review')
  aiReview(@CurrentShop() shop: ShopifyAuthContext, @Param('id') id: string, @Body() input: {key?:unknown;revision?:unknown;confirm?:unknown;automatic?:unknown}) {
    return this.ai.run(shop.shopDomain,id,{...input,onOpen:input?.automatic===true});
  }

  @Post(':id/translate-next')
  translateNext(@CurrentShop() shop: ShopifyAuthContext, @Param('id') id: string,
    @Body() input: unknown, @Headers('x-aca-theme-timestamp') timestamp?: string,
    @Headers('x-aca-theme-signature') signature?: string) {
    return this.translations.translateNext(shop.shopDomain, id, input, timestamp, signature);
  }

  @Post(':id/review')
  review(@CurrentShop() shop: ShopifyAuthContext, @Param('id') id: string,
    @Body() input: { key?: string; decision?: unknown; value?: unknown; revision?: unknown; glossaryExceptions?:unknown;note?:unknown;proof?:unknown },
    @Headers('x-aca-reopen-timestamp') timestamp?:string,@Headers('x-aca-reopen-signature') signature?:string) {
    return this.translations.review(shop.shopDomain, id, input?.key ?? '', input?.decision, input?.value, input?.revision, input?.glossaryExceptions, shop.userId,input?.note,input?.proof,timestamp,signature);
  }

  @Post(':id/recover-field')
  recoverField(@CurrentShop() shop:ShopifyAuthContext,@Param('id') id:string,@Body() input:{proof?:unknown;confirm?:unknown},
    @Headers('x-aca-reopen-timestamp') timestamp?:string,@Headers('x-aca-reopen-signature') signature?:string){
    return this.translations.recoverMissingField(shop.shopDomain,id,input,shop.userId,timestamp,signature);
  }

  @Post(':id/claim-publication')
  claimPublication(@CurrentShop() shop: ShopifyAuthContext, @Param('id') id: string,
    @Body() input: unknown, @Headers('x-aca-theme-timestamp') timestamp?: string,
    @Headers('x-aca-theme-signature') signature?: string, @Query('preflight') preflight?: string) {
    return this.translations.claimPublication(shop.shopDomain, id, input, timestamp, signature, preflight === 'true');
  }

  @Post(':id/record-publication')
  recordPublication(@CurrentShop() shop: ShopifyAuthContext, @Param('id') id: string,
    @Body() input: unknown, @Headers('x-aca-theme-timestamp') timestamp?: string,
    @Headers('x-aca-theme-signature') signature?: string) {
    return this.translations.recordPublication(shop.shopDomain, id, input, timestamp, signature);
  }

}
