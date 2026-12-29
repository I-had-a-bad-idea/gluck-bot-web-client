"use strict";

(() => {
  const SESSION_KEY = "gluck-bot.session";
  const AUTH_NOTICE_KEY = "gluck-bot.auth-notice";
  const WEBCLIENT_AUTH_HEADER = "X-Gluck-Webclient";
  const REFRESH_LOCK_NAME = "gluck-bot-session-refresh";
  const ACCESS_TOKEN_REFRESH_BUFFER_MS = 30_000;
  let session = null;
  let refreshPromise = null;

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

  function saveSession() {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      throw new Error("Die Sitzung konnte nicht gespeichert werden.");
    }
  }

  function clearStoredSession() {
    for (const storageName of ["localStorage", "sessionStorage"]) {
      try {
        window[storageName].removeItem(SESSION_KEY);
      } catch (error) {
        console.error(`Could not clear the ${storageName} session metadata.`, error);
      }
    }
  }

  function setAuthNotice(message) {
    if (!message) {
      return;
    }
    try {
      sessionStorage.setItem(AUTH_NOTICE_KEY, message);
    } catch (error) {
      console.error("Could not save the sign-in notice for the login page.", error);
    }
  }

  function clearSession(message = "") {
    session = null;
    clearStoredSession();
    setAuthNotice(message);
    void fetch("/webclient/logout", {
      method: "POST",
      headers: { [WEBCLIENT_AUTH_HEADER]: "1" },
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Logout failed (HTTP ${response.status}).`);
        }
      })
      .catch((error) => {
        console.error("Could not clear the server-side webclient session.", error);
        setAuthNotice("Die Abmeldung konnte serverseitig nicht vollständig abgeschlossen werden.");
      })
      .finally(() => {
        window.location.replace("/login");
      });
  }

  function validateStoredSession(value) {
    if (
      !value ||
      value.auth_version !== 2 ||
      typeof value.access_token_expires_at !== "number" ||
      typeof value.is_teacher !== "boolean" ||
      typeof value.is_anonymous !== "boolean"
    ) {
      throw new Error("Die gespeicherte Sitzung ist ungültig. Bitte melde dich erneut an.");
    }
    return value;
  }

  function readSession() {
    let storedSession;
    try {
      storedSession = localStorage.getItem(SESSION_KEY);
      if (!storedSession) {
        storedSession = sessionStorage.getItem(SESSION_KEY);
      }
    } catch {
      throw new Error("Der Browserspeicher ist nicht verfügbar. Bitte prüfe deine Einstellungen.");
    }

    if (!storedSession) {
      session = null;
      return null;
    }

    try {
      session = validateStoredSession(JSON.parse(storedSession));
    } catch (error) {
      const message = error instanceof Error
        ? error
        : new Error("Die gespeicherte Sitzung ist ungültig. Bitte melde dich erneut an.");
      clearSession(message.message);
      throw message;
    }
    return session;
  }

  function accessTokenNeedsRefresh() {
    return (
      !Number.isFinite(session.access_token_expires_at) ||
      session.access_token_expires_at <= Date.now() + ACCESS_TOKEN_REFRESH_BUFFER_MS
    );
  }

  async function refreshSessionUnderLock(force) {
    const previousExpiration = session.access_token_expires_at;
    const storedSession = readSession();
    if (storedSession) {
      session = storedSession;
      if (
        session.access_token_expires_at !== previousExpiration &&
        !accessTokenNeedsRefresh()
      ) {
        return;
      }
    }

    if (!force && !accessTokenNeedsRefresh()) {
      return;
    }

    const response = await fetch("/v2/account/refresh-jwt", {
      method: "POST",
      headers: {
        Accept: "application/json",
        [WEBCLIENT_AUTH_HEADER]: "1",
      },
    });
    const data = await readJsonResponse(response);

    if (!response.ok) {
      if (response.status === 401) {
        clearSession("Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.");
      }
      throw new Error(messageFromErrorResponse(data, response.status));
    }

    updateTokens(data);
  }

  function refreshSession(force = false) {
    if (!refreshPromise) {
      const refresh = () => refreshSessionUnderLock(force);
      refreshPromise =
        navigator.locks && typeof navigator.locks.request === "function"
          ? navigator.locks.request(REFRESH_LOCK_NAME, refresh)
          : refresh();
      refreshPromise = refreshPromise.finally(() => {
        refreshPromise = null;
      });
    }
    return refreshPromise;
  }

  async function authenticatedFetch(path, options = {}) {
    if (!session) {
      session = readSession();
    }
    if (!session) {
      window.location.replace("/login");
      throw new Error("Bitte melde dich an, um diese Seite zu verwenden.");
    }

    await refreshSession();

    const sendRequest = () =>
      fetch(path, {
        ...options,
        headers: {
          ...(options.headers || {}),
          Accept: "application/json",
          [WEBCLIENT_AUTH_HEADER]: "1",
        },
      });

    let response = await sendRequest();
    if (response.status === 401) {
      await refreshSession(true);
      response = await sendRequest();
    }
    return response;
  }

  async function apiRequest(path, options = {}) {
    const response = await authenticatedFetch(path, options);
    const data = await readJsonResponse(response);
    if (!response.ok) {
      throw new Error(messageFromErrorResponse(data, response.status));
    }
    return data;
  }

  function updateTokens(data) {
    const expiresIn = data.jwt && data.jwt.expires_in;
    if (
      typeof expiresIn !== "number" ||
      !Number.isFinite(expiresIn) ||
      expiresIn <= 0
    ) {
      throw new Error("Der Server hat eine ungültige Sitzung gesendet.");
    }
    if (!session) {
      throw new Error("Die Sitzung ist abgelaufen. Bitte melde dich erneut an.");
    }

    session = {
      ...session,
      access_token_expires_at: Date.now() + expiresIn * 1000,
    };
    saveSession();
  }

  function isAnonymous() {
    return session ? session.is_anonymous === true : false;
  }

  window.GluckSession = Object.freeze({
    apiRequest,
    authenticatedFetch,
    clearSession,
    isAnonymous,
    readSession,
    updateTokens,
  });
})();
