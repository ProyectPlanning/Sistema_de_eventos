import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl:
      process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    // C5 (T-10): corta a los 2 segundos las consultas lentas y las conexiones que no
    // responden, para que el repositorio lance ErrorRepositorio (Exc. C).
    statement_timeout: Number(process.env.DB_STATEMENT_TIMEOUT_MS ?? 2000),
    connectionTimeoutMillis: 2000,
  });

  query(text: string, params?: unknown[]) {
    return this.pool.query(text, params);
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
