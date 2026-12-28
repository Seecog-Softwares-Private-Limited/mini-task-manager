import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUserId } from '../../common/decorators/current-user.decorator';
import { TenantId } from '../../common/decorators/tenant.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { PinnedTaskDto, ReorderPinnedTasksDto } from './dto/pinned-task.dto';
import { PinnedTasksService } from './pinned-tasks.service';

type RoleRequest = Request & { user?: { orgRole?: string } };

/** Every route acts on the caller's own pins only. */
@Controller('pinned-tasks')
@UseGuards(JwtAuthGuard, TenantGuard)
export class PinnedTasksController {
  constructor(private readonly pinnedTasksService: PinnedTasksService) {}

  @Get()
  list(
    @TenantId() organizationId: string,
    @CurrentUserId() userId: string,
    @Req() req: RoleRequest,
    @Query('projectId', ParseUUIDPipe) projectId: string,
  ) {
    return this.pinnedTasksService.list({ organizationId, userId, orgRole: req.user?.orgRole }, projectId);
  }

  @Put('order')
  reorder(
    @TenantId() organizationId: string,
    @CurrentUserId() userId: string,
    @Req() req: RoleRequest,
    @Body() dto: ReorderPinnedTasksDto,
  ) {
    return this.pinnedTasksService.reorder(
      { organizationId, userId, orgRole: req.user?.orgRole },
      dto.projectId,
      dto.taskIds,
    );
  }

  @Post(':taskId')
  pin(
    @TenantId() organizationId: string,
    @CurrentUserId() userId: string,
    @Req() req: RoleRequest,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() dto: PinnedTaskDto,
  ) {
    return this.pinnedTasksService.pin({ organizationId, userId, orgRole: req.user?.orgRole }, taskId, dto);
  }

  @Patch(':taskId')
  update(
    @TenantId() organizationId: string,
    @CurrentUserId() userId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() dto: PinnedTaskDto,
  ) {
    return this.pinnedTasksService.update({ organizationId, userId }, taskId, dto);
  }

  @Delete(':taskId')
  async unpin(
    @TenantId() organizationId: string,
    @CurrentUserId() userId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<{ success: boolean }> {
    await this.pinnedTasksService.unpin({ organizationId, userId }, taskId);
    return { success: true };
  }
}
