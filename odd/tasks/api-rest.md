# api-rest — Fase 1 paso 3 (rebanada 1): sesión, roles y catálogo/precios

Rama `feat/api-rest`. Primera rebanada de la API REST de `specs/guia/03-api-y-sincronizacion.md`
sobre `api` (Fastify 5 + Drizzle + PostgreSQL 16 ya existentes). Contrato: spec 03,
`specs/guia/02-modelo-de-datos.md` (tablas ya creadas por la migración `0000_*`),
`specs/guia/09-pruebas-y-aceptacion.md` (matriz de permisos y ejemplos deterministas).

## Specs

S1. `specs/guia/03-api-y-sincronizacion.md:9-12`: «`POST /auth/login` → `{ accessToken,
refreshToken, usuario }`. Access JWT corto (15 min) + refresh (30 días, rotativo).» y
«Middleware `requireRole(role)` en cada ruta.» Rutas de sesión de la tabla de recursos:
`POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /me`.

S2. `specs/guia/03-api-y-sincronizacion.md:21`: «El celular **no ve botones de compra/venta** y
la API los rechaza con `403` aunque los pida.» Matriz de permisos de la tabla siguiente
(`operadora`, `jefe`, `admin`).

S3. `specs/guia/03-api-y-sincronizacion.md:37-39`: «`GET /materiales`, `POST /materiales` |
Lista (activos) y alta de material (nombre, unidad, precio general opcional)»;
«`GET /proveedores?q=&incluirSucursal=false`, `POST /proveedores`, `PATCH /proveedores/:id` |
Clientes (sin la sucursal salvo consulta explícita)»; «`GET /precios?cliente=&material=`,
`POST /precios` | Precio vigente y alta de precio (append-only: `clienteId`, `materialId`,
`precioCentavos`, `motivo`)».

S4. `specs/guia/03-api-y-sincronizacion.md:49-50`: «Códigos de error: `{ code, message,
detalles? }` en español con `message` listo para mostrar (p. ej. `SIN_PRECIO`,
`STOCK_INSUFICIENTE`, `MOTIVO_REQUERIDO`, `TARA_INVALIDA`)».

S5. `specs/guia/09-pruebas-y-aceptacion.md`: la matriz de permisos y los ejemplos
deterministas de la API son tests (Vitest + Fastify `inject` + PostgreSQL de prueba; el
arnés ya existe en `api/test/`).

## Tasks

- T1 — S1 — inline — `9c8da41` + `ed74e6b` (schema/config → `feat(api): add refresh token storage and auth configuration`; rutas y middleware en `feat(api): add session endpoints, error envelope and permission guards`)
- T2 — S2 — inline — `ed74e6b` (`requireRole` + matriz de permisos + stubs 501 protegidos)
- T3 — S3 — inline — `fe76044` (catálogo y precios append-only)
- T4 — S4 — inline — `ed74e6b` (sobre de error `{ code, message, detalles }`)
- T5 — S5 — inline — `fe76044` (21 tests de integración: sesión, permisos, catálogo y precios append-only)

Nota de tamaño: la rama suma ~3.700 líneas (código + tests + migración); al publicar conviene PR encadenado o revisión commit por commit.

## Log

L1 — Pedido del dueño (2026-12-28): «si prepara y abri los carriles para ir trabajando con el
b y c y recuerda ir haciendo comits para que mis compañeros puedan ir viendo los avances».
Carril C = Fase 1 paso 3 de `specs/guia/hoja-de-ruta.md`, primera rebanada (sesión, roles,
catálogo y precios). `POST /compras`, `/ventas`, `/ajustes-inventario`, `/anticipos`,
`/inventario`, `/facturas`, `/reportes`, `/sync/*` y `/adjuntos` quedan para rebanadas
siguientes.

L2 — Cierre del carril (2026-12-28): tests en verde `7 archivos / 36 tests`; `typecheck` y `build` en 0.
Se agregó una tabla de infraestructura `refresh_token` (18 tablas / 25 FK en el test de contrato) porque
la spec 03 exige refresh rotativo y logout revocable; dependencias nuevas: `@fastify/jwt` y `@node-rs/argon2`.
Quedan fuera de esta rebanada: `POST /dispositivos/vincular`, rate limiting de `/auth` y auditoría de
cambios de precio; `JWT_SECRET` tiene fallback de desarrollo (producción debe definirlo). Las validaciones de body se hacen con guardas locales mínimas: los validadores
Zod compartidos los entrega el carril A en `packages/shared` y se enchufan después.
