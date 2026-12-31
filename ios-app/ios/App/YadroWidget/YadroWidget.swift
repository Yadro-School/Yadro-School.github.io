import SwiftUI
import WidgetKit
import ActivityKit

struct SchoolEntry: TimelineEntry {
    let date: Date
    let snapshot: SchoolSnapshot?
    var moment: SchoolMoment { SchoolMoment(snapshot, now: date) }
}

struct SchoolProvider: TimelineProvider {
    func placeholder(in context: Context) -> SchoolEntry {
        let now = Date()
        return SchoolEntry(date: now, snapshot: .sample(at: now))
    }
    func getSnapshot(in context: Context, completion: @escaping (SchoolEntry) -> Void) {
        let now = Date(), value = SchoolSnapshotStore.load(at: now)
        if context.isPreview && value == nil { completion(placeholder(in: context)); return }
        completion(SchoolEntry(date: now, snapshot: value))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<SchoolEntry>) -> Void) {
        let now = Date(), value = SchoolSnapshotStore.load(at: now)
        let dates = [now] + SchoolMoment.dates(value, after: now)
        completion(Timeline(entries: dates.map { SchoolEntry(date: $0, snapshot: value) }, policy: .atEnd))
    }
}
struct SchoolWidgetView: View {
    let entry: SchoolEntry
    let mode: SchoolWidgetMode
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        content
            .widgetURL(URL(string: "yadro://" + mode.route))
            .yadroBackground(WidgetPalette(scheme).paper, accessory: [.accessoryInline, .accessoryRectangular, .accessoryCircular].contains(family))
    }
    @ViewBuilder private var content: some View {
        switch family {
        case .accessoryRectangular: SchoolLockView(moment: entry.moment, mode: mode, style: .rectangular)
        case .accessoryInline: SchoolLockView(moment: entry.moment, mode: mode, style: .inline)
        case .accessoryCircular: SchoolLockView(moment: entry.moment, mode: mode, style: .circular)
        default:
            SchoolCard(moment: entry.moment, mode: mode, small: family == .systemSmall, large: family == .systemLarge)
                .privacySensitive()
        }
    }
}
private extension View {
    @ViewBuilder func yadroBackground(_ color: Color, accessory: Bool) -> some View {
        if #available(iOS 17.0, *) {
            if accessory { self.containerBackground(.clear, for: .widget) }
            else { self.containerBackground(color, for: .widget) }
        } else if accessory { self }
        else { padding(15).background(color) }
    }
}

struct SchoolWidget: Widget {
    let mode: SchoolWidgetMode
    init() { mode = .schedule }
    init(mode: SchoolWidgetMode) { self.mode = mode }
    var families: [WidgetFamily] {
        switch mode {
        case .schedule:
            // Keep the deployed Schedule widget kind and all previous sizes, so current installations survive.
            return [.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline]
        case .current: return [.systemSmall, .systemMedium, .accessoryCircular]
        case .homework: return [.systemSmall, .systemMedium, .accessoryCircular]
        case .day: return [.systemLarge]
        default: return [.systemMedium]
        }
    }
    var body: some WidgetConfiguration {
        let kind = mode == .schedule ? "ru.yadroed.schedule" : "ru.yadroed.widget." + mode.rawValue
        return StaticConfiguration(kind: kind, provider: SchoolProvider()) { SchoolWidgetView(entry: $0, mode: mode) }
            .configurationDisplayName(mode.name)
            .description(mode.explanation)
            .supportedFamilies(families)
    }
}

@available(iOS 16.2, *)
struct SchoolLiveWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: SchoolActivityAttributes.self) { context in
            lockCard(context)
                .activityBackgroundTint(Color(red: 248/255, green: 247/255, blue: 244/255))
                .activitySystemActionForegroundColor(Color(red: 35/255, green: 33/255, blue: 30/255))
                .widgetURL(URL(string: "yadro://schedule"))
        } dynamicIsland: { context in
            let pen = Color(red: 232/255, green: 144/255, blue: 106/255)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack { AtomMark(color: pen).frame(width: 20, height: 20); Text(context.state.title).font(BrandTypography.text(13, .semibold)) }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if context.isStale { Text("Завершено").font(.caption2) }
                    else { Text(timerInterval: context.state.start...max(context.state.start, context.state.end), pauseTime: context.state.end, countsDown: true, showsHours: false).monospacedDigit().foregroundColor(pen) }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(context.isStale ? "Откройте Ядро" : context.state.subject).font(BrandTypography.text(20, .semibold)).lineLimit(1)
                }
            } compactLeading: {
                AtomMark(color: pen).frame(width: 18, height: 18)
            } compactTrailing: {
                if context.isStale { Image(systemName: "checkmark") }
                else { Text(timerInterval: context.state.start...max(context.state.start, context.state.end), pauseTime: context.state.end, countsDown: true, showsHours: false).font(.caption2).monospacedDigit().frame(maxWidth: 42) }
            } minimal: {
                AtomMark(color: pen).frame(width: 18, height: 18)
            }
            .widgetURL(URL(string: "yadro://schedule"))
            .keylineTint(pen)
        }
    }
    private func lockCard(_ context: ActivityViewContext<SchoolActivityAttributes>) -> some View {
        let ink = Color(red: 35/255, green: 33/255, blue: 30/255)
        let pen = Color(red: 194/255, green: 94/255, blue: 58/255)
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 5) { AtomMark(color: pen).frame(width: 20, height: 20); Text(context.state.title).font(BrandTypography.text(13, .semibold)).foregroundColor(ink) }
            HStack(alignment: .firstTextBaseline) {
                Text(context.isStale ? "Урок завершён" : context.state.subject)
                    .font(BrandTypography.text(22, .semibold)).lineLimit(1).minimumScaleFactor(0.7).foregroundColor(ink)
                Spacer(minLength: 3)
                if !context.isStale {
                    Text(timerInterval: context.state.start...max(context.state.start, context.state.end), pauseTime: context.state.end, countsDown: true, showsHours: false)
                        .font(.system(size: 24, weight: .semibold)).monospacedDigit().foregroundColor(pen)
                }
            }
            if context.isStale { Text("Откройте Ядро для следующего урока").font(BrandTypography.text(12)).foregroundColor(ink) }
            else {
                ProgressView(timerInterval: context.state.start...max(context.state.start, context.state.end), countsDown: false) {
                    EmptyView()
                } currentValueLabel: { EmptyView() }
                    .tint(pen)
                    .foregroundColor(ink)
            }
        }.padding(16)
    }
}

@main
struct YadroWidgets: WidgetBundle {
    @WidgetBundleBuilder var body: some Widget {
        SchoolWidget(mode: .schedule)
        SchoolWidget(mode: .current)
        SchoolWidget(mode: .homework)
        SchoolWidget(mode: .tests)
        SchoolWidget(mode: .grades)
        SchoolWidget(mode: .changes)
        SchoolWidget(mode: .day)
        if #available(iOS 16.2, *) { SchoolLiveWidget() }
    }
}
