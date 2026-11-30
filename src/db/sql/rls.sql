-- Quantis Atrium — Politiques RLS multi-établissements, contraintes composites
-- différées et déclencheurs updated_at. Script idempotent.

-- 1. Fonctions de contexte transactionnel (portée locale via set_config(..., true))
CREATE OR REPLACE FUNCTION public.app_current_establishment_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_establishment_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION public.app_current_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION public.app_is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(current_setting('app.is_platform_admin', true), 'false') = 'true';
$$;

CREATE OR REPLACE FUNCTION public.app_public_read()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(current_setting('app.public_read', true), 'false') = 'true';
$$;

CREATE OR REPLACE FUNCTION public.app_auth_lookup()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(current_setting('app.auth_lookup', true), 'false') = 'true';
$$;

-- 2. Contrainte composite différée pour tours.initial_scene_id (garantit le même établissement)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tours_initial_scene_fk'
  ) THEN
    ALTER TABLE public.tours
      ADD CONSTRAINT tours_initial_scene_fk
      FOREIGN KEY (establishment_id, initial_scene_id)
      REFERENCES public.scenes(establishment_id, id)
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
END
$$;

-- 3. Déclencheur automatique updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'establishments',
    'users',
    'establishment_members',
    'tours',
    'scenes',
    'hotspots',
    'capture_requests'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      tbl,
      tbl
    );
  END LOOP;
END
$$;

-- 4. Activation stricte de Row-Level Security (FORCE RLS sur toutes les tables)
ALTER TABLE public.establishments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.establishments FORCE ROW LEVEL SECURITY;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;

ALTER TABLE public.establishment_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.establishment_members FORCE ROW LEVEL SECURITY;

ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.tours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tours FORCE ROW LEVEL SECURITY;

ALTER TABLE public.scenes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scenes FORCE ROW LEVEL SECURITY;

ALTER TABLE public.hotspots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotspots FORCE ROW LEVEL SECURITY;

ALTER TABLE public.capture_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capture_requests FORCE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

-- 5. Politiques RLS — establishments
DROP POLICY IF EXISTS establishments_select_policy ON public.establishments;
CREATE POLICY establishments_select_policy ON public.establishments
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR id = public.app_current_establishment_id()
    OR (public.app_public_read() AND status = 'active')
    OR (
      public.app_auth_lookup()
      AND EXISTS (
        SELECT 1
        FROM public.establishment_members em
        WHERE em.establishment_id = establishments.id
          AND em.user_id = public.app_current_user_id()
          AND em.is_active = true
      )
    )
  );

DROP POLICY IF EXISTS establishments_insert_policy ON public.establishments;
CREATE POLICY establishments_insert_policy ON public.establishments
  FOR INSERT
  WITH CHECK (
    public.app_is_platform_admin()
    OR id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS establishments_update_policy ON public.establishments;
CREATE POLICY establishments_update_policy ON public.establishments
  FOR UPDATE
  USING (
    public.app_is_platform_admin()
    OR id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS establishments_delete_policy ON public.establishments;
CREATE POLICY establishments_delete_policy ON public.establishments
  FOR DELETE
  USING (
    public.app_is_platform_admin()
    OR id = public.app_current_establishment_id()
  );

-- 6. Politiques RLS — users
DROP POLICY IF EXISTS users_select_policy ON public.users;
CREATE POLICY users_select_policy ON public.users
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR public.app_auth_lookup()
    OR id = public.app_current_user_id()
    OR EXISTS (
      SELECT 1
      FROM public.establishment_members em
      WHERE em.user_id = users.id
        AND em.establishment_id = public.app_current_establishment_id()
    )
  );

DROP POLICY IF EXISTS users_insert_policy ON public.users;
CREATE POLICY users_insert_policy ON public.users
  FOR INSERT
  WITH CHECK (
    public.app_is_platform_admin()
    OR public.app_auth_lookup()
  );

DROP POLICY IF EXISTS users_update_policy ON public.users;
CREATE POLICY users_update_policy ON public.users
  FOR UPDATE
  USING (
    public.app_is_platform_admin()
    OR id = public.app_current_user_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR id = public.app_current_user_id()
  );

DROP POLICY IF EXISTS users_delete_policy ON public.users;
CREATE POLICY users_delete_policy ON public.users
  FOR DELETE
  USING (
    public.app_is_platform_admin()
    OR id = public.app_current_user_id()
  );

-- 7. Politiques RLS — establishment_members
DROP POLICY IF EXISTS establishment_members_select_policy ON public.establishment_members;
CREATE POLICY establishment_members_select_policy ON public.establishment_members
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      public.app_auth_lookup()
      AND user_id = public.app_current_user_id()
    )
  );

