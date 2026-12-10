(() => {
  const root = document.documentElement;
  const preferenceKey = "sijie-theme";
  let button;

  function applyTheme(theme) {
    const dark = theme === "dark";
    if (dark) root.dataset.theme = "dark";
    else delete root.dataset.theme;
    button?.setAttribute("aria-pressed", String(dark));
  }

  try {
    applyTheme(localStorage.getItem(preferenceKey));
  } catch {
    // Theme controls remain usable when the browser blocks storage.
  }

  document.addEventListener("DOMContentLoaded", () => {
    button = document.getElementById("themeToggle");
    if (!button) return;
    button.setAttribute("aria-pressed", String(root.dataset.theme === "dark"));
    button.addEventListener("click", () => {
      const theme = root.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(theme);
      try {
        localStorage.setItem(preferenceKey, theme);
      } catch {
        // The current page still reflects the selected theme.
      }
    });
  });

  window.addEventListener("storage", event => {
    if (event.key === preferenceKey || event.key === null) applyTheme(event.newValue);
  });
})();
