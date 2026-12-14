import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import { requireAdministrator } from './access';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

const userId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Benutzer-Id ist ungültig.'),
});

@Controller()
export class UsersController {
  constructor(@Inject(UsersService) private readonly users: UsersService) {}

  @Get('roles')
  roles(@Req() request: Request) {
    requireAdministrator(request);
    return this.users.roles();
  }

  @Get('users')
  list(@Req() request: Request) {
    requireAdministrator(request);
    return this.users.list();
  }

  @Post('users')
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() body: unknown, @Req() request: Request) {
    requireAdministrator(request);
    return this.users.create(await parseDto(CreateUserDto, body), actorFrom(request));
  }

  @Patch('users/:id')
  async update(@Param('id', userId) id: number, @Body() body: unknown, @Req() request: Request) {
    requireAdministrator(request);
    return this.users.update(id, await parseDto(UpdateUserDto, body), actorFrom(request));
  }

  @Delete('users/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', userId) id: number, @Req() request: Request): Promise<void> {
    const actor = requireAdministrator(request);
    await this.users.remove(id, actorFrom(request), actor.id);
  }
}
