-- Run this in Supabase SQL Editor AFTER creating the admin user in Supabase Auth (Authentication -> Users -> Add user)
-- Replace <ADMIN_AUTH_USER_UUID>, 'Admin Name', and 'admin@company.com' with the real user values.

INSERT INTO public.profiles (id, company_id, role, name, email, is_active)
VALUES (
  '<ADMIN_AUTH_USER_UUID>',
  '00000000-0000-0000-0000-000000000001',
  'admin',
  'Field Admin',
  'admin@company.com',
  true
)
ON CONFLICT (id) DO UPDATE
SET role = 'admin', is_active = true;
