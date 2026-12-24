// The public page of the API, per ADR-0303. Redoc renders the OpenAPI document from a file that this app serves.
export const REDOC_BUNDLE = "/redoc.standalone.js";

export const apiDocsPage = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>API reference</title>
  </head>
  <body>
    <div id="api-docs"></div>
    <script type="module">
      import { init } from "${REDOC_BUNDLE}";
      init("/api/openapi.json", { disableTelemetry: true }, document.getElementById("api-docs"));
    </script>
  </body>
</html>
`;
