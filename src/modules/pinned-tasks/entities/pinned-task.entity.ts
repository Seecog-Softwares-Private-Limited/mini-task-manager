import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { BaseEntity, uuidBinaryTransformer } from '../../../common/base.entity';
import { TaskEntity } from '../../tasks/entities/task.entity';

export const PIN_COLORS = ['yellow', 'pink', 'blue', 'green'] as const;
export type PinColor = (typeof PIN_COLORS)[number];

/** A task one user has pinned to the top of their own board. Private to that user. */
@Entity('pinned_tasks')
export class PinnedTaskEntity extends BaseEntity {
  @PrimaryColumn({ name: 'user_id', type: 'binary', length: 16, transformer: uuidBinaryTransformer })
  userId!: string;

  @PrimaryColumn({ name: 'task_id', type: 'binary', length: 16, transformer: uuidBinaryTransformer })
  taskId!: string;

  @Column({ type: 'varchar', length: 280, default: '' })
  note!: string;

  @Column({ type: 'varchar', length: 10, default: 'yellow' })
  color!: PinColor;

  @Column({ type: 'int', default: 0 })
  position!: number;

  @ManyToOne(() => TaskEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'task_id' })
  task?: TaskEntity;
}
