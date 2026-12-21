import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';

import { TranslationEngineModule } from '../translation-engine/translation-engine.module.js';

import { TranslationReviewModule } from '../translation-review/translation-review.module.js';

import { TranslationHumanReviewModule } from '../translation-human-review/translation-human-review.module.js';

import { TranslationPublicationModule } from '../translation-publication/translation-publication.module.js';

import { TranslationJobsController } from './translation-jobs.controller.js';
import { ThemeTranslationDraftsController } from './theme-translation-drafts.controller.js';
import { ThemeDraftTranslationService } from './theme-draft-translation.service.js';
import { GlossaryModule } from '../glossary/glossary.module.js';
import { TranslationValidationModule } from '../translation-validation/translation-validation.module.js';
import { ThemeTranslationDraftsService } from './theme-translation-drafts.service.js';

import { TranslationJobsService } from './translation-jobs.service.js';

import { TranslationQueueService } from './translation-queue.service.js';
import { TranslationAutomationMonitorService } from './translation-automation-monitor.service.js';
import { AutomationPolicyService } from './automation-policy.service.js';
import { AutomaticApprovalService } from './automatic-approval.service.js';

import { WorkspaceLifecycleController } from './workspace-lifecycle.controller.js';
import { WorkspaceLifecycleService } from './workspace-lifecycle.service.js';

@Module({
  imports: [
    DatabaseModule,
    TranslationEngineModule,
    TranslationValidationModule,
    GlossaryModule,
    TranslationReviewModule,
    TranslationHumanReviewModule,
    TranslationPublicationModule,
  ],

  controllers: [TranslationJobsController, ThemeTranslationDraftsController, WorkspaceLifecycleController],

  providers: [TranslationJobsService, TranslationQueueService, TranslationAutomationMonitorService, AutomationPolicyService, AutomaticApprovalService, ThemeTranslationDraftsService, ThemeDraftTranslationService, WorkspaceLifecycleService],

  exports: [TranslationJobsService, TranslationQueueService],
})
export class TranslationJobsModule {}
