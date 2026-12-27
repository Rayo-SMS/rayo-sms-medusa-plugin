import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261227123751 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "rayo_sms_schedule" drop constraint if exists "rayo_sms_schedule_notification_id_unique";`,
    );
    this.addSql(
      `create table if not exists "rayo_sms_schedule" ("id" text not null, "notification_id" text not null, "text" text null, "canceled_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "rayo_sms_schedule_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_rayo_sms_schedule_notification_id_unique" ON "rayo_sms_schedule" ("notification_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_rayo_sms_schedule_deleted_at" ON "rayo_sms_schedule" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "rayo_sms_schedule" cascade;`);
  }
}
