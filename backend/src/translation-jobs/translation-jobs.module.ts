import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';

import { TranslationEngineModule } from '../translation-engine/translation-engine.module.js';

import { TranslationReviewModule } from '../translation-review/translation-review.module.js';

import { TranslationHumanReviewModule } from '../translation-human-review/translation-human-review.module.js';

import { TranslationPublicationModule } from '../translation-publication/translation-publication.module.js';

import { TranslationJobsController } from './translation-jobs.controller.js';
import { ThemeTranslationDraftsController } from './theme-translation-drafts.controller.js';
import { ThemeTranslationDraftsService } from './theme-translation-drafts.service.js';

import { TranslationJobsService } from './translation-jobs.service.js';

import { TranslationQueueService } from './translation-queue.service.js';
import { TranslationAutomationMonitorService } from './translation-automation-monitor.service.js';

@Module({
  imports: [
    DatabaseModule,
    TranslationEngineModule,
    TranslationReviewModule,
    TranslationHumanReviewModule,
    TranslationPublicationModule,
  ],

  controllers: [TranslationJobsController, ThemeTranslationDraftsController],

  providers: [TranslationJobsService, TranslationQueueService, TranslationAutomationMonitorService, ThemeTranslationDraftsService],

  exports: [TranslationJobsService, TranslationQueueService],
})
export class TranslationJobsModule {}
