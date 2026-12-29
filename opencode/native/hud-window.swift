import Cocoa
import WebKit

// OpenCode 的 embed WebView 不支持透明底，所以 HUD 用一个独立的透明置顶点击穿透窗口承载。
// 由 opencode/init.js 以 `hud-window <url> [opacity]` 启动；仅当 OpenCode 在前台时显示，并跟随其主窗口。

final class HudWindow: NSWindow {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

final class Delegate: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    var window: HudWindow!
    var webView: WKWebView!
    let url: URL
    let opacity: Double
    var timer: Timer?
    var lastVisible = false

    init(url: URL, opacity: Double) { self.url = url; self.opacity = opacity }

    func applicationDidFinishLaunching(_ n: Notification) {
        let screen = NSScreen.main ?? NSScreen.screens[0]
        window = HudWindow(contentRect: screen.frame, styleMask: [.borderless], backing: .buffered, defer: false)
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = false
        window.level = .floating
        window.ignoresMouseEvents = true
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        window.isReleasedWhenClosed = false

        let cfg = WKWebViewConfiguration()
        cfg.mediaTypesRequiringUserActionForPlayback = []
        webView = WKWebView(frame: window.contentView!.bounds, configuration: cfg)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground") // WKWebView 透明背景
        webView.isHidden = false
        window.contentView = webView
        window.orderOut(nil)
        webView.load(URLRequest(url: url))

        // 先给页面一点加载时间再开始前台轮询
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            self?.timer = Timer.scheduledTimer(withTimeInterval: 0.45, repeats: true) { _ in self?.tick() }
        }
    }

    private func frontAppName() -> String {
        guard let app = NSWorkspace.shared.frontmostApplication else { return "" }
        return app.localizedName ?? ""
    }

    private func openCodeMainBounds() -> CGRect? {
        let opts: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
        guard let list = CGWindowListCopyWindowInfo(opts, kCGNullWindowID) as? [[String: Any]] else { return nil }
        for w in list {
            guard let owner = w[kCGWindowOwnerName as String] as? String, owner == "OpenCode" else { continue }
            guard let layer = w[kCGWindowLayer as String] as? Int, layer == 0 else { continue }
            guard let b = w[kCGWindowBounds as String] as? [String: Any] else { continue }
            guard let x = b["X"] as? CGFloat, let y = b["Y"] as? CGFloat, let wd = b["Width"] as? CGFloat, let ht = b["Height"] as? CGFloat else { continue }
            if wd < 400 || ht < 300 { continue }
            let screenH = NSScreen.main?.frame.height ?? 900
            return CGRect(x: x, y: screenH - y - ht, width: wd, height: ht) // Quartz 顶部原点 -> AppKit 底部原点
        }
        return nil
    }

    private func tick() {
        let name = frontAppName()
        let active = name.localizedCaseInsensitiveContains("OpenCode")
        if active {
            if let b = openCodeMainBounds() {
                window.setFrame(b, display: true)
                if !lastVisible { window.orderFrontRegardless() }
                lastVisible = true
            } else if lastVisible {
                window.orderOut(nil)
                lastVisible = false
            }
        } else if lastVisible {
            window.orderOut(nil)
            lastVisible = false
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let js = "window.__WCDS__ = window.__WCDS__ || {}; window.__WCDS__.opacityOverride = \(opacity); document.documentElement.style.setProperty('background','rgba(0,0,0,0.01)','important'); document.body && document.body.style.setProperty('background','rgba(0,0,0,0.01)','important');"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }
}

let args = CommandLine.arguments
let urlStr = args.count > 1 ? args[1] : "http://127.0.0.1:7910/hud-v7.html"
let op = args.count > 2 ? (Double(args[2]) ?? 0.15) : 0.15
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let d = Delegate(url: URL(string: urlStr)!, opacity: op)
app.delegate = d
app.run()
