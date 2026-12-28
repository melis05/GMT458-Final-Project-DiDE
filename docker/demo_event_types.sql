-- Event types for a new database started with docker-compose.app.yml.
-- On a real installation, supervisors add event types in the Administration Panel.
INSERT INTO public.event_type (event_type_name, event_type_name_translations, active, "public_", is_point)
VALUES ('İzmarit', 'Cigarette butt', true, true, true),
       ('Çöp', 'Litter', true, true, true),
       ('Dolu çöp kutusu', 'Full trash bin', true, true, true),
       ('Cam kırığı', 'Broken glass', true, true, true),
       ('İnşaat atığı', 'Construction waste', true, true, true);
