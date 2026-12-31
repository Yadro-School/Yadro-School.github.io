import Foundation
import CoreFoundation
import Security
#if canImport(ActivityKit) && os(iOS)
import ActivityKit
#endif

/// Versioned, strictly allowlisted display-only data shared with the widget extension.
/// Neither tokens, pupil names, grades of other accounts, nor teacher information are persisted.
struct SchoolSnapshot: Codable, Equatable {
    static let maxAge: TimeInterval = 36 * 3600
    static let maxBytes = 96 * 1024
    struct Lesson: Codable, Equatable {
        let subject: String
        let start: Double        // Unix milliseconds
        let end: Double
        let room: String?
        var begins: Date { Date(timeIntervalSince1970: start / 1000) }
        var ends: Date { Date(timeIntervalSince1970: end / 1000) }
    }
    struct Homework: Codable, Equatable {
        let subject: String
        let text: String
        let due: Double
        let done: Bool
    }
    struct Test: Codable, Equatable {
        let subject: String
        let due: Double
        let text: String?
    }
    struct Grade: Codable, Equatable {
        let subject: String
        let value: String
        let date: Double
        let kind: String?
    }
    struct Change: Codable, Equatable {
        let subject: String
        let date: Double
        let text: String
    }
    struct Day: Codable, Equatable {
        let totalLessons: Int
        let completedLessons: Int
        let end: Double?
        let tomorrowFirst: Lesson?
    }

    let schemaVersion: Int
    let generatedAt: Double
    let role: String
    let currentLesson: Lesson?
    let nextLesson: Lesson?
    let schedule: [Lesson]
    let homework: [Homework]
    let tests: [Test]
    let grades: [Grade]
    let changes: [Change]
    let day: Day
    let showGrades: Bool
    let liveActivity: Bool

    var expiry: Date { Date(timeIntervalSince1970: generatedAt / 1000).addingTimeInterval(Self.maxAge) }
    func isFresh(at now: Date) -> Bool {
        schemaVersion == 1 && role == "student" && generatedAt <= (now.timeIntervalSince1970 + 300) * 1000 && expiry > now
    }

    /// Don't decode arbitrary fields into shared storage. Construct a new typed value from allowed fields.
    /// Empty/invalid optional lists are harmless; an invalid version/role/timestamp rejects the snapshot.
    static func parse(_ raw: Any, at now: Date = Date()) -> SchoolSnapshot? {
        let object: [String: Any]
        if let json = raw as? String, let data = json.data(using: .utf8), data.count <= maxBytes,
           let decoded = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            object = decoded
        } else if let value = raw as? [String: Any], JSONSerialization.isValidJSONObject(value),
                  let data = try? JSONSerialization.data(withJSONObject: value), data.count <= maxBytes {
            object = value
        } else { return nil }