DROP POLICY IF EXISTS establishment_members_insert_policy ON public.establishment_members;
CREATE POLICY establishment_members_insert_policy ON public.establishment_members
  FOR INSERT
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS establishment_members_update_policy ON public.establishment_members;
CREATE POLICY establishment_members_update_policy ON public.establishment_members
  FOR UPDATE
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS establishment_members_delete_policy ON public.establishment_members;
CREATE POLICY establishment_members_delete_policy ON public.establishment_members
  FOR DELETE
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- 8. Politiques RLS — sessions
DROP POLICY IF EXISTS sessions_all_policy ON public.sessions;
CREATE POLICY sessions_all_policy ON public.sessions
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR public.app_auth_lookup()
    OR user_id = public.app_current_user_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR public.app_auth_lookup()
    OR user_id = public.app_current_user_id()
  );

-- 9. Politiques RLS — tours
DROP POLICY IF EXISTS tours_select_policy ON public.tours;
CREATE POLICY tours_select_policy ON public.tours
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      public.app_public_read()
      AND is_published = true
      AND EXISTS (
        SELECT 1
        FROM public.establishments e
        WHERE e.id = tours.establishment_id
          AND e.status = 'active'
      )
    )
  );

DROP POLICY IF EXISTS tours_insert_policy ON public.tours;
CREATE POLICY tours_insert_policy ON public.tours
  FOR INSERT
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS tours_update_policy ON public.tours;
CREATE POLICY tours_update_policy ON public.tours
  FOR UPDATE
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS tours_delete_policy ON public.tours;
CREATE POLICY tours_delete_policy ON public.tours
  FOR DELETE
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- 10. Politiques RLS — scenes
DROP POLICY IF EXISTS scenes_select_policy ON public.scenes;
CREATE POLICY scenes_select_policy ON public.scenes
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      public.app_public_read()
      AND EXISTS (
        SELECT 1
        FROM public.tours t
        JOIN public.establishments e ON e.id = t.establishment_id
        WHERE t.id = scenes.tour_id
          AND t.establishment_id = scenes.establishment_id
          AND t.is_published = true
          AND e.status = 'active'
      )
    )
  );

DROP POLICY IF EXISTS scenes_insert_policy ON public.scenes;
CREATE POLICY scenes_insert_policy ON public.scenes
  FOR INSERT
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS scenes_update_policy ON public.scenes;
CREATE POLICY scenes_update_policy ON public.scenes
  FOR UPDATE
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS scenes_delete_policy ON public.scenes;
CREATE POLICY scenes_delete_policy ON public.scenes
  FOR DELETE
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- 11. Politiques RLS — hotspots
DROP POLICY IF EXISTS hotspots_select_policy ON public.hotspots;
CREATE POLICY hotspots_select_policy ON public.hotspots
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      public.app_public_read()
      AND EXISTS (
        SELECT 1
        FROM public.scenes s
        JOIN public.tours t
          ON t.id = s.tour_id
         AND t.establishment_id = s.establishment_id
        JOIN public.establishments e ON e.id = t.establishment_id
        WHERE s.id = hotspots.scene_id
          AND s.establishment_id = hotspots.establishment_id
          AND t.is_published = true
          AND e.status = 'active'
      )
    )
  );

