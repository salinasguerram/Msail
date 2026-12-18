# MSAIL LEAGUE

Plataforma internacional dedicada al mundo de la vela, de EXISSAILING LLC. Reúne en un solo lugar a navegantes, regatistas, propietarios, clubes, marinas y profesionales: calendario mundial de regatas, noticias y meteorología gratuitas, directorios de marinas y servicios, perfiles de navegantes y embarcaciones, y un planeta 3D interactivo para explorar todo por zona.

App móvil para iOS y Android (con versión web) construida con **React Native (Expo)** y un backend en **Django**.

En producción: la web en `https://msail-league.vercel.app` y la API y el panel en `https://msail-api.vercel.app`.

## Qué tiene

- **Gratis:** inicio con el planeta 3D, calendario mundial de regatas, noticias, meteorología (viento y olas), directorios de marinas y profesionales, perfiles de navegantes y barcos, avisos (notificaciones) y **Ofertas** (avisos de trabajo, venta de barcos, salidas a navegar y proyectos, revisados por el equipo).
- **MSAIL Premium** (suscripción con Stripe): MSailing (videos, tips, lecciones y la Fundación), **Sailor Chat** (transmisiones en vivo, videos y podcasts de canales oficiales), el ranking completo, la flota y el track de cada regata, comprar y vender en la Tienda, pedir amarre y presupuestos, y ver el contacto de marinas y profesionales.
- **Para profesionales y vendedores:** publicar su servicio o su tienda desde la app; el equipo lo aprueba desde el panel.
- **Panel de administración** (`/admin/`): todo el contenido se carga y se modera desde ahí, con contadores de lo pendiente.

## Estructura

```
backend/   API en Django + Django REST Framework
  apps/accounts       usuarios, autenticación, códigos por email, roles del staff
  apps/geo            países y regiones náuticas
  apps/sailing        clubes y clases de embarcación (catálogos)
  apps/profiles       perfil de navegante, resultados y fotos
  apps/boats          embarcaciones, tripulación y fotos
  apps/events         regatas: calendario, inscripción, resultados, track y fotos
  apps/news           noticias (con su fuente)
  apps/weather        pronóstico de viento y olas (Open-Meteo)
  apps/map            planeta 3D: puntos de regatas, marinas, clubes y profesionales
  apps/marinas        marinas y pedidos de amarre
  apps/professionals  profesionales, reseñas, pedidos de presupuesto y «Publicar servicio»
  apps/store          tienda: vendedores, productos, pedidos y pagos
  apps/offers         Ofertas: avisos de los navegantes y «Me interesa»
  apps/sailorchat     Sailor Chat: transmisiones, videos y podcasts
  apps/msailing       MSailing: secciones, videos y lecciones, la Fundación
  apps/ranking        ranking de navegantes
  apps/premium        planes y suscripciones (Stripe)
  apps/notifications  avisos en la app y notificaciones push
  apps/moderation     reportes y bloqueos entre usuarios
  apps/legal          privacidad y términos
  apps/core           imágenes, almacenamiento, RLS de Supabase y tareas programadas
  config/             settings, URLs, email y panel de administración
app/       App en Expo / React Native (iOS, Android y web)
  src/app         pantallas (Expo Router)
  src/api         cliente de la API
  src/components  componentes de interfaz
  src/i18n        traducciones (es / en)
  src/theme       colores y tipografía
```

## Cómo correrlo en local

Requisitos: Python 3.12, Node 22.

**Backend**

```bash
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python manage.py migrate
.venv\Scripts\python manage.py createsuperuser
.venv\Scripts\python manage.py runserver 0.0.0.0:8000
```

- API: `http://localhost:8000/api/`
- Panel de administración: `http://localhost:8000/admin/`
- Sin `.env`, usa SQLite local y muestra los emails en la consola. Ver `backend/.env.example` para Supabase, el envío de emails, Stripe y login social.
- **Cuidado:** si `backend/.env` tiene el `DATABASE_URL` de Supabase, `manage.py` trabaja sobre la base de **producción**. Para probar en local, vaciarlo al correr: `DATABASE_URL= SUPABASE_STORAGE_BUCKET= EMAIL_PROVIDER=console python manage.py runserver` (así tampoco salen emails de verdad).
- Con `PREMIUM_GATE=false` se apaga el bloqueo de Premium (útil para probar todo sin suscripción).

