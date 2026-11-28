I think it's a good idea to have a Y'all need to move. Oh, ah, y'all need Apa, gitu? Sama. Iya, berarti tadi Yang benar, di pas 1 berarti, berarti itu Ya, itu Mm.
 * Push Notification Test Utilities
 * Usage: Include this script, then run commands in browser console
 */

console.log('Push Notification Test Utilities Loaded');
console.log('Available commands: testPush(), debugSW(), debugNotification()');

// Test push subscription status
window.testPush = async function() {
  console.clear();
  console.log('%c=== PUSH NOTIFICATION TEST ===', 'color: blue; font-size: 16px; font-weight: bold');
  
  const tests = {
    'ServiceWorker Support': () => 'serviceWorker' in navigator,
    'PushManager Support': () => 'PushManager' in window,
    'Notification Support': () => 'Notification' in window,
    'Notification Permission': () => Notification.permission
  };
  
  for (const [test, fn] of Object.entries(tests)) {
    try {
      const result = fn();
      const status = result === true ? 'OK' : result === 'granted' ? 'GRANTED' : result === false ? 'NO' : String(result);
      console.log(`${status} ${test}: ${result}`);
    } catch (e) {
      console.log(`${test}: Error - ${e.message}`);
    }
  }
  
  // Check service worker registration
  console.log('');
  console.log('%cService Worker Details:', 'color: blue; font-weight: bold');
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    console.log(`Found ${regs.length} service worker(s)`);
    for (const reg of regs) {
      console.log(`  • Scope: ${reg.scope}`);
      console.log(`    Active: ${reg.active ? 'Yes' : 'No'}`);
    }
  } catch (e) {
    console.log(`Error: ${e.message}`);
  }
  
  // Check push subscription
  console.log('');
  console.log('%cPush Subscription Details:', 'color: blue; font-weight: bold');
  try {
    const reg = await navigator.serviceWorker.ready;
    const subscription = await reg.pushManager.getSubscription();
    if (subscription) {
      console.log('Active Subscription:');
      console.log(`  Endpoint: ${subscription.endpoint?.substring(0, 60)}...`);
      console.log(`  Keys: ${subscription.getKey ? 'Present' : 'Unknown'}`);
    } else {
      console.log('No active subscription');
    }
  } catch (e) {
    console.log(`Error: ${e.message}`);
  }
  
  // Check localStorage
  console.log('');
  console.log('%cLocalStorage Check:', 'color: blue; font-weight: bold');
  const keys = [
    'kamtib_push_subscription',
    'kamtib_user',
    'kamtib_logs',
    'kamtib_barang_sitaan'
  ];
  for (const key of keys) {
    const value = localStorage.getItem(key);
    if (value) {
      const size = new Blob([value]).size;
      console.log(`${key}: ${size} bytes`);
    } else {
      console.log(`${key}: Not found`);
    }
  }
  
  console.log('');
  console.log('%cNext Steps:', 'color: green; font-weight: bold');
  console.log('1. debugSW() - Check service worker status');
  console.log('2. debugNotification() - Test notification');
  console.log('3. Re-login to refresh subscription');
};

// Debug service worker
window.debugSW = async function() {
  console.clear();
  console.log('%c=== SERVICE WORKER DEBUG ===', 'color: purple; font-size: 16px; font-weight: bold');
  
  try {
    const controller = navigator.serviceWorker.controller;
    console.log(`Controller: ${controller ? 'Present' : 'None'}`);
    
    const regs = await navigator.serviceWorker.getRegistrations();
    console.log(`Registrations: ${regs.length}`);
    
    for (const reg of regs) {
      console.log(`\nRegistration: ${reg.scope}`);
      console.log(`  Installing: ${reg.installing ? 'Yes' : 'No'}`);
      console.log(`  Waiting: ${reg.waiting ? 'Yes' : 'No'}`);
      console.log(`  Active: ${reg.active ? 'Yes' : 'No'}`);
      
      if (reg.active) {
        console.log(`  Active SW state: ${reg.active.state}`);
      }
    }
  } catch (e) {
    console.error(`Error: ${e.message}`);
  }
  
  console.log('\nCommands:');
  console.log('  navigator.serviceWorker.getRegistrations()');
  console.log('  navigator.serviceWorker.unregister()');
  console.log('  location.reload()');
};

// Debug notification
window.debugNotification = async function() {
  console.clear();
  console.log('%c=== NOTIFICATION DEBUG ===', 'color: orange; font-size: 16px; font-weight: bold');
  
  console.log(`Notification Permission: ${Notification.permission}`);
  console.log('');
  
    if (Notification.permission !== 'granted') {
    console.log('Notifications not permitted');
    console.log('Fix: Browser Settings → Notifications → Allow');
    return;
  }
  
  console.log('Sending test notification...');
  try {
    const reg = await navigator.serviceWorker.ready;
    if (reg) {
      await reg.showNotification('Test Notification', {
        body: 'This is a test notification from Push Notification Debugger',
        icon: '',
        badge: '',
        tag: 'test-notification',
        requireInteraction: true,
        vibrate: [200, 100, 200]
      });
      console.log('Notification sent via Service Worker');
    }
  } catch (e) {
    console.error(`Error: ${e.message}`);
  }
};

// Show quick help
window.quickHelp = function() {
  console.clear();
  console.log('%c=== PUSH NOTIFICATIONS TROUBLESHOOTING ===', 'color: green; font-size: 14px; font-weight: bold');
  console.log(`
1. Run testPush() - Check if everything is configured
2. If ServiceWorker missing:
   - Check browser console for errors
   - Try: navigator.serviceWorker.getRegistrations()
   - Try: location.reload()

3. If PushManager missing:
   - Browser might not support push (use Chrome/Firefox)
   - Check if running on https:// (or localhost)

4. If Notification permission denied:
   - Browser Settings → Privacy → Notifications
   - Find this website and set to "Allow"

5. If subscription missing:
   - Login again
   - Grant notification permission
   - Run debugSW() to check SW status

6. To send test push:
   - Use: node server/push_sender.js <NIS> "message"
   - Or use server/send_push_on_violation.js
  `);
};

console.log('%cReady! Run testPush() to start', 'color: green; font-weight: bold');
