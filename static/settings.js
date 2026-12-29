"use strict";

const sessionApi = window.GluckSession;
const usernameForm = document.querySelector("#username-form");
const passwordForm = document.querySelector("#password-form");
const deleteForm = document.querySelector("#delete-form");
const logoutButton = document.querySelector("#logout-button");

if (
  !sessionApi ||
  !(usernameForm instanceof HTMLFormElement) ||
  !(passwordForm instanceof HTMLFormElement) ||
  !(deleteForm instanceof HTMLFormElement) ||
  !(logoutButton instanceof HTMLButtonElement)
) {
  throw new Error("Die Einstellungsseite ist unvollständig.");
}

function showStatus(elementId, message, isError = false) {
  const status = document.getElementById(elementId);
  if (!(status instanceof HTMLElement)) {
    throw new Error(`Das Statusfeld "${elementId}" fehlt.`);
  }
  status.textContent = message;
  status.dataset.state = isError ? "error" : "success";
}

function setFormBusy(form, busy) {
  form.querySelectorAll("button, input").forEach((element) => {
    element.disabled = busy;
  });
}

function errorMessage(error) {
  return error instanceof Error ? error.message : "Die Anfrage ist fehlgeschlagen.";
}

function showFormError(statusId, error) {
  showStatus(statusId, errorMessage(error), true);
}

let currentSession;
try {
  currentSession = sessionApi.readSession();
} catch (error) {
  showStatus("username-status", errorMessage(error), true);
}

if (!currentSession) {
  window.location.replace("/login");
} else if (sessionApi.isAnonymous()) {
  window.location.replace("/chat");
} else {
  usernameForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const newUsername = usernameForm.elements.namedItem("new_username").value;
    const confirmedUsername = usernameForm.elements.namedItem("confirm_username").value;
    if (newUsername !== confirmedUsername) {
      showStatus("username-status", "Die Nutzernamen stimmen nicht überein.", true);
      return;
    }

    setFormBusy(usernameForm, true);
    showStatus("username-status", "");
    try {
      const data = await sessionApi.apiRequest("/v2/account/change-credentials", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_password: usernameForm.elements.namedItem("current_password").value,
          new_username: newUsername,
          new_password: "",
        }),
      });
      sessionApi.updateTokens(data);
      usernameForm.reset();
      showStatus("username-status", "Der Nutzername wurde geändert.");
    } catch (error) {
      showFormError("username-status", error);
    } finally {
      setFormBusy(usernameForm, false);
    }
  });

  passwordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const newPassword = passwordForm.elements.namedItem("new_password").value;
    const confirmedPassword = passwordForm.elements.namedItem("confirm_password").value;
    if (newPassword !== confirmedPassword) {
      showStatus("password-status", "Die Passwörter stimmen nicht überein.", true);
      return;
    }

    setFormBusy(passwordForm, true);
    showStatus("password-status", "");
    try {
      const data = await sessionApi.apiRequest("/v2/account/change-credentials", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_password: passwordForm.elements.namedItem("current_password").value,
          new_username: "",
          new_password: newPassword,
        }),
      });
      sessionApi.updateTokens(data);
      passwordForm.reset();
      showStatus("password-status", "Das Passwort wurde geändert.");
    } catch (error) {
      showFormError("password-status", error);
    } finally {
      setFormBusy(passwordForm, false);
    }
  });

  deleteForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!window.confirm("Möchtest du dein Konto wirklich dauerhaft löschen?")) {
      return;
    }

    setFormBusy(deleteForm, true);
    showStatus("delete-status", "");
    try {
      await sessionApi.apiRequest("/v2/account/delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: deleteForm.elements.namedItem("password").value,
        }),
      });
      sessionApi.clearSession();
    } catch (error) {
      showFormError("delete-status", error);
    } finally {
      setFormBusy(deleteForm, false);
    }
  });
}

logoutButton.addEventListener("click", sessionApi.clearSession);
