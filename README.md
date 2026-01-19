# Production-Ready In-App Notification System

A scalable, real-time notification system built with NestJS, featuring SSE (Server-Sent Events) for push notifications, polling fallback, and Redis Pub/Sub for multi-server deployments.

## Features

- 🔔 **Real-time Push Notifications** via Server-Sent Events (SSE)
- 🔄 **Polling Fallback** for environments where SSE is not available
- 🚀 **Scalable Architecture** using Redis Pub/Sub for multi-server deployments
- 💾 **Database Persistence** with PostgreSQL and TypeORM
- 🔐 **JWT Authentication** for secure, user-specific notifications
- 📊 **Cursor-based Pagination** using `lastNotificationId`
- ✅ **Read/Unread Status** tracking
- 🎯 **User-specific** notification delivery
- 🧹 **Cleanup Tasks** for old notifications
- 🎨 **Production-ready** with proper error handling, logging, and validation

## Architecture

```
┌─────────────┐         ┌──────────────┐         ┌──────────────┐
│   Client 1  │◄────SSE─┤              │         │              │
└─────────────┘         │   Server 1   │◄────────┤    Redis     │
                        │              │  Pub/Sub │              │
┌─────────────┐         └──────────────┘         └──────────────┘
│   Client 2  │                ▲                         ▲
└─────────────┘                │                         │
      │                        │                         │
      │                  ┌──────────────┐                │
      └──────Polling────►│              │                │
                        │   Server 2   │─────────────────┘
┌─────────────┐         │              │
│   Client 3  │◄────SSE─┤              │
└─────────────┘         └──────────────┘
                              │
                              ▼
                        ┌──────────────┐
                        │  PostgreSQL  │
                        └──────────────┘
```

## Tech Stack

- **Backend Framework**: NestJS
- **Database**: PostgreSQL with TypeORM
- **Cache/Pub-Sub**: Redis with ioredis
- **Authentication**: JWT with Passport
- **Validation**: class-validator, class-transformer
- **Real-time**: Server-Sent Events (SSE)

## Prerequisites

- Node.js >= 18.x
- PostgreSQL >= 13.x
- Redis >= 6.x

## Installation

1. **Clone and install dependencies**:

```bash
npm install
```

2. **Configure environment variables**:

```bash
cp .env.example .env
```

Edit `.env` with your configuration:

```env
# Application
PORT=3000
NODE_ENV=development

# Database
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_NAME=notification_db

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0

# JWT
JWT_SECRET=your-secret-key-change-in-production
JWT_EXPIRES_IN=7d

# CORS
CORS_ORIGIN=http://localhost:3000
```

3. **Setup Database and Run Migrations**:

```bash
# Create database
createdb notification_db

# Run migrations to create tables and indexes
npm run migration:run
```

**Note**: This project uses TypeORM migrations for database schema management. Never use `synchronize: true` in production. See [MIGRATIONS.md](./MIGRATIONS.md) for detailed migration guide.

Available migration commands:

- `npm run migration:generate -- src/migrations/MigrationName` - Generate migration from entity changes
- `npm run migration:create -- src/migrations/MigrationName` - Create empty migration
- `npm run migration:run` - Run pending migrations
- `npm run migration:revert` - Rollback last migration
- `npm run migration:show` - Show migration status

4. **Start Redis**:

```bash
# Using Docker
docker run -d -p 6379:6379 redis:alpine

# Or using local Redis
redis-server
```

## Running the Application

### Development

```bash
npm run start:dev
```

### Production

```bash
npm run build
npm run start:prod
```

The API will be available at `http://localhost:3000/api`

## API Documentation

The project includes comprehensive **Swagger/OpenAPI documentation** for all endpoints.

**Access the interactive API documentation:**

- **Swagger UI**: `http://localhost:3000/api/docs`
- Explore all endpoints, request/response schemas, and test the API directly from your browser

### Key Features:

- 🔐 Built-in authentication (click "Authorize" and enter your JWT token)
- 📝 Request/response examples for all endpoints
- 🧪 Interactive API testing
- 📊 Complete schema definitions
- 🏷️ Organized by tags (auth, notifications)

## API Endpoints

### Authentication

#### Register

```http
POST /api/auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "password123",
  "name": "John Doe"
}
```

#### Login

```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "password123"
}
```

Response:

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "name": "John Doe"
  }
}
```

### Notifications

All notification endpoints require authentication via `Authorization: Bearer <token>` header.

#### Stream Notifications (SSE)

```http
GET /api/notifications/stream
Authorization: Bearer <token>
```

This establishes a persistent SSE connection that will push notifications in real-time.

Event types:

- `connected`: Initial connection confirmation
- `new_notification`: New notification received
- `notifications_read`: Notifications marked as read
- `all_notifications_read`: All notifications marked as read
- `heartbeat`: Keep-alive ping (every 30s)

#### Get Notifications (Polling)

```http
GET /api/notifications?limit=20&lastNotificationId=<uuid>&unreadOnly=false
Authorization: Bearer <token>
```

Query Parameters:

- `limit` (optional): Number of notifications to fetch (default: 20, max: 100)
- `lastNotificationId` (optional): For cursor-based pagination
- `unreadOnly` (optional): Filter only unread notifications

Response:

```json
{
  "notifications": [...],
  "unreadCount": 5,
  "hasMore": true,
  "lastNotificationId": "uuid-of-last-notification"
}
```

#### Get Unread Count

```http
GET /api/notifications/unread/count
Authorization: Bearer <token>
```

#### Mark Notifications as Read

```http
POST /api/notifications/read
Authorization: Bearer <token>
Content-Type: application/json

