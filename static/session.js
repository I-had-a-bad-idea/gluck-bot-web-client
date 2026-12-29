"use strict";

(() => {
  const SESSION_KEY = "gluck-bot.session";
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
      throw new Error("Die Sitzung konnte nicht dauerhaft gespeichert werden.");
    }
  }

  function clearSession() {
    session = null;
    let failed = false;
    for (const storageName of ["localStorage", "sessionStorage"]) {
      try {
        window[storageName].removeItem(SESSION_KEY);
      } catch {
        failed = true;
      }
    }
    if (failed) {
      console.error("Could not remove the complete Gluck-Bot session from browser storage.");
    }
    window.location.replace("/login");
  }

  function validateStoredSession(parsedSession) {
    if (
      !parsedSession ||
      typeof parsedSession.access_token !== "string" ||
      typeof parsedSession.refresh_token !== "string"
    ) {
      clearSession();
      throw new Error("Die gespeicherte Sitzung ist unvollständig. Bitte melde dich erneut an.");
    }
    return parsedSession;
  }

  function readSession() {
    let storedSession;
    try {
      storedSession = localStorage.getItem(SESSION_KEY);
      if (!storedSession) {
        storedSession = sessionStorage.getItem(SESSION_KEY);
        if (storedSession) {
          localStorage.setItem(SESSION_KEY, storedSession);
          sessionStorage.removeItem(SESSION_KEY);
        }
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
      if (error instanceof SyntaxError) {
        clearSession();
        throw new Error("Die gespeicherte Sitzung ist ungültig. Bitte melde dich erneut an.");
      }
      throw error;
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
    const previousAccessToken = session.access_token;
    const storedSession = readSession();
    if (storedSession) {
      session = storedSession;
      if (
        session.access_token !== previousAccessToken &&
        !accessTokenNeedsRefresh()
      ) {
        return;
      }
    }

    if (!session.refresh_token) {
      clearSession();
      throw new Error("Kein Erneuerungstoken verfügbar. Bitte melde dich erneut an.");
    }
    if (!force && !accessTokenNeedsRefresh()) {
      return;
    }

    const response = await fetch("/v2/account/refresh-jwt", {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${session.access_token}`,
        "X-Refresh-Token": session.refresh_token,
      },
    });
    const data = await readJsonResponse(response);

    if (!response.ok) {
      if (response.status === 401) {
        clearSession();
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
          Authorization: `Bearer ${session.access_token}`,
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
    const accessToken = data.jwt && data.jwt.token;
    const refreshToken = data.refresh_token && data.refresh_token.token;
    const expiresIn = data.jwt && data.jwt.expires_in;
    if (
      typeof accessToken !== "string" ||
      typeof refreshToken !== "string" ||
      typeof expiresIn !== "number" ||
      !Number.isFinite(expiresIn) ||
      expiresIn <= 0
    ) {
      throw new Error("Der Server hat ungültige Sitzungstoken gesendet.");
    }
    if (!session) {
      throw new Error("Die Sitzung ist abgelaufen. Bitte melde dich erneut an.");
    }

    session = {
      ...session,
      access_token: accessToken,
      refresh_token: refreshToken,
      access_token_expires_at: Date.now() + expiresIn * 1000,
    };
    try {
      saveSession();
    } catch {
      clearSession();
      throw new Error("Die Anmeldedaten wurden geändert, aber die Sitzung konnte nicht gespeichert werden.");
    }
  }

  function isAnonymous() {
    if (session && session.is_anonymous === true) {
      return true;
    }

    try {
      const payloadPart = session.access_token.split(".")[1];
      let base64 = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
      base64 += "=".repeat((4 - (base64.length % 4)) % 4);
      const payload = JSON.parse(atob(base64));
      return payload.auth_user.user_role === "ANONYMOUS";
    } catch {
      return false;
    }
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
