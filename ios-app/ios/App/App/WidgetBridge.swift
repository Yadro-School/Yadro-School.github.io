import Foundation
import Security
import UIKit
import WebKit
import WidgetKit
import UserNotifications
import ActivityKit

/// Secure main-frame channel from the bundled Yaдро UI. This bridge never forwards tokens to a third-party page.
@MainActor final class WidgetBridge: NSObject, WKScriptMessageHandler {
    static let handlerName = "yadroNative"
    private static weak var current: WidgetBridge?
    private static var pendingRoute: String?
    private weak var webView: WKWebView?
    private var ready = false
    private var cachedSnapshot: SchoolSnapshot?
    private var lastWidgetReload: Date = .distantPast
    private var token: String?
    private var pushRequested = false
    private var showForegroundPush = false
    private var permissionPending = false
    private var generation = 0

    static func install(in webView: WKWebView) {
        let bridge = WidgetBridge()
        bridge.webView = webView
        current = bridge
        // Discard the old keychain item; it could contain teacher/child names from older builds.
        ScheduleStore.clear()
        webView.configuration.userContentController.add(bridge, name: handlerName)
    }
    private func emit(_ detail: [String: Any]) {
        guard let webView = webView, webView.url?.scheme == "https", webView.url?.host == "yadro-ed.ru" else { return }
        // Check the actual executing frame too: a navigation can happen after the native URL check.
        webView.callAsyncJavaScript(
            "if (window === window.top && location.origin === 'https://yadro-ed.ru') { window.dispatchEvent(new CustomEvent('yadro-native',{detail: payload})); }",
            arguments: ["payload": detail], in: nil, in: .page, completionHandler: nil)
    }

    private static func normalizedRoute(_ raw: String) -> String? {
        switch raw.lowercased() {
        case "schedule", "timetable": return "schedule"
        case "homework", "hw": return "homework"
        case "grades", "grade": return "grades"
        case "home", "overview": return "home"
        case "notifications", "notification": return "notifications"
        case "chats", "chat": return "chats"
        default: return nil
        }
    }
    @discardableResult
    static func open(route raw: String) -> Bool {
        guard let route = normalizedRoute(raw) else { return false }
        pendingRoute = route
        current?.flushRoute()
        return true
    }
    static func pageStarted() { current?.ready = false }
    static func pageFinished() { current?.flushRoute() }
    private func flushRoute() {
        guard ready, let route = Self.pendingRoute,
              webView?.url?.scheme == "https", webView?.url?.host == "yadro-ed.ru" else { return }
        Self.pendingRoute = nil
        emit(["type": "openRoute", "route": route])
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        let origin = message.frameInfo.securityOrigin
        guard SiteBundle.isTrusted(message), origin.port == 0 || origin.port == 443,
              let data = message.body as? [String: Any], let type = data["type"] as? String else { return }
        // The Web UI sends "ready" only after installing its handler, for cold-start deep links.
        switch type {
        case "ready":
            ready = true
            flushRoute()
            getPermission()
            emit(["type": "nativeReady"])
        case "setForegroundPush":
            showForegroundPush = data["show"] as? Bool == true
        case "getPushPermission":
            ready = true
            flushRoute()
            getPermission()
        case "requestPushPermission":
            ready = true
            flushRoute()
            requestPush()
        case "widgetSnapshot":
            ready = true
            flushRoute()
            guard let raw = data["snapshot"], let snapshot = SchoolSnapshot.parse(raw) else {
                clearWidgets()
                return
            }
            apply(snapshot)
        case "disablePush":
            disablePush(emitAlways: true)
        case "clearWidgets":
            clearWidgets()
        case "clearSession":
            clearWidgets()
            disablePush()
        default:
            break
        }
    }
    private func apply(_ value: SchoolSnapshot) {
        // Coalesce equivalent updates and avoid unnecessary timeline reloads. A date refresh
        // still saves on a reasonable cadence to extend expiry if the user remains in the app.
        if let old = cachedSnapshot {
            let sameContent = old.currentLesson == value.currentLesson && old.nextLesson == value.nextLesson &&
                old.schedule == value.schedule && old.homework == value.homework && old.tests == value.tests &&
                old.grades == value.grades && old.changes == value.changes && old.day == value.day &&
                old.showGrades == value.showGrades && old.liveActivity == value.liveActivity
            if sameContent && abs(old.generatedAt - value.generatedAt) < 15 * 60 * 1000 { return }
        }
        let status = SchoolSnapshotStore.save(value)
        guard status == errSecSuccess else {
            // Fail closed rather than show data from a previously signed-in account.
            clearWidgets()
            return
        }
        cachedSnapshot = value
        lastWidgetReload = Date()
        WidgetCenter.shared.reloadAllTimelines()
        if #available(iOS 16.2, *) { LessonActivityController.enqueue(value) }
    }
    private func clearWidgets() {
        let hadSnapshot = cachedSnapshot != nil || SchoolSnapshotStore.load() != nil
        cachedSnapshot = nil
        ScheduleStore.clear()
        SchoolSnapshotStore.clear()
        if hadSnapshot || Date().timeIntervalSince(lastWidgetReload) > 60 {
            lastWidgetReload = Date()
            WidgetCenter.shared.reloadAllTimelines()
        }
        if #available(iOS 16.2, *) { LessonActivityController.enqueue(nil) }
    }

