#!/usr/bin/env node
const { DatabaseSync } = require('node:sqlite');
const { join } = require('node:path');

const dbPath = join(__dirname, '..', 'data', 'empty-crm.sqlite');
const db = new DatabaseSync(dbPath);

console.log('Adding sample student for WhatsApp simulator testing...\n');

const week = '2026-12-14';
const studentData = {
  sid: 'DEMO-001',
  name: 'Demo Student',
  phone: '',
  role: 'RTL Design Engineer',
  stage: 'Module 3: Sequential Circuits',
  done: ['Module 1: Combinational Logic', 'Module 2: Testbenches'],
  pending: ['Module 3: Sequential Circuits', 'Module 4: FIFO Design'],
  step: 'Write a testbench for a D flip-flop',
  state: 'On Track',
  status: 'active',
  issues: [],
  error: null,
  notes: 'Sample student for testing WhatsApp automation',
  fingerprint: 'demo-fingerprint'
};

try {
  db.exec('BEGIN IMMEDIATE');
  
  // Add student
  db.prepare('INSERT OR IGNORE INTO students(sid) VALUES(?)').run(studentData.sid);
  console.log('✓ Student record created:', studentData.sid);
  
  // Add CRM profile
  db.prepare(`
    INSERT OR REPLACE INTO crm_profiles(sid,name,role,mentor,phase,priority,tag,due,nextAction,version,updated) 
    VALUES(?,?,?,'Ayush Malpani','Mentoring','Normal','Demo',datetime('now','+7 days'),'Test WhatsApp automation',1,datetime('now'))
  `).run(studentData.sid, studentData.name, studentData.role);
  console.log('✓ CRM profile created');
  
  // Add weekly snapshot
  const snapshotId = db.prepare(`
    INSERT INTO weekly_snapshots(sid,week,batch,row,data) 
    VALUES(?,?,1,1,?) 
    RETURNING id
  `).get(studentData.sid, week, JSON.stringify(studentData)).id;
  console.log('✓ Weekly snapshot created (ID:', snapshotId + ')');
  
  // Add draft message
  const draftBody = `Hi ${studentData.name.split(' ')[0]}! 👋

I see you've completed Module 1 and Module 2. Great progress!

Your next step is to "${studentData.step}". This builds on what you learned in the previous modules.

How is it going so far? Let me know if you need help with any part.`;

  db.prepare(`
    INSERT INTO drafts(id,body,rev,review,approved,reviewer,at,reason) 
    VALUES(?,?,1,'pending',0,'',datetime('now'),'Initial draft')
  `).run(snapshotId, draftBody);
  console.log('✓ Draft message created');
  
  // Add consent record (unknown)
  db.prepare(`
    INSERT INTO consent_records(sid,state,source,phone,at) 
    VALUES(?,'unknown','demo','',datetime('now'))
  `).run(studentData.sid);
  console.log('✓ Consent record created');
  
  db.exec('COMMIT');
  
  console.log('\n✓ Sample student added successfully!');
  console.log('\nStudent Details:');
  console.log('  SID:', studentData.sid);
  console.log('  Name:', studentData.name);
  console.log('  Role:', studentData.role);
  console.log('  Current Stage:', studentData.stage);
  console.log('  Next Step:', studentData.step);
  console.log('  Week:', week);
  
  console.log('\n✓ You can now test WhatsApp automation:');
  console.log('  1. Select student "' + studentData.name + '" in simulator');
  console.log('  2. Send the prefilled founder message');
  console.log('  3. Choose "Needs help" as student response');
  console.log('  4. Click "Send as student"');
  console.log('  5. Ayush should auto-reply with help');
  
} catch (error) {
  db.exec('ROLLBACK');
  console.error('\n✗ Error:', error.message);
  process.exit(1);
} finally {
  db.close();
}
