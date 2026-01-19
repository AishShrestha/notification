# Quick Reference: NPM Scripts

## Development

```bash
# Start in development mode (with hot reload)
npm run start:dev

# Start in debug mode
npm run start:debug

# Format code
npm run format

# Lint code
npm run lint
```

## Production

```bash
# Build for production
npm run build

# Start production server
npm run start:prod
```

## Database Migrations

```bash
# Generate migration from entity changes
npm run migration:generate -- src/migrations/MigrationName

# Create empty migration file
npm run migration:create -- src/migrations/MigrationName

# Run all pending migrations
npm run migration:run

# Revert last migration
npm run migration:revert

# Show migration status
npm run migration:show

# Drop all tables (DANGEROUS - dev only)
npm run schema:drop

# Sync schema with entities (DANGEROUS - dev only)
npm run schema:sync
```

## Testing

```bash
# Run all tests
npm run test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage
npm run test:cov

# Run e2e tests
npm run test:e2e

# Debug tests
npm run test:debug
```

## Common Workflows

### First Time Setup

```bash
npm install
cp .env.example .env
# Edit .env with your config
createdb notification_db
npm run migration:run
npm run start:dev
```

### After Pulling Changes

```bash
npm install  # If package.json changed
npm run migration:run  # If new migrations exist
npm run start:dev
```

### Making Schema Changes

```bash
# 1. Edit entity file (e.g., src/entities/user.entity.ts)
# 2. Generate migration
npm run migration:generate -- src/migrations/DescriptiveName
# 3. Review generated migration file
# 4. Run migration
npm run migration:run
# 5. Test changes
npm run start:dev
```

### Deploying to Production

```bash
npm run build
npm run migration:run
npm run start:prod
```

### Rolling Back

```bash
npm run migration:revert  # Rollback once
npm run migration:revert  # Rollback again if needed
```
