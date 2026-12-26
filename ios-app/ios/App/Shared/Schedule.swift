import Foundation
import Security

/// Расписание для виджета: три недели, которые страница прислала при последнем открытии приложения (web/app-widget.js).
struct Schedule: Codable {
    struct Lesson: Codable {
        let n: Int          // номер урока
        let s: String       // предмет
        let a: String       // начало, «08:30»
        let b: String       // конец
        let r: String       // кабинет
        let t: String       // учитель, а у учителя — класс
        var c: Int?         // замена
        var x: Int?         // урок отменён

        var isOff: Bool { return x == 1 }
        var isChanged: Bool { return c == 1 }
        /// «8:30» без ведущего нуля, как на экранах Ядра.
        var start: String { return Schedule.pretty(a) }
        var end: String { return Schedule.pretty(b) }
        var room: String {
            guard let first = r.first else { return "" }
            return first.isNumber ? "каб. " + r : r
        }
    }

    struct Day: Codable {
        let d: String       // «2026-12-26»
        let l: [Lesson]
        var h: String?      // каникулы
    }

    let v: Int
    let who: String         // имя ребёнка у родителя, у остальных пусто
    let days: [Day]

    static func pretty(_ time: String) -> String {
        return time.hasPrefix("0") ? String(time.dropFirst()) : time
    }

    static func parse(_ json: String) -> Schedule? {
        guard let data = json.data(using: .utf8),
              let value = try? JSONDecoder().decode(Schedule.self, from: data), value.v == 1 else { return nil }
        return value
    }
}

/// Общее хранилище приложения и виджета: запись в связке ключей iPhone, доступная только программам Ядра.
/// Отдельную «группу приложений» на сайте Apple заводить не нужно, а расписание лежит зашифрованным.
enum ScheduleStore {
    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "ru.yadroed.widget",
        kSecAttrAccount as String: "schedule"
    ]

    @discardableResult
    static func save(_ json: String) -> OSStatus {
        let values: [String: Any] = [
            kSecValueData as String: Data(json.utf8),
            // Виджет на экране блокировки читает расписание и при заблокированном телефоне.
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        let status = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        guard status == errSecItemNotFound else { return status }
        return SecItemAdd(query.merging(values) { $1 } as CFDictionary, nil)
    }

    static func clear() {
        SecItemDelete(query as CFDictionary)
    }

    static func load() -> Schedule? {
        var item: CFTypeRef?
        let ask = query.merging([kSecReturnData as String: true]) { $1 }
        guard SecItemCopyMatching(ask as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data, let json = String(data: data, encoding: .utf8) else { return nil }
        return Schedule.parse(json)
    }
}

/// Что показать в виджете в конкретную минуту.
struct ScheduleMoment {
    enum Kind {
        case signedOut      // в приложении никто не вошёл
        case stale          // приложение давно не открывали, уроки кончились
        case free           // ближайшие недели без уроков
        case lessons
    }

    let kind: Kind
    var who = ""
    var title = ""                      // «Сегодня», «Завтра», «Пн, 11 янв»
    var note = ""                       // каникулы
    var isToday = false
    var lessons: [Schedule.Lesson] = [] // весь день, вместе с отменёнными
    var current: Int?                   // номер в списке
    var next: Int?

    init(_ schedule: Schedule?, at now: Date, calendar: Calendar = .current) {
        guard let schedule = schedule else { kind = .signedOut; return }
        who = schedule.who
        let today = ScheduleMoment.iso(now, calendar), time = ScheduleMoment.clock(now, calendar)
        guard let from = schedule.days.firstIndex(where: { $0.d == today }) else { kind = .stale; return }
        note = schedule.days[from].h ?? ""

        for index in from..<schedule.days.count {
            let day = schedule.days[index]
            let real = day.l.enumerated().filter { !$0.element.isOff && !$0.element.a.isEmpty }
            guard let last = real.last?.element else { continue }
            if index == from {
                let end = last.b.isEmpty ? last.a : last.b
                if time >= end { continue }     // уроки кончились — показываем следующий учебный день
                isToday = true
                current = real.first { $0.element.a <= time && time < $0.element.b }?.offset
                next = real.first { $0.element.a > time }?.offset
                title = "Сегодня"
            } else {
                next = real.first?.offset
                title = index == from + 1 ? "Завтра" : ScheduleMoment.label(day.d)
            }
            lessons = day.l
            kind = .lessons
            return
        }
        kind = .free
    }

    /// Минуты, когда картинка меняется: начало и конец каждого урока сегодня и полночь.
    static func changes(_ schedule: Schedule?, after now: Date, calendar: Calendar = .current) -> [Date] {
        var out: [Date] = []
        for offset in 0..<3 {
            guard let day = calendar.date(byAdding: .day, value: offset, to: calendar.startOfDay(for: now)) else { continue }
            if offset > 0 { out.append(day) }
            let lessons = schedule?.days.first { $0.d == iso(day, calendar) }?.l ?? []
            for time in lessons.flatMap({ [$0.a, $0.b] }) {
                let p = time.split(separator: ":").compactMap { Int($0) }
                if p.count == 2, let date = calendar.date(bySettingHour: p[0], minute: p[1], second: 0, of: day) { out.append(date) }
            }
        }
        return Array(Set(out.filter { $0 > now })).sorted()
    }

    private static func iso(_ date: Date, _ calendar: Calendar) -> String {
        let p = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", p.year ?? 0, p.month ?? 0, p.day ?? 0)
    }

    private static func clock(_ date: Date, _ calendar: Calendar) -> String {
        let p = calendar.dateComponents([.hour, .minute], from: date)
        return String(format: "%02d:%02d", p.hour ?? 0, p.minute ?? 0)
    }

    private static func label(_ iso: String) -> String {
        let p = iso.split(separator: "-").compactMap { Int($0) }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC") ?? .current
        guard p.count == 3, let date = calendar.date(from: DateComponents(year: p[0], month: p[1], day: p[2])) else { return iso }
        let week = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"][calendar.component(.weekday, from: date) - 1]
        let month = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"][p[1] - 1]
        return "\(week.prefix(1).uppercased() + week.dropFirst()), \(p[2]) \(month)"
    }
}
