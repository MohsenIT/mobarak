import { writeFileSync } from 'node:fs'
import { baseline } from './corpus'

const rows = baseline()
writeFileSync(new URL('../../docs/keyness/baseline.json', import.meta.url),
  '[' + rows.map(row => JSON.stringify(row)).join(',\n') + ']\n')
console.log('Baseline:', rows.length, 'surahs,', rows.reduce((n, s) => n + s.rows.length, 0), 'root scores')
