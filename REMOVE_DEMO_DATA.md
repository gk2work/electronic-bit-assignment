# How to Remove Demo Data from Live Site

## Current Situation

The live Vercel deployment at https://electronic-bit-assignment.vercel.app currently shows:
- **1005 students** (synthetic test data)
- Sample learning tracks and progress
- Flagged contacts and consent holds

This data is stored in Vercel Blob Storage and was uploaded as part of the demo setup.

## Why Demo Data Is Showing

The Vercel deployment uses **Blob Storage** to persist the database across deployments. The blob storage currently contains:
- `demo.sqlite` - Database with 1005 synthetic students
- `founder.sqlite` - Authentication database

Even though we removed all UI warnings, the actual DATA in the database is still the 1000-student demo dataset.

## Solutions to Remove Demo Data

### Option 1: Upload Empty Database to Vercel Blob (Recommended)

1. **Create an empty database locally:**
   ```bash
   cd /Users/gautamthakur/Desktop/electronic-bit
   npm run build
   # Create empty database
   rm -f data/empty.sqlite
   node -e "
   const { DatabaseSync } = require('node:sqlite');
   const { schema } = require('./lib/schema.js');
   const { mkdirSync } = require('node:fs');
   mkdirSync('data', { recursive: true });
   const db = new DatabaseSync('data/empty.sqlite');
   db.exec(schema);
   db.close();
   "
   ```

2. **Upload to Vercel Blob Storage:**
   ```bash
   # Install Vercel CLI
   npm i -g vercel
   
   # Upload empty database (requires Vercel token)
   vercel blob put data/empty.sqlite --prod --token YOUR_VERCEL_TOKEN
   ```

3. **Update the blob reference in deployment**
   - Contact Vercel support or manually update blob storage reference
   - Point `demo.sqlite` to the empty database

### Option 2: Add Message for Demo Users

Add a prominent message explaining this is a demo workspace:

**Update `app/page.tsx`:**
```typescript
{data?.synthetic && rows.length > 100 && (
  <div className="info-banner">
    <strong>Demo Workspace:</strong> This contains sample data for demonstration. 
    Upload your own Excel file to work with real students.
  </div>
)}
```

### Option 3: Disable Synthetic Mode (Not Recommended for Vercel)

This requires migrating away from blob storage to a real database:
- Set `EB_SYNTHETIC=0` in vercel.json
- Configure PostgreSQL connection
- Upload empty database to PostgreSQL
- Remove blob storage dependency

**Note:** This is complex and requires infrastructure changes.

### Option 4: Clear Data Through UI (Simplest)

Create an admin function to clear all data:

1. Add a "Clear Demo Data" button in Settings
2. Function deletes all records from tables
3. User can then upload their own data

## Recommended Approach

For immediate deployment without demo data showing:

**Add this to README and site:**
```
🎯 This is a demo workspace pre-loaded with sample students for evaluation.

To use with your own data:
1. Sign in
2. Click "Import workbook"  
3. Upload your Excel file
4. Your data will replace the demo data
```

## Technical Details

### Current Blob Storage Contents:
- `founder.sqlite` - 20KB (authentication)
- `demo.sqlite` - 1.3MB (1005 students with full progress data)

### Empty Database Would Contain:
- All table schemas (from `lib/schema.ts`)
- Zero data rows
- Ready for first Excel import

### Files That Populate Demo Data:
- `lib/demo.ts` - Generates synthetic students
- `data/vercel/seed/data/scale-check.sqlite` - Pre-built demo database
- `data/vercel/seed/data/synthetic-1000.xlsx` - Sample Excel file

## Conclusion

**The UI is clean (no warnings), but the DATA is still demo/synthetic.**

To truly remove demo data, you need to:
1. Upload an empty database to Vercel Blob Storage, OR
2. Add clear messaging that this is a demo with sample data, OR  
3. Migrate to a real database infrastructure (PostgreSQL)

The simplest immediate solution is **Option 2** - add a clear message that this is a demo workspace with sample data that will be replaced when users upload their own Excel files.
