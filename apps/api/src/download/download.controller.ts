import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../auth/public.decorator';
import { parseDto } from '../http/parse-dto';
import { DownloadCodeDto } from './dto/download-code.dto';
import { DownloadService } from './download.service';

@Controller('download')
export class DownloadController {
  constructor(@Inject(DownloadService) private readonly download: DownloadService) {}

  @Public()
  @Post(':token/code')
  @HttpCode(HttpStatus.OK)
  requestCode(@Param('token') token: string) {
    return this.download.requestCode(token);
  }

  @Public()
  @Post(':token/verify')
  @HttpCode(HttpStatus.OK)
  async verify(
    @Param('token') token: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const parsed = await parseDto(DownloadCodeDto, body);
    return this.download.verify(token, parsed.code, response);
  }

  @Public()
  @Get(':token/session')
  session(@Param('token') token: string, @Headers('cookie') cookie?: string) {
    return this.download.session(cookie, token);
  }

  @Public()
  @Get(':token/pdf')
  pdf(@Param('token') token: string, @Headers('cookie') cookie?: string) {
    return this.download.pdf(cookie, token);
  }
}
