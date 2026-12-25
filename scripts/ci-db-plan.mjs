import {readdirSync} from 'node:fs'
import {migrationFiles} from './migration-order.mjs'
if(!process.argv.includes('--disposable'))throw Error('Only run this plan on a fresh disposable local PostgreSQL database')
const migrations=migrationFiles()
const tests=readdirSync(new URL('../tests/',import.meta.url)).filter(n=>n.endsWith('.sql')&&n!=='schema.sql').sort()
if(!tests.every(n=>/^[a-z0-9-]+\.sql$/.test(n)))throw Error('Unexpected test filename')
console.log('\\set ON_ERROR_STOP on')
console.log('set plpgsql.check_asserts = on;')
console.log('\\echo Baseline schema and fixtures')
console.log('\\i tests/schema.sql')
for(const file of migrations){console.log('\\echo Applying '+file);console.log('\\i supabase/migrations/'+file)}
for(const guard of ['ai_guard','retry','grant','state'])console.log("select set_config('crewpass.disposable_"+guard+"_test','yes',false);")
for(const file of tests){console.log('\\echo Testing '+file);console.log('\\i tests/'+file)}
console.log('\\echo All database suites passed')

