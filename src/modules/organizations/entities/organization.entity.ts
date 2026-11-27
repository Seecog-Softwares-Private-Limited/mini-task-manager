import { Entity, PrimaryColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { uuidBinaryTransformer } from '../../../common/base.entity';
import { BaseEntity } from '../../../common/base.entity';
import { UserEntity } from '../../users/entities/user.entity';

@Entity('organizations')
export class OrganizationEntity extends BaseEntity {
  @PrimaryColumn({ type: 'binary', length: 16, transformer: uuidBinaryTransformer })
  id!: string;

  @Column({ type: 'varchar', length: 150 })
  name!: string;

  @Column({ type: 'varchar', length: 150, unique: true })
  slug!: string;

  @Column({ name: 'logo_url', type: 'mediumtext', nullable: true })
  logoUrl!: string | null;

  /** One of IndustryKey from industry-packs.ts, or null for a workspace created before this existed. */
  @Column({ type: 'varchar', length: 30, nullable: true })
  industry!: string | null;

  @Column({ name: 'owner_id', type: 'binary', length: 16, transformer: uuidBinaryTransformer })
  ownerId!: string;

  @Column({ name: 'is_archived', type: 'boolean', default: false })
  isArchived!: boolean;

  @Column({ type: 'varchar', length: 20, default: 'ACTIVE' })
  status!: 'ACTIVE' | 'SUSPENDED' | 'DELETED';

  @Column({ name: 'suspended_at', type: 'timestamp', nullable: true })
  suspendedAt!: Date | null;

  @Column({ name: 'suspension_reason', type: 'text', nullable: true })
  suspensionReason!: string | null;

  // Set when the organization is linked to a Corporate360 company (modules/c360). One created from Corporate360 is
  // billed there (c360Billing true): with c360Status set, its plan comes from these columns and OpsPick's own checkout
  // is refused. An existing organization that was connected keeps its own billing here (c360Billing false).
  @Column({ name: 'c360_company_id', type: 'varchar', length: 64, unique: true, nullable: true })
  c360CompanyId!: string | null;

  @Column({ name: 'c360_billing', type: 'boolean', default: true })
  c360Billing!: boolean;

  @Column({ name: 'c360_status', type: 'varchar', length: 20, nullable: true })
  c360Status!: string | null;

  @Column({ name: 'c360_plan', type: 'varchar', length: 40, nullable: true })
  c360Plan!: string | null;

  @Column({ name: 'c360_seats', type: 'int', nullable: true })
  c360Seats!: number | null;

  @Column({ name: 'c360_trial_ends_at', type: 'datetime', nullable: true })
  c360TrialEndsAt!: Date | null;

  @Column({ name: 'c360_period_end', type: 'datetime', nullable: true })
  c360PeriodEnd!: Date | null;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'owner_id' })
  owner?: UserEntity;
}
