---
title: NestJS
seoTitle: OpenTelemetry for NestJS controllers and providers
description: Instrument a NestJS app with the Node SDK, trace controllers and async provider work, and investigate requests in Orvo.
updated: 2027-01-01
order: 3
---

# OpenTelemetry for NestJS

NestJS instrumentation records controller execution. The HTTP adapter handles the inbound request, while custom spans in providers mark work such as authorization or a database lookup. This example uses Nest's default Express adapter.

## Install and configure

Use Node.js 22 or later. The runnable example uses NestJS 11 with CommonJS. In an existing NestJS project, install `@opentelemetry/api` and `@opentelemetry/auto-instrumentations-node`. To run this example in an empty folder, run `npm init -y` and install the full set.

```sh
npm install @nestjs/common@11 @nestjs/core@11 @nestjs/platform-express@11 reflect-metadata rxjs \
  @opentelemetry/api @opentelemetry/auto-instrumentations-node
npm install -D typescript @types/node
```

<!-- otel:otlp-env -->

## Instrument a controller and its work

Save as `main.ts`.

```typescript
import 'reflect-metadata';
import { Controller, Get, Injectable, Module, Param } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { trace } from '@opentelemetry/api';

const tracer = trace.getTracer('catalog');

@Injectable()
class Catalog {
  async get(id: string) {
    return tracer.startActiveSpan('catalog.lookup', async (span) => {
      try {
        return { id, available: true };
      } finally {
        span.end();
      }
    });
  }
}

@Controller('catalog')
class CatalogController {
  constructor(private readonly catalog: Catalog) {}

  @Get(':id')
  get(@Param('id') id: string) {
    return this.catalog.get(id);
  }
}

@Module({ controllers: [CatalogController], providers: [Catalog] })
class AppModule {}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  await app.listen(3000, '127.0.0.1');
}

void bootstrap();
```

For the empty folder example, add `tsconfig.json`. Nest's dependency injection uses the emitted decorator metadata.

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Node16",
    "outDir": "dist",
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "files": ["main.ts"]
}
```

```sh
npx tsc -p tsconfig.json
export OTEL_NODE_ENABLED_INSTRUMENTATIONS=http,express,nestjs-core
node --require @opentelemetry/auto-instrumentations-node/register dist/main.js
```

Send `curl -fsS http://127.0.0.1:3000/catalog/42`. Preload the instrumentor before `NestFactory.create` and before the first import of Nest modules. If using a production launcher or monorepo build, add the preload to the command that actually runs Node.

## Diagnose the controller path

<!-- otel:verify-traces -->

Compare the server span, Nest route work, and the `catalog.lookup` span. If a slow request spends its time outside the provider span, inspect guards and interceptors. Add custom spans around expensive operations within them. Nest interceptors can return deferred RxJS observables; end any span for their work when the observable terminates, including cancellation.

## Deploy and troubleshoot

- With Nest's Fastify adapter, apply the [Fastify-specific setup](/docs/opentelemetry/nodejs/fastify) instead of Express instrumentation and keep the Nest core instrumentor as appropriate.
- Nest's default console logger writes to stdout. Use a logger adapter with an OTLP bridge for native trace IDs in logs. Use a shared meter for custom counts instead of tagging every request with a user ID.
- Controller spans cover the HTTP lifecycle. Configure context injection and extraction at any separate queue or microservice transport.

See the [NestJS core instrumentor reference](https://github.com/open-telemetry/opentelemetry-js-contrib/tree/main/packages/instrumentation-nestjs-core) and the [Node.js SDK guide](/docs/opentelemetry/nodejs).
