# Frontend — Recicladora · Mostrador

Aplicación de escritorio del mostrador: **React 19 + Vite + TypeScript + Tauri 2**.
Vive en `frontend/` y consume las reglas de negocio del paquete `@sistema/shared`.

## Arrancar

```bash
pnpm install
pnpm --filter @sistema/frontend dev          # solo navegador en http://127.0.0.1:1420
pnpm --filter @sistema/frontend tauri dev    # ventana nativa Tauri (requiere Rust)
```

Desde la raíz también funcionan `pnpm dev`, `pnpm build`, `pnpm typecheck` y `pnpm test`.

## Estructura

```
src/
├── App.tsx                     # Shell + ruteo por hash + App.module.css
├── main.tsx                    # Monta StoreProvider → App
├── styles/
│   ├── global.css              # Tokens, reset y utilidades globales
│   └── common.module.css       # Primitivas compartidas (tarjetas, tablas, estados)
├── pages/                      # Una pantalla por archivo + su XxxScreen.module.css
├── components/
│   ├── common/                 # ui + HojaFactura, cada uno con su *.module.css
│   └── layout/                 # Sidebar (escritorio), MobileNav (hamburguesa, bottom nav + FAB) y AccionesRapidas, cada uno con su *.module.css
├── context/store.tsx           # Contexto de estado y acciones de negocio
├── lib/                        # draft, tabs, descargas, impresion, cx
└── data/mock.ts                # Estado semilla en memoria
src-tauri/                      # Envoltorio Tauri 2 (ventana + build)
```

## Vistas

Compra (pestañas y borradores), Vista previa y emisión, Facturas, Clientes, Inventario,
Ventas, Reportes y CrisMetal. Atajos de hash: `#compra`, `#facturas`, `#clientes`,
`#inventario`, `#inventario/<materialId>`, `#ventas`, `#reportes`, `#crismetal`.

## Empaquetar

El `bundle` de Tauri está desactivado a propósito (`src-tauri/tauri.conf.json`).
Para instaladores: generá los iconos con `npx tauri icon public/icon.png`, activá
`bundle.active = true` y corré `pnpm --filter @sistema/frontend tauri build`.
