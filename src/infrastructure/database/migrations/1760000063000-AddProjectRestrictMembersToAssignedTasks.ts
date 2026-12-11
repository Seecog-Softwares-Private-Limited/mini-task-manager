import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProjectRestrictMembersToAssignedTasks1760000063000 implements MigrationInterface {
  name = 'AddProjectRestrictMembersToAssignedTasks1760000063000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasColumn = await queryRunner.query(`
      SELECT 1
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'projects'
        AND COLUMN_NAME = 'restrict_members_to_assigned_tasks'
      LIMIT 1
    `);
    if (Array.isArray(hasColumn) && hasColumn.length > 0) return;

    await queryRunner.query(`
      ALTER TABLE \`projects\`
      ADD COLUMN \`restrict_members_to_assigned_tasks\` TINYINT(1) NOT NULL DEFAULT 0
      COMMENT 'When true, CONTRIBUTOR project members only see tasks assigned to them (or whose subtask is)'
      AFTER \`visibility\`
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const hasColumn = await queryRunner.query(`
      SELECT 1
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'projects'
        AND COLUMN_NAME = 'restrict_members_to_assigned_tasks'
      LIMIT 1
    `);
    if (Array.isArray(hasColumn) && hasColumn.length === 0) return;

    await queryRunner.query(`
      ALTER TABLE \`projects\`
      DROP COLUMN \`restrict_members_to_assigned_tasks\`
    `);
  }
}
