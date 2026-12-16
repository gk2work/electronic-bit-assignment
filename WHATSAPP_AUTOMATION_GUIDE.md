# WhatsApp Simulator - Student Reply Automation Guide

## How the Automation Works

### The Feature
When "Ayush replies automatically" checkbox is checked, after the student sends a message, Ayush should automatically respond based on intent detection.

### The Code Flow

1. **User clicks "Send as student"** with automation enabled
2. **Student message is added** to practice_turns table
3. **Intent detection runs**:
   - Local: `ayushReply()` function in `lib/conversation.ts`
   - AI: Nemotron API (if enabled)
4. **Suggestion generated** based on the student's message
5. **Auto-reply sent** if `input.auto !== false && next.suggestion`

### Key Code Locations

#### Frontend (chat.tsx)
```typescript
const [auto, setAuto] = useState(true); // Default: enabled

<label className="autoanswer">
  <input
    type="checkbox"
    checked={auto}
    disabled={disabled}
    onChange={(e) => setAuto(e.target.checked)}
  />
  Ayush replies automatically
</label>
```

#### Backend (store.ts - rehearse function)
```typescript
const next = interpret(student).label === "Opt-out request"
  ? interpret(student)
  : (inferred ?? ayushReply(student, info.topic, info.step, ...));

if (input.auto !== false && next.suggestion)
  await add("founder", next.suggestion);
```

#### Intent Detection (conversation.ts)
```typescript
export function ayushReply(raw: string, topic: string, step: string, previous = "") {
  const intent = interpret(raw);
  let suggestion = intent.suggestion;
  // ... logic to generate contextual suggestions
  return { ...intent, suggestion };
}
```

## Why It Might Not Work

### 1. Empty Database Issue
**Problem**: With the empty database, there are no students or weekly snapshots.

**Solution**: Import a student workbook first:
1. Sign in to https://electronic-bit-assignment.vercel.app
2. Click "Import workbook"
3. Upload an Excel file with student data
4. Navigate to WhatsApp simulator

### 2. Missing Student Context
**Problem**: The function needs `info.topic` and `info.step` from weekly snapshot.

**Check if data exists**:
```sql
SELECT COUNT(*) FROM weekly_snapshots;
SELECT COUNT(*) FROM students;
```

If both are 0, the simulator has no context to generate meaningful replies.

### 3. Intent Not Generating Suggestion
**Problem**: Some student messages might not trigger a suggestion.

**Examples that SHOULD work**:
- "I'm stuck" → Needs support
- "Thanks" → Acknowledged  
- "What's next?" → Question
- "I finished the module" → Reports completion
- "Hi" → Greeting

**Test locally**:
```javascript
const { ayushReply } = require('./lib/conversation');
console.log(ayushReply("I'm stuck", "FIFO design", "Write a testbench"));
// Should return: { label, advice, suggestion }
```

### 4. Checkbox State Not Persisting
**Problem**: State might reset between interactions.

**Check**: The `auto` state is local to the component and defaults to `true`.

## Testing the Automation

### Step 1: Verify Database Has Data
```bash
cd /Users/gautamthakur/Desktop/electronic-bit
sqlite3 data/empty-crm.sqlite

SELECT COUNT(*) FROM students;
SELECT COUNT(*) FROM weekly_snapshots;
SELECT COUNT(*) FROM practice_turns;
```

### Step 2: Import Sample Data
If counts are 0, import an Excel file with at least one student.

### Step 3: Test Automation
1. Go to WhatsApp simulator
2. Select a student
3. Ensure "Ayush replies automatically" is **checked** ✓
4. Send founder message: "Hi! How is your module going?"
5. Click student reply: **"Needs help"**
6. Click "Send as student"
7. **Expected**: Ayush should automatically reply with help

### Step 4: Check Network Tab
In browser DevTools > Network:
- Look for POST to `/api/workspace`
- Check request payload: `auto: true` should be present
- Check response: should include new turn with `side: "founder"`

## Common Issues & Fixes

### Issue 1: "Ayush replies automatically" is checked but no auto-reply

**Fix 1 - Verify Data Exists**:
```bash
# Check if student has weekly snapshot
sqlite3 data/empty-crm.sqlite "
SELECT s.sid, w.data 
FROM students s 
LEFT JOIN weekly_snapshots w ON s.sid = w.sid 
WHERE w.week = '2026-12-14'
LIMIT 1;
"
```

**Fix 2 - Check if suggestion is empty**:
Add logging to `lib/store.ts`:
```typescript
console.log('Auto:', input.auto, 'Suggestion:', next.suggestion);
if (input.auto !== false && next.suggestion)
  await add("founder", next.suggestion);
```

**Fix 3 - Try a different student message**:
Some messages like "ok" or single words might not generate strong suggestions.

### Issue 2: Empty database uploaded

**Solution**: Upload sample data via Import workbook
OR
**Use local database** instead:
```bash
# Copy one of the test databases
cp data/check.sqlite data/progress.sqlite
# Restart dev server
npm run dev
```

## For Production (Vercel)

Since we uploaded an empty database to Vercel, users need to:

1. **Sign in** (no password)
2. **Import workbook** with student data
3. **Wait for import** to complete
4. **Then use** WhatsApp simulator

The automation will work once there's student data with `topic` and `step` fields.

## Quick Fix: Add Test Student

Create a script to add one test student:

```javascript
// scripts/add-test-student.js
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('data/empty-crm.sqlite');

const week = '2026-12-14';
const data = {
  sid: 'TEST-001',
  name: 'Test Student',
  role: 'RTL Design Engineer',
  stage: 'Module 3',
  done: ['Module 1', 'Module 2'],
  pending: ['Module 3', 'Module 4'],
  step: 'Write a testbench for the FIFO',
  state: 'On Track'
};

db.exec('BEGIN');
db.prepare('INSERT OR IGNORE INTO students(sid) VALUES(?)').run(data.sid);
const id = db.prepare(`
  INSERT INTO weekly_snapshots(sid,week,batch,row,data) 
  VALUES(?,?,1,1,?) RETURNING id
`).get(data.sid, week, JSON.stringify(data)).id;

db.prepare(`
  INSERT INTO drafts(id,body,rev,review,approved,reviewer,at,reason) 
  VALUES(?,?,1,'pending',0,'',datetime('now'),'')
`).run(id, 'Hi! How is Module 3 going?');

db.exec('COMMIT');
db.close();

console.log('Test student added!');
```

Run:
```bash
node scripts/add-test-student.js
```

Then upload to Vercel blob storage.

## Summary

**Automation requires**:
1. ✅ Student data imported
2. ✅ Weekly snapshot with `topic` and `step`
3. ✅ "Ayush replies automatically" checked
4. ✅ Student message that generates intent

**Current issue**: Empty database on Vercel has no students, so automation has no context to work with.

**Solution**: Import Excel workbook first, then use simulator.
