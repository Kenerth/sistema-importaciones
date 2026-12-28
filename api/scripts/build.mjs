import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { build } from 'esbuild'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const apiRoot = path.resolve(scriptDir, '..')
const repoRoot = path.resolve(apiRoot, '..')
const sharedEntry = path.join(repoRoot, 'packages', 'shared', 'src', 'index.ts')

const workspacePackages = new Map([['@sistema/shared', sharedEntry]])

/**
 * Keep real npm dependencies external so Node resolves them from api/node_modules,
 * while bundling the workspace @sistema/shared TS source (extensionless relative imports
 * included) into each emitted entrypoint.
 */
const sharedBundlePlugin = {
  name: 'bundle-workspace-shared',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /.*/ }, (args) => {
      if (args.kind === 'entry-point') return null
      const workspaceTarget = workspacePackages.get(args.path)
      if (workspaceTarget) return { path: workspaceTarget }
      if (args.path.startsWith('@sistema/shared/')) {
        return {
          path: path.join(repoRoot, 'packages', 'shared', ...args.path.slice('@sistema/shared/'.length).split('/')) + '.ts',
        }
      }
      if (
        args.path.startsWith('.') ||
        args.path.startsWith('/') ||
        args.path.startsWith('\\') ||
        /^[A-Za-z]:[\\/]/.test(args.path)
      ) {
        return null
      }
      return { path: args.path, external: true }
    })
  },
}

await build({
  absWorkingDir: apiRoot,
  entryPoints: [
    { in: 'src/server.ts', out: 'server' },
    { in: 'src/app.ts', out: 'app' },
    { in: 'src/db/migrate-cli.ts', out: 'db/migrate-cli' },
    { in: 'src/db/seed-cli.ts', out: 'db/seed-cli' },
  ],
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  logLevel: 'info',
  plugins: [sharedBundlePlugin],
})
