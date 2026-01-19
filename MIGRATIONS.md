# TypeORM Migrations Guide

This guide explains how to use TypeORM migrations in this project.

## Overview

Migrations are version control for your database schema. They allow you to:

- Track database schema changes over time
- Safely deploy schema changes to production
- Rollback changes if needed
- Keep development, staging, and production databases in sync

## Configuration Files

### 1. `src/data-source.ts`

- Used by the application at runtime
- Uses compiled JavaScript migrations from `dist/migrations/*.js`
- Loaded via `app.module.ts`

### 2. `migration-data-source.ts`

- Used by TypeORM CLI for running migrations
- Uses TypeScript migrations from `src/migrations/*.ts`
- Directly references entity files

## Available Commands

### Generate Migration (Recommended)

Automatically generates a migration by comparing your entities with the current database schema:

```bash
npm run migration:generate -- src/migrations/MigrationName
```

Example:

```bash
npm run migration:generate -- src/migrations/AddUserRole
```

This will create a file like `src/migrations/1737295200000-AddUserRole.ts` with `up` and `down` methods containing the necessary SQL.

### Create Empty Migration

Creates a blank migration file for manual SQL:

```bash
npm run migration:create -- src/migrations/MigrationName
```

Example:

```bash
npm run migration:create -- src/migrations/AddIndexes
```

### Run Migrations

Execute all pending migrations:

```bash
npm run migration:run
```

This will:

1. Check for pending migrations
2. Execute them in order
3. Track them in the `migrations` table

### Revert Last Migration

Rollback the most recently executed migration:

```bash
npm run migration:revert
```

You can run this multiple times to revert multiple migrations.

### Show Migration Status

Display all migrations and their status:

```bash
npm run migration:show
```

Output example:

```
 [X] InitialSchema1737295200000
 [ ] AddUserRole1737295300000
```

- `[X]` = executed
- `[ ]` = pending

### Drop All Tables (DANGEROUS)

**Warning**: This will drop all tables in the database!

```bash
npm run schema:drop
```

Use this only in development when you want to start fresh.

### Sync Schema (DANGEROUS)

**Warning**: This synchronizes the database schema with entities, potentially causing data loss!

```bash
npm run schema:sync
```

Never use this in production! It's similar to `synchronize: true`.

## Workflow

### Development Workflow

1. **Make changes to entities** (e.g., add a new column):

   ```typescript
   // src/entities/user.entity.ts
   @Column({ nullable: true })
   phoneNumber: string;
   ```

2. **Generate migration**:

   ```bash
   npm run migration:generate -- src/migrations/AddUserPhoneNumber
   ```

3. **Review the generated migration**:

   ```typescript
   // src/migrations/1737295400000-AddUserPhoneNumber.ts
   public async up(queryRunner: QueryRunner): Promise<void> {
     await queryRunner.query(`
       ALTER TABLE "users"
       ADD "phone_number" character varying
     `);
   }
   ```

4. **Run the migration**:

   ```bash
   npm run migration:run
   ```

5. **Test your changes** in the application

6. **Commit both entity and migration files** to version control

### Production Deployment Workflow

1. **Deploy code** with new migrations

2. **Run migrations** before starting the application:

   ```bash
   npm run migration:run
   ```

3. **Start the application**:

   ```bash
   npm run start:prod
   ```

4. **If something goes wrong**, rollback:
   ```bash
   npm run migration:revert
   ```

## Best Practices

### 1. Never Edit Executed Migrations

Once a migration has been run in production, never modify it. Create a new migration instead.

❌ **Wrong**:

```typescript
// Modifying existing migration
public async up(queryRunner: QueryRunner): Promise<void> {
  await queryRunner.query(`ALTER TABLE "users" ADD "email" varchar`);
  await queryRunner.query(`ALTER TABLE "users" ADD "phone" varchar`); // Added later
}
```

✅ **Correct**:

```bash
# Create a new migration
npm run migration:create -- src/migrations/AddUserPhone
```

### 2. Always Test Rollback

Ensure your `down` method properly reverses the `up` method:

