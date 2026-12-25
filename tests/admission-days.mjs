import {test} from 'node:test'
import assert from 'node:assert/strict'
import {festivalDays,selectedAdmissionDays,istDay,admissionDecision} from '../lib/admission-days.mjs'
test('multi-day calendar is strictly valid and respects the IST date boundary',()=>{
 assert.deepEqual(festivalDays('2027-01-31','2027-02-02'),['2027-01-31','2027-02-01','2027-02-02'])
 assert.deepEqual(festivalDays('2027-01-31',undefined),[])
 assert.deepEqual(festivalDays('2027-01-31','2027-01-31'),[])
 assert.throws(()=>festivalDays('2027-02-02','2027-02-30'),/valid event date/)
 assert.throws(()=>festivalDays('2027-02-02','2027-02-01'),/14 event days/)
 assert.throws(()=>festivalDays('2027-02-02','2027-02-17'),/14 event days/)
 assert.equal(istDay(Date.parse('2027-01-31T18:29:59Z')),'2027-01-31')
 assert.equal(istDay(Date.parse('2027-01-31T18:30:00Z')),'2027-02-01')
})
test('all days, single day, before opening, and after closing enforce eligibility',()=>{
 const days=festivalDays('2027-02-01','2027-02-02')
 const all=selectedAdmissionDays(days,'all'),second=selectedAdmissionDays(days,days[1])
 assert.equal(all,null)
 assert.deepEqual(second,[days[1]])
 assert.throws(()=>selectedAdmissionDays(days,'2027-02-03'),/eligible/)
 assert.equal(admissionDecision(days,all,days[0],false,null),'admitted')
 assert.equal(admissionDecision(days,all,days[0],true,null),'duplicate')
 assert.equal(admissionDecision(days,all,days[1],false,null),'admitted')
 assert.equal(admissionDecision(days,second,days[0],false,'Note'),'not today')
 assert.equal(admissionDecision(days,second,days[1],false,'Note'),'override')
 assert.equal(admissionDecision(days,all,'2027-01-31',false,null),'not today')
 assert.equal(admissionDecision(days,all,'2027-02-03',false,null),'expired')
})

test('single day switches at midnight IST, independent of UTC date',()=>{
 const days=['2030-01-22']
 const decision=iso=>admissionDecision(days,null,istDay(Date.parse(iso)),false,null)
 assert.equal(decision('2030-01-21T18:29:59.999Z'),'not today')
 assert.equal(decision('2030-01-21T18:30:00.000Z'),'admitted')
 assert.equal(decision('2030-01-22T18:29:59.999Z'),'admitted')
 assert.equal(decision('2030-01-22T18:30:00.000Z'),'expired')
})
