import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { TasksService } from './tasks.service';
import { NotificationModule } from '../notifications/notification.module';

@Module({
  imports: [ScheduleModule.forRoot(), NotificationModule],
  providers: [TasksService],
})
export class TasksModule {}
