// Local-only D1 adapter. SQL and constraint behavior are shared with the hosted Worker.
const fs = require('node:fs')
const path = require('node:path')
const initSql = require('sql.js')

async function openLocalDatabase() {
  const SQL = await initSql()
  const sqlite = new SQL.Database()
  sqlite.exec(fs.readFileSync(path.join(__dirname,'../drizzle/0000_receipts.sql'),'utf8'))
  function prepare(sql, params=[]) {
    function execute(read) {
      const statement = sqlite.prepare(sql)
      try {
        statement.bind(params)
        const rows = []
        while (statement.step()) if (read) rows.push(statement.getAsObject())
        return read ? rows : {meta:{changes:sqlite.getRowsModified()}}
      } finally { statement.free() }
    }
    return {
      bind: (...values)=>prepare(sql,values),
      run: ()=>Promise.resolve(execute(false)),
      first: ()=>Promise.resolve(execute(true)[0] || null),
      all: ()=>Promise.resolve({results:execute(true)}),
      execute
    }
  }
  return {
    prepare,
    async batch(items) {
      sqlite.exec('BEGIN')
      try {
        const results=items.map(item=>item.execute(false))
        sqlite.exec('COMMIT')
        return results
      } catch (error) { sqlite.exec('ROLLBACK'); throw error }
    }
  }
}
module.exports = { openLocalDatabase }