        func number(_ value: Any?) -> Double? {
            guard let n = value as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID() else { return nil }
            let d = n.doubleValue
            return d.isFinite ? d : nil
        }
        let current = now.timeIntervalSince1970 * 1000
        guard number(object["schemaVersion"]) == 1, object["role"] as? String == "student",
              let generated = number(object["generatedAt"]), generated >= current - maxAge * 1000,
              generated <= current + 300_000 else { return nil }
        func stamp(_ value: Any?) -> Double? {
            guard let n = number(value), n >= generated - 31 * 86400 * 1000,
                  n <= generated + 90 * 86400 * 1000 else { return nil }
            return n
        }
        func string(_ value: Any?, _ limit: Int) -> String? {
            guard let value = value as? String else { return nil }
            let clean = value.components(separatedBy: .controlCharacters).joined(separator: " ")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            return clean.isEmpty ? nil : String(clean.prefix(limit))
        }
        func lesson(_ raw: Any?) -> Lesson? {
            guard let d = raw as? [String: Any], let subject = string(d["subject"], 70),
                  let start = stamp(d["start"]), let end = stamp(d["end"]),
                  start < end, end - start <= 12 * 3600 * 1000 else { return nil }
            return Lesson(subject: subject, start: start, end: end, room: string(d["room"], 28))
        }
        func array(_ name: String, _ limit: Int) -> [[String: Any]] {
            Array((object[name] as? [[String: Any]] ?? []).prefix(limit))
        }
        let schedule = array("schedule", 180).compactMap { lesson($0) }.sorted { $0.start < $1.start }
        let hw = array("homework", 60).compactMap { d -> Homework? in
            guard let subject = string(d["subject"], 70), let due = stamp(d["due"]) else { return nil }
            return Homework(subject: subject, text: string(d["text"], 140) ?? "", due: due, done: d["done"] as? Bool == true)
        }.sorted { $0.due < $1.due }
        let tests = array("tests", 30).compactMap { d -> Test? in
            guard let subject = string(d["subject"], 70), let due = stamp(d["due"]) else { return nil }
            return Test(subject: subject, due: due, text: string(d["text"], 70))
        }.sorted { $0.due < $1.due }
        let showGrades = object["showGrades"] as? Bool == true
        let grades = showGrades ? array("grades", 30).compactMap { d -> Grade? in
            guard let subject = string(d["subject"], 70), let stamp = stamp(d["date"]) else { return nil }
            let value = string(d["value"], 8) ?? number(d["value"]).map { String(format: "%g", $0) } ?? ""
            guard !value.isEmpty else { return nil }
            return Grade(subject: subject, value: value, date: stamp, kind: string(d["kind"], 45))
        }.sorted { $0.date > $1.date } : []
        let changes = array("changes", 30).compactMap { d -> Change? in
            guard let subject = string(d["subject"], 70), let date = stamp(d["date"]), let text = string(d["text"], 100) else { return nil }
            return Change(subject: subject, date: date, text: text)
        }.sorted { $0.date < $1.date }
        let d = object["day"] as? [String: Any] ?? [:]
        func count(_ v: Any?) -> Int { Int(min(30, max(0, number(v) ?? 0))) }
        let total = count(d["totalLessons"])
        let day = Day(totalLessons: total, completedLessons: min(total, count(d["completedLessons"])),
                      end: stamp(d["end"]), tomorrowFirst: lesson(d["tomorrowFirst"]))
        return Self(schemaVersion: 1, generatedAt: generated, role: "student",
                    currentLesson: lesson(object["currentLesson"]), nextLesson: lesson(object["nextLesson"]),
                    schedule: schedule, homework: hw, tests: tests, grades: grades, changes: changes,
                    day: day, showGrades: showGrades, liveActivity: object["liveActivity"] as? Bool == true)
    }

    static func sample(at now: Date = Date()) -> SchoolSnapshot {
        func ms(_ minutes: Double) -> Double { (now.timeIntervalSince1970 + minutes * 60) * 1000 }
        let current = Lesson(subject: "Алгебра", start: ms(-28), end: ms(12), room: "309")
        let next = Lesson(subject: "Русский язык", start: ms(32), end: ms(72), room: "118")
        return SchoolSnapshot(schemaVersion: 1, generatedAt: ms(0), role: "student", currentLesson: current, nextLesson: next,
           schedule: [current, next, Lesson(subject: "Физика", start: ms(90), end: ms(130), room: "205")],
           homework: [Homework(subject: "Физика", text: "§ 31, задачи 2–3", due: ms(1440), done: false),
                      Homework(subject: "Английский", text: "Упр. 6, стр. 42", due: ms(1440), done: false),
                      Homework(subject: "Алгебра", text: "", due: ms(1440), done: true)],
           tests: [Test(subject: "Физика", due: ms(2880), text: "Контрольная")],
           grades: [Grade(subject: "Геометрия", value: "9", date: ms(-120), kind: "Самостоятельная"),
                    Grade(subject: "История", value: "8", date: ms(-1440), kind: "Ответ на уроке")],
           changes: [Change(subject: "Физика", date: ms(1440), text: "Кабинет 204 → 310")],
           day: Day(totalLessons: 7, completedLessons: 2, end: ms(130), tomorrowFirst: nil),
           showGrades: true, liveActivity: false)
    }
}

/// Keep the same shared keychain entitlement as the shipped schedule widget. No new group/provisioning required.
/// After first unlock, lock-screen widgets show only the privacy-safe schedule/counts. Not synced or backed up.
enum SchoolSnapshotStore {
    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "ru.yadroed.widget",
        kSecAttrAccount as String: "school-snapshot-v1"
    ]
    @discardableResult
    static func save(_ value: SchoolSnapshot) -> OSStatus {
        guard let data = try? JSONEncoder().encode(value), data.count <= SchoolSnapshot.maxBytes else { return errSecParam }
        let values: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        let status = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        return status == errSecItemNotFound ? SecItemAdd(query.merging(values) { $1 } as CFDictionary, nil) : status
    }
    static func clear() { SecItemDelete(query as CFDictionary) }
    static func load(at now: Date = Date()) -> SchoolSnapshot? {
        var item: CFTypeRef?
        let ask = query.merging([kSecReturnData as String: true]) { $1 }
        guard SecItemCopyMatching(ask as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data, let value = try? JSONDecoder().decode(SchoolSnapshot.self, from: data),
              value.isFresh(at: now) else { return nil }
        return value
    }
}

