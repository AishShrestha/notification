import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1737295200000 implements MigrationInterface {
  name = 'InitialSchema1737295200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create users table
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "email" character varying NOT NULL,
        "password" character varying NOT NULL,
        "name" character varying NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_users_email" UNIQUE ("email"),
        CONSTRAINT "PK_users_id" PRIMARY KEY ("id")
      )
    `);

    // Create notifications table
    await queryRunner.query(`
      CREATE TABLE "notifications" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "title" character varying NOT NULL,
        "message" text NOT NULL,
        "type" character varying NOT NULL DEFAULT 'info',
        "is_read" boolean NOT NULL DEFAULT false,
        "read_at" TIMESTAMP,
        "metadata" jsonb,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_notifications_id" PRIMARY KEY ("id")
      )
    `);

    // Create indexes for notifications
    await queryRunner.query(`
      CREATE INDEX "IDX_notifications_user_id" ON "notifications" ("user_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_notifications_is_read" ON "notifications" ("is_read")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_notifications_user_created" ON "notifications" ("user_id", "created_at")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_notifications_user_read_created" ON "notifications" ("user_id", "is_read", "created_at")
    `);

    // Add foreign key constraint
    await queryRunner.query(`
      ALTER TABLE "notifications"
      ADD CONSTRAINT "FK_notifications_user"
      FOREIGN KEY ("user_id")
      REFERENCES "users"("id")
      ON DELETE CASCADE
      ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop foreign key
    await queryRunner.query(`
      ALTER TABLE "notifications" DROP CONSTRAINT "FK_notifications_user"
    `);

    // Drop indexes
    await queryRunner.query(`
      DROP INDEX "IDX_notifications_user_read_created"
    `);

    await queryRunner.query(`
      DROP INDEX "IDX_notifications_user_created"
    `);

    await queryRunner.query(`
      DROP INDEX "IDX_notifications_is_read"
    `);

    await queryRunner.query(`
      DROP INDEX "IDX_notifications_user_id"
    `);

    // Drop tables
    await queryRunner.query(`DROP TABLE "notifications"`);
    await queryRunner.query(`DROP TABLE "users"`);
  }
}
