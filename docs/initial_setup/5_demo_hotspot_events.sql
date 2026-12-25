-- OPTIONAL: synthetic events for trying out the hotspot (DBSCAN) feature.
-- These are randomly generated points, NOT real observations. Every row starts with "[DEMO]".
-- Run it once, after 1_database_tables.sql, 2_example_experts.sql and creating at least one event type.
--
-- To remove them again:
--   DELETE FROM public.event WHERE description LIKE '[DEMO]%';

BEGIN;
SELECT setseed(0.458);

WITH areas(name, lat, lng, n, spread_m, high_share) AS (
  VALUES ('A', 39.8690, 32.7350, 40, 14.0, 0.15),   -- many events, mostly low severity
         ('B', 39.8662, 32.7362, 25, 11.0, 0.75),   -- fewer events, mostly high severity
         ('C', 39.8640, 32.7335, 15, 10.0, 0.30),
         ('scattered', 39.8665, 32.7350, 60, 450.0, 0.20)
),
raw AS (
  SELECT a.*, 2 * pi() * random() AS angle,
         CASE WHEN a.name = 'scattered' THEN a.spread_m * sqrt(random())
              ELSE a.spread_m * sqrt(-2 * ln(1 - random())) END AS dist_m,
         random() AS r_sev, random() AS r_type
    FROM areas a CROSS JOIN LATERAL generate_series(1, a.n)
),
pts AS (
  SELECT name,
         lat + dist_m * sin(angle) / 111320.0 AS lat,
         lng + dist_m * cos(angle) / (111320.0 * cos(radians(lat))) AS lng,
         CASE WHEN r_sev < high_share THEN 3 WHEN r_sev < high_share + (1 - high_share) * 0.4 THEN 2 ELSE 1 END AS severity,
         r_type
    FROM raw
)
INSERT INTO public.event
  (latitude, longitude, event_type, description, geom, created_by_name, created_by_role_name, created_by_id,
   active, photo_urls, video_urls, last_agreed_date, severity)
SELECT p.lat, p.lng,
       (SELECT array_agg(event_type_id ORDER BY event_type_id) FROM public.event_type WHERE active)
         [1 + floor(p.r_type * (SELECT count(*) FROM public.event_type WHERE active))::int],
       '[DEMO] ' || p.name, ST_SetSRID(ST_MakePoint(p.lng, p.lat), 4326),
       u.username, u.role, u.id, true, '[]', '[]', now(), p.severity
  FROM pts p CROSS JOIN (SELECT username, role, id FROM public.users WHERE username = 'cbs1') u;

COMMIT;
