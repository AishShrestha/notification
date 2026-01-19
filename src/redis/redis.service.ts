import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private publishClient: Redis;
  private subscribeClient: Redis;
  private readonly subscribers = new Map<
    string,
    Set<(message: string) => void>
  >();

  constructor(private configService: ConfigService) {}

  async onModuleInit() {
    const redisConfig = {
      host: this.configService.get<string>('redis.host'),
      port: this.configService.get<number>('redis.port'),
      password: this.configService.get<string>('redis.password'),
      db: this.configService.get<number>('redis.db'),
      retryStrategy: (times: number) => {
        const delay = Math.min(times * 50, 2000);
        return delay;
      },
      maxRetriesPerRequest: 3,
    };

    this.publishClient = new Redis(redisConfig);
    this.subscribeClient = new Redis(redisConfig);

    this.publishClient.on('error', (err) => {
      this.logger.error('Redis Publisher Error:', err);
    });

    this.subscribeClient.on('error', (err) => {
      this.logger.error('Redis Subscriber Error:', err);
    });

    this.publishClient.on('connect', () => {
      this.logger.log('Redis Publisher connected');
    });

    this.subscribeClient.on('connect', () => {
      this.logger.log('Redis Subscriber connected');
    });

    // Handle incoming messages
    this.subscribeClient.on('message', (channel: string, message: string) => {
      const callbacks = this.subscribers.get(channel);
      if (callbacks) {
        callbacks.forEach((callback) => {
          try {
            callback(message);
          } catch (error) {
            this.logger.error(
              `Error in subscriber callback for channel ${channel}:`,
              error,
            );
          }
        });
      }
    });
  }

  async onModuleDestroy() {
    await this.publishClient.quit();
    await this.subscribeClient.quit();
    this.logger.log('Redis connections closed');
  }

  /**
   * Publish a message to a channel
   */
  async publish(channel: string, message: any): Promise<void> {
    try {
      const serialized =
        typeof message === 'string' ? message : JSON.stringify(message);
      await this.publishClient.publish(channel, serialized);
      this.logger.debug(`Published message to channel: ${channel}`);
    } catch (error) {
      this.logger.error(`Failed to publish to channel ${channel}:`, error);
      throw error;
    }
  }

  /**
   * Subscribe to a channel with a callback
   */
  async subscribe(
    channel: string,
    callback: (message: string) => void,
  ): Promise<void> {
    try {
      if (!this.subscribers.has(channel)) {
        this.subscribers.set(channel, new Set());
        await this.subscribeClient.subscribe(channel);
        this.logger.log(`Subscribed to channel: ${channel}`);
      }

      this.subscribers.get(channel)!.add(callback);
    } catch (error) {
      this.logger.error(`Failed to subscribe to channel ${channel}:`, error);
      throw error;
    }
  }

  /**
   * Unsubscribe from a channel
   */
  async unsubscribe(
    channel: string,
    callback?: (message: string) => void,
  ): Promise<void> {
    try {
      const callbacks = this.subscribers.get(channel);
      if (!callbacks) return;

      if (callback) {
        callbacks.delete(callback);
        if (callbacks.size === 0) {
          await this.subscribeClient.unsubscribe(channel);
          this.subscribers.delete(channel);
          this.logger.log(`Unsubscribed from channel: ${channel}`);
        }
      } else {
        await this.subscribeClient.unsubscribe(channel);
        this.subscribers.delete(channel);
        this.logger.log(`Unsubscribed all callbacks from channel: ${channel}`);
      }
    } catch (error) {
      this.logger.error(
        `Failed to unsubscribe from channel ${channel}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Get the publish client for direct operations
   */
  getPublishClient(): Redis {
    return this.publishClient;
  }
}
