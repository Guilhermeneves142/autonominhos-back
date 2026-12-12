import { Module } from '@nestjs/common';
import { __Name__Controller } from './__name__.controller.js';
import { __Name__Service } from './__name__.service.js';

/**
 * TODO(module): one sentence about what the module does and its requirements (P0x, C0x).
 * Export only what another module injects (e.g. a service that takes part in a transaction).
 */
@Module({
  controllers: [__Name__Controller],
  providers: [__Name__Service],
})
export class __Name__Module {}
