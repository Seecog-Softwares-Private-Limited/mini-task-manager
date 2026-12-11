import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { getSkip } from '../../../common/pagination';
import { generateUuid } from '../../../common/utils/uuid.util';
import { uuidBinaryTransformer } from '../../../common/base.entity';
import { TaskEntity } from '../entities/task.entity';
import { taskOrSubtaskAssignedTo } from '../utils/task-assignee.util';

@Injectable()
export class TasksRepository {
  constructor(
    @InjectRepository(TaskEntity)
    private readonly repo: Repository<TaskEntity>,
  ) {}

  async findById(id: string): Promise<TaskEntity | null> {
    return this.repo.findOne({ where: { id }, relations: ['assignee'] });
  }

  async findByIdAndOrganization(id: string, organizationId: string): Promise<TaskEntity | null> {
    return this.repo.findOne({ where: { id, organizationId }, relations: ['assignee'] });
  }

  async findByRecurringTemplateAndSequence(
    templateId: string,
    sequenceNumber: number,
  ): Promise<TaskEntity | null> {
    return this.repo.findOne({
      where: { recurringTemplateId: templateId, recurrenceSequence: sequenceNumber },
      relations: ['assignee'],
    });
  }

  async findByRecurringTemplate(
    templateId: string,
    organizationId: string,
  ): Promise<TaskEntity[]> {
    return this.repo.find({
      where: { recurringTemplateId: templateId, organizationId },
      relations: ['assignee'],
    });
  }

  async findByProject(
    projectId: string,
    page: number,
    limit: number,
    assigneeFilterUserId?: string | null,
  ): Promise<[TaskEntity[], number]> {
    // Filter planner/recurring runs BEFORE pagination. Taking the newest N rows
    // first drops almost everything when recent rows are materialized runs.
    const rows = await this.repo.find({
      where: { projectId },
      relations: ['assignee'],
      order: { createdAt: 'DESC' },
      take: 2000,
    });
    const filtered = rows.filter((task) => {
      if (task.recurringTemplateId) return false;
      const type = (task.recurrenceType ?? '').toUpperCase();
      if (!(type.length === 0 || type === 'NONE')) return false;
      if (!assigneeFilterUserId) return true;
      return taskOrSubtaskAssignedTo(task, assigneeFilterUserId);
    });
    const skip = getSkip(page, limit);
    return [filtered.slice(skip, skip + limit), filtered.length];
  }

  async findRecurringByProject(projectId: string, organizationId: string): Promise<TaskEntity[]> {
    // Columns are BINARY(16); the QueryBuilder does not apply the entity's
    // uuidBinaryTransformer to raw params, so we must pass binary buffers
    // explicitly or the comparison silently matches nothing.
    return this.repo
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.assignee', 'assignee')
      .where('task.project_id = :projectId', {
        projectId: uuidBinaryTransformer.to(projectId),
      })
      .andWhere('task.organization_id = :organizationId', {
        organizationId: uuidBinaryTransformer.to(organizationId),
      })
      .andWhere(
        `(task.recurring_template_id IS NOT NULL OR (task.recurrence_type IS NOT NULL AND task.recurrence_type != 'NONE'))`,
      )
      .orderBy('task.dueDate', 'ASC')
      .addOrderBy('task.createdAt', 'DESC')
      .take(500)
      .getMany();
  }

  async countByProject(projectId: string): Promise<number> {
    return this.repo.count({ where: { projectId } });
  }

  async countByOrganization(organizationId: string): Promise<number> {
    return this.repo.count({ where: { organizationId } });
  }

  /**
   * Working set for home / My Work: org tasks (capped). Includes completed
   * work so Total/Overdue match project boards. Caller filters as needed.
   */
  async findForHomeDashboard(
    organizationId: string,
    _sinceCompleted: Date,
  ): Promise<TaskEntity[]> {
    return this.repo
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.assignee', 'assignee')
      .where('task.organization_id = :organizationId', {
        organizationId: uuidBinaryTransformer.to(organizationId),
      })
      .orderBy('task.dueDate', 'ASC')
      .addOrderBy('task.createdAt', 'DESC')
      .take(3000)
      .getMany();
  }

