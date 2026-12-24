import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Response } from 'express';
import { MulterError } from 'multer';

@Catch(MulterError)
export class LetterheadUploadFilter implements ExceptionFilter {
  catch(exception: MulterError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (exception.code === 'LIMIT_FILE_SIZE') {
      response.status(422).json({ message: 'Die Datei ist größer als 8 MB.' });
      return;
    }
    if (exception instanceof HttpException) {
      response.status(exception.getStatus()).json({ message: exception.message });
      return;
    }
    response.status(422).json({ message: 'Die Datei konnte nicht gelesen werden.' });
  }
}
