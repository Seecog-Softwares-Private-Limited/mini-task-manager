import { IsInt, Min } from 'class-validator';

export class CheckUploadDto {
  @IsInt()
  @Min(1)
  fileSize!: number;
}
