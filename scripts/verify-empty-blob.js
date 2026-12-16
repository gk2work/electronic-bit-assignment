#!/usr/bin/env node
const { get } = require('@vercel/blob');

async function verifyEmptyBlob() {
  console.log('Verifying empty database in Vercel Blob Storage...\n');
  
  try {
    const blob = await get('demo.sqlite', { access: 'private' });
    
    if (!blob || !blob.blob) {
      console.error('✗ Blob not found');
      process.exit(1);
    }
    
    console.log('Blob found:');
    console.log('  URL:', blob.url);
    console.log('  Size:', Math.round(blob.blob.size / 1024), 'KB');
    console.log('  Uploaded:', blob.blob.uploadedAt);
    
    // Download and check
    const response = await fetch(blob.url);
    const buffer = Buffer.from(await response.arrayBuffer());
    
    // Check if it's a valid SQLite database
    const magic = buffer.toString('utf8', 0, 15);
    if (!magic.startsWith('SQLite format')) {
      console.error('\n✗ Not a valid SQLite database!');
      process.exit(1);
    }
    
    console.log('\n✓ Valid SQLite database confirmed');
    console.log('  Database size:', Math.round(buffer.length / 1024), 'KB');
    
    // For empty database, it should be around 200KB (schema only)
    if (buffer.length < 300000) {
      console.log('\n✓ Database appears to be empty (small size indicates no bulk data)');
    } else {
      console.log('\n⚠ Warning: Database is larger than expected (may contain data)');
    }
    
  } catch (error) {
    console.error('\n✗ Verification failed:', error.message);
    process.exit(1);
  }
}

verifyEmptyBlob();
