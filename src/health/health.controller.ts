import { Public } from '@nestjs/authentication';
import { Controller, Get, HttpStatus } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { AppError } from '../common/errors/app-error.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

const healthSchema = z
  .object({ status: z.literal('ok'), database: z.literal('up') })
  .meta({ id: 'Saude' });

@ApiTags('saude')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiRoute({
    summary: 'API e banco respondendo',
    response: healthSchema,
    public: true,
  })
  async check(): Promise<z.infer<typeof healthSchema>> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new AppError(
        'SERVICO_INDISPONIVEL',
        'O banco de dados está fora do ar.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return { status: 'ok', database: 'up' };
  }
}