  async create(data: Partial<TaskEntity>): Promise<TaskEntity> {
    const id = data.id ?? generateUuid();
    const payload = { ...data, id };
    // Ensure statusId is null (not invalid FK) when not a valid workflow status
    if (payload.statusId === undefined || payload.statusId === '') {
      payload.statusId = null;
    }
    const entity = this.repo.create(payload);
    await this.repo.save(entity);
    return (await this.findById(id)) ?? entity;
  }

  async findAssigneeFieldsByOrganization(
    organizationId: string,
  ): Promise<Array<Pick<TaskEntity, 'id' | 'assigneeId' | 'assigneeIds' | 'subtasks'>>> {
    return this.repo.find({
      where: { organizationId },
      select: ['id', 'assigneeId', 'assigneeIds', 'subtasks'],
    });
  }

  async update(id: string, data: Partial<TaskEntity>): Promise<void> {
    await this.repo.update(id, data);
  }

  async clearParentReferences(parentTaskId: string): Promise<void> {
    await this.repo.update({ parentTaskId }, { parentTaskId: null });
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete(id);
  }

  /**
   * Non-recurring tasks whose checklist JSON mentions notifyMinutesBefore.
   * Caller filters windows / completion in memory.
   */
  async findCandidatesForChecklistReminders(): Promise<TaskEntity[]> {
    return this.repo
      .createQueryBuilder('task')
      .where('task.subtasks IS NOT NULL')
      .andWhere('task.recurring_template_id IS NULL')
      .andWhere(
        `(task.recurrence_type IS NULL OR task.recurrence_type = '' OR task.recurrence_type = 'NONE')`,
      )
      .andWhere(`task.subtasks LIKE :needle`, {
        needle: '%notifyMinutesBefore%',
      })
      .orderBy('task.updatedAt', 'DESC')
      .take(2000)
      .getMany();
  }

  /**
   * Exact (case-insensitive) title match within an organization, optionally
   * narrowed to one project. Used by the "add subtasks by title" AI endpoint.
   */
  async findByTitleInOrganization(
    title: string,
    organizationId: string,
    projectId?: string,
  ): Promise<TaskEntity[]> {
    const qb = this.repo
      .createQueryBuilder('task')
      .where('task.organization_id = :organizationId', {
        organizationId: uuidBinaryTransformer.to(organizationId),
      })
      .andWhere('LOWER(task.title) = LOWER(:title)', { title })
      .orderBy('task.updatedAt', 'DESC')
      .take(10);
    if (projectId) {
      qb.andWhere('task.project_id = :projectId', {
        projectId: uuidBinaryTransformer.to(projectId),
      });
    }
    return qb.getMany();
  }

  /** Find a task whose JSON subtasks array contains the given subtask id. */
  async findBySubtaskId(subtaskId: string, organizationId: string): Promise<TaskEntity | null> {
    const rows = await this.repo
      .createQueryBuilder('task')
      .where('task.organization_id = :organizationId', {
        organizationId: uuidBinaryTransformer.to(organizationId),
      })
      .andWhere('task.subtasks IS NOT NULL')
      .andWhere(
        `JSON_SEARCH(
          CAST(task.subtasks AS JSON),
          :searchMode,
          :subtaskId,
          NULL,
          :jsonPath
        ) IS NOT NULL`,
        {
          searchMode: 'one',
          subtaskId,
          jsonPath: '$[*].id',
        },
      )
      .limit(1)
      .getMany();
    if (rows[0]) return rows[0];

    // Fallback when JSON_SEARCH misses (e.g. legacy text-encoded subtasks).
    const candidates = await this.repo.find({
      where: { organizationId },
      select: ['id', 'projectId', 'organizationId', 'subtasks'],
      take: 500,
      order: { updatedAt: 'DESC' },
    });
    return candidates.find((task) => task.subtasks?.some((s) => s.id === subtaskId)) ?? null;
  }
}
