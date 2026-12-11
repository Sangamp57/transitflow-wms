/* Waypoint WMS — sign-in against the live API. */
(function () {
  "use strict";

  const form = document.getElementById("loginForm");
  const emailInput = document.getElementById("loginEmail");
  const passwordInput = document.getElementById("loginPassword");
  const rememberInput = document.getElementById("remember");
  const errorBox = document.getElementById("loginError");
  const noticeBox = document.getElementById("loginNotice");
  const toggle = document.getElementById("togglePassword");
  const submitButton = form ? form.querySelector("button[type='submit']") : null;

  function showError(message) {
    if (!errorBox) return;
    errorBox.textContent = message;
    errorBox.classList.remove("d-none");
  }

  function hideError() {
    if (errorBox) errorBox.classList.add("d-none");
  }

  function setBusy(busy) {
    if (!submitButton) return;
    submitButton.disabled = busy;
    submitButton.innerHTML = busy
      ? '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Signing in…'
      : 'Open workspace <i class="fa-solid fa-arrow-right ms-1"></i>';
  }

  if (form) {
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      hideError();
      const email = (emailInput.value || "").trim().toLowerCase();
      const password = passwordInput.value || "";
      if (!email || !password) {
        showError("Enter your work email and password.");
        return;
      }
      setBusy(true);
      try {
        await window.TF_API.login(email, password, rememberInput && rememberInput.checked);
        window.location.href = "app.html#dashboard";
      } catch (error) {
        setBusy(false);
        showError(error.message || "Sign-in failed. Please try again.");
        passwordInput.focus();
        passwordInput.select();
      }
    });
  }

  if (toggle) {
    toggle.addEventListener("click", function () {
      const isPassword = passwordInput.type === "password";
      passwordInput.type = isPassword ? "text" : "password";
      toggle.innerHTML = isPassword
        ? '<i class="fa-regular fa-eye-slash"></i>'
        : '<i class="fa-regular fa-eye"></i>';
      toggle.setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
    });
  }

  const forgot = document.getElementById("forgotLink");
  if (forgot) {
    forgot.addEventListener("click", function (event) {
      event.preventDefault();
      showError("Password resets are handled by your warehouse administrator. Contact them to have a new temporary password issued.");
    });
  }

  // Already signed in? Go straight to the workspace.
  if (window.TF_API && window.TF_API.token()) {
    window.location.replace("app.html#dashboard");
    return;
  }

  if (emailInput) emailInput.focus();

  const params = new URLSearchParams(window.location.search);
  if (params.get("password") === "changed" && noticeBox) {
    noticeBox.textContent = "Password updated. Sign in again with your new password.";
    noticeBox.classList.remove("d-none");
  }
})();
