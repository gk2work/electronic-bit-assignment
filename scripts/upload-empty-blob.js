#!/usr/bin/env node
const { put } = require('@vercel/blob');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

async function uploadEmptyDatabase() {
  console.log('Uploading empty CRM database to Vercel Blob Storage...\n');
  
  const dbPath = join(__dirname, '..', 'data', 'empty-crm.sqlite');
  const fileBuffer = readFileSync(dbPath);
  
  console.log('File path:', dbPath);
  console.log('File size:', Math.round(fileBuffer.length / 1024), 'KB');
  console.log('\nUploading to blob key: demo.sqlite');
  
  try {
    const blob = await put('demo.sqlite', fileBuffer, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    
    console.log('\n✓ Upload successful!');
    console.log('\nBlob details:');
    console.log('  URL:', blob.url);
    console.log('  Pathname:', blob.pathname);
    console.log('  Content-Type:', blob.contentType);
    console.log('  Size:', Math.round(blob.size / 1024), 'KB');
    console.log('\n✓ Empty database is now live on Vercel!');
    console.log('  Visit https://electronic-bit-assignment.vercel.app to see clean workspace');
    
  } catch (error) {
    console.error('\n✗ Upload failed:', error.message);
    if (error.message.includes('token')) {
      console.error('\nMake sure BLOB_READ_WRITE_TOKEN is set in your environment.');
      console.error('You can find it in Vercel project settings > Environment Variables');
    }
    process.exit(1);
  }
}

uploadEmptyDatabase();
