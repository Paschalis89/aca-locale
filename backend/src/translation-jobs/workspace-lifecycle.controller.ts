import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentShop } from '../shopify-auth/current-shop.decorator.js';
import { ShopifyAuthGuard } from '../shopify-auth/shopify-auth.guard.js';
import type { ShopifyAuthContext } from '../shopify-auth/shopify-auth.types.js';
import { WorkspaceLifecycleService } from './workspace-lifecycle.service.js';

@ApiTags('Translation workspace')
@ApiBearerAuth()
@UseGuards(ShopifyAuthGuard)
@Controller('translations/workspace')
export class WorkspaceLifecycleController {
  constructor(private readonly workspace: WorkspaceLifecycleService) {}
  @Get()
  list(@CurrentShop() shop: ShopifyAuthContext) {
    return this.workspace.list(shop.shopDomain);
  }
  @Post()
  act(@CurrentShop() shop: ShopifyAuthContext, @Body() input: unknown) {
    return this.workspace.act(shop, input);
  }
}
