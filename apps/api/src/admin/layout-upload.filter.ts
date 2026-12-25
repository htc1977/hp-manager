import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { MulterError } from 'multer';

@Catch(MulterError)
export class LayoutUploadFilter implements ExceptionFilter {
  catch(exception: MulterError, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();
    const font = request.path.includes('/fonts');
    if (exception.code === 'LIMIT_FILE_SIZE') {
      response.status(422).json({
        message: font ? 'Die Schriftdatei ist größer als 2 MB.' : 'Die Datei ist größer als 8 MB.',
      });
      return;
    }
    if (exception instanceof HttpException) {
      response.status(exception.getStatus()).json({ message: exception.message });
      return;
    }
    response.status(422).json({
      message: font
        ? 'Die Schriftdatei konnte nicht gelesen werden.'
        : 'Die Datei konnte nicht gelesen werden.',
    });
  }
}
