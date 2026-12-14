# HTTP and WebSocket API

All paths share the UI origin. Use application/json for requests. Validation errors return HTTP 400.

- GET /captcha returns id and image (PNG data URL). One submission per challenge, valid for three minutes.
- POST /preview validates name, email, optional home and body. Returns body. Allowed XML elements are i, code, strong and a with an HTTP(S) href and optional title.
- POST /comments accepts the preview fields plus id, code, optional integer parent and optional attachment (base64 data URL for image/png, image/jpeg, image/gif or text/plain). Returns HTTP 201 and the new integer id.
- GET /comments?page=1&sort=created&direction=desc returns count of root posts and rows for the selected roots and their descendants. Sort by name, email or created with asc or desc. Timestamps are Unix milliseconds.
- GET /files/{id} returns data as a data URL or HTTP 404.
- WS /ws sends updated after insertion. Fetch the current page again.

Example preview request

    {"name":"Jane","email":"jane@example.org","body":"<strong>Hello</strong>"}
