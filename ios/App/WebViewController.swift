import UIKit
import WebKit

/// Shows the web app full screen and connects it to the board (`window.webkit.messageHandlers.chessnut`).
final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
    private let url = URL(string: Bundle.main.object(forInfoDictionaryKey: "AppURL") as! String)!
    private let link = BoardLink()
    private var web: WKWebView!
    private let offline = UIStackView()
    private var downloads: [WKDownload: URL] = [:]
    #if DEBUG
    private let demo = ProcessInfo.processInfo.arguments.contains("--demo-board")
    #endif

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.userContentController.add(self, name: "chessnut")
        #if DEBUG
        if demo {
            let js = "localStorage.setItem('schach-analyse.brett', '1')"
            config.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        #endif

        web = WKWebView(frame: view.bounds, configuration: config)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.backgroundColor = .black
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never // the page handles the notch itself
        view.addSubview(web)
        buildOfflineView()

        link.onState = { [weak self] state, message in
            var m = ["type": "state", "state": state]
            m["message"] = message
            self?.tell(m)
        }
        link.onData = { [weak self] data in
            self?.tell(["type": "data", "hex": data.map { String(format: "%02x", $0) }.joined()])
        }
        // Nothing arrives while the app is in the background: ask again on return.
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.link.requestPosition()
        }
        load()
    }

    @objc private func load() {
        offline.isHidden = true
        web.load(URLRequest(url: url))
    }

    // MARK: page <-> board

    private func tell(_ message: [String: String]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message), let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.__chessnut && window.__chessnut(\(json))")
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == url.host,
              let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else { return }
        #if DEBUG
        if demo { runDemo(cmd); return }
        #endif
        switch cmd {
        case "connect": link.connect()
        case "disconnect": link.disconnect()
        case "battery": link.requestBattery()
        default: break
        }
    }

    #if DEBUG
    /// Simulator only: plays 1.e4 c5 2.Nf3 with real board reports to test the way into the page.
    private func runDemo(_ cmd: String) {
        guard cmd == "connect" else { return }
        tell(["type": "state", "state": "connected"])
        let rows = ["rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR",
                    "rnbqkbnrpppppppp....................P...........PPPP.PPPRNBQKBNR",
                    "rnbqkbnrpp.ppppp..........p.........P...........PPPP.PPPRNBQKBNR",
                    "rnbqkbnrpp.ppppp..........p.........P........N..PPPP.PPPRNBQKB.R"]
        let codes = Array(".qkbpnRPrBNQK")
        for (i, squares) in rows.enumerated() {
            var bytes = [UInt8](repeating: 0, count: 36)
            bytes[0] = 0x01
            bytes[1] = 0x24
            for (j, piece) in squares.enumerated() {
                let n = (j / 8) * 8 + 7 - j % 8
                bytes[2 + n / 2] |= UInt8(codes.firstIndex(of: piece)!) << (n % 2 == 0 ? 0 : 4)
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(i) * 1.5) { [weak self] in self?.link.onData?(Data(bytes)) }
        }
    }
    #endif

    // MARK: loading

    private func buildOfflineView() {
        let label = UILabel()
        label.text = "Keine Verbindung zur Schach-App.\nPrüfe dein Internet."
        label.textColor = .white
        label.numberOfLines = 0
        label.textAlignment = .center
        let button = UIButton(type: .system)
        button.setTitle("Nochmal versuchen", for: .normal)
        button.addTarget(self, action: #selector(load), for: .touchUpInside)
        offline.axis = .vertical
        offline.spacing = 16
        offline.addArrangedSubview(label)
        offline.addArrangedSubview(button)
        offline.isHidden = true
        offline.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(offline)
        NSLayoutConstraint.activate([offline.centerXAnchor.constraint(equalTo: view.centerXAnchor), offline.centerYAnchor.constraint(equalTo: view.centerYAnchor)])
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // Not a failure: the load was replaced or turned into a download.
        let e = error as NSError
        if e.code == NSURLErrorCancelled || (e.domain == "WebKitErrorDomain" && e.code == 102) { return }
        offline.isHidden = false
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let target = action.request.url else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        if ["http", "https"].contains(target.scheme), target.host != url.host {
            UIApplication.shared.open(target)
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let target = action.request.url { UIApplication.shared.open(target) }
        return nil
    }

    // MARK: alert() and confirm()

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Abbrechen", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(a, animated: true)
    }

    // MARK: "Als Datei speichern"

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let file = dir.appendingPathComponent(suggestedFilename)
        downloads[download] = file
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: download) else { return }
        present(UIActivityViewController(activityItems: [file], applicationActivities: nil), animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) { downloads[download] = nil }
}
