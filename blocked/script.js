document.addEventListener('DOMContentLoaded', () => {
  // Extract URL from query param
  const urlParams = new URLSearchParams(window.location.search);
  const targetUrl = urlParams.get('url');
  
  if (targetUrl) {
    try {
      const parsedUrl = new URL(targetUrl);
      document.getElementById('blocked-url').textContent = parsedUrl.hostname.replace(/^www\./, "");
    } catch (e) {
      document.getElementById('blocked-url').textContent = targetUrl;
    }
  }

  // Timer ticking logic
  const timerEl = document.getElementById('timer');
  
  function updateTimer() {
    chrome.storage.local.get(null, (data) => {
      if (!data.isRunning || data.isBreak) {
        if (targetUrl) {
          window.location.href = targetUrl;
        } else {
          timerEl.textContent = "00:00";
          document.querySelector('.message').innerHTML = "Your focus session is <span class='highlight' style='color:#6bffc8'>complete</span>.<br/>You can now access this site.";
          document.querySelector('.timer-label').textContent = "SESSION ENDED";
        }
        return;
      }
      
      const remainingSec = Math.max(0, Math.floor((data.endTime - Date.now()) / 1000));
      const m = Math.floor(remainingSec / 60);
      const s = remainingSec % 60;
      timerEl.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    });
  }

  updateTimer();
  setInterval(updateTimer, 1000);
});
