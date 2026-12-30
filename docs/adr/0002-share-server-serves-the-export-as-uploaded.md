# The share server serves the export as uploaded

The share server stores the HTML document that `access-design export` writes and serves it unchanged, with a strict `Content-Security-Policy` header: a `sandbox allow-scripts` origin, no network access except `data:` URLs, and `form-action 'none'`. We chose this over uploading the export data and building the page from a Studio template on the server, because that would tie the share server to every CLI version in use.

The consequence is that an uploader can send any HTML. The header stops the page from reaching the network or posting forms, but the page can still show misleading content. We accept this because a share on the public share server is deleted 10 minutes after upload.

The header also cannot stop the page from navigating itself, for example with `location.href`, a `<meta http-equiv="refresh">`, or a link. No Content Security Policy directive blocks navigation of a top-level page. So a share can send the viewer to another site, such as a phishing page, and can put data in that URL. Serving the share inside a sandboxed iframe on a wrapper page would block this, but it changes how a share is served. We accept the risk for the same reason: the share is deleted after 10 minutes, and the link shows the share server's address, not the target site.
