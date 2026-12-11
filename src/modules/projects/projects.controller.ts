import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  Logger,
  ForbiddenException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ProjectsService } from './projects.service';
import { WorkflowsService } from '../workflows/workflows.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProjectEntity } from './entities/project.entity';
import { ProjectMemberEntity } from './entities/project-member.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { SubscriptionGuard } from '../billing/guards/subscription.guard';
import { CheckSubscriptionLimit } from '../billing/decorators/check-limit.decorator';
import { TenantId } from '../../common/decorators/tenant.decorator';
import { CurrentUserId } from '../../common/decorators/current-user.decorator';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { AddProjectMemberDto } from './dto/add-project-member.dto';
import { UpdateProjectMemberRoleDto } from './dto/update-project-member-role.dto';
import { SetUserProjectAccessDto } from './dto/set-user-project-access.dto';
import { ProjectResponseDto } from './dto/project-response.dto';

@Controller('projects')
@SkipThrottle({ auth: true })
@UseGuards(JwtAuthGuard, TenantGuard)
export class ProjectsController {
  private readonly logger = new Logger(ProjectsController.name);

  constructor(
    private readonly projectsService: ProjectsService,
    private readonly workflowsService: WorkflowsService,
    private readonly organizationsService: OrganizationsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  @Post()
  @UseGuards(SubscriptionGuard)
  @CheckSubscriptionLimit('projects')
  async create(
    @Body() dto: CreateProjectDto,
    @TenantId() tenantId?: string,
    @CurrentUserId() createdBy?: string,
  ): Promise<ProjectResponseDto> {
    const project = await this.projectsService.create(tenantId!, createdBy!, dto);

    // Auto-create default workflow (To Do / In Progress / Done)
    try {
      await this.workflowsService.createDefaultWorkflow(project.id, tenantId!);
    } catch (err) {
      this.logger.warn(`Failed to auto-create default workflow for project ${project.id}: ${err}`);
    }

    return this.toResponse(project);
  }

  @Get()
  async findAll(
    @TenantId() tenantId?: string,
    @CurrentUserId() userId?: string,
  ): Promise<ProjectResponseDto[]> {
    const membership = userId
      ? await this.organizationsService.getMembership(tenantId!, userId)
      : null;
    const list = await this.projectsService.findVisibleForUser(
      tenantId!,
      userId!,
      membership?.role,
    );
    return list.map((p) => this.toResponse(p));
  }

  @Get('count')
  async getCount(@TenantId() tenantId?: string): Promise<{ count: number }> {
    const count = await this.projectsService.countByOrganization(tenantId!);
    return { count };
  }

  @Get('templates')
  async getTemplates(): Promise<{ id: string; name: string; description: string }[]> {
    return [
      { id: 'blank', name: 'Blank', description: 'Start with an empty project' },
      { id: 'kanban', name: 'Kanban', description: 'To Do, In Progress, Done workflow' },
      { id: 'product', name: 'Product Development', description: 'Ideas, Backlog, In Progress, Review, Done' },
    ];
  }

  // ── Project Members (must come before :id catch-all) ──

  /** Owner: list which projects a workspace user can access. */
  @UseGuards(RolesGuard)
  @Roles('owner')
  @Get('users/:userId/access')
  async getUserProjectAccess(
    @Param('userId') userId: string,
    @TenantId() tenantId?: string,
  ) {
    const projectIds = await this.projectsService.getUserProjectIdsInOrganization(
      tenantId!,
      userId,
    );
    return { projectIds };
  }

  /** Owner: replace a user's project access (visibility updates immediately). */
  @UseGuards(RolesGuard)
  @Roles('owner')
  @Put('users/:userId/access')
  async setUserProjectAccess(
    @Param('userId') userId: string,
    @Body() dto: SetUserProjectAccessDto,
    @TenantId() tenantId?: string,
  ) {
    return this.projectsService.setUserProjectAccess(tenantId!, userId, dto.projectIds ?? []);
  }

  @Get(':id/members')
  async getMembers(
    @Param('id') projectId: string,
    @TenantId() tenantId?: string,
    @CurrentUserId() userId?: string,
  ) {
    const membership = userId
      ? await this.organizationsService.getMembership(tenantId!, userId)
      : null;
    await this.projectsService.assertUserCanAccessProject(
      tenantId!,
      projectId,
      userId!,
      membership?.role,
    );
    const members = await this.projectsService.getProjectMembers(projectId);
    return members.map((m) => this.toMemberResponse(m));
  }

  @UseGuards(RolesGuard)
  @Roles('owner')
  @Post(':id/members')
  async addMember(
    @Param('id') projectId: string,
    @Body() dto: AddProjectMemberDto,
    @CurrentUserId() addedByUserId: string,
  ) {
    const member = await this.projectsService.addProjectMember(projectId, dto.userId, dto.role);
    const project = await this.projectsService.findById(projectId);
    if (project && dto.userId !== addedByUserId) {
      this.notificationsService
        .createNotification(
          dto.userId,
          'Added to project',
          `You were added to "${project.name}".`,
        )
        .catch((err) => this.logger.warn(`Notification failed: ${err}`));
    }
    return this.toMemberResponse(member);
  }

  @UseGuards(RolesGuard)
  @Roles('owner')
  @Patch(':id/members/:memberId')
  async updateMemberRole(
    @Param('memberId') memberId: string,
    @Body() dto: UpdateProjectMemberRoleDto,
  ) {
    const member = await this.projectsService.updateProjectMemberRole(memberId, dto.role);
    return this.toMemberResponse(member);
  }

  @UseGuards(RolesGuard)
  @Roles('owner')
  @Delete(':id/members/:memberId')
  async removeMember(@Param('memberId') memberId: string) {
    await this.projectsService.removeProjectMember(memberId);
    return { success: true };
  }

  @Post(':id/seed-demo-tasks')
  async seedDemoTasks(
    @Param('id') projectId: string,
    @TenantId() tenantId?: string,
    @CurrentUserId() userId?: string,
  ) {
    return this.projectsService.seedDemoTasks(projectId, tenantId!, userId!);
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @TenantId() tenantId?: string,
    @CurrentUserId() userId?: string,
  ): Promise<ProjectResponseDto | null> {
    // Check org-scoped existence before membership: a project from another tenant
    // must look like it doesn't exist (null), not 403 — 403 would confirm the id
    // is a real project just gated by membership, leaking cross-tenant existence.
    const project = await this.projectsService.findByIdInOrganization(id, tenantId!);
    if (!project) return null;
    const membership = userId
      ? await this.organizationsService.getMembership(tenantId!, userId)
      : null;
    await this.projectsService.assertUserCanAccessProject(
      tenantId!,
      id,
      userId!,
      membership?.role,
    );
    return this.toResponse(project);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateProjectDto,
    @TenantId() tenantId?: string,
    @CurrentUserId() userId?: string,
  ): Promise<ProjectResponseDto> {
    const membership = userId
      ? await this.organizationsService.getMembership(tenantId!, userId)
      : null;
    await this.projectsService.assertUserCanAccessProject(
      tenantId!,
      id,
      userId!,
      membership?.role,
    );
    if (dto.restrictMembersToAssignedTasks !== undefined) {
      const role = (membership?.role ?? '').toLowerCase();
      if (role !== 'owner' && role !== 'admin') {
        throw new ForbiddenException('Only workspace owners/admins can change this setting');
      }
    }
    const project = await this.projectsService.update(id, tenantId!, dto, userId);
    return this.toResponse(project);
  }

  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @TenantId() tenantId?: string,
    @CurrentUserId() userId?: string,
  ): Promise<{ success: boolean }> {
    await this.projectsService.deletePermanently(id, tenantId!, userId);
    return { success: true };
  }

  private toResponse(p: ProjectEntity): ProjectResponseDto {
    const entity = p as ProjectEntity & { createdAt?: Date; updatedAt?: Date };
    return {
      id: p.id,
      organizationId: p.organizationId,
      siteId: p.siteId ?? undefined,
      name: p.name,
      description: p.description ?? undefined,
      iconUrl: p.iconUrl ?? undefined,
      visibility: p.visibility,
      restrictMembersToAssignedTasks: p.restrictMembersToAssignedTasks,
      isArchived: p.isArchived,
      createdBy: p.createdBy,
      createdAt: entity.createdAt?.toISOString?.() ?? new Date().toISOString(),
      updatedAt: entity.updatedAt?.toISOString?.() ?? new Date().toISOString(),
    };
  }

  private toMemberResponse(m: ProjectMemberEntity) {
    return {
      id: m.id,
      projectId: m.projectId,
      userId: m.userId,
      role: m.role,
      user: m.user
        ? {
            id: m.user.id,
            fullName: m.user.fullName,
            email: m.user.email,
            avatarUrl: m.user.avatarUrl ?? undefined,
          }
        : undefined,
    };
  }
}
