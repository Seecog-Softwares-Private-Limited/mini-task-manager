/**
 * API response types aligned with backend DTOs.
 */

export interface PaginatedMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: PaginatedMeta;
}

export interface ApiErrorBody {
  statusCode: number;
  message: string | string[];
}

export interface LoginResponse {
  accessToken: string;
  user: {
    id: string;
    email: string;
    fullName: string;
    phone?: string | null;
    avatarUrl?: string;
    isPlatformAdmin?: boolean;
  };
  organizationId?: string;
}

export interface User {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  avatarUrl?: string;
  isEmailVerified: boolean;
  isActive: boolean;
  isPlatformAdmin?: boolean;
  /** ISO date string; used for presence (online if within last few minutes). */
  lastSeenAt?: string;
  /** Per-user checklist text preference: 'default' | 'serif' | 'mono' | 'rounded'. */
  checklistFontFamily?: string;
  /** Per-user checklist text size preference: 'sm' | 'md' | 'lg' | 'xl'. */
  checklistFontSize?: string;
}

/** Tenant / workspace (API: organization). */
export type IndustryKey = 'restaurant' | 'construction' | 'hospital' | 'school' | 'fm' | 'hotel' | 'general';

export interface IndustryWords {
  site: string;
  sites: string;
  issue: string;
  issues: string;
  report: string;
}

export interface IndustryPack {
  key: IndustryKey;
  label: string;
  description: string;
  words: IndustryWords;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  logoUrl?: string | null;
  /** Current user's role (Owner/Admin/Member). Only present in list response. */
  myRole?: string;
  isArchived?: boolean;
  /** IndustryKey, or null for a workspace created before industries existed. */
  industry?: IndustryKey | null;
  /** Resolved terminology for `industry` (falls back to the General edition). */
  words: IndustryWords;
}

