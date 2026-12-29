import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';

/** Matches the subtask description limit on create/patch task. */
export const EDIT_TEXT_MAX_LENGTH = 10000;

export class EditTextRequestDto {
  /** Current description. May be empty when the user asks for a first draft. */
  @IsString()
  @MaxLength(EDIT_TEXT_MAX_LENGTH)
  text!: string;

  @IsIn(['html', 'plain'])
  format!: 'html' | 'plain';

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  instruction!: string;
}

export class EditTextResponseDto {
  text!: string;
}
