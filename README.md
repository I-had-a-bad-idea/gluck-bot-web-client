# gluck-bot-web-client
The webclient for the gluck bot

The server serves `templates/index.html` as its landing page and exposes files
from `static/` at `/static/`.

The login and registration pages are served at `/login` and `/register`. Their
form handler posts to the V2 account API and keeps the returned session tokens
in `sessionStorage` for the current browser tab.

The chat page is served at `/chat`. It uses the V2 chat API for history and
questions, and refreshes the session token when the API reports an expired
access token.
