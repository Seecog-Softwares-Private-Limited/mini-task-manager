import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Private "sticky note" pins on the task board. One row per user per task, so
 * a pin (and its note/color/order) is only ever visible to the user who made it.
 */
export class CreatePinnedTasks1760000066000 implements MigrationInterface {
  name = 'CreatePinnedTasks1760000066000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`pinned_tasks\` (
        \`user_id\` BINARY(16) NOT NULL,
        \`task_id\` BINARY(16) NOT NULL,
        \`note\` VARCHAR(280) NOT NULL DEFAULT '',
        \`color\` VARCHAR(10) NOT NULL DEFAULT 'yellow',
        \`position\` INT NOT NULL DEFAULT 0,
        \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`user_id\`, \`task_id\`),
        INDEX \`idx_pinned_tasks_task\` (\`task_id\`),
        CONSTRAINT \`fk_pinned_tasks_user\`
          FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_pinned_tasks_task\`
          FOREIGN KEY (\`task_id\`) REFERENCES \`tasks\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `pinned_tasks`');
  }
}
