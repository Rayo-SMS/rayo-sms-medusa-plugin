import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261227105454 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "rayo_sms_setting" drop constraint if exists "rayo_sms_setting_key_unique";`,
    );
    this.addSql(
      `create table if not exists "rayo_sms_setting" ("id" text not null, "key" text not null, "value" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "rayo_sms_setting_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_rayo_sms_setting_key_unique" ON "rayo_sms_setting" ("key") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_rayo_sms_setting_deleted_at" ON "rayo_sms_setting" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "rayo_sms_setting" cascade;`);
  }
}
