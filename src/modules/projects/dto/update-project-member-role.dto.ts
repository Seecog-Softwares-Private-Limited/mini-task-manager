import { IsString, IsIn } from 'class-validator';

export class UpdateProjectMemberRoleDto {
  @IsString()
  @IsIn(['ADMIN', 'CONTRIBUTOR', 'VIEWER'])
  role!: string;
}
