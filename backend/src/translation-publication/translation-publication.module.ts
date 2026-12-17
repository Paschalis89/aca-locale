import { Module } from '@nestjs/common';

import { GlossaryModule } from '../glossary/glossary.module.js';
import { TranslationValidationModule } from '../translation-validation/translation-validation.module.js';
import { DatabaseModule } from '../database/database.module.js';

import { AutomaticTranslationPublicationService } from './automatic-translation-publication.service.js';

import { TranslationPublicationService } from './translation-publication.service.js';

import { StrictTranslationPublicationService } from './strict-translation-publication.service.js';

@Module({
  imports: [DatabaseModule, GlossaryModule, TranslationValidationModule],

  providers: [
    TranslationPublicationService,
    AutomaticTranslationPublicationService,
    StrictTranslationPublicationService,
  ],

  exports: [
    TranslationPublicationService,
    AutomaticTranslationPublicationService,
    StrictTranslationPublicationService,
  ],
})
export class TranslationPublicationModule {}
