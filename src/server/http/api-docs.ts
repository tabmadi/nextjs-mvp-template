// The public page of the API, per ADR-0303. RapiDoc renders the OpenAPI document from a file that this app serves,
// read-only, with no request console and no search.
export const VIEWER_FILE = "/rapidoc-min.js";

export const apiDocsPage = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>API reference</title>
    <script type="module" src="${VIEWER_FILE}"></script>
  </head>
  <body>
    <rapi-doc spec-url="/api/openapi.json" render-style="read" show-header="false" allow-try="false" allow-search="false"
      allow-advanced-search="false" allow-authentication="false" allow-server-selection="false"></rapi-doc>
  </body>
</html>
`;
