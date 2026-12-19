import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Follow-up to AddUserChecklistFontPreference: the font picker grew from 4 fixed
 * choices to a large Google Fonts catalog + a pixel-based size, so the columns need
 * to hold a real font name (wider varchar) and a numeric pixel value (int) instead
 * of short enum strings.
 */
export class WidenUserChecklistFontPreference1760000065000 implements MigrationInterface {
  name = 'WidenUserChecklistFontPreference1760000065000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const sizeColumn = await queryRunner.query(`
      SELECT DATA_TYPE as dataType
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'checklist_font_size'
      LIMIT 1
    `);
    if (Array.isArray(sizeColumn) && sizeColumn[0]?.dataType === 'int') return;

    // Map the old enum strings to pixel equivalents before changing the column's type.
    await queryRunner.query(`
      UPDATE \`users\`
      SET \`checklist_font_size\` = CASE \`checklist_font_size\`
        WHEN 'sm' THEN '12'
        WHEN 'md' THEN '14'
        WHEN 'lg' THEN '18'
        WHEN 'xl' THEN '22'
        ELSE '14'
      END
      WHERE \`checklist_font_size\` NOT REGEXP '^[0-9]+$'
    `);
    // Old family enum had no real font-name equivalent — reset to '' (app default).
    await queryRunner.query(`
      UPDATE \`users\`
      SET \`checklist_font_family\` = ''
      WHERE \`checklist_font_family\` IN ('default', 'serif', 'mono', 'rounded')
    `);

    await queryRunner.query(`
      ALTER TABLE \`users\`
      MODIFY COLUMN \`checklist_font_family\` VARCHAR(40) NOT NULL DEFAULT ''
        COMMENT 'Google Fonts family name, or empty for the app default',
      MODIFY COLUMN \`checklist_font_size\` INT NOT NULL DEFAULT 14
        COMMENT 'Checklist text font size in pixels'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const sizeColumn = await queryRunner.query(`
      SELECT DATA_TYPE as dataType
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'users'
        AND COLUMN_NAME = 'checklist_font_size'
      LIMIT 1
    `);
    if (Array.isArray(sizeColumn) && sizeColumn[0]?.dataType === 'varchar') return;

    await queryRunner.query(`
      ALTER TABLE \`users\`
      MODIFY COLUMN \`checklist_font_size\` VARCHAR(10) NOT NULL DEFAULT '14'
    `);
    await queryRunner.query(`
      UPDATE \`users\`
      SET \`checklist_font_size\` = CASE
        WHEN CAST(\`checklist_font_size\` AS UNSIGNED) <= 12 THEN 'sm'
        WHEN CAST(\`checklist_font_size\` AS UNSIGNED) <= 15 THEN 'md'
        WHEN CAST(\`checklist_font_size\` AS UNSIGNED) <= 19 THEN 'lg'
        ELSE 'xl'
      END
    `);
    await queryRunner.query(`
      ALTER TABLE \`users\`
      MODIFY COLUMN \`checklist_font_size\` VARCHAR(10) NOT NULL DEFAULT 'md',
      MODIFY COLUMN \`checklist_font_family\` VARCHAR(20) NOT NULL DEFAULT 'default'
    `);
    await queryRunner.query(`
      UPDATE \`users\`
      SET \`checklist_font_family\` = 'default'
      WHERE \`checklist_font_family\` = '' OR \`checklist_font_family\` NOT IN ('default', 'serif', 'mono', 'rounded')
    `);
  }
}
