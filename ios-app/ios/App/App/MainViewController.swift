import UIKit
import WebKit
import Capacitor

/// Главный экран приложения «Ядро».
/// Показывает экраны Ядра, вшитые в приложение (SiteBundle.swift), через Capacitor и добавляет немного нативного:
/// - файлы, которые сайт отдаёт на скачивание (выгрузки Excel, PDF, копии), открываются в меню «Поделиться»,
///   откуда их можно сохранить в «Файлы» или отправить;
/// - цвет строки состояния (часы, батарея) подстраивается под светлую или тёмную тему сайта;
/// - короткие обрывы загрузки (отмена перехода) не выкидывают на экран «Нет связи»;
/// - один экран загрузки: заставка iOS остаётся поверх, пока сайт не нарисует такую же обложку (знак 88 pt по центру).
class MainViewController: CAPBridgeViewController {

    private var navigationProxy: NavigationProxy?
    private var downloadTargets: [ObjectIdentifier: URL] = [:]
    private var launchCover: UIView?
    private var pendingTheme: String?
    private var pendingTab: String?
    private var pageLoaded = false

    override func viewDidLoad() {
        super.viewDidLoad()
        showLaunchCover()
    }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let webView = webView else { return }

        // Свайп «назад» от края экрана отключён: у сайта своя навигация.
        webView.allowsBackForwardNavigationGestures = false

        // Встаём между WebView и обработчиком Capacitor, чтобы ловить скачивания.
        if let inner = webView.navigationDelegate as? WebViewDelegationHandler {
            let proxy = NavigationProxy(inner: inner, owner: self)
            navigationProxy = proxy
            webView.navigationDelegate = proxy
        }

        // Сайт сообщает, какая у него тема, а мы красим строку состояния.
        let controller = webView.configuration.userContentController
        controller.add(WeakScriptMessageHandler(self), name: "yadroTheme")
        // Сайт сообщает, что его обложка загрузки на экране: тогда снимаем заставку iOS.
        controller.add(WeakScriptMessageHandler(self), name: "yadroReady")

        // Фон под страницей — как у заставки, чтобы между заставкой и сайтом не мелькал другой цвет.
        let launchBackground = UIColor(named: "LaunchBackground") ?? .systemBackground
        webView.isOpaque = false
        webView.backgroundColor = launchBackground
        webView.scrollView.backgroundColor = launchBackground
        controller.addUserScript(WKUserScript(source: MainViewController.themeScript,
                                              injectionTime: .atDocumentStart,
                                              forMainFrameOnly: true))

