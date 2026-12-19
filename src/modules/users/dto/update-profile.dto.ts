import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const CHECKLIST_FONT_SIZE_MIN = 10;
const CHECKLIST_FONT_SIZE_MAX = 28;

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Name cannot be empty' })
  @MaxLength(120, { message: 'Name must be at most 120 characters' })
  fullName?: string;

  /** Google Fonts family name (letters/digits/spaces only), or '' for the app default. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Za-z0-9 ]*$/, { message: 'checklistFontFamily has an invalid format' })
  checklistFontFamily?: string;

  /** Font size in pixels. */
  @IsOptional()
  @IsInt()
  @Min(CHECKLIST_FONT_SIZE_MIN)
  @Max(CHECKLIST_FONT_SIZE_MAX)
  checklistFontSize?: number;
}
