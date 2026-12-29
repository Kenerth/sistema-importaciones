# Especificaciones (specs) — Sistema de gestión para la Recicladora

Documentos de trabajo para llevar la demo a un sistema real. Cada spec es autocontenida, cita
las reglas ya acordadas con el dueño y trae ejemplos numéricos y criterios de aceptación.

## Cómo usar estas specs

- **Fuente de verdad de las reglas**: `specs/guia/decisiones.md` (negocio, reglas, bitácora),
  `specs/guia/diseno-escritorio.md` (interfaz aprobada), `odd/tasks/escritorio-demo.md` (specs S1–S26
  citadas textuales del cliente) y `specs/assets/capturas/` (evidencia visual).
- **Estado**: cada spec dice qué está **hecho en la demo** (datos fijos, sin backend) y qué
  **falta** para producción. La demo vive en `frontend`.
- **Ejemplos numéricos**: son parte de la acceptance. Si un ejemplo no se cumple, no está
  terminado.
- **Cualquiera puede agarrar una spec**: lo que falte se anota en `10-pendientes.md` con una
  pregunta concreta.

## Índice

| # | Archivo | Qué cubre | Estado |
| --- | --- | --- | --- |
| 01 | [negocio-y-reglas.md](negocio-y-reglas.md) | Glosario, reglas de negocio, aritmética, casos límite | Listo, revisar con el cliente |
| 02 | [modelo-de-datos.md](modelo-de-datos.md) | Tablas Postgres + SQLite, claves, índices, sync | Propuesto, a validar |
| 03 | [api-y-sincronizacion.md](api-y-sincronizacion.md) | Endpoints, permisos, protocolo outbox/cursor | Propuesto |
| 04 | [escritorio.md](escritorio.md) | Pantallas y comportamiento de la app de escritorio | **Hecho en la demo** (faltan backend/Tauri) |
| 05 | [crismetal-sucursal.md](crismetal-sucursal.md) | Sucursal Tipitapa: cuenta, precios propios, serie T- | Hecho en la demo |
| 06 | [impresion-y-documentos.md](impresion-y-documentos.md) | Impresora térmica ESC/POS, PDF, Excel, adjuntos | Por hacer |
| 07 | [movil.md](movil.md) | App del socio (Expo): pantallas y permisos | Por hacer |
| 08 | [instalador-y-despliegue.md](instalador-y-despliegue.md) | Instalador Windows en la PC del mostrador, VPS, respaldos | Por hacer |
| 09 | [pruebas-y-aceptacion.md](pruebas-y-aceptacion.md) | Niveles de prueba y ejemplos deterministas | Guía |
| 10 | [pendientes.md](pendientes.md) | Decisiones abiertas para el cliente / el equipo | Vivo |

## Plantilla para una spec nueva

```markdown
# NN — Título
## Objetivo (2–3 líneas)
## Contexto y reglas (citar la fuente: S# o regla Rn)
## Comportamiento / contrato (tablas, ejemplos con números)
## Casos límite y errores (qué mensaje ve el usuario)
## Criterios de aceptación (lista verificable)
## Fuera de alcance
## Lo que está hecho en la demo / lo que falta
```

## Stack y convenciones (resumen; detalle en cada spec)

- **Lenguajes**: TypeScript en todo (escritorio, móvil, API, `packages/shared`), SQL para las
  bases (PostgreSQL 16 y SQLite), Rust solo para la cáscara Tauri y la impresora ESC/POS, CSS
  para estilos.
- **Monorepo pnpm**: `frontend` (React 19 + Vite + TypeScript; luego Tauri 2),
  `api` (Node LTS + Fastify + Drizzle + PostgreSQL), `apps/mobile` (Expo),
  `packages/shared` (reglas puras + Zod).
- **Código e identificadores en inglés**; copia visible del sistema en español de Nicaragua;
  documentación en español.
- **Números**: pesos con hasta un decimal (lb/kg), plata en centavos enteros, nunca `float`.
- **Git**: repo `github.com/Kenerth/sistema-importaciones` (privado). `main` = base; ramas por
  trabajo; commits convencionales (`feat(desktop): ...`, `docs(specs): ...`).
