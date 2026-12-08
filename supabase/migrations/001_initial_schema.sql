-- MR Daily Tracking Web App - Initial Database Schema, Views, RLS Policies, Storage & Auto-Close
-- Run this in Supabase SQL Editor (or via Supabase CLI migrations)

-- Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Companies (supports future multi-company / multi-admin expansion)
CREATE TABLE IF NOT EXISTS public.companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Master lists: Headquarters & Working Areas
CREATE TABLE IF NOT EXISTS public.hqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.working_areas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  hq_id UUID REFERENCES public.hqs(id) ON DELETE SET NULL,
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. App Settings (e.g., photo_required = true)
CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.app_settings (key, value)
VALUES
  ('photo_required', 'true'::jsonb),
  ('history_days_limit', '60'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- 4. Profiles (linked 1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  role TEXT NOT NULL CHECK (role IN ('mr', 'admin')),
  name TEXT NOT NULL,
  phone TEXT UNIQUE,
  email TEXT NOT NULL UNIQUE,
  hq_id UUID REFERENCES public.hqs(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  failed_pin_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT mr_must_have_phone CHECK (role <> 'mr' OR (phone IS NOT NULL AND length(trim(phone)) >= 10))
);

CREATE INDEX IF NOT EXISTS idx_profiles_role_active ON public.profiles(role, is_active);
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON public.profiles(phone);

-- 5. Day Logs (one per MR per IST date)
CREATE TABLE IF NOT EXISTS public.day_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  mr_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  log_date DATE NOT NULL,
  hq_name TEXT NOT NULL,
  working_areas TEXT[] NOT NULL DEFAULT '{}',
  joint_working TEXT,
  selfie_path TEXT,
  start_time TIMESTAMPTZ NOT NULL DEFAULT now(),
  start_lat DOUBLE PRECISION,
  start_lng DOUBLE PRECISION,
  start_accuracy_m DOUBLE PRECISION,
  start_location_label TEXT NOT NULL DEFAULT 'not captured',
  start_location_captured BOOLEAN NOT NULL DEFAULT false,
  end_time TIMESTAMPTZ,
  end_lat DOUBLE PRECISION,
  end_lng DOUBLE PRECISION,
  end_accuracy_m DOUBLE PRECISION,
  end_location_label TEXT,
  remarks TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  auto_closed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_mr_log_date UNIQUE (mr_id, log_date)
);

CREATE INDEX IF NOT EXISTS idx_day_logs_date_mr ON public.day_logs(log_date, mr_id);
CREATE INDEX IF NOT EXISTS idx_day_logs_status_date ON public.day_logs(status, log_date);

-- 6. Visits
CREATE TABLE IF NOT EXISTS public.visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL UNIQUE,
  day_log_id UUID NOT NULL REFERENCES public.day_logs(id) ON DELETE CASCADE,
  mr_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  log_date DATE NOT NULL,
  photo_path TEXT,
  person_met TEXT NOT NULL,
  firm_name TEXT NOT NULL,
  place TEXT NOT NULL,
  visit_type TEXT NOT NULL CHECK (visit_type IN ('Chemist', 'Doctor', 'Stockist', 'Hospital')),
  is_productive BOOLEAN NOT NULL DEFAULT false,
  order_value NUMERIC(12, 2) NOT NULL DEFAULT 0,
  notes TEXT,
  client_time TIMESTAMPTZ NOT NULL,
  server_time TIMESTAMPTZ NOT NULL DEFAULT now(),
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  accuracy_m DOUBLE PRECISION,
  location_label TEXT NOT NULL DEFAULT 'not captured',
  location_captured BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT productive_requires_positive_order CHECK (
    (is_productive = false AND order_value = 0)
    OR (is_productive = true AND order_value > 0)
  )
);

CREATE INDEX IF NOT EXISTS idx_visits_day_log ON public.visits(day_log_id, server_time DESC);
CREATE INDEX IF NOT EXISTS idx_visits_mr_date ON public.visits(mr_id, log_date DESC);

-- 7. Audit Logs (tracks Admin edits / day reopens / MR changes)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  action TEXT NOT NULL,
  field_name TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id, created_at DESC);

-- 8. Helper Functions (IST timezone, updated_at trigger, role checks)
CREATE OR REPLACE FUNCTION public.ist_today()
RETURNS DATE
LANGUAGE sql
STABLE
AS $$
  SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date;
