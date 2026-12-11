export class ProjectResponseDto {
  id!: string;
  organizationId!: string;
  siteId?: string | null;
  name!: string;
  description?: string;
  iconUrl?: string | null;
  visibility!: string;
  restrictMembersToAssignedTasks!: boolean;
  isArchived!: boolean;
  createdBy!: string;
  createdAt!: string;
  updatedAt!: string;
}
