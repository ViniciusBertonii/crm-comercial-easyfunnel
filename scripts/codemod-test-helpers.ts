/**
 * scripts/codemod-test-helpers.ts
 *
 * Descartável, mas commitado: registra exatamente como os arquivos de
 * `tests/integration/*.test.ts` foram migrados para o helper compartilhado
 * `tests/helpers/supabase.ts` (Task 1) na Sub-fase 8.4.
 *
 * Roda com:  npx tsx scripts/codemod-test-helpers.ts
 * Reprocessa do zero com:  git checkout tests/integration && npx tsx scripts/codemod-test-helpers.ts
 *
 * ESCOPO (Ruling R6): apenas DEDUPLICAÇÃO. O codemod substitui as declarações
 * locais duplicadas de `admin` / `createConfirmedUser` / `anon` / `signIn` por
 * imports do helper compartilhado. Ele NÃO converte chamadas
 * `createConfirmedUser(...)` + `signIn(...)` para `takeIdentity()` — essa
 * conversão ao pool é da Task 4 e é semanticamente arriscada.
 */
import { readFileSync, writeFileSync, readdirSync } from 'fs'
import path from 'path'

const DIR = path.resolve('tests/integration')
const IMPORT_LINE =
  "import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'\n"

type Result = { file: string; status: 'migrado' | 'pulado'; reason?: string; notes?: string[] }
const results: Result[] = []

/** Remove uma função top-level `function NAME(...) { ... }` (chave de fechamento na coluna 0). */
function dropFunction(src: string, name: string): string {
  const re = new RegExp(
    '^(?:async )?function ' + name + '\\([^)]*\\)\\s*\\{\\n[\\s\\S]*?\\n\\}\\n',
    'm',
  )
  return src.replace(re, '')
}

/** Conta ocorrências do identificador como palavra inteira. */
function countIdent(src: string, name: string): number {
  return (src.match(new RegExp('\\b' + name + '\\b', 'g')) ?? []).length
}

for (const file of readdirSync(DIR).filter((f) => f.endsWith('.test.ts'))) {
  const full = path.join(DIR, file)
  const original = readFileSync(full, 'utf8')
  const notes: string[] = []

  if (original.includes("from '../helpers/supabase'")) {
    results.push({ file, status: 'pulado', reason: 'já importa o helper compartilhado' })
    continue
  }
  const hasLocalHelpers =
    /^async function createConfirmedUser\(/m.test(original) &&
    /^async function signIn\(/m.test(original)
  if (!hasLocalHelpers) {
    results.push({ file, status: 'pulado', reason: 'não declara createConfirmedUser + signIn locais' })
    continue
  }
  if (!/^import \{ createClient \} from '@supabase\/supabase-js'$/m.test(original)) {
    results.push({ file, status: 'pulado', reason: 'import de supabase-js fora do formato esperado' })
    continue
  }
  if (!/^const admin = createClient(<Database>)?\(url, serviceKey\)$/m.test(original)) {
    results.push({ file, status: 'pulado', reason: '`const admin` fora do formato esperado' })
    continue
  }
  if (!/^const url = process\.env\.NEXT_PUBLIC_SUPABASE_URL!/m.test(original)) {
    results.push({ file, status: 'pulado', reason: 'sem `const url` — âncora de injeção ausente' })
    continue
  }

  let out = original

  // 1. Colisão de nome: variável local `adminClient` (client do usuário admin) colide
  //    com o helper importado. Renomeia a VARIÁVEL para `ownerClient`, nunca o import.
  //    Seguro rodar antes da injeção do import: nesse ponto não há import de `adminClient`.
  if (/\b(?:const|let)\s+adminClient\b/.test(out)) {
    out = out.replace(/\badminClient\b/g, 'ownerClient')
    notes.push('renomeou variável local `adminClient` -> `ownerClient` (colisão com o import)')
  }

  // 2. Remove os blocos de helper locais.
  out = dropFunction(out, 'createConfirmedUser')
  if (/^function anon\(\)/m.test(out)) {
    out = dropFunction(out, 'anon')
    notes.push('removeu `function anon()` local')
  }
  out = dropFunction(out, 'signIn')

  // Se sobrou alguma chamada `anon()` fora do bloco removido, o codemod não sabe tratar.
  if (/\banon\(\)/.test(out)) {
    results.push({
      file,
      status: 'pulado',
      reason: 'uso de `anon()` fora do helper local — precisa de migração manual',
    })
    continue
  }

  // 3. `const admin` de módulo passa a vir do helper, preservando o nome usado no arquivo.
  out = out.replace(
    /^const admin = createClient(?:<Database>)?\(url, serviceKey\)$/m,
    'const admin = adminClient()',
  )

  // 4. Injeta o import do helper imediatamente antes de `const url` (sempre depois de
  //    todos os imports, inclusive os multi-linha — por isso não ancoramos no "último import").
  out = out.replace(
    /^const url = process\.env\.NEXT_PUBLIC_SUPABASE_URL!.*$/m,
    (m) => IMPORT_LINE + m,
  )

  // 5. Remove `const url/anonKey/serviceKey` que ficaram sem uso (1 ocorrência = só a declaração).
  for (const name of ['url', 'anonKey', 'serviceKey']) {
    if (countIdent(out, name) === 1) {
      out = out.replace(new RegExp('^const ' + name + ' = .*$\\n', 'm'), '')
    } else {
      notes.push('manteve `const ' + name + '` (ainda referenciado fora dos helpers)')
    }
  }

  // 6. Remove `import { createClient }` se `createClient` não é mais referenciado
  //    fora da própria linha de import (ex.: `ReturnType<typeof createClient>`
  //    mantém a referência e o import).
  if (countIdent(out.replace(/^import \{ createClient \} from '@supabase\/supabase-js'$/m, ''), 'createClient') === 0) {
    out = out.replace(/^import \{ createClient \} from '@supabase\/supabase-js'\n/m, '')
  } else {
    notes.push('manteve `import { createClient }` (ReturnType<typeof createClient> ou client cru)')
  }

  // 7. Remove `import type { Database }` órfão.
  if (
    /^import type \{ Database \} from '@\/types\/database\.types'$/m.test(out) &&
    countIdent(out.replace(/^import type \{ Database \}.*$/m, ''), 'Database') === 0
  ) {
    out = out.replace(/^import type \{ Database \} from '@\/types\/database\.types'\n/m, '')
    notes.push('removeu `import type { Database }` órfão')
  }

  // 8. Colapsa as linhas em branco que a remoção deixou.
  out = out.replace(/\n{3,}/g, '\n\n')

  if (out === original) {
    results.push({ file, status: 'pulado', reason: 'nenhuma mudança produzida' })
    continue
  }

  writeFileSync(full, out)
  results.push({ file, status: 'migrado', notes: notes.length ? notes : undefined })
}

for (const r of results) {
  const tag = r.status === 'migrado' ? 'OK ' : '-- '
  console.log(`${tag} ${r.file}${r.reason ? '  (' + r.reason + ')' : ''}`)
  for (const n of r.notes ?? []) console.log(`      · ${n}`)
}
console.log(`\nmigrados: ${results.filter((r) => r.status === 'migrado').length}`)
console.log(`pulados:  ${results.filter((r) => r.status === 'pulado').length}`)