DROP POLICY IF EXISTS hotspots_insert_policy ON public.hotspots;
CREATE POLICY hotspots_insert_policy ON public.hotspots
  FOR INSERT
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS hotspots_update_policy ON public.hotspots;
CREATE POLICY hotspots_update_policy ON public.hotspots
  FOR UPDATE
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS hotspots_delete_policy ON public.hotspots;
CREATE POLICY hotspots_delete_policy ON public.hotspots
  FOR DELETE
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- 12. Politiques RLS — capture_requests
DROP POLICY IF EXISTS capture_requests_select_policy ON public.capture_requests;
CREATE POLICY capture_requests_select_policy ON public.capture_requests
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR (
      establishment_id IS NOT NULL
      AND establishment_id = public.app_current_establishment_id()
    )
    OR (
      requester_user_id IS NOT NULL
      AND requester_user_id = public.app_current_user_id()
    )
  );

DROP POLICY IF EXISTS capture_requests_insert_policy ON public.capture_requests;
CREATE POLICY capture_requests_insert_policy ON public.capture_requests
  FOR INSERT
  WITH CHECK (
    public.app_is_platform_admin()
    OR (
      establishment_id IS NOT NULL
      AND establishment_id = public.app_current_establishment_id()
    )
    OR (
      public.app_public_read()
      AND establishment_id IS NULL
      AND (
        requester_user_id IS NULL
        OR requester_user_id = public.app_current_user_id()
      )
    )
  );

DROP POLICY IF EXISTS capture_requests_update_policy ON public.capture_requests;
CREATE POLICY capture_requests_update_policy ON public.capture_requests
  FOR UPDATE
  USING (
    public.app_is_platform_admin()
    OR (
      establishment_id IS NOT NULL
      AND establishment_id = public.app_current_establishment_id()
    )
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR (
      establishment_id IS NOT NULL
      AND establishment_id = public.app_current_establishment_id()
    )
  );

DROP POLICY IF EXISTS capture_requests_delete_policy ON public.capture_requests;
CREATE POLICY capture_requests_delete_policy ON public.capture_requests
  FOR DELETE
  USING (
    public.app_is_platform_admin()
    OR (
      establishment_id IS NOT NULL
      AND establishment_id = public.app_current_establishment_id()
    )
  );