{
  "notificationIds": ["uuid1", "uuid2"]
}
```

#### Mark All as Read

```http
POST /api/notifications/read/all
Authorization: Bearer <token>
```

#### Delete Notification

```http
DELETE /api/notifications/:id
Authorization: Bearer <token>
```

#### Create Notification (Admin/Testing)

```http
POST /api/notifications
Authorization: Bearer <token>
Content-Type: application/json

{
  "userId": "user-uuid",
  "title": "New Message",
  "message": "You have a new message from John",
  "type": "info",
  "metadata": {
    "key": "value"
  }
}
```

Notification types: `info`, `success`, `warning`, `error`

## Frontend Integration

### Using SSE (Recommended)

```javascript
const token = 'your-jwt-token';
const eventSource = new EventSource(
  `http://localhost:3000/api/notifications/stream?token=${token}`,
);

eventSource.addEventListener('new_notification', (event) => {
  const notification = JSON.parse(event.data);
  console.log('New notification:', notification);
  // Update UI
});

eventSource.addEventListener('heartbeat', (event) => {
  console.log('Connection alive');
});

eventSource.onerror = (error) => {
  console.error('SSE Error:', error);
  // Fall back to polling
  startPolling();
};
```

### Using Polling (Fallback)

```javascript
let lastNotificationId = null;

async function pollNotifications() {
  const url = new URL('http://localhost:3000/api/notifications');
  if (lastNotificationId) {
    url.searchParams.set('lastNotificationId', lastNotificationId);
  }
  url.searchParams.set('limit', '20');

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const data = await response.json();

  // Update UI with new notifications
  updateNotifications(data.notifications);
  lastNotificationId = data.lastNotificationId;

  // Update unread count badge
  updateUnreadBadge(data.unreadCount);
}

// Poll every 10 seconds
setInterval(pollNotifications, 10000);
```

### Demo Client

Open `client/index.html` in your browser for a fully functional demo client with:

- SSE real-time updates
- Polling fallback
- Authentication
- Notification management
- Visual feedback

## Database Schema

### Users Table

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR UNIQUE NOT NULL,
  password VARCHAR NOT NULL,
  name VARCHAR NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

### Notifications Table

```sql
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR NOT NULL,
  message TEXT NOT NULL,
  type VARCHAR DEFAULT 'info',
  is_read BOOLEAN DEFAULT false,
  read_at TIMESTAMP NULL,
  metadata JSONB NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_notifications_user_created ON notifications(user_id, created_at);
CREATE INDEX idx_notifications_user_read ON notifications(user_id, is_read, created_at);
```

## Multi-Server Deployment

The system uses Redis Pub/Sub to synchronize notifications across multiple server instances:

1. When a notification is created on Server 1, it's saved to the database
2. Server 1 publishes the notification to Redis channel `notification:user:<userId>`
3. All servers subscribed to that channel receive the message
4. Each server pushes the notification to its connected SSE clients for that user

This ensures that users receive notifications in real-time regardless of which server they're connected to.

### Docker Compose Example

```bash
# Start all services
docker-compose up -d

# View logs
docker-compose logs -f app

# Stop services
docker-compose down
```

## Production Best Practices

### Security

- ✅ JWT authentication on all endpoints
- ✅ User-specific notification access (can't read other users' notifications)
- ✅ Input validation using class-validator
- ✅ SQL injection protection via TypeORM parameterized queries
- ✅ CORS configuration
- ⚠️ Use HTTPS in production
- ⚠️ Set strong JWT secret
- ⚠️ Implement rate limiting

### Scalability

- ✅ Redis Pub/Sub for horizontal scaling
- ✅ Cursor-based pagination for large datasets
- ✅ Database indexes on frequently queried columns
- ✅ Connection pooling
- ⚠️ Consider implementing caching for read-heavy operations
- ⚠️ Set up load balancer for multiple instances

### Reliability

- ✅ Automatic SSE reconnection with fallback to polling
- ✅ Heartbeat mechanism to detect stale connections
- ✅ Redis retry strategy
- ✅ Comprehensive error handling
- ✅ Structured logging
- ⚠️ Implement health check endpoints
- ⚠️ Set up monitoring and alerting

### Maintenance

- ✅ Cleanup task for old read notifications
- ⚠️ Set up scheduled jobs (e.g., using @nestjs/schedule)
- ⚠️ Database backups
- ⚠️ Log aggregation

## Testing

```bash
# Unit tests
npm run test

# E2E tests
npm run test:e2e

# Test coverage
npm run test:cov
```

## Monitoring

Key metrics to monitor:

- Active SSE connections per server
- Notification creation rate
- Notification delivery latency
- Redis connection health
- Database connection pool
- Failed notification deliveries

## Cleanup Task

To clean up old read notifications (recommended to run daily):

```typescript
// In a scheduled job
await notificationService.deleteOldNotifications(30); // Delete notifications older than 30 days
```

## Troubleshooting

### SSE not working

- Check CORS configuration
- Verify authentication token is valid
- Check browser console for errors
- Ensure reverse proxy (nginx) has proper SSE configuration:
  ```nginx
  proxy_set_header Connection '';
  proxy_http_version 1.1;
  chunked_transfer_encoding off;
  proxy_buffering off;
  proxy_cache off;
  ```

### Notifications not syncing across servers

- Verify Redis connection
- Check Redis logs for pub/sub messages
- Ensure all servers use the same Redis instance

### High memory usage

- Limit SSE connection lifetime
- Implement connection limits per user
- Clear old notifications regularly

## License

UNLICENSED
