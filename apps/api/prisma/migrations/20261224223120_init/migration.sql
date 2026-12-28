-- Generado por Prisma a partir de schema.prisma
create type "appointment_status" as enum ('CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

create type "appointment_source" as enum ('WHATSAPP_WEB', 'ADMIN');

create table "business_settings" (
    "id" smallint not null default 1,
    "name" text not null default 'Barber Mafia',
    "address" text not null,
    "timezone" text not null default 'America/Bogota',
    "slot_minutes" integer not null default 15,
    "buffer_minutes" integer not null default 0,
    "min_lead_minutes" integer not null default 60,
    "horizon_days" integer not null default 14,
    "token_ttl_hours" integer not null default 24,
    "max_links_per_hour" integer not null default 5,
    "max_active_bookings_per_customer" integer not null default 2,
    "whatsapp_number" text not null,
    "updated_at" timestamptz not null default current_timestamp,

    constraint "business_settings_pkey" primary key ("id")
);

create table "admin_users" (
    "id" uuid not null default gen_random_uuid(),
    "email" text not null,
    "password_hash" text not null,
    "name" text not null,
    "failed_login_count" integer not null default 0,
    "locked_until" timestamptz,
    "last_login_at" timestamptz,
    "created_at" timestamptz not null default current_timestamp,
    "updated_at" timestamptz not null default current_timestamp,

    constraint "admin_users_pkey" primary key ("id")
);

create table "refresh_tokens" (
    "id" uuid not null default gen_random_uuid(),
    "admin_user_id" uuid not null,
    "token_hash" char(64) not null,
    "family_id" uuid not null,
    "expires_at" timestamptz not null,
    "revoked_at" timestamptz,
    "replaced_by_id" uuid,
    "user_agent" text,
    "created_at" timestamptz not null default current_timestamp,

    constraint "refresh_tokens_pkey" primary key ("id")
);

create table "barbers" (
    "id" uuid not null default gen_random_uuid(),
    "name" text not null,
    "photo_url" text,
    "display_order" integer not null default 0,
    "is_active" boolean not null default true,
    "created_at" timestamptz not null default current_timestamp,
    "updated_at" timestamptz not null default current_timestamp,

    constraint "barbers_pkey" primary key ("id")
);

create table "services" (
    "id" uuid not null default gen_random_uuid(),
    "name" text not null,
    "description" text not null default '',
    "duration_minutes" integer not null,
    "price_cop" integer not null,
    "display_order" integer not null default 0,
    "is_active" boolean not null default true,
    "created_at" timestamptz not null default current_timestamp,
    "updated_at" timestamptz not null default current_timestamp,

    constraint "services_pkey" primary key ("id")
);

create table "working_hours" (
    "id" uuid not null default gen_random_uuid(),
    "barber_id" uuid not null,
    "weekday" smallint not null,
    "start_minute" integer not null,
    "end_minute" integer not null,

    constraint "working_hours_pkey" primary key ("id")
);

create table "time_off" (
    "id" uuid not null default gen_random_uuid(),
    "barber_id" uuid,
    "starts_at" timestamptz not null,
    "ends_at" timestamptz not null,
    "reason" text,
    "created_at" timestamptz not null default current_timestamp,

    constraint "time_off_pkey" primary key ("id")
);

create table "customers" (
    "id" uuid not null default gen_random_uuid(),
    "wa_id" text not null,
    "name" text not null default 'Cliente',
    "last_inbound_at" timestamptz,
    "created_at" timestamptz not null default current_timestamp,
    "updated_at" timestamptz not null default current_timestamp,

    constraint "customers_pkey" primary key ("id")
);

create table "booking_tokens" (
    "id" uuid not null default gen_random_uuid(),
    "customer_id" uuid not null,
    "token_hash" char(64) not null,
    "expires_at" timestamptz not null,
    "used_at" timestamptz,
    "revoked_at" timestamptz,
    "appointment_id" uuid,
    "created_at" timestamptz not null default current_timestamp,

    constraint "booking_tokens_pkey" primary key ("id")
);

create table "appointments" (
    "id" uuid not null default gen_random_uuid(),
    "customer_id" uuid not null,
    "barber_id" uuid not null,
    "service_id" uuid not null,
    "starts_at" timestamptz not null,
    "ends_at" timestamptz not null,
    "blocked_until" timestamptz not null,
    "status" "appointment_status" not null default 'CONFIRMED',
    "source" "appointment_source" not null,
    "customer_name" text not null,
    "service_name" text not null,
    "duration_minutes" integer not null,
    "price_cop" integer not null,
    "idempotency_key" uuid,
    "completed_at" timestamptz,
    "cancelled_at" timestamptz,
    "cancel_reason" text,
    "created_at" timestamptz not null default current_timestamp,
    "updated_at" timestamptz not null default current_timestamp,

    constraint "appointments_pkey" primary key ("id")
);

create table "outbox_messages" (
    "id" uuid not null default gen_random_uuid(),
    "kind" text not null,
    "to_wa_id" text not null,
    "payload" jsonb,
    "status" text not null,
    "attempts" integer not null default 0,
    "next_attempt_at" timestamptz not null default current_timestamp,
    "locked_at" timestamptz,
    "last_error" text,
    "provider_message_id" text,
    "dedupe_key" text not null,
    "created_at" timestamptz not null default current_timestamp,
    "sent_at" timestamptz,

    constraint "outbox_messages_pkey" primary key ("id")
);

create table "webhook_events" (
    "provider_message_id" text not null,
    "received_at" timestamptz not null default current_timestamp,
    "processed_at" timestamptz,

    constraint "webhook_events_pkey" primary key ("provider_message_id")
);

create table "audit_log" (
    "id" uuid not null default gen_random_uuid(),
    "actor_type" text not null,
    "actor_id" uuid,
    "action" text not null,
    "entity_type" text,
    "entity_id" uuid,
    "metadata" jsonb,
    "created_at" timestamptz not null default current_timestamp,

    constraint "audit_log_pkey" primary key ("id")
);

-- Índices
create unique index "admin_users_email_key" on "admin_users"("email");
create unique index "refresh_tokens_token_hash_key" on "refresh_tokens"("token_hash");
create unique index "services_name_key" on "services"("name");
create index "time_off_barber_id_starts_at_ends_at_idx" on "time_off"("barber_id", "starts_at", "ends_at");
create unique index "customers_wa_id_key" on "customers"("wa_id");
create unique index "booking_tokens_token_hash_key" on "booking_tokens"("token_hash");
create unique index "booking_tokens_appointment_id_key" on "booking_tokens"("appointment_id");
create index "booking_tokens_customer_id_created_at_idx" on "booking_tokens"("customer_id", "created_at");
create unique index "appointments_idempotency_key_key" on "appointments"("idempotency_key");
create index "appointments_barber_id_starts_at_idx" on "appointments"("barber_id", "starts_at");
create index "appointments_customer_id_status_starts_at_idx" on "appointments"("customer_id", "status", "starts_at");
create index "appointments_starts_at_idx" on "appointments"("starts_at");
create unique index "outbox_messages_dedupe_key_key" on "outbox_messages"("dedupe_key");

-- Claves ajenas
alter table "refresh_tokens" add constraint "refresh_tokens_admin_user_id_fkey" foreign key ("admin_user_id") references "admin_users"("id") on delete cascade on update cascade;
alter table "refresh_tokens" add constraint "refresh_tokens_replaced_by_id_fkey" foreign key ("replaced_by_id") references "refresh_tokens"("id") on delete set null on update cascade;
alter table "working_hours" add constraint "working_hours_barber_id_fkey" foreign key ("barber_id") references "barbers"("id") on delete cascade on update cascade;
alter table "time_off" add constraint "time_off_barber_id_fkey" foreign key ("barber_id") references "barbers"("id") on delete cascade on update cascade;
alter table "booking_tokens" add constraint "booking_tokens_customer_id_fkey" foreign key ("customer_id") references "customers"("id") on delete restrict on update cascade;
alter table "booking_tokens" add constraint "booking_tokens_appointment_id_fkey" foreign key ("appointment_id") references "appointments"("id") on delete set null on update cascade;
alter table "appointments" add constraint "appointments_customer_id_fkey" foreign key ("customer_id") references "customers"("id") on delete restrict on update cascade;
alter table "appointments" add constraint "appointments_barber_id_fkey" foreign key ("barber_id") references "barbers"("id") on delete restrict on update cascade;
alter table "appointments" add constraint "appointments_service_id_fkey" foreign key ("service_id") references "services"("id") on delete restrict on update cascade;

-- Escrito a mano: Prisma no expresa CHECK, EXCLUDE ni índices parciales

alter table business_settings
  add constraint business_settings_id_check check (id = 1),
  add constraint business_settings_slot_minutes_check check (slot_minutes in (5, 10, 15, 20, 30, 60)),
  add constraint business_settings_buffer_minutes_check check (buffer_minutes between 0 and 60),
  add constraint business_settings_min_lead_minutes_check check (min_lead_minutes between 0 and 1440),
  add constraint business_settings_horizon_days_check check (horizon_days between 1 and 90),
  add constraint business_settings_token_ttl_hours_check check (token_ttl_hours between 1 and 72),
  add constraint business_settings_max_links_per_hour_check check (max_links_per_hour between 1 and 20),
  add constraint business_settings_max_active_bookings_check check (max_active_bookings_per_customer between 1 and 10);

alter table barbers
  add constraint barbers_name_check check (char_length(name) between 2 and 40);

alter table services
  add constraint services_name_check check (char_length(name) between 2 and 40),
  add constraint services_duration_minutes_check check (duration_minutes between 5 and 480 and duration_minutes % 5 = 0),
  add constraint services_price_cop_check check (price_cop >= 0);

alter table working_hours
  add constraint working_hours_weekday_check check (weekday between 1 and 7),
  add constraint working_hours_start_minute_check check (start_minute between 0 and 1439),
  add constraint working_hours_end_minute_check check (end_minute between 1 and 1440 and end_minute > start_minute);

alter table time_off
  add constraint time_off_ends_at_check check (ends_at > starts_at);

alter table customers
  add constraint customers_wa_id_check check (wa_id ~ '^[0-9]{8,15}$');

alter table appointments
  add constraint appointments_ends_at_check check (ends_at > starts_at),
  add constraint appointments_blocked_until_check check (blocked_until >= ends_at);

-- Permite usar uuid y enteros con "=" dentro de un índice gist
create extension if not exists btree_gist;

-- Sin tramos solapados para el mismo barbero y día
alter table working_hours add constraint working_hours_no_overlap
  exclude using gist (barber_id with =, weekday with =, int4range(start_minute, end_minute) with &&);

-- RN-08: nunca dos citas activas del mismo barbero solapadas
alter table appointments add constraint appointments_no_overlap
  exclude using gist (
    barber_id with =,
    tstzrange(starts_at, blocked_until, '[)') with &&
  ) where (status = 'CONFIRMED');

-- Mensajes que el worker todavía tiene que enviar
create index outbox_messages_pending_idx on outbox_messages (next_attempt_at)
  where status in ('PENDING', 'SENDING');
