import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProjectsService } from '../projects/projects.service';
import { TasksService } from '../tasks/tasks.service';
import { taskOrSubtaskAssignedTo } from '../tasks/utils/task-assignee.util';
import { PinnedTaskDto } from './dto/pinned-task.dto';
import { PinnedTaskEntity } from './entities/pinned-task.entity';

export const MAX_PINS_PER_PROJECT = 6;

export interface PinActor {
  organizationId: string;
  userId: string;
  orgRole?: string | null;
}

@Injectable()
export class PinnedTasksService {
  constructor(
    @InjectRepository(PinnedTaskEntity)
    private readonly pins: Repository<PinnedTaskEntity>,
    private readonly tasksService: TasksService,
    private readonly projectsService: ProjectsService,
  ) {}

  async list(actor: PinActor, projectId: string) {
    return (await this.findVisible(actor, projectId)).map((pin) => this.toResponse(pin));
  }

  /** Idempotent: pinning an already-pinned task keeps its place and only applies the given fields. */
  async pin(actor: PinActor, taskId: string, dto: PinnedTaskDto) {
    const task = await this.tasksService.findByIdInOrganization(taskId, actor.organizationId);
    if (!task) throw new NotFoundException('Task not found');
    await this.tasksService.assertUserCanViewTask(
      task,
      actor.organizationId,
      actor.userId,
      actor.orgRole,
    );

    const existing = await this.pins.findOneBy({ userId: actor.userId, taskId });
    const others = (await this.findVisible(actor, task.projectId)).filter(
      (pin) => pin.taskId !== taskId,
    );
    if (others.filter((pin) => !this.isDone(pin)).length >= MAX_PINS_PER_PROJECT) {
      throw new BadRequestException(
        `You can pin up to ${MAX_PINS_PER_PROJECT} tasks per project. Unpin one first.`,
      );
    }
    const position = Math.max(-1, ...others.map((pin) => pin.position)) + 1;
    const pin = existing ?? this.pins.create({ userId: actor.userId, taskId, note: '', color: 'yellow', position });
    if (dto.note !== undefined) pin.note = dto.note;
    if (dto.color !== undefined) pin.color = dto.color;
    await this.pins.save(pin);
    return this.toResponse(pin);
  }

  async update(actor: PinActor, taskId: string, dto: PinnedTaskDto) {
    const pin = await this.pins.findOneBy({
      userId: actor.userId,
      taskId,
      task: { organizationId: actor.organizationId },
    });
    if (!pin) throw new NotFoundException('Task is not pinned');
    if (dto.note !== undefined) pin.note = dto.note;
    if (dto.color !== undefined) pin.color = dto.color;
    await this.pins.save(pin);
    return this.toResponse(pin);
  }

  async unpin(actor: PinActor, taskId: string): Promise<void> {
    await this.pins.delete({ userId: actor.userId, taskId });
  }

  /** Ids that aren't pinned are ignored; pins left out of `taskIds` go last, keeping their order. */
  async reorder(actor: PinActor, projectId: string, taskIds: string[]) {
    const pins = await this.findVisible(actor, projectId);
    const rank = new Map(taskIds.map((id, index) => [id.toLowerCase(), index]));
    const rankOf = (pin: PinnedTaskEntity) => rank.get(pin.taskId) ?? taskIds.length;
    pins.sort((a, b) => rankOf(a) - rankOf(b));
    await Promise.all(
      pins.map((pin, position) => {
        pin.position = position;
        return this.pins.update({ userId: actor.userId, taskId: pin.taskId }, { position });
      }),
    );
    return pins.map((pin) => this.toResponse(pin));
  }

  /**
   * The user's pins on tasks they can still see. Pins on finished tasks are
   * included: the board hides them and they don't use up the limit, but
   * reopening the task brings its note back.
   */
  private async findVisible(actor: PinActor, projectId: string): Promise<PinnedTaskEntity[]> {
    const scope = await this.projectsService.getTaskVisibilityScope(
      actor.organizationId,
      projectId,
      actor.userId,
      actor.orgRole,
    );
    if (!scope.hasAccess) return [];
    const pins = await this.pins.find({
      where: { userId: actor.userId, task: { projectId, organizationId: actor.organizationId } },
      relations: { task: { status: true } },
      order: { position: 'ASC', createdAt: 'ASC' },
    });
    return pins.filter(
      ({ task }) => task && (scope.fullVisibility || taskOrSubtaskAssignedTo(task, actor.userId)),
    );
  }

  private isDone({ task }: PinnedTaskEntity): boolean {
    const status = task?.status;
    return status?.type?.toUpperCase() === 'DONE' || status?.name?.trim().toLowerCase() === 'done';
  }

  private toResponse(pin: PinnedTaskEntity) {
    return { taskId: pin.taskId, note: pin.note, color: pin.color, position: pin.position };
  }
}