$$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_day_logs_updated_at ON public.day_logs;
CREATE TRIGGER trg_day_logs_updated_at
  BEFORE UPDATE ON public.day_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_visits_updated_at ON public.visits;
CREATE TRIGGER trg_visits_updated_at
  BEFORE UPDATE ON public.visits
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_mr()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'mr'
      AND is_active = true
  );
$$;

-- 9. Centralized Day Totals View (TC, PC, POB in one SQL definition)
CREATE OR REPLACE VIEW public.day_log_totals AS
SELECT
  dl.id AS day_log_id,
  dl.mr_id,
  dl.log_date,
  dl.hq_name,
  dl.working_areas,
  dl.joint_working,
  dl.start_time,
  dl.end_time,
  dl.status,
  dl.auto_closed,
  COUNT(v.id)::INTEGER AS tc,
  COUNT(v.id) FILTER (WHERE v.is_productive = true)::INTEGER AS pc,
  COALESCE(SUM(v.order_value) FILTER (WHERE v.is_productive = true), 0)::NUMERIC(12, 2) AS pob
FROM public.day_logs dl
LEFT JOIN public.visits v ON v.day_log_id = dl.id
GROUP BY dl.id;

-- 10. Auto-Close Function for 11:59 PM IST
CREATE OR REPLACE FUNCTION public.auto_close_open_days(target_date DATE DEFAULT public.ist_today())
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  closed_count INTEGER := 0;
BEGIN
  UPDATE public.day_logs
  SET
    status = 'closed',
    end_time = COALESCE(end_time, now()),
    auto_closed = true,
    remarks = CASE
      WHEN remarks IS NULL OR trim(remarks) = '' THEN 'Auto-closed at 11:59 PM IST'
      ELSE remarks || ' | Auto-closed at 11:59 PM IST'
    END
  WHERE status = 'open'
    AND log_date <= target_date;

  GET DIAGNOSTICS closed_count = ROW_COUNT;
  RETURN closed_count;
END;
$$;

-- Optional pg_cron setup (run if pg_cron extension is enabled on Supabase; 18:29 UTC = 23:59 IST)
-- SELECT cron.schedule('auto-close-mr-days-ist', '29 18 * * *', $$SELECT public.auto_close_open_days(public.ist_today());$$);

-- 11. Row Level Security (RLS) Policies
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.working_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.day_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Companies
DROP POLICY IF EXISTS companies_admin_all ON public.companies;
CREATE POLICY companies_admin_all ON public.companies
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- HQs
DROP POLICY IF EXISTS hqs_read_authenticated ON public.hqs;
CREATE POLICY hqs_read_authenticated ON public.hqs
  FOR SELECT USING (public.is_admin() OR public.is_active_mr());

DROP POLICY IF EXISTS hqs_admin_write ON public.hqs;
CREATE POLICY hqs_admin_write ON public.hqs
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Working Areas
DROP POLICY IF EXISTS working_areas_read_authenticated ON public.working_areas;
CREATE POLICY working_areas_read_authenticated ON public.working_areas
  FOR SELECT USING (public.is_admin() OR public.is_active_mr());

DROP POLICY IF EXISTS working_areas_admin_write ON public.working_areas;
CREATE POLICY working_areas_admin_write ON public.working_areas
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- App Settings
DROP POLICY IF EXISTS app_settings_read_authenticated ON public.app_settings;
CREATE POLICY app_settings_read_authenticated ON public.app_settings
  FOR SELECT USING (public.is_admin() OR public.is_active_mr());

DROP POLICY IF EXISTS app_settings_admin_write ON public.app_settings;
CREATE POLICY app_settings_admin_write ON public.app_settings
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Profiles (MR sees ONLY self; Admin sees and manages all)
DROP POLICY IF EXISTS profiles_mr_select_self ON public.profiles;
CREATE POLICY profiles_mr_select_self ON public.profiles
  FOR SELECT USING (id = auth.uid() AND is_active = true);

DROP POLICY IF EXISTS profiles_admin_all ON public.profiles;
CREATE POLICY profiles_admin_all ON public.profiles
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Day Logs (MR sees/creates/updates ONLY own open today log; Admin has full access)
DROP POLICY IF EXISTS day_logs_mr_select_own ON public.day_logs;
CREATE POLICY day_logs_mr_select_own ON public.day_logs
  FOR SELECT USING (mr_id = auth.uid() AND public.is_active_mr());

