// A tiny fake TMDB for Playwright, served by e2e/fake-riseup.mjs. Test-only.
//   GET /tmdb/3/search/multi?query=X&language=he-IL   needs "Authorization: Bearer e2e-tmdb"
//       three results named after the query: a movie with a Hebrew title, a series with an
//       English title only (empty Hebrew name), and a person (must be ignored)
//   GET /tmdb/3/tv/<id>/external_ids                  tvdb_id = id + 100000
//   GET /tmdb/img/<file>                              a tiny SVG poster
//   GET /__tmdb/seen                                  the last search seen: { auth, query, language, url }

const TOKEN = "e2e-tmdb";
let seen = null;

function idFor(query) {
  let h = 7;
  for (const ch of query) h = (h * 31 + ch.codePointAt(0)) % 900000;
  return 1000 + h;
}

/** Handles the request and returns true when it is a TMDB path. */
export function handleTmdb(req, res, url) {
  const send = (code, body, type = "application/json") => {
    res.writeHead(code, { "content-type": type });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  };
  if (url.pathname === "/__tmdb/seen") return send(200, seen ?? {}), true;
  if (url.pathname.startsWith("/tmdb/img/")) {
    return send(200, '<svg xmlns="http://www.w3.org/2000/svg" width="46" height="69"><rect width="46" height="69" fill="#c9b8d9"/></svg>', "image/svg+xml"), true;
  }
  if (!url.pathname.startsWith("/tmdb/3/")) return false;
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { status_message: "Invalid API key" }), true;
  const path = url.pathname.slice("/tmdb/3".length);
  if (path === "/search/multi") {
    const query = url.searchParams.get("query") ?? "";
    seen = { auth: req.headers.authorization, query, language: url.searchParams.get("language"), url: req.url };
    if (!query) return send(200, { results: [] }), true;
    const id = idFor(query);
    return (
      send(200, {
        results: [
          { media_type: "movie", id, title: `${query} הסרט`, original_title: `${query} The Movie`, release_date: "2019-05-01", poster_path: "/movie.jpg" },
          { media_type: "tv", id: id + 1, name: "", original_name: `${query} The Show`, first_air_date: "2021-03-04", poster_path: null },
          { media_type: "person", id: id + 2, name: `${query} Person` },
        ],
      }),
      true
    );
  }
  const ext = /^\/tv\/(\d+)\/external_ids$/.exec(path);
  if (ext) return send(200, { id: Number(ext[1]), tvdb_id: Number(ext[1]) + 100000 }), true;
  return send(404, { status_message: "not found" }), true;
}
