// Serves the bundled web app at runcoach://app/… — and nothing else.
//
// Security:
// • Only files inside the app's own "web" folder can be served; any path that tries to
//   step outside it ("..", symlinks) is refused.
// • Every page gets a strict Content-Security-Policy: scripts only from the bundle (no
//   inline or injected scripts, no eval), and the only network address the page may
//   contact is Google's Gemini API, used when you ask the coach something.

import Foundation
import WebKit
import UniformTypeIdentifiers

final class SchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "runcoach"
    static let host = "app"
    static let startURL = URL(string: "runcoach://app/index.html")!

    private let root: URL = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true).resolvingSymlinksInPath()

    static let csp = [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self' https://generativelanguage.googleapis.com",
        "media-src 'none'",
        "object-src 'none'",
        "frame-src 'none'",
        "worker-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
    ].joined(separator: "; ")

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.scheme == Self.scheme, url.host == Self.host else {
            return fail(task, 400)
        }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL.resolvingSymlinksInPath()
        // Refuse anything outside the web folder.
        guard file.path.hasPrefix(root.path + "/"),
              let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            return fail(task, 404)
        }
        let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        var headers = [
            "Content-Type": mime == "text/javascript" ? "text/javascript; charset=utf-8" : mime,
            "Content-Length": String(data.count),
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-cache",
        ]
        if mime == "text/html" { headers["Content-Security-Policy"] = Self.csp }
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private func fail(_ task: WKURLSchemeTask, _ code: Int) {
        let response = HTTPURLResponse(url: task.request.url ?? Self.startURL, statusCode: code, httpVersion: "HTTP/1.1", headerFields: nil)!
        task.didReceive(response)
        task.didFinish()
    }
}
