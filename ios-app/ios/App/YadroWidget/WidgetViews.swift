import SwiftUI
import CoreText

struct WidgetPalette {
    let paper, ink, muted, pen, line, soft: Color
    init(_ scheme: ColorScheme) {
        func hex(_ v: UInt32) -> Color {
            Color(red: Double(v >> 16 & 255) / 255, green: Double(v >> 8 & 255) / 255, blue: Double(v & 255) / 255)
        }
        if scheme == .dark {
            paper = hex(0x1C1C1A); ink = hex(0xEDEBE6); muted = hex(0xA29E95); pen = hex(0xE8906A); line = hex(0x2E2D2A); soft = hex(0x382D27)
        } else {
            paper = hex(0xFFFFFF); ink = hex(0x23211E); muted = hex(0x77736B); pen = hex(0xC25E3A); line = hex(0xECE9E3); soft = hex(0xF8ECE6)
        }
    }
}

/// Same Golos Text/Unbounded font faces as the web UI, shipped locally with SIL OFL licences.
/// A missing font falls back to system typography, including the macOS synthetic preview.
enum BrandTypography {
    private static let registered: Set<String> = {
        let fonts = [
            ("GolosText-400", "GolosText-Regular"), ("GolosText-500", "GolosText-Medium"),
            ("GolosText-600", "GolosText-SemiBold"), ("GolosText-700", "GolosText-Bold"),
            ("Unbounded-600", "Unbounded-SemiBold")
        ]
        let fallback = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
            .appendingPathComponent("ios-app/ios/App/YadroWidget/BrandFonts")
        var result = Set<String>()
        for (file, name) in fonts {
            let fromBundle = Bundle.main.url(forResource: file, withExtension: "ttf", subdirectory: "BrandFonts")
            let url = fromBundle ?? fallback.appendingPathComponent(file + ".ttf")
            if FileManager.default.fileExists(atPath: url.path) {
                _ = CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
                result.insert(name)
            }
        }
        return result
    }()
    static func text(_ size: CGFloat, _ weight: Font.Weight = .regular, display: Bool = false) -> Font {
        let face = display ? "Unbounded-SemiBold" : weight == .bold ? "GolosText-Bold" :
            weight == .semibold ? "GolosText-SemiBold" : weight == .medium ? "GolosText-Medium" : "GolosText-Regular"
        return registered.contains(face) ? .custom(face, size: size, relativeTo: .body) : .system(size: size, weight: weight)
    }
}

/// Original favicon.svg: orbital ellipses rx42, ry15.5, 0/60/120°, line 7 and nucleus r9 on 100×100.
struct AtomMark: View {
    let color: Color
    var body: some View {
        GeometryReader { g in
            let w = min(g.size.width, g.size.height)
            ZStack {
                ForEach(0..<3, id: \.self) { i in
                    Ellipse().stroke(color, lineWidth: w * 0.07)
                        .frame(width: w * 0.84, height: w * 0.31)
                        .rotationEffect(.degrees(Double(i) * 60))
                }
                Circle().fill(color).frame(width: w * 0.18, height: w * 0.18)
            }.frame(width: g.size.width, height: g.size.height)
        }.aspectRatio(1, contentMode: .fit).accessibilityHidden(true)
    }
}

enum SchoolWidgetMode: String, CaseIterable {
    case schedule, current, homework, tests, grades, changes, day
    var name: String {
        switch self {
        case .schedule: return "Расписание"
        case .current: return "Текущий урок"
        case .homework: return "Домашние задания"
        case .tests: return "Контрольные"
        case .grades: return "Новые оценки"
        case .changes: return "Изменения"
        case .day: return "Мой день"
        }
    }
    var route: String {
        switch self {
        case .schedule, .current, .changes: return "schedule"
        case .homework, .tests: return "homework"
        case .grades: return "grades"
        case .day: return "home"
        }
    }
    var explanation: String {
        switch self {
        case .schedule: return "Ближайшие уроки, время и кабинет."
        case .current: return "Текущий урок и время до следующего."
        case .homework: return "Ближайшие задания и прогресс выполнения."
        case .tests: return "Даты предстоящих контрольных."
        case .grades: return "Недавние оценки, если разрешены в настройках."
        case .changes: return "Отмены, замены и изменения кабинетов."
        case .day: return "Уроки и задачи в одной карточке."
        }
    }
}

struct SchoolCard: View {
    let moment: SchoolMoment
    let mode: SchoolWidgetMode
    var small = false
    var large = false
    @Environment(\.colorScheme) private var scheme
    private var p: WidgetPalette { WidgetPalette(scheme) }

