import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { generateUuid } from '../../../common/utils/uuid.util';
import { SubtaskCommentEntity } from '../entities/subtask-comment.entity';

@Injectable()
export class SubtaskCommentsRepository {
  constructor(
    @InjectRepository(SubtaskCommentEntity)
    private readonly repo: Repository<SubtaskCommentEntity>,
  ) {}

  async findById(id: string): Promise<SubtaskCommentEntity | null> {
    return this.repo.findOne({ where: { id }, relations: ['user'] });
  }

  async findAllBySubtask(
    taskId: string,
    subtaskId: string,
  ): Promise<SubtaskCommentEntity[]> {
    return this.repo.find({
      where: { taskId, subtaskId },
      order: { createdAt: 'ASC' },
      relations: ['user'],
    });
  }

  async findRootsBySubtask(
    taskId: string,
    subtaskId: string,
  ): Promise<SubtaskCommentEntity[]> {
    return this.repo.find({
      where: { taskId, subtaskId, parentId: IsNull() },
      order: { createdAt: 'DESC' },
      relations: ['user'],
    });
  }

  async findRepliesByParentIds(
    parentIds: string[],
    opts?: { taskId?: string; subtaskId?: string },
  ): Promise<SubtaskCommentEntity[]> {
    if (!parentIds.length) return [];
    return this.repo.find({
      where: {
        parentId: In(parentIds),
        ...(opts?.taskId ? { taskId: opts.taskId } : {}),
        ...(opts?.subtaskId ? { subtaskId: opts.subtaskId } : {}),
      },
      order: { createdAt: 'ASC' },
      relations: ['user'],
    });
  }

  async countRootsBySubtask(taskId: string, subtaskId: string): Promise<number> {
    return this.repo.count({
      where: { taskId, subtaskId, parentId: IsNull() },
    });
  }

  /** Total comments on a checklist item, roots and nested replies alike. */
  async countAllBySubtask(taskId: string, subtaskId: string): Promise<number> {
    return this.repo.count({
      where: { taskId, subtaskId },
    });
  }

  /** Up to `limit` most-recent distinct commenters (by userId), newest first. */
  async findRecentDistinctCommenters(
    taskId: string,
    subtaskId: string,
    limit = 2,
  ): Promise<SubtaskCommentEntity[]> {
    const comments = await this.repo.find({
      where: { taskId, subtaskId },
      order: { createdAt: 'DESC' },
      relations: ['user'],
    });
    const seen = new Set<string>();
    const result: SubtaskCommentEntity[] = [];
    for (const c of comments) {
      if (seen.has(c.userId)) continue;
      seen.add(c.userId);
      result.push(c);
      if (result.length >= limit) break;
    }
    return result;
  }

  async create(data: Partial<SubtaskCommentEntity>): Promise<SubtaskCommentEntity> {
    const id = data.id ?? generateUuid();
    const entity = this.repo.create({ ...data, id });
    return this.repo.save(entity);
  }

  async updateBody(id: string, body: string): Promise<void> {
    await this.repo.update(id, { body });
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete(id);
  }

  async deleteByParentId(parentId: string): Promise<void> {
    await this.repo.delete({ parentId });
  }

  /** Re-point note threads when a checklist item moves to another task. */
  async reassignTaskId(subtaskId: string, fromTaskId: string, toTaskId: string): Promise<void> {
    await this.repo.update(
      { subtaskId, taskId: fromTaskId },
      { taskId: toTaskId },
    );
  }
}
