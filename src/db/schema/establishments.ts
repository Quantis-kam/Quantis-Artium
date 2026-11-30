import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  establishmentStatusEnum,
  establishmentTypeEnum,
  subscriptionPlanEnum,
} from './enums';

export interface EstablishmentBranding {
  primaryColor?: string;
  accentColor?: string;
  logoKey?: string;
  tagline?: string;
  customDomain?: string | null;
  hideQuantisBranding?: boolean;
  supportEmail?: string | null;
}

export const establishments = pgTable(
  'establishments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    type: establishmentTypeEnum('type').notNull(),
    plan: subscriptionPlanEnum('plan').default('essentiel').notNull(),
    status: establishmentStatusEnum('status').default('draft').notNull(),
    description: text('description'),
    city: text('city').notNull(),
    country: text('country').default('CI').notNull(),
    address: text('address'),
    phone: text('phone'),
    email: text('email'),
    websiteUrl: text('website_url'),
    coverImageKey: text('cover_image_key'),
    brandingJson: jsonb('branding_json').$type<EstablishmentBranding>(),
    defaultLocale: text('default_locale').default('fr').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('establishments_status_city_idx').on(table.status, table.city),
    index('establishments_type_idx').on(table.type),
  ]
);

export type Establishment = typeof establishments.$inferSelect;
export type NewEstablishment = typeof establishments.$inferInsert;

