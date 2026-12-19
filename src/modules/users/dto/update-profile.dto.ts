import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const CHECKLIST_FONT_FAMILIES = ['default', 'serif', 'mono', 'rounded'] as const;
const CHECKLIST_FONT_SIZES = ['sm', 'md', 'lg', 'xl'] as const;

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Name cannot be empty' })
  @MaxLength(120, { message: 'Name must be at most 120 characters' })
  fullName?: string;

  @IsOptional()
  @IsIn(CHECKLIST_FONT_FAMILIES)
  checklistFontFamily?: string;

  @IsOptional()
  @IsIn(CHECKLIST_FONT_SIZES)
  checklistFontSize?: string;
}
