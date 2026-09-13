import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { convertSource } from './color-classes/convert'

const ROOT = path.resolve(__dirname, '../src')
const EXCLUDED = [path.join(ROOT, 'components', 'ui')]
const checkOnly = process.argv.includes('--check')

function walk(dir: string): string[] {
  if (EXCLUDED.some((ex) => dir.startsWith(ex))) return []
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return walk(full)
    return /\.(ts|tsx)$/.test(name) ? [full] : []
  })
}

let totalReplaced = 0
let filesChanged = 0
const pending: string[] = []

for (const file of walk(ROOT)) {
  const source = readFileSync(file, 'utf8')
  const { output, replaced, unresolved } = convertSource(source)
  const rel = path.relative(process.cwd(), file)
  for (const u of unresolved) pending.push(`${rel}:${u.line}  ${u.className}`)
  if (replaced > 0) {
    totalReplaced += replaced
    filesChanged++
    if (!checkOnly) writeFileSync(file, output)
  }
}

console.log(`${checkOnly ? '[check] ' : ''}${totalReplaced} classes trocadas em ${filesChanged} arquivos.`)
if (pending.length > 0) {
  console.error(`\n${pending.length} pendências que precisam de decisão manual:\n${pending.join('\n')}`)
  process.exit(1)
}