```typescript
public async up(queryRunner: QueryRunner): Promise<void> {
  await queryRunner.query(`ALTER TABLE "users" ADD "phone" varchar`);
}

public async down(queryRunner: QueryRunner): Promise<void> {
  await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "phone"`);
}
```

Test it:

```bash
npm run migration:run
npm run migration:revert
npm run migration:run  # Should work again
```

### 3. Use Transactions

TypeORM automatically wraps migrations in transactions. If any query fails, the entire migration is rolled back.

### 4. Handle Data Migrations Carefully

When adding NOT NULL columns or changing data types:

```typescript
public async up(queryRunner: QueryRunner): Promise<void> {
  // Step 1: Add column as nullable
  await queryRunner.query(`
    ALTER TABLE "users" ADD "status" varchar
  `);

  // Step 2: Set default values for existing rows
  await queryRunner.query(`
    UPDATE "users" SET "status" = 'active' WHERE "status" IS NULL
  `);

  // Step 3: Make it NOT NULL
  await queryRunner.query(`
    ALTER TABLE "users" ALTER COLUMN "status" SET NOT NULL
  `);
}
```

### 5. Keep Migrations Small

Create focused migrations that do one thing. This makes them easier to:

- Review
- Test
- Rollback
- Debug

### 6. Name Migrations Descriptively

Use clear, descriptive names:

✅ Good:

- `AddUserPhoneNumber`
- `CreateNotificationsTable`
- `AddIndexToUserEmail`
- `RemoveDeprecatedColumn`

❌ Bad:

- `Migration1`
- `Updates`
- `FixStuff`

### 7. Review Generated Migrations

Always review auto-generated migrations before running them. TypeORM might:

- Generate unnecessary changes
- Miss some optimizations
- Not handle data migrations

### 8. Use Migrations in CI/CD

Integrate migrations into your deployment pipeline:

```bash
# In your deployment script
npm run build
npm run migration:run
npm run start:prod
```

## Common Scenarios

### Adding a New Column

```bash
# 1. Add to entity
# 2. Generate migration
npm run migration:generate -- src/migrations/AddUserBio

# 3. Run migration
npm run migration:run
```

### Renaming a Column

```typescript
public async up(queryRunner: QueryRunner): Promise<void> {
  await queryRunner.renameColumn('users', 'old_name', 'new_name');
}

public async down(queryRunner: QueryRunner): Promise<void> {
  await queryRunner.renameColumn('users', 'new_name', 'old_name');
}
```

### Adding an Index

```typescript
public async up(queryRunner: QueryRunner): Promise<void> {
  await queryRunner.query(`
    CREATE INDEX "IDX_users_email" ON "users" ("email")
  `);
}

public async down(queryRunner: QueryRunner): Promise<void> {
  await queryRunner.query(`DROP INDEX "IDX_users_email"`);
}
```

### Creating a New Table

```bash
# Best practice: generate from entity
npm run migration:generate -- src/migrations/CreatePostsTable
```

## Troubleshooting

### Migration Already Exists

If you see "Migration already exists", check:

1. The migrations table in your database
2. The migrations directory

### Query Failed

If a migration fails:

1. Check the error message
2. Review the generated SQL
3. Fix the issue
4. The migration will automatically rollback

### Out of Sync

If your database is out of sync with entities:

```bash
# Option 1: Generate a migration for the differences
npm run migration:generate -- src/migrations/SyncDatabase

# Option 2 (Development only): Drop and recreate
npm run schema:drop
npm run migration:run
```

### Production Rollback

To rollback in production:

```bash
# Rollback one migration
npm run migration:revert

# Rollback multiple migrations
npm run migration:revert
npm run migration:revert
# ... repeat as needed
```

## Docker Integration

When using Docker, run migrations before starting the app:

```dockerfile
# In Dockerfile
CMD ["sh", "-c", "npm run migration:run && npm run start:prod"]
```

Or in docker-compose.yml:

```yaml
app:
  command: sh -c "npm run migration:run && npm run start:prod"
```

## Environment Variables

Migrations use the same database configuration as the application:

```env
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_NAME=notification_db
```

Make sure these are set before running migrations.

## Additional Resources

- [TypeORM Migrations Documentation](https://typeorm.io/migrations)
- [PostgreSQL ALTER TABLE](https://www.postgresql.org/docs/current/sql-altertable.html)
- [Database Migration Best Practices](https://www.liquibase.com/resources/guides/database-migration-best-practices)
