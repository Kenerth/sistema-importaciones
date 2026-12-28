import type { SqlDriver, SqlValue } from './driver'

type Row = Record<string, SqlValue>

interface Condition {
  column: string
  operator: '=' | 'IS NULL' | 'IS NOT NULL'
  value?: SqlValue
}

function stripIdentifier(value: string): string {
  return value.trim().replace(/^["`[\]]+|["`[\]]+$/g, '')
}

function splitAssignments(text: string): string[] {
  return text.split(',').map((part) => part.trim()).filter(Boolean)
}

/**
 * In-memory SQL fallback for `pnpm dev` in a plain browser. It understands the small
 * subset of SQL the local repository issues; the Tauri app and the tests use real SQLite.
 */
export class MemorySqlDriver implements SqlDriver {
  private tables = new Map<string, Row[]>()
  private snapshots: Array<Map<string, Row[]>> = []

  private table(name: string): Row[] {
    let rows = this.tables.get(name)
    if (!rows) {
      rows = []
      this.tables.set(name, rows)
    }
    return rows
  }

  private parseConditions(where: string | undefined, params: SqlValue[], start: number): {
    conditions: Condition[]
    consumed: number
  } {
    if (!where || where.trim() === '') return { conditions: [], consumed: 0 }
    const conditions: Condition[] = []
    let index = start
    for (const raw of where.split(/\s+AND\s+/i)) {
      const part = raw.trim()
      const equality = part.match(/^"?([\w]+)"?\s*=\s*\?$/)
      if (equality) {
        conditions.push({ column: stripIdentifier(equality[1]), operator: '=', value: params[index] })
        index += 1
        continue
      }
      const isNull = part.match(/^"?([\w]+)"?\s+IS\s+NULL$/i)
      if (isNull) {
        conditions.push({ column: stripIdentifier(isNull[1]), operator: 'IS NULL' })
        continue
      }
      const isNotNull = part.match(/^"?([\w]+)"?\s+IS\s+NOT\s+NULL$/i)
      if (isNotNull) {
        conditions.push({ column: stripIdentifier(isNotNull[1]), operator: 'IS NOT NULL' })
        continue
      }
      throw new Error(`MemorySqlDriver: unsupported WHERE condition "${part}"`)
    }
    return { conditions, consumed: index - start }
  }

  private matches(row: Row, conditions: Condition[]): boolean {
    return conditions.every((condition) => {
      const value = row[condition.column] ?? null
      if (condition.operator === 'IS NULL') return value === null
      if (condition.operator === 'IS NOT NULL') return value !== null
      return value === (condition.value ?? null)
    })
  }

  private insert(statement: string, params: SqlValue[]): number {
    const match = statement.match(
      /^INSERT\s+INTO\s+"?([\w]+)"?\s*\(([^)]*)\)\s*VALUES\s*\(([^)]*)\)$/is,
    )
    if (!match) throw new Error(`MemorySqlDriver: unsupported INSERT "${statement}"`)
    const tableName = stripIdentifier(match[1])
    const columns = match[2].split(',').map(stripIdentifier)
    const values = match[3].split(',').map((part) => part.trim())
    const row: Row = {}
    let paramIndex = 0
    for (let i = 0; i < columns.length; i += 1) {
      const token = values[i]
      if (token === '?') {
        row[columns[i]] = params[paramIndex] ?? null
        paramIndex += 1
      } else if (/^null$/i.test(token)) {
        row[columns[i]] = null
      } else if (/^'.*'$/s.test(token)) {
        row[columns[i]] = token.slice(1, -1).replace(/''/g, "'")
      } else {
        row[columns[i]] = Number(token)
      }
    }
    this.table(tableName).push(row)
    return 1
  }

  private update(statement: string, params: SqlValue[]): number {
    const match = statement.match(
      /^UPDATE\s+"?([\w]+)"?\s+SET\s+([\s\S]+?)\s+WHERE\s+([\s\S]+)$/is,
    )
    if (!match) throw new Error(`MemorySqlDriver: unsupported UPDATE "${statement}"`)
    const tableName = stripIdentifier(match[1])
    const assignments = splitAssignments(match[2])
    const setColumns: string[] = []
    for (let i = 0; i < assignments.length; i += 1) {
      const assignment = assignments[i].match(/^"?([\w]+)"?\s*=\s*\?$/)
      if (!assignment) {
        throw new Error(`MemorySqlDriver: unsupported SET clause "${assignments[i]}"`)
      }
      setColumns.push(stripIdentifier(assignment[1]))
    }
    const { conditions } = this.parseConditions(match[3], params, setColumns.length)
    const rows = this.table(tableName)
    let changes = 0
    for (const row of rows) {
      if (!this.matches(row, conditions)) continue
      for (let i = 0; i < setColumns.length; i += 1) {
        row[setColumns[i]] = params[i] ?? null
      }
      changes += 1
    }
    return changes
  }

  async execute(sql: string, params: SqlValue[] = []): Promise<number> {
    const statement = sql.trim().replace(/;+\s*$/, '')
    if (statement === '') return 0
    const upper = statement.toUpperCase()
    if (
      upper.startsWith('CREATE ') ||
      upper.startsWith('DROP ') ||
      upper.startsWith('PRAGMA ') ||
      upper.startsWith('BEGIN') ||
      upper.startsWith('COMMIT') ||
      upper.startsWith('ROLLBACK')
    ) {
      return 0
    }
    if (upper.startsWith('INSERT')) return this.insert(statement, params)
    if (upper.startsWith('UPDATE')) return this.update(statement, params)
    if (upper.startsWith('DELETE')) {
      const match = statement.match(/^DELETE\s+FROM\s+"?([\w]+)"?(?:\s+WHERE\s+([\s\S]+))?$/i)
      if (!match) throw new Error(`MemorySqlDriver: unsupported DELETE "${statement}"`)
      const tableName = stripIdentifier(match[1])
      const { conditions } = this.parseConditions(match[2], params, 0)
      const rows = this.table(tableName)
      const kept = rows.filter((row) => !this.matches(row, conditions))
      const changes = rows.length - kept.length
      this.tables.set(tableName, kept)
      return changes
    }
    throw new Error(`MemorySqlDriver: unsupported statement "${statement}"`)
  }

  private select(statement: string, params: SqlValue[]): Row[] {
    const match = statement.match(/^SELECT\s+([\s\S]+?)\s+FROM\s+"?([\w]+)"?/i)
    if (!match) throw new Error(`MemorySqlDriver: unsupported SELECT "${statement}"`)
    const projection = match[1].trim()
    const tableName = stripIdentifier(match[2])
    let rest = statement.slice(match[0].length).trim()
    let orderBy: string | undefined
    const orderSplit = rest.match(/^(?:([\s\S]*?)\s+)?ORDER\s+BY\s+([\s\S]*)$/i)
    if (orderSplit) {
      rest = (orderSplit[1] ?? '').trim()
      orderBy = orderSplit[2].trim()
    }
    let limit: number | undefined
    if (orderBy) {
      const limitMatch = orderBy.match(/^(.*?)\s+LIMIT\s+(\d+)$/i)
      if (limitMatch) {
        orderBy = limitMatch[1].trim()
        limit = Number(limitMatch[2])
      }
    } else {
      const limitMatch = rest.match(/^(.*?)\s+LIMIT\s+(\d+)$/i)
      if (limitMatch) {
        rest = limitMatch[1].trim()
        limit = Number(limitMatch[2])
      }
    }
    let where: string | undefined
    const whereMatch = rest.match(/^WHERE\s+([\s\S]+)$/i)
    if (whereMatch) where = whereMatch[1].trim()
    else if (rest !== '') {
      throw new Error(`MemorySqlDriver: unsupported SELECT tail "${rest}"`)
    }

    const { conditions } = this.parseConditions(where, params, 0)
    let rows = this.table(tableName).filter((row) => this.matches(row, conditions))

    const countMatch = projection.match(/^COUNT\s*\(\s*\*\s*\)(?:\s+AS\s+"?([\w]+)"?)?$/i)
    if (countMatch) {
      return [{ [stripIdentifier(countMatch[1] ?? 'count')]: rows.length }]
    }

    // Basic single-column ORDER BY; `rowid` maps to insertion order, already preserved.
    if (orderBy) {
      const firstOrder = orderBy.split(',')[0].trim()
      const orderMatch = firstOrder.match(/^"?([\w]+)"?(?:\s+(ASC|DESC))?$/i)
      if (orderMatch && orderMatch[1].toLowerCase() !== 'rowid') {
        const column = stripIdentifier(orderMatch[1])
        const descending = (orderMatch[2] ?? '').toUpperCase() === 'DESC'
        rows = [...rows].sort((a, b) => {
          const av = a[column] ?? null
          const bv = b[column] ?? null
          if (av === bv) return 0
          if (av === null) return descending ? 1 : -1
          if (bv === null) return descending ? -1 : 1
          const comparison = String(av).localeCompare(String(bv))
          return descending ? -comparison : comparison
        })
      }
    }

    if (limit !== undefined) rows = rows.slice(0, limit)
    return rows.map((row) => ({ ...row }))
  }

  async query<T = Record<string, SqlValue>>(
    sql: string,
    params: SqlValue[] = [],
  ): Promise<T[]> {
    const statement = sql.trim().replace(/;+\s*$/, '')
    if (!statement.toUpperCase().startsWith('SELECT')) {
      throw new Error(`MemorySqlDriver: query expects SELECT, got "${statement}"`)
    }
    return this.select(statement, params) as T[]
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    const snapshot = new Map<string, Row[]>()
    for (const [name, rows] of this.tables) {
      snapshot.set(name, rows.map((row) => ({ ...row })))
    }
    this.snapshots.push(snapshot)
    try {
      const result = await work()
      this.snapshots.pop()
      return result
    } catch (error) {
      this.tables = snapshot
      this.snapshots.pop()
      throw error
    }
  }

  async close(): Promise<void> {
    this.tables.clear()
    this.snapshots = []
  }
}
