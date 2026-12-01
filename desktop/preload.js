const { contextBridge, ipcRenderer } = require('electron');

// Expose safe desktop helpers to the renderer without modifying app/ source files
contextBridge.exposeInMainWorld('StudyBuddyDesktop', {
  isDesktop: true,
  platform: process.platform,
  focusForAlarm: () => ipcRenderer.send('sb:focus-alarm'),
  notify: (title, body) => ipcRenderer.send('sb:notify', { title, body }),
});

// Automatically focus & flash the desktop window if a Surprise Study Alarm screen appears
window.addEventListener('DOMContentLoaded', () => {
  const observer = new MutationObserver(() => {
    if (document.querySelector('.alarm-screen')) {
      ipcRenderer.send('sb:focus-alarm');
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
});
