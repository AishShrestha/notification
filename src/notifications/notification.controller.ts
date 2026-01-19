import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  Sse,
  UseGuards,
  Logger,
  HttpCode,
  HttpStatus,
  Res,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiBody,
  ApiQuery,
} from '@nestjs/swagger';
import type { Response, Request } from 'express';
import { Observable, interval, fromEvent } from 'rxjs';
import { map, takeUntil, startWith } from 'rxjs/operators';
import { NotificationService } from './notification.service';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { MarkReadDto } from './dto/mark-read.dto';
import { NotificationQueryDto } from './dto/notification-query.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ConfigService } from '@nestjs/config';

interface MessageEvent {
  data: string | object;
  type?: string;
  id?: string;
  retry?: number;
}

@ApiTags('notifications')
@ApiBearerAuth('JWT-auth')
@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationController {
  private readonly logger = new Logger(NotificationController.name);

  constructor(
    private readonly notificationService: NotificationService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * SSE endpoint for real-time notifications
   */
  @Sse('stream')
  @ApiOperation({
    summary: 'Stream notifications via Server-Sent Events (SSE)',
    description:
      'Establishes a persistent SSE connection for real-time notification delivery. Includes heartbeat every 30 seconds.',
  })
  @ApiResponse({
    status: 200,
    description: 'SSE connection established',
    content: {
      'text/event-stream': {
        schema: {
          type: 'string',
          example:
            'event: new_notification\\ndata: {"id":"123","title":"New Message","message":"You have a message"}\\n\\n',
        },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async streamNotifications(
    @CurrentUser('userId') userId: string,
    @Req() req: Request,
  ): Promise<Observable<MessageEvent>> {
    this.logger.log(`SSE connection established for user: ${userId}`);

    const heartbeatInterval = this.configService.get<number>(
      'sse.heartbeatInterval',
      30000,
    );

    return new Observable<MessageEvent>((subscriber) => {
      // Send initial connection confirmation
      subscriber.next({
        type: 'connected',
        data: {
          message: 'Connected to notification stream',
          timestamp: new Date().toISOString(),
        },
      });

      // Notification callback for Redis messages
      const notificationCallback = (message: any) => {
        try {
          subscriber.next({
            type: message.event,
            data: message.data,
            id: message.data?.id || Date.now().toString(),
          });
        } catch (error) {
          this.logger.error(
            `Error sending notification to user ${userId}:`,
            error,
          );
        }
      };

      // Subscribe to user's notification channel
      this.notificationService
        .subscribeToUserNotifications(userId, notificationCallback)
        .then(() => {
          this.logger.log(`Subscribed to notifications for user: ${userId}`);
        })
        .catch((error) => {
          this.logger.error(
            `Failed to subscribe to notifications for user ${userId}:`,
            error,
          );
          subscriber.error(error);
        });

      // Send periodic heartbeats to keep connection alive
      const heartbeat = interval(heartbeatInterval)
        .pipe(
          map(() => ({
            type: 'heartbeat',
            data: { timestamp: new Date().toISOString() },
          })),
        )
        .subscribe((event) => subscriber.next(event));

      // Handle client disconnect
      const closeEvent$ = fromEvent(req, 'close');
      closeEvent$.subscribe(() => {
        this.logger.log(`SSE connection closed for user: ${userId}`);
        heartbeat.unsubscribe();
        this.notificationService
          .unsubscribeFromUserNotifications(userId, notificationCallback)
          .catch((error) => {
            this.logger.error(`Error unsubscribing user ${userId}:`, error);
          });
        subscriber.complete();
      });

      // Cleanup on unsubscribe
      return () => {
        heartbeat.unsubscribe();
        this.notificationService
          .unsubscribeFromUserNotifications(userId, notificationCallback)
          .catch((error) => {
            this.logger.error(
              `Error during cleanup for user ${userId}:`,
              error,
            );
          });
      };
    });
  }

  /**
   * Polling endpoint - Get user notifications with pagination
   */
  @Get()
  @ApiOperation({
    summary: 'Get user notifications (Polling)',
    description:
      'Fetch user notifications with cursor-based pagination. Use this as a fallback when SSE is not available.',
  })
  @ApiQuery({ type: NotificationQueryDto })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved notifications',
    schema: {
      example: {
        notifications: [
          {
            id: '123e4567-e89b-12d3-a456-426614174000',
            userId: '987fcdeb-51a2-43f7-b890-123456789abc',
            title: 'New Message',
            message: 'You have a new message',
            type: 'info',
            isRead: false,
            readAt: null,
            metadata: { source: 'system' },
            createdAt: '2026-01-19T10:30:00Z',
            updatedAt: '2026-01-19T10:30:00Z',
          },
        ],
        unreadCount: 5,
        hasMore: true,
        lastNotificationId: '123e4567-e89b-12d3-a456-426614174000',
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getNotifications(
    @CurrentUser('userId') userId: string,
    @Query() query: NotificationQueryDto,
  ) {
    const notifications = await this.notificationService.findByUserId(
      userId,
      query,
    );
    const unreadCount = await this.notificationService.getUnreadCount(userId);

    return {
      notifications,
      unreadCount,
      hasMore: notifications.length === query.limit,
      lastNotificationId:
        notifications.length > 0
          ? notifications[notifications.length - 1].id
          : null,
    };
  }

  /**
   * Get unread notification count
   */
  @Get('unread/count')
  @ApiOperation({
    summary: 'Get unread notification count',
    description:
      'Returns the total number of unread notifications for the authenticated user.',
  })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved unread count',
    schema: {
      example: { count: 5 },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getUnreadCount(@CurrentUser('userId') userId: string) {
    const count = await this.notificationService.getUnreadCount(userId);
    return { count };
  }

  /**
   * Mark notifications as read
   */
  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Mark notifications as read',
    description: 'Mark specific notifications as read using their IDs.',
  })
  @ApiBody({ type: MarkReadDto })
  @ApiResponse({ status: 204, description: 'Notifications marked as read' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  async markAsRead(
    @CurrentUser('userId') userId: string,
    @Body() markReadDto: MarkReadDto,
  ) {
    await this.notificationService.markAsRead(
      userId,
      markReadDto.notificationIds,
    );
  }

  /**
   * Mark all notifications as read
   */
  @Post('read/all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Mark all notifications as read',
    description:
      'Mark all unread notifications as read for the authenticated user.',
  })
  @ApiResponse({ status: 204, description: 'All notifications marked as read' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async markAllAsRead(@CurrentUser('userId') userId: string) {
    await this.notificationService.markAllAsRead(userId);
  }

  /**
   * Delete a notification
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a notification',
    description: 'Permanently delete a notification by its ID.',
  })
  @ApiParam({
    name: 'id',
    description: 'Notification ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 204,
    description: 'Notification deleted successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Notification not found' })
  async deleteNotification(
    @CurrentUser('userId') userId: string,
    @Param('id') notificationId: string,
  ) {
    await this.notificationService.delete(userId, notificationId);
  }

  /**
   * Create notification (for testing/admin purposes)
   */
  @Post()
  @ApiOperation({
    summary: 'Create a notification (Admin/Testing)',
    description:
      'Manually create a notification for testing or admin purposes.',
  })
  @ApiBody({ type: CreateNotificationDto })
  @ApiResponse({
    status: 201,
    description: 'Notification created successfully',
    schema: {
      example: {
        id: '123e4567-e89b-12d3-a456-426614174000',
        userId: '987fcdeb-51a2-43f7-b890-123456789abc',
        title: 'New Message',
        message: 'You have a new message',
        type: 'info',
        isRead: false,
        readAt: null,
        metadata: { source: 'system' },
        createdAt: '2026-01-19T10:30:00Z',
        updatedAt: '2026-01-19T10:30:00Z',
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  async createNotification(
    @Body() createNotificationDto: CreateNotificationDto,
  ) {
    return await this.notificationService.create(createNotificationDto);
  }
}
