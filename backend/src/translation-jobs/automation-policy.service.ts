import { Optional, BadRequestException, Injectable, NotFoundException, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../database/prisma.service.js';
import { TranslationJobsService } from './translation-jobs.service.js';
import { TranslationQueueService } from './translation-queue.service.js';

import { ThemeAutomationService } from './theme-automation.service.js';

const ALLOWED = ['PRODUCT', 'COLLECTION', 'PAGE', 'BLOG', 'ARTICLE', 'THEME'] as const;
const DEFAULTS = { themeAutomationThemeId: null, scope: 'SELECTED', resourceTypes: ['PRODUCT', 'COLLECTION'], mode: 'DETECT', deeplDailyCharacterLimit: 10000, deeplPerRunCharacterLimit: 2000, intervalHours: 6, enabled: false, autoApprove: false, autoApproveStrict: true, autoPublish: false, targetLocale: 'en' };

@Injectable()
export class AutomationPolicyService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AutomationPolicyService.name);
  private timer?: ReturnType<typeof setInterval>;
  private polling = false;
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService, private readonly jobs: TranslationJobsService, private readonly queue: TranslationQueueService, @Optional() private readonly themes?: ThemeAutomationService) {}
  onModuleInit() {
    // Initial run after startup: run time is allocated in DB, never derived from process uptime.
    this.timer = setInterval(() => void this.tick(), 60_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
  private async tick() {
    if (this.polling) return;
    this.polling = true;
    try {
      await this.prisma.automationRun.updateMany({where:{status:'RUNNING',startedAt:{lt:new Date(Date.now()-31*60_000)}},data:{status:'FAILED',finishedAt:new Date(),errorMessage:'Worker lease expired before completion.'}});
      await this.themes?.recoverExpired();
      const due = await this.prisma.automationPolicy.findMany({
        where: { shop: {status:'ACTIVE'}, enabled: true, mode: {in:['DETECT','DEEPL']}, nextRunAt: { lte: new Date() }, OR: [{lockedUntil:null},{lockedUntil:{lt:new Date()}}] },
        select: { shopId:true }, take: 10,
      });
      for (const p of due) { await this.start(p.shopId, 'SCHEDULED'); }
    } catch (e) { this.logger.error(`Scheduler tick: ${e instanceof Error ? e.message : String(e)}`); }
    finally { this.polling = false; }
  }
  async manual(domain: string) { return this.start(await this.shopId(domain), 'MANUAL'); }
  private async start(shopId: string, reason: 'MANUAL'|'SCHEDULED') {
    const now = new Date();
    const lease = new Date(now.getTime() + 30*60_000);
    // Atomic claim: only one worker is allowed to scan a shop at once.
    const claimed = await this.prisma.automationPolicy.updateMany({
      where: { shopId, shop:{status:'ACTIVE'}, mode:{in:['DETECT','DEEPL']}, ...(reason==='SCHEDULED' ? {enabled:true, nextRunAt:{lte:now}} : {}), OR:[{lockedUntil:null},{lockedUntil:{lt:now}}] },
      data: {lockedUntil:lease, nextRunAt: new Date(now.getTime()+5*60_000)},
    });
    if (claimed.count !== 1) throw new BadRequestException('Shop scan already running or rules not configured.');
    const p = await this.prisma.automationPolicy.findUniqueOrThrow({where:{shopId},include:{shop:{select:{shopifyDomain:true,status:true}}}});
    if (p.shop.status!=='ACTIVE') throw new BadRequestException('Inactive shops cannot be scanned.');
    const types = (p.resourceTypes as string[]).filter(t=>t!=='THEME');
    const scanTypes = p.scope==='ALL' ? ['PRODUCT','COLLECTION','PAGE','BLOG','ARTICLE'] : types;
    const run = await this.prisma.automationRun.create({data:{shopId,reason,status:'RUNNING',resourceTypes:scanTypes,targetLocale:p.targetLocale,themeId:p.themeAutomationThemeId}});
    void this.execute(p.shop.shopifyDomain, run.id, shopId, scanTypes, p.targetLocale, p.intervalHours, p.themeAutomationThemeId, lease);
    return {id:run.id,status:'RUNNING',reason,scanTypes,themeId:p.themeAutomationThemeId};
  }
  private async execute(domain:string, runId:string, shopId:string, types:string[], targetLocale:string, hours:number, themeId:string|null, lease:Date) {
    let error: string | null = null; let count = 0;
    try {
      const secret = this.config.get<string>('ACA_LOCALE_INTERNAL_SECRET');
      const url = this.config.get<string>('ACA_LOCALE_WEB_INTERNAL_URL');
      if (!secret || !url || url !== 'http://web:3000') throw new Error('Internal scan gateway is not configured.');
      if (types.length===0 && !themeId) throw new Error('No supported Shopify scan resource types selected.');
      if(themeId&&!this.themes)throw new Error('Theme automation unavailable.');
      if(types.length){
      const response = await fetch(`${url}/internal/shopify/automation-scan`,{
        method:'POST', headers:{'Content-Type':'application/json','X-ACA-Locale-Internal-Secret':secret},
        body:JSON.stringify({shopifyDomain:domain,resourceTypes:types,targetLocale}),
        signal:AbortSignal.timeout(25*60_000),
      });
      if (!response.ok) throw new Error(`Gateway HTTP ${response.status}: ${(await response.text()).slice(0,200)}`);
      const data = await response.json() as {scannedResources?:number};
      count = data.scannedResources ?? 0;
      }
      const remaining=lease.getTime()-Date.now()-120_000;
      if(themeId&&remaining<60_000)throw new Error('Insufficient lease for complete theme scan.');
      const themeScan=themeId?await this.themes!.scan(domain,themeId,runId,remaining):null;
      // Never run DeepL on a partial or failed scan. The policy is re-read
      // after scanning so switching DEEPL off immediately stops new jobs.
      const current = await this.prisma.automationPolicy.findUnique({where:{shopId}});
      if (current?.mode === 'DEEPL' && current.enabled && current.lockedUntil?.getTime()===lease.getTime() && lease.getTime()>Date.now()+60_000 && types.length) {
        const typesToTranslate = types.filter(t => t !== 'THEME');
        try {
          const job = await this.jobs.create(domain,
            {targetLocale,resourceTypes:typesToTranslate,maxItems:10},
            {key:`DEEPL_SCAN:${runId}`,dailyCharacterLimit:current.deeplDailyCharacterLimit,
             perRunCharacterLimit:current.deeplPerRunCharacterLimit});
          await this.prisma.automationRun.update({where:{id:runId},data:{deeplJobId:job.id,deeplResult:'QUEUED',deeplItems:job.totalItems}});
          await this.queue.enqueue(job.id,domain,undefined,1);
        } catch(e) {
          const message=e instanceof Error?e.message:String(e);
          // A no-work result does not make the successful Shopify scan fail.
          const noWork = message.includes('No eligible') || message.includes('already assigned');
          await this.prisma.automationRun.update({where:{id:runId},data:{deeplResult:noWork?'NO_ELIGIBLE_FIELDS':`FAILED: ${message.slice(0,160)}`}});
          if (!noWork) this.logger.error(`DeepL admission for ${runId}: ${message}`);
        }
      }
      if(themeId&&themeScan)await this.themes!.translate(domain,shopId,runId,themeId,lease,themeScan);
    } catch(e) { error = (e instanceof Error ? e.message : String(e)).slice(0,400); this.logger.error(`Scan run ${runId}: ${error}`); }
    finally {
      const now = new Date();
      await this.prisma.$transaction([
        this.prisma.automationRun.updateMany({where:{id:runId,status:'RUNNING'},data:{status:error?'FAILED':'SUCCESS',finishedAt:now,scannedResources:count,errorMessage:error}}),
        this.prisma.automationPolicy.updateMany({where:{shopId,enabled:true,lockedUntil:lease},data:{lockedUntil:null,lastRunAt:now,lastError:error,nextRunAt:new Date(now.getTime()+(error?15*60_000:hours*60*60_000))}}),
        this.prisma.automationPolicy.updateMany({where:{shopId,enabled:false,lockedUntil:lease},data:{lockedUntil:null,lastRunAt:now,lastError:error,nextRunAt:null}}),
      ]);
    }
  }
  async approvalDecisions(domain: string) {
    const shopId = await this.shopId(domain);
    // No source or translated text is returned to the frontend.
    return this.prisma.automationApprovalDecision.findMany({
      where: { shopId },
      select: { id: true, jobId: true, itemId: true, decision: true, reason: true, createdAt: true },
      orderBy: { createdAt: 'desc' }, take: 50,
    });
  }

  async stopPublication(domain: string) {
    const shopId = await this.shopId(domain);
    await this.prisma.automationPolicy.updateMany({where:{shopId},data:{
      enabled:false, autoPublish:false, publicationEnabledAt:null, nextRunAt:null,
    }});
    return this.get(domain);
  }

  async publicationDecisions(domain: string) {
    return this.prisma.automationPublicationDecision.findMany({
      where: { shopId: await this.shopId(domain) },
      select: { id: true, jobId: true, itemId: true, decision: true, reason: true, attempts: true, createdAt: true, updatedAt: true,
        item: { select: { field: { select: { key: true, resource: { select: { resourceType: true } } } } } } },
      orderBy: { updatedAt: 'desc' }, take: 100,
    });
  }

  async runs(domain:string) {
    return this.prisma.automationRun.findMany({where:{shopId:await this.shopId(domain)},orderBy:{startedAt:'desc'},take:30});
  }

  // Explicit terminal-only history; legacy endpoint remains compatible.
  async runHistory(domain: string, query: {page?:string;limit?:string;search?:string;reason?:string;status?:string;locale?:string;from?:string;to?:string}) {
    const shopId = await this.shopId(domain);
    const page = Number(query.page ?? '1'), limit = Number(query.limit ?? '25');
    if (!Number.isInteger(page) || page<1 || page>100000 || ![25,50,100].includes(limit)) throw new BadRequestException('Invalid history pagination.');
    if (query.reason && !['MANUAL','SCHEDULED'].includes(query.reason)) throw new BadRequestException('Invalid run origin.');
    if (query.status && !['SUCCESS','FAILED'].includes(query.status)) throw new BadRequestException('Invalid terminal status.');
    if (query.locale && !/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,3}$/.test(query.locale)) throw new BadRequestException('Invalid locale.');
    const parseDate = (value?:string) => {
      if (!value) return undefined;
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString()!==value) throw new BadRequestException('Invalid history date.');
      return new Date(value);
    };
    const from=parseDate(query.from),to=parseDate(query.to);
    if(from&&to&&from>=to) throw new BadRequestException('Invalid history date range.');
    const search=query.search?.trim().slice(0,120);
    const where:Prisma.AutomationRunWhereInput = {
      shopId, status: query.status ?? {in:['SUCCESS','FAILED']},
      ...(query.reason?{reason:query.reason}:{}), ...(query.locale?{targetLocale:query.locale}:{}),
      ...(from||to?{startedAt:{...(from?{gte:from}:{}),...(to?{lt:to}:{})}}:{}),
      ...(search?{OR:[{id:{contains:search,mode:'insensitive'}},{deeplJobId:{contains:search,mode:'insensitive'}},{themeId:{contains:search,mode:'insensitive'}},{themeAttempts:{some:{draftId:{contains:search,mode:'insensitive'}}}}]}:{}),
    };
    const [total,items,active]=await this.prisma.$transaction([
      this.prisma.automationRun.count({where}),
      this.prisma.automationRun.findMany({where,orderBy:[{startedAt:'desc'},{id:'desc'}],skip:(page-1)*limit,take:limit,include:{themeAttempts:{select:{draftId:true,status:true,characters:true},orderBy:{createdAt:'asc'}}}}),
      this.prisma.automationRun.count({where:{shopId,status:'RUNNING'}}),
    ]);
    return {items,total,page,limit,pages:Math.max(1,Math.ceil(total/limit)),active};
  }

  private async shopId(domain: string): Promise<string> {
    const shop = await this.prisma.shop.findUnique({ where: { shopifyDomain: domain }, select: { id: true } });
    if (!shop) throw new NotFoundException('Shop not registered.');
    return shop.id;
  }

  async get(domain: string) {
    const shopId = await this.shopId(domain);
    const policy = await this.prisma.automationPolicy.findUnique({ where: { shopId } });
    return { ...(policy ?? DEFAULTS), schedulerImplemented: true, persistenceEnabled: true, simulationKind: 'STORED_WEBHOOK_EVENTS_ONLY' };
  }

  async save(domain: string, value: unknown) {
    const shopId = await this.shopId(domain);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Invalid policy.');
    const v = value as Record<string, unknown>;
    if (v.scope !== 'ALL' && v.scope !== 'SELECTED') throw new BadRequestException('Invalid scope.');
    if (!Array.isArray(v.resourceTypes) || v.resourceTypes.length > ALLOWED.length ||
      v.resourceTypes.some(x => typeof x !== 'string' || !ALLOWED.includes(x as typeof ALLOWED[number])) ||
      new Set(v.resourceTypes).size !== v.resourceTypes.length) throw new BadRequestException('Invalid resource types.');
    if (!Number.isInteger(v.intervalHours) || (v.intervalHours as number)<1 || (v.intervalHours as number)>168) throw new BadRequestException('Invalid interval.');
    if (!['DETECT','DEEPL'].includes(v.mode as string) || typeof v.enabled !== 'boolean' || typeof v.autoApprove !== 'boolean' || typeof v.autoPublish !== 'boolean' || (v.autoApprove === true && (v.mode !== 'DEEPL' || v.autoApproveStrict !== true))) {
      throw new BadRequestException('Approval requires explicit DeepL mode and strict quality checks.');
    }
    if(v.themeAutomationThemeId!==undefined&&v.themeAutomationThemeId!==null&&
      (typeof v.themeAutomationThemeId!=='string'||!/^[1-9][0-9]{0,19}$/.test(v.themeAutomationThemeId)))throw new BadRequestException('Invalid theme identifier.');
    // Older clients cannot silently arm/disarm the new consent.
    const before=await this.prisma.automationPolicy.findUnique({where:{shopId}});
    const requestedTheme=v.themeAutomationThemeId===undefined?(before?.themeAutomationThemeId??null):v.themeAutomationThemeId as string|null;
    if(v.scope==='SELECTED'&&(v.resourceTypes as string[]).every(t=>t==='THEME')&&!requestedTheme)
      throw new BadRequestException('Select a Shopify content type or explicitly opt in to a published theme.');
    if(requestedTheme&&v.autoPublish===true)throw new BadRequestException('Theme automation requires manual publication; disable automatic publication first.');
    if(requestedTheme&&requestedTheme!==(before?.themeAutomationThemeId??null)){
      if(!this.themes)throw new BadRequestException('Theme automation unavailable.');
      try{await this.themes.assertTheme(domain,requestedTheme);}catch{throw new BadRequestException('Selected theme must be published with Italian primary and English published.');}
    }
    return this.prisma.$transaction(async tx => {
    const previousPolicy = await tx.automationPolicy.findUnique({where:{shopId}});
    if (previousPolicy?.lockedUntil && previousPolicy.lockedUntil > new Date() && previousPolicy.intervalHours !== v.intervalHours) throw new BadRequestException('Wait for the current scan before changing the interval.');
    if((previousPolicy?.themeAutomationThemeId??null)!==(before?.themeAutomationThemeId??null))throw new BadRequestException('Theme configuration changed; reload.');
    if(requestedTheme!==(previousPolicy?.themeAutomationThemeId??null)&&
      (previousPolicy?.enabled||v.enabled||previousPolicy?.autoPublish||
        (previousPolicy?.lockedUntil&&previousPolicy.lockedUntil>new Date())))
      throw new BadRequestException('Stop scheduler and automatic publication, finish active scans, then save the theme separately.');
    // Stopping a running scheduler revokes publication consent. Re-arm only
    // with an explicit save while stopped, then enable scheduling separately.
    const autoPublish = v.autoPublish === true && !(previousPolicy?.enabled && !v.enabled);
    if (autoPublish) {
      if (v.mode !== 'DEEPL' || v.autoApprove !== true || v.autoApproveStrict !== true ||
          v.scope !== 'SELECTED' || (v.resourceTypes as string[]).some(t => t === 'THEME')) {
        throw new BadRequestException('11G_PUBLICATION_REQUIRES_SELECTED_STRICT_DEEPL');
      }
      if (!previousPolicy?.autoPublish && (previousPolicy?.enabled || v.enabled || !previousPolicy?.autoApprove || !previousPolicy.approvalEnabledAt)) {
        throw new BadRequestException('11G_PUBLICATION_SAVE_WHILE_STOPPED');
      }
      if (previousPolicy?.autoPublish && (previousPolicy.scope !== v.scope ||
          JSON.stringify([...(previousPolicy.resourceTypes as string[])].sort()) !== JSON.stringify([...(v.resourceTypes as string[])].sort()))) {
        throw new BadRequestException('11G_PUBLICATION_DISARM_BEFORE_SCOPE_CHANGE');
      }
      const shop = await tx.shop.findUnique({where:{id:shopId},include:{settings:true}});
      if (shop?.status !== 'ACTIVE' || shop.settings?.requireHumanReview !== false ||
          shop.settings.autoTranslate !== false || shop.settings.autoPublish !== false) {
        throw new BadRequestException('11G_PUBLICATION_REVIEW_GUARD');
      }
      if (!previousPolicy?.autoPublish || (!previousPolicy.enabled && v.enabled)) {
        const [jobs, runs] = await Promise.all([
          tx.translationJob.count({where:{shopId,status:{in:['QUEUED','RUNNING']}}}),
          tx.automationRun.count({where:{shopId,status:'RUNNING'}}),
        ]);
        if (jobs || runs || (previousPolicy?.lockedUntil && previousPolicy.lockedUntil > new Date())) {
          throw new BadRequestException('11G_PUBLICATION_ACTIVE_WORK');
        }
      }
    }
    if (v.mode === 'DEEPL' && v.enabled === true && previousPolicy?.mode !== 'DEEPL') throw new BadRequestException('Disable the scheduler, save DeepL mode, then explicitly enable the scheduler in a second action.');
    if (v.autoApprove === true && v.enabled === true && previousPolicy?.autoApprove !== true) throw new BadRequestException('Disable the scheduler, save strict auto approval, then enable the scheduler in a separate action.');
    if (v.mode === 'DEEPL' && (!Number.isInteger(v.deeplDailyCharacterLimit) || !Number.isInteger(v.deeplPerRunCharacterLimit) || (v.deeplDailyCharacterLimit as number)<1000 || (v.deeplDailyCharacterLimit as number)>20000 || (v.deeplPerRunCharacterLimit as number)<500 || (v.deeplPerRunCharacterLimit as number)>5000 || (v.deeplPerRunCharacterLimit as number)>(v.deeplDailyCharacterLimit as number))) throw new BadRequestException('Invalid DeepL character admission limits.');
    if (v.targetLocale !== 'en') throw new BadRequestException('Only en target locale is available in this release.');
    const data = {
      themeAutomationThemeId:requestedTheme,
      scope: v.scope as 'ALL'|'SELECTED', resourceTypes: v.resourceTypes as string[] as Prisma.InputJsonValue,
      mode: v.mode as 'DETECT'|'DEEPL', deeplDailyCharacterLimit: v.mode==='DEEPL' ? v.deeplDailyCharacterLimit as number : 10000, deeplPerRunCharacterLimit: v.mode==='DEEPL' ? v.deeplPerRunCharacterLimit as number : 2000, intervalHours: v.intervalHours as number, enabled: v.enabled as boolean,
      autoApprove: v.autoApprove as boolean, autoApproveStrict: true,
      approvalEnabledAt: v.autoApprove === true ? (previousPolicy?.autoApprove === true ? previousPolicy.approvalEnabledAt ?? new Date() : new Date()) : null,
      autoPublish, publicationEnabledAt: autoPublish ? (previousPolicy?.autoPublish ? previousPolicy.publicationEnabledAt ?? new Date() : new Date()) : null,
      targetLocale: 'en',
    };
    const nextRunAt = v.enabled ? (previousPolicy?.enabled
      ? (previousPolicy.intervalHours !== v.intervalHours
        ? new Date(Math.max(Date.now(), (previousPolicy.lastRunAt?.getTime() ?? Date.now()) + (v.intervalHours as number)*3600000))
        : previousPolicy.nextRunAt ?? new Date())
      : new Date()) : null;
    const saved = await tx.automationPolicy.upsert({ where: { shopId }, create: { shopId, ...data, nextRunAt }, update: { ...data, nextRunAt } });
    return { ...saved, schedulerImplemented: true, persistenceEnabled: true, simulationKind: 'STORED_WEBHOOK_EVENTS_ONLY' };
    }, { isolationLevel: 'Serializable' });
  }

  async simulate(domain: string) {
    const shopId = await this.shopId(domain);
    const policy = await this.prisma.automationPolicy.findUnique({ where: { shopId } });
    const scope = policy?.scope ?? DEFAULTS.scope;
    const types = (policy?.resourceTypes ?? DEFAULTS.resourceTypes) as string[];
    // Strictly bounded and shop-scoped. Does not call Shopify, providers or BullMQ.
    const events = await this.prisma.translationChangeEvent.findMany({
      where: { shopId, createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
      select: { resourceType: true }, orderBy: { createdAt: 'desc' }, take: 501,
    });
    const sample = events.slice(0, 500);
    const matching = sample.filter(e => scope === 'ALL' || types.includes(e.resourceType)).length;
    const created = await this.prisma.automationSimulation.create({ data: {
      shopId, scope, resourceTypes: types as Prisma.InputJsonValue,
      targetLocale: 'en', inspectedEvents: sample.length,
      matchingEvents: matching, truncated: events.length > 500,
    }});
    return { id: created.id, createdAt: created.createdAt, matchingEvents: matching, inspectedEvents: sample.length,
      truncated: events.length > 500, kind: 'STORED_WEBHOOK_EVENTS_ONLY', readOnly: true, jobsCreated: 0,
      externalShopifyRequests: 0, deeplRequests: 0, published: 0 };
  }

  async history(domain: string) {
    const shopId = await this.shopId(domain);
    return this.prisma.automationSimulation.findMany({ where: { shopId }, orderBy: { createdAt: 'desc' }, take: 20 });
  }
}
