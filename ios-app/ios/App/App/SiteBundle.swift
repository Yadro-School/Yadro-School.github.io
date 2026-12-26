import Foundation
import WebKit

/// Экраны Ядра лежат внутри приложения (public/app, собирает scripts/bundle_site.py), сайт для запуска не нужен.
///
/// Страница открывается из файла, но под своим обычным адресом https://yadro-ed.ru/app/. Поэтому ничего не меняется
/// ни для человека, ни для сервера: вход сохраняется после обновления, работают Face ID и вход через Яндекс.
/// Сам адрес при этом не запрашивается: приложение работает, даже если сайт недоступен. Данные идут с сервера Ядра.
final class SiteBundle: NSObject, WKScriptMessageHandlerWithReply {

    static let home = URL(string: "https://yadro-ed.ru/app/")!
    static let handlerName = "yadroAsset"

    private static let folder = Bundle.main.bundleURL.appendingPathComponent("public/app", isDirectory: true)
    private static let page = folder.appendingPathComponent("index.html")

    static var isAvailable: Bool { return FileManager.default.fileExists(atPath: page.path) }

    /// Адреса, которые открывают Ядро: главная сайта (туда возвращают Яндекс и ссылки «на главную») и сама копия.
    /// Параметры (?code=, #token=…) сохраняются.
    static func localURL(for url: URL) -> URL? {
        guard url.scheme?.lowercased() == "https",
              let host = url.host?.lowercased(), host == "yadro-ed.ru" || host == "www.yadro-ed.ru",
              ["", "/", "/index.html", "/app", "/app/", "/app/index.html"].contains(url.path),
              var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        parts.host = home.host
        parts.path = home.path.hasSuffix("/") ? home.path : home.path + "/"
        return parts.url
    }

    static func load(_ url: URL, in webView: WKWebView) -> Bool {
        guard let data = try? Data(contentsOf: page) else { return false }
        let response = URLResponse(url: url, mimeType: "text/html", expectedContentLength: data.count, textEncodingName: "utf-8")
        webView.loadSimulatedRequest(URLRequest(url: url), response: response, responseData: data)
        return true
    }

    /// Страница Ядра в главном окне: чужому сайту, открытому в приложении, наши каналы не отвечают.
    static func isTrusted(_ message: WKScriptMessage) -> Bool {
        let origin = message.frameInfo.securityOrigin
        return message.frameInfo.isMainFrame && origin.protocol == "https" && origin.host == home.host
    }

    static func install(in webView: WKWebView) {
        webView.configuration.userContentController.addScriptMessageHandler(SiteBundle(), contentWorld: .page, name: handlerName)
    }

    /// Библиотеки страницы (vendor/…): отдаём файл в base64, страница подключает его сама (web/app-head.js).
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard SiteBundle.isTrusted(message), let path = message.body as? String,
              path.hasPrefix("vendor/"), !path.contains("..") else {
            replyHandler(nil, "Нет доступа")
            return
        }
        let file = SiteBundle.folder.appendingPathComponent(path)
        DispatchQueue.global(qos: .userInitiated).async {
            let text = (try? Data(contentsOf: file))?.base64EncodedString()
            DispatchQueue.main.async { replyHandler(text, text == nil ? "Файла нет в приложении" : nil) }
        }
    }
}