    var body: some View {
        Group {
            if moment.snapshot == nil {
                empty("Ядро", "Откройте приложение, чтобы обновить данные")
            } else {
                switch mode {
                case .schedule:
                    if small { lesson(small: true) } else if large { day() } else { schedule() }
                case .current: lesson(small: small)
                case .homework: homework(small: small)
                case .tests: tests()
                case .grades: grades()
                case .changes: changes()
                case .day: day()
                }
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private func title(_ text: String, badge: String = "") -> some View {
        HStack(spacing: 5) {
            AtomMark(color: p.pen).frame(width: 19, height: 19)
            Text(text).font(BrandTypography.text(13, .semibold)).foregroundColor(p.ink).lineLimit(1).minimumScaleFactor(0.75)
            Spacer(minLength: 0)
            if !badge.isEmpty {
                Text(badge).font(BrandTypography.text(11, .medium)).foregroundColor(p.pen).lineLimit(1).minimumScaleFactor(0.75)
            }
        }
    }
    private func divider() -> some View { Rectangle().fill(p.line).frame(height: 1) }
    private func empty(_ heading: String, _ detail: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            title(heading)
            Spacer(minLength: 3)
            Text(detail).font(BrandTypography.text(14, .medium)).foregroundColor(p.muted).minimumScaleFactor(0.8)
            Spacer(minLength: 0)
        }
    }
    private func timer(_ end: Date) -> some View {
        Text(timerInterval: moment.now...max(moment.now, end), pauseTime: end, countsDown: true, showsHours: false)
            .font(BrandTypography.text(15, .semibold)).monospacedDigit().foregroundColor(p.pen)
    }
    private func progress(_ lesson: SchoolSnapshot.Lesson) -> some View {
        let length = lesson.ends.timeIntervalSince(lesson.begins)
        let fraction = length <= 0 ? 0 : min(1, max(0, moment.now.timeIntervalSince(lesson.begins) / length))
        return GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(p.line)
                Capsule().fill(p.pen).frame(width: g.size.width * fraction)
            }
        }.frame(height: 4).accessibilityLabel("Прогресс урока")
    }
    @ViewBuilder private func lesson(small: Bool) -> some View {
        if let focus = moment.focus {
            VStack(alignment: .leading, spacing: 3) {
                title(moment.heading)
                Spacer(minLength: 0)
                if small {
                    Text(SchoolMoment.time(focus.begins))
                        .font(BrandTypography.text(28, .semibold, display: true)).foregroundColor(p.ink).lineLimit(1).minimumScaleFactor(0.7)
                }
                Text(focus.subject).font(BrandTypography.text(small ? 19 : 23, .semibold))
                    .foregroundColor(p.ink).lineLimit(small ? 2 : 1).minimumScaleFactor(0.65)
                Text([small ? "" : SchoolMoment.time(focus.begins) + "–" + SchoolMoment.time(focus.ends),
                      focus.room.map { $0.first?.isNumber == true ? "Каб. " + $0 : $0 } ?? ""].filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(BrandTypography.text(12)).foregroundColor(p.muted).lineLimit(1).minimumScaleFactor(0.75)
                if moment.current != nil {
                    HStack(spacing: 4) {
                        Text("До конца").font(BrandTypography.text(12, .medium)).foregroundColor(p.pen)
                        timer(focus.ends)
                    }
                    progress(focus).padding(.top, 2)
                } else if Calendar.current.isDate(focus.begins, inSameDayAs: moment.now) {
                    HStack(spacing: 4) {
                        Text("Через").font(BrandTypography.text(12, .medium)).foregroundColor(p.pen)
                        timer(focus.begins)
                    }
                }
                if !small, moment.current != nil, let next = moment.next {
                    Text("Далее: " + next.subject + " · " + SchoolMoment.time(next.begins))
                        .font(BrandTypography.text(12, .medium)).foregroundColor(p.ink).lineLimit(1).minimumScaleFactor(0.75).padding(.top, 2)
                }
                Spacer(minLength: 0)
            }
        } else { empty("Расписание", "Учебных занятий в ближайшем расписании нет") }
    }
    private func lessonRow(_ item: SchoolSnapshot.Lesson) -> some View {
        HStack(spacing: 7) {
            Text(SchoolMoment.time(item.begins)).font(BrandTypography.text(13, .semibold)).monospacedDigit().foregroundColor(p.ink).frame(width: 42, alignment: .leading)
            Text(item.subject).font(BrandTypography.text(13, .medium)).foregroundColor(p.ink).lineLimit(1).minimumScaleFactor(0.75)
            Spacer(minLength: 2)
            Text(item.room ?? "").font(BrandTypography.text(12)).foregroundColor(p.muted).lineLimit(1)
        }.accessibilityElement(children: .combine)
    }
    @ViewBuilder private func schedule() -> some View {
        if moment.future.isEmpty { empty("Расписание", "Откройте Ядро, чтобы проверить новые уроки") }
        else {
            VStack(alignment: .leading, spacing: 7) {
                title("Расписание", badge: moment.next.map { Calendar.current.isDate($0.begins, inSameDayAs: moment.now) ? "Сегодня" : SchoolMoment.dayLabel($0.begins) } ?? "")
                let firstDay = moment.next?.begins ?? moment.now
                let rows = moment.future.filter { Calendar.current.isDate($0.begins, inSameDayAs: firstDay) }.prefix(3)
                ForEach(Array(rows.enumerated()), id: \.offset) { i, item in
                    if i > 0 { divider() }
                    lessonRow(item)
                }
                Spacer(minLength: 0)
                if let end = moment.dayEnd, end > moment.now {
                    Text("До " + SchoolMoment.time(end) + " · ещё " + String(moment.remainingToday) + " урок.").font(BrandTypography.text(11)).foregroundColor(p.muted)
                }
            }
        }
    }
    @ViewBuilder private func homework(small: Bool) -> some View {
        let all = moment.snapshot?.homework ?? []
        let pending = moment.pendingHomework
        if all.isEmpty { empty("Домашние задания", "Нет заданий в последнем обновлении") }
        else {
            VStack(alignment: .leading, spacing: 5) {
                title(small ? "Домашка" : "Домашние задания", badge: small ? "" : String(pending.count) + " осталось")
                if small {
                    Text(String(pending.count) + " задан.").font(BrandTypography.text(21, .semibold)).foregroundColor(p.ink).lineLimit(1).minimumScaleFactor(0.7)
                }
                ForEach(Array(pending.prefix(small ? 2 : 2).enumerated()), id: \.offset) { i, hw in
                    if i > 0 { divider() }
                    HStack(alignment: .top, spacing: 7) {
                        Image(systemName: "square").font(.system(size: 12)).foregroundColor(p.muted)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(hw.subject).font(BrandTypography.text(13, .semibold)).foregroundColor(p.ink).lineLimit(1)
                            if !small { Text(hw.text).font(BrandTypography.text(11)).foregroundColor(p.muted).lineLimit(1) }
                        }
                        Spacer(minLength: 1)
                        if !small {
                            Text(SchoolMoment.dayLabel(Date(timeIntervalSince1970: hw.due / 1000)))
                                .font(BrandTypography.text(11)).foregroundColor(p.pen).lineLimit(1)
                        }
                    }
                }
                Spacer(minLength: 0)
                Text(String(all.filter(\.done).count) + " из " + String(all.count) + " готово")
                    .font(BrandTypography.text(12, .medium)).foregroundColor(p.pen)
            }
        }
    }
    @ViewBuilder private func tests() -> some View {
        let items = moment.upcomingTests
        if items.isEmpty { empty("Контрольные", "Нет ближайших контрольных в последнем обновлении") }
        else {
            VStack(alignment: .leading, spacing: 8) {
                title("Контрольные", badge: "Ближайшие")
                ForEach(Array(items.prefix(2).enumerated()), id: \.offset) { i, item in
                    if i > 0 { divider() }
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.subject).font(BrandTypography.text(i == 0 ? 20 : 15, .semibold)).foregroundColor(p.ink).lineLimit(1)
                        Text([SchoolMoment.dayLabel(Date(timeIntervalSince1970: item.due / 1000)), item.text ?? ""].filter { !$0.isEmpty }.joined(separator: " · "))
                            .font(BrandTypography.text(12)).foregroundColor(p.muted).lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }
    @ViewBuilder private func grades() -> some View {
        if moment.snapshot?.showGrades != true { empty("Новые оценки", "Разрешите показ оценок в настройках Ядра") }
        else if moment.recentGrades.isEmpty { empty("Новые оценки", "За последние дни оценок нет") }
        else {
            VStack(alignment: .leading, spacing: 7) {
                title("Новые оценки")
                ForEach(Array(moment.recentGrades.prefix(2).enumerated()), id: \.offset) { i, item in
                    if i > 0 { divider() }
                    HStack(spacing: 8) {
                        Text(item.value).font(BrandTypography.text(18, .bold)).foregroundColor(p.ink)
                            .frame(width: 32, height: 32).background(p.soft).cornerRadius(8)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(item.subject).font(BrandTypography.text(13, .semibold)).foregroundColor(p.ink).lineLimit(1)
                            Text(item.kind ?? "").font(BrandTypography.text(11)).foregroundColor(p.muted).lineLimit(1)
                        }
                        Spacer(minLength: 1)
                        Text(SchoolMoment.dayLabel(Date(timeIntervalSince1970: item.date / 1000))).font(BrandTypography.text(11)).foregroundColor(p.muted)
                    }
                }
                Spacer(minLength: 0)
            }.privacySensitive()
        }
    }
    @ViewBuilder private func changes() -> some View {
        if let first = moment.changes.first {
            VStack(alignment: .leading, spacing: 7) {
                title("Изменения", badge: String(moment.changes.count))
                Text(first.subject).font(BrandTypography.text(22, .semibold)).foregroundColor(p.ink).lineLimit(1)
                Text(SchoolMoment.dayLabel(Date(timeIntervalSince1970: first.date / 1000)))
                    .font(BrandTypography.text(12)).foregroundColor(p.muted)
                divider()
                Text(first.text).font(BrandTypography.text(14, .medium)).foregroundColor(p.pen).lineLimit(2).minimumScaleFactor(0.75)
                Spacer(minLength: 0)
            }
        } else { empty("Изменения", "Замен и отмен в последнем обновлении нет") }
    }
    private func day() -> some View {
        VStack(alignment: .leading, spacing: 10) {
            title("Мой день", badge: SchoolMoment.dayLabel(moment.now))
            if let focus = moment.focus {
                Text(moment.heading).font(BrandTypography.text(11, .medium)).foregroundColor(p.muted)
                HStack(alignment: .firstTextBaseline) {
                    Text(focus.subject).font(BrandTypography.text(22, .semibold)).foregroundColor(p.ink).lineLimit(1).minimumScaleFactor(0.65)
                    Spacer(minLength: 4)
                    Text(SchoolMoment.time(focus.begins)).font(BrandTypography.text(13, .medium)).foregroundColor(p.muted)
                }
                if moment.current != nil {
                    HStack { Text("До конца").font(BrandTypography.text(12)).foregroundColor(p.pen); timer(focus.ends) }
                    progress(focus)
                }
            } else { Text("Учебный день завершён").font(BrandTypography.text(17, .semibold)).foregroundColor(p.ink) }
            divider()
            let targetDay = moment.next?.begins ?? moment.now
            ForEach(Array(moment.future.filter { Calendar.current.isDate($0.begins, inSameDayAs: targetDay) }.prefix(3).enumerated()), id: \.offset) { _, item in lessonRow(item) }
            Spacer(minLength: 0)
            divider()
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Домашка").font(BrandTypography.text(11)).foregroundColor(p.muted)
                    Text(String(moment.pendingHomework.count) + " задан.").font(BrandTypography.text(15, .semibold)).foregroundColor(p.ink)
                }
                Spacer(minLength: 2)
                VStack(alignment: .trailing, spacing: 4) {
                    Text("Ближайшая КР").font(BrandTypography.text(11)).foregroundColor(p.muted)
                    Text(moment.upcomingTests.first?.subject ?? "Нет").font(BrandTypography.text(15, .semibold)).foregroundColor(p.ink).lineLimit(1).minimumScaleFactor(0.7)
                }
            }
        }
    }
}

