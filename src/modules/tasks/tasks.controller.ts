import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
  StreamableFile,
  UploadedFile,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { SkipThrottle } from '@nestjs/throttler';
import { createReadStream } from 'fs';
import { AttachmentUpload, UploadedAttachmentFile } from '../../common/attachment-files/attachment-upload';
import { sendLinkedFile } from '../../common/attachment-files/file-link';
import { Public } from '../../common/decorators/public.decorator';
import { TasksService } from './tasks.service';
import { UsersService } from '../users/users.service';
import { ProjectsService } from '../projects/projects.service';
import { NotificationsService } from '../notifications/notifications.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { TenantId } from '../../common/decorators/tenant.decorator';
import { formatUuid } from '../../common/utils/uuid.util';
import { formatCalendarDate } from '../../common/utils/calendar-date';
import { CurrentUserId } from '../../common/decorators/current-user.decorator';
import { CreateTaskDto } from './dto/create-task.dto';
import { CreateTaskCommentDto } from './dto/create-task-comment.dto';
import { CreateSubtaskCommentDto } from './dto/create-subtask-comment.dto';
import { UpdateSubtaskCommentDto } from './dto/update-subtask-comment.dto';
import { MoveSubtaskDto } from './dto/move-subtask.dto';
import { PatchTaskDto } from './dto/patch-task.dto';
import { UpdateTaskAssigneeDto } from './dto/update-task-assignee.dto';
import { PaginationQueryDto } from '../../common/pagination';
import { TaskResponseDto } from './dto/task-response.dto';
import { TaskAttachmentResponseDto } from './dto/task-attachment-response.dto';
import { TaskCommentEntity } from './entities/task-comment.entity';
import { SubtaskCommentEntity } from './entities/subtask-comment.entity';
import { TaskEntity } from './entities/task.entity';

interface SubtaskCommentResponse {
  id: string;
  taskId: string;
  subtaskId: string;
  userId: string;
  body: string;
  parentId: string | null;
  createdAt: Date;
  updatedAt: Date;
  user?: { id: string; fullName: string; email: string; avatarUrl?: string };
  replies: SubtaskCommentResponse[];
}

@Controller('tasks')
@SkipThrottle({ auth: true })
@UseGuards(JwtAuthGuard, TenantGuard)
export class TasksController {
  private readonly logger = new Logger(TasksController.name);

