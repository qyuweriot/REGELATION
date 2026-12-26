import Cocoa
import WebKit

// 復氷 — a window around the game. Files are served out of the bundle over a private scheme.
final class Files: NSObject, WKURLSchemeHandler {
  let root: URL
  init(_ r: URL) { root = r.standardizedFileURL }
  let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "json": "application/json", "webp": "image/webp",
               "jpg": "image/jpeg", "png": "image/png", "m4a": "audio/mp4", "woff2": "font/woff2", "svg": "image/svg+xml"]
  func webView(_ v: WKWebView, start t: WKURLSchemeTask) {
    guard let u = t.request.url else { return }
    var p = u.path; if p.isEmpty || p == "/" { p = "/index.html" }
    for dir in ["public", ""] {
      let f = root.appendingPathComponent(dir).appendingPathComponent(p).standardizedFileURL
      guard f.path.hasPrefix(root.path), let d = try? Data(contentsOf: f) else { continue }
      let h = ["Content-Type": (types[f.pathExtension.lowercased()] ?? "application/octet-stream"), "Content-Length": String(d.count), "Access-Control-Allow-Origin": "*", "Cache-Control": "no-cache"]
      t.didReceive(HTTPURLResponse(url: u, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: h)!); t.didReceive(d); t.didFinish(); return
    }
    t.didReceive(HTTPURLResponse(url: u, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Length": "0"])!); t.didFinish()
  }
  func webView(_ v: WKWebView, stop t: WKURLSchemeTask) {}
}
final class Log: NSObject, WKScriptMessageHandler {
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { FileHandle.standardError.write("[page] \(m.body)\n".data(using: .utf8)!) }
}
final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate {
  var win: NSWindow!, web: WKWebView!, files: Files!
  func applicationDidFinishLaunching(_ n: Notification) {
    let arg = CommandLine.arguments, q = arg.firstIndex(of: "--query").map { "?" + arg[$0 + 1] } ?? ""
    files = Files(Bundle.main.resourceURL!.appendingPathComponent("game"))
    let c = WKWebViewConfiguration(); c.setURLSchemeHandler(files, forURLScheme: "fukuhyo"); c.mediaTypesRequiringUserActionForPlayback = []
    c.preferences.isElementFullscreenEnabled = true
    if arg.contains("--log") {
      c.userContentController.add(Log(), name: "log")
      c.userContentController.addUserScript(WKUserScript(source: "for(const k of ['log','warn','error']){const f=console[k];console[k]=(...a)=>{webkit.messageHandlers.log.postMessage(k+' '+a.map(String).join(' '));f(...a)}};addEventListener('error',e=>webkit.messageHandlers.log.postMessage('ERR '+e.message));addEventListener('unhandledrejection',e=>webkit.messageHandlers.log.postMessage('REJ '+e.reason))", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    let s = NSScreen.main!.visibleFrame; let w = min(s.width * 0.92, s.height * 0.92 * 1.6)
    win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: w, height: w / 1.6), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
    win.title = "復氷"; win.titlebarAppearsTransparent = true; win.titleVisibility = .hidden; win.backgroundColor = NSColor(red: 0.04, green: 0.06, blue: 0.09, alpha: 1)
    win.minSize = NSSize(width: 800, height: 500); win.collectionBehavior = [.fullScreenPrimary]; win.center()
    web = WKWebView(frame: win.contentView!.bounds, configuration: c); web.autoresizingMask = [.width, .height]; web.setValue(false, forKey: "drawsBackground"); web.navigationDelegate = self
    win.contentView!.addSubview(web); win.makeKeyAndOrderFront(nil); win.makeFirstResponder(web); NSApp.activate(ignoringOtherApps: true)
    web.load(URLRequest(url: URL(string: "fukuhyo://game/index.html" + q)!))
    if let i = arg.firstIndex(of: "--shot") { let path = arg[i + 1], delay = Double(arg[i + 2]) ?? 6
      DispatchQueue.main.asyncAfter(deadline: .now() + delay) { self.web.takeSnapshot(with: nil) { im, e in
        if let im = im, let t = im.tiffRepresentation, let b = NSBitmapImageRep(data: t), let png = b.representation(using: .png, properties: [:]) { try? png.write(to: URL(fileURLWithPath: path)) } else { FileHandle.standardError.write("shot failed \(String(describing: e))\n".data(using: .utf8)!) }
        NSApp.terminate(nil) } } }
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
}
let app = NSApplication.shared, d = App(); app.delegate = d; app.setActivationPolicy(.regular)
let bar = NSMenu(), a = NSMenuItem(), w = NSMenuItem(); bar.addItem(a); bar.addItem(w)
let am = NSMenu(); am.addItem(withTitle: "復氷を終了", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"); a.submenu = am
let wm = NSMenu(title: "表示"); let fs = wm.addItem(withTitle: "フルスクリーン", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f"); fs.keyEquivalentModifierMask = [.command, .control]; w.submenu = wm
app.mainMenu = bar; app.run()
