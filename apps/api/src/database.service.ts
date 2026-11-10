import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, EntityTarget, Repository } from 'typeorm';

@Injectable()
export class DatabaseService {
  constructor(readonly dataSource: DataSource) {}
  repo<T extends object>(entity: EntityTarget<T>, manager: EntityManager = this.dataSource.manager): Repository<T> { return manager.getRepository(entity); }
  query<T = unknown>(sql: string, params?: unknown[]) { return this.dataSource.query(sql, params) as Promise<T>; }
}
