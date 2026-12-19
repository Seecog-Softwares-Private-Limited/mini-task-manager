import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Param,
  UseGuards,
  ForbiddenException,
  NotFoundException,
  StreamableFile,
  ParseUUIDPipe,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUserId } from '../../common/decorators/current-user.decorator';
import { UserResponseDto } from './dto/user-response.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { Public } from '../../common/decorators/public.decorator';
import { AccountDeletionService } from './account-deletion.service';

function toUserDto(user: {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  avatarUrl: string | null;
  isEmailVerified: boolean;
  isActive: boolean;
  isPlatformAdmin: boolean;
  checklistFontFamily: string;
  checklistFontSize: string;
}): UserResponseDto {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone ?? null,
    avatarUrl: user.avatarUrl ?? undefined,
    isEmailVerified: user.isEmailVerified,
    isActive: user.isActive,
    isPlatformAdmin: user.isPlatformAdmin,
    checklistFontFamily: user.checklistFontFamily,
    checklistFontSize: user.checklistFontSize,
  };
}

@Controller('users')
@SkipThrottle({ auth: true })
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly accountDeletionService: AccountDeletionService,
  ) {}

  @Get('me/onboarding-status')
  async getOnboardingStatus(@CurrentUserId() userId: string) {
    return this.usersService.getOnboardingStatus(userId);
  }

  @Post('me/onboarding-complete')
  async markOnboardingComplete(@CurrentUserId() userId: string) {
    await this.usersService.markOnboardingComplete(userId);
    return { success: true };
  }

  @Get('me')
  async getMe(@CurrentUserId() userId: string): Promise<UserResponseDto | null> {
    const user = await this.usersService.findById(userId);
    if (!user) return null;
    return toUserDto(user);
  }

  @Patch('me')
  async updateMe(
    @CurrentUserId() userId: string,
    @Body() dto: UpdateProfileDto,
  ): Promise<UserResponseDto> {
    const user = await this.usersService.updateProfile(userId, {
      fullName: dto.fullName,
      checklistFontFamily: dto.checklistFontFamily,
      checklistFontSize: dto.checklistFontSize,
    });
    return toUserDto(user);
  }

  /** Self-service account deletion (App Store Guideline 5.1.1(v)). */
  @Delete('me')
  async deleteMe(@CurrentUserId() userId: string): Promise<{ success: true }> {
    await this.accountDeletionService.deleteUserCompletely(userId);
    return { success: true };
  }

  /** Public: browsers load <img src> without Authorization. */
  @Public()
  @SkipThrottle({ default: true })
  @Get('avatar/:userId')
  async serveAvatar(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<StreamableFile> {
    const result = await this.usersService.getAvatarStream(userId);
    if (!result) throw new NotFoundException('Avatar not found');
    return new StreamableFile(result.stream, {
      type: result.contentType,
      disposition: 'inline; filename="avatar"',
    });
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUserId() currentUserId: string,
  ): Promise<UserResponseDto | null> {
    if (id !== currentUserId) {
      throw new ForbiddenException('You may only access your own profile');
    }
    const user = await this.usersService.findById(id);
    if (!user) return null;
    return toUserDto(user);
  }
}