struct SchoolMoment {
    let snapshot: SchoolSnapshot?
    let now: Date
    let lessons: [SchoolSnapshot.Lesson]
    var current: SchoolSnapshot.Lesson? { lessons.first { $0.begins <= now && now < $0.ends } }
    var next: SchoolSnapshot.Lesson? { lessons.first { $0.begins > now } }
    var future: [SchoolSnapshot.Lesson] { lessons.filter { $0.begins > now } }
    var focus: SchoolSnapshot.Lesson? { current ?? next }
    var heading: String {
        if current != nil { return "Сейчас" }
        guard let next = next else { return "Уроки закончились" }
        if Calendar.current.isDate(next.begins, inSameDayAs: now) { return "Далее" }
        if Calendar.current.isDateInTomorrowRelative(next.begins, to: now) { return "Завтра" }
        return Self.dayLabel(next.begins)
    }
    var pendingHomework: [SchoolSnapshot.Homework] {
        (snapshot?.homework ?? []).filter { !$0.done }
    }
    var upcomingTests: [SchoolSnapshot.Test] {
        (snapshot?.tests ?? []).filter { Date(timeIntervalSince1970: $0.due / 1000) >= Calendar.current.startOfDay(for: now) }
    }
    var recentGrades: [SchoolSnapshot.Grade] {
        guard snapshot?.showGrades == true else { return [] }
        return (snapshot?.grades ?? []).filter { Date(timeIntervalSince1970: $0.date / 1000) >= now.addingTimeInterval(-7 * 86400) }
    }
    var changes: [SchoolSnapshot.Change] {
        (snapshot?.changes ?? []).filter { Date(timeIntervalSince1970: $0.date / 1000) >= Calendar.current.startOfDay(for: now) }
    }
    var todayLessons: [SchoolSnapshot.Lesson] { lessons.filter { Calendar.current.isDate($0.begins, inSameDayAs: now) } }
    var remainingToday: Int { todayLessons.filter { $0.begins > now }.count }
    var dayEnd: Date? { todayLessons.last?.ends }
    init(_ snapshot: SchoolSnapshot?, now: Date) {
        self.now = now
        let fresh = snapshot.flatMap { $0.isFresh(at: now) ? $0 : nil }
        self.snapshot = fresh
        var unique: [Double: SchoolSnapshot.Lesson] = [:]
        if let s = fresh {
            for item in s.schedule + [s.day.tomorrowFirst, s.currentLesson, s.nextLesson].compactMap({ $0 }) {
                unique[item.start] = item
            }
        }
        lessons = unique.values.sorted { $0.start < $1.start }
    }
    static func time(_ date: Date) -> String {
        let f = DateFormatter(); f.locale = Locale(identifier: "ru_RU"); f.dateFormat = "HH:mm"; return f.string(from: date)
    }
    static func dayLabel(_ date: Date) -> String {
        let f = DateFormatter(); f.locale = Locale(identifier: "ru_RU"); f.dateFormat = "d MMM"; return f.string(from: date)
    }
    static func dates(_ snapshot: SchoolSnapshot?, after now: Date) -> [Date] {
        guard let s = snapshot, s.isFresh(at: now) else { return [now.addingTimeInterval(3600)] }
        let moment = SchoolMoment(s, now: now)
        let end = min(s.expiry, now.addingTimeInterval(24 * 3600))
        var dates = moment.lessons.flatMap { [$0.begins, $0.ends] }
        if let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: now)) { dates.append(tomorrow) }
        dates.append(end)
        return Array(Set(dates.filter { $0 > now && $0 <= end })).sorted()
    }
}
private extension Calendar {
    func isDateInTomorrowRelative(_ day: Date, to now: Date) -> Bool {
        guard let tomorrow = date(byAdding: .day, value: 1, to: now) else { return false }
        return isDate(day, inSameDayAs: tomorrow)
    }
}

#if canImport(ActivityKit) && os(iOS)
@available(iOS 16.2, *)
struct SchoolActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        let title: String
        let subject: String
        let start: Date
        let end: Date
    }
    let kind: String
}
#endif
