import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserChecklistFontPreference1760000064000 implements MigrationInterface {
  name = 'AddUserChecklistFontPreference1760000064000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasColumn = await queryRunner.query(`
      SELECT 1
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'checklist_font_family'
      LIMIT 1
    `);
    if (Array.isArray(hasColumn) && hasColumn.length > 0) return;

    await queryRunner.query(`
      ALTER TABLE \`users\`
      ADD COLUMN \`checklist_font_family\` VARCHAR(20) NOT NULL DEFAULT 'default'
      COMMENT 'Per-user checklist text font family preference (default|serif|mono|rounded)',
      ADD COLUMN \`checklist_font_size\` VARCHAR(10) NOT NULL DEFAULT 'md'
      COMMENT 'Per-user checklist text font size preference (sm|md|lg|xl)'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const hasColumn = await queryRunner.query(`
      SELECT 1
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'checklist_font_family'
      LIMIT 1
    `);
    if (Array.isArray(hasColumn) && hasColumn.length === 0) return;

    await queryRunner.query(`
      ALTER TABLE \`users\`
      DROP COLUMN \`checklist_font_family\`,
      DROP COLUMN \`checklist_font_size\`
    `);
  }
}