-- 13. Politiques RLS — audit_logs (ajout et lecture uniquement, immuable côté app)
DROP POLICY IF EXISTS audit_logs_select_policy ON public.audit_logs;
CREATE POLICY audit_logs_select_policy ON public.audit_logs
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS audit_logs_insert_policy ON public.audit_logs;
CREATE POLICY audit_logs_insert_policy ON public.audit_logs
  FOR INSERT
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- 14. Phase 2 — Clés étrangères composites inter-tables, déclencheurs et RLS

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_items_establishment_menu_item_fk') THEN
    ALTER TABLE public.order_items
      ADD CONSTRAINT order_items_establishment_menu_item_fk
      FOREIGN KEY (establishment_id, menu_item_id)
      REFERENCES public.menu_items(establishment_id, id)
      ON DELETE SET NULL (menu_item_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bookable_resources_establishment_scene_fk') THEN
    ALTER TABLE public.bookable_resources
      ADD CONSTRAINT bookable_resources_establishment_scene_fk
      FOREIGN KEY (establishment_id, scene_id)
      REFERENCES public.scenes(establishment_id, id)
      ON DELETE SET NULL (scene_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reservations_establishment_resource_fk') THEN
    ALTER TABLE public.reservations
      ADD CONSTRAINT reservations_establishment_resource_fk
      FOREIGN KEY (establishment_id, resource_id)
      REFERENCES public.bookable_resources(establishment_id, id)
      ON DELETE SET NULL (resource_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_tx_establishment_order_fk') THEN
    ALTER TABLE public.payment_transactions
      ADD CONSTRAINT payment_tx_establishment_order_fk
      FOREIGN KEY (establishment_id, order_id)
      REFERENCES public.orders(establishment_id, id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_tx_establishment_reservation_fk') THEN
    ALTER TABLE public.payment_transactions
      ADD CONSTRAINT payment_tx_establishment_reservation_fk
      FOREIGN KEY (establishment_id, reservation_id)
      REFERENCES public.reservations(establishment_id, id)
      ON DELETE RESTRICT;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'notification_logs_establishment_order_fk'
      AND confdeltype <> 'c'
  ) THEN
    ALTER TABLE public.notification_logs
      DROP CONSTRAINT notification_logs_establishment_order_fk;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_logs_establishment_order_fk') THEN
    ALTER TABLE public.notification_logs
      ADD CONSTRAINT notification_logs_establishment_order_fk
      FOREIGN KEY (establishment_id, order_id)
      REFERENCES public.orders(establishment_id, id)
      ON DELETE CASCADE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'notification_logs_establishment_reservation_fk'
      AND confdeltype <> 'c'
  ) THEN
    ALTER TABLE public.notification_logs
      DROP CONSTRAINT notification_logs_establishment_reservation_fk;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_logs_establishment_reservation_fk') THEN
    ALTER TABLE public.notification_logs
      ADD CONSTRAINT notification_logs_establishment_reservation_fk
      FOREIGN KEY (establishment_id, reservation_id)
      REFERENCES public.reservations(establishment_id, id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deliveries_establishment_order_fk') THEN
    ALTER TABLE public.deliveries
      ADD CONSTRAINT deliveries_establishment_order_fk
      FOREIGN KEY (establishment_id, order_id)
      REFERENCES public.orders(establishment_id, id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deliveries_establishment_zone_fk') THEN
    ALTER TABLE public.deliveries
      ADD CONSTRAINT deliveries_establishment_zone_fk
      FOREIGN KEY (establishment_id, zone_id)
      REFERENCES public.delivery_zones(establishment_id, id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deliveries_establishment_driver_fk') THEN
    ALTER TABLE public.deliveries
      ADD CONSTRAINT deliveries_establishment_driver_fk
      FOREIGN KEY (establishment_id, driver_id)
      REFERENCES public.delivery_drivers(establishment_id, id)
      ON DELETE SET NULL (driver_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'immersive_spaces_establishment_tour_fk') THEN
    ALTER TABLE public.immersive_spaces
      ADD CONSTRAINT immersive_spaces_establishment_tour_fk
      FOREIGN KEY (establishment_id, tour_id)
      REFERENCES public.tours(establishment_id, id)
      ON DELETE SET NULL (tour_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'spatial_pins_establishment_space_fk') THEN
    ALTER TABLE public.spatial_pins
      ADD CONSTRAINT spatial_pins_establishment_space_fk
      FOREIGN KEY (establishment_id, space_id)
      REFERENCES public.immersive_spaces(establishment_id, id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'spatial_pins_establishment_resource_fk') THEN
    ALTER TABLE public.spatial_pins
      ADD CONSTRAINT spatial_pins_establishment_resource_fk
      FOREIGN KEY (establishment_id, resource_id)
      REFERENCES public.bookable_resources(establishment_id, id)
      ON DELETE SET NULL (resource_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'spatial_pins_establishment_menu_item_fk') THEN
    ALTER TABLE public.spatial_pins
      ADD CONSTRAINT spatial_pins_establishment_menu_item_fk
      FOREIGN KEY (establishment_id, menu_item_id)
      REFERENCES public.menu_items(establishment_id, id)
      ON DELETE SET NULL (menu_item_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_items_establishment_menu_item_fk') THEN
    ALTER TABLE public.inventory_items
      ADD CONSTRAINT inventory_items_establishment_menu_item_fk
      FOREIGN KEY (establishment_id, menu_item_id)
      REFERENCES public.menu_items(establishment_id, id)
      ON DELETE SET NULL (menu_item_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_movements_establishment_item_fk') THEN
    ALTER TABLE public.inventory_movements
      ADD CONSTRAINT inventory_movements_establishment_item_fk
      FOREIGN KEY (establishment_id, item_id)
      REFERENCES public.inventory_items(establishment_id, id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_shifts_establishment_member_fk') THEN
    ALTER TABLE public.staff_shifts
      ADD CONSTRAINT staff_shifts_establishment_member_fk
      FOREIGN KEY (establishment_id, staff_user_id)
      REFERENCES public.establishment_members(establishment_id, user_id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'loyalty_tx_establishment_account_fk') THEN
    ALTER TABLE public.loyalty_transactions
      ADD CONSTRAINT loyalty_tx_establishment_account_fk
      FOREIGN KEY (establishment_id, account_id)
      REFERENCES public.loyalty_accounts(establishment_id, id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'loyalty_tx_establishment_order_fk') THEN
    ALTER TABLE public.loyalty_transactions
      ADD CONSTRAINT loyalty_tx_establishment_order_fk
      FOREIGN KEY (establishment_id, order_id)
      REFERENCES public.orders(establishment_id, id)
      ON DELETE SET NULL (order_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'loyalty_tx_establishment_reservation_fk') THEN
    ALTER TABLE public.loyalty_transactions
      ADD CONSTRAINT loyalty_tx_establishment_reservation_fk
      FOREIGN KEY (establishment_id, reservation_id)
      REFERENCES public.reservations(establishment_id, id)
      ON DELETE SET NULL (reservation_id);
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS cash_register_one_open_per_est_uq
  ON public.cash_register_sessions (establishment_id)
  WHERE status = 'open';

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'menu_categories',
    'menu_items',
    'orders',
    'bookable_resources',
    'reservations',
    'payment_transactions',
    'reviews',
    'delivery_zones',
    'delivery_drivers',
    'deliveries',
    'immersive_spaces',
    'spatial_pins',
    'inventory_items',
    'cash_register_sessions',
    'staff_shifts',
    'loyalty_accounts',
    'api_keys',
    'subscriptions'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      tbl,
      tbl
    );
  END LOOP;
END
$$;

ALTER TABLE public.menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_categories FORCE ROW LEVEL SECURITY;

ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bookable_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookable_resources FORCE ROW LEVEL SECURITY;

ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_logs FORCE ROW LEVEL SECURITY;

-- menu_categories
DROP POLICY IF EXISTS menu_categories_select_policy ON public.menu_categories;
CREATE POLICY menu_categories_select_policy ON public.menu_categories
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      public.app_public_read()
      AND is_active = true
      AND EXISTS (
        SELECT 1
        FROM public.establishments e
        WHERE e.id = menu_categories.establishment_id
          AND e.status = 'active'
      )
    )
  );

DROP POLICY IF EXISTS menu_categories_write_policy ON public.menu_categories;
CREATE POLICY menu_categories_write_policy ON public.menu_categories
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- menu_items
DROP POLICY IF EXISTS menu_items_select_policy ON public.menu_items;
CREATE POLICY menu_items_select_policy ON public.menu_items
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      public.app_public_read()
      AND EXISTS (
        SELECT 1
        FROM public.menu_categories mc
        JOIN public.establishments e ON e.id = mc.establishment_id
        WHERE mc.id = menu_items.category_id
          AND mc.establishment_id = menu_items.establishment_id
          AND mc.is_active = true
          AND e.status = 'active'
      )
    )
  );

DROP POLICY IF EXISTS menu_items_write_policy ON public.menu_items;
CREATE POLICY menu_items_write_policy ON public.menu_items
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- bookable_resources
DROP POLICY IF EXISTS bookable_resources_select_policy ON public.bookable_resources;
CREATE POLICY bookable_resources_select_policy ON public.bookable_resources
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      public.app_public_read()
      AND is_active = true
      AND EXISTS (
        SELECT 1
        FROM public.establishments e
        WHERE e.id = bookable_resources.establishment_id
          AND e.status = 'active'
      )
    )
  );

DROP POLICY IF EXISTS bookable_resources_write_policy ON public.bookable_resources;
CREATE POLICY bookable_resources_write_policy ON public.bookable_resources
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- orders
DROP POLICY IF EXISTS orders_select_policy ON public.orders;
CREATE POLICY orders_select_policy ON public.orders
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      customer_user_id IS NOT NULL
      AND customer_user_id = public.app_current_user_id()
    )
  );

