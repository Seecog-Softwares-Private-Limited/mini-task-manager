import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { createReadStream } from 'fs';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { TenantId } from '../../common/decorators/tenant.decorator';
import { CurrentUserId } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { AttachmentUpload, UploadedAttachmentFile } from '../../common/attachment-files/attachment-upload';
import { sendLinkedFile } from '../../common/attachment-files/file-link';
import { AttachmentsService } from './attachments.service';
import { AttachmentResponseDto } from './dto/attachment-response.dto';
import { CheckUploadDto } from './dto/check-upload.dto';
import { MirrorBlobDto } from './dto/mirror-blob.dto';
import type { AttachmentEntityType } from './entities/attachment.entity';

@Controller('attachments')
@SkipThrottle({ auth: true })
@UseGuards(JwtAuthGuard, TenantGuard)
export class AttachmentsController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  /**
   * Local Nest → production: copy attachment bytes so mobile (VPS) can preview
   * files uploaded via localhost web while sharing the same DB.
   */
  @Public()
  @Post('mirror-blob')
  async mirrorBlob(
    @Headers('x-uploads-mirror-secret') secret: string | undefined,
    @Body() body: MirrorBlobDto,
  ): Promise<{ ok: true }> {
    return this.attachmentsService.acceptMirroredUpload(
      secret,
      body.storageKey,
      body.contentBase64,
    );
  }

  /**
   * Canonical host → peer: serve bytes so a host missing the file can pull it.
   */
  @Public()
  @Get('mirror-fetch')
  async mirrorFetch(
    @Headers('x-uploads-mirror-secret') secret: string | undefined,
    @Query('storageKey') storageKey: string,
  ): Promise<{ storageKey: string; contentBase64: string }> {
    if (!storageKey?.trim()) {
      throw new BadRequestException('storageKey is required');
    }
    return this.attachmentsService.provideMirroredUpload(secret, storageKey);
  }

  @Post('check-upload')
  @HttpCode(200)
  async checkUpload(
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @Body() body: CheckUploadDto,
  ): Promise<{ ok: true }> {
    await this.attachmentsService.checkUpload(userId, tenantId, body.fileSize);
    return { ok: true };
  }

  /** Opens a file with a link from `:id/link`; the token in it is the permission. */
  @Public()
  @Get('file/:token')
  @SkipThrottle({ default: true, auth: true })
  async linkedFile(
    @Param('token') token: string,
    @Query('download') download: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    await sendLinkedFile(res, await this.attachmentsService.getLinkedFile(token), !!download);
  }

  @Get(':id/link')
  async createFileLink(
    @Param('id') id: string,
    @TenantId() tenantId: string,
  ): Promise<{ path: string }> {
    return this.attachmentsService.createFileLink(id, tenantId);
  }

  @Post('upload')
  @AttachmentUpload()
  async upload(
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
    @UploadedFile() file: UploadedAttachmentFile | undefined,
    @Body('entityType') entityType: string,
    @Body('entityId') entityId: string,
    @Body('taskId') taskId?: string,
  ): Promise<AttachmentResponseDto> {
    if (!file) throw new BadRequestException('File is required');
    if (!entityType || !entityId) {
      throw new BadRequestException('entityType and entityId are required');
    }
    const normalizedType = entityType.toUpperCase();
    if (
      normalizedType !== 'TASK' &&
      normalizedType !== 'SUBTASK' &&
      normalizedType !== 'SUBTASK_COMMENT'
    ) {
      throw new BadRequestException('entityType must be TASK, SUBTASK, or SUBTASK_COMMENT');
    }
    const attachment = await this.attachmentsService.upload(
      normalizedType as AttachmentEntityType,
      entityId,
      tenantId,
      userId,
      file,
      taskId,
    );
    return AttachmentResponseDto.fromEntity(attachment);
  }

  @Get('entity/:entityType/:entityId')
  async listByEntity(
    @Param('entityType') entityType: string,
    @Param('entityId') entityId: string,
    @TenantId() tenantId: string,
    @Query('taskId') taskId?: string,
  ): Promise<AttachmentResponseDto[]> {
    const normalizedType = entityType.toUpperCase();
    if (
      normalizedType !== 'TASK' &&
      normalizedType !== 'SUBTASK' &&
      normalizedType !== 'SUBTASK_COMMENT'
    ) {
      throw new BadRequestException('entityType must be TASK, SUBTASK, or SUBTASK_COMMENT');
    }
    const items = await this.attachmentsService.findByEntity(
      normalizedType as AttachmentEntityType,
      entityId,
      tenantId,
      taskId,
    );
    return items.map(AttachmentResponseDto.fromEntity);
  }

  @Get(':id/preview-rendered')
  async previewRendered(
    @Param('id') id: string,
    @TenantId() tenantId: string,
  ) {
    return this.attachmentsService.getRenderedPreview(id, tenantId);
  }

  @Get(':id/preview')
  async preview(
    @Param('id') id: string,
    @TenantId() tenantId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile | { message: string; fileName: string | null }> {
    const info = await this.attachmentsService.getPreviewInfo(id, tenantId);
    if (info.kind === 'unsupported') {
      return {
        message: 'Preview is not available for this file type.',
        fileName: info.fileName,
      };
    }
    if (info.mimeType) {
      res.setHeader('Content-Type', info.mimeType);
    }
    res.setHeader('Content-Disposition', `inline; filename="${info.fileName ?? 'preview'}"`);
    const stream = createReadStream(info.path);
    return new StreamableFile(stream);
  }

  @Get(':id/download')
  async download(
    @Param('id') id: string,
    @TenantId() tenantId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { path: filePath, fileName, mimeType } = await this.attachmentsService.getFileForDownload(
      id,
      tenantId,
    );
    if (mimeType) {
      res.setHeader('Content-Type', mimeType);
    }
    res.setHeader('Content-Disposition', `attachment; filename="${fileName ?? 'download'}"`);
    const stream = createReadStream(filePath);
    return new StreamableFile(stream);
  }

  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @TenantId() tenantId: string,
    @CurrentUserId() userId: string,
  ): Promise<{ success: boolean }> {
    await this.attachmentsService.delete(id, tenantId, userId);
    return { success: true };
  }
}
