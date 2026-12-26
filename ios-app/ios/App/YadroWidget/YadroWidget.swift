import SwiftUI
import WidgetKit

struct ScheduleEntry: TimelineEntry {
    let date: Date
    let moment: ScheduleMoment
}

struct ScheduleProvider: TimelineProvider {
    func placeholder(in context: Context) -> ScheduleEntry {
        return ScheduleEntry(date: Date(), moment: ScheduleProvider.sample)
    }

    func getSnapshot(in context: Context, completion: @escaping (ScheduleEntry) -> Void) {
        let schedule = ScheduleStore.load()
        // В галерее виджетов без входа показываем пример, а не просьбу войти.
        if context.isPreview && schedule == nil { completion(placeholder(in: context)); return }
        completion(ScheduleEntry(date: Date(), moment: ScheduleMoment(schedule, at: Date())))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<ScheduleEntry>) -> Void) {
        let schedule = ScheduleStore.load(), now = Date()
        let dates = [now] + ScheduleMoment.changes(schedule, after: now)
        let entries = dates.map { ScheduleEntry(date: $0, moment: ScheduleMoment(schedule, at: $0)) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    private static var sample: ScheduleMoment {
        let now = Date(), c = Calendar.current.dateComponents([.year, .month, .day], from: now)
        let names = [("Алгебра", "214"), ("Русский", "305"), ("Физика", "118"), ("История", "207"), ("Английский", "312")]
        let bells = [("08:30", "09:10"), ("09:20", "10:00"), ("10:15", "10:55"), ("11:10", "11:50"), ("12:00", "12:40")]
        let lessons = names.indices.map { Schedule.Lesson(n: $0 + 1, s: names[$0].0, a: bells[$0].0, b: bells[$0].1, r: names[$0].1, t: "") }
        let day = Schedule.Day(d: String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0), l: lessons)
        let morning = Calendar.current.date(bySettingHour: 9, minute: 30, second: 0, of: now) ?? now
        return ScheduleMoment(Schedule(v: 1, who: "", days: [day]), at: morning)
    }
}

struct ScheduleWidgetView: View {
    let entry: ScheduleEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        content
            .widgetURL(URL(string: "yadro://schedule"))
            .yadroBackground(WidgetPalette(scheme).paper, padded: ![.accessoryInline, .accessoryRectangular].contains(family))
    }

    @ViewBuilder private var content: some View {
        switch family {
        case .systemSmall: SmallView(moment: entry.moment)
        case .systemLarge: DayView(moment: entry.moment, rows: 9)
        case .accessoryRectangular: LockView(moment: entry.moment)
        case .accessoryInline: LineView(moment: entry.moment)
        default: DayView(moment: entry.moment, rows: 4)
        }
    }
}

private extension View {
    /// С iOS 17 фон и поля задаёт система, на iOS 16 — сам виджет.
    @ViewBuilder func yadroBackground(_ color: Color, padded: Bool) -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(color, for: .widget)
        } else if padded {
            padding(16).background(color)
        } else {
            self
        }
    }
}

@main
struct YadroWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ru.yadroed.schedule", provider: ScheduleProvider()) { ScheduleWidgetView(entry: $0) }
            .configurationDisplayName("Расписание")
            .description("Текущий и следующий урок, кабинет и замены.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline])
    }
}
