"use strict";

const SESSION_KEY = "gluck-bot.session";
const AUTH_NOTICE_KEY = "gluck-bot.auth-notice";
const authForm = document.querySelector("[data-auth-form]");
const authStatus = document.querySelector("[data-auth-status]");
const anonymousButton = document.querySelector("[data-anonymous-login]");

const showMessage = (message) => {
  if (authStatus instanceof HTMLElement) {
    authStatus.textContent = message;
  }
};

function showStoredAuthNotice() {
  if (!(authStatus instanceof HTMLElement)) {
    return;
  }
  try {
    const message = sessionStorage.getItem(AUTH_NOTICE_KEY);
    if (message) {
      sessionStorage.removeItem(AUTH_NOTICE_KEY);
      showMessage(message);
    }
  } catch (error) {
    console.error("Could not read the sign-in notice.", error);
  }
}

function messageFromErrorResponse(data, status) {
  const apiError = data.error && typeof data.error === "object" ? data.error : {};
  const parts = [apiError.message, apiError.details, apiError.suggestion, data.message];
  const message = parts.filter((part) => typeof part === "string" && part.length > 0).join(" ");
  return message || `Die Anfrage ist fehlgeschlagen (HTTP ${status}).`;
}

async function readJsonResponse(response) {
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("Der Server hat keine gültige JSON-Antwort gesendet.");
  }

  if (!data || typeof data !== "object") {
    throw new Error("Der Server hat eine unerwartete Antwort gesendet.");
  }
  return data;
}

function sessionFromResponse(result, isAnonymous) {
  const expiresIn = result.jwt && result.jwt.expires_in;
  if (
    typeof expiresIn !== "number" ||
    !Number.isFinite(expiresIn) ||
    expiresIn <= 0
  ) {
    throw new Error("Der Server hat ungültige Sitzungstoken gesendet.");
  }

  return {
    auth_version: 2,
    access_token_expires_at: Date.now() + expiresIn * 1000,
    is_teacher: result.is_teacher === true,
    is_anonymous: isAnonymous,
  };
}

async function authenticate(endpoint, payload, successMessage, isAnonymous = false) {
  const buttons = [
    ...(authForm instanceof HTMLFormElement
      ? authForm.querySelectorAll('button[type="submit"]')
      : []),
    ...(anonymousButton instanceof HTMLButtonElement ? [anonymousButton] : []),
  ];
  buttons.forEach((button) => {
    button.disabled = true;
  });
  showMessage("");

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Gluck-Webclient": "1",
      },
      body: JSON.stringify(payload),
    });
    const result = await readJsonResponse(response);

    if (!response.ok) {
      throw new Error(messageFromErrorResponse(result, response.status));
    }

    const session = sessionFromResponse(result, isAnonymous);
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      throw new Error("Anmeldung erfolgreich, aber die Sitzung konnte nicht gespeichert werden.");
    }

    if (authForm instanceof HTMLFormElement) {
      authForm.reset();
    }
    showMessage(successMessage);
    window.location.assign("/chat");
  } catch (error) {
    showMessage(
      error instanceof Error
        ? error.message
        : "Der Server ist nicht erreichbar. Bitte versuche es erneut.",
    );
  } finally {
    buttons.forEach((button) => {
      button.disabled = false;
    });
  }
}

function hasStoredSession() {
  for (const storageName of ["localStorage", "sessionStorage"]) {
    let storage;
    let storedSession;
    try {
      storage = window[storageName];
      storedSession = storage.getItem(SESSION_KEY);
    } catch {
      continue;
    }

    if (!storedSession) {
      continue;
    }
    try {
      const parsedSession = JSON.parse(storedSession);
      if (parsedSession && parsedSession.auth_version === 2) {
        return true;
      }
    } catch {
      // Remove invalid or pre-cookie session data below.
    }
    try {
      storage.removeItem(SESSION_KEY);
    } catch (error) {
      console.error(`Could not clear the ${storageName} session metadata.`, error);
    }
  }
  return false;
}

const storedSession = hasStoredSession();
if (!storedSession) {
  showStoredAuthNotice();
}

if (storedSession) {
  window.location.replace("/chat");
} else if (!(authStatus instanceof HTMLElement)) {
  throw new Error("Das Statusfeld des Anmeldeformulars fehlt.");
} else if (!(authForm instanceof HTMLFormElement)) {
  showMessage("Das Formular fehlt. Bitte lade die Seite neu.");
} else {
  const formType = authForm.dataset.authForm;
  const endpoints = {
    login: "/v2/account/login",
    register: "/v2/account/register",
  };
  const endpoint = endpoints[formType];
  const usernameInput = authForm.elements.namedItem("username");
  const passwordInput = authForm.elements.namedItem("password");

  if (
    typeof endpoint === "string" &&
    usernameInput instanceof HTMLInputElement &&
    passwordInput instanceof HTMLInputElement
  ) {
    authForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const payload = {
        username: usernameInput.value,
        password: passwordInput.value,
      };

      if (formType === "register") {
        const teacherPasswordInput = authForm.elements.namedItem("teacher_password");
        if (!(teacherPasswordInput instanceof HTMLInputElement)) {
          showMessage("Das Formular ist unvollständig. Bitte lade die Seite neu.");
          return;
        }
        payload.teacher_password = teacherPasswordInput.value;
      }

      void authenticate(
        endpoint,
        payload,
        formType === "register"
          ? "Konto erstellt. Du bist jetzt angemeldet."
          : "Du bist jetzt angemeldet.",
      );
    });

    if (anonymousButton instanceof HTMLButtonElement) {
      anonymousButton.addEventListener("click", () => {
        void authenticate(
          "/v2/account/login/anonymous",
          {},
          "Du verwendest Gluck-Bot anonym.",
          true,
        );
      });
    }
  } else {
    showMessage("Das Formular ist unvollständig. Bitte lade die Seite neu.");
  }
}
