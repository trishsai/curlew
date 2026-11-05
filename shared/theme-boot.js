// Loaded synchronously in <head> so a saved theme applies before first paint.
try {
  const saved = localStorage.getItem('curlew.theme');
  if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
} catch { /* storage blocked: follow the system */ }
