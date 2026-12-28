import { IsString, MinLength } from 'class-validator';

export class GoogleTokenDto {
  @IsString()
  @MinLength(20, { message: 'idToken looks invalid' })
  idToken!: string;
}
