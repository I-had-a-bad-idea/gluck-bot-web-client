"use strict";

const authForm = document.querySelector("[data-auth-form]");
const authStatus = document.querySelector("[data-auth-status]");

const showMessage = (message) => {
  if (authStatus instanceof HTMLElement) {
    authStatus.textContent = message;
  }
};

if (!(authStatus instanceof HTMLElement)) {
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
  const submitButton = authForm.querySelector('button[type="submit"]');

  if (
    typeof endpoint === "string" &&
    usernameInput instanceof HTMLInputElement &&
    passwordInput instanceof HTMLInputElement &&
    submitButton instanceof HTMLButtonElement
  ) {
    authForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      authStatus.textContent = "";
      submitButton.disabled = true;

      const payload = {
        username: usernameInput.value,
        password: passwordInput.value,
      };

      if (formType === "register") {
        const teacherPasswordInput = authForm.elements.namedItem("teacher_password");
        if (!(teacherPasswordInput instanceof HTMLInputElement)) {
          showMessage("Das Formular ist unvollständig. Bitte lade die Seite neu.");
          submitButton.disabled = false;
          return;
        }
        payload.teacher_password = teacherPasswordInput.value;
      }

      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });
        let result;
        try {
          result = await response.json();
        } catch {
          throw new Error("Der Server hat keine gültige JSON-Antwort gesendet.");
        }

        if (!result || typeof result !== "object") {
          throw new Error("Der Server hat eine unerwartete Antwort gesendet.");
        }

        if (!response.ok) {
          const apiError =
            result.error && typeof result.error === "object" ? result.error : {};
          const errorMessage = apiError.message || result.message || "Anmeldung fehlgeschlagen.";
          const details = apiError.details;
          const suggestion = apiError.suggestion;
          showMessage([errorMessage, details, suggestion].filter(Boolean).join(" "));
          return;
        }

        const accessToken = result.jwt && result.jwt.token;
        const refreshToken = result.refresh_token && result.refresh_token.token;
        if (typeof accessToken !== "string" || typeof refreshToken !== "string") {
          throw new Error("Der Server hat eine unerwartete Antwort gesendet.");
        }

        try {
          sessionStorage.setItem(
            "gluck-bot.session",
            JSON.stringify({
              access_token: accessToken,
              refresh_token: refreshToken,
              expires_in: result.jwt.expires_in,
              is_teacher: result.is_teacher === true,
            }),
          );
        } catch {
          showMessage("Anmeldung erfolgreich, aber die Sitzung konnte nicht gespeichert werden.");
          return;
        }

        authForm.reset();
        showMessage(
          formType === "register"
            ? "Konto erstellt. Du bist jetzt angemeldet."
            : "Du bist jetzt angemeldet.",
        );
      } catch (error) {
        showMessage(
          error instanceof Error
            ? error.message
            : "Der Server ist nicht erreichbar. Bitte versuche es erneut.",
        );
      } finally {
        submitButton.disabled = false;
      }
    });
  } else {
    showMessage("Das Formular ist unvollständig. Bitte lade die Seite neu.");
  }
}
