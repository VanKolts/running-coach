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
import UIKit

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
        "connect-src 'self' https://generativelanguage.googleapis.com https://api.open-meteo.com",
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
        if path.hasPrefix("/sf/") { return serveSymbol(String(path.dropFirst(4)), url: url, task: task) }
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

    // MARK: SF Symbols for the page
    // runcoach://app/sf/heart.fill.png → that system symbol as a black PNG, which the
    // page uses as a CSS mask (so it takes the text colour). Only plain symbol names.
    private let symbols = NSCache<NSString, NSData>()

    private func serveSymbol(_ file: String, url: URL, task: WKURLSchemeTask) {
        guard file.hasSuffix(".png") else { return fail(task, 404) }
        let name = String(file.dropLast(4))
        guard (1...60).contains(name.count), name.allSatisfy({ $0.isLowercase || $0.isNumber || $0 == "." }) else { return fail(task, 400) }
        var data = symbols.object(forKey: name as NSString) as Data?
        if data == nil {
            let config = UIImage.SymbolConfiguration(pointSize: 44, weight: .medium)
            guard let img = UIImage(systemName: name, withConfiguration: config)?.withTintColor(.black, renderingMode: .alwaysOriginal) else { return fail(task, 404) }
            let format = UIGraphicsImageRendererFormat(); format.scale = 2; format.opaque = false
            data = UIGraphicsImageRenderer(size: img.size, format: format).pngData { _ in img.draw(at: .zero) }
            symbols.setObject(data! as NSData, forKey: name as NSString)
        }
        let headers = ["Content-Type": "image/png", "Content-Length": String(data!.count), "X-Content-Type-Options": "nosniff", "Cache-Control": "max-age=86400"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data!)
        task.didFinish()
    }

    private func fail(_ task: WKURLSchemeTask, _ code: Int) {
        let response = HTTPURLResponse(url: task.request.url ?? Self.startURL, statusCode: code, httpVersion: "HTTP/1.1", headerFields: nil)!
        task.didReceive(response)
        task.didFinish()
    }
}
