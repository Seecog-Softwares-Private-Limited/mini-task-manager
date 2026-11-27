import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Sign in with Corporate360 (Seecog's account hub). An organization opened from Corporate360 is linked to its
 * Corporate360 company and pays there, so its plan comes from these columns instead of OpsPick's own billing.
 */
export class Corporate3601760000061000 implements MigrationInterface {
  name = 'Corporate3601760000061000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`users\`
      ADD COLUMN \`c360_sub\` VARCHAR(64) NULL UNIQUE AFTER \`google_id\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`organizations\`
      ADD COLUMN \`c360_company_id\` VARCHAR(64) NULL UNIQUE,
      ADD COLUMN \`c360_status\` VARCHAR(20) NULL,
      ADD COLUMN \`c360_plan\` VARCHAR(40) NULL,
      ADD COLUMN \`c360_seats\` INT NULL,
      ADD COLUMN \`c360_trial_ends_at\` DATETIME NULL,
      ADD COLUMN \`c360_period_end\` DATETIME NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`organizations\`
      DROP COLUMN \`c360_company_id\`, DROP COLUMN \`c360_status\`, DROP COLUMN \`c360_plan\`,
      DROP COLUMN \`c360_seats\`, DROP COLUMN \`c360_trial_ends_at\`, DROP COLUMN \`c360_period_end\`
    `);
    await queryRunner.query(`ALTER TABLE \`users\` DROP COLUMN \`c360_sub\``);
  }
}