/// Lock-screen display is deliberately minimal: no grade, homework text, room, name, or class.
struct SchoolLockView: View {
    let moment: SchoolMoment
    let mode: SchoolWidgetMode
    let style: Style
    enum Style { case inline, rectangular, circular }
    var body: some View {
        if moment.snapshot == nil {
            if style == .circular { VStack { Image(systemName: "arrow.clockwise"); Text("Ядро").font(.caption2) } }
            else { Text("Откройте Ядро").font(.caption) }
        } else if mode == .homework {
            VStack(spacing: 1) { Image(systemName: "book.closed"); Text(String(moment.pendingHomework.count)).font(.headline); Text("ДЗ").font(.caption2) }
        } else if style == .circular {
            VStack(spacing: 1) {
                Image(systemName: "clock")
                if let lesson = moment.current {
                    Text(timerInterval: moment.now...max(moment.now, lesson.ends), pauseTime: lesson.ends, countsDown: true, showsHours: false).font(.caption).monospacedDigit()
                } else if let next = moment.next, Calendar.current.isDate(next.begins, inSameDayAs: moment.now) {
                    Text(timerInterval: moment.now...max(moment.now, next.begins), pauseTime: next.begins, countsDown: true, showsHours: false).font(.caption).monospacedDigit()
                } else { Text("—").font(.headline) }
            }
        } else if let item = moment.focus {
            if style == .inline {
                Text(SchoolMoment.time(item.begins) + " · " + item.subject).lineLimit(1)
            } else {
                VStack(alignment: .leading, spacing: 2) {
                    Text(moment.heading + " · " + SchoolMoment.time(item.begins)).font(.caption).lineLimit(1)
                    Text(item.subject).font(.headline).lineLimit(1)
                }
            }
        } else { Text("Уроков нет").font(.caption) }
    }
}
