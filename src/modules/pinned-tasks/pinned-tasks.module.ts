import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { ProjectsModule } from '../projects/projects.module';
import { TasksModule } from '../tasks/tasks.module';
import { PinnedTaskEntity } from './entities/pinned-task.entity';
import { PinnedTasksController } from './pinned-tasks.controller';
import { PinnedTasksService } from './pinned-tasks.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([PinnedTaskEntity]),
    forwardRef(() => AuthModule),
    forwardRef(() => OrganizationsModule),
    forwardRef(() => ProjectsModule),
    forwardRef(() => TasksModule),
  ],
  controllers: [PinnedTasksController],
  providers: [PinnedTasksService],
})
export class PinnedTasksModule {}
