const INIT_STATE = {
  isRunning: false,
  isBreak: false,
  workMin: 25,
  breakMin: 5,
  remainingSec: 25 * 60,
  endTime: null,
  hardcoreMode: false,
  sessions: 0,
  totalFocusMin: 0,
  streak: 0,
  lastStreakDate: null,
  mode: "blocklist",
  blocklist: ["youtube.com", "instagram.com", "twitter.com"],
  allowlist: [],
  history: {},
};

// Initialize state
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(null, (data) => {
    if (!data || Object.keys(data).length === 0) {
      chrome.storage.local.set(INIT_STATE);
    }
  });
});

// Update streak daily
function updateStreak(data) {
  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD
  const lastDate = data.lastStreakDate;
  
  if (!lastDate) {
    return { streak: 1, lastStreakDate: today };
  }
  
  if (lastDate !== today) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toLocaleDateString("en-CA");
    
    if (lastDate === yesterdayStr) {
      return { streak: data.streak + 1, lastStreakDate: today };
    } else {
      return { streak: 1, lastStreakDate: today };
    }
  }
  return {};
}

// Handle messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "CHECK_NEW_DAY") {
    chrome.storage.local.get(null, (data) => {
      const today = new Date().toLocaleDateString("en-CA");
      let updates = {};
      
      if (!data.currentDate) {
        updates.currentDate = today;
        chrome.storage.local.set(updates, () => sendResponse({ success: true }));
        return;
      }

      if (data.currentDate !== today) {
        updates.currentDate = today;
        updates.sessions = 0;
        
        if (data.lastStreakDate) {
          const yesterday = new Date();
          yesterday.setDate(yesterday.getDate() - 1);
          const yesterdayStr = yesterday.toLocaleDateString("en-CA");
          
          if (data.lastStreakDate !== today && data.lastStreakDate !== yesterdayStr) {
            updates.streak = 0;
          }
        }
        chrome.storage.local.set(updates, () => sendResponse({ success: true }));
      } else {
        sendResponse({ success: true });
      }
    });
    return true;
  }

  if (request.type === "START") {
    chrome.storage.local.get(null, (data) => {
      if (data.isRunning) {
        sendResponse({ success: false, reason: "Already running" });
        return;
      }

      let remaining = data.remainingSec;
      if (typeof remaining !== "number" || isNaN(remaining) || remaining <= 0) {
        remaining = data.isBreak ? (data.breakMin || 5) * 60 : (data.workMin || 25) * 60;
      }

      const endTime = Date.now() + remaining * 1000;
      
      chrome.storage.local.set({
        isRunning: true,
        endTime: endTime,
        remainingSec: remaining
      }, () => {
        chrome.alarms.create("pomodoroTimer", { when: endTime });
        checkAllTabs();
        sendResponse({ success: true });
      });
    });
    return true; // async
  }

  if (request.type === "PAUSE") {
    chrome.storage.local.get(null, (data) => {
      if (!data.isRunning || data.hardcoreMode) {
        sendResponse({ success: false });
        return;
      }
      
      chrome.alarms.clear("pomodoroTimer");
      const remaining = Math.max(0, Math.floor((data.endTime - Date.now()) / 1000));
      
      chrome.storage.local.set({
        isRunning: false,
        remainingSec: remaining,
        endTime: null
      }, () => sendResponse({ success: true }));
    });
    return true;
  }

  if (request.type === "RESET") {
    chrome.storage.local.get(null, (data) => {
      if (data.hardcoreMode && data.isRunning) {
        sendResponse({ success: false });
        return;
      }
      
      chrome.alarms.clear("pomodoroTimer");
      chrome.storage.local.set({
        isRunning: false,
        isBreak: false,
        remainingSec: (data.workMin || 25) * 60,
        endTime: null
      }, () => sendResponse({ success: true }));
    });
    return true;
  }
});

// Handle alarm (Timer End)
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "pomodoroTimer") {
    chrome.storage.local.get(null, async (data) => {
      const isBreak = data.isBreak;

      if (!isBreak) {
        // Focus session just ended → update stats, then auto-start break
        const today = new Date().toLocaleDateString("en-CA");
        const updatedHistory = { ...(data.history || {}) };
        updatedHistory[today] = (updatedHistory[today] || 0) + data.workMin;

        const breakRemaining = data.breakMin * 60;
        const breakEndTime = Date.now() + breakRemaining * 1000;

        let updates = {
          isBreak: true,
          isRunning: true,
          remainingSec: breakRemaining,
          endTime: breakEndTime,
          sessions: data.sessions + 1,
          totalFocusMin: (data.totalFocusMin || 0) + data.workMin,
          history: updatedHistory,
          ...updateStreak(data)
        };

        chrome.storage.local.set(updates, () => {
          chrome.alarms.create("pomodoroTimer", { when: breakEndTime });
        });

      } else {
        // Break just ended → STOP the timer, let user decide when to start next session.
        // This is the key fix: no infinite loop, hardcore mode unlocks after break.
        const workRemaining = data.workMin * 60;
        chrome.storage.local.set({
          isBreak: false,
          isRunning: false,
          remainingSec: workRemaining,
          endTime: null
        });
        // No new alarm created — timer is fully stopped.
      }

      // Play completion sound
      await playSound();
    });
  }
});

// Sound Offscreen Document
async function playSound() {
  const offscreenUrl = chrome.runtime.getURL("background/offscreen.html");
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [offscreenUrl]
  });

  if (existingContexts.length === 0) {
    await chrome.offscreen.createDocument({
      url: "background/offscreen.html",
      reasons: ["AUDIO_PLAYBACK"],
      justification: "Notification for pomodoro timer completion"
    });
  }
  
  chrome.runtime.sendMessage({ type: "PLAY_SOUND" });
}

// Blocking Logic
function isBlocked(url, data) {
  if (!url || !url.startsWith("http")) return false;
  
  try {
    const hostname = new URL(url).hostname.replace(/^www\./, "");
    
    // Focus list mode (Allowlist)
    if (data.mode === "focuslist") {
      // It's blocked if it's NOT in the allowlist
      return !data.allowlist.some(allowed => hostname.includes(allowed));
    } else {
      // Blocklist mode
      return data.blocklist.some(blocked => hostname.includes(blocked));
    }
  } catch (e) {
    return false;
  }
}

function checkTab(tabId, url, data) {
  if (!data.isRunning || data.isBreak) return;
  
  if (isBlocked(url, data)) {
    const blockedUrl = chrome.runtime.getURL("blocked/index.html") + "?url=" + encodeURIComponent(url);
    chrome.tabs.update(tabId, { url: blockedUrl });
  }
}

function checkAllTabs() {
  chrome.storage.local.get(null, (data) => {
    if (!data.isRunning || data.isBreak) return;
    chrome.tabs.query({}, (tabs) => {
      for (const tab of tabs) {
        checkTab(tab.id, tab.url, data);
      }
    });
  });
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url) {
    chrome.storage.local.get(null, (data) => {
      checkTab(tabId, changeInfo.url, data);
    });
  }
});
