import {test} from 'node:test'
import assert from 'node:assert/strict'
import {migrationFiles,orderedMigrations} from '../scripts/migration-order.mjs'
test('mixed date and numbered migration names follow canonical applied order',()=>{
 const history=migrationFiles()
 assert.equal(history[0],'20261217_roles_schedule.sql')
 assert.equal(history[16],'20261220_state_pagination.sql')
 assert.equal(history[17],'20261220000018_server_table_privileges.sql')
 assert.equal(history[24],'20261222000025_atomic_registration.sql')
 assert.deepEqual(orderedMigrations([...history].sort()),history)
 assert.notDeepEqual([...history].sort(),history)
})
test('missing, duplicate, or unrecognized migrations fail closed',()=>{
 const names=migrationFiles()
 assert.throws(()=>orderedMigrations(names.filter(n=>n!==names[16])),/Missing legacy/)
 assert.throws(()=>orderedMigrations(names.filter(n=>n!==names[17])),/Missing or duplicate/)
 assert.throws(()=>orderedMigrations([...names,'20261222000025_duplicate.sql']),/Missing or duplicate/)
 assert.throws(()=>orderedMigrations([...names,'random.sql']),/Unrecognized/)
})

