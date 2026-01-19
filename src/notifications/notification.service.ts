import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan, MoreThan } from 'typeorm';
import { Notification } from '../entities/notification.entity';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { NotificationQueryDto } from './dto/notification-query.dto';
import { RedisService } from '../redis/redis.service';
import { User } from 'src/entities/user.entity';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);
  private static readonly NOTIFICATION_CHANNEL_PREFIX = 'notification:user:';

  constructor(
    @InjectRepository(Notification)
    private notificationRepository: Repository<Notification>,
    @InjectRepository(User)
    private userRepository: Repository<User>,
    private redisService: RedisService,
  ) {}

  /**
   * Create a new notification and publish it via Redis
   */
  async create(
    createNotificationDto: CreateNotificationDto,
  ): Promise<Notification> {
    try {
      const user = this.userRepository.findOneBy({
        id: createNotificationDto.userId,
      });

      if (!user) {
        throw new NotFoundException(
          `User with ID ${createNotificationDto.userId} not found`,
        );
      }
      // Create notification in database
      const notification = this.notificationRepository.create(
        createNotificationDto,
      );

      const savedNotification =
        await this.notificationRepository.save(notification);

      // Publish to Redis for real-time delivery
      const channel = this.getUserChannel(createNotificationDto.userId);

      await this.redisService.publish(channel, {
        event: 'new_notification',
        data: savedNotification,
      });
      this.logger.log(
        `Notification created for user ${createNotificationDto.userId}: ${savedNotification.id}`,
      );

      return savedNotification;
    } catch (error) {
      this.logger.error('Failed to create notification:', error);
      throw error;
    }
  }

  /**
   * Bulk create notifications for multiple users
   */
  async createBulk(
    notifications: CreateNotificationDto[],
  ): Promise<Notification[]> {
    try {
      const createdNotifications = await this.notificationRepository.save(
        notifications.map((dto) => this.notificationRepository.create(dto)),
      );

      // Group by userId for efficient Redis publishing
      const notificationsByUser = createdNotifications.reduce(
        (acc, notification) => {
          if (!acc[notification.userId]) {
            acc[notification.userId] = [];
          }
          acc[notification.userId].push(notification);
          return acc;
        },
        {} as Record<string, Notification[]>,
      );

      // Publish to Redis for each user
      await Promise.all(
        Object.entries(notificationsByUser).map(([userId, userNotifications]) =>
          this.redisService.publish(this.getUserChannel(userId), {
            event: 'new_notifications',
            data: userNotifications,
          }),
        ),
      );

      this.logger.log(
        `Created ${createdNotifications.length} notifications for ${Object.keys(notificationsByUser).length} users`,
      );

      return createdNotifications;
    } catch (error) {
      this.logger.error('Failed to create bulk notifications:', error);
      throw error;
    }
  }

  /**
   * Get user notifications with pagination and filtering
   */
  async findByUserId(
    userId: string,
    query: NotificationQueryDto,
  ): Promise<Notification[]> {
    try {
      const queryBuilder = this.notificationRepository
        .createQueryBuilder('notification')
        .where('notification.userId = :userId', { userId })
        .orderBy('notification.createdAt', 'DESC')
        .limit(query.limit);

      // Filter by unread only
      if (query.unreadOnly) {
        queryBuilder.andWhere('notification.isRead = :isRead', {
          isRead: false,
        });
      }

      // Cursor-based pagination using lastNotificationId
      if (query.lastNotificationId) {
        const lastNotification = await this.notificationRepository.findOne({
          where: { id: query.lastNotificationId, userId },
        });

        if (lastNotification) {
          queryBuilder.andWhere('notification.createdAt < :lastCreatedAt', {
            lastCreatedAt: lastNotification.createdAt,
          });
        }
      }

      return await queryBuilder.getMany();
    } catch (error) {
      this.logger.error(
        `Failed to fetch notifications for user ${userId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Get unread notification count
   */
  async getUnreadCount(userId: string): Promise<number> {
    try {
      return await this.notificationRepository.count({
        where: { userId, isRead: false },
      });
    } catch (error) {
      this.logger.error(
        `Failed to get unread count for user ${userId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Mark notifications as read
   */
  async markAsRead(userId: string, notificationIds: string[]): Promise<void> {
    try {
      const result = await this.notificationRepository
        .createQueryBuilder()
        .update(Notification)
        .set({ isRead: true, readAt: new Date() })
        .where('id IN (:...notificationIds)', { notificationIds })
        .andWhere('userId = :userId', { userId })
        .andWhere('isRead = :isRead', { isRead: false })
        .execute();

      if (result.affected && result.affected > 0) {
        // Publish read status update via Redis
        await this.redisService.publish(this.getUserChannel(userId), {
          event: 'notifications_read',
          data: { notificationIds },
        });

        this.logger.log(
          `Marked ${result.affected} notifications as read for user ${userId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to mark notifications as read for user ${userId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Mark all notifications as read
   */
  async markAllAsRead(userId: string): Promise<void> {
    try {
      const result = await this.notificationRepository
        .createQueryBuilder()
        .update(Notification)
        .set({ isRead: true, readAt: new Date() })
        .where('userId = :userId', { userId })
        .andWhere('isRead = :isRead', { isRead: false })
        .execute();

      if (result.affected && result.affected > 0) {
        // Publish read status update via Redis
        await this.redisService.publish(this.getUserChannel(userId), {
          event: 'all_notifications_read',
          data: {},
        });

        this.logger.log(`Marked all notifications as read for user ${userId}`);
      }
    } catch (error) {
      this.logger.error(
        `Failed to mark all notifications as read for user ${userId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Delete a notification
   */
  async delete(userId: string, notificationId: string): Promise<void> {
    try {
      const result = await this.notificationRepository.delete({
        id: notificationId,
        userId,
      });

      if (result.affected === 0) {
        throw new NotFoundException(
          `Notification ${notificationId} not found or does not belong to user`,
        );
      }

      this.logger.log(
        `Deleted notification ${notificationId} for user ${userId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to delete notification ${notificationId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Delete old read notifications (cleanup task)
   */
  async deleteOldNotifications(daysOld: number = 30): Promise<number> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysOld);

      const result = await this.notificationRepository.delete({
        isRead: true,
        readAt: LessThan(cutoffDate),
      });

      this.logger.log(`Deleted ${result.affected} old notifications`);
      return result.affected || 0;
    } catch (error) {
      this.logger.error('Failed to delete old notifications:', error);
      throw error;
    }
  }

  /**
   * Get the Redis channel name for a user
   */
  private getUserChannel(userId: string): string {
    return `${NotificationService.NOTIFICATION_CHANNEL_PREFIX}${userId}`;
  }

  /**
   * Subscribe to user's notification channel
   */
  async subscribeToUserNotifications(
    userId: string,
    callback: (message: any) => void,
  ): Promise<void> {
    const channel = this.getUserChannel(userId);
    await this.redisService.subscribe(channel, (message: string) => {
      try {
        const parsedMessage = JSON.parse(message);
        callback(parsedMessage);
      } catch (error) {
        this.logger.error(
          `Failed to parse Redis message from channel ${channel}:`,
          error,
        );
      }
    });
  }

  /**
   * Unsubscribe from user's notification channel
   */
  async unsubscribeFromUserNotifications(
    userId: string,
    callback?: (message: any) => void,
  ): Promise<void> {
    const channel = this.getUserChannel(userId);
    await this.redisService.unsubscribe(channel, callback);
  }
}