DROP POLICY IF EXISTS orders_write_policy ON public.orders;
CREATE POLICY orders_write_policy ON public.orders
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- order_items
DROP POLICY IF EXISTS order_items_select_policy ON public.order_items;
CREATE POLICY order_items_select_policy ON public.order_items
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_items.order_id
        AND o.establishment_id = order_items.establishment_id
        AND o.customer_user_id IS NOT NULL
        AND o.customer_user_id = public.app_current_user_id()
    )
  );

DROP POLICY IF EXISTS order_items_write_policy ON public.order_items;
CREATE POLICY order_items_write_policy ON public.order_items
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- reservations
DROP POLICY IF EXISTS reservations_select_policy ON public.reservations;
CREATE POLICY reservations_select_policy ON public.reservations
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      customer_user_id IS NOT NULL
      AND customer_user_id = public.app_current_user_id()
    )
  );

DROP POLICY IF EXISTS reservations_write_policy ON public.reservations;
CREATE POLICY reservations_write_policy ON public.reservations
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- payment_transactions & notification_logs (pas de DELETE côté app)
DROP POLICY IF EXISTS payment_transactions_select_policy ON public.payment_transactions;
CREATE POLICY payment_transactions_select_policy ON public.payment_transactions
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS payment_transactions_insert_policy ON public.payment_transactions;
CREATE POLICY payment_transactions_insert_policy ON public.payment_transactions
  FOR INSERT
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS payment_transactions_update_policy ON public.payment_transactions;
CREATE POLICY payment_transactions_update_policy ON public.payment_transactions
  FOR UPDATE
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS notification_logs_select_policy ON public.notification_logs;
CREATE POLICY notification_logs_select_policy ON public.notification_logs
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS notification_logs_insert_policy ON public.notification_logs;
CREATE POLICY notification_logs_insert_policy ON public.notification_logs
  FOR INSERT
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS notification_logs_update_policy ON public.notification_logs;
CREATE POLICY notification_logs_update_policy ON public.notification_logs
  FOR UPDATE
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- 15. Phase 3 : Avis clients (reviews)
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reviews_select_policy ON public.reviews;
CREATE POLICY reviews_select_policy ON public.reviews
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      public.app_public_read()
      AND is_published = true
      AND EXISTS (
        SELECT 1
        FROM public.establishments e
        WHERE e.id = reviews.establishment_id
          AND e.status = 'active'
      )
    )
  );

