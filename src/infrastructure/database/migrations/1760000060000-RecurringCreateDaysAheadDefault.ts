import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * `create_days_before_due` controlled how far ahead of its due date a
 * series' real task (with checklist) gets generated. It defaulted to 0
 * (generate only on the due date itself) and nothing in the mobile app
 * exposed a way to change it, so every existing series was stuck at 0 -
 * meaning even "tomorrow" had no checklist to open yet, only today.
 *
 * Bumps the column default to 2 for new templates, and backfills existing
 * templates still sitting on the old default (0) to 2 as well, since that
 * 0 was never a deliberate per-series choice - there was no UI for it.
 */
export class RecurringCreateDaysAheadDefault1760000060000 implements MigrationInterface {
  name = 'RecurringCreateDaysAheadDefault1760000060000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`recurring_task_templates\`
        ALTER COLUMN \`create_days_before_due\` SET DEFAULT 2
    `);
    await queryRunner.query(`
      UPDATE \`recurring_task_templates\`
        SET \`create_days_before_due\` = 2
        WHERE \`create_days_before_due\` = 0
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Data backfill is intentionally not reverted (can't distinguish a
    // backfilled 0->2 row from one a user later set to 2 on purpose).
    await queryRunner.query(`
      ALTER TABLE \`recurring_task_templates\`
        ALTER COLUMN \`create_days_before_due\` SET DEFAULT 0
    `);
  }
}
