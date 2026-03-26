#!/usr/bin/env node

const WebSocket = require('ws');

const WS_URL = 'ws://localhost:8766';

console.log(`Connecting to ${WS_URL}...`);

const ws = new WebSocket(WS_URL);

ws.on('open', () => {
  console.log('✓ Connected to WebSocket server');
  
  // Send a subscription request after a short delay
  setTimeout(() => {
    const request = {
      action: 'SUBSCRIBE',
      flight_number: 'EY-6'
    };
    console.log('→ Sending request:', JSON.stringify(request));
    ws.send(JSON.stringify(request));
  }, 500);
});

ws.on('message', (data) => {
  try {
    const message = JSON.parse(data);
    console.log('← Received message:');
    console.log(JSON.stringify(message, null, 2));
  } catch (e) {
    console.log('← Received data:', data);
  }
});

ws.on('error', (error) => {
  console.error('✗ WebSocket error:', error.message);
  process.exit(1);
});

ws.on('close', () => {
  console.log('✓ WebSocket connection closed');
  process.exit(0);
});

// Keep connection open for 10 seconds then close
setTimeout(() => {
  console.log('\nClosing connection...');
  ws.close();
}, 10000);