DROP POLICY IF EXISTS reviews_write_policy ON public.reviews;
CREATE POLICY reviews_write_policy ON public.reviews
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- 16. Phase 4 : Zones, livreurs et courses de livraison
ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_zones FORCE ROW LEVEL SECURITY;

ALTER TABLE public.delivery_drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_drivers FORCE ROW LEVEL SECURITY;

ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliveries FORCE ROW LEVEL SECURITY;

-- delivery_zones (lecture publique autorisée pour zones actives d'établissements actifs)
DROP POLICY IF EXISTS delivery_zones_select_policy ON public.delivery_zones;
CREATE POLICY delivery_zones_select_policy ON public.delivery_zones
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      public.app_public_read()
      AND is_active = true
      AND EXISTS (
        SELECT 1
        FROM public.establishments e
        WHERE e.id = delivery_zones.establishment_id
          AND e.status = 'active'
      )
    )
  );

DROP POLICY IF EXISTS delivery_zones_write_policy ON public.delivery_zones;
CREATE POLICY delivery_zones_write_policy ON public.delivery_zones
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- delivery_drivers (strictement isolé par établissement)
DROP POLICY IF EXISTS delivery_drivers_select_policy ON public.delivery_drivers;
CREATE POLICY delivery_drivers_select_policy ON public.delivery_drivers
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS delivery_drivers_write_policy ON public.delivery_drivers;
CREATE POLICY delivery_drivers_write_policy ON public.delivery_drivers
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- deliveries (strictement isolé par établissement)
DROP POLICY IF EXISTS deliveries_select_policy ON public.deliveries;
CREATE POLICY deliveries_select_policy ON public.deliveries
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

DROP POLICY IF EXISTS deliveries_write_policy ON public.deliveries;
CREATE POLICY deliveries_write_policy ON public.deliveries
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- 17. Phase 5 : Espaces 3D immersifs et repères spatiaux
ALTER TABLE public.immersive_spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.immersive_spaces FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS immersive_spaces_select_policy ON public.immersive_spaces;
CREATE POLICY immersive_spaces_select_policy ON public.immersive_spaces
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      public.app_public_read()
      AND is_published = true
      AND EXISTS (
        SELECT 1 FROM public.establishments e
        WHERE e.id = establishment_id AND e.status = 'active'
      )
    )
  );

DROP POLICY IF EXISTS immersive_spaces_write_policy ON public.immersive_spaces;
CREATE POLICY immersive_spaces_write_policy ON public.immersive_spaces
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

