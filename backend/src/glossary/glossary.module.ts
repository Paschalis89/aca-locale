import { KeywordIntelligenceService } from './keyword-intelligence.service.js';
import {
  Module,
} from '@nestjs/common';

import {
  DatabaseModule,
} from '../database/database.module.js';

import {
  GlossaryController,
} from './glossary.controller.js';

import {
  GlossaryService,
} from './glossary.service.js';

@Module({
  imports: [
    DatabaseModule,
  ],

  controllers: [
    GlossaryController,
  ],

  providers: [
    GlossaryService, KeywordIntelligenceService,
  ],

  exports: [
    GlossaryService,
  ],
})
export class GlossaryModule {}
