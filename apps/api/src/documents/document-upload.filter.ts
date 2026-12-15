import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Response } from 'express';
import { MulterError } from 'multer';
import { DOCUMENT_TOO_LARGE } from './document-rules';

@Catch(MulterError)
export class DocumentUploadFilter implements ExceptionFilter {
  catch(exception: MulterError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (exception.code === 'LIMIT_FILE_SIZE') {
      response.status(422).json({ message: DOCUMENT_TOO_LARGE });
      return;
    }
    if (exception instanceof HttpException) {
      response.status(exception.getStatus()).json({ message: exception.message });
      return;
    }
    response.status(422).json({ message: 'Die Datei konnte nicht gelesen werden.' });
  }
}
