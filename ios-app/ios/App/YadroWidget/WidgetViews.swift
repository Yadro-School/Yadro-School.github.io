import SwiftUI

/// Вид виджета. Здесь только SwiftUI, без WidgetKit: эти же экраны рисует проверка в облаке (scripts/widget_preview.swift).
struct WidgetPalette {
    let paper, ink, muted, pen, line: Color

    init(_ scheme: ColorScheme) {
        func hex(_ v: UInt32) -> Color {
            return Color(red: Double(v >> 16 & 255) / 255, green: Double(v >> 8 & 255) / 255, blue: Double(v & 255) / 255)
        }
        if scheme == .dark {
            paper = hex(0x1E1D1B); ink = hex(0xF3F0EA); muted = hex(0xA6A39A); pen = hex(0xE08A66); line = hex(0x3A3835)
        } else {
            paper = hex(0xFFFFFF); ink = hex(0x23211E); muted = hex(0x77736B); pen = hex(0xC25E3A); line = hex(0xECE9E3)
        }
    }
}

struct AtomMark: View {
    let color: Color
    var body: some View {
        GeometryReader { g in
            let w = g.size.width
            ZStack {
                ForEach(0..<3, id: \.self) { i in
                    Ellipse().stroke(color, lineWidth: w * 0.06)
                        .frame(width: w * 0.9, height: w * 0.34)
                        .rotationEffect(.degrees(Double(i) * 60))
                }
                Circle().fill(color).frame(width: w * 0.18, height: w * 0.18)
            }
            .frame(width: w, height: g.size.height)
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

extension ScheduleMoment {
    /// Короткий текст, когда уроков для показа нет.
    var message: (title: String, text: String) {
        switch kind {
        case .signedOut: return ("Ядро", "Войдите в приложение, и здесь появится расписание")
        case .stale: return ("Ядро", "Откройте приложение, чтобы обновить расписание")
        default: return (note.isEmpty ? "Уроков нет" : note, "Ближайшие недели свободны")
        }
    }
    var focus: Schedule.Lesson? { return (current ?? next).map { lessons[$0] } }
    /// Урок после того, что показан крупно.
    var following: Schedule.Lesson? {
        guard let i = current ?? next else { return nil }
        return lessons[(i + 1)...].first { !$0.isOff }
    }
    var lastEnd: String { return lessons.last { !$0.isOff }?.end ?? "" }
    var heading: String { return current != nil ? "Сейчас" : isToday ? "Дальше" : title }
}

struct MessageView: View {
    let moment: ScheduleMoment
    let p: WidgetPalette
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            AtomMark(color: p.pen).frame(width: 26)
            Spacer(minLength: 0)
            Text(moment.message.title).font(.system(size: 16, weight: .semibold)).foregroundColor(p.ink)
            Text(moment.message.text).font(.system(size: 13)).foregroundColor(p.muted).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

struct SmallView: View {
    let moment: ScheduleMoment
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        let p = WidgetPalette(scheme)
        if moment.kind == .lessons, let l = moment.focus {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 6) {
                    Text(moment.heading).font(.system(size: 13, weight: .semibold)).foregroundColor(p.pen)
                    Spacer(minLength: 0)
                    AtomMark(color: p.pen).frame(width: 18)
                }
                if !moment.who.isEmpty {
                    Text(moment.who).font(.system(size: 12)).foregroundColor(p.muted).lineLimit(1)
                }
                Spacer(minLength: 4)
                Text(l.s).font(.system(size: 18, weight: .semibold)).foregroundColor(p.ink)
                    .lineLimit(2).minimumScaleFactor(0.75)
                Text([l.start + (l.end.isEmpty ? "" : "–" + l.end), l.r].filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.system(size: 13)).foregroundColor(l.isChanged ? p.pen : p.muted).lineLimit(1).minimumScaleFactor(0.8)
                    .padding(.top, 2)
                Spacer(minLength: 6)
                if let n = moment.following {
                    Rectangle().fill(p.line).frame(height: 1)
                    Text("\(n.start)  \(n.s)").font(.system(size: 12)).foregroundColor(p.muted).lineLimit(1).padding(.top, 6)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        } else {
            MessageView(moment: moment, p: p)
        }
    }
}

/// Список уроков дня: средний виджет показывает четыре ближайших, большой — весь день.
struct DayView: View {
    let moment: ScheduleMoment
    let rows: Int
    @Environment(\.colorScheme) private var scheme

    private var visible: [Int] {
        let all = Array(moment.lessons.indices)
        guard all.count > rows else { return all }
        let from = min(moment.current ?? moment.next ?? 0, all.count - rows)
        return Array(all[from..<(from + rows)])
    }

    var body: some View {
        let p = WidgetPalette(scheme)
        if moment.kind == .lessons {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 6) {
                    Text(moment.title).font(.system(size: 14, weight: .semibold)).foregroundColor(p.pen)
                    Text([moment.who, "до " + moment.lastEnd].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.system(size: 13)).foregroundColor(p.muted).lineLimit(1)
                    Spacer(minLength: 0)
                    AtomMark(color: p.pen).frame(width: 18)
                }
                .padding(.bottom, rows > 4 ? 10 : 6)
                ForEach(visible, id: \.self) { i in row(moment.lessons[i], i, p) }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        } else {
            MessageView(moment: moment, p: p)
        }
    }

    private func row(_ l: Schedule.Lesson, _ i: Int, _ p: WidgetPalette) -> some View {
        let now = i == moment.current
        let past = moment.isToday && i < (moment.current ?? moment.next ?? 0)
        return HStack(spacing: 8) {
            Text(l.start).font(.system(size: 13, weight: now ? .semibold : .regular)).monospacedDigit()
                .foregroundColor(now ? p.pen : p.muted).frame(width: 40, alignment: .leading)
            Text(l.s).font(.system(size: 15, weight: now ? .semibold : .regular))
                .strikethrough(l.isOff).foregroundColor(l.isOff ? p.muted : now ? p.pen : p.ink).lineLimit(1)
            Spacer(minLength: 4)
            Text(l.isOff ? "отменён" : l.isChanged ? ["замена", l.r].filter { !$0.isEmpty }.joined(separator: " · ") : l.r)
                .font(.system(size: 13)).foregroundColor(l.isChanged || l.isOff ? p.pen : p.muted).lineLimit(1)
        }
        .padding(.vertical, rows > 4 ? 6 : 3)
        .opacity(past ? 0.45 : 1)
        .accessibilityElement(children: .combine)
    }
}

/// Экран блокировки: цвет задаёт сама iOS.
struct LockView: View {
    let moment: ScheduleMoment
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            if moment.kind == .lessons, let l = moment.focus {
                Text([moment.current != nil ? "Сейчас до " + l.end : (moment.isToday ? "" : moment.title + ", ") + l.start, l.room]
                    .filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.system(size: 13)).lineLimit(1).minimumScaleFactor(0.8)
                Text(l.s).font(.system(size: 16, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
                if let n = moment.following {
                    Text("\(n.start) \(n.s)").font(.system(size: 13)).lineLimit(1).opacity(0.7)
                }
            } else {
                Text(moment.message.title).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                Text(moment.message.text).font(.system(size: 12)).lineLimit(2).minimumScaleFactor(0.8).opacity(0.8)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

/// Одна строка над часами.
struct LineView: View {
    let moment: ScheduleMoment
    var body: some View {
        if moment.kind == .lessons, let l = moment.focus {
            Text([l.start, l.s, l.r].filter { !$0.isEmpty }.joined(separator: " "))
        } else {
            Text(moment.kind == .free ? moment.message.title : "Откройте Ядро")
        }
    }
}
