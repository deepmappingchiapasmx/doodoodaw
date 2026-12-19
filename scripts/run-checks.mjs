// Run every *.check.ts file with Node type stripping.
// Each check file is a plain script that asserts and logs on success,
// so run them one by one and report any failure at the end.

import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const skippedDirs = new Set(['node_modules', '.git', 'dist'])

function findChecks(dir) {
  const found = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!skippedDirs.has(entry.name)) found.push(...findChecks(join(dir, entry.name)))
    } else if (entry.isFile() && entry.name.endsWith('.check.ts')) {
      found.push(join(dir, entry.name))
    }
  }
  return found
}

const checks = findChecks(root).sort((a, b) =>
  relative(root, a).split(sep).join('/').localeCompare(relative(root, b).split(sep).join('/')),
)

if (checks.length === 0) {
  console.error('No *.check.ts files found.')
  process.exit(1)
}

const failed = []
for (const file of checks) {
  const rel = relative(root, file).split(sep).join('/')
  const result = spawnSync(process.execPath, ['--experimental-strip-types', file], {
    stdio: 'inherit',
  })
  if (result.error) {
    console.error(`${rel}: ${result.error.message}`)
    failed.push(rel)
  } else if (result.status !== 0) {
    failed.push(rel)
  }
}

if (failed.length > 0) {
  console.error(`\n${failed.length} of ${checks.length} checks failed: ${failed.join(', ')}`)
  process.exit(1)
}

console.log(`\nAll ${checks.length} checks passed.`)
