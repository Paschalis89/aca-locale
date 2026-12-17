import { Module } from '@nestjs/common';
import { ShopifyAuthModule } from '../shopify-auth/shopify-auth.module.js';
import { GlossaryTranslationPreviewService } from './glossary-translation-preview.service.js';
import { GlossaryTranslationPreviewController } from './glossary-translation-preview.controller.js';

import { DatabaseModule } from '../database/database.module.js';

import { GlossaryModule } from '../glossary/glossary.module.js';

import { AnthropicTranslationAdapter } from './anthropic-translation.adapter.js';

import { DeepLTranslationAdapter } from './deepl-translation.adapter.js';

import { DeepLTranslationService } from './deepl-translation.service.js';

import { GoogleTranslationAdapter } from './google-translation.adapter.js';

import { LlmTranslationService } from './llm-translation.service.js';

import { OpenAiTranslationAdapter } from './openai-translation.adapter.js';

import { TranslationExecutorService } from './translation-executor.service.js';

import { TranslationProviderRegistryService } from './translation-provider-registry.service.js';

import { TranslationValidationModule } from '../translation-validation/translation-validation.module.js';

@Module({
  imports: [DatabaseModule, GlossaryModule, TranslationValidationModule, ShopifyAuthModule],

  controllers: [GlossaryTranslationPreviewController],

  providers: [
    GlossaryTranslationPreviewService,
    DeepLTranslationService,
    LlmTranslationService,

    DeepLTranslationAdapter,
    OpenAiTranslationAdapter,
    AnthropicTranslationAdapter,
    GoogleTranslationAdapter,

    TranslationProviderRegistryService,
    TranslationExecutorService,
  ],

  exports: [
    DeepLTranslationService,
    LlmTranslationService,

    DeepLTranslationAdapter,
    OpenAiTranslationAdapter,
    AnthropicTranslationAdapter,
    GoogleTranslationAdapter,

    TranslationProviderRegistryService,
    TranslationExecutorService,
  ],
})
export class TranslationEngineModule {}