    private static func statusName(_ status: UNAuthorizationStatus) -> String {
        switch status {
        case .notDetermined: return "notDetermined"
        case .denied: return "denied"
        case .authorized: return "granted"
        case .provisional: return "provisional"
        case .ephemeral: return "ephemeral"
        @unknown default: return "denied"
        }
    }
    private func permission(_ status: UNAuthorizationStatus) {
        emit(["type": "pushPermission", "status": Self.statusName(status)])
    }
    private static var pushCapabilityEnabled: Bool {
        Bundle.main.object(forInfoDictionaryKey: "YadroPushCapabilityEnabled") as? Bool == true
    }
    private func getPermission() {
        guard Self.pushCapabilityEnabled else {
            emit(["type": "pushPermission", "status": "unavailable"])
            return
        }
        UNUserNotificationCenter.current().getNotificationSettings { [weak self] settings in
            DispatchQueue.main.async { self?.permission(settings.authorizationStatus) }
        }
    }
    private func requestPush() {
        // This beta intentionally preserves the shipped entitlements. Real APNs will be enabled
        // in a later signed build after the Apple capability and backend credentials are verified.
        guard Self.pushCapabilityEnabled else {
            emit(["type": "pushPermission", "status": "unavailable"])
            emit(["type": "pushError", "code": "capabilityDisabled"])
            return
        }
        pushRequested = true
        let requestGeneration = generation
        UNUserNotificationCenter.current().getNotificationSettings { [weak self] settings in
            DispatchQueue.main.async {
                guard let self = self, requestGeneration == self.generation, self.pushRequested else { return }
                self.permission(settings.authorizationStatus)
                switch settings.authorizationStatus {
                case .authorized, .provisional, .ephemeral:
                    self.register()
                case .notDetermined:
                    guard !self.permissionPending else { return }
                    self.permissionPending = true
                    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in
                        UNUserNotificationCenter.current().getNotificationSettings { settings in
                            DispatchQueue.main.async { [weak self] in
                                guard let self = self else { return }
                                self.permissionPending = false
                                self.permission(settings.authorizationStatus)
                                if self.pushRequested && [.authorized, .provisional, .ephemeral].contains(settings.authorizationStatus) {
                                    self.register()
                                }
                            }
                        }
                    }
                default:
                    self.disablePush()
                }
            }
        }
    }
    private func register() {
        guard pushRequested else { return }
        if let token = token { emitToken(token) }
        // Always call again when an enabled signed-in web session opens: iOS may have rotated the token.
        UIApplication.shared.registerForRemoteNotifications()
    }
    private func emitToken(_ value: String) {
        let environment = (Bundle.main.object(forInfoDictionaryKey: "YadroAPNsEnvironment") as? String) == "development" ? "sandbox" : "production"
        emit(["type": "pushToken", "token": value, "environment": environment])
    }
    private func disablePush(emitAlways: Bool = false) {
        generation += 1
        let previous = token
        let hadRegistration = pushRequested || previous != nil || UIApplication.shared.isRegisteredForRemoteNotifications
        pushRequested = false
        showForegroundPush = false
        token = nil
        if hadRegistration {
            UIApplication.shared.unregisterForRemoteNotifications()
            UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        }
        var detail: [String: Any] = ["type": "pushDisabled"]
        if let previous = previous { detail["token"] = previous }
        if hadRegistration || emitAlways { emit(detail) }
    }
    static func registered(_ data: Data) {
        guard let self = current, self.pushRequested else { return }
        let value = data.map { String(format: "%02x", $0) }.joined()
        guard !value.isEmpty else { return }
        self.token = value
        self.emitToken(value)
    }
    static func foregroundReceived(route: String?, category: String?) -> UNNotificationPresentationOptions {
        guard let self = current, self.pushRequested else { return [] }
        var detail: [String: Any] = ["type": "pushReceived"]
        if let route = route, let normalized = normalizedRoute(route) { detail["route"] = normalized }
        let allowedCategories = ["grade", "low", "hw", "test", "sched", "chat", "abs", "mod"]
        if let category = category, allowedCategories.contains(category) { detail["category"] = category }
        self.emit(detail)
        return self.showForegroundPush ? [.banner, .list, .sound] : []
    }
    static func registrationFailed() {
        guard let self = current, self.pushRequested else { return }
        self.emit(["type": "pushError", "code": "registrationFailed"])
    }
}

