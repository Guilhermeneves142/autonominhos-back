import { Module } from '@nestjs/common';
import { FamiliasController } from './familias.controller.js';
import { FamiliasService } from './familias.service.js';

@Module({
  controllers: [FamiliasController],
  providers: [FamiliasService],
})
export class FamiliasModule {}