**Datos reales de ejemplo** (todos se pueden correr varias veces; en este orden):

```bash
python manage.py seed_base            # países, regiones náuticas y clases de embarcación
python manage.py seed_clubs           # clubes náuticos
python manage.py seed_events          # calendario de regatas
python manage.py seed_news            # noticias con su fuente
python manage.py seed_photos          # fotos con licencia abierta (Wikimedia Commons)
python manage.py seed_marinas
python manage.py seed_professionals
python manage.py seed_msailing
python manage.py seed_sailorchat      # transmisiones 2027, videos y podcasts reales
python manage.py seed_premium         # planes de MSAIL Premium
python manage.py seed_legal
python manage.py setup_roles          # grupos y permisos del staff
```

Los `seed_demo_*` cargan datos de prueba (track, ranking, tienda) y no van en producción.

**App**

```bash
cd app
npm install
npx expo start
```

- `w` abre la versión web.
- En el celular: Expo Go + QR. Crear `app/.env` con `EXPO_PUBLIC_API_URL=http://<IP-de-la-PC>:8000/api` (ver `app/.env.example`).

**Tests y chequeos**

```bash
cd backend
.venv\Scripts\python manage.py test
cd ../app
npx tsc --noEmit
npx eslint src
```

## Servicios externos

| Servicio | Uso |
|---|---|
| Supabase | Base de datos PostgreSQL y almacenamiento de fotos |
| Vercel | Publicación de la API y de la web, y tareas diarias (recordatorios de regatas, pagos a vendedores) |
| Stripe | Cobro de MSAIL Premium y pagos de la Tienda |
| Resend (o SendGrid / Brevo / SMTP) | Emails: verificación, recuperación, avisos y solicitudes. Ver `backend/.env.example` |
| Open-Meteo | Pronóstico de viento y olas (gratis, sin clave) |
| OpenStreetMap (Nominatim) | Ubicar en el mapa las ciudades de avisos y servicios |
| Google Cloud / Apple Developer | Login social y publicación en las tiendas |
| Expo (EAS) | Builds y envío a las tiendas |

## Propiedad

Código propiedad de EXISSAILING LLC. Todos los derechos reservados.

## Publicar en Vercel

El repo tiene dos partes y en Vercel van como **dos proyectos** del mismo repositorio (cada uno con su *Root Directory*):

| Proyecto | Root Directory | Qué es |
|---|---|---|
| `msail-api` | `backend` | Django (API y panel de administración). Vercel lo detecta solo por `manage.py`. |
| `msail-league` | `app` | La app en su versión web (Expo). Usa `app/vercel.json`. |

**1. Backend (`msail-api`)** — Variables de entorno (Settings → Environment Variables):

- `DJANGO_SECRET_KEY`: una clave larga y aleatoria.
- `DATABASE_URL`: la misma de `backend/.env` (Supabase, *Session pooler*, puerto 5432).
- `CSRF_TRUSTED_ORIGINS`: `https://msail-api.vercel.app` (la dirección del backend, para entrar al panel).
- `CORS_ALLOWED_ORIGINS` y `FRONTEND_URL`: `https://msail-league.vercel.app` (la dirección de la web).
- `CRON_SECRET`: clave para las tareas diarias de `backend/vercel.json`.
- Las de Supabase Storage y email, iguales que en `backend/.env`.

Las migraciones no se corren solas: después de cambios en los modelos, correr `python manage.py migrate` desde la PC con el `DATABASE_URL` de Supabase, **antes** de subir el código (si no, la API nueva falla contra la base vieja). Las tablas nuevas quedan con RLS activado solas.

**2. Web (`msail-league`)** — Variable de entorno: `EXPO_PUBLIC_API_URL` = `https://msail-api.vercel.app/api`.
Se lee al compilar: si se cambia, hay que volver a desplegar (Deployments → Redeploy).
