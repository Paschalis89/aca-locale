import { BadGatewayException, BadRequestException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { GlossaryService } from '../glossary/glossary.service.js';
import { analyzeGlossaryText, normalizeGlossaryLocale, protectGlossaryTerms } from '../glossary/glossary-rule.utils.js';
import { DeepLTranslationAdapter } from './deepl-translation.adapter.js';
import { TranslationValidatorService } from '../translation-validation/translation-validator.service.js';
import { estimateUsageCost, type UsagePricingRule } from '../translation-usage/translation-usage-cost.js';

@Injectable()
export class GlossaryTranslationPreviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly glossary: GlossaryService,
    private readonly deepL: DeepLTranslationAdapter,
    private readonly validator: TranslationValidatorService,
  ) {}

  async translate(shopifyDomain: string, input: {sourceValue:string;targetLocale:string;confirmProviderUsage:boolean}) {
    if (input.confirmProviderUsage !== true) throw new BadRequestException('GLOSSARY_PREVIEW_CONFIRM_USAGE');
    const sourceValue = input.sourceValue;
    if (typeof sourceValue !== 'string' || !sourceValue.trim() || sourceValue.length > 2000) throw new BadRequestException('GLOSSARY_PREVIEW_TEXT_LIMIT');
    // Plain-text playground only. No HTML, Liquid or source mutation API.
    if (/<\/?[a-z][^>]*>/iu.test(sourceValue)||/\{\{|\{%/u.test(sourceValue)) throw new BadRequestException('GLOSSARY_PREVIEW_PLAIN_TEXT_ONLY');
    const targetLocale = normalizeGlossaryLocale(input.targetLocale);
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(targetLocale)||targetLocale.length>35) throw new BadRequestException('GLOSSARY_PREVIEW_INVALID_LOCALE');
    const shop = await this.prisma.shop.findUnique({where:{shopifyDomain},select:{id:true,status:true,sourceLocale:true}});
    if (!shop || shop.status !== 'ACTIVE') throw new NotFoundException('Shop not found.');
    if (!shop.sourceLocale) throw new BadRequestException('GLOSSARY_PREVIEW_SOURCE_LOCALE_REQUIRED');
    const sourceLocale = normalizeGlossaryLocale(shop.sourceLocale);
    if (sourceLocale.split('-')[0] === targetLocale.split('-')[0]) throw new BadRequestException('GLOSSARY_PREVIEW_SAME_LANGUAGE');
    // UI uses Shopify's enabled locales; enforce known shop locales server-side.
    const locales = await this.prisma.shopLanguage.findMany({where:{shopId:shop.id,primary:false},select:{language:{select:{locale:true}}}});
    if (!locales.some(l=>normalizeGlossaryLocale(l.language.locale)===targetLocale)) throw new BadRequestException('GLOSSARY_PREVIEW_INVALID_LOCALE');
    const glossaryRules = await this.glossary.resolveRulesForText(shopifyDomain,sourceLocale,targetLocale,sourceValue);
    if (analyzeGlossaryText(glossaryRules,sourceValue,targetLocale).conflicts.length) throw new BadRequestException('GLOSSARY_PREVIEW_CONFLICT');
    if (protectGlossaryTerms(sourceValue,glossaryRules,targetLocale).text.length>8000) throw new BadRequestException('GLOSSARY_PREVIEW_TEXT_LIMIT');

    // Reserve a durable usage event under a per-shop transaction lock BEFORE
    // contacting DeepL. No paid call if accounting or throttling is unavailable.
    // Avoid holding a DB transaction open during the external request.
    const reservation = await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${shop.id}), hashtext('ACA_GLOSSARY_PREVIEW'))::text`;
      const now = new Date();
      const lastMinute = new Date(now.getTime()-60_000);
      const lastDay = new Date(now.getTime()-24*60*60_000);
      const where = {shopId:shop.id,stage:'GLOSSARY_PREVIEW' as const};
      const minuteCount=await tx.translationUsageEvent.count({where:{...where,createdAt:{gte:lastMinute}}});
      const dayCount=await tx.translationUsageEvent.count({where:{...where,createdAt:{gte:lastDay}}});
      const inFlight=await tx.translationUsageEvent.count({where:{...where,errorMessage:'GLOSSARY_PREVIEW_IN_PROGRESS',createdAt:{gte:lastMinute}}});
      if (inFlight||minuteCount>=5||dayCount>=50) throw new HttpException('GLOSSARY_PREVIEW_RATE_LIMIT',429);
      const pricing=await tx.usagePricingProfile.findUnique({where:{shopId:shop.id},select:{rules:true,version:true}});
      const event=await tx.translationUsageEvent.create({data:{
        ...where,provider:'DEEPL',model:null,success:false,usageKnown:false,
        errorMessage:'GLOSSARY_PREVIEW_IN_PROGRESS',
        pricingVersion:pricing?String(pricing.version):process.env.ACA_LOCALE_USAGE_PRICING_VERSION??null,
      },select:{id:true}});
      return {id:event.id,pricing:pricing?{rules:pricing.rules as Record<string,UsagePricingRule>,version:String(pricing.version)}:undefined};
    });

    let result;
    try {
      result = await this.deepL.translate({text:sourceValue,sourceLocale,targetLocale,contentType:'TEXT',glossaryRules});
    } catch {
      // A timeout may already have consumed characters. Leave usage unknown.
      // No automatic retry and no raw provider message or text in the ledger.
      try {
        await this.prisma.translationUsageEvent.update({where:{id:reservation.id},data:{errorMessage:'GLOSSARY_PREVIEW_PROVIDER_FAILED'}});
      } catch { console.error('[ACA Locale] Glossary preview failure accounting unavailable'); }
      throw new BadGatewayException('GLOSSARY_PREVIEW_PROVIDER_FAILED');
    }
    const billedCharacters = typeof result.billedCharacters==='number' && Number.isSafeInteger(result.billedCharacters) && result.billedCharacters>=0 && result.billedCharacters<=2147483647 ? result.billedCharacters : null;
    let cost: ReturnType<typeof estimateUsageCost> | null = null;
    if (billedCharacters!==null) {
      try { cost=estimateUsageCost({provider:'DEEPL',model:null,billedCharacters},reservation.pricing); }
      catch { console.error('[ACA Locale] Glossary preview pricing unavailable'); }
    }
    let usageRecorded=true;
    try {
      await this.prisma.translationUsageEvent.update({where:{id:reservation.id},data:{
        success:true,errorMessage:null,usageKnown:billedCharacters!==null,billedCharacters:billedCharacters??0,
        estimatedCostMicrousd:cost?.estimatedCostMicrousd??null,pricingKey:cost?.pricingKey??null,
        ...(cost?{pricingVersion:cost.pricingVersion}:{}),
      }});
    } catch {
      // The reserved unknown event remains visible. Do not retry the provider.
      usageRecorded=false;
      console.error('[ACA Locale] Glossary preview usage update unavailable');
    }

    const validation=this.validator.validate({sourceValue,translatedValue:result.text,sourceLocale,targetLocale,contentType:'TEXT',glossaryRules});
    return {text:result.text,provider:'DEEPL',targetLocale,billedCharacters,usageRecorded,validation,
      estimatedCostUsd:cost?.estimatedCostMicrousd==null?null:cost.estimatedCostMicrousd/1_000_000};
  }
}