DROP POLICY IF EXISTS day_logs_mr_insert_own ON public.day_logs;
CREATE POLICY day_logs_mr_insert_own ON public.day_logs
  FOR INSERT WITH CHECK (
    mr_id = auth.uid()
    AND public.is_active_mr()
    AND log_date = public.ist_today()
    AND status = 'open'
  );

DROP POLICY IF EXISTS day_logs_mr_update_own_open ON public.day_logs;
CREATE POLICY day_logs_mr_update_own_open ON public.day_logs
  FOR UPDATE USING (
    mr_id = auth.uid()
    AND public.is_active_mr()
    AND status = 'open'
    AND log_date = public.ist_today()
  )
  WITH CHECK (
    mr_id = auth.uid()
    AND public.is_active_mr()
    AND log_date = public.ist_today()
  );

DROP POLICY IF EXISTS day_logs_admin_all ON public.day_logs;
CREATE POLICY day_logs_admin_all ON public.day_logs
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Visits (MR sees own; inserts/updates/deletes ONLY when parent day_log is open and today)
DROP POLICY IF EXISTS visits_mr_select_own ON public.visits;
CREATE POLICY visits_mr_select_own ON public.visits
  FOR SELECT USING (mr_id = auth.uid() AND public.is_active_mr());

DROP POLICY IF EXISTS visits_mr_insert_own_open ON public.visits;
CREATE POLICY visits_mr_insert_own_open ON public.visits
  FOR INSERT WITH CHECK (
    mr_id = auth.uid()
    AND public.is_active_mr()
    AND log_date = public.ist_today()
    AND EXISTS (
      SELECT 1 FROM public.day_logs dl
      WHERE dl.id = day_log_id
        AND dl.mr_id = auth.uid()
        AND dl.log_date = public.ist_today()
        AND dl.status = 'open'
    )
  );

DROP POLICY IF EXISTS visits_mr_update_own_open ON public.visits;
CREATE POLICY visits_mr_update_own_open ON public.visits
  FOR UPDATE USING (
    mr_id = auth.uid()
    AND public.is_active_mr()
    AND log_date = public.ist_today()
    AND EXISTS (
      SELECT 1 FROM public.day_logs dl
      WHERE dl.id = day_log_id
        AND dl.mr_id = auth.uid()
        AND dl.log_date = public.ist_today()
        AND dl.status = 'open'
    )
  )
  WITH CHECK (
    mr_id = auth.uid()
    AND public.is_active_mr()
    AND log_date = public.ist_today()
    AND EXISTS (
      SELECT 1 FROM public.day_logs dl
      WHERE dl.id = day_log_id
        AND dl.mr_id = auth.uid()
        AND dl.log_date = public.ist_today()
        AND dl.status = 'open'
    )
  );

DROP POLICY IF EXISTS visits_mr_delete_own_open ON public.visits;
CREATE POLICY visits_mr_delete_own_open ON public.visits
  FOR DELETE USING (
    mr_id = auth.uid()
    AND public.is_active_mr()
    AND log_date = public.ist_today()
    AND EXISTS (
      SELECT 1 FROM public.day_logs dl
      WHERE dl.id = day_log_id
        AND dl.mr_id = auth.uid()
        AND dl.log_date = public.ist_today()
        AND dl.status = 'open'
    )
  );

DROP POLICY IF EXISTS visits_admin_all ON public.visits;
CREATE POLICY visits_admin_all ON public.visits
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Audit Logs (Admin only)
DROP POLICY IF EXISTS audit_logs_admin_all ON public.audit_logs;
CREATE POLICY audit_logs_admin_all ON public.audit_logs
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 12. Private Storage Bucket for Photos (never public!)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'visit-photos',
  'visit-photos',
  false,
  2097152, -- 2 MB hard limit (client compresses to ~300 KB)
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET public = false;

-- Storage RLS: MR can upload & view ONLY inside folder {auth.uid()}/...; Admin can access all
DROP POLICY IF EXISTS storage_mr_upload_own ON storage.objects;
CREATE POLICY storage_mr_upload_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'visit-photos'
    AND public.is_active_mr()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS storage_mr_select_own ON storage.objects;
CREATE POLICY storage_mr_select_own ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'visit-photos'
    AND (
      public.is_admin()
      OR (public.is_active_mr() AND (storage.foldername(name))[1] = auth.uid()::text)
    )
  );

DROP POLICY IF EXISTS storage_admin_manage ON storage.objects;
CREATE POLICY storage_admin_manage ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'visit-photos' AND public.is_admin())
  WITH CHECK (bucket_id = 'visit-photos' AND public.is_admin());
