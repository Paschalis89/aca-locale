import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';

import { TranslationEngineModule } from '../translation-engine/translation-engine.module.js';

import { TranslationReviewModule } from '../translation-review/translation-review.module.js';

import { TranslationHumanReviewModule } from '../translation-human-review/translation-human-review.module.js';

import { TranslationPublicationModule } from '../translation-publication/translation-publication.module.js';

import { TranslationJobsController } from './translation-jobs.controller.js';
import { ThemeTranslationDraftsController } from './theme-translation-drafts.controller.js';
import { ThemeManualBatchService } from './theme-manual-batch.service.js';
import { ThemeAiReviewService } from './theme-ai-review.service.js';
import { ThemeDraftTranslationService } from './theme-draft-translation.service.js';
import { GlossaryModule } from '../glossary/glossary.module.js';
import { TranslationValidationModule } from '../translation-validation/translation-validation.module.js';
import { ThemeTranslationDraftsService } from './theme-translation-drafts.service.js';

import { TranslationJobsService } from './translation-jobs.service.js';

import { TranslationQueueService } from './translation-queue.service.js';
import { TranslationAutomationMonitorService } from './translation-automation-monitor.service.js';
import { ThemeAutomationService } from './theme-automation.service.js';
import { AutomationPolicyService } from './automation-policy.service.js';
import { AutomaticApprovalService } from './automatic-approval.service.js';

import { WorkspaceLifecycleController } from './workspace-lifecycle.controller.js';
import { WorkspaceLifecycleService } from './workspace-lifecycle.service.js';

import { GscController, GscInternalController } from "./gsc.controller.js";
import { GscService } from "./gsc.service.js";
import { SeoKeywordController } from "./seo-keyword.controller.js";
import { SeoKeywordService } from "./seo-keyword.service.js";
import { SeoAuditController } from "./seo-audit.controller.js";
import { SeoAuditService } from "./seo-audit.service.js";
import { SeoAuditSourceService } from "./seo-audit-source.service.js";
import { SeoAdvisorController } from "./seo-advisor.controller.js";
import { SeoAdvisorService } from "./seo-advisor.service.js";
import { SeoIntelligenceController } from "./seo-intelligence.controller.js";
import { SeoIntelligenceService } from "./seo-intelligence.service.js";
import { SeoIntelligenceSource } from "./seo-intelligence-source.js";
import { SeoStudioController } from "./seo-studio.controller.js";
import { SeoStudioService } from "./seo-studio.service.js";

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

  controllers: [TranslationJobsController, ThemeTranslationDraftsController, WorkspaceLifecycleController, SeoStudioController, SeoAdvisorController, SeoAuditController, SeoKeywordController, GscController, GscInternalController, SeoIntelligenceController],

  providers: [ThemeManualBatchService, TranslationJobsService, TranslationQueueService, TranslationAutomationMonitorService, AutomationPolicyService, ThemeAutomationService, AutomaticApprovalService, ThemeTranslationDraftsService, ThemeDraftTranslationService, ThemeAiReviewService, WorkspaceLifecycleService, SeoStudioService, SeoAdvisorService, SeoAuditService, SeoAuditSourceService, SeoKeywordService, GscService, SeoIntelligenceService, SeoIntelligenceSource],

  exports: [TranslationJobsService, TranslationQueueService],
})
export class TranslationJobsModule {}
