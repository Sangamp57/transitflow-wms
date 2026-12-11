/* Waypoint WMS — public account request form. */
(function () {
  "use strict";

  const form = document.getElementById("registerForm");
  const nameInput = document.getElementById("registerName");
  const emailInput = document.getElementById("registerEmail");
  const roleInput = document.getElementById("registerRole");
  const titleInput = document.getElementById("registerTitle");
  const passwordInput = document.getElementById("registerPassword");
  const confirmInput = document.getElementById("registerConfirm");
  const errorBox = document.getElementById("registerError");
  const successBox = document.getElementById("registerSuccess");
  const toggle = document.getElementById("toggleRegisterPassword");
  const submitButton = form ? form.querySelector("button[type='submit']") : null;
  let approvalTimer = null;

  function stopApprovalWatch() {
    if (approvalTimer) window.clearInterval(approvalTimer);
    approvalTimer = null;
  }

  function startApprovalWatch(email, token) {
    stopApprovalWatch();
    if (!email || !token) return;
    const check = async function () {
      try {
        const result = await window.TF_API.request(
          "/auth/registration-status?email=" + encodeURIComponent(email) + "&token=" + encodeURIComponent(token)
        );
        if (result.status === "ACTIVE") {
          stopApprovalWatch();
          if (successBox) {
            successBox.innerHTML = '<strong>Approved by the administrator.</strong><br>Your account is active. You can sign in now.' +
              '<div class="mt-2"><a href="login.html" class="btn btn-lime btn-sm">Sign in now <i class="fa-solid fa-arrow-right ms-1"></i></a></div>';
            successBox.classList.remove("d-none");
          }
        } else if (result.status === "DISABLED") {
          stopApprovalWatch();
          showError("This account request was disabled by an administrator. Contact the warehouse manager for help.");
        }
      } catch (error) {
        /* Keep waiting; the status endpoint may be briefly unavailable. */
      }
    };
    check();
    approvalTimer = window.setInterval(check, 3500);
  }

  function showError(message) {
    if (!errorBox) return;
    errorBox.textContent = message;
    errorBox.classList.remove("d-none");
    if (successBox) successBox.classList.add("d-none");
  }

  function hideError() {
    if (errorBox) errorBox.classList.add("d-none");
  }

  function showSuccess(message) {
    if (!successBox) return;
    successBox.innerHTML = '<strong>Request received.</strong><br>' + message;
    successBox.classList.remove("d-none");
    hideError();
  }

  function setBusy(busy) {
    if (!submitButton) return;
    submitButton.disabled = busy;
    submitButton.innerHTML = busy
      ? '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Sending request…'
      : 'Send request <i class="fa-solid fa-paper-plane ms-1"></i>';
  }

  function validate() {
    const name = (nameInput.value || "").trim();
    const email = (emailInput.value || "").trim().toLowerCase();
    const password = passwordInput.value || "";
    const confirm = confirmInput.value || "";
    if (name.length < 2) return "Enter your full name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a valid work email address.";
    if (!roleInput.value) return "Choose the role you are requesting.";
    if (password.length < 8) return "Use a password of at least 8 characters.";
    if (password !== confirm) return "The two passwords do not match.";
    return "";
  }

  if (form) {
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      hideError();
      const message = validate();
      if (message) {
        showError(message);
        return;
      }
      setBusy(true);
      try {
        const result = await window.TF_API.request("/auth/register", {
          method: "POST",
          body: {
            name: nameInput.value.trim(),
            email: emailInput.value.trim().toLowerCase(),
            role: roleInput.value,
            title: titleInput.value.trim(),
            password: passwordInput.value
          }
        });
        form.classList.add("d-none");
        showSuccess((result.message || "Your request is waiting for administrator approval.") + "<br><span class=\"small\">This page will update automatically when the administrator approves it.</span>");
        startApprovalWatch(result.email || emailInput.value.trim().toLowerCase(), result.requestToken);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (error) {
        setBusy(false);
        showError(error.message || "The account request could not be sent. Please try again.");
        if (error.status === 409) {
          emailInput.focus();
          emailInput.select();
        }
      }
    });
  }

  if (toggle && passwordInput) {
    toggle.addEventListener("click", function () {
      const isPassword = passwordInput.type === "password";
      passwordInput.type = isPassword ? "text" : "password";
      if (confirmInput) confirmInput.type = passwordInput.type;
      toggle.innerHTML = isPassword
        ? '<i class="fa-regular fa-eye-slash"></i>'
        : '<i class="fa-regular fa-eye"></i>';
      toggle.setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
    });
  }

  // An authenticated user should use Administration → Add user instead.
  if (window.TF_API && window.TF_API.token()) {
    window.location.replace("app.html#dashboard");
    return;
  }

  if (nameInput) nameInput.focus();

  window.addEventListener("beforeunload", stopApprovalWatch);
})();
