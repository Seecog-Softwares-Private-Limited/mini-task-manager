import { Body, Controller, Get, Headers, HttpCode, NotFoundException, Post, Req, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { C360Service, c360Config, verifyC360Signature } from './c360.service';

class C360SignInDto {
  @IsString() @Length(10, 200) code!: string;
  @IsString() @Length(43, 128) codeVerifier!: string;
  @IsString() @MaxLength(500) redirectUri!: string;
  @IsString() @Length(16, 200) nonce!: string;
  @IsOptional() @IsString() @MaxLength(300) iss?: string;
}

class C360ChooseDto {
  @IsString() @Length(20, 4000) choiceToken!: string;
  @IsIn(['connect', 'new']) choice!: 'connect' | 'new';
  @IsOptional() @IsUUID() organizationId?: string;
}

/** Sign in with Corporate360, and Corporate360's signed plan-change messages (c360.service.ts). */
@Controller()
export class C360Controller {
  constructor(private readonly c360: C360Service) {}

  /** Whether sign-in is on, and where: the web app needs the issuer and client id to start. */
  @Public()
  @SkipThrottle({ default: true })
  @Get('auth/c360/options')
  options() {
    return this.c360.options();
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  @Post('auth/c360')
  signIn(@Body() body: C360SignInDto) {
    return this.c360.signIn(body);
  }

  /** The owner's answer when POST /auth/c360 asked whether to connect an existing workspace (needsChoice). */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  @Post('auth/c360/choose')
  choose(@Body() body: C360ChooseDto) {
    return this.c360.choose(body);
  }

  /** Corporate360 → OpsPick: a company's plan changed. The signature covers the exact bytes (main.ts keeps them). */
  @Public()
  @SkipThrottle({ default: true })
  @HttpCode(200)
  @Post('c360/events')
  async events(@Req() req: Request & { rawBody?: Buffer }, @Headers('c360-signature') signature?: string) {
    const secret = c360Config()?.eventsSecret;
    if (!secret) throw new NotFoundException('Corporate360 events are not set up on this server.');
    const raw = req.rawBody?.toString('utf8') ?? '';
    if (!verifyC360Signature(signature, raw, secret)) throw new UnauthorizedException('Signature does not match');
    let event: Parameters<C360Service['applyEvent']>[0];
    try {
      event = JSON.parse(raw);
    } catch {
      throw new BadRequestException('Body is not valid JSON');
    }
    return { ok: true, result: await this.c360.applyEvent(event) };
  }
}
