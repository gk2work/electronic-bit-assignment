#!/usr/bin/env node
const { DatabaseSync } = require('node:sqlite');
const { mkdirSync, chmodSync } = require('node:fs');
const { join } = require('node:path');

// Import schema
const schema = `
PRAGMA busy_timeout=10000;
CREATE TABLE IF NOT EXISTS source_records(snapshot INTEGER PRIMARY KEY,origin TEXT,signature TEXT);
CREATE TABLE IF NOT EXISTS schedule_runs(week TEXT PRIMARY KEY,state TEXT,at INTEGER);
CREATE TABLE IF NOT EXISTS wa_events(event TEXT PRIMARY KEY,wamid TEXT,phone TEXT,status TEXT,body TEXT,at INTEGER);
CREATE INDEX IF NOT EXISTS wa_by_message ON wa_events(wamid);
CREATE TABLE IF NOT EXISTS wa_suppressed(phone TEXT PRIMARY KEY,at INTEGER);
CREATE TABLE IF NOT EXISTS wa_outbox(snapshot INTEGER PRIMARY KEY,wamid TEXT UNIQUE,state TEXT,tries INTEGER,due INTEGER,phone TEXT,updated INTEGER);
CREATE TABLE IF NOT EXISTS wa_attempts(id INTEGER PRIMARY KEY,snapshot INTEGER,rev INTEGER,body TEXT,state TEXT,at INTEGER,wamid TEXT);
CREATE TABLE IF NOT EXISTS students(sid TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS imports(id INTEGER PRIMARY KEY,week TEXT,digest TEXT,at TEXT);
CREATE TABLE IF NOT EXISTS weekly_snapshots(id INTEGER PRIMARY KEY,sid TEXT,week TEXT,batch INTEGER,row INTEGER,data JSON,UNIQUE(sid,week));
CREATE TABLE IF NOT EXISTS drafts(id INTEGER PRIMARY KEY,body TEXT,rev INTEGER,review TEXT,approved INTEGER,reviewer TEXT,at TEXT,reason TEXT);
CREATE TABLE IF NOT EXISTS consent_records(id INTEGER PRIMARY KEY,sid TEXT,state TEXT,source TEXT,phone TEXT,at TEXT);
CREATE TABLE IF NOT EXISTS deliveries(id INTEGER PRIMARY KEY,snapshot INTEGER,channel TEXT,mode TEXT,state TEXT,count INTEGER,due REAL,UNIQUE(snapshot,channel,mode));
CREATE TABLE IF NOT EXISTS delivery_attempts(id INTEGER PRIMARY KEY,delivery INTEGER,rev INTEGER,body TEXT,state TEXT,receipt TEXT,at REAL);
CREATE TABLE IF NOT EXISTS audit_events(id INTEGER PRIMARY KEY,week TEXT,actor TEXT,action TEXT,at TEXT);
CREATE TABLE IF NOT EXISTS practice_turns(id INTEGER PRIMARY KEY,sid TEXT,week TEXT,side TEXT,body TEXT,at TEXT);
CREATE INDEX IF NOT EXISTS practice_by_contact ON practice_turns(sid,week,id);
CREATE TABLE IF NOT EXISTS crm_methods(sid TEXT PRIMARY KEY,email TEXT,mobile TEXT);
CREATE TABLE IF NOT EXISTS crm_profiles(sid TEXT PRIMARY KEY,name TEXT,role TEXT,mentor TEXT,phase TEXT,priority TEXT,tag TEXT,due TEXT,nextAction TEXT,version INTEGER,updated TEXT);
CREATE TABLE IF NOT EXISTS crm_interactions(id INTEGER PRIMARY KEY,sid TEXT,kind TEXT,description TEXT,actor TEXT,at TEXT);
CREATE INDEX IF NOT EXISTS crm_history ON crm_interactions(sid,id DESC);
CREATE TABLE IF NOT EXISTS mentor_tasks(snapshot INTEGER PRIMARY KEY,task TEXT,owner TEXT,resolved INTEGER);
CREATE INDEX IF NOT EXISTS weekly_by_week ON weekly_snapshots(week,row,id);
CREATE INDEX IF NOT EXISTS latest_consent ON consent_records(sid,id DESC);
CREATE INDEX IF NOT EXISTS audit_by_week ON audit_events(week,id DESC);
CREATE INDEX IF NOT EXISTS attempt_time ON delivery_attempts(at);
CREATE INDEX IF NOT EXISTS attempt_job ON delivery_attempts(delivery);
CREATE INDEX IF NOT EXISTS import_week ON imports(week,id DESC);
CREATE TABLE IF NOT EXISTS wa_threads(event TEXT PRIMARY KEY,snapshot INTEGER,received DOUBLE PRECISION,owner TEXT);
CREATE INDEX IF NOT EXISTS thread_snapshot ON wa_threads(snapshot,received);
CREATE TABLE IF NOT EXISTS wa_answers(event TEXT PRIMARY KEY,body TEXT,state TEXT,at DOUBLE PRECISION,wamid TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS wa_reminders(snapshot INTEGER PRIMARY KEY,stage INTEGER,at DOUBLE PRECISION);
CREATE INDEX IF NOT EXISTS attempt_snapshot ON wa_attempts(snapshot,at);
CREATE INDEX IF NOT EXISTS outbox_phone ON wa_outbox(phone);
`;

const outputPath = join(__dirname, '..', 'data', 'empty-crm.sqlite');

console.log('Creating empty CRM database...');
console.log('Output path:', outputPath);

// Ensure data directory exists
mkdirSync(join(__dirname, '..', 'data'), { recursive: true });

// Create database
const db = new DatabaseSync(outputPath);

try {
  // Execute schema
  db.exec(schema);
  
  // Set permissions
  chmodSync(outputPath, 0o600);
  
  // Verify tables were created
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
  
  console.log('\n✓ Empty database created successfully!');
  console.log('\nTables created:', tables.length);
  tables.forEach(t => console.log('  -', t.name));
  
  // Check row counts
  const counts = {};
  for (const { name } of tables) {
    const result = db.prepare(`SELECT COUNT(*) as count FROM ${name}`).get();
    counts[name] = result.count;
  }
  
  console.log('\nRow counts:');
  Object.entries(counts).forEach(([table, count]) => {
    console.log(`  ${table}: ${count} rows`);
  });
  
  const stats = require('node:fs').statSync(outputPath);
  console.log('\nFile size:', Math.round(stats.size / 1024), 'KB');
  console.log('\n✓ Ready to upload to Vercel Blob Storage');
  
} catch (error) {
  console.error('Error creating database:', error);
  process.exit(1);
} finally {
  db.close();
}
