import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PIN_COLORS, PinColor } from '../entities/pinned-task.entity';

/** Body for both pinning a task and editing an existing pin. */
export class PinnedTaskDto {
  @IsOptional()
  @IsString()
  @MaxLength(280)
  note?: string;

  @IsOptional()
  @IsIn(PIN_COLORS)
  color?: PinColor;
}

export class ReorderPinnedTasksDto {
  @IsUUID()
  projectId!: string;

  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  taskIds!: string[];
}
