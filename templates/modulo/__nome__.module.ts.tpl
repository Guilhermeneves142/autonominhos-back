import { Module } from '@nestjs/common';
import { __Nome__Controller } from './__nome__.controller.js';
import { __Nome__Service } from './__nome__.service.js';

/**
 * TODO(modulo): uma frase sobre o que o módulo faz e os requisitos (P0x, C0x).
 * Exporte só o que outro módulo injeta (ex.: um service que participa de transação).
 */
@Module({
  controllers: [__Nome__Controller],
  providers: [__Nome__Service],
})
export class __Nome__Module {}
