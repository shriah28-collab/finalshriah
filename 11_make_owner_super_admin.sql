-- Run this ONLY after you have created your first login in the app.
-- Replace owner@example.com below with the email you signed up with.
INSERT INTO public.user_roles (user_id, role)
SELECT u.id, r.role::public.app_role
FROM auth.users u
CROSS JOIN (VALUES ('super_admin'), ('admin'), ('manager')) AS r(role)
WHERE u.email = 'owner@example.com'
  AND NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = u.id AND ur.role = r.role::public.app_role);
