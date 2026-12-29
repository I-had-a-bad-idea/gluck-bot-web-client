"use strict";

const SESSION_KEY = "gluck-bot.session";
let hasSession = false;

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
      hasSession = true;
      break;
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

window.location.replace(hasSession ? "/chat" : "/login");
