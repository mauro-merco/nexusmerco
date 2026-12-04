-- Documentation snapshot: 2026-12-04, not evidence of deployment or validation.
-- Requires 00083. Preserve existing initiative data, votes and comments.
BEGIN;
INSERT INTO public.roadmap_initiatives (id, position, title, description, outcome, scope, status)
VALUES (
  'dec04202-6009-4300-8000-000000000001',
  11,
  'Revision visual de piezas: point & click en imagenes y videos',
  'Implementado en codigo, con activacion y validacion pendientes al 2026-12-04. MediaKit permite subir imagenes hasta 20 MiB y videos MP4/WebM hasta 300 MiB mediante TUS a Storage privado, conservar versiones y abrir una revision interna en popup con miniaturas. Incluye comentarios y respuestas sobre coordenadas normalizadas, tiempos de video, puntos arrastrables y resaltado conectado entre puntos y comentarios. No se declara desplegado ni comprobado en ejecucion.',
  'Reunir el feedback visual en la pieza y version correctas, con acceso Ver desde la actividad de la tarea, sin confundir invitados no verificados con integrantes autenticados ni un respaldo confirmado por una persona con una verificacion automatica de Drive.',
  'Implementado: enlaces revocables por pieza o coleccion de la entidad (solo piezas, incluidas futuras versiones); alias editable y avatar DiceBear de invitados persistidos en el navegador y marcados no verificados; actividad conectada al punto; borrado definitivo de version, respuestas, puntos y actividad, con proteccion de backups activos o confirmados y reparacion de ambiguedades SQL. Respaldos: ZIP mensual solo para staff en la vista general de Redes y ZIP por tarea al intentar cerrar; worker persistente, descarga de partes y subida manual a Drive con confirmacion humana. Pendiente antes de completar: aplicar 00089 a 00092 sobre los prerrequisitos 00086 a 00088, configurar Storage y worker, revisar permisos internos/publicos, reanudacion de subida, coordenadas y tiempos, revocacion, actividad Ver, borrado protegido y ciclo de respaldo/cierre en un entorno no productivo. Esta migracion 00093 publica la iniciativa para instalaciones existentes cuando se aplique sobre 00083; no activa por si misma la revision. Sin mutaciones de base en vivo ni tests, build, lint o checks durante esta documentacion.',
  'en_curso'
)
ON CONFLICT (id) DO NOTHING;
COMMIT;