        // Вход по Face ID (ключ доступа): окно Face ID открывает сама iOS, см. PasskeyBridge.swift.
        PasskeyBridge.install(in: webView)
        // Библиотеки страницы отдаёт само приложение, а расписание уходит в виджет.
        SiteBundle.install(in: webView)
        WidgetBridge.install(in: webView)
        #if DEBUG
        SelfTest.runIfNeeded(webView)
        #endif
    }

    // MARK: - Нажатие на виджет

    /// Открыть раздел (виджет просит «Расписание»). Если страница ещё загружается, раздел откроется следом.
    func open(tab: String) {
        pendingTab = tab
        if pageLoaded { openPendingTab() }
    }

    fileprivate func pageStarted() {
        pageLoaded = false
    }

    fileprivate func pageFinished() {
        pageLoaded = true
        openPendingTab()
    }

    private func openPendingTab() {
        guard let tab = pendingTab, tab == "schedule" else { return }
        pendingTab = nil
        webView?.evaluateJavaScript("window.yadroOpenTab && window.yadroOpenTab('\(tab)')")
    }

    // MARK: - Тема и строка состояния

    private static let themeScript = """
    (function () {
      function send() {
        try {
          var t = document.documentElement.getAttribute('data-theme');
          var sysDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
          var dark = t === 'dark' || ((t !== 'light') && sysDark);
          window.webkit.messageHandlers.yadroTheme.postMessage(dark ? 'dark' : 'light');
        } catch (e) {}
      }
      try {
        new MutationObserver(send).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
        if (window.matchMedia) {
          var mq = window.matchMedia('(prefers-color-scheme: dark)');
          if (mq.addEventListener) { mq.addEventListener('change', send); }
        }
        document.addEventListener('DOMContentLoaded', send);
      } catch (e) {}
      send();
    })();
    """

    fileprivate func applyTheme(_ value: String) {
        // Пока видна заставка, часы и батарея следуют теме телефона, как у самой заставки.
        if launchCover != nil {
            pendingTheme = value
            return
        }
        setStatusBarStyle(value == "dark" ? .lightContent : .darkContent)
    }

    // MARK: - Один экран загрузки

    /// Та же заставка, что показывает iOS при запуске (LaunchScreen.storyboard), остаётся поверх WebView,
    /// пока сайт не нарисует свою такую же обложку. Подмены не видно: фон и знак совпадают.
    private func showLaunchCover() {
        guard launchCover == nil,
              let cover = UIStoryboard(name: "LaunchScreen", bundle: nil).instantiateInitialViewController()?.view else { return }
        cover.frame = view.bounds
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.isUserInteractionEnabled = false
        view.addSubview(cover)
        launchCover = cover
        // Страховка: сайт не ответил (старая копия, сбой) — через 6 секунд заставка всё равно уходит.
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self] in
            self?.hideLaunchCover()
        }
    }

    fileprivate func hideLaunchCover(after delay: TimeInterval = 0) {
        guard launchCover != nil else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
            guard let self = self, let cover = self.launchCover else { return }
            self.launchCover = nil
            if let theme = self.pendingTheme {
                self.pendingTheme = nil
                self.applyTheme(theme)
            }
            UIView.animate(withDuration: 0.15, animations: { cover.alpha = 0 }, completion: { _ in
                cover.removeFromSuperview()
            })
        }
    }

    // MARK: - Скачивание файлов

    fileprivate func startTracking(_ download: WKDownload) {
        download.delegate = self
    }

    private func presentShareSheet(for fileURL: URL) {
        var presenter: UIViewController = self
        while let next = presenter.presentedViewController {
            presenter = next
        }
        let sheet = UIActivityViewController(activityItems: [fileURL], applicationActivities: nil)
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 1, width: 1, height: 1)
            popover.permittedArrowDirections = []
        }
        presenter.present(sheet, animated: true)
    }

    private func showDownloadError() {
        let alert = UIAlertController(title: "Не удалось скачать файл",
                                      message: "Попробуйте ещё раз чуть позже.",
                                      preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        var presenter: UIViewController = self
        while let next = presenter.presentedViewController {
            presenter = next
        }
        presenter.present(alert, animated: true)
    }
}

// MARK: - WKDownloadDelegate

extension MainViewController: WKDownloadDelegate {

    func download(_ download: WKDownload,
                  decideDestinationUsing response: URLResponse,
                  suggestedFilename: String) async -> URL? {
        let folder = FileManager.default.temporaryDirectory
            .appendingPathComponent("downloads", isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        } catch {
            return nil
        }
        var name = suggestedFilename.trimmingCharacters(in: .whitespacesAndNewlines)
        if name.isEmpty { name = "файл" }
        let target = folder.appendingPathComponent(name)
        downloadTargets[ObjectIdentifier(download)] = target
        return target
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let target = downloadTargets.removeValue(forKey: ObjectIdentifier(download)) else { return }
        DispatchQueue.main.async { [weak self] in
            self?.presentShareSheet(for: target)
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloadTargets.removeValue(forKey: ObjectIdentifier(download))
        DispatchQueue.main.async { [weak self] in
            self?.showDownloadError()
        }
    }
}

// MARK: - Сообщения из страницы

extension MainViewController: WKScriptMessageHandler {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "yadroTheme", let value = message.body as? String {
            applyTheme(value)
        } else if message.name == "yadroReady" {
            hideLaunchCover()
        }
    }
}

