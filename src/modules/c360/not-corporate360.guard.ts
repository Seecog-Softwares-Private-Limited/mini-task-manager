import { CanActivate, ConflictException, ExecutionContext, Injectable } from '@nestjs/common';
import { UsageService } from '../billing/usage.service';

/**
 * Refuses OpsPick's own checkout, trials, cancelling and downgrades for workspaces billed on Corporate360 (they change
 * their plan there). Use after TenantGuard, which sets the workspace; as a guard it runs before body validation.
 */
@Injectable()
export class NotCorporate360Guard implements CanActivate {
  constructor(private readonly usage: UsageService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const tenantId = context.switchToHttp().getRequest<{ tenantId?: string }>().tenantId;
    const c360 = tenantId ? await this.usage.corporate360Plan(tenantId) : null;
    if (!c360) return true;
    throw new ConflictException({
      error: 'billed_by_corporate360',
      message: 'This workspace’s OpsPick plan is billed on Corporate360. Change it there.',
      manageUrl: c360.manageUrl,
    });
  }
}