/// Display-only Live Activity. No pupil/grade/homework or school identifiers on the lock screen.
/// The countdown runs locally; in background it becomes stale at the end of its interval. A fresh
/// foreground snapshot transitions to the next lesson/break. No claim of automatic background restarts.
@available(iOS 16.2, *)
@MainActor private enum LessonActivityController {
    private static var task: Task<Void, Never>?
    private static var lastState: SchoolActivityAttributes.ContentState?
    static func enqueue(_ snapshot: SchoolSnapshot?) {
        let previous = task
        task = Task {
            await previous?.value
            let now = Date()
            guard let value = snapshot, value.isFresh(at: now), value.liveActivity,
                  ActivityAuthorizationInfo().areActivitiesEnabled else {
                await endAll()
                return
            }
            let moment = SchoolMoment(value, now: now)
            let state: SchoolActivityAttributes.ContentState
            if let current = moment.current {
                state = .init(title: "Учебный день", subject: current.subject, start: current.begins, end: current.ends)
            } else if let next = moment.next, Calendar.current.isDate(next.begins, inSameDayAs: now),
                      next.begins.timeIntervalSince(now) <= 90 * 60 {
                let previous = moment.todayLessons.last { $0.ends <= now }
                state = .init(title: previous == nil ? "До урока" : "Перемена", subject: next.subject,
                              start: previous?.ends ?? now, end: next.begins)
            } else {
                await endAll()
                return
            }
            let activities = Activity<SchoolActivityAttributes>.activities
            let content = ActivityContent(state: state, staleDate: state.end)
            if let first = activities.first {
                if lastState != state { await first.update(content) }
                for duplicate in activities.dropFirst() { await duplicate.end(nil, dismissalPolicy: .immediate) }
            } else if UIApplication.shared.applicationState == .active {
                // Activity.request can fail (e.g. user disabled Live Activities); leave the widget functional.
                _ = try? Activity.request(attributes: SchoolActivityAttributes(kind: "school-day"), content: content, pushType: nil)
            }
            lastState = state
        }
    }
    private static func endAll() async {
        for activity in Activity<SchoolActivityAttributes>.activities { await activity.end(nil, dismissalPolicy: .immediate) }
        lastState = nil
    }
}