  constructor(
    private readonly tasksService: TasksService,
    private readonly usersService: UsersService,
    private readonly projectsService: ProjectsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  @Post()
  async create(
    @Body() dto: CreateTaskDto,
    @CurrentUserId() reporterId: string,
  ): Promise<TaskResponseDto> {
    const projectId = dto.projectId!;
    const organizationId = dto.organizationId!;
    const task = await this.tasksService.create(projectId, organizationId, reporterId, dto);
    return this.toResponse(task);
  }

  @Get('home')
  async homeDashboard(
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
  ) {
    const dashboard = await this.tasksService.getHomeDashboard(userId, tenantId, req.user?.orgRole);
    return {
      counts: dashboard.counts,
      weeklyTrend: dashboard.weeklyTrend,
      overdueTasks: dashboard.overdueTasks.map((t) => this.toResponse(t)),
      dueTodayTasks: dashboard.dueTodayTasks.map((t) => this.toResponse(t)),
    };
  }

  @Get('my')
  async myTasks(
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
    @Query('filter') filter?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const allowed = ['overdue', 'today', 'week', 'completed', 'open', 'all'];
    const safeFilter = (allowed.includes(filter ?? '') ? filter : 'open') as
      | 'overdue'
      | 'today'
      | 'week'
      | 'completed'
      | 'open'
      | 'all';
    const parsedPage = page ? parseInt(page, 10) : 1;
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const result = await this.tasksService.getMyTasks(
      userId,
      tenantId,
      safeFilter,
      Number.isFinite(parsedPage) ? parsedPage : 1,
      Number.isFinite(parsedLimit) ? parsedLimit : 20,
      req.user?.orgRole,
    );
    return {
      data: result.data.map((t) => this.toResponse(t)),
      meta: result.meta,
      counts: result.counts,
    };
  }

  @Get('project/:projectId')
  async findByProject(
    @Param('projectId') projectId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Query() query: PaginationQueryDto,
    @Req() req: Request & { user?: { orgRole?: string } },
  ) {
    // Check org-scoped existence before membership: a project from another
    // tenant must look empty, not 403 — tasksService.findByProject already
    // returns an empty page for that case, so only assert membership once we
    // know the project is actually in this org.
    const project = await this.projectsService.findByIdInOrganization(projectId, tenantId);
    if (project) {
      await this.projectsService.assertUserCanAccessProject(
        tenantId,
        projectId,
        userId,
        req.user?.orgRole,
      );
    }
    return this.tasksService.findByProject(projectId, tenantId, query, userId, req.user?.orgRole);
  }

  @Get('attachments/:attachmentId/file')
  @SkipThrottle({ default: true, auth: true })
  async getAttachmentFile(
    @Param('attachmentId') attachmentId: string,
    @TenantId() tenantId: string,
  ): Promise<StreamableFile> {
    const { path: filePath, fileName } = await this.tasksService.getAttachmentFile(attachmentId, tenantId);
    const stream = createReadStream(filePath);
    return new StreamableFile(stream, {
      disposition: fileName ? `attachment; filename="${fileName}"` : undefined,
    });
  }

  /** Opens a file with a link from `attachments/:attachmentId/link`; the token in it is the permission. */
  @Public()
  @Get('attachments/file/:token')
  @SkipThrottle({ default: true, auth: true })
  async getLinkedAttachmentFile(
    @Param('token') token: string,
    @Query('download') download: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    await sendLinkedFile(res, await this.tasksService.getLinkedAttachmentFile(token), !!download);
  }

  @Get('attachments/:attachmentId/link')
  async createAttachmentFileLink(
    @Param('attachmentId') attachmentId: string,
    @TenantId() tenantId: string,
  ): Promise<{ path: string }> {
    return this.tasksService.createAttachmentFileLink(attachmentId, tenantId);
  }

  @Get('attachments/:attachmentId/preview-rendered')
  @SkipThrottle({ default: true, auth: true })
  async getAttachmentRenderedPreview(
    @Param('attachmentId') attachmentId: string,
    @TenantId() tenantId: string,
  ) {
    return this.tasksService.getAttachmentRenderedPreview(attachmentId, tenantId);
  }

  @Get(':id/attachments')
  async getAttachments(
    @Param('id') taskId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
  ): Promise<TaskAttachmentResponseDto[]> {
    const task = await this.tasksService.findByIdInOrganization(taskId, tenantId);
    if (!task) return [];
    await this.tasksService.assertUserCanViewTask(task, tenantId, userId, req.user?.orgRole);
    const items = await this.tasksService.getAttachments(taskId);
    return items.map(TaskAttachmentResponseDto.fromEntity);
  }

  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  @Post(':id/attachments')
  @AttachmentUpload()
  async uploadAttachment(
    @Param('id') taskId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
    @UploadedFile() file: UploadedAttachmentFile | undefined,
  ) {
    if (!file) throw new BadRequestException('File is required');
    const task = await this.tasksService.findByIdInOrganization(taskId, tenantId);
    if (!task) throw new NotFoundException('Task not found or not in this organization');
    await this.tasksService.assertUserCanViewTask(task, tenantId, userId, req.user?.orgRole);
    return this.tasksService.addAttachment(taskId, tenantId, userId, file);
  }

  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  @Delete(':id/attachments/:attachmentId')
  async deleteAttachment(
    @Param('id') taskId: string,
    @Param('attachmentId') attachmentId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
  ): Promise<{ success: boolean }> {
    const task = await this.tasksService.findByIdInOrganization(taskId, tenantId);
    if (!task) throw new NotFoundException('Task not found or not in this organization');
    await this.tasksService.assertUserCanViewTask(task, tenantId, userId, req.user?.orgRole);
    await this.tasksService.deleteAttachment(taskId, attachmentId, tenantId);
    return { success: true };
  }

  @Get(':id/comments')
  async getComments(
    @Param('id') taskId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
  ) {
    const task = await this.tasksService.findByIdInOrganization(taskId, tenantId);
    if (!task) return [];
    await this.tasksService.assertUserCanViewTask(task, tenantId, userId, req.user?.orgRole);
    const comments = await this.tasksService.getComments(taskId);
    return comments.map((c) => this.toCommentResponse(c));
  }

  @Post(':id/comments')
  async addComment(
    @Param('id') taskId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
    @Body() dto: CreateTaskCommentDto,
  ) {
    const existingTask = await this.tasksService.findByIdInOrganization(taskId, tenantId);
    if (!existingTask) throw new NotFoundException('Task not found or not in this organization');
    await this.tasksService.assertUserCanViewTask(existingTask, tenantId, userId, req.user?.orgRole);
    const comment = await this.tasksService.addComment(taskId, tenantId, userId, dto.body);
    if (comment) {
      const task = await this.tasksService.findByIdInOrganization(taskId, tenantId);
      if (task) {
        this.notifyCommentObservers(task, userId, dto.mentionedUserIds ?? []).catch((err) =>
          this.logger.warn(`Comment notification failed: ${err}`),
        );
      }
      return this.toCommentResponse(comment);
    }
    return null;
  }

  @Delete(':id/comments/:commentId')
  async deleteComment(
    @Param('id') taskId: string,
    @Param('commentId') commentId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
  ): Promise<{ success: boolean }> {
    const task = await this.tasksService.findByIdInOrganization(taskId, tenantId);
    if (!task) throw new NotFoundException('Task not found or not in this organization');
    await this.tasksService.assertUserCanViewTask(task, tenantId, userId, req.user?.orgRole);
    await this.tasksService.deleteComment(taskId, commentId, tenantId);
    return { success: true };
  }

  @Delete(':id/subtasks/:subtaskId')
  async deleteSubtask(
    @Param('id') taskId: string,
    @Param('subtaskId') subtaskId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
  ): Promise<TaskResponseDto> {
    const existingTask = await this.tasksService.findByIdInOrganization(taskId, tenantId);
    if (!existingTask) throw new NotFoundException('Task not found or not in this organization');
    await this.tasksService.assertUserCanViewTask(existingTask, tenantId, userId, req.user?.orgRole);
    const task = await this.tasksService.deleteSubtask({
      taskId,
      subtaskId,
      organizationId: tenantId,
      userId,
    });
    return this.toResponse(task);
  }

  @Post(':id/subtasks/:subtaskId/move')
  async moveSubtask(
    @Param('id') taskId: string,
    @Param('subtaskId') subtaskId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
    @Body() dto: MoveSubtaskDto,
  ) {
    const existingTask = await this.tasksService.findByIdInOrganization(taskId, tenantId);
    if (!existingTask) throw new NotFoundException('Task not found or not in this organization');
    await this.tasksService.assertUserCanViewTask(existingTask, tenantId, userId, req.user?.orgRole);
    const result = await this.tasksService.moveSubtask({
      sourceTaskId: taskId,
      subtaskId,
      targetTaskId: dto.targetTaskId,
      organizationId: tenantId,
      userId,
    });
    return {
      source: this.toResponse(result.source),
      target: this.toResponse(result.target),
    };
  }

  @Get(':id/subtasks/:subtaskId/comments')
  async getSubtaskComments(
    @Param('id') taskId: string,
    @Param('subtaskId') subtaskId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
  ) {
    const existingTask = await this.tasksService.findByIdInOrganization(taskId, tenantId);
    if (!existingTask) throw new NotFoundException('Task not found or not in this organization');
    await this.tasksService.assertUserCanViewTask(existingTask, tenantId, userId, req.user?.orgRole);
    const comments = await this.tasksService.getSubtaskComments(
      taskId,
      subtaskId,
      tenantId,
      userId,
    );
    return comments.map((c) => this.toSubtaskCommentResponse(c));
  }

  @Post(':id/subtasks/:subtaskId/comments')
  async addSubtaskComment(
    @Param('id') taskId: string,
    @Param('subtaskId') subtaskId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
    @Body() dto: CreateSubtaskCommentDto,
  ) {
    const existingTask = await this.tasksService.findByIdInOrganization(taskId, tenantId);
    if (!existingTask) throw new NotFoundException('Task not found or not in this organization');
    await this.tasksService.assertUserCanViewTask(existingTask, tenantId, userId, req.user?.orgRole);
    const comment = await this.tasksService.addSubtaskComment(
      taskId,
      subtaskId,
      tenantId,
      userId,
      dto.body,
      dto.parentId,
    );
    return this.toSubtaskCommentResponse({ ...comment, replies: [] });
  }

  @Patch(':id/subtasks/:subtaskId/comments/:commentId')
  async updateSubtaskComment(
    @Param('id') taskId: string,
    @Param('subtaskId') subtaskId: string,
    @Param('commentId') commentId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
    @Body() dto: UpdateSubtaskCommentDto,
  ) {
    const existingTask = await this.tasksService.findByIdInOrganization(taskId, tenantId);
    if (!existingTask) throw new NotFoundException('Task not found or not in this organization');
    await this.tasksService.assertUserCanViewTask(existingTask, tenantId, userId, req.user?.orgRole);
    const comment = await this.tasksService.updateSubtaskComment(
      taskId,
      subtaskId,
      commentId,
      tenantId,
      userId,
      dto.body,
    );
    return this.toSubtaskCommentResponse({ ...comment, replies: [] });
  }

  @Delete(':id/subtasks/:subtaskId/comments/:commentId')
  async deleteSubtaskComment(
    @Param('id') taskId: string,
    @Param('subtaskId') subtaskId: string,
    @Param('commentId') commentId: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
  ): Promise<{ success: boolean }> {
    const existingTask = await this.tasksService.findByIdInOrganization(taskId, tenantId);
    if (!existingTask) throw new NotFoundException('Task not found or not in this organization');
    await this.tasksService.assertUserCanViewTask(existingTask, tenantId, userId, req.user?.orgRole);
    await this.tasksService.deleteSubtaskComment(
      taskId,
      subtaskId,
      commentId,
      tenantId,
      userId,
    );
    return { success: true };
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
  ): Promise<TaskResponseDto | null> {
    const task = await this.tasksService.findByIdInOrganization(id, tenantId);
    if (!task) return null;
    await this.tasksService.assertUserCanViewTask(task, tenantId, userId, req.user?.orgRole);
    return this.toResponse(task);
  }

  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  @Patch(':id/assignee')
  async updateAssignee(
    @Param('id') id: string,
    @TenantId() tenantId: string,
    @CurrentUserId() currentUserId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
    @Body() body: UpdateTaskAssigneeDto,
  ): Promise<TaskResponseDto | null> {
    const before = await this.tasksService.findByIdInOrganization(id, tenantId);
    if (!before) return null;
    await this.tasksService.assertUserCanViewTask(before, tenantId, currentUserId, req.user?.orgRole);

    const patch =
      body.assigneeIds !== undefined
        ? { assigneeIds: body.assigneeIds }
        : { assigneeId: body.assigneeId ?? null };
    const task = await this.tasksService.update(id, tenantId, patch, currentUserId);
    if (!task) return null;

    return this.toResponse(task);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
    @Body() dto: PatchTaskDto,
  ): Promise<TaskResponseDto> {
    const existingTask = await this.tasksService.findByIdInOrganization(id, tenantId);
    if (!existingTask) {
      throw new NotFoundException('Task not found or not in this organization');
    }
    await this.tasksService.assertUserCanViewTask(existingTask, tenantId, userId, req.user?.orgRole);
    const task = await this.tasksService.update(id, tenantId, dto, userId);
    if (!task) {
      throw new NotFoundException('Task not found or not in this organization');
    }
    return this.toResponse(task);
  }

  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Req() req: Request & { user?: { orgRole?: string } },
  ): Promise<{ success: boolean }> {
    const existingTask = await this.tasksService.findByIdInOrganization(id, tenantId);
    if (!existingTask) {
      throw new NotFoundException('Task not found or not in this organization');
    }
    await this.tasksService.assertUserCanViewTask(existingTask, tenantId, userId, req.user?.orgRole);
    await this.tasksService.delete(id, tenantId, userId);
    return { success: true };
  }

