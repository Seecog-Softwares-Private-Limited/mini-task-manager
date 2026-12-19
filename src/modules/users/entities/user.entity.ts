import {
  Entity,
  PrimaryColumn,
  Column,
  OneToMany,
} from 'typeorm';
import { uuidBinaryTransformer } from '../../../common/base.entity';
import { BaseEntity } from '../../../common/base.entity';

@Entity('users')
export class UserEntity extends BaseEntity {
  @PrimaryColumn({ type: 'binary', length: 16, transformer: uuidBinaryTransformer })
  id!: string;

  @Column({ name: 'full_name', type: 'varchar', length: 150 })
  fullName!: string;

  @Column({ type: 'varchar', length: 150, unique: true })
  email!: string;

  /** Plain text password (column name is legacy `password_hash`). Never expose in API. */
  @Column({ name: 'password_hash', type: 'text', nullable: true })
  passwordHash!: string | null;

  @Column({ name: 'google_id', type: 'varchar', length: 64, unique: true, nullable: true })
  googleId!: string | null;

  /** The person's Corporate360 account, once they have signed in from there. */
  @Column({ name: 'c360_sub', type: 'varchar', length: 64, unique: true, nullable: true })
  c360Sub!: string | null;

  @Column({ type: 'varchar', length: 20, unique: true, nullable: true })
  phone!: string | null;

  @Column({ name: 'avatar_url', type: 'text', nullable: true })
  avatarUrl!: string | null;

  @Column({ name: 'is_email_verified', type: 'boolean', default: false })
  isEmailVerified!: boolean;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ name: 'is_platform_admin', type: 'boolean', default: false })
  isPlatformAdmin!: boolean;

  @Column({ name: 'last_seen_at', type: 'timestamp', nullable: true })
  lastSeenAt!: Date | null;

  @Column({ name: 'onboarding_completed_at', type: 'timestamp', nullable: true })
  onboardingCompletedAt!: Date | null;

  @Column({ name: 'current_plan', type: 'varchar', length: 20, default: 'free' })
  currentPlan!: string;

  @Column({ name: 'plan_started_at', type: 'timestamp', nullable: true })
  planStartedAt!: Date | null;

  @Column({ name: 'plan_expires_at', type: 'timestamp', nullable: true })
  planExpiresAt!: Date | null;

  /** 'razorpay' | 'apple' | null (legacy / free). */
  @Column({ name: 'plan_billing_source', type: 'varchar', length: 20, nullable: true })
  planBillingSource!: string | null;

  @Column({ name: 'storage_used', type: 'bigint', default: 0 })
  storageUsed!: string;

  /** 'default' | 'serif' | 'mono' | 'rounded'. */
  @Column({ name: 'checklist_font_family', type: 'varchar', length: 20, default: 'default' })
  checklistFontFamily!: string;

  /** 'sm' | 'md' | 'lg' | 'xl'. */
  @Column({ name: 'checklist_font_size', type: 'varchar', length: 10, default: 'md' })
  checklistFontSize!: string;
}
