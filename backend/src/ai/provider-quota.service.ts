import { Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AiRegistryService } from './ai-registry.service.js';
import { readDeepLQuota } from './provider-quota.js';

@Injectable()
export class ProviderQuotaService {
  constructor(private readonly prisma: PrismaService, private readonly registry: AiRegistryService) {}
  private cached?: { expires: number; result: ReturnType<ProviderQuotaService['collect']> };

  async get(shopDomain: string) {
    // Credentials are deployment-wide, not tenant-specific. Fail closed if this is no longer a single active merchant.
    const shops = await this.prisma.shop.findMany({ where: { status: 'ACTIVE' }, select: { shopifyDomain: true }, take: 2 });
    if (shops.length !== 1 || shops[0].shopifyDomain !== shopDomain) throw new ForbiddenException('Provider account quota is unavailable for this shop.');
    if (!this.cached || this.cached.expires <= Date.now()) this.cached = { expires: Date.now() + 60_000, result: this.collect() };
    return this.cached.result;
  }

  private async collect() {
    const providers = this.registry.getProviderAvailability();
    const configured = providers.some(p => p.provider === 'deepl' && p.configured);
    let quota: Awaited<ReturnType<typeof readDeepLQuota>> = null;
    if (configured) {
      try { const config = this.registry.getDeepLConfiguration(); quota = await readDeepLQuota(config.apiUrl, config.apiKey); } catch { /* No credentials or raw provider errors in response. */ }
    }
    return { observedAt: new Date().toISOString(), scope: 'PROVIDER_ACCOUNT', advisoryOnly: true, providers: providers.map(p => ({ provider: p.provider, status: !p.configured ? 'NOT_CONFIGURED' : p.provider !== 'deepl' ? 'UNAVAILABLE' : quota ? 'OK' : 'ERROR', quota: p.provider === 'deepl' && quota ? { used: quota.used, limit: quota.limit, period: 'UNVERIFIED' } : null })) };
  }
}