export interface Site {
  id: string;
  organizationId: string;
  name: string;
  address?: string | null;
  isArchived: boolean;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Project {
  id: string;
  organizationId: string;
  /** Physical location this project belongs to (restaurant branch, site, ward, campus...). */
  siteId?: string | null;
  name: string;
  description?: string;
  /** Data URL or URL for project card icon */
  iconUrl?: string | null;
  visibility: string;
  /** When true, CONTRIBUTOR project members only see tasks assigned to them (or whose subtask is). */
  restrictMembersToAssignedTasks: boolean;
  isArchived: boolean;
  createdBy: string;
  /** ISO date string */
  createdAt?: string;
  /** ISO date string; used for "last updated" and recent highlight */
  updatedAt?: string;
}

export type TaskType = "STORY" | "BUG" | "TASK" | "SUBTASK";

export type IssueSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type IssueStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
export type IssueSource = "MANUAL" | "AUTO_CHECK_FAILED" | "AUTO_READING_OUT_OF_RANGE";

export interface Issue {
  id: string;
  organizationId: string;
  projectId: string;
  siteId?: string | null;
  taskId?: string | null;
  subtaskId?: string | null;
  title: string;
  description?: string | null;
  severity: IssueSeverity;
  status: IssueStatus;
  source: IssueSource;
  raisedBy?: string | null;
  assigneeId?: string | null;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
  resolutionNote?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type EpicStatus = "TODO" | "IN_PROGRESS" | "DONE";

export interface Epic {
  id: string;
  organizationId: string;
  projectId: string;
  title: string;
  description?: string;
  color?: string;
  status: EpicStatus;
  startDate?: string;
  dueDate?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  taskCount: number;
  completedTaskCount: number;
}

export interface Task {
  id: string;
  projectId: string;
  organizationId: string;
  title: string;
  type: TaskType;
  description?: string;
  statusId?: string;
  priority: string;
  assigneeId?: string;
  assigneeIds?: string[];
  assignee?: Pick<User, "id" | "fullName" | "email" | "avatarUrl">;
  reporterId: string;
  parentTaskId?: string;
  storyPoints?: number;
  dueDate?: string;
  /** Optional local time HH:mm when dueDate is set. */
  dueTime?: string;
  estimatedMinutes?: number;
  loggedMinutes: number;
  sprintId?: string;
  epicId?: string;
  recurringTemplateId?: string;
  recurrenceType?: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY" | "CUSTOM" | "NONE";
  recurrenceSequence?: number;
  tags?: Array<{ name: string; color: string }>;
  subtasks?: TaskSubtask[];
  completedAt?: string | null;
  /** When true, completing subtasks on this task requires GPS/geofence. */
  requireLocation?: boolean;
  /** User who last updated the task. */
  updatedBy?: string;
  /** When assignees were last changed. */
  assigneesUpdatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskRecurrenceConfig {
  repeat?: "NONE" | "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY" | "CUSTOM";
  interval?: number;
  weeklyDays?: number[];
  monthlyMode?: "DAY_OF_MONTH" | "LAST_DAY" | "NTH_WEEKDAY";
  dayOfMonth?: number;
  nthWeek?: number;
  weekday?: number;
  monthOfYear?: number;
  dayOfYearMonth?: number;
  customUnit?: "DAY" | "WEEK" | "MONTH" | "YEAR";
  endType?: "NEVER" | "ON_DATE" | "AFTER_OCCURRENCES";
  endDate?: string;
  endAfterOccurrences?: number;
  createDaysBeforeDue?: number;
  dueLogic?: "DUE_DATE" | "DUE_TIME";
  dueTime?: string;
  /**
   * Minutes before dueTime to notify checklist assignees.
   * Omit / null = off. 0 = at due time.
   */
  notifyMinutesBefore?: number | null;
  /** Skip Saturday/Sunday when computing next run dates. */
  skipWeekends?: boolean;
  /** How run completion is validated: all checklist items vs manual. */
  completionRule?: "ALL_CHECKLIST" | "MANUAL";
}

export type RecurringSeriesStatus = "ACTIVE" | "PAUSED" | "ARCHIVED";

export interface RecurringTemplateSummary {
  id: string;
  title: string;
  description?: string | null;
  repeatType: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY" | "CUSTOM";
  nextDueDate: string;
  isPaused: boolean;
  status?: RecurringSeriesStatus;
  stoppedAt?: string | null;
  generatedCount: number;
  upcoming: number;
  completed: number;
  missed?: number;
  lastRunState?: "PENDING" | "COMPLETED" | "SKIPPED" | null;
  completionHealth?: number;
  subtaskCount?: number;
  /** When true, a run must be approved by a manager before it counts as done. */
  requiresApproval?: boolean;
  templateSubtasks?: Array<{
    id: string;
    title: string;
    completed?: boolean;
    dueTime?: string | null;
    dueOffsetDays?: number | null;
    notifyMinutesBefore?: number | null;
    priority?: string;
    status?: string;
    itemType?: "CHECK" | "PHOTO" | "READING";
    minValue?: number;
    maxValue?: number;
    unit?: string;
  }>;
  assigneeId?: string | null;
  assigneeIds?: string[] | null;
  priority?: string;
  createdBy?: string;
  startDueDate?: string;
  endType: "NEVER" | "ON_DATE" | "AFTER_OCCURRENCES";
  endDate?: string | null;
  endAfterOccurrences?: number | null;
  createDaysBeforeDue: number;
  ruleConfig?: TaskRecurrenceConfig | null;
}

export interface RecurringTaskSummary {
  totalRecurringTasks: number;
  dueThisWeek: number;
  overdue: number;
  completedThisMonth: number;
  paused: number;
}

export interface RecurringTaskOccurrence {
  id: string;
  templateId: string;
  taskId?: string | null;
  sequenceNumber: number;
  dueDate: string;
  state: "PENDING" | "SUBMITTED" | "COMPLETED" | "SKIPPED";
  completedAt?: string | null;
  /** Checklist done, awaiting manager approval (requiresApproval templates). */
  submittedAt?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  reviewDecision?: "APPROVED" | "REJECTED" | null;
  reviewNote?: string | null;
  createdAt: string;
}

/** One row in the manager review queue (GET /recurring-tasks/occurrences/pending-review). */
export interface PendingReviewOccurrence {
  occurrenceId: string;
  templateId: string;
  taskId?: string;
  projectId: string;
  dueDate: string;
  submittedAt?: string;
  task?: {
    id: string;
    title: string;
    subtasks?: TaskSubtask[];
  };
}

export type SubtaskStatus = "TODO" | "IN_PROGRESS" | "DONE";

/** Proof / audit payload written when a checklist item is marked done. */
export interface SubtaskCompletionRecord {
  completedAt: string;
  employeeId?: string;
  employeeName?: string;
  employeeEmail?: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  geofenceValid?: boolean;
  geofenceDistanceMeters?: number;
  geofenceRadiusMeters?: number;
  geofenceSiteId?: string;
  deviceInfo?: Record<string, unknown>;
  notes?: string;
  beforePhotoFileNames?: string[];
  afterPhotoFileNames?: string[];
  voiceNoteFileName?: string;
  videoFileName?: string;
  /** READING items: the value logged, and whether it fell within minValue/maxValue. */
  value?: number;
  withinRange?: boolean;
}

export interface TaskSubtask {
  id: string;
  title: string;
  completed: boolean;
  description?: string;
  assigneeId?: string;
  assigneeIds?: string[];
  dueDate?: string;
  dueOffsetDays?: number;
  dueTime?: string;
  /**
   * Minutes before this checklist item's dueTime to notify its assignees.
   * Omit / null = off for this item. 0 = at due time.
   */
  notifyMinutesBefore?: number | null;
  status?: SubtaskStatus;
  /** @deprecated Legacy field — kept for old data; UI uses `status` instead. */
  priority?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  /** @deprecated Legacy workflow status id — superseded by `status`. */
  statusId?: string;
  /** User who created this subtask (audit / permission checks). */
  reporterId?: string | null;
  createdAt?: string;
  /** Bumped on status / meaningful edits so the item rises within its list bucket. */
  updatedAt?: string;
  /** User who last edited this checklist item. */
  updatedBy?: string | null;
  /** When assignees on this item were last changed. */
  assignedAt?: string | null;
  /** Lightweight done stamp (also mirrored in completionRecord). */
  completedAt?: string | null;
  note?: string;
  /** When true, completing this subtask requires GPS/geofence. */
  requireLocation?: boolean;
  /** Set when marked done (mobile site-proof or lightweight web/server stamp). */
  completionRecord?: SubtaskCompletionRecord | null;
  /** Checklist item kind; undefined/CHECK = plain checkbox (legacy default). */
  itemType?: "CHECK" | "PHOTO" | "READING";
  /** READING items: acceptable value range, e.g. fridge temp 2-8. */
  minValue?: number;
  maxValue?: number;
  /** READING items: unit label shown next to the value, e.g. "°C", "psi". */
  unit?: string;
}

export type EntityAttachmentType = "TASK" | "SUBTASK" | "SUBTASK_COMMENT";

export interface EntityAttachment {
  id: string;
  workspaceId: string;
  projectId: string;
  taskId?: string | null;
  entityType: EntityAttachmentType;
  entityId: string;
  originalFileName: string;
  storedFileName: string;
  mimeType: string;
  fileExtension?: string | null;
  fileSize: number;
  storageProvider: string;
  thumbnailUrl?: string | null;
  previewUrl?: string | null;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Workflow {
  id: string;
  projectId: string;
  name: string;
  isDefault: boolean;
}

export interface WorkflowStatus {
  id: string;
  workflowId: string;
  name: string;
  position: number;
  color?: string;
  type: string;
}

export interface Sprint {
  id: string;
  projectId: string;
  name: string;
  startDate?: string;
  endDate?: string;
  status: string;
  createdAt: string;
}

export interface CustomField {
  id: string;
  projectId: string;
  name: string;
  fieldType: string;
  isRequired: boolean;
}

export interface Notification {
  id: string;
  userId: string;
  title: string | null;
  message?: string | null;
  /** Deep-link payload when present (taskId, subtaskId, type, …). */
  data?: Record<string, string> | null;
  isRead: boolean;
  createdAt: string;
}

export interface FeedbackMedia {
  id: string;
  fileName: string;
  mimeType: string | null;
  fileSize: number;
  url: string;
}

export interface Feedback {
  id: string;
  organizationId: string;
  organizationName?: string | null;
  userId: string;
  authorName: string | null;
  authorEmail?: string | null;
  title: string;
  description: string;
  media: FeedbackMedia[];
  createdAt: string;
  updatedAt: string;
}

export interface Plan {
  id: string;
  slug: string;
  name: string;
  priceMonthly: number;
  priceYearly: number;
  pricePerSeatMonthly: number | null;
  pricePerSeatYearly: number | null;
  currency: string;
  maxUsers: number | null;
  maxProjects: number | null;
  storageLimitGb: number | null;
  automationLimit: number | null;
  integrationLimit: number | null;
  maxApiKeys: number | null;
  apiEnabled: boolean;
  ssoEnabled: boolean;
  auditLogsEnabled: boolean;
  customWorkflows: boolean;
  advancedReporting: boolean;
  timeTracking: boolean;
  prioritySupport: boolean;
  slaUptime: string | null;
  features?: Record<string, unknown>;
  isPopular: boolean;
  displayOrder: number;
}

export interface Subscription {
  id: string;
  organizationId: string;
  planId: string;
  planSlug: string;
  planName: string;
  billingCycle: string;
  status: string;
  startDate?: string;
  endDate?: string;
  trialEndsAt?: string;
  cancelledAt?: string;
  razorpaySubscriptionId?: string;
  seatCount?: number | null;
  daysRemaining?: number;
  isTrialExpired?: boolean;
  /** Set when the workspace is billed on Work360 Hub: its plan is changed there. */
  managedBy?: { name: string; url: string | null };
}

export interface Invoice {
  id: string;
  subscriptionId: string;
  amount: number;
  currency: string;
  status: string;
  billingCycle: string;
  planName: string;
  userCount: number;
  issuedAt: string;
  dueDate?: string;
  paidAt?: string;
}

export interface UsageBucket {
  current: number;
  limit: number | null;
  percentage: number | null;
}

export interface UsageData {
  users: UsageBucket;
  projects: UsageBucket;
  storageGb: UsageBucket;
  automations: UsageBucket;
  integrations: UsageBucket;
  apiKeys: UsageBucket;
  planName: string | null;
  planSlug: string | null;
  subscriptionStatus: string | null;
  billingCycle: string | null;
  isTrial: boolean;
  trialEndsAt: string | null;
  isTrialExpired: boolean;
  /** Set when the workspace is billed on Work360 Hub: its plan is changed there. */
  managedBy?: { name: string; url: string | null };
}

export interface SubscriptionLimitError {
  statusCode: number;
  error: string;
  code: 'SUBSCRIPTION_LIMIT_EXCEEDED';
  resource: string;
  current: number;
  limit: number;
  message: string;
  upgradeUrl: string;
}

export interface ActivityLog {
  id: string;
  organizationId: string;
  userId: string | null;
  entityType: string;
  entityId: string | null;
  action: string;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  user?: { fullName?: string; email?: string } | null;
}

export interface OrgMember {
  id: string;
  organizationId: string;
  userId: string;
  role: string;
  status: string;
  invitedAt?: string;
  joinedAt?: string;
  user?: Pick<User, "id" | "fullName" | "email" | "avatarUrl" | "lastSeenAt">;
}

export interface ProjectMember {
  id: string;
  projectId: string;
  userId: string;
  role: string;
  addedAt: string;
  user?: Pick<User, "id" | "fullName" | "email" | "avatarUrl">;
}

export interface OrgInvitation {
  id: string;
  organizationId: string;
  organizationName?: string;
  email: string;
  role: string;
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "CANCELLED";
  expiresAt: string;
  createdAt: string;
  inviter?: {
    id: string;
    fullName: string;
    email: string;
  };
}

export interface InvitationValidation {
  valid: boolean;
  reason?: string;
  email?: string;
  organizationName?: string;
  role?: string;
}

export interface InvitationValidationEnriched {
  valid: boolean;
  reason?: string;
  organization?: { id: string; name: string };
  project?: { id: string; name: string } | null;
  role?: string;
  email?: string;
  expires_at?: string;
  status?: string;
  account_exists?: boolean;
}

export interface TaskComment {
  id: string;
  taskId: string;
  userId: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  user?: Pick<User, "id" | "fullName" | "email" | "avatarUrl">;
}

/** Threaded checklist notes (planner / subtask comments). */
export interface SubtaskComment {
  id: string;
  taskId: string;
  subtaskId: string;
  userId: string;
  body: string;
  parentId?: string | null;
  createdAt: string;
  updatedAt: string;
  user?: Pick<User, "id" | "fullName" | "email" | "avatarUrl">;
  replies?: SubtaskComment[];
}

export interface TaskAttachment {
  id: string;
  taskId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  url: string;
  uploadedBy: string;
  uploadedAt: string;
}
