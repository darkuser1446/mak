-- Seed initial company, HQs, and working areas
INSERT INTO public.companies (id, name)
VALUES ('00000000-0000-0000-0000-000000000001', 'Pharma Field Force')
ON CONFLICT DO NOTHING;

INSERT INTO public.hqs (company_id, name)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'Shri Muktsar Sahib'),
  ('00000000-0000-0000-0000-000000000001', 'Bathinda'),
  ('00000000-0000-0000-0000-000000000001', 'Faridkot'),
  ('00000000-0000-0000-0000-000000000001', 'Fazilka')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.working_areas (company_id, name, hq_id)
SELECT '00000000-0000-0000-0000-000000000001', v.area_name, h.id
FROM (
  VALUES
    ('Shri Muktsar Sahib', 'Shri Muktsar Sahib'),
    ('Malout', 'Shri Muktsar Sahib'),
    ('Gidderbaha', 'Shri Muktsar Sahib'),
    ('Jalalabad', 'Fazilka'),
    ('Abohar', 'Fazilka'),
    ('Kotkapura', 'Faridkot'),
    ('Jaito', 'Faridkot'),
    ('Rampura Phul', 'Bathinda'),
    ('Goniana', 'Bathinda')
) AS v(area_name, hq_name)
LEFT JOIN public.hqs h ON h.name = v.hq_name
ON CONFLICT (name) DO NOTHING;
