import { Database } from "bun:sqlite";
import { mkdirSync } from "fs";
import { dirname, resolve } from "path";
import { Job, JobRecord } from "../models/job";

export interface JobStore {
  load(): Job[];
  save(job: Job): void;
  delete(id: string): void;
  close(): void;
}

export class SqliteJobStore implements JobStore {
  private readonly db: Database;

  constructor(path: string) {
    // Bun on Windows throws EEXIST for recursive mkdir of an existing relative "../" path.
    if (path !== ":memory:") mkdirSync(resolve(dirname(path)), { recursive: true });
    this.db = new Database(path, { strict: true });
    this.db.run("PRAGMA journal_mode = WAL");
    this.db.run("CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, data TEXT NOT NULL)");
  }

  load(): Job[] {
    return this.db
      .query<{ data: string }, []>("SELECT data FROM jobs")
      .all()
      .map((row) => Job.fromRecord(JSON.parse(row.data) as JobRecord));
  }

  save(job: Job): void {
    this.db
      .query(
        "INSERT INTO jobs (id, data) VALUES ($id, $data) ON CONFLICT(id) DO UPDATE SET data = $data"
      )
      .run({ id: job.id, data: JSON.stringify(job) });
  }

  delete(id: string): void {
    this.db.query("DELETE FROM jobs WHERE id = $id").run({ id });
  }

  close(): void {
    this.db.close();
  }
}
