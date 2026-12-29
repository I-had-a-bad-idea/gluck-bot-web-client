"use strict";

const SESSION_KEY = "gluck-bot.session";
let hasSession = false;

for (const storageName of ["localStorage", "sessionStorage"]) {
  try {
    const storedSession = window[storageName].getItem(SESSION_KEY);
    if (!storedSession) {
      continue;
    }

    const parsedSession = JSON.parse(storedSession);
    if (
      typeof parsedSession.access_token === "string" &&
      typeof parsedSession.refresh_token === "string"
    ) {
      hasSession = true;
      break;
    }
  } catch {
    continue;
  }
}

window.location.replace(hasSession ? "/chat" : "/login");
