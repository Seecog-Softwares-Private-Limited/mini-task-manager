import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { C360Controller } from './c360.controller';
import { C360Service } from './c360.service';

/** Sign in with Corporate360 (Seecog's account hub) and its plan-change messages. Off unless C360_* is set. */
@Module({
  imports: [forwardRef(() => AuthModule)],
  controllers: [C360Controller],
  providers: [C360Service],
  exports: [C360Service],
})
export class C360Module {}