ALTER TABLE public.spatial_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spatial_pins FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS spatial_pins_select_policy ON public.spatial_pins;
CREATE POLICY spatial_pins_select_policy ON public.spatial_pins
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR (
      public.app_public_read()
      AND EXISTS (
        SELECT 1
        FROM public.immersive_spaces s
        JOIN public.establishments e ON e.id = s.establishment_id
        WHERE s.establishment_id = spatial_pins.establishment_id
          AND s.id = spatial_pins.space_id
          AND s.is_published = true
          AND e.status = 'active'
      )
    )
  );

DROP POLICY IF EXISTS spatial_pins_write_policy ON public.spatial_pins;
CREATE POLICY spatial_pins_write_policy ON public.spatial_pins
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- 18. Phase 6 Module 6.1 : Gestion opérationnelle (Stocks, Caisse & Planning personnel)
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS inventory_items_tenant_policy ON public.inventory_items;
CREATE POLICY inventory_items_tenant_policy ON public.inventory_items
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS inventory_movements_tenant_policy ON public.inventory_movements;
CREATE POLICY inventory_movements_tenant_policy ON public.inventory_movements
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

ALTER TABLE public.cash_register_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_register_sessions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cash_register_sessions_tenant_policy ON public.cash_register_sessions;
CREATE POLICY cash_register_sessions_tenant_policy ON public.cash_register_sessions
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

ALTER TABLE public.staff_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_shifts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_shifts_tenant_policy ON public.staff_shifts;
CREATE POLICY staff_shifts_tenant_policy ON public.staff_shifts
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- 19. Phase 6 Module 6.2 : Programme de fidélité clients
ALTER TABLE public.loyalty_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_accounts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS loyalty_accounts_tenant_policy ON public.loyalty_accounts;
CREATE POLICY loyalty_accounts_tenant_policy ON public.loyalty_accounts
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

ALTER TABLE public.loyalty_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_transactions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS loyalty_transactions_tenant_policy ON public.loyalty_transactions;
CREATE POLICY loyalty_transactions_tenant_policy ON public.loyalty_transactions
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- 20. Phase 6 Module 6.3 : API publique développeurs & Abonnements SaaS
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_keys FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS api_keys_select_policy ON public.api_keys;
CREATE POLICY api_keys_select_policy ON public.api_keys
  FOR SELECT
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
    OR public.app_auth_lookup()
  );

DROP POLICY IF EXISTS api_keys_write_policy ON public.api_keys;
CREATE POLICY api_keys_write_policy ON public.api_keys
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscriptions_tenant_policy ON public.subscriptions;
CREATE POLICY subscriptions_tenant_policy ON public.subscriptions
  FOR ALL
  USING (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  )
  WITH CHECK (
    public.app_is_platform_admin()
    OR establishment_id = public.app_current_establishment_id()
  );

-- 21. Droits minimaux pour le rôle applicatif non-privilégié quantis_app
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'quantis_app') THEN
    GRANT USAGE ON SCHEMA public TO quantis_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      public.establishments,
      public.users,
      public.establishment_members,
      public.sessions,
      public.tours,
      public.scenes,
      public.hotspots,
      public.capture_requests,
      public.menu_categories,
      public.menu_items,
      public.orders,
      public.order_items,
      public.bookable_resources,
      public.reservations,
      public.reviews,
      public.delivery_zones,
      public.delivery_drivers,
      public.deliveries,
      public.immersive_spaces,
      public.spatial_pins,
      public.inventory_items,
      public.cash_register_sessions,
      public.staff_shifts,
      public.loyalty_accounts,
      public.api_keys,
      public.subscriptions
    TO quantis_app;
    GRANT SELECT, INSERT ON
      public.audit_logs,
      public.inventory_movements,
      public.loyalty_transactions
    TO quantis_app;
    GRANT SELECT, INSERT, UPDATE ON
      public.payment_transactions,
      public.notification_logs
    TO quantis_app;
    GRANT EXECUTE ON FUNCTION
      public.app_current_establishment_id(),
      public.app_current_user_id(),
      public.app_is_platform_admin(),
      public.app_public_read(),
      public.app_auth_lookup()
    TO quantis_app;
  END IF;
END
$$;

