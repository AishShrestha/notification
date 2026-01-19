import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { NotificationService } from '../notifications/notification.service';

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(private readonly notificationService: NotificationService) {}

  /**
   * Clean up old read notifications daily at 2 AM
   */
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async handleNotificationCleanup() {
    this.logger.log('Starting notification cleanup task...');

    try {
      const deletedCount =
        await this.notificationService.deleteOldNotifications(30);
      this.logger.log(
        `Notification cleanup completed. Deleted ${deletedCount} old notifications.`,
      );
    } catch (error) {
      this.logger.error('Notification cleanup failed:', error);
    }
  }

  /**
   * Log active connections every hour (for monitoring)
   */
  @Cron(CronExpression.EVERY_HOUR)
  async logSystemHealth() {
    this.logger.log('System health check - Running');
    // Add more health checks as needed
  }
}
