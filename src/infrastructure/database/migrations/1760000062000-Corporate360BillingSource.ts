import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Whether Corporate360 bills a linked organization. Organizations created from Corporate360 are billed there; an
 * existing organization connected to a Corporate360 company keeps its own OpsPick billing (false).
 */
export class Corporate360BillingSource1760000062000 implements MigrationInterface {
  name = 'Corporate360BillingSource1760000062000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`organizations\`
      ADD COLUMN \`c360_billing\` TINYINT(1) NOT NULL DEFAULT 1 AFTER \`c360_company_id\`
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE \`organizations\` DROP COLUMN \`c360_billing\``);
  }
}
