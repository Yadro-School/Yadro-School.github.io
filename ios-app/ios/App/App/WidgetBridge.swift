import Foundation
import WebKit
import WidgetKit

/// Расписание для виджета: страница присылает его, когда уроки загрузились или изменились (web/app-widget.js).
/// Пустая строка — человек вышел из аккаунта, виджет очищается.
final class WidgetBridge: NSObject, WKScriptMessageHandler {

    static let handlerName = "yadroWidget"

    static func install(in webView: WKWebView) {
        webView.configuration.userContentController.add(WidgetBridge(), name: handlerName)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard SiteBundle.isTrusted(message), let json = message.body as? String else { return }
        if json.isEmpty {
            ScheduleStore.clear()
        } else {
            guard Schedule.parse(json) != nil else { return }
            let status = ScheduleStore.save(json)
            if status != errSecSuccess { NSLog("[Ядро] Виджет: расписание не сохранилось, %d", Int(status)) }
        }
        WidgetCenter.shared.reloadAllTimelines()
    }
}