  private async notifyCommentObservers(
    task: import('./entities/task.entity').TaskEntity,
    commenterUserId: string,
    mentionedUserIds: string[] = [],
  ): Promise<void> {
    const [commenter, project] = await Promise.all([
      this.usersService.findById(commenterUserId),
      this.projectsService.findById(task.projectId),
    ]);
    const commenterName = commenter?.fullName || commenter?.email || 'Someone';
    const projectName = project?.name;
    const assigneeIds = task.assigneeIds ?? (task.assigneeId ? [task.assigneeId] : []);
    const toNotify = new Set<string>([
      ...assigneeIds,
      task.reporterId,
      ...mentionedUserIds,
    ].filter(Boolean));
    toNotify.delete(commenterUserId);
    for (const targetId of toNotify) {
      const isMention = mentionedUserIds.includes(targetId);
      const title = isMention
        ? `${commenterName} mentioned you in "${task.title}"`
        : `New comment on "${task.title}"`;
      const message = isMention
        ? `${commenterName} mentioned you in "${task.title}"${projectName ? ` in ${projectName}` : ''}.`
        : `${commenterName} commented on "${task.title}"${projectName ? ` in ${projectName}` : ''}.`;
      await this.notificationsService.createNotification(targetId, title, message, {
        type: isMention ? 'mention' : 'comment',
        taskId: String(task.id),
        projectId: String(task.projectId),
        open: 'alerts',
      });
    }
  }

