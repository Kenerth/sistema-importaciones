# Sistema de gestión — Empresa Recicladora de Metales

Sistema para una empresa recicladora de metales no ferrosos en Nicaragua: compra de material
a proveedores locales, control de inventario por material, comprobantes impresos en impresora
térmica de voucher, historial y exportación a PDF/Excel, con app de escritorio y app móvil.

## Para asistentes de IA y colaboradores

Punto de entrada: [`AGENTS.md`](AGENTS.md) (orden de lectura, reglas que no se negocian y cómo
trabajar) y [`specs/guia/hoja-de-ruta.md`](specs/guia/hoja-de-ruta.md) (qué sigue, en qué orden).

**Estado: app de escritorio con SQLite local.** El envoltorio Tauri 2 y el empaquetado NSIS viven
en `frontend/src-tauri`; el instalador Windows se arma en GitHub Actions (`windows-latest`). La
bitácora completa de lo hablado, las decisiones y lo que falta está en
[`specs/guia/decisiones.md`](specs/guia/decisiones.md).

## Cómo ver la demo

```bash
cd frontend
pnpm dev          # abre http://127.0.0.1:1420
```

Atajos por hash: `#compra`, `#facturas`, `#clientes`, `#inventario`, `#inventario/m-cobre2`,
`#ventas`, `#reportes`, `#crismetal`. Capturas de cada pantalla en `specs/assets/capturas/`. Diseño de
la interfaz en `specs/guia/diseno-escritorio.md` y tareas en `odd/tasks/escritorio-demo.md`.

## Instalador Windows (PC del mostrador, modo local)

La PC del mostrador corre **solo la app de escritorio con SQLite embebido**; no instala
PostgreSQL, API ni servicios de Windows. Los datos y los respaldos viven en
`%APPDATA%\com.recicladora.mostrador\` (archivo `recicladora.db` y subcarpeta `respaldos`).

- **Instalación local (PC Windows limpia)**: bajar `SistemaRecicladora-Setup-x.y.z.exe` del
  release de GitHub (o del artefacto `windows-installer` del CI) y ejecutarlo. El instalador
  crea los accesos directos de escritorio y del menú de inicio, arranca la app al iniciar sesión
  y registra la tarea programada diaria de respaldo a las 20:00 (`recicladora.exe --backup`).
  Al desinstalar se borra la tarea y los accesos directos; los datos quedan en `%APPDATA%`.
- **El `.exe` en CI**: el job `windows-installer` de `.github/workflows/ci.yml` usa
  `windows-latest`, pnpm, Node 22 y Rust, corre `pnpm install --frozen-lockfile` y
  `tauri build` (NSIS), sube el `.exe` como artefacto y lo publica como release cuando se empuja
  un tag `v*`.
- **Construirlo en una PC Windows**: `pnpm install --frozen-lockfile` y luego
  `pnpm --filter @sistema/frontend exec tauri build`; el instalador queda en
  `frontend/src-tauri/target/release/bundle/nsis/`. En esta máquina Linux no se puede compilar
  el NSIS: acá solo se verifica typecheck/tests/build del frontend y `cargo check`/tests de Rust.
- **Pendiente**: la prueba manual de instalación, respaldo programado y restauración en una PC
  Windows limpia (criterios en
  [`specs/guia/08-instalador-y-despliegue.md`](specs/guia/08-instalador-y-despliegue.md), V10
  en `specs/guia/10-pendientes.md`).

## Cómo correr la API

Necesita PostgreSQL 16 (por ejemplo, en Docker: `docker run -d --name sistema-pg -e
POSTGRES_PASSWORD=postgres -e POSTGRES_DB=sistema -p 127.0.0.1:55432:5432 postgres:16`).

```bash
export DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/sistema   # obligatoria
pnpm --filter @sistema/api db:migrate   # crea el esquema (17 tablas, constraints, índices)
pnpm --filter @sistema/api db:seed      # 13 materiales, precios, Cliente común, Tipitapa
pnpm --filter @sistema/api dev          # http://127.0.0.1:3000/api/v1/health
```

Variables de entorno: `DATABASE_URL` (obligatoria), `HOST` (`127.0.0.1`), `PORT` (`3000`),
`LOG_LEVEL` (`info`). Los tests de integración de `api` levantan su propio PostgreSQL 16
en Docker; si `TEST_DATABASE_URL` está definida (como en el CI), usan esa base de prueba.

## Especificaciones (specs)

El conjunto de specs para pasar de la demo al sistema real está en [`specs/guia/`](specs/guia/README.md):
negocio y reglas, modelo de datos, API y sincronización, escritorio, CrisMetal, impresión,
móvil, instalador Windows, pruebas y pendientes.

Repo: https://github.com/Kenerth/sistema-importaciones (privado).

## Stack decidido

| Capa | Tecnología |
|---|---|
| Lenguaje | TypeScript en todo; Rust solo para la impresión térmica (ESC/POS) dentro de Tauri |
| Escritorio | Tauri 2 + React + Vite + SQLite local (opera sin internet) |
| Móvil | Expo (React Native) + TypeScript + SQLite local |
| Backend | Node 22 + Fastify + Drizzle + PostgreSQL 16 |
| Repositorio | Monorepo pnpm: `frontend`, `api`, `apps/mobile`, `packages/shared` |
| Archivos | Object storage por adaptador: disco local (servidor interno) o S3-compatible (VPS) |
| Servidor | Primero interno en la LAN; listo para VPS sin cambiar código |

## Estructura prevista

```
sistema_importaciones/
├── frontend/             # Tauri 2 + React + Vite (mostrador)
├── api/                  # Fastify + Drizzle + PostgreSQL
├── apps/
│   └── mobile/           # Expo (jefes: precios, inventario, facturas)
├── packages/
│   └── shared/           # tipos, validaciones (zod) y derivaciones compartidas
├── specs/
│   ├── docs/             # descripción del proyecto y requisitos del producto
│   ├── modules/          # backend, base de datos y frontend
│   ├── guia/             # guía de trabajo: hoja de ruta, decisiones, specs y diseño
│   └── assets/           # capturas de pantallas y referencias del negocio
└── odd/                  # documentos de tarea
```

## Referencias del negocio

- `specs/assets/referencias/orden-de-compra.jpg` — talonario real: "Orden de compra o requisa de materiales".
- `specs/assets/referencias/libreta-pesadas.jpg` — libreta manuscrita: varias pesadas por material con tara restada.

Los artefactos técnicos (código, identificadores, tests, commits) se escriben en inglés.
Esta bitácora y la documentación de negocio quedan en español.
