// Public config. No secrets here.
// Plan B (GitHub, sin token): pollMs 65 s — el API anónimo permite 60 req/h por IP.
// Plan A o token de lectura de GitHub: pollFastMs 15 s (hasta 5000 req/h).
window.DESK_CONFIG = {
  owner: "DeruCo13", repo: "desk-app", branch: "data",
  pollMs: 65000,        // unauthenticated GitHub API allows 60 requests/hour per IP
  pollFastMs: 15000     // used when a read token is saved in Account (5000/hour)
};