  private toCommentResponse(c: TaskCommentEntity) {
    return {
      id: c.id,
      taskId: c.taskId,
      userId: c.userId,
      body: c.comment,
      createdAt: c.createdAt,
      updatedAt: c.createdAt,
      user: c.user
        ? {
            id: c.user.id,
            fullName: c.user.fullName,
            email: c.user.email,
            avatarUrl: c.user.avatarUrl ?? undefined,
          }
        : undefined,
    };
  }

  private toSubtaskCommentResponse(
    c: SubtaskCommentEntity & { replies?: SubtaskCommentEntity[] },
  ): SubtaskCommentResponse {
    return {
      id: c.id,
      taskId: c.taskId,
      subtaskId: c.subtaskId,
      userId: c.userId,
      body: c.body,
      parentId: c.parentId ?? null,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt ?? c.createdAt,
      user: c.user
        ? {
            id: c.user.id,
            fullName: c.user.fullName,
            email: c.user.email,
            avatarUrl: c.user.avatarUrl ?? undefined,
          }
        : undefined,
      replies: (c.replies ?? []).map((r) =>
        this.toSubtaskCommentResponse(
          r as SubtaskCommentEntity & { replies?: SubtaskCommentEntity[] },
        ),
      ),
    };
  }

  private toResponse(t: import('./entities/task.entity').TaskEntity): TaskResponseDto {
    const id = formatUuid(t.id as string | Buffer) ?? String(t.id);
    const projectId = formatUuid(t.projectId as string | Buffer) ?? String(t.projectId);
    const organizationId = formatUuid(t.organizationId as string | Buffer) ?? String(t.organizationId);
    const statusId = t.statusId ? formatUuid(t.statusId as string | Buffer) : undefined;
    const assigneeId = t.assigneeId ? formatUuid(t.assigneeId as string | Buffer) : undefined;
    const assigneeIdsRaw = t.assigneeIds ?? (assigneeId ? [assigneeId] : undefined);
    const assigneeIds = assigneeIdsRaw
      ?.map((aid) => formatUuid(aid as string | Buffer))
      .filter((aid): aid is string => !!aid);
    return {
      id,
      projectId,
      organizationId,
      title: t.title,
      type: t.type ?? 'TASK',
      description: t.description ?? undefined,
      statusId: statusId ?? undefined,
      priority: t.priority,
      assigneeId: assigneeId ?? undefined,
      assigneeIds: assigneeIds?.length ? assigneeIds : undefined,
      assignee: t.assignee
        ? {
            id: formatUuid(t.assignee.id as string | Buffer) ?? String(t.assignee.id),
            fullName: t.assignee.fullName,
            email: t.assignee.email,
            avatarUrl: t.assignee.avatarUrl ?? undefined,
          }
        : undefined,
      reporterId: formatUuid(t.reporterId as string | Buffer) ?? String(t.reporterId),
      updatedBy: t.updatedBy
        ? formatUuid(t.updatedBy as string | Buffer) ?? String(t.updatedBy)
        : undefined,
      assigneesUpdatedAt: t.assigneesUpdatedAt ?? undefined,
      parentTaskId: t.parentTaskId ? formatUuid(t.parentTaskId as string | Buffer) : undefined,
      storyPoints: t.storyPoints ?? undefined,
      dueDate: formatCalendarDate(t.dueDate),
      dueTime: t.dueTime ?? undefined,
      completedAt: t.completedAt ?? undefined,
      estimatedMinutes: t.estimatedMinutes ?? undefined,
      loggedMinutes: t.loggedMinutes,
      sprintId: t.sprintId ? formatUuid(t.sprintId as string | Buffer) : undefined,
      epicId: t.epicId ? formatUuid(t.epicId as string | Buffer) : undefined,
      recurringTemplateId: t.recurringTemplateId
        ? (formatUuid(t.recurringTemplateId as string | Buffer) ?? String(t.recurringTemplateId))
        : undefined,
      recurrenceType: t.recurrenceType ?? undefined,
      recurrenceSequence: t.recurrenceSequence ?? undefined,
      tags: t.tags ?? undefined,
      subtasks: Array.isArray(t.subtasks)
        ? t.subtasks.map((s) => ({
            ...s,
            dueDate: formatCalendarDate(
              (s as { dueDate?: Date | string | null }).dueDate,
            ),
          }))
        : t.subtasks ?? undefined,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    };
  }
}
