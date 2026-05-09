const fs = require('fs');
fs.readdirSync('/proc').forEach(pid => {
  if (parseInt(pid)) {
    try {
      const cmdline = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ');
      if (cmdline.includes('node') && !cmdline.includes('test_port')) {
        console.log(`PID ${pid}: ${cmdline}`);
      }
    } catch(e) {}
  }
});