/// Слабая ссылка, чтобы WebView не удерживал экран навсегда.
private final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?

    init(_ target: WKScriptMessageHandler) {
        self.target = target
        super.init()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

/// Посредник для WKNavigationDelegate: всё, кроме скачиваний, передаёт обработчику Capacitor.
private final class NavigationProxy: NSObject, WKNavigationDelegate {
    private weak var inner: WebViewDelegationHandler?
    private weak var owner: MainViewController?
    /// Адрес, который мы сами сейчас открываем из файла: этот переход пропускаем, а не перехватываем снова.
    private var opening: URL?

    init(inner: WebViewDelegationHandler, owner: MainViewController) {
        self.inner = inner
        self.owner = owner
        super.init()
    }

    // Всё, что посредник сам не умеет, уходит обработчику Capacitor.
    override func responds(to aSelector: Selector!) -> Bool {
        if super.responds(to: aSelector) { return true }
        return inner?.responds(to: aSelector) ?? false
    }

    override func forwardingTarget(for aSelector: Selector!) -> Any? {
        if let inner = inner, inner.responds(to: aSelector) { return inner }
        return super.forwardingTarget(for: aSelector)
    }

    // Переход по ссылке: ссылки с атрибутом download и blob:/data: — скачивание.
    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationAction: WKNavigationAction,
                 preferences: WKWebpagePreferences,
                 decisionHandler: @escaping (WKNavigationActionPolicy, WKWebpagePreferences) -> Void) {
        let scheme = navigationAction.request.url?.scheme?.lowercased() ?? ""
        let isMainFrame = navigationAction.targetFrame?.isMainFrame ?? true
        // Экраны Ядра открываются из приложения, а не с сайта: и первый запуск, и перезагрузка, и возврат на главную
        // после входа через Яндекс. Параметры адреса (?code=, #token=…) сохраняются.
        if isMainFrame, let url = navigationAction.request.url, SiteBundle.isAvailable, let local = SiteBundle.localURL(for: url) {
            if url == opening {
                opening = nil
                decisionHandler(.allow, preferences)
                return
            }
            if navigationAction.navigationType != .reload, NavigationProxy.isAnchor(url, on: webView.url) {
                decisionHandler(.allow, preferences)
                return
            }
            decisionHandler(.cancel, preferences)
            opening = local
            if !SiteBundle.load(local, in: webView) { webView.load(URLRequest(url: local)) }
            return
        }
        if navigationAction.shouldPerformDownload || (isMainFrame && (scheme == "blob" || scheme == "data")) {
            decisionHandler(.download, preferences)
            return
        }
        if let inner = inner {
            inner.webView(webView, decidePolicyFor: navigationAction, decisionHandler: { policy in
                decisionHandler(policy, preferences)
            })
        } else {
            decisionHandler(.allow, preferences)
        }
    }

    /// Переход по якорю (#…) внутри уже открытой страницы: перезагружать её не нужно.
    static func isAnchor(_ url: URL, on current: URL?) -> Bool {
        guard url.fragment != nil, let current = current else { return false }
        func base(_ u: URL) -> String { return String(u.absoluteString.prefix { $0 != "#" }) }
        return base(url) == base(current)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        opening = nil
        owner?.pageStarted()
        (inner as WKNavigationDelegate?)?.webView?(webView, didCommit: navigation)
    }

    // Ответ сервера, который WebView не умеет показать (или отдан «вложением»), — скачивание.
    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        var isAttachment = false
        if let http = navigationResponse.response as? HTTPURLResponse,
           let disposition = http.value(forHTTPHeaderField: "Content-Disposition") {
            isAttachment = disposition.lowercased().hasPrefix("attachment")
        }
        if navigationResponse.isForMainFrame && (isAttachment || !navigationResponse.canShowMIMEType) {
            decisionHandler(.download)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        owner?.startTracking(download)
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        owner?.startTracking(download)
    }

    // Страница загрузилась целиком, а сигнала от сайта не было (копия сайта старше заставки) — снимаем заставку.
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        (inner as WKNavigationDelegate?)?.webView?(webView, didFinish: navigation)
        owner?.hideLaunchCover(after: 0.3)
        owner?.pageFinished()
    }

    // Отменённый или прерванный переход — не ошибка связи, экран «Нет связи» не показываем.
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let nsError = error as NSError
        let cancelled = nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled
        let interrupted = nsError.domain == "WebKitErrorDomain" && nsError.code == 102
        if cancelled || interrupted { return }
        inner?.webView(webView, didFailProvisionalNavigation: navigation, withError: error)
    }
}
